#!/usr/bin/env python3
"""Benchmark & double-run SHA-256 verifier for unmodified jonicho/chess C UCI engine."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import re
import subprocess
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parent.parent.parent
BIN_PATH = HERE / "bin" / "chess"
RUNS_DIR = REPO_ROOT / "submissions" / "runs"

GAME_ID = "ext_c_chess_jonicho"
COMMIT_SHA = "0ddc7a2a4c16b64e65011333734a488ed43e5825"
LEVEL_ID = "hard-tactical-endgame-v1"
DEPTHS = [2, 4, 5, 6]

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

# jonicho/chess emits `nps -1` when elapsed time is 0ms, so match optional leading `-`.
TIMING_TOKEN_RE = re.compile(r"\s+(?:time|nps)\s+-?\d+")
DEPTH_RE = re.compile(r"^info\s+depth\s+(\d+)\b")
SCORE_RE = re.compile(r"score\s+(cp|mate)\s+(-?\d+)")
NODES_RE = re.compile(r"nodes\s+(\d+)")
PV_RE = re.compile(r"\spv\s+(.+)$")


def strip_timing(line: str) -> str:
    return TIMING_TOKEN_RE.sub("", line).strip()


def run_uci_position(fen: str, depth: int) -> dict[str, Any]:
    proc = subprocess.Popen(
        [str(BIN_PATH)],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        bufsize=1,
    )
    assert proc.stdin is not None and proc.stdout is not None
    try:
        proc.stdin.write("uci\n")
        proc.stdin.flush()
        while True:
            line = proc.stdout.readline()
            if not line:
                raise RuntimeError("chess exited before uciok")
            if line.strip() == "uciok":
                break

        proc.stdin.write("isready\n")
        proc.stdin.flush()
        while True:
            line = proc.stdout.readline()
            if not line:
                raise RuntimeError("chess exited before readyok")
            if line.strip() == "readyok":
                break

        # src/uci.c ignores `go depth N` and only supports `go infinite` vs 10s sleep.
        proc.stdin.write(f"position fen {fen}\ngo infinite\n")
        proc.stdin.flush()

        info_lines: list[str] = []
        target_line = ""
        while True:
            line = proc.stdout.readline()
            if not line:
                raise RuntimeError(f"chess exited before info depth {depth}")
            s = line.strip()
            if s.startswith("info "):
                dm = DEPTH_RE.match(s)
                if dm:
                    d = int(dm.group(1))
                    if d <= depth:
                        cleaned = strip_timing(s)
                        info_lines.append(cleaned)
                        if d == depth:
                            target_line = cleaned
                            break
                    elif d > depth:
                        break

        proc.stdin.write("stop\n")
        proc.stdin.flush()
        while True:
            line = proc.stdout.readline()
            if not line:
                break
            if line.strip().startswith("bestmove"):
                break
        proc.stdin.write("quit\n")
        proc.stdin.flush()
        proc.wait(timeout=5)
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait(timeout=5)

    last_info = target_line or (info_lines[-1] if info_lines else "")
    sm = SCORE_RE.search(last_info)
    nm = NODES_RE.search(last_info)
    pm = PV_RE.search(last_info)
    pv = pm.group(1).strip() if pm else ""
    bestmove = pv.split()[0] if pv else ""

    return {
        "bestmove": bestmove,
        "score_type": sm.group(1) if sm else "unknown",
        "score_value": int(sm.group(2)) if sm else 0,
        "nodes": int(nm.group(1)) if nm else 0,
        "pv": pv,
        "normalized_info": info_lines,
    }


def evaluate_suite(depth: int) -> tuple[dict[str, Any], str]:
    results: list[dict[str, Any]] = []
    total_nodes = 0
    solved = 0
    for pos in POSITIONS:
        out = run_uci_position(pos["fen"], depth)
        hit = out["bestmove"] in pos["targets"]
        if hit:
            solved += 1
        total_nodes += out["nodes"]
        results.append(
            {
                "id": pos["id"],
                "fen": pos["fen"],
                "targets": pos["targets"],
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
        "results": results,
    }
    digest = hashlib.sha256(
        json.dumps(canonical_payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()
    return {
        "solved": solved,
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
    for depth in DEPTHS:
        run1, hash1 = evaluate_suite(depth)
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
            "agent_id": f"jonicho_chess_depth{depth}",
            "verified_at": now,
            "verified_double_run": matched,
            "notes": (
                f"Unmodified jonicho/chess (MIT, {COMMIT_SHA[:12]}) native C UCI engine "
                f"(Zobrist + PCG, chained TT), stopped at fixed depth {depth} via go infinite "
                f"(fresh subprocess per FEN, time/nps stripped; bestmove taken from depth-{depth} pv[0]). "
                f"Solved {run1['solved']}/{run1['total']} positions ({run1['total_nodes']} nodes)."
            ),
            "extra": {
                "upstream_repo": "https://github.com/jonicho/chess",
                "license": "MIT",
                "engine_name": "chess (Jonas Richard Keller)",
                "depth": depth,
                "solved_count": run1["solved"],
                "total_positions": run1["total"],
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
            f"nodes={run1['total_nodes']} double_run_match={matched} hash={hash1}"
        )
        for r in run1["results"]:
            mark = "PASS" if r["solved"] else "MISS"
            print(
                f"  [{mark}] {r['id']:22s} move={r['bestmove']:5s} "
                f"score={r['score_type']} {r['score_value']:11d} nodes={r['nodes']}"
            )

    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
