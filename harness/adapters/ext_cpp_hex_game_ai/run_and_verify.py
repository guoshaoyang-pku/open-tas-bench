#!/usr/bin/env python3
"""Run and double-run verify ext_cpp_hex_game_ai (CL-BZH/Hex_game_AI) benchmark suite."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import subprocess
import sys
from pathlib import Path

GAME_ID = "ext_cpp_hex_game_ai"
COMMIT_SHA = "bd4513fb9d28ae7cd169b0dab8cd5c93b6e47160"
RNG_SEED = 107
OPP_ENGINE = "mcts_opp"
OPP_FACTOR = 12
BASE_ENGINE = "mcts_low"
BASE_FACTOR = 4
TAS_ENGINE = "mcts_tas"

SCENARIOS = [
    {"id": "s5_corner_race", "size": 5, "agent_player": 0, "start_player": 0, "preset": "0,0,0;4,4,1", "tas_factor": 48},
    {"id": "s5_diag_duel", "size": 5, "agent_player": 1, "start_player": 1, "preset": "2,2,0", "tas_factor": 48},
    {"id": "s7_empty_p2", "size": 7, "agent_player": 1, "start_player": 0, "preset": "", "tas_factor": 48},
    {"id": "s7_offset_opening", "size": 7, "agent_player": 0, "start_player": 0, "preset": "1,3,0;3,3,1;5,3,0;2,4,1", "tas_factor": 48},
    {"id": "s7_edge_pressure", "size": 7, "agent_player": 0, "start_player": 0, "preset": "3,1,0;1,3,1;3,5,0;5,3,1;2,2,0;4,4,1", "tas_factor": 48},
    {"id": "s9_center_p1", "size": 9, "agent_player": 0, "start_player": 0, "preset": "4,4,0;3,5,1", "tas_factor": 48},
    {"id": "s9_bridge_battle", "size": 9, "agent_player": 1, "start_player": 0, "preset": "2,2,0;4,4,1;4,3,0;6,4,1;6,5,0;2,5,1", "tas_factor": 48},
    {"id": "s11_opening_p1", "size": 11, "agent_player": 0, "start_player": 0, "preset": "5,5,0;4,5,1;5,3,0;6,5,1", "tas_factor": 32},
]


def sha256_json(obj: object) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def run_driver(bin_path: str, sc: dict, agent: str, agent_factor: int) -> dict:
    cmd = [
        bin_path,
        "--size", str(sc["size"]),
        "--agent", agent,
        "--opp", OPP_ENGINE,
        "--agent_player", str(sc["agent_player"]),
        "--start_player", str(sc["start_player"]),
        "--agent_factor", str(agent_factor),
        "--opp_factor", str(OPP_FACTOR),
        "--seed", str(RNG_SEED),
    ]
    if sc["preset"]:
        cmd += ["--preset", sc["preset"]]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=True)
    return json.loads(proc.stdout.strip())


def canonical_core(d: dict) -> dict:
    return {
        "board_size": d["board_size"],
        "agent": d["agent"],
        "opp": d["opp"],
        "agent_player": d["agent_player"],
        "start_player": d["start_player"],
        "agent_factor": d["agent_factor"],
        "opp_factor": d["opp_factor"],
        "seed": d["seed"],
        "preset": d["preset"],
        "winner": d["winner"],
        "agent_won": d["agent_won"],
        "total_plies": d["total_plies"],
        "actions": d["actions"],
        "final_board": d["final_board"],
        "move_players": d["move_players"],
        "move_sims": d["move_sims"],
    }


def main() -> int:
    bin_path = sys.argv[1]
    out_dir = Path(sys.argv[2])
    out_dir.mkdir(parents=True, exist_ok=True)
    now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    summary_rows = []
    for sc in SCENARIOS:
        for agent, factor in [(BASE_ENGINE, BASE_FACTOR), (TAS_ENGINE, sc["tas_factor"])]:
            r1 = run_driver(bin_path, sc, agent, factor)
            r2 = run_driver(bin_path, sc, agent, factor)

            h1 = sha256_json(canonical_core(r1))
            h2 = sha256_json(canonical_core(r2))
            a1 = sha256_json(r1["actions"])
            a2 = sha256_json(r2["actions"])
            s1 = sha256_json({"final_board": r1["final_board"], "winner": r1["winner"], "agent_won": r1["agent_won"]})
            s2 = sha256_json({"final_board": r2["final_board"], "winner": r2["winner"], "agent_won": r2["agent_won"]})

            if not (h1 == h2 and a1 == a2 and s1 == s2):
                raise RuntimeError(f"NONDETERMINISM on {sc['id']} / {agent}: h1={h1} h2={h2}")

            solved = bool(r1["agent_won"])
            fname = f"{GAME_ID}_{agent}_{sc['id']}.json"
            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": sc["id"],
                "rng_seed": RNG_SEED,
                "tick_rate_hz": 0,
                "actions": r1["actions"],
                "final_score": 1 if solved else 0,
                "solved": solved,
                "frames_or_moves": int(r1["total_plies"]),
                "metric_label": "agent_win_score",
                "higher_is_better": True,
                "determinism_hash": h1,
                "agent_id": agent,
                "verified_at": now_iso,
                "verified_double_run": True,
                "notes": (
                    f"{sc['size']}x{sc['size']} Hex ({sc['id']}), {agent}(factor={factor}) "
                    f"vs fixed {OPP_ENGINE}(factor={OPP_FACTOR}), seed={RNG_SEED}, "
                    f"{'WIN' if solved else 'LOSS'} in {r1['total_plies']} plies."
                ),
                "extra": {
                    "solved": solved,
                    "actions_sha256": a1,
                    "state_sha256": s1,
                    "board_size": r1["board_size"],
                    "agent": agent,
                    "opp": OPP_ENGINE,
                    "agent_player": r1["agent_player"],
                    "start_player": r1["start_player"],
                    "agent_factor": factor,
                    "opp_factor": OPP_FACTOR,
                    "preset": r1["preset"],
                    "preset_count": r1["preset_count"],
                    "winner": r1["winner"],
                    "agent_won": solved,
                    "final_board": r1["final_board"],
                    "move_players": r1["move_players"],
                    "move_sims": r1["move_sims"],
                    "move_win_chances": r1["move_win_chances"],
                    "wall_ms_run1": r1["wall_ms"],
                    "wall_ms_run2": r2["wall_ms"],
                    "shim_notes": "Zero-edit DetRandomDevice shim over std::random_device; threads=1; time_ms=0 (fixed iteration budget).",
                },
            }
            (out_dir / fname).write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
            summary_rows.append({
                "file": fname,
                "scenario": sc["id"],
                "size": sc["size"],
                "agent": agent,
                "agent_factor": factor,
                "solved": solved,
                "final_score": replay["final_score"],
                "plies": replay["frames_or_moves"],
                "determinism_hash": h1,
                "actions_sha256": a1,
                "state_sha256": s1,
                "wall_ms_run1": r1["wall_ms"],
                "wall_ms_run2": r2["wall_ms"],
            })
            print(
                f"[OK] {fname}: {'WIN' if solved else 'LOSS'} in {replay['frames_or_moves']} plies "
                f"({r1['wall_ms']:.1f}ms / {r2['wall_ms']:.1f}ms) hash={h1[:23]}..."
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": "https://github.com/CL-BZH/Hex_game_AI",
        "license": "MIT",
        "commit_sha": COMMIT_SHA,
        "rng_seed": RNG_SEED,
        "baseline": f"{BASE_ENGINE}(factor={BASE_FACTOR})",
        "tas_policy": "mcts_tas(factor=48 on 5x5/7x7/9x9, factor=32 on 11x11)",
        "opponent": f"{OPP_ENGINE}(factor={OPP_FACTOR})",
        "double_run_verified": True,
        "total_runs": len(summary_rows),
        "baseline_wins": sum(1 for r in summary_rows if r["agent"] == BASE_ENGINE and r["solved"]),
        "baseline_total": sum(1 for r in summary_rows if r["agent"] == BASE_ENGINE),
        "tas_wins": sum(1 for r in summary_rows if r["agent"] == TAS_ENGINE and r["solved"]),
        "tas_total": sum(1 for r in summary_rows if r["agent"] == TAS_ENGINE),
        "runs": summary_rows,
    }
    (out_dir / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(
        f"SUMMARY: {BASE_ENGINE} {summary['baseline_wins']}/{summary['baseline_total']} | "
        f"{TAS_ENGINE} {summary['tas_wins']}/{summary['tas_total']} | double_run=100%"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
