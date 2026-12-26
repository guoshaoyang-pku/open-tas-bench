#!/usr/bin/env python3
"""Run and double-run verify ext_cpp_maxcohen_battleship (maxcohen31/Battleship) benchmark suite."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import subprocess
import sys
from pathlib import Path

GAME_ID = "ext_cpp_maxcohen_battleship"
COMMIT_SHA = "b4089a6cfdab0e12cd992f52d67a481da885500e"
RNG_SEED = 107
SHOT_BUDGET = 55
BASE_AGENT = "linear_scan"
TAS_AGENT = "prob_density_tas"

# Format: "D:r,c,dir;S:r,c,dir;B:r,c,dir;C:r,c,dir" (D=2, S=3, B=4, C=5; total 14 cells)
SCENARIOS = [
    {"id": "l01_north_cluster", "layout": "D:0,1,h;S:1,5,h;B:2,0,h;C:3,4,h"},
    {"id": "l02_south_cluster", "layout": "D:6,2,h;S:7,6,h;B:8,1,h;C:9,4,h"},
    {"id": "l03_perimeter_edges", "layout": "D:0,0,h;S:0,9,v;B:9,0,h;C:3,0,v"},
    {"id": "l04_center_cross", "layout": "D:4,4,h;S:3,6,v;B:5,2,h;C:2,2,h"},
    {"id": "l05_diagonal_spread", "layout": "D:0,0,h;S:2,2,v;B:5,4,h;C:7,5,h"},
    {"id": "l06_anti_diagonal", "layout": "D:0,8,h;S:2,7,v;B:5,3,v;C:9,0,h"},
    {"id": "l07_vertical_columns", "layout": "D:1,1,v;S:4,3,v;B:2,6,v;C:5,8,v"},
    {"id": "l08_corners_mixed", "layout": "D:0,8,v;S:9,7,h;B:4,0,v;C:2,4,h"},
]


def sha256_json(obj: object) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def run_driver(bin_path: str, sc: dict, agent: str) -> dict:
    cmd = [
        bin_path,
        "--layout", sc["layout"],
        "--agent", agent,
        "--budget", str(SHOT_BUDGET),
        "--seed", str(RNG_SEED),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=True)
    return json.loads(proc.stdout.strip())


def canonical_core(d: dict) -> dict:
    return {
        "board_size": d["board_size"],
        "agent": d["agent"],
        "seed": d["seed"],
        "budget": d["budget"],
        "layout": d["layout"],
        "total_ship_cells": d["total_ship_cells"],
        "shots_used": d["shots_used"],
        "hits": d["hits"],
        "misses": d["misses"],
        "ships_sunk": d["ships_sunk"],
        "remaining_ship_cells": d["remaining_ship_cells"],
        "solved": d["solved"],
        "final_score": d["final_score"],
        "actions": d["actions"],
        "outcomes": d["outcomes"],
        "final_board": d["final_board"],
    }


def main() -> int:
    bin_path = sys.argv[1]
    out_dir = Path(sys.argv[2])
    out_dir.mkdir(parents=True, exist_ok=True)
    now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    summary_rows = []
    for sc in SCENARIOS:
        for agent in [BASE_AGENT, TAS_AGENT]:
            r1 = run_driver(bin_path, sc, agent)
            r2 = run_driver(bin_path, sc, agent)

            h1 = sha256_json(canonical_core(r1))
            h2 = sha256_json(canonical_core(r2))
            a1 = sha256_json(r1["actions"])
            a2 = sha256_json(r2["actions"])
            s1 = sha256_json({
                "final_board": r1["final_board"],
                "solved": r1["solved"],
                "hits": r1["hits"],
                "misses": r1["misses"],
                "ships_sunk": r1["ships_sunk"],
            })
            s2 = sha256_json({
                "final_board": r2["final_board"],
                "solved": r2["solved"],
                "hits": r2["hits"],
                "misses": r2["misses"],
                "ships_sunk": r2["ships_sunk"],
            })

            if not (h1 == h2 and a1 == a2 and s1 == s2):
                raise RuntimeError(f"NONDETERMINISM on {sc['id']} / {agent}: h1={h1} h2={h2}")

            solved = bool(r1["solved"])
            fname = f"{GAME_ID}_{agent}_{sc['id']}.json"
            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": sc["id"],
                "rng_seed": RNG_SEED,
                "tick_rate_hz": 0,
                "actions": r1["actions"],
                "final_score": int(r1["final_score"]),
                "solved": solved,
                "frames_or_moves": int(r1["shots_used"]),
                "metric_label": "clear_efficiency_score",
                "higher_is_better": True,
                "determinism_hash": h1,
                "agent_id": agent,
                "verified_at": now_iso,
                "verified_double_run": True,
                "notes": (
                    f"10x10 Battleship ({sc['id']}), {agent}, budget={SHOT_BUDGET}, "
                    f"seed={RNG_SEED}, {'CLEARED' if solved else 'UNSOLVED'} "
                    f"in {r1['shots_used']} shots ({r1['hits']}/14 hits, {r1['ships_sunk']}/4 sunk, score={r1['final_score']})."
                ),
                "extra": {
                    "solved": solved,
                    "actions_sha256": a1,
                    "state_sha256": s1,
                    "board_size": r1["board_size"],
                    "agent": agent,
                    "layout": r1["layout"],
                    "shot_budget": SHOT_BUDGET,
                    "total_ship_cells": r1["total_ship_cells"],
                    "shots_used": r1["shots_used"],
                    "hits": r1["hits"],
                    "misses": r1["misses"],
                    "ships_sunk": r1["ships_sunk"],
                    "remaining_ship_cells": r1["remaining_ship_cells"],
                    "outcomes": r1["outcomes"],
                    "final_board": r1["final_board"],
                    "wall_ms_run1": r1["wall_ms"],
                    "wall_ms_run2": r2["wall_ms"],
                    "shim_notes": "Zero-edit include of src/Battleship.cpp (#define main upstream_main); upstream place_ship() and strike() driven via std::cin/std::cout stringstream redirection; random_turn() unused.",
                },
            }
            (out_dir / fname).write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
            summary_rows.append({
                "file": fname,
                "scenario": sc["id"],
                "agent": agent,
                "solved": solved,
                "final_score": replay["final_score"],
                "shots_used": r1["shots_used"],
                "hits": r1["hits"],
                "misses": r1["misses"],
                "ships_sunk": r1["ships_sunk"],
                "remaining_ship_cells": r1["remaining_ship_cells"],
                "determinism_hash": h1,
                "actions_sha256": a1,
                "state_sha256": s1,
                "wall_ms_run1": r1["wall_ms"],
                "wall_ms_run2": r2["wall_ms"],
            })
            print(
                f"[OK] {fname}: {'SOLVED' if solved else 'UNSOLVED'} "
                f"shots={r1['shots_used']} hits={r1['hits']}/14 sunk={r1['ships_sunk']}/4 "
                f"score={replay['final_score']} hash={h1[:23]}..."
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": "https://github.com/maxcohen31/Battleship",
        "license": "MIT",
        "commit_sha": COMMIT_SHA,
        "rng_seed": RNG_SEED,
        "shot_budget": SHOT_BUDGET,
        "baseline": BASE_AGENT,
        "tas_policy": TAS_AGENT,
        "double_run_verified": True,
        "total_runs": len(summary_rows),
        "baseline_solved": sum(1 for r in summary_rows if r["agent"] == BASE_AGENT and r["solved"]),
        "baseline_total": sum(1 for r in summary_rows if r["agent"] == BASE_AGENT),
        "tas_solved": sum(1 for r in summary_rows if r["agent"] == TAS_AGENT and r["solved"]),
        "tas_total": sum(1 for r in summary_rows if r["agent"] == TAS_AGENT),
        "runs": summary_rows,
    }
    (out_dir / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(
        f"SUMMARY: {BASE_AGENT} {summary['baseline_solved']}/{summary['baseline_total']} | "
        f"{TAS_AGENT} {summary['tas_solved']}/{summary['tas_total']} | double_run=100%"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
