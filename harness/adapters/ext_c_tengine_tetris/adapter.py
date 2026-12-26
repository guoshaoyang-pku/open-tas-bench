#!/usr/bin/env python3
"""open-tas-bench adapter for raywan/tengine (C, MIT, commit 0146b3bf9e65).

Compiles and runs all 16 deterministic matches (8 scenarios x 2 policies) with
double-run verification inside a local/remote working directory.
"""
from __future__ import annotations

import hashlib
import json
import os
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

GAME_ID = "ext_c_tengine_tetris"
UPSTREAM_REPO = "raywan/tengine"
UPSTREAM_URL = "https://github.com/raywan/tengine"
UPSTREAM_LICENSE = "MIT"
COMMIT_SHA = "0146b3bf9e65e3b7e1976ac501f81e44d9cf1dce"
METRIC_LABEL = "lines_cleared (target-based Tetris line-clear challenge)"

SCENARIOS = [
    ("empty_clean_s101", 101, 30, 100, "Empty 10x20 board, seed 101, target 30 lines in <=100 pieces"),
    ("empty_clean_s202", 202, 30, 100, "Empty 10x20 board, seed 202, target 30 lines in <=100 pieces"),
    ("well_tetris_s303", 303, 32, 100, "4-row starter stack with right-column Tetris well (col 9 open)"),
    ("checker_cheese_s404", 404, 28, 100, "5-row checkerboard cheese garbage (1-2 holes/row)"),
    ("high_stack_s505", 505, 24, 100, "9-row mid-height uneven stack (recovery challenge)"),
    ("center_gap_s606", 606, 30, 100, "6-row split stack with 2-wide center well (cols 4-5)"),
    ("slope_left_s707", 707, 28, 100, "7-row staircase sloping left-to-right"),
    ("tight_garbage_s808", 808, 20, 100, "11-row dense high-pressure garbage stack"),
]

POLICIES = [
    ("baseline_greedy_height", "0-ply greedy height+holes heuristic"),
    ("tas_dellacherie_beam2", "2-ply beam search (width=12) with Pierre-Dellacherie features"),
]


def sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def compile_driver(adapter_dir: Path, build_dir: Path) -> Path:
    build_dir.mkdir(parents=True, exist_ok=True)
    upstream_c = adapter_dir / "upstream" / "tengine.c"
    upstream_dir = adapter_dir / "upstream"
    driver_c = adapter_dir / "driver.c"
    tengine_o = build_dir / "tengine.o"
    driver_bin = build_dir / "tengine_driver"

    cmd_obj = [
        "nice", "-n", "10", "gcc", "-std=c11", "-O2",
        "-Wall", "-Wno-unused-function",
        "-Drand=te_det_rand", "-Dsrand=te_det_srand",
        "-I", str(upstream_dir),
        "-c", str(upstream_c), "-o", str(tengine_o),
    ]
    subprocess.run(cmd_obj, check=True)

    cmd_link = [
        "nice", "-n", "10", "gcc", "-std=c11", "-O2", "-Wall",
        "-I", str(upstream_dir),
        str(driver_c), str(tengine_o), "-lm", "-o", str(driver_bin),
    ]
    subprocess.run(cmd_link, check=True)
    return driver_bin


def run_once(driver_bin: Path, scenario: str, seed: int, policy: str,
             target_lines: int, max_pieces: int) -> tuple[dict[str, Any], float]:
    t0 = time.perf_counter()
    proc = subprocess.run(
        ["nice", "-n", "10", str(driver_bin), scenario, str(seed), policy,
         str(target_lines), str(max_pieces)],
        check=True,
        capture_output=True,
        text=True,
    )
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    data = json.loads(proc.stdout)
    return data, round(elapsed_ms, 2)


def main() -> int:
    adapter_dir = Path(__file__).resolve().parent
    out_runs_dir = Path(os.environ.get("TENGINE_OUT_RUNS", str(adapter_dir / "runs")))
    build_dir = Path(os.environ.get("TENGINE_BUILD_DIR", str(adapter_dir / "build")))
    out_runs_dir.mkdir(parents=True, exist_ok=True)

    driver_bin = compile_driver(adapter_dir, build_dir)
    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    results: list[dict[str, Any]] = []
    for scenario, seed, target_lines, max_pieces, desc in SCENARIOS:
        for policy, policy_desc in POLICIES:
            run1, ms1 = run_once(driver_bin, scenario, seed, policy, target_lines, max_pieces)
            run2, ms2 = run_once(driver_bin, scenario, seed, policy, target_lines, max_pieces)

            a_hash1 = sha256_json(run1["actions"])
            a_hash2 = sha256_json(run2["actions"])
            state1 = {
                "lines_cleared": run1["lines_cleared"],
                "score": run1["score"],
                "level": run1["level"],
                "pieces_placed": run1["pieces_placed"],
                "game_over": run1["game_over"],
                "solved": run1["solved"],
                "final_board": run1["final_board"],
            }
            state2 = {
                "lines_cleared": run2["lines_cleared"],
                "score": run2["score"],
                "level": run2["level"],
                "pieces_placed": run2["pieces_placed"],
                "game_over": run2["game_over"],
                "solved": run2["solved"],
                "final_board": run2["final_board"],
            }
            s_hash1 = sha256_json(state1)
            s_hash2 = sha256_json(state2)
            d_hash1 = sha256_json({
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": scenario,
                "rng_seed": seed,
                "policy": policy,
                "actions_sha256": a_hash1,
                "state_sha256": s_hash1,
            })
            d_hash2 = sha256_json({
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": scenario,
                "rng_seed": seed,
                "policy": policy,
                "actions_sha256": a_hash2,
                "state_sha256": s_hash2,
            })

            if (a_hash1 != a_hash2) or (s_hash1 != s_hash2) or (d_hash1 != d_hash2):
                raise RuntimeError(
                    f"Determinism mismatch for {scenario}/{policy}: "
                    f"a={a_hash1} vs {a_hash2}, s={s_hash1} vs {s_hash2}, d={d_hash1} vs {d_hash2}"
                )

            solved = bool(run1["solved"])
            filename = f"{GAME_ID}_{scenario}_{policy}.json"
            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": scenario,
                "rng_seed": seed,
                "tick_rate_hz": 0,
                "actions": run1["actions"],
                "final_score": run1["lines_cleared"],
                "frames_or_moves": run1["pieces_placed"],
                "metric_label": METRIC_LABEL,
                "higher_is_better": True,
                "solved": solved,
                "determinism_hash": d_hash1,
                "actions_sha256": a_hash1,
                "state_sha256": s_hash1,
                "agent_id": f"{GAME_ID}_{policy}",
                "verified_at": verified_at,
                "verified_double_run": True,
                "notes": (
                    f"{desc}; {policy} ({policy_desc}) -> "
                    f"{run1['lines_cleared']}/{target_lines} lines, "
                    f"score={run1['score']}, pieces={run1['pieces_placed']}, "
                    f"game_over={run1['game_over']}, solved={solved}"
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_url": UPSTREAM_URL,
                    "upstream_license": UPSTREAM_LICENSE,
                    "policy": policy,
                    "policy_description": policy_desc,
                    "scenario_description": desc,
                    "target_lines": target_lines,
                    "max_pieces": max_pieces,
                    "lines_cleared": run1["lines_cleared"],
                    "tengine_score": run1["score"],
                    "level": run1["level"],
                    "pieces_placed": run1["pieces_placed"],
                    "game_over": run1["game_over"],
                    "solved": solved,
                    "final_board_filled_cells": sum(run1["final_board"]),
                    "actions_sha256": a_hash1,
                    "state_sha256": s_hash1,
                    "elapsed_ms_run1": ms1,
                    "elapsed_ms_run2": ms2,
                    "double_run_verified": True,
                },
            }
            (out_runs_dir / filename).write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")

            results.append({
                "filename": filename,
                "scenario": scenario,
                "seed": seed,
                "policy": policy,
                "target_lines": target_lines,
                "max_pieces": max_pieces,
                "lines_cleared": run1["lines_cleared"],
                "tengine_score": run1["score"],
                "pieces_placed": run1["pieces_placed"],
                "game_over": run1["game_over"],
                "solved": solved,
                "determinism_hash": d_hash1,
                "actions_sha256": a_hash1,
                "state_sha256": s_hash1,
                "elapsed_ms_run1": ms1,
                "elapsed_ms_run2": ms2,
            })

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "upstream_license": UPSTREAM_LICENSE,
        "commit_sha": COMMIT_SHA,
        "verified_at": verified_at,
        "total_runs": len(results),
        "double_run_match": f"{len(results)}/{len(results)}",
        "results": results,
    }
    (adapter_dir / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"OK: generated {len(results)} verified replays in {out_runs_dir}")
    for r in results:
        print(
            f"  {r['scenario']:20s} | {r['policy']:22s} | "
            f"lines={r['lines_cleared']:2d}/{r['target_lines']:2d} | "
            f"score={r['tengine_score']:5d} | pieces={r['pieces_placed']:3d} | "
            f"go={str(r['game_over']):5s} | solved={str(r['solved']):5s}"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
