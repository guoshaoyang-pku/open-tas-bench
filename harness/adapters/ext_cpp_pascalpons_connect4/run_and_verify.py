#!/usr/bin/env python3
"""Run and double-run-verify ext_cpp_pascalpons_connect4 (16 replays: 8 positions x 2 policies) on pro5kvrdma2."""
from __future__ import annotations

import hashlib
import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
ADAPTER_DIR = Path(__file__).resolve().parent
RUNS_DIR = ROOT / "submissions" / "runs"

GAME_ID = "ext_cpp_pascalpons_connect4"
COMMIT_SHA = "d6ba50d8aaf2308c769d9bf2abd42d90f34baf41"
RNG_SEED = 20261226
REMOTE_HOST = "pro5kvrdma2"
REMOTE_WORK = "/dev/shm/pascalpons_c4_work"
OPP_POLICY = "opp_tactical_1ply"

POSITIONS = [
    "pos01_center_stack_draw",
    "pos02_center_stack_win",
    "pos03_right_wing_defense",
    "pos04_diag_weave_a",
    "pos05_diag_weave_b",
    "pos06_flat_midgame",
    "pos07_low_tactic",
    "pos08_endgame_fork",
]

POLICIES = [
    ("baseline_greedy_1ply", "c4_baseline_greedy_1ply", "baseline"),
    ("exact_solver", "c4_tas_exact_solver", "tas"),
]


def sha256_json(obj: object) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def run_remote_match(pos_id: str, agent_policy: str) -> dict:
    cmd = [
        "ssh",
        REMOTE_HOST,
        f"cd {REMOTE_WORK} && nice -n 10 ./pascalpons_c4_driver {pos_id} {agent_policy}",
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, check=True)
    line = res.stdout.strip().splitlines()[-1]
    return json.loads(line)


def compute_hashes(data: dict, agent_id: str) -> tuple[str, str, str]:
    actions_sha = sha256_json(data["actions"])
    state_sha = sha256_json({
        "final_board": data["final_board"],
        "winner": data["winner"],
        "outcome": data["outcome"],
        "final_score": data["final_score"],
        "frames_or_moves": data["frames_or_moves"],
    })
    det_sha = sha256_json({
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": data["pos_id"],
        "agent_id": agent_id,
        "rng_seed": RNG_SEED,
        "actions": data["actions"],
        "final_board": data["final_board"],
        "winner": data["winner"],
        "final_score": data["final_score"],
        "frames_or_moves": data["frames_or_moves"],
    })
    return det_sha, actions_sha, state_sha


def main() -> int:
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows = []

    for pos_id in POSITIONS:
        for agent_policy, agent_id, policy_tag in POLICIES:
            r1 = run_remote_match(pos_id, agent_policy)
            r2 = run_remote_match(pos_id, agent_policy)

            h1_det, h1_act, h1_state = compute_hashes(r1, agent_id)
            h2_det, h2_act, h2_state = compute_hashes(r2, agent_id)

            if (h1_det, h1_act, h1_state) != (h2_det, h2_act, h2_state):
                raise RuntimeError(
                    f"Determinism mismatch for {pos_id}/{agent_policy}: "
                    f"run1={(h1_det, h1_act, h1_state)} run2={(h2_det, h2_act, h2_state)}"
                )

            solved = bool(r1["winner"] == 1)
            assert solved == bool(r1["solved"]), "solved mismatch"

            filename = f"{GAME_ID}_{pos_id}_{policy_tag}.json"
            out_path = RUNS_DIR / filename

            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": pos_id,
                "rng_seed": RNG_SEED,
                "tick_rate_hz": 0,
                "actions": r1["actions"],
                "final_score": r1["final_score"],
                "frames_or_moves": r1["frames_or_moves"],
                "metric_label": "agent_outcome_score",
                "higher_is_better": True,
                "solved": solved,
                "determinism_hash": h1_det,
                "actions_sha256": h1_act,
                "state_sha256": h1_state,
                "agent_id": agent_id,
                "verified_at": verified_at,
                "verified_double_run": True,
                "notes": (
                    f"{pos_id} ({r1['pos_desc']}): {agent_id} (X) vs fixed {OPP_POLICY} (O) "
                    f"on 7x6 Connect 4 (opening={r1['opening_seq']}); outcome={r1['outcome']}, "
                    f"moves={r1['frames_or_moves']}, double-run verified on {REMOTE_HOST}."
                ),
                "extra": {
                    "solved": solved,
                    "board_width": r1["board_width"],
                    "board_height": r1["board_height"],
                    "pos_id": pos_id,
                    "pos_desc": r1["pos_desc"],
                    "opening_seq": r1["opening_seq"],
                    "opening_plies": r1["opening_plies"],
                    "agent_policy": agent_policy,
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

            out_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")

            rows.append({
                "file": filename,
                "pos_id": pos_id,
                "opening_seq": r1["opening_seq"],
                "opening_plies": r1["opening_plies"],
                "policy": agent_id,
                "tag": policy_tag,
                "outcome": r1["outcome"],
                "solved": solved,
                "final_score": r1["final_score"],
                "moves": r1["frames_or_moves"],
                "agent_nodes": r1["total_nodes_agent"],
                "opp_nodes": r1["total_nodes_opp"],
                "determinism_hash": h1_det,
                "actions_sha256": h1_act,
                "state_sha256": h1_state,
            })
            print(
                f"[OK] {filename} | {r1['outcome']:4s} | solved={str(solved):5s} | "
                f"moves={r1['frames_or_moves']:2d} | nodes={r1['total_nodes_agent']:7d} | "
                f"det={h1_det[:20]}..."
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": "https://github.com/PascalPons/connect4",
        "commit_sha": COMMIT_SHA,
        "license": "AGPL-3.0",
        "verify_host": REMOTE_HOST,
        "opponent_policy": OPP_POLICY,
        "rng_seed": RNG_SEED,
        "total_runs": len(rows),
        "double_run_matched": len(rows),
        "baseline_wins": sum(1 for r in rows if r["tag"] == "baseline" and r["solved"]),
        "tas_wins": sum(1 for r in rows if r["tag"] == "tas" and r["solved"]),
        "verified_at": verified_at,
        "runs": rows,
    }
    (ADAPTER_DIR / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(
        f"\nDONE: {len(rows)}/16 double-run verified | "
        f"baseline wins: {summary['baseline_wins']}/8 | "
        f"TAS wins: {summary['tas_wins']}/8"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
