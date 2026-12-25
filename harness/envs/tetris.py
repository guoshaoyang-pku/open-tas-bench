#!/usr/bin/env python3
"""Deterministic pure-Python Tetris (7-bag falling-block) environment & agents.

Features:
- 10x20 standard board with the 7 standard tetrominoes (I, O, T, S, Z, J, L).
- Seeded 7-bag randomizer (JSON-serializable bag counter, no opaque RNG blob).
- SRS-like rotation states (0, 1, 2, 3) with standard JLSTZ & I wall-kick tables.
- Hard drop, soft drop, line-clear scoring, and 40-line sprint objective.
- Deterministic reset(seed), step(action), snapshot(), restore(), score(), state_hash().
- Two built-in agents: baseline_agent and heuristic_pd_agent (Pierre Dellacherie).
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import random
import subprocess
import sys
from pathlib import Path
from typing import Any

try:
    from harness.runner import BaseEnv
except Exception:
    class BaseEnv:  # type: ignore[no-redef]
        game_id: str
        tick_rate_hz: float
        metric_label: str
        higher_is_better: bool = True

        def state_hash(self) -> str:
            payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
            return "sha256:" + hashlib.sha256(payload).hexdigest()


BOARD_W = 10
BOARD_H = 20
PIECES = ("I", "O", "T", "S", "Z", "J", "L")
PIECE_ID = {p: i + 1 for i, p in enumerate(PIECES)}

# Standard SRS rotation shapes as (x, y) offsets inside local bounding box.
SHAPES: dict[str, tuple[tuple[tuple[int, int], ...], ...]] = {
    "I": (
        ((0, 1), (1, 1), (2, 1), (3, 1)),
        ((2, 0), (2, 1), (2, 2), (2, 3)),
        ((0, 2), (1, 2), (2, 2), (3, 2)),
        ((1, 0), (1, 1), (1, 2), (1, 3)),
    ),
    "O": (
        ((1, 0), (2, 0), (1, 1), (2, 1)),
        ((1, 0), (2, 0), (1, 1), (2, 1)),
        ((1, 0), (2, 0), (1, 1), (2, 1)),
        ((1, 0), (2, 0), (1, 1), (2, 1)),
    ),
    "T": (
        ((1, 0), (0, 1), (1, 1), (2, 1)),
        ((1, 0), (1, 1), (2, 1), (1, 2)),
        ((0, 1), (1, 1), (2, 1), (1, 2)),
        ((1, 0), (0, 1), (1, 1), (1, 2)),
    ),
    "S": (
        ((1, 0), (2, 0), (0, 1), (1, 1)),
        ((1, 0), (1, 1), (2, 1), (2, 2)),
        ((1, 1), (2, 1), (0, 2), (1, 2)),
        ((0, 0), (0, 1), (1, 1), (1, 2)),
    ),
    "Z": (
        ((0, 0), (1, 0), (1, 1), (2, 1)),
        ((2, 0), (1, 1), (2, 1), (1, 2)),
        ((0, 1), (1, 1), (1, 2), (2, 2)),
        ((1, 0), (0, 1), (1, 1), (0, 2)),
    ),
    "J": (
        ((0, 0), (0, 1), (1, 1), (2, 1)),
        ((1, 0), (2, 0), (1, 1), (1, 2)),
        ((0, 1), (1, 1), (2, 1), (2, 2)),
        ((1, 0), (1, 1), (0, 2), (1, 2)),
    ),
    "L": (
        ((2, 0), (0, 1), (1, 1), (2, 1)),
        ((1, 0), (1, 1), (1, 2), (2, 2)),
        ((0, 1), (1, 1), (2, 1), (0, 2)),
        ((0, 0), (1, 0), (1, 1), (1, 2)),
    ),
}

# SRS wall kick tests (dx, dy) in screen coordinates (+y is downward).
KICKS_JLSTZ: dict[tuple[int, int], tuple[tuple[int, int], ...]] = {
    (0, 1): ((0, 0), (-1, 0), (-1, -1), (0, 2), (-1, 2)),
    (1, 0): ((0, 0), (1, 0), (1, 1), (0, -2), (1, -2)),
    (1, 2): ((0, 0), (1, 0), (1, 1), (0, -2), (1, -2)),
    (2, 1): ((0, 0), (-1, 0), (-1, -1), (0, 2), (-1, 2)),
    (2, 3): ((0, 0), (1, 0), (1, -1), (0, 2), (1, 2)),
    (3, 2): ((0, 0), (-1, 0), (-1, 1), (0, -2), (-1, -2)),
    (3, 0): ((0, 0), (-1, 0), (-1, 1), (0, -2), (-1, -2)),
    (0, 3): ((0, 0), (1, 0), (1, -1), (0, 2), (1, 2)),
}

KICKS_I: dict[tuple[int, int], tuple[tuple[int, int], ...]] = {
    (0, 1): ((0, 0), (-2, 0), (1, 0), (-2, 1), (1, -2)),
    (1, 0): ((0, 0), (2, 0), (-1, 0), (2, -1), (-1, 2)),
    (1, 2): ((0, 0), (-1, 0), (2, 0), (-1, -2), (2, 1)),
    (2, 1): ((0, 0), (1, 0), (-2, 0), (1, 2), (-2, -1)),
    (2, 3): ((0, 0), (2, 0), (-1, 0), (2, -1), (-1, 2)),
    (3, 2): ((0, 0), (-2, 0), (1, 0), (-2, 1), (1, -2)),
    (3, 0): ((0, 0), (1, 0), (-2, 0), (1, 2), (-2, -1)),
    (0, 3): ((0, 0), (-1, 0), (2, 0), (-1, -2), (2, 1)),
}

LINE_CLEAR_POINTS = {0: 0, 1: 100, 2: 300, 3: 500, 4: 800}
VALID_ACTIONS = ("left", "right", "soft_drop", "hard_drop", "rot_cw", "rot_ccw", "noop")


def _bag_for(seed: int, bag_index: int) -> list[str]:
    mixed = (seed * 6364136223846793005 + bag_index * 1442695040888963407) & 0xFFFFFFFFFFFFFFFF
    rng = random.Random(mixed)
    bag = list(PIECES)
    rng.shuffle(bag)
    return bag


class TetrisEnv(BaseEnv):
    """Deterministic 10x20 7-bag Tetris environment."""

    game_id: str = "tetris"
    tick_rate_hz: float = 60.0
    metric_label: str = "score"
    higher_is_better: bool = True

    def __init__(self, width: int = BOARD_W, height: int = BOARD_H) -> None:
        self.width = width
        self.height = height
        self.board: list[list[int]] = []
        self.rng_seed: int = 0
        self.level_id: str = "sprint-40"
        self.target_lines: int | None = 40
        self.bag_counter: int = 0
        self.queue: list[str] = []
        self.active_piece: str = "T"
        self.active_rot: int = 0
        self.active_x: int = 3
        self.active_y: int = 0
        self.total_score: int = 0
        self.lines_cleared: int = 0
        self.pieces_placed: int = 0
        self.tetrises: int = 0
        self.step_count: int = 0
        self.done: bool = False
        self.top_out: bool = False
        self.cleared_40: bool = False
        self.reset(seed=0, level_id="sprint-40")

    def reset(self, seed: int = 0, level_id: str = "sprint-40") -> dict[str, Any]:
        self.rng_seed = int(seed)
        self.level_id = str(level_id)
        self.target_lines = 40 if self.level_id == "sprint-40" else None
        self.board = [[0 for _ in range(self.width)] for _ in range(self.height)]
        self.bag_counter = 0
        self.queue = []
        self.total_score = 0
        self.lines_cleared = 0
        self.pieces_placed = 0
        self.tetrises = 0
        self.step_count = 0
        self.done = False
        self.top_out = False
        self.cleared_40 = False
        self._refill_queue()
        self._spawn_next()
        return self._obs()

    def _refill_queue(self) -> None:
        while len(self.queue) < 7:
            self.queue.extend(_bag_for(self.rng_seed, self.bag_counter))
            self.bag_counter += 1

    def _spawn_next(self) -> None:
        self._refill_queue()
        self.active_piece = self.queue.pop(0)
        self.active_rot = 0
        self.active_x = 3
        self.active_y = 0
        if not self._is_valid(self.active_piece, self.active_rot, self.active_x, self.active_y):
            self.done = True
            self.top_out = True

    def _cells(self, piece: str, rot: int, x: int, y: int) -> list[tuple[int, int]]:
        return [(x + dx, y + dy) for dx, dy in SHAPES[piece][rot % 4]]

    def _is_valid(self, piece: str, rot: int, x: int, y: int) -> bool:
        for cx, cy in self._cells(piece, rot, x, y):
            if cx < 0 or cx >= self.width or cy >= self.height:
                return False
            if cy >= 0 and self.board[cy][cx] != 0:
                return False
        return True

    def _try_rotate(self, delta: int) -> bool:
        if self.active_piece == "O":
            return True
        old_rot = self.active_rot
        new_rot = (old_rot + delta) % 4
        kicks = KICKS_I if self.active_piece == "I" else KICKS_JLSTZ
        for dx, dy in kicks.get((old_rot, new_rot), ((0, 0),)):
            nx, ny = self.active_x + dx, self.active_y + dy
            if self._is_valid(self.active_piece, new_rot, nx, ny):
                self.active_rot = new_rot
                self.active_x = nx
                self.active_y = ny
                return True
        return False

    def _lock_active(self) -> tuple[int, int]:
        pid = PIECE_ID[self.active_piece]
        piece_rows: list[int] = []
        for cx, cy in self._cells(self.active_piece, self.active_rot, self.active_x, self.active_y):
            if 0 <= cy < self.height and 0 <= cx < self.width:
                self.board[cy][cx] = pid
                piece_rows.append(cy)
            elif cy < 0:
                self.top_out = True
                self.done = True

        full_rows = [r for r in range(self.height) if all(v != 0 for v in self.board[r])]
        cleared = len(full_rows)
        eroded_cells = sum(1 for r in piece_rows if r in full_rows)

        if cleared > 0:
            new_board = [[0 for _ in range(self.width)] for _ in range(cleared)]
            new_board.extend(row for idx, row in enumerate(self.board) if idx not in full_rows)
            self.board = new_board

        level = 1 + (self.lines_cleared // 10)
        line_pts = LINE_CLEAR_POINTS.get(cleared, 800) * level
        self.total_score += line_pts
        self.lines_cleared += cleared
        self.pieces_placed += 1
        if cleared == 4:
            self.tetrises += 1

        if self.target_lines is not None and self.lines_cleared >= self.target_lines:
            self.cleared_40 = True
            self.done = True
        elif not self.done:
            self._spawn_next()

        return cleared, eroded_cells

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self._obs(), 0.0, True, self._info(cleared=0, locked=False)

        act = str(action).lower()
        if act not in VALID_ACTIONS:
            raise ValueError(f"Invalid Tetris action '{action}'. Expected one of {VALID_ACTIONS}.")

        prev_score = self.total_score
        cleared = 0
        locked = False
        self.step_count += 1

        if act == "left":
            if self._is_valid(self.active_piece, self.active_rot, self.active_x - 1, self.active_y):
                self.active_x -= 1
        elif act == "right":
            if self._is_valid(self.active_piece, self.active_rot, self.active_x + 1, self.active_y):
                self.active_x += 1
        elif act == "rot_cw":
            self._try_rotate(1)
        elif act == "rot_ccw":
            self._try_rotate(-1)
        elif act == "soft_drop":
            if self._is_valid(self.active_piece, self.active_rot, self.active_x, self.active_y + 1):
                self.active_y += 1
                self.total_score += 1
            else:
                cleared, _ = self._lock_active()
                locked = True
        elif act == "hard_drop":
            drop_dist = 0
            while self._is_valid(self.active_piece, self.active_rot, self.active_x, self.active_y + 1):
                self.active_y += 1
                drop_dist += 1
            self.total_score += 2 * drop_dist
            cleared, _ = self._lock_active()
            locked = True
        elif act == "noop":
            pass

        reward = float(self.total_score - prev_score)
        return self._obs(), reward, self.done, self._info(cleared=cleared, locked=locked)

    def _board_metrics(self) -> dict[str, int]:
        heights = [0] * self.width
        holes = 0
        for x in range(self.width):
            seen_block = False
            for y in range(self.height):
                if self.board[y][x] != 0:
                    if not seen_block:
                        heights[x] = self.height - y
                        seen_block = True
                elif seen_block:
                    holes += 1
        bumpiness = sum(abs(heights[i] - heights[i + 1]) for i in range(self.width - 1))
        return {
            "aggregate_height": sum(heights),
            "max_height": max(heights) if heights else 0,
            "holes": holes,
            "bumpiness": bumpiness,
        }

    def _info(self, cleared: int = 0, locked: bool = False) -> dict[str, Any]:
        bm = self._board_metrics()
        return {
            "lines_cleared": self.lines_cleared,
            "pieces_placed": self.pieces_placed,
            "tetrises": self.tetrises,
            "cleared_40": self.cleared_40,
            "top_out": self.top_out,
            "last_cleared": cleared,
            "last_locked": locked,
            "level": 1 + (self.lines_cleared // 10),
            **bm,
        }

    def _obs(self) -> dict[str, Any]:
        return {
            "board": [row[:] for row in self.board],
            "active_piece": self.active_piece,
            "active_rot": self.active_rot,
            "active_x": self.active_x,
            "active_y": self.active_y,
            "next_queue": list(self.queue[:5]),
            "lines_cleared": self.lines_cleared,
            "score": self.total_score,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "width": self.width,
            "height": self.height,
            "board": [row[:] for row in self.board],
            "rng_seed": self.rng_seed,
            "level_id": self.level_id,
            "target_lines": self.target_lines,
            "bag_counter": self.bag_counter,
            "queue": list(self.queue),
            "active_piece": self.active_piece,
            "active_rot": self.active_rot,
            "active_x": self.active_x,
            "active_y": self.active_y,
            "total_score": self.total_score,
            "lines_cleared": self.lines_cleared,
            "pieces_placed": self.pieces_placed,
            "tetrises": self.tetrises,
            "step_count": self.step_count,
            "done": self.done,
            "top_out": self.top_out,
            "cleared_40": self.cleared_40,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.width = int(snap["width"])
        self.height = int(snap["height"])
        self.board = [list(row) for row in snap["board"]]
        self.rng_seed = int(snap["rng_seed"])
        self.level_id = str(snap["level_id"])
        self.target_lines = None if snap["target_lines"] is None else int(snap["target_lines"])
        self.bag_counter = int(snap["bag_counter"])
        self.queue = list(snap["queue"])
        self.active_piece = str(snap["active_piece"])
        self.active_rot = int(snap["active_rot"])
        self.active_x = int(snap["active_x"])
        self.active_y = int(snap["active_y"])
        self.total_score = int(snap["total_score"])
        self.lines_cleared = int(snap["lines_cleared"])
        self.pieces_placed = int(snap["pieces_placed"])
        self.tetrises = int(snap["tetrises"])
        self.step_count = int(snap["step_count"])
        self.done = bool(snap["done"])
        self.top_out = bool(snap["top_out"])
        self.cleared_40 = bool(snap["cleared_40"])

    def score(self) -> float:
        return float(self.total_score)

    def state_hash(self) -> str:
        payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
        return "sha256:" + hashlib.sha256(payload).hexdigest()

    def render_ascii(self) -> str:
        active = set(self._cells(self.active_piece, self.active_rot, self.active_x, self.active_y))
        lines = [f"+{'-' * self.width}+"]
        for y in range(self.height):
            row_chars = []
            for x in range(self.width):
                if (x, y) in active and not self.done:
                    row_chars.append("@")
                elif self.board[y][x] != 0:
                    row_chars.append("#")
                else:
                    row_chars.append(".")
            lines.append("|" + "".join(row_chars) + "|")
        lines.append(f"+{'-' * self.width}+")
        lines.append(f"Score={self.total_score} Lines={self.lines_cleared} Pieces={self.pieces_placed} Next={self.queue[:4]}")
        return "\n".join(lines)


def _enumerate_placements(env: TetrisEnv) -> list[tuple[list[str], int, int, int, int]]:
    """Enumerate all valid (actions, rot, x, y, landed_piece_y) reachable via rot + shift + hard_drop."""
    placements: list[tuple[list[str], int, int, int, int]] = []
    seen_landing: set[tuple[int, int, int]] = set()
    piece = env.active_piece
    num_rots = 1 if piece == "O" else (2 if piece in ("I", "S", "Z") else 4)
    base_snap = env.snapshot()

    for target_rot in range(num_rots):
        env.restore(base_snap)
        rot_actions: list[str] = []
        if target_rot == 1:
            rot_actions = ["rot_cw"]
        elif target_rot == 2:
            rot_actions = ["rot_cw", "rot_cw"]
        elif target_rot == 3:
            rot_actions = ["rot_ccw"]
        for a in rot_actions:
            env.step(a)
        if env.active_rot != target_rot:
            continue
        post_rot_snap = env.snapshot()
        post_rot_x = env.active_x

        # Sweep leftmost and rightmost reachable x from the rotated state
        min_x = post_rot_x
        while env._is_valid(piece, env.active_rot, min_x - 1, env.active_y):
            min_x -= 1
        max_x = post_rot_x
        while env._is_valid(piece, env.active_rot, max_x + 1, env.active_y):
            max_x += 1

        for tx in range(min_x, max_x + 1):
            env.restore(post_rot_snap)
            shift_actions: list[str] = []
            if tx < post_rot_x:
                shift_actions = ["left"] * (post_rot_x - tx)
            elif tx > post_rot_x:
                shift_actions = ["right"] * (tx - post_rot_x)
            for a in shift_actions:
                env.step(a)
            if env.active_x != tx:
                continue
            ly = env.active_y
            while env._is_valid(piece, env.active_rot, env.active_x, ly + 1):
                ly += 1
            key = (env.active_rot, env.active_x, ly)
            if key in seen_landing:
                continue
            seen_landing.add(key)
            placements.append((rot_actions + shift_actions + ["hard_drop"], env.active_rot, env.active_x, env.active_y, ly))

    env.restore(base_snap)
    return placements


def _pd_score_placement(
    board: list[list[int]],
    width: int,
    height: int,
    piece: str,
    rot: int,
    x: int,
    ly: int,
) -> float:
    """Evaluate a locked placement using Pierre Dellacherie + classic height/bumpiness features."""
    sim = [row[:] for row in board]
    cells = [(x + dx, ly + dy) for dx, dy in SHAPES[piece][rot % 4]]
    ys = [cy for _, cy in cells]
    for cx, cy in cells:
        if cy < 0 or cx < 0 or cx >= width or cy >= height:
            return -1e9
        sim[cy][cx] = 1

    # Landing height from bottom (average of min/max cell height of placed piece)
    top_y = min(ys)
    bot_y = max(ys)
    landing_height = height - 0.5 * (top_y + bot_y)

    full_rows = [r for r in range(height) if all(v != 0 for v in sim[r])]
    cleared = len(full_rows)
    eroded_piece_cells = cleared * sum(1 for cy in ys if cy in full_rows)

    if cleared > 0:
        new_sim = [[0] * width for _ in range(cleared)]
        new_sim.extend(row for idx, row in enumerate(sim) if idx not in full_rows)
        sim = new_sim

    # Row transitions (walls count as filled)
    row_transitions = 0
    for r in range(height):
        prev = 1
        for c in range(width):
            cur = 1 if sim[r][c] != 0 else 0
            if cur != prev:
                row_transitions += 1
            prev = cur
        if prev == 0:
            row_transitions += 1

    # Column transitions (floor counts as filled, above board empty)
    col_transitions = 0
    holes = 0
    heights = [0] * width
    for c in range(width):
        prev = 0
        seen = False
        for r in range(height):
            cur = 1 if sim[r][c] != 0 else 0
            if cur != prev:
                col_transitions += 1
            prev = cur
            if cur == 1 and not seen:
                heights[c] = height - r
                seen = True
            elif cur == 0 and seen:
                holes += 1
        if prev == 0:
            col_transitions += 1

    # Well sums
    well_sums = 0
    for c in range(width):
        for r in range(height):
            if sim[r][c] == 0:
                left_filled = (c == 0) or (sim[r][c - 1] != 0)
                right_filled = (c == width - 1) or (sim[r][c + 1] != 0)
                if left_filled and right_filled:
                    depth = 0
                    rr = r
                    while rr < height and sim[rr][c] == 0:
                        depth += 1
                        rr += 1
                    well_sums += depth

    bumpiness = sum(abs(heights[i] - heights[i + 1]) for i in range(width - 1))
    aggregate_height = sum(heights)

    # Pierre Dellacherie weights (with small tie-break on aggregate_height & bumpiness)
    return (
        -4.500158825082766 * landing_height
        + 3.4181268101392694 * eroded_piece_cells
        - 3.2178882868487753 * row_transitions
        - 9.348695305445199 * col_transitions
        - 7.899265427351652 * holes
        - 3.3855972247263626 * well_sums
        - 0.15 * aggregate_height
        - 0.10 * bumpiness
    )


def baseline_agent(
    level_id: str = "sprint-40",
    seed: int = 42,
    max_pieces: int = 250,
) -> tuple[list[str], dict[str, Any]]:
    """Simple valid-placement random baseline agent."""
    env = TetrisEnv()
    env.reset(seed=seed, level_id=level_id)
    policy_rng = random.Random(seed + 10007)
    actions: list[str] = []

    while not env.done and env.pieces_placed < max_pieces:
        placements = _enumerate_placements(env)
        if not placements:
            actions.append("hard_drop")
            env.step("hard_drop")
            break
        chosen_actions, _, _, _, _ = policy_rng.choice(placements)
        for act in chosen_actions:
            if env.done:
                break
            actions.append(act)
            env.step(act)

    extra = {
        "agent": "baseline_agent",
        "max_pieces": max_pieces,
        "policy": "uniform random over valid reachable (rot, x) hard-drop placements",
    }
    return actions, extra


def heuristic_pd_agent(
    level_id: str = "sprint-40",
    seed: int = 42,
    max_pieces: int = 250,
) -> tuple[list[str], dict[str, Any]]:
    """Pierre Dellacherie weighted placement-search agent."""
    env = TetrisEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []

    while not env.done and env.pieces_placed < max_pieces:
        placements = _enumerate_placements(env)
        if not placements:
            actions.append("hard_drop")
            env.step("hard_drop")
            break
        best_score = -1e18
        best_actions: list[str] = placements[0][0]
        for cand_actions, rot, x, _, ly in placements:
            val = _pd_score_placement(env.board, env.width, env.height, env.active_piece, rot, x, ly)
            if val > best_score:
                best_score = val
                best_actions = cand_actions
        for act in best_actions:
            if env.done:
                break
            actions.append(act)
            env.step(act)

    extra = {
        "agent": "heuristic_pd_agent",
        "max_pieces": max_pieces,
        "policy": "Pierre Dellacherie (landing_height, eroded_cells, row/col transitions, holes, well_sums, height, bumpiness)",
    }
    return actions, extra


def replay_once(level_id: str, seed: int, actions: list[str]) -> dict[str, Any]:
    env = TetrisEnv()
    env.reset(seed=seed, level_id=level_id)
    done = False
    steps = 0
    last_info: dict[str, Any] = {}
    for act in actions:
        if done:
            break
        _, _, done, last_info = env.step(act)
        steps += 1
    return {
        "final_score": env.score(),
        "frames_or_moves": steps,
        "determinism_hash": env.state_hash(),
        "done": done,
        "info": last_info,
    }


def _get_commit_sha(root: Path) -> str:
    try:
        res = subprocess.run(
            ["git", "rev-parse", "HEAD"],
            cwd=root,
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip()
    except Exception:
        pass
    return "0000000000000000000000000000000000000000"


def run_and_verify(seed: int = 42, level_id: str = "sprint-40", max_pieces: int = 250) -> int:
    root = Path(__file__).resolve().parent.parent.parent
    runs_dir = root / "submissions" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    commit_sha = _get_commit_sha(root)
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    agents = [
        ("baseline_agent", "baseline", baseline_agent, "Uniform random valid reachable hard-drop placement baseline."),
        ("heuristic_pd_agent", "solver", heuristic_pd_agent, "Pierre Dellacherie weighted placement search targeting 40-line sprint."),
    ]

    for agent_id, tier, fn, notes in agents:
        actions, extra = fn(level_id=level_id, seed=seed, max_pieces=max_pieces)
        r1 = replay_once(level_id, seed, actions)
        r2 = replay_once(level_id, seed, actions)

        assert r1["determinism_hash"] == r2["determinism_hash"], (
            f"Non-deterministic hash for {agent_id}: {r1['determinism_hash']} != {r2['determinism_hash']}"
        )
        assert r1["final_score"] == r2["final_score"], (
            f"Non-deterministic score for {agent_id}: {r1['final_score']} != {r2['final_score']}"
        )
        assert r1["info"].get("lines_cleared") == r2["info"].get("lines_cleared"), (
            f"Non-deterministic lines for {agent_id}"
        )

        # Also verify snapshot()/restore() roundtrip on fresh replay mid-state
        env_snap = TetrisEnv()
        env_snap.reset(seed=seed, level_id=level_id)
        mid = len(actions) // 2
        for a in actions[:mid]:
            if env_snap.done:
                break
            env_snap.step(a)
        snap = env_snap.snapshot()
        h_before = env_snap.state_hash()
        for a in actions[mid:]:
            if env_snap.done:
                break
            env_snap.step(a)
        env_snap.restore(snap)
        assert env_snap.state_hash() == h_before, f"snapshot/restore hash mismatch for {agent_id}"
        for a in actions[mid:]:
            if env_snap.done:
                break
            env_snap.step(a)
        assert env_snap.state_hash() == r1["determinism_hash"], f"post-restore replay hash mismatch for {agent_id}"

        replay = {
            "schema_version": "1.0",
            "game_id": TetrisEnv.game_id,
            "commit_sha": commit_sha,
            "level_id": level_id,
            "rng_seed": seed,
            "tick_rate_hz": TetrisEnv.tick_rate_hz,
            "actions": actions,
            "final_score": r1["final_score"],
            "frames_or_moves": r1["frames_or_moves"],
            "metric_label": TetrisEnv.metric_label,
            "higher_is_better": TetrisEnv.higher_is_better,
            "determinism_hash": r1["determinism_hash"],
            "agent_id": agent_id,
            "agent_tier": tier,
            "verified_at": now_iso,
            "verified_double_run": True,
            "notes": notes,
            "extra": {**r1.get("info", {}), **(extra or {}), "snapshot_restore_verified": True},
        }

        out_path = runs_dir / f"tetris_{agent_id}_seed{seed}.json"
        out_path.write_text(json.dumps(replay, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        info = r1["info"]
        print(
            f"[VERIFIED] {out_path.relative_to(root)} | "
            f"score={r1['final_score']} lines={info.get('lines_cleared')} "
            f"pieces={info.get('pieces_placed')} actions={r1['frames_or_moves']} "
            f"cleared_40={info.get('cleared_40')} top_out={info.get('top_out')} "
            f"tetrises={info.get('tetrises')} max_h={info.get('max_height')} "
            f"holes={info.get('holes')} hash={r1['determinism_hash']}"
        )

    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Deterministic Tetris env runner & double-run verifier.")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--level-id", type=str, default="sprint-40")
    parser.add_argument("--max-pieces", type=int, default=250)
    args = parser.parse_args()
    return run_and_verify(seed=args.seed, level_id=args.level_id, max_pieces=args.max_pieces)


if __name__ == "__main__":
    raise SystemExit(main())
