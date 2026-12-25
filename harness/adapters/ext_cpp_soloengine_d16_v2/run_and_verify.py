#!/usr/bin/env python3
"""Adapter for patched SoloEngine_drop_razor (d16, 10/10 verified, 4-hunk search.cpp patch).

Supports:
  --from-summary   Emit canonical schema v1.0 replay JSONs directly from summary_d16.json (no engine run).
  --binary PATH    Run live double-run UCI verification against PATH (run on pro5kvrdma1 with nice -n 10).
"""
from __future__ import annotations

import argparse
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
RUNS_DIR = REPO_ROOT / "submissions" / "runs"
SUMMARY_PATH = HERE / "summary_d16.json"

GAME_ID = "ext_cpp_soloengine_d16_v2"
AGENT_ID = "soloengine_drop_razor_d16"
UPSTREAM_REPO = "https://github.com/yunusemreyldz07/SoloEngine"
COMMIT_SHA = "a1df7595d970247f541db9df4cab7f6cb218c5f4"
BINARY_SHA256 = "db621bf1c00542fa1eab1467e431247a39630d4018335ced5c65f34a50b00ea7"
PATCH_FILE = "harness/adapters/ext_cpp_soloengine_d16_v2/search_drop_razor.patch"
VERIFIED_AT_DEFAULT = "2026-12-25T17:10:00Z"

POSITIONS: dict[str, dict[str, Any]] = {
    "wac018_q_sac_m4": {
        "label": "WAC.018 queen sacrifice (mate in 4)",
        "fen": "r4r1k/1R1R2p1/7p/8/8/3Q1Ppq/P7/6K1 w - - 0 1",
    },
    "discovered_mate_m3": {
        "label": "Discovered check mating net (mate in 3)",
        "fen": "r5rk/5p1p/5R2/4B3/8/8/7P/7K w - - 0 1",
    },
    "qh8_sac_m3": {
        "label": "Qxh8+ queen sacrifice (mate in 3)",
        "fen": "r1b3kr/ppp1Bp1p/1b6/n2P4/2p3q1/2Q2N2/P4PPP/RN2R1K1 w - - 1 0",
    },
    "qd1_sac_m3": {
        "label": "Qd1+ queen sacrifice double-check (mate in 3)",
        "fen": "1k1r4/pp1b1R2/3q2pp/4p3/2B5/4Q3/PPP2B2/2K5 b - - 0 1",
    },
    "wac001_qg6": {
        "label": "WAC.001 queen sacrifice Qg6",
        "fen": "2rr3k/pp3pp1/1nnqbN1p/3pN3/2pP4/2P3Q1/PPB4P/R4RK1 w - - 0 1",
    },
    "wac004_qxh7": {
        "label": "WAC.004 queen sacrifice Qxh7+",
        "fen": "r1bq2rk/pp3pbp/2p1p1pQ/7P/3P4/2PB1N2/PP3PPR/2KR4 w - - 0 1",
    },
    "bk05_qc4": {
        "label": "BK.05 queen sacrifice Qc4+",
        "fen": "5k2/6pp/p1qN4/1p1p4/3P4/2PKP2Q/PP3r2/3R4 b - - 0 1",
    },
    "reti_1921_endgame": {
        "label": "Reti 1921 endgame study (Kg7 draw)",
        "fen": "7K/8/k1P5/7p/8/8/8/8 w - - 0 1",
    },
    "wac002_hard_rook_sac": {
        "label": "WAC.002 rook sacrifice Rxb2 (hard beyond d6)",
        "fen": "8/7p/5k2/5p2/p1p2P2/Pr1pPK2/1P1R3P/8 b - - 0 1",
    },
    "lucena_endgame": {
        "label": "Lucena position (Rc4 bridge, hard beyond d6)",
        "fen": "1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1",
    },
}

TIMING_TOKEN_RE = re.compile(r"\s+(?:time|nps)\s+\d+")
SCORE_RE = re.compile(r"score\s+(cp|mate)\s+(-?\d+)")
NODES_RE = re.compile(r"nodes\s+(\d+)")
DEPTH_RE = re.compile(r"info\s+depth\s+(\d+)")
PV_RE = re.compile(r"\spv\s+(.+)$")


def strip_timing(line: str) -> str:
    return TIMING_TOKEN_RE.sub("", line).strip()


def run_uci_position(binary: Path, fen: str, depth: int, hash_mb: int, timeout_s: float) -> dict[str, Any]:
    proc = subprocess.Popen(
        [str(binary)],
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

    threading.Thread(target=_reader, daemon=True).start()
    deadline = time.monotonic() + timeout_s
    t0 = time.monotonic()
    timed_out = False
    info_lines: list[str] = []
    bestmove = ""

    try:
        proc.stdin.write(
            f"uci\nsetoption name Hash value {hash_mb}\n"
            f"setoption name Threads value 1\n"
            f"setoption name Use_NNUE value true\nisready\n"
        )
        proc.stdin.flush()
        while True:
            rem = deadline - time.monotonic()
            if rem <= 0:
                timed_out = True
                break
            try:
                line = lines_q.get(timeout=rem)
            except queue.Empty:
                timed_out = True
                break
            if line is None:
                raise RuntimeError("SoloEngine exited before readyok")
            if line.strip() == "readyok":
                break

        if not timed_out:
            proc.stdin.write(f"position fen {fen}\ngo depth {depth}\n")
            proc.stdin.flush()
            while True:
                rem = deadline - time.monotonic()
                if rem <= 0:
                    timed_out = True
                    break
                try:
                    line = lines_q.get(timeout=rem)
                except queue.Empty:
                    timed_out = True
                    break
                if line is None:
                    raise RuntimeError(f"SoloEngine exited before bestmove (depth={depth})")
                s = line.strip()
                if s.startswith("info depth "):
                    info_lines.append(strip_timing(s))
                elif s.startswith("bestmove"):
                    parts = s.split()
                    bestmove = parts[1] if len(parts) > 1 else ""
                    break

        proc.stdin.write(("stop\nquit\n") if timed_out else "quit\n")
        proc.stdin.flush()
        proc.wait(timeout=3)
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait(timeout=2)

    elapsed = round(time.monotonic() - t0, 3)
    last_info = info_lines[-1] if info_lines else ""
    dm = DEPTH_RE.search(last_info)
    sm = SCORE_RE.search(last_info)
    nm = NODES_RE.search(last_info)
    pm = PV_RE.search(last_info)
    payload = "\n".join(info_lines + [f"bestmove {bestmove}"]).encode("utf-8")
    digest = "sha256:" + hashlib.sha256(payload).hexdigest()
    return {
        "bestmove": bestmove,
        "timed_out": timed_out,
        "reached_depth": int(dm.group(1)) if dm else 0,
        "score_type": sm.group(1) if sm else "unknown",
        "score_value": int(sm.group(2)) if sm else 0,
        "nodes": int(nm.group(1)) if nm else 0,
        "pv": pm.group(1).strip() if pm else "",
        "elapsed_s": elapsed,
        "sha256": digest,
    }


def emit_replays_from_summary(summary_path: Path, verified_at: str) -> list[Path]:
    summary = json.loads(summary_path.read_text(encoding="utf-8"))
    hash_mb = int(summary["hash_mb"])
    timeout_s = float(summary["per_fen_timeout_s"] if "per_fen_timeout_s" in summary else summary["timeout_s"])
    depth = int(summary["depth"])
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    written: list[Path] = []

    for r in summary["results"]:
        pid = r["id"]
        meta = POSITIONS[pid]
        pv_moves = [m for m in (r.get("pv") or "").split() if m]
        actions = pv_moves if pv_moves else ([r["bestmove"]] if r.get("bestmove") else [])
        score_str = f"{r['score_type']} {r['score_value']}"
        record = {
            "schema_version": "1.0",
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "level_id": pid,
            "rng_seed": 42,
            "tick_rate_hz": 1.0,
            "actions": actions,
            "final_score": 1 if r["solved"] else 0,
            "frames_or_moves": int(r["nodes"]),
            "metric_label": "tactic_solved",
            "higher_is_better": True,
            "determinism_hash": r["run1_sha256"],
            "agent_id": AGENT_ID,
            "verified_at": verified_at,
            "verified_double_run": bool(r["double_run_match"]),
            "notes": (
                f"Patched yunusemreyldz07/SoloEngine (Solo 2.2.0, MIT, {COMMIT_SHA[:12]} + {PATCH_FILE}) "
                f"fixed depth {depth}, Hash={hash_mb}MB, Threads=1, timeout={timeout_s:.0f}s/FEN on pro5kvrdma1. "
                f"{pid}: bestmove={r['bestmove']} ({score_str}), nodes={r['nodes']}, "
                f"elapsed={r['elapsed_s']}s / {r['run2_elapsed_s']}s, double_run_match={r['double_run_match']}."
            ),
            "extra": {
                "upstream_repo": UPSTREAM_REPO,
                "engine_name": "Solo 2.2.0 (drop_razor patch)",
                "license": "MIT",
                "patch_file": PATCH_FILE,
                "binary_sha256": BINARY_SHA256,
                "label": meta["label"],
                "fen": meta["fen"],
                "targets": r["targets"],
                "depth": int(r["depth"]),
                "reached_depth": int(r["reached_depth"]),
                "hash_mb": hash_mb,
                "threads": 1,
                "use_nnue": True,
                "timeout_s": timeout_s,
                "bestmove": r["bestmove"],
                "solved": bool(r["solved"]),
                "timed_out": bool(r["timed_out"]),
                "score_type": r["score_type"],
                "score_value": int(r["score_value"]),
                "nodes": int(r["nodes"]),
                "elapsed_s": r["elapsed_s"],
                "run2_elapsed_s": r["run2_elapsed_s"],
                "pv": r["pv"],
                "run1_sha256": r["run1_sha256"],
                "run2_sha256": r["run2_sha256"],
                "double_run_match": bool(r["double_run_match"]),
            },
        }
        out_path = RUNS_DIR / f"{GAME_ID}_{pid}.json"
        out_path.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
        written.append(out_path)
    return written


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--from-summary", action="store_true", help="Emit replay JSONs from summary_d16.json")
    parser.add_argument("--binary", type=Path, help="Path to SoloEngine_drop_razor binary for live double-run")
    parser.add_argument("--depth", type=int, default=16)
    parser.add_argument("--hash-mb", type=int, default=32)
    parser.add_argument("--timeout", type=float, default=20.0)
    args = parser.parse_args()

    if args.from_summary or not args.binary:
        written = emit_replays_from_summary(SUMMARY_PATH, VERIFIED_AT_DEFAULT)
        print(f"Wrote {len(written)} canonical replay JSON(s) from {SUMMARY_PATH.name}")
        for p in written:
            print(f"  - {p.relative_to(REPO_ROOT)}")
        return 0

    now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    results = []
    all_match = True
    for pid, meta in POSITIONS.items():
        r1 = run_uci_position(args.binary, meta["fen"], args.depth, args.hash_mb, args.timeout)
        r2 = run_uci_position(args.binary, meta["fen"], args.depth, args.hash_mb, args.timeout)
        match = r1["sha256"] == r2["sha256"]
        if not match:
            all_match = False
        print(f"{pid:22s} move={r1['bestmove']} {r1['score_type']}={r1['score_value']} nodes={r1['nodes']} match={match}")
        results.append({
            "id": pid,
            "depth": args.depth,
            "reached_depth": r1["reached_depth"],
            "bestmove": r1["bestmove"],
            "timed_out": r1["timed_out"],
            "score_type": r1["score_type"],
            "score_value": r1["score_value"],
            "nodes": r1["nodes"],
            "elapsed_s": r1["elapsed_s"],
            "run2_elapsed_s": r2["elapsed_s"],
            "pv": r1["pv"],
            "run1_sha256": r1["sha256"],
            "run2_sha256": r2["sha256"],
            "double_run_match": match,
        })
    print(f"Live double-run verified at {now}: all_match={all_match}")
    return 0 if all_match else 1


if __name__ == "__main__":
    raise SystemExit(main())
