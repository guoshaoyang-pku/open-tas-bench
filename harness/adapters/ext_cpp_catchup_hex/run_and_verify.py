#!/usr/bin/env python3
"""Run and double-run verify ext_cpp_catchup_hex across 8 positions x 2 policies."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import subprocess
import sys

GAME_ID = "ext_cpp_catchup_hex"
COMMIT_SHA = "a650585abaead9464efc8cf1323f25f850162e29"
OPP_DEPTH = 2
TT_BITS = 16

POSITIONS = [
    ("pos01_open_s101", 101, 12),
    ("pos02_open_s202", 202, 16),
    ("pos03_mid_s303", 303, 20),
    ("pos04_mid_s404", 404, 24),
    ("pos05_mid_s505", 505, 28),
    ("pos06_late_s606", 606, 32),
    ("pos07_end_s707", 707, 36),
    ("pos08_end_s808", 808, 40),
]

POLICIES = [
    ("baseline_depth1", 1),
    ("tas_depth3", 3),
]


def sha256_prefixed(text: str) -> str:
    return "sha256:" + hashlib.sha256(text.encode("utf-8")).hexdigest()


def canonical_json(obj) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"))


def compute_hashes(res: dict) -> tuple[str, str, str]:
    actions_sha = sha256_prefixed(canonical_json(res["actions"]))
    state_payload = {
        "final_board": res["final_board"],
        "zobrist": res["zobrist"],
        "compare_final": res["compare_final"],
        "policy_largest": res["policy_largest"],
        "opp_largest": res["opp_largest"],
        "policy_groups": res["policy_groups"],
        "opp_groups": res["opp_groups"],
        "solved": res["solved"],
    }
    state_sha = sha256_prefixed(canonical_json(state_payload))
    det_payload = {
        "seed": res["seed"],
        "stones": res["stones"],
        "policy": res["policy"],
        "policy_depth": res["policy_depth"],
        "opp_depth": res["opp_depth"],
        "tas_player": res["tas_player"],
        "winner": res["winner"],
        "solved": res["solved"],
        "largest_margin": res["largest_margin"],
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
    }
    det_sha = sha256_prefixed(canonical_json(det_payload))
    return det_sha, actions_sha, state_sha


def run_once(binary: str, seed: int, stones: int, policy: str, policy_depth: int) -> dict:
    cmd = [
        binary,
        "--seed", str(seed),
        "--stones", str(stones),
        "--policy", policy,
        "--policy-depth", str(policy_depth),
        "--opp-depth", str(OPP_DEPTH),
        "--tt-bits", str(TT_BITS),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=True)
    return json.loads(proc.stdout.strip())


def run_and_verify_pair(args_tuple):
    binary, pos_label, seed, stones, policy, policy_depth, verified_at = args_tuple
    r1 = run_once(binary, seed, stones, policy, policy_depth)
    r2 = run_once(binary, seed, stones, policy, policy_depth)

    h1 = compute_hashes(r1)
    h2 = compute_hashes(r2)
    if h1 != h2:
        raise RuntimeError(
            f"Determinism mismatch for {pos_label} {policy}: run1={h1} vs run2={h2}"
        )

    det_sha, actions_sha, state_sha = h1
    filename = f"{GAME_ID}_{pos_label}_{policy}.json"
    record = {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": f"{pos_label}__{policy}",
        "rng_seed": seed,
        "tick_rate_hz": 0,
        "final_score": float(r1["largest_margin"]),
        "frames_or_moves": int(r1["total_turns"]),
        "metric_label": "largest_group_margin",
        "higher_is_better": True,
        "solved": bool(r1["solved"]),
        "determinism_hash": det_sha,
        "agent_id": policy,
        "verified_at": verified_at,
        "verified_double_run": True,
        "notes": (
            f"AlteaMaastricht/catchup-ai-engine {pos_label} (seed={seed}, stones={stones}, "
            f"initial_empty={r1['initial_empty']}/61, tas_player={r1['tas_player']}, "
            f"opp_depth={OPP_DEPTH}). Policy={policy} (depth={policy_depth}); "
            f"winner={r1['winner']}; solved={r1['solved']}; "
            f"largest={r1['policy_largest']} vs {r1['opp_largest']} "
            f"(margin={r1['largest_margin']:+d}); policy_nodes={r1['policy_nodes']}."
        ),
        "actions": r1["actions"],
        "extra": {
            "solved": bool(r1["solved"]),
            "budget_exceeded": False,
            "pos_label": pos_label,
            "seed": seed,
            "stones": stones,
            "initial_empty": r1["initial_empty"],
            "policy": policy,
            "policy_depth": policy_depth,
            "opp_depth": OPP_DEPTH,
            "tas_player": r1["tas_player"],
            "winner": r1["winner"],
            "compare_final": r1["compare_final"],
            "terminal_score": r1["terminal_score"],
            "policy_largest": r1["policy_largest"],
            "opp_largest": r1["opp_largest"],
            "largest_margin": r1["largest_margin"],
            "policy_groups": r1["policy_groups"],
            "opp_groups": r1["opp_groups"],
            "policy_turns": r1["policy_turns"],
            "total_turns": r1["total_turns"],
            "policy_nodes": r1["policy_nodes"],
            "opp_nodes": r1["opp_nodes"],
            "max_completed_depth": r1["max_completed_depth"],
            "final_board": r1["final_board"],
            "zobrist": r1["zobrist"],
            "elapsed_us_run1": r1["elapsed_us"],
            "elapsed_us_run2": r2["elapsed_us"],
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
        },
    }
    return filename, record


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--binary", required=True)
    parser.add_argument("--out-runs", required=True)
    parser.add_argument("--out-summary", required=True)
    parser.add_argument("--workers", type=int, default=8)
    args = parser.parse_args()

    out_runs = Path(args.out_runs)
    out_runs.mkdir(parents=True, exist_ok=True)
    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    tasks = [
        (args.binary, pos_label, seed, stones, policy, depth, verified_at)
        for (pos_label, seed, stones) in POSITIONS
        for (policy, depth) in POLICIES
    ]

    results = []
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        for filename, record in pool.map(run_and_verify_pair, tasks):
            (out_runs / filename).write_text(json.dumps(record, indent=2) + "\n")
            ex = record["extra"]
            results.append({
                "filename": filename,
                "pos_label": ex["pos_label"],
                "seed": ex["seed"],
                "stones": ex["stones"],
                "initial_empty": ex["initial_empty"],
                "tas_player": ex["tas_player"],
                "policy": ex["policy"],
                "policy_depth": ex["policy_depth"],
                "opp_depth": ex["opp_depth"],
                "winner": ex["winner"],
                "solved": record["solved"],
                "policy_largest": ex["policy_largest"],
                "opp_largest": ex["opp_largest"],
                "largest_margin": ex["largest_margin"],
                "policy_turns": ex["policy_turns"],
                "total_turns": ex["total_turns"],
                "policy_nodes": ex["policy_nodes"],
                "determinism_hash": record["determinism_hash"],
                "actions_sha256": ex["actions_sha256"],
                "state_sha256": ex["state_sha256"],
                "elapsed_us_run1": ex["elapsed_us_run1"],
                "elapsed_us_run2": ex["elapsed_us_run2"],
            })
            print(
                f"[VERIFIED] {filename}: solved={record['solved']} "
                f"largest={ex['policy_largest']}v{ex['opp_largest']} "
                f"margin={ex['largest_margin']:+d} nodes={ex['policy_nodes']} "
                f"ms={ex['elapsed_us_run1']/1000:.1f}",
                flush=True,
            )

    summary = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "opp_depth": OPP_DEPTH,
        "tt_bits": TT_BITS,
        "verified_at": verified_at,
        "total_runs": len(results),
        "double_run_verified": len(results),
        "by_policy": {},
        "runs": results,
    }
    for policy, _ in POLICIES:
        pr = [r for r in results if r["policy"] == policy]
        summary["by_policy"][policy] = {
            "runs": len(pr),
            "wins": sum(1 for r in pr if r["solved"]),
            "avg_margin": round(sum(r["largest_margin"] for r in pr) / len(pr), 3),
            "avg_nodes": round(sum(r["policy_nodes"] for r in pr) / len(pr), 1),
        }

    Path(args.out_summary).write_text(json.dumps(summary, indent=2) + "\n")
    print("ALL_DONE", json.dumps(summary["by_policy"]))


if __name__ == "__main__":
    main()
