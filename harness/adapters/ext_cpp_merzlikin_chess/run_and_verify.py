#!/usr/bin/env python3
"""Double-run deterministic verification harness for ext_cpp_merzlikin_chess."""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

GAME_ID = "ext_cpp_merzlikin_chess"
UPSTREAM_REPO = "https://github.com/Merzlikin-Matvey/chess"
COMMIT_SHA_FULL = "93403c4f5bf2ae47bb01f6ff716964b1aa7533fd"
COMMIT_SHA_SHORT = "93403c4f5bf2"

# 8 deterministic standard White-to-move chess openings
SCENARIOS: list[tuple[str, str, str]] = [
    (
        "open_01_startpos",
        "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
        "Standard chess starting position",
    ),
    (
        "open_02_sicilian",
        "rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq c6 0 2",
        "Sicilian Defense (1. e4 c5)",
    ),
    (
        "open_03_french",
        "rnbqkbnr/pppp1ppp/4p3/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2",
        "French Defense (1. e4 e6)",
    ),
    (
        "open_04_caro_kann",
        "rnbqkbnr/pp1ppppp/2p5/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2",
        "Caro-Kann Defense (1. e4 c6)",
    ),
    (
        "open_05_queens_gambit",
        "rnbqkbnr/ppp2ppp/4p3/3p4/2PP4/8/PP2PPPP/RNBQKBNR w KQkq - 0 3",
        "Queen's Gambit Declined (1. d4 d5 2. c4 e6)",
    ),
    (
        "open_06_italian",
        "r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4",
        "Italian Game / Giuoco Piano (1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5)",
    ),
    (
        "open_07_ruy_lopez",
        "r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4",
        "Ruy Lopez Morphy Defense (1. e4 e5 2. Nf3 Nc6 3. Bb5 a6)",
    ),
    (
        "open_08_english",
        "rnbqkbnr/pppp1ppp/8/4p3/2P5/8/PP1PPPPP/RNBQKBNR w KQkq e6 0 2",
        "English Opening Reversed Sicilian (1. c4 e5)",
    ),
]


def sha256_prefixed(payload: Any) -> str:
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(canonical).hexdigest()


def run_once(
    binary: Path, fen: str, policy: str, tas_depth: int, opp_depth: int, max_plies: int
) -> tuple[dict[str, Any], float]:
    t0 = time.perf_counter()
    proc = subprocess.run(
        [str(binary), fen, policy, str(tas_depth), str(opp_depth), str(max_plies)],
        check=True,
        capture_output=True,
        text=True,
    )
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return json.loads(proc.stdout), elapsed_ms


def build_hashes(result: dict[str, Any], level_id: str, policy: str) -> dict[str, str]:
    actions = result["actions"]
    state_trace = [
        {"ply": i + 1, "move": m, "hash": h, "score": s}
        for i, (m, h, s) in enumerate(
            zip(result["actions"], result["state_hashes"], result["score_trace"])
        )
    ]
    actions_sha = sha256_prefixed(actions)
    state_sha = sha256_prefixed(state_trace)
    det_payload = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA_FULL,
        "level_id": level_id,
        "start_fen": result["start_fen"],
        "policy": policy,
        "white_depth": result["white_depth"],
        "black_depth": result["black_depth"],
        "actions": actions,
        "result": result["result"],
        "solved": result["solved"],
        "final_material_diff": result["final_material_diff"],
        "final_state_hex": result["final_state_hex"],
    }
    det_sha = sha256_prefixed(det_payload)
    return {
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "determinism_hash": det_sha,
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--binary", required=True, type=Path)
    ap.add_argument("--tas-depth", type=int, default=4)
    ap.add_argument("--opp-depth", type=int, default=2)
    ap.add_argument("--max-plies", type=int, default=80)
    ap.add_argument("--out-runs", required=True, type=Path)
    ap.add_argument("--out-summary", required=True, type=Path)
    args = ap.parse_args()

    args.out_runs.mkdir(parents=True, exist_ok=True)
    args.out_summary.parent.mkdir(parents=True, exist_ok=True)

    policies = [
        ("baseline", "baseline", "baseline_alphabeta_d1_cpp20"),
        ("tas_solver", "tas_solver", f"tas_alphabeta_d{args.tas_depth}_cpp20"),
    ]

    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows: list[dict[str, Any]] = []

    for level_id, fen, desc in SCENARIOS:
        for policy_key, file_suffix, agent_id in policies:
            r1, ms1 = run_once(args.binary, fen, policy_key, args.tas_depth, args.opp_depth, args.max_plies)
            r2, ms2 = run_once(args.binary, fen, policy_key, args.tas_depth, args.opp_depth, args.max_plies)

            h1 = build_hashes(r1, level_id, policy_key)
            h2 = build_hashes(r2, level_id, policy_key)

            match_det = h1["determinism_hash"] == h2["determinism_hash"]
            match_act = h1["actions_sha256"] == h2["actions_sha256"]
            match_state = h1["state_sha256"] == h2["state_sha256"]
            double_ok = match_det and match_act and match_state
            if not double_ok:
                raise RuntimeError(
                    f"Double-run hash mismatch for {level_id}/{policy_key}: {h1} vs {h2}"
                )

            solved = bool(r1["solved"])
            final_diff = int(r1["final_material_diff"])
            plies = int(r1["plies"])
            run_filename = f"{GAME_ID}_{level_id}_{file_suffix}.json"
            run_path = args.out_runs / run_filename

            replay_doc = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA_FULL,
                "level_id": level_id,
                "rng_seed": 0,
                "tick_rate_hz": 1,
                "actions": r1["actions"],
                "final_score": final_diff,
                "frames_or_moves": plies,
                "metric_label": "final_material_diff",
                "higher_is_better": True,
                "solved": solved,
                "determinism_hash": h1["determinism_hash"],
                "actions_sha256": h1["actions_sha256"],
                "state_sha256": h1["state_sha256"],
                "agent_id": agent_id,
                "verified_at": verified_at,
                "verified_double_run": True,
                "notes": (
                    f"Merzlikin-Matvey/chess ({COMMIT_SHA_SHORT}, MIT); "
                    f"opening={level_id} ({desc}), policy={policy_key} (d{r1['white_depth']} vs opp d{r1['black_depth']}), "
                    f"result={r1['result']}, mat_diff={final_diff:+d} ({r1['white_material']}-{r1['black_material']}), "
                    f"plies={plies}."
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_commit": COMMIT_SHA_FULL,
                    "upstream_game": "chess::Board & chess::engine::AI (include/chess-lib.hpp)",
                    "build_shim": "excluded src/uci.cpp; compiled C++20 with g++ 11.4.0 -fconstexpr-ops-limit=2147483647",
                    "start_fen": fen,
                    "final_fen": r1["final_fen"],
                    "opening_description": desc,
                    "policy": policy_key,
                    "white_depth": r1["white_depth"],
                    "black_depth": r1["black_depth"],
                    "max_plies": r1["max_plies"],
                    "opponent": f"upstream_alphabeta_d{r1['black_depth']}_black",
                    "result": r1["result"],
                    "solved": solved,
                    "white_material": r1["white_material"],
                    "black_material": r1["black_material"],
                    "final_material_diff": final_diff,
                    "final_eval_cp": r1["final_eval_cp"],
                    "plies": plies,
                    "nodes_searched_white": r1["nodes_searched_white"],
                    "nodes_searched_black": r1["nodes_searched_black"],
                    "final_state_hex": r1["final_state_hex"],
                    "solve_ms_run1": round(ms1, 3),
                    "solve_ms_run2": round(ms2, 3),
                    "double_run_hash_match": double_ok,
                    "double_run_actions_match": match_act,
                    "double_run_state_match": match_state,
                    "action_encoding": "UCI chess moves alternating White/Black",
                },
            }
            run_path.write_text(json.dumps(replay_doc, indent=2) + "\n", encoding="utf-8")

            rows.append(
                {
                    "run_file": run_filename,
                    "level_id": level_id,
                    "policy": policy_key,
                    "agent_id": agent_id,
                    "result": r1["result"],
                    "solved": solved,
                    "white_material": r1["white_material"],
                    "black_material": r1["black_material"],
                    "final_material_diff": final_diff,
                    "final_eval_cp": r1["final_eval_cp"],
                    "plies": plies,
                    "nodes_searched_white": r1["nodes_searched_white"],
                    "nodes_searched_black": r1["nodes_searched_black"],
                    "solve_ms_run1": round(ms1, 3),
                    "solve_ms_run2": round(ms2, 3),
                    "determinism_hash": h1["determinism_hash"],
                    "double_run_match": double_ok,
                }
            )

    base_rows = [r for r in rows if r["policy"] == "baseline"]
    tas_rows = [r for r in rows if r["policy"] == "tas_solver"]
    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "commit_sha": COMMIT_SHA_FULL,
        "verified_at": verified_at,
        "total_runs": len(rows),
        "all_double_run_matched": all(r["double_run_match"] for r in rows),
        "baseline_depth": 1,
        "tas_depth": args.tas_depth,
        "opp_depth": args.opp_depth,
        "max_plies": args.max_plies,
        "baseline_solved": sum(1 for r in base_rows if r["solved"]),
        "baseline_avg_mat_diff": round(sum(r["final_material_diff"] for r in base_rows) / len(base_rows), 2),
        "tas_solver_solved": sum(1 for r in tas_rows if r["solved"]),
        "tas_solver_avg_mat_diff": round(sum(r["final_material_diff"] for r in tas_rows) / len(tas_rows), 2),
        "runs": rows,
    }
    args.out_summary.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "status": "OK",
        "total_runs": summary["total_runs"],
        "all_double_run_matched": summary["all_double_run_matched"],
        "baseline_solved": f"{summary['baseline_solved']}/8",
        "baseline_avg_mat_diff": summary["baseline_avg_mat_diff"],
        "tas_solver_solved": f"{summary['tas_solver_solved']}/8",
        "tas_solver_avg_mat_diff": summary["tas_solver_avg_mat_diff"],
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
