from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from adapter import replay_and_hash, solve_astar

DEFAULT_LEVELS = ['11', '14', '43', '49', '50', '63', '99', '92']
GAME_ID = 'ext_py_sokoban_ai'
COMMIT_SHA = '33cd68b5'
UPSTREAM_REPO = 'vlanx/Sokoban-AI'
UPSTREAM_LICENSE = 'MIT'
METRIC_LABEL = 'Move-optimal score (10000 - total_moves when solved; higher is better)'


def _move_score(solved: bool, steps: int, on_goal: int) -> int:
    if solved:
        return 10000 - steps
    return 100 * on_goal - steps


def _double_run_verify(repo_path: Path, level_id: str, actions: list[str]) -> dict[str, Any]:
    r1 = replay_and_hash(repo_path, level_id, actions)
    r2 = replay_and_hash(repo_path, level_id, actions)
    if r1['determinism_hash'] != r2['determinism_hash'] or r1['trace'] != r2['trace']:
        raise RuntimeError(
            f'Non-deterministic replay detected on level {level_id}: '
            f'{r1["determinism_hash"]} != {r2["determinism_hash"]}'
        )
    return r1


def run_level_agent(
    repo_path: Path,
    level_id: str,
    agent_id: str,
    agent_tier: str,
    solver_name: str,
    weight: float,
    max_expansions: int,
    time_limit_sec: float,
) -> dict[str, Any]:
    res = solve_astar(
        repo_path=repo_path,
        level_id=level_id,
        weight=weight,
        max_expansions=max_expansions,
        time_limit_sec=time_limit_sec,
    )
    if not res['solved']:
        raise RuntimeError(f'Solver {agent_id} failed on level {level_id}: {res["end_reason"]}')

    actions = res['actions']
    rep = _double_run_verify(repo_path, level_id, actions)
    if not rep['solved']:
        raise RuntimeError(f'Replay verification did not solve level {level_id} for {agent_id}')

    final_score = _move_score(rep['solved'], rep['steps'], rep['on_goal'])
    verified_at = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.%f')[:-3] + 'Z'

    notes = (
        f'level={level_id} ({rep["num_boxes"]} boxes), '
        f'solved=true, total_moves={rep["steps"]} (walk={rep["moves"]}, pushes={rep["pushes"]}, blocked={rep["blocked_moves"]}), '
        f'optimal_proven={str(res["optimal_proven"]).lower()}, '
        f'lb0={res["lower_bound_root"]}, expanded={res["expanded"]}, '
        f'upstream_score={rep["final_score"]}, rng_used=false'
    )

    extra: dict[str, Any] = {
        'upstream_repo': UPSTREAM_REPO,
        'upstream_commit': COMMIT_SHA,
        'upstream_license': UPSTREAM_LICENSE,
        'level_file': f'levels/{level_id}.xsb',
        'num_boxes': rep['num_boxes'],
        'solved': True,
        'rng_used': False,
        'total_moves': rep['steps'],
        'walk_moves': rep['moves'],
        'pushes': rep['pushes'],
        'blocked_moves': rep['blocked_moves'],
        'upstream_score': rep['final_score'],
        'agent_tier': agent_tier,
        'solver': solver_name,
        'weight': weight,
        'optimal_proven': bool(res['optimal_proven']),
        'lower_bound_root': res['lower_bound_root'],
        'expanded_states': res['expanded'],
        'generated_states': res['generated'],
        'dead_squares_pruned': res['dead_squares'],
        'solve_elapsed_sec': res['elapsed_sec'],
        'actions_sha256': rep['actions_sha256'],
        'determinism_hash': rep['determinism_hash'],
        'double_run_match': True,
    }
    if res['optimal_proven']:
        extra['optimal_moves'] = rep['steps']

    return {
        'schema_version': '1.0',
        'game_id': GAME_ID,
        'commit_sha': COMMIT_SHA,
        'level_id': f'level_{level_id}',
        'rng_seed': 0,
        'tick_rate_hz': 1,
        'actions': actions,
        'final_score': final_score,
        'frames_or_moves': rep['steps'],
        'metric_label': METRIC_LABEL,
        'higher_is_better': True,
        'determinism_hash': rep['determinism_hash'],
        'agent_id': agent_id,
        'verified_at': verified_at,
        'verified_double_run': True,
        'notes': notes,
        'extra': extra,
    }


def verify_files(repo_path: Path, files: list[Path]) -> None:
    ok = 0
    for fp in files:
        data = json.loads(fp.read_text(encoding='utf-8'))
        lid = data['level_id'].removeprefix('level_')
        rep = _double_run_verify(repo_path, lid, data['actions'])
        assert rep['determinism_hash'] == data['determinism_hash'], f'Hash mismatch in {fp.name}'
        assert rep['steps'] == data['frames_or_moves'], f'Steps mismatch in {fp.name}'
        assert rep['solved'] is True, f'Unsolved in {fp.name}'
        assert _move_score(rep['solved'], rep['steps'], rep['on_goal']) == data['final_score'], (
            f'Score mismatch in {fp.name}'
        )
        ok += 1
    print(f'Verified {ok}/{len(files)} replay files with 100% double-run determinism match.')


def main() -> None:
    ap = argparse.ArgumentParser(description='ext_py_sokoban_ai deterministic harness & exact A* solver')
    ap.add_argument('--repo-path', required=True, type=Path, help='Path to vlanx/Sokoban-AI checkout')
    ap.add_argument('--mode', choices=['all', 'verify'], default='all')
    ap.add_argument('--levels', nargs='+', default=DEFAULT_LEVELS)
    ap.add_argument('--out-dir', type=Path, default=Path('runs'))
    ap.add_argument('--verify-files', nargs='*', type=Path, default=[])
    ap.add_argument('--max-expansions', type=int, default=2_000_000)
    ap.add_argument('--time-limit', type=float, default=60.0)
    args = ap.parse_args()

    if args.mode == 'verify':
        verify_files(args.repo_path, args.verify_files)
        return

    args.out_dir.mkdir(parents=True, exist_ok=True)
    written: list[Path] = []
    for lid in args.levels:
        for agent_id, tier, solver, weight in [
            ('baseline_wastar_w8', 'baseline', 'weighted_astar_w8', 8.0),
            ('tas_astar_move_optimal', 'tas', 'astar_move_optimal_w1', 1.0),
        ]:
            payload = run_level_agent(
                repo_path=args.repo_path,
                level_id=lid,
                agent_id=agent_id,
                agent_tier=tier,
                solver_name=solver,
                weight=weight,
                max_expansions=args.max_expansions,
                time_limit_sec=args.time_limit,
            )
            out_path = args.out_dir / f'{GAME_ID}_level_{lid}_{agent_id}.json'
            out_path.write_text(json.dumps(payload, separators=(',', ':')) + '\n', encoding='utf-8')
            written.append(out_path)
            ex = payload['extra']
            print(
                f'{out_path.name}: moves={payload["frames_or_moves"]} '
                f'pushes={ex["pushes"]} score={payload["final_score"]} '
                f'upstream_score={ex["upstream_score"]} opt={ex["optimal_proven"]} '
                f'lb0={ex["lower_bound_root"]} exp={ex["expanded_states"]} '
                f't={ex["solve_elapsed_sec"]}s hash={payload["determinism_hash"][:19]}...'
            )

    verify_files(args.repo_path, written)


if __name__ == '__main__':
    main()
