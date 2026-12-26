#!/usr/bin/env python3
"""open-tas-bench adapter for mevdschee/peg-solitaire.c (C, MIT, commit b651d8406fae).

Compiles and runs all 16 deterministic matches (8 puzzles x 2 policies) with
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

GAME_ID = "ext_c_peg_solitaire_mevdschee"
UPSTREAM_REPO = "mevdschee/peg-solitaire.c"
UPSTREAM_URL = "https://github.com/mevdschee/peg-solitaire.c"
UPSTREAM_LICENSE = "MIT"
COMMIT_SHA = "b651d8406faecbb552102e4e20bcf84e52f9d98e"
METRIC_LABEL = "score (pegs_cleared + 100 win bonus if solved on target)"

SCENARIOS = [
    ("mini_8_easy", 101, 5000000, "8-peg reverse-constructed endgame on English cross mask"),
    ("mini_12_med", 202, 5000000, "12-peg reverse-constructed endgame on English cross mask"),
    ("mini_18_hard", 303, 5000000, "18-peg reverse-constructed endgame on English cross mask"),
    ("english", 404, 8000000, "Upstream layout 3: English 33-cell cross (32 pegs, hole 4,4 -> win 4,4)"),
    ("french", 505, 8000000, "Upstream layout 0: French/European 37-cell (36 pegs, hole 4,3 -> win 4,5)"),
    ("asymmetric", 606, 8000000, "Upstream layout 2: Asymmetric 39-cell (38 pegs, hole 4,4 -> win 4,4)"),
    ("diamond", 707, 8000000, "Upstream layout 4: Diamond 41-cell (40 pegs, hole 4,4 -> win 4,4)"),
    ("german", 808, 8000000, "Upstream layout 1: German 45-cell cross (44 pegs, hole 4,4 -> win 4,4)"),
]

POLICIES = [
    ("baseline_greedy_center", "Greedy jump minimizing Manhattan distance to win target"),
    ("tas_backtrack_zobrist", "Bitboard backtracking DFS with failed-state transposition table and inward heuristic ordering"),
]


def sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def compile_driver(adapter_dir: Path, build_dir: Path) -> Path:
    build_dir.mkdir(parents=True, exist_ok=True)
    driver_c = adapter_dir / "driver.c"
    driver_bin = build_dir / "peg_sol_driver"

    cmd = [
        "nice", "-n", "10", "gcc", "-O2", "-std=c99",
        "-Wall", "-Wno-unused-function",
        "-I", str(adapter_dir),
        str(driver_c), "-o", str(driver_bin),
    ]
    subprocess.run(cmd, check=True)
    return driver_bin


def run_once(driver_bin: Path, scenario: str, seed: int, policy: str,
             node_limit: int) -> tuple[dict[str, Any], float]:
    t0 = time.perf_counter()
    proc = subprocess.run(
        ["nice", "-n", "10", str(driver_bin), scenario, str(seed), policy, str(node_limit)],
        check=True,
        capture_output=True,
        text=True,
    )
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    data = json.loads(proc.stdout)
    return data, round(elapsed_ms, 2)


def main() -> int:
    adapter_dir = Path(__file__).resolve().parent
    out_runs_dir = Path(os.environ.get("PEG_SOL_OUT_RUNS", str(adapter_dir / "runs")))
    build_dir = Path(os.environ.get("PEG_SOL_BUILD_DIR", str(adapter_dir / "build")))
    out_runs_dir.mkdir(parents=True, exist_ok=True)

    driver_bin = compile_driver(adapter_dir, build_dir)
    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    results: list[dict[str, Any]] = []
    for scenario, seed, node_limit, desc in SCENARIOS:
        for policy, policy_desc in POLICIES:
            run1, ms1 = run_once(driver_bin, scenario, seed, policy, node_limit)
            run2, ms2 = run_once(driver_bin, scenario, seed, policy, node_limit)

            a_hash1 = sha256_json(run1["actions"])
            a_hash2 = sha256_json(run2["actions"])

            def state_of(r: dict[str, Any]) -> dict[str, Any]:
                return {
                    "init_board_fnv1a64": r["init_board_fnv1a64"],
                    "final_board_fnv1a64": r["final_board_fnv1a64"],
                    "init_pegs": r["init_pegs"],
                    "remaining_pegs": r["remaining_pegs"],
                    "pegs_cleared": r["pegs_cleared"],
                    "final_score": r["final_score"],
                    "steps": r["steps"],
                    "win_target": r["win_target"],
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
                    f"{desc}; {policy} -> "
                    f"cleared={run1['pegs_cleared']}/{run1['init_pegs']-1}, "
                    f"rem={run1['remaining_pegs']}, nodes={run1['nodes_visited']}, "
                    f"stop={run1['stop_reason']}, solved={solved}"
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_url": UPSTREAM_URL,
                    "upstream_license": UPSTREAM_LICENSE,
                    "policy": policy,
                    "policy_description": policy_desc,
                    "scenario_description": desc,
                    "init_pegs": run1["init_pegs"],
                    "remaining_pegs": run1["remaining_pegs"],
                    "pegs_cleared": run1["pegs_cleared"],
                    "win_target": run1["win_target"],
                    "init_board_fnv1a64": run1["init_board_fnv1a64"],
                    "final_board_fnv1a64": run1["final_board_fnv1a64"],
                    "nodes_visited": run1["nodes_visited"],
                    "node_limit": node_limit,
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
                "policy": policy,
                "init_pegs": run1["init_pegs"],
                "remaining_pegs": run1["remaining_pegs"],
                "pegs_cleared": run1["pegs_cleared"],
                "steps": run1["steps"],
                "final_score": run1["final_score"],
                "nodes_visited": run1["nodes_visited"],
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
    (out_runs_dir / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
