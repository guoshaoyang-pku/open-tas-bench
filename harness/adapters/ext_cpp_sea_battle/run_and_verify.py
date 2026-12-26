#!/usr/bin/env python3
"""Run and double-verify ext_cpp_sea_battle against unmodified senqx/sea-battle SBGame.cpp."""

import argparse
import datetime
import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path

GAME_ID = "ext_cpp_sea_battle"
COMMIT_SHA = "36ac2345086a288e61fbbf54f200c253546bb8f9"
REPO = "senqx/sea-battle"

SEEDS = [
    ("seed01_101", 101),
    ("seed02_202", 202),
    ("seed03_303", 303),
    ("seed04_404", 404),
    ("seed05_505", 505),
    ("seed06_606", 606),
    ("seed07_707", 707),
    ("seed08_808", 808),
]

POLICIES = [
    "baseline_parity_hunt",
    "tas_prob_density",
]


def sha256_prefixed(data: str) -> str:
    return "sha256:" + hashlib.sha256(data.encode("utf-8")).hexdigest()


def canonical_json(obj) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=True)


def run_driver(binary: str, seed: int, policy: str) -> dict:
    proc = subprocess.run(
        ["nice", "-n", "10", binary, str(seed), policy],
        capture_output=True,
        text=True,
        check=True,
        timeout=60,
    )
    return json.loads(proc.stdout)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--binary", required=True, help="Path to compiled sea_battle_driver binary")
    parser.add_argument("--out-runs", required=True, help="Directory for replay JSON outputs")
    parser.add_argument("--summary-out", required=True, help="Path to summary.json output")
    args = parser.parse_args()

    out_runs = Path(args.out_runs)
    out_runs.mkdir(parents=True, exist_ok=True)
    summary_out = Path(args.summary_out)
    summary_out.parent.mkdir(parents=True, exist_ok=True)

    verified_at = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows = []
    all_ok = True

    for label, seed in SEEDS:
        for policy in POLICIES:
            r1 = run_driver(args.binary, seed, policy)
            r2 = run_driver(args.binary, seed, policy)

            actions_sha1 = sha256_prefixed(canonical_json(r1["actions"]))
            actions_sha2 = sha256_prefixed(canonical_json(r2["actions"]))

            state_payload_1 = {
                "fleet": r1["fleet"],
                "outcomes": r1["outcomes"],
                "final_board": r1["final_board"],
                "shots": r1["shots"],
                "hits": r1["hits"],
                "misses": r1["misses"],
                "ships_sunk": r1["ships_sunk"],
                "solved": r1["solved"],
                "budget_exceeded": r1["budget_exceeded"],
            }
            state_payload_2 = {
                "fleet": r2["fleet"],
                "outcomes": r2["outcomes"],
                "final_board": r2["final_board"],
                "shots": r2["shots"],
                "hits": r2["hits"],
                "misses": r2["misses"],
                "ships_sunk": r2["ships_sunk"],
                "solved": r2["solved"],
                "budget_exceeded": r2["budget_exceeded"],
            }
            state_sha1 = sha256_prefixed(canonical_json(state_payload_1))
            state_sha2 = sha256_prefixed(canonical_json(state_payload_2))

            det_payload_1 = {
                "seed": seed,
                "policy": policy,
                "actions_sha256": actions_sha1,
                "state_sha256": state_sha1,
            }
            det_payload_2 = {
                "seed": seed,
                "policy": policy,
                "actions_sha256": actions_sha2,
                "state_sha256": state_sha2,
            }
            det_hash1 = sha256_prefixed(canonical_json(det_payload_1))
            det_hash2 = sha256_prefixed(canonical_json(det_payload_2))

            double_ok = (
                det_hash1 == det_hash2
                and actions_sha1 == actions_sha2
                and state_sha1 == state_sha2
            )
            if not double_ok:
                all_ok = False
                print(
                    f"DETERMINISM MISMATCH: {label} {policy}!",
                    file=sys.stderr,
                )

            level_id = f"{label}__{policy}"
            fname = f"{GAME_ID}_{label}_{policy}.json"
            solved = bool(r1["solved"])
            budget_exceeded = bool(r1["budget_exceeded"])

            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": level_id,
                "rng_seed": seed,
                "tick_rate_hz": 0,
                "final_score": float(r1["shots"]),
                "frames_or_moves": int(r1["shots"]),
                "metric_label": "shots_to_win",
                "higher_is_better": False,
                "solved": solved,
                "determinism_hash": det_hash1,
                "agent_id": policy,
                "verified_at": verified_at,
                "verified_double_run": double_ok,
                "notes": (
                    f"{REPO} {label} (seed={seed}, 10x10 fleet 1x4/2x3/3x2/4x1, 8-connected no-touch). "
                    f"Policy={policy}; solved={solved}; shots={r1['shots']}/100 "
                    f"(hits={r1['hits']}, misses={r1['misses']}, ships_sunk={r1['ships_sunk']}/10, "
                    f"halo_cleared={r1['halo_cells_cleared']})."
                ),
                "actions": r1["actions"],
                "extra": {
                    "solved": solved,
                    "budget_exceeded": budget_exceeded,
                    "seed_label": label,
                    "policy": policy,
                    "shots": r1["shots"],
                    "hits": r1["hits"],
                    "misses": r1["misses"],
                    "ships_sunk": r1["ships_sunk"],
                    "halo_cells_cleared": r1["halo_cells_cleared"],
                    "fleet": r1["fleet"],
                    "outcomes": r1["outcomes"],
                    "final_board": r1["final_board"],
                    "elapsed_us_run1": r1["elapsed_us"],
                    "elapsed_us_run2": r2["elapsed_us"],
                    "actions_sha256": actions_sha1,
                    "state_sha256": state_sha1,
                },
            }

            (out_runs / fname).write_text(
                json.dumps(replay, indent=2, ensure_ascii=True) + "\n",
                encoding="utf-8",
            )
            rows.append(
                {
                    "filename": fname,
                    "seed_label": label,
                    "rng_seed": seed,
                    "policy": policy,
                    "solved": solved,
                    "budget_exceeded": budget_exceeded,
                    "shots": r1["shots"],
                    "hits": r1["hits"],
                    "misses": r1["misses"],
                    "ships_sunk": r1["ships_sunk"],
                    "halo_cells_cleared": r1["halo_cells_cleared"],
                    "verified_double_run": double_ok,
                    "determinism_hash": det_hash1,
                    "actions_sha256": actions_sha1,
                    "state_sha256": state_sha1,
                    "elapsed_us_run1": r1["elapsed_us"],
                    "elapsed_us_run2": r2["elapsed_us"],
                }
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": REPO,
        "upstream_url": f"https://github.com/{REPO}",
        "commit_sha": COMMIT_SHA,
        "license": "MIT",
        "metric_label": "shots_to_win",
        "higher_is_better": False,
        "total_runs": len(rows),
        "solved_runs": sum(1 for r in rows if r["solved"]),
        "double_run_all_match": all_ok,
        "verified_at": verified_at,
        "runs": rows,
    }
    summary_out.write_text(
        json.dumps(summary, indent=2, ensure_ascii=True) + "\n",
        encoding="utf-8",
    )
    print(f"Completed {len(rows)} runs. solved={summary['solved_runs']}/{len(rows)} double_run_all_match={all_ok}")
    if not all_ok:
        sys.exit(1)


if __name__ == "__main__":
    main()
