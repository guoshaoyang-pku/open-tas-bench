#!/usr/bin/env python3
"""Build, solve, and double-run verify ext_c_sokoban_cli (danroxha/sokoban-cli)."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import subprocess
import sys
from pathlib import Path

GAME_ID = "ext_c_sokoban_cli"
COMMIT_SHA = "53e31ddcb6df111c5998f56a71fcd8653982e180"
REPO_URL = "https://github.com/danroxha/sokoban-cli"

LEVELS = [
    ("level_1_1", "world/level_1/level_1_1.map"),
    ("level_1_2", "world/level_1/level_1_2.map"),
    ("level_1_3", "world/level_1/level_1_3.map"),
    ("level_1_4", "world/level_1/level_1_4.map"),
    ("level_1_5", "world/level_1/level_1_5.map"),
    ("level_1_7", "world/level_1/level_1_7.map"),
    ("level_2_1", "world/level_2/level_2_1.map"),
    ("level_2_2", "world/level_2/level_2_2.map"),
]

POLICIES = [
    ("bfs_greedy_baseline", 2000),
    ("astar_deadlock_tas", 500000),
]


def sha256_pref(s: str) -> str:
    return "sha256:" + hashlib.sha256(s.encode("utf-8")).hexdigest()


def run_cmd(cmd: list[str], cwd: Path) -> str:
    p = subprocess.run(cmd, cwd=cwd, text=True, capture_output=True)
    if p.returncode != 0:
        raise RuntimeError(f"cmd failed ({p.returncode}): {' '.join(cmd)}\nstderr:\n{p.stderr}")
    return p.stdout


def main() -> int:
    work = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/dev/shm/sokoban_cli_work")
    upstream = work / "upstream"
    out_dir = work / "out"
    out_dir.mkdir(parents=True, exist_ok=True)

    # Compile headless upstream C verifier + C++17 solver
    print("Compiling headless_replay (gcc -O2)...", flush=True)
    run_cmd(
        ["nice", "-n", "10", "gcc", "-O2", "-Wall", "-Wextra",
         "-I.", "-Iupstream", "headless_replay.c", "-o", "headless_replay"],
        cwd=work,
    )
    print("Compiling solver (g++ -std=c++17 -O2)...", flush=True)
    run_cmd(
        ["nice", "-n", "10", "g++", "-std=c++17", "-O2", "-Wall", "-Wextra",
         "solver.cpp", "-o", "solver"],
        cwd=work,
    )

    verified_at = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows = []
    replays_written = []

    for level_id, rel_map in LEVELS:
        map_path = upstream / rel_map
        for policy_id, budget in POLICIES:
            print(f"Solving {level_id} / {policy_id} (budget={budget})...", flush=True)
            s_out = run_cmd(
                ["nice", "-n", "10", str(work / "solver"), str(map_path), policy_id, str(budget)],
                cwd=work,
            )
            sdata = json.loads(s_out)
            actions_str = sdata["actions"]

            # Double-run verification strictly through unmodified upstream C simulation functions
            v1_raw = run_cmd(
                ["nice", "-n", "10", str(work / "headless_replay"), str(map_path), actions_str],
                cwd=work,
            )
            v2_raw = run_cmd(
                ["nice", "-n", "10", str(work / "headless_replay"), str(map_path), actions_str],
                cwd=work,
            )
            v1 = json.loads(v1_raw)
            v2 = json.loads(v2_raw)
            assert v1 == v2, f"Double-run mismatch for {level_id}/{policy_id}"

            actions_list = list(actions_str)
            actions_sha = sha256_pref(json.dumps(actions_list, separators=(",", ":")))
            state_sha = sha256_pref(json.dumps(v1, sort_keys=True, separators=(",", ":")))
            det_payload = {
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": level_id,
                "policy_id": policy_id,
                "rng_seed": 0,
                "actions_sha256": actions_sha,
                "state_sha256": state_sha,
                "solved": v1["solved"],
                "moves": v1["moves"],
                "pushes": v1["pushes"],
            }
            det_hash = sha256_pref(json.dumps(det_payload, sort_keys=True, separators=(",", ":")))
            # Verify double-run hash equality explicitly
            det_hash_2 = sha256_pref(json.dumps({
                **det_payload,
                "state_sha256": sha256_pref(json.dumps(v2, sort_keys=True, separators=(",", ":"))),
                "solved": v2["solved"],
                "moves": v2["moves"],
                "pushes": v2["pushes"],
            }, sort_keys=True, separators=(",", ":")))
            assert det_hash == det_hash_2, f"Determinism hash mismatch for {level_id}/{policy_id}"

            solved = bool(v1["solved"])
            moves = int(v1["moves"])
            pushes = int(v1["pushes"])
            on_goal = int(v1["boxes_on_goal"])
            total_boxes = int(v1["total_boxes"])
            budget_exceeded = bool(sdata["budget_exceeded"])
            # Ensure solved runs always rank better than unsolved runs
            final_score = moves if solved else (1_000_000 + (total_boxes - on_goal) * 1000 + moves)

            fname = f"{GAME_ID}_{level_id}_{policy_id}.json"
            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": level_id,
                "rng_seed": 0,
                "tick_rate_hz": 0,
                "actions": actions_list,
                "final_score": final_score,
                "frames_or_moves": moves,
                "metric_label": "moves (lower is better; unsolved penalized)",
                "higher_is_better": False,
                "solved": solved,
                "determinism_hash": det_hash,
                "actions_sha256": actions_sha,
                "state_sha256": state_sha,
                "agent_id": policy_id,
                "verified_at": verified_at,
                "verified_double_run": True,
                "notes": (
                    f"danroxha/sokoban-cli ({rel_map}) verified via headless C shim over "
                    "unmodified src/move.h + src/logic.h"
                ),
                "extra": {
                    "solved": solved,
                    "budget_exceeded": budget_exceeded,
                    "moves": moves,
                    "pushes": pushes,
                    "noop_moves": v1["noop_moves"],
                    "boxes_on_goal": on_goal,
                    "total_boxes": total_boxes,
                    "expanded_nodes": sdata["expanded"],
                    "search_budget": budget,
                    "upstream_map": rel_map,
                    "repo_url": REPO_URL,
                    "license": "MIT",
                    "double_run_match": True,
                    "actions_sha256": actions_sha,
                    "state_sha256": state_sha,
                    "final_player": v1["player"],
                    "final_boxes": v1["boxes"],
                },
            }
            (out_dir / fname).write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
            replays_written.append(fname)
            rows.append({
                "file": fname,
                "level_id": level_id,
                "policy": policy_id,
                "solved": solved,
                "budget_exceeded": budget_exceeded,
                "moves": moves,
                "pushes": pushes,
                "boxes_on_goal": on_goal,
                "total_boxes": total_boxes,
                "expanded": sdata["expanded"],
                "final_score": final_score,
                "determinism_hash": det_hash,
                "actions_sha256": actions_sha,
                "state_sha256": state_sha,
            })

    summary = {
        "game_id": GAME_ID,
        "repo_url": REPO_URL,
        "commit_sha": COMMIT_SHA,
        "license": "MIT",
        "verified_at": verified_at,
        "total_runs": len(rows),
        "solved_count": sum(1 for r in rows if r["solved"]),
        "double_run_pass": len(rows),
        "runs": rows,
    }
    (out_dir / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"DONE: {len(rows)} replays, {summary['solved_count']}/{len(rows)} solved, 100% double-run match.", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
