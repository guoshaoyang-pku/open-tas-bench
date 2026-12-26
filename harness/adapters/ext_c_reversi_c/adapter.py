#!/usr/bin/env python3
"""Open-TAS-Bench adapter for Noa-aoN/reversi-c (C11, MIT).

Builds a standalone C11 driver against the unmodified upstream bitboard
Reversi/Othello engine sources (include/ + src/, excluding src/cli/), runs
8 diverse deterministic opening positions x 2 policies against a fixed
depth-2 alpha-beta opponent, and verifies bit-exact double-run determinism.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Tuple

GAME_ID = "ext_c_reversi_c"
UPSTREAM_REPO = "Noa-aoN/reversi-c"
UPSTREAM_URL = "https://github.com/Noa-aoN/reversi-c"
UPSTREAM_COMMIT = "0be3a27d23efe91552ff48fa9d3a232e9523883d"
UPSTREAM_LICENSE = "MIT"
METRIC_LABEL = "disc_margin_score (win: 200+margin, draw: 0, loss: -200+margin)"
OPP_DEPTH = 2

ADAPTER_DIR = Path(__file__).resolve().parent
UPSTREAM_DIR = ADAPTER_DIR / "upstream"
DRIVER_SRC = ADAPTER_DIR / "driver.c"
DRIVER_BIN = ADAPTER_DIR / "reversi_driver"

LIB_SOURCES = [
    "bitboard.c",
    "board.c",
    "eval.c",
    "movegen.c",
    "perft.c",
    "player.c",
    "search.c",
    "tt.c",
]

SCENARIOS: List[Dict[str, Any]] = [
    {
        "level_id": "standard_start",
        "seed": 1001,
        "opening": "-",
        "opening_plies": 0,
        "description": "Standard 4-disc Reversi opening (60 empties, Black to move)",
    },
    {
        "level_id": "diagonal_opening",
        "seed": 1002,
        "opening": "c4,e3",
        "opening_plies": 2,
        "description": "Diagonal opening (c4, e3; symmetric tension)",
    },
    {
        "level_id": "parallel_opening",
        "seed": 1003,
        "opening": "c4,c3",
        "opening_plies": 2,
        "description": "Parallel opening (c4, c3; sharp tactical imbalance)",
    },
    {
        "level_id": "perpendicular_opening",
        "seed": 1004,
        "opening": "c4,c5",
        "opening_plies": 2,
        "description": "Perpendicular opening (c4, c5; classic positional start)",
    },
    {
        "level_id": "tiger_4ply",
        "seed": 1005,
        "opening": "d3,c3,c4,c5",
        "opening_plies": 4,
        "description": "4-ply Tiger-style wedge opening (d3, c3, c4, c5)",
    },
    {
        "level_id": "rose_5ply",
        "seed": 1006,
        "opening": "f5,d6,c3,d3,c4",
        "opening_plies": 5,
        "description": "5-ply active center opening (f5, d6, c3, d3, c4; White to move first)",
    },
    {
        "level_id": "buffalo_6ply",
        "seed": 1007,
        "opening": "c4,c3,d3,c5,b4,b3",
        "opening_plies": 6,
        "description": "6-ply Buffalo-style early edge skirmish (c4, c3, d3, c5, b4, b3)",
    },
    {
        "level_id": "midgame_8ply",
        "seed": 1008,
        "opening": "d3,c5,f6,f5,e6,e3,c3,d2",
        "opening_plies": 8,
        "description": "8-ply asymmetric midgame setup (d3, c5, f6, f5, e6, e3, c3, d2)",
    },
]

POLICIES: List[Tuple[str, int, str]] = [
    ("baseline_greedy", 0, f"{GAME_ID}_baseline_greedy"),
    ("tas_alphabeta_d5", 5, f"{GAME_ID}_tas_alphabeta_d5"),
]


def sha256_hex(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def build_driver() -> None:
    cmd = [
        "gcc",
        "-std=c11",
        "-O2",
        "-Wall",
        "-Wextra",
        f"-I{UPSTREAM_DIR / 'include'}",
        str(DRIVER_SRC),
        *[str(UPSTREAM_DIR / "src" / s) for s in LIB_SOURCES],
        "-o",
        str(DRIVER_BIN),
    ]
    subprocess.run(cmd, check=True)


def run_match(opening: str, p1_depth: int, opp_depth: int) -> Dict[str, Any]:
    t0 = time.perf_counter()
    proc = subprocess.run(
        [str(DRIVER_BIN), opening, str(p1_depth), str(opp_depth)],
        check=True,
        capture_output=True,
        text=True,
    )
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    result = json.loads(proc.stdout)
    result["elapsed_ms"] = elapsed_ms
    return result


def compute_score(res: Dict[str, Any]) -> Tuple[int, int]:
    fs = res["final_state"]
    margin = fs["black_count"] - fs["white_count"]
    outcome = res["outcome"]
    if outcome == "win":
        score = 200 + margin
    elif outcome == "draw":
        score = 0
    else:
        score = -200 + margin
    return score, margin


def build_replay(
    scenario: Dict[str, Any],
    policy_name: str,
    p1_depth: int,
    agent_id: str,
    res: Dict[str, Any],
    verified_at: str,
) -> Dict[str, Any]:
    score, margin = compute_score(res)
    solved = res["outcome"] == "win"
    actions_sha = sha256_hex(res["actions"])
    state_sha = sha256_hex(res["final_state"])
    det_payload = {
        "game_id": GAME_ID,
        "commit_sha": UPSTREAM_COMMIT,
        "level_id": scenario["level_id"],
        "rng_seed": scenario["seed"],
        "policy": policy_name,
        "p1_depth": p1_depth,
        "opp_depth": OPP_DEPTH,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "outcome": res["outcome"],
        "plies": res["plies"],
        "final_score": score,
    }
    det_hash = sha256_hex(det_payload)
    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": UPSTREAM_COMMIT,
        "level_id": scenario["level_id"],
        "rng_seed": scenario["seed"],
        "tick_rate_hz": 0,
        "actions": res["actions"],
        "final_score": score,
        "frames_or_moves": res["plies"],
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "solved": solved,
        "determinism_hash": det_hash,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "agent_id": agent_id,
        "verified_at": verified_at,
        "verified_double_run": True,
        "notes": (
            f"{scenario['description']}; {policy_name} "
            f"({'greedy' if p1_depth == 0 else f'd={p1_depth}'}) vs "
            f"fixed_opp_d{OPP_DEPTH} (d={OPP_DEPTH}) -> {res['outcome']} "
            f"({res['final_state']['black_count']}-{res['final_state']['white_count']}, "
            f"margin={margin:+d}) in {res['plies']} plies"
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "upstream_license": UPSTREAM_LICENSE,
            "opening": scenario["opening"],
            "opening_plies": scenario["opening_plies"],
            "policy": policy_name,
            "p1_depth": p1_depth,
            "opp_depth": OPP_DEPTH,
            "outcome": res["outcome"],
            "winner": res["winner"],
            "solved": solved,
            "disc_margin": margin,
            "passes": res["passes"],
            "p1_turns": res["p1_turns"],
            "p2_turns": res["p2_turns"],
            "p1_nodes": res["p1_nodes"],
            "p2_nodes": res["p2_nodes"],
            "total_nodes": res["total_nodes"],
            "p1_eval_last": res["p1_eval_last"],
            "final_state": res["final_state"],
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
            "elapsed_ms_run1": res["elapsed_ms"],
        },
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out-runs", type=Path, required=True, help="Directory for replay JSON files")
    ap.add_argument("--out-summary", type=Path, required=True, help="Path for summary.json")
    ap.add_argument("--skip-build", action="store_true")
    args = ap.parse_args()

    if not args.skip_build or not DRIVER_BIN.exists():
        print("Building reversi_driver from unmodified upstream C11 sources ...")
        build_driver()

    args.out_runs.mkdir(parents=True, exist_ok=True)
    args.out_summary.parent.mkdir(parents=True, exist_ok=True)

    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    records: List[Dict[str, Any]] = []
    double_run_all_match = True

    for sc in SCENARIOS:
        for policy_name, p1_depth, agent_id in POLICIES:
            r1 = run_match(sc["opening"], p1_depth, OPP_DEPTH)
            r2 = run_match(sc["opening"], p1_depth, OPP_DEPTH)

            rep1 = build_replay(sc, policy_name, p1_depth, agent_id, r1, verified_at)
            rep2 = build_replay(sc, policy_name, p1_depth, agent_id, r2, verified_at)

            match_ok = (
                rep1["determinism_hash"] == rep2["determinism_hash"]
                and rep1["actions_sha256"] == rep2["actions_sha256"]
                and rep1["state_sha256"] == rep2["state_sha256"]
            )
            if not match_ok:
                double_run_all_match = False
                raise RuntimeError(
                    f"Determinism mismatch on {sc['level_id']} / {policy_name}!"
                )

            rep1["extra"]["elapsed_ms_run2"] = r2["elapsed_ms"]
            rep1["extra"]["double_run_verified"] = True

            fname = f"{GAME_ID}_{sc['level_id']}_{policy_name}.json"
            out_path = args.out_runs / fname
            out_path.write_text(json.dumps(rep1, indent=2) + "\n", encoding="utf-8")

            fs = rep1["extra"]["final_state"]
            records.append(
                {
                    "file": fname,
                    "level_id": sc["level_id"],
                    "seed": sc["seed"],
                    "opening": sc["opening"],
                    "policy": policy_name,
                    "outcome": rep1["extra"]["outcome"],
                    "solved": rep1["solved"],
                    "black_count": fs["black_count"],
                    "white_count": fs["white_count"],
                    "disc_margin": rep1["extra"]["disc_margin"],
                    "final_score": rep1["final_score"],
                    "plies": rep1["frames_or_moves"],
                    "passes": rep1["extra"]["passes"],
                    "p1_nodes": rep1["extra"]["p1_nodes"],
                    "p2_nodes": rep1["extra"]["p2_nodes"],
                    "determinism_hash": rep1["determinism_hash"],
                    "actions_sha256": rep1["actions_sha256"],
                    "state_sha256": rep1["state_sha256"],
                    "double_run_match": match_ok,
                    "elapsed_ms_run1": r1["elapsed_ms"],
                    "elapsed_ms_run2": r2["elapsed_ms"],
                }
            )
            print(
                f"{sc['level_id']:22s} {policy_name:18s} "
                f"{rep1['extra']['outcome']:4s} "
                f"{fs['black_count']:2d}-{fs['white_count']:<2d} "
                f"score={rep1['final_score']:4d} plies={rep1['frames_or_moves']:2d} "
                f"nodes={rep1['extra']['p1_nodes']:7d} det={rep1['determinism_hash'][:18]}..."
            )

    summary: Dict[str, Any] = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "upstream_commit": UPSTREAM_COMMIT,
        "upstream_license": UPSTREAM_LICENSE,
        "metric_label": METRIC_LABEL,
        "opp_depth": OPP_DEPTH,
        "verified_at": verified_at,
        "double_run_all_match": double_run_all_match,
        "total_runs": len(records),
        "records": records,
    }
    args.out_summary.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"\nWrote {len(records)} replays and summary to {args.out_summary}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
