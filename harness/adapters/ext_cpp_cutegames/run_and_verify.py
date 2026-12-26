#!/usr/bin/env python3
"""Double-run deterministic verification harness for ext_cpp_cutegames (Ataxx)."""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

GAME_ID = "ext_cpp_cutegames"
UPSTREAM_REPO = "https://github.com/kz04px/cutegames"
COMMIT_SHA_FULL = "409ac9fb8a374bda65c99454e2c02002bf0b1c3d"
COMMIT_SHA_SHORT = "409ac9fb8a37"
LIBATAXX_REPO = "https://github.com/kz04px/libataxx"
LIBATAXX_COMMIT = "4226c26dd11a1f74be708882ece6fd9dc96c767b"

# First 8 symmetric opening positions from kz04px/cutegames res/openings/ataxx/tournament.txt
SCENARIOS: list[tuple[str, str, str]] = [
    ("open_01_startpos", "x5o/7/7/7/7/7/o5x x 0 1", "standard open 7x7 startpos"),
    ("open_02_four_pillars", "x5o/7/2-1-2/7/2-1-2/7/o5x x 0 1", "4 symmetric inner pillar gaps"),
    ("open_03_diamond", "x5o/7/3-3/2-1-2/3-3/7/o5x x 0 1", "4-gap center diamond"),
    ("open_04_bunker_bars", "x2-2o/3-3/2---2/7/2---2/3-3/o2-2x x 0 1", "twin horizontal bunker bars"),
    ("open_05_split_cross", "x2-2o/3-3/7/--3--/7/3-3/o2-2x x 0 1", "split cross wall corridors"),
    ("open_06_pinwheel", "x1-3o/2-4/2-1---/7/---1-2/4-2/o3-1x x 0 1", "asymmetric rotational pinwheel"),
    ("open_07_center_dot", "x5o/7/2-1-2/3-3/2-1-2/7/o5x x 0 1", "4 pillars plus center gap"),
    ("open_08_twin_bars", "x5o/7/3-3/2---2/3-3/7/o5x x 0 1", "diamond with center bar"),
]

POLICIES: list[tuple[str, str, str]] = [
    ("baseline", "baseline", "baseline_first_legal_cpp20"),
    ("tas_solver", "tas_solver", "tas_alphabeta_d3_cpp20"),
]


def sha256_prefixed(payload: Any) -> str:
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(canonical).hexdigest()


def run_once(binary: Path, fen: str, policy: str, depth: int) -> tuple[dict[str, Any], float]:
    t0 = time.perf_counter()
    proc = subprocess.run(
        [str(binary), fen, policy, str(depth)],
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
        "libataxx_commit": LIBATAXX_COMMIT,
        "level_id": level_id,
        "start_fen": result["start_fen"],
        "policy": policy,
        "actions": actions,
        "result": result["result"],
        "solved": result["solved"],
        "final_piece_diff": result["final_piece_diff"],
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
    ap.add_argument("--depth", type=int, default=3)
    ap.add_argument("--out-runs", required=True, type=Path)
    ap.add_argument("--out-summary", required=True, type=Path)
    args = ap.parse_args()

    args.out_runs.mkdir(parents=True, exist_ok=True)
    args.out_summary.parent.mkdir(parents=True, exist_ok=True)

    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows: list[dict[str, Any]] = []

    for level_id, fen, desc in SCENARIOS:
        for policy_key, file_suffix, agent_id in POLICIES:
            r1, ms1 = run_once(args.binary, fen, policy_key, args.depth)
            r2, ms2 = run_once(args.binary, fen, policy_key, args.depth)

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
            final_diff = int(r1["final_piece_diff"])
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
                "metric_label": "final_piece_diff",
                "higher_is_better": True,
                "solved": solved,
                "determinism_hash": h1["determinism_hash"],
                "actions_sha256": h1["actions_sha256"],
                "state_sha256": h1["state_sha256"],
                "agent_id": agent_id,
                "verified_at": verified_at,
                "verified_double_run": True,
                "notes": (
                    f"kz04px/cutegames Ataxx ({COMMIT_SHA_SHORT}, MIT; libataxx {LIBATAXX_COMMIT[:12]}); "
                    f"opening={level_id} ({desc}), policy={policy_key}, "
                    f"result={r1['result']}, diff={final_diff:+d} ({r1['black_pieces']}-{r1['white_pieces']}), "
                    f"plies={plies}."
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_commit": COMMIT_SHA_FULL,
                    "upstream_game": "AtaxxGame (src/games/ataxx.hpp)",
                    "libataxx_repo": LIBATAXX_REPO,
                    "libataxx_commit": LIBATAXX_COMMIT,
                    "start_fen": fen,
                    "final_fen": r1["final_fen"],
                    "opening_description": desc,
                    "policy": policy_key,
                    "search_depth": r1["search_depth"],
                    "opponent": "greedy_1ply_material_white",
                    "result": r1["result"],
                    "solved": solved,
                    "black_pieces": r1["black_pieces"],
                    "white_pieces": r1["white_pieces"],
                    "final_piece_diff": final_diff,
                    "plies": plies,
                    "nodes_searched": r1["nodes_searched"],
                    "final_state_hex": r1["final_state_hex"],
                    "solve_ms_run1": round(ms1, 3),
                    "solve_ms_run2": round(ms2, 3),
                    "double_run_hash_match": double_ok,
                    "double_run_actions_match": match_act,
                    "double_run_state_match": match_state,
                    "action_encoding": "UAI Ataxx moves alternating Black/White (0000=pass)",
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
                    "black_pieces": r1["black_pieces"],
                    "white_pieces": r1["white_pieces"],
                    "final_piece_diff": final_diff,
                    "plies": plies,
                    "nodes_searched": r1["nodes_searched"],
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
        "libataxx_repo": LIBATAXX_REPO,
        "libataxx_commit": LIBATAXX_COMMIT,
        "verified_at": verified_at,
        "total_runs": len(rows),
        "all_double_run_matched": all(r["double_run_match"] for r in rows),
        "baseline_solved": sum(1 for r in base_rows if r["solved"]),
        "baseline_avg_diff": round(sum(r["final_piece_diff"] for r in base_rows) / len(base_rows), 2),
        "tas_solver_solved": sum(1 for r in tas_rows if r["solved"]),
        "tas_solver_avg_diff": round(sum(r["final_piece_diff"] for r in tas_rows) / len(tas_rows), 2),
        "runs": rows,
    }
    args.out_summary.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "status": "OK",
        "total_runs": summary["total_runs"],
        "all_double_run_matched": summary["all_double_run_matched"],
        "baseline_solved": f"{summary['baseline_solved']}/8",
        "baseline_avg_diff": summary["baseline_avg_diff"],
        "tas_solver_solved": f"{summary['tas_solver_solved']}/8",
        "tas_solver_avg_diff": summary["tas_solver_avg_diff"],
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
