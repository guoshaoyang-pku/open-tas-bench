#!/usr/bin/env python3
"""Deterministic Bomberman Micro (grid bomb placement, chain blasts, enemy clear)."""
from __future__ import annotations

import hashlib
import json
import random
from collections import deque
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


GRID_W = 11
GRID_H = 9
BOMB_FUSE = 10
BLAST_RADIUS = 2
MAX_BOMBS = 2
ENEMY_MOVE_EVERY = 3
VALID_ACTIONS = ("up", "down", "left", "right", "bomb", "noop")
DIRS: dict[str, tuple[int, int]] = {
    "up": (0, -1),
    "down": (0, 1),
    "left": (-1, 0),
    "right": (1, 0),
}
DIR_LIST = ((1, 0), (-1, 0), (0, 1), (0, -1))


def _is_wall(x: int, y: int) -> bool:
    if x <= 0 or x >= GRID_W - 1 or y <= 0 or y >= GRID_H - 1:
        return True
    return (x % 2 == 0) and (y % 2 == 0)


class BombermanMicroEnv(BaseEnv):
    """Deterministic grid Bomberman micro with crates, chain blasts, and patrolling enemies."""

    game_id: str = "bomberman_micro"
    tick_rate_hz: float = 10.0
    metric_label: str = "score"
    higher_is_better: bool = True

    def __init__(self, max_ticks: int = 300) -> None:
        self.max_ticks = max_ticks
        self.rng_seed: int = 0
        self.level_id: str = "arena-11x9"
        self.px: int = 1
        self.py: int = 1
        self.crates: set[tuple[int, int]] = set()
        self.bombs: list[dict[str, int]] = []
        self.enemies: list[dict[str, Any]] = []
        self.last_blast: list[list[int]] = []
        self.ticks: int = 0
        self.crates_broken: int = 0
        self.enemies_cleared: int = 0
        self.points: int = 0
        self.alive: bool = True
        self.wave_cleared: bool = False
        self.done: bool = False
        self.reset(seed=0, level_id="arena-11x9")

    def reset(self, seed: int = 0, level_id: str = "arena-11x9") -> dict[str, Any]:
        self.rng_seed = int(seed)
        self.level_id = str(level_id)
        self.px = 1
        self.py = 1
        rng = random.Random(self.rng_seed * 1000003 + 7919)

        # Spawn 4 enemies in open corner/edge regions
        enemy_spawns = [
            (GRID_W - 2, 1, -1, 0),
            (GRID_W - 2, GRID_H - 2, 0, -1),
            (1, GRID_H - 2, 1, 0),
            (5, 3, 1, 0),
        ]
        self.enemies = [
            {"id": i, "x": ex, "y": ey, "dx": dx, "dy": dy}
            for i, (ex, ey, dx, dy) in enumerate(enemy_spawns)
        ]

        # Keep spawn & enemy safe zones clear
        reserved = {(1, 1), (2, 1), (1, 2)}
        for e in self.enemies:
            reserved.add((e["x"], e["y"]))
            for ddx, ddy in DIR_LIST:
                nx, ny = e["x"] + ddx, e["y"] + ddy
                if not _is_wall(nx, ny):
                    reserved.add((nx, ny))
                    break

        self.crates = set()
        for y in range(1, GRID_H - 1):
            for x in range(1, GRID_W - 1):
                if _is_wall(x, y) or (x, y) in reserved:
                    continue
                if rng.random() < 0.42:
                    self.crates.add((x, y))

        self.bombs = []
        self.last_blast = []
        self.ticks = 0
        self.crates_broken = 0
        self.enemies_cleared = 0
        self.points = 0
        self.alive = True
        self.wave_cleared = False
        self.done = False
        return self._obs()

    def _bomb_at(self, x: int, y: int) -> dict[str, int] | None:
        for b in self.bombs:
            if b["x"] == x and b["y"] == y:
                return b
        return None

    def _compute_blast(self, bx: int, by: int, crates: set[tuple[int, int]] | None = None) -> tuple[set[tuple[int, int]], set[tuple[int, int]]]:
        cset = self.crates if crates is None else crates
        cells: set[tuple[int, int]] = {(bx, by)}
        hit_crates: set[tuple[int, int]] = set()
        for dx, dy in DIR_LIST:
            for r in range(1, BLAST_RADIUS + 1):
                nx, ny = bx + dx * r, by + dy * r
                if _is_wall(nx, ny):
                    break
                cells.add((nx, ny))
                if (nx, ny) in cset:
                    hit_crates.add((nx, ny))
                    break
        return cells, hit_crates

    def _detonate_ready(self) -> None:
        exploding = [b for b in self.bombs if b["fuse"] <= 0]
        if not exploding:
            self.last_blast = []
            return
        blast_cells: set[tuple[int, int]] = set()
        broken_crates: set[tuple[int, int]] = set()
        processed: set[tuple[int, int]] = set()
        q: deque[dict[str, int]] = deque(exploding)

        while q:
            b = q.popleft()
            pos = (b["x"], b["y"])
            if pos in processed:
                continue
            processed.add(pos)
            cells, hit_c = self._compute_blast(b["x"], b["y"])
            blast_cells |= cells
            broken_crates |= hit_c
            # Chain-react any other bomb caught in blast
            for other in self.bombs:
                opos = (other["x"], other["y"])
                if opos not in processed and opos in cells:
                    other["fuse"] = 0
                    q.append(other)

        self.bombs = [b for b in self.bombs if (b["x"], b["y"]) not in processed]
        self.last_blast = sorted([x, y] for x, y in blast_cells)

        for c in sorted(broken_crates):
            if c in self.crates:
                self.crates.remove(c)
                self.crates_broken += 1
                self.points += 10

        kept_enemies: list[dict[str, Any]] = []
        for e in self.enemies:
            if (e["x"], e["y"]) in blast_cells:
                self.enemies_cleared += 1
                self.points += 100
            else:
                kept_enemies.append(e)
        self.enemies = kept_enemies

        if (self.px, self.py) in blast_cells:
            self.alive = False
            self.done = True

    def _is_blocked_for_move(self, x: int, y: int) -> bool:
        if _is_wall(x, y) or (x, y) in self.crates:
            return True
        if self._bomb_at(x, y) is not None:
            return True
        return False

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self._obs(), 0.0, True, self._info()
        act = str(action).lower()
        if act not in VALID_ACTIONS:
            raise ValueError(f"Invalid action '{action}'. Expected one of {VALID_ACTIONS}.")

        self.ticks += 1
        prev_points = self.points

        # Player action
        if act in DIRS:
            dx, dy = DIRS[act]
            nx, ny = self.px + dx, self.py + dy
            if not self._is_blocked_for_move(nx, ny):
                self.px, self.py = nx, ny
        elif act == "bomb":
            if len(self.bombs) < MAX_BOMBS and self._bomb_at(self.px, self.py) is None:
                self.bombs.append({"x": self.px, "y": self.py, "fuse": BOMB_FUSE})

        # Tick bombs & detonate
        for b in self.bombs:
            b["fuse"] -= 1
        self._detonate_ready()

        # Move enemies deterministically
        if self.alive and self.ticks % ENEMY_MOVE_EVERY == 0:
            for e in self.enemies:
                nx, ny = e["x"] + e["dx"], e["y"] + e["dy"]
                if self._is_blocked_for_move(nx, ny):
                    # Try reverse, then perpendiculars
                    candidates = [
                        (-e["dx"], -e["dy"]),
                        (-e["dy"], e["dx"]),
                        (e["dy"], -e["dx"]),
                    ]
                    moved = False
                    for cdx, cdy in candidates:
                        tx, ty = e["x"] + cdx, e["y"] + cdy
                        if not self._is_blocked_for_move(tx, ty):
                            e["dx"], e["dy"] = cdx, cdy
                            e["x"], e["y"] = tx, ty
                            moved = True
                            break
                    if not moved:
                        e["dx"], e["dy"] = -e["dx"], -e["dy"]
                else:
                    e["x"], e["y"] = nx, ny

        # Check enemy contact
        if self.alive:
            for e in self.enemies:
                if e["x"] == self.px and e["y"] == self.py:
                    self.alive = False
                    self.done = True
                    break

        # Wave clear
        if self.alive and not self.enemies:
            self.wave_cleared = True
            self.points += 500
            self.done = True

        if self.ticks >= self.max_ticks:
            self.done = True

        reward = float(self.points - prev_points) if self.alive else -50.0
        return self._obs(), reward, self.done, self._info()

    def score(self) -> float:
        return float(self.points)

    def _obs(self) -> dict[str, Any]:
        return {
            "ticks": self.ticks,
            "player": [self.px, self.py],
            "enemies_remaining": len(self.enemies),
            "crates_remaining": len(self.crates),
            "bombs": [dict(b) for b in self.bombs],
            "points": self.points,
            "alive": self.alive,
            "wave_cleared": self.wave_cleared,
        }

    def _info(self) -> dict[str, Any]:
        return {
            "ticks": self.ticks,
            "clear_frames": self.ticks if self.wave_cleared else None,
            "wave_cleared": self.wave_cleared,
            "alive": self.alive,
            "enemies_cleared": self.enemies_cleared,
            "enemies_remaining": len(self.enemies),
            "crates_broken": self.crates_broken,
            "points": self.points,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "rng_seed": self.rng_seed,
            "level_id": self.level_id,
            "px": self.px,
            "py": self.py,
            "crates": sorted([x, y] for x, y in self.crates),
            "bombs": [dict(b) for b in self.bombs],
            "enemies": [dict(e) for e in self.enemies],
            "last_blast": [list(p) for p in self.last_blast],
            "ticks": self.ticks,
            "crates_broken": self.crates_broken,
            "enemies_cleared": self.enemies_cleared,
            "points": self.points,
            "alive": self.alive,
            "wave_cleared": self.wave_cleared,
            "done": self.done,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.rng_seed = int(snap["rng_seed"])
        self.level_id = str(snap["level_id"])
        self.px = int(snap["px"])
        self.py = int(snap["py"])
        self.crates = {(int(x), int(y)) for x, y in snap["crates"]}
        self.bombs = [dict(b) for b in snap["bombs"]]
        self.enemies = [dict(e) for e in snap["enemies"]]
        self.last_blast = [list(p) for p in snap["last_blast"]]
        self.ticks = int(snap["ticks"])
        self.crates_broken = int(snap["crates_broken"])
        self.enemies_cleared = int(snap["enemies_cleared"])
        self.points = int(snap["points"])
        self.alive = bool(snap["alive"])
        self.wave_cleared = bool(snap["wave_cleared"])
        self.done = bool(snap["done"])


def random_walk_bomb_baseline(level_id: str = "arena-11x9", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    """Seeded random walk that periodically drops bombs without checking escape routes."""
    env = BombermanMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    rng = random.Random(seed * 997 + 13)
    actions: list[str] = []
    while not env.done:
        if env.ticks % 8 == 0 and len(env.bombs) < MAX_BOMBS:
            act = "bomb"
        else:
            act = rng.choice(["up", "down", "left", "right"])
        actions.append(act)
        env.step(act)
    return actions, {"agent": "random_walk_bomb_baseline", "policy": "seeded random walk + periodic blind bombs"}


def _danger_cells(env: BombermanMicroEnv, extra_bomb: tuple[int, int] | None = None) -> set[tuple[int, int]]:
    danger: set[tuple[int, int]] = set()
    for b in env.bombs:
        cells, _ = env._compute_blast(b["x"], b["y"])
        danger |= cells
    if extra_bomb is not None:
        cells, _ = env._compute_blast(extra_bomb[0], extra_bomb[1])
        danger |= cells
    return danger


def _enemy_risk(env: BombermanMicroEnv, x: int, y: int) -> bool:
    for e in env.enemies:
        if abs(e["x"] - x) + abs(e["y"] - y) <= 1:
            return True
    return False


def _bfs_next_action(
    env: BombermanMicroEnv,
    start: tuple[int, int],
    goal_fn: Any,
    avoid: set[tuple[int, int]] | None = None,
    extra_blocked: set[tuple[int, int]] | None = None,
) -> tuple[str | None, tuple[int, int] | None]:
    q: deque[tuple[int, int, str | None]] = deque([(start[0], start[1], None)])
    seen: set[tuple[int, int]] = {start}
    while q:
        x, y, first = q.popleft()
        if (x, y) != start and goal_fn(x, y):
            return first, (x, y)
        for act in ("up", "down", "left", "right"):
            dx, dy = DIRS[act]
            nx, ny = x + dx, y + dy
            if (nx, ny) in seen:
                continue
            if env._is_blocked_for_move(nx, ny):
                continue
            if extra_blocked and (nx, ny) in extra_blocked:
                continue
            if avoid and (nx, ny) in avoid:
                continue
            seen.add((nx, ny))
            q.append((nx, ny, act if first is None else first))
    return None, None


def _has_escape(env: BombermanMicroEnv, bx: int, by: int) -> bool:
    danger = _danger_cells(env, extra_bomb=(bx, by))
    act, _ = _bfs_next_action(
        env,
        (bx, by),
        goal_fn=lambda x, y: (x, y) not in danger and not _enemy_risk(env, x, y),
        avoid=None,
    )
    return act is not None


def _bomb_hits_target(env: BombermanMicroEnv, bx: int, by: int) -> tuple[int, int]:
    cells, hit_crates = env._compute_blast(bx, by)
    enemy_hits = sum(1 for e in env.enemies if (e["x"], e["y"]) in cells)
    return enemy_hits, len(hit_crates)


def safe_bfs_bomber_agent(level_id: str = "arena-11x9", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    """Safety-first BFS bomber: escapes active blasts, plants bombs only with verified escape."""
    env = BombermanMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []

    while not env.done:
        px, py = env.px, env.py
        danger = _danger_cells(env)
        act = "noop"

        if (px, py) in danger:
            # Escape blast immediately
            esc_act, _ = _bfs_next_action(
                env,
                (px, py),
                goal_fn=lambda x, y: (x, y) not in danger and not _enemy_risk(env, x, y),
            )
            if esc_act is None:
                esc_act, _ = _bfs_next_action(
                    env,
                    (px, py),
                    goal_fn=lambda x, y: (x, y) not in danger,
                )
            act = esc_act or "noop"
        elif _enemy_risk(env, px, py):
            # Step away from adjacent enemy, or drop bomb if safe escape exists
            esc_act, _ = _bfs_next_action(
                env,
                (px, py),
                goal_fn=lambda x, y: (x, y) not in danger and not _enemy_risk(env, x, y),
                avoid=danger,
            )
            if len(env.bombs) < MAX_BOMBS and env._bomb_at(px, py) is None and _has_escape(env, px, py):
                eh, _ = _bomb_hits_target(env, px, py)
                if eh > 0:
                    act = "bomb"
                else:
                    act = esc_act or "noop"
            else:
                act = esc_act or "noop"
        else:
            # Check if placing a bomb right here is worthwhile and safe
            eh, ch = _bomb_hits_target(env, px, py)
            if (eh > 0 or ch > 0) and len(env.bombs) < MAX_BOMBS and env._bomb_at(px, py) is None and _has_escape(env, px, py):
                # Prefer waiting to bomb if no active bomb is already clearing the same target
                if eh > 0 or not env.bombs:
                    act = "bomb"
            if act == "noop":
                # Move toward nearest enemy-blast spot first, then crate-blast spot
                if env.bombs:
                    # Wait safely outside blast zones
                    act = "noop"
                else:
                    nav_act, _ = _bfs_next_action(
                        env,
                        (px, py),
                        goal_fn=lambda x, y: _bomb_hits_target(env, x, y)[0] > 0 and _has_escape(env, x, y),
                        avoid=danger,
                    )
                    if nav_act is None:
                        nav_act, _ = _bfs_next_action(
                            env,
                            (px, py),
                            goal_fn=lambda x, y: _bomb_hits_target(env, x, y)[1] > 0 and _has_escape(env, x, y),
                            avoid=danger,
                        )
                    if nav_act is not None:
                        dx, dy = DIRS[nav_act]
                        if (px + dx, py + dy) not in danger and not _enemy_risk(env, px + dx, py + dy):
                            act = nav_act
        actions.append(act)
        env.step(act)
    return actions, {"agent": "safe_bfs_bomber_agent", "policy": "danger-map escape BFS + safe bomb-spot targeting"}


if __name__ == "__main__":
    a1, _ = random_walk_bomb_baseline()
    a2, _ = safe_bfs_bomber_agent()
    print(f"bomberman_micro: baseline={len(a1)} ticks, solver={len(a2)} ticks")
