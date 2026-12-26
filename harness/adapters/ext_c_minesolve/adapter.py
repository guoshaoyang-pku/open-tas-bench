#!/usr/bin/env python3
"""
open-tas-bench adapter for totte174/minesolve (C, MIT, commit ac5230347bce).

Runs inside the working directory where `driver` (compiled from driver.c +
unmodified upstream/src/lib/*.c) resides, performs strict double-run
determinism verification across 8 diverse seeded Minesweeper boards and 2
policies (16 runs total), and writes canonical replay JSONs + summary.json.
"""
from __future__ import annotations

import hashlib
import json
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

GAME_ID = "ext_c_minesolve"
UPSTREAM_REPO = "https://github.com/totte174/minesolve"
UPSTREAM_COMMIT_SHORT = "ac5230347bce"
UPSTREAM_COMMIT_FULL = "ac5230347bced21b02b2480665ca4e5efe277120"
UPSTREAM_LICENSE = "MIT"
FP_FLAGS = "-O2 -ffp-contract=off -fno-fast-math -fno-math-errno -Wall -Wextra"
METRIC_LABEL = "safe_cells_revealed (higher is better)"

# 8 diverse deterministic seeded boards (with guaranteed safe 3x3 opening)
BOARDS = [
    {"level_id": "beginner_easy_s101",      "w": 9,  "h": 9,  "mines": 10, "wrap": 0, "seed": 101, "start": "4,4"},
    {"level_id": "beginner_std_s202",       "w": 9,  "h": 9,  "mines": 12, "wrap": 0, "seed": 202, "start": "4,4"},
    {"level_id": "beginner_dense_s303",     "w": 9,  "h": 9,  "mines": 15, "wrap": 0, "seed": 303, "start": "4,4"},
    {"level_id": "intermediate_std_s404",   "w": 16, "h": 16, "mines": 40, "wrap": 0, "seed": 404, "start": "8,8"},
    {"level_id": "intermediate_dense_s505", "w": 16, "h": 16, "mines": 45, "wrap": 0, "seed": 505, "start": "8,8"},
    {"level_id": "expert_mod_s606",         "w": 30, "h": 16, "mines": 85, "wrap": 0, "seed": 606, "start": "8,15"},
    {"level_id": "expert_std_s707",         "w": 30, "h": 16, "mines": 99, "wrap": 0, "seed": 707, "start": "8,15"},
    {"level_id": "wrap_torus_s808",         "w": 12, "h": 12, "mines": 22, "wrap": 1, "seed": 808, "start": "6,6"},
]

POLICIES = [
    "baseline_local_rules",
    "minesolve_csp_d2",
]


def sha256_prefixed(payload: str) -> str:
    return "sha256:" + hashlib.sha256(payload.encode("utf-8")).hexdigest()


def canonical_json(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"))


def run_driver(binary: Path, board: dict[str, Any], policy: str) -> tuple[dict[str, Any], float]:
    cmd = [
        str(binary),
        str(board["w"]),
        str(board["h"]),
        str(board["mines"]),
        str(board["wrap"]),
        str(board["seed"]),
        board["start"],
        policy,
    ]
    t0 = time.perf_counter()
    proc = subprocess.run(cmd, check=True, capture_output=True, text=True)
    dt = time.perf_counter() - t0
    return json.loads(proc.stdout), dt


def compute_hashes(raw: dict[str, Any]) -> tuple[str, str, str]:
    actions_sha = sha256_prefixed(canonical_json(raw["actions"]))
    state_sha = sha256_prefixed(raw["final_state"])
    det_payload = canonical_json({
        "game_id": GAME_ID,
        "commit_sha": UPSTREAM_COMMIT_SHORT,
        "w": raw["w"],
        "h": raw["h"],
        "mines": raw["mines"],
        "wrapping": raw["wrapping"],
        "seed": raw["seed"],
        "policy": raw["policy"],
        "solved": raw["solved"],
        "mines_hit": raw["mines_hit"],
        "safe_revealed": raw["safe_revealed"],
        "safe_total": raw["safe_total"],
        "steps": raw["steps"],
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
    })
    det_hash = sha256_prefixed(det_payload)
    return det_hash, actions_sha, state_sha


def main() -> int:
    if len(sys.argv) < 3:
        print(f"Usage: {sys.argv[0]} <driver_binary> <out_dir> [summary_path]", file=sys.stderr)
        return 1

    binary = Path(sys.argv[1]).resolve()
    out_dir = Path(sys.argv[2]).resolve()
    summary_path = Path(sys.argv[3]).resolve() if len(sys.argv) >= 4 else out_dir / "summary.json"
    out_dir.mkdir(parents=True, exist_ok=True)

    now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    baseline_scores: dict[str, int] = {}
    summary_rows: list[dict[str, Any]] = []
    replay_files: list[str] = []

    for board in BOARDS:
        lid = board["level_id"]
        for policy in POLICIES:
            run_a, dt_a = run_driver(binary, board, policy)
            run_b, dt_b = run_driver(binary, board, policy)

            det_a, act_a, st_a = compute_hashes(run_a)
            det_b, act_b, st_b = compute_hashes(run_b)

            if det_a != det_b or act_a != act_b or st_a != st_b:
                raise RuntimeError(
                    f"Double-run mismatch for {lid} / {policy}: "
                    f"det {det_a} vs {det_b}, act {act_a} vs {act_b}, st {st_a} vs {st_b}"
                )

            solved = bool(run_a["solved"])
            safe_rev = int(run_a["safe_revealed"])
            safe_tot = int(run_a["safe_total"])
            safe_pct = round(100.0 * safe_rev / safe_tot, 2) if safe_tot > 0 else 0.0

            if policy == "baseline_local_rules":
                baseline_scores[lid] = safe_rev
                delta_vs_base = 0
            else:
                delta_vs_base = safe_rev - baseline_scores[lid]

            filename = f"{GAME_ID}_{lid}_{policy}.json"
            replay_obj = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": UPSTREAM_COMMIT_SHORT,
                "level_id": lid,
                "rng_seed": int(board["seed"]),
                "tick_rate_hz": 0,
                "agent_id": policy,
                "actions": run_a["actions"],
                "final_score": safe_rev,
                "frames_or_moves": int(run_a["steps"]),
                "metric_label": METRIC_LABEL,
                "higher_is_better": True,
                "solved": solved,
                "determinism_hash": det_a,
                "verified_double_run": True,
                "verified_at": now_iso,
                "extra": {
                    "solved": solved,
                    "actions_sha256": act_a,
                    "state_sha256": st_a,
                    "width": board["w"],
                    "height": board["h"],
                    "mines": board["mines"],
                    "wrapping": bool(board["wrap"]),
                    "safe_revealed": safe_rev,
                    "safe_total": safe_tot,
                    "safe_pct": safe_pct,
                    "mines_hit": int(run_a["mines_hit"]),
                    "hit_cell": run_a["hit_cell"],
                    "forced_safe_moves": int(run_a["forced_safe_moves"]),
                    "guesses": int(run_a["guesses"]),
                    "solver_fallbacks": int(run_a["solver_fallbacks"]),
                    "last_p_loss": run_a["last_p_loss"],
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_commit": UPSTREAM_COMMIT_FULL,
                    "upstream_license": UPSTREAM_LICENSE,
                    "fp_flags": FP_FLAGS,
                    "delta_safe_vs_baseline": delta_vs_base,
                    "run_a_elapsed_sec": round(dt_a, 6),
                    "run_b_elapsed_sec": round(dt_b, 6),
                },
            }

            (out_dir / filename).write_text(json.dumps(replay_obj, indent=2) + "\n", encoding="utf-8")
            replay_files.append(filename)

            summary_rows.append({
                "level_id": lid,
                "dims": f"{board['w']}x{board['h']}/{board['mines']}m" + ("/wrap" if board["wrap"] else ""),
                "policy": policy,
                "solved": solved,
                "safe_revealed": safe_rev,
                "safe_total": safe_tot,
                "safe_pct": safe_pct,
                "steps": int(run_a["steps"]),
                "forced_safe_moves": int(run_a["forced_safe_moves"]),
                "guesses": int(run_a["guesses"]),
                "mines_hit": int(run_a["mines_hit"]),
                "solver_fallbacks": int(run_a["solver_fallbacks"]),
                "delta_safe_vs_baseline": delta_vs_base,
                "determinism_hash": det_a,
                "actions_sha256": act_a,
                "state_sha256": st_a,
                "replay_file": filename,
                "double_run_match": True,
                "run_a_elapsed_sec": round(dt_a, 6),
                "run_b_elapsed_sec": round(dt_b, 6),
            })

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_commit": UPSTREAM_COMMIT_FULL,
        "upstream_commit_short": UPSTREAM_COMMIT_SHORT,
        "upstream_license": UPSTREAM_LICENSE,
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "verified_at": now_iso,
        "total_runs": len(summary_rows),
        "double_run_matches": sum(1 for r in summary_rows if r["double_run_match"]),
        "baseline_solved": sum(1 for r in summary_rows if r["policy"] == "baseline_local_rules" and r["solved"]),
        "tas_solved": sum(1 for r in summary_rows if r["policy"] == "minesolve_csp_d2" and r["solved"]),
        "baseline_total_safe": sum(r["safe_revealed"] for r in summary_rows if r["policy"] == "baseline_local_rules"),
        "tas_total_safe": sum(r["safe_revealed"] for r in summary_rows if r["policy"] == "minesolve_csp_d2"),
        "total_safe_possible": sum(r["safe_total"] for r in summary_rows if r["policy"] == "minesolve_csp_d2"),
        "runs": summary_rows,
    }
    summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")

    print(f"OK: {len(summary_rows)} runs double-run verified (100% hash match).")
    print(f"Baseline solved: {summary['baseline_solved']}/{len(BOARDS)} ({summary['baseline_total_safe']}/{summary['total_safe_possible']} safe cells)")
    print(f"TAS (minesolve d2) solved: {summary['tas_solved']}/{len(BOARDS)} ({summary['tas_total_safe']}/{summary['total_safe_possible']} safe cells)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
