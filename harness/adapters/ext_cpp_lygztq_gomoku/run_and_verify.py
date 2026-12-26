#!/usr/bin/env python3
"""Build, run, and double-run-verify ext_cpp_lygztq_gomoku (16 replays) on pro5kvrdma2."""
from __future__ import annotations

import hashlib
import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
ADAPTER_DIR = Path(__file__).resolve().parent
RUNS_DIR = ROOT / "submissions" / "runs"

GAME_ID = "ext_cpp_lygztq_gomoku"
COMMIT_SHA = "c833d4234291b9518a9fc2e6893a1380d927261a"
RNG_SEED = 20261226
REMOTE_HOST = "pro5kvrdma2"
REMOTE_WORK = "/dev/shm/gomoku_lygztq_work"
OPP_POLICY = "opp_tactical_1ply"

POSITIONS = [
    "pos01_center_direct",
    "pos02_diag_knight",
    "pos03_horizontal_tension",
    "pos04_offcenter_quad",
    "pos05_double_wing_cross",
    "pos06_edge_pressure",
    "pos07_asymmetric_fork",
    "pos08_central_diamond",
]

POLICIES = [
    ("baseline_greedy_1ply", "gomoku_baseline_greedy_1ply", "baseline"),
    ("tas_alphabeta_d3", "gomoku_tas_alphabeta_d3", "tas"),
]


def sha256_json(obj: object) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def run_remote(cmd: str) -> str:
    proc = subprocess.run(
        ["ssh", REMOTE_HOST, cmd],
        check=True,
        capture_output=True,
        text=True,
    )
    return proc.stdout


def main() -> None:
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    driver_src = ADAPTER_DIR / "driver.cpp"

    # Upload driver.cpp to pro5kvrdma2
    subprocess.run(
        ["scp", str(driver_src), f"{REMOTE_HOST}:{REMOTE_WORK}/driver.cpp"],
        check=True,
    )

    # Compile with -include stdexcept shim for g++ 11.4.0
    build_cmd = (
        f"cd {REMOTE_WORK} && "
        "nice -n 10 g++ -std=c++14 -O2 -include stdexcept "
        "-Iupstream/include "
        "driver.cpp "
        "upstream/src/cppgomoku/board.cpp "
        "upstream/src/cppgomoku/state.cpp "
        "upstream/src/cppgomoku/common.cpp "
        "-o gomoku_driver && "
        "./gomoku_driver --list"
    )
    pos_out = run_remote(build_cmd)
    print("Compiled cleanly on pro5kvrdma2. Positions:")
    print(pos_out.strip())

    # Execute all 16 matches twice on pro5kvrdma2 in one remote batch
    batch_lines = []
    for pos in POSITIONS:
        for pol_key, _, _ in POLICIES:
            batch_lines.append(f"nice -n 10 ./gomoku_driver {pos} {pol_key}")
    remote_script = f"cd {REMOTE_WORK} && " + " && ".join(batch_lines)

    run1_raw = run_remote(remote_script).strip().splitlines()
    run2_raw = run_remote(remote_script).strip().splitlines()
    assert len(run1_raw) == len(POSITIONS) * len(POLICIES)
    assert len(run2_raw) == len(run1_raw)

    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    results = []
    idx = 0
    for pos in POSITIONS:
        for pol_key, agent_id, file_tag in POLICIES:
            r1 = json.loads(run1_raw[idx])
            r2 = json.loads(run2_raw[idx])
            idx += 1

            a_hash_1 = sha256_json(r1["actions"])
            a_hash_2 = sha256_json(r2["actions"])
            s_hash_1 = sha256_json(
                {
                    "final_board": r1["final_board"],
                    "winner": r1["winner"],
                    "outcome": r1["outcome"],
                    "moves": r1["moves"],
                }
            )
            s_hash_2 = sha256_json(
                {
                    "final_board": r2["final_board"],
                    "winner": r2["winner"],
                    "outcome": r2["outcome"],
                    "moves": r2["moves"],
                }
            )
            d_hash_1 = sha256_json(
                {
                    "game_id": GAME_ID,
                    "commit_sha": COMMIT_SHA,
                    "level_id": pos,
                    "rng_seed": RNG_SEED,
                    "agent_id": agent_id,
                    "actions_sha256": a_hash_1,
                    "state_sha256": s_hash_1,
                }
            )
            d_hash_2 = sha256_json(
                {
                    "game_id": GAME_ID,
                    "commit_sha": COMMIT_SHA,
                    "level_id": pos,
                    "rng_seed": RNG_SEED,
                    "agent_id": agent_id,
                    "actions_sha256": a_hash_2,
                    "state_sha256": s_hash_2,
                }
            )

            match = (a_hash_1 == a_hash_2) and (s_hash_1 == s_hash_2) and (d_hash_1 == d_hash_2)
            assert match, f"Double-run mismatch for {pos} / {pol_key}"

            solved = bool(r1["solved"])
            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": pos,
                "rng_seed": RNG_SEED,
                "tick_rate_hz": 0,
                "actions": r1["actions"],
                "final_score": r1["final_score"],
                "frames_or_moves": r1["moves"],
                "metric_label": "agent_outcome_score",
                "higher_is_better": True,
                "solved": solved,
                "determinism_hash": d_hash_1,
                "actions_sha256": a_hash_1,
                "state_sha256": s_hash_1,
                "agent_id": agent_id,
                "verified_at": verified_at,
                "verified_double_run": True,
                "notes": (
                    f"{pos} ({r1['pos_desc']}): {agent_id} (Black) vs fixed {OPP_POLICY} (White) "
                    f"on 9x9 Gomoku (5-in-a-row, opening_plies={r1['opening_plies']}); "
                    f"outcome={r1['outcome']}, moves={r1['moves']}, double-run verified on {REMOTE_HOST}."
                ),
                "extra": {
                    "solved": solved,
                    "board_width": r1["board_width"],
                    "board_height": r1["board_height"],
                    "win_length": r1["win_length"],
                    "pos_id": pos,
                    "pos_desc": r1["pos_desc"],
                    "opening_plies": r1["opening_plies"],
                    "opening_moves": r1["opening_moves"],
                    "agent_policy": pol_key,
                    "opp_policy": OPP_POLICY,
                    "winner": r1["winner"],
                    "outcome": r1["outcome"],
                    "final_board": r1["final_board"],
                    "total_nodes_agent": r1["total_nodes_agent"],
                    "total_nodes_opp": r1["total_nodes_opp"],
                    "double_run_match": True,
                    "verify_host": REMOTE_HOST,
                    "move_players": r1["move_players"],
                    "move_scores": r1["move_scores"],
                    "move_nodes": r1["move_nodes"],
                },
            }

            fname = f"{GAME_ID}_{pos}_{file_tag}.json"
            out_path = RUNS_DIR / fname
            out_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")

            results.append(
                {
                    "file": fname,
                    "pos_id": pos,
                    "agent_id": agent_id,
                    "policy": pol_key,
                    "outcome": r1["outcome"],
                    "solved": solved,
                    "final_score": r1["final_score"],
                    "moves": r1["moves"],
                    "total_nodes_agent": r1["total_nodes_agent"],
                    "determinism_hash": d_hash_1,
                    "actions_sha256": a_hash_1,
                    "state_sha256": s_hash_1,
                    "double_run_match": True,
                }
            )
            print(
                f"  {fname}: {r1['outcome'].upper()} (solved={solved}, score={r1['final_score']}, "
                f"moves={r1['moves']}, nodes={r1['total_nodes_agent']}, match=True)"
            )

    summary = {
        "game_id": GAME_ID,
        "repo": "lygztq/gomoku",
        "repo_url": "https://github.com/lygztq/gomoku",
        "commit_sha": COMMIT_SHA,
        "license": "MIT",
        "verify_host": REMOTE_HOST,
        "verified_at": verified_at,
        "total_runs": len(results),
        "double_run_matches": sum(1 for x in results if x["double_run_match"]),
        "baseline_wins": sum(1 for x in results if x["policy"] == "baseline_greedy_1ply" and x["solved"]),
        "tas_wins": sum(1 for x in results if x["policy"] == "tas_alphabeta_d3" and x["solved"]),
        "runs": results,
    }
    (ADAPTER_DIR / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(
        f"\nSUMMARY: {summary['total_runs']} runs, "
        f"{summary['double_run_matches']}/{summary['total_runs']} double-run match, "
        f"baseline_wins={summary['baseline_wins']}/8, tas_wins={summary['tas_wins']}/8"
    )


if __name__ == "__main__":
    main()
