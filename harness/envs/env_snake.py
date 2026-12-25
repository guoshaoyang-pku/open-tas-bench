"""Deterministic 8x8 Snake benchmark environment + greedy baseline & safe-BFS solver."""
from __future__ import annotations

import collections
import copy
import random
from typing import Any

from harness.runner import BaseEnv

DIRS = {"U": (-1, 0), "D": (1, 0), "L": (0, -1), "R": (0, 1)}


class EnvSnake(BaseEnv):
    game_id = "snake-8x8"
    tick_rate_hz = 10.0
    metric_label = "snake length"
    higher_is_better = True

    GRID = 8
    MAX_STEPS = 2000

    def __init__(self) -> None:
        self.rng = random.Random(0)
        self.body: list[tuple[int, int]] = []
        self.food: tuple[int, int] = (0, 0)
        self.steps = 0
        self.apples = 0
        self.done = False

    def _spawn_food(self) -> None:
        occupied = set(self.body)
        empties = [(r, c) for r in range(self.GRID) for c in range(self.GRID) if (r, c) not in occupied]
        if not empties:
            self.done = True
            return
        self.food = self.rng.choice(empties)

    def reset(self, seed: int = 0, level_id: str = "grid-8x8") -> dict[str, Any]:
        self.rng = random.Random(seed)
        self.body = [(4, 3), (4, 2), (4, 1)]
        self.steps = 0
        self.apples = 0
        self.done = False
        self._spawn_food()
        return self.snapshot()

    def step(self, action: str) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self.snapshot(), 0.0, True, self._info()
        dr, dc = DIRS[action]
        hr, hc = self.body[0]
        nr, nc = hr + dr, hc + dc
        self.steps += 1

        if not (0 <= nr < self.GRID and 0 <= nc < self.GRID):
            self.done = True
            return self.snapshot(), -1.0, True, self._info()

        ate = (nr, nc) == self.food
        collision_body = self.body if ate else self.body[:-1]
        if (nr, nc) in collision_body:
            self.done = True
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
        return {
            "length": len(self.body),
            "apples": self.apples,
            "steps": self.steps,
            "board_fill_pct": round(100.0 * len(self.body) / (self.GRID * self.GRID), 1),
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "body": [list(p) for p in self.body],
            "food": list(self.food),
            "steps": self.steps,
            "apples": self.apples,
            "done": self.done,
            "rng_state": self.rng.getstate(),
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.body = [(p[0], p[1]) for p in snap["body"]]
        self.food = (snap["food"][0], snap["food"][1])
        self.steps = snap["steps"]
        self.apples = snap["apples"]
        self.done = snap["done"]
        self.rng.setstate(copy.deepcopy(snap["rng_state"]))

    def score(self) -> float:
        return float(len(self.body))


def _bfs_path(grid: int, start: tuple[int, int], goal: tuple[int, int], blocked: set[tuple[int, int]]) -> list[str] | None:
    q: collections.deque[tuple[tuple[int, int], list[str]]] = collections.deque([(start, [])])
    seen = {start}
    while q:
        (r, c), path = q.popleft()
        if (r, c) == goal:
            return path
        for a, (dr, dc) in DIRS.items():
            nr, nc = r + dr, c + dc
            if 0 <= nr < grid and 0 <= nc < grid and (nr, nc) not in seen and ((nr, nc) not in blocked or (nr, nc) == goal):
                seen.add((nr, nc))
                q.append(((nr, nc), path + [a]))
    return None


def _reachable_count(grid: int, start: tuple[int, int], blocked: set[tuple[int, int]]) -> int:
    q = collections.deque([start])
    seen = {start}
    while q:
        r, c = q.popleft()
        for dr, dc in DIRS.values():
            nr, nc = r + dr, c + dc
            if 0 <= nr < grid and 0 <= nc < grid and (nr, nc) not in seen and (nr, nc) not in blocked:
                seen.add((nr, nc))
                q.append((nr, nc))
    return len(seen)


def run_greedy_baseline(level_id: str = "grid-8x8", seed: int = 13) -> tuple[list[str], dict[str, Any]]:
    env = EnvSnake()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []
    for _ in range(EnvSnake.MAX_STEPS):
        hr, hc = env.body[0]
        body_set = set(env.body[:-1])
        cands = []
        for a, (dr, dc) in DIRS.items():
            nr, nc = hr + dr, hc + dc
            if 0 <= nr < env.GRID and 0 <= nc < env.GRID and (nr, nc) not in body_set:
                d = abs(nr - env.food[0]) + abs(nc - env.food[1])
                cands.append((d, a))
        if not cands:
            actions.append("U")
            break
        cands.sort()
        act = cands[0][1]
        actions.append(act)
        _, _, done, _ = env.step(act)
        if done:
            break
    return actions, {"policy": "greedy_manhattan"}


def _ham_cycle_index(grid: int) -> dict[tuple[int, int], int]:
    """Deterministic Hamiltonian cycle covering an even NxN grid."""
    order: list[tuple[int, int]] = [(0, c) for c in range(grid)]
    for c in range(grid - 1, -1, -1):
        if c % 2 == 1:
            for r in range(1, grid):
                order.append((r, c))
        else:
            for r in range(grid - 1, 0, -1):
                order.append((r, c))
    return {pos: i for i, pos in enumerate(order)}


def run_safe_bfs_agent(level_id: str = "grid-8x8", seed: int = 13) -> tuple[list[str], dict[str, Any]]:
    env = EnvSnake()
    env.reset(seed=seed, level_id=level_id)
    ham = _ham_cycle_index(env.GRID)
    n_cells = env.GRID * env.GRID
    actions: list[str] = []
    for _ in range(EnvSnake.MAX_STEPS):
        head = env.body[0]
        tail = env.body[-1]
        h_idx = ham[head]
        t_idx = ham[tail]
        f_idx = ham[env.food]
        blocked = set(env.body[:-1])

        def dist_forward(a: int, b: int) -> int:
            return (b - a) % n_cells

        # Try safe forward shortcuts along the Hamiltonian cycle (never overtake tail or skip food)
        food_d = dist_forward(h_idx, f_idx)
        tail_d = dist_forward(h_idx, t_idx)
        best_a: str | None = None
        best_d = -1
        for a, (dr, dc) in DIRS.items():
            nh = (head[0] + dr, head[1] + dc)
            if not (0 <= nh[0] < env.GRID and 0 <= nh[1] < env.GRID):
                continue
            if nh in blocked:
                continue
            step_d = dist_forward(h_idx, ham[nh])
            if 1 <= step_d <= food_d and (step_d < tail_d or len(env.body) < 6):
                if len(env.body) <= 44 or step_d == 1:
                    if step_d > best_d:
                        best_d = step_d
                        best_a = a
        if best_a is None:
            for a, (dr, dc) in DIRS.items():
                nh = (head[0] + dr, head[1] + dc)
                if 0 <= nh[0] < env.GRID and 0 <= nh[1] < env.GRID and nh not in blocked:
                    if dist_forward(h_idx, ham[nh]) == 1:
                        best_a = a
                        break
        if best_a is None:
            break
        actions.append(best_a)
        _, _, done, _ = env.step(best_a)
        if done:
            break
    return actions, {"policy": "safe_hamiltonian_shortcut"}
