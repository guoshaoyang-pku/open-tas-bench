#!/usr/bin/env python3
"""Benchmark & double-run SHA-256 verifier for unmodified deluf/codfish-2000."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import subprocess
import time
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parent.parent.parent
ADAPTER_JS = HERE / "adapter.js"
UPSTREAM_DIR = Path("/tmp/open-tas-ext-batch15/codfish-2000")
RUNS_DIR = REPO_ROOT / "submissions" / "runs"
SUMMARY_PATH = HERE / "summary.json"

GAME_ID = "ext_js_codfish2000"
COMMIT_SHA = "fe22a1d3bffd900744bc24a3c9a1327b58a96320"
LEVEL_ID = "hard-tactical-endgame-v1"
DEPTHS = [1, 2, 3, 4]
PER_FEN_TIMEOUT_S = 15.0

POSITIONS: list[dict[str, Any]] = [
    {
        "id": "wac018_q_sac_m4",
        "label": "WAC.018 queen sacrifice (mate in 4)",
        "fen": "r4r1k/1R1R2p1/7p/8/8/3Q1Ppq/P7/6K1 w - - 0 1",
        "targets": ["d3h7"],
    },
    {
        "id": "discovered_mate_m3",
        "label": "Discovered check mating net (mate in 3)",
        "fen": "r5rk/5p1p/5R2/4B3/8/8/7P/7K w - - 0 1",
        "targets": ["f6a6", "f6g6"],
    },
    {
        "id": "qh8_sac_m3",
        "label": "Qxh8+ queen sacrifice (mate in 3)",
        "fen": "r1b3kr/ppp1Bp1p/1b6/n2P4/2p3q1/2Q2N2/P4PPP/RN2R1K1 w - - 1 0",
        "targets": ["c3h8"],
    },
    {
        "id": "qd1_sac_m3",
        "label": "Qd1+ queen sacrifice double-check (mate in 3)",
        "fen": "1k1r4/pp1b1R2/3q2pp/4p3/2B5/4Q3/PPP2B2/2K5 b - - 0 1",
        "targets": ["d6d1"],
    },
    {
        "id": "wac001_qg6",
        "label": "WAC.001 queen sacrifice Qg6",
        "fen": "2rr3k/pp3pp1/1nnqbN1p/3pN3/2pP4/2P3Q1/PPB4P/R4RK1 w - - 0 1",
        "targets": ["g3g6"],
    },
    {
        "id": "wac004_qxh7",
        "label": "WAC.004 queen sacrifice Qxh7+",
        "fen": "r1bq2rk/pp3pbp/2p1p1pQ/7P/3P4/2PB1N2/PP3PPR/2KR4 w - - 0 1",
        "targets": ["h6h7"],
    },
    {
        "id": "bk05_qc4",
        "label": "BK.05 queen sacrifice Qc4+",
        "fen": "5k2/6pp/p1qN4/1p1p4/3P4/2PKP2Q/PP3r2/3R4 b - - 0 1",
        "targets": ["c6c4"],
    },
    {
        "id": "reti_1921_endgame",
        "label": "Reti 1921 endgame study (Kg7 draw)",
        "fen": "7K/8/k1P5/7p/8/8/8/8 w - - 0 1",
        "targets": ["h8g7"],
    },
    {
        "id": "wac002_hard_rook_sac",
        "label": "WAC.002 rook sacrifice Rxb2 (hard beyond d6)",
        "fen": "8/7p/5k2/5p2/p1p2P2/Pr1pPK2/1P1R3P/8 b - - 0 1",
        "targets": ["b3b2"],
    },
    {
        "id": "lucena_endgame",
        "label": "Lucena position (Rc4 bridge, hard beyond d6)",
        "fen": "1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1",
        "targets": ["c1c4"],
    },
]


def run_node_position(fen: str, depth: int) -> dict[str, Any]:
    t0 = time.monotonic()
    try:
        proc = subprocess.run(
            [
                "node",
                str(ADAPTER_JS),
                "--upstream",
                str(UPSTREAM_DIR),
                "--fen",
                fen,
                "--depth",
                str(depth),
            ],
            capture_output=True,
            text=True,
            timeout=PER_FEN_TIMEOUT_S,
            check=True,
        )
        data = json.loads(proc.stdout.strip())
        data["timeout"] = False
        data["wall_ms"] = round((time.monotonic() - t0) * 1000.0, 3)
        return data
    except subprocess.TimeoutExpired:
        return {
            "legal_moves_count": 0,
            "bestmove": "timeout",
            "san": "",
            "score_type": "timeout",
            "score_value": 0,
            "nodes": 0,
            "side_to_move": fen.split()[1],
            "raw_eval_finite": "timeout",
            "elapsed_ms": round(PER_FEN_TIMEOUT_S * 1000.0, 3),
            "wall_ms": round((time.monotonic() - t0) * 1000.0, 3),
            "timeout": True,
        }


def evaluate_suite(depth: int) -> tuple[dict[str, Any], str]:
    results: list[dict[str, Any]] = []
    det_results: list[dict[str, Any]] = []
    total_nodes = 0
    solved = 0
    timeouts = 0
    total_wall_ms = 0.0

    for pos in POSITIONS:
        out = run_node_position(pos["fen"], depth)
        is_timeout = bool(out.get("timeout", False))
        hit = (not is_timeout) and (out["bestmove"] in pos["targets"])
        if hit:
            solved += 1
        if is_timeout:
            timeouts += 1
        nodes = int(out.get("nodes", 0))
        total_nodes += nodes
        total_wall_ms += float(out.get("wall_ms", 0.0))

        row_det = {
            "id": pos["id"],
            "fen": pos["fen"],
            "targets": pos["targets"],
            "bestmove": out["bestmove"],
            "san": out.get("san", ""),
            "solved": hit,
            "timeout": is_timeout,
            "score_type": out["score_type"],
            "score_value": int(out["score_value"]),
            "nodes": nodes,
            "raw_eval_finite": out.get("raw_eval_finite"),
        }
        det_results.append(row_det)
        row_full = dict(row_det)
        row_full["elapsed_ms"] = out.get("elapsed_ms", 0.0)
        row_full["wall_ms"] = out.get("wall_ms", 0.0)
        results.append(row_full)

    canonical_payload = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": LEVEL_ID,
        "depth": depth,
        "timeout_s": PER_FEN_TIMEOUT_S,
        "results": det_results,
    }
    digest = hashlib.sha256(
        json.dumps(canonical_payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()

    return {
        "solved": solved,
        "timeouts": timeouts,
        "total": len(POSITIONS),
        "total_nodes": total_nodes,
        "total_wall_ms": round(total_wall_ms, 3),
        "results": results,
    }, f"sha256:{digest}"


def main() -> int:
    if not ADAPTER_JS.exists():
        raise FileNotFoundError(f"Missing adapter: {ADAPTER_JS}")
    if not UPSTREAM_DIR.exists():
        raise FileNotFoundError(f"Missing upstream dir: {UPSTREAM_DIR}")

    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    summary_depths: dict[str, Any] = {}
    all_ok = True

    for depth in DEPTHS:
        run1, hash1 = evaluate_suite(depth)
        run2, hash2 = evaluate_suite(depth)
        matched = hash1 == hash2
        if not matched:
            all_ok = False

        actions = [
            (
                f"{r['id']}:{r['bestmove']}:{r['score_type']}={r['score_value']}"
                f":n={r['nodes']}:to={int(r['timeout'])}:ok={int(r['solved'])}"
            )
            for r in run1["results"]
        ]
        out_path = RUNS_DIR / f"{GAME_ID}_depth{depth}_seed42.json"
        record = {
            "schema_version": "1.0",
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "level_id": LEVEL_ID,
            "rng_seed": 42,
            "tick_rate_hz": 1.0,
            "actions": actions,
            "final_score": run1["solved"],
            "frames_or_moves": run1["total_nodes"],
            "metric_label": "tactics_solved_of_10",
            "higher_is_better": True,
            "determinism_hash": hash1,
            "agent_id": f"codfish2000_depth{depth}",
            "verified_at": now,
            "verified_double_run": matched,
            "notes": (
                f"Unmodified deluf/codfish-2000 (MIT, {COMMIT_SHA[:12]}) JS minimax + alpha-beta engine "
                f"fixed depth {depth} (opening book disabled, fresh Node subprocess per FEN, "
                f"{PER_FEN_TIMEOUT_S:.0f}s per-FEN timeout, timing fields stripped). "
                f"Solved {run1['solved']}/{run1['total']} positions, timeouts={run1['timeouts']} "
                f"({run1['total_nodes']} nodes)."
            ),
            "extra": {
                "upstream_repo": "https://github.com/deluf/codfish-2000",
                "license": "MIT",
                "engine_name": "codfish-2000",
                "depth": depth,
                "per_fen_timeout_s": PER_FEN_TIMEOUT_S,
                "solved_count": run1["solved"],
                "timeout_count": run1["timeouts"],
                "total_positions": run1["total"],
                "total_nodes": run1["total_nodes"],
                "total_wall_ms": run1["total_wall_ms"],
                "double_run_match": matched,
                "run2_hash": hash2,
                "timing_fields_stripped": ["elapsed_ms", "wall_ms"],
                "positions": [
                    {
                        "id": r["id"],
                        "fen": r["fen"],
                        "targets": r["targets"],
                        "bestmove": r["bestmove"],
                        "san": r["san"],
                        "solved": r["solved"],
                        "timeout": r["timeout"],
                        "score_type": r["score_type"],
                        "score_value": r["score_value"],
                        "nodes": r["nodes"],
                    }
                    for r in run1["results"]
                ],
            },
        }
        out_path.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")

        summary_depths[f"depth{depth}"] = {
            "depth": depth,
            "solved": run1["solved"],
            "timeouts": run1["timeouts"],
            "total": run1["total"],
            "total_nodes": run1["total_nodes"],
            "total_wall_ms": run1["total_wall_ms"],
            "double_run_match": matched,
            "determinism_hash": hash1,
            "run2_hash": hash2,
            "replay_file": str(out_path.relative_to(REPO_ROOT)),
            "positions": run1["results"],
        }

        print(
            f"depth={depth} solved={run1['solved']}/{run1['total']} "
            f"timeouts={run1['timeouts']} nodes={run1['total_nodes']} "
            f"wall_ms={run1['total_wall_ms']:.1f} double_run_match={matched} hash={hash1}"
        )
        for r in run1["results"]:
            mark = "TOUT" if r["timeout"] else ("PASS" if r["solved"] else "MISS")
            print(
                f"  [{mark}] {r['id']:22s} move={r['bestmove']:7s} "
                f"score={r['score_type']:7s} {r['score_value']:6d} "
                f"nodes={r['nodes']:8d} wall={r['wall_ms']:7.1f}ms"
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": "https://github.com/deluf/codfish-2000",
        "license": "MIT",
        "commit_sha": COMMIT_SHA,
        "level_id": LEVEL_ID,
        "per_fen_timeout_s": PER_FEN_TIMEOUT_S,
        "depths": DEPTHS,
        "verified_at": now,
        "all_double_run_match": all_ok,
        "results_by_depth": summary_depths,
    }
    SUMMARY_PATH.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"\nWrote summary to {SUMMARY_PATH.relative_to(REPO_ROOT)}")
    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
