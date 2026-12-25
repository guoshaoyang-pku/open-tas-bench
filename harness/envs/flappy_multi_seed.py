"""Multi-seed (5 fixed seeds) 60 Hz Flappy Bird generalization harness.

Runs a single deterministic action tape sequentially across 5 fixed seeds
[7, 42, 101, 2025, 9999] to measure cross-seed generalization.
When one seed terminates (crash or 40-pipe cap), the env automatically resets
to the next seed until all 5 seeds complete.

Primary metric: mean_pipes_cleared across the 5 seeds (higher is better).
Pure Python stdlib, bit-exact deterministic snapshot/restore.
"""
from __future__ import annotations

import copy
import random
from typing import Any

from harness.runner import BaseEnv

FIXED_SEEDS: list[int] = [7, 42, 101, 2025, 9999]


class FlappyMultiSeedEnv(BaseEnv):
    game_id = "flappy_multi_seed"
    tick_rate_hz = 60.0
    metric_label = "mean_pipes_cleared"
    higher_is_better = True

    SCREEN_H = 512.0
    BIRD_X = 80.0
    GRAVITY = 0.35
    FLAP_VY = -6.2
    PIPE_SPEED = 2.6
    PIPE_W = 52.0
    GAP_H = 128.0
    PIPE_SPACING = 210.0
    MAX_PIPES_PER_SEED = 40
    MAX_TICKS_PER_SEED = 3000

    def __init__(self) -> None:
        self.level_id = "suite-5seeds"
        self.suite_seed = 0
        self.seeds: list[int] = list(FIXED_SEEDS)
        self.seed_idx = 0
        self.per_seed_pipes: list[int] = []
        self.per_seed_ticks: list[int] = []
        self.total_ticks = 0
        self.done = False

        # Active single-seed state
        self.rng = random.Random(FIXED_SEEDS[0])
        self.y = 240.0
        self.vy = 0.0
        self.ticks = 0
        self.pipes_cleared = 0
        self.pipes: list[dict[str, Any]] = []

    def _spawn_pipe(self, x: float) -> dict[str, Any]:
        gap_y = float(self.rng.randint(135, 365))
        return {"x": x, "gap_y": gap_y, "passed": False}

    def _load_seed(self, idx: int) -> None:
        self.rng = random.Random(self.seeds[idx])
        self.y = 240.0
        self.vy = 0.0
        self.ticks = 0
        self.pipes_cleared = 0
        self.pipes = [self._spawn_pipe(340.0 + i * self.PIPE_SPACING) for i in range(4)]

    def reset(self, seed: int = 0, level_id: str = "suite-5seeds") -> dict[str, Any]:
        self.suite_seed = int(seed)
        self.level_id = level_id
        self.seeds = list(FIXED_SEEDS)
        self.seed_idx = 0
        self.per_seed_pipes = []
        self.per_seed_ticks = []
        self.total_ticks = 0
        self.done = False
        self._load_seed(0)
        return self.snapshot()

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self.snapshot(), 0.0, True, self._info()

        flap = 1 if int(action) else 0
        if flap:
            self.vy = self.FLAP_VY
        else:
            self.vy += self.GRAVITY
        self.y += self.vy
        self.ticks += 1
        self.total_ticks += 1

        reward = 0.0
        for p in self.pipes:
            p["x"] -= self.PIPE_SPEED
            if not p["passed"] and p["x"] + self.PIPE_W < self.BIRD_X:
                p["passed"] = True
                self.pipes_cleared += 1
                reward += 1.0

        if self.pipes and self.pipes[0]["x"] + self.PIPE_W < -20.0:
            self.pipes.pop(0)
            last_x = self.pipes[-1]["x"]
            self.pipes.append(self._spawn_pipe(last_x + self.PIPE_SPACING))

        crashed = False
        if self.y < 8.0 or self.y > self.SCREEN_H - 8.0:
            crashed = True
        else:
            half = self.GAP_H / 2.0
            for p in self.pipes:
                if p["x"] - 10.0 <= self.BIRD_X <= p["x"] + self.PIPE_W + 10.0:
                    if self.y - 10.0 < p["gap_y"] - half or self.y + 10.0 > p["gap_y"] + half:
                        crashed = True
                        break

        capped = self.pipes_cleared >= self.MAX_PIPES_PER_SEED or self.ticks >= self.MAX_TICKS_PER_SEED
        if crashed or capped:
            self.per_seed_pipes.append(self.pipes_cleared)
            self.per_seed_ticks.append(self.ticks)
            self.seed_idx += 1
            if self.seed_idx >= len(self.seeds):
                self.done = True
            else:
                self._load_seed(self.seed_idx)

        return self.snapshot(), reward, self.done, self._info()

    def _mean_pipes(self) -> float:
        if len(self.per_seed_pipes) == 0:
            return float(self.pipes_cleared)
        if not self.done and len(self.per_seed_pipes) < len(self.seeds):
            vals = self.per_seed_pipes + [self.pipes_cleared]
            return round(sum(vals) / len(vals), 4)
        return round(sum(self.per_seed_pipes) / len(self.per_seed_pipes), 4)

    def _info(self) -> dict[str, Any]:
        pipes_list = list(self.per_seed_pipes)
        return {
            "level_id": self.level_id,
            "seeds": list(self.seeds),
            "seeds_completed": len(pipes_list),
            "per_seed_pipes": pipes_list,
            "per_seed_ticks": list(self.per_seed_ticks),
            "mean_pipes_cleared": self._mean_pipes(),
            "min_pipes": min(pipes_list) if pipes_list else 0,
            "max_pipes": max(pipes_list) if pipes_list else 0,
            "total_ticks": self.total_ticks,
            "pass_rate_10plus": (
                round(sum(1 for v in pipes_list if v >= 10) / len(self.seeds), 4)
                if pipes_list
                else 0.0
            ),
            "clear_rate_40": (
                round(sum(1 for v in pipes_list if v >= self.MAX_PIPES_PER_SEED) / len(self.seeds), 4)
                if pipes_list
                else 0.0
            ),
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed_idx": self.seed_idx,
            "per_seed_pipes": list(self.per_seed_pipes),
            "per_seed_ticks": list(self.per_seed_ticks),
            "total_ticks": self.total_ticks,
            "done": self.done,
            "y": round(self.y, 4),
            "vy": round(self.vy, 4),
            "ticks": self.ticks,
            "pipes_cleared": self.pipes_cleared,
            "pipes": [
                {"x": round(p["x"], 4), "gap_y": p["gap_y"], "passed": p["passed"]}
                for p in self.pipes
            ],
            "rng_state": self.rng.getstate(),
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = snap["level_id"]
        self.seed_idx = snap["seed_idx"]
        self.per_seed_pipes = list(snap["per_seed_pipes"])
        self.per_seed_ticks = list(snap["per_seed_ticks"])
        self.total_ticks = snap["total_ticks"]
        self.done = snap["done"]
        self.y = snap["y"]
        self.vy = snap["vy"]
        self.ticks = snap["ticks"]
        self.pipes_cleared = snap["pipes_cleared"]
        self.pipes = [dict(p) for p in snap["pipes"]]
        self.rng.setstate(copy.deepcopy(snap["rng_state"]))

    def score(self) -> float:
        return self._mean_pipes()


def run_periodic_baseline(
    level_id: str = "suite-5seeds", seed: int = 0
) -> tuple[list[int], dict[str, Any]]:
    """Baseline: fixed-interval periodic flap (every 26 ticks) across all 5 seeds."""
    env = FlappyMultiSeedEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[int] = []
    max_total = FlappyMultiSeedEnv.MAX_TICKS_PER_SEED * len(FIXED_SEEDS)
    for _ in range(max_total):
        if env.done:
            break
        a = 1 if (env.ticks % 26 == 0) else 0
        actions.append(a)
        env.step(a)
    return actions, {"policy": "periodic_flap_26_5seeds"}


def run_adaptive_lookahead_solver(
    level_id: str = "suite-5seeds", seed: int = 0
) -> tuple[list[int], dict[str, Any]]:
    """Physics-informed adaptive lookahead pilot evaluated across all 5 fixed seeds."""
    env = FlappyMultiSeedEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[int] = []
    max_total = FlappyMultiSeedEnv.MAX_TICKS_PER_SEED * len(FIXED_SEEDS)
    for _ in range(max_total):
        if env.done:
            break
        target_y = 250.0
        for p in env.pipes:
            if p["x"] + env.PIPE_W >= env.BIRD_X - 8.0:
                target_y = p["gap_y"] + 16.0
                break
        a = 1 if (env.y > target_y and env.vy >= -0.5) else 0
        actions.append(a)
        env.step(a)
    return actions, {"policy": "adaptive_lookahead_pilot_5seeds"}


__all__ = [
    "FlappyMultiSeedEnv",
    "FIXED_SEEDS",
    "run_periodic_baseline",
    "run_adaptive_lookahead_solver",
]
