"""Deterministic discrete-action Cart-Pole stabilization + target-reach benchmark.

Features:
- Nonlinear cart-pole dynamics integrated with 4th-order Runge-Kutta (RK4) at 50 Hz.
- Discrete force actions: -1 (push left), 0 (coast), +1 (push right).
- Multi-waypoint target tracking: keep pole upright while visiting & holding target x positions.
- Primary metric: control_score (higher is better).
- Pure Python stdlib, bit-exact deterministic snapshot/restore.
"""
from __future__ import annotations

import math
from typing import Any

from harness.runner import BaseEnv

GRAVITY = 9.8
MASS_CART = 1.0
MASS_POLE = 0.1
TOTAL_MASS = MASS_CART + MASS_POLE
HALF_LEN = 0.5
POLE_MASS_LEN = MASS_POLE * HALF_LEN
FORCE_MAG = 10.0
DT = 0.02  # 50 Hz

X_LIMIT = 2.4
THETA_LIMIT = 0.28  # ~16 degrees
MAX_TICKS = 500
TARGET_TOL = 0.12
HOLD_REQUIRED = 18

LEVEL_TARGETS: dict[str, list[float]] = {
    "waypoints-4": [0.85, -0.75, 0.55, 0.0],
    "hold-center": [0.0],
    "step-right": [1.0, 0.0],
}


def _r(val: float) -> float:
    return round(val, 6)


def _derivs(x: float, x_dot: float, theta: float, theta_dot: float, force: float) -> tuple[float, float, float, float]:
    cos_t = math.cos(theta)
    sin_t = math.sin(theta)
    temp = (force + POLE_MASS_LEN * theta_dot * theta_dot * sin_t) / TOTAL_MASS
    theta_acc = (GRAVITY * sin_t - cos_t * temp) / (
        HALF_LEN * (4.0 / 3.0 - MASS_POLE * cos_t * cos_t / TOTAL_MASS)
    )
    x_acc = temp - POLE_MASS_LEN * theta_acc * cos_t / TOTAL_MASS
    return x_dot, x_acc, theta_dot, theta_acc


def _rk4_step(
    x: float, x_dot: float, theta: float, theta_dot: float, force: float, dt: float
) -> tuple[float, float, float, float]:
    k1 = _derivs(x, x_dot, theta, theta_dot, force)
    k2 = _derivs(
        x + 0.5 * dt * k1[0],
        x_dot + 0.5 * dt * k1[1],
        theta + 0.5 * dt * k1[2],
        theta_dot + 0.5 * dt * k1[3],
        force,
    )
    k3 = _derivs(
        x + 0.5 * dt * k2[0],
        x_dot + 0.5 * dt * k2[1],
        theta + 0.5 * dt * k2[2],
        theta_dot + 0.5 * dt * k2[3],
        force,
    )
    k4 = _derivs(
        x + dt * k3[0],
        x_dot + dt * k3[1],
        theta + dt * k3[2],
        theta_dot + dt * k3[3],
        force,
    )
    nx = x + (dt / 6.0) * (k1[0] + 2.0 * k2[0] + 2.0 * k3[0] + k4[0])
    nxd = x_dot + (dt / 6.0) * (k1[1] + 2.0 * k2[1] + 2.0 * k3[1] + k4[1])
    nt = theta + (dt / 6.0) * (k1[2] + 2.0 * k2[2] + 2.0 * k3[2] + k4[2])
    ntd = theta_dot + (dt / 6.0) * (k1[3] + 2.0 * k2[3] + 2.0 * k3[3] + k4[3])
    return _r(nx), _r(nxd), _r(nt), _r(ntd)


class PendulumCartEnv(BaseEnv):
    game_id = "pendulum_cart"
    tick_rate_hz = 50.0
    metric_label = "control_score"
    higher_is_better = True

    def __init__(self) -> None:
        self.level_id = "waypoints-4"
        self.seed = 0
        self.targets: list[float] = list(LEVEL_TARGETS["waypoints-4"])
        self.target_idx = 0
        self.hold_ticks = 0
        self.targets_reached = 0
        self.ticks = 0
        self.control_score = 0.0
        self.failed = False
        self.done = False

        self.x = 0.0
        self.x_dot = 0.0
        self.theta = 0.04
        self.theta_dot = 0.0

    def active_target(self) -> float:
        return self.targets[min(self.target_idx, len(self.targets) - 1)]

    def reset(self, seed: int = 0, level_id: str = "waypoints-4") -> dict[str, Any]:
        self.seed = int(seed)
        self.level_id = level_id if level_id in LEVEL_TARGETS else "waypoints-4"
        self.targets = list(LEVEL_TARGETS[self.level_id])
        self.target_idx = 0
        self.hold_ticks = 0
        self.targets_reached = 0
        self.ticks = 0
        self.control_score = 0.0
        self.failed = False
        self.done = False

        # Deterministic slight initial tilt keyed by seed
        tilt = 0.045 if (self.seed % 2 == 0) else -0.045
        self.x = 0.0
        self.x_dot = 0.0
        self.theta = _r(tilt + ((self.seed % 5) - 2) * 0.005)
        self.theta_dot = 0.0
        return self.snapshot()

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self.snapshot(), 0.0, True, self._info()

        a = int(action)
        if a < 0:
            force = -FORCE_MAG
        elif a > 0:
            force = FORCE_MAG
        else:
            force = 0.0

        self.x, self.x_dot, self.theta, self.theta_dot = _rk4_step(
            self.x, self.x_dot, self.theta, self.theta_dot, force, DT
        )
        self.ticks += 1

        # Failure conditions
        if abs(self.x) > X_LIMIT or abs(self.theta) > THETA_LIMIT:
            self.failed = True
            self.done = True
            reward = -50.0
            self.control_score = _r(self.control_score + reward)
            return self.snapshot(), reward, True, self._info()

        # Reward shaping: stay upright + proximity to target + hold bonus
        tgt = self.active_target()
        err_x = abs(self.x - tgt)
        reward = 1.0 + max(0.0, 1.0 - err_x / 1.5) * 0.8 - abs(self.theta) * 1.2

        if err_x <= TARGET_TOL and abs(self.theta) <= 0.12:
            self.hold_ticks += 1
            reward += 0.7
            if self.hold_ticks >= HOLD_REQUIRED and self.target_idx < len(self.targets):
                self.targets_reached += 1
                self.target_idx += 1
                self.hold_ticks = 0
                reward += 150.0
        else:
            self.hold_ticks = max(0, self.hold_ticks - 1)

        self.control_score = _r(self.control_score + reward)

        if self.ticks >= MAX_TICKS:
            self.done = True

        return self.snapshot(), reward, self.done, self._info()

    def _info(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "ticks_survived": self.ticks,
            "targets_reached": self.targets_reached,
            "total_targets": len(self.targets),
            "all_targets_cleared": self.targets_reached >= len(self.targets),
            "failed": self.failed,
            "final_x": self.x,
            "final_theta": self.theta,
            "control_score": self.control_score,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "ticks": self.ticks,
            "target_idx": self.target_idx,
            "hold_ticks": self.hold_ticks,
            "targets_reached": self.targets_reached,
            "control_score": _r(self.control_score),
            "failed": self.failed,
            "done": self.done,
            "x": _r(self.x),
            "x_dot": _r(self.x_dot),
            "theta": _r(self.theta),
            "theta_dot": _r(self.theta_dot),
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = snap["level_id"]
        self.ticks = snap["ticks"]
        self.target_idx = snap["target_idx"]
        self.hold_ticks = snap["hold_ticks"]
        self.targets_reached = snap["targets_reached"]
        self.control_score = snap["control_score"]
        self.failed = snap["failed"]
        self.done = snap["done"]
        self.x = snap["x"]
        self.x_dot = snap["x_dot"]
        self.theta = snap["theta"]
        self.theta_dot = snap["theta_dot"]

    def score(self) -> float:
        return round(self.control_score, 2)


def run_sign_angle_baseline(
    level_id: str = "waypoints-4", seed: int = 0
) -> tuple[list[int], dict[str, Any]]:
    """Baseline: naive bang-bang push toward pole lean direction."""
    env = PendulumCartEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[int] = []
    for _ in range(MAX_TICKS):
        if env.done:
            break
        act = 1 if env.theta >= 0.0 else -1
        actions.append(act)
        env.step(act)
    return actions, {"policy": "naive_sign_angle_baseline"}


def run_lqr_discrete_solver(
    level_id: str = "waypoints-4", seed: int = 0
) -> tuple[list[int], dict[str, Any]]:
    """Discrete LQR / state-feedback controller with target tracking."""
    env = PendulumCartEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[int] = []
    # LQR-style feedback gains tuned for (x_err, x_dot, theta, theta_dot)
    kx = 1.65
    kxd = 2.45
    kt = 26.0
    ktd = 7.2
    for _ in range(MAX_TICKS):
        if env.done:
            break
        tgt = env.active_target()
        # Clamp virtual target step to keep pole angle well inside limits during transit
        x_err = max(-0.85, min(0.85, env.x - tgt))
        u = kx * x_err + kxd * env.x_dot + kt * env.theta + ktd * env.theta_dot
        if u > 0.35:
            act = 1
        elif u < -0.35:
            act = -1
        else:
            act = 0
        actions.append(act)
        env.step(act)
    return actions, {"policy": "discrete_lqr_target_tracker"}


__all__ = [
    "PendulumCartEnv",
    "LEVEL_TARGETS",
    "run_sign_angle_baseline",
    "run_lqr_discrete_solver",
]
