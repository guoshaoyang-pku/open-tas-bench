#!/usr/bin/env python3
"""Deterministic 60 Hz Galaga Micro (formation shooter with diving enemies & bullets)."""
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


ARENA_W = 160
ARENA_H = 120
PLAYER_Y = 108
PLAYER_SPEED = 2
PLAYER_COOLDOWN = 9
MAX_PLAYER_BULLETS = 2
BULLET_SPEED = 4
ENEMY_BULLET_SPEED = 2
VALID_ACTIONS = ("left", "right", "fire", "left_fire", "right_fire", "noop")
ROW_POINTS = (150, 80, 50)
ROW_KIND = ("boss", "butterfly", "bee")


class GalagaMicroEnv(BaseEnv):
    """Deterministic 60 Hz Galaga micro formation shooter (3x6 formation, dives, bullets)."""

    game_id: str = "galaga_micro"
    tick_rate_hz: float = 60.0
    metric_label: str = "score"
    higher_is_better: bool = True

    def __init__(self, max_ticks: int = 2400) -> None:
        self.max_ticks = max_ticks
        self.rng_seed: int = 0
        self.level_id: str = "formation-3x6"
        self.player_x: int = ARENA_W // 2
        self.cooldown: int = 0
        self.enemies: list[dict[str, Any]] = []
        self.formation_ox: int = 0
        self.formation_dir: int = 1
        self.dive_timer: int = 0
        self.fire_timer: int = 0
        self.rng_counter: int = 0
        self.player_bullets: list[list[int]] = []
        self.enemy_bullets: list[list[int]] = []
        self.ticks: int = 0
        self.enemies_cleared: int = 0
        self.dive_kills: int = 0
        self.points: int = 0
        self.alive: bool = True
        self.wave_cleared: bool = False
        self.done: bool = False
        self.reset(seed=0, level_id="formation-3x6")

    def _next_rng(self) -> random.Random:
        mixed = (self.rng_seed * 6364136223846793005 + (self.rng_counter + 1) * 1442695040888963407) & 0xFFFFFFFFFFFFFFFF
        self.rng_counter += 1
        return random.Random(mixed)

    def reset(self, seed: int = 0, level_id: str = "formation-3x6") -> dict[str, Any]:
        self.rng_seed = int(seed)
        self.level_id = str(level_id)
        self.player_x = ARENA_W // 2
        self.cooldown = 0
        self.enemies = []
        eid = 0
        for r in range(3):
            for c in range(6):
                bx = 35 + c * 18
                by = 18 + r * 14
                self.enemies.append({
                    "id": eid,
                    "x": bx,
                    "y": by,
                    "home_x": bx,
                    "home_y": by,
                    "row": r,
                    "col": c,
                    "hp": 2 if r == 0 else 1,
                    "state": "formation",  # formation | diving | returning
                    "dive_t": 0,
                    "dive_dir": 1 if c < 3 else -1,
                    "target_x": ARENA_W // 2,
                })
                eid += 1
        self.formation_ox = 0
        self.formation_dir = 1
        self.dive_timer = 40
        self.fire_timer = 28
        self.rng_counter = 0
        self.player_bullets = []
        self.enemy_bullets = []
        self.ticks = 0
        self.enemies_cleared = 0
        self.dive_kills = 0
        self.points = 0
        self.alive = True
        self.wave_cleared = False
        self.done = False
        return self._obs()

    def _spawn_dive(self) -> None:
        active_divers = sum(1 for e in self.enemies if e["state"] == "diving")
        if active_divers >= 2:
            return
        candidates = [e for e in self.enemies if e["state"] == "formation"]
        if not candidates:
            return
        rng = self._next_rng()
        e = rng.choice(candidates)
        e["state"] = "diving"
        e["dive_t"] = 0
        e["target_x"] = self.player_x
        e["dive_dir"] = 1 if self.player_x >= e["x"] else -1

    def _enemy_fire(self) -> None:
        if not self.enemies:
            return
        divers = [e for e in self.enemies if e["state"] == "diving" and e["y"] < PLAYER_Y - 12]
        rng = self._next_rng()
        pool = divers if divers else self.enemies
        shooter = rng.choice(pool)
        dx = 0
        if shooter["state"] == "diving":
            if self.player_x > shooter["x"] + 12:
                dx = 1
            elif self.player_x < shooter["x"] - 12:
                dx = -1
        self.enemy_bullets.append([shooter["x"], shooter["y"] + 4, dx])

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self._obs(), 0.0, True, self._info()
        act = str(action).lower()
        if act not in VALID_ACTIONS:
            raise ValueError(f"Invalid action '{action}'. Expected one of {VALID_ACTIONS}.")

        self.ticks += 1
        prev_points = self.points

        if act in ("left", "left_fire"):
            self.player_x = max(8, self.player_x - PLAYER_SPEED)
        elif act in ("right", "right_fire"):
            self.player_x = min(ARENA_W - 8, self.player_x + PLAYER_SPEED)

        if self.cooldown > 0:
            self.cooldown -= 1
        if act in ("fire", "left_fire", "right_fire") and self.cooldown == 0 and len(self.player_bullets) < MAX_PLAYER_BULLETS:
            self.player_bullets.append([self.player_x, PLAYER_Y - 4])
            self.cooldown = PLAYER_COOLDOWN

        # Move formation offset
        if self.ticks % 4 == 0:
            self.formation_ox += self.formation_dir
            if self.formation_ox >= 18:
                self.formation_dir = -1
            elif self.formation_ox <= -18:
                self.formation_dir = 1

        # Trigger dives and enemy shots
        self.dive_timer -= 1
        if self.dive_timer <= 0:
            self._spawn_dive()
            self.dive_timer = max(45, 95 - self.enemies_cleared * 2)

        self.fire_timer -= 1
        if self.fire_timer <= 0:
            self._enemy_fire()
            self.fire_timer = max(20, 46 - self.enemies_cleared)

        # Update enemies
        for e in self.enemies:
            if e["state"] == "formation":
                e["x"] = e["home_x"] + self.formation_ox
                e["y"] = e["home_y"]
            elif e["state"] == "diving":
                e["dive_t"] += 1
                e["y"] += 1
                # Deterministic horizontal steering toward target_x with mild weave
                if e["dive_t"] % 2 == 0:
                    if e["x"] < e["target_x"]:
                        e["x"] = min(ARENA_W - 8, e["x"] + 2)
                    elif e["x"] > e["target_x"]:
                        e["x"] = max(8, e["x"] - 2)
                if e["dive_t"] % 16 == 0:
                    e["target_x"] = max(12, min(ARENA_W - 12, self.player_x + e["dive_dir"] * 10))
                    e["dive_dir"] *= -1
                if e["y"] >= ARENA_H + 6:
                    e["state"] = "returning"
                    e["y"] = -4
                    e["x"] = e["home_x"] + self.formation_ox
            elif e["state"] == "returning":
                hx = e["home_x"] + self.formation_ox
                hy = e["home_y"]
                e["x"] = hx
                e["y"] = min(hy, e["y"] + 2)
                if e["y"] >= hy:
                    e["state"] = "formation"

        # Move player bullets & resolve hits
        next_pb: list[list[int]] = []
        for bx, by in self.player_bullets:
            by -= BULLET_SPEED
            if by < 0:
                continue
            hit = False
            for e in list(self.enemies):
                if abs(bx - e["x"]) <= 6 and abs(by - e["y"]) <= 5:
                    e["hp"] -= 1
                    hit = True
                    if e["hp"] <= 0:
                        base_pts = ROW_POINTS[e["row"]]
                        if e["state"] == "diving":
                            base_pts *= 2
                            self.dive_kills += 1
                        self.points += base_pts
                        self.enemies_cleared += 1
                        self.enemies.remove(e)
                    break
            if not hit:
                next_pb.append([bx, by])
        self.player_bullets = next_pb

        # Move enemy bullets & check player hit
        next_eb: list[list[int]] = []
        for bx, by, dx in self.enemy_bullets:
            if self.ticks % 2 == 0:
                bx += dx
            by += ENEMY_BULLET_SPEED
            if by > ARENA_H or bx < 0 or bx > ARENA_W:
                continue
            if abs(bx - self.player_x) <= 5 and abs(by - PLAYER_Y) <= 5:
                self.alive = False
                self.done = True
            next_eb.append([bx, by, dx])
        self.enemy_bullets = next_eb

        # Check diving enemy collision with player
        if self.alive:
            for e in self.enemies:
                if abs(e["x"] - self.player_x) <= 6 and abs(e["y"] - PLAYER_Y) <= 6:
                    self.alive = False
                    self.done = True
                    break

        # Wave clear bonus
        if self.alive and not self.enemies:
            self.wave_cleared = True
            self.points += 500
            self.done = True

        if self.ticks >= self.max_ticks:
            self.done = True

        reward = float(self.points - prev_points)
        return self._obs(), reward, self.done, self._info()

    def score(self) -> float:
        return float(self.points)

    def _obs(self) -> dict[str, Any]:
        return {
            "ticks": self.ticks,
            "player_x": self.player_x,
            "cooldown": self.cooldown,
            "enemies_remaining": len(self.enemies),
            "player_bullets": [list(b) for b in self.player_bullets],
            "enemy_bullets": [list(b) for b in self.enemy_bullets],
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
            "enemies_cleared": self.enemies_cleared,
            "enemies_remaining": len(self.enemies),
            "dive_kills": self.dive_kills,
            "points": self.points,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "rng_seed": self.rng_seed,
            "level_id": self.level_id,
            "player_x": self.player_x,
            "cooldown": self.cooldown,
            "enemies": [dict(e) for e in self.enemies],
            "formation_ox": self.formation_ox,
            "formation_dir": self.formation_dir,
            "dive_timer": self.dive_timer,
            "fire_timer": self.fire_timer,
            "rng_counter": self.rng_counter,
            "player_bullets": [list(b) for b in self.player_bullets],
            "enemy_bullets": [list(b) for b in self.enemy_bullets],
            "ticks": self.ticks,
            "enemies_cleared": self.enemies_cleared,
            "dive_kills": self.dive_kills,
            "points": self.points,
            "alive": self.alive,
            "wave_cleared": self.wave_cleared,
            "done": self.done,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.rng_seed = int(snap["rng_seed"])
        self.level_id = str(snap["level_id"])
        self.player_x = int(snap["player_x"])
        self.cooldown = int(snap["cooldown"])
        self.enemies = [dict(e) for e in snap["enemies"]]
        self.formation_ox = int(snap["formation_ox"])
        self.formation_dir = int(snap["formation_dir"])
        self.dive_timer = int(snap["dive_timer"])
        self.fire_timer = int(snap["fire_timer"])
        self.rng_counter = int(snap["rng_counter"])
        self.player_bullets = [list(b) for b in snap["player_bullets"]]
        self.enemy_bullets = [list(b) for b in snap["enemy_bullets"]]
        self.ticks = int(snap["ticks"])
        self.enemies_cleared = int(snap["enemies_cleared"])
        self.dive_kills = int(snap["dive_kills"])
        self.points = int(snap["points"])
        self.alive = bool(snap["alive"])
        self.wave_cleared = bool(snap["wave_cleared"])
        self.done = bool(snap["done"])


def sweep_baseline(level_id: str = "formation-3x6", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    """Naive horizontal sweep + periodic fire baseline (ignores enemy bullets/divers)."""
    env = GalagaMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []
    direction = 1
    while not env.done:
        if env.player_x >= ARENA_W - 22:
            direction = -1
        elif env.player_x <= 22:
            direction = 1
        fire = env.cooldown == 0
        if direction > 0:
            act = "right_fire" if fire else "right"
        else:
            act = "left_fire" if fire else "left"
        actions.append(act)
        env.step(act)
    return actions, {"agent": "sweep_baseline", "policy": "fixed horizontal sweep with periodic fire"}


def _threat_score(px: int, env: GalagaMicroEnv) -> float:
    score = 0.0
    for bx, by, dx in env.enemy_bullets:
        if by > PLAYER_Y + 5:
            continue
        dy = PLAYER_Y - by
        if dy <= 28:
            proj_x = bx + dx * (dy // 4)
            dist = min(abs(bx - px), abs(proj_x - px))
            if dist <= 10:
                score += (32 - dy) * (14 - dist) * 2.0
    for e in env.enemies:
        if e["y"] >= 50:
            dy = PLAYER_Y - e["y"]
            if -8 <= dy <= 34:
                dist = abs(e["x"] - px)
                if dist <= 14:
                    score += (38 - abs(dy)) * (16 - dist) * 3.0
    return score


def dodge_dive_aim_agent(level_id: str = "formation-3x6", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    """Reactive dodger + diving/formation target aiming solver."""
    env = GalagaMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []
    while not env.done:
        # Evaluate threat for left, stay, right
        cand = {
            -1: max(8, env.player_x - PLAYER_SPEED),
            0: env.player_x,
            1: min(ARENA_W - 8, env.player_x + PLAYER_SPEED),
        }
        cur_threat = _threat_score(env.player_x, env)
        if cur_threat > 0:
            move = min(cand.keys(), key=lambda d: (_threat_score(cand[d], env), abs(cand[d] - ARENA_W // 2)))
        else:
            # Aim at diving enemy first, else lowest/closest enemy
            divers = [e for e in env.enemies if e["state"] == "diving" and e["y"] < PLAYER_Y - 10]
            if divers:
                target = max(divers, key=lambda e: e["y"])
            elif env.enemies:
                target = min(env.enemies, key=lambda e: (abs(e["x"] - env.player_x), -e["y"]))
            else:
                target = None
            if target is None:
                move = 0
            elif target["x"] > env.player_x + 2:
                move = 1
            elif target["x"] < env.player_x - 2:
                move = -1
            else:
                move = 0
            # Avoid stepping into a high-threat cell
            if _threat_score(cand[move], env) > 0:
                move = min(cand.keys(), key=lambda d: _threat_score(cand[d], env))

        can_fire = env.cooldown == 0 and len(env.player_bullets) < MAX_PLAYER_BULLETS
        aligned = any(abs(e["x"] - cand[move]) <= 7 for e in env.enemies)
        should_fire = can_fire and aligned
        if move < 0:
            act = "left_fire" if should_fire else "left"
        elif move > 0:
            act = "right_fire" if should_fire else "right"
        else:
            act = "fire" if should_fire else "noop"
        actions.append(act)
        env.step(act)
    return actions, {"agent": "dodge_dive_aim_agent", "policy": "threat-evasion + diver-priority aiming"}


if __name__ == "__main__":
    a1, _ = sweep_baseline()
    a2, _ = dodge_dive_aim_agent()
    print(f"galaga_micro: baseline={len(a1)} ticks, solver={len(a2)} ticks")
