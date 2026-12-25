#!/usr/bin/env python3
import argparse
import datetime
import hashlib
import json
import os
import subprocess
import sys

GAME_ID = "ext_cpp_nurikabe"
COMMIT_SHA = "b24ae1be6b3260beadbe4934d81c8b2a71b0985a"
SOLVER_MODES = ["baseline_prop_no_guess", "tas_exact_solver"]
RNG_SEED = 1729  # upstream Grid::m_prng(1729)


def sha256_str(s: str) -> str:
    return "sha256:" + hashlib.sha256(s.encode("utf-8")).hexdigest()


def canonical_json(obj) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=True)


def run_driver(bin_path: str, puzzle_id: str, solver_mode: str) -> dict:
    proc = subprocess.run(
        [bin_path, puzzle_id, solver_mode],
        check=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    return json.loads(proc.stdout)


def compute_hashes(res: dict, level_id: str) -> tuple[str, str, str]:
    actions_sha = sha256_str(canonical_json(res["actions"]))
    state_sha = sha256_str(res["final_grid"])
    det_payload = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": RNG_SEED,
        "solved": res["solved"],
        "sitrep": res["sitrep"],
        "known_cells": res["known_cells"],
        "total_cells": res["total_cells"],
        "solved_pct": round(res["solved_pct"], 4),
        "iterations": res["iterations"],
        "failed_guesses": res["failed_guesses"],
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
    }
    det_hash = sha256_str(canonical_json(det_payload))
    return det_hash, actions_sha, state_sha


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--bin", required=True, help="Path to compiled nurikabe driver binary")
    ap.add_argument("--out-dir", required=True, help="Directory for replay JSON files")
    ap.add_argument("--summary", required=True, help="Path to write summary.json")
    args = ap.parse_args()

    os.makedirs(args.out_dir, exist_ok=True)
    os.makedirs(os.path.dirname(os.path.abspath(args.summary)), exist_ok=True)

    puzzles = json.loads(
        subprocess.run([args.bin, "--list"], check=True, stdout=subprocess.PIPE, text=True).stdout
    )
    verified_at = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    summary_rows = []
    all_matched = True

    for p in puzzles:
        pid = p["id"]
        for mode in SOLVER_MODES:
            level_id = f"{pid}__{mode}"
            r1 = run_driver(args.bin, pid, mode)
            r2 = run_driver(args.bin, pid, mode)

            d1, a1, s1 = compute_hashes(r1, level_id)
            d2, a2, s2 = compute_hashes(r2, level_id)

            match = (d1 == d2) and (a1 == a2) and (s1 == s2)
            if not match:
                all_matched = False
                raise RuntimeError(f"Double-run mismatch for {level_id}: ({d1},{a1},{s1}) != ({d2},{a2},{s2})")

            final_score = round(r1["solved_pct"], 4)
            frames_or_moves = r1["actions_count"]
            solved = bool(r1["solved"])

            notes = (
                f"microsoft/nurikabe {pid} ({r1['width']}x{r1['height']}, {r1['clues_count']} clues, {r1['tier']}). "
                f"Solver={mode}; sitrep={r1['sitrep']}; "
                f"{r1['known_cells']}/{r1['total_cells']} cells known ({final_score:.2f}%); "
                f"{r1['iterations']} iters, {r1['failed_guesses']} failed guesses."
            )

            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": level_id,
                "rng_seed": RNG_SEED,
                "tick_rate_hz": 0,
                "final_score": final_score,
                "frames_or_moves": frames_or_moves,
                "metric_label": "cells_solved_pct",
                "higher_is_better": True,
                "solved": solved,
                "determinism_hash": d1,
                "agent_id": mode,
                "verified_at": verified_at,
                "verified_double_run": match,
                "notes": notes,
                "actions": r1["actions"],
                "extra": {
                    "solved": solved,
                    "puzzle_id": pid,
                    "tier": r1["tier"],
                    "width": r1["width"],
                    "height": r1["height"],
                    "total_cells": r1["total_cells"],
                    "clues_count": r1["clues_count"],
                    "initial_known": r1["initial_known"],
                    "black_target": r1["black_target"],
                    "known_cells": r1["known_cells"],
                    "solved_pct": final_score,
                    "sitrep": r1["sitrep"],
                    "solver_mode": mode,
                    "iterations": r1["iterations"],
                    "failed_guesses": r1["failed_guesses"],
                    "actions_count": frames_or_moves,
                    "rule_counts": r1["rule_counts"],
                    "elapsed_us_run1": r1["elapsed_us"],
                    "elapsed_us_run2": r2["elapsed_us"],
                    "actions_sha256": a1,
                    "state_sha256": s1,
                    "final_grid": r1["final_grid"],
                },
            }

            fname = f"{GAME_ID}_{pid}_{mode}.json"
            fpath = os.path.join(args.out_dir, fname)
            with open(fpath, "w", encoding="utf-8") as f:
                json.dump(replay, f, indent=2)
                f.write("\n")

            summary_rows.append({
                "file": fname,
                "puzzle_id": pid,
                "tier": r1["tier"],
                "dims": f"{r1['width']}x{r1['height']}",
                "total_cells": r1["total_cells"],
                "clues_count": r1["clues_count"],
                "solver_mode": mode,
                "solved": solved,
                "sitrep": r1["sitrep"],
                "known_cells": r1["known_cells"],
                "solved_pct": final_score,
                "iterations": r1["iterations"],
                "failed_guesses": r1["failed_guesses"],
                "actions_count": frames_or_moves,
                "elapsed_us_run1": r1["elapsed_us"],
                "elapsed_us_run2": r2["elapsed_us"],
                "verified_double_run": match,
                "determinism_hash": d1,
                "actions_sha256": a1,
                "state_sha256": s1,
            })

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": "microsoft/nurikabe",
        "upstream_url": "https://github.com/microsoft/nurikabe",
        "commit_sha": COMMIT_SHA,
        "license": "MIT",
        "verified_at": verified_at,
        "total_runs": len(summary_rows),
        "all_double_run_verified": all_matched,
        "by_solver": {
            mode: {
                "solved": sum(1 for r in summary_rows if r["solver_mode"] == mode and r["solved"]),
                "total": sum(1 for r in summary_rows if r["solver_mode"] == mode),
                "mean_solved_pct": round(
                    sum(r["solved_pct"] for r in summary_rows if r["solver_mode"] == mode)
                    / max(1, sum(1 for r in summary_rows if r["solver_mode"] == mode)),
                    2,
                ),
            }
            for mode in SOLVER_MODES
        },
        "runs": summary_rows,
    }
    with open(args.summary, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)
        f.write("\n")

    print(json.dumps(summary["by_solver"], indent=2))
    print(f"Wrote {len(summary_rows)} verified replays to {args.out_dir}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
