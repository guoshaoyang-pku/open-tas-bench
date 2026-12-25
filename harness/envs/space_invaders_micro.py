#!/usr/bin/env python3
"""Deterministic 60 Hz Space Invaders Micro (descending alien grid, shots, shields)."""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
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


ARENA_W = 160
ARENA_H = 120
PLAYER_Y = 108
SHIELD_Y = 92
VALID_ACTIONS = ("left", "right", "fire", "left_fire", "right_fire", "noop")


class SpaceInvadersMicroEnv(BaseEnv):
    """Deterministic 60 Hz Space Invaders with 8x4 alien grid, bullets, and 3 shields."""

    game_id: str = "space_invaders_micro"
    tick_rate_hz: float = 60.0
    metric_label: str = "aliens_cleared"
    higher_is_better: bool = True

    def __init__(self, max_ticks: int = 3600) -> None:
        self.max_ticks = max_ticks
        self.rng_seed: int = 0
        self.level_id: str = "grid-8x4"
        self.player_x: int = ARENA_W // 2
        self.cooldown: int = 0
        self.aliens: list[dict[str, Any]] = []
        self.alien_dir: int = 1
        self.alien_move_timer: int = 0
        self.alien_fire_timer: int = 0
        self.fire_counter: int = 0
        self.player_bullets: list[list[int]] = []
        self.alien_bullets: list[list[int]] = []
        self.shields: list[dict[str, int]] = []
        self.ticks: int = 0
        self.aliens_cleared: int = 0
        self.points: int = 0
        self.alive: bool = True
        self.wave_cleared: bool = False
        self.done: bool = False
        self.reset(seed=0, level_id="grid-8x4")

    def reset(self, seed: int = 0, level_id: str = "grid-8x4") -> dict[str, Any]:
        self.rng_seed = int(seed)
        self.level_id = str(level_id)
        self.player_x = ARENA_W // 2
        self.cooldown = 0
        self.aliens = []
        for r in range(4):
            for c in range(8):
                self.aliens.append({
                    "x": 24 + c * 14,
                    "y": 14 + r * 11,
                    "row": r,
                    "col": c,
                })
        self.alien_dir = 1
        self.alien_move_timer = 0
        self.alien_fire_timer = 0
        self.fire_counter = 0
        self.player_bullets = []
        self.alien_bullets = []
        self.shields = [
            {"x": sx, "y": SHIELD_Y, "hp": 3}
            for sx in (36, 80, 124)
        ]
        self.ticks = 0
        self.aliens_cleared = 0
        self.points = 0
        self.alive = True
        self.wave_cleared = False
        self.done = False
        return self._obs()

    def _move_interval(self) -> int:
        n = len(self.aliens)
        return max(4, 18 - (32 - n) // 3)

    def _alien_fire(self) -> None:
        if not self.aliens:
            return
        cols: dict[int, dict[str, Any]] = {}
        for a in self.aliens:
            c = a["col"]
            if c not in cols or a["y"] > cols[c]["y"]:
                cols[c] = a
        mixed = (self.rng_seed * 6364136223846793005 + (self.fire_counter + 1) * 1442695040888963407) & 0xFFFFFFFFFFFFFFFF
        self.fire_counter += 1
        rng = random.Random(mixed)
        shooter = rng.choice([cols[k] for k in sorted(cols.keys())])
        self.alien_bullets.append([shooter["x"], shooter["y"] + 4])

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self._obs(), 0.0, True, self._info()
        act = str(action).lower()
        if act not in VALID_ACTIONS:
            raise ValueError(f"Invalid action '{action}'. Expected one of {VALID_ACTIONS}.")
        prev_cleared = self.aliens_cleared
        self.ticks += 1

        if act in ("left", "left_fire"):
            self.player_x = max(8, self.player_x - 2)
        elif act in ("right", "right_fire"):
            self.player_x = min(ARENA_W - 8, self.player_x + 2)
        if self.cooldown > 0:
            self.cooldown -= 1
        if act in ("fire", "left_fire", "right_fire") and self.cooldown == 0 and len(self.player_bullets) < 2:
            self.player_bullets.append([self.player_x, PLAYER_Y - 5])
            self.cooldown = 12

        # Move bullets
        self.player_bullets = [[x, y - 4] for x, y in self.player_bullets if y - 4 >= 0]
        self.alien_bullets = [[x, y + 2] for x, y in self.alien_bullets if y + 2 <= ARENA_H]

        # Move alien formation
        self.alien_move_timer += 1
        if self.alien_move_timer >= self._move_interval():
            self.alien_move_timer = 0
            hit_wall = False
            for a in self.aliens:
                nx = a["x"] + self.alien_dir * 3
                if nx < 8 or nx > ARENA_W - 8:
                    hit_wall = True
                    break
            if hit_wall:
                self.alien_dir *= -1
                for a in self.aliens:
                    a["y"] += 5
            else:
                for a in self.aliens:
                    a["x"] += self.alien_dir * 3

        # Alien firing
        self.alien_fire_timer += 1
        if self.alien_fire_timer >= 34:
            self.alien_fire_timer = 0
            self._alien_fire()

        # Player bullets vs shields and aliens
        next_pb: list[list[int]] = []
        for bx, by in self.player_bullets:
            hit = False
            for sh in self.shields:
                if sh["hp"] > 0 and abs(bx - sh["x"]) <= 7 and abs(by - sh["y"]) <= 3:
                    sh["hp"] -= 1
                    hit = True
                    break
            if hit:
                continue
            for idx, a in enumerate(self.aliens):
                if abs(bx - a["x"]) <= 5 and abs(by - a["y"]) <= 4:
                    self.aliens.pop(idx)
                    self.aliens_cleared += 1
                    self.points += (4 - a["row"]) * 10
                    hit = True
                    break
            if not hit:
                next_pb.append([bx, by])
        self.player_bullets = next_pb

        # Alien bullets vs shields and player
        next_ab: list[list[int]] = []
        for bx, by in self.alien_bullets:
            hit = False
            for sh in self.shields:
                if sh["hp"] > 0 and abs(bx - sh["x"]) <= 7 and abs(by - sh["y"]) <= 3:
                    sh["hp"] -= 1
                    hit = True
                    break
            if hit:
                continue
            if abs(bx - self.player_x) <= 6 and abs(by - PLAYER_Y) <= 4:
                self.alive = False
                self.done = True
                hit = True
            if not hit:
                next_ab.append([bx, by])
        self.alien_bullets = next_ab

        # Check invasion breach
        if not self.done and any(a["y"] >= PLAYER_Y - 4 for a in self.aliens):
            self.alive = False
            self.done = True

        if not self.done and not self.aliens:
            self.wave_cleared = True
            self.done = True
        elif not self.done and self.ticks >= self.max_ticks:
            self.done = True

        return self._obs(), float(self.aliens_cleared - prev_cleared), self.done, self._info()

    def _info(self) -> dict[str, Any]:
        return {
            "ticks": self.ticks,
            "clear_frames": self.ticks if self.wave_cleared else None,
            "wave_cleared": self.wave_cleared,
            "alive": self.alive,
            "aliens_cleared": self.aliens_cleared,
            "aliens_remaining": len(self.aliens),
            "points": self.points,
        }

    def _obs(self) -> dict[str, Any]:
        return {
            "player_x": self.player_x,
            "cooldown": self.cooldown,
            "aliens": [dict(a) for a in self.aliens],
            "player_bullets": [list(b) for b in self.player_bullets],
            "alien_bullets": [list(b) for b in self.alien_bullets],
            "shields": [dict(s) for s in self.shields],
            "aliens_cleared": self.aliens_cleared,
            "ticks": self.ticks,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "rng_seed": self.rng_seed,
            "level_id": self.level_id,
            "max_ticks": self.max_ticks,
            "player_x": self.player_x,
            "cooldown": self.cooldown,
            "aliens": [dict(a) for a in self.aliens],
            "alien_dir": self.alien_dir,
            "alien_move_timer": self.alien_move_timer,
            "alien_fire_timer": self.alien_fire_timer,
            "fire_counter": self.fire_counter,
            "player_bullets": [list(b) for b in self.player_bullets],
            "alien_bullets": [list(b) for b in self.alien_bullets],
            "shields": [dict(s) for s in self.shields],
            "ticks": self.ticks,
            "aliens_cleared": self.aliens_cleared,
            "points": self.points,
            "alive": self.alive,
            "wave_cleared": self.wave_cleared,
            "done": self.done,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.rng_seed = int(snap["rng_seed"])
        self.level_id = str(snap["level_id"])
        self.max_ticks = int(snap["max_ticks"])
        self.player_x = int(snap["player_x"])
        self.cooldown = int(snap["cooldown"])
        self.aliens = [dict(a) for a in snap["aliens"]]
        self.alien_dir = int(snap["alien_dir"])
        self.alien_move_timer = int(snap["alien_move_timer"])
        self.alien_fire_timer = int(snap["alien_fire_timer"])
        self.fire_counter = int(snap["fire_counter"])
        self.player_bullets = [list(b) for b in snap["player_bullets"]]
        self.alien_bullets = [list(b) for b in snap["alien_bullets"]]
        self.shields = [dict(s) for s in snap["shields"]]
        self.ticks = int(snap["ticks"])
        self.aliens_cleared = int(snap["aliens_cleared"])
        self.points = int(snap["points"])
        self.alive = bool(snap["alive"])
        self.wave_cleared = bool(snap["wave_cleared"])
        self.done = bool(snap["done"])

    def score(self) -> float:
        return float(self.aliens_cleared)

    def state_hash(self) -> str:
        payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
        return "sha256:" + hashlib.sha256(payload).hexdigest()


def sweep_baseline(level_id: str = "grid-8x4", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    env = SpaceInvadersMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []
    direction = 1
    while not env.done:
        if env.player_x >= ARENA_W - 12:
            direction = -1
        elif env.player_x <= 12:
            direction = 1
        move = "right" if direction > 0 else "left"
        act = f"{move}_fire" if env.cooldown == 0 else move
        actions.append(act)
        env.step(act)
    return actions, {"agent": "sweep_baseline", "policy": "oscillating horizontal sweep firing on cooldown"}


def safe_column_aim_agent(level_id: str = "grid-8x4", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    """Dodges incoming bullets, avoids wasting shots into own shields, and aims at nearest bottom-row alien."""
    env = SpaceInvadersMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []
    while not env.done:
        # 1. Danger check for incoming alien bullets
        threats = [
            b for b in env.alien_bullets
            if PLAYER_Y - 36 <= b[1] <= PLAYER_Y + 2 and abs(b[0] - env.player_x) <= 9
        ]
        if threats:
            bx = threats[0][0]
            if bx >= env.player_x and env.player_x > 10:
                act = "left"
            elif env.player_x < ARENA_W - 10:
                act = "right"
            else:
                act = "left"
            actions.append(act)
            env.step(act)
            continue

        # 2. Pick lowest alien prioritizing columns not blocked by living shield
        if not env.aliens:
            actions.append("noop")
            env.step("noop")
            continue

        def target_cost(a: dict[str, Any]) -> tuple[int, int, int]:
            blocked = 1 if any(s["hp"] > 0 and abs(a["x"] - s["x"]) <= 7 for s in env.shields) else 0
            return (blocked, abs(a["x"] - env.player_x), -a["y"])

        target = min(env.aliens, key=target_cost)
        dx = target["x"] - env.player_x
        blocked_now = any(s["hp"] > 0 and abs(env.player_x - s["x"]) <= 7 for s in env.shields)
        aligned = abs(dx) <= 4 and not blocked_now
        can_fire = env.cooldown == 0 and aligned

        if dx > 2:
            act = "right_fire" if can_fire else "right"
        elif dx < -2:
            act = "left_fire" if can_fire else "left"
        else:
            act = "fire" if (env.cooldown == 0 and not blocked_now) else "noop"
        actions.append(act)
        env.step(act)
    return actions, {"agent": "safe_column_aim_agent", "policy": "bullet-dodge + unblocked-column lowest-alien aiming"}


def _replay(level_id: str, seed: int, actions: list[str]) -> dict[str, Any]:
    env = SpaceInvadersMicroEnv()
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
    level_id = "grid-8x4"
    root = Path(__file__).resolve().parent.parent.parent
    runs_dir = root / "submissions" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    sha = _commit_sha(root)
    now = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    for agent_id, tier, fn in [
        ("sweep_baseline", "baseline", sweep_baseline),
        ("safe_column_aim_agent", "solver", safe_column_aim_agent),
    ]:
        actions, extra = fn(level_id=level_id, seed=seed)
        r1 = _replay(level_id, seed, actions)
        r2 = _replay(level_id, seed, actions)
        assert r1["hash"] == r2["hash"] and r1["score"] == r2["score"]
        env = SpaceInvadersMicroEnv()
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
            "game_id": SpaceInvadersMicroEnv.game_id,
            "commit_sha": sha,
            "level_id": level_id,
            "rng_seed": seed,
            "tick_rate_hz": SpaceInvadersMicroEnv.tick_rate_hz,
            "actions": actions,
            "final_score": r1["score"],
            "frames_or_moves": r1["steps"],
            "metric_label": SpaceInvadersMicroEnv.metric_label,
            "higher_is_better": True,
            "determinism_hash": r1["hash"],
            "agent_id": agent_id,
            "agent_tier": tier,
            "verified_at": now,
            "verified_double_run": True,
            "notes": extra.get("policy", ""),
            "extra": {**r1["info"], **extra, "snapshot_restore_verified": True},
        }
        out = runs_dir / f"space_invaders_micro_{agent_id}_seed{seed}.json"
        out.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
        print(f"[VERIFIED] {out.relative_to(root)} | aliens_cleared={r1['info']['aliens_cleared']} clear_frames={r1['info']['clear_frames']} cleared={r1['info']['wave_cleared']} alive={r1['info']['alive']} ticks={r1['steps']} hash={r1['hash']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
