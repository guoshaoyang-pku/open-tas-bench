#!/usr/bin/env python3
"""Isolated, pure-Python deterministic Match-3 cascade environment for open-tas-bench.

8x8 seeded gem-swap cascade board, 6 colors, 30-move budget.
Metric: total score (higher is better), also reports longest chain and gems cleared.
Agents: random_valid_baseline vs greedy_cascade_agent.
"""
from __future__ import annotations

import copy
import datetime as dt
import hashlib
import json
import random
import subprocess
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


class _DetRNG:
    """Tiny deterministic LCG so snapshot/restore is pure JSON."""

    def __init__(self, seed: int = 0) -> None:
        self.state = (seed ^ 0x5DEECE66D) & ((1 << 31) - 1)

    def next_int(self, bound: int) -> int:
        self.state = (1103515245 * self.state + 12345) & 0x7FFFFFFF
        return (self.state >> 8) % bound


class Match3Env(BaseEnv):
    game_id = "match3"
    tick_rate_hz = 1.0
    metric_label = "Score"
    higher_is_better = True

    def __init__(self) -> None:
        self.level_id = "classic-8x8"
        self.seed = 0
        self.rows = 8
        self.cols = 8
        self.num_colors = 6
        self.max_moves = 30
        self.grid: list[list[int]] = []
        self.rng = _DetRNG(0)
        self.moves_used = 0
        self.total_score = 0
        self.longest_chain = 0
        self.total_cleared = 0
        self.done = False

    def _find_matches(self, grid: list[list[int]]) -> set[tuple[int, int]]:
        matched: set[tuple[int, int]] = set()
        R, C = self.rows, self.cols
        # Horizontal
        for r in range(R):
            c = 0
            while c < C:
                color = grid[r][c]
                if color < 0:
                    c += 1
                    continue
                end = c + 1
                while end < C and grid[r][end] == color:
                    end += 1
                if end - c >= 3:
                    for k in range(c, end):
                        matched.add((r, k))
                c = end
        # Vertical
        for c in range(C):
            r = 0
            while r < R:
                color = grid[r][c]
                if color < 0:
                    r += 1
                    continue
                end = r + 1
                while end < R and grid[end][c] == color:
                    end += 1
                if end - r >= 3:
                    for k in range(r, end):
                        matched.add((k, c))
                r = end
        return matched

    def valid_swaps(self) -> list[list[Any]]:
        swaps: list[list[Any]] = []
        R, C = self.rows, self.cols
        for r in range(R):
            for c in range(C):
                for dr, dc in ((0, 1), (1, 0)):
                    nr, nc = r + dr, c + dc
                    if nr >= R or nc >= C:
                        continue
                    if self.grid[r][c] == self.grid[nr][nc]:
                        continue
                    self.grid[r][c], self.grid[nr][nc] = self.grid[nr][nc], self.grid[r][c]
                    has_match = bool(self._find_matches(self.grid))
                    self.grid[r][c], self.grid[nr][nc] = self.grid[nr][nc], self.grid[r][c]
                    if has_match:
                        swaps.append(["swap", r, c, nr, nc])
        return swaps

    def _init_board(self) -> None:
        self.grid = [[-1] * self.cols for _ in range(self.rows)]
        for r in range(self.rows):
            for c in range(self.cols):
                choices = list(range(self.num_colors))
                # Avoid immediate 3-in-a-row horizontally or vertically
                if c >= 2 and self.grid[r][c - 1] == self.grid[r][c - 2]:
                    bad = self.grid[r][c - 1]
                    if bad in choices:
                        choices.remove(bad)
                if r >= 2 and self.grid[r - 1][c] == self.grid[r - 2][c]:
                    bad = self.grid[r - 1][c]
                    if bad in choices:
                        choices.remove(bad)
                self.grid[r][c] = choices[self.rng.next_int(len(choices))]

    def reset(self, level_id: str | int = "classic-8x8", seed: int = 0) -> dict[str, Any]:
        if isinstance(level_id, int) and isinstance(seed, str):
            level_id, seed = seed, level_id
        self.level_id = str(level_id)
        self.seed = int(seed)
        self.rows = 8
        self.cols = 8
        self.num_colors = 6
        self.max_moves = 30
        self.rng = _DetRNG(self.seed)
        self.moves_used = 0
        self.total_score = 0
        self.longest_chain = 0
        self.total_cleared = 0
        self.done = False
        self._init_board()
        if not self.valid_swaps():
            self._init_board()
        return self.observation()

    def _apply_cascade(self) -> tuple[int, int, int]:
        chain = 0
        gained = 0
        cleared_total = 0
        while True:
            matched = self._find_matches(self.grid)
            if not matched:
                break
            chain += 1
            n = len(matched)
            cleared_total += n
            bonus = (n - 3) * 5 if n > 3 else 0
            gained += n * 10 * chain + bonus
            for r, c in matched:
                self.grid[r][c] = -1
            # Gravity + deterministic refill from top
            for c in range(self.cols):
                write_r = self.rows - 1
                for r in range(self.rows - 1, -1, -1):
                    if self.grid[r][c] >= 0:
                        self.grid[write_r][c] = self.grid[r][c]
                        if write_r != r:
                            self.grid[r][c] = -1
                        write_r -= 1
                for r in range(write_r, -1, -1):
                    self.grid[r][c] = self.rng.next_int(self.num_colors)
        return gained, chain, cleared_total

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self.observation(), 0.0, True, self.info()

        op, r1, c1, r2, c2 = str(action[0]), int(action[1]), int(action[2]), int(action[3]), int(action[4])
        if op != "swap":
            raise ValueError(f"Unknown action: {action!r}")
        if abs(r1 - r2) + abs(c1 - c2) != 1 or not (0 <= r1 < self.rows and 0 <= c1 < self.cols and 0 <= r2 < self.rows and 0 <= c2 < self.cols):
            raise ValueError(f"Illegal swap: {action!r}")

        self.moves_used += 1
        self.grid[r1][c1], self.grid[r2][c2] = self.grid[r2][c2], self.grid[r1][c1]
        gained = 0
        chain = 0
        cleared = 0
        if self._find_matches(self.grid):
            gained, chain, cleared = self._apply_cascade()
            self.total_score += gained
            self.total_cleared += cleared
            if chain > self.longest_chain:
                self.longest_chain = chain
        else:
            # Revert non-matching swap
            self.grid[r1][c1], self.grid[r2][c2] = self.grid[r2][c2], self.grid[r1][c1]

        if not self.valid_swaps():
            # Deterministic board reshuffle when deadlocked
            self._init_board()

        if self.moves_used >= self.max_moves:
            self.done = True

        info = self.info()
        info["last_gain"] = gained
        info["last_chain"] = chain
        info["last_cleared"] = cleared
        return self.observation(), float(gained), self.done, info

    def observation(self) -> dict[str, Any]:
        return {
            "rows": self.rows,
            "cols": self.cols,
            "grid": copy.deepcopy(self.grid),
            "moves_used": self.moves_used,
            "max_moves": self.max_moves,
            "score": self.total_score,
            "done": self.done,
        }

    def info(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "moves_used": self.moves_used,
            "max_moves": self.max_moves,
            "total_score": self.total_score,
            "longest_chain": self.longest_chain,
            "total_cleared": self.total_cleared,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "game_id": self.game_id,
            "level_id": self.level_id,
            "seed": self.seed,
            "rows": self.rows,
            "cols": self.cols,
            "num_colors": self.num_colors,
            "max_moves": self.max_moves,
            "grid": copy.deepcopy(self.grid),
            "rng_state": self.rng.state,
            "moves_used": self.moves_used,
            "total_score": self.total_score,
            "longest_chain": self.longest_chain,
            "total_cleared": self.total_cleared,
            "done": self.done,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = str(snap["level_id"])
        self.seed = int(snap["seed"])
        self.rows = int(snap["rows"])
        self.cols = int(snap["cols"])
        self.num_colors = int(snap["num_colors"])
        self.max_moves = int(snap["max_moves"])
        self.grid = copy.deepcopy(snap["grid"])
        self.rng = _DetRNG(0)
        self.rng.state = int(snap["rng_state"])
        self.moves_used = int(snap["moves_used"])
        self.total_score = int(snap["total_score"])
        self.longest_chain = int(snap["longest_chain"])
        self.total_cleared = int(snap["total_cleared"])
        self.done = bool(snap["done"])

    def score(self) -> float:
        return float(self.total_score)


def run_random_valid_baseline(level_id: str = "classic-8x8", seed: int = 42) -> tuple[list[list[Any]], dict[str, Any]]:
    env = Match3Env()
    env.reset(level_id=level_id, seed=seed)
    rng = random.Random(seed * 733 + 11)
    actions: list[list[Any]] = []
    while not env.done:
        swaps = env.valid_swaps()
        if not swaps:
            break
        act = rng.choice(swaps)
        actions.append(act)
        env.step(act)
    return actions, {"agent_note": "Uniform random valid match-creating swap."}


def run_greedy_cascade_agent(level_id: str = "classic-8x8", seed: int = 42) -> tuple[list[list[Any]], dict[str, Any]]:
    env = Match3Env()
    env.reset(level_id=level_id, seed=seed)
    actions: list[list[Any]] = []
    while not env.done:
        swaps = env.valid_swaps()
        if not swaps:
            break
        snap = env.snapshot()
        best_act = swaps[0]
        best_key = (-1, -1, -1)
        for act in swaps:
            env.restore(snap)
            _, rew, _, info = env.step(act)
            key = (int(rew), int(info["last_chain"]), int(info["last_cleared"]))
            if key > best_key:
                best_key = key
                best_act = act
        env.restore(snap)
        actions.append(best_act)
        env.step(best_act)
    return actions, {"agent_note": "1-ply exact snapshot lookahead maximizing immediate cascade score and chain length."}


def _replay_once(level_id: str, seed: int, actions: list[list[Any]]) -> dict[str, Any]:
    env = Match3Env()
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

    # snapshot/restore sanity check
    e = Match3Env()
    e.reset("classic-8x8", 42)
    h0 = e.state_hash()
    snap = e.snapshot()
    sw = e.valid_swaps()[0]
    e.step(sw)
    assert e.state_hash() != h0
    e.restore(snap)
    assert e.state_hash() == h0

    level_id, seed = "classic-8x8", 42
    agents = [
        ("random_valid_baseline", "baseline", run_random_valid_baseline),
        ("greedy_cascade_agent", "solver", run_greedy_cascade_agent),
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
            "game_id": Match3Env.game_id,
            "commit_sha": commit_sha,
            "level_id": level_id,
            "rng_seed": seed,
            "tick_rate_hz": Match3Env.tick_rate_hz,
            "actions": actions,
            "final_score": r1["final_score"],
            "frames_or_moves": r1["frames_or_moves"],
            "metric_label": Match3Env.metric_label,
            "higher_is_better": Match3Env.higher_is_better,
            "determinism_hash": r1["determinism_hash"],
            "agent_id": agent_id,
            "agent_tier": tier,
            "verified_at": now_iso,
            "verified_double_run": True,
            "notes": extra.get("agent_note", ""),
            "extra": {**r1["info"], **extra},
        }
        name = f"match3_{level_id}_s{seed}_{agent_id}.json"
        (runs_dir / name).write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
        out.append({
            "file": f"submissions/runs/{name}",
            "agent_id": agent_id,
            "score": r1["final_score"],
            "longest_chain": r1["info"]["longest_chain"],
            "total_cleared": r1["info"]["total_cleared"],
            "moves": r1["frames_or_moves"],
            "hash": r1["determinism_hash"],
        })
    print(json.dumps(out, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
