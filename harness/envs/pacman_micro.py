#!/usr/bin/env python3
"""Isolated, pure-Python deterministic Pac-Man Micro environment for open-tas-bench.

Compact 11x13 grid maze with pellets, power pellets, walls, and 2 deterministic chasing ghosts.
Metric: Score (higher is better); also reports pellets cleared, win status, frames.
Agents: random_baseline vs bfs_escape_agent.
"""
from __future__ import annotations

import copy
import datetime as dt
import hashlib
import json
import random
import subprocess
from collections import deque
from pathlib import Path
from typing import Any

try:
    from harness.runner import BaseEnv
except ImportError:
    import abc

    class BaseEnv(abc.ABC):  # type: ignore[no-redef]
        game_id: str
        tick_rate_hz: float
        metric_label: str
        higher_is_better: bool = True

        @abc.abstractmethod
        def reset(self, seed: int = 0, level_id: str = "default") -> Any: ...
        @abc.abstractmethod
        def step(self, action: Any) -> tuple[Any, float, bool, dict[str, Any]]: ...
        @abc.abstractmethod
        def snapshot(self) -> Any: ...
        @abc.abstractmethod
        def restore(self, snap: Any) -> None: ...
        @abc.abstractmethod
        def score(self) -> float: ...
        def state_hash(self) -> str:
            payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
            return "sha256:" + hashlib.sha256(payload).hexdigest()


MAZE_TEMPLATE = [
    "#############",
    "#o....#....o#",
    "#.##.###.##.#",
    "#...........#",
    "#.##.#.#.##.#",
    "#....# #....#",
    "###. ### .###",
    "#.....G.....#",
    "#.##.###.##.#",
    "#o..P...H..o#",
    "#############",
]

DIRS: dict[str, tuple[int, int]] = {
    "U": (-1, 0),
    "L": (0, -1),
    "D": (1, 0),
    "R": (0, 1),
    "STAY": (0, 0),
}
DIR_ORDER = ["U", "L", "D", "R"]


def _bfs_next_step(
    walls: set[tuple[int, int]],
    rows: int,
    cols: int,
    start: tuple[int, int],
    goal: tuple[int, int],
) -> tuple[int, int]:
    if start == goal:
        return start
    q: deque[tuple[tuple[int, int], tuple[int, int] | None]] = deque([(start, None)])
    seen = {start}
    while q:
        pos, first = q.popleft()
        r, c = pos
        for d in DIR_ORDER:
            dr, dc = DIRS[d]
            nr, nc = r + dr, c + dc
            if not (0 <= nr < rows and 0 <= nc < cols) or (nr, nc) in walls or (nr, nc) in seen:
                continue
            nf = (nr, nc) if first is None else first
            if (nr, nc) == goal:
                return nf
            seen.add((nr, nc))
            q.append(((nr, nc), nf))
    return start


def _bfs_dists(
    walls: set[tuple[int, int]],
    rows: int,
    cols: int,
    start: tuple[int, int],
) -> dict[tuple[int, int], int]:
    dists = {start: 0}
    q: deque[tuple[int, int]] = deque([start])
    while q:
        r, c = q.popleft()
        nd = dists[(r, c)] + 1
        for d in DIR_ORDER:
            dr, dc = DIRS[d]
            nr, nc = r + dr, c + dc
            if 0 <= nr < rows and 0 <= nc < cols and (nr, nc) not in walls and (nr, nc) not in dists:
                dists[(nr, nc)] = nd
                q.append((nr, nc))
    return dists


class PacmanMicroEnv(BaseEnv):
    game_id = "pacman_micro"
    tick_rate_hz = 10.0
    metric_label = "Score"
    higher_is_better = True

    def __init__(self) -> None:
        self.level_id = "micro-11x13"
        self.seed = 0
        self.rows = len(MAZE_TEMPLATE)
        self.cols = len(MAZE_TEMPLATE[0])
        self.max_frames = 300
        self.walls: set[tuple[int, int]] = set()
        self.pellets: set[tuple[int, int]] = set()
        self.power_pellets: set[tuple[int, int]] = set()
        self.total_pellets = 0
        self.pac: tuple[int, int] = (9, 4)
        self.pac_dir = "R"
        self.ghosts: list[tuple[int, int]] = []
        self.ghost_spawns: list[tuple[int, int]] = []
        self.fright_timer = 0
        self.frames = 0
        self.total_score = 0
        self.ghosts_eaten = 0
        self.done = False
        self.won = False
        self.lost = False

    def reset(self, level_id: str | int = "micro-11x13", seed: int = 0) -> dict[str, Any]:
        if isinstance(level_id, int) and isinstance(seed, str):
            level_id, seed = seed, level_id
        self.level_id = str(level_id)
        self.seed = int(seed)
        self.rows = len(MAZE_TEMPLATE)
        self.cols = len(MAZE_TEMPLATE[0])
        self.walls = set()
        self.pellets = set()
        self.power_pellets = set()
        self.ghosts = []
        self.ghost_spawns = []
        for r, row in enumerate(MAZE_TEMPLATE):
            for c, ch in enumerate(row):
                if ch == "#":
                    self.walls.add((r, c))
                elif ch == ".":
                    self.pellets.add((r, c))
                elif ch == "o":
                    self.power_pellets.add((r, c))
                elif ch == "P":
                    self.pac = (r, c)
                elif ch in ("G", "H"):
                    self.ghosts.append((r, c))
                    self.ghost_spawns.append((r, c))
        self.total_pellets = len(self.pellets) + len(self.power_pellets)
        self.pac_dir = "R"
        self.fright_timer = 0
        self.frames = 0
        self.total_score = 0
        self.ghosts_eaten = 0
        self.done = False
        self.won = False
        self.lost = False
        return self.observation()

    def legal_actions(self) -> list[str]:
        r, c = self.pac
        acts: list[str] = []
        for d in DIR_ORDER:
            dr, dc = DIRS[d]
            nr, nc = r + dr, c + dc
            if 0 <= nr < self.rows and 0 <= nc < self.cols and (nr, nc) not in self.walls:
                acts.append(d)
        return acts or ["STAY"]

    def _move_ghosts(self, prev_pac: tuple[int, int]) -> None:
        new_ghosts: list[tuple[int, int]] = []
        for idx, gpos in enumerate(self.ghosts):
            # When frightened, ghosts move every other tick
            if self.fright_timer > 0 and self.frames % 2 == 1:
                new_ghosts.append(gpos)
                continue
            if self.fright_timer > 0:
                # Move away from Pac-Man
                best = gpos
                best_d = -1
                pdists = _bfs_dists(self.walls, self.rows, self.cols, self.pac)
                for d in DIR_ORDER:
                    dr, dc = DIRS[d]
                    nr, nc = gpos[0] + dr, gpos[1] + dc
                    if 0 <= nr < self.rows and 0 <= nc < self.cols and (nr, nc) not in self.walls:
                        dist = pdists.get((nr, nc), 0)
                        if dist > best_d:
                            best_d = dist
                            best = (nr, nc)
                new_ghosts.append(best)
            else:
                if idx == 0:
                    target = self.pac
                else:
                    dr, dc = DIRS.get(self.pac_dir, (0, 0))
                    tr = max(0, min(self.rows - 1, self.pac[0] + 2 * dr))
                    tc = max(0, min(self.cols - 1, self.pac[1] + 2 * dc))
                    target = (tr, tc) if (tr, tc) not in self.walls else self.pac
                step_pos = _bfs_next_step(self.walls, self.rows, self.cols, gpos, target)
                new_ghosts.append(step_pos)
        self.ghosts = new_ghosts

    def _check_collisions(self, prev_pac: tuple[int, int], prev_ghosts: list[tuple[int, int]]) -> int:
        bonus = 0
        for idx in range(len(self.ghosts)):
            g = self.ghosts[idx]
            pg = prev_ghosts[idx]
            hit = (g == self.pac) or (g == prev_pac and pg == self.pac)
            if not hit:
                continue
            if self.fright_timer > 0:
                self.ghosts[idx] = self.ghost_spawns[idx]
                self.ghosts_eaten += 1
                bonus += 200
            else:
                self.done = True
                self.lost = True
                return bonus
        return bonus

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self.observation(), 0.0, True, self.info()

        d = str(action).upper()
        if d not in DIRS:
            raise ValueError(f"Unknown direction: {action!r}")

        prev_pac = self.pac
        prev_ghosts = list(self.ghosts)
        dr, dc = DIRS[d]
        nr, nc = self.pac[0] + dr, self.pac[1] + dc
        if 0 <= nr < self.rows and 0 <= nc < self.cols and (nr, nc) not in self.walls:
            self.pac = (nr, nc)
            if d != "STAY":
                self.pac_dir = d

        self.frames += 1
        rew = 0
        if self.pac in self.pellets:
            self.pellets.remove(self.pac)
            rew += 10
        elif self.pac in self.power_pellets:
            self.power_pellets.remove(self.pac)
            self.fright_timer = 16
            rew += 50

        if not self.pellets and not self.power_pellets:
            rew += 500
            self.total_score += rew
            self.done = True
            self.won = True
            return self.observation(), float(rew), True, self.info()

        self._move_ghosts(prev_pac)
        rew += self._check_collisions(prev_pac, prev_ghosts)

        if self.fright_timer > 0:
            self.fright_timer -= 1

        self.total_score += rew
        if self.frames >= self.max_frames and not self.done:
            self.done = True

        return self.observation(), float(rew), self.done, self.info()

    def observation(self) -> dict[str, Any]:
        return {
            "rows": self.rows,
            "cols": self.cols,
            "pac": list(self.pac),
            "ghosts": [list(g) for g in self.ghosts],
            "pellets": sorted([list(p) for p in self.pellets]),
            "power_pellets": sorted([list(p) for p in self.power_pellets]),
            "fright_timer": self.fright_timer,
            "frames": self.frames,
            "score": self.total_score,
            "done": self.done,
        }

    def info(self) -> dict[str, Any]:
        remaining = len(self.pellets) + len(self.power_pellets)
        cleared = self.total_pellets - remaining
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "won": self.won,
            "lost": self.lost,
            "frames": self.frames,
            "total_score": self.total_score,
            "pellets_cleared": cleared,
            "total_pellets": self.total_pellets,
            "ghosts_eaten": self.ghosts_eaten,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "game_id": self.game_id,
            "level_id": self.level_id,
            "seed": self.seed,
            "pac": list(self.pac),
            "pac_dir": self.pac_dir,
            "ghosts": [list(g) for g in self.ghosts],
            "pellets": sorted([list(p) for p in self.pellets]),
            "power_pellets": sorted([list(p) for p in self.power_pellets]),
            "fright_timer": self.fright_timer,
            "frames": self.frames,
            "total_score": self.total_score,
            "ghosts_eaten": self.ghosts_eaten,
            "done": self.done,
            "won": self.won,
            "lost": self.lost,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = str(snap["level_id"])
        self.seed = int(snap["seed"])
        self.pac = (int(snap["pac"][0]), int(snap["pac"][1]))
        self.pac_dir = str(snap["pac_dir"])
        self.ghosts = [(int(g[0]), int(g[1])) for g in snap["ghosts"]]
        self.pellets = {(int(p[0]), int(p[1])) for p in snap["pellets"]}
        self.power_pellets = {(int(p[0]), int(p[1])) for p in snap["power_pellets"]}
        self.fright_timer = int(snap["fright_timer"])
        self.frames = int(snap["frames"])
        self.total_score = int(snap["total_score"])
        self.ghosts_eaten = int(snap["ghosts_eaten"])
        self.done = bool(snap["done"])
        self.won = bool(snap["won"])
        self.lost = bool(snap["lost"])

    def score(self) -> float:
        return float(self.total_score)


def run_random_baseline(level_id: str = "micro-11x13", seed: int = 7) -> tuple[list[str], dict[str, Any]]:
    env = PacmanMicroEnv()
    env.reset(level_id=level_id, seed=seed)
    rng = random.Random(seed * 991 + 5)
    actions: list[str] = []
    while not env.done:
        act = rng.choice(env.legal_actions())
        actions.append(act)
        env.step(act)
    return actions, {"agent_note": "Uniform random legal maze move baseline."}


def run_bfs_escape_agent(level_id: str = "micro-11x13", seed: int = 7) -> tuple[list[str], dict[str, Any]]:
    env = PacmanMicroEnv()
    env.reset(level_id=level_id, seed=seed)
    actions: list[str] = []
    while not env.done:
        legal = env.legal_actions()
        # Precompute ghost BFS distance maps
        ghost_maps = [_bfs_dists(env.walls, env.rows, env.cols, g) for g in env.ghosts]
        targets = set(env.pellets) | set(env.power_pellets)

        def eval_move(d: str) -> tuple[float, float, float, int]:
            dr, dc = DIRS[d]
            np = (env.pac[0] + dr, env.pac[1] + dc)
            if env.fright_timer > 0:
                min_g = 99
            else:
                min_g = min((gm.get(np, 99) for gm in ghost_maps), default=99)
            safe_flag = 1.0 if min_g >= 2 else 0.0
            if not targets:
                pellet_score = 0.0
            else:
                pd = _bfs_dists(env.walls, env.rows, env.cols, np)
                nearest = min(pd.get(t, 99) for t in targets)
                eat_bonus = 2.0 if np in targets else 0.0
                power_bonus = 1.5 if (np in env.power_pellets and min_g <= 4) else 0.0
                pellet_score = -nearest + eat_bonus + power_bonus
            # If threatened, prioritize ghost distance strongly
            danger_score = min(min_g, 5) * 3.0 if env.fright_timer == 0 else 15.0
            if env.fright_timer > 2:
                # Gently reward chasing frightened ghost if close
                gd = min((gm.get(np, 99) for gm in ghost_maps), default=99)
                if gd <= 2:
                    pellet_score += (3 - gd) * 4.0
            return (safe_flag, danger_score + pellet_score, float(min_g), -DIR_ORDER.index(d))

        best = max(legal, key=eval_move)
        actions.append(best)
        env.step(best)
    return actions, {"agent_note": "BFS shortest-path pellet collector with ghost-distance safety escape and power-pellet opportunism."}


def _replay_once(level_id: str, seed: int, actions: list[str]) -> dict[str, Any]:
    env = PacmanMicroEnv()
    env.reset(level_id=level_id, seed=seed)
    done = False
    steps = 0
    last_info = env.info()
    for act in actions:
        if done:
            break
        _, _, done, last_info = env.step(act)
        steps += 1
    return {
        "final_score": env.score(),
        "frames_or_moves": steps,
        "determinism_hash": env.state_hash(),
        "info": last_info,
    }


def _get_commit_sha(root: Path) -> str:
    try:
        res = subprocess.run(["git", "rev-parse", "HEAD"], cwd=root, capture_output=True, text=True, timeout=5, check=False)
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip()
    except Exception:
        pass
    return "0000000000000000000000000000000000000000"


def main() -> int:
    root = Path(__file__).resolve().parent.parent.parent
    runs_dir = root / "submissions" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    commit_sha = _get_commit_sha(root)
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    e = PacmanMicroEnv()
    e.reset("micro-11x13", 7)
    h0 = e.state_hash()
    snap = e.snapshot()
    e.step(e.legal_actions()[0])
    assert e.state_hash() != h0
    e.restore(snap)
    assert e.state_hash() == h0

    level_id, seed = "micro-11x13", 7
    agents = [
        ("random_baseline", "baseline", run_random_baseline),
        ("bfs_escape_agent", "solver", run_bfs_escape_agent),
    ]
    out = []
    for agent_id, tier, fn in agents:
        actions, extra = fn(level_id=level_id, seed=seed)
        r1 = _replay_once(level_id, seed, actions)
        r2 = _replay_once(level_id, seed, actions)
        assert r1["determinism_hash"] == r2["determinism_hash"]
        assert r1["final_score"] == r2["final_score"]
        replay = {
            "schema_version": "1.0",
            "game_id": PacmanMicroEnv.game_id,
            "commit_sha": commit_sha,
            "level_id": level_id,
            "rng_seed": seed,
            "tick_rate_hz": PacmanMicroEnv.tick_rate_hz,
            "actions": actions,
            "final_score": r1["final_score"],
            "frames_or_moves": r1["frames_or_moves"],
            "metric_label": PacmanMicroEnv.metric_label,
            "higher_is_better": PacmanMicroEnv.higher_is_better,
            "determinism_hash": r1["determinism_hash"],
            "agent_id": agent_id,
            "agent_tier": tier,
            "verified_at": now_iso,
            "verified_double_run": True,
            "notes": extra.get("agent_note", ""),
            "extra": {**r1["info"], **extra},
        }
        name = f"pacman_micro_{level_id}_s{seed}_{agent_id}.json"
        (runs_dir / name).write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
        out.append({
            "file": f"submissions/runs/{name}",
            "agent_id": agent_id,
            "score": r1["final_score"],
            "pellets_cleared": r1["info"]["pellets_cleared"],
            "total_pellets": r1["info"]["total_pellets"],
            "won": r1["info"]["won"],
            "frames": r1["frames_or_moves"],
            "hash": r1["determinism_hash"],
        })
    print(json.dumps(out, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
