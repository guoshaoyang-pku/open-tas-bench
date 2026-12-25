#!/usr/bin/env python3
"""Deterministic 60 Hz Frogger Micro (lane-crossing timing puzzle, min frames to goal)."""
from __future__ import annotations

import hashlib
import json
from collections import deque
from typing import Any

try:
    from harness.runner import BaseEnv
except Exception:
    class BaseEnv:  # type: ignore[no-redef]
        game_id: str
        tick_rate_hz: float
        metric_label: str
        higher_is_better: bool = False

        def state_hash(self) -> str:
            payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
            return "sha256:" + hashlib.sha256(payload).hexdigest()


COLS = 13
TILE = 16
ARENA_W = COLS * TILE  # 208
ROWS = 9  # row 0 = goal bank, 1..3 = river, 4 = median, 5..7 = road, 8 = start
START_ROW = 8
START_X = (COLS // 2) * TILE  # 96
MOVE_COOLDOWN = 6
GOAL_BAYS = (32, 96, 160)
GOAL_TOL = 10
VALID_ACTIONS = ("up", "down", "left", "right", "noop")

# Lane definitions: (speed_px_per_step, step_every_n_ticks, width, spacing, phase_offset)
# Positive speed = right, negative = left.
ROAD_LANES: dict[int, tuple[int, int, int, int, int]] = {
    7: (-2, 2, 22, 68, 12),
    6: (3, 2, 28, 84, 30),
    5: (-2, 1, 20, 74, 8),
}
RIVER_LANES: dict[int, tuple[int, int, int, int, int]] = {
    3: (1, 2, 42, 82, 0),
    2: (-1, 1, 36, 86, 20),
    1: (1, 2, 40, 78, 10),
}


def _lane_seed_shift(seed: int, row: int) -> int:
    return ((seed * 31 + row * 17) & 0xFFFF) % 64


def _lane_dx_at_tick(cfg: tuple[int, int, int, int, int], tick: int) -> int:
    speed, step_every, _, _, _ = cfg
    if tick > 0 and tick % step_every == 0:
        return speed
    return 0


def _lane_segments(cfg: tuple[int, int, int, int, int], tick: int, shift: int) -> list[tuple[int, int]]:
    speed, step_every, width, spacing, phase = cfg
    steps = tick // step_every
    offset = (phase + shift + steps * speed) % ARENA_W
    segs: list[tuple[int, int]] = []
    pos = offset
    # Cover wrapped positions cleanly across [0, ARENA_W)
    for k in range(-1, (ARENA_W // spacing) + 3):
        x0 = (pos + k * spacing) % (ARENA_W + spacing) - spacing
        x1 = x0 + width
        if x1 >= 0 and x0 < ARENA_W:
            segs.append((x0, x1))
    return segs


def _lane_hit(cfg: tuple[int, int, int, int, int], tick: int, shift: int, px: int, half_w: int) -> bool:
    left = px - half_w
    right = px + half_w
    speed, step_every, width, spacing, phase = cfg
    steps = tick // step_every
    base = (phase + shift + steps * speed) % spacing
    # Check modulo spacing using unwrapped coordinates
    x = base - spacing
    while x < ARENA_W + spacing:
        if right >= x and left <= x + width:
            return True
        x += spacing
    return False


class FroggerMicroEnv(BaseEnv):
    """Deterministic 60 Hz Frogger micro (min frames to reach a goal lily pad)."""

    game_id: str = "frogger_micro"
    tick_rate_hz: float = 60.0
    metric_label: str = "clear_frames"
    higher_is_better: bool = False

    def __init__(self, max_ticks: int = 1200) -> None:
        self.max_ticks = max_ticks
        self.rng_seed: int = 0
        self.level_id: str = "highway-river-13x9"
        self.player_x: int = START_X
        self.player_row: int = START_ROW
        self.cooldown: int = 0
        self.ticks: int = 0
        self.max_progress: int = 0
        self.alive: bool = True
        self.reached_goal: bool = False
        self.death_reason: str = ""
        self.done: bool = False
        self.reset(seed=0, level_id="highway-river-13x9")

    def reset(self, seed: int = 0, level_id: str = "highway-river-13x9") -> dict[str, Any]:
        self.rng_seed = int(seed)
        self.level_id = str(level_id)
        self.player_x = START_X
        self.player_row = START_ROW
        self.cooldown = 0
        self.ticks = 0
        self.max_progress = 0
        self.alive = True
        self.reached_goal = False
        self.death_reason = ""
        self.done = False
        return self._obs()

    def _check_hazards(self) -> tuple[bool, str]:
        if self.player_x < 0 or self.player_x > ARENA_W - TILE:
            return False, "out_of_bounds"
        if self.player_row in ROAD_LANES:
            cfg = ROAD_LANES[self.player_row]
            shift = _lane_seed_shift(self.rng_seed, self.player_row)
            if _lane_hit(cfg, self.ticks, shift, self.player_x + TILE // 2, 5):
                return False, "hit_car"
        elif self.player_row in RIVER_LANES:
            cfg = RIVER_LANES[self.player_row]
            shift = _lane_seed_shift(self.rng_seed, self.player_row)
            if not _lane_hit(cfg, self.ticks, shift, self.player_x + TILE // 2, 2):
                return False, "drowned"
        elif self.player_row == 0:
            center = self.player_x + TILE // 2
            if not any(abs(center - gx) <= GOAL_TOL for gx in GOAL_BAYS):
                return False, "missed_goal_bay"
        return True, ""

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self._obs(), 0.0, True, self._info()
        act = str(action).lower()
        if act not in VALID_ACTIONS:
            raise ValueError(f"Invalid action '{action}'. Expected one of {VALID_ACTIONS}.")

        self.ticks += 1
        prev_row = self.player_row

        if self.cooldown > 0:
            self.cooldown -= 1

        if act != "noop" and self.cooldown == 0:
            if act == "up" and self.player_row > 0:
                self.player_row -= 1
                self.cooldown = MOVE_COOLDOWN
            elif act == "down" and self.player_row < START_ROW:
                self.player_row += 1
                self.cooldown = MOVE_COOLDOWN
            elif act == "left":
                self.player_x = max(0, self.player_x - TILE)
                self.cooldown = MOVE_COOLDOWN
            elif act == "right":
                self.player_x = min(ARENA_W - TILE, self.player_x + TILE)
                self.cooldown = MOVE_COOLDOWN

        # River log carry
        if self.player_row in RIVER_LANES:
            cfg = RIVER_LANES[self.player_row]
            dx = _lane_dx_at_tick(cfg, self.ticks)
            self.player_x += dx

        ok, reason = self._check_hazards()
        if not ok:
            self.alive = False
            self.death_reason = reason
            self.done = True
        elif self.player_row == 0:
            self.reached_goal = True
            self.done = True

        progress = START_ROW - self.player_row
        if self.alive and progress > self.max_progress:
            self.max_progress = progress

        if self.ticks >= self.max_ticks:
            self.done = True

        reward = float(prev_row - self.player_row) if self.alive else -10.0
        if self.reached_goal:
            reward += 50.0
        return self._obs(), reward, self.done, self._info()

    def score(self) -> float:
        return float(self.ticks) if self.reached_goal else float(self.max_ticks)

    def _obs(self) -> dict[str, Any]:
        return {
            "ticks": self.ticks,
            "player_x": self.player_x,
            "player_row": self.player_row,
            "cooldown": self.cooldown,
            "alive": self.alive,
            "reached_goal": self.reached_goal,
            "max_progress": self.max_progress,
        }

    def _info(self) -> dict[str, Any]:
        return {
            "ticks": self.ticks,
            "clear_frames": self.ticks if self.reached_goal else None,
            "reached_goal": self.reached_goal,
            "alive": self.alive,
            "death_reason": self.death_reason,
            "max_progress": self.max_progress,
            "final_row": self.player_row,
            "final_x": self.player_x,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "rng_seed": self.rng_seed,
            "level_id": self.level_id,
            "player_x": self.player_x,
            "player_row": self.player_row,
            "cooldown": self.cooldown,
            "ticks": self.ticks,
            "max_progress": self.max_progress,
            "alive": self.alive,
            "reached_goal": self.reached_goal,
            "death_reason": self.death_reason,
            "done": self.done,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.rng_seed = int(snap["rng_seed"])
        self.level_id = str(snap["level_id"])
        self.player_x = int(snap["player_x"])
        self.player_row = int(snap["player_row"])
        self.cooldown = int(snap["cooldown"])
        self.ticks = int(snap["ticks"])
        self.max_progress = int(snap["max_progress"])
        self.alive = bool(snap["alive"])
        self.reached_goal = bool(snap["reached_goal"])
        self.death_reason = str(snap["death_reason"])
        self.done = bool(snap["done"])


def rush_up_baseline(level_id: str = "highway-river-13x9", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    """Blindly presses up whenever move cooldown expires (no timing lookahead)."""
    env = FroggerMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []
    while not env.done:
        act = "up" if env.cooldown == 0 else "noop"
        actions.append(act)
        env.step(act)
    return actions, {"agent": "rush_up_baseline", "policy": "blind upward rush on cooldown"}


def bfs_timing_solver(level_id: str = "highway-river-13x9", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    """Exact time-expanded BFS solver finding the minimum-frame crossing to a goal bay."""
    max_search_t = 360
    start_state = (START_X, START_ROW, 0, 0)  # (x, row, cooldown, t)
    q: deque[tuple[int, int, int, int]] = deque([start_state])
    parent: dict[tuple[int, int, int, int], tuple[tuple[int, int, int, int] | None, str | None]] = {
        start_state: (None, None)
    }

    goal_state: tuple[int, int, int, int] | None = None
    shifts = {r: _lane_seed_shift(seed, r) for r in list(ROAD_LANES.keys()) + list(RIVER_LANES.keys())}

    while q:
        x, row, cd, t = q.popleft()
        if t >= max_search_t:
            continue
        nt = t + 1
        base_cd = cd - 1 if cd > 0 else 0
        acts = ("up", "left", "right", "down", "noop") if base_cd == 0 else ("noop",)

        for act in acts:
            nx, nrow, ncd = x, row, base_cd
            if act == "up" and row > 0:
                nrow = row - 1
                ncd = MOVE_COOLDOWN
            elif act == "down" and row < START_ROW:
                nrow = row + 1
                ncd = MOVE_COOLDOWN
            elif act == "left":
                nx = max(0, x - TILE)
                ncd = MOVE_COOLDOWN
            elif act == "right":
                nx = min(ARENA_W - TILE, x + TILE)
                ncd = MOVE_COOLDOWN

            if nrow in RIVER_LANES:
                nx += _lane_dx_at_tick(RIVER_LANES[nrow], nt)

            if nx < 0 or nx > ARENA_W - TILE:
                continue
            if nrow in ROAD_LANES:
                if _lane_hit(ROAD_LANES[nrow], nt, shifts[nrow], nx + TILE // 2, 5):
                    continue
            elif nrow in RIVER_LANES:
                if not _lane_hit(RIVER_LANES[nrow], nt, shifts[nrow], nx + TILE // 2, 2):
                    continue
            elif nrow == 0:
                if not any(abs((nx + TILE // 2) - gx) <= GOAL_TOL for gx in GOAL_BAYS):
                    continue
                nstate = (nx, nrow, ncd, nt)
                parent[nstate] = ((x, row, cd, t), act)
                goal_state = nstate
                break

            nstate = (nx, nrow, ncd, nt)
            if nstate not in parent:
                parent[nstate] = ((x, row, cd, t), act)
                q.append(nstate)
        if goal_state is not None:
            break

    actions: list[str] = []
    if goal_state is not None:
        cur: tuple[int, int, int, int] | None = goal_state
        while cur is not None:
            prev, act = parent[cur]
            if act is not None:
                actions.append(act)
            cur = prev
        actions.reverse()
    else:
        # Fallback if unreachable within horizon
        return rush_up_baseline(level_id=level_id, seed=seed)

    return actions, {"agent": "bfs_timing_solver", "policy": "time-expanded BFS optimal min-frame crossing"}


if __name__ == "__main__":
    a1, _ = rush_up_baseline()
    a2, _ = bfs_timing_solver()
    print(f"frogger_micro: baseline={len(a1)} ticks, solver={len(a2)} ticks")
