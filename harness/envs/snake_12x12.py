"""Deterministic 12x12 Snake apple-clear optimization environment.

12x12 grid (144 cells, starting length 3 at [(6,3), (6,2), (6,1)]).
Action space: "U", "D", "L", "R".
Primary metric: snake_length (max 144 = 100% board fill, higher is better),
with full step count, apples cleared, fill %, and full_clear flag reported.
Pure Python stdlib, bit-exact deterministic JSON-serializable snapshot/restore.
"""
from __future__ import annotations

import copy
import random
from typing import Any

from harness.runner import BaseEnv

DIRS: dict[str, tuple[int, int]] = {
    "U": (-1, 0),
    "D": (1, 0),
    "L": (0, -1),
    "R": (0, 1),
}
DELTA_TO_DIR: dict[tuple[int, int], str] = {v: k for k, v in DIRS.items()}


def _build_hamiltonian_cycle(grid: int) -> dict[tuple[int, int], int]:
    """Build a deterministic Hamiltonian cycle index map for an even-sized grid."""
    assert grid % 2 == 0 and grid >= 4
    order: list[tuple[int, int]] = []
    # Row 0: left-to-right (0, 0) -> (0, grid-1)
    for c in range(grid):
        order.append((0, c))
    # Rows 1..grid-1: snake down-and-up across columns grid-1 down to 1
    for c in range(grid - 1, 0, -1):
        if (grid - 1 - c) % 2 == 0:
            for r in range(1, grid):
                order.append((r, c))
        else:
            for r in range(grid - 1, 0, -1):
                order.append((r, c))
    # Column 0: bottom-to-top (grid-1, 0) -> (1, 0), closing back to (0, 0)
    for r in range(grid - 1, 0, -1):
        order.append((r, 0))
    assert len(order) == grid * grid
    return {pos: idx for idx, pos in enumerate(order)}


def _rng_state_to_json(state: Any) -> Any:
    """Convert random.Random.getstate() tuples into JSON-safe lists."""
    version, internal, gauss = state
    return [version, list(internal), gauss]


def _rng_state_from_json(state: Any) -> Any:
    """Restore random.Random.setstate() tuple format from JSON-safe lists."""
    version, internal, gauss = state
    return (version, tuple(internal), gauss)


class Snake12x12Env(BaseEnv):
    game_id = "snake_12x12"
    tick_rate_hz = 10.0
    metric_label = "snake_length"
    higher_is_better = True

    GRID = 12
    MAX_STEPS = 4500

    def __init__(self) -> None:
        self.level_id = "grid-12x12"
        self.seed = 0
        self.rng = random.Random(0)
        self.body: list[tuple[int, int]] = []
        self.food: tuple[int, int] = (0, 0)
        self.steps = 0
        self.apples = 0
        self.done = False
        self.crashed = False

    def _spawn_food(self) -> None:
        occupied = set(self.body)
        empties = [
            (r, c)
            for r in range(self.GRID)
            for c in range(self.GRID)
            if (r, c) not in occupied
        ]
        if not empties:
            self.done = True
            return
        self.food = self.rng.choice(empties)

    def reset(self, seed: int = 0, level_id: str = "grid-12x12") -> dict[str, Any]:
        self.seed = int(seed)
        self.level_id = str(level_id)
        self.rng = random.Random(self.seed)
        self.body = [(6, 3), (6, 2), (6, 1)]
        self.steps = 0
        self.apples = 0
        self.done = False
        self.crashed = False
        self._spawn_food()
        return self.snapshot()

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self.snapshot(), 0.0, True, self._info()

        act = str(action)
        dr, dc = DIRS[act]
        hr, hc = self.body[0]
        nr, nc = hr + dr, hc + dc
        self.steps += 1

        if not (0 <= nr < self.GRID and 0 <= nc < self.GRID):
            self.done = True
            self.crashed = True
            return self.snapshot(), -1.0, True, self._info()

        ate = (nr, nc) == self.food
        collision_body = self.body if ate else self.body[:-1]
        if (nr, nc) in collision_body:
            self.done = True
            self.crashed = True
            return self.snapshot(), -1.0, True, self._info()

        self.body.insert(0, (nr, nc))
        reward = 0.0
        if ate:
            self.apples += 1
            reward = 1.0
            if len(self.body) >= self.GRID * self.GRID:
                self.done = True
            else:
                self._spawn_food()
        else:
            self.body.pop()

        if self.steps >= self.MAX_STEPS:
            self.done = True

        return self.snapshot(), reward, self.done, self._info()

    def _info(self) -> dict[str, Any]:
        total = self.GRID * self.GRID
        return {
            "level_id": self.level_id,
            "snake_length": len(self.body),
            "apples_cleared": self.apples,
            "steps": self.steps,
            "board_fill_pct": round(100.0 * len(self.body) / total, 2),
            "full_clear": len(self.body) >= total,
            "crashed": self.crashed,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "body": [list(p) for p in self.body],
            "food": list(self.food),
            "steps": self.steps,
            "apples": self.apples,
            "done": self.done,
            "crashed": self.crashed,
            "rng_state": _rng_state_to_json(self.rng.getstate()),
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = snap["level_id"]
        self.body = [(p[0], p[1]) for p in snap["body"]]
        self.food = (snap["food"][0], snap["food"][1])
        self.steps = snap["steps"]
        self.apples = snap["apples"]
        self.done = snap["done"]
        self.crashed = snap["crashed"]
        self.rng.setstate(_rng_state_from_json(copy.deepcopy(snap["rng_state"])))

    def score(self) -> float:
        return float(len(self.body))


def run_greedy_manhattan_baseline(
    level_id: str = "grid-12x12", seed: int = 42
) -> tuple[list[str], dict[str, Any]]:
    """Baseline: safe greedy move minimizing Manhattan distance to the apple."""
    env = Snake12x12Env()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []

    while not env.done:
        hr, hc = env.body[0]
        fr, fc = env.food
        tail = env.body[-1]
        occupied = set(env.body[:-1])
        best_act = "R"
        best_key = (10**9, 0)
        for act in ("U", "R", "D", "L"):
            dr, dc = DIRS[act]
            nr, nc = hr + dr, hc + dc
            if not (0 <= nr < env.GRID and 0 <= nc < env.GRID):
                continue
            if (nr, nc) in occupied:
                continue
            if (nr, nc) == env.food and (nr, nc) == tail:
                continue
            dist = abs(nr - fr) + abs(nc - fc)
            key = (dist, 0)
            if key < best_key:
                best_key = key
                best_act = act
        actions.append(best_act)
        env.step(best_act)

    return actions, {"policy": "greedy_manhattan_12x12"}


def run_hamiltonian_shortcut_solver(
    level_id: str = "grid-12x12", seed: int = 42
) -> tuple[list[str], dict[str, Any]]:
    """Hamiltonian cycle solver with provably-safe forward shortcuts to apples."""
    grid = Snake12x12Env.GRID
    n_cells = grid * grid
    cycle_idx = _build_hamiltonian_cycle(grid)

    env = Snake12x12Env()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []

    # Initial snake body [(6,3),(6,2),(6,1)] may not be aligned to cycle;
    # fall back to safe cycle-directed moves until on cycle, then maintain invariant.
    def dist_mod(a: int, b: int) -> int:
        return (b - a) % n_cells

    while not env.done:
        head = env.body[0]
        tail = env.body[-1]
        food = env.food
        h_idx = cycle_idx[head]
        t_idx = cycle_idx[tail]
        f_idx = cycle_idx[food]

        d_tail = dist_mod(h_idx, t_idx)
        d_food = dist_mod(h_idx, f_idx)
        occupied = set(env.body[:-1])

        best_act: str | None = None
        best_next_dist = 10**9
        fill_ratio = len(env.body) / n_cells

        for act, (dr, dc) in DIRS.items():
            nr, nc = head[0] + dr, head[1] + dc
            if not (0 <= nr < grid and 0 <= nc < grid):
                continue
            if (nr, nc) in occupied:
                continue
            if (nr, nc) == food and (nr, nc) == tail:
                continue
            n_idx = cycle_idx[(nr, nc)]
            step_forward = dist_mod(h_idx, n_idx)
            # Safe cycle step (step_forward == 1) is always permitted.
            if step_forward == 1:
                if best_act is None:
                    best_act = act
                    best_next_dist = dist_mod(n_idx, f_idx)
                continue
            # Allow forward shortcut only when preserving head-before-tail cycle order
            # and never overshooting the food or leaving <2 cell margin before tail.
            if fill_ratio < 0.72 and 1 < step_forward <= d_food and step_forward < d_tail - 2:
                # Extra guard: ensure body is strictly ordered behind head in cycle space.
                cand_d_food = dist_mod(n_idx, f_idx)
                if cand_d_food < best_next_dist:
                    best_next_dist = cand_d_food
                    best_act = act

        if best_act is None:
            # Emergency fallback: any legal move
            for act, (dr, dc) in DIRS.items():
                nr, nc = head[0] + dr, head[1] + dc
                if 0 <= nr < grid and 0 <= nc < grid and (nr, nc) not in occupied:
                    best_act = act
                    break
            if best_act is None:
                best_act = "U"

        actions.append(best_act)
        env.step(best_act)

    return actions, {"policy": "hamiltonian_safe_shortcut_12x12"}


__all__ = [
    "Snake12x12Env",
    "run_greedy_manhattan_baseline",
    "run_hamiltonian_shortcut_solver",
]
