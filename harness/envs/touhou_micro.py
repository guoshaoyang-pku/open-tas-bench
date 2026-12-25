"""Deterministic bullet-hell grazing & survival dodge arena (Batch K).

Pure stdlib Python. Fixed-point integer sub-pixels (SCALE=100) guarantee
bit-identical trajectories and SHA-256 hashes across platforms.
"""
from __future__ import annotations

import copy
import math
from typing import Any

from harness.runner import BaseEnv

SCALE = 100
ARENA_W = 320 * SCALE
ARENA_H = 384 * SCALE
BOSS_X = 160 * SCALE
BOSS_Y = 72 * SCALE
PLAYER_HIT_R = 3 * SCALE
PLAYER_GRAZE_R = 24 * SCALE
PLAYER_SPEED = 4 * SCALE
FOCUS_SPEED = 2 * SCALE
MAX_TICKS = 600

# 18 discrete actions: 9 directions x {normal, focus}
DIR_MAP: dict[str, tuple[int, int]] = {
    "STAY": (0, 0),
    "U": (0, -1),
    "D": (0, 1),
    "L": (-1, 0),
    "R": (1, 0),
    "UL": (-1, -1),
    "UR": (1, -1),
    "DL": (-1, 1),
    "DR": (1, 1),
}


def _parse_action(action: str) -> tuple[int, int, bool]:
    if not isinstance(action, str):
        return 0, 0, False
    if action.startswith("F_"):
        dx, dy = DIR_MAP.get(action[2:], (0, 0))
        return dx, dy, True
    dx, dy = DIR_MAP.get(action, (0, 0))
    return dx, dy, False


def _move_delta(action: str) -> tuple[int, int]:
    dx, dy, focus = _parse_action(action)
    spd = FOCUS_SPEED if focus else PLAYER_SPEED
    if dx != 0 and dy != 0:
        # 1/sqrt(2) ~= 0.7071 -> integer ratio 707/1000
        return (dx * spd * 707) // 1000, (dy * spd * 707) // 1000
    return dx * spd, dy * spd


def _make_bullet(bid: int, x: int, y: int, vx: int, vy: int, r_px: float, kind: str) -> dict[str, Any]:
    return {
        "id": bid,
        "x": x,
        "y": y,
        "vx": vx,
        "vy": vy,
        "r": int(round(r_px * SCALE)),
        "grazed": False,
        "kind": kind,
    }


def _spawn_wave(tick: int, px: int, py: int, next_id: int) -> tuple[list[dict[str, Any]], int]:
    bullets: list[dict[str, Any]] = []

    # Pattern 1: Spiral ring every 15 ticks
    if tick % 15 == 0 and tick <= 540:
        n_spokes = 12
        base_angle = (tick * 0.13) % (2.0 * math.pi)
        speed = 2.6 * SCALE
        for i in range(n_spokes):
            ang = base_angle + (2.0 * math.pi * i) / n_spokes
            vx = int(round(math.cos(ang) * speed))
            vy = int(round(math.sin(ang) * speed))
            bullets.append(_make_bullet(next_id, BOSS_X, BOSS_Y, vx, vy, 4.0, "spiral"))
            next_id += 1

    # Pattern 2: Aimed 5-way fan every 40 ticks
    if tick % 40 == 20 and tick <= 560:
        aim = math.atan2(py - BOSS_Y, px - BOSS_X)
        speed = 3.4 * SCALE
        for off in (-0.28, -0.14, 0.0, 0.14, 0.28):
            ang = aim + off
            vx = int(round(math.cos(ang) * speed))
            vy = int(round(math.sin(ang) * speed))
            bullets.append(_make_bullet(next_id, BOSS_X, BOSS_Y, vx, vy, 4.5, "aimed"))
            next_id += 1

    # Pattern 3: Falling curtain every 60 ticks
    if tick % 60 == 30 and tick <= 540:
        shift = ((tick // 60) % 2) * 20
        speed_y = int(round(2.4 * SCALE))
        for col in range(20 + shift, 310, 40):
            bullets.append(_make_bullet(next_id, col * SCALE, 24 * SCALE, 0, speed_y, 4.0, "curtain"))
            next_id += 1

    return bullets, next_id


class TouhouMicroEnv(BaseEnv):
    game_id = "touhou_micro"
    tick_rate_hz = 60.0
    metric_label = "graze_survival_score"
    higher_is_better = True

    def __init__(self) -> None:
        self.reset()

    def reset(self, seed: int = 0, level_id: str = "stage1-lunatic") -> dict[str, Any]:
        self.seed = int(seed)
        self.level_id = level_id
        self.tick = 0
        self.px = 160 * SCALE
        self.py = 320 * SCALE
        self.alive = True
        self.graze = 0
        self.next_bullet_id = 1
        self.bullets: list[dict[str, Any]] = []
        self.done = False
        self.max_ticks = MAX_TICKS
        return self._obs()

    def _obs(self) -> dict[str, Any]:
        return {
            "tick": self.tick,
            "px": self.px,
            "py": self.py,
            "alive": self.alive,
            "graze": self.graze,
            "bullets": len(self.bullets),
        }

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self._obs(), 0.0, True, self._info()

        dx, dy = _move_delta(str(action))
        margin = 10 * SCALE
        self.px = max(margin, min(ARENA_W - margin, self.px + dx))
        self.py = max(margin, min(ARENA_H - margin, self.py + dy))

        # Spawn deterministic bullet patterns for current tick
        spawned, self.next_bullet_id = _spawn_wave(self.tick, self.px, self.py, self.next_bullet_id)
        self.bullets.extend(spawned)

        # Advance bullets and check hit/graze
        new_bullets: list[dict[str, Any]] = []
        graze_gain = 0
        hit = False
        pad = 24 * SCALE
        for b in self.bullets:
            bx = b["x"] + b["vx"]
            by = b["y"] + b["vy"]
            if bx < -pad or bx > ARENA_W + pad or by < -pad or by > ARENA_H + pad:
                continue
            b["x"] = bx
            b["y"] = by
            dist_x = bx - self.px
            dist_y = by - self.py
            dist2 = dist_x * dist_x + dist_y * dist_y
            hit_r = PLAYER_HIT_R + b["r"]
            graze_r = PLAYER_GRAZE_R + b["r"]
            if dist2 <= hit_r * hit_r:
                hit = True
            elif (not b["grazed"]) and dist2 <= graze_r * graze_r:
                b["grazed"] = True
                graze_gain += 1
            new_bullets.append(b)

        self.bullets = new_bullets
        self.tick += 1
        self.graze += graze_gain

        if hit:
            self.alive = False
            self.done = True
            reward = -100.0
        elif self.tick >= self.max_ticks:
            self.done = True
            reward = 500.0 + graze_gain * 100.0
        else:
            reward = 10.0 + graze_gain * 100.0

        return self._obs(), reward, self.done, self._info()

    def _info(self) -> dict[str, Any]:
        return {
            "survived": self.alive and self.tick >= self.max_ticks,
            "alive": self.alive,
            "ticks_survived": self.tick,
            "graze_count": self.graze,
            "active_bullets": len(self.bullets),
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "tick": self.tick,
            "px": self.px,
            "py": self.py,
            "alive": self.alive,
            "graze": self.graze,
            "next_bullet_id": self.next_bullet_id,
            "done": self.done,
            "bullets": copy.deepcopy(self.bullets),
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = snap["level_id"]
        self.seed = snap["seed"]
        self.tick = snap["tick"]
        self.px = snap["px"]
        self.py = snap["py"]
        self.alive = snap["alive"]
        self.graze = snap["graze"]
        self.next_bullet_id = snap["next_bullet_id"]
        self.done = snap["done"]
        self.bullets = copy.deepcopy(snap["bullets"])

    def score(self) -> float:
        bonus = 500 if (self.alive and self.tick >= self.max_ticks) else 0
        return float(self.tick * 10 + self.graze * 100 + bonus)


def run_weave_baseline(level_id: str = "stage1-lunatic", seed: int = 0) -> tuple[list[str], dict[str, Any]]:
    """Blind horizontal weave baseline ignoring bullet positions."""
    env = TouhouMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []
    for t in range(MAX_TICKS):
        if env.done:
            break
        phase = (t // 28) % 2
        act = "L" if phase == 0 else "R"
        actions.append(act)
        env.step(act)
    return actions, {"strategy": "blind_horizontal_weave"}


def run_graze_lookahead_solver(level_id: str = "stage1-lunatic", seed: int = 0) -> tuple[list[str], dict[str, Any]]:
    """Deterministic multi-step safety + graze lookahead pilot."""
    env = TouhouMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []
    candidate_actions = [
        "STAY", "F_STAY",
        "L", "R", "U", "D",
        "UL", "UR", "DL", "DR",
        "F_L", "F_R", "F_U", "F_D",
    ]
    margin = 10 * SCALE

    for _ in range(MAX_TICKS):
        if env.done:
            break
        best_act = "STAY"
        best_val = -1e18

        # Predict bullets 1, 2, and 3 ticks ahead (linear motion)
        local_bullets = []
        for b in env.bullets:
            if abs(b["x"] - env.px) < 95 * SCALE and abs(b["y"] - env.py) < 95 * SCALE:
                local_bullets.append(b)

        for act in candidate_actions:
            dx, dy = _move_delta(act)
            nx = max(margin, min(ARENA_W - margin, env.px + dx))
            ny = max(margin, min(ARENA_H - margin, env.py + dy))

            dead = False
            min_clear = 999999.0
            graze_score = 0.0

            for b in local_bullets:
                for step_k in (1, 2, 3):
                    bx = b["x"] + b["vx"] * step_k
                    by = b["y"] + b["vy"] * step_k
                    dist = math.hypot(bx - nx, by - ny)
                    clear = dist - (PLAYER_HIT_R + b["r"])
                    if step_k == 1 and clear <= 1.2 * SCALE:
                        dead = True
                        break
                    if step_k == 2 and clear <= 0.4 * SCALE:
                        dead = True
                        break
                    if clear < min_clear:
                        min_clear = clear
                    if step_k == 1 and (not b["grazed"]) and clear > 3.5 * SCALE:
                        if dist <= (PLAYER_GRAZE_R + b["r"]):
                            graze_score += 1.0
                if dead:
                    break

            if dead:
                val = -1e12 + min_clear
            else:
                # Stay in lower-middle band for optimal survival and graze density
                center_pen = (abs(nx - 160 * SCALE) * 0.004 + abs(ny - 310 * SCALE) * 0.006)
                clear_bonus = min(min_clear, 22 * SCALE) * 0.18
                focus_bonus = 2.0 if act.startswith("F_") else 0.0
                val = graze_score * 900.0 + clear_bonus + focus_bonus - center_pen

            if val > best_val:
                best_val = val
                best_act = act

        actions.append(best_act)
        env.step(best_act)

    return actions, {"strategy": "multi_step_graze_lookahead"}
