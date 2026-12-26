#!/usr/bin/env python3
"""Double-run verifier for ext_cpp_mancala_league (run on pro5kvrdma2)."""
import hashlib
import json
import os
import subprocess
import sys
from datetime import datetime, timezone

GAME_ID = "ext_cpp_mancala_league"
UPSTREAM_REPO = "https://github.com/alvaro0x404/mancala-league"
COMMIT_SHA = "6dba39b409eebd4c1aa231663044699d8b806370"
TAS_DEPTH = 8
OPP_DEPTH = 2
RNG_SEED = 20261226

POSITIONS = [
    "pos_01_standard_start",
    "pos_02_extra_turn_lead",
    "pos_03_capture_trap",
    "pos_04_asymmetric_heavy",
    "pos_05_near_store_jam",
    "pos_06_midgame_deficit",
    "pos_07_starvation_race",
    "pos_08_endgame_tension",
]

POLICIES = [
    ("baseline", "greedy_d1"),
    ("tas_solver", f"tas_alphabeta_d{TAS_DEPTH}"),
]


def sha256_prefixed(payload: str) -> str:
    return "sha256:" + hashlib.sha256(payload.encode("utf-8")).hexdigest()


def run_once(driver_path: str, pos_id: str, policy: str) -> dict:
    proc = subprocess.run(
        ["nice", "-n", "10", driver_path, pos_id, policy, str(TAS_DEPTH), str(OPP_DEPTH)],
        capture_output=True,
        text=True,
        check=True,
    )
    return json.loads(proc.stdout)


def canonical_state_payload(res: dict) -> str:
    return json.dumps(
        {
            "pos_id": res["pos_id"],
            "start_board": res["start_board"],
            "final_board": res["final_board"],
            "j1_score": res["j1_score"],
            "j2_score": res["j2_score"],
            "winner": res["winner"],
            "final_state": res["final_state"],
        },
        sort_keys=True,
        separators=(",", ":"),
    )


def main() -> int:
    work_dir = os.path.dirname(os.path.abspath(__file__))
    driver_path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(work_dir, "mancala_driver")
    out_dir = sys.argv[2] if len(sys.argv) > 2 else os.path.join(work_dir, "out_runs")
    os.makedirs(out_dir, exist_ok=True)

    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    verify_host = os.uname().nodename

    records = []
    summary_rows = []
    for pos_id in POSITIONS:
        for policy, agent_id in POLICIES:
            r1 = run_once(driver_path, pos_id, policy)
            r2 = run_once(driver_path, pos_id, policy)

            act1 = json.dumps(r1["actions"], separators=(",", ":"))
            act2 = json.dumps(r2["actions"], separators=(",", ":"))
            st1 = canonical_state_payload(r1)
            st2 = canonical_state_payload(r2)

            actions_sha1 = sha256_prefixed(act1)
            actions_sha2 = sha256_prefixed(act2)
            state_sha1 = sha256_prefixed(st1)
            state_sha2 = sha256_prefixed(st2)

            det_payload1 = json.dumps(
                {
                    "game_id": GAME_ID,
                    "commit_sha": COMMIT_SHA,
                    "level_id": pos_id,
                    "policy": policy,
                    "actions_sha256": actions_sha1,
                    "state_sha256": state_sha1,
                },
                sort_keys=True,
                separators=(",", ":"),
            )
            det_payload2 = json.dumps(
                {
                    "game_id": GAME_ID,
                    "commit_sha": COMMIT_SHA,
                    "level_id": pos_id,
                    "policy": policy,
                    "actions_sha256": actions_sha2,
                    "state_sha256": state_sha2,
                },
                sort_keys=True,
                separators=(",", ":"),
            )
            det_hash1 = sha256_prefixed(det_payload1)
            det_hash2 = sha256_prefixed(det_payload2)

            assert actions_sha1 == actions_sha2, f"actions mismatch on {pos_id}/{policy}"
            assert state_sha1 == state_sha2, f"state mismatch on {pos_id}/{policy}"
            assert det_hash1 == det_hash2, f"determinism hash mismatch on {pos_id}/{policy}"
            assert r1["final_state"] is True, f"non-final state on {pos_id}/{policy}"

            solved = bool(r1["solved"])
            score_diff = int(r1["score_diff"])

            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": pos_id,
                "rng_seed": RNG_SEED,
                "tick_rate_hz": 0,
                "actions": r1["actions"],
                "final_score": score_diff,
                "frames_or_moves": int(r1["moves"]),
                "metric_label": "store_diff_vs_opp",
                "higher_is_better": True,
                "solved": solved,
                "determinism_hash": det_hash1,
                "actions_sha256": actions_sha1,
                "state_sha256": state_sha1,
                "agent_id": agent_id,
                "verified_at": now_iso,
                "verified_double_run": True,
                "notes": (
                    f"alvaro0x404/mancala-league ({COMMIT_SHA[:12]}, MIT); "
                    f"pos={pos_id} ({r1['pos_desc']}), policy={policy} "
                    f"(vs opp_ab_d{OPP_DEPTH}), score={r1['j1_score']}-{r1['j2_score']} "
                    f"({r1['outcome']}), moves={r1['moves']}, double-run verified on {verify_host}."
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_commit": COMMIT_SHA,
                    "upstream_game": "Mancala (compilation_enviroment/GameState.h, GameState.cpp)",
                    "build_shim": (
                        "Standalone driver.cpp defines friend class SimulatorLink to initialize "
                        "valid 48-seed GameState instances without modifying upstream GameState.h/cpp."
                    ),
                    "solved": solved,
                    "pos_id": pos_id,
                    "pos_desc": r1["pos_desc"],
                    "policy": policy,
                    "tas_depth": TAS_DEPTH if policy == "tas_solver" else 1,
                    "opp_depth": OPP_DEPTH,
                    "opp_policy": f"opp_alphabeta_d{OPP_DEPTH}",
                    "start_board": r1["start_board"],
                    "final_board": r1["final_board"],
                    "j1_score": r1["j1_score"],
                    "j2_score": r1["j2_score"],
                    "score_diff": score_diff,
                    "winner": r1["winner"],
                    "outcome": r1["outcome"],
                    "move_players": r1["move_players"],
                    "nodes": r1["nodes"],
                    "solve_ms_run1": round(r1["solve_ms"], 3),
                    "solve_ms_run2": round(r2["solve_ms"], 3),
                    "double_run_hash_match": True,
                    "double_run_actions_match": True,
                    "double_run_state_match": True,
                    "verify_host": verify_host,
                },
            }

            fname = f"{GAME_ID}_{pos_id}_{policy}.json"
            with open(os.path.join(out_dir, fname), "w", encoding="utf-8") as f:
                json.dump(replay, f, indent=2)
                f.write("\n")

            records.append(fname)
            summary_rows.append(
                {
                    "pos_id": pos_id,
                    "policy": policy,
                    "agent_id": agent_id,
                    "j1_score": r1["j1_score"],
                    "j2_score": r1["j2_score"],
                    "score_diff": score_diff,
                    "outcome": r1["outcome"],
                    "solved": solved,
                    "moves": r1["moves"],
                    "nodes": r1["nodes"],
                    "solve_ms_run1": round(r1["solve_ms"], 3),
                    "solve_ms_run2": round(r2["solve_ms"], 3),
                    "determinism_hash": det_hash1,
                }
            )
            print(
                f"{pos_id:24s} {policy:11s} {r1['j1_score']:2d}-{r1['j2_score']:2d} "
                f"({r1['outcome']:4s}) diff={score_diff:+3d} moves={r1['moves']:2d} "
                f"nodes={r1['nodes']:7d} ms={r1['solve_ms']:.2f}/{r2['solve_ms']:.2f} OK"
            )

    baseline_rows = [r for r in summary_rows if r["policy"] == "baseline"]
    tas_rows = [r for r in summary_rows if r["policy"] == "tas_solver"]
    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "commit_sha": COMMIT_SHA,
        "license": "MIT",
        "verify_host": verify_host,
        "verified_at": now_iso,
        "total_runs": len(summary_rows),
        "verified_double_run_count": len(summary_rows),
        "baseline_wins": sum(1 for r in baseline_rows if r["solved"]),
        "baseline_avg_diff": round(sum(r["score_diff"] for r in baseline_rows) / len(baseline_rows), 3),
        "tas_wins": sum(1 for r in tas_rows if r["solved"]),
        "tas_avg_diff": round(sum(r["score_diff"] for r in tas_rows) / len(tas_rows), 3),
        "tas_depth": TAS_DEPTH,
        "opp_depth": OPP_DEPTH,
        "runs": summary_rows,
    }
    with open(os.path.join(out_dir, "summary.json"), "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)
        f.write("\n")
    print(
        f"DONE: {len(records)} replays verified. "
        f"baseline={summary['baseline_wins']}/8 wins (avg {summary['baseline_avg_diff']:+.2f}), "
        f"tas_solver={summary['tas_wins']}/8 wins (avg {summary['tas_avg_diff']:+.2f})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
