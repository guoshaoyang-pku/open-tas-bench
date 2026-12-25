#!/usr/bin/env python3
"""Batch M runner & double-run SHA-256 verifier.

Generates replay JSONs under submissions/runs/batchm_*.json without modifying
any existing harness, catalog, leaderboard, or site files. Validates each replay
against harness/schema/replay.schema.json.
"""
from __future__ import annotations

import datetime as dt
import json
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from harness.runner import RUNS_DIR, get_commit_sha, replay_once, verify_replay_double_run
from harness.envs.tetris_multi_seed import (
    TetrisMultiSeedEnv,
    run_pd_heuristic_solver,
    run_random_placement_baseline,
)
from harness.envs.minesweeper_multi_seed import (
    MinesweeperMultiSeedEnv,
    run_constraint_logic_solver,
    run_naive_sweep_baseline,
)
from harness.envs.snake_12x12 import (
    Snake12x12Env,
    run_greedy_manhattan_baseline,
    run_hamiltonian_shortcut_solver,
)
from harness.envs.game_of_life_gun import (
    GameOfLifeGunEnv,
    run_glider_synthesis_solver,
    run_static_block_baseline,
)


def _validate_against_schema(replay: dict[str, Any], schema_path: Path) -> tuple[bool, str]:
    """Validate replay dict against replay.schema.json (uses jsonschema if installed, else stdlib)."""
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    try:
        import jsonschema  # type: ignore[import-untyped]

        jsonschema.validate(instance=replay, schema=schema)
        return True, "ok (jsonschema)"
    except ImportError:
        pass

    import re

    for key in schema.get("required", []):
        if key not in replay:
            return False, f"missing required key: {key}"
    if replay.get("schema_version") != "1.0":
        return False, "schema_version must be '1.0'"
    if not isinstance(replay.get("actions"), list):
        return False, "actions must be array"
    if not isinstance(replay.get("determinism_hash"), str) or not re.match(
        r"^sha256:[0-9a-f]{64}$", replay["determinism_hash"]
    ):
        return False, "invalid determinism_hash pattern"
    return True, "ok (stdlib)"


def main() -> int:
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    schema_path = ROOT / "harness" / "schema" / "replay.schema.json"
    commit_sha = get_commit_sha()
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    suites = [
        (
            TetrisMultiSeedEnv,
            "suite-5seeds-40l",
            0,
            "random_placement_baseline",
            "baseline",
            run_random_placement_baseline,
            "Uniform random valid placement baseline evaluated across 5 fixed seeds [7,42,101,2025,9999].",
            "batchm_tetris_multi_seed_random_placement_baseline.json",
        ),
        (
            TetrisMultiSeedEnv,
            "suite-5seeds-40l",
            0,
            "pd_heuristic_solver",
            "solver",
            run_pd_heuristic_solver,
            "Pierre Dellacherie weighted placement-search solver across 5 fixed 40-line sprint seeds.",
            "batchm_tetris_multi_seed_pd_heuristic_solver.json",
        ),
        (
            MinesweeperMultiSeedEnv,
            "suite-10seeds-noguess",
            0,
            "naive_row_sweep_baseline",
            "baseline",
            run_naive_sweep_baseline,
            "Open center (4,4) then sweep unrevealed cells row-by-row with no mine-count deduction.",
            "batchm_minesweeper_multi_seed_naive_row_sweep_baseline.json",
        ),
        (
            MinesweeperMultiSeedEnv,
            "suite-10seeds-noguess",
            0,
            "constraint_logic_solver",
            "solver",
            run_constraint_logic_solver,
            "Pure single-cell + pairwise subset constraint-logic solver clearing 10 no-guess seeds with 0 guesses.",
            "batchm_minesweeper_multi_seed_constraint_logic_solver.json",
        ),
        (
            Snake12x12Env,
            "grid-12x12",
            42,
            "greedy_manhattan_baseline",
            "baseline",
            run_greedy_manhattan_baseline,
            "Greedy Manhattan-distance baseline on 12x12 deterministic apple-clear board.",
            "batchm_snake_12x12_greedy_manhattan_baseline.json",
        ),
        (
            Snake12x12Env,
            "grid-12x12",
            42,
            "hamiltonian_shortcut_solver",
            "solver",
            run_hamiltonian_shortcut_solver,
            "Hamiltonian cycle solver with provably-safe forward shortcuts targeting 144/144 full clear.",
            "batchm_snake_12x12_hamiltonian_shortcut_solver.json",
        ),
        (
            GameOfLifeGunEnv,
            "target-glider-24x24",
            42,
            "static_blocks_baseline",
            "baseline",
            run_static_block_baseline,
            "Two static 2x2 blocks inside launch zone [1..8]x[1..8] never reaching target zone [14..22]x[14..22].",
            "batchm_game_of_life_gun_static_blocks_baseline.json",
        ),
        (
            GameOfLifeGunEnv,
            "target-glider-24x24",
            42,
            "glider_synthesis_solver",
            "solver",
            run_glider_synthesis_solver,
            "Twin-glider synthesis + local hill-climb optimizing target-zone cell hits within K=12 cells.",
            "batchm_game_of_life_gun_glider_synthesis_solver.json",
        ),
    ]

    for env_cls, level_id, seed, agent_id, tier, fn, notes, out_name in suites:
        actions, extra = fn(level_id=level_id, seed=seed)
        res = replay_once(env_cls, level_id, seed, actions)
        replay = {
            "schema_version": "1.0",
            "game_id": env_cls.game_id,
            "commit_sha": commit_sha,
            "level_id": level_id,
            "rng_seed": seed,
            "tick_rate_hz": env_cls.tick_rate_hz,
            "actions": actions,
            "final_score": res["final_score"],
            "frames_or_moves": res["frames_or_moves"],
            "metric_label": env_cls.metric_label,
            "higher_is_better": env_cls.higher_is_better,
            "determinism_hash": res["determinism_hash"],
            "agent_id": agent_id,
            "agent_tier": tier,
            "verified_at": now_iso,
            "verified_double_run": False,
            "notes": notes,
            "extra": {**res.get("info", {}), **(extra or {})},
        }
        ok, msg = verify_replay_double_run(env_cls, replay)
        if not ok:
            print(f"[FAIL double-run] {out_name}: {msg}", file=sys.stderr)
            return 1
        replay["verified_double_run"] = True

        sok, smsg = _validate_against_schema(replay, schema_path)
        if not sok:
            print(f"[FAIL schema] {out_name}: {smsg}", file=sys.stderr)
            return 1

        out_path = RUNS_DIR / out_name
        out_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
        print(
            f"[PASS] {out_path.relative_to(ROOT)} | "
            f"score={res['final_score']} ({env_cls.metric_label}) | "
            f"steps={res['frames_or_moves']} | "
            f"schema={smsg} | "
            f"{res['determinism_hash']} | "
            f"extra={json.dumps(res.get('info', {}))}"
        )

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
