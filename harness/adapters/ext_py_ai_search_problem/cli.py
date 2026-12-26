#!/usr/bin/env python3
"""Run full 4-solver benchmark & double-run determinism verification for ext_py_ai_search_problem."""
from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from adapter import (
    ADAPTER_DIR,
    CURATED_MAPS,
    GAME_ID,
    HIGHER_IS_BETTER,
    LICENSE,
    METRIC_LABEL,
    RNG_SEED,
    UPSTREAM_COMMIT,
    UPSTREAM_REPO,
    UPSTREAM_URL,
    run_single,
)

ALL_SOLVERS = ("dfs", "bfs", "ucs", "astar")
REPLAY_VARIANTS = (
    ("dfs", "baseline", "baseline_dfs"),
    ("astar", "tas_opt", "tas_opt_astar"),
)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--out-runs",
        type=Path,
        default=ADAPTER_DIR.parents[2] / "submissions" / "runs",
        help="Directory to write canonical replay JSON files",
    )
    parser.add_argument(
        "--summary",
        type=Path,
        default=ADAPTER_DIR / "summary.json",
        help="Path to write benchmark summary JSON",
    )
    args = parser.parse_args()
    args.out_runs.mkdir(parents=True, exist_ok=True)
    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    benchmark_rows: list[dict[str, Any]] = []
    replay_files: list[dict[str, Any]] = []
    all_deterministic = True

    for spec in CURATED_MAPS:
        level_id = spec["level_id"]
        map_file = spec["map_file"]
        solver_results: dict[str, dict[str, Any]] = {}

        for skey in ALL_SOLVERS:
            r1 = run_single(map_file, skey, RNG_SEED)
            r2 = run_single(map_file, skey, RNG_SEED)
            det_ok = (
                r1["determinism_hash"] == r2["determinism_hash"]
                and r1["actions_sha256"] == r2["actions_sha256"]
                and r1["state_sha256"] == r2["state_sha256"]
            )
            if not det_ok:
                all_deterministic = False
                raise RuntimeError(f"Non-determinism detected for {map_file}/{skey}!")

            r1["solve_ms_run1"] = r1["solve_ms"]
            r1["solve_ms_run2"] = r2["solve_ms"]
            r1["verified_double_run"] = det_ok
            solver_results[skey] = r1

        row = {
            "level_id": level_id,
            "map_file": map_file,
            "difficulty": spec["difficulty"],
            "num_vehicles": spec["num_vehicles"],
            "has_truck": spec["has_truck"],
            "solvers": {
                skey: {
                    "solved": res["solved"],
                    "status": res["status"],
                    "path_length": res["path_length"],
                    "solution_cost": res["solution_cost"],
                    "nodes_expanded": res["nodes_expanded"],
                    "max_space": res["max_space"],
                    "solve_ms_run1": res["solve_ms_run1"],
                    "solve_ms_run2": res["solve_ms_run2"],
                    "verified_double_run": res["verified_double_run"],
                    "determinism_hash": res["determinism_hash"],
                    "actions_sha256": res["actions_sha256"],
                    "state_sha256": res["state_sha256"],
                }
                for skey, res in solver_results.items()
            },
        }
        benchmark_rows.append(row)

        for skey, variant, agent_id in REPLAY_VARIANTS:
            res = solver_results[skey]
            solved_bool = bool(res["solved"])
            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": UPSTREAM_COMMIT,
                "level_id": level_id,
                "rng_seed": RNG_SEED,
                "tick_rate_hz": 1,
                "actions": res["actions"],
                "final_score": res["path_length"],
                "frames_or_moves": res["path_length"],
                "metric_label": METRIC_LABEL,
                "higher_is_better": HIGHER_IS_BETTER,
                "determinism_hash": res["determinism_hash"],
                "actions_sha256": res["actions_sha256"],
                "state_sha256": res["state_sha256"],
                "agent_id": agent_id,
                "verified_at": verified_at,
                "verified_double_run": res["verified_double_run"],
                "solved": solved_bool,
                "notes": (
                    f"{UPSTREAM_REPO} ({UPSTREAM_COMMIT[:12]}, {LICENSE}); "
                    f"map={map_file}, vehicles={spec['num_vehicles']}, difficulty={spec['difficulty']}, "
                    f"variant={variant}, solver={skey}, status={res['status']}, solved={str(solved_bool).lower()}, "
                    f"path_length={res['path_length']}, solution_cost={res['solution_cost']}, "
                    f"nodes_expanded={res['nodes_expanded']}."
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_url": UPSTREAM_URL,
                    "upstream_commit": UPSTREAM_COMMIT,
                    "license": LICENSE,
                    "map_file": map_file,
                    "num_vehicles": spec["num_vehicles"],
                    "has_truck": spec["has_truck"],
                    "difficulty": spec["difficulty"],
                    "variant": variant,
                    "solver": skey,
                    "status": res["status"],
                    "solved": solved_bool,
                    "path_length": res["path_length"],
                    "solution_cost": res["solution_cost"],
                    "nodes_expanded": res["nodes_expanded"],
                    "max_space": res["max_space"],
                    "bfs_path_length": solver_results["bfs"]["path_length"],
                    "bfs_solution_cost": solver_results["bfs"]["solution_cost"],
                    "bfs_nodes_expanded": solver_results["bfs"]["nodes_expanded"],
                    "ucs_path_length": solver_results["ucs"]["path_length"],
                    "ucs_solution_cost": solver_results["ucs"]["solution_cost"],
                    "ucs_nodes_expanded": solver_results["ucs"]["nodes_expanded"],
                    "solve_ms_run1": res["solve_ms_run1"],
                    "solve_ms_run2": res["solve_ms_run2"],
                },
            }
            fname = f"{GAME_ID}_{level_id}_{variant}.json"
            out_path = args.out_runs / fname
            out_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
            replay_files.append(
                {
                    "filename": fname,
                    "level_id": level_id,
                    "variant": variant,
                    "agent_id": agent_id,
                    "solved": solved_bool,
                    "path_length": res["path_length"],
                    "solution_cost": res["solution_cost"],
                    "nodes_expanded": res["nodes_expanded"],
                    "verified_double_run": res["verified_double_run"],
                    "determinism_hash": res["determinism_hash"],
                    "actions_sha256": res["actions_sha256"],
                    "state_sha256": res["state_sha256"],
                }
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "upstream_commit": UPSTREAM_COMMIT,
        "license": LICENSE,
        "generated_at": verified_at,
        "host": "pro5kvrdma2",
        "python_version": "3.10.12",
        "rng_seed": RNG_SEED,
        "metric_label": METRIC_LABEL,
        "higher_is_better": HIGHER_IS_BETTER,
        "num_maps": len(CURATED_MAPS),
        "num_replays": len(replay_files),
        "all_verified_double_run": all_deterministic,
        "benchmark": benchmark_rows,
        "replays": replay_files,
    }
    args.summary.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(replay_files)} replays and summary.json (all_verified_double_run={all_deterministic}).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
