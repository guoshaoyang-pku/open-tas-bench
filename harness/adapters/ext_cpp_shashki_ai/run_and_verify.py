#!/usr/bin/env python3
"""Run and double-run verify ext_cpp_shashki_ai across 8 positions x 2 policies."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import subprocess

GAME_ID = "ext_cpp_shashki_ai"
COMMIT_SHA = "76ba4f38e666e073f6b6d507a1d13c13963d7577"
OPP_DEPTH = 3
OPP_EVAL = "material"

POSITIONS = [
    ("pos01_std_open", 101),
    ("pos02_open_black", 202),
    ("pos03_center_mid", 303),
    ("pos04_tactical_mid", 404),
    ("pos05_promo_race", 505),
    ("pos06_king_duel", 606),
    ("pos07_endgame", 707),
    ("pos08_flank_black", 808),
]

POLICIES = [
    ("baseline_depth1", 1, "material"),
    ("tas_depth5_pos", 5, "pos"),
]


def sha256_prefixed(text: str) -> str:
    return "sha256:" + hashlib.sha256(text.encode("utf-8")).hexdigest()


def canonical_json(obj) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"))


def compute_hashes(res: dict) -> tuple[str, str, str]:
    actions_sha = sha256_prefixed(canonical_json(res["actions"]))
    state_payload = {
        "final_bk": res["final_bk"],
        "final_wt": res["final_wt"],
        "winner": res["winner"],
        "term_reason": res["term_reason"],
        "solved": res["solved"],
        "material_margin": res["material_margin"],
        "total_plies": res["total_plies"],
    }
    state_sha = sha256_prefixed(canonical_json(state_payload))
    det_payload = {
        "pos_id": res["pos_id"],
        "seed": res["seed"],
        "policy": res["policy"],
        "policy_depth": res["policy_depth"],
        "policy_eval": res["policy_eval"],
        "opp_depth": res["opp_depth"],
        "opp_eval": res["opp_eval"],
        "tas_side": res["tas_side"],
        "winner": res["winner"],
        "solved": res["solved"],
        "material_margin": res["material_margin"],
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
    }
    det_sha = sha256_prefixed(canonical_json(det_payload))
    return det_sha, actions_sha, state_sha


def run_once(binary: str, pos_id: str, policy: str, policy_depth: int, policy_eval: str) -> dict:
    cmd = [
        binary,
        "--pos", pos_id,
        "--policy", policy,
        "--policy-depth", str(policy_depth),
        "--policy-eval", policy_eval,
        "--opp-depth", str(OPP_DEPTH),
        "--opp-eval", OPP_EVAL,
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=True)
    return json.loads(proc.stdout.strip())


def run_and_verify_pair(args_tuple):
    binary, pos_id, seed, policy, policy_depth, policy_eval, verified_at = args_tuple
    r1 = run_once(binary, pos_id, policy, policy_depth, policy_eval)
    r2 = run_once(binary, pos_id, policy, policy_depth, policy_eval)

    h1 = compute_hashes(r1)
    h2 = compute_hashes(r2)
    if h1 != h2:
        raise RuntimeError(
            f"Determinism mismatch for {pos_id} {policy}: run1={h1} vs run2={h2}"
        )

    det_sha, actions_sha, state_sha = h1
    filename = f"{GAME_ID}_{pos_id}_{policy}.json"
    record = {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": f"{pos_id}__{policy}",
        "rng_seed": seed,
        "tick_rate_hz": 0,
        "final_score": float(r1["material_margin"]),
        "frames_or_moves": int(r1["total_plies"]),
        "metric_label": "material_margin",
        "higher_is_better": True,
        "solved": bool(r1["solved"]),
        "determinism_hash": det_sha,
        "agent_id": policy,
        "verified_at": verified_at,
        "verified_double_run": True,
        "notes": (
            f"mpcal/shashki-ai {pos_id} (seed={seed}, tas_side={r1['tas_side']}, "
            f"opp_depth={OPP_DEPTH}, opp_eval={OPP_EVAL}). "
            f"Policy={policy} (depth={policy_depth}, eval={policy_eval}); "
            f"winner={r1['winner']} ({r1['term_reason']}); solved={r1['solved']}; "
            f"material_margin={r1['material_margin']:+d}; plies={r1['total_plies']}; "
            f"policy_nodes={r1['policy_nodes']}."
        ),
        "actions": r1["actions"],
        "extra": {
            "solved": bool(r1["solved"]),
            "budget_exceeded": False,
            "pos_id": pos_id,
            "seed": seed,
            "policy": policy,
            "policy_depth": policy_depth,
            "policy_eval": policy_eval,
            "opp_depth": OPP_DEPTH,
            "opp_eval": OPP_EVAL,
            "tas_side": r1["tas_side"],
            "init_bk": r1["init_bk"],
            "init_wt": r1["init_wt"],
            "init_blacks_turn": r1["init_blacks_turn"],
            "final_bk": r1["final_bk"],
            "final_wt": r1["final_wt"],
            "final_black_men": r1["final_black_men"],
            "final_black_kings": r1["final_black_kings"],
            "final_white_men": r1["final_white_men"],
            "final_white_kings": r1["final_white_kings"],
            "winner": r1["winner"],
            "term_reason": r1["term_reason"],
            "material_margin": r1["material_margin"],
            "policy_turns": r1["policy_turns"],
            "total_plies": r1["total_plies"],
            "policy_nodes": r1["policy_nodes"],
            "opp_nodes": r1["opp_nodes"],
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
        (args.binary, pos_id, seed, policy, depth, ev, verified_at)
        for (pos_id, seed) in POSITIONS
        for (policy, depth, ev) in POLICIES
    ]

    results = []
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        for filename, record in pool.map(run_and_verify_pair, tasks):
            (out_runs / filename).write_text(json.dumps(record, indent=2) + "\n")
            ex = record["extra"]
            results.append({
                "filename": filename,
                "pos_id": ex["pos_id"],
                "seed": ex["seed"],
                "tas_side": ex["tas_side"],
                "policy": ex["policy"],
                "policy_depth": ex["policy_depth"],
                "policy_eval": ex["policy_eval"],
                "opp_depth": ex["opp_depth"],
                "winner": ex["winner"],
                "term_reason": ex["term_reason"],
                "solved": record["solved"],
                "material_margin": ex["material_margin"],
                "total_plies": ex["total_plies"],
                "policy_nodes": ex["policy_nodes"],
                "determinism_hash": record["determinism_hash"],
                "actions_sha256": ex["actions_sha256"],
                "state_sha256": ex["state_sha256"],
                "elapsed_us_run1": ex["elapsed_us_run1"],
                "elapsed_us_run2": ex["elapsed_us_run2"],
            })
            print(
                f"[VERIFIED] {filename}: solved={record['solved']} "
                f"winner={ex['winner']} margin={ex['material_margin']:+d} "
                f"plies={ex['total_plies']} nodes={ex['policy_nodes']} "
                f"ms={ex['elapsed_us_run1']/1000:.1f}",
                flush=True,
            )

    summary = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "opp_depth": OPP_DEPTH,
        "opp_eval": OPP_EVAL,
        "verified_at": verified_at,
        "total_runs": len(results),
        "double_run_verified": len(results),
        "by_policy": {},
        "runs": results,
    }
    for policy, _, _ in POLICIES:
        pr = [r for r in results if r["policy"] == policy]
        summary["by_policy"][policy] = {
            "runs": len(pr),
            "wins": sum(1 for r in pr if r["solved"]),
            "draws": sum(1 for r in pr if r["winner"] == "draw"),
            "losses": sum(1 for r in pr if (not r["solved"] and r["winner"] != "draw")),
            "avg_margin": round(sum(r["material_margin"] for r in pr) / len(pr), 3),
            "avg_plies": round(sum(r["total_plies"] for r in pr) / len(pr), 2),
            "avg_nodes": round(sum(r["policy_nodes"] for r in pr) / len(pr), 1),
        }

    Path(args.out_summary).write_text(json.dumps(summary, indent=2) + "\n")
    print("ALL_DONE", json.dumps(summary["by_policy"]))


if __name__ == "__main__":
    main()
