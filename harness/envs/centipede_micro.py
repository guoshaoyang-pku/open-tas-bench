#!/usr/bin/env python3
"""Deterministic Centipede Micro (mushroom field, descending splitting chains)."""
from __future__ import annotations

import hashlib
import json
import random
from typing import Any

try:
    from harness.runner import BaseEnv
except Exception:
    class BaseEnv:  # type: ignore[no-redef]
        game_id: str
        tick_rate_hz: float
        metric_label: str
        higher_is_better: bool = True

        def state_hash(self) -> str:
            payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
            return "sha256:" + hashlib.sha256(payload).hexdigest()


GRID_W = 15
GRID_H = 18
PLAYER_MIN_Y = 14
PLAYER_MAX_Y = GRID_H - 1
CENTIPEDE_MOVE_EVERY = 3
MAX_BULLETS = 3
SHOT_COOLDOWN = 2
VALID_ACTIONS = ("left", "right", "up", "down", "fire", "left_fire", "right_fire", "noop")


class CentipedeMicroEnv(BaseEnv):
    """Deterministic grid Centipede micro with destructible mushrooms and splitting chains."""

    game_id: str = "centipede_micro"
    tick_rate_hz: float = 30.0
    metric_label: str = "score"
    higher_is_better: bool = True

    def __init__(self, max_ticks: int = 800) -> None:
        self.max_ticks = max_ticks
        self.rng_seed: int = 0
        self.level_id: str = "field-15x18"
        self.px: int = GRID_W // 2
        self.py: int = PLAYER_MAX_Y
        self.cooldown: int = 0
        self.mushrooms: dict[tuple[int, int], int] = {}
        # Each segment: {"x": int, "y": int, "dx": int, "is_head": bool}
        self.segments: list[dict[str, Any]] = []
        self.bullets: list[list[int]] = []
        self.ticks: int = 0
        self.segments_cleared: int = 0
        self.mushrooms_cleared: int = 0
        self.points: int = 0
        self.alive: bool = True
        self.wave_cleared: bool = False
        self.done: bool = False
        self.reset(seed=0, level_id="field-15x18")

    def reset(self, seed: int = 0, level_id: str = "field-15x18") -> dict[str, Any]:
        self.rng_seed = int(seed)
        self.level_id = str(level_id)
        self.px = GRID_W // 2
        self.py = PLAYER_MAX_Y
        self.cooldown = 0
        rng = random.Random(self.rng_seed * 6364136223846793005 + 1442695040888963407)

        self.mushrooms = {}
        # Place 22 deterministic mushrooms in rows 2..12, avoiding cramped vertical stacks
        attempts = 0
        while len(self.mushrooms) < 22 and attempts < 400:
            attempts += 1
            mx = rng.randrange(1, GRID_W - 1)
            my = rng.randrange(2, 13)
            if (mx, my) in self.mushrooms:
                continue
            self.mushrooms[(mx, my)] = 2

        # 10-segment centipede entering at row 0 moving right
        self.segments = []
        for i in range(10):
            self.segments.append({
                "x": 9 - i,
                "y": 0,
                "dx": 1,
                "is_head": i == 0,
            })

        self.bullets = []
        self.ticks = 0
        self.segments_cleared = 0
        self.mushrooms_cleared = 0
        self.points = 0
        self.alive = True
        self.wave_cleared = False
        self.done = False
        return self._obs()

    def _hit_check(self, bx: int, by: int) -> bool:
        # Check segment hit first
        for idx, seg in enumerate(self.segments):
            if seg["x"] == bx and seg["y"] == by:
                is_head = bool(seg["is_head"])
                sx, sy = int(seg["x"]), int(seg["y"])
                self.segments.pop(idx)
                self.segments_cleared += 1
                self.points += 100 if is_head else 50
                # Spawn a mushroom where the segment died (standard Centipede mechanic)
                if 1 <= sy < PLAYER_MIN_Y:
                    self.mushrooms[(sx, sy)] = 2
                # Next segment behind it becomes a new head
                if idx < len(self.segments):
                    self.segments[idx]["is_head"] = True
                return True
        # Check mushroom hit
        if (bx, by) in self.mushrooms:
            self.mushrooms[(bx, by)] -= 1
            if self.mushrooms[(bx, by)] <= 0:
                del self.mushrooms[(bx, by)]
                self.mushrooms_cleared += 1
                self.points += 10
            return True
        return False

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self._obs(), 0.0, True, self._info()
        act = str(action).lower()
        if act not in VALID_ACTIONS:
            raise ValueError(f"Invalid action '{action}'. Expected one of {VALID_ACTIONS}.")

        self.ticks += 1
        prev_points = self.points

        # Player movement
        if act in ("left", "left_fire"):
            self.px = max(0, self.px - 1)
        elif act in ("right", "right_fire"):
            self.px = min(GRID_W - 1, self.px + 1)
        elif act == "up":
            self.py = max(PLAYER_MIN_Y, self.py - 1)
        elif act == "down":
            self.py = min(PLAYER_MAX_Y, self.py + 1)

        if self.cooldown > 0:
            self.cooldown -= 1
        if act in ("fire", "left_fire", "right_fire") and self.cooldown == 0 and len(self.bullets) < MAX_BULLETS:
            self.bullets.append([self.px, self.py - 1])
            self.cooldown = SHOT_COOLDOWN

        # Advance player bullets (move 1 tile up per tick)
        next_bullets: list[list[int]] = []
        for bx, by in self.bullets:
            if by < 0:
                continue
            if self._hit_check(bx, by):
                continue
            nby = by - 1
            if nby < 0:
                continue
            if self._hit_check(bx, nby):
                continue
            next_bullets.append([bx, nby])
        self.bullets = next_bullets

        # Advance centipede segments
        if self.ticks % CENTIPEDE_MOVE_EVERY == 0:
            for seg in self.segments:
                nx = seg["x"] + seg["dx"]
                blocked = nx < 0 or nx >= GRID_W or (nx, seg["y"]) in self.mushrooms
                if blocked:
                    seg["dx"] = -seg["dx"]
                    if seg["y"] < GRID_H - 1:
                        seg["y"] += 1
                    else:
                        seg["y"] = PLAYER_MIN_Y
                else:
                    seg["x"] = nx

        # Check player collision
        for seg in self.segments:
            if seg["x"] == self.px and seg["y"] == self.py:
                self.alive = False
                self.done = True
                break

        # Wave clear
        if self.alive and not self.segments:
            self.wave_cleared = True
            self.points += 500
            self.done = True

        if self.ticks >= self.max_ticks:
            self.done = True

        reward = float(self.points - prev_points) if self.alive else -50.0
        return self._obs(), reward, self.done, self._info()

    def score(self) -> float:
        return float(self.points)

    def _obs(self) -> dict[str, Any]:
        return {
            "ticks": self.ticks,
            "player": [self.px, self.py],
            "cooldown": self.cooldown,
            "segments_remaining": len(self.segments),
            "mushrooms_remaining": len(self.mushrooms),
            "bullets": [list(b) for b in self.bullets],
            "points": self.points,
            "alive": self.alive,
            "wave_cleared": self.wave_cleared,
        }

    def _info(self) -> dict[str, Any]:
        return {
            "ticks": self.ticks,
            "clear_frames": self.ticks if self.wave_cleared else None,
            "wave_cleared": self.wave_cleared,
            "alive": self.alive,
            "segments_cleared": self.segments_cleared,
            "segments_remaining": len(self.segments),
            "mushrooms_cleared": self.mushrooms_cleared,
            "points": self.points,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "rng_seed": self.rng_seed,
            "level_id": self.level_id,
            "px": self.px,
            "py": self.py,
            "cooldown": self.cooldown,
            "mushrooms": sorted([x, y, hp] for (x, y), hp in self.mushrooms.items()),
            "segments": [dict(s) for s in self.segments],
            "bullets": [list(b) for b in self.bullets],
            "ticks": self.ticks,
            "segments_cleared": self.segments_cleared,
            "mushrooms_cleared": self.mushrooms_cleared,
            "points": self.points,
            "alive": self.alive,
            "wave_cleared": self.wave_cleared,
            "done": self.done,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.rng_seed = int(snap["rng_seed"])
        self.level_id = str(snap["level_id"])
        self.px = int(snap["px"])
        self.py = int(snap["py"])
        self.cooldown = int(snap["cooldown"])
        self.mushrooms = {(int(x), int(y)): int(hp) for x, y, hp in snap["mushrooms"]}
        self.segments = [dict(s) for s in snap["segments"]]
        self.bullets = [list(b) for b in snap["bullets"]]
        self.ticks = int(snap["ticks"])
        self.segments_cleared = int(snap["segments_cleared"])
        self.mushrooms_cleared = int(snap["mushrooms_cleared"])
        self.points = int(snap["points"])
        self.alive = bool(snap["alive"])
        self.wave_cleared = bool(snap["wave_cleared"])
        self.done = bool(snap["done"])


def sweep_fire_baseline(level_id: str = "field-15x18", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    """Simple bottom-row horizontal sweep with continuous firing."""
    env = CentipedeMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []
    direction = 1
    while not env.done:
        if env.px >= GRID_W - 1:
            direction = -1
        elif env.px <= 0:
            direction = 1
        can_fire = env.cooldown == 0 and len(env.bullets) < MAX_BULLETS
        if direction > 0:
            act = "right_fire" if can_fire else "right"
        else:
            act = "left_fire" if can_fire else "left"
        actions.append(act)
        env.step(act)
    return actions, {"agent": "sweep_fire_baseline", "policy": "fixed bottom-row sweep + fire"}


def _cell_danger(env: CentipedeMicroEnv, x: int, y: int) -> float:
    score = 0.0
    for seg in env.segments:
        dist = abs(seg["x"] - x) + abs(seg["y"] - y)
        if dist <= 1:
            score += 100.0
        elif seg["y"] == y and abs(seg["x"] - x) <= 2:
            score += 50.0
        elif seg["y"] == y - 1 and abs(seg["x"] - x) <= 1:
            score += 30.0
    return score


def target_clear_agent(level_id: str = "field-15x18", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    """Targets lowest centipede segments, clears blocking mushrooms, dodges close chains."""
    env = CentipedeMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []

    while not env.done:
        can_fire = env.cooldown == 0 and len(env.bullets) < MAX_BULLETS
        # Check immediate danger
        cur_d = _cell_danger(env, env.px, env.py)
        move = "noop"
        if cur_d > 0:
            cands = [
                ("left", max(0, env.px - 1), env.py),
                ("right", min(GRID_W - 1, env.px + 1), env.py),
                ("down", env.px, min(PLAYER_MAX_Y, env.py + 1)),
                ("up", env.px, max(PLAYER_MIN_Y, env.py - 1)),
                ("noop", env.px, env.py),
            ]
            move = min(cands, key=lambda c: (_cell_danger(env, c[1], c[2]), -c[2]))[0]
        elif env.segments:
            # Pick lowest segment, breaking ties by horizontal proximity
            target = max(env.segments, key=lambda s: (s["y"], -abs(s["x"] - env.px)))
            tx = int(target["x"])
            # Lead slightly by direction if far down
            if target["y"] < env.py - 2:
                lead = int(target["dx"])
                if 0 <= tx + lead < GRID_W:
                    tx += lead
            if tx < env.px and _cell_danger(env, env.px - 1, env.py) == 0:
                move = "left"
            elif tx > env.px and _cell_danger(env, env.px + 1, env.py) == 0:
                move = "right"
            elif env.py < PLAYER_MAX_Y and _cell_danger(env, env.px, env.py + 1) == 0:
                move = "down"

        # Decide whether to fire (shoot if any segment or mushroom directly above)
        next_x = env.px + (-1 if move == "left" else 1 if move == "right" else 0)
        has_target_above = any(s["x"] == next_x and s["y"] < env.py for s in env.segments) or any(
            mx == next_x and my < env.py for (mx, my) in env.mushrooms
        )
        shoot = can_fire and (has_target_above or cur_d > 0)
        if move == "left":
            act = "left_fire" if shoot else "left"
        elif move == "right":
            act = "right_fire" if shoot else "right"
        elif move in ("up", "down"):
            act = move
        else:
            act = "fire" if shoot else "noop"
        actions.append(act)
        env.step(act)
    return actions, {"agent": "target_clear_agent", "policy": "threat-dodge + lowest-segment lead-aim + mushroom clear"}


if __name__ == "__main__":
    a1, _ = sweep_fire_baseline()
    a2, _ = target_clear_agent()
    print(f"centipede_micro: baseline={len(a1)} ticks, solver={len(a2)} ticks")
