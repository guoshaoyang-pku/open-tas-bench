#!/usr/bin/env python3
"""Deterministic double-run benchmark & replay generator for ext_cpp_mzinga (MzingaCpp)."""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

GAME_ID = "ext_cpp_mzinga"
COMMIT_SHA = "badd1d0c29a5260e20455eb20278d4bf1c934b5f"
METRIC_LABEL = "white_outcome_score"
SEED = 42
MAX_PLIES = 80

SCENARIOS = [
    {
        "id": "base-standard",
        "game_type": "Base",
        "opening": "",
        "desc": "Standard Base Hive from empty board",
    },
    {
        "id": "base-ant-spider-open",
        "game_type": "Base",
        "opening": r"wA1;bA1 -wA1;wS1 wA1\;bS1 -bA1",
        "desc": "Base Hive 4-ply Ant+Spider opening",
    },
    {
        "id": "base-queen-early",
        "game_type": "Base",
        "opening": r"wG1;bG1 -wG1;wQ wG1\;bQ -bG1;wA1 /wQ;bA1 -bQ",
        "desc": "Base Hive 6-ply early-Queen opening",
    },
    {
        "id": "base-m-mosquito",
        "game_type": "Base+M",
        "opening": "",
        "desc": "Base+Mosquito expansion from empty board",
    },
    {
        "id": "base-lp-ladybug-pillbug",
        "game_type": "Base+LP",
        "opening": "",
        "desc": "Base+Ladybug+Pillbug expansion from empty board",
    },
    {
        "id": "base-mlp-full",
        "game_type": "Base+MLP",
        "opening": "",
        "desc": "Full Base+MLP (Mosquito+Ladybug+Pillbug) from empty board",
    },
]

# Both agents play White against the exact same fixed deterministic opponent (ab_d2).
AGENTS = [
    {
        "tag": "baseline-greedy-d1",
        "agent_id": "greedy_d1",
        "white_agent": "greedy_d1",
        "black_agent": "ab_d2",
        "node_limit": 8000,
        "notes": "Baseline depth-1 greedy heuristic vs fixed ab_d2 (node_limit=8000) opponent.",
    },
    {
        "tag": "tas-ab-d3",
        "agent_id": "ab_id_d3",
        "white_agent": "ab_d3",
        "black_agent": "ab_d2",
        "node_limit": 15000,
        "notes": "Iterative-deepening alpha-beta TAS engine (up to depth 3, node_limit=15000) vs fixed ab_d2 opponent.",
    },
]


def sha256_prefixed(data: bytes) -> str:
    return "sha256:" + hashlib.sha256(data).hexdigest()


def canonical_json(obj: object) -> bytes:
    return json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")


def run_once(binary: Path, sc: dict, ag: dict, use_nice: bool = False) -> tuple[dict, float]:
    cmd = [
        str(binary.resolve()),
        "--game-type",
        sc["game_type"],
        "--white-agent",
        ag["white_agent"],
        "--black-agent",
        ag["black_agent"],
        "--max-plies",
        str(MAX_PLIES),
        "--node-limit",
        str(ag["node_limit"]),
        "--seed",
        str(SEED),
    ]
    if sc["opening"]:
        cmd.extend(["--opening", sc["opening"]])
    if use_nice:
        cmd = ["nice", "-n", "10"] + cmd

    t0 = time.monotonic()
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    elapsed_ms = (time.monotonic() - t0) * 1000.0
    if proc.returncode != 0:
        raise RuntimeError(
            f"Run failed for {sc['id']}/{ag['tag']} (rc={proc.returncode}): {proc.stderr.strip()}"
        )
    return json.loads(proc.stdout), round(elapsed_ms, 2)


def compute_hashes(res: dict) -> tuple[str, str, str]:
    actions_sha = sha256_prefixed(canonical_json(res["actions"]))
    state_payload = {
        "game_type": res["game_type"],
        "board_state": res["board_state"],
        "outcome": res["outcome"],
        "winner": res["winner"],
        "white_outcome_score": res["white_outcome_score"],
        "solved": res["solved"],
        "total_plies": res["total_plies"],
        "white_queen_surrounded": res["white_queen_surrounded"],
        "black_queen_surrounded": res["black_queen_surrounded"],
        "final_game_string": res["final_game_string"],
    }
    state_sha = sha256_prefixed(canonical_json(state_payload))
    det_payload = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "game_type": res["game_type"],
        "opening_plies": res["opening_plies"],
        "white_agent": res["white_agent"],
        "black_agent": res["black_agent"],
        "node_limit": res["node_limit"],
        "seed": res["seed"],
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "white_nodes": res["white_nodes"],
        "black_nodes": res["black_nodes"],
        "white_min_depth": res["white_min_depth"],
        "white_max_depth": res["white_max_depth"],
        "black_min_depth": res["black_min_depth"],
        "black_max_depth": res["black_max_depth"],
    }
    det_hash = sha256_prefixed(canonical_json(det_payload))
    return actions_sha, state_sha, det_hash


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--binary", type=Path, required=True)
    parser.add_argument("--out-runs", type=Path, required=True)
    parser.add_argument("--out-summary", type=Path, required=True)
    parser.add_argument("--nice", action="store_true")
    args = parser.parse_args()

    args.out_runs.mkdir(parents=True, exist_ok=True)
    args.out_summary.parent.mkdir(parents=True, exist_ok=True)

    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows = []
    all_ok = True

    for sc in SCENARIOS:
        for ag in AGENTS:
            r1, ms1 = run_once(args.binary, sc, ag, use_nice=args.nice)
            r2, ms2 = run_once(args.binary, sc, ag, use_nice=args.nice)

            a1, s1, d1 = compute_hashes(r1)
            a2, s2, d2 = compute_hashes(r2)

            if not (a1 == a2 and s1 == s2 and d1 == d2 and r1["actions"] == r2["actions"]):
                print(
                    f"NON-DETERMINISTIC: {sc['id']}/{ag['tag']} "
                    f"det1={d1} det2={d2} act1={a1} act2={a2} st1={s1} st2={s2}",
                    file=sys.stderr,
                )
                all_ok = False
                continue

            level_id = f"{sc['id']}__{ag['tag']}"
            solved = bool(r1["solved"])
            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": level_id,
                "rng_seed": SEED,
                "tick_rate_hz": 0,
                "actions": r1["actions"],
                "final_score": r1["white_outcome_score"],
                "frames_or_moves": r1["total_plies"],
                "metric_label": METRIC_LABEL,
                "higher_is_better": True,
                "solved": solved,
                "determinism_hash": d1,
                "agent_id": ag["agent_id"],
                "verified_at": verified_at,
                "verified_double_run": True,
                "notes": f"{sc['desc']}. {ag['notes']}",
                "extra": {
                    "solved": solved,
                    "scenario_id": sc["id"],
                    "game_type": r1["game_type"],
                    "opening": sc["opening"],
                    "opening_plies": r1["opening_plies"],
                    "plies_searched": r1["plies_searched"],
                    "total_plies": r1["total_plies"],
                    "max_plies_limit": MAX_PLIES,
                    "board_state": r1["board_state"],
                    "outcome": r1["outcome"],
                    "winner": r1["winner"],
                    "white_agent": r1["white_agent"],
                    "black_agent": r1["black_agent"],
                    "node_limit": r1["node_limit"],
                    "white_nodes": r1["white_nodes"],
                    "black_nodes": r1["black_nodes"],
                    "white_min_depth": r1["white_min_depth"],
                    "white_max_depth": r1["white_max_depth"],
                    "black_min_depth": r1["black_min_depth"],
                    "black_max_depth": r1["black_max_depth"],
                    "white_queen_surrounded": r1["white_queen_surrounded"],
                    "black_queen_surrounded": r1["black_queen_surrounded"],
                    "actions_sha256": a1,
                    "state_sha256": s1,
                    "final_game_string": r1["final_game_string"],
                },
            }

            run_filename = f"{GAME_ID}_{level_id.replace('-', '_').replace('__', '_')}.json"
            out_path = args.out_runs / run_filename
            out_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")

            row = {
                "scenario_id": sc["id"],
                "game_type": r1["game_type"],
                "agent_tag": ag["tag"],
                "agent_id": ag["agent_id"],
                "opponent": ag["black_agent"],
                "outcome": r1["outcome"],
                "white_outcome_score": r1["white_outcome_score"],
                "solved": solved,
                "total_plies": r1["total_plies"],
                "white_queen_surrounded": r1["white_queen_surrounded"],
                "black_queen_surrounded": r1["black_queen_surrounded"],
                "white_depth": f"{r1['white_min_depth']}-{r1['white_max_depth']}",
                "white_nodes": r1["white_nodes"],
                "elapsed_ms_run1": ms1,
                "elapsed_ms_run2": ms2,
                "verified_double_run": True,
                "replay_file": run_filename,
                "determinism_hash": d1,
                "actions_sha256": a1,
                "state_sha256": s1,
            }
            rows.append(row)
            print(
                f"OK {run_filename}: {r1['outcome']:14s} score={r1['white_outcome_score']:+d} "
                f"solved={str(solved):5s} plies={r1['total_plies']:2d} "
                f"wQ={r1['white_queen_surrounded']}/6 bQ={r1['black_queen_surrounded']}/6 "
                f"depth={row['white_depth']} nodes={r1['white_nodes']} "
                f"({ms1:.0f}ms/{ms2:.0f}ms)"
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": "https://github.com/jonthysell/MzingaCpp",
        "license": "MIT",
        "commit_sha": COMMIT_SHA,
        "generated_at": verified_at,
        "host": "pro5kvrdma2",
        "toolchain": "g++ 11.4.0 -O2 -std=c++17",
        "metric_label": METRIC_LABEL,
        "max_plies": MAX_PLIES,
        "seed": SEED,
        "total_runs": len(rows),
        "all_deterministic": all_ok,
        "runs": rows,
    }
    args.out_summary.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
