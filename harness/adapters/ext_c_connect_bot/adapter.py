#!/usr/bin/env python3
"""Open-TAS-Bench adapter for GamerZero9512/connect-bot (C, MIT).

Builds a standalone C driver against the unmodified upstream Connect 4 engine
(upstream/connect-bot.c) using compile-time shims for scanf and srand/rand,
runs 8 diverse deterministic opening positions x 2 policies against a fixed
depth-3 alpha-beta opponent, and verifies bit-exact double-run determinism.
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

GAME_ID = "ext_c_connect_bot"
UPSTREAM_REPO = "GamerZero9512/connect-bot"
UPSTREAM_URL = "https://github.com/GamerZero9512/connect-bot"
UPSTREAM_COMMIT = "de149a90a48b4034619915b6cb310a483cdd9c4c"
UPSTREAM_LICENSE = "MIT"
METRIC_LABEL = "outcome_score (win: 100-plies, draw: 0, loss: -100+plies)"
OPP_DEPTH = 3

ADAPTER_DIR = Path(__file__).resolve().parent
DRIVER_SRC = ADAPTER_DIR / "driver.c"
DRIVER_BIN = ADAPTER_DIR / "connect_bot_driver"

SCENARIOS: List[Dict[str, Any]] = [
    {
        "level_id": "empty_start",
        "seed": 2001,
        "opening": "-",
        "opening_plies": 0,
        "description": "Standard empty 7x6 Connect-4 board (Red to move)",
    },
    {
        "level_id": "center_exchange",
        "seed": 2002,
        "opening": "4,4",
        "opening_plies": 2,
        "description": "Symmetric center-column exchange (4, 4)",
    },
    {
        "level_id": "offcenter_counter",
        "seed": 2003,
        "opening": "4,3",
        "opening_plies": 2,
        "description": "Asymmetric counter to center opening (4, 3)",
    },
    {
        "level_id": "edge_probe",
        "seed": 2004,
        "opening": "1,4",
        "opening_plies": 2,
        "description": "Edge flank probe vs center response (1, 4)",
    },
    {
        "level_id": "c_column_stack",
        "seed": 2005,
        "opening": "3,4,3,4",
        "opening_plies": 4,
        "description": "Vertical tension on columns 3 and 4 (3, 4, 3, 4)",
    },
    {
        "level_id": "wings_4ply",
        "seed": 2006,
        "opening": "2,6,4,3",
        "opening_plies": 4,
        "description": "Wide wing development with center clash (2, 6, 4, 3)",
    },
    {
        "level_id": "diagonal_6ply",
        "seed": 2007,
        "opening": "4,3,5,4,3,5",
        "opening_plies": 6,
        "description": "Crossing diagonal threats opening (4, 3, 5, 4, 3, 5)",
    },
    {
        "level_id": "tactical_8ply",
        "seed": 2008,
        "opening": "4,4,3,5,4,3,5,2",
        "opening_plies": 8,
        "description": "Sharp asymmetric 8-ply setup (4, 4, 3, 5, 4, 3, 5, 2)",
    },
]

POLICIES: List[Tuple[str, int, str]] = [
    ("baseline_greedy_d1", 1, f"{GAME_ID}_baseline_greedy_d1"),
    ("tas_alphabeta_d6", 6, f"{GAME_ID}_tas_alphabeta_d6"),
]


def sha256_hex(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def build_driver() -> None:
    cmd = [
        "gcc",
        "-O2",
        "-Wall",
        "-Wextra",
        str(DRIVER_SRC),
        "-lm",
        "-o",
        str(DRIVER_BIN),
    ]
    subprocess.run(cmd, check=True)


def run_match(opening: str, p1_depth: int, opp_depth: int, seed: int) -> Dict[str, Any]:
    t0 = time.perf_counter()
    proc = subprocess.run(
        [str(DRIVER_BIN), opening, str(p1_depth), str(opp_depth), str(seed)],
        check=True,
        capture_output=True,
        text=True,
    )
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    result = json.loads(proc.stdout)
    result["elapsed_ms"] = elapsed_ms
    return result


def compute_score(res: Dict[str, Any]) -> int:
    plies = res["plies"]
    outcome = res["outcome"]
    if outcome == "win":
        return 100 - plies
    if outcome == "draw":
        return 0
    return -100 + plies


def build_replay(
    scenario: Dict[str, Any],
    policy_name: str,
    p1_depth: int,
    agent_id: str,
    res: Dict[str, Any],
    verified_at: str,
) -> Dict[str, Any]:
    score = compute_score(res)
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
            f"{scenario['description']}; {policy_name} (d={p1_depth}) vs "
            f"fixed_opp_d{OPP_DEPTH} (d={OPP_DEPTH}) -> {res['outcome']} "
            f"(R={res['final_state']['red_count']}, Y={res['final_state']['yellow_count']}) "
            f"in {res['plies']} plies"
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
            "p1_turns": res["p1_turns"],
            "p2_turns": res["p2_turns"],
            "p1_eval_last": res["p1_eval_last"],
            "game_code": res["game_code"],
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
        print("Building connect_bot_driver from unmodified upstream C source ...")
        build_driver()

    args.out_runs.mkdir(parents=True, exist_ok=True)
    args.out_summary.parent.mkdir(parents=True, exist_ok=True)

    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    records: List[Dict[str, Any]] = []
    double_run_all_match = True

    for sc in SCENARIOS:
        for policy_name, p1_depth, agent_id in POLICIES:
            r1 = run_match(sc["opening"], p1_depth, OPP_DEPTH, sc["seed"])
            r2 = run_match(sc["opening"], p1_depth, OPP_DEPTH, sc["seed"])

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
                    "red_count": fs["red_count"],
                    "yellow_count": fs["yellow_count"],
                    "final_score": rep1["final_score"],
                    "plies": rep1["frames_or_moves"],
                    "game_code": rep1["extra"]["game_code"],
                    "determinism_hash": rep1["determinism_hash"],
                    "actions_sha256": rep1["actions_sha256"],
                    "state_sha256": rep1["state_sha256"],
                    "double_run_match": match_ok,
                    "elapsed_ms_run1": r1["elapsed_ms"],
                    "elapsed_ms_run2": r2["elapsed_ms"],
                }
            )
            print(
                f"{sc['level_id']:20s} {policy_name:20s} "
                f"{rep1['extra']['outcome']:4s} "
                f"R={fs['red_count']:2d} Y={fs['yellow_count']:2d} "
                f"score={rep1['final_score']:4d} plies={rep1['frames_or_moves']:2d} "
                f"ms={r1['elapsed_ms']:7.2f} det={rep1['determinism_hash'][:18]}..."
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
