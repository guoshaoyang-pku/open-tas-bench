#!/usr/bin/env python3
"""CLI benchmark & double-run verifier for ext_py_aschmied_klotski."""
from __future__ import annotations

import argparse
import datetime
import json
import sys
from pathlib import Path
from typing import Dict, List

_HERE = Path(__file__).resolve().parent
if str(_HERE) not in sys.path:
    sys.path.insert(0, str(_HERE))

import adapter  # noqa: E402
from levels import LEVELS  # noqa: E402


def _utc_now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def run_once(level: Dict[str, object], variant: str, max_bfs_states: int, max_dfs_nodes: int, max_dfs_depth: int) -> Dict[str, object]:
    squares = list(level["squares"])  # type: ignore[arg-type]
    if variant == "tas_opt":
        res = adapter.solve_bfs_optimal(squares, max_states=max_bfs_states, use_mirror=True)
        agent_id = "tas_opt_bfs_mirror"
    elif variant == "baseline":
        res = adapter.solve_baseline_greedy_dfs(squares, max_nodes=max_dfs_nodes, max_depth=max_dfs_depth)
        agent_id = "baseline_greedy_dfs"
    else:
        raise ValueError(f"Unknown variant: {variant}")

    actions: List[str] = list(res["actions"])  # type: ignore[arg-type]
    replay = adapter.replay_actions(squares, actions)
    solved_bool = bool(replay["solved"])
    assert solved_bool == bool(res["solved"]), f"Solver/replay solved mismatch on {level['level_id']} {variant}"

    return {
        "agent_id": agent_id,
        "status": str(res["status"]),
        "solved": solved_bool,
        "actions": actions,
        "moves": int(replay["moves"]),
        "states_explored": int(res["states_explored"]),
        "solve_ms": float(res["solve_ms"]),
        "actions_sha256": str(replay["actions_sha256"]),
        "state_sha256": str(replay["state_sha256"]),
        "determinism_hash": str(replay["determinism_hash"]),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Benchmark & verify ext_py_aschmied_klotski")
    parser.add_argument("--out-dir", type=Path, required=True, help="Directory to write replay JSON files")
    parser.add_argument("--summary", type=Path, required=True, help="Path to write summary.json")
    parser.add_argument("--max-bfs-states", type=int, default=200000)
    parser.add_argument("--max-dfs-nodes", type=int, default=20000)
    parser.add_argument("--max-dfs-depth", type=int, default=180)
    parser.add_argument("--rng-seed", type=int, default=42)
    args = parser.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    args.summary.parent.mkdir(parents=True, exist_ok=True)

    summary_rows: List[Dict[str, object]] = []
    verified_at = _utc_now()
    all_det_ok = True

    for level in LEVELS:
        level_id = str(level["level_id"])
        for variant in ("baseline", "tas_opt"):
            r1 = run_once(level, variant, args.max_bfs_states, args.max_dfs_nodes, args.max_dfs_depth)
            r2 = run_once(level, variant, args.max_bfs_states, args.max_dfs_nodes, args.max_dfs_depth)

            det_match = (
                r1["determinism_hash"] == r2["determinism_hash"]
                and r1["actions_sha256"] == r2["actions_sha256"]
                and r1["state_sha256"] == r2["state_sha256"]
                and r1["solved"] == r2["solved"]
                and r1["moves"] == r2["moves"]
                and r1["status"] == r2["status"]
            )
            if not det_match:
                all_det_ok = False
                raise RuntimeError(f"Determinism mismatch for {level_id} ({variant})")

            solved_bool = bool(r1["solved"])
            moves = int(r1["moves"])
            # For unsolved runs, record sentinel penalty score (or moves explored? keep consistent with moves_to_solve)
            # Better: match repo convention (moves if solved, else 9999 or moves? check jeantimex style: final_score = moves)
            final_score = moves if solved_bool else 9999

            replay_doc = {
                "schema_version": "1.0",
                "game_id": adapter.GAME_ID,
                "commit_sha": adapter.UPSTREAM_COMMIT,
                "level_id": level_id,
                "rng_seed": args.rng_seed,
                "tick_rate_hz": 1,
                "actions": r1["actions"],
                "final_score": final_score,
                "frames_or_moves": moves,
                "metric_label": "moves_to_solve",
                "higher_is_better": False,
                "determinism_hash": r1["determinism_hash"],
                "actions_sha256": r1["actions_sha256"],
                "state_sha256": r1["state_sha256"],
                "agent_id": r1["agent_id"],
                "verified_at": verified_at,
                "verified_double_run": det_match,
                "solved": solved_bool,
                "notes": (
                    f"{adapter.UPSTREAM_REPO} ({adapter.UPSTREAM_COMMIT[:12]}, {adapter.UPSTREAM_LICENSE}); "
                    f"puzzle={level['name']}, difficulty={level['difficulty']}, "
                    f"variant={variant}, status={r1['status']}, solved={str(solved_bool).lower()}, "
                    f"moves={moves}, states_explored={r1['states_explored']}."
                ),
                "extra": {
                    "upstream_repo": adapter.UPSTREAM_REPO,
                    "upstream_url": adapter.UPSTREAM_URL,
                    "upstream_commit": adapter.UPSTREAM_COMMIT,
                    "license": adapter.UPSTREAM_LICENSE,
                    "puzzle_name": level["name"],
                    "puzzle_source": level["source"],
                    "difficulty": level["difficulty"],
                    "variant": variant,
                    "status": r1["status"],
                    "solved": solved_bool,
                    "states_explored": r1["states_explored"],
                    "solve_ms_run1": r1["solve_ms"],
                    "solve_ms_run2": r2["solve_ms"],
                },
            }

            filename = f"{adapter.GAME_ID}_{level_id}_{variant}.json"
            out_path = args.out_dir / filename
            out_path.write_text(json.dumps(replay_doc, indent=2) + "\n", encoding="utf-8")

            summary_rows.append({
                "level_id": level_id,
                "name": level["name"],
                "difficulty": level["difficulty"],
                "variant": variant,
                "agent_id": r1["agent_id"],
                "status": r1["status"],
                "solved": solved_bool,
                "moves": moves,
                "final_score": final_score,
                "states_explored": r1["states_explored"],
                "solve_ms": r1["solve_ms"],
                "verified_double_run": det_match,
                "filename": filename,
                "determinism_hash": r1["determinism_hash"],
                "actions_sha256": r1["actions_sha256"],
                "state_sha256": r1["state_sha256"],
            })
            print(
                f"[{level['difficulty']:6s}] {level_id:24s} {variant:8s} "
                f"status={str(r1['status']):15s} solved={str(solved_bool):5s} "
                f"moves={moves:3d} states={int(r1['states_explored']):6d} "
                f"ms={float(r1['solve_ms']):7.2f} det=OK"
            )

    summary = {
        "game_id": adapter.GAME_ID,
        "upstream_repo": adapter.UPSTREAM_REPO,
        "upstream_url": adapter.UPSTREAM_URL,
        "upstream_commit": adapter.UPSTREAM_COMMIT,
        "license": adapter.UPSTREAM_LICENSE,
        "verified_at": verified_at,
        "all_double_run_deterministic": all_det_ok,
        "total_runs": len(summary_rows),
        "solved_runs": sum(1 for r in summary_rows if r["solved"]),
        "runs": summary_rows,
    }
    args.summary.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    return 0 if all_det_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
