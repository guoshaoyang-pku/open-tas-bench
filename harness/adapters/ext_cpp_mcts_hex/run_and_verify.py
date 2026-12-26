#!/usr/bin/env python3
"""Run and double-verify ext_cpp_mcts_hex against unmodified patrikasvanagas/MCTS-Hex-CPP14 Board."""

import argparse
import datetime
import hashlib
import json
import subprocess
import sys
from pathlib import Path

GAME_ID = "ext_cpp_mcts_hex"
COMMIT_SHA = "d92ffadc73440b352d68553ee83caa933655fd1f"
REPO = "patrikasvanagas/MCTS-Hex-CPP14"
METRIC_LABEL = "win_efficiency_score (win: 1000 - blue_moves, loss: -blue_moves)"

SCENARIOS = [
    ("pos01_5x5_empty", 101),
    ("pos02_5x5_corner_race", 202),
    ("pos03_6x6_empty", 303),
    ("pos04_6x6_red_center", 404),
    ("pos05_7x7_empty", 505),
    ("pos06_7x7_mid_bridge", 606),
    ("pos07_7x7_red_pressure", 707),
    ("pos08_8x8_opening", 808),
]

POLICIES = [
    "baseline_mcts_low",
    "tas_mcts_high",
]


def sha256_prefixed(data: str) -> str:
    return "sha256:" + hashlib.sha256(data.encode("utf-8")).hexdigest()


def canonical_json(obj) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=True)


def run_driver(binary: str, scenario_id: str, policy: str) -> dict:
    proc = subprocess.run(
        ["nice", "-n", "10", binary, scenario_id, policy],
        capture_output=True,
        text=True,
        check=True,
        timeout=120,
    )
    return json.loads(proc.stdout)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--binary", required=True, help="Path to compiled mcts_hex_driver binary")
    parser.add_argument("--out-runs", required=True, help="Directory for replay JSON outputs")
    parser.add_argument("--summary-out", required=True, help="Path to summary.json output")
    args = parser.parse_args()

    out_runs = Path(args.out_runs)
    out_runs.mkdir(parents=True, exist_ok=True)
    summary_out = Path(args.summary_out)
    summary_out.parent.mkdir(parents=True, exist_ok=True)

    verified_at = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows = []
    all_ok = True

    for scenario_id, seed in SCENARIOS:
        for policy in POLICIES:
            r1 = run_driver(args.binary, scenario_id, policy)
            r2 = run_driver(args.binary, scenario_id, policy)

            actions_sha1 = sha256_prefixed(canonical_json(r1["actions"]))
            actions_sha2 = sha256_prefixed(canonical_json(r2["actions"]))

            state_payload_1 = {
                "scenario_id": r1["scenario_id"],
                "board_size": r1["board_size"],
                "presets": r1["presets"],
                "winner": r1["winner"],
                "solved": r1["solved"],
                "blue_moves": r1["blue_moves"],
                "red_moves": r1["red_moves"],
                "total_plies": r1["total_plies"],
                "final_score": r1["final_score"],
                "final_board": r1["final_board"],
            }
            state_payload_2 = {
                "scenario_id": r2["scenario_id"],
                "board_size": r2["board_size"],
                "presets": r2["presets"],
                "winner": r2["winner"],
                "solved": r2["solved"],
                "blue_moves": r2["blue_moves"],
                "red_moves": r2["red_moves"],
                "total_plies": r2["total_plies"],
                "final_score": r2["final_score"],
                "final_board": r2["final_board"],
            }
            state_sha1 = sha256_prefixed(canonical_json(state_payload_1))
            state_sha2 = sha256_prefixed(canonical_json(state_payload_2))

            det_payload_1 = {
                "scenario_id": scenario_id,
                "seed": seed,
                "policy": policy,
                "actions_sha256": actions_sha1,
                "state_sha256": state_sha1,
            }
            det_payload_2 = {
                "scenario_id": scenario_id,
                "seed": seed,
                "policy": policy,
                "actions_sha256": actions_sha2,
                "state_sha256": state_sha2,
            }
            det_hash1 = sha256_prefixed(canonical_json(det_payload_1))
            det_hash2 = sha256_prefixed(canonical_json(det_payload_2))

            double_ok = (
                det_hash1 == det_hash2
                and actions_sha1 == actions_sha2
                and state_sha1 == state_sha2
            )
            if not double_ok:
                all_ok = False
                print(
                    f"DETERMINISM MISMATCH: {scenario_id} {policy}!",
                    file=sys.stderr,
                )

            solved = bool(r1["solved"])
            level_id = f"{scenario_id}__{policy}"
            fname = f"{GAME_ID}_{scenario_id}_{policy}.json"

            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": level_id,
                "rng_seed": seed,
                "tick_rate_hz": 0,
                "final_score": float(r1["final_score"]),
                "frames_or_moves": int(r1["blue_moves"]),
                "metric_label": METRIC_LABEL,
                "higher_is_better": True,
                "solved": solved,
                "determinism_hash": det_hash1,
                "agent_id": policy,
                "verified_at": verified_at,
                "verified_double_run": double_ok,
                "notes": (
                    f"{REPO} {scenario_id} ({r1['board_size']}x{r1['board_size']}, seed={seed}, "
                    f"presets={len(r1['presets'])}, opponent=red_dijkstra_blocker). "
                    f"Policy={policy} (iters={r1['iterations_per_move']}, C={r1['c_uct']}); "
                    f"winner={r1['winner']}; solved={solved}; blue_moves={r1['blue_moves']}; "
                    f"red_moves={r1['red_moves']}; total_plies={r1['total_plies']}; "
                    f"final_score={r1['final_score']}."
                ),
                "actions": r1["actions"],
                "extra": {
                    "solved": solved,
                    "scenario_id": scenario_id,
                    "board_size": r1["board_size"],
                    "policy": policy,
                    "opponent": "red_dijkstra_blocker",
                    "iterations_per_move": r1["iterations_per_move"],
                    "c_uct": r1["c_uct"],
                    "winner": r1["winner"],
                    "blue_moves": r1["blue_moves"],
                    "red_moves": r1["red_moves"],
                    "total_plies": r1["total_plies"],
                    "final_score": r1["final_score"],
                    "presets": r1["presets"],
                    "final_board": r1["final_board"],
                    "elapsed_us_run1": r1["elapsed_us"],
                    "elapsed_us_run2": r2["elapsed_us"],
                    "actions_sha256": actions_sha1,
                    "state_sha256": state_sha1,
                },
            }

            (out_runs / fname).write_text(
                json.dumps(replay, indent=2, ensure_ascii=True) + "\n",
                encoding="utf-8",
            )
            rows.append(
                {
                    "filename": fname,
                    "scenario_id": scenario_id,
                    "board_size": r1["board_size"],
                    "rng_seed": seed,
                    "policy": policy,
                    "iterations_per_move": r1["iterations_per_move"],
                    "winner": r1["winner"],
                    "solved": solved,
                    "blue_moves": r1["blue_moves"],
                    "red_moves": r1["red_moves"],
                    "total_plies": r1["total_plies"],
                    "final_score": r1["final_score"],
                    "verified_double_run": double_ok,
                    "determinism_hash": det_hash1,
                    "actions_sha256": actions_sha1,
                    "state_sha256": state_sha1,
                    "elapsed_us_run1": r1["elapsed_us"],
                    "elapsed_us_run2": r2["elapsed_us"],
                }
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": REPO,
        "upstream_url": f"https://github.com/{REPO}",
        "commit_sha": COMMIT_SHA,
        "license": "MIT",
        "opponent": "red_dijkstra_blocker",
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "total_runs": len(rows),
        "solved_runs": sum(1 for r in rows if r["solved"]),
        "baseline_solved": sum(1 for r in rows if r["policy"] == "baseline_mcts_low" and r["solved"]),
        "tas_solved": sum(1 for r in rows if r["policy"] == "tas_mcts_high" and r["solved"]),
        "double_run_all_match": all_ok,
        "verified_at": verified_at,
        "runs": rows,
    }
    summary_out.write_text(
        json.dumps(summary, indent=2, ensure_ascii=True) + "\n",
        encoding="utf-8",
    )
    print(
        f"Completed {len(rows)} runs. solved={summary['solved_runs']}/{len(rows)} "
        f"(baseline={summary['baseline_solved']}/8, tas={summary['tas_solved']}/8) "
        f"double_run_all_match={all_ok}"
    )
    if not all_ok:
        sys.exit(1)


if __name__ == "__main__":
    main()
