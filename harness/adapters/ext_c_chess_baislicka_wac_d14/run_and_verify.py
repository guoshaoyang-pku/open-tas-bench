#!/usr/bin/env python3
"""10-position Win At Chess (WAC) hard tactical benchmark at depths 13 and 14.

Reuses harness/adapters/ext_c_chess_baislicka/bin/baislicka strictly read-only.
Runs the 10 disjoint WAC hard FENs from ext_c_chess_baislicka_wac_hard at fixed
depths 13 and 14 (Hash=32MB, fresh subprocess per position, per-FEN timeout=30s,
time/nps stripped before canonical double-run SHA-256 verification).
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import queue
import re
import subprocess
import threading
import time
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parent.parent.parent
BIN_PATH = REPO_ROOT / "harness" / "adapters" / "ext_c_chess_baislicka" / "bin" / "baislicka"
RUNS_DIR = REPO_ROOT / "submissions" / "runs"
SUMMARY_PATH = HERE / "summary.json"

GAME_ID = "ext_c_chess_baislicka_wac_d14"
UPSTREAM_REPO = "https://github.com/kz04px/Baislicka"
COMMIT_SHA = "2dae4e5bc3845303ece38c98f5f5e4d13a05fd19"
LEVEL_ID = "wac-hard-10-v1"
HASH_MB = 32
DEPTHS = [13, 14]
PER_FEN_TIMEOUT_S = 30.0

POSITIONS: list[dict[str, Any]] = [
    {
        "id": "wac230_rb4_quiet_sac",
        "wac_id": "WAC.230",
        "category": "quiet_sacrifice",
        "label": "WAC.230 quiet rook sacrifice Rb4",
        "fen": "2b5/1r6/2kBp1p1/p2pP1P1/2pP4/1pP3K1/1R3P2/8 b - - 0 1",
        "targets": ["b7b4"],
    },
    {
        "id": "wac141_qxf4_deep_tac",
        "wac_id": "WAC.141",
        "category": "long_sacrifice",
        "label": "WAC.141 queen capture Qxf4 (deep tactic)",
        "fen": "4r1k1/p1qr1p2/2pb1Bp1/1p5p/3P1n1R/1B3P2/PP3PK1/2Q4R w - - 0 1",
        "targets": ["c1f4"],
    },
    {
        "id": "wac163_qg2_sac",
        "wac_id": "WAC.163",
        "category": "long_sacrifice",
        "label": "WAC.163 queen sacrifice Qg2+ (deep mate)",
        "fen": "5rk1/2p4p/2p4r/3P4/4p1b1/1Q2NqPp/PP3P1K/R4R2 b - - 0 1",
        "targets": ["f3g2"],
    },
    {
        "id": "wac146_bishop_endgame",
        "wac_id": "WAC.146",
        "category": "quiet_endgame",
        "label": "WAC.146 bishop endgame quiet winning move (Bc8/Bd3/Bh3)",
        "fen": "8/8/2Kp4/3P1B2/2P2k2/5p2/8/8 w - - 0 1",
        "targets": ["f5c8", "f5d3", "f5h3"],
    },
    {
        "id": "wac200_ra7_deflect",
        "wac_id": "WAC.200",
        "category": "quiet_deflection",
        "label": "WAC.200 deflection rook move Ra7",
        "fen": "2b2r1k/4q2p/3p2pQ/2pBp3/8/6P1/1PP2P1P/R5K1 w - - 0 1",
        "targets": ["a1a7"],
    },
    {
        "id": "wac291_h3_quiet_luft",
        "wac_id": "WAC.291",
        "category": "deep_defense",
        "label": "WAC.291 quiet luft / counter-trap h3",
        "fen": "5r1k/3b2p1/p6p/1pRpR3/1P1P2q1/P4pP1/5QnP/1B4K1 w - - 0 1",
        "targets": ["h2h3"],
    },
    {
        "id": "wac248_qc5_check",
        "wac_id": "WAC.248",
        "category": "deep_defense",
        "label": "WAC.248 counterattacking check Qc5+",
        "fen": "5r1k/1p4pp/3q4/3Pp1R1/8/8/PP4PP/4Q1K1 b - - 0 1",
        "targets": ["d6c5"],
    },
    {
        "id": "wac164_rxc4_exchange_sac",
        "wac_id": "WAC.164",
        "category": "long_sacrifice",
        "label": "WAC.164 exchange sacrifice Rxc4+",
        "fen": "8/6pp/4p3/1p1n4/1NbkN1P1/P4P1P/1PR3K1/r7 w - - 0 1",
        "targets": ["c2c4"],
    },
    {
        "id": "wac142_re8_or_f6",
        "wac_id": "WAC.142",
        "category": "long_sacrifice",
        "label": "WAC.142 breakthrough Re8 or f6+",
        "fen": "r2q3n/ppp2pk1/3p4/5Pr1/2NP1Qp1/2P2pP1/PP3K2/4R2R w - - 0 1",
        "targets": ["e1e8", "f5f6"],
    },
    {
        "id": "wac266_rxh2_deep_sac",
        "wac_id": "WAC.266",
        "category": "long_sacrifice",
        "label": "WAC.266 rook sacrifice Rxh2+",
        "fen": "r3q2r/2p1k1p1/p5p1/1p2Nb2/1P2nB2/P7/2PNQbPP/R2R3K b - - 0 1",
        "targets": ["h8h2"],
    },
]

TIMING_TOKEN_RE = re.compile(r"\s+(?:time|nps)\s+\d+")
SCORE_RE = re.compile(r"score\s+(cp|mate)\s+(-?\d+)")
NODES_RE = re.compile(r"nodes\s+(\d+)")
DEPTH_RE = re.compile(r"\bdepth\s+(\d+)")
PV_RE = re.compile(r"\spv\s+(.+)$")


def strip_timing(line: str) -> str:
    return TIMING_TOKEN_RE.sub("", line).strip()


def _reader_thread(stdout: Any, q: "queue.Queue[str | None]") -> None:
    try:
        for line in iter(stdout.readline, ""):
            q.put(line)
    finally:
        q.put(None)


def run_uci_position(fen: str, depth: int, timeout_s: float = PER_FEN_TIMEOUT_S) -> dict[str, Any]:
    proc = subprocess.Popen(
        [str(BIN_PATH)],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        bufsize=1,
    )
    assert proc.stdin is not None and proc.stdout is not None
    q: "queue.Queue[str | None]" = queue.Queue()
    reader = threading.Thread(target=_reader_thread, args=(proc.stdout, q), daemon=True)
    reader.start()

    try:
        proc.stdin.write(f"uci\nsetoption name Hash value {HASH_MB}\nisready\n")
        proc.stdin.flush()
        ready_deadline = time.monotonic() + 5.0
        while True:
            rem = ready_deadline - time.monotonic()
            if rem <= 0:
                raise RuntimeError("Baislicka timed out waiting for readyok")
            line = q.get(timeout=rem)
            if line is None:
                raise RuntimeError("Baislicka exited before readyok")
            if line.strip() == "readyok":
                break

        proc.stdin.write(f"position fen {fen}\ngo depth {depth}\n")
        proc.stdin.flush()

        start_t = time.monotonic()
        deadline = start_t + timeout_s
        info_lines: list[str] = []
        bestmove = ""
        timed_out = False

        while True:
            rem = deadline - time.monotonic()
            if rem <= 0:
                timed_out = True
                break
            try:
                line = q.get(timeout=rem)
            except queue.Empty:
                timed_out = True
                break
            if line is None:
                raise RuntimeError(f"Baislicka exited before bestmove (depth={depth})")
            s = line.strip()
            if s.startswith("info "):
                info_lines.append(strip_timing(s))
            elif s.startswith("bestmove"):
                parts = s.split()
                bestmove = parts[1] if len(parts) > 1 else ""
                break

        elapsed_s = round(time.monotonic() - start_t, 3)

        if timed_out:
            try:
                proc.stdin.write("stop\nquit\n")
                proc.stdin.flush()
            except Exception:
                pass
            try:
                proc.wait(timeout=1.0)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait(timeout=2.0)
        else:
            try:
                proc.stdin.write("quit\n")
                proc.stdin.flush()
                proc.wait(timeout=5.0)
            except Exception:
                proc.kill()
                proc.wait(timeout=2.0)
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait(timeout=2.0)

    last_info = info_lines[-1] if info_lines else ""
    sm = SCORE_RE.search(last_info)
    nm = NODES_RE.search(last_info)
    dm = DEPTH_RE.search(last_info)
    pm = PV_RE.search(last_info)

    if timed_out:
        return {
            "bestmove": "timeout",
            "timed_out": True,
            "timeout_s": timeout_s,
            "elapsed_s": elapsed_s,
            "last_completed_depth": int(dm.group(1)) if dm else 0,
            "score_type": "timeout",
            "score_value": 0,
            "nodes": int(nm.group(1)) if nm else 0,
            "pv": pm.group(1).strip() if pm else "",
            "normalized_info": info_lines,
        }

    return {
        "bestmove": bestmove,
        "timed_out": False,
        "timeout_s": timeout_s,
        "elapsed_s": elapsed_s,
        "last_completed_depth": int(dm.group(1)) if dm else depth,
        "score_type": sm.group(1) if sm else "unknown",
        "score_value": int(sm.group(2)) if sm else 0,
        "nodes": int(nm.group(1)) if nm else 0,
        "pv": pm.group(1).strip() if pm else "",
        "normalized_info": info_lines,
    }


def evaluate_suite(depth: int) -> tuple[dict[str, Any], str]:
    results: list[dict[str, Any]] = []
    canonical_results: list[dict[str, Any]] = []
    total_nodes = 0
    solved = 0
    timeouts = 0
    for pos in POSITIONS:
        out = run_uci_position(pos["fen"], depth, PER_FEN_TIMEOUT_S)
        timed_out = out["timed_out"]
        hit = (not timed_out) and (out["bestmove"] in pos["targets"])
        if hit:
            solved += 1
        if timed_out:
            timeouts += 1
        total_nodes += out["nodes"]
        rec = {
            "id": pos["id"],
            "wac_id": pos["wac_id"],
            "category": pos["category"],
            "fen": pos["fen"],
            "targets": pos["targets"],
            "bestmove": out["bestmove"],
            "timed_out": timed_out,
            "solved": hit,
            "last_completed_depth": out["last_completed_depth"],
            "score_type": out["score_type"],
            "score_value": out["score_value"],
            "nodes": out["nodes"],
            "pv": out["pv"],
            "elapsed_s": out["elapsed_s"],
            "normalized_info": out["normalized_info"],
        }
        results.append(rec)
        if timed_out:
            canonical_results.append(
                {
                    "id": pos["id"],
                    "wac_id": pos["wac_id"],
                    "category": pos["category"],
                    "fen": pos["fen"],
                    "targets": pos["targets"],
                    "timed_out": True,
                    "timeout_s": PER_FEN_TIMEOUT_S,
                    "solved": False,
                }
            )
        else:
            canonical_results.append(
                {
                    "id": pos["id"],
                    "wac_id": pos["wac_id"],
                    "category": pos["category"],
                    "fen": pos["fen"],
                    "targets": pos["targets"],
                    "timed_out": False,
                    "bestmove": out["bestmove"],
                    "solved": hit,
                    "score_type": out["score_type"],
                    "score_value": out["score_value"],
                    "nodes": out["nodes"],
                    "pv": out["pv"],
                    "normalized_info": out["normalized_info"],
                }
            )

    canonical_payload = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": LEVEL_ID,
        "depth": depth,
        "hash_mb": HASH_MB,
        "per_fen_timeout_s": PER_FEN_TIMEOUT_S,
        "results": canonical_results,
    }
    digest = hashlib.sha256(
        json.dumps(canonical_payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()
    return {
        "solved": solved,
        "timeouts": timeouts,
        "total": len(POSITIONS),
        "total_nodes": total_nodes,
        "results": results,
    }, f"sha256:{digest}"


def main() -> int:
    if not BIN_PATH.exists():
        raise FileNotFoundError(f"Missing engine binary: {BIN_PATH}")
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    all_ok = True
    depth_summaries: list[dict[str, Any]] = []
    per_position_matrix: dict[str, dict[str, Any]] = {
        pos["id"]: {
            "wac_id": pos["wac_id"],
            "category": pos["category"],
            "label": pos["label"],
            "fen": pos["fen"],
            "targets": pos["targets"],
            "by_depth": {},
        }
        for pos in POSITIONS
    }

    for depth in DEPTHS:
        run1, hash1 = evaluate_suite(depth)
        run2, hash2 = evaluate_suite(depth)
        matched = hash1 == hash2
        if not matched:
            all_ok = False
        actions = [
            (
                f"{r['id']}:TIMEOUT(d={r['last_completed_depth']}):n={r['nodes']}:ok=0"
                if r["timed_out"]
                else f"{r['id']}:{r['bestmove']}:{r['score_type']}={r['score_value']}:n={r['nodes']}:ok={int(r['solved'])}"
            )
            for r in run1["results"]
        ]
        replay_name = f"{GAME_ID}_depth{depth}_seed42.json"
        out_path = RUNS_DIR / replay_name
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
            "agent_id": f"baislicka_depth{depth}",
            "verified_at": now,
            "verified_double_run": matched,
            "notes": (
                f"Unmodified kz04px/Baislicka (MIT, {COMMIT_SHA[:12]}) reused read-only on "
                f"the 10 disjoint Win At Chess hard FENs from ext_c_chess_baislicka_wac_hard "
                f"(fixed depth {depth}, Hash={HASH_MB}MB, timeout={PER_FEN_TIMEOUT_S}s/FEN, "
                f"fresh subprocess per FEN, time/nps stripped). "
                f"Solved {run1['solved']}/{run1['total']} positions, "
                f"{run1['timeouts']} timeouts ({run1['total_nodes']} nodes)."
            ),
            "extra": {
                "upstream_repo": UPSTREAM_REPO,
                "license": "MIT",
                "binary_reused_from": "harness/adapters/ext_c_chess_baislicka/bin/baislicka",
                "depth": depth,
                "hash_mb": HASH_MB,
                "per_fen_timeout_s": PER_FEN_TIMEOUT_S,
                "solved_count": run1["solved"],
                "timeout_count": run1["timeouts"],
                "total_positions": run1["total"],
                "total_nodes": run1["total_nodes"],
                "double_run_match": matched,
                "run2_hash": hash2,
                "timing_fields_stripped": ["time", "nps"],
                "positions": [
                    {
                        "id": r["id"],
                        "wac_id": r["wac_id"],
                        "category": r["category"],
                        "fen": r["fen"],
                        "targets": r["targets"],
                        "bestmove": r["bestmove"],
                        "timed_out": r["timed_out"],
                        "last_completed_depth": r["last_completed_depth"],
                        "solved": r["solved"],
                        "score_type": r["score_type"],
                        "score_value": r["score_value"],
                        "nodes": r["nodes"],
                        "pv": r["pv"],
                        "elapsed_s": r["elapsed_s"],
                    }
                    for r in run1["results"]
                ],
            },
        }
        out_path.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
        print(
            f"depth={depth} solved={run1['solved']}/{run1['total']} "
            f"timeouts={run1['timeouts']} nodes={run1['total_nodes']} "
            f"double_run_match={matched} hash={hash1}",
            flush=True,
        )
        for r in run1["results"]:
            mark = "TOUT" if r["timed_out"] else ("PASS" if r["solved"] else "MISS")
            print(
                f"  [{mark}] {r['id']:25s} move={r['bestmove']:7s} "
                f"d={r['last_completed_depth']} score={r['score_type']:7s} "
                f"{r['score_value']:5d} nodes={r['nodes']} t={r['elapsed_s']}s",
                flush=True,
            )
            per_position_matrix[r["id"]]["by_depth"][f"depth{depth}"] = {
                "bestmove": r["bestmove"],
                "timed_out": r["timed_out"],
                "last_completed_depth": r["last_completed_depth"],
                "solved": r["solved"],
                "score_type": r["score_type"],
                "score_value": r["score_value"],
                "nodes": r["nodes"],
                "pv": r["pv"],
                "elapsed_s": r["elapsed_s"],
            }

        depth_summaries.append(
            {
                "depth": depth,
                "replay_file": f"submissions/runs/{replay_name}",
                "solved": run1["solved"],
                "timeouts": run1["timeouts"],
                "total": run1["total"],
                "solve_rate": round(run1["solved"] / run1["total"], 4),
                "total_nodes": run1["total_nodes"],
                "double_run_match": matched,
                "determinism_hash": hash1,
                "run2_hash": hash2,
                "misses": [r["id"] for r in run1["results"] if not r["solved"] and not r["timed_out"]],
                "timed_out_positions": [r["id"] for r in run1["results"] if r["timed_out"]],
            }
        )

    summary = {
        "game_id": GAME_ID,
        "level_id": LEVEL_ID,
        "upstream_repo": UPSTREAM_REPO,
        "commit_sha": COMMIT_SHA,
        "license": "MIT",
        "binary_reused_from": "harness/adapters/ext_c_chess_baislicka/bin/baislicka",
        "hash_mb": HASH_MB,
        "depths": DEPTHS,
        "per_fen_timeout_s": PER_FEN_TIMEOUT_S,
        "timing_fields_stripped": ["time", "nps"],
        "verified_at": now,
        "all_double_runs_matched": all_ok,
        "depth_comparison": depth_summaries,
        "positions": list(per_position_matrix.values()),
    }
    SUMMARY_PATH.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote summary: {SUMMARY_PATH}", flush=True)
    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
