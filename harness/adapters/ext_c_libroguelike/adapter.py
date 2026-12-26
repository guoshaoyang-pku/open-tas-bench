#!/usr/bin/env python3
"""open-tas-bench adapter for MichaelMackus/libroguelike (C, MIT, commit 5e9c0cf5c5ef).

Compiles and runs all 16 deterministic matches (8 scenarios x 2 policies) with
double-run verification inside a local/remote working directory.
"""
from __future__ import annotations

import hashlib
import json
import os
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

GAME_ID = "ext_c_libroguelike"
UPSTREAM_REPO = "MichaelMackus/libroguelike"
UPSTREAM_URL = "https://github.com/MichaelMackus/libroguelike"
UPSTREAM_LICENSE = "MIT"
COMMIT_SHA = "5e9c0cf5c5efcb984dcf53d71585ade9f6c17ba6"
METRIC_LABEL = "nav_efficiency_score (max_steps - steps if solved, else 0)"

SCENARIOS = [
    ("bsp_small_s101", 101, 500, "48x24 BSP dungeon (max_splits=3, no doors)"),
    ("bsp_medium_s202", 202, 600, "64x28 BSP dungeon (max_splits=4, no doors)"),
    ("bsp_doors_s303", 303, 800, "80x32 BSP dungeon (max_splits=4, doors, random corridors)"),
    ("bsp_corridors_s404", 404, 800, "72x30 BSP dungeon (max_splits=5, small rooms, random corridors)"),
    ("cave_automata_s505", 505, 600, "60x28 cellular automata cave (RL_MAPGEN_AUTOMATA_DEFAULTS)"),
    ("cave_dense_s606", 606, 800, "80x30 dense cellular automata cave (chance=50, iter=4)"),
    ("maze_medium_s707", 707, 1000, "49x25 perfect BFS maze (rl_mapgen_maze)"),
    ("maze_large_s808", 808, 1500, "79x31 perfect BFS maze (rl_mapgen_maze)"),
]

POLICIES = [
    ("baseline_greedy_manhattan", "Local greedy cardinal navigation minimizing Manhattan distance"),
    ("tas_dijkstra_optimal", "Optimal shortest path via upstream RL_Graph Dijkstra map gradient"),
]


def sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def compile_driver(adapter_dir: Path, build_dir: Path) -> Path:
    build_dir.mkdir(parents=True, exist_ok=True)
    upstream_dir = adapter_dir / "upstream"
    driver_c = adapter_dir / "driver.c"
    driver_bin = build_dir / "libroguelike_driver"

    cmd = [
        "nice", "-n", "10", "gcc", "-std=c99", "-O2",
        "-Wall", "-Wno-unused-function",
        "-Drand=rl_det_rand", "-Dsrand=rl_det_srand",
        "-I", str(upstream_dir),
        str(driver_c), "-lm", "-o", str(driver_bin),
    ]
    subprocess.run(cmd, check=True)
    return driver_bin


def run_once(driver_bin: Path, scenario: str, seed: int, policy: str,
             max_steps: int) -> tuple[dict[str, Any], float]:
    t0 = time.perf_counter()
    proc = subprocess.run(
        ["nice", "-n", "10", str(driver_bin), scenario, str(seed), policy, str(max_steps)],
        check=True,
        capture_output=True,
        text=True,
    )
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    data = json.loads(proc.stdout)
    return data, round(elapsed_ms, 2)


def main() -> int:
    adapter_dir = Path(__file__).resolve().parent
    out_runs_dir = Path(os.environ.get("LIBROGUELIKE_OUT_RUNS", str(adapter_dir / "runs")))
    build_dir = Path(os.environ.get("LIBROGUELIKE_BUILD_DIR", str(adapter_dir / "build")))
    out_runs_dir.mkdir(parents=True, exist_ok=True)

    driver_bin = compile_driver(adapter_dir, build_dir)
    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    results: list[dict[str, Any]] = []
    for scenario, seed, max_steps, desc in SCENARIOS:
        for policy, policy_desc in POLICIES:
            run1, ms1 = run_once(driver_bin, scenario, seed, policy, max_steps)
            run2, ms2 = run_once(driver_bin, scenario, seed, policy, max_steps)

            a_hash1 = sha256_json(run1["actions"])
            a_hash2 = sha256_json(run2["actions"])

            def state_of(r: dict[str, Any]) -> dict[str, Any]:
                return {
                    "map_fnv1a64": r["map_fnv1a64"],
                    "start": r["start"],
                    "goal": r["goal"],
                    "end": r["end"],
                    "optimal_steps": r["optimal_steps"],
                    "steps": r["steps"],
                    "remaining_manhattan": r["remaining_manhattan"],
                    "remaining_dijkstra": r["remaining_dijkstra"],
                    "solved": r["solved"],
                    "stop_reason": r["stop_reason"],
                }

            s_hash1 = sha256_json(state_of(run1))
            s_hash2 = sha256_json(state_of(run2))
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
            nav_score = (max_steps - run1["steps"]) if solved else 0
            filename = f"{GAME_ID}_{scenario}_{policy}.json"

            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": scenario,
                "rng_seed": seed,
                "tick_rate_hz": 0,
                "actions": run1["actions"],
                "final_score": nav_score,
                "frames_or_moves": run1["steps"],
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
                    f"steps={run1['steps']}/{run1['optimal_steps']} (opt), "
                    f"rem_dijk={run1['remaining_dijkstra']}, "
                    f"stop={run1['stop_reason']}, solved={solved}"
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_url": UPSTREAM_URL,
                    "upstream_license": UPSTREAM_LICENSE,
                    "policy": policy,
                    "policy_description": policy_desc,
                    "scenario_description": desc,
                    "gen_type": run1["gen_type"],
                    "map_width": run1["width"],
                    "map_height": run1["height"],
                    "passable_cells": run1["passable_cells"],
                    "map_fnv1a64": run1["map_fnv1a64"],
                    "start": run1["start"],
                    "goal": run1["goal"],
                    "end": run1["end"],
                    "optimal_steps": run1["optimal_steps"],
                    "steps": run1["steps"],
                    "max_steps": max_steps,
                    "remaining_manhattan": run1["remaining_manhattan"],
                    "remaining_dijkstra": run1["remaining_dijkstra"],
                    "stop_reason": run1["stop_reason"],
                    "solved": solved,
                    "actions_sha256": a_hash1,
                    "state_sha256": s_hash1,
                    "elapsed_ms_run1": ms1,
                    "elapsed_ms_run2": ms2,
                    "double_run_verified": True,
                },
            }

            (out_runs_dir / filename).write_text(
                json.dumps(replay, indent=2) + "\n", encoding="utf-8"
            )
            results.append({
                "filename": filename,
                "scenario": scenario,
                "gen_type": run1["gen_type"],
                "size": f"{run1['width']}x{run1['height']}",
                "policy": policy,
                "optimal_steps": run1["optimal_steps"],
                "steps": run1["steps"],
                "remaining_dijkstra": run1["remaining_dijkstra"],
                "final_score": nav_score,
                "solved": solved,
                "stop_reason": run1["stop_reason"],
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
        "host": os.uname().nodename,
        "total_runs": len(results),
        "double_run_match": f"{len(results)}/{len(results)}",
        "solved_counts": {
            p: sum(1 for r in results if r["policy"] == p and r["solved"])
            for p, _ in POLICIES
        },
        "results": results,
    }
    summary_path = out_runs_dir / "summary.json"
    summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
