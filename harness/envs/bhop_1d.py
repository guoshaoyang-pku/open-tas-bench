"""Deterministic Quake/Source-style bunnyhop air-strafe speedrun environment.

Features:
- 100 Hz tickrate with authentic pm_accelerate dot-product air-strafe acceleration.
- Landing-tick friction penalty: jumping on the exact landing tick preserves 100% momentum,
  while spending extra ticks on the ground applies heavy friction and kills bhop speed.
- Primary metric: ticks_to_finish (lower is better; MAX_TICKS if unfinished).
- Pure Python stdlib, bit-exact deterministic snapshot/restore.
"""
from __future__ import annotations

import math
from typing import Any

from harness.runner import BaseEnv

MAX_TICKS = 1000
DT = 0.01  # 100 Hz
FINISH_X = 120.0
CORRIDOR_HALF_Y = 6.0

GRAVITY = 28.0
JUMP_SPEED = 9.2
MAX_GROUND_SPEED = 10.0
GROUND_ACCEL = 10.0
AIR_ACCEL = 140.0
AIR_WISH_CAP = 1.6
GROUND_FRICTION = 0.86
YAW_STEP = 0.042  # rad/tick


def _r(v: float) -> float:
    return round(v, 6)


def _wrap_angle(a: float) -> float:
    while a > math.pi:
        a -= 2.0 * math.pi
    while a < -math.pi:
        a += 2.0 * math.pi
    return a


class Bhop1DEnv(BaseEnv):
    game_id = "bhop_1d"
    tick_rate_hz = 100.0
    metric_label = "ticks_to_finish"
    higher_is_better = False

    def __init__(self) -> None:
        self.level_id = "corridor-120u"
        self.seed = 0
        self.x = 0.0
        self.y = 0.0
        self.z = 0.0
        self.vx = 0.0
        self.vy = 0.0
        self.vz = 0.0
        self.yaw = 0.0
        self.ticks = 0
        self.ground_ticks = 0
        self.perfect_hops = 0
        self.max_speed = 0.0
        self.finished = False
        self.done = False

    def reset(self, seed: int = 0, level_id: str = "corridor-120u") -> dict[str, Any]:
        self.seed = int(seed)
        self.level_id = level_id
        self.x = 0.0
        self.y = 0.0
        self.z = 0.0
        self.vx = 0.0
        self.vy = 0.0
        self.vz = 0.0
        self.yaw = 0.0
        self.ticks = 0
        self.ground_ticks = 0
        self.perfect_hops = 0
        self.max_speed = 0.0
        self.finished = False
        self.done = False
        return self.snapshot()

    def _accelerate(self, wish_x: float, wish_y: float, wish_speed: float, accel: float) -> None:
        current_speed = self.vx * wish_x + self.vy * wish_y
        add_speed = wish_speed - current_speed
        if add_speed <= 0.0:
            return
        accel_speed = accel * wish_speed * DT
        if accel_speed > add_speed:
            accel_speed = add_speed
        self.vx += accel_speed * wish_x
        self.vy += accel_speed * wish_y

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self.snapshot(), 0.0, True, self._info()

        # Action: [jump (0,1), strafe (-1,0,1), yaw_delta (-1,0,1)]
        jump = 1 if int(action[0]) != 0 else 0
        strafe = int(action[1])
        strafe = -1 if strafe < 0 else (1 if strafe > 0 else 0)
        yaw_dir = int(action[2])
        yaw_dir = -1 if yaw_dir < 0 else (1 if yaw_dir > 0 else 0)

        self.yaw = _wrap_angle(self.yaw + yaw_dir * YAW_STEP)

        # Forward / right unit vectors from yaw
        fx = math.cos(self.yaw)
        fy = math.sin(self.yaw)
        rx = -fy
        ry = fx

        on_ground = self.z <= 0.0 and self.vz <= 0.0
        jumped_this_tick = False

        if on_ground:
            if jump:
                # Perfect hop if jumped on the first tick of touching ground (ground_ticks == 0)
                if self.ground_ticks == 0 and self.ticks > 0:
                    self.perfect_hops += 1
                self.vz = JUMP_SPEED
                self.ground_ticks = 0
                on_ground = False
                jumped_this_tick = True
            else:
                self.ground_ticks += 1
                # Heavy ground friction kills bhop momentum
                self.vx *= GROUND_FRICTION
                self.vy *= GROUND_FRICTION

        # Build wish direction (forward + strafe when grounded; pure strafe in air for bhop!)
        if on_ground:
            wx = fx + rx * strafe * 0.5
            wy = fy + ry * strafe * 0.5
            mag = math.hypot(wx, wy)
            if mag > 1e-9:
                wx, wy = wx / mag, wy / mag
            self._accelerate(wx, wy, MAX_GROUND_SPEED, GROUND_ACCEL)
        else:
            if strafe != 0:
                wx = rx * strafe
                wy = ry * strafe
                # Classic Quake air-strafe acceleration
                self._accelerate(wx, wy, AIR_WISH_CAP, AIR_ACCEL)
            elif jumped_this_tick:
                # Small forward push on takeoff if no strafe
                self._accelerate(fx, fy, MAX_GROUND_SPEED, GROUND_ACCEL * 0.5)

        # Vertical integration
        if not on_ground:
            self.z += self.vz * DT
            self.vz -= GRAVITY * DT
            if self.z <= 0.0:
                self.z = 0.0
                self.vz = 0.0
                self.ground_ticks = 0

        # Horizontal integration + corridor walls
        self.x += self.vx * DT
        self.y += self.vy * DT
        if self.y > CORRIDOR_HALF_Y:
            self.y = CORRIDOR_HALF_Y
            self.vy = -abs(self.vy) * 0.5
        elif self.y < -CORRIDOR_HALF_Y:
            self.y = -CORRIDOR_HALF_Y
            self.vy = abs(self.vy) * 0.5

        self.x = _r(self.x)
        self.y = _r(self.y)
        self.z = _r(self.z)
        self.vx = _r(self.vx)
        self.vy = _r(self.vy)
        self.vz = _r(self.vz)
        self.yaw = _r(self.yaw)

        speed = _r(math.hypot(self.vx, self.vy))
        if speed > self.max_speed:
            self.max_speed = speed

        self.ticks += 1
        if self.x >= FINISH_X:
            self.finished = True
            self.done = True
            return self.snapshot(), 100.0, True, self._info()

        if self.ticks >= MAX_TICKS:
            self.done = True

        return self.snapshot(), -1.0, self.done, self._info()

    def _info(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "finished": self.finished,
            "ticks": self.ticks,
            "perfect_hops": self.perfect_hops,
            "max_speed": _r(self.max_speed),
            "final_x": self.x,
            "final_y": self.y,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "x": _r(self.x),
            "y": _r(self.y),
            "z": _r(self.z),
            "vx": _r(self.vx),
            "vy": _r(self.vy),
            "vz": _r(self.vz),
            "yaw": _r(self.yaw),
            "ticks": self.ticks,
            "ground_ticks": self.ground_ticks,
            "perfect_hops": self.perfect_hops,
            "max_speed": _r(self.max_speed),
            "finished": self.finished,
            "done": self.done,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = snap["level_id"]
        self.x = snap["x"]
        self.y = snap["y"]
        self.z = snap["z"]
        self.vx = snap["vx"]
        self.vy = snap["vy"]
        self.vz = snap["vz"]
        self.yaw = snap["yaw"]
        self.ticks = snap["ticks"]
        self.ground_ticks = snap["ground_ticks"]
        self.perfect_hops = snap["perfect_hops"]
        self.max_speed = snap["max_speed"]
        self.finished = snap["finished"]
        self.done = snap["done"]

    def score(self) -> float:
        return float(self.ticks if self.finished else MAX_TICKS)


def run_walk_baseline(
    level_id: str = "corridor-120u", seed: int = 0
) -> tuple[list[list[int]], dict[str, Any]]:
    """Baseline: normal running straight ahead with no bunnyhop or air-strafing."""
    env = Bhop1DEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[list[int]] = []
    for _ in range(MAX_TICKS):
        if env.done:
            break
        act = [0, 0, 0]
        actions.append(act)
        env.step(act)
    return actions, {"policy": "plain_run_baseline"}


def run_airstrafe_bhop_solver(
    level_id: str = "corridor-120u", seed: int = 0
) -> tuple[list[list[int]], dict[str, Any]]:
    """Frame-perfect bunnyhop + alternating air-strafe speedrun controller."""
    env = Bhop1DEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[list[int]] = []
    strafe_sign = 1
    for _ in range(MAX_TICKS):
        if env.done:
            break
        # Wait briefly on ground until initial speed approaches cap? Actually jump once vx >= 6.5
        if env.z <= 0.0 and env.vz <= 0.0:
            if env.ticks == 0 or env.vx >= 5.0:
                jump = 1
            else:
                jump = 0
        else:
            jump = 0

        # Flip strafe direction every time yaw drifts past +/-0.32 rad (or near corridor wall)
        if env.yaw > 0.28 or env.y > 3.2:
            strafe_sign = -1
        elif env.yaw < -0.28 or env.y < -3.2:
            strafe_sign = 1

        if env.z <= 0.0 and env.vx < 5.0:
            strafe = 0
            yaw_d = 0
        else:
            strafe = strafe_sign
            yaw_d = strafe_sign

        act = [jump, strafe, yaw_d]
        actions.append(act)
        env.step(act)
    return actions, {"policy": "frame_perfect_airstrafe_bhop_solver"}
