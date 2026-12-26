#!/usr/bin/env python3
"""open-tas-bench adapter for nielssp/csol (MIT) — headless FreeCell engine.

Compiles and links unmodified upstream src/card.c and src/game.c with shim.c
and driver.c (zero ncurses dependency). Every emitted action sequence is
replayed from scratch and verified by upstream csol's legal_move_stack() and
check_win_condition().

Usage (run on CPU offload host where csol_driver is built):
    python3 adapter.py --bin /dev/shm/csol_work/csol_driver --out-dir /dev/shm/csol_work/runs
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import pathlib
import subprocess
import time

ADAPTER_ID = "ext_c_csol"
UPSTREAM_REPO = "https://github.com/nielssp/csol"
UPSTREAM_COMMIT = "b3bd1938e20d890b5eafe9d620d74621aef1bf80"
UPSTREAM_COMMIT_SHORT = "b3bd1938e20d"
UPSTREAM_LICENSE = "MIT"
FP_FLAGS = "-O2 -std=c99 -ffp-contract=off -fno-fast-math -fno-math-errno"
METRIC_LABEL = "foundations_cleared (higher is better; moves tie-break lower)"

DEALS = [
    (1, "ms_deal_1", "classic_freecell_deal_1"),
    (3, "ms_deal_3", "classic_freecell_deal_3"),
    (5, "ms_deal_5", "classic_freecell_deal_5"),
    (7, "ms_deal_7", "classic_freecell_deal_7"),
    (11, "ms_deal_11", "classic_freecell_deal_11"),
    (17, "ms_deal_17", "classic_freecell_deal_17"),
    (23, "ms_deal_23", "classic_freecell_deal_23"),
    (42, "ms_deal_42", "classic_freecell_deal_42"),
]

POLICIES = [
    ("baseline_greedy", 0),
    ("tas_best_first", 350000),
]


def sha256_prefixed(data: bytes) -> str:
    return "sha256:" + hashlib.sha256(data).hexdigest()


def run_once(bin_path: str, deal_num: int, policy: str, max_nodes: int) -> tuple[dict, float]:
    cmd = ["nice", "-n", "10", bin_path, str(deal_num), policy]
    if max_nodes > 0:
        cmd.append(str(max_nodes))
    t0 = time.perf_counter()
    proc = subprocess.run(cmd, capture_output=True, text=True, check=True)
    elapsed = time.perf_counter() - t0
    payload = json.loads(proc.stdout.strip())
    return payload, elapsed


def compute_hashes(payload: dict) -> tuple[str, str, str]:
    actions_bytes = json.dumps(payload["actions"], separators=(",", ":")).encode("utf-8")
    state_bytes = payload["final_state"].encode("utf-8")
    det_blob = json.dumps(
        {
            "game_id": ADAPTER_ID,
            "commit_sha": UPSTREAM_COMMIT_SHORT,
            "deal_number": payload["deal_number"],
            "policy": payload["policy"],
            "foundations_cleared": payload["foundations_cleared"],
            "solved": payload["solved"],
            "moves": payload["moves"],
            "actions": payload["actions"],
            "final_state": payload["final_state"],
        },
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    return sha256_prefixed(det_blob), sha256_prefixed(actions_bytes), sha256_prefixed(state_bytes)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--bin", required=True, help="Path to compiled csol_driver binary")
    ap.add_argument("--out-dir", required=True, help="Output directory for replay JSONs")
    ap.add_argument("--summary-out", required=True, help="Output path for summary.json")
    args = ap.parse_args()

    out_dir = pathlib.Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    summary_rows = []
    baseline_by_deal: dict[int, dict] = {}

    for deal_num, level_id, deal_note in DEALS:
        for policy, max_nodes in POLICIES:
            run_a, t_a = run_once(args.bin, deal_num, policy, max_nodes)
            run_b, t_b = run_once(args.bin, deal_num, policy, max_nodes)

            det_a, act_a, st_a = compute_hashes(run_a)
            det_b, act_b, st_b = compute_hashes(run_b)
            if not (det_a == det_b and act_a == act_b and st_a == st_b):
                raise RuntimeError(
                    f"Determinism mismatch on deal={deal_num} policy={policy}: "
                    f"A=({det_a}, {act_a}, {st_a}) B=({det_b}, {act_b}, {st_b})"
                )

            solved = bool(run_a["solved"])
            fnd = int(run_a["foundations_cleared"])
            moves = int(run_a["moves"])
            if policy == "baseline_greedy":
                baseline_by_deal[deal_num] = {"foundations_cleared": fnd, "moves": moves}
            base = baseline_by_deal[deal_num]

            verified_at = dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z")
            replay = {
                "schema_version": "1.0",
                "game_id": ADAPTER_ID,
                "commit_sha": UPSTREAM_COMMIT_SHORT,
                "level_id": level_id,
                "rng_seed": deal_num,
                "tick_rate_hz": 0,
                "agent_id": policy,
                "actions": run_a["actions"],
                "final_score": fnd,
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
                    "deal_number": deal_num,
                    "deal_note": deal_note,
                    "variant": "freecell",
                    "foundations_cleared": fnd,
                    "moves": moves,
                    "csol_move_counter": int(run_a["csol_move_counter"]),
                    "csol_score": int(run_a["csol_score"]),
                    "nodes_expanded": int(run_a["nodes_expanded"]),
                    "delta_foundations_vs_baseline": fnd - base["foundations_cleared"],
                    "delta_moves_vs_baseline": moves - base["moves"],
                    "actions_sha256": act_a,
                    "state_sha256": st_a,
                    "final_state": run_a["final_state"],
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_commit": UPSTREAM_COMMIT,
                    "upstream_license": UPSTREAM_LICENSE,
                    "fp_flags": FP_FLAGS,
                    "run_a_elapsed_sec": round(t_a, 6),
                    "run_b_elapsed_sec": round(t_b, 6),
                },
            }

            fname = f"{ADAPTER_ID}_{level_id}_{policy}.json"
            (out_dir / fname).write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")

            summary_rows.append(
                {
                    "filename": fname,
                    "level_id": level_id,
                    "deal_number": deal_num,
                    "agent_id": policy,
                    "foundations_cleared": fnd,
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
        "adapter_id": ADAPTER_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_commit": UPSTREAM_COMMIT,
        "upstream_license": UPSTREAM_LICENSE,
        "language": "C",
        "variant": "freecell",
        "total_runs": len(summary_rows),
        "solved_by_policy": {
            pol: sum(1 for r in summary_rows if r["agent_id"] == pol and r["solved"])
            for pol, _ in POLICIES
        },
        "double_run_matches": sum(1 for r in summary_rows if r["verified_double_run"]),
        "runs": summary_rows,
    }
    pathlib.Path(args.summary_out).write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"Generated {len(summary_rows)} verified replays.")


if __name__ == "__main__":
    main()
