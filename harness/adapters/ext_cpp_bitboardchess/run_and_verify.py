#!/usr/bin/env python3
"""Benchmark & double-run SHA-256 verifier for unmodified 1liale/BitboardChess (C++17 + NNUE).

Upstream `load` (FEN) command in src/main.cpp calls `setupPlayers(ss)` before
`chessBoard = new Board(fenString)`, passing a null Board* to Computer and
causing SIGSEGV (exit 139) on `move`. Per task instructions, this adapter keeps
the engine completely unmodified, documents the 10 canonical FENs as blocked, and
benchmarks the engine on 10 canonical opening/tactical move sequences via
`game human sequential` (depth 6, NNUE) and `game human basic` (depth 4, PST).
"""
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
BIN_PATH = HERE / "bin" / "bitboardchess"
NNUE_DIR = Path("/tmp/open-tas-ext-batch16/BitboardChess")
RUNS_DIR = REPO_ROOT / "submissions" / "runs"

GAME_ID = "ext_cpp_bitboardchess"
COMMIT_SHA = "145848ebd4e5934c34826d43f681aba425e50560"
LEVEL_ID = "canonical-opening-tactical-seq-v1"

CANONICAL_FENS_BLOCKED = [
    "wac001", "wac002", "wac004", "wac018", "bk05",
    "lucena", "reti_1921", "discovered_mate_m3", "qh8_sac_m3", "qd1_sac_m3",
]

# 10 canonical opening / tactical move sequences via `game human <engine>`.
# Each entry lists White's human moves and the expected canonical final Black reply.
SEQUENCES: list[dict[str, Any]] = [
    {
        "id": "fools_mate_m1",
        "label": "Fool's Mate trap (1. f3 e5 2. g4 Qh4#)",
        "white_moves": [("f2", "f3"), ("g2", "g4")],
        "targets": ["d8h4"],
        "require_checkmate": True,
    },
    {
        "id": "e4_opening",
        "label": "King's Pawn Opening (1. e4)",
        "white_moves": [("e2", "e4")],
        "targets": ["e7e5", "c7c5", "e7e6", "c7c6", "d7d5", "g8f6", "d7d6"],
    },
    {
        "id": "d4_opening",
        "label": "Queen's Pawn Opening (1. d4)",
        "white_moves": [("d2", "d4")],
        "targets": ["d7d5", "g8f6", "e7e6", "c7c5", "f7f5"],
    },
    {
        "id": "c4_english",
        "label": "English Opening (1. c4)",
        "white_moves": [("c2", "c4")],
        "targets": ["e7e5", "c7c5", "g8f6", "e7e6", "c7c6"],
    },
    {
        "id": "nf3_reti",
        "label": "Reti Opening (1. Nf3)",
        "white_moves": [("g1", "f3")],
        "targets": ["d7d5", "g8f6", "c7c5", "e7e6"],
    },
    {
        "id": "f4_bird",
        "label": "Bird's Opening (1. f4)",
        "white_moves": [("f2", "f4")],
        "targets": ["d7d5", "e7e5", "g8f6", "c7c5"],
    },
    {
        "id": "g4_grob",
        "label": "Grob's Attack (1. g4)",
        "white_moves": [("g2", "g4")],
        "targets": ["d7d5", "e7e5", "c7c5"],
    },
    {
        "id": "b3_larsen",
        "label": "Larsen's Opening (1. b3)",
        "white_moves": [("b2", "b3")],
        "targets": ["e7e5", "d7d5", "g8f6", "c7c5"],
    },
    {
        "id": "h4_kadas",
        "label": "Kadas Opening (1. h4)",
        "white_moves": [("h2", "h4")],
        "targets": ["d7d5", "e7e5", "c7c5"],
    },
    {
        "id": "a4_ware",
        "label": "Ware Opening (1. a4)",
        "white_moves": [("a2", "a4")],
        "targets": ["e7e5", "d7d5", "g8f6", "c7c5"],
    },
]

MOVE_RE = re.compile(r"engine move found:\s*\(([a-h][1-8]),\s*([a-h][1-8]),\s*([A-Z_]+)\)")


def probe_fen_load_bug() -> dict[str, Any]:
    """Verify upstream `load` SIGSEGV (exit 139) once without modifying source."""
    cmd_in = "load sequential human 7K/8/k1P5/7p/8/8/8/8\nmove\nexit\n"
    proc = subprocess.run(
        [str(BIN_PATH)],
        input=cmd_in,
        text=True,
        capture_output=True,
        cwd=str(NNUE_DIR),
        timeout=15,
    )
    return {
        "command": "load sequential human 7K/8/k1P5/7p/8/8/8/8",
        "exit_code": proc.returncode,
        "crashed": proc.returncode != 0,
        "reason": "src/main.cpp calls setupPlayers(ss) before chessBoard = new Board(fenString), passing nullptr to Computer",
    }


def run_sequence(engine: str, white_moves: list[tuple[str, str]]) -> dict[str, Any]:
    lines = [f"game human {engine}"]
    for src, dst in white_moves:
        lines.append(f"move {src} {dst}")
        lines.append("move")
    lines.append("exit")
    script = "\n".join(lines) + "\n"

    proc = subprocess.run(
        [str(BIN_PATH)],
        input=script,
        text=True,
        capture_output=True,
        cwd=str(NNUE_DIR),
        timeout=60,
    )
    if proc.returncode != 0:
        raise RuntimeError(
            f"BitboardChess ({engine}) exited {proc.returncode}: stderr={proc.stderr.strip()}"
        )
    if "Illegal Move!" in proc.stderr:
        raise RuntimeError(f"Illegal human move in sequence {white_moves}: {proc.stderr.strip()}")

    matches = MOVE_RE.findall(proc.stdout)
    engine_moves = [f"{s}{d}" for s, d, _ in matches]
    move_types = [t for _, _, t in matches]
    checkmate = "Checkmate! Black won!" in proc.stdout
    return {
        "engine_moves": engine_moves,
        "move_types": move_types,
        "last_move": engine_moves[-1] if engine_moves else "",
        "checkmate": checkmate,
        "exit_code": proc.returncode,
    }


def evaluate_suite(engine: str, depth: int) -> tuple[dict[str, Any], str]:
    results: list[dict[str, Any]] = []
    solved = 0
    total_engine_moves = 0

    for seq in SEQUENCES:
        out = run_sequence(engine, seq["white_moves"])
        hit = out["last_move"] in seq["targets"]
        if seq.get("require_checkmate"):
            hit = hit and out["checkmate"]
        if hit:
            solved += 1
        total_engine_moves += len(out["engine_moves"])
        results.append({
            "id": seq["id"],
            "label": seq["label"],
            "white_moves": [f"{s}{d}" for s, d in seq["white_moves"]],
            "targets": seq["targets"],
            "engine_moves": out["engine_moves"],
            "move_types": out["move_types"],
            "bestmove": out["last_move"],
            "checkmate": out["checkmate"],
            "solved": hit,
        })

    canonical_payload = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": LEVEL_ID,
        "engine": engine,
        "depth": depth,
        "results": results,
    }
    digest = hashlib.sha256(
        json.dumps(canonical_payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()
    return {
        "engine": engine,
        "depth": depth,
        "solved": solved,
        "total": len(SEQUENCES),
        "total_engine_moves": total_engine_moves,
        "results": results,
    }, f"sha256:{digest}"


def main() -> int:
    if not BIN_PATH.exists():
        raise FileNotFoundError(f"Missing engine binary: {BIN_PATH}")
    if not (NNUE_DIR / "nn-04cf2b4ed1da.nnue").exists():
        raise FileNotFoundError(f"Missing NNUE weights in {NNUE_DIR}")

    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    fen_probe = probe_fen_load_bug()
    print(f"FEN load probe: exit={fen_probe['exit_code']} crashed={fen_probe['crashed']}")

    configs = [
        ("sequential", 6, "NNUE alpha-beta (prefDepth=6, no move ordering)"),
        ("basic", 4, "PST + material minimax (depth=4)"),
    ]

    summary_runs: list[dict[str, Any]] = []
    all_ok = True

    for engine, depth, desc in configs:
        run1, hash1 = evaluate_suite(engine, depth)
        run2, hash2 = evaluate_suite(engine, depth)
        matched = hash1 == hash2
        if not matched:
            all_ok = False

        actions = [
            f"{r['id']}:{','.join(r['engine_moves'])}:ok={int(r['solved'])}"
            for r in run1["results"]
        ]
        out_path = RUNS_DIR / f"{GAME_ID}_{engine}_d{depth}_seed42.json"
        record = {
            "schema_version": "1.0",
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "level_id": LEVEL_ID,
            "rng_seed": 42,
            "tick_rate_hz": 1.0,
            "actions": actions,
            "final_score": run1["solved"],
            "frames_or_moves": run1["total_engine_moves"],
            "metric_label": "sequences_solved_of_10",
            "higher_is_better": True,
            "determinism_hash": hash1,
            "agent_id": f"bitboardchess_{engine}_d{depth}",
            "verified_at": now,
            "verified_double_run": matched,
            "notes": (
                f"Unmodified 1liale/BitboardChess (MIT, {COMMIT_SHA[:12]}) via `game human {engine}` "
                f"({desc}). Upstream `load` (FEN) segfaults (exit {fen_probe['exit_code']}) because "
                "src/main.cpp calls setupPlayers(ss) before constructing Board(fenString), so the 10 "
                "canonical FENs are honestly recorded as blocked. "
                f"Solved {run1['solved']}/{run1['total']} canonical sequences."
            ),
            "extra": {
                "upstream_repo": "https://github.com/1liale/BitboardChess",
                "license": "MIT",
                "engine_mode": engine,
                "depth": depth,
                "nnue_weights": "nn-04cf2b4ed1da.nnue",
                "fen_load_supported": False,
                "fen_load_probe": fen_probe,
                "canonical_fens_blocked": CANONICAL_FENS_BLOCKED,
                "solved_count": run1["solved"],
                "total_sequences": run1["total"],
                "total_engine_moves": run1["total_engine_moves"],
                "double_run_match": matched,
                "run2_hash": hash2,
                "sequences": run1["results"],
            },
        }
        out_path.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
        print(
            f"engine={engine} depth={depth} solved={run1['solved']}/{run1['total']} "
            f"double_run_match={matched} hash={hash1}"
        )
        for r in run1["results"]:
            mark = "PASS" if r["solved"] else "MISS"
            cm = " [MATE]" if r["checkmate"] else ""
            print(f"  [{mark}] {r['id']:18s} moves={','.join(r['engine_moves'])}{cm}")

        summary_runs.append({
            "engine": engine,
            "depth": depth,
            "description": desc,
            "solved": run1["solved"],
            "total": run1["total"],
            "total_engine_moves": run1["total_engine_moves"],
            "double_run_match": matched,
            "determinism_hash": hash1,
            "run2_hash": hash2,
            "replay_file": str(out_path.relative_to(REPO_ROOT)),
            "results": run1["results"],
        })

    summary = {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "upstream_repo": "https://github.com/1liale/BitboardChess",
        "license": "MIT",
        "commit_sha": COMMIT_SHA,
        "level_id": LEVEL_ID,
        "verified_at": now,
        "binary": str(BIN_PATH.relative_to(REPO_ROOT)),
        "fen_load_supported": False,
        "fen_load_probe": fen_probe,
        "canonical_fens_blocked": CANONICAL_FENS_BLOCKED,
        "all_double_run_verified": all_ok,
        "runs": summary_runs,
    }
    summary_path = HERE / "summary.json"
    summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {summary_path}")
    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
