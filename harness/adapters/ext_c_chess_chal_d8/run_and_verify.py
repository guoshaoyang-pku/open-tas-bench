#!/usr/bin/env python3
"""High-depth (d7-d10) benchmark & double-run SHA-256 verifier for namanthanki/chal NNUE UCI engine.

Reuses harness/adapters/ext_c_chess_chal/bin/chal strictly read-only.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import re
import queue
import threading
import subprocess
import time
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parent.parent.parent
BIN_PATH = REPO_ROOT / "harness" / "adapters" / "ext_c_chess_chal" / "bin" / "chal"
RUNS_DIR = REPO_ROOT / "submissions" / "runs"
SUMMARY_PATH = HERE / "summary.json"

GAME_ID = "ext_c_chess_chal_d8"
UPSTREAM_GAME_ID = "ext_c_chess_chal"
COMMIT_SHA = "dcf634b00a8dfd9baea1495fa04d679117a98bdc"
LEVEL_ID = "hard-tactical-endgame-v1"
HASH_MB = 32
DEPTHS = [7, 8, 9, 10]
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

TIMING_TOKEN_RE = re.compile(r"\s+(?:time|nps)\s+\d+")
SCORE_RE = re.compile(r"score\s+(cp|mate)\s+(-?\d+)")
NODES_RE = re.compile(r"nodes\s+(\d+)")
PV_RE = re.compile(r"\spv\s+(.+)$")


def strip_timing(line: str) -> str:
    return TIMING_TOKEN_RE.sub("", line).strip()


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
    lines_q: queue.Queue[str | None] = queue.Queue()

    def _reader() -> None:
        assert proc.stdout is not None
        for ln in proc.stdout:
            lines_q.put(ln)
        lines_q.put(None)

    t = threading.Thread(target=_reader, daemon=True)
    t.start()
    try:
        proc.stdin.write(f"uci\nsetoption name Hash value {HASH_MB}\nisready\n")
        proc.stdin.flush()
        ready_deadline = time.monotonic() + 5.0
        while True:
            remaining = ready_deadline - time.monotonic()
            if remaining <= 0:
                raise RuntimeError("chal timed out before readyok")
            try:
                line = lines_q.get(timeout=remaining)
            except queue.Empty:
                raise RuntimeError("chal timed out before readyok")
            if line is None:
                raise RuntimeError("chal exited before readyok")
            if line.strip() == "readyok":
                break

        proc.stdin.write(f"position fen {fen}\ngo depth {depth}\n")
        proc.stdin.flush()

        info_lines: list[str] = []
        bestmove = ""
        timed_out = False
        deadline = time.monotonic() + timeout_s
        stop_sent = False

        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                timed_out = True
                if not stop_sent:
                    stop_sent = True
                    try:
                        proc.stdin.write("stop\n")
                        proc.stdin.flush()
                    except BrokenPipeError:
                        break
                    deadline = time.monotonic() + 2.0
                    continue
                else:
                    proc.kill()
                    break

            try:
                line = lines_q.get(timeout=min(remaining, 0.25))
            except queue.Empty:
                if proc.poll() is not None:
                    break
                continue
            if line is None:
                break
            s = line.strip()
            if s.startswith("info "):
                info_lines.append(strip_timing(s))
            elif s.startswith("bestmove"):
                parts = s.split()
                bestmove = parts[1] if len(parts) > 1 else ""
                break

        if proc.poll() is None:
            try:
                proc.stdin.write("quit\n")
                proc.stdin.flush()
                proc.wait(timeout=2)
            except Exception:
                proc.kill()
                proc.wait(timeout=2)
    except Exception:
        if proc.poll() is None:
            proc.kill()
            proc.wait(timeout=2)
        raise

    last_info = info_lines[-1] if info_lines else ""
    sm = SCORE_RE.search(last_info)
    nm = NODES_RE.search(last_info)
    pm = PV_RE.search(last_info)

    return {
        "bestmove": bestmove if bestmove else "timeout",
        "score_type": sm.group(1) if sm else "unknown",
        "score_value": int(sm.group(2)) if sm else 0,
        "nodes": int(nm.group(1)) if nm else 0,
        "pv": pm.group(1).strip() if pm else "",
        "timeout": timed_out,
        "normalized_info": info_lines,
    }


def evaluate_suite(depth: int) -> tuple[dict[str, Any], str]:
    results: list[dict[str, Any]] = []
    total_nodes = 0
    solved = 0
    timeouts = 0
    for pos in POSITIONS:
        out = run_uci_position(pos["fen"], depth)
        hit = (not out["timeout"]) and (out["bestmove"] in pos["targets"])
        if hit:
            solved += 1
        if out["timeout"]:
            timeouts += 1
        total_nodes += out["nodes"]
        results.append(
            {
                "id": pos["id"],
                "fen": pos["fen"],
                "targets": pos["targets"],
                "bestmove": out["bestmove"],
                "solved": hit,
                "timeout": out["timeout"],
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
        "results": results,
    }
    digest = hashlib.sha256(
        json.dumps(canonical_payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()
    return {
        "solved": solved,
        "total": len(POSITIONS),
        "timeouts": timeouts,
        "total_nodes": total_nodes,
        "results": results,
    }, f"sha256:{digest}"


def main() -> int:
    if not BIN_PATH.exists():
        raise FileNotFoundError(f"Missing read-only engine binary: {BIN_PATH}")
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    summary_depths: list[dict[str, Any]] = []
    all_matched = True

    for depth in DEPTHS:
        run1, hash1 = evaluate_suite(depth)
        run2, hash2 = evaluate_suite(depth)
        matched = hash1 == hash2
        if not matched:
            all_matched = False

        actions = [
            f"{r['id']}:{r['bestmove']}:{r['score_type']}={r['score_value']}:n={r['nodes']}:ok={int(r['solved'])}"
            + (":timeout=1" if r["timeout"] else "")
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
            "agent_id": f"chal_d8_depth{depth}",
            "verified_at": now,
            "verified_double_run": matched,
            "notes": (
                f"Unmodified namanthanki/chal (MIT, {COMMIT_SHA[:12]}) single-file NNUE UCI fixed depth {depth} "
                f"(binary reused read-only from harness/adapters/{UPSTREAM_GAME_ID}/bin/chal, "
                f"Hash={HASH_MB}MB, per-FEN cap={PER_FEN_TIMEOUT_S:.0f}s, fresh subprocess per FEN, "
                f"time/nps stripped before SHA-256). Solved {run1['solved']}/{run1['total']} positions "
                f"({run1['timeouts']} timeouts, {run1['total_nodes']} nodes)."
            ),
            "extra": {
                "upstream_repo": "https://github.com/namanthanki/chal",
                "license": "MIT",
                "engine_name": "Chal 2.0.0",
                "reused_binary": f"harness/adapters/{UPSTREAM_GAME_ID}/bin/chal",
                "depth": depth,
                "hash_mb": HASH_MB,
                "per_fen_timeout_s": PER_FEN_TIMEOUT_S,
                "solved_count": run1["solved"],
                "total_positions": run1["total"],
                "timeout_count": run1["timeouts"],
                "total_nodes": run1["total_nodes"],
                "double_run_match": matched,
                "run2_hash": hash2,
                "timing_fields_stripped": ["time", "nps"],
                "positions": [
                    {
                        "id": r["id"],
                        "fen": r["fen"],
                        "targets": r["targets"],
                        "bestmove": r["bestmove"],
                        "solved": r["solved"],
                        "timeout": r["timeout"],
                        "score_type": r["score_type"],
                        "score_value": r["score_value"],
                        "nodes": r["nodes"],
                        "pv": r["pv"],
                    }
                    for r in run1["results"]
                ],
            },
        }
        out_path.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")

        summary_depths.append(
            {
                "depth": depth,
                "run_file": f"submissions/runs/{out_path.name}",
                "solved": run1["solved"],
                "total": run1["total"],
                "timeouts": run1["timeouts"],
                "total_nodes": run1["total_nodes"],
                "determinism_hash": hash1,
                "run2_hash": hash2,
                "double_run_match": matched,
                "positions": [
                    {
                        "id": r["id"],
                        "bestmove": r["bestmove"],
                        "targets": r["targets"],
                        "solved": r["solved"],
                        "timeout": r["timeout"],
                        "score_type": r["score_type"],
                        "score_value": r["score_value"],
                        "nodes": r["nodes"],
                        "pv": r["pv"],
                    }
                    for r in run1["results"]
                ],
            }
        )

        print(
            f"depth={depth} solved={run1['solved']}/{run1['total']} "
            f"timeouts={run1['timeouts']} nodes={run1['total_nodes']} "
            f"double_run_match={matched} hash={hash1}"
        )
        for r in run1["results"]:
            mark = "TOUT" if r["timeout"] else ("PASS" if r["solved"] else "MISS")
            print(
                f"  [{mark}] {r['id']:22s} move={r['bestmove']:7s} "
                f"score={r['score_type']:7s} {r['score_value']:6d} nodes={r['nodes']}"
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": "https://github.com/namanthanki/chal",
        "license": "MIT",
        "commit_sha": COMMIT_SHA,
        "engine_name": "Chal 2.0.0",
        "reused_binary": f"harness/adapters/{UPSTREAM_GAME_ID}/bin/chal",
        "level_id": LEVEL_ID,
        "hash_mb": HASH_MB,
        "per_fen_timeout_s": PER_FEN_TIMEOUT_S,
        "timing_fields_stripped": ["time", "nps"],
        "depths_tested": DEPTHS,
        "verified_at": now,
        "all_double_run_match": all_matched,
        "results_by_depth": summary_depths,
    }
    SUMMARY_PATH.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote summary: {SUMMARY_PATH}")
    return 0 if all_matched else 1


if __name__ == "__main__":
    raise SystemExit(main())
