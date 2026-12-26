#!/usr/bin/env python3
"""Run and double-run-verify ext_cpp_eyad_connect4 (16 replays: 8 openings x 2 agents) on pro5kvrdma2."""
from __future__ import annotations

import hashlib
import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
ADAPTER_DIR = Path(__file__).resolve().parent
RUNS_DIR = ROOT / "submissions" / "runs"

GAME_ID = "ext_cpp_eyad_connect4"
COMMIT_SHA = "c5dc644290c6412caece361e89bb57988bbe22d0"
UPSTREAM_REPO = "https://github.com/Eyad1-dev/connect4-ai"
RNG_SEED = 20261226
REMOTE_HOST = "pro5kvrdma2"
REMOTE_WORK = "/dev/shm/eyad_c4_tas"
OPP_DEPTH = 2
OPP_POLICY = "opp_alphabeta_d2"

OPENINGS = [
    "open_01_empty",
    "open_02_center_duel",
    "open_03_off_center",
    "open_04_left_wing",
    "open_05_right_wing",
    "open_06_diag_weave",
    "open_07_wide_flanks",
    "open_08_mid_stack",
]

AGENTS = [
    (1, "baseline_alphabeta_d1", "baseline"),
    (6, "tas_alphabeta_d6", "tas_solver"),
]


def sha256_json(obj: object) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def run_remote_match(opening_id: str, agent_depth: int) -> dict:
    cmd = [
        "ssh",
        REMOTE_HOST,
        f"cd {REMOTE_WORK} && nice -n 10 ./eyad_c4_driver {opening_id} {agent_depth} {OPP_DEPTH}",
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

    for opening_id in OPENINGS:
        for agent_depth, agent_id, policy_tag in AGENTS:
            r1 = run_remote_match(opening_id, agent_depth)
            r2 = run_remote_match(opening_id, agent_depth)

            h1_det, h1_act, h1_state = compute_hashes(r1, agent_id)
            h2_det, h2_act, h2_state = compute_hashes(r2, agent_id)

            if (h1_det, h1_act, h1_state) != (h2_det, h2_act, h2_state):
                raise RuntimeError(
                    f"Determinism mismatch for {opening_id}/{policy_tag}: "
                    f"run1={(h1_det, h1_act, h1_state)} run2={(h2_det, h2_act, h2_state)}"
                )

            solved = bool(r1["winner"] == 1)
            assert solved == bool(r1["solved"]), "solved mismatch"

            filename = f"{GAME_ID}_{opening_id}_{policy_tag}.json"
            out_path = RUNS_DIR / filename

            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": opening_id,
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
                    f"Eyad1-dev/connect4-ai ({COMMIT_SHA[:12]}, MIT); "
                    f"opening={opening_id} ({r1['pos_desc']}), "
                    f"policy={policy_tag} (depth={agent_depth} vs opp depth={OPP_DEPTH}), "
                    f"outcome={r1['outcome']}, moves={r1['frames_or_moves']}, "
                    f"double-run verified on {REMOTE_HOST}."
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_commit": COMMIT_SHA,
                    "upstream_game": "Connect Four (src/board.cpp, src/wincheck.cpp, src/ai.cpp)",
                    "build_shim": "Linked with -Wl,--wrap=time (fixed epoch 1700000000) for deterministic initZobrist(); silenced cout during getBestMove().",
                    "solved": solved,
                    "board_width": r1["board_width"],
                    "board_height": r1["board_height"],
                    "pos_id": opening_id,
                    "pos_desc": r1["pos_desc"],
                    "opening_seq": r1["opening_seq"],
                    "opening_plies": r1["opening_plies"],
                    "agent_depth": agent_depth,
                    "opp_depth": OPP_DEPTH,
                    "opp_policy": OPP_POLICY,
                    "policy": policy_tag,
                    "winner": r1["winner"],
                    "outcome": r1["outcome"],
                    "final_board": r1["final_board"],
                    "move_players": r1["move_players"],
                    "solve_ms_run1": r1["solve_ms"],
                    "solve_ms_run2": r2["solve_ms"],
                    "double_run_hash_match": True,
                    "double_run_actions_match": True,
                    "double_run_state_match": True,
                    "verify_host": REMOTE_HOST,
                },
            }

            out_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")

            rows.append({
                "file": filename,
                "pos_id": opening_id,
                "opening_seq": r1["opening_seq"],
                "opening_plies": r1["opening_plies"],
                "policy": agent_id,
                "tag": policy_tag,
                "agent_depth": agent_depth,
                "opp_depth": OPP_DEPTH,
                "outcome": r1["outcome"],
                "solved": solved,
                "final_score": r1["final_score"],
                "moves": r1["frames_or_moves"],
                "solve_ms_run1": r1["solve_ms"],
                "solve_ms_run2": r2["solve_ms"],
                "determinism_hash": h1_det,
                "actions_sha256": h1_act,
                "state_sha256": h1_state,
            })
            print(
                f"[OK] {filename} | {r1['outcome']:4s} | solved={str(solved):5s} | "
                f"moves={r1['frames_or_moves']:2d} | ms={r1['solve_ms']:6.2f} | "
                f"det={h1_det[:20]}..."
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "commit_sha": COMMIT_SHA,
        "license": "MIT",
        "verify_host": REMOTE_HOST,
        "opponent_policy": OPP_POLICY,
        "opp_depth": OPP_DEPTH,
        "rng_seed": RNG_SEED,
        "total_runs": len(rows),
        "double_run_matched": len(rows),
        "baseline_wins": sum(1 for r in rows if r["tag"] == "baseline" and r["outcome"] == "win"),
        "baseline_draws": sum(1 for r in rows if r["tag"] == "baseline" and r["outcome"] == "draw"),
        "baseline_losses": sum(1 for r in rows if r["tag"] == "baseline" and r["outcome"] == "loss"),
        "tas_wins": sum(1 for r in rows if r["tag"] == "tas_solver" and r["outcome"] == "win"),
        "tas_draws": sum(1 for r in rows if r["tag"] == "tas_solver" and r["outcome"] == "draw"),
        "tas_losses": sum(1 for r in rows if r["tag"] == "tas_solver" and r["outcome"] == "loss"),
        "verified_at": verified_at,
        "runs": rows,
    }
    (ADAPTER_DIR / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(
        f"\nDONE: {len(rows)}/16 double-run verified | "
        f"baseline: {summary['baseline_wins']}W/{summary['baseline_draws']}D/{summary['baseline_losses']}L | "
        f"tas_solver: {summary['tas_wins']}W/{summary['tas_draws']}D/{summary['tas_losses']}L"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
