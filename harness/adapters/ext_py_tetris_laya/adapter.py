#!/usr/bin/env python3
"""open-tas-bench adapter for fchange/tetris_for_laya (commit 700826f41080, MIT).

Headless deterministic Tetris 40-line Sprint benchmark comparing:
  - baseline:   1-ply greedy height/hole placement (no line-clear bonus or lookahead)
  - tas_solver: 2-ply beam lookahead placement solver using visible next_kind
                and tuned Dellacherie/Pierre-style board features
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

GAME_ID = "ext_py_tetris_laya"
COMMIT_SHA = "700826f41080"
UPSTREAM_REPO = "https://github.com/fchange/tetris_for_laya"
SEEDS = (101, 202, 303, 404, 505, 606, 707, 808)
TARGET_LINES = 40
MAX_PIECES = 140
BEAM_WIDTH = 10
METRIC_LABEL = (
    f"Score (Tetris arcade, {TARGET_LINES}-line Sprint target, max {MAX_PIECES} pieces)"
)

_DEFAULT_UPSTREAM_SRC = "/dev/shm/tetris_laya_tas/src"


def _ensure_upstream_import() -> None:
    src = os.environ.get("TETRIS_LAYA_SRC", _DEFAULT_UPSTREAM_SRC)
    if src not in sys.path:
        sys.path.insert(0, src)


def _sha256_prefixed(payload: bytes) -> str:
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def _board_extra_features(board: list[list[str | None]], width: int, height: int) -> tuple[int, int, int]:
    """Compute (row_transitions, col_transitions, well_sum)."""
    row_trans = 0
    for y in range(height):
        row = board[y]
        prev = True  # wall
        for x in range(width):
            filled = row[x] is not None
            if filled != prev:
                row_trans += 1
            prev = filled
        if not prev:
            row_trans += 1

    col_trans = 0
    heights = [0] * width
    for x in range(width):
        prev = True  # floor
        first = height
        for y in range(height - 1, -1, -1):
            filled = board[y][x] is not None
            if filled != prev:
                col_trans += 1
            prev = filled
            if filled:
                first = y
        heights[x] = height - first

    wells = 0
    for x in range(width):
        left = heights[x - 1] if x > 0 else height
        right = heights[x + 1] if x < width - 1 else height
        depth = min(left, right) - heights[x]
        if depth > 0:
            wells += depth * (depth + 1) // 2

    return row_trans, col_trans, wells


def _score_board_tas(
    board: list[list[str | None]],
    lines_cleared: int,
    top_out: bool,
    game_cls: Any,
    width: int,
    height: int,
) -> float:
    if top_out:
        return -1e9
    holes, max_h, agg_h, bump = game_cls._board_metrics(board)
    row_t, col_t, wells = _board_extra_features(board, width, height)
    # Classic tuned Dellacherie / El-Tetris-style linear combination
    # Strong preference for clearing lines, avoiding holes, flat low stack.
    return (
        lines_cleared * 14.0
        - agg_h * 0.51
        - holes * 7.8
        - bump * 0.35
        - max_h * 0.40
        - row_t * 0.32
        - col_t * 0.58
        - wells * 0.45
    )


def _legal_landings_on(
    board: list[list[str | None]],
    kind: str,
    tetrominoes: dict[str, Any],
    width: int,
    height: int,
    piece_cls: Any,
    landing_cls: Any,
    valid_on: Any,
    piece_cells_fn: Any,
) -> list[Any]:
    """Enumerate unique vertical-drop landings for ``kind`` on an arbitrary board."""
    landings = []
    seen_shapes = set()
    for rotation, shape in enumerate(tetrominoes[kind]):
        min_x = min(cx for cx, _ in shape)
        max_x = max(cx for cx, _ in shape)
        min_y = min(cy for _, cy in shape)
        sig = tuple(sorted((cx - min_x, cy - min_y) for cx, cy in shape))
        if sig in seen_shapes:
            continue
        seen_shapes.add(sig)
        for x in range(-min_x, width - max_x):
            y = -max(cy for _, cy in shape) - 1
            cand = piece_cls(kind, rotation, x, y)
            while valid_on(piece_cls(kind, rotation, x, cand.y + 1), board):
                cand = piece_cls(kind, rotation, x, cand.y + 1)
            landings.append(landing_cls(rotation, x, cand.y))
    return landings


def _simulate_piece(
    board: list[list[str | None]],
    kind: str,
    landing: Any,
    piece_cls: Any,
    piece_cells_fn: Any,
    width: int,
    height: int,
) -> tuple[list[list[str | None]], int, bool]:
    new_board = [row.copy() for row in board]
    piece = piece_cls(kind, landing.rotation, landing.x, landing.y)
    top_out = False
    for px, py in piece_cells_fn(piece):
        if py < 0:
            top_out = True
        else:
            new_board[py][px] = kind
    remaining = [row for row in new_board if any(cell is None for cell in row)]
    cleared = height - len(remaining)
    new_board = [*([None] * width for _ in range(cleared)), *remaining]
    return new_board, cleared, top_out


def choose_baseline_landing(game: Any) -> Any:
    """1-ply greedy height/hole baseline (no line-clear bonus, no lookahead)."""
    options = game.placement_options()
    if not options:
        return None
    best = min(
        options,
        key=lambda o: (
            1 if o.top_out else 0,
            o.holes * 2.0 + o.max_height * 1.0 + o.aggregate_height * 0.25,
            o.landing.y,
            o.landing.x,
            o.landing.rotation,
        ),
    )
    return best.landing


def choose_tas_landing(game: Any, tetris_mod: Any, beam_width: int = BEAM_WIDTH) -> Any:
    """2-ply beam lookahead placement TAS solver using visible next_kind."""
    landings = game.legal_landings()
    if not landings:
        return None
    width = tetris_mod.BOARD_WIDTH
    height = tetris_mod.BOARD_HEIGHT
    game_cls = tetris_mod.TetrisGame
    piece_cls = tetris_mod.Piece
    landing_cls = tetris_mod.Landing
    piece_cells_fn = tetris_mod.piece_cells
    tetrominoes = tetris_mod.TETROMINOES

    scored_ply1 = []
    for landing in landings:
        board1, cleared1, top_out1 = game._simulate_landing(landing)
        s1 = _score_board_tas(board1, cleared1, top_out1, game_cls, width, height)
        scored_ply1.append((s1, landing, board1, cleared1, top_out1))

    scored_ply1.sort(
        key=lambda item: (
            item[0],
            -item[1].rotation,
            -item[1].x,
            item[1].y,
        ),
        reverse=True,
    )

    beam = scored_ply1[:beam_width]
    best_total = -1e18
    best_landing = beam[0][1]
    next_kind = game.next_kind

    for s1, landing1, board1, cleared1, top_out1 in beam:
        if top_out1:
            total = s1
        else:
            next_landings = _legal_landings_on(
                board1,
                next_kind,
                tetrominoes,
                width,
                height,
                piece_cls,
                landing_cls,
                game_cls._valid_on,
                piece_cells_fn,
            )
            if not next_landings:
                total = -1e9
            else:
                best_ply2 = -1e18
                for l2 in next_landings:
                    board2, cleared2, top_out2 = _simulate_piece(
                        board1, next_kind, l2, piece_cls, piece_cells_fn, width, height
                    )
                    s2 = _score_board_tas(
                        board2, cleared1 + cleared2, top_out2, game_cls, width, height
                    )
                    if s2 > best_ply2:
                        best_ply2 = s2
                total = best_ply2 + 0.15 * cleared1
        if total > best_total:
            best_total = total
            best_landing = landing1

    return best_landing


def _state_hash(game: Any, actions: list[str], solved: bool, reason: str) -> str:
    snap = game.snapshot()
    payload = {
        "board": snap.board,
        "score": snap.score,
        "lines": snap.lines,
        "level": snap.level,
        "pieces": snap.pieces,
        "game_over": snap.game_over,
        "solved": solved,
        "reason": reason,
        "actions_count": len(actions),
    }
    raw = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    return _sha256_prefixed(raw)


def _action_id(kind: str, landing: Any) -> str:
    return f"{kind}-r{landing.rotation}-x{landing.x}-y{landing.y}"


def run_episode(agent_id: str, seed: int) -> dict[str, Any]:
    _ensure_upstream_import()
    from tetris_for_laya import game as tetris_mod

    game = tetris_mod.TetrisGame(seed=seed)
    actions: list[str] = []

    while not game.game_over and game.pieces < MAX_PIECES and game.lines < TARGET_LINES:
        kind = game.current.kind
        if agent_id == "baseline":
            landing = choose_baseline_landing(game)
        elif agent_id == "tas_solver":
            landing = choose_tas_landing(game, tetris_mod)
        else:
            raise ValueError(f"Unknown agent_id: {agent_id}")
        if landing is None:
            break
        actions.append(_action_id(kind, landing))
        game.apply_placement(landing)

    solved = game.lines >= TARGET_LINES
    if solved:
        reason = "target_lines_reached"
    elif game.game_over:
        reason = "game_over"
    else:
        reason = "max_pieces_reached"

    return {
        "actions": actions,
        "final_score": int(game.score),
        "lines": int(game.lines),
        "level": int(game.level),
        "pieces": int(game.pieces),
        "game_over": bool(game.game_over),
        "solved": bool(solved),
        "reason": reason,
        "determinism_hash": _state_hash(game, actions, solved, reason),
        "actions_sha256": _sha256_prefixed(
            json.dumps(actions, separators=(",", ":")).encode("utf-8")
        ),
    }


def replay_episode(seed: int, actions: list[str]) -> dict[str, Any]:
    """Independently replay an action trace from scratch and return final metrics + hash."""
    _ensure_upstream_import()
    from tetris_for_laya import game as tetris_mod

    game = tetris_mod.TetrisGame(seed=seed)
    for act in actions:
        if game.game_over:
            raise RuntimeError(f"Replay ended early before action {act}")
        kind = game.current.kind
        by_id = {_action_id(kind, l): l for l in game.legal_landings()}
        if act not in by_id:
            raise RuntimeError(f"Illegal replay action {act} for piece {kind}")
        game.apply_placement(by_id[act])

    solved = game.lines >= TARGET_LINES
    if solved:
        reason = "target_lines_reached"
    elif game.game_over:
        reason = "game_over"
    else:
        reason = "max_pieces_reached"

    return {
        "final_score": int(game.score),
        "lines": int(game.lines),
        "level": int(game.level),
        "pieces": int(game.pieces),
        "game_over": bool(game.game_over),
        "solved": bool(solved),
        "reason": reason,
        "determinism_hash": _state_hash(game, actions, solved, reason),
        "actions_sha256": _sha256_prefixed(
            json.dumps(actions, separators=(",", ":")).encode("utf-8")
        ),
    }


def build_replay_record(agent_id: str, seed: int) -> dict[str, Any]:
    run1 = run_episode(agent_id, seed)
    run2 = replay_episode(seed, run1["actions"])
    assert run1["determinism_hash"] == run2["determinism_hash"], (
        f"Determinism mismatch for {agent_id} seed={seed}: "
        f"{run1['determinism_hash']} != {run2['determinism_hash']}"
    )
    assert run1["actions_sha256"] == run2["actions_sha256"], (
        f"Actions hash mismatch for {agent_id} seed={seed}"
    )

    level_id = f"tetris_s{seed}"
    notes = (
        "1-ply greedy height/hole placement baseline (no line-clear bonus or next-piece lookahead)."
        if agent_id == "baseline"
        else f"2-ply beam lookahead placement TAS solver (beam_width={BEAM_WIDTH}) using visible next_kind and Dellacherie/Pierre features."
    )
    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": seed,
        "tick_rate_hz": 1.0,
        "actions": run1["actions"],
        "final_score": run1["final_score"],
        "frames_or_moves": run1["pieces"],
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "solved": run1["solved"],
        "determinism_hash": run1["determinism_hash"],
        "actions_sha256": run1["actions_sha256"],
        "agent_id": agent_id,
        "verified_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "verified_double_run": True,
        "notes": notes,
        "extra": {
            "solved": run1["solved"],
            "reason": run1["reason"],
            "lines": run1["lines"],
            "target_lines": TARGET_LINES,
            "pieces": run1["pieces"],
            "max_pieces": MAX_PIECES,
            "level": run1["level"],
            "game_over": run1["game_over"],
            "beam_width": BEAM_WIDTH if agent_id == "tas_solver" else 1,
            "double_run_hash_match": True,
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Run ext_py_tetris_laya benchmark.")
    parser.add_argument(
        "--out-dir",
        type=Path,
        required=True,
        help="Output directory for replay JSONs (e.g. submissions/runs).",
    )
    parser.add_argument(
        "--summary-path",
        type=Path,
        default=None,
        help="Optional path to write summary.json.",
    )
    args = parser.parse_args()
    args.out_dir.mkdir(parents=True, exist_ok=True)

    results = []
    for agent_id in ("baseline", "tas_solver"):
        for seed in SEEDS:
            rec = build_replay_record(agent_id, seed)
            out_file = args.out_dir / f"{GAME_ID}_{agent_id}_{rec['level_id']}.json"
            out_file.write_text(json.dumps(rec, indent=2) + "\n", encoding="utf-8")
            results.append(
                {
                    "file": out_file.name,
                    "agent_id": agent_id,
                    "level_id": rec["level_id"],
                    "rng_seed": seed,
                    "final_score": rec["final_score"],
                    "lines": rec["extra"]["lines"],
                    "pieces": rec["extra"]["pieces"],
                    "solved": rec["solved"],
                    "reason": rec["extra"]["reason"],
                    "determinism_hash": rec["determinism_hash"],
                    "actions_sha256": rec["actions_sha256"],
                    "verified_double_run": rec["verified_double_run"],
                }
            )
            print(
                f"[{agent_id:10s}] {rec['level_id']} score={rec['final_score']:5d} "
                f"lines={rec['extra']['lines']:2d}/{TARGET_LINES} "
                f"pieces={rec['extra']['pieces']:3d} solved={rec['solved']} "
                f"reason={rec['extra']['reason']}"
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "commit_sha": COMMIT_SHA,
        "license": "MIT",
        "target_lines": TARGET_LINES,
        "max_pieces": MAX_PIECES,
        "seeds": list(SEEDS),
        "total_runs": len(results),
        "by_agent": {},
        "runs": results,
    }
    for agent_id in ("baseline", "tas_solver"):
        sub = [r for r in results if r["agent_id"] == agent_id]
        summary["by_agent"][agent_id] = {
            "runs": len(sub),
            "solved": sum(1 for r in sub if r["solved"]),
            "avg_score": round(sum(r["final_score"] for r in sub) / len(sub), 2),
            "avg_lines": round(sum(r["lines"] for r in sub) / len(sub), 2),
            "avg_pieces": round(sum(r["pieces"] for r in sub) / len(sub), 2),
        }

    if args.summary_path is not None:
        args.summary_path.parent.mkdir(parents=True, exist_ok=True)
        args.summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")

    print("\nSUMMARY:", json.dumps(summary["by_agent"], indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
