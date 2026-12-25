#!/usr/bin/env python3
"""Self-contained deterministic Breakout (fixed-tick 60 Hz brick-breaker) environment.

Provides:
- BreakoutEnv: pure-Python fixed-timestep physics environment implementing the
  open-tas-bench BaseEnv contract (with standalone fallback if imported directly).
- track_ball_baseline: naive follow-ball-x agent.
- intercept_angle_agent: exact bounce-intercept predictor + paddle-deflection
  brick-aiming agent to minimize clear frames.
- Double-run determinism verifier and JSON submission writer.

Usage:
    python3 harness/envs/breakout.py
"""
from __future__ import annotations

import copy
import datetime as dt
import hashlib
import json
import math
import random
import subprocess
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

try:
    from harness.runner import BaseEnv
except Exception:  # pragma: no cover - standalone fallback
    class BaseEnv:  # type: ignore[no-redef]
        game_id: str
        tick_rate_hz: float
        metric_label: str
        higher_is_better: bool = True

        def state_hash(self) -> str:
            payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
            return "sha256:" + hashlib.sha256(payload).hexdigest()


# Fixed arena & physics constants (60 Hz)
ARENA_WIDTH = 480.0
ARENA_HEIGHT = 360.0
TICK_RATE_HZ = 60.0
DT = 1.0 / TICK_RATE_HZ

PADDLE_WIDTH = 72.0
PADDLE_HEIGHT = 10.0
PADDLE_Y = 330.0
PADDLE_SPEED = 360.0  # 6.0 px / tick

BALL_RADIUS = 5.0
BALL_SPEED = 240.0  # 4.0 px / tick
MAX_BOUNCE_ANGLE = math.radians(60.0)

BRICK_MARGIN_X = 20.0
BRICK_TOP_Y = 44.0
BRICK_GAP = 4.0
BRICK_HEIGHT = 14.0

INITIAL_LIVES = 3
MAX_FRAMES = 12000  # 200 seconds at 60 Hz safety cap

VALID_ACTIONS = ("L", "N", "R")

LEVELS: dict[str, dict[str, Any]] = {
    "classic-5x10": {
        "rows": 5,
        "cols": 10,
        "row_points": [50, 40, 30, 20, 10],
    },
    "compact-3x8": {
        "rows": 3,
        "cols": 8,
        "row_points": [30, 20, 10],
    },
}


def _r(val: float) -> float:
    """Canonical rounding to keep float snapshots bit-stable across platforms."""
    return round(float(val), 6)


class BreakoutEnv(BaseEnv):
    """Pure-Python deterministic 60 Hz Breakout environment."""

    game_id = "breakout"
    tick_rate_hz = TICK_RATE_HZ
    metric_label = "score"
    higher_is_better = True

    def __init__(self) -> None:
        self.level_id: str = "classic-5x10"
        self.seed: int = 0
        self.rows: int = 5
        self.cols: int = 10
        self.row_points: list[int] = [50, 40, 30, 20, 10]
        self.brick_w: float = 0.0
        self.brick_h: float = BRICK_HEIGHT
        self.bricks: list[int] = []  # flat rows*cols, 1=alive, 0=cleared
        self.total_bricks: int = 0
        self.bricks_cleared: int = 0
        self.brick_points: int = 0

        self.paddle_x: float = 0.0  # left edge
        self.ball_x: float = 0.0
        self.ball_y: float = 0.0
        self.ball_vx: float = 0.0
        self.ball_vy: float = 0.0

        self.lives: int = INITIAL_LIVES
        self.frame: int = 0
        self.done: bool = False
        self.won: bool = False
        self.paddle_hits: int = 0
        self.wall_bounces: int = 0
        self.reset(level_id="classic-5x10", seed=0)

    def _brick_rect(self, row: int, col: int) -> tuple[float, float, float, float]:
        x0 = BRICK_MARGIN_X + col * (self.brick_w + BRICK_GAP)
        y0 = BRICK_TOP_Y + row * (self.brick_h + BRICK_GAP)
        return (x0, y0, x0 + self.brick_w, y0 + self.brick_h)

    def _serve_ball(self, serve_index: int) -> None:
        rng = random.Random(self.seed * 1009 + serve_index * 37 + 17)
        # Launch slightly off-vertical so initial trajectory is non-trivial.
        side = -1.0 if (serve_index % 2 == 0) else 1.0
        angle = side * math.radians(rng.uniform(18.0, 32.0))
        self.ball_x = _r(self.paddle_x + PADDLE_WIDTH / 2.0)
        self.ball_y = _r(PADDLE_Y - BALL_RADIUS - 1.0)
        self.ball_vx = _r(BALL_SPEED * math.sin(angle))
        self.ball_vy = _r(-BALL_SPEED * math.cos(angle))

    def reset(self, level_id: str = "classic-5x10", seed: int = 0) -> dict[str, Any]:
        if level_id not in LEVELS:
            raise ValueError(f"Unknown level_id={level_id!r}; expected one of {sorted(LEVELS)}")
        cfg = LEVELS[level_id]
        self.level_id = level_id
        self.seed = int(seed)
        self.rows = int(cfg["rows"])
        self.cols = int(cfg["cols"])
        self.row_points = list(cfg["row_points"])
        self.brick_w = _r((ARENA_WIDTH - 2.0 * BRICK_MARGIN_X - (self.cols - 1) * BRICK_GAP) / self.cols)
        self.brick_h = BRICK_HEIGHT
        self.bricks = [1] * (self.rows * self.cols)
        self.total_bricks = len(self.bricks)
        self.bricks_cleared = 0
        self.brick_points = 0

        self.paddle_x = _r((ARENA_WIDTH - PADDLE_WIDTH) / 2.0)
        self.lives = INITIAL_LIVES
        self.frame = 0
        self.done = False
        self.won = False
        self.paddle_hits = 0
        self.wall_bounces = 0
        self._serve_ball(serve_index=0)
        return self._obs()

    def _obs(self) -> dict[str, Any]:
        return {
            "frame": self.frame,
            "paddle_x": self.paddle_x,
            "paddle_center": _r(self.paddle_x + PADDLE_WIDTH / 2.0),
            "ball_x": self.ball_x,
            "ball_y": self.ball_y,
            "ball_vx": self.ball_vx,
            "ball_vy": self.ball_vy,
            "lives": self.lives,
            "bricks_cleared": self.bricks_cleared,
            "bricks_remaining": self.total_bricks - self.bricks_cleared,
            "brick_points": self.brick_points,
            "score": self.score(),
            "won": self.won,
            "done": self.done,
        }

    def step(self, action: str) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if action not in VALID_ACTIONS:
            raise ValueError(f"Invalid action={action!r}; expected one of {VALID_ACTIONS}")
        if self.done:
            return self._obs(), 0.0, True, self._info()

        prev_score = self.score()

        # 1. Paddle motion
        if action == "L":
            self.paddle_x -= PADDLE_SPEED * DT
        elif action == "R":
            self.paddle_x += PADDLE_SPEED * DT
        if self.paddle_x < 0.0:
            self.paddle_x = 0.0
        elif self.paddle_x > ARENA_WIDTH - PADDLE_WIDTH:
            self.paddle_x = ARENA_WIDTH - PADDLE_WIDTH
        self.paddle_x = _r(self.paddle_x)

        # 2. Ball motion
        prev_x, prev_y = self.ball_x, self.ball_y
        self.ball_x = _r(self.ball_x + self.ball_vx * DT)
        self.ball_y = _r(self.ball_y + self.ball_vy * DT)

        # 3. Left / right walls
        if self.ball_x - BALL_RADIUS <= 0.0:
            self.ball_x = _r(BALL_RADIUS)
            self.ball_vx = _r(abs(self.ball_vx))
            self.wall_bounces += 1
        elif self.ball_x + BALL_RADIUS >= ARENA_WIDTH:
            self.ball_x = _r(ARENA_WIDTH - BALL_RADIUS)
            self.ball_vx = _r(-abs(self.ball_vx))
            self.wall_bounces += 1

        # 4. Ceiling
        if self.ball_y - BALL_RADIUS <= 0.0:
            self.ball_y = _r(BALL_RADIUS)
            self.ball_vy = _r(abs(self.ball_vy))
            self.wall_bounces += 1

        # 5. Brick collisions (circle-AABB, at most one brick per tick)
        hit_idx = -1
        hit_side = ""
        for r in range(self.rows):
            for c in range(self.cols):
                idx = r * self.cols + c
                if not self.bricks[idx]:
                    continue
                x0, y0, x1, y1 = self._brick_rect(r, c)
                closest_x = max(x0, min(self.ball_x, x1))
                closest_y = max(y0, min(self.ball_y, y1))
                dx = self.ball_x - closest_x
                dy = self.ball_y - closest_y
                if dx * dx + dy * dy <= BALL_RADIUS * BALL_RADIUS:
                    hit_idx = idx
                    # Determine bounce axis from previous position relative to AABB
                    if prev_y + BALL_RADIUS <= y0 or prev_y - BALL_RADIUS >= y1:
                        hit_side = "y"
                    elif prev_x + BALL_RADIUS <= x0 or prev_x - BALL_RADIUS >= x1:
                        hit_side = "x"
                    else:
                        # Fallback to shallower penetration
                        overlap_x = min(self.ball_x + BALL_RADIUS - x0, x1 - (self.ball_x - BALL_RADIUS))
                        overlap_y = min(self.ball_y + BALL_RADIUS - y0, y1 - (self.ball_y - BALL_RADIUS))
                        hit_side = "x" if overlap_x < overlap_y else "y"
                    break
            if hit_idx >= 0:
                break

        if hit_idx >= 0:
            self.bricks[hit_idx] = 0
            self.bricks_cleared += 1
            hit_row = hit_idx // self.cols
            self.brick_points += self.row_points[hit_row]
            if hit_side == "x":
                self.ball_vx = _r(-self.ball_vx)
            else:
                self.ball_vy = _r(-self.ball_vy)

            if self.bricks_cleared == self.total_bricks:
                self.won = True
                self.done = True

        # 6. Paddle collision (only when descending)
        if not self.done and self.ball_vy > 0.0:
            if (
                prev_y + BALL_RADIUS <= PADDLE_Y + 4.0
                and self.ball_y + BALL_RADIUS >= PADDLE_Y
                and self.paddle_x - BALL_RADIUS <= self.ball_x <= self.paddle_x + PADDLE_WIDTH + BALL_RADIUS
            ):
                self.ball_y = _r(PADDLE_Y - BALL_RADIUS)
                paddle_center = self.paddle_x + PADDLE_WIDTH / 2.0
                offset = (self.ball_x - paddle_center) / (PADDLE_WIDTH / 2.0)
                offset = max(-1.0, min(1.0, offset))
                angle = offset * MAX_BOUNCE_ANGLE
                self.ball_vx = _r(BALL_SPEED * math.sin(angle))
                self.ball_vy = _r(-BALL_SPEED * math.cos(angle))
                self.paddle_hits += 1

        # 7. Bottom out (life loss)
        if not self.done and self.ball_y - BALL_RADIUS > ARENA_HEIGHT:
            self.lives -= 1
            if self.lives <= 0:
                self.lives = 0
                self.done = True
                self.won = False
            else:
                self._serve_ball(serve_index=(INITIAL_LIVES - self.lives))

        self.frame += 1
        if not self.done and self.frame >= MAX_FRAMES:
            self.done = True
            self.won = False

        reward = self.score() - prev_score
        return self._obs(), reward, self.done, self._info()

    def _info(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "bricks_cleared": self.bricks_cleared,
            "total_bricks": self.total_bricks,
            "bricks_remaining": self.total_bricks - self.bricks_cleared,
            "brick_points": self.brick_points,
            "frames_to_clear": self.frame if self.won else None,
            "frames": self.frame,
            "lives_remaining": self.lives,
            "paddle_hits": self.paddle_hits,
            "wall_bounces": self.wall_bounces,
            "won": self.won,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "rows": self.rows,
            "cols": self.cols,
            "row_points": list(self.row_points),
            "brick_w": _r(self.brick_w),
            "brick_h": _r(self.brick_h),
            "bricks": list(self.bricks),
            "total_bricks": self.total_bricks,
            "bricks_cleared": self.bricks_cleared,
            "brick_points": self.brick_points,
            "paddle_x": _r(self.paddle_x),
            "ball_x": _r(self.ball_x),
            "ball_y": _r(self.ball_y),
            "ball_vx": _r(self.ball_vx),
            "ball_vy": _r(self.ball_vy),
            "lives": self.lives,
            "frame": self.frame,
            "done": self.done,
            "won": self.won,
            "paddle_hits": self.paddle_hits,
            "wall_bounces": self.wall_bounces,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = str(snap["level_id"])
        self.seed = int(snap["seed"])
        self.rows = int(snap["rows"])
        self.cols = int(snap["cols"])
        self.row_points = list(snap["row_points"])
        self.brick_w = _r(snap["brick_w"])
        self.brick_h = _r(snap["brick_h"])
        self.bricks = list(snap["bricks"])
        self.total_bricks = int(snap["total_bricks"])
        self.bricks_cleared = int(snap["bricks_cleared"])
        self.brick_points = int(snap["brick_points"])
        self.paddle_x = _r(snap["paddle_x"])
        self.ball_x = _r(snap["ball_x"])
        self.ball_y = _r(snap["ball_y"])
        self.ball_vx = _r(snap["ball_vx"])
        self.ball_vy = _r(snap["ball_vy"])
        self.lives = int(snap["lives"])
        self.frame = int(snap["frame"])
        self.done = bool(snap["done"])
        self.won = bool(snap["won"])
        self.paddle_hits = int(snap["paddle_hits"])
        self.wall_bounces = int(snap["wall_bounces"])

    def score(self) -> float:
        """Higher is better: brick points + clear bonuses for remaining lives and speed."""
        total = float(self.brick_points)
        if self.won:
            total += self.lives * 100.0
            total += max(0.0, 6000.0 - float(self.frame))
        return _r(total)

    def state_hash(self) -> str:
        payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
        return "sha256:" + hashlib.sha256(payload).hexdigest()


# ---------------------------------------------------------------------------
# Agents
# ---------------------------------------------------------------------------

def _predict_intercept_and_ticks(env: BreakoutEnv, max_sim_ticks: int = 420) -> tuple[float, int]:
    """Simulate ball forward (exact wall/ceiling/brick bounces) until reaching paddle y."""
    sim = BreakoutEnv()
    sim.restore(env.snapshot())
    target_y = PADDLE_Y - BALL_RADIUS
    for t in range(1, max_sim_ticks + 1):
        # Advance ball with wall/ceiling/brick physics only (no paddle catch/miss)
        prev_x, prev_y = sim.ball_x, sim.ball_y
        sim.ball_x = _r(sim.ball_x + sim.ball_vx * DT)
        sim.ball_y = _r(sim.ball_y + sim.ball_vy * DT)

        if sim.ball_x - BALL_RADIUS <= 0.0:
            sim.ball_x = _r(BALL_RADIUS)
            sim.ball_vx = _r(abs(sim.ball_vx))
        elif sim.ball_x + BALL_RADIUS >= ARENA_WIDTH:
            sim.ball_x = _r(ARENA_WIDTH - BALL_RADIUS)
            sim.ball_vx = _r(-abs(sim.ball_vx))

        if sim.ball_y - BALL_RADIUS <= 0.0:
            sim.ball_y = _r(BALL_RADIUS)
            sim.ball_vy = _r(abs(sim.ball_vy))

        # Brick check
        for r in range(sim.rows):
            hit = False
            for c in range(sim.cols):
                idx = r * sim.cols + c
                if not sim.bricks[idx]:
                    continue
                x0, y0, x1, y1 = sim._brick_rect(r, c)
                closest_x = max(x0, min(sim.ball_x, x1))
                closest_y = max(y0, min(sim.ball_y, y1))
                dx = sim.ball_x - closest_x
                dy = sim.ball_y - closest_y
                if dx * dx + dy * dy <= BALL_RADIUS * BALL_RADIUS:
                    sim.bricks[idx] = 0
                    if prev_y + BALL_RADIUS <= y0 or prev_y - BALL_RADIUS >= y1:
                        sim.ball_vy = _r(-sim.ball_vy)
                    elif prev_x + BALL_RADIUS <= x0 or prev_x - BALL_RADIUS >= x1:
                        sim.ball_vx = _r(-sim.ball_vx)
                    else:
                        overlap_x = min(sim.ball_x + BALL_RADIUS - x0, x1 - (sim.ball_x - BALL_RADIUS))
                        overlap_y = min(sim.ball_y + BALL_RADIUS - y0, y1 - (sim.ball_y - BALL_RADIUS))
                        if overlap_x < overlap_y:
                            sim.ball_vx = _r(-sim.ball_vx)
                        else:
                            sim.ball_vy = _r(-sim.ball_vy)
                    hit = True
                    break
            if hit:
                break

        if sim.ball_vy > 0.0 and sim.ball_y >= target_y:
            return sim.ball_x, t

    return env.ball_x, max_sim_ticks


def _choose_aim_offset(env: BreakoutEnv, intercept_x: float) -> float:
    """Select paddle hit offset in [-0.82, +0.82] that maximizes bricks cleared in next rally."""
    # Candidate normalized offsets on the paddle face
    offsets = [-0.80, -0.62, -0.44, -0.26, -0.10, 0.0, 0.10, 0.26, 0.44, 0.62, 0.80]
    paddle_center = env.paddle_x + PADDLE_WIDTH / 2.0
    max_reach = PADDLE_WIDTH / 2.0

    best_score = -1e18
    best_offset = 0.0
    sim = BreakoutEnv()
    base_snap = env.snapshot()

    for off in offsets:
        # Check if paddle center placed at (intercept_x - off * max_reach) stays in bounds
        desired_center = intercept_x - off * max_reach
        desired_center = max(PADDLE_WIDTH / 2.0, min(ARENA_WIDTH - PADDLE_WIDTH / 2.0, desired_center))
        actual_off = (intercept_x - desired_center) / max_reach
        if abs(actual_off) > 0.92:
            continue

        sim.restore(base_snap)
        # Launch simulated ball directly from paddle intercept
        angle = actual_off * MAX_BOUNCE_ANGLE
        sim.ball_x = _r(intercept_x)
        sim.ball_y = _r(PADDLE_Y - BALL_RADIUS)
        sim.ball_vx = _r(BALL_SPEED * math.sin(angle))
        sim.ball_vy = _r(-BALL_SPEED * math.cos(angle))

        start_cleared = sim.bricks_cleared
        first_hit_t = 300
        hits = 0
        # Roll forward up to 240 ticks (4 seconds) or until returning down to paddle
        for t in range(1, 241):
            prev_x, prev_y = sim.ball_x, sim.ball_y
            sim.ball_x = _r(sim.ball_x + sim.ball_vx * DT)
            sim.ball_y = _r(sim.ball_y + sim.ball_vy * DT)

            if sim.ball_x - BALL_RADIUS <= 0.0:
                sim.ball_x = _r(BALL_RADIUS)
                sim.ball_vx = _r(abs(sim.ball_vx))
            elif sim.ball_x + BALL_RADIUS >= ARENA_WIDTH:
                sim.ball_x = _r(ARENA_WIDTH - BALL_RADIUS)
                sim.ball_vx = _r(-abs(sim.ball_vx))
            if sim.ball_y - BALL_RADIUS <= 0.0:
                sim.ball_y = _r(BALL_RADIUS)
                sim.ball_vy = _r(abs(sim.ball_vy))

            for r in range(sim.rows):
                hit = False
                for c in range(sim.cols):
                    idx = r * sim.cols + c
                    if not sim.bricks[idx]:
                        continue
                    x0, y0, x1, y1 = sim._brick_rect(r, c)
                    closest_x = max(x0, min(sim.ball_x, x1))
                    closest_y = max(y0, min(sim.ball_y, y1))
                    dx = sim.ball_x - closest_x
                    dy = sim.ball_y - closest_y
                    if dx * dx + dy * dy <= BALL_RADIUS * BALL_RADIUS:
                        sim.bricks[idx] = 0
                        sim.bricks_cleared += 1
                        hits += 1
                        if hits == 1:
                            first_hit_t = t
                        if prev_y + BALL_RADIUS <= y0 or prev_y - BALL_RADIUS >= y1:
                            sim.ball_vy = _r(-sim.ball_vy)
                        elif prev_x + BALL_RADIUS <= x0 or prev_x - BALL_RADIUS >= x1:
                            sim.ball_vx = _r(-sim.ball_vx)
                        else:
                            overlap_x = min(sim.ball_x + BALL_RADIUS - x0, x1 - (sim.ball_x - BALL_RADIUS))
                            overlap_y = min(sim.ball_y + BALL_RADIUS - y0, y1 - (sim.ball_y - BALL_RADIUS))
                            if overlap_x < overlap_y:
                                sim.ball_vx = _r(-sim.ball_vx)
                            else:
                                sim.ball_vy = _r(-sim.ball_vy)
                        hit = True
                        break
                if hit:
                    break

            if sim.bricks_cleared == sim.total_bricks:
                # Immediate full clear wins big
                val = 10000.0 - t
                if val > best_score:
                    best_score = val
                    best_offset = actual_off
                break
            if sim.ball_vy > 0.0 and sim.ball_y >= PADDLE_Y - BALL_RADIUS:
                # Reward clearing more bricks, faster first hit, and smaller paddle travel
                travel_cost = 0.002 * abs(desired_center - paddle_center)
                # Slightly prefer higher angles to keep bounces lively & break top rows
                angle_bonus = 0.15 * abs(actual_off)
                val = hits * 100.0 - 0.12 * first_hit_t - travel_cost + angle_bonus
                if val > best_score:
                    best_score = val
                    best_offset = actual_off
                break
        else:
            travel_cost = 0.002 * abs(desired_center - paddle_center)
            val = (sim.bricks_cleared - start_cleared) * 100.0 - 0.12 * first_hit_t - travel_cost
            if val > best_score:
                best_score = val
                best_offset = actual_off

    return best_offset


def run_track_ball_baseline(level_id: str = "classic-5x10", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    """Naive baseline: move paddle center toward current ball x."""
    env = BreakoutEnv()
    obs = env.reset(level_id=level_id, seed=seed)
    actions: list[str] = []
    deadzone = 3.0
    while not env.done:
        pc = obs["paddle_center"]
        bx = obs["ball_x"]
        if bx < pc - deadzone:
            act = "L"
        elif bx > pc + deadzone:
            act = "R"
        else:
            act = "N"
        actions.append(act)
        obs, _, _, _ = env.step(act)
    return actions, {"policy": "follow_ball_x", "deadzone_px": deadzone}


def run_intercept_angle_agent(level_id: str = "classic-5x10", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    """Exact bounce-intercept predictor + paddle-deflection brick-aiming agent."""
    env = BreakoutEnv()
    obs = env.reset(level_id=level_id, seed=seed)
    actions: list[str] = []

    cached_target_x: float | None = None
    last_ball_dir = (0.0, 0.0)
    last_bricks_cleared = -1
    last_paddle_hits = -1

    while not env.done:
        bx, by = obs["ball_x"], obs["ball_y"]
        vx, vy = obs["ball_vx"], obs["ball_vy"]
        pc = obs["paddle_center"]

        # Recompute intercept & optimal aim offset only when trajectory/grid changes
        if (
            cached_target_x is None
            or env.bricks_cleared != last_bricks_cleared
            or env.paddle_hits != last_paddle_hits
            or (vx, vy) != last_ball_dir
        ):
            intercept_x, _ = _predict_intercept_and_ticks(env)
            aim_offset = _choose_aim_offset(env, intercept_x)
            target_center = intercept_x - aim_offset * (PADDLE_WIDTH / 2.0)
            target_center = max(PADDLE_WIDTH / 2.0, min(ARENA_WIDTH - PADDLE_WIDTH / 2.0, target_center))
            cached_target_x = target_center
            last_bricks_cleared = env.bricks_cleared
            last_paddle_hits = env.paddle_hits
            last_ball_dir = (vx, vy)

        # Move paddle toward target center
        diff = cached_target_x - pc
        if diff < -3.0:
            act = "L"
        elif diff > 3.0:
            act = "R"
        else:
            act = "N"

        actions.append(act)
        obs, _, _, _ = env.step(act)

    return actions, {"policy": "predict_intercept_plus_angle_aim"}


# ---------------------------------------------------------------------------
# Verification & CLI
# ---------------------------------------------------------------------------

def _get_commit_sha() -> str:
    try:
        res = subprocess.run(
            ["git", "rev-parse", "HEAD"],
            cwd=ROOT,
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip()
    except Exception:
        pass
    return "0000000000000000000000000000000000000000"


def replay_once(level_id: str, seed: int, actions: list[str]) -> dict[str, Any]:
    env = BreakoutEnv()
    env.reset(level_id=level_id, seed=seed)
    done = False
    steps = 0
    last_info: dict[str, Any] = {}
    for act in actions:
        if done:
            break
        _, _, done, last_info = env.step(act)
        steps += 1
    return {
        "final_score": env.score(),
        "frames_or_moves": steps,
        "determinism_hash": env.state_hash(),
        "done": done,
        "info": last_info,
    }


def verify_snapshot_restore(level_id: str = "classic-5x10", seed: int = 42) -> bool:
    """Verify snapshot/restore yields bit-identical state hash."""
    env = BreakoutEnv()
    env.reset(level_id=level_id, seed=seed)
    for act in ["L", "L", "N", "R", "R", "R", "N", "L", "L", "N"]:
        env.step(act)
    snap = copy.deepcopy(env.snapshot())
    h_before = env.state_hash()
    for act in ["R", "N", "L", "L", "R", "N"]:
        env.step(act)
    h_after_run1 = env.state_hash()
    env.restore(snap)
    assert env.state_hash() == h_before, "restore hash mismatch"
    for act in ["R", "N", "L", "L", "R", "N"]:
        env.step(act)
    assert env.state_hash() == h_after_run1, "post-restore divergence"
    return True


def main() -> int:
    level_id = "classic-5x10"
    seed = 42
    runs_dir = ROOT / "submissions" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    commit_sha = _get_commit_sha()
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    assert verify_snapshot_restore(level_id=level_id, seed=seed)
    print("[OK] snapshot/restore determinism verified")

    suites = [
        ("track_ball_baseline", "baseline", run_track_ball_baseline, "Naive follow-ball-x paddle controller."),
        ("intercept_angle_agent", "solver", run_intercept_angle_agent, "Predicts exact bounce intercept x and aims paddle deflection toward remaining bricks."),
    ]

    for agent_id, tier, fn, notes in suites:
        actions, extra = fn(level_id=level_id, seed=seed)
        r1 = replay_once(level_id, seed, actions)
        r2 = replay_once(level_id, seed, actions)
        assert r1["determinism_hash"] == r2["determinism_hash"], f"hash mismatch for {agent_id}"
        assert r1["final_score"] == r2["final_score"], f"score mismatch for {agent_id}"
        assert r1["frames_or_moves"] == r2["frames_or_moves"], f"frames mismatch for {agent_id}"

        replay = {
            "schema_version": "1.0",
            "game_id": BreakoutEnv.game_id,
            "commit_sha": commit_sha,
            "level_id": level_id,
            "rng_seed": seed,
            "tick_rate_hz": BreakoutEnv.tick_rate_hz,
            "actions": actions,
            "final_score": r1["final_score"],
            "frames_or_moves": r1["frames_or_moves"],
            "metric_label": BreakoutEnv.metric_label,
            "higher_is_better": BreakoutEnv.higher_is_better,
            "determinism_hash": r1["determinism_hash"],
            "agent_id": agent_id,
            "agent_tier": tier,
            "verified_at": now_iso,
            "verified_double_run": True,
            "notes": notes,
            "extra": {**r1["info"], **extra},
        }
        out_path = runs_dir / f"breakout_{agent_id}_seed{seed}.json"
        out_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
        info = r1["info"]
        print(
            f"[VERIFIED] {agent_id}: bricks={info['bricks_cleared']}/{info['total_bricks']} "
            f"won={info['won']} frames={r1['frames_or_moves']} lives={info['lives_remaining']} "
            f"brick_pts={info['brick_points']} score={r1['final_score']} "
            f"hash={r1['determinism_hash']} -> {out_path}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
