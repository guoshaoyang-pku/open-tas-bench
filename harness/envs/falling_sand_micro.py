"""Deterministic cellular-automata falling-sand particle routing puzzle.

Features:
- 30 Hz discrete 2D grid (24x20) with pure integer cell states.
- Sand grains spawn from an overhead spout and fall straight or diagonally down
  with deterministic parity tie-breaking.
- Player places a limited budget of deflector blocks (cell type 3) to route sand
  away from a hazard drain (4) and into the offset target bin (5).
- Primary metric: grains_captured (higher is better, max 40).
- Pure Python stdlib, bit-exact deterministic snapshot/restore.
"""
from __future__ import annotations

from typing import Any

from harness.runner import BaseEnv

WIDTH = 24
HEIGHT = 20
TOTAL_GRAINS = 40
MAX_BLOCKS = 12
MAX_TICKS = 140

EMPTY = 0
WALL = 1
SAND = 2
DEFLECTOR = 3
DRAIN = 4
BIN = 5


class FallingSandMicroEnv(BaseEnv):
    game_id = "falling_sand_micro"
    tick_rate_hz = 30.0
    metric_label = "grains_captured"
    higher_is_better = True

    def __init__(self) -> None:
        self.level_id = "offset-bin-40"
        self.seed = 0
        self.grid: list[list[int]] = []
        self.ticks = 0
        self.spawned = 0
        self.captured = 0
        self.lost = 0
        self.blocks_used = 0
        self.done = False

    def reset(self, seed: int = 0, level_id: str = "offset-bin-40") -> dict[str, Any]:
        self.seed = int(seed)
        self.level_id = level_id
        self.grid = [[EMPTY for _ in range(WIDTH)] for _ in range(HEIGHT)]

        # Border walls
        for x in range(WIDTH):
            self.grid[HEIGHT - 1][x] = WALL
        for y in range(HEIGHT):
            self.grid[y][0] = WALL
            self.grid[y][WIDTH - 1] = WALL

        # Funnel walls near spout (x=8, y=1..2)
        self.grid[1][6] = WALL
        self.grid[2][6] = WALL
        self.grid[1][10] = WALL
        self.grid[2][10] = WALL

        # Hazard drain directly below the spout
        for x in range(4, 13):
            self.grid[HEIGHT - 2][x] = DRAIN

        # Target bin offset to the right (x=15..21)
        for x in range(15, 22):
            self.grid[HEIGHT - 2][x] = BIN
        # Divider wall between drain and bin
        self.grid[HEIGHT - 2][13] = WALL
        self.grid[HEIGHT - 3][13] = WALL
        self.grid[HEIGHT - 2][14] = WALL
        self.grid[HEIGHT - 3][14] = WALL

        self.ticks = 0
        self.spawned = 0
        self.captured = 0
        self.lost = 0
        self.blocks_used = 0
        self.done = False
        return self.snapshot()

    def _spawn_sand(self) -> None:
        if self.spawned >= TOTAL_GRAINS:
            return
        sx = 8 + ((self.ticks + self.seed) % 2)
        if self.grid[1][sx] == EMPTY:
            self.grid[1][sx] = SAND
            self.spawned += 1

    def _update_ca(self) -> None:
        # Bottom-to-top deterministic scan so grains fall at most 1 cell per tick
        for y in range(HEIGHT - 2, -1, -1):
            left_first = ((self.ticks + y) % 2 == 0)
            xs = range(1, WIDTH - 1) if left_first else range(WIDTH - 2, 0, -1)
            for x in xs:
                if self.grid[y][x] != SAND:
                    continue

                # Straight down
                below = self.grid[y + 1][x]
                if below == BIN:
                    self.grid[y][x] = EMPTY
                    self.captured += 1
                    continue
                if below == DRAIN:
                    self.grid[y][x] = EMPTY
                    self.lost += 1
                    continue
                if below == EMPTY:
                    self.grid[y][x] = EMPTY
                    self.grid[y + 1][x] = SAND
                    continue

                # Right-sloping deflector paddle (3) always slides grain right before trying left
                if below == DEFLECTOR:
                    dirs = (1, -1)
                else:
                    dirs = (-1, 1) if left_first else (1, -1)

                moved = False
                for dx in dirs:
                    nx = x + dx
                    if 1 <= nx < WIDTH - 1:
                        target = self.grid[y + 1][nx]
                        if target == BIN:
                            self.grid[y][x] = EMPTY
                            self.captured += 1
                            moved = True
                            break
                        if target == DRAIN:
                            self.grid[y][x] = EMPTY
                            self.lost += 1
                            moved = True
                            break
                        if target == EMPTY:
                            self.grid[y][x] = EMPTY
                            self.grid[y + 1][nx] = SAND
                            moved = True
                            break
                if not moved:
                    # Check lateral capture/drain if resting beside it
                    for dx in dirs:
                        nx = x + dx
                        if 1 <= nx < WIDTH - 1:
                            if self.grid[y][nx] == BIN:
                                self.grid[y][x] = EMPTY
                                self.captured += 1
                                break

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self.snapshot(), 0.0, True, self._info()

        # Action: [op (0=wait, 1=place deflector, 2=remove deflector), x, y]
        op = int(action[0])
        ax = int(action[1])
        ay = int(action[2])

        prev_captured = self.captured

        if op == 1 and self.blocks_used < MAX_BLOCKS:
            if 1 <= ax < WIDTH - 1 and 2 <= ay < HEIGHT - 2:
                if self.grid[ay][ax] == EMPTY:
                    self.grid[ay][ax] = DEFLECTOR
                    self.blocks_used += 1
        elif op == 2:
            if 1 <= ax < WIDTH - 1 and 2 <= ay < HEIGHT - 2:
                if self.grid[ay][ax] == DEFLECTOR:
                    self.grid[ay][ax] = EMPTY
                    self.blocks_used -= 1

        self._spawn_sand()
        self._update_ca()
        self.ticks += 1

        # Done when all grains resolved or max ticks reached
        if (self.captured + self.lost >= TOTAL_GRAINS) or self.ticks >= MAX_TICKS:
            self.done = True

        reward = float(self.captured - prev_captured)
        return self.snapshot(), reward, self.done, self._info()

    def _active_sand(self) -> int:
        return sum(row.count(SAND) for row in self.grid)

    def _info(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "captured": self.captured,
            "lost": self.lost,
            "total_grains": TOTAL_GRAINS,
            "active_sand": self._active_sand(),
            "blocks_used": self.blocks_used,
            "ticks": self.ticks,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "grid": [list(row) for row in self.grid],
            "ticks": self.ticks,
            "spawned": self.spawned,
            "captured": self.captured,
            "lost": self.lost,
            "blocks_used": self.blocks_used,
            "done": self.done,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = snap["level_id"]
        self.grid = [list(row) for row in snap["grid"]]
        self.ticks = snap["ticks"]
        self.spawned = snap["spawned"]
        self.captured = snap["captured"]
        self.lost = snap["lost"]
        self.blocks_used = snap["blocks_used"]
        self.done = snap["done"]

    def score(self) -> float:
        return float(self.captured)


def run_noop_baseline(
    level_id: str = "offset-bin-40", seed: int = 0
) -> tuple[list[list[int]], dict[str, Any]]:
    """Baseline: place no deflectors and let all sand fall straight into the drain."""
    env = FallingSandMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[list[int]] = []
    for _ in range(MAX_TICKS):
        if env.done:
            break
        act = [0, 0, 0]
        actions.append(act)
        env.step(act)
    return actions, {"policy": "noop_no_deflectors_baseline"}


def run_ramp_router_solver(
    level_id: str = "offset-bin-40", seed: int = 0
) -> tuple[list[list[int]], dict[str, Any]]:
    """Place a diagonal deflector chute redirecting the spout stream into the target bin."""
    env = FallingSandMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    # Build a right-sloping deflector chute from (8, 5) down-right to (15, 12)
    # so every grain spawned at x=8..9 slides cleanly into the target bin (x=15..21).
    ramp_coords = [
        (8, 5),
        (9, 6),
        (10, 7),
        (11, 8),
        (12, 9),
        (13, 10),
        (14, 11),
        (15, 12),
    ]
    actions: list[list[int]] = []
    for t in range(MAX_TICKS):
        if env.done:
            break
        if t < len(ramp_coords):
            rx, ry = ramp_coords[t]
            act = [1, rx, ry]
        else:
            act = [0, 0, 0]
        actions.append(act)
        env.step(act)
    return actions, {"policy": "diagonal_ramp_router_solver"}
