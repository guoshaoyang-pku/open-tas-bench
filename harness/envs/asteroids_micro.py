#!/usr/bin/env python3
"""Deterministic 60 Hz Asteroids Micro (vector-space arena, wrap-around, splitting)."""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import math
import random
import subprocess
from pathlib import Path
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


ARENA_W = 640.0
ARENA_H = 480.0
DT = 1.0 / 60.0
ASTEROID_RADIUS = {3: 28.0, 2: 18.0, 1: 10.0}
ASTEROID_POINTS = {3: 20, 2: 50, 1: 100}
SHIP_RADIUS = 10.0
BULLET_SPEED = 420.0
BULLET_TTL = 55
FIRE_COOLDOWN = 9
VALID_ACTIONS = ("left", "right", "thrust", "fire", "thrust_fire", "left_fire", "right_fire", "noop")


def _q(val: float) -> float:
    return round(float(val), 4)


def _wrap_pos(x: float, y: float) -> tuple[float, float]:
    return _q(x % ARENA_W), _q(y % ARENA_H)


def _torus_delta(x1: float, y1: float, x2: float, y2: float) -> tuple[float, float]:
    dx = x2 - x1
    dy = y2 - y1
    if dx > ARENA_W * 0.5:
        dx -= ARENA_W
    elif dx < -ARENA_W * 0.5:
        dx += ARENA_W
    if dy > ARENA_H * 0.5:
        dy -= ARENA_H
    elif dy < -ARENA_H * 0.5:
        dy += ARENA_H
    return dx, dy


def _angle_diff(target: float, current: float) -> float:
    d = (target - current + math.pi) % (2.0 * math.pi) - math.pi
    return d


class AsteroidsMicroEnv(BaseEnv):
    """Deterministic 60 Hz vector-space Asteroids with toroidal wrap and splitting."""

    game_id: str = "asteroids_micro"
    tick_rate_hz: float = 60.0
    metric_label: str = "score"
    higher_is_better: bool = True

    def __init__(self, max_ticks: int = 3600) -> None:
        self.max_ticks = max_ticks
        self.rng_seed: int = 0
        self.level_id: str = "wave-1"
        self.ship_x: float = ARENA_W / 2.0
        self.ship_y: float = ARENA_H / 2.0
        self.ship_vx: float = 0.0
        self.ship_vy: float = 0.0
        self.ship_angle: float = 0.0
        self.cooldown: int = 0
        self.bullets: list[dict[str, Any]] = []
        self.asteroids: list[dict[str, Any]] = []
        self.split_counter: int = 0
        self.ticks: int = 0
        self.total_score: int = 0
        self.asteroids_destroyed: int = 0
        self.alive: bool = True
        self.wave_cleared: bool = False
        self.done: bool = False
        self.reset(seed=0, level_id="wave-1")

    def reset(self, seed: int = 0, level_id: str = "wave-1") -> dict[str, Any]:
        self.rng_seed = int(seed)
        self.level_id = str(level_id)
        rng = random.Random(self.rng_seed)
        self.ship_x = _q(ARENA_W / 2.0)
        self.ship_y = _q(ARENA_H / 2.0)
        self.ship_vx = 0.0
        self.ship_vy = 0.0
        self.ship_angle = 0.0
        self.cooldown = 0
        self.bullets = []
        self.asteroids = []
        self.split_counter = 0
        self.ticks = 0
        self.total_score = 0
        self.asteroids_destroyed = 0
        self.alive = True
        self.wave_cleared = False
        self.done = False

        # Spawn 3 large asteroids safely away from the center ship
        while len(self.asteroids) < 3:
            ax = rng.uniform(0.0, ARENA_W)
            ay = rng.uniform(0.0, ARENA_H)
            dx, dy = _torus_delta(self.ship_x, self.ship_y, ax, ay)
            if math.hypot(dx, dy) < 140.0:
                continue
            ang = rng.uniform(0.0, 2.0 * math.pi)
            spd = rng.uniform(45.0, 85.0)
            self.asteroids.append({
                "x": _q(ax),
                "y": _q(ay),
                "vx": _q(math.cos(ang) * spd),
                "vy": _q(math.sin(ang) * spd),
                "size": 3,
            })
        return self._obs()

    def _spawn_children(self, ast: dict[str, Any]) -> list[dict[str, Any]]:
        if ast["size"] <= 1:
            return []
        new_size = ast["size"] - 1
        children: list[dict[str, Any]] = []
        for sgn in (-1, 1):
            mixed = (self.rng_seed * 2862933555777941757 + (self.split_counter + 1) * 3037000493) & 0xFFFFFFFFFFFFFFFF
            self.split_counter += 1
            rng = random.Random(mixed)
            base_ang = math.atan2(ast["vy"], ast["vx"]) + sgn * rng.uniform(0.45, 1.05)
            spd = math.hypot(ast["vx"], ast["vy"]) * 1.25 + rng.uniform(10.0, 25.0)
            children.append({
                "x": _q(ast["x"]),
                "y": _q(ast["y"]),
                "vx": _q(math.cos(base_ang) * spd),
                "vy": _q(math.sin(base_ang) * spd),
                "size": new_size,
            })
        return children

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self._obs(), 0.0, True, self._info()
        act = str(action).lower()
        if act not in VALID_ACTIONS:
            raise ValueError(f"Invalid action '{action}'. Expected one of {VALID_ACTIONS}.")
        prev_score = self.total_score
        self.ticks += 1

        if act in ("left", "left_fire"):
            self.ship_angle = _q((self.ship_angle - 0.11) % (2.0 * math.pi))
        elif act in ("right", "right_fire"):
            self.ship_angle = _q((self.ship_angle + 0.11) % (2.0 * math.pi))
        if act in ("thrust", "thrust_fire"):
            self.ship_vx = _q((self.ship_vx + math.cos(self.ship_angle) * 260.0 * DT) * 0.992)
            self.ship_vy = _q((self.ship_vy + math.sin(self.ship_angle) * 260.0 * DT) * 0.992)
        else:
            self.ship_vx = _q(self.ship_vx * 0.994)
            self.ship_vy = _q(self.ship_vy * 0.994)

        if self.cooldown > 0:
            self.cooldown -= 1
        if act in ("fire", "thrust_fire", "left_fire", "right_fire") and self.cooldown == 0 and len(self.bullets) < 6:
            bx = self.ship_x + math.cos(self.ship_angle) * (SHIP_RADIUS + 4.0)
            by = self.ship_y + math.sin(self.ship_angle) * (SHIP_RADIUS + 4.0)
            bx, by = _wrap_pos(bx, by)
            self.bullets.append({
                "x": bx,
                "y": by,
                "vx": _q(math.cos(self.ship_angle) * BULLET_SPEED + self.ship_vx * 0.2),
                "vy": _q(math.sin(self.ship_angle) * BULLET_SPEED + self.ship_vy * 0.2),
                "ttl": BULLET_TTL,
            })
            self.cooldown = FIRE_COOLDOWN

        # Integrate ship
        self.ship_x, self.ship_y = _wrap_pos(self.ship_x + self.ship_vx * DT, self.ship_y + self.ship_vy * DT)

        # Integrate bullets
        next_bullets: list[dict[str, Any]] = []
        for b in self.bullets:
            ttl = b["ttl"] - 1
            if ttl > 0:
                bx, by = _wrap_pos(b["x"] + b["vx"] * DT, b["y"] + b["vy"] * DT)
                next_bullets.append({"x": bx, "y": by, "vx": b["vx"], "vy": b["vy"], "ttl": ttl})
        self.bullets = next_bullets

        # Integrate asteroids
        for a in self.asteroids:
            a["x"], a["y"] = _wrap_pos(a["x"] + a["vx"] * DT, a["y"] + a["vy"] * DT)

        # Bullet-asteroid collisions
        used_bullets: set[int] = set()
        surviving_asteroids: list[dict[str, Any]] = []
        spawned: list[dict[str, Any]] = []
        for a in self.asteroids:
            hit = False
            rad = ASTEROID_RADIUS[a["size"]]
            for bi, b in enumerate(self.bullets):
                if bi in used_bullets:
                    continue
                dx, dy = _torus_delta(b["x"], b["y"], a["x"], a["y"])
                if math.hypot(dx, dy) <= rad + 3.0:
                    used_bullets.add(bi)
                    hit = True
                    self.total_score += ASTEROID_POINTS[a["size"]]
                    self.asteroids_destroyed += 1
                    spawned.extend(self._spawn_children(a))
                    break
            if not hit:
                surviving_asteroids.append(a)
        self.bullets = [b for i, b in enumerate(self.bullets) if i not in used_bullets]
        self.asteroids = surviving_asteroids + spawned

        # Ship-asteroid collision
        for a in self.asteroids:
            dx, dy = _torus_delta(self.ship_x, self.ship_y, a["x"], a["y"])
            if math.hypot(dx, dy) <= ASTEROID_RADIUS[a["size"]] + SHIP_RADIUS - 2.0:
                self.alive = False
                self.done = True
                break

        if not self.done and not self.asteroids:
            self.wave_cleared = True
            self.done = True
        elif not self.done and self.ticks >= self.max_ticks:
            self.done = True

        return self._obs(), float(self.total_score - prev_score), self.done, self._info()

    def _info(self) -> dict[str, Any]:
        return {
            "ticks": self.ticks,
            "clear_frames": self.ticks if self.wave_cleared else None,
            "wave_cleared": self.wave_cleared,
            "alive": self.alive,
            "asteroids_destroyed": self.asteroids_destroyed,
            "asteroids_remaining": len(self.asteroids),
        }

    def _obs(self) -> dict[str, Any]:
        return {
            "ship": [self.ship_x, self.ship_y, self.ship_vx, self.ship_vy, self.ship_angle],
            "cooldown": self.cooldown,
            "asteroids": [dict(a) for a in self.asteroids],
            "bullets": [dict(b) for b in self.bullets],
            "score": self.total_score,
            "ticks": self.ticks,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "rng_seed": self.rng_seed,
            "level_id": self.level_id,
            "max_ticks": self.max_ticks,
            "ship_x": self.ship_x,
            "ship_y": self.ship_y,
            "ship_vx": self.ship_vx,
            "ship_vy": self.ship_vy,
            "ship_angle": self.ship_angle,
            "cooldown": self.cooldown,
            "bullets": [dict(b) for b in self.bullets],
            "asteroids": [dict(a) for a in self.asteroids],
            "split_counter": self.split_counter,
            "ticks": self.ticks,
            "total_score": self.total_score,
            "asteroids_destroyed": self.asteroids_destroyed,
            "alive": self.alive,
            "wave_cleared": self.wave_cleared,
            "done": self.done,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.rng_seed = int(snap["rng_seed"])
        self.level_id = str(snap["level_id"])
        self.max_ticks = int(snap["max_ticks"])
        self.ship_x = float(snap["ship_x"])
        self.ship_y = float(snap["ship_y"])
        self.ship_vx = float(snap["ship_vx"])
        self.ship_vy = float(snap["ship_vy"])
        self.ship_angle = float(snap["ship_angle"])
        self.cooldown = int(snap["cooldown"])
        self.bullets = [dict(b) for b in snap["bullets"]]
        self.asteroids = [dict(a) for a in snap["asteroids"]]
        self.split_counter = int(snap["split_counter"])
        self.ticks = int(snap["ticks"])
        self.total_score = int(snap["total_score"])
        self.asteroids_destroyed = int(snap["asteroids_destroyed"])
        self.alive = bool(snap["alive"])
        self.wave_cleared = bool(snap["wave_cleared"])
        self.done = bool(snap["done"])

    def score(self) -> float:
        return float(self.total_score)

    def state_hash(self) -> str:
        payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
        return "sha256:" + hashlib.sha256(payload).hexdigest()


def spin_shoot_baseline(level_id: str = "wave-1", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    env = AsteroidsMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []
    while not env.done:
        act = "right_fire" if env.cooldown == 0 else "right"
        actions.append(act)
        env.step(act)
    return actions, {"agent": "spin_shoot_baseline", "policy": "constant rotate-right and fire whenever off cooldown"}


def lead_aim_evade_agent(level_id: str = "wave-1", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    """Toroidal lead-aiming shooter with close-range evasion thrust."""
    env = AsteroidsMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []
    while not env.done:
        if not env.asteroids:
            actions.append("noop")
            env.step("noop")
            continue
        # Find nearest asteroid
        nearest = min(
            env.asteroids,
            key=lambda a: math.hypot(*_torus_delta(env.ship_x, env.ship_y, a["x"], a["y"])),
        )
        dx, dy = _torus_delta(env.ship_x, env.ship_y, nearest["x"], nearest["y"])
        dist = math.hypot(dx, dy)
        # First-order intercept lead
        t_lead = min(dist / BULLET_SPEED, 0.85)
        ldx = dx + (nearest["vx"] - env.ship_vx * 0.2) * t_lead
        ldy = dy + (nearest["vy"] - env.ship_vy * 0.2) * t_lead
        aim_angle = math.atan2(ldy, ldx)
        err = _angle_diff(aim_angle, env.ship_angle)

        can_fire = env.cooldown == 0 and abs(err) < 0.22
        if dist < 95.0 and abs(err) > 1.2:
            act = "thrust_fire" if can_fire else "thrust"
        elif err > 0.08:
            act = "right_fire" if can_fire else "right"
        elif err < -0.08:
            act = "left_fire" if can_fire else "left"
        else:
            act = "fire" if env.cooldown == 0 else "noop"
        actions.append(act)
        env.step(act)
    return actions, {"agent": "lead_aim_evade_agent", "policy": "toroidal lead-aim intercept + close-range evade thrust"}


def _replay(level_id: str, seed: int, actions: list[str]) -> dict[str, Any]:
    env = AsteroidsMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    steps = 0
    last_info: dict[str, Any] = {}
    for a in actions:
        if env.done:
            break
        _, _, _, last_info = env.step(a)
        steps += 1
    return {"score": env.score(), "steps": steps, "hash": env.state_hash(), "info": last_info}


def _commit_sha(root: Path) -> str:
    try:
        r = subprocess.run(["git", "rev-parse", "HEAD"], cwd=root, capture_output=True, text=True, timeout=5, check=False)
        if r.returncode == 0 and r.stdout.strip():
            return r.stdout.strip()
    except Exception:
        pass
    return "0" * 40


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    seed = args.seed
    level_id = "wave-1"
    root = Path(__file__).resolve().parent.parent.parent
    runs_dir = root / "submissions" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    sha = _commit_sha(root)
    now = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    for agent_id, tier, fn in [
        ("spin_shoot_baseline", "baseline", spin_shoot_baseline),
        ("lead_aim_evade_agent", "solver", lead_aim_evade_agent),
    ]:
        actions, extra = fn(level_id=level_id, seed=seed)
        r1 = _replay(level_id, seed, actions)
        r2 = _replay(level_id, seed, actions)
        assert r1["hash"] == r2["hash"] and r1["score"] == r2["score"]
        env = AsteroidsMicroEnv()
        env.reset(seed=seed, level_id=level_id)
        mid = len(actions) // 2
        for a in actions[:mid]:
            if env.done:
                break
            env.step(a)
        snap = env.snapshot()
        hb = env.state_hash()
        for a in actions[mid:]:
            if env.done:
                break
            env.step(a)
        env.restore(snap)
        assert env.state_hash() == hb
        for a in actions[mid:]:
            if env.done:
                break
            env.step(a)
        assert env.state_hash() == r1["hash"]

        doc = {
            "schema_version": "1.0",
            "game_id": AsteroidsMicroEnv.game_id,
            "commit_sha": sha,
            "level_id": level_id,
            "rng_seed": seed,
            "tick_rate_hz": AsteroidsMicroEnv.tick_rate_hz,
            "actions": actions,
            "final_score": r1["score"],
            "frames_or_moves": r1["steps"],
            "metric_label": AsteroidsMicroEnv.metric_label,
            "higher_is_better": True,
            "determinism_hash": r1["hash"],
            "agent_id": agent_id,
            "agent_tier": tier,
            "verified_at": now,
            "verified_double_run": True,
            "notes": extra.get("policy", ""),
            "extra": {**r1["info"], **extra, "snapshot_restore_verified": True},
        }
        out = runs_dir / f"asteroids_micro_{agent_id}_seed{seed}.json"
        out.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
        print(f"[VERIFIED] {out.relative_to(root)} | score={r1['score']} clear_frames={r1['info']['clear_frames']} cleared={r1['info']['wave_cleared']} destroyed={r1['info']['asteroids_destroyed']} ticks={r1['steps']} hash={r1['hash']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
