"""Deterministic open-tas-bench adapter for aschmied/klotski-solver (c9f1e3c55036).

Wraps the vendored pure-stdlib upstream `klotski.board` core (Piece, Board, solved,
WIDTH, HEIGHT) with:
- Shape-canonical hash keys supporting both the classic 10-piece upstream layout and
  general 4x5 reduced Klotski layouts.
- Explicit single-cell action encoding: "p{label}:{D|U|R|L}".
- Exact deterministic BFS optimal solver (tas_opt_bfs).
- Deterministic weaker baseline solver (baseline_greedy_dfs): bounded DFS with
  greedy goal-distance move ordering.
- Full replay verification and SHA-256 determinism hashing.
"""
from __future__ import annotations

import collections
import hashlib
import json
import sys
import time
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

UPSTREAM_REPO = "aschmied/klotski-solver"
UPSTREAM_URL = "https://github.com/aschmied/klotski-solver"
UPSTREAM_COMMIT = "c9f1e3c55036ffff6c519d7d2bf8bcca19b0c7d4"
UPSTREAM_LICENSE = "BSD-2-Clause"
GAME_ID = "ext_py_aschmied_klotski"

_VENDOR_DIR = Path(__file__).resolve().parent / "vendor"
if str(_VENDOR_DIR) not in sys.path:
    sys.path.insert(0, str(_VENDOR_DIR))

from klotski import board as kb  # noqa: E402

OFFSETS: List[Tuple[int, int, str]] = [
    (1, 0, "D"),
    (-1, 0, "U"),
    (0, 1, "R"),
    (0, -1, "L"),
]
DIR_TO_OFFSET: Dict[str, Tuple[int, int]] = {d: (dr, dc) for dr, dc, d in OFFSETS}


def _piece_shape_char(label: int, occupied: Sequence[int]) -> str:
    if label == 0:
        return "S"
    rows = [sq // kb.WIDTH for sq in occupied]
    cols = [sq % kb.WIDTH for sq in occupied]
    h = max(rows) - min(rows) + 1
    w = max(cols) - min(cols) + 1
    if h == 2 and w == 1:
        return "t"
    if h == 1 and w == 2:
        return "w"
    if h == 1 and w == 1:
        return "s"
    return f"x{h}{w}"


def build_shape_map(squares: Sequence[int]) -> Dict[int, str]:
    labels = sorted(set(x for x in squares if x >= 0))
    shape_map: Dict[int, str] = {-1: " "}
    for lbl in labels:
        occ = [i for i, val in enumerate(squares) if val == lbl]
        shape_map[lbl] = _piece_shape_char(lbl, occ)
    return shape_map


def make_board(squares: Sequence[int]) -> kb.Board:
    if len(squares) != kb.WIDTH * kb.HEIGHT:
        raise ValueError(f"Expected {kb.WIDTH * kb.HEIGHT} squares, got {len(squares)}")
    labels = sorted(set(x for x in squares if x >= 0))
    if 0 not in labels:
        raise ValueError("Board must contain goal 2x2 block with label 0")
    pieces = [
        kb.Piece(lbl, [i for i, val in enumerate(squares) if val == lbl])
        for lbl in labels
    ]
    return kb.Board(pieces, list(squares))


def board_hash_key(board: kb.Board, shape_map: Dict[int, str]) -> str:
    return "".join(shape_map[s] for s in board._squares)


def mirror_hash_key(board: kb.Board, shape_map: Dict[int, str]) -> str:
    chars = []
    sq = board._squares
    for r in range(kb.HEIGHT):
        base = r * kb.WIDTH
        for c in range(kb.WIDTH - 1, -1, -1):
            chars.append(shape_map[sq[base + c]])
    return "".join(chars)


def canonical_key(board: kb.Board, shape_map: Dict[int, str], use_mirror: bool = True) -> str:
    k = board_hash_key(board, shape_map)
    if not use_mirror:
        return k
    mk = mirror_hash_key(board, shape_map)
    return k if k <= mk else mk


def next_moves(board: kb.Board) -> List[Tuple[str, kb.Board]]:
    """Generate deterministic (action_str, next_board) pairs using upstream Piece helpers."""
    moves: List[Tuple[str, kb.Board]] = []
    label_to_idx = {p.label(): idx for idx, p in enumerate(board._pieces)}
    for piece in board._pieces:
        lbl = piece.label()
        for dr, dc, dchar in OFFSETS:
            if piece._legal_shift(board._squares, (dr, dc)):
                dst = piece._shift((dr, dc))
                new_pieces = list(board._pieces)
                new_squares = list(board._squares)
                new_pieces[label_to_idx[lbl]] = dst
                for sq in piece._occupied_squares:
                    new_squares[sq] = -1
                for sq in dst._occupied_squares:
                    new_squares[sq] = lbl
                moves.append((f"p{lbl}:{dchar}", kb.Board(new_pieces, new_squares)))
    return moves


def goal_manhattan(board: kb.Board) -> int:
    """Manhattan distance of the 2x2 goal block top-left cell to target (3, 1)."""
    g = board._pieces[0]._occupied_squares
    r = min(sq // kb.WIDTH for sq in g)
    c = min(sq % kb.WIDTH for sq in g)
    return abs(3 - r) + abs(1 - c)


def sha256_json(obj: object) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def replay_actions(squares: Sequence[int], actions: Sequence[str]) -> Dict[str, object]:
    """Deterministically replay action list on a fresh upstream Board instance."""
    cur = make_board(squares)
    shape_map = build_shape_map(squares)
    label_to_idx = {p.label(): idx for idx, p in enumerate(cur._pieces)}
    state_trace: List[str] = [board_hash_key(cur, shape_map)]
    for step, act in enumerate(actions):
        try:
            p_part, dchar = act.split(":")
            lbl = int(p_part[1:])
            dr, dc = DIR_TO_OFFSET[dchar]
        except Exception as exc:
            raise ValueError(f"Malformed action '{act}' at step {step}") from exc
        if lbl not in label_to_idx:
            raise ValueError(f"Unknown piece label {lbl} at step {step}")
        piece = cur._pieces[label_to_idx[lbl]]
        if not piece._legal_shift(cur._squares, (dr, dc)):
            raise ValueError(f"Illegal move '{act}' at step {step}")
        dst = piece._shift((dr, dc))
        new_pieces = list(cur._pieces)
        new_squares = list(cur._squares)
        new_pieces[label_to_idx[lbl]] = dst
        for sq in piece._occupied_squares:
            new_squares[sq] = -1
        for sq in dst._occupied_squares:
            new_squares[sq] = lbl
        cur = kb.Board(new_pieces, new_squares)
        state_trace.append(board_hash_key(cur, shape_map))

    is_solved = bool(kb.solved(cur))
    actions_list = list(actions)
    actions_sha = sha256_json(actions_list)
    state_sha = sha256_json({
        "initial_squares": list(squares),
        "final_squares": cur._squares,
        "solved": is_solved,
        "state_trace": state_trace,
    })
    det_sha = sha256_json({
        "game_id": GAME_ID,
        "commit": UPSTREAM_COMMIT,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "solved": is_solved,
        "moves": len(actions_list),
    })
    return {
        "solved": is_solved,
        "final_squares": list(cur._squares),
        "moves": len(actions_list),
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "determinism_hash": det_sha,
    }


def solve_bfs_optimal(
    squares: Sequence[int],
    max_states: int = 200000,
    use_mirror: bool = True,
) -> Dict[str, object]:
    """Exact optimal shortest-single-cell-move BFS solver."""
    t0 = time.perf_counter()
    start = make_board(squares)
    shape_map = build_shape_map(squares)

    if kb.solved(start):
        return {
            "status": "solved",
            "solved": True,
            "actions": [],
            "states_explored": 1,
            "solve_ms": round((time.perf_counter() - t0) * 1000.0, 2),
        }

    q: collections.deque[int] = collections.deque([0])
    boards: List[kb.Board] = [start]
    parents: List[int] = [-1]
    parent_actions: List[Optional[str]] = [None]
    visited = {canonical_key(start, shape_map, use_mirror=use_mirror)}

    while q:
        idx = q.popleft()
        cur = boards[idx]
        for act, nxt in next_moves(cur):
            ck = canonical_key(nxt, shape_map, use_mirror=use_mirror)
            if ck in visited:
                continue
            visited.add(ck)
            nxt_idx = len(boards)
            boards.append(nxt)
            parents.append(idx)
            parent_actions.append(act)
            if kb.solved(nxt):
                path: List[str] = []
                p = nxt_idx
                while p > 0:
                    a = parent_actions[p]
                    assert a is not None
                    path.append(a)
                    p = parents[p]
                path.reverse()
                return {
                    "status": "solved",
                    "solved": True,
                    "actions": path,
                    "states_explored": len(visited),
                    "solve_ms": round((time.perf_counter() - t0) * 1000.0, 2),
                }
            if len(visited) >= max_states:
                return {
                    "status": "budget_exceeded",
                    "solved": False,
                    "actions": [],
                    "states_explored": len(visited),
                    "solve_ms": round((time.perf_counter() - t0) * 1000.0, 2),
                }
            q.append(nxt_idx)

    return {
        "status": "unsolved",
        "solved": False,
        "actions": [],
        "states_explored": len(visited),
        "solve_ms": round((time.perf_counter() - t0) * 1000.0, 2),
    }


def solve_baseline_greedy_dfs(
    squares: Sequence[int],
    max_nodes: int = 20000,
    max_depth: int = 180,
) -> Dict[str, object]:
    """Weaker deterministic baseline: bounded DFS with greedy goal-distance ordering."""
    t0 = time.perf_counter()
    start = make_board(squares)
    shape_map = build_shape_map(squares)

    if kb.solved(start):
        return {
            "status": "solved",
            "solved": True,
            "actions": [],
            "states_explored": 1,
            "solve_ms": round((time.perf_counter() - t0) * 1000.0, 2),
        }

    start_key = board_hash_key(start, shape_map)
    visited = {start_key}
    # Stack entries: (board, depth, path_list)
    stack: List[Tuple[kb.Board, int, List[str]]] = [(start, 0, [])]
    best_path: List[str] = []
    best_h = goal_manhattan(start)
    explored = 0

    while stack:
        cur, depth, path = stack.pop()
        explored += 1
        h_cur = goal_manhattan(cur)
        if h_cur < best_h:
            best_h = h_cur
            best_path = path

        if explored >= max_nodes:
            return {
                "status": "budget_exceeded",
                "solved": False,
                "actions": best_path,
                "states_explored": explored,
                "solve_ms": round((time.perf_counter() - t0) * 1000.0, 2),
            }
        if depth >= max_depth:
            continue

        candidates = []
        for order_idx, (act, nxt) in enumerate(next_moves(cur)):
            k = board_hash_key(nxt, shape_map)
            if k in visited:
                continue
            if kb.solved(nxt):
                return {
                    "status": "solved",
                    "solved": True,
                    "actions": path + [act],
                    "states_explored": explored,
                    "solve_ms": round((time.perf_counter() - t0) * 1000.0, 2),
                }
            # Lower heuristic value should be popped first -> push in reverse order
            h = goal_manhattan(nxt)
            is_goal_move = 0 if act.startswith("p0:") else 1
            candidates.append((h, is_goal_move, order_idx, k, act, nxt))

        # Sort worst-first so best-first sits on top of the LIFO stack
        candidates.sort(key=lambda x: (x[0], x[1], x[2]), reverse=True)
        for _h, _gm, _oi, k, act, nxt in candidates:
            if k not in visited:
                visited.add(k)
                stack.append((nxt, depth + 1, path + [act]))

    return {
        "status": "unsolved",
        "solved": False,
        "actions": best_path,
        "states_explored": explored,
        "solve_ms": round((time.perf_counter() - t0) * 1000.0, 2),
    }
