#!/usr/bin/env python3
"""Run and double-verify 8 diverse deterministic Klondike deals x 2 policies
for ShootMe/Klondike-Solver (MIT, commit 40c8bf93c0a6).
"""
import argparse
import hashlib
import json
import os
import subprocess
import time
from datetime import datetime, timezone

GAME_ID = "ext_cpp_shootme_klondike"
COMMIT_SHA = "40c8bf93c0a66e34182b0e2ff60dc37393ac17ce"

DEALS = [
    {"id": "deal_g1_d1", "type": "game", "seed": 1, "draw": 1, "tier": "easy", "desc": "Classic seed 1, Draw-1"},
    {"id": "deal_g1_d3", "type": "game", "seed": 1, "draw": 3, "tier": "medium", "desc": "Seed 1, Draw-3"},
    {"id": "deal_g3_d1", "type": "game", "seed": 3, "draw": 1, "tier": "easy", "desc": "Tactical seed 3, Draw-1"},
    {"id": "deal_g42_d1", "type": "game", "seed": 42, "draw": 1, "tier": "medium", "desc": "Seed 42, Draw-1"},
    {"id": "deal_g37547_d1", "type": "game", "seed": 37547, "draw": 1, "tier": "medium", "desc": "TestDeals.txt game 37547, Draw-1"},
    {"id": "deal_g37547_d3", "type": "game", "seed": 37547, "draw": 3, "tier": "hard", "desc": "TestDeals.txt game 37547, Draw-3"},
    {"id": "deal_g6330_d1", "type": "game", "seed": 6330, "draw": 1, "tier": "hard", "desc": "TestDeals.txt long 191-move game 6330, Draw-1"},
    {
        "id": "deal_impossible_d1",
        "type": "deck",
        "seed": 0,
        "deck": "041023134124133071102114063072031033121092131043082044122083084064061051093094054073042013091104032101113062022103052034021132012074112111123011053024081014",
        "draw": 1,
        "tier": "impossible",
        "desc": "TestDeals.txt provably impossible deck, Draw-1",
    },
]

POLICIES = [
    {"agent_id": "baseline_bounded_fast_s150", "mode": "baseline", "states": 150},
    {"agent_id": "tas_upstream_fast_solver", "mode": "tas", "states": 200000},
]


def sha256_prefixed(payload: str) -> str:
    return "sha256:" + hashlib.sha256(payload.encode("utf-8")).hexdigest()


def run_once(binary: str, deal: dict, policy: dict) -> tuple[dict, int]:
    cmd = [binary, "--deal-id", deal["id"], "--draw", str(deal["draw"]), "--mode", policy["mode"], "--states", str(policy["states"])]
    if deal["type"] == "deck":
        cmd += ["--deck", deal["deck"]]
    else:
        cmd += ["--game", str(deal["seed"])]
    t0 = time.monotonic_ns()
    proc = subprocess.run(cmd, capture_output=True, text=True, check=True)
    elapsed_us = (time.monotonic_ns() - t0) // 1000
    data = json.loads(proc.stdout)
    return data, elapsed_us


def compute_hashes(res: dict) -> tuple[str, str, str]:
    actions_sha = sha256_prefixed(json.dumps(res["actions"], separators=(",", ":")))
    state_payload = json.dumps(
        {
            "canonical_deck": res["canonical_deck"],
            "draw_count": res["draw_count"],
            "foundation_cards": res["foundation_cards"],
            "moves_normalized": res["moves_normalized"],
            "status": res["status"],
            "final_diagram": res["final_diagram"],
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    state_sha = sha256_prefixed(state_payload)
    det_payload = json.dumps(
        {
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "deal_id": res["deal_id"],
            "mode": res["mode"],
            "max_states": res["max_states"],
            "solved": res["solved"],
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    det_sha = sha256_prefixed(det_payload)
    return det_sha, actions_sha, state_sha


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--bin", required=True)
    ap.add_argument("--runs-dir", required=True)
    ap.add_argument("--summary-out", required=True)
    args = ap.parse_args()

    os.makedirs(args.runs_dir, exist_ok=True)
    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    summary_rows = []
    mismatches = 0

    for deal in DEALS:
        for pol in POLICIES:
            r1, us1 = run_once(args.bin, deal, pol)
            r2, us2 = run_once(args.bin, deal, pol)
            assert r1["replay_ok"] and r2["replay_ok"], f"Replay check failed on {deal['id']} {pol['agent_id']}"

            d1, a1, s1 = compute_hashes(r1)
            d2, a2, s2 = compute_hashes(r2)
            matched = (d1 == d2) and (a1 == a2) and (s1 == s2)
            if not matched:
                mismatches += 1
                raise RuntimeError(f"Determinism mismatch on {deal['id']} {pol['agent_id']}")

            solved = bool(r1["solved"])
            level_id = f"{deal['id']}__{pol['agent_id']}"
            out_name = f"{GAME_ID}_{deal['id']}_{pol['agent_id']}.json"
            out_path = os.path.join(args.runs_dir, out_name)

            record = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": level_id,
                "rng_seed": int(deal["seed"]),
                "tick_rate_hz": 0,
                "final_score": float(r1["foundation_cards"]),
                "frames_or_moves": int(r1["moves_normalized"]),
                "metric_label": "foundation_cards",
                "higher_is_better": True,
                "solved": solved,
                "determinism_hash": d1,
                "agent_id": pol["agent_id"],
                "verified_at": verified_at,
                "verified_double_run": True,
                "notes": (
                    f"ShootMe/Klondike-Solver {deal['id']} (draw={deal['draw']}, tier={deal['tier']}). "
                    f"Mode={pol['agent_id']}; status={r1['status']}; foundation={r1['foundation_cards']}/52; "
                    f"moves_norm={r1['moves_normalized']}; passes={r1['passes_run']}; max_states={r1['max_states']}."
                ),
                "actions": r1["actions"],
                "extra": {
                    "solved": solved,
                    "replay_ok": bool(r1["replay_ok"]),
                    "deal_id": deal["id"],
                    "deal_type": deal["type"],
                    "draw_count": int(deal["draw"]),
                    "tier": deal["tier"],
                    "description": deal["desc"],
                    "solver_mode": pol["agent_id"],
                    "status": r1["status"],
                    "passes_run": int(r1["passes_run"]),
                    "max_states": int(r1["max_states"]),
                    "foundation_cards": int(r1["foundation_cards"]),
                    "moves_normalized": int(r1["moves_normalized"]),
                    "moves_raw": int(r1["moves_raw"]),
                    "elapsed_us_run1": int(us1),
                    "elapsed_us_run2": int(us2),
                    "actions_sha256": a1,
                    "state_sha256": s1,
                    "canonical_deck": r1["canonical_deck"],
                    "initial_diagram": r1["initial_diagram"],
                    "final_diagram": r1["final_diagram"],
                },
            }
            with open(out_path, "w", encoding="utf-8") as f:
                json.dump(record, f, indent=2)
                f.write("\n")

            summary_rows.append(
                {
                    "file": out_name,
                    "deal_id": deal["id"],
                    "draw": deal["draw"],
                    "tier": deal["tier"],
                    "agent_id": pol["agent_id"],
                    "status": r1["status"],
                    "solved": solved,
                    "foundation_cards": r1["foundation_cards"],
                    "moves_normalized": r1["moves_normalized"],
                    "elapsed_us_run1": us1,
                    "elapsed_us_run2": us2,
                    "double_run_match": matched,
                    "determinism_hash": d1,
                    "actions_sha256": a1,
                    "state_sha256": s1,
                }
            )
            print(
                f"OK {out_name}: solved={solved} foundation={r1['foundation_cards']}/52 "
                f"moves={r1['moves_normalized']} status={r1['status']} det={d1[:18]}... ({us1}us/{us2}us)"
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": "https://github.com/ShootMe/Klondike-Solver",
        "commit_sha": COMMIT_SHA,
        "license": "MIT",
        "verified_at": verified_at,
        "total_runs": len(summary_rows),
        "mismatches": mismatches,
        "baseline_solved": sum(1 for r in summary_rows if r["agent_id"].startswith("baseline_") and r["solved"]),
        "tas_solved": sum(1 for r in summary_rows if r["agent_id"].startswith("tas_") and r["solved"]),
        "runs": summary_rows,
    }
    with open(args.summary_out, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)
        f.write("\n")
    print(f"\nDONE: {len(summary_rows)} runs, mismatches={mismatches}, baseline_solved={summary['baseline_solved']}/8, tas_solved={summary['tas_solved']}/8")


if __name__ == "__main__":
    main()
