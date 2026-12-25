#!/usr/bin/env python3
"""Run deterministic Agduria headless evaluations, verify double-run SHA-256 & seed divergence."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
ADAPT = Path(__file__).resolve().parent
BIN = ADAPT / "agduria_headless"
RUNS_DIR = ROOT / "submissions" / "runs"

GAME_ID = "ext_agduria"
COMMIT_SHA = "92c20b10724dcd7ba6ca3ccbf794600d8df01b7c"
LEVEL_ID = "dungeon_entrance_hard_f8_k10"
MAX_STEPS = 400
CLEAR_TARGET = (
    "Reach Gnomish Mines (floor 8+) via stairs, kill 10+ monsters, "
    "and explore 100% of floor tiles within 400 steps"
)


def run_once(policy: str, seed: int, max_steps: int = MAX_STEPS) -> tuple[dict, str]:
    proc = subprocess.run(
        [str(BIN), "--policy", policy, "--seed", str(seed), "--max-steps", str(max_steps)],
        check=True,
        capture_output=True,
        text=True,
    )
    data = json.loads(proc.stdout)
    canonical = json.dumps(
        {
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "policy": data["policy"],
            "seed": data["seed"],
            "map_fnv1a": data["map_fnv1a"],
            "spawn": data["spawn"],
            "final_pos": data["final_pos"],
            "unique_floor_visited": data["unique_floor_visited"],
            "trace": data["trace"],
        },
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    digest = "sha256:" + hashlib.sha256(canonical).hexdigest()
    return data, digest


def build_replay(agent_id: str, seed: int, data: dict, digest: str, verified_double: bool, verified_at: str) -> dict:
    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": LEVEL_ID,
        "rng_seed": seed,
        "tick_rate_hz": 1,
        "actions": data["actions"],
        "final_score": float(data["unique_floor_visited"]),
        "frames_or_moves": int(data["steps_taken"]),
        "metric_label": "unique_floor_tiles_visited",
        "higher_is_better": True,
        "determinism_hash": digest,
        "agent_id": agent_id,
        "verified_at": verified_at,
        "verified_double_run": verified_double,
        "notes": (
            f"Hard target: {CLEAR_TARGET}. "
            f"solved={data['solved']} (kills={data['kills']}, max_floor={data['max_floor_reached']}, "
            f"coverage={data['floor_coverage_pct']:.2f}%, map_fnv1a={data['map_fnv1a']}). "
            "Upstream 92c20b10724d does not implement stair descent or combat; recorded honestly as solved=false."
        ),
        "extra": {
            "solved": bool(data["solved"]),
            "clear_target": CLEAR_TARGET,
            "level_width": data["level_width"],
            "level_height": data["level_height"],
            "map_fnv1a": data["map_fnv1a"],
            "spawn": data["spawn"],
            "final_pos": data["final_pos"],
            "total_floor_tiles": data["total_floor_tiles"],
            "total_corridor_tiles": data["total_corridor_tiles"],
            "total_passable_tiles": data["total_passable_tiles"],
            "unique_floor_visited": data["unique_floor_visited"],
            "unique_passable_visited": data["unique_passable_visited"],
            "floor_coverage_pct": data["floor_coverage_pct"],
            "pathed_moves": data["pathed_moves"],
            "blocked_attempts": data["blocked_attempts"],
            "kills": data["kills"],
            "max_floor_reached": data["max_floor_reached"],
            "miss_reason": "target_floor_and_kills_unreachable_in_upstream_92c20b10724d",
        },
    }


def main() -> int:
    verified_at = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    RUNS_DIR.mkdir(parents=True, exist_ok=True)

    # 1. baseline_noop on seed=42 (double-run verified)
    n1, nh1 = run_once("baseline_noop", 42)
    n2, nh2 = run_once("baseline_noop", 42)
    assert nh1 == nh2, f"baseline_noop non-deterministic: {nh1} != {nh2}"

    # 2. deterministic_explorer on seed=42 (double-run verified)
    e1, eh1 = run_once("deterministic_explorer", 42)
    e2, eh2 = run_once("deterministic_explorer", 42)
    assert eh1 == eh2, f"deterministic_explorer seed=42 non-deterministic: {eh1} != {eh2}"

    # 3. deterministic_explorer on seed=99 (divergence check + double-run verified)
    d1, dh1 = run_once("deterministic_explorer", 99)
    d2, dh2 = run_once("deterministic_explorer", 99)
    assert dh1 == dh2, f"deterministic_explorer seed=99 non-deterministic: {dh1} != {dh2}"
    seed_diverged = (eh1 != dh1) and (e1["map_fnv1a"] != d1["map_fnv1a"])

    runs_spec = [
        ("baseline_noop", 42, n1, nh1, "submissions/runs/ext_agduria_baseline_noop_seed42.json"),
        ("deterministic_explorer", 42, e1, eh1, "submissions/runs/ext_agduria_deterministic_explorer_seed42.json"),
        ("deterministic_explorer", 99, d1, dh1, "submissions/runs/ext_agduria_deterministic_explorer_seed99.json"),
    ]

    summary_runs = []
    for agent_id, seed, data, digest, rel_path in runs_spec:
        replay = build_replay(agent_id, seed, data, digest, True, verified_at)
        (ROOT / rel_path).write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
        summary_runs.append(
            {
                "agent_id": agent_id,
                "run_file": rel_path,
                "seed": seed,
                "solved": bool(data["solved"]),
                "max_floor_reached": data["max_floor_reached"],
                "kills": data["kills"],
                "unique_floor_visited": data["unique_floor_visited"],
                "total_floor_and_corridor": data["total_floor_tiles"] + data["total_corridor_tiles"],
                "floor_coverage_pct": data["floor_coverage_pct"],
                "steps_taken": data["steps_taken"],
                "pathed_moves": data["pathed_moves"],
                "map_fnv1a": data["map_fnv1a"],
                "spawn": data["spawn"],
                "final_pos": data["final_pos"],
                "determinism_hash": digest,
                "verified_double_run": True,
            }
        )

    summary = {
        "game_id": GAME_ID,
        "upstream": "https://github.com/paulpekkarinen/Agduria",
        "license": "MIT",
        "commit_sha": COMMIT_SHA,
        "engine": "Agduria (C++20 ASCII curses roguelike, headless curses stub + seeded det_rng.cpp)",
        "build": "g++ -O2 -std=c++20 -Wno-deprecated-declarations -Iharness/adapters/ext_agduria -I/tmp/open-tas-ext-batch14/Agduria/src",
        "clear_target": CLEAR_TARGET,
        "max_steps": MAX_STEPS,
        "all_double_run_verified": True,
        "seed_divergence_check": {
            "seed_a": 42,
            "seed_b": 99,
            "hash_a": eh1,
            "hash_b": dh1,
            "map_fnv1a_a": e1["map_fnv1a"],
            "map_fnv1a_b": d1["map_fnv1a"],
            "diverged": seed_diverged,
        },
        "verified_at": verified_at,
        "runs": summary_runs,
    }
    (ADAPT / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
