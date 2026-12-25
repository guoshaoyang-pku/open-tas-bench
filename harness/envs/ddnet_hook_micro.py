"""Deterministic 2D tee movement + grapple-hook momentum race (DDNet-inspired).

Features:
- 50 Hz fixed-timestep 2D tile physics with ground/air accel, double jump, and hook pull.
- Hookable ceiling anchors allow swinging across wide spike pits while conserving momentum.
- Primary metric: ticks_to_finish (lower is better; MAX_TICKS if unfinished).
- Pure Python stdlib, bit-exact deterministic snapshot/restore.
"""
from __future__ import annotations

import math
from typing import Any

from harness.runner import BaseEnv

MAX_TICKS = 450
GRAVITY = 0.022
GROUND_ACCEL = 0.045
AIR_ACCEL = 0.026
MAX_RUN_SPEED = 0.24
GROUND_DRAG = 0.88
AIR_DRAG = 0.992
JUMP_SPEED = 0.30
DOUBLE_JUMP_SPEED = 0.27
HOOK_RANGE = 8.5
HOOK_PULL_ACCEL = 0.036
TEE_RADIUS = 0.36

# Hook aim presets (dx, dy) normalized vectors
HOOK_DIRS: dict[int, tuple[float, float]] = {
    1: (0.707107, -0.707107),  # up-right 45 deg
    2: (0.906308, -0.422618),  # up-right 25 deg
    3: (0.0, -1.0),            # straight up
    4: (1.0, 0.0),             # straight right
    5: (-0.707107, -0.707107), # up-left 45 deg
}

# Legend:
# '.' empty, '#' solid wall/floor, 'H' hookable anchor block, '^' spike hazard, 'G' finish gate
LEVEL_MAPS: dict[str, list[str]] = {
    "hook-gap-course": [
        "####################################",
        "#......HH.........HH.........HH....#",
        "#......HH.........HH.........HH....#",
        "#..................................#",
        "#..................................#",
        "#..................................#",
        "#..................#...............#",
        "#..................#...............#",
        "#..................#...............#",
        "#................................GG#",
        "#..###.............#.............GG#",
        "#..###.............#...........#####",
        "#^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^#####",
        "####################################",
    ],
}


def _r(v: float) -> float:
    return round(v, 6)


def _norm(dx: float, dy: float) -> tuple[float, float]:
    mag = math.hypot(dx, dy)
    if mag <= 1e-9:
        return 0.0, 0.0
    return dx / mag, dy / mag


class DdnetHookMicroEnv(BaseEnv):
    game_id = "ddnet_hook_micro"
    tick_rate_hz = 50.0
    metric_label = "ticks_to_finish"
    higher_is_better = False

    def __init__(self) -> None:
        self.level_id = "hook-gap-course"
        self.seed = 0
        self.grid: list[str] = list(LEVEL_MAPS["hook-gap-course"])
        self.width = len(self.grid[0])
        self.height = len(self.grid)
        self.x = 3.5
        self.y = 9.5
        self.vx = 0.0
        self.vy = 0.0
        self.grounded = False
        self.jumps_left = 2
        self.hook_active = False
        self.hx = 0.0
        self.hy = 0.0
        self.ticks = 0
        self.deaths = 0
        self.finished = False
        self.done = False
        self.max_x = 3.5

    def _tile(self, tx: int, ty: int) -> str:
        if tx < 0 or tx >= self.width or ty < 0 or ty >= self.height:
            return "#"
        return self.grid[ty][tx]

    def _is_solid(self, tx: int, ty: int) -> bool:
        return self._tile(tx, ty) in ("#", "H")

    def _is_hookable(self, tx: int, ty: int) -> bool:
        return self._tile(tx, ty) in ("#", "H")

    def _spawn(self) -> None:
        self.x = 3.5
        self.y = 9.5
        self.vx = 0.0
        self.vy = 0.0
        self.grounded = True
        self.jumps_left = 2
        self.hook_active = False
        self.hx = 0.0
        self.hy = 0.0

    def reset(self, seed: int = 0, level_id: str = "hook-gap-course") -> dict[str, Any]:
        self.seed = int(seed)
        self.level_id = level_id if level_id in LEVEL_MAPS else "hook-gap-course"
        self.grid = list(LEVEL_MAPS[self.level_id])
        self.width = len(self.grid[0])
        self.height = len(self.grid)
        self.ticks = 0
        self.deaths = 0
        self.finished = False
        self.done = False
        self._spawn()
        self.max_x = self.x
        return self.snapshot()

    def _fire_hook(self, dir_idx: int) -> None:
        if dir_idx not in HOOK_DIRS:
            self.hook_active = False
            return
        dx, dy = HOOK_DIRS[dir_idx]
        step = 0.2
        dist = 0.5
        while dist <= HOOK_RANGE:
            px = self.x + dx * dist
            py = self.y + dy * dist
            tx, ty = int(px), int(py)
            if self._is_hookable(tx, ty):
                self.hook_active = True
                self.hx = _r(px)
                self.hy = _r(py)
                return
            dist += step
        self.hook_active = False

    def _resolve_collisions(self) -> None:
        r = TEE_RADIUS
        # Horizontal move
        self.x += self.vx
        min_tx = int(math.floor(self.x - r))
        max_tx = int(math.floor(self.x + r))
        min_ty = int(math.floor(self.y - r + 0.05))
        max_ty = int(math.floor(self.y + r - 0.05))
        for ty in range(min_ty, max_ty + 1):
            for tx in range(min_tx, max_tx + 1):
                if self._is_solid(tx, ty):
                    if self.vx > 0:
                        self.x = tx - r
                    elif self.vx < 0:
                        self.x = tx + 1 + r
                    self.vx = 0.0

        # Vertical move
        self.grounded = False
        self.y += self.vy
        min_tx = int(math.floor(self.x - r + 0.05))
        max_tx = int(math.floor(self.x + r - 0.05))
        min_ty = int(math.floor(self.y - r))
        max_ty = int(math.floor(self.y + r))
        for ty in range(min_ty, max_ty + 1):
            for tx in range(min_tx, max_tx + 1):
                if self._is_solid(tx, ty):
                    if self.vy > 0:
                        self.y = ty - r
                        self.vy = 0.0
                        self.grounded = True
                        self.jumps_left = 2
                    elif self.vy < 0:
                        self.y = ty + 1 + r
                        self.vy = 0.0

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self.snapshot(), 0.0, True, self._info()

        # Action: [move_dir (-1,0,1), jump (0,1), hook_idx (0..5)]
        move = int(action[0])
        move = -1 if move < 0 else (1 if move > 0 else 0)
        jump = 1 if int(action[1]) != 0 else 0
        hook_idx = int(action[2])

        prev_x = self.x

        # Hook state update
        if hook_idx == 0:
            self.hook_active = False
        elif not self.hook_active:
            self._fire_hook(hook_idx)

        # Horizontal acceleration (allow hook momentum above MAX_RUN_SPEED)
        accel = GROUND_ACCEL if self.grounded else AIR_ACCEL
        if move != 0:
            if move > 0 and self.vx < MAX_RUN_SPEED:
                self.vx = min(MAX_RUN_SPEED, self.vx + accel)
            elif move < 0 and self.vx > -MAX_RUN_SPEED:
                self.vx = max(-MAX_RUN_SPEED, self.vx - accel)
        else:
            drag = GROUND_DRAG if self.grounded else AIR_DRAG
            self.vx *= drag

        # Jump / Double jump
        if jump and self.jumps_left > 0:
            if self.grounded:
                self.vy = -JUMP_SPEED
                self.grounded = False
                self.jumps_left = 1
            else:
                self.vy = -DOUBLE_JUMP_SPEED
                self.jumps_left = 0

        # Hook pull force
        if self.hook_active:
            dx = self.hx - self.x
            dy = self.hy - self.y
            dist = math.hypot(dx, dy)
            if dist > 0.4:
                nx, ny = dx / dist, dy / dist
                self.vx += nx * HOOK_PULL_ACCEL
                self.vy += ny * HOOK_PULL_ACCEL
            if dist > HOOK_RANGE + 1.5:
                self.hook_active = False

        # Gravity + light air damping
        self.vy += GRAVITY
        self.vx *= AIR_DRAG
        self.vy = min(self.vy, 0.55)

        self._resolve_collisions()

        self.x = _r(self.x)
        self.y = _r(self.y)
        self.vx = _r(self.vx)
        self.vy = _r(self.vy)
        self.ticks += 1
        if self.x > self.max_x:
            self.max_x = self.x

        # Check spike hazard
        tile_here = self._tile(int(self.x), int(self.y + TEE_RADIUS * 0.5))
        if tile_here == "^" or self.y > self.height - 1.2:
            self.deaths += 1
            self._spawn()

        # Check finish gate
        if self._tile(int(self.x), int(self.y)) == "G" or self.x >= 32.8:
            self.finished = True
            self.done = True
            return self.snapshot(), 100.0, True, self._info()

        if self.ticks >= MAX_TICKS:
            self.done = True

        reward = self.x - prev_x
        return self.snapshot(), _r(reward), self.done, self._info()

    def _info(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "finished": self.finished,
            "ticks": self.ticks,
            "deaths": self.deaths,
            "final_x": self.x,
            "final_y": self.y,
            "max_x": self.max_x,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "x": _r(self.x),
            "y": _r(self.y),
            "vx": _r(self.vx),
            "vy": _r(self.vy),
            "grounded": self.grounded,
            "jumps_left": self.jumps_left,
            "hook_active": self.hook_active,
            "hx": _r(self.hx),
            "hy": _r(self.hy),
            "ticks": self.ticks,
            "deaths": self.deaths,
            "finished": self.finished,
            "done": self.done,
            "max_x": _r(self.max_x),
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = snap["level_id"]
        self.x = snap["x"]
        self.y = snap["y"]
        self.vx = snap["vx"]
        self.vy = snap["vy"]
        self.grounded = snap["grounded"]
        self.jumps_left = snap["jumps_left"]
        self.hook_active = snap["hook_active"]
        self.hx = snap["hx"]
        self.hy = snap["hy"]
        self.ticks = snap["ticks"]
        self.deaths = snap["deaths"]
        self.finished = snap["finished"]
        self.done = snap["done"]
        self.max_x = snap["max_x"]

    def score(self) -> float:
        return float(self.ticks if self.finished else MAX_TICKS)


def run_walk_jump_baseline(
    level_id: str = "hook-gap-course", seed: int = 0
) -> tuple[list[list[int]], dict[str, Any]]:
    """Baseline: hold right + periodic jump, never using the grapple hook."""
    env = DdnetHookMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[list[int]] = []
    for t in range(MAX_TICKS):
        if env.done:
            break
        jump = 1 if (t % 22 == 0) else 0
        act = [1, jump, 0]
        actions.append(act)
        env.step(act)
    return actions, {"policy": "walk_jump_no_hook_baseline"}


def run_hook_swing_solver(
    level_id: str = "hook-gap-course", seed: int = 0
) -> tuple[list[list[int]], dict[str, Any]]:
    """Deterministic grapple-hook momentum pilot swinging across the spike pits."""
    env = DdnetHookMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[list[int]] = []
    for _ in range(MAX_TICKS):
        if env.done:
            break
        # Jump immediately off the start platform and when falling low without hook
        jump = 0
        hook = 0
        if env.grounded and env.x < 6.0:
            jump = 1
        elif env.y > 9.4 and env.vy > 0.0 and env.jumps_left > 0:
            jump = 1

        # Latch onto overhead hookable blocks when below target cruise altitude
        if env.y > 5.0 and env.x < 31.0:
            if env.hook_active:
                # Release once swung well past the anchor to keep horizontal momentum
                if env.x > env.hx + 2.2 and env.y < 6.6:
                    hook = 0
                else:
                    hook = 1
            else:
                # Prefer shallow-forward hook to gain speed, or steep if low
                hook = 1 if env.y > 6.8 else 2
        elif env.x >= 31.0 and env.y > 9.0:
            hook = 0
            if env.jumps_left > 0 and env.vy > 0:
                jump = 1

        act = [1, jump, hook]
        actions.append(act)
        env.step(act)
    return actions, {"policy": "hook_swing_momentum_solver"}
