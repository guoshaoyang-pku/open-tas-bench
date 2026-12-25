#!/usr/bin/env python3
"""v2 level-shift TAS solver for ext_py_tetris_for_laya.

Exploits exact NES-style scoring in fchange/tetris_for_laya (no T-spin/B2B/combo/drop
points): clearing one clean opening Double shifts every subsequent level-boundary
Tetris up by one multiplier tier, turning 19T (76 lines, 96,000) into
1D + 19T (78 lines, 100,900) within the 200-piece budget.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from adapter import (  # noqa: E402
    BOARD_HEIGHT,
    BOARD_WIDTH,
    DEFAULT_MAX_PIECES,
    GAME_ID,
    build_replay_record,
    clone_game,
    ensure_tetris_for_laya,
    verify_double_run,
)


def _bkey(board: list[list[str | None]]) -> bytes:
    out = bytearray()
    for row in board:
        bits = 0
        for c in row:
            bits = (bits << 1) | (1 if c is not None else 0)
        out.append(bits >> 2)
        out.append(bits & 3)
    return bytes(out)


def _board_quality(
    board: list[list[str | None]],
    cleared: int,
    *,
    well_col: int = 9,
    hole_w: float = 95.0,
    well_block_w: float = 150.0,
    bump_w: float = 4.5,
    ready_w: float = 40.0,
    avg_h_w: float = 2.0,
    panic_h: int = 16,
    bonus_4: float = 3500.0,
    pen_123: float = 4500.0,
    prefer_cashout: bool = False,
) -> float:
    heights = [0] * BOARD_WIDTH
    holes = 0
    for x in range(BOARD_WIDTH):
        ff = BOARD_HEIGHT
        for y in range(BOARD_HEIGHT):
            if board[y][x] is not None:
                ff = y
                break
        heights[x] = BOARD_HEIGHT - ff
        if x != well_col:
            for y in range(ff + 1, BOARD_HEIGHT):
                if board[y][x] is None:
                    holes += 1

    well_h = heights[well_col]
    other = [heights[x] for x in range(BOARD_WIDTH) if x != well_col]
    max_h = max(other)
    avg_h = sum(other) / 9.0
    bump = 0
    for i in range(8):
        d = other[i] - other[i + 1]
        bump += d if d >= 0 else -d

    ready = 0
    for y in range(BOARD_HEIGHT):
        row = board[y]
        if row[well_col] is None:
            full = True
            for x in range(BOARD_WIDTH):
                if x != well_col and row[x] is None:
                    full = False
                    break
            if full:
                ready += 1

    row_t = 0
    for y in range(BOARD_HEIGHT):
        row = board[y]
        prev = True
        for x in range(BOARD_WIDTH):
            if x == well_col:
                continue
            cur = row[x] is not None
            if cur != prev:
                row_t += 1
            prev = cur
        if not prev:
            row_t += 1

    val = (
        ready * ready_w
        - holes * hole_w
        - bump * bump_w
        - row_t * 1.8
        - avg_h * (avg_h_w if max_h < panic_h else 16.0)
        - max(0, max_h - (panic_h - 2)) * 30.0
    )
    if well_h > 0:
        val -= well_h * well_block_w

    if cleared == 4:
        val += bonus_4
    elif cleared in (1, 2, 3):
        val -= pen_123 if max_h < panic_h else 800.0

    if prefer_cashout:
        if cleared == 4:
            val += 2500.0
        if ready >= 4 and well_h == 0:
            val += 220.0
    return val


def _opening_double_score(
    board: list[list[str | None]], cleared: int, well_col: int
) -> float:
    heights = [0] * BOARD_WIDTH
    holes = 0
    for x in range(BOARD_WIDTH):
        ff = BOARD_HEIGHT
        for y in range(BOARD_HEIGHT):
            if board[y][x] is not None:
                ff = y
                break
        heights[x] = BOARD_HEIGHT - ff
        if x != well_col:
            for y in range(ff + 1, BOARD_HEIGHT):
                if board[y][x] is None:
                    holes += 1
    max_h = max(heights)
    near_full = 0
    for y in range(BOARD_HEIGHT):
        cnt = sum(1 for x in range(BOARD_WIDTH) if board[y][x] is not None)
        if cnt >= 8:
            near_full += 3
        elif cnt >= 6:
            near_full += 1
    well_h = heights[well_col]
    val = near_full * 40.0 - holes * 110.0 - max_h * 18.0 - well_h * 10.0
    if cleared == 2:
        val += 10000.0
    elif cleared in (1, 3, 4):
        val -= 8000.0
    return val


def solve_level_shift_v2(
    seed: int,
    repo_path: str | Path,
    max_pieces: int = DEFAULT_MAX_PIECES,
    *,
    well_col: int = 9,
    beam_w: int = 32,
    top_k: int = 5,
    max_open_steps: int = 22,
    open_beam_w: int = 48,
    open_top_k: int = 6,
) -> tuple[list[str], dict[str, Any]]:
    """Phase 1: clean opening Double (lines=2). Phase 2: pure Tetris-well beam."""
    ensure_tetris_for_laya(repo_path)
    from tetris_for_laya.game import Piece, TetrisGame

    t0 = time.perf_counter()
    root = TetrisGame(seed=seed)

    # Phase 1: reach lines == 2 cleanly as early as possible
    open_beam: list[tuple[float, Any, list[str]]] = [(0.0, root, [])]
    doubles: list[tuple[float, Any, list[str]]] = []
    for _step in range(max_open_steps):
        nxt: list[tuple[float, bytes, Any, list[str]]] = []
        for _r, g, acts in open_beam:
            if g.game_over:
                continue
            kind = g.current.kind
            opts = []
            for ld in g.legal_landings():
                board, cleared, top_out = g._simulate_landing(ld)
                if top_out or cleared in (1, 3, 4):
                    continue
                sc = _opening_double_score(board, cleared, well_col)
                opts.append((sc, cleared, ld))
            opts.sort(key=lambda t: t[0], reverse=True)
            for sc, _cleared, ld in opts[:open_top_k]:
                c = clone_game(g, TetrisGame)
                c.current = Piece(kind, ld.rotation, ld.x, ld.y)
                c._lock_current()
                new_acts = acts + [f"{kind}-r{ld.rotation}-x{ld.x}-y{ld.y}"]
                if c.lines == 2:
                    q = _board_quality(c._board, 0, well_col=well_col)
                    doubles.append((q, c, new_acts))
                else:
                    nxt.append((sc, _bkey(c._board), c, new_acts))
        if not nxt:
            break
        dedup: dict[bytes, tuple[float, Any, list[str]]] = {}
        for sc, bk, c, na in nxt:
            prev = dedup.get(bk)
            if prev is None or sc > prev[0]:
                dedup[bk] = (sc, c, na)
        open_beam = sorted(dedup.values(), key=lambda x: x[0], reverse=True)[:open_beam_w]
        if len(doubles) >= 32:
            break

    if not doubles:
        raise RuntimeError(f"No opening Double found for seed={seed}")

    doubles.sort(key=lambda x: (x[0], -x[1].pieces), reverse=True)
    beam = doubles[: min(beam_w, len(doubles))]
    finished: list[tuple[int, int, int, list[str]]] = []

    # Phase 2: pure Tetris-well beam search to exactly max_pieces
    for _iter in range(max_pieces):
        next_beam: list[tuple[float, bytes, int, Any, list[str]]] = []
        any_active = False
        for _r, g, acts in beam:
            if g.game_over or g.pieces >= max_pieces:
                finished.append((g.score, g.lines, 0 if g.game_over else 1, acts))
                continue
            any_active = True
            kind = g.current.kind
            prefer_cashout = g.pieces >= max_pieces - 16
            opts = []
            for ld in g.legal_landings():
                board, cleared, top_out = g._simulate_landing(ld)
                if top_out:
                    continue
                h = _board_quality(
                    board,
                    cleared,
                    well_col=well_col,
                    prefer_cashout=prefer_cashout,
                )
                opts.append((h, cleared, ld))
            if not opts:
                finished.append((g.score, g.lines, 0, acts))
                continue
            opts.sort(key=lambda t: t[0], reverse=True)
            for h, _cleared, ld in opts[:top_k]:
                c = clone_game(g, TetrisGame)
                c.current = Piece(kind, ld.rotation, ld.x, ld.y)
                c._lock_current()
                na = acts + [f"{kind}-r{ld.rotation}-x{ld.x}-y{ld.y}"]
                rank = h + (c.lines * 8.0 if prefer_cashout else 0.0)
                next_beam.append((rank, _bkey(c._board), c.pieces, c, na))
        if not any_active or not next_beam:
            break
        dedup2: dict[tuple[bytes, int, int, int], tuple[float, Any, list[str]]] = {}
        for rank, bk, pcs, c, na in next_beam:
            key = (bk, pcs, c.score, c.lines)
            prev = dedup2.get(key)
            if prev is None or rank > prev[0]:
                dedup2[key] = (rank, c, na)
        cands = sorted(
            dedup2.values(),
            key=lambda x: (x[0], x[1].score, x[1].lines),
            reverse=True,
        )
        beam = cands[:beam_w]

    for _r, g, acts in beam:
        finished.append((g.score, g.lines, 0 if g.game_over else 1, acts))
    finished.sort(key=lambda t: (t[0], t[1], t[2]), reverse=True)
    best_score, best_lines, _alive, best_acts = finished[0]

    info = {
        "profile": f"fastD_w{beam_w}_c{well_col}",
        "strategy": "opening_double_level_shift_then_pure_tetris_well_beam",
        "well_col": well_col,
        "beam_width": beam_w,
        "top_k": top_k,
        "open_beam_width": open_beam_w,
        "open_top_k": open_top_k,
        "max_open_steps": max_open_steps,
        "elapsed_s": round(time.perf_counter() - t0, 4),
        "best_score": best_score,
        "best_lines": best_lines,
    }
    return best_acts, info


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--repo-path",
        default="/tmp/open-tas-ext-batch39/fchange__tetris_for_laya",
    )
    ap.add_argument("--out-dir", default="/tmp/ext_py_tetris_for_laya_v2_runs")
    ap.add_argument("--seeds", nargs="+", type=int, default=[42, 99])
    ap.add_argument("--max-pieces", type=int, default=DEFAULT_MAX_PIECES)
    ap.add_argument("--beam-width", type=int, default=32)
    ap.add_argument("--well-col", type=int, default=9)
    args = ap.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    for seed in args.seeds:
        acts, info = solve_level_shift_v2(
            seed,
            args.repo_path,
            max_pieces=args.max_pieces,
            well_col=args.well_col,
            beam_w=args.beam_width,
        )
        ok, r1, r2 = verify_double_run(
            seed, acts, args.repo_path, max_pieces=args.max_pieces
        )
        if not ok:
            raise RuntimeError(
                f"DOUBLE-RUN MISMATCH seed={seed}: "
                f"{r1['determinism_hash']} != {r2['determinism_hash']}"
            )
        extra = {
            "lines": r1["lines"],
            "level": r1["level"],
            "game_over": r1["game_over"],
            "line_clear_counts": r1["line_clear_counts"],
            "tetrises": int(r1["line_clear_counts"].get("4", 0)),
            "max_pieces": args.max_pieces,
            "double_run_match": True,
            "solver": info,
        }
        rec = build_replay_record(
            seed=seed,
            agent_id="tas_v2_level_shift_beam",
            actions=acts,
            verify_info=r1,
            verified_double_run=True,
            notes=(
                f"v2 level-shift TAS ({info['profile']}): opening Double shifts "
                "level-boundary Tetrises up one multiplier tier (1D + 19T = 100,900) "
                "on unmodified TetrisGame."
            ),
            extra=extra,
        )
        out_path = out_dir / f"{GAME_ID}_tas_v2_s{seed}.json"
        out_path.write_text(json.dumps(rec, indent=2) + "\n", encoding="utf-8")
        print(
            json.dumps(
                {
                    "file": out_path.name,
                    "seed": seed,
                    "score": rec["final_score"],
                    "lines": extra["lines"],
                    "level": extra["level"],
                    "tetrises": extra["tetrises"],
                    "line_clear_counts": extra["line_clear_counts"],
                    "pieces": rec["frames_or_moves"],
                    "game_over": extra["game_over"],
                    "verified_double_run": rec["verified_double_run"],
                    "determinism_hash": rec["determinism_hash"],
                    "actions_sha256": rec["actions_sha256"],
                    "elapsed_s": info["elapsed_s"],
                }
            ),
            flush=True,
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
