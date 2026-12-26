#!/usr/bin/env python3
"""open-tas-bench adapter for EXL/2048 (C, MIT, commit b20231991a97).

Compiles upstream/2048.c unmodified with deterministic PRNG macro overrides and
runs 16 verified matches (8 scenarios x 2 policies) with double-run checks.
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

GAME_ID = "ext_c_exl_2048"
UPSTREAM_REPO = "EXL/2048"
UPSTREAM_URL = "https://github.com/EXL/2048"
UPSTREAM_LICENSE = "MIT"
COMMIT_SHA = "b20231991a9778ffc35adeacf958ebef04fe3dd3"
METRIC_LABEL = "e_score (2048 target-tile puzzle challenge)"

SCENARIOS = [
    ("std_open_s101", 101, 2048, 1200, "Standard seeded 2-tile start (seed 101), target 2048"),
    ("std_open_s202", 202, 2048, 1200, "Standard seeded 2-tile start (seed 202), target 2048"),
    ("std_open_s303", 303, 2048, 1200, "Standard seeded 2-tile start (seed 303), target 2048"),
    ("midgame_512_s404", 404, 2048, 1000, "Curated midgame snake (512/256/128/64), target 2048"),
    ("midgame_scattered_s505", 505, 1024, 800, "Curated disordered midgame board (256/128/64), target 1024"),
    ("tight_recovery_s606", 606, 1024, 800, "Curated tight recovery board (13/16 filled), target 1024"),
    ("dual_512_endgame_s707", 707, 2048, 600, "Curated dual-512 opposite-corner endgame, target 2048"),
    ("classic_512_sprint_s808", 808, 512, 400, "Standard seeded 2-tile start (seed 808), 512 sprint"),
]

POLICIES = [
    ("baseline_greedy_corner", "1-ply greedy merge score with fixed top-left corner bias"),
    ("tas_expectimax_d2", "Adaptive expectimax (exact 89/11 spawn chance) with snake/monotonicity/smoothness/empty-cell evaluation"),
]


def sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def compile_driver(adapter_dir: Path, build_dir: Path) -> Path:
    build_dir.mkdir(parents=True, exist_ok=True)
    upstream_c = adapter_dir / "upstream" / "2048.c"
    upstream_dir = adapter_dir / "upstream"
    driver_c = adapter_dir / "driver.c"
    core_o = build_dir / "2048.o"
    driver_bin = build_dir / "exl_2048_driver"

    cmd_obj = [
        "nice", "-n", "10", "gcc", "-std=c11", "-O2",
        "-Wall", "-Wno-unused-function",
        "-Drand=exl_det_rand", "-Dsrand=exl_det_srand", "-Dtime=exl_det_time",
        "-I", str(upstream_dir),
        "-c", str(upstream_c), "-o", str(core_o),
    ]
    subprocess.run(cmd_obj, check=True)

    cmd_link = [
        "nice", "-n", "10", "gcc", "-std=c11", "-O2", "-Wall",
        "-I", str(upstream_dir),
        str(driver_c), str(core_o), "-lm", "-o", str(driver_bin),
    ]
    subprocess.run(cmd_link, check=True)
    return driver_bin


def run_once(driver_bin: Path, scenario: str, seed: int, policy: str,
             target_tile: int, max_moves: int) -> tuple[dict[str, Any], float]:
    t0 = time.perf_counter()
    proc = subprocess.run(
        ["nice", "-n", "10", str(driver_bin), scenario, str(seed), policy,
         str(target_tile), str(max_moves)],
        check=True,
        capture_output=True,
        text=True,
    )
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    data = json.loads(proc.stdout)
    return data, round(elapsed_ms, 2)


def main() -> int:
    adapter_dir = Path(__file__).resolve().parent
    out_runs_dir = Path(os.environ.get("EXL2048_OUT_RUNS", str(adapter_dir / "runs")))
    build_dir = Path(os.environ.get("EXL2048_BUILD_DIR", str(adapter_dir / "build")))
    out_runs_dir.mkdir(parents=True, exist_ok=True)

    driver_bin = compile_driver(adapter_dir, build_dir)
    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    results: list[dict[str, Any]] = []
    for scenario, seed, target_tile, max_moves, desc in SCENARIOS:
        for policy, policy_desc in POLICIES:
            run1, ms1 = run_once(driver_bin, scenario, seed, policy, target_tile, max_moves)
            run2, ms2 = run_once(driver_bin, scenario, seed, policy, target_tile, max_moves)

            a_hash1 = sha256_json(run1["actions"])
            a_hash2 = sha256_json(run2["actions"])
            state1 = {
                "final_score": run1["final_score"],
                "max_tile": run1["max_tile"],
                "moves": run1["moves"],
                "empty_cells": run1["empty_cells"],
                "e_win": run1["e_win"],
                "e_lose": run1["e_lose"],
                "solved": run1["solved"],
                "final_board": run1["final_board"],
            }
            state2 = {
                "final_score": run2["final_score"],
                "max_tile": run2["max_tile"],
                "moves": run2["moves"],
                "empty_cells": run2["empty_cells"],
                "e_win": run2["e_win"],
                "e_lose": run2["e_lose"],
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
                "final_score": run1["final_score"],
                "frames_or_moves": run1["moves"],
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
                    f"score={run1['final_score']}, max_tile={run1['max_tile']}/{target_tile}, "
                    f"moves={run1['moves']}, e_lose={run1['e_lose']}, solved={solved}"
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_url": UPSTREAM_URL,
                    "upstream_license": UPSTREAM_LICENSE,
                    "policy": policy,
                    "policy_description": policy_desc,
                    "scenario_description": desc,
                    "target_tile": target_tile,
                    "max_moves": max_moves,
                    "initial_score": run1["initial_score"],
                    "initial_board": run1["initial_board"],
                    "final_board": run1["final_board"],
                    "max_tile": run1["max_tile"],
                    "empty_cells": run1["empty_cells"],
                    "e_win": run1["e_win"],
                    "e_lose": run1["e_lose"],
                    "solved": solved,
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
                "target_tile": target_tile,
                "max_moves": max_moves,
                "final_score": run1["final_score"],
                "max_tile": run1["max_tile"],
                "moves": run1["moves"],
                "empty_cells": run1["empty_cells"],
                "e_win": run1["e_win"],
                "e_lose": run1["e_lose"],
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
            f"  {r['scenario']:24s} | {r['policy']:22s} | "
            f"max={r['max_tile']:4d}/{r['target_tile']:4d} | "
            f"score={r['final_score']:5d} | moves={r['moves']:4d} | "
            f"lose={str(r['e_lose']):5s} | solved={str(r['solved']):5s} | "
            f"ms={r['elapsed_ms_run1']:.1f}"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
