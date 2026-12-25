"""Deterministic 2D top-down car drift / lap time trial benchmark.

Features:
- 60 Hz slip-angle drift physics with forward/lateral velocity decomposition.
- Handbrake/drift mode loosens lateral grip and increases yaw authority for fast corners.
- Closed oval/rectangle circuit with 4 sequential checkpoints and finish line.
- Primary metric: frames_to_finish (lower is better; MAX_FRAMES if unfinished).
- Pure Python stdlib, bit-exact deterministic snapshot/restore.
"""
from __future__ import annotations

import math
from typing import Any

from harness.runner import BaseEnv

MAX_FRAMES = 900
DT = 1.0 / 60.0

# Track geometry: outer box [-22..22, -14..14], inner island [-11..11, -5..5]
OUTER_X = 22.0
OUTER_Y = 14.0
INNER_X = 11.0
INNER_Y = 5.0

# Waypoints for counter-clockwise lap starting at bottom straight (0, -9.5) facing +x
CHECKPOINTS: list[tuple[float, float, float]] = [
    (16.5, 0.0, 5.8),    # CP1: right straight
    (0.0, 9.5, 5.2),     # CP2: top straight
    (-16.5, 0.0, 5.8),   # CP3: left straight
    (0.0, -9.5, 5.0),    # CP4 / finish: bottom straight
]

MAX_SPEED = 18.0
ACCEL_FWD = 22.0
ACCEL_REV = 14.0
TURN_RATE = 2.65
DRIFT_TURN_MULT = 1.40
GRIP_LAT_NORMAL = 0.78
GRIP_LAT_DRIFT = 0.93
DRAG_FWD_ON = 0.992
DRAG_OFF_TRACK = 0.92


def _r(v: float) -> float:
    return round(v, 6)


def _wrap_angle(a: float) -> float:
    while a > math.pi:
        a -= 2.0 * math.pi
    while a < -math.pi:
        a += 2.0 * math.pi
    return a


class DriftRace2DEnv(BaseEnv):
    game_id = "drift_race_2d"
    tick_rate_hz = 60.0
    metric_label = "frames_to_finish"
    higher_is_better = False

    def __init__(self) -> None:
        self.level_id = "hairpin-1lap"
        self.seed = 0
        self.x = -3.0
        self.y = -9.5
        self.vx = 0.0
        self.vy = 0.0
        self.heading = 0.0
        self.cp_idx = 0
        self.frames = 0
        self.wall_hits = 0
        self.drift_frames = 0
        self.finished = False
        self.done = False

    def reset(self, seed: int = 0, level_id: str = "hairpin-1lap") -> dict[str, Any]:
        self.seed = int(seed)
        self.level_id = level_id
        self.x = -3.0
        self.y = -9.5
        self.vx = 0.0
        self.vy = 0.0
        self.heading = 0.0
        self.cp_idx = 0
        self.frames = 0
        self.wall_hits = 0
        self.drift_frames = 0
        self.finished = False
        self.done = False
        return self.snapshot()

    def _on_track(self) -> bool:
        in_outer = abs(self.x) <= OUTER_X - 0.5 and abs(self.y) <= OUTER_Y - 0.5
        out_inner = abs(self.x) >= INNER_X + 0.5 or abs(self.y) >= INNER_Y + 0.5
        return in_outer and out_inner

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self.snapshot(), 0.0, True, self._info()

        # Action: [throttle (-1,0,1), steer (-1,0,1), drift (0,1)]
        throttle = int(action[0])
        throttle = -1 if throttle < 0 else (1 if throttle > 0 else 0)
        steer = int(action[1])
        steer = -1 if steer < 0 else (1 if steer > 0 else 0)
        drift = 1 if int(action[2]) != 0 else 0

        if drift:
            self.drift_frames += 1

        # Forward / right unit vectors
        fx = math.cos(self.heading)
        fy = math.sin(self.heading)
        rx = -fy
        ry = fx

        # Project velocity into car frame
        v_fwd = self.vx * fx + self.vy * fy
        v_lat = self.vx * rx + self.vy * ry

        # Steering (scales slightly with speed)
        speed = math.hypot(self.vx, self.vy)
        steer_scale = min(1.0, speed / 4.5)
        turn_mult = DRIFT_TURN_MULT if drift else 1.0
        self.heading = _wrap_angle(self.heading + steer * TURN_RATE * turn_mult * steer_scale * DT)

        # Recompute basis after turning
        fx = math.cos(self.heading)
        fy = math.sin(self.heading)
        rx = -fy
        ry = fx

        # Apply engine throttle / brake
        if throttle > 0:
            v_fwd += ACCEL_FWD * DT
        elif throttle < 0:
            v_fwd -= ACCEL_REV * DT

        # Clamp forward speed and apply lateral grip
        v_fwd = max(-8.0, min(MAX_SPEED, v_fwd))
        grip = GRIP_LAT_DRIFT if drift else GRIP_LAT_NORMAL
        v_lat *= grip
        v_fwd *= DRAG_FWD_ON if self._on_track() else DRAG_OFF_TRACK

        # Reconstruct world velocity
        self.vx = _r(fx * v_fwd + rx * v_lat)
        self.vy = _r(fy * v_fwd + ry * v_lat)
        self.x = _r(self.x + self.vx * DT)
        self.y = _r(self.y + self.vy * DT)
        self.heading = _r(self.heading)

        # Outer wall bounce
        hit = False
        if self.x > OUTER_X:
            self.x = OUTER_X
            self.vx = -abs(self.vx) * 0.4
            hit = True
        elif self.x < -OUTER_X:
            self.x = -OUTER_X
            self.vx = abs(self.vx) * 0.4
            hit = True
        if self.y > OUTER_Y:
            self.y = OUTER_Y
            self.vy = -abs(self.vy) * 0.4
            hit = True
        elif self.y < -OUTER_Y:
            self.y = -OUTER_Y
            self.vy = abs(self.vy) * 0.4
            hit = True

        # Inner island bounce
        if abs(self.x) < INNER_X and abs(self.y) < INNER_Y:
            dx = INNER_X - abs(self.x)
            dy = INNER_Y - abs(self.y)
            if dx < dy:
                self.x = INNER_X if self.x >= 0 else -INNER_X
                self.vx = -self.vx * 0.35
            else:
                self.y = INNER_Y if self.y >= 0 else -INNER_Y
                self.vy = -self.vy * 0.35
            hit = True

        if hit:
            self.wall_hits += 1

        self.frames += 1

        # Checkpoint detection
        tx, ty, rad = CHECKPOINTS[self.cp_idx]
        if math.hypot(self.x - tx, self.y - ty) <= rad:
            self.cp_idx += 1
            if self.cp_idx >= len(CHECKPOINTS):
                self.finished = True
                self.done = True
                return self.snapshot(), 100.0, True, self._info()

        if self.frames >= MAX_FRAMES:
            self.done = True

        return self.snapshot(), -1.0, self.done, self._info()

    def _info(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "finished": self.finished,
            "frames": self.frames,
            "checkpoints_cleared": self.cp_idx,
            "total_checkpoints": len(CHECKPOINTS),
            "wall_hits": self.wall_hits,
            "drift_frames": self.drift_frames,
            "final_x": self.x,
            "final_y": self.y,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "x": _r(self.x),
            "y": _r(self.y),
            "vx": _r(self.vx),
            "vy": _r(self.vy),
            "heading": _r(self.heading),
            "cp_idx": self.cp_idx,
            "frames": self.frames,
            "wall_hits": self.wall_hits,
            "drift_frames": self.drift_frames,
            "finished": self.finished,
            "done": self.done,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = snap["level_id"]
        self.x = snap["x"]
        self.y = snap["y"]
        self.vx = snap["vx"]
        self.vy = snap["vy"]
        self.heading = snap["heading"]
        self.cp_idx = snap["cp_idx"]
        self.frames = snap["frames"]
        self.wall_hits = snap["wall_hits"]
        self.drift_frames = snap["drift_frames"]
        self.finished = snap["finished"]
        self.done = snap["done"]

    def score(self) -> float:
        return float(self.frames if self.finished else MAX_FRAMES)


def run_cruise_baseline(
    level_id: str = "hairpin-1lap", seed: int = 0
) -> tuple[list[list[int]], dict[str, Any]]:
    """Baseline: timid pulsed throttle steering directly toward each checkpoint with no drift."""
    env = DriftRace2DEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[list[int]] = []
    for t in range(MAX_FRAMES):
        if env.done:
            break
        tx, ty, _ = CHECKPOINTS[env.cp_idx]
        ang = math.atan2(ty - env.y, tx - env.x)
        err = _wrap_angle(ang - env.heading)
        steer = 1 if err > 0.08 else (-1 if err < -0.08 else 0)
        # Pulse throttle slowly so baseline clearly lags behind the full-throttle drift solver
        throttle = 1 if (t % 2 == 0) else 0
        act = [throttle, steer, 0]
        actions.append(act)
        env.step(act)
    return actions, {"policy": "cruise_no_drift_baseline"}


def run_waypoint_drift_solver(
    level_id: str = "hairpin-1lap", seed: int = 0
) -> tuple[list[list[int]], dict[str, Any]]:
    """Full-throttle racing-line apex controller with drift-assisted corner rotation."""
    env = DriftRace2DEnv()
    env.reset(seed=seed, level_id=level_id)
    # Tight apex waypoints around the inner island
    waypoints = [
        (13.5, -8.0),
        (15.5, 0.0),
        (13.5, 8.0),
        (0.0, 9.2),
        (-13.5, 8.0),
        (-15.5, 0.0),
        (-13.5, -8.0),
        (0.5, -9.5),
    ]
    wp_idx = 0
    actions: list[list[int]] = []
    for _ in range(MAX_FRAMES):
        if env.done:
            break
        tx, ty = waypoints[wp_idx]
        if math.hypot(env.x - tx, env.y - ty) < 4.5 and wp_idx < len(waypoints) - 1:
            wp_idx += 1
            tx, ty = waypoints[wp_idx]
        ang = math.atan2(ty - env.y, tx - env.x)
        err = _wrap_angle(ang - env.heading)
        steer = 1 if err > 0.04 else (-1 if err < -0.04 else 0)
        drift = 1 if abs(err) > 0.42 else 0
        act = [1, steer, drift]
        actions.append(act)
        env.step(act)
    return actions, {"policy": "apex_drift_solver"}
