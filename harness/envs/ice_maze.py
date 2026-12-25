#!/usr/bin/env python3
"""Deterministic Ice Maze (10x10 sliding-on-ice puzzle with rocks & goal).

Usage:
    python3 harness/envs/ice_maze.py --run-all
    python3 harness/envs/ice_maze.py --verify-all
"""
from __future__ import annotations

import argparse
import collections
import datetime as dt
import hashlib
import json
import random
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

try:
    from harness.runner import BaseEnv
except Exception:  # pragma: no cover
    class BaseEnv:  # type: ignore[no-redef]
        game_id: str
        tick_rate_hz: float
        metric_label: str
        higher_is_better: bool = False

        def state_hash(self) -> str:
            payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
            return "sha256:" + hashlib.sha256(payload).hexdigest()

RUNS_DIR = ROOT / "submissions" / "runs"

DIRS: dict[str, tuple[int, int]] = {
    "U": (-1, 0),
    "D": (1, 0),
    "L": (0, -1),
    "R": (0, 1),
}
DIR_ORDER = ("U", "D", "L", "R")

# Legend: '.' = ice, '#' = rock, 'S' = start, 'G' = goal
# On ice, the player slides until hitting a rock/wall or stopping on the goal.
LEVELS: dict[str, list[str]] = {
    "ice-01": [
        "S..#......",
        "......#...",
        ".#......#.",
        "....#.....",
        "........#.",
        "..#..#....",
        ".......#..",
        ".#..#.....",
        ".........#",
        "....#...G.",
    ],
    "ice-02": [
        "S...#.....",
        ".#......#.",
        ".....#....",
        "..#....#..",
        "......#...",
        ".#..#.....",
        "........#.",
        "...#..#...",
        "#........#",
        "....#..#.G",
    ],
    "ice-03": [
        "S.#....#..",
        "....#.....",
        ".#......#.",
        "......#...",
        "..#....#..",
        "....#.....",
        ".#....#...",
        "........#.",
        "...#..#...",
        "#.....#..G",
    ],
}


def _parse_level(level_id: str) -> tuple[int, int, set[tuple[int, int]], tuple[int, int], tuple[int, int]]:
    rows = LEVELS[level_id]
    h = len(rows)
    w = len(rows[0])
    rocks: set[tuple[int, int]] = set()
    start = (0, 0)
    goal = (h - 1, w - 1)
    for r, row in enumerate(rows):
        for c, ch in enumerate(row):
            if ch == "#":
                rocks.add((r, c))
            elif ch == "S":
                start = (r, c)
            elif ch == "G":
                goal = (r, c)
    return h, w, rocks, start, goal


def _slide(pos: tuple[int, int], direction: str, h: int, w: int, rocks: set[tuple[int, int]], goal: tuple[int, int]) -> tuple[int, int]:
    r, c = pos
    dr, dc = DIRS[direction]
    while True:
        nr, nc = r + dr, c + dc
        if not (0 <= nr < h and 0 <= nc < w) or (nr, nc) in rocks:
            break
        r, c = nr, nc
        if (r, c) == goal:
            break
    return (r, c)


class IceMazeEnv(BaseEnv):
    game_id = "ice_maze"
    tick_rate_hz = 1.0
    metric_label = "slides"
    higher_is_better = False

    def __init__(self, max_moves: int = 80) -> None:
        self.max_moves = max_moves
        self.level_id = "ice-01"
        self.seed = 0
        self.h = 10
        self.w = 10
        self.rocks: set[tuple[int, int]] = set()
        self.start = (0, 0)
        self.goal = (9, 9)
        self.pos = (0, 0)
        self.moves = 0
        self.solved = False
        self.reset(level_id="ice-01", seed=0)

    def reset(self, level_id: str = "ice-01", seed: int = 0) -> dict[str, Any]:
        if level_id not in LEVELS:
            raise ValueError(f"Unknown level_id={level_id!r}. Available: {sorted(LEVELS)}")
        self.level_id = level_id
        self.seed = int(seed)
        self.h, self.w, self.rocks, self.start, self.goal = _parse_level(level_id)
        self.pos = self.start
        self.moves = 0
        self.solved = self.pos == self.goal
        return self._obs()

    def _obs(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "pos": list(self.pos),
            "goal": list(self.goal),
            "moves": self.moves,
            "solved": self.solved,
        }

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.solved or self.moves >= self.max_moves:
            return self._obs(), 0.0, True, {"solved": self.solved, "moved": False, "moves": self.moves}
        d = str(action).upper()
        if d not in DIRS:
            raise ValueError(f"Invalid direction: {action!r}")
        old = self.pos
        new = _slide(old, d, self.h, self.w, self.rocks, self.goal)
        moved = new != old
        self.pos = new
        self.moves += 1
        self.solved = self.pos == self.goal
        reward = 99.0 if self.solved else (-1.0 if moved else -1.5)
        done = self.solved or self.moves >= self.max_moves
        return self._obs(), reward, done, {"solved": self.solved, "moved": moved, "dir": d, "from": list(old), "to": list(new), "moves": self.moves}

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "pos": list(self.pos),
            "goal": list(self.goal),
            "moves": self.moves,
            "solved": self.solved,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = str(snap["level_id"])
        self.seed = int(snap["seed"])
        self.h, self.w, self.rocks, self.start, self.goal = _parse_level(self.level_id)
        self.pos = (int(snap["pos"][0]), int(snap["pos"][1]))
        self.moves = int(snap["moves"])
        self.solved = bool(snap["solved"])

    def score(self) -> float:
        return float(self.moves) if self.solved else float(self.moves + 1000)

    def state_hash(self) -> str:
        payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
        return "sha256:" + hashlib.sha256(payload).hexdigest()


def bfs_optimal_solver(level_id: str = "ice-01", seed: int = 0) -> tuple[list[str], dict[str, Any]]:
    t0 = time.perf_counter()
    h, w, rocks, start, goal = _parse_level(level_id)
    if start == goal:
        return [], {"solved": True, "nodes_expanded": 0, "optimal_slides": 0, "elapsed_ms": 0.0}
    q: collections.deque[tuple[int, int]] = collections.deque([start])
    parent: dict[tuple[int, int], tuple[tuple[int, int] | None, str | None]] = {start: (None, None)}
    expanded = 0
    found = False
    while q:
        cur = q.popleft()
        expanded += 1
        for d in DIR_ORDER:
            nxt = _slide(cur, d, h, w, rocks, goal)
            if nxt in parent:
                continue
            parent[nxt] = (cur, d)
            if nxt == goal:
                found = True
                break
            q.append(nxt)
        if found:
            break
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    if not found:
        return [], {"solved": False, "nodes_expanded": expanded, "visited_states": len(parent), "elapsed_ms": round(elapsed_ms, 2)}
    path: list[str] = []
    cur_p: tuple[int, int] | None = goal
    while cur_p is not None and parent[cur_p][0] is not None:
        prev_p, d = parent[cur_p]
        assert d is not None
        path.append(d)
        cur_p = prev_p
    path.reverse()
    return path, {"solved": True, "nodes_expanded": expanded, "visited_states": len(parent), "optimal_slides": len(path), "elapsed_ms": round(elapsed_ms, 2)}


def greedy_baseline(level_id: str = "ice-01", seed: int = 0, max_moves: int = 60) -> tuple[list[str], dict[str, Any]]:
    t0 = time.perf_counter()
    rng = random.Random(seed)
    env = IceMazeEnv(max_moves=max_moves)
    env.reset(level_id=level_id, seed=seed)
    visited = {env.pos}
    actions: list[str] = []
    for _ in range(max_moves):
        if env.solved:
            break
        cands: list[tuple[int, int, str]] = []
        for d in DIR_ORDER:
            nxt = _slide(env.pos, d, env.h, env.w, env.rocks, env.goal)
            if nxt == env.pos or nxt in visited:
                continue
            dist = abs(nxt[0] - env.goal[0]) + abs(nxt[1] - env.goal[1])
            cands.append((dist, rng.randint(0, 9999), d))
        if not cands:
            break
        cands.sort()
        d = cands[0][2]
        actions.append(d)
        env.step(d)
        visited.add(env.pos)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return actions, {"solved": env.solved, "moves_taken": len(actions), "visited_states": len(visited), "elapsed_ms": round(elapsed_ms, 2)}


def _get_commit_sha() -> str:
    try:
        res = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True, timeout=5, check=False)
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip()
    except Exception:
        pass
    return "0000000000000000000000000000000000000000"


def _replay_once(level_id: str, seed: int, actions: list[str]) -> dict[str, Any]:
    env = IceMazeEnv(max_moves=max(80, len(actions) + 1))
    env.reset(level_id=level_id, seed=seed)
    done = False
    steps = 0
    info: dict[str, Any] = {}
    for a in actions:
        if done:
            break
        _, _, done, info = env.step(a)
        steps += 1
    return {"solved": env.solved, "final_score": env.score(), "frames_or_moves": steps, "determinism_hash": env.state_hash(), "info": info}


def verify_double_run(record: dict[str, Any]) -> tuple[bool, str]:
    r1 = _replay_once(record["level_id"], int(record["rng_seed"]), record["actions"])
    r2 = _replay_once(record["level_id"], int(record["rng_seed"]), record["actions"])
    if r1["determinism_hash"] != r2["determinism_hash"] or r1["final_score"] != r2["final_score"]:
        return False, "non-deterministic replay"
    if r1["determinism_hash"] != record["determinism_hash"] or r1["final_score"] != record["final_score"]:
        return False, "mismatch vs recorded"
    return True, f"OK solved={r1['solved']} slides={r1['frames_or_moves']} {r1['determinism_hash'][:19]}..."


def run_all() -> int:
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    commit_sha = _get_commit_sha()
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()
    seed = 0

    for level_id in sorted(LEVELS):
        opt_actions, opt_extra = bfs_optimal_solver(level_id, seed)
        opt_slides = len(opt_actions) if opt_extra.get("solved") else None
        for agent_id, tier, (actions, extra), notes in [
            ("greedy_baseline", "baseline", greedy_baseline(level_id, seed), "Greedy Manhattan slide baseline with visited-state avoidance."),
            ("bfs_optimal_solver", "solver", (opt_actions, opt_extra), "Exact BFS over 10x10 ice grid slide graph (minimum slides)."),
        ]:
            res = _replay_once(level_id, seed, actions)
            gap = (res["frames_or_moves"] - opt_slides) if (res["solved"] and opt_slides is not None) else None
            record = {
                "schema_version": "1.0",
                "game_id": IceMazeEnv.game_id,
                "commit_sha": commit_sha,
                "level_id": level_id,
                "rng_seed": seed,
                "tick_rate_hz": IceMazeEnv.tick_rate_hz,
                "actions": actions,
                "final_score": res["final_score"],
                "frames_or_moves": res["frames_or_moves"],
                "metric_label": IceMazeEnv.metric_label,
                "higher_is_better": IceMazeEnv.higher_is_better,
                "determinism_hash": res["determinism_hash"],
                "agent_id": agent_id,
                "agent_tier": tier,
                "verified_at": now_iso,
                "verified_double_run": False,
                "notes": notes,
                "extra": {**res["info"], **extra, "optimal_slides": opt_slides, "optimal_gap": gap},
            }
            ok, msg = verify_double_run(record)
            if not ok:
                print(f"[FAIL] {level_id}/{agent_id}: {msg}", file=sys.stderr)
                return 1
            record["verified_double_run"] = True
            out = RUNS_DIR / f"ice_maze_{level_id}_{agent_id}.json"
            out.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
            print(f"{level_id:<10} {agent_id:<20} solved={str(res['solved']):<5} slides={res['frames_or_moves']:<3} opt={str(opt_slides):<4} gap={str(gap):<4} {res['determinism_hash'][:22]}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--run-all", action="store_true")
    parser.add_argument("--verify-all", action="store_true")
    args = parser.parse_args()
    if args.verify_all:
        for p in sorted(RUNS_DIR.glob("ice_maze_*.json")):
            ok, msg = verify_double_run(json.loads(p.read_text()))
            print(f"[{'PASS' if ok else 'FAIL'}] {p.name}: {msg}")
            if not ok:
                return 1
        return 0
    return run_all()


if __name__ == "__main__":
    raise SystemExit(main())
