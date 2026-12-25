"""Deterministic Sokoban benchmark environment + greedy baseline & exact BFS solver."""
from __future__ import annotations

import collections
import random
from typing import Any

from harness.runner import BaseEnv

LEVELS: dict[str, list[str]] = {
    "microban-01": [
        "####",
        "# .#",
        "#  ###",
        "#*@  #",
        "#  $ #",
        "#  ###",
        "####",
    ],
    "microban-02": [
        "######",
        "#    #",
        "# #@ #",
        "# $* #",
        "# .* #",
        "#    #",
        "######",
    ],
}

MOVE_DELTA = {"U": (-1, 0), "D": (1, 0), "L": (0, -1), "R": (0, 1)}


def _parse_level(lines: list[str]) -> tuple[frozenset[tuple[int, int]], frozenset[tuple[int, int]], tuple[int, int], frozenset[tuple[int, int]]]:
    walls: set[tuple[int, int]] = set()
    goals: set[tuple[int, int]] = set()
    boxes: set[tuple[int, int]] = set()
    player = (0, 0)
    for r, row in enumerate(lines):
        for c, ch in enumerate(row):
            if ch == "#":
                walls.add((r, c))
            elif ch == ".":
                goals.add((r, c))
            elif ch == "$":
                boxes.add((r, c))
            elif ch == "*":
                boxes.add((r, c))
                goals.add((r, c))
            elif ch == "@":
                player = (r, c)
            elif ch == "+":
                player = (r, c)
                goals.add((r, c))
    return frozenset(walls), frozenset(goals), player, frozenset(boxes)


class EnvSokoban(BaseEnv):
    game_id = "sokoban"
    tick_rate_hz = 0.0  # turn-based
    metric_label = "moves (solved: lower is better)"
    higher_is_better = False

    def __init__(self) -> None:
        self.level_id = "microban-01"
        self.walls: frozenset[tuple[int, int]] = frozenset()
        self.goals: frozenset[tuple[int, int]] = frozenset()
        self.player: tuple[int, int] = (0, 0)
        self.boxes: set[tuple[int, int]] = set()
        self.moves: int = 0
        self.pushes: int = 0
        self.solved: bool = False

    def reset(self, seed: int = 0, level_id: str = "microban-01") -> dict[str, Any]:
        self.level_id = level_id if level_id in LEVELS else "microban-01"
        self.walls, self.goals, self.player, boxes = _parse_level(LEVELS[self.level_id])
        self.boxes = set(boxes)
        self.moves = 0
        self.pushes = 0
        self.solved = self.goals.issubset(self.boxes)
        return self.snapshot()

    def step(self, action: str) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.solved:
            return self.snapshot(), 0.0, True, self._info()
        dr, dc = MOVE_DELTA[action]
        nr, nc = self.player[0] + dr, self.player[1] + dc
        self.moves += 1
        reward = -1.0
        if (nr, nc) not in self.walls:
            if (nr, nc) in self.boxes:
                br, bc = nr + dr, nc + dc
                if (br, bc) not in self.walls and (br, bc) not in self.boxes:
                    self.boxes.remove((nr, nc))
                    self.boxes.add((br, bc))
                    self.player = (nr, nc)
                    self.pushes += 1
            else:
                self.player = (nr, nc)
        if self.goals.issubset(self.boxes):
            self.solved = True
            reward = 100.0
        return self.snapshot(), reward, self.solved, self._info()

    def _info(self) -> dict[str, Any]:
        return {
            "solved": self.solved,
            "moves": self.moves,
            "pushes": self.pushes,
            "boxes_on_goals": len(self.goals & self.boxes),
            "total_goals": len(self.goals),
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "player": list(self.player),
            "boxes": sorted(list(b) for b in self.boxes),
            "moves": self.moves,
            "pushes": self.pushes,
            "solved": self.solved,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = snap["level_id"]
        self.walls, self.goals, _, _ = _parse_level(LEVELS[self.level_id])
        self.player = (snap["player"][0], snap["player"][1])
        self.boxes = {(b[0], b[1]) for b in snap["boxes"]}
        self.moves = snap["moves"]
        self.pushes = snap["pushes"]
        self.solved = snap["solved"]

    def score(self) -> float:
        # Unsolved runs receive a heavy penalty so solved runs always rank better
        return float(self.moves if self.solved else 10000 + self.moves)


def run_bfs_solver(level_id: str = "microban-01", seed: int = 0) -> tuple[list[str], dict[str, Any]]:
    walls, goals, start_p, start_b = _parse_level(LEVELS[level_id])
    start = (start_p, start_b)
    q: collections.deque[tuple[tuple[tuple[int, int], frozenset[tuple[int, int]]], list[str]]] = collections.deque()
    q.append((start, []))
    visited = {start}
    expanded = 0
    while q:
        (player, boxes), path = q.popleft()
        expanded += 1
        if goals.issubset(boxes):
            return path, {"policy": "bfs_shortest_path", "states_expanded": expanded}
        for act, (dr, dc) in MOVE_DELTA.items():
            nr, nc = player[0] + dr, player[1] + dc
            if (nr, nc) in walls:
                continue
            if (nr, nc) in boxes:
                br, bc = nr + dr, nc + dc
                if (br, bc) in walls or (br, bc) in boxes:
                    continue
                nb = (boxes - {(nr, nc)}) | {(br, bc)}
            else:
                nb = boxes
            state = ((nr, nc), nb)
            if state not in visited:
                visited.add(state)
                q.append((state, path + [act]))
    return [], {"policy": "bfs_shortest_path", "states_expanded": expanded, "error": "unsolvable"}


def run_greedy_baseline(level_id: str = "microban-01", seed: int = 0, max_moves: int = 120) -> tuple[list[str], dict[str, Any]]:
    env = EnvSokoban()
    env.reset(seed=seed, level_id=level_id)
    prng = random.Random(seed + 42)
    actions: list[str] = []
    seen: set[tuple[Any, ...]] = set()
    for _ in range(max_moves):
        if env.solved:
            break
        candidates: list[tuple[int, str]] = []
        for act, (dr, dc) in MOVE_DELTA.items():
            nr, nc = env.player[0] + dr, env.player[1] + dc
            if (nr, nc) in env.walls:
                continue
            nb = set(env.boxes)
            if (nr, nc) in nb:
                br, bc = nr + dr, nc + dc
                if (br, bc) in env.walls or (br, bc) in nb:
                    continue
                nb.remove((nr, nc))
                nb.add((br, bc))
            key = ((nr, nc), frozenset(nb))
            novelty = 0 if key not in seen else 10
            on_goal = -len(env.goals & nb) * 5
            dist = sum(min(abs(b[0] - g[0]) + abs(b[1] - g[1]) for g in env.goals) for b in nb)
            candidates.append((novelty + on_goal + dist, act))
        if not candidates:
            break
        candidates.sort()
        top_score = candidates[0][0]
        tied = [a for s, a in candidates if s == top_score]
        chosen = prng.choice(tied)
        actions.append(chosen)
        env.step(chosen)
        seen.add((env.player, frozenset(env.boxes)))
    return actions, {"policy": "greedy_baseline"}
