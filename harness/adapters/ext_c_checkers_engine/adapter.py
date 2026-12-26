#!/usr/bin/env python3
"""open-tas-bench adapter for Stermere/Checkers-Engine (ext_c_checkers_engine).

Compiles and drives the unmodified upstream C bitboard/NNUE Checkers engine
(`upstream/src/engine/board_search.c`) via a thin C11 CLI harness (`driver.c`).

Benchmarks two deterministic fixed-depth policies against a fixed deterministic
opponent (Player 2, depth 2):
  - baseline_d1:  upstream iterative-deepening search at fixed depth 1
  - tas_d6:       upstream iterative-deepening alpha-beta + TT + NNUE at fixed depth 6
  - fixed_opp_d2: upstream iterative-deepening search at fixed depth 2
"""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Tuple

ADAPTER_DIR = Path(__file__).resolve().parent
DRIVER_SRC = ADAPTER_DIR / "driver.c"
DRIVER_BIN = ADAPTER_DIR / "checkers_driver"

GAME_ID = "ext_c_checkers_engine"
UPSTREAM_REPO = "Stermere/Checkers-Engine"
UPSTREAM_URL = "https://github.com/Stermere/Checkers-Engine"
UPSTREAM_COMMIT = "1fa785edbe8003445163a63f00f04a4c0b77254b"
UPSTREAM_LICENSE = "MIT"
METRIC_LABEL = "win_margin_score (win: 200+15*margin-plies, draw: 15*margin, loss: -200+15*margin+plies)"

MAX_PLIES = 160
OPP_DEPTH = 2

POLICIES: List[Tuple[str, int, str]] = [
    ("baseline_d1", 1, "ext_c_checkers_engine_baseline_d1"),
    ("tas_d6", 6, "ext_c_checkers_engine_tas_d6"),
]


def sha256_hex(obj: Any) -> str:
    raw = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(raw).hexdigest()


def parse_board(rows: List[str]) -> Tuple[int, int, int, int]:
    """Convert 8 ASCII rows into (p1, p2, p1k, p2k) bitboards.

    Playable dark squares satisfy (r + c) % 2 == 1.
    Legend: '.' empty, '1' p1 man (moves up), '3' p1 king,
            '2' p2 man (moves down), '4' p2 king.
    """
    if len(rows) != 8:
        raise ValueError(f"Expected 8 rows, got {len(rows)}")
    p1 = p2 = p1k = p2k = 0
    for r, row in enumerate(rows):
        tokens = row.split()
        if len(tokens) != 8:
            raise ValueError(f"Row {r} has {len(tokens)} cells: {row!r}")
        for c, tok in enumerate(tokens):
            if tok == ".":
                continue
            if (r + c) % 2 != 1:
                raise ValueError(f"Piece {tok!r} on light square ({r},{c})")
            bit = 1 << (r * 8 + c)
            if tok == "1":
                p1 |= bit
            elif tok == "2":
                p2 |= bit
            elif tok == "3":
                p1k |= bit
            elif tok == "4":
                p2k |= bit
            else:
                raise ValueError(f"Unknown token {tok!r} at ({r},{c})")
    return p1, p2, p1k, p2k


# 8 diverse deterministic Checkers positions/openings (Player 1 to move).
SCENARIOS: List[Dict[str, Any]] = [
    {
        "level_id": "opening_standard",
        "description": "Standard 12v12 American Checkers starting position",
        "seed": 1001,
        "player": 1,
        "rows": [
            ". 2 . 2 . 2 . 2",
            "2 . 2 . 2 . 2 .",
            ". 2 . 2 . 2 . 2",
            ". . . . . . . .",
            ". . . . . . . .",
            "1 . 1 . 1 . 1 .",
            ". 1 . 1 . 1 . 1",
            "1 . 1 . 1 . 1 .",
        ],
    },
    {
        "level_id": "ballot_11man_center",
        "description": "11-man ballot opening with central advance (missing back-rank sq 53 and sq 10)",
        "seed": 1002,
        "player": 1,
        "rows": [
            ". 2 . 2 . 2 . 2",
            "2 . . . 2 . 2 .",
            ". 2 . . . 2 . 2",
            ". . . . 2 . . .",
            ". . . 1 . . . .",
            "1 . . . 1 . 1 .",
            ". 1 . . . 1 . 1",
            "1 . 1 . 1 . 1 .",
        ],
    },
    {
        "level_id": "ballot_11man_flank",
        "description": "Asymmetric 11-man flank ballot opening contesting left wing",
        "seed": 1003,
        "player": 1,
        "rows": [
            ". 2 . 2 . 2 . 2",
            "2 . 2 . 2 . . .",
            ". . . 2 . 2 . 2",
            "2 . . . . . . .",
            ". . . . . . . 1",
            "1 . 1 . 1 . . .",
            ". 1 . 1 . . . 1",
            "1 . 1 . 1 . 1 .",
        ],
    },
    {
        "level_id": "midgame_double_jump",
        "description": "Tactical 7v7 midgame with exposed diagonals and multi-jump threats",
        "seed": 1004,
        "player": 1,
        "rows": [
            ". 2 . . . 2 . 2",
            ". . . . 2 . . .",
            ". . . 2 . . . .",
            ". . . . 2 . 2 .",
            ". . . 1 . . . .",
            ". . 1 . . . 1 .",
            ". 1 . 1 . 1 . .",
            ". . 1 . . . 1 .",
        ],
    },
    {
        "level_id": "midgame_promotion_race",
        "description": "6v6 race where both sides have passed men near crowning rank",
        "seed": 1005,
        "player": 1,
        "rows": [
            ". . . . . 2 . .",
            ". . 1 . 2 . . .",
            ". 2 . . . . . 2",
            ". . . . 1 . . .",
            ". 1 . . . . . .",
            ". . . . 2 . . .",
            ". . . 2 . 1 . 1",
            ". . 1 . . . . .",
        ],
    },
    {
        "level_id": "endgame_king_hunt",
        "description": "2 Kings + 1 Man vs 1 King + 1 Man tactical endgame",
        "seed": 1006,
        "player": 1,
        "rows": [
            ". . . . . . . .",
            ". . . . 4 . . .",
            ". . . . . . . .",
            ". . 3 . . . . .",
            ". . . . . 2 . .",
            ". . . . . . 3 .",
            ". . . 1 . . . .",
            ". . . . . . . .",
        ],
    },
    {
        "level_id": "endgame_bridge_break",
        "description": "3v2 breakthrough endgame with corner trapping risk",
        "seed": 1007,
        "player": 1,
        "rows": [
            ". . . 2 . . . .",
            ". . . . . . . .",
            ". . . 3 . . . 2",
            ". . . . . . . .",
            ". . . . . 1 . .",
            ". . . . . . . .",
            ". 1 . . . . . .",
            ". . . . . . . .",
        ],
    },
    {
        "level_id": "endgame_3k_vs_2k",
        "description": "3 Kings vs 2 Kings precision endgame conversion test",
        "seed": 1008,
        "player": 1,
        "rows": [
            ". . . . . 4 . .",
            ". . . . . . . .",
            ". 4 . . . . . .",
            ". . . . 3 . . .",
            ". . . . . . . .",
            ". . 3 . . . . .",
            ". . . . . . . 3",
            ". . . . . . . .",
        ],
    },
]


def build_driver() -> None:
    cmd = [
        "nice", "-n", "10",
        "gcc", "-std=c11", "-O2", "-DNDEBUG",
        "-DPRINT_OUTPUT=0",
        "-DUSE_ENDGAME_DB=0",
        "-DTT_ENTRIES_LOG2=20",
        str(DRIVER_SRC),
        "-lm",
        "-o", str(DRIVER_BIN),
    ]
    proc = subprocess.run(cmd, cwd=str(ADAPTER_DIR), capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"Compilation failed:\n{proc.stderr}")


def run_match(
    p1: int, p2: int, p1k: int, p2k: int,
    player: int, p1_depth: int, p2_depth: int, max_plies: int,
) -> Dict[str, Any]:
    cmd = [
        "nice", "-n", "10",
        str(DRIVER_BIN),
        f"0x{p1:016x}",
        f"0x{p2:016x}",
        f"0x{p1k:016x}",
        f"0x{p2k:016x}",
        str(player),
        str(p1_depth),
        str(p2_depth),
        str(max_plies),
    ]
    t0 = time.monotonic()
    proc = subprocess.run(cmd, capture_output=True, text=True, check=True)
    elapsed_ms = round((time.monotonic() - t0) * 1000.0, 2)
    result = json.loads(proc.stdout)
    result["elapsed_ms"] = elapsed_ms
    return result


def compute_score(res: Dict[str, Any]) -> Tuple[int, int]:
    fs = res["final_state"]
    p1_mat = fs["p1_men"] + 2 * fs["p1_kings"]
    p2_mat = fs["p2_men"] + 2 * fs["p2_kings"]
    margin = p1_mat - p2_mat
    plies = res["plies"]
    outcome = res["outcome"]
    if outcome == "win":
        score = 200 + 15 * margin - plies
    elif outcome == "draw":
        score = 15 * margin
    else:
        score = -200 + 15 * margin + plies
    return score, margin


def build_replay(
    scenario: Dict[str, Any],
    policy_name: str,
    p1_depth: int,
    agent_id: str,
    res: Dict[str, Any],
    verified_at: str,
) -> Dict[str, Any]:
    score, margin = compute_score(res)
    solved = res["outcome"] == "win"
    actions_sha = sha256_hex(res["actions"])
    state_sha = sha256_hex(res["final_state"])
    det_payload = {
        "game_id": GAME_ID,
        "commit_sha": UPSTREAM_COMMIT,
        "level_id": scenario["level_id"],
        "rng_seed": scenario["seed"],
        "policy": policy_name,
        "p1_depth": p1_depth,
        "opp_depth": OPP_DEPTH,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "outcome": res["outcome"],
        "plies": res["plies"],
        "final_score": score,
    }
    det_hash = sha256_hex(det_payload)
    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": UPSTREAM_COMMIT,
        "level_id": scenario["level_id"],
        "rng_seed": scenario["seed"],
        "tick_rate_hz": 0,
        "actions": res["actions"],
        "final_score": score,
        "frames_or_moves": res["plies"],
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "solved": solved,
        "determinism_hash": det_hash,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "agent_id": agent_id,
        "verified_at": verified_at,
        "verified_double_run": True,
        "notes": (
            f"{scenario['description']}; {policy_name} (d={p1_depth}) vs "
            f"fixed_opp_d{OPP_DEPTH} (d={OPP_DEPTH}) -> {res['outcome']} ({res['reason']}) "
            f"in {res['plies']} plies (material_margin={margin:+d})"
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "upstream_license": UPSTREAM_LICENSE,
            "policy": policy_name,
            "p1_depth": p1_depth,
            "opp_depth": OPP_DEPTH,
            "max_plies": MAX_PLIES,
            "outcome": res["outcome"],
            "reason": res["reason"],
            "winner": res["winner"],
            "solved": solved,
            "material_margin": margin,
            "p1_turns": res["p1_turns"],
            "p2_turns": res["p2_turns"],
            "p1_nodes": res["p1_nodes"],
            "p2_nodes": res["p2_nodes"],
            "total_nodes": res["total_nodes"],
            "p1_captures": res["p1_captures"],
            "p2_captures": res["p2_captures"],
            "p1_promotions": res["p1_promotions"],
            "p2_promotions": res["p2_promotions"],
            "p1_eval_last": res["p1_eval_last"],
            "final_state": res["final_state"],
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
            "elapsed_ms_run1": res["elapsed_ms"],
        },
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out-runs", type=Path, required=True, help="Directory for replay JSON files")
    ap.add_argument("--out-summary", type=Path, required=True, help="Path for summary.json")
    ap.add_argument("--skip-build", action="store_true")
    args = ap.parse_args()

    if not args.skip_build or not DRIVER_BIN.exists():
        print("Building checkers_driver from unmodified upstream/src/engine/board_search.c ...")
        build_driver()

    args.out_runs.mkdir(parents=True, exist_ok=True)
    args.out_summary.parent.mkdir(parents=True, exist_ok=True)

    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    records: List[Dict[str, Any]] = []
    double_run_all_match = True

    for sc in SCENARIOS:
        p1, p2, p1k, p2k = parse_board(sc["rows"])
        for policy_name, p1_depth, agent_id in POLICIES:
            r1 = run_match(p1, p2, p1k, p2k, sc["player"], p1_depth, OPP_DEPTH, MAX_PLIES)
            r2 = run_match(p1, p2, p1k, p2k, sc["player"], p1_depth, OPP_DEPTH, MAX_PLIES)

            rep1 = build_replay(sc, policy_name, p1_depth, agent_id, r1, verified_at)
            rep2 = build_replay(sc, policy_name, p1_depth, agent_id, r2, verified_at)

            match_ok = (
                rep1["determinism_hash"] == rep2["determinism_hash"]
                and rep1["actions_sha256"] == rep2["actions_sha256"]
                and rep1["state_sha256"] == rep2["state_sha256"]
            )
            if not match_ok:
                double_run_all_match = False
                raise RuntimeError(
                    f"Determinism mismatch on {sc['level_id']} / {policy_name}!"
                )

            rep1["extra"]["elapsed_ms_run2"] = r2["elapsed_ms"]
            rep1["extra"]["double_run_verified"] = True

            fname = f"{GAME_ID}_{sc['level_id']}_{policy_name}.json"
            out_path = args.out_runs / fname
            out_path.write_text(json.dumps(rep1, indent=2) + "\n", encoding="utf-8")

            records.append({
                "file": fname,
                "level_id": sc["level_id"],
                "policy": policy_name,
                "p1_depth": p1_depth,
                "opp_depth": OPP_DEPTH,
                "outcome": r1["outcome"],
                "reason": r1["reason"],
                "solved": rep1["solved"],
                "plies": r1["plies"],
                "final_score": rep1["final_score"],
                "material_margin": rep1["extra"]["material_margin"],
                "p1_nodes": r1["p1_nodes"],
                "determinism_hash": rep1["determinism_hash"],
                "actions_sha256": rep1["actions_sha256"],
                "state_sha256": rep1["state_sha256"],
                "double_run_match": match_ok,
                "elapsed_ms_run1": r1["elapsed_ms"],
                "elapsed_ms_run2": r2["elapsed_ms"],
            })
            print(
                f"  [{sc['level_id']:22s}] {policy_name:11s} -> "
                f"{r1['outcome']:4s} ({r1['reason']:20s}) plies={r1['plies']:3d} "
                f"score={rep1['final_score']:4d} margin={rep1['extra']['material_margin']:+d} "
                f"solved={str(rep1['solved']):5s} match={match_ok} "
                f"t={r1['elapsed_ms']:.0f}/{r2['elapsed_ms']:.0f}ms"
            )

    def agg(pol: str) -> Dict[str, Any]:
        sub = [x for x in records if x["policy"] == pol]
        return {
            "runs": len(sub),
            "wins": sum(1 for x in sub if x["outcome"] == "win"),
            "draws": sum(1 for x in sub if x["outcome"] == "draw"),
            "losses": sum(1 for x in sub if x["outcome"] == "loss"),
            "solved": sum(1 for x in sub if x["solved"]),
            "avg_score": round(sum(x["final_score"] for x in sub) / max(len(sub), 1), 2),
            "avg_plies": round(sum(x["plies"] for x in sub) / max(len(sub), 1), 2),
            "total_p1_nodes": sum(x["p1_nodes"] for x in sub),
        }

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": UPSTREAM_COMMIT,
        "license": UPSTREAM_LICENSE,
        "metric_label": METRIC_LABEL,
        "verified_at": verified_at,
        "host": "pro5kvrdma2",
        "scenarios": len(SCENARIOS),
        "total_replays": len(records),
        "double_run_all_match": double_run_all_match,
        "aggregates": {
            "baseline_d1": agg("baseline_d1"),
            "tas_d6": agg("tas_d6"),
        },
        "records": records,
    }
    args.out_summary.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"\nDONE: {len(records)} replays written, double_run_all_match={double_run_all_match}")
    print(f"Summary: {summary['aggregates']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
