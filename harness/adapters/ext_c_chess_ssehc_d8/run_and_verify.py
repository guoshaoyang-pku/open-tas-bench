#!/usr/bin/env python3
"""Depth 7-8 benchmark & double-run SHA-256 verifier for unmodified SMANahian/ssehC."""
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
BIN_PATH = REPO_ROOT / "harness" / "adapters" / "ext_c_chess_ssehc" / "bin" / "ssehc"
RUNS_DIR = REPO_ROOT / "submissions" / "runs"
SUMMARY_PATH = HERE / "summary.json"

GAME_ID = "ext_c_chess_ssehc_d8"
UPSTREAM_REPO = "https://github.com/SMANahian/ssehC"
LICENSE = "MIT"
COMMIT_SHA = "4576dd02ab2c34cf8db61ea73c147e8baaff2a37"
LEVEL_ID = "hard-tactical-endgame-v1"
HASH_MB = 32
DEPTHS = [7, 8]
PER_FEN_TIMEOUT_S = 25.0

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


def _reader_thread(stream: Any, q: queue.Queue[str | None]) -> None:
    try:
        for line in stream:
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
    q: queue.Queue[str | None] = queue.Queue()
    t = threading.Thread(target=_reader_thread, args=(proc.stdout, q), daemon=True)
    t.start()

    try:
        proc.stdin.write(
            f"uci\nsetoption name Hash value {HASH_MB}\nsetoption name Book value false\nisready\n"
        )
        proc.stdin.flush()
        ready_deadline = time.monotonic() + 10.0
        while True:
            rem = ready_deadline - time.monotonic()
            if rem <= 0:
                raise TimeoutError("ssehC timed out waiting for readyok")
            line = q.get(timeout=rem)
            if line is None:
                raise RuntimeError("ssehC exited before readyok")
            if line.strip() == "readyok":
                break

        proc.stdin.write(f"position fen {fen}\ngo depth {depth}\n")
        proc.stdin.flush()

        info_lines: list[str] = []
        bestmove = ""
        search_deadline = time.monotonic() + timeout_s
        timed_out = False

        while True:
            rem = search_deadline - time.monotonic()
            if rem <= 0:
                timed_out = True
                break
            try:
                line = q.get(timeout=rem)
            except queue.Empty:
                timed_out = True
                break
            if line is None:
                raise RuntimeError(f"ssehC exited before bestmove (depth={depth})")
            s = line.strip()
            if s.startswith("info "):
                info_lines.append(strip_timing(s))
            elif s.startswith("bestmove"):
                parts = s.split()
                bestmove = parts[1] if len(parts) > 1 else ""
                break

        if timed_out:
            proc.kill()
            proc.wait(timeout=5)
            return {
                "bestmove": "timeout",
                "timeout": True,
                "score_type": "timeout",
                "score_value": 0,
                "nodes": 0,
                "pv": "",
                "normalized_info": [],
            }

        try:
            proc.stdin.write("quit\n")
            proc.stdin.flush()
            proc.wait(timeout=5)
        except Exception:
            proc.kill()
            proc.wait(timeout=5)

        last_info = info_lines[-1] if info_lines else ""
        sm = SCORE_RE.search(last_info)
        nm = NODES_RE.search(last_info)
        pm = PV_RE.search(last_info)

        return {
            "bestmove": bestmove,
            "timeout": False,
            "score_type": sm.group(1) if sm else "unknown",
            "score_value": int(sm.group(2)) if sm else 0,
            "nodes": int(nm.group(1)) if nm else 0,
            "pv": pm.group(1).strip() if pm else "",
            "normalized_info": info_lines,
        }
    except Exception:
        try:
            proc.kill()
            proc.wait(timeout=5)
        except Exception:
            pass
        raise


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
        "book": False,
        "per_fen_timeout_s": PER_FEN_TIMEOUT_S,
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
        raise FileNotFoundError(f"Missing engine binary: {BIN_PATH}")
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    all_ok = True
    summary_depths: list[dict[str, Any]] = []

    for depth in DEPTHS:
        print(f"=== Running depth={depth} (run 1) ===", flush=True)
        run1, hash1 = evaluate_suite(depth)
        print(f"=== Running depth={depth} (run 2) ===", flush=True)
        run2, hash2 = evaluate_suite(depth)
        matched = hash1 == hash2
        if not matched:
            all_ok = False
        actions = [
            f"{r['id']}:{r['bestmove']}:{r['score_type']}={r['score_value']}:n={r['nodes']}:ok={int(r['solved'])}"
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
            "agent_id": f"ssehc_depth{depth}",
            "verified_at": now,
            "verified_double_run": matched,
            "notes": (
                f"Unmodified SMANahian/ssehC ({LICENSE}, {COMMIT_SHA[:12]}) UCI fixed depth {depth} "
                f"(Hash={HASH_MB}MB, Book=false, per-FEN timeout={PER_FEN_TIMEOUT_S}s, "
                f"fresh subprocess per FEN, waits for bestmove before quit, time/nps stripped). "
                f"Solved {run1['solved']}/{run1['total']} positions "
                f"({run1['timeouts']} timeouts, {run1['total_nodes']} nodes)."
            ),
            "extra": {
                "upstream_repo": UPSTREAM_REPO,
                "license": LICENSE,
                "reused_binary": "harness/adapters/ext_c_chess_ssehc/bin/ssehc",
                "depth": depth,
                "hash_mb": HASH_MB,
                "book": False,
                "per_fen_timeout_s": PER_FEN_TIMEOUT_S,
                "solved_count": run1["solved"],
                "total_positions": run1["total"],
                "timeouts": run1["timeouts"],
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
        print(
            f"depth={depth} solved={run1['solved']}/{run1['total']} "
            f"timeouts={run1['timeouts']} nodes={run1['total_nodes']} "
            f"double_run_match={matched} hash={hash1}",
            flush=True,
        )
        for r in run1["results"]:
            if r["timeout"]:
                mark = "TIMEOUT"
            elif r["solved"]:
                mark = "PASS"
            else:
                mark = "MISS"
            print(
                f"  [{mark:7s}] {r['id']:22s} move={r['bestmove']:7s} "
                f"score={r['score_type']:7s} {r['score_value']:6d} nodes={r['nodes']}",
                flush=True,
            )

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

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "license": LICENSE,
        "commit_sha": COMMIT_SHA,
        "engine_name": "ssehC",
        "reused_binary": "harness/adapters/ext_c_chess_ssehc/bin/ssehc",
        "level_id": LEVEL_ID,
        "hash_mb": HASH_MB,
        "per_fen_timeout_s": PER_FEN_TIMEOUT_S,
        "timing_fields_stripped": ["time", "nps"],
        "depths_tested": DEPTHS,
        "verified_at": now,
        "all_double_run_match": all_ok,
        "results_by_depth": summary_depths,
    }
    SUMMARY_PATH.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
