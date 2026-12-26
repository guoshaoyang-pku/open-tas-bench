#!/usr/bin/env python3
"""Double-run verified adapter for mevdschee/2048.c (ext_c_mevdschee_2048)."""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path

GAME_ID = "ext_c_mevdschee_2048"
UPSTREAM_REPO = "https://github.com/mevdschee/2048.c"
UPSTREAM_COMMIT_SHORT = "6e6255cb27a3"
UPSTREAM_COMMIT_FULL = "6e6255cb27a3bc296f8bb418bb80bf6fce625525"
UPSTREAM_LICENSE = "MIT"
FP_FLAGS = "-O2 -std=c99 -ffp-contract=off -fno-fast-math -fno-math-errno"
METRIC_LABEL = "final_score (higher is better; target tile 2048)"
TARGET_EXP = 11  # 2048

SEEDS = [
    ("seed_1", 1),
    ("seed_7", 7),
    ("seed_13", 13),
    ("seed_42", 42),
    ("seed_101", 101),
    ("seed_2048", 2048),
    ("seed_4096", 4096),
    ("seed_9999", 9999),
]

POLICIES = ["baseline_greedy", "tas_expectimax"]


def sha256_prefixed(data: str) -> str:
    return "sha256:" + hashlib.sha256(data.encode("utf-8")).hexdigest()


def run_once(binary: Path, seed: int, policy: str, target_exp: int, nice: bool) -> tuple[dict, float]:
    cmd = [str(binary), "--seed", str(seed), "--policy", policy, "--target-exp", str(target_exp)]
    if nice:
        cmd = ["nice", "-n", "10"] + cmd
    t0 = time.perf_counter()
    raw = subprocess.check_output(cmd, text=True)
    elapsed = time.perf_counter() - t0
    return json.loads(raw), elapsed


def compute_hashes(run: dict) -> tuple[str, str, str]:
    actions_str = json.dumps(run["actions"], separators=(",", ":"))
    state_str = run["final_state"]
    actions_sha = sha256_prefixed(actions_str)
    state_sha = sha256_prefixed(state_str)
    det_payload = json.dumps(
        {
            "game_id": GAME_ID,
            "commit_sha": UPSTREAM_COMMIT_SHORT,
            "seed": run["seed"],
            "policy": run["policy"],
            "target_tile": run["target_tile"],
            "score": run["score"],
            "max_tile": run["max_tile"],
            "moves": run["moves"],
            "solved": run["solved"],
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    det_sha = sha256_prefixed(det_payload)
    return det_sha, actions_sha, state_sha


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--bin", type=Path, required=True, help="Path to compiled driver_2048 binary")
    ap.add_argument("--runs-dir", type=Path, required=True, help="Output directory for replay JSONs")
    ap.add_argument("--summary-path", type=Path, required=True, help="Output path for summary.json")
    ap.add_argument("--target-exp", type=int, default=TARGET_EXP)
    ap.add_argument("--no-nice", action="store_true")
    args = ap.parse_args()

    args.bin = args.bin.resolve()
    args.runs_dir.mkdir(parents=True, exist_ok=True)
    args.summary_path.parent.mkdir(parents=True, exist_ok=True)

    # Sanity-check upstream built-in test suite
    test_cmd = [str(args.bin), "--test"]
    if not args.no_nice:
        test_cmd = ["nice", "-n", "10"] + test_cmd
    test_out = subprocess.check_output(test_cmd, text=True).strip()

    summary_rows = []
    double_run_matches = 0
    total_runs = 0
    solved_counts = {p: 0 for p in POLICIES}

    for level_id, seed in SEEDS:
        baseline_ref = None
        for policy in POLICIES:
            run_a, dt_a = run_once(args.bin, seed, policy, args.target_exp, not args.no_nice)
            run_b, dt_b = run_once(args.bin, seed, policy, args.target_exp, not args.no_nice)

            det_a, act_a, st_a = compute_hashes(run_a)
            det_b, act_b, st_b = compute_hashes(run_b)

            if det_a != det_b or act_a != act_b or st_a != st_b:
                raise RuntimeError(
                    f"Determinism mismatch for {level_id}/{policy}: "
                    f"det {det_a} vs {det_b}, act {act_a} vs {act_b}, state {st_a} vs {st_b}"
                )
            if (
                run_a["score"] != run_b["score"]
                or run_a["max_tile"] != run_b["max_tile"]
                or run_a["moves"] != run_b["moves"]
                or run_a["solved"] != run_b["solved"]
            ):
                raise RuntimeError(f"Metric mismatch for {level_id}/{policy}")

            double_run_matches += 1
            total_runs += 1

            solved = bool(run_a["solved"])
            score = int(run_a["score"])
            max_tile = int(run_a["max_tile"])
            moves = int(run_a["moves"])
            if solved:
                solved_counts[policy] += 1

            if policy == "baseline_greedy":
                baseline_ref = {"score": score, "max_tile": max_tile, "moves": moves}

            verified_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
            replay_filename = f"{GAME_ID}_{level_id}_{policy}.json"

            record = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": UPSTREAM_COMMIT_SHORT,
                "level_id": level_id,
                "rng_seed": seed,
                "tick_rate_hz": 0,
                "agent_id": policy,
                "actions": run_a["actions"],
                "final_score": score,
                "frames_or_moves": moves,
                "metric_label": METRIC_LABEL,
                "higher_is_better": True,
                "solved": solved,
                "determinism_hash": det_a,
                "verified_double_run": True,
                "verified_at": verified_at,
                "extra": {
                    "solved": solved,
                    "status": "solved" if solved else "unsolved",
                    "target_tile": int(run_a["target_tile"]),
                    "max_tile": max_tile,
                    "score": score,
                    "moves": moves,
                    "nodes_expanded": int(run_a["nodes_expanded"]),
                    "delta_score_vs_baseline": score - baseline_ref["score"],
                    "delta_max_tile_vs_baseline": max_tile - baseline_ref["max_tile"],
                    "delta_moves_vs_baseline": moves - baseline_ref["moves"],
                    "actions_sha256": act_a,
                    "state_sha256": st_a,
                    "final_state": run_a["final_state"],
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_commit": UPSTREAM_COMMIT_FULL,
                    "upstream_license": UPSTREAM_LICENSE,
                    "fp_flags": FP_FLAGS,
                    "prng": "SplitMix64 (deterministic spawn hook preserving upstream 90%/10% 2/4 and x=0..3,y=0..3 scan)",
                    "upstream_test_output": test_out,
                    "run_a_elapsed_sec": round(dt_a, 6),
                    "run_b_elapsed_sec": round(dt_b, 6),
                },
            }

            out_path = args.runs_dir / replay_filename
            out_path.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")

            summary_rows.append(
                {
                    "file": replay_filename,
                    "level_id": level_id,
                    "rng_seed": seed,
                    "agent_id": policy,
                    "score": score,
                    "max_tile": max_tile,
                    "moves": moves,
                    "solved": solved,
                    "nodes_expanded": int(run_a["nodes_expanded"]),
                    "determinism_hash": det_a,
                    "actions_sha256": act_a,
                    "state_sha256": st_a,
                    "verified_double_run": True,
                }
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_commit": UPSTREAM_COMMIT_FULL,
        "upstream_commit_short": UPSTREAM_COMMIT_SHORT,
        "upstream_license": UPSTREAM_LICENSE,
        "target_tile": 1 << args.target_exp,
        "total_runs": total_runs,
        "double_run_matches": double_run_matches,
        "solved_counts": solved_counts,
        "upstream_test_output": test_out,
        "runs": summary_rows,
    }
    args.summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"OK: {total_runs} runs verified ({double_run_matches}/{total_runs} double-run matches). Solved: {solved_counts}")


if __name__ == "__main__":
    main()
