#!/usr/bin/env python3
"""Benchmark & double-run determinism verifier for ext_cpp_picross_solver.

Runs on pro5kvrdma2 using /dev/shm/picross_solver_work/build/driver.
Produces 16 canonical replay JSON files (8 curated puzzles x 2 modes)
under out_runs_dir and summary.json under out_summary_path.
"""
from __future__ import annotations

import hashlib
import json
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

GAME_ID = "ext_cpp_picross_solver"
COMMIT_SHA = "0fe617a69ef8e7c7a0781f34809740b17145e6d3"
RNG_SEED = 1729
MODES = ["baseline_line_solver", "tas_ref_solver"]

CURATED_PUZZLES = [
    ("webpbn_00001_dancer", "tier1_small", "inputs/webpbn/webpbn-00001-dancer.non"),
    ("note_nin", "tier1_small", "inputs/note.nin"),
    ("nonograms_org_39143_e_t", "tier1_small", "inputs/nonograms_org/nonograms-org-39143-e-t.non"),
    ("webpbn_00023_edge", "tier2_branch", "inputs/webpbn/webpbn-00023-edge.non"),
    ("picross_ds_fish", "tier2_medium", "inputs/picross_ds/Picross-Normal-11-G-Fish.txt"),
    ("webpbn_02413_smoke", "tier3_branch_20x20", "inputs/webpbn/webpbn-02413-smoke.non"),
    ("jwilk_091_owl", "tier4_branch_25x25", "inputs/jwilk/jwilk-091-owl.non"),
    ("jwilk_120_bubble_cat", "tier4_branch_30x30", "inputs/jwilk/jwilk-120-bubble-cat.non"),
]


def sha256_prefixed(payload: str) -> str:
    return "sha256:" + hashlib.sha256(payload.encode("utf-8")).hexdigest()


def canonical_json(obj: object) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def run_driver(driver_bin: str, puzzle_path: str, mode: str, timeout_ms: int = 15000) -> dict:
    raw = subprocess.check_output(
        ["nice", "-n", "10", driver_bin, puzzle_path, mode, str(timeout_ms)],
        stderr=subprocess.PIPE,
    )
    return json.loads(raw.decode("utf-8"))


def main() -> int:
    if len(sys.argv) != 5:
        print(
            "Usage: run_and_verify.py <driver_bin> <repo_root> <out_runs_dir> <out_summary_json>",
            file=sys.stderr,
        )
        return 2

    driver_bin = sys.argv[1]
    repo_root = Path(sys.argv[2])
    out_runs_dir = Path(sys.argv[3])
    out_summary_path = Path(sys.argv[4])
    out_runs_dir.mkdir(parents=True, exist_ok=True)
    out_summary_path.parent.mkdir(parents=True, exist_ok=True)

    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows = []

    for puzzle_id, tier, rel_path in CURATED_PUZZLES:
        puzzle_path = str(repo_root / rel_path)
        for mode in MODES:
            r1 = run_driver(driver_bin, puzzle_path, mode)
            r2 = run_driver(driver_bin, puzzle_path, mode)

            act1 = sha256_prefixed(canonical_json(r1["actions"]))
            act2 = sha256_prefixed(canonical_json(r2["actions"]))
            st1 = sha256_prefixed(canonical_json({"grid": r1["final_grid"], "status": r1["status"], "solved": r1["solved"], "known_cells": r1["known_cells"]}))
            st2 = sha256_prefixed(canonical_json({"grid": r2["final_grid"], "status": r2["status"], "solved": r2["solved"], "known_cells": r2["known_cells"]}))

            det1 = sha256_prefixed(
                canonical_json(
                    {
                        "game_id": GAME_ID,
                        "commit_sha": COMMIT_SHA,
                        "puzzle_id": puzzle_id,
                        "mode": mode,
                        "rng_seed": RNG_SEED,
                        "status": r1["status"],
                        "solved": r1["solved"],
                        "known_cells": r1["known_cells"],
                        "actions_sha256": act1,
                        "state_sha256": st1,
                    }
                )
            )
            det2 = sha256_prefixed(
                canonical_json(
                    {
                        "game_id": GAME_ID,
                        "commit_sha": COMMIT_SHA,
                        "puzzle_id": puzzle_id,
                        "mode": mode,
                        "rng_seed": RNG_SEED,
                        "status": r2["status"],
                        "solved": r2["solved"],
                        "known_cells": r2["known_cells"],
                        "actions_sha256": act2,
                        "state_sha256": st2,
                    }
                )
            )

            assert act1 == act2, f"actions_sha256 mismatch on {puzzle_id}/{mode}"
            assert st1 == st2, f"state_sha256 mismatch on {puzzle_id}/{mode}"
            assert det1 == det2, f"determinism_hash mismatch on {puzzle_id}/{mode}"

            solved = bool(r1["solved"])
            solved_pct = round(float(r1["solved_pct"]), 2)
            level_id = f"{puzzle_id}__{mode}"
            stats = r1["stats"]

            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": level_id,
                "rng_seed": RNG_SEED,
                "tick_rate_hz": 0,
                "final_score": solved_pct,
                "frames_or_moves": int(stats["steps_expanded"]),
                "metric_label": "cells_solved_pct",
                "higher_is_better": True,
                "solved": solved,
                "determinism_hash": det1,
                "agent_id": mode,
                "verified_at": verified_at,
                "verified_double_run": True,
                "notes": (
                    f"pierre-dejoue/picross-solver {puzzle_id} ({r1['width']}x{r1['height']}, "
                    f"{tier}, {rel_path}). Solver={mode}; status={r1['status']}; "
                    f"{r1['known_cells']}/{r1['total_cells']} cells known ({solved_pct:.2f}%); "
                    f"steps_expanded={stats['steps_expanded']} "
                    f"(known_line={stats['known_line_events']}, branch_edges={stats['branching_edge_events']}), "
                    f"probing_calls={stats['nb_probing_calls']}."
                ),
                "actions": r1["actions"],
                "extra": {
                    "solved": solved,
                    "budget_exceeded": bool(r1["budget_exceeded"]),
                    "verified_solution": bool(r1["verified_solution"]),
                    "puzzle_id": puzzle_id,
                    "puzzle_file": rel_path,
                    "puzzle_name": r1["puzzle_name"],
                    "tier": tier,
                    "width": int(r1["width"]),
                    "height": int(r1["height"]),
                    "total_cells": int(r1["total_cells"]),
                    "known_cells": int(r1["known_cells"]),
                    "solved_pct": solved_pct,
                    "filled_target": int(r1["filled_target"]),
                    "row_clues_count": int(r1["row_clues_count"]),
                    "col_clues_count": int(r1["col_clues_count"]),
                    "status": r1["status"],
                    "solver_mode": mode,
                    "solution_branching_depth": int(r1["solution_branching_depth"]),
                    "actions_count": len(r1["actions"]),
                    "steps_expanded": int(stats["steps_expanded"]),
                    "known_line_events": int(stats["known_line_events"]),
                    "delta_events": int(stats["delta_events"]),
                    "branching_node_events": int(stats["branching_node_events"]),
                    "branching_edge_events": int(stats["branching_edge_events"]),
                    "nb_branching_calls": int(stats["nb_branching_calls"]),
                    "nb_probing_calls": int(stats["nb_probing_calls"]),
                    "total_nb_probing_alternatives": int(stats["total_nb_probing_alternatives"]),
                    "nb_full_grid_pass": int(stats["nb_full_grid_pass"]),
                    "max_depth_seen": int(stats["max_depth_seen"]),
                    "elapsed_us_run1": int(r1["elapsed_us"]),
                    "elapsed_us_run2": int(r2["elapsed_us"]),
                    "actions_sha256": act1,
                    "state_sha256": st1,
                    "final_grid": r1["final_grid"],
                },
            }

            fname = f"{GAME_ID}_{puzzle_id}_{mode}.json"
            (out_runs_dir / fname).write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")

            rows.append(
                {
                    "file": fname,
                    "puzzle_id": puzzle_id,
                    "tier": tier,
                    "size": f"{r1['width']}x{r1['height']}",
                    "mode": mode,
                    "status": r1["status"],
                    "solved": solved,
                    "solved_pct": solved_pct,
                    "known_cells": int(r1["known_cells"]),
                    "total_cells": int(r1["total_cells"]),
                    "actions_count": len(r1["actions"]),
                    "steps_expanded": int(stats["steps_expanded"]),
                    "known_line_events": int(stats["known_line_events"]),
                    "branching_edge_events": int(stats["branching_edge_events"]),
                    "nb_probing_calls": int(stats["nb_probing_calls"]),
                    "elapsed_us_run1": int(r1["elapsed_us"]),
                    "elapsed_us_run2": int(r2["elapsed_us"]),
                    "determinism_hash": det1,
                    "actions_sha256": act1,
                    "state_sha256": st1,
                    "double_run_match": True,
                }
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": "https://github.com/pierre-dejoue/picross-solver",
        "license": "MIT",
        "commit_sha": COMMIT_SHA,
        "verified_at": verified_at,
        "total_runs": len(rows),
        "double_run_matches": sum(1 for r in rows if r["double_run_match"]),
        "baseline_solved": sum(1 for r in rows if r["mode"] == "baseline_line_solver" and r["solved"]),
        "tas_solved": sum(1 for r in rows if r["mode"] == "tas_ref_solver" and r["solved"]),
        "runs": rows,
    }
    out_summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"OK: {len(rows)} replays generated, {summary['double_run_matches']}/{len(rows)} double-run verified.")
    print(f"baseline_line_solver solved: {summary['baseline_solved']}/{len(CURATED_PUZZLES)}")
    print(f"tas_ref_solver solved:       {summary['tas_solved']}/{len(CURATED_PUZZLES)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
