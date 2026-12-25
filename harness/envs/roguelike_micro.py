"""Deterministic turn-based dungeon key/enemy/exit clear (Batch K).

Pure stdlib Python. Minimize turns to collect all keys and step onto the
unlocked exit door E alive.
"""
from __future__ import annotations

import copy
import heapq
from typing import Any

from harness.runner import BaseEnv

DUNGEON_MAP: list[str] = [
    "###########",
    "#@..#k...E#",
    "#.#.#.#.###",
    "#.#g#.#...#",
    "#S#...#o#.#",
    "#.##.##.#.#",
    "#..+....#k#",
    "#g#.....#.#",
    "###########",
]

DIRS: dict[str, tuple[int, int]] = {
    "U": (0, -1),
    "D": (0, 1),
    "L": (-1, 0),
    "R": (1, 0),
    "W": (0, 0),
}

MAX_TURNS = 100


def _parse_map() -> dict[str, Any]:
    walls: set[tuple[int, int]] = set()
    keys: list[tuple[int, int]] = []
    potions: list[tuple[int, int]] = []
    swords: list[tuple[int, int]] = []
    enemies: list[dict[str, Any]] = []
    start = (1, 1)
    exit_pos = (9, 1)
    eid = 1
    for y, row in enumerate(DUNGEON_MAP):
        for x, ch in enumerate(row):
            if ch == "#":
                walls.add((x, y))
            elif ch == "@":
                start = (x, y)
            elif ch == "E":
                exit_pos = (x, y)
            elif ch == "k":
                keys.append((x, y))
            elif ch == "+":
                potions.append((x, y))
            elif ch == "S":
                swords.append((x, y))
            elif ch == "g":
                enemies.append({"id": eid, "kind": "goblin", "x": x, "y": y, "hp": 12, "atk": 4, "aggro": 2})
                eid += 1
            elif ch == "o":
                enemies.append({"id": eid, "kind": "orc", "x": x, "y": y, "hp": 22, "atk": 6, "aggro": 2})
                eid += 1
    return {
        "w": len(DUNGEON_MAP[0]),
        "h": len(DUNGEON_MAP),
        "walls": sorted(walls),
        "start": start,
        "exit_pos": exit_pos,
        "keys": keys,
        "potions": potions,
        "swords": swords,
        "enemies": enemies,
    }


MAP_DATA = _parse_map()
WALL_SET = set(MAP_DATA["walls"])


class RoguelikeMicroEnv(BaseEnv):
    game_id = "roguelike_micro"
    tick_rate_hz = 1.0
    metric_label = "turns"
    higher_is_better = False

    def __init__(self) -> None:
        self.reset()

    def reset(self, seed: int = 0, level_id: str = "crypt-11x9") -> dict[str, Any]:
        self.seed = int(seed)
        self.level_id = level_id
        self.px, self.py = MAP_DATA["start"]
        self.exit_pos = MAP_DATA["exit_pos"]
        self.hp = 20
        self.max_hp = 24
        self.atk = 5
        self.turn = 0
        self.keys_left = list(MAP_DATA["keys"])
        self.total_keys = len(self.keys_left)
        self.potions_left = list(MAP_DATA["potions"])
        self.swords_left = list(MAP_DATA["swords"])
        self.enemies = copy.deepcopy(MAP_DATA["enemies"])
        self.kills = 0
        self.cleared = False
        self.alive = True
        self.done = False
        return self._obs()

    def _obs(self) -> dict[str, Any]:
        return {
            "turn": self.turn,
            "pos": [self.px, self.py],
            "hp": self.hp,
            "atk": self.atk,
            "keys_remaining": len(self.keys_left),
            "enemies_alive": len(self.enemies),
            "cleared": self.cleared,
        }

    def _enemy_at(self, x: int, y: int) -> dict[str, Any] | None:
        for e in self.enemies:
            if e["x"] == x and e["y"] == y:
                return e
        return None

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self._obs(), 0.0, True, self._info()

        act = str(action) if str(action) in DIRS else "W"
        dx, dy = DIRS[act]
        nx, ny = self.px + dx, self.py + dy
        reward = -1.0

        # Player turn
        if (dx != 0 or dy != 0) and (nx, ny) not in WALL_SET:
            enemy = self._enemy_at(nx, ny)
            if enemy is not None:
                enemy["hp"] -= self.atk
                if enemy["hp"] <= 0:
                    self.enemies = [e for e in self.enemies if e["id"] != enemy["id"]]
                    self.kills += 1
                    reward += 5.0
                else:
                    self.hp -= enemy["atk"]
            else:
                self.px, self.py = nx, ny
                if (nx, ny) in self.keys_left:
                    self.keys_left.remove((nx, ny))
                    reward += 25.0
                if (nx, ny) in self.potions_left:
                    self.potions_left.remove((nx, ny))
                    self.hp = min(self.max_hp, self.hp + 12)
                    reward += 6.0
                if (nx, ny) in self.swords_left:
                    self.swords_left.remove((nx, ny))
                    self.atk += 5
                    reward += 8.0
                if (nx, ny) == self.exit_pos and len(self.keys_left) == 0:
                    self.cleared = True
                    self.done = True
                    reward += 100.0

        self.turn += 1

        # Enemy turn (only if player still alive and not exited)
        if not self.done and self.hp > 0:
            occupied = {(e["x"], e["y"]) for e in self.enemies}
            for e in self.enemies:
                dist = abs(e["x"] - self.px) + abs(e["y"] - self.py)
                if dist == 1:
                    self.hp -= e["atk"]
                elif dist <= e["aggro"]:
                    # Deterministic greedy step toward player
                    candidates = []
                    for mdx, mdy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        ex, ey = e["x"] + mdx, e["y"] + mdy
                        if (ex, ey) in WALL_SET or (ex, ey) == (self.px, self.py) or (ex, ey) in occupied:
                            continue
                        nd = abs(ex - self.px) + abs(ey - self.py)
                        if nd < dist:
                            candidates.append((nd, ex, ey))
                    if candidates:
                        candidates.sort()
                        _, ex, ey = candidates[0]
                        occupied.discard((e["x"], e["y"]))
                        e["x"], e["y"] = ex, ey
                        occupied.add((ex, ey))

        if self.hp <= 0:
            self.hp = 0
            self.alive = False
            self.done = True
            reward -= 100.0
        elif not self.done and self.turn >= MAX_TURNS:
            self.done = True

        return self._obs(), reward, self.done, self._info()

    def _info(self) -> dict[str, Any]:
        return {
            "cleared": self.cleared,
            "alive": self.alive,
            "turns": self.turn,
            "hp": self.hp,
            "atk": self.atk,
            "keys_collected": self.total_keys - len(self.keys_left),
            "total_keys": self.total_keys,
            "kills": self.kills,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "px": self.px,
            "py": self.py,
            "hp": self.hp,
            "max_hp": self.max_hp,
            "atk": self.atk,
            "turn": self.turn,
            "keys_left": [list(k) for k in self.keys_left],
            "potions_left": [list(p) for p in self.potions_left],
            "swords_left": [list(s) for s in self.swords_left],
            "enemies": copy.deepcopy(self.enemies),
            "kills": self.kills,
            "cleared": self.cleared,
            "alive": self.alive,
            "done": self.done,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = snap["level_id"]
        self.seed = snap["seed"]
        self.px = snap["px"]
        self.py = snap["py"]
        self.hp = snap["hp"]
        self.max_hp = snap["max_hp"]
        self.atk = snap["atk"]
        self.turn = snap["turn"]
        self.keys_left = [tuple(k) for k in snap["keys_left"]]
        self.potions_left = [tuple(p) for p in snap["potions_left"]]
        self.swords_left = [tuple(s) for s in snap["swords_left"]]
        self.enemies = copy.deepcopy(snap["enemies"])
        self.kills = snap["kills"]
        self.cleared = snap["cleared"]
        self.alive = snap["alive"]
        self.done = snap["done"]

    def score(self) -> float:
        if self.cleared:
            return float(self.turn)
        dist = abs(self.px - self.exit_pos[0]) + abs(self.py - self.exit_pos[1])
        return float(1000 + len(self.keys_left) * 200 + dist + (300 if not self.alive else 0))


def _state_key(env: RoguelikeMicroEnv) -> tuple[Any, ...]:
    return (
        env.px,
        env.py,
        env.hp,
        env.atk,
        tuple(env.keys_left),
        tuple(env.potions_left),
        tuple(env.swords_left),
        tuple((e["id"], e["x"], e["y"], e["hp"]) for e in env.enemies),
    )


def _heuristic(env: RoguelikeMicroEnv) -> int:
    if not env.keys_left:
        return abs(env.px - env.exit_pos[0]) + abs(env.py - env.exit_pos[1])
    best = 999
    for kx, ky in env.keys_left:
        d = abs(env.px - kx) + abs(env.py - ky) + abs(kx - env.exit_pos[0]) + abs(ky - env.exit_pos[1])
        if d < best:
            best = d
    return best


def run_greedy_bfs_baseline(level_id: str = "crypt-11x9", seed: int = 0) -> tuple[list[str], dict[str, Any]]:
    """Naive wall-only shortest-path baseline ignoring sword/potion/combat."""
    env = RoguelikeMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []

    def bfs_next(start: tuple[int, int], goal: tuple[int, int]) -> str:
        from collections import deque
        q = deque([(start, [])])
        seen = {start}
        while q:
            (x, y), path = q.popleft()
            if (x, y) == goal:
                return path[0] if path else "W"
            for act in ("U", "D", "L", "R"):
                dx, dy = DIRS[act]
                nx, ny = x + dx, y + dy
                if (nx, ny) not in WALL_SET and (nx, ny) not in seen:
                    seen.add((nx, ny))
                    q.append(((nx, ny), path + [act]))
        return "W"

    for _ in range(MAX_TURNS):
        if env.done:
            break
        if env.keys_left:
            target = min(env.keys_left, key=lambda k: abs(k[0] - env.px) + abs(k[1] - env.py))
        else:
            target = env.exit_pos
        act = bfs_next((env.px, env.py), target)
        actions.append(act)
        env.step(act)
    return actions, {"strategy": "naive_nearest_key_bfs"}


def run_astar_dungeon_solver(level_id: str = "crypt-11x9", seed: int = 0) -> tuple[list[str], dict[str, Any]]:
    """Exact A* state-space solver minimizing turns to unlock and exit alive."""
    env = RoguelikeMicroEnv()
    env.reset(seed=seed, level_id=level_id)

    start_snap = env.snapshot()
    start_key = _state_key(env)
    pq: list[tuple[int, int, int, list[str], dict[str, Any]]] = [
        (_heuristic(env), 0, 0, [], start_snap)
    ]
    best_g: dict[tuple[Any, ...], int] = {start_key: 0}
    counter = 1
    expanded = 0

    while pq and expanded < 25000:
        _, g, _, path, snap = heapq.heappop(pq)
        expanded += 1
        env.restore(snap)
        if env.cleared:
            return path, {"strategy": "exact_astar_state_space", "expanded": expanded}
        if not env.alive or g >= MAX_TURNS:
            continue

        for act in ("U", "D", "L", "R"):
            env.restore(snap)
            px0, py0 = env.px, env.py
            hp0 = env.hp
            kills0 = env.kills
            env.step(act)
            if not env.alive:
                continue
            # Skip pure wall bumps that didn't fight or change state
            if env.px == px0 and env.py == py0 and env.hp == hp0 and env.kills == kills0:
                continue
            ng = g + 1
            key = _state_key(env)
            if key not in best_g or ng < best_g[key]:
                best_g[key] = ng
                f = ng + _heuristic(env)
                heapq.heappush(pq, (f, ng, counter, path + [act], env.snapshot()))
                counter += 1

    return run_greedy_bfs_baseline(level_id=level_id, seed=seed)
