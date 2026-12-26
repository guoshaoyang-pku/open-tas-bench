#!/usr/bin/env python3
"""open-tas-bench adapter for Sherif-Abdou/Checkers (MIT, commit 629d47b691b8).

Imports unmodified upstream `model.py` and `ai.py` via a minimal pure-Python
`numpy` shim when numpy is not installed, patches `model.copyBoard` in memory
so multi-jump recursion in `ai.findJumps` copies the argument board rather than
the global board, and benchmarks a deterministic `baseline` (depth-1 greedy)
agent against a deeper `tas_solver` (alpha-beta depth-4) agent across 8 fixed
deterministic board positions vs a fixed deterministic Black opponent.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import platform
import random
import sys
import time
import types
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

ADAPTER_ID = "ext_py_checkers_sherif"
UPSTREAM_REPO = "Sherif-Abdou/Checkers"
UPSTREAM_COMMIT = "629d47b691b8a90ecd10686819aca00f7ed42b7e"
LICENSE = "MIT"
METRIC_LABEL = "checkers_match_score (win=1000+piece_diff, draw=500, loss=max(0,100+piece_diff))"
MAX_PLIES = 80
CELL_SIZE = 62.5


# ---------------------------------------------------------------------------
# Pure-Python numpy shim (only installed if real numpy is unavailable)
# ---------------------------------------------------------------------------
class _MiniArray:
    def __init__(self, shape: Tuple[int, ...], fill: Any = None):
        self.shape = tuple(shape)
        self._data = self._build(self.shape, fill)

    @classmethod
    def _build(cls, shape: Tuple[int, ...], fill: Any) -> Any:
        if len(shape) == 1:
            return [fill for _ in range(shape[0])]
        return [cls._build(shape[1:], fill) for _ in range(shape[0])]

    def __getitem__(self, key: Any) -> Any:
        if isinstance(key, tuple):
            cur = self._data
            for k in key:
                cur = cur[int(k)]
            return cur
        return self._data[int(key)]

    def __setitem__(self, key: Any, value: Any) -> None:
        if isinstance(key, tuple):
            cur = self._data
            for k in key[:-1]:
                cur = cur[int(k)]
            cur[int(key[-1])] = value
        else:
            self._data[int(key)] = value

    @property
    def flat(self):
        stack = [self._data]
        while stack:
            item = stack.pop(0)
            if isinstance(item, list):
                stack = item + stack
            else:
                yield item


def _ensure_numpy_shim() -> bool:
    if "numpy" in sys.modules:
        return False
    try:
        import numpy  # noqa: F401
        return False
    except ImportError:
        mod = types.ModuleType("numpy")
        mod.empty = lambda shape, dtype=object: _MiniArray(shape, None)
        mod.zeros = lambda shape, dtype=float: _MiniArray(shape, 0.0)
        sys.modules["numpy"] = mod
        return True


def _load_upstream(upstream_dir: Path):
    used_shim = _ensure_numpy_shim()
    random.seed(0)
    up_str = str(upstream_dir.resolve())
    if up_str not in sys.path:
        sys.path.insert(0, up_str)
    import model  # type: ignore
    import ai  # type: ignore

    # Fix upstream model.copyBoard bug in memory so ai.findJumps copies `origin`
    # instead of the global `model.board`.
    def _safe_copy_board(origin):
        nb = _MiniArray((8, 8), None)
        for x in range(8):
            for y in range(8):
                src = origin[x, y]
                p = model.Piece(src.x, src.y)
                if src.checker is not None:
                    c = model.Checker()
                    c.alive = src.checker.alive
                    c.king = src.checker.king
                    c.x = src.checker.x
                    c.y = src.checker.y
                    c.black = src.checker.black
                    c.id = src.checker.id
                    c.index = src.checker.index
                    p.checker = c
                nb[x, y] = p
        return nb

    model.copyBoard = _safe_copy_board
    return model, ai, _safe_copy_board, used_shim


# ---------------------------------------------------------------------------
# 8 deterministic Checkers board positions
# Piece tuples: (x, y, is_black, is_king)
# White (agent) moves UP (decreasing y toward y=0).
# Black (opponent) moves DOWN (increasing y toward y=7).
# ---------------------------------------------------------------------------
def _standard_opening() -> List[Tuple[int, int, bool, bool]]:
    pieces = []
    for x in range(8):
        offset = (x % 2 == 1)
        for y in range(8):
            if ((x % 2 == 0 or y % 2 == 0) and offset) or (
                (x % 2 == 1 or y % 2 == 1) and not offset
            ):
                if y < 3:
                    pieces.append((x, y, True, False))
                elif y > 4:
                    pieces.append((x, y, False, False))
    return pieces


POSITIONS: List[Dict[str, Any]] = [
    {
        "id": "chk_standard_opening",
        "tier": "opening",
        "rng_seed": 1001,
        "pieces": _standard_opening(),
    },
    {
        "id": "chk_center_skirmish",
        "tier": "opening",
        "rng_seed": 1002,
        "pieces": [
            # Black (9)
            (1, 0, True, False), (3, 0, True, False), (5, 0, True, False),
            (0, 1, True, False), (2, 1, True, False), (4, 1, True, False),
            (3, 2, True, False), (5, 2, True, False), (2, 3, True, False),
            # White (9)
            (3, 4, False, False), (5, 4, False, False), (1, 4, False, False),
            (2, 5, False, False), (4, 5, False, False), (6, 5, False, False),
            (1, 6, False, False), (3, 6, False, False), (5, 6, False, False),
        ],
    },
    {
        "id": "chk_double_jump_trap",
        "tier": "tactical",
        "rng_seed": 1003,
        "pieces": [
            # Black (7)
            (1, 0, True, False), (5, 0, True, False),
            (2, 1, True, False), (4, 1, True, False),
            (3, 2, True, False), (5, 2, True, False),
            (4, 3, True, False),
            # White (7)
            (3, 4, False, False), (5, 4, False, False),
            (0, 5, False, False), (2, 5, False, False), (6, 5, False, False),
            (3, 6, False, False), (5, 6, False, False),
        ],
    },
    {
        "id": "chk_wing_breakthrough",
        "tier": "tactical",
        "rng_seed": 1004,
        "pieces": [
            # Black (6)
            (3, 0, True, False), (7, 0, True, False),
            (2, 1, True, False), (6, 1, True, False),
            (3, 2, True, False), (5, 2, True, False),
            # White (6)
            (1, 2, False, False), (1, 4, False, False),
            (4, 5, False, False), (6, 5, False, False),
            (3, 6, False, False), (5, 6, False, False),
        ],
    },
    {
        "id": "chk_king_endgame_2v2",
        "tier": "endgame",
        "rng_seed": 1005,
        "pieces": [
            # Black (2 men)
            (2, 3, True, False), (5, 4, True, False),
            # White (1 king, 1 man)
            (4, 1, False, True), (3, 6, False, False),
        ],
    },
    {
        "id": "chk_king_race_3v3",
        "tier": "endgame",
        "rng_seed": 1006,
        "pieces": [
            # Black (3)
            (0, 3, True, False), (4, 3, True, False), (6, 5, True, False),
            # White (3)
            (1, 2, False, False), (3, 4, False, False), (5, 6, False, False),
        ],
    },
    {
        "id": "chk_outpost_duel_5v5",
        "tier": "middlegame",
        "rng_seed": 1007,
        "pieces": [
            # Black (5)
            (1, 0, True, False), (5, 0, True, False),
            (4, 1, True, False), (2, 3, True, False), (6, 3, True, False),
            # White (5)
            (3, 4, False, False), (1, 4, False, False),
            (4, 5, False, False), (2, 5, False, False), (5, 6, False, False),
        ],
    },
    {
        "id": "chk_material_down_4v5",
        "tier": "challenge",
        "rng_seed": 1008,
        "pieces": [
            # Black (5 men)
            (1, 0, True, False), (3, 0, True, False),
            (2, 1, True, False), (4, 3, True, False), (6, 3, True, False),
            # White (1 king, 3 men)
            (5, 2, False, True), (1, 4, False, False),
            (3, 4, False, False), (2, 5, False, False),
        ],
    },
]


def _build_board(model, pieces: List[Tuple[int, int, bool, bool]]):
    nb = _MiniArray((8, 8), None)
    for x in range(8):
        for y in range(8):
            nb[x, y] = model.Piece(x * CELL_SIZE, y * CELL_SIZE)
    for x, y, is_black, is_king in pieces:
        c = model.Checker()
        c.id = (x, y)
        c.index = x * 8 + (y + 1)
        c.x = x
        c.y = y
        c.black = is_black
        c.king = is_king
        nb[x, y].checker = c
    return nb


def _board_state_str(board) -> str:
    rows = []
    for y in range(8):
        r = []
        for x in range(8):
            c = board[x, y].checker
            if c is None:
                r.append(".")
            elif c.black:
                r.append("B" if c.king else "b")
            else:
                r.append("W" if c.king else "w")
        rows.append("".join(r))
    return "/".join(rows)


def _count_pieces(board) -> Tuple[int, int, int, int]:
    wm = wk = bm = bk = 0
    for x in range(8):
        for y in range(8):
            c = board[x, y].checker
            if c is None:
                continue
            if c.black:
                if c.king:
                    bk += 1
                else:
                    bm += 1
            else:
                if c.king:
                    wk += 1
                else:
                    wm += 1
    return wm, wk, bm, bk


def _move_key(move) -> Tuple[int, int, int, int, int, Tuple[Tuple[int, int], ...]]:
    sx, sy = int(move.checker.x), int(move.checker.y)
    dx, dy = int(round(move.piece.x / CELL_SIZE)), int(round(move.piece.y / CELL_SIZE))
    jumped = tuple(
        sorted({(int(round(p.x / CELL_SIZE)), int(round(p.y / CELL_SIZE))) for p in move.jumped})
    )
    is_jump = 1 if move.type == "Jump" else 0
    return (is_jump, sx, sy, dx, dy, jumped)


def _legal_moves(ai, board, color: bool):
    # Mandatory capture rule for crisp tactical play.
    jumps = ai.findJumps(board, color)
    if jumps:
        seen = set()
        uniq = []
        for m in jumps:
            k = _move_key(m)
            if k not in seen:
                seen.add(k)
                uniq.append(m)
        uniq.sort(key=_move_key)
        return uniq
    moves = ai.findMoves(board, color)
    moves.sort(key=_move_key)
    return moves


def _eval_board(board, ai, color_pov: bool = False) -> float:
    """Static evaluation from White's perspective (color_pov=False) or Black's."""
    wm = wk = bm = bk = 0
    score = 0.0
    for x in range(8):
        for y in range(8):
            c = board[x, y].checker
            if c is None:
                continue
            center = 1.0 if 2 <= x <= 5 and 2 <= y <= 5 else 0.0
            if not c.black:
                if c.king:
                    wk += 1
                    score += 32.0 + center * 1.5
                else:
                    wm += 1
                    adv = (7 - y) * 1.2
                    back_row = 1.0 if y == 7 else 0.0
                    score += 10.0 + adv + center * 0.8 + back_row
            else:
                if c.king:
                    bk += 1
                    score -= 32.0 + center * 1.5
                else:
                    bm += 1
                    adv = y * 1.2
                    back_row = 1.0 if y == 0 else 0.0
                    score -= 10.0 + adv + center * 0.8 + back_row
    if wm + wk == 0:
        score = -10000.0
    elif bm + bk == 0:
        score = 10000.0
    return -score if color_pov else score


def _choose_baseline_move(model, ai, copy_board, board, color: bool) -> Tuple[Any, float, int]:
    """Simple greedy depth-1 baseline: prefers largest capture, else first forward move."""
    moves = _legal_moves(ai, board, color)
    if not moves:
        return None, -10000.0, 1
    best_move = moves[0]
    best_val = -1e18
    nodes = 0
    for m in moves:
        nodes += 1
        nb = copy_board(board)
        m.apply(nb)
        model.King(nb)
        k = _move_key(m)
        # Greedy heuristic: captures count most, then slight advancement.
        val = len(k[5]) * 100.0 + (float(k[3] - k[1]) * 0.01)
        val += (float(k[4]) if color else float(7 - k[4])) * 0.5
        if val > best_val:
            best_val = val
            best_move = m
    return best_move, best_val, nodes


def _alphabeta(
    model,
    ai,
    copy_board,
    board,
    depth: int,
    alpha: float,
    beta: float,
    color: bool,
    counter: List[int],
) -> float:
    counter[0] += 1
    moves = _legal_moves(ai, board, color)
    if not moves:
        # Side to move loses
        return -10000.0 - depth * 10.0 if not color else 10000.0 + depth * 10.0
    if depth == 0:
        return _eval_board(board, ai, color_pov=False)

    # Order jumps and longer jumps first
    moves.sort(key=lambda m: (-len(_move_key(m)[5]), _move_key(m)))
    if not color:  # White maximizes
        val = -1e18
        for m in moves:
            nb = copy_board(board)
            m.apply(nb)
            model.King(nb)
            val = max(val, _alphabeta(model, ai, copy_board, nb, depth - 1, alpha, beta, True, counter))
            alpha = max(alpha, val)
            if beta <= alpha:
                break
        return val
    else:  # Black minimizes
        val = 1e18
        for m in moves:
            nb = copy_board(board)
            m.apply(nb)
            model.King(nb)
            val = min(val, _alphabeta(model, ai, copy_board, nb, depth - 1, alpha, beta, False, counter))
            beta = min(beta, val)
            if beta <= alpha:
                break
        return val


def _choose_alphabeta_move(
    model, ai, copy_board, board, color: bool, depth: int
) -> Tuple[Any, float, int]:
    moves = _legal_moves(ai, board, color)
    if not moves:
        return None, (-10000.0 if not color else 10000.0), 1
    moves.sort(key=lambda m: (-len(_move_key(m)[5]), _move_key(m)))
    counter = [0]
    best_move = moves[0]
    if not color:  # White maximizes
        best_val = -1e18
        alpha, beta = -1e18, 1e18
        for m in moves:
            nb = copy_board(board)
            m.apply(nb)
            model.King(nb)
            val = _alphabeta(model, ai, copy_board, nb, depth - 1, alpha, beta, True, counter)
            if val > best_val:
                best_val = val
                best_move = m
            alpha = max(alpha, val)
        return best_move, best_val, counter[0]
    else:  # Black minimizes
        best_val = 1e18
        alpha, beta = -1e18, 1e18
        for m in moves:
            nb = copy_board(board)
            m.apply(nb)
            model.King(nb)
            val = _alphabeta(model, ai, copy_board, nb, depth - 1, alpha, beta, False, counter)
            if val < best_val:
                best_val = val
                best_move = m
            beta = min(beta, val)
        return best_move, best_val, counter[0]


def _sha256_prefixed(payload: Any) -> str:
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(raw).hexdigest()


def _run_episode(
    model,
    ai,
    copy_board,
    pos: Dict[str, Any],
    policy: str,
    agent_depth: int,
    opp_depth: int,
) -> Dict[str, Any]:
    board = _build_board(model, pos["pieces"])
    color = False  # White (agent) starts
    actions: List[Dict[str, Any]] = []
    states: List[str] = [_board_state_str(board)]
    nodes_agent = 0
    nodes_opp = 0
    termination = "no_moves"

    for ply in range(MAX_PLIES):
        win_status = model.hasWon(board)
        if win_status != 0:
            termination = "no_moves"
            break
        if not color:  # White agent
            if policy == "baseline":
                move, val, n = _choose_baseline_move(model, ai, copy_board, board, False)
            else:
                move, val, n = _choose_alphabeta_move(model, ai, copy_board, board, False, agent_depth)
            nodes_agent += n
        else:  # Black fixed deterministic opponent
            move, val, n = _choose_alphabeta_move(model, ai, copy_board, board, True, opp_depth)
            nodes_opp += n

        if move is None:
            termination = "no_moves"
            break

        k = _move_key(move)
        move.apply(board)
        model.King(board)
        st = _board_state_str(board)
        states.append(st)
        actions.append(
            {
                "i": ply,
                "player": "W" if not color else "B",
                "from": [k[1], k[2]],
                "to": [k[3], k[4]],
                "type": "jump" if k[0] else "move",
                "captures": [list(c) for c in k[5]],
                "eval": round(float(val), 2),
            }
        )
        color = not color
    else:
        termination = "ply_cap"

    wm, wk, bm, bk = _count_pieces(board)
    piece_diff = (wm + 2 * wk) - (bm + 2 * bk)
    win_code = model.hasWon(board)
    if win_code == 1:
        outcome, winner = "win", "WHITE"
    elif win_code == -1:
        outcome, winner = "loss", "BLACK"
    elif piece_diff > 0:
        outcome, winner = "win", "WHITE"
    elif piece_diff < 0:
        outcome, winner = "loss", "BLACK"
    else:
        outcome, winner = "draw", "DRAW"

    if outcome == "win":
        final_score = 1000 + piece_diff
    elif outcome == "draw":
        final_score = 500
    else:
        final_score = max(0, 100 + piece_diff)

    actions_sha = _sha256_prefixed(actions)
    state_sha = _sha256_prefixed(states)
    det_sha = _sha256_prefixed(
        {
            "game_id": ADAPTER_ID,
            "commit_sha": UPSTREAM_COMMIT,
            "position_id": pos["id"],
            "policy": policy,
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
            "final_score": final_score,
        }
    )

    return {
        "actions": actions,
        "states": states,
        "final_score": int(final_score),
        "frames_or_moves": len(actions),
        "outcome": outcome,
        "winner": winner,
        "termination": termination,
        "white_men": wm,
        "white_kings": wk,
        "black_men": bm,
        "black_kings": bk,
        "piece_diff": piece_diff,
        "solved": outcome == "win",
        "nodes_agent": nodes_agent,
        "nodes_opp": nodes_opp,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "determinism_hash": det_sha,
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--upstream-dir", type=Path, default=Path(__file__).resolve().parent / "upstream")
    ap.add_argument("--runs-dir", type=Path, required=True)
    ap.add_argument("--summary-path", type=Path, default=Path(__file__).resolve().parent / "summary.json")
    ap.add_argument("--tas-depth", type=int, default=4)
    ap.add_argument("--opp-depth", type=int, default=2)
    args = ap.parse_args()

    args.runs_dir.mkdir(parents=True, exist_ok=True)
    model, ai, copy_board, used_shim = _load_upstream(args.upstream_dir)
    host = platform.node() or os.uname().nodename
    now_iso = dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z")

    summary_rows = []
    all_ok = True

    for pos in POSITIONS:
        for policy in ("baseline", "tas_solver"):
            t0 = time.perf_counter()
            r1 = _run_episode(model, ai, copy_board, pos, policy, args.tas_depth, args.opp_depth)
            t1 = time.perf_counter()
            r2 = _run_episode(model, ai, copy_board, pos, policy, args.tas_depth, args.opp_depth)
            t2 = time.perf_counter()

            det_match = r1["determinism_hash"] == r2["determinism_hash"]
            act_match = r1["actions_sha256"] == r2["actions_sha256"]
            st_match = r1["state_sha256"] == r2["state_sha256"]
            verified = det_match and act_match and st_match
            if not verified:
                all_ok = False

            level_id = f"{pos['id']}_{policy}"
            agent_id = "baseline_greedy_depth1" if policy == "baseline" else f"tas_alphabeta_depth{args.tas_depth}"
            out_path = args.runs_dir / f"{ADAPTER_ID}_{level_id}.json"

            record = {
                "schema_version": "1.0",
                "game_id": ADAPTER_ID,
                "commit_sha": UPSTREAM_COMMIT,
                "level_id": level_id,
                "rng_seed": pos["rng_seed"],
                "tick_rate_hz": 0,
                "actions": r1["actions"],
                "final_score": r1["final_score"],
                "frames_or_moves": r1["frames_or_moves"],
                "metric_label": METRIC_LABEL,
                "higher_is_better": True,
                "determinism_hash": r1["determinism_hash"],
                "agent_id": agent_id,
                "verified_at": now_iso,
                "verified_double_run": verified,
                "solved": r1["solved"],
                "is_cleared": r1["solved"],
                "notes": (
                    f"{pos['id']} ({pos['tier']}) {policy}: {r1['outcome']} "
                    f"(W={r1['white_men']}m+{r1['white_kings']}k vs "
                    f"B={r1['black_men']}m+{r1['black_kings']}k, diff={r1['piece_diff']:+d}) "
                    f"in {r1['frames_or_moves']} plies (score={r1['final_score']}, {r1['termination']}). "
                    f"Double-run verified on {host}."
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_commit": UPSTREAM_COMMIT,
                    "license": LICENSE,
                    "position_id": pos["id"],
                    "difficulty_tier": pos["tier"],
                    "policy": policy,
                    "agent_player": "W",
                    "agent_depth": 1 if policy == "baseline" else args.tas_depth,
                    "opp_depth": args.opp_depth,
                    "used_numpy_shim": used_shim,
                    "termination": r1["termination"],
                    "outcome": r1["outcome"],
                    "winner": r1["winner"],
                    "white_men": r1["white_men"],
                    "white_kings": r1["white_kings"],
                    "black_men": r1["black_men"],
                    "black_kings": r1["black_kings"],
                    "piece_diff": r1["piece_diff"],
                    "solved": r1["solved"],
                    "nodes_agent": r1["nodes_agent"],
                    "nodes_opp": r1["nodes_opp"],
                    "actions_sha256": r1["actions_sha256"],
                    "state_sha256": r1["state_sha256"],
                    "determinism_hash_match": det_match,
                    "actions_sha256_match": act_match,
                    "state_sha256_match": st_match,
                    "run1_elapsed_ms": round((t1 - t0) * 1000.0, 3),
                    "run2_elapsed_ms": round((t2 - t1) * 1000.0, 3),
                    "double_run_elapsed_ms": round((t2 - t0) * 1000.0, 3),
                    "host": host,
                },
            }
            out_path.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
            print(
                f"[{'OK' if verified else 'FAIL'}] {level_id:38s} "
                f"outcome={r1['outcome']:4s} score={r1['final_score']:4d} "
                f"diff={r1['piece_diff']:+3d} plies={r1['frames_or_moves']:2d} "
                f"nodes={r1['nodes_agent']:6d} ms={round((t2-t0)*1000, 1)}"
            )
            summary_rows.append(
                {
                    "position_id": pos["id"],
                    "tier": pos["tier"],
                    "policy": policy,
                    "outcome": r1["outcome"],
                    "solved": r1["solved"],
                    "final_score": r1["final_score"],
                    "piece_diff": r1["piece_diff"],
                    "plies": r1["frames_or_moves"],
                    "nodes_agent": r1["nodes_agent"],
                    "verified_double_run": verified,
                    "determinism_hash": r1["determinism_hash"],
                    "double_run_elapsed_ms": round((t2 - t0) * 1000.0, 3),
                }
            )

    summary = {
        "adapter_id": ADAPTER_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_commit": UPSTREAM_COMMIT,
        "license": LICENSE,
        "host": host,
        "verified_at": now_iso,
        "total_runs": len(summary_rows),
        "all_verified_double_run": all_ok,
        "baseline_wins": sum(1 for r in summary_rows if r["policy"] == "baseline" and r["solved"]),
        "tas_solver_wins": sum(1 for r in summary_rows if r["policy"] == "tas_solver" and r["solved"]),
        "runs": summary_rows,
    }
    args.summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
