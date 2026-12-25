#!/usr/bin/env python3
"""Run and double-run SHA-256 verify fogleman/MisterQueen (ext_c_chess_misterqueen).

Benchmarks the unmodified native C99 engine on out-of-book tactical, mate-in-N,
and endgame FEN positions using `go infinite` (disabling the opening book and
wall-clock timer thread) with deterministic per-position depth caps.

Strips volatile `time` and `nps` fields from UCI `info` lines before computing
double-run SHA-256 digests.

Writes ONLY inside harness/adapters/ext_c_chess_misterqueen/ and
submissions/runs/ext_c_chess_misterqueen_*.json.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import re
import subprocess
import time
from pathlib import Path

ADAPTER_DIR = Path(__file__).resolve().parent
ROOT = ADAPTER_DIR.parents[2]
BIN = ADAPTER_DIR / "bin" / "misterqueen"
RUNS_DIR = ROOT / "submissions" / "runs"

GAME_ID = "ext_c_chess_misterqueen"
UPSTREAM_REPO = "https://github.com/fogleman/MisterQueen"
LICENSE = "MIT"
COMMIT_SHA = "24c402a8cb31c1dfa432c54d60a3b541f1472096"
MATE_THRESHOLD = 90000

INFO_RE = re.compile(
    r"^info depth (\d+) score cp (-?\d+) nodes (\d+)(?: time \d+)?(?: nps \d+)? pv ?(.*)$"
)
TIME_NPS_RE = re.compile(r"\s+(?:time|nps)\s+\d+")

# (run_suffix, level_id, fen, depth_cap, expected_bestmove, task_kind, description)
TASKS = [
    (
        "wac001_d5",
        "wac001-tactical-qg6-d5",
        "2rr3k/pp3pp1/1nnqbN1p/3pN3/2pP4/2P3Q1/PPB4P/R4RK1 w - - 0 1",
        5,
        "g3g6",
        "tactical",
        "WAC.001 queen sacrifice Qg6! at shallow cap d=5 (expected miss)",
    ),
    (
        "wac001_d6",
        "wac001-tactical-qg6-d6",
        "2rr3k/pp3pp1/1nnqbN1p/3pN3/2pP4/2P3Q1/PPB4P/R4RK1 w - - 0 1",
        6,
        "g3g6",
        "tactical",
        "WAC.001 queen sacrifice Qg6! at deeper cap d=6 (finds forced mate)",
    ),
    (
        "wac004_d3",
        "wac004-mate-qxh7-d3",
        "r1bq2rk/pp3pbp/2p1p1pQ/7P/3P4/2PB1N2/PP3PPR/2KR4 w - - 0 1",
        3,
        "h6h7",
        "mate",
        "WAC.004 Qxh7+ forced mate at shallow cap d=3 (expected miss)",
    ),
    (
        "wac004_d4",
        "wac004-mate-qxh7-d4",
        "r1bq2rk/pp3pbp/2p1p1pQ/7P/3P4/2PB1N2/PP3PPR/2KR4 w - - 0 1",
        4,
        "h6h7",
        "mate",
        "WAC.004 Qxh7+ forced mate at deeper cap d=4 (finds forced mate)",
    ),
    (
        "wac005_d5",
        "wac005-mate-bc5-d5",
        "r1b1kb1r/pppp1ppp/5q2/4n3/3KP3/2N3PN/PPP4P/R1BQ1B1R b kq - 0 1",
        5,
        "f8c5",
        "mate",
        "WAC.005 Bc5+ forced mate at shallow cap d=5 (expected miss)",
    ),
    (
        "wac005_d6",
        "wac005-mate-bc5-d6",
        "r1b1kb1r/pppp1ppp/5q2/4n3/3KP3/2N3PN/PPP4P/R1BQ1B1R b kq - 0 1",
        6,
        "f8c5",
        "mate",
        "WAC.005 Bc5+ forced mate at deeper cap d=6 (finds forced mate)",
    ),
    (
        "bk05_d3",
        "bk05-tactical-qc4-d3",
        "5k2/6pp/p1qN4/1p1p4/3P4/2PKP2Q/PP3r2/3R4 b - - 0 1",
        3,
        "c6c4",
        "tactical",
        "Bratko-Kopec 05 Qc4+ mating net at shallow cap d=3 (expected miss)",
    ),
    (
        "bk05_d4",
        "bk05-tactical-qc4-d4",
        "5k2/6pp/p1qN4/1p1p4/3P4/2PKP2Q/PP3r2/3R4 b - - 0 1",
        4,
        "c6c4",
        "tactical",
        "Bratko-Kopec 05 Qc4+ mating net at deeper cap d=4 (finds forced mate)",
    ),
    (
        "morphy_opera_m2_d2",
        "morphy-opera-m2-d2",
        "1n2kb1r/p4ppp/4q3/4p1B1/4P3/8/PPP2PPP/2KR4 w k - 0 16",
        2,
        "d1d8",
        "mate",
        "Morphy Opera Game Rd8# mate-in-2 (depth 2 finds forced mate)",
    ),
    (
        "kiwipete_d6",
        "kiwipete-perft-tactical-d6",
        "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
        6,
        None,
        "search",
        "Kiwipete out-of-book deep tactical search completion at d=6",
    ),
    (
        "wac002_d9",
        "wac002-endgame-rxb2-d9",
        "8/7p/5k2/5p2/p1p2P2/Pr1pPK2/1P1R3P/8 b - - 0 1",
        9,
        "b3b2",
        "endgame",
        "WAC.002 Rxb2! tactical endgame at d=9 cap (too deep for shallow engine)",
    ),
    (
        "lucena_d10",
        "lucena-rook-endgame-d10",
        "1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1",
        10,
        "c1c4",
        "endgame",
        "Lucena rook endgame bridge-building Rc4 at d=10 cap (too deep)",
    ),
]


def strip_time_nps(line: str) -> str:
    return TIME_NPS_RE.sub("", line).strip()


def run_engine_once(fen: str, depth_cap: int, timeout_s: float = 15.0) -> dict:
    t0 = time.monotonic()
    proc = subprocess.Popen(
        [str(BIN)],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        bufsize=1,
    )
    assert proc.stdin is not None and proc.stdout is not None
    stripped_info_lines: list[str] = []
    parsed_depths: list[dict] = []
    wall_elapsed_s = 0.0
    try:
        proc.stdin.write(f"uci\nisready\nposition fen {fen}\ngo infinite\n")
        proc.stdin.flush()
        while True:
            if time.monotonic() - t0 > timeout_s:
                raise TimeoutError(f"Engine timed out after {timeout_s}s on FEN: {fen}")
            raw = proc.stdout.readline()
            if not raw:
                break
            line = raw.strip()
            if line.startswith("info depth "):
                m = INFO_RE.match(line)
                if not m:
                    continue
                depth = int(m.group(1))
                score_cp = int(m.group(2))
                nodes = int(m.group(3))
                pv_str = m.group(4).strip()
                pv_moves = pv_str.split() if pv_str else []
                stripped_info_lines.append(strip_time_nps(line))
                parsed_depths.append(
                    {
                        "depth": depth,
                        "score_cp": score_cp,
                        "nodes": nodes,
                        "pv": pv_moves,
                    }
                )
                if depth >= depth_cap or abs(score_cp) >= MATE_THRESHOLD:
                    break
        wall_elapsed_s = round(time.monotonic() - t0, 4)
        try:
            proc.stdin.write("stop\nquit\n")
            proc.stdin.flush()
        except BrokenPipeError:
            pass
    finally:
        try:
            proc.kill()
            proc.wait(timeout=2)
        except Exception:
            pass

    if not parsed_depths:
        raise RuntimeError(f"No UCI info depth lines returned for FEN: {fen}")
    last = parsed_depths[-1]
    bestmove = last["pv"][0] if last["pv"] else ""
    return {
        "fen": fen,
        "depth_cap": depth_cap,
        "final_depth": last["depth"],
        "score_cp": last["score_cp"],
        "nodes": last["nodes"],
        "pv": last["pv"],
        "bestmove": bestmove,
        "stripped_info_lines": stripped_info_lines,
        "wall_elapsed_s": wall_elapsed_s,
    }


def canonical_digest(run_data: dict) -> str:
    payload = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "fen": run_data["fen"],
        "depth_cap": run_data["depth_cap"],
        "final_depth": run_data["final_depth"],
        "score_cp": run_data["score_cp"],
        "nodes": run_data["nodes"],
        "bestmove": run_data["bestmove"],
        "pv": run_data["pv"],
        "stripped_info_lines": run_data["stripped_info_lines"],
    }
    blob = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(blob).hexdigest()


def main() -> int:
    if not BIN.exists():
        raise FileNotFoundError(f"Engine binary missing: {BIN}")
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    verified_at = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    summary_rows: list[dict] = []
    solved_count = 0

    for suffix, level_id, fen, depth_cap, expected_move, task_kind, desc in TASKS:
        r1 = run_engine_once(fen, depth_cap)
        r2 = run_engine_once(fen, depth_cap)
        h1 = canonical_digest(r1)
        h2 = canonical_digest(r2)
        if h1 != h2:
            raise AssertionError(f"NON-DETERMINISTIC RUN on {level_id}: {h1} != {h2}")

        if expected_move is None:
            solved = r1["final_depth"] >= depth_cap and bool(r1["bestmove"])
        else:
            solved = r1["bestmove"] == expected_move
        if solved:
            solved_count += 1

        is_mate = abs(r1["score_cp"]) >= MATE_THRESHOLD
        out_path = RUNS_DIR / f"{GAME_ID}_{suffix}.json"
        replay = {
            "schema_version": "1.0",
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "level_id": level_id,
            "rng_seed": 0,
            "tick_rate_hz": 0.0,
            "actions": r1["pv"] if r1["pv"] else ([r1["bestmove"]] if r1["bestmove"] else []),
            "final_score": r1["score_cp"],
            "frames_or_moves": r1["final_depth"],
            "metric_label": "centipawn_eval",
            "higher_is_better": True,
            "determinism_hash": h1,
            "agent_id": f"misterqueen_c99_infinite_d{depth_cap}",
            "verified_at": verified_at,
            "verified_double_run": True,
            "notes": desc,
            "extra": {
                "upstream_repo": UPSTREAM_REPO,
                "license": LICENSE,
                "fen": fen,
                "task_kind": task_kind,
                "depth_cap": depth_cap,
                "expected_bestmove": expected_move,
                "bestmove": r1["bestmove"],
                "solved": solved,
                "mate_found": is_mate,
                "nodes": r1["nodes"],
                "book_used": False,
                "time_nps_stripped_for_hash": True,
                "stripped_info_lines": r1["stripped_info_lines"],
                "wall_elapsed_s_run1": r1["wall_elapsed_s"],
                "wall_elapsed_s_run2": r2["wall_elapsed_s"],
            },
        }
        out_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
        summary_rows.append(
            {
                "run_file": str(out_path.relative_to(ROOT)),
                "level_id": level_id,
                "task_kind": task_kind,
                "depth_cap": depth_cap,
                "final_depth": r1["final_depth"],
                "expected": expected_move,
                "bestmove": r1["bestmove"],
                "score_cp": r1["score_cp"],
                "nodes": r1["nodes"],
                "mate_found": is_mate,
                "solved": solved,
                "determinism_hash": h1,
                "verified_double_run": True,
            }
        )
        status = "SOLVED" if solved else "MISS"
        print(
            f"[{status:6s}] {level_id:28s} d={r1['final_depth']:2d}/{depth_cap:<2d} "
            f"best={r1['bestmove']:5s} exp={str(expected_move):5s} cp={r1['score_cp']:7d} "
            f"nodes={r1['nodes']:7d} hash={h1[:19]}..."
        )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "license": LICENSE,
        "commit_sha": COMMIT_SHA,
        "verified_at": verified_at,
        "total_runs": len(summary_rows),
        "solved_runs": solved_count,
        "missed_runs": len(summary_rows) - solved_count,
        "all_double_run_verified": all(r["verified_double_run"] for r in summary_rows),
        "runs": summary_rows,
    }
    (ADAPTER_DIR / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"\nCompleted {len(summary_rows)} runs: {solved_count} solved, {len(summary_rows) - solved_count} honest misses.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
