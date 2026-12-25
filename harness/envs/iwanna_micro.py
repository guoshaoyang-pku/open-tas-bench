"""Deterministic 120 Hz I Wanna / IWBTG micro-engine + baseline & search TAS solver.

Zero copyrighted sprites, audio, or assets (pure Python stdlib).
Mechanics:
  - 120 Hz fixed-timestep simulation (1 tick = 1/120 s)
  - Double-jump with variable jump height (jump-cancel multiplier on release)
  - Exact triangular spike hitboxes (up / down / left / right)
  - Deterministic moving cherry hazards (circular hitboxes, sinusoidal/orbital/bouncing)
  - Save-point checkpoints (touch or shoot activates; death/restart resets to save point)
  - Three stages:
      1. stage-1-spike-corridor
      2. stage-2-cherry-avoidance
      3. stage-3-jump-cancel-tower

Action bitmask (int per 120 Hz tick):
  1  = LEFT
  2  = RIGHT
  4  = JUMP_HOLD
  8  = JUMP_PRESS
  16 = SHOOT
  32 = RESTART
"""
from __future__ import annotations

import copy
import datetime as dt
import hashlib
import heapq
import json
import math
import subprocess
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from harness.runner import BaseEnv  # noqa: E402

# Action bits
ACT_LEFT = 1
ACT_RIGHT = 2
ACT_JUMP_HOLD = 4
ACT_JUMP_PRESS = 8
ACT_SHOOT = 16
ACT_RESTART = 32

STAGES = (
    "stage-1-spike-corridor",
    "stage-2-cherry-avoidance",
    "stage-3-jump-cancel-tower",
)


def _q(val: float) -> float:
    """Canonical rounding to keep float snapshots bit-stable across platforms."""
    return round(float(val), 6)


def _point_in_triangle(
    px: float,
    py: float,
    ax: float,
    ay: float,
    bx: float,
    by: float,
    cx: float,
    cy: float,
) -> bool:
    """Deterministic barycentric sign test for point-in-triangle."""
    def sign(x1: float, y1: float, x2: float, y2: float, x3: float, y3: float) -> float:
        return (x1 - x3) * (y2 - y3) - (x2 - x3) * (y1 - y3)

    d1 = sign(px, py, ax, ay, bx, by)
    d2 = sign(px, py, bx, by, cx, cy)
    d3 = sign(px, py, cx, cy, ax, ay)
    has_neg = (d1 < 0.0) or (d2 < 0.0) or (d3 < 0.0)
    has_pos = (d1 > 0.0) or (d2 > 0.0) or (d3 > 0.0)
    return not (has_neg and has_pos)


def _segment_intersects_rect(
    x1: float, y1: float, x2: float, y2: float,
    rx: float, ry: float, rw: float, rh: float,
) -> bool:
    """Liang-Barsky segment-AABB test."""
    dx = x2 - x1
    dy = y2 - y1
    p = (-dx, dx, -dy, dy)
    q = (x1 - rx, rx + rw - x1, y1 - ry, ry + rh - y1)
    u1, u2 = 0.0, 1.0
    for pi, qi in zip(p, q):
        if pi == 0.0:
            if qi < 0.0:
                return False
        else:
            t = qi / pi
            if pi < 0.0:
                if t > u2:
                    return False
                if t > u1:
                    u1 = t
            else:
                if t < u1:
                    return False
                if t < u2:
                    u2 = t
    return u1 <= u2


def _rect_intersects_triangle(
    rx: float, ry: float, rw: float, rh: float,
    tri: tuple[tuple[float, float], tuple[float, float], tuple[float, float]],
) -> bool:
    """Exact AABB vs triangle intersection (corners, vertices, edges)."""
    # Quick bounding box reject
    xs = (tri[0][0], tri[1][0], tri[2][0])
    ys = (tri[0][1], tri[1][1], tri[2][1])
    if rx + rw <= min(xs) or rx >= max(xs) or ry + rh <= min(ys) or ry >= max(ys):
        return False

    # Any triangle vertex inside rect
    for vx, vy in tri:
        if rx <= vx <= rx + rw and ry <= vy <= ry + rh:
            return True

    # Any rect corner inside triangle
    (ax, ay), (bx, by), (cx, cy) = tri
    for px, py in (
        (rx, ry),
        (rx + rw, ry),
        (rx, ry + rh),
        (rx + rw, ry + rh),
    ):
        if _point_in_triangle(px, py, ax, ay, bx, by, cx, cy):
            return True

    # Any triangle edge intersecting rect
    edges = ((tri[0], tri[1]), (tri[1], tri[2]), (tri[2], tri[0]))
    for (x1, y1), (x2, y2) in edges:
        if _segment_intersects_rect(x1, y1, x2, y2, rx, ry, rw, rh):
            return True
    return False


def _rect_intersects_circle(
    rx: float, ry: float, rw: float, rh: float,
    cx: float, cy: float, cr: float,
) -> bool:
    closest_x = max(rx, min(cx, rx + rw))
    closest_y = max(ry, min(cy, ry + rh))
    dx = cx - closest_x
    dy = cy - closest_y
    return (dx * dx + dy * dy) < (cr * cr)


def _spike_triangle(x: float, y: float, size: float, direction: str) -> tuple[tuple[float, float], tuple[float, float], tuple[float, float]]:
    """Build IWBTG-style triangular spike hitbox inside tile [x, x+size] x [y, y+size]."""
    pad = 2.0  # slight needle fairness margin
    if direction == "up":
        return ((x + pad, y + size), (x + size - pad, y + size), (x + size * 0.5, y + 1.0))
    if direction == "down":
        return ((x + pad, y), (x + size - pad, y), (x + size * 0.5, y + size - 1.0))
    if direction == "left":
        return ((x + size, y + pad), (x + size, y + size - pad), (x + 1.0, y + size * 0.5))
    # right
    return ((x, y + pad), (x, y + size - pad), (x + size - 1.0, y + size * 0.5))


def _build_stage(level_id: str) -> dict[str, Any]:
    """Construct stage geometry purely in code (zero external assets).

    Coordinate system: +x right, +y down, tile size T = 32 px.
    """
    T = 32.0
    if level_id == "stage-1-spike-corridor":
        # Horizontal precision corridor with floor spikes, mid-corridor low ceiling,
        # save point, and final double-jump spike pit.
        W, H = 960.0, 384.0
        solids = [
            (0.0, 0.0, W, T),                # ceiling
            (0.0, 0.0, T, H),                # left wall
            (W - T, 0.0, T, H),              # right wall
            (0.0, H - T, W, T),              # floor
            # Mid raised platform + low overhang forcing jump-cancel control
            (320.0, H - 3 * T, 128.0, 2 * T),
            (320.0, 4 * T, 128.0, T),        # low ceiling above mid platform
            # Stepping pillar before final pit
            (608.0, H - 2 * T, 64.0, T),
            # Final elevated goal ledge
            (800.0, H - 3 * T, 128.0, 2 * T),
        ]
        spikes = [
            # First floor spike pair
            (160.0, H - 2 * T, T, "up"),
            (192.0, H - 2 * T, T, "up"),
            # Ceiling spikes above mid corridor
            (352.0, 5 * T, T, "down"),
            (384.0, 5 * T, T, "down"),
            # Floor spikes after mid platform
            (480.0, H - 2 * T, T, "up"),
            (512.0, H - 2 * T, T, "up"),
            # Spike pit before goal ledge
            (672.0, H - 2 * T, T, "up"),
            (704.0, H - 2 * T, T, "up"),
            (736.0, H - 2 * T, T, "up"),
            (768.0, H - 2 * T, T, "up"),
        ]
        cherries: list[dict[str, Any]] = []
        saves = [(416.0, H - 3 * T - 24.0, 20.0, 24.0)]
        spawn = (64.0, H - T - 20.0)
        goal = (864.0, H - 3 * T - 28.0, 24.0, 28.0)
        max_ticks = 1800

    elif level_id == "stage-2-cherry-avoidance":
        # Timing-based moving cherry gauntlet: vertical bobbers, horizontal sweeper,
        # and an orbital ring around the mid-stage save box.
        W, H = 960.0, 384.0
        solids = [
            (0.0, 0.0, W, T),
            (0.0, 0.0, T, H),
            (W - T, 0.0, T, H),
            (0.0, H - T, W, T),
            # Mid stepping ledges
            (256.0, H - 3 * T, 96.0, T),
            (448.0, H - 2 * T, 96.0, T),
            (640.0, H - 3 * T, 96.0, T),
        ]
        spikes = [
            (384.0, H - 2 * T, T, "up"),
            (416.0, H - 2 * T, T, "up"),
            (576.0, H - 2 * T, T, "up"),
            (608.0, H - 2 * T, T, "up"),
        ]
        cherries = [
            # Vertical bobbing cherries across lane 1
            {"mode": "sin_y", "bx": 192.0, "by": H - 4 * T, "amp": 68.0, "omega": 0.045, "phase": 0.0, "r": 11.0},
            {"mode": "sin_y", "bx": 288.0, "by": H - 5.5 * T, "amp": 52.0, "omega": 0.045, "phase": 1.6, "r": 11.0},
            # Horizontal sweeper above mid platform
            {"mode": "sin_x", "bx": 496.0, "by": H - 4.5 * T, "amp": 96.0, "omega": 0.038, "phase": 0.4, "r": 11.0},
            # Dual orbital cherries around save/lane 2
            {"mode": "orbit", "bx": 688.0, "by": H - 5.5 * T, "amp": 54.0, "omega": 0.042, "phase": 0.0, "r": 10.0},
            {"mode": "orbit", "bx": 688.0, "by": H - 5.5 * T, "amp": 54.0, "omega": 0.042, "phase": math.pi, "r": 10.0},
            # Fast vertical gatekeeper before goal
            {"mode": "sin_y", "bx": 800.0, "by": H - 4.2 * T, "amp": 74.0, "omega": 0.052, "phase": 2.2, "r": 11.0},
        ]
        saves = [(486.0, H - 2 * T - 24.0, 20.0, 24.0)]
        spawn = (64.0, H - T - 20.0)
        goal = (868.0, H - T - 28.0, 24.0, 28.0)
        max_ticks = 2160

    elif level_id == "stage-3-jump-cancel-tower":
        # Vertical ascent tower requiring controlled short-hops under spiked ceilings
        # and alternating left/right double-jump ascents.
        W, H = 512.0, 704.0
        solids = [
            (0.0, 0.0, W, T),                # roof
            (0.0, 0.0, T, H),                # left wall
            (W - T, 0.0, T, H),              # right wall
            (0.0, H - T, W, T),              # ground
            # Level 1 ledge (right)
            (288.0, H - 4 * T, 192.0, T),
            # Level 2 ledge (left) with spike ceiling above
            (32.0, H - 7.5 * T, 192.0, T),
            # Level 3 ledge (right)
            (288.0, H - 11 * T, 192.0, T),
            # Level 4 ledge (left)
            (32.0, H - 14.5 * T, 192.0, T),
            # Summit platform (center-right)
            (224.0, H - 18 * T, 256.0, T),
        ]
        spikes = [
            # Floor hazard band encouraging clean first ascent
            (320.0, H - 2 * T, T, "up"),
            (352.0, H - 2 * T, T, "up"),
            (384.0, H - 2 * T, T, "up"),
            # Low overhang spikes underneath L2 ceiling (punishes full-height overshoot!)
            (320.0, H - 7.5 * T + T, T, "down"),
            (352.0, H - 7.5 * T + T, T, "down"),
            # Wall spikes on left lip of L2 and right lip of L3
            (224.0, H - 7.5 * T, T, "right"),
            (256.0, H - 11 * T, T, "left"),
            # Ceiling spikes above L4 forcing short-hop jump-cancel before summit
            (64.0, T, T, "down"),
            (96.0, T, T, "down"),
            (128.0, T, T, "down"),
        ]
        cherries = [
            {"mode": "sin_x", "bx": 256.0, "by": H - 9.2 * T, "amp": 84.0, "omega": 0.04, "phase": 0.0, "r": 10.0},
            {"mode": "sin_y", "bx": 256.0, "by": H - 16.0 * T, "amp": 38.0, "omega": 0.048, "phase": 1.1, "r": 10.0},
        ]
        saves = [(384.0, H - 11 * T - 24.0, 20.0, 24.0)]
        spawn = (80.0, H - T - 20.0)
        goal = (368.0, H - 18 * T - 28.0, 24.0, 28.0)
        max_ticks = 2400

    else:
        raise ValueError(f"Unknown level_id: {level_id!r}. Valid: {STAGES}")

    return {
        "level_id": level_id,
        "width": W,
        "height": H,
        "solids": solids,
        "spikes": spikes,
        "cherries": cherries,
        "saves": saves,
        "spawn": spawn,
        "goal": goal,
        "max_ticks": max_ticks,
    }


class IwannaMicroEnv(BaseEnv):
    """Deterministic 120 Hz IWBTG-style micro-engine."""

    game_id = "iwanna-micro-120hz"
    tick_rate_hz = 120.0
    metric_label = "ticks to clear"
    higher_is_better = False

    # Physics tuned for 120 Hz (smooth, classic IWBTG feel)
    PLAYER_W = 12.0
    PLAYER_H = 20.0
    MOVE_SPEED = 1.25         # 150 px/sec
    GRAVITY = 0.07            # px/tick^2
    JUMP1_VY = -3.6           # single jump ~92.6 px apex
    JUMP2_VY = -3.0           # double jump ~64.3 px apex
    JUMP_CANCEL_MULT = 0.45   # classic IWBTG variable-height short-hop cancel
    MAX_FALL = 3.8
    BULLET_SPEED = 6.0
    MAX_BULLETS = 4

    def __init__(self) -> None:
        self.level_id = STAGES[0]
        self.seed = 0
        self.stage: dict[str, Any] = _build_stage(self.level_id)
        self._spike_tris: list[tuple[tuple[float, float], tuple[float, float], tuple[float, float]]] = []
        self.x = 0.0
        self.y = 0.0
        self.vx = 0.0
        self.vy = 0.0
        self.facing = 1
        self.on_ground = False
        self.jumps_left = 1
        self.prev_jump_hold = False
        self.save_x = 0.0
        self.save_y = 0.0
        self.saves_activated: list[int] = []
        self.bullets: list[dict[str, float]] = []
        self.ticks = 0
        self.deaths = 0
        self.cleared = False
        self.done = False
        self.jump_cancels = 0
        self.double_jumps = 0

    def reset(self, seed: int = 0, level_id: str = "stage-1-spike-corridor") -> dict[str, Any]:
        self.seed = int(seed)
        self.level_id = level_id
        self.stage = _build_stage(level_id)
        self._spike_tris = [_spike_triangle(sx, sy, sz, d) for (sx, sy, sz, d) in self.stage["spikes"]]
        self.x, self.y = self.stage["spawn"]
        self.save_x, self.save_y = self.stage["spawn"]
        self.vx = 0.0
        self.vy = 0.0
        self.facing = 1
        self.on_ground = False
        self.jumps_left = 1
        self.prev_jump_hold = False
        self.saves_activated = []
        self.bullets = []
        self.ticks = 0
        self.deaths = 0
        self.cleared = False
        self.done = False
        self.jump_cancels = 0
        self.double_jumps = 0
        return self.snapshot()

    def _cherry_pos(self, ch: dict[str, Any], tick: int) -> tuple[float, float]:
        t = tick * ch["omega"] + ch["phase"]
        mode = ch["mode"]
        if mode == "sin_y":
            return ch["bx"], ch["by"] + math.sin(t) * ch["amp"]
        if mode == "sin_x":
            return ch["bx"] + math.sin(t) * ch["amp"], ch["by"]
        # orbit
        return ch["bx"] + math.cos(t) * ch["amp"], ch["by"] + math.sin(t) * ch["amp"]

    def _reset_to_save(self) -> None:
        self.x = self.save_x
        self.y = self.save_y
        self.vx = 0.0
        self.vy = 0.0
        self.on_ground = False
        self.jumps_left = 1
        self.prev_jump_hold = False
        self.bullets = []

    def _resolve_horizontal(self) -> None:
        self.x = _q(self.x + self.vx)
        pw, ph = self.PLAYER_W, self.PLAYER_H
        for sx, sy, sw, sh in self.stage["solids"]:
            if self.x < sx + sw and self.x + pw > sx and self.y < sy + sh and self.y + ph > sy:
                if self.vx > 0:
                    self.x = _q(sx - pw)
                elif self.vx < 0:
                    self.x = _q(sx + sw)
                self.vx = 0.0

    def _resolve_vertical(self) -> None:
        self.y = _q(self.y + self.vy)
        self.on_ground = False
        pw, ph = self.PLAYER_W, self.PLAYER_H
        for sx, sy, sw, sh in self.stage["solids"]:
            if self.x < sx + sw and self.x + pw > sx and self.y < sy + sh and self.y + ph > sy:
                if self.vy > 0:
                    self.y = _q(sy - ph)
                    self.vy = 0.0
                    self.on_ground = True
                    self.jumps_left = 1  # air double-jump replenished on landing
                elif self.vy < 0:
                    self.y = _q(sy + sh)
                    self.vy = 0.0

    def _hit_hazard(self) -> bool:
        pw, ph = self.PLAYER_W, self.PLAYER_H
        for tri in self._spike_tris:
            if _rect_intersects_triangle(self.x, self.y, pw, ph, tri):
                return True
        for ch in self.stage["cherries"]:
            cx, cy = self._cherry_pos(ch, self.ticks)
            if _rect_intersects_circle(self.x, self.y, pw, ph, cx, cy, ch["r"]):
                return True
        return False

    def _dist_to_goal(self) -> float:
        gx, gy, gw, gh = self.stage["goal"]
        pcx = self.x + self.PLAYER_W * 0.5
        pcy = self.y + self.PLAYER_H * 0.5
        gcx = gx + gw * 0.5
        gcy = gy + gh * 0.5
        return math.hypot(gcx - pcx, gcy - pcy)

    def _update_bullets_and_saves(self) -> None:
        alive_bullets: list[dict[str, float]] = []
        for b in self.bullets:
            bx = _q(b["x"] + b["vx"])
            by = b["y"]
            hit_solid = False
            for sx, sy, sw, sh in self.stage["solids"]:
                if bx < sx + sw and bx + 4.0 > sx and by < sy + sh and by + 4.0 > sy:
                    hit_solid = True
                    break
            if hit_solid:
                continue
            for idx, (svx, svy, svw, svh) in enumerate(self.stage["saves"]):
                if bx < svx + svw and bx + 4.0 > svx and by < svy + svh and by + 4.0 > svy:
                    self.save_x = _q(svx + (svw - self.PLAYER_W) * 0.5)
                    self.save_y = _q(svy + svh - self.PLAYER_H)
                    if idx not in self.saves_activated:
                        self.saves_activated.append(idx)
            if 0.0 <= bx <= self.stage["width"]:
                alive_bullets.append({"x": bx, "y": by, "vx": b["vx"]})
        self.bullets = alive_bullets

        # Also activate save on direct player touch
        pw, ph = self.PLAYER_W, self.PLAYER_H
        for idx, (svx, svy, svw, svh) in enumerate(self.stage["saves"]):
            if self.x < svx + svw and self.x + pw > svx and self.y < svy + svh and self.y + ph > svy:
                self.save_x = _q(svx + (svw - self.PLAYER_W) * 0.5)
                self.save_y = _q(svy + svh - self.PLAYER_H)
                if idx not in self.saves_activated:
                    self.saves_activated.append(idx)

    def step(self, action: int) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self.snapshot(), 0.0, True, self._info()

        act = int(action)
        self.ticks += 1

        if act & ACT_RESTART:
            self._reset_to_save()
            self.deaths += 1
            if self.ticks >= self.stage["max_ticks"]:
                self.done = True
            return self.snapshot(), -1.0, self.done, self._info()

        left = bool(act & ACT_LEFT)
        right = bool(act & ACT_RIGHT)
        jump_hold = bool(act & ACT_JUMP_HOLD)
        jump_press = bool(act & ACT_JUMP_PRESS)
        shoot = bool(act & ACT_SHOOT)

        # Horizontal input
        if right and not left:
            self.vx = self.MOVE_SPEED
            self.facing = 1
        elif left and not right:
            self.vx = -self.MOVE_SPEED
            self.facing = -1
        else:
            self.vx = 0.0

        # Jump & double-jump
        if jump_press:
            if self.on_ground:
                self.vy = self.JUMP1_VY
                self.on_ground = False
            elif self.jumps_left > 0:
                self.vy = self.JUMP2_VY
                self.jumps_left -= 1
                self.double_jumps += 1

        # Variable jump height (jump-cancel on release while moving up)
        if not jump_hold and self.prev_jump_hold and self.vy < 0.0:
            self.vy = _q(self.vy * self.JUMP_CANCEL_MULT)
            self.jump_cancels += 1

        # Shoot bullet (save activation)
        if shoot and len(self.bullets) < self.MAX_BULLETS:
            self.bullets.append({
                "x": _q(self.x + self.PLAYER_W * 0.5),
                "y": _q(self.y + self.PLAYER_H * 0.5),
                "vx": self.BULLET_SPEED * self.facing,
            })

        # Gravity
        self.vy = _q(min(self.MAX_FALL, self.vy + self.GRAVITY))

        # Collisions
        self._resolve_horizontal()
        self._resolve_vertical()
        self._update_bullets_and_saves()

        self.prev_jump_hold = jump_hold

        # Check hazards -> reset to save point
        reward = -0.01
        if self._hit_hazard():
            self.deaths += 1
            reward = -10.0
            self._reset_to_save()
        else:
            gx, gy, gw, gh = self.stage["goal"]
            if (
                self.x < gx + gw
                and self.x + self.PLAYER_W > gx
                and self.y < gy + gh
                and self.y + self.PLAYER_H > gy
            ):
                self.cleared = True
                self.done = True
                reward = 100.0

        if self.ticks >= self.stage["max_ticks"]:
            self.done = True

        return self.snapshot(), reward, self.done, self._info()

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "ticks": self.ticks,
            "x": _q(self.x),
            "y": _q(self.y),
            "vx": _q(self.vx),
            "vy": _q(self.vy),
            "facing": self.facing,
            "on_ground": self.on_ground,
            "jumps_left": self.jumps_left,
            "prev_jump_hold": self.prev_jump_hold,
            "save_x": _q(self.save_x),
            "save_y": _q(self.save_y),
            "saves_activated": list(self.saves_activated),
            "bullets": [dict(b) for b in self.bullets],
            "deaths": self.deaths,
            "cleared": self.cleared,
            "done": self.done,
            "jump_cancels": self.jump_cancels,
            "double_jumps": self.double_jumps,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        if snap["level_id"] != self.level_id:
            self.level_id = snap["level_id"]
            self.stage = _build_stage(self.level_id)
            self._spike_tris = [_spike_triangle(sx, sy, sz, d) for (sx, sy, sz, d) in self.stage["spikes"]]
        self.ticks = snap["ticks"]
        self.x = snap["x"]
        self.y = snap["y"]
        self.vx = snap["vx"]
        self.vy = snap["vy"]
        self.facing = snap["facing"]
        self.on_ground = snap["on_ground"]
        self.jumps_left = snap["jumps_left"]
        self.prev_jump_hold = snap["prev_jump_hold"]
        self.save_x = snap["save_x"]
        self.save_y = snap["save_y"]
        self.saves_activated = list(snap["saves_activated"])
        self.bullets = [dict(b) for b in snap["bullets"]]
        self.deaths = snap["deaths"]
        self.cleared = snap["cleared"]
        self.done = snap["done"]
        self.jump_cancels = snap["jump_cancels"]
        self.double_jumps = snap["double_jumps"]

    def score(self) -> float:
        if self.cleared:
            return float(self.ticks)
        return float(self.stage["max_ticks"] + 10000 + int(self._dist_to_goal()))

    def _info(self) -> dict[str, Any]:
        return {
            "cleared": self.cleared,
            "deaths": self.deaths,
            "saves_activated": len(self.saves_activated),
            "jump_cancels": self.jump_cancels,
            "double_jumps": self.double_jumps,
            "dist_to_goal": round(self._dist_to_goal(), 2),
        }


def run_naive_baseline(level_id: str, seed: int = 0) -> tuple[list[int], dict[str, Any]]:
    """Naive hold-right + fixed periodic jump cadence (no hazard/cherry awareness)."""
    env = IwannaMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[int] = []
    max_t = env.stage["max_ticks"]
    for t in range(max_t):
        if env.done:
            break
        act = ACT_RIGHT
        if t % 60 == 8:
            act |= ACT_JUMP_PRESS | ACT_JUMP_HOLD
        elif 8 < (t % 60) < 34:
            act |= ACT_JUMP_HOLD
        actions.append(act)
        env.step(act)
    return actions, {"strategy": "hold-right + fixed 60-tick periodic jump"}


def _macro_actions(dir_bit: int, mode: str, duration: int) -> list[int]:
    """Generate a deterministic sequence of 120 Hz bitmask inputs."""
    if mode == "run":
        return [dir_bit] * duration
    if mode == "wait":
        return [0] * duration
    if mode == "short_hop":
        hold = min(10, duration)
        return [dir_bit | ACT_JUMP_PRESS | ACT_JUMP_HOLD] + [dir_bit | ACT_JUMP_HOLD] * (hold - 1) + [dir_bit] * (duration - hold)
    if mode == "mid_hop":
        hold = min(22, duration)
        return [dir_bit | ACT_JUMP_PRESS | ACT_JUMP_HOLD] + [dir_bit | ACT_JUMP_HOLD] * (hold - 1) + [dir_bit] * (duration - hold)
    if mode == "full_jump":
        return [dir_bit | ACT_JUMP_PRESS | ACT_JUMP_HOLD] + [dir_bit | ACT_JUMP_HOLD] * (duration - 1)
    if mode == "double_jump":
        # Immediate jump + mid-window second jump
        split = max(8, duration // 2)
        seq = [dir_bit | ACT_JUMP_PRESS | ACT_JUMP_HOLD]
        seq += [dir_bit | ACT_JUMP_HOLD] * (split - 1)
        seq += [dir_bit | ACT_JUMP_PRESS | ACT_JUMP_HOLD]
        seq += [dir_bit | ACT_JUMP_HOLD] * (duration - split - 1)
        return seq
    return [dir_bit] * duration


def _stage_heuristic(env: IwannaMicroEnv) -> float:
    """Generic Euclidean + tower-waypoint heuristic to guide beam search."""
    gx, gy, gw, gh = env.stage["goal"]
    gcx, gcy = gx + gw * 0.5, gy + gh * 0.5
    pcx, pcy = env.x + env.PLAYER_W * 0.5, env.y + env.PLAYER_H * 0.5
    if env.level_id == "stage-3-jump-cancel-tower":
        # Vertical ascent tower: strongly reward climbing (smaller y), slight bias toward next ledge side
        return (pcy - gcy) * 2.2 + abs(pcx - gcx) * 0.35
    return math.hypot(gcx - pcx, gcy - pcy)


def run_beam_search_tas(
    level_id: str,
    seed: int = 0,
    beam_width: int = 48,
    step_ticks: int = 18,
    max_depth: int = 120,
) -> tuple[list[int], dict[str, Any]]:
    """Deterministic zero-death beam-search TAS solver using snapshot/restore."""
    env = IwannaMicroEnv()
    env.reset(seed=seed, level_id=level_id)

    is_tower = level_id == "stage-3-jump-cancel-tower"
    if is_tower:
        beam_width = max(beam_width, 96)
        macros = [
            _macro_actions(ACT_RIGHT, "run", step_ticks),
            _macro_actions(ACT_LEFT, "run", step_ticks),
            _macro_actions(ACT_RIGHT, "short_hop", step_ticks),
            _macro_actions(ACT_LEFT, "short_hop", step_ticks),
            _macro_actions(ACT_RIGHT, "mid_hop", step_ticks),
            _macro_actions(ACT_LEFT, "mid_hop", step_ticks),
            _macro_actions(ACT_RIGHT, "full_jump", step_ticks),
            _macro_actions(ACT_LEFT, "full_jump", step_ticks),
            _macro_actions(ACT_RIGHT, "double_jump", step_ticks),
            _macro_actions(ACT_LEFT, "double_jump", step_ticks),
            # Pure jump-hold continuation (stay ascending at full height without wasting 2nd jump)
            [ACT_RIGHT | ACT_JUMP_HOLD] * step_ticks,
            [ACT_LEFT | ACT_JUMP_HOLD] * step_ticks,
            _macro_actions(0, "wait", step_ticks),
        ]
    else:
        macros = [
            _macro_actions(ACT_RIGHT, "run", step_ticks),
            _macro_actions(ACT_RIGHT, "short_hop", step_ticks),
            _macro_actions(ACT_RIGHT, "mid_hop", step_ticks),
            _macro_actions(ACT_RIGHT, "full_jump", step_ticks),
            _macro_actions(ACT_RIGHT, "double_jump", step_ticks),
            _macro_actions(ACT_LEFT, "run", step_ticks),
            _macro_actions(0, "wait", step_ticks),
        ]

    start_snap = env.snapshot()
    # Each node: (priority, ticks, actions, snap)
    beam: list[tuple[float, int, list[int], dict[str, Any]]] = [
        (_stage_heuristic(env), 0, [], start_snap)
    ]
    visited: set[tuple[int, int, int, int, int]] = set()
    best_clear: tuple[int, list[int], dict[str, Any]] | None = None
    best_fallback: tuple[float, int, list[int], dict[str, Any]] = (
        _stage_heuristic(env), 0, [], start_snap
    )
    nodes_expanded = 0

    for _depth in range(max_depth):
        next_candidates: list[tuple[float, int, list[int], dict[str, Any]]] = []
        for _prio, _ticks, acts, snap in beam:
            nodes_expanded += 1
            for mac in macros:
                env.restore(snap)
                taken: list[int] = []
                died = False
                prev_deaths = env.deaths
                for a in mac:
                    if env.done:
                        break
                    env.step(a)
                    taken.append(a)
                    if env.deaths > prev_deaths:
                        died = True
                        break
                    if env.cleared:
                        break
                if died:
                    continue
                if env.cleared:
                    cand_ticks = env.ticks
                    if best_clear is None or cand_ticks < best_clear[0]:
                        best_clear = (cand_ticks, acts + taken, env.snapshot())
                    continue
                if env.done:
                    continue

                # Spatial-temporal dedup bucket (preserves cherry phase timing via tick bucket)
                t_bucket = env.ticks // (step_ticks if not is_tower else step_ticks * 3)
                key = (
                    int(env.x // (14 if is_tower else 10)),
                    int(env.y // (14 if is_tower else 10)),
                    int(round(env.vy)),
                    env.jumps_left,
                    t_bucket if env.stage["cherries"] else 0,
                )
                if key in visited:
                    continue
                visited.add(key)

                h = _stage_heuristic(env)
                new_acts = acts + taken
                new_snap = env.snapshot()
                prio = h + (0.02 if is_tower else 0.08) * env.ticks - (25.0 * len(env.saves_activated))
                next_candidates.append((prio, env.ticks, new_acts, new_snap))
                if h < best_fallback[0]:
                    best_fallback = (h, env.ticks, new_acts, new_snap)

        if best_clear is not None:
            break
        if not next_candidates:
            break
        next_candidates.sort(key=lambda item: item[0])
        beam = next_candidates[:beam_width]

    if best_clear is not None:
        return best_clear[1], {
            "strategy": "deterministic_beam_search_tas",
            "beam_width": beam_width,
            "step_ticks": step_ticks,
            "nodes_expanded": nodes_expanded,
            "zero_death_clear": True,
        }
    return best_fallback[2], {
        "strategy": "deterministic_beam_search_tas",
        "beam_width": beam_width,
        "step_ticks": step_ticks,
        "nodes_expanded": nodes_expanded,
        "zero_death_clear": False,
    }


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


def _replay_once(level_id: str, seed: int, actions: list[int]) -> dict[str, Any]:
    env = IwannaMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    last_info: dict[str, Any] = {}
    steps = 0
    for a in actions:
        if env.done:
            break
        _, _, _, last_info = env.step(a)
        steps += 1
    return {
        "final_score": env.score(),
        "frames_or_moves": steps,
        "determinism_hash": env.state_hash(),
        "cleared": env.cleared,
        "info": last_info,
    }


def generate_and_verify_replays() -> int:
    runs_dir = ROOT / "submissions" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    commit_sha = _get_commit_sha()
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()
    seed = 0

    results = []
    for stage in STAGES:
        for agent_id, fn, notes in (
            ("naive_baseline", run_naive_baseline, "Hold-right + fixed 60-tick periodic jump baseline."),
            ("beam_search_tas", run_beam_search_tas, "Deterministic zero-death beam-search TAS solver (macro short-hop/mid-hop/full/double-jump/wait)."),
        ):
            actions, extra = fn(level_id=stage, seed=seed)
            r1 = _replay_once(stage, seed, actions)
            r2 = _replay_once(stage, seed, actions)
            if r1["determinism_hash"] != r2["determinism_hash"] or r1["final_score"] != r2["final_score"]:
                print(f"[FAIL] non-deterministic replay for {stage} / {agent_id}", file=sys.stderr)
                return 1

            replay = {
                "schema_version": "1.0",
                "game_id": IwannaMicroEnv.game_id,
                "commit_sha": commit_sha,
                "level_id": stage,
                "rng_seed": seed,
                "tick_rate_hz": IwannaMicroEnv.tick_rate_hz,
                "actions": actions,
                "final_score": r1["final_score"],
                "frames_or_moves": r1["frames_or_moves"],
                "metric_label": IwannaMicroEnv.metric_label,
                "higher_is_better": IwannaMicroEnv.higher_is_better,
                "determinism_hash": r1["determinism_hash"],
                "agent_id": agent_id,
                "agent_tier": "baseline" if agent_id == "naive_baseline" else "solver",
                "verified_at": now_iso,
                "verified_double_run": True,
                "notes": notes,
                "extra": {**r1["info"], **extra},
            }
            fname = f"iwanna_{stage}__{agent_id}.json"
            fpath = runs_dir / fname
            fpath.write_text(json.dumps(replay, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            print(
                f"[VERIFIED] {fname} | cleared={r1['cleared']} | score={r1['final_score']} | "
                f"ticks={r1['frames_or_moves']} | deaths={r1['info']['deaths']} | "
                f"cancels={r1['info']['jump_cancels']} | djump={r1['info']['double_jumps']} | "
                f"saves={r1['info']['saves_activated']} | hash={r1['determinism_hash']}"
            )
            results.append((fname, r1))
    return 0


if __name__ == "__main__":
    raise SystemExit(generate_and_verify_replays())
