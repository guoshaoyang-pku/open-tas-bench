"""Deterministic 60 Hz Flappy Bird benchmark environment + baseline & lookahead pilot."""
from __future__ import annotations

import copy
import random
from typing import Any

from harness.runner import BaseEnv


class EnvFlappy(BaseEnv):
    game_id = "flappy-60hz"
    tick_rate_hz = 60.0
    metric_label = "pipes cleared"
    higher_is_better = True

    SCREEN_H = 512.0
    BIRD_X = 80.0
    GRAVITY = 0.35
    FLAP_VY = -6.2
    PIPE_SPEED = 2.6
    PIPE_W = 52.0
    GAP_H = 128.0
    PIPE_SPACING = 210.0
    MAX_PIPES = 50
    MAX_TICKS = 3600

    def __init__(self) -> None:
        self.rng = random.Random(0)
        self.y = 240.0
        self.vy = 0.0
        self.ticks = 0
        self.pipes_cleared = 0
        self.pipes: list[dict[str, Any]] = []
        self.done = False

    def _spawn_pipe(self, x: float) -> dict[str, Any]:
        gap_y = float(self.rng.randint(135, 365))
        return {"x": x, "gap_y": gap_y, "passed": False}

    def reset(self, seed: int = 0, level_id: str = "classic-60hz") -> dict[str, Any]:
        self.rng = random.Random(seed)
        self.y = 240.0
        self.vy = 0.0
        self.ticks = 0
        self.pipes_cleared = 0
        self.done = False
        self.pipes = [self._spawn_pipe(340.0 + i * self.PIPE_SPACING) for i in range(4)]
        return self.snapshot()

    def step(self, action: int) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self.snapshot(), 0.0, True, self._info()
        flap = 1 if action else 0
        if flap:
            self.vy = self.FLAP_VY
        else:
            self.vy += self.GRAVITY
        self.y += self.vy
        self.ticks += 1

        reward = 0.0
        for p in self.pipes:
            p["x"] -= self.PIPE_SPEED
            if not p["passed"] and p["x"] + self.PIPE_W < self.BIRD_X:
                p["passed"] = True
                self.pipes_cleared += 1
                reward += 1.0

        # Recycle pipes
        if self.pipes and self.pipes[0]["x"] + self.PIPE_W < -20:
            self.pipes.pop(0)
            last_x = self.pipes[-1]["x"]
            self.pipes.append(self._spawn_pipe(last_x + self.PIPE_SPACING))

        # Bounds check
        if self.y < 8.0 or self.y > self.SCREEN_H - 8.0:
            self.done = True
        else:
            # Pipe collision check (bird radius ~10px)
            for p in self.pipes:
                if p["x"] - 10.0 <= self.BIRD_X <= p["x"] + self.PIPE_W + 10.0:
                    half = self.GAP_H / 2.0
                    if self.y - 10.0 < p["gap_y"] - half or self.y + 10.0 > p["gap_y"] + half:
                        self.done = True
                        break

        if self.pipes_cleared >= self.MAX_PIPES or self.ticks >= self.MAX_TICKS:
            self.done = True

        return self.snapshot(), reward, self.done, self._info()

    def _info(self) -> dict[str, Any]:
        return {
            "pipes_cleared": self.pipes_cleared,
            "ticks_survived": self.ticks,
            "capped": self.pipes_cleared >= self.MAX_PIPES or self.ticks >= self.MAX_TICKS,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "y": round(self.y, 4),
            "vy": round(self.vy, 4),
            "ticks": self.ticks,
            "pipes_cleared": self.pipes_cleared,
            "pipes": [{"x": round(p["x"], 4), "gap_y": p["gap_y"], "passed": p["passed"]} for p in self.pipes],
            "done": self.done,
            "rng_state": self.rng.getstate(),
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.y = snap["y"]
        self.vy = snap["vy"]
        self.ticks = snap["ticks"]
        self.pipes_cleared = snap["pipes_cleared"]
        self.pipes = [dict(p) for p in snap["pipes"]]
        self.done = snap["done"]
        self.rng.setstate(copy.deepcopy(snap["rng_state"]))

    def score(self) -> float:
        return float(self.pipes_cleared)


def run_periodic_baseline(level_id: str = "classic-60hz", seed: int = 7) -> tuple[list[int], dict[str, Any]]:
    env = EnvFlappy()
    env.reset(seed=seed, level_id=level_id)
    actions: list[int] = []
    for t in range(EnvFlappy.MAX_TICKS):
        a = 1 if (t % 26 == 0) else 0
        actions.append(a)
        _, _, done, _ = env.step(a)
        if done:
            break
    return actions, {"policy": "periodic_flap_26"}


def run_lookahead_pilot(level_id: str = "classic-60hz", seed: int = 7) -> tuple[list[int], dict[str, Any]]:
    env = EnvFlappy()
    env.reset(seed=seed, level_id=level_id)
    actions: list[int] = []
    for _ in range(EnvFlappy.MAX_TICKS):
        # Target next unpassed pipe's gap center (slightly lower so flap arcs through center)
        target_y = 250.0
        for p in env.pipes:
            if p["x"] + env.PIPE_W >= env.BIRD_X - 8.0:
                target_y = p["gap_y"] + 16.0
                break
        # Flap if falling below target and not already rising fast
        a = 1 if (env.y > target_y and env.vy >= -0.5) else 0
        actions.append(a)
        _, _, done, _ = env.step(a)
        if done:
            break
    return actions, {"policy": "lookahead_gap_pilot"}
