#!/usr/bin/env python3
"""Benchmark & double-run SHA-256 verifier for fogleman/MisterQueen (ext_c_misterqueen).

Runs the unmodified native C99 arm64 binary on the canonical 10 tactical/endgame
FEN suite (`canonical-10-tactical-endgame-v1`) across depths 4/6/8/10 using
`go infinite` (which sets `search.use_book = 0` and `search.duration = 0` in
`src/uci.c`, disabling the opening book and timer thread) and enforces
deterministic depth caps on UCI `info depth` lines.

Strips volatile `time` and `nps` tokens before double-run SHA-256 verification.
Writes ONLY inside `harness/adapters/ext_c_misterqueen/` and
`submissions/runs/ext_c_misterqueen_*.json`.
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
BIN_PATH = HERE / "bin" / "misterqueen"
RUNS_DIR = REPO_ROOT / "submissions" / "runs"

GAME_ID = "ext_c_misterqueen"
ENGINE_NAME = "MisterQueen"
UPSTREAM_REPO = "https://github.com/fogleman/MisterQueen"
LICENSE = "MIT"
COMMIT_SHA = "24c402a8cb31c1dfa432c54d60a3b541f1472096"
LEVEL_ID = "canonical-10-tactical-endgame-v1"
DEPTHS = [4, 6, 8, 10]
MATE_THRESHOLD = 90000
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

INFO_RE = re.compile(
    r"^info depth (\d+) score cp (-?\d+) nodes (\d+)(?: time \d+)?(?: nps \d+)? pv ?(.*)$"
)
TIMING_TOKEN_RE = re.compile(r"\s+(?:time|nps)\s+\d+")


def strip_timing(line: str) -> str:
    return TIMING_TOKEN_RE.sub("", line).strip()


def run_uci_position(fen: str, depth_cap: int, timeout_s: float = PER_FEN_TIMEOUT_S) -> dict[str, Any]:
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

    threading.Thread(target=_reader, daemon=True).start()

    t0 = time.monotonic()
    deadline = t0 + timeout_s
    timed_out = False
    info_lines: list[str] = []
    parsed_depths: list[dict[str, Any]] = []

    try:
        proc.stdin.write("uci\nisready\n")
        proc.stdin.flush()
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                timed_out = True
                break
            try:
                line = lines_q.get(timeout=remaining)
            except queue.Empty:
                timed_out = True
                break
            if line is None:
                raise RuntimeError("MisterQueen exited before readyok")
            if line.strip() == "readyok":
                break

        if not timed_out:
            proc.stdin.write(f"position fen {fen}\ngo infinite\n")
            proc.stdin.flush()
            while True:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    timed_out = True
                    break
                try:
                    line = lines_q.get(timeout=remaining)
                except queue.Empty:
                    timed_out = True
                    break
                if line is None:
                    break
                s = line.strip()
                if s.startswith("info depth "):
                    m = INFO_RE.match(s)
                    if not m:
                        continue
                    depth = int(m.group(1))
                    score_cp = int(m.group(2))
                    nodes = int(m.group(3))
                    pv_str = m.group(4).strip()
                    pv_moves = pv_str.split() if pv_str else []
                    info_lines.append(strip_timing(s))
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

    wall_elapsed_s = round(time.monotonic() - t0, 4)
    if not parsed_depths:
        return {
            "bestmove": "",
            "timed_out": timed_out,
            "final_depth": 0,
            "score_type": "unknown",
            "score_value": 0,
            "nodes": 0,
            "pv": "",
            "normalized_info": info_lines,
            "wall_elapsed_s": wall_elapsed_s,
        }

    last = parsed_depths[-1]
    bestmove = last["pv"][0] if last["pv"] else ""
    is_mate = abs(last["score_cp"]) >= MATE_THRESHOLD
    return {
        "bestmove": bestmove,
        "timed_out": timed_out,
        "final_depth": last["depth"],
        "score_type": "mate" if is_mate else "cp",
        "score_value": last["score_cp"],
        "nodes": last["nodes"],
        "pv": " ".join(last["pv"]),
        "normalized_info": info_lines,
        "wall_elapsed_s": wall_elapsed_s,
    }


def evaluate_suite(depth_cap: int) -> tuple[dict[str, Any], str]:
    results: list[dict[str, Any]] = []
    total_nodes = 0
    solved = 0
    timeouts = 0

    for pos in POSITIONS:
        out = run_uci_position(pos["fen"], depth_cap)
        hit = (not out["timed_out"]) and (out["bestmove"] in pos["targets"])
        if hit:
            solved += 1
        if out["timed_out"]:
            timeouts += 1
        total_nodes += out["nodes"]
        results.append(
            {
                "id": pos["id"],
                "label": pos["label"],
                "fen": pos["fen"],
                "targets": pos["targets"],
                "bestmove": out["bestmove"],
                "timed_out": out["timed_out"],
                "final_depth": out["final_depth"],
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
        "depth_cap": depth_cap,
        "own_book": False,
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

    summary_runs: list[dict[str, Any]] = []
    all_ok = True

    for depth_cap in DEPTHS:
        run1, hash1 = evaluate_suite(depth_cap)
        run2, hash2 = evaluate_suite(depth_cap)
        matched = hash1 == hash2
        if not matched:
            all_ok = False

        actions = [
            (
                f"{r['id']}:TIMEOUT:d={r['final_depth']}:n={r['nodes']}:ok=0"
                if r["timed_out"]
                else f"{r['id']}:{r['bestmove']}:{r['score_type']}={r['score_value']}:d={r['final_depth']}:n={r['nodes']}:ok={int(r['solved'])}"
            )
            for r in run1["results"]
        ]
        out_path = RUNS_DIR / f"{GAME_ID}_depth{depth_cap}_seed42.json"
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
            "agent_id": f"misterqueen_c99_nobook_depth{depth_cap}",
            "verified_at": now,
            "verified_double_run": matched,
            "notes": (
                f"Unmodified {UPSTREAM_REPO} ({ENGINE_NAME}, MIT, {COMMIT_SHA[:12]}) "
                f"deterministic out-of-book (`go infinite` sets search.use_book=0, search.duration=0) "
                f"at depth cap {depth_cap} (timeout={PER_FEN_TIMEOUT_S:.0f}s/FEN, fresh subprocess per FEN, "
                f"time/nps stripped). Solved {run1['solved']}/{run1['total']} "
                f"({run1['timeouts']} timeouts, {run1['total_nodes']} nodes)."
            ),
            "extra": {
                "upstream_repo": UPSTREAM_REPO,
                "engine_name": ENGINE_NAME,
                "license": LICENSE,
                "depth_cap": depth_cap,
                "own_book": False,
                "book_disable_mechanism": "go infinite sets search.use_book=0 and search.duration=0 in src/uci.c",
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
                        "final_depth": r["final_depth"],
                        "timed_out": r["timed_out"],
                        "solved": r["solved"],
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
            f"depth={depth_cap} solved={run1['solved']}/{run1['total']} "
            f"timeouts={run1['timeouts']} nodes={run1['total_nodes']} "
            f"double_run_match={matched} hash={hash1}"
        )
        for r in run1["results"]:
            if r["timed_out"]:
                mark = "TO  "
                detail = f"TIMEOUT d={r['final_depth']:2d} move={r['bestmove']:5s} nodes={r['nodes']}"
            else:
                mark = "PASS" if r["solved"] else "MISS"
                detail = (
                    f"d={r['final_depth']:2d} move={r['bestmove']:5s} "
                    f"score={r['score_type']:4s} {r['score_value']:6d} nodes={r['nodes']:8d} pv={r['pv']}"
                )
            print(f"  [{mark}] {r['id']:22s} {detail}")

        summary_runs.append(
            {
                "depth_cap": depth_cap,
                "solved": run1["solved"],
                "total": run1["total"],
                "timeouts": run1["timeouts"],
                "total_nodes": run1["total_nodes"],
                "double_run_match": matched,
                "determinism_hash": hash1,
                "run2_hash": hash2,
                "replay_file": str(out_path.relative_to(REPO_ROOT)),
                "results": [
                    {
                        "id": r["id"],
                        "bestmove": r["bestmove"],
                        "targets": r["targets"],
                        "final_depth": r["final_depth"],
                        "timed_out": r["timed_out"],
                        "solved": r["solved"],
                        "score_type": r["score_type"],
                        "score_value": r["score_value"],
                        "nodes": r["nodes"],
                        "pv": r["pv"],
                    }
                    for r in run1["results"]
                ],
            }
        )

    hard_spotlight: dict[str, Any] = {}
    for target_id in ("wac002_hard_rook_sac", "lucena_endgame"):
        hard_spotlight[target_id] = [
            {
                "depth_cap": sr["depth_cap"],
                "final_depth": r["final_depth"],
                "bestmove": r["bestmove"],
                "solved": r["solved"],
                "score_type": r["score_type"],
                "score_value": r["score_value"],
                "nodes": r["nodes"],
                "pv": r["pv"],
            }
            for sr in summary_runs
            for r in sr["results"]
            if r["id"] == target_id
        ]

    summary = {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "engine_name": ENGINE_NAME,
        "upstream_repo": UPSTREAM_REPO,
        "license": LICENSE,
        "commit_sha": COMMIT_SHA,
        "level_id": LEVEL_ID,
        "verified_at": now,
        "binary": str(BIN_PATH.relative_to(REPO_ROOT)),
        "own_book": False,
        "per_fen_timeout_s": PER_FEN_TIMEOUT_S,
        "depths": DEPTHS,
        "all_double_run_verified": all_ok,
        "hard_position_spotlight": hard_spotlight,
        "runs": summary_runs,
    }
    summary_path = HERE / "summary.json"
    summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {summary_path}")
    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
