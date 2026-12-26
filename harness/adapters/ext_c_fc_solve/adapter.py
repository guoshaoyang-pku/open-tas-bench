#!/usr/bin/env python3
"""
open-tas-bench adapter for shlomif/fc-solve (C FreeCell solver, MIT, commit 26aaa1238851).

Runs strict double-run determinism verification across 8 diverse classic Microsoft
FreeCell deals (including famously unsolvable #11982) and 2 policies (16 runs total):
  - baseline_dfs_cap500: soft-dfs with tight 500-iteration budget, tests order 0123456789
  - tas_astar_opt: A* (video-editing.sh weights) with 500k budget, optimization enabled

Writes canonical replay JSONs and summary.json.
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

GAME_ID = "ext_c_fc_solve"
UPSTREAM_REPO = "https://github.com/shlomif/fc-solve"
UPSTREAM_COMMIT_SHORT = "26aaa1238851"
UPSTREAM_COMMIT_FULL = "26aaa12388516b6f8be82bb5d2c0a56257a012ba"
UPSTREAM_LICENSE = "MIT"
FP_FLAGS = "-O2 -ffp-contract=off -fno-fast-math -fno-math-errno"
METRIC_LABEL = "foundations_cleared (higher is better; moves tie-break lower)"

DEALS = [
    {"level_id": "ms_deal_1",      "deal": 1,      "note": "classic_solvable"},
    {"level_id": "ms_deal_100",    "deal": 100,    "note": "standard"},
    {"level_id": "ms_deal_617",    "deal": 617,    "note": "classic_harder"},
    {"level_id": "ms_deal_1941",   "deal": 1941,   "note": "classic_hard"},
    {"level_id": "ms_deal_6182",   "deal": 6182,   "note": "standard_mid"},
    {"level_id": "ms_deal_11982",  "deal": 11982,  "note": "famously_unsolvable"},
    {"level_id": "ms_deal_31999",  "deal": 31999,  "note": "classic_late_32k"},
    {"level_id": "ms_deal_100000", "deal": 100000, "note": "extended_range"},
]

POLICIES = [
    "baseline_dfs_cap500",
    "tas_astar_opt",
]


def sha256_prefixed(payload: str) -> str:
    return "sha256:" + hashlib.sha256(payload.encode("utf-8")).hexdigest()


def canonical_json(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"))


def run_driver(binary: Path, deal: int, policy: str) -> tuple[dict[str, Any], float]:
    cmd = [str(binary), str(deal), policy]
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
        "deal": raw["deal"],
        "policy": raw["policy"],
        "solved": raw["solved"],
        "status": raw["status"],
        "ret_code": raw["ret_code"],
        "iterations": raw["iterations"],
        "iter_limit": raw["iter_limit"],
        "states_in_collection": raw["states_in_collection"],
        "moves": raw["moves"],
        "foundations_cleared": raw["foundations_cleared"],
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
    baseline_moves: dict[str, int] = {}
    summary_rows: list[dict[str, Any]] = []
    replay_files: list[str] = []

    for entry in DEALS:
        lid = entry["level_id"]
        deal = int(entry["deal"])
        for policy in POLICIES:
            run_a, dt_a = run_driver(binary, deal, policy)
            run_b, dt_b = run_driver(binary, deal, policy)

            det_a, act_a, st_a = compute_hashes(run_a)
            det_b, act_b, st_b = compute_hashes(run_b)

            if det_a != det_b or act_a != act_b or st_a != st_b:
                raise RuntimeError(
                    f"Double-run mismatch for {lid} / {policy}: "
                    f"det {det_a} vs {det_b}, act {act_a} vs {act_b}, st {st_a} vs {st_b}"
                )

            solved = bool(run_a["solved"])
            moves = int(run_a["moves"])
            founds = int(run_a["foundations_cleared"])

            if policy == "baseline_dfs_cap500":
                baseline_moves[lid] = moves if solved else 0
                delta_moves = 0
            else:
                base_m = baseline_moves[lid]
                delta_moves = (moves - base_m) if (solved and base_m > 0) else None

            filename = f"{GAME_ID}_{lid}_{policy}.json"
            replay_obj = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": UPSTREAM_COMMIT_SHORT,
                "level_id": lid,
                "rng_seed": deal,
                "tick_rate_hz": 0,
                "agent_id": policy,
                "actions": run_a["actions"],
                "final_score": founds,
                "frames_or_moves": moves,
                "metric_label": METRIC_LABEL,
                "higher_is_better": True,
                "solved": solved,
                "determinism_hash": det_a,
                "verified_double_run": True,
                "verified_at": now_iso,
                "extra": {
                    "solved": solved,
                    "status": run_a["status"],
                    "ret_code": int(run_a["ret_code"]),
                    "deal_number": deal,
                    "deal_note": entry["note"],
                    "iterations": int(run_a["iterations"]),
                    "iter_limit": int(run_a["iter_limit"]),
                    "states_in_collection": int(run_a["states_in_collection"]),
                    "moves": moves,
                    "foundations_cleared": founds,
                    "delta_moves_vs_baseline": delta_moves,
                    "actions_sha256": act_a,
                    "state_sha256": st_a,
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_commit": UPSTREAM_COMMIT_FULL,
                    "upstream_license": UPSTREAM_LICENSE,
                    "fp_flags": FP_FLAGS,
                    "run_a_elapsed_sec": round(dt_a, 6),
                    "run_b_elapsed_sec": round(dt_b, 6),
                },
            }

            (out_dir / filename).write_text(json.dumps(replay_obj, indent=2) + "\n", encoding="utf-8")
            replay_files.append(filename)

            summary_rows.append({
                "level_id": lid,
                "deal": deal,
                "note": entry["note"],
                "policy": policy,
                "solved": solved,
                "status": run_a["status"],
                "iterations": int(run_a["iterations"]),
                "iter_limit": int(run_a["iter_limit"]),
                "states_in_collection": int(run_a["states_in_collection"]),
                "moves": moves,
                "foundations_cleared": founds,
                "delta_moves_vs_baseline": delta_moves,
                "determinism_hash": det_a,
                "actions_sha256": act_a,
                "state_sha256": st_a,
                "replay_file": filename,
                "run_a_elapsed_sec": round(dt_a, 6),
                "run_b_elapsed_sec": round(dt_b, 6),
            })

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_commit": UPSTREAM_COMMIT_FULL,
        "upstream_license": UPSTREAM_LICENSE,
        "generated_at": now_iso,
        "total_runs": len(summary_rows),
        "double_run_verified": len(summary_rows),
        "policies": POLICIES,
        "baseline_solved": sum(1 for r in summary_rows if r["policy"] == "baseline_dfs_cap500" and r["solved"]),
        "tas_solved": sum(1 for r in summary_rows if r["policy"] == "tas_astar_opt" and r["solved"]),
        "replay_files": replay_files,
        "rows": summary_rows,
    }
    summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(replay_files)} verified replay JSONs and {summary_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
