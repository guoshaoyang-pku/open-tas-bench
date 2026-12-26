#!/usr/bin/env python3
"""
Deterministic benchmark + double-run verification driver for ext_cpp_nshogi
(nyashiki/nshogi, MIT, commit 8907f01f5c01c7cb31cf995dac4e829b17f0a584).

Runs on pro5kvrdma2 inside /dev/shm/nshogi_work using the compiled C++20
nshogi_harness binary, verifies 100% double-run determinism across
determinism_hash, actions_sha256, and state_sha256, and writes open-tas-bench
replay JSON files.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

GAME_ID = "ext_cpp_nshogi"
UPSTREAM_REPO = "nyashiki/nshogi"
UPSTREAM_URL = "https://github.com/nyashiki/nshogi"
COMMIT_SHA = "8907f01f5c01c7cb31cf995dac4e829b17f0a584"
LICENSE = "MIT"
METRIC_LABEL = "Outcome score (win=200-plies, draw=0, loss=-(200-plies))"
RNG_SEED = 20260501
OPPONENT_ID = "opp_alphabeta_d2"


def sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return "sha256:" + hashlib.sha256(payload.encode("utf-8")).hexdigest()


def run_once(
    binary: Path,
    sfen: str,
    agent_mode: str,
    tas_depth: int,
    opp_depth: int,
    max_plies: int,
    node_budget: int,
) -> dict[str, Any]:
    cmd = [
        "nice",
        "-n",
        "10",
        str(binary),
        "--sfen",
        sfen,
        "--agent",
        agent_mode,
        "--tas-depth",
        str(tas_depth),
        "--opp-depth",
        str(opp_depth),
        "--max-plies",
        str(max_plies),
        "--node-budget",
        str(node_budget),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=True)
    return json.loads(proc.stdout)


def compute_score(outcome: str, plies: int) -> int:
    if outcome == "win":
        return 200 - plies
    if outcome == "loss":
        return -(200 - plies)
    return 0


def build_hashes(res: dict[str, Any], agent_id: str, level_id: str) -> tuple[str, str, str]:
    actions_sha = sha256_json(res["actions"])
    state_payload = {
        "initial_sfen": res["initial_sfen"],
        "final_sfen": res["final_sfen"],
        "outcome": res["outcome"],
        "end_reason": res["end_reason"],
        "plies": res["plies"],
        "final_material_diff": res["final_material_diff"],
    }
    state_sha = sha256_json(state_payload)
    det_payload = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "agent_id": agent_id,
        "rng_seed": RNG_SEED,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
    }
    det_hash = sha256_json(det_payload)
    return det_hash, actions_sha, state_sha


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--binary", type=Path, required=True)
    parser.add_argument("--scenarios", type=Path, required=True)
    parser.add_argument("--out-dir", type=Path, required=True)
    parser.add_argument("--tas-depth", type=int, default=4)
    parser.add_argument("--opp-depth", type=int, default=2)
    parser.add_argument("--node-budget", type=int, default=120000)
    args = parser.parse_args()

    scenarios = json.loads(args.scenarios.read_text(encoding="utf-8"))
    args.out_dir.mkdir(parents=True, exist_ok=True)

    agents = [
        ("baseline", "baseline_greedy_d1", 1),
        ("tas", f"tas_id_alphabeta_tt_d{args.tas_depth}", args.tas_depth),
    ]

    summary_rows: list[dict[str, Any]] = []
    all_ok = True
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"

    for sc in scenarios:
        level_id = sc["level_id"]
        sfen = sc["sfen"]
        max_plies = int(sc["max_plies"])
        category = sc["category"]
        scenario_name = sc["scenario_name"]

        for agent_mode, agent_id, depth in agents:
            r1 = run_once(
                args.binary, sfen, agent_mode, args.tas_depth, args.opp_depth, max_plies, args.node_budget
            )
            r2 = run_once(
                args.binary, sfen, agent_mode, args.tas_depth, args.opp_depth, max_plies, args.node_budget
            )

            h1 = build_hashes(r1, agent_id, level_id)
            h2 = build_hashes(r2, agent_id, level_id)
            det_ok = h1 == h2
            if not det_ok:
                all_ok = False
                print(f"[MISMATCH] {level_id} / {agent_id}: {h1} != {h2}", file=sys.stderr)

            det_hash, actions_sha, state_sha = h1
            outcome = r1["outcome"]
            plies = int(r1["plies"])
            solved = outcome == "win"
            final_score = compute_score(outcome, plies)

            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": level_id,
                "rng_seed": RNG_SEED,
                "tick_rate_hz": 0,
                "actions": r1["actions"],
                "final_score": final_score,
                "frames_or_moves": plies,
                "metric_label": METRIC_LABEL,
                "higher_is_better": True,
                "solved": solved,
                "determinism_hash": det_hash,
                "agent_id": agent_id,
                "verified_at": now_iso,
                "verified_double_run": det_ok,
                "notes": (
                    f"Upstream {UPSTREAM_URL} ({LICENSE}, commit {COMMIT_SHA[:12]}). "
                    f"scenario={level_id} ({category}), agent={agent_id}, opp={OPPONENT_ID}, "
                    f"outcome={outcome} ({r1['end_reason']}), plies={plies}, "
                    f"mat_diff={r1['final_material_diff']}, nodes={r1['search_nodes']}, "
                    f"tt_hits={r1['tt_hits']}."
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_url": UPSTREAM_URL,
                    "license": LICENSE,
                    "category": category,
                    "scenario_name": scenario_name,
                    "initial_sfen": sfen,
                    "agent_tier": "baseline" if agent_mode == "baseline" else "tas",
                    "search_depth": depth,
                    "opponent": OPPONENT_ID,
                    "outcome": outcome,
                    "end_reason": r1["end_reason"],
                    "solved": solved,
                    "plies": plies,
                    "max_plies": max_plies,
                    "final_sfen": r1["final_sfen"],
                    "final_material_diff": r1["final_material_diff"],
                    "search_nodes": r1["search_nodes"],
                    "tt_hits": r1["tt_hits"],
                    "elapsed_ms": r1["elapsed_ms"],
                    "actions_sha256": actions_sha,
                    "state_sha256": state_sha,
                    "replay_verified": det_ok,
                },
            }

            out_file = args.out_dir / f"{GAME_ID}_{level_id}_{agent_id}.json"
            out_file.write_text(json.dumps(replay, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

            summary_rows.append(
                {
                    "filename": out_file.name,
                    "level_id": level_id,
                    "category": category,
                    "agent_id": agent_id,
                    "outcome": outcome,
                    "end_reason": r1["end_reason"],
                    "solved": solved,
                    "score": final_score,
                    "plies": plies,
                    "mat_diff": r1["final_material_diff"],
                    "nodes": r1["search_nodes"],
                    "tt_hits": r1["tt_hits"],
                    "elapsed_ms": r1["elapsed_ms"],
                    "det_ok": det_ok,
                    "determinism_hash": det_hash,
                    "actions_sha256": actions_sha,
                    "state_sha256": state_sha,
                }
            )
            print(
                f"{level_id:26s} | {agent_id:24s} | {outcome:4s} ({r1['end_reason']:19s}) | "
                f"score={final_score:4d} | plies={plies:2d} | mat={r1['final_material_diff']:5d} | "
                f"nodes={r1['search_nodes']:6d} | tt={r1['tt_hits']:5d} | {r1['elapsed_ms']:7.2f}ms | det={det_ok}"
            )

    summary_path = args.out_dir / "summary.json"
    summary_path.write_text(json.dumps(summary_rows, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
