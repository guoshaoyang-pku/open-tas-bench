"""Deterministic 2048 benchmark environment + baseline & Expectimax agents."""
from __future__ import annotations

import copy
import math
import random
from typing import Any

from harness.runner import BaseEnv

DIRS = ("U", "D", "L", "R")


def _slide_row_left(row: list[int]) -> tuple[list[int], int, bool]:
    nonzero = [x for x in row if x != 0]
    out: list[int] = []
    gain = 0
    i = 0
    while i < len(nonzero):
        if i + 1 < len(nonzero) and nonzero[i] == nonzero[i + 1]:
            merged = nonzero[i] * 2
            out.append(merged)
            gain += merged
            i += 2
        else:
            out.append(nonzero[i])
            i += 1
    out.extend([0] * (4 - len(out)))
    return out, gain, out != row


def _apply_move(board: list[list[int]], action: str) -> tuple[list[list[int]], int, bool]:
    new_b = [r[:] for r in board]
    total_gain = 0
    moved = False

    if action == "L":
        for r in range(4):
            nr, g, m = _slide_row_left(new_b[r])
            new_b[r] = nr
            total_gain += g
            moved = moved or m
    elif action == "R":
        for r in range(4):
            nr, g, m = _slide_row_left(list(reversed(new_b[r])))
            nr.reverse()
            new_b[r] = nr
            total_gain += g
            moved = moved or m
    elif action == "U":
        for c in range(4):
            col = [new_b[r][c] for r in range(4)]
            nc, g, m = _slide_row_left(col)
            for r in range(4):
                new_b[r][c] = nc[r]
            total_gain += g
            moved = moved or m
    elif action == "D":
        for c in range(4):
            col = [new_b[r][c] for r in range(3, -1, -1)]
            nc, g, m = _slide_row_left(col)
            nc.reverse()
            for r in range(4):
                new_b[r][c] = nc[r]
            total_gain += g
            moved = moved or m
    else:
        raise ValueError(f"Invalid 2048 action: {action!r}")

    return new_b, total_gain, moved


def _empty_cells(board: list[list[int]]) -> list[tuple[int, int]]:
    return [(r, c) for r in range(4) for c in range(4) if board[r][c] == 0]


def _legal_actions(board: list[list[int]]) -> list[str]:
    return [a for a in DIRS if _apply_move(board, a)[2]]


class Env2048(BaseEnv):
    game_id = "2048"
    tick_rate_hz = 0.0  # turn-based
    metric_label = "score"
    higher_is_better = True

    def __init__(self) -> None:
        self.board: list[list[int]] = [[0] * 4 for _ in range(4)]
        self.total_score: int = 0
        self.moves: int = 0
        self.done: bool = False
        self.rng = random.Random(0)

    def _spawn(self) -> None:
        empties = _empty_cells(self.board)
        if not empties:
            return
        r, c = self.rng.choice(empties)
        self.board[r][c] = 4 if self.rng.random() < 0.1 else 2

    def reset(self, seed: int = 0, level_id: str = "standard-4x4") -> list[list[int]]:
        self.rng = random.Random(seed)
        self.board = [[0] * 4 for _ in range(4)]
        self.total_score = 0
        self.moves = 0
        self.done = False
        self._spawn()
        self._spawn()
        return [r[:] for r in self.board]

    def step(self, action: str) -> tuple[list[list[int]], float, bool, dict[str, Any]]:
        if self.done:
            return [r[:] for r in self.board], 0.0, True, self._info()
        nb, gain, moved = _apply_move(self.board, action)
        if moved:
            self.board = nb
            self.total_score += gain
            self.moves += 1
            self._spawn()
        if not _legal_actions(self.board):
            self.done = True
        return [r[:] for r in self.board], float(gain), self.done, self._info()

    def _info(self) -> dict[str, Any]:
        return {
            "max_tile": max(max(r) for r in self.board),
            "moves": self.moves,
            "empty_cells": len(_empty_cells(self.board)),
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "board": [r[:] for r in self.board],
            "total_score": self.total_score,
            "moves": self.moves,
            "done": self.done,
            "rng_state": self.rng.getstate(),
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.board = [r[:] for r in snap["board"]]
        self.total_score = snap["total_score"]
        self.moves = snap["moves"]
        self.done = snap["done"]
        self.rng.setstate(copy.deepcopy(snap["rng_state"]))

    def score(self) -> float:
        return float(self.total_score)

    def render_ascii(self) -> str:
        return "\n".join(" ".join(f"{v:4d}" if v else "   ." for v in r) for r in self.board)


# Snake-pattern corner weight matrix (top-left anchored)
_WEIGHTS = (
    (65536, 32768, 16384, 8192),
    (512,   1024,  2048,  4096),
    (256,   128,   64,    32),
    (2,     4,     8,     16),
)


def _eval_board(board: list[list[int]]) -> float:
    empties = 0
    weighted = 0.0
    smooth = 0.0
    for r in range(4):
        for c in range(4):
            v = board[r][c]
            if v == 0:
                empties += 1
            else:
                weighted += v * _WEIGHTS[r][c]
                lv = math.log2(v)
                if c + 1 < 4 and board[r][c + 1]:
                    smooth -= abs(lv - math.log2(board[r][c + 1]))
                if r + 1 < 4 and board[r + 1][c]:
                    smooth -= abs(lv - math.log2(board[r + 1][c]))
    return weighted + empties * 12000.0 + smooth * 300.0


def _expectimax(board: list[list[int]], depth: int, is_chance: bool) -> float:
    if depth == 0:
        return _eval_board(board)
    if not is_chance:
        best = -1e18
        for a in DIRS:
            nb, _, moved = _apply_move(board, a)
            if not moved:
                continue
            val = _expectimax(nb, depth - 1, True)
            if val > best:
                best = val
        return best if best > -1e17 else -1e12
    empties = _empty_cells(board)
    if not empties:
        return _eval_board(board)
    # Sample up to 6 empty cells for fast deterministic lookahead
    if len(empties) > 6:
        empties = empties[:6]
    total = 0.0
    for r, c in empties:
        board[r][c] = 2
        total += 0.9 * _expectimax(board, depth - 1, False)
        board[r][c] = 4
        total += 0.1 * _expectimax(board, depth - 1, False)
        board[r][c] = 0
    return total / len(empties)


def run_random_baseline(level_id: str = "standard-4x4", seed: int = 42, max_moves: int = 600) -> tuple[list[str], dict[str, Any]]:
    env = Env2048()
    env.reset(seed=seed, level_id=level_id)
    prng = random.Random(seed + 1000)
    actions: list[str] = []
    for _ in range(max_moves):
        legal = _legal_actions(env.board)
        if not legal:
            break
        a = prng.choice(legal)
        actions.append(a)
        _, _, done, _ = env.step(a)
        if done:
            break
    return actions, {"policy": "uniform_random"}


def run_expectimax_agent(level_id: str = "standard-4x4", seed: int = 42, max_moves: int = 1200) -> tuple[list[str], dict[str, Any]]:
    env = Env2048()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []
    for _ in range(max_moves):
        legal = _legal_actions(env.board)
        if not legal:
            break
        best_a = legal[0]
        best_v = -1e18
        for a in legal:
            nb, gain, _ = _apply_move(env.board, a)
            val = _expectimax(nb, depth=2, is_chance=True) + gain * 100.0
            if val > best_v:
                best_v = val
                best_a = a
        actions.append(best_a)
        _, _, done, _ = env.step(best_a)
        if done:
            break
    return actions, {"policy": "expectimax_corner_d2"}
