"""CLI runner and double-run verifier for ext_py_roguegen_alexfast."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from adapter import (  # noqa: E402
    COMMIT_SHA,
    GAME_ID,
    LICENSE_NAME,
    METRIC_LABEL,
    SCENARIOS,
    UPSTREAM_REPO,
    UPSTREAM_URL,
    run_once,
)


def main() -> int:
    parser = argparse.ArgumentParser(description="Run and double-verify ext_py_roguegen_alexfast replays.")
    parser.add_argument("--upstream-dir", default="/dev/shm/roguelike_gen_work", help="Directory containing upstream dungeon.py")
    parser.add_argument("--out-runs-dir", required=True, help="Output directory for replay JSON files")
    parser.add_argument("--out-summary", required=True, help="Output path for summary.json")
    args = parser.parse_args()

    runs_dir = Path(args.out_runs_dir)
    runs_dir.mkdir(parents=True, exist_ok=True)
    summary_path = Path(args.out_summary)
    summary_path.parent.mkdir(parents=True, exist_ok=True)

    rows = []
    all_ok = True
    for scenario in SCENARIOS:
        for variant in ("baseline", "tas_opt"):
            r1 = run_once(scenario, variant, upstream_dir=args.upstream_dir)
            r2 = run_once(scenario, variant, upstream_dir=args.upstream_dir)
            match = (
                r1["determinism_hash"] == r2["determinism_hash"]
                and r1["actions_sha256"] == r2["actions_sha256"]
                and r1["state_sha256"] == r2["state_sha256"]
            )
            r1["verified_double_run"] = match
            r1["extra"]["double_run_hash_match"] = match
            r1["extra"]["solved"] = r1["solved"]
            if not match:
                all_ok = False
            fname = f"{GAME_ID}_{scenario['level_id']}_{variant}.json"
            out_fp = runs_dir / fname
            out_fp.write_text(json.dumps(r1, indent=2) + "\n", encoding="utf-8")
            rows.append(
                {
                    "file": fname,
                    "level_id": scenario["level_id"],
                    "difficulty": scenario["difficulty"],
                    "grid": f"{r1['extra']['width']}x{r1['extra']['height']}",
                    "cells": f"{scenario['cells_x']}x{scenario['cells_y']}@{scenario['cell_size']}",
                    "seed": scenario["rng_seed"],
                    "variant": variant,
                    "agent_id": r1["agent_id"],
                    "solved": r1["solved"],
                    "moves": r1["frames_or_moves"],
                    "invalid_moves": r1["extra"]["invalid_moves"],
                    "double_run_match": match,
                    "determinism_hash": r1["determinism_hash"],
                    "actions_sha256": r1["actions_sha256"],
                    "state_sha256": r1["state_sha256"],
                }
            )
            print(
                f"{fname}: solved={r1['solved']} moves={r1['frames_or_moves']} "
                f"match={match} det={r1['determinism_hash'][:19]}..."
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE_NAME,
        "language": "Python",
        "metric_label": METRIC_LABEL,
        "higher_is_better": False,
        "total_runs": len(rows),
        "all_double_run_match": all_ok,
        "baseline_solved": sum(1 for r in rows if r["variant"] == "baseline" and r["solved"]),
        "tas_opt_solved": sum(1 for r in rows if r["variant"] == "tas_opt" and r["solved"]),
        "runs": rows,
    }
    summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
