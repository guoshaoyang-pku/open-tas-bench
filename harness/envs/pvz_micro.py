#!/usr/bin/env python3
"""Deterministic zero-dependency 5x9 Plants vs. Zombies micro-engine.

Includes:
- Plants: sunflower, peashooter, snow_pea, wall_nut, cherry_bomb, potato_mine
- Zombies: normal, cone, bucket, pole_vaulter, gargantuar_lite
- Per-plant seed cooldowns, sun economy, slowing chill effect, pole-vault jump,
  cherry bomb 3x3 instant blast, armed potato mine lane trap
- Fixed-timestep simulation (10 Hz)
- Two classic mini-scenarios: `day_wave`, `last_stand`
- Baseline and scripted/search solvers with double-run SHA-256 determinism verification
- Emits canonical replay JSONs matching `harness/schema/replay.schema.json`
"""
from __future__ import annotations

import hashlib
import json
import random
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROWS = 5
COLS = 9
TICK_HZ = 10

PLANTS: dict[str, dict[str, Any]] = {
    "sunflower": {"cost": 50, "hp": 300, "cooldown": 35, "sun_interval": 60, "sun_amount": 50},
    "peashooter": {"cost": 100, "hp": 300, "cooldown": 30, "fire_interval": 10, "dmg": 35, "slow": 0},
    "snow_pea": {"cost": 175, "hp": 300, "cooldown": 35, "fire_interval": 10, "dmg": 35, "slow": 45},
    "wall_nut": {"cost": 50, "hp": 4000, "cooldown": 80},
    "cherry_bomb": {"cost": 150, "hp": 9999, "cooldown": 140, "fuse": 5, "dmg": 2400},
    "potato_mine": {"cost": 25, "hp": 300, "cooldown": 100, "arm_time": 40, "dmg": 2000},
}

ZOMBIES: dict[str, dict[str, Any]] = {
    "normal": {"hp": 200, "speed": 0.022, "dps": 8},
    "cone": {"hp": 420, "speed": 0.022, "dps": 8},
    "bucket": {"hp": 760, "speed": 0.022, "dps": 8},
    "pole_vaulter": {"hp": 300, "speed": 0.036, "dps": 8, "can_vault": True},
    "gargantuar_lite": {"hp": 1400, "speed": 0.016, "dps": 25},
}


@dataclass
class Plant:
    kind: str
    row: int
    col: int
    hp: int
    timer: int = 0
    armed: bool = False


@dataclass
class Zombie:
    kind: str
    row: int
    x: float
    hp: int
    speed: float
    dps: int
    slow_ticks: int = 0
    can_vault: bool = False


@dataclass
class Projectile:
    row: int
    x: float
    dmg: int
    slow: int
    speed: float = 0.55


@dataclass
class Scenario:
    level_id: str
    starting_sun: int
    sky_sun_interval: int
    allow_sun_producer: bool
    max_ticks: int
    waves: list[tuple[int, int, str]] = field(default_factory=list)


def get_scenario(level_id: str, seed: int = 42) -> Scenario:
    rng = random.Random(seed)
    if level_id == "day_wave":
        waves: list[tuple[int, int, str]] = [
            (40, rng.randrange(ROWS), "normal"),
            (90, rng.randrange(ROWS), "normal"),
            (130, rng.randrange(ROWS), "cone"),
            (175, rng.randrange(ROWS), "pole_vaulter"),
            (215, rng.randrange(ROWS), "normal"),
            (250, rng.randrange(ROWS), "cone"),
            (290, rng.randrange(ROWS), "bucket"),
            (330, rng.randrange(ROWS), "pole_vaulter"),
            (360, 2, "gargantuar_lite"),
            (370, 0, "cone"),
            (375, 4, "bucket"),
            (390, 1, "normal"),
            (400, 3, "cone"),
        ]
        return Scenario(
            level_id="day_wave",
            starting_sun=150,
            sky_sun_interval=60,
            allow_sun_producer=True,
            max_ticks=1200,
            waves=sorted(waves, key=lambda t: (t[0], t[1], t[2])),
        )
    if level_id == "last_stand":
        waves = []
        pool = ["normal", "cone", "bucket", "pole_vaulter"]
        for wave_i in range(4):
            base = 25 + wave_i * 120
            for r in range(ROWS):
                ztype = pool[(wave_i + r + rng.randrange(2)) % len(pool)]
                waves.append((base + r * 6, r, ztype))
            if wave_i >= 2:
                waves.append((base + 30, (wave_i * 2) % ROWS, "gargantuar_lite"))
        return Scenario(
            level_id="last_stand",
            starting_sun=3000,
            sky_sun_interval=0,
            allow_sun_producer=False,
            max_ticks=1400,
            waves=sorted(waves, key=lambda t: (t[0], t[1], t[2])),
        )
    raise ValueError(f"Unknown scenario: {level_id}")


class PvZMicroEnv:
    def __init__(self, level_id: str, seed: int = 42) -> None:
        self.scenario = get_scenario(level_id, seed)
        self.seed = seed
        self.reset()

    def reset(self) -> None:
        self.tick = 0
        self.sun = self.scenario.starting_sun
        self.sun_spent = 0
        self.plants: dict[tuple[int, int], Plant] = {}
        self.zombies: list[Zombie] = []
        self.projectiles: list[Projectile] = []
        self.cooldowns: dict[str, int] = {k: 0 for k in PLANTS}
        self.wave_idx = 0
        self.kills = 0
        self.plants_lost = 0
        self.done = False
        self.won = False

    def can_plant(self, kind: str, row: int, col: int) -> bool:
        if kind not in PLANTS:
            return False
        if not self.scenario.allow_sun_producer and kind == "sunflower":
            return False
        if not (0 <= row < ROWS and 0 <= col < COLS):
            return False
        if (row, col) in self.plants:
            return False
        if self.cooldowns[kind] > 0:
            return False
        if self.sun < PLANTS[kind]["cost"]:
            return False
        return True

    def place(self, kind: str, row: int, col: int) -> bool:
        if not self.can_plant(kind, row, col):
            return False
        spec = PLANTS[kind]
        self.sun -= spec["cost"]
        self.sun_spent += spec["cost"]
        self.cooldowns[kind] = spec["cooldown"]
        self.plants[(row, col)] = Plant(kind=kind, row=row, col=col, hp=spec["hp"])
        return True

    def step(self, action: tuple[str, int, int] | None = None) -> dict[str, Any]:
        if self.done:
            return self.summary()

        if action is not None:
            kind, row, col = action
            self.place(kind, row, col)

        # Spawn wave zombies
        while self.wave_idx < len(self.scenario.waves):
            t, row, zkind = self.scenario.waves[self.wave_idx]
            if t <= self.tick:
                zs = ZOMBIES[zkind]
                self.zombies.append(
                    Zombie(
                        kind=zkind,
                        row=row,
                        x=float(COLS) - 0.1,
                        hp=zs["hp"],
                        speed=zs["speed"],
                        dps=zs["dps"],
                        can_vault=bool(zs.get("can_vault", False)),
                    )
                )
                self.wave_idx += 1
            else:
                break

        # Passive sky sun
        if self.scenario.sky_sun_interval > 0 and self.tick > 0 and self.tick % self.scenario.sky_sun_interval == 0:
            self.sun += 25

        # Cooldowns
        for k in self.cooldowns:
            if self.cooldowns[k] > 0:
                self.cooldowns[k] -= 1

        # Plants update
        to_remove: list[tuple[int, int]] = []
        for pos, p in list(self.plants.items()):
            spec = PLANTS[p.kind]
            p.timer += 1
            if p.kind == "sunflower":
                if p.timer >= spec["sun_interval"]:
                    p.timer = 0
                    self.sun += spec["sun_amount"]
            elif p.kind in ("peashooter", "snow_pea"):
                has_target = any(z.row == p.row and z.x >= p.col for z in self.zombies)
                if has_target and p.timer >= spec["fire_interval"]:
                    p.timer = 0
                    self.projectiles.append(
                        Projectile(row=p.row, x=p.col + 0.3, dmg=spec["dmg"], slow=spec["slow"])
                    )
            elif p.kind == "cherry_bomb":
                if p.timer >= spec["fuse"]:
                    for z in self.zombies:
                        if abs(z.row - p.row) <= 1 and abs(z.x - p.col) <= 1.6:
                            z.hp -= spec["dmg"]
                    to_remove.append(pos)
            elif p.kind == "potato_mine":
                if not p.armed and p.timer >= spec["arm_time"]:
                    p.armed = True
                if p.armed:
                    hit = [z for z in self.zombies if z.row == p.row and abs(z.x - p.col) <= 0.55]
                    if hit:
                        for z in hit:
                            z.hp -= spec["dmg"]
                        to_remove.append(pos)
        for pos in to_remove:
            self.plants.pop(pos, None)

        # Projectiles update
        next_proj: list[Projectile] = []
        for pr in self.projectiles:
            pr.x += pr.speed
            if pr.x > COLS + 0.5:
                continue
            target = None
            best_x = 999.0
            for z in self.zombies:
                if z.hp > 0 and z.row == pr.row and abs(z.x - pr.x) <= 0.42:
                    if z.x < best_x:
                        best_x = z.x
                        target = z
            if target is not None:
                target.hp -= pr.dmg
                if pr.slow > 0:
                    target.slow_ticks = max(target.slow_ticks, pr.slow)
            else:
                next_proj.append(pr)
        self.projectiles = next_proj

        # Zombies update
        for z in self.zombies:
            if z.hp <= 0:
                continue
            if z.slow_ticks > 0:
                z.slow_ticks -= 1
                spd = z.speed * 0.5
            else:
                spd = z.speed

            col = int(z.x)
            blocker = self.plants.get((z.row, col))
            if blocker is not None and abs(z.x - col) <= 0.55:
                if z.can_vault:
                    z.can_vault = False
                    z.x -= 0.95
                    z.speed = 0.045
                else:
                    blocker.hp -= z.dps
                    if blocker.hp <= 0:
                        self.plants.pop((z.row, col), None)
                        self.plants_lost += 1
            else:
                z.x -= spd

            if z.x < -0.2:
                self.done = True
                self.won = False

        # Reap dead zombies
        alive: list[Zombie] = []
        for z in self.zombies:
            if z.hp <= 0:
                self.kills += 1
            else:
                alive.append(z)
        self.zombies = alive

        self.tick += 1
        if not self.done and self.wave_idx >= len(self.scenario.waves) and not self.zombies:
            self.done = True
            self.won = True
        elif not self.done and self.tick >= self.scenario.max_ticks:
            self.done = True
            self.won = False

        return self.summary()

    def state_digest(self) -> str:
        payload = {
            "tick": self.tick,
            "sun": self.sun,
            "kills": self.kills,
            "plants_lost": self.plants_lost,
            "won": self.won,
            "plants": sorted((r, c, p.kind, p.hp) for (r, c), p in self.plants.items()),
            "zombies": sorted((z.row, round(z.x, 4), z.kind, z.hp) for z in self.zombies),
        }
        return hashlib.sha256(json.dumps(payload, sort_keys=True).encode("utf-8")).hexdigest()

    def summary(self) -> dict[str, Any]:
        return {
            "level_id": self.scenario.level_id,
            "won": self.won,
            "tick": self.tick,
            "kills": self.kills,
            "total_zombies": len(self.scenario.waves),
            "sun_remaining": self.sun,
            "sun_spent": self.sun_spent,
            "plants_lost": self.plants_lost,
            "score": (1000 + self.sun if self.won else 0) + self.kills * 40 - self.plants_lost * 25,
        }


def baseline_policy(env: PvZMicroEnv) -> tuple[str, int, int] | None:
    """Naive baseline: only places peashooters on threatened lanes when affordable."""
    for z in sorted(env.zombies, key=lambda x: x.x):
        if env.can_plant("peashooter", z.row, 1):
            return ("peashooter", z.row, 1)
    if env.tick == 10 and env.can_plant("peashooter", 2, 1):
        return ("peashooter", 2, 1)
    return None


def scripted_solver_policy(env: PvZMicroEnv) -> tuple[str, int, int] | None:
    """Deterministic tactical solver combining economy, chill control, tanks, and instants."""
    # Emergency cherry bomb on gargantuar_lite or close cluster
    for z in sorted(env.zombies, key=lambda x: x.x):
        if z.kind == "gargantuar_lite" and z.x <= 6.2:
            c = max(1, min(COLS - 2, int(z.x)))
            if env.can_plant("cherry_bomb", z.row, c):
                return ("cherry_bomb", z.row, c)
        if z.x <= 2.8 and env.can_plant("cherry_bomb", z.row, max(1, int(z.x))):
            return ("cherry_bomb", z.row, max(1, int(z.x)))

    if env.scenario.level_id == "last_stand":
        # Full setup: Snow Pea col 0, Peashooter col 1-2, Wall-nut col 4
        for r in range(ROWS):
            if env.can_plant("snow_pea", r, 0):
                return ("snow_pea", r, 0)
        for r in range(ROWS):
            if env.can_plant("peashooter", r, 1):
                return ("peashooter", r, 1)
        for r in range(ROWS):
            if env.can_plant("wall_nut", r, 4):
                return ("wall_nut", r, 4)
        for r in range(ROWS):
            if env.can_plant("peashooter", r, 2):
                return ("peashooter", r, 2)
        return None

    # day_wave tactical policy
    threat_rows = sorted(env.zombies, key=lambda x: x.x)
    if env.tick < 60:
        if env.can_plant("sunflower", 0, 0):
            return ("sunflower", 0, 0)
        if env.can_plant("sunflower", 1, 0):
            return ("sunflower", 1, 0)
    for z in threat_rows:
        has_shooter = any(
            (z.row, c) in env.plants and env.plants[(z.row, c)].kind in ("peashooter", "snow_pea")
            for c in (1, 2)
        )
        if not has_shooter:
            if z.kind in ("bucket", "gargantuar_lite") and env.can_plant("snow_pea", z.row, 1):
                return ("snow_pea", z.row, 1)
            if env.can_plant("peashooter", z.row, 1):
                return ("peashooter", z.row, 1)
            if env.can_plant("potato_mine", z.row, 3) and z.x >= 5.2:
                return ("potato_mine", z.row, 3)
        if z.kind in ("bucket", "cone", "gargantuar_lite") and z.x <= 6.5:
            if env.can_plant("wall_nut", z.row, 4):
                return ("wall_nut", z.row, 4)
            if env.can_plant("snow_pea", z.row, 2):
                return ("snow_pea", z.row, 2)

    for r in range(ROWS):
        if env.can_plant("sunflower", r, 0):
            return ("sunflower", r, 0)
    for r in range(ROWS):
        if env.can_plant("peashooter", r, 2):
            return ("peashooter", r, 2)
    return None


def run_and_verify(level_id: str, agent_id: str, policy_fn, seed: int = 42, commit_sha: str = "a2d7705ab61085669e2c7aa92de686a13f97134e") -> dict[str, Any]:
    def execute() -> tuple[list[dict[str, Any]], dict[str, Any], str]:
        env = PvZMicroEnv(level_id, seed=seed)
        actions: list[dict[str, Any]] = []
        while not env.done:
            act = policy_fn(env)
            if act is not None:
                kind, r, c = act
                if env.can_plant(kind, r, c):
                    actions.append({"tick": env.tick, "plant": kind, "row": r, "col": c})
            env.step(act)
        summary = env.summary()
        digest = env.state_digest()
        return actions, summary, digest

    a1, s1, d1 = execute()
    a2, s2, d2 = execute()
    assert a1 == a2 and s1 == s2 and d1 == d2, f"Determinism failure on {level_id}/{agent_id}"

    replay_payload = {
        "schema_version": "1.0",
        "game_id": "pvz_micro",
        "commit_sha": commit_sha,
        "level_id": level_id,
        "rng_seed": seed,
        "tick_rate_hz": TICK_HZ,
        "actions": a1,
        "final_score": float(s1["score"]),
        "frames_or_moves": int(s1["tick"]),
        "metric_label": "score",
        "higher_is_better": True,
        "determinism_hash": f"sha256:{d1}",
        "agent_id": agent_id,
        "verified_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "verified_double_run": True,
        "notes": f"Double-run SHA-256 verified pvz_micro run ({level_id}, {agent_id}).",
        "extra": s1,
    }
    return replay_payload


def main() -> int:
    repo_root = Path(__file__).resolve().parents[2]
    out_dir = repo_root / "submissions" / "runs"
    out_dir.mkdir(parents=True, exist_ok=True)

    runs = [
        ("day_wave", "baseline_peashooter", baseline_policy),
        ("day_wave", "scripted_tactical", scripted_solver_policy),
        ("last_stand", "baseline_peashooter", baseline_policy),
        ("last_stand", "scripted_tactical", scripted_solver_policy),
    ]
    results = []
    for level_id, agent_id, fn in runs:
        replay = run_and_verify(level_id, agent_id, fn, seed=42)
        out_path = out_dir / f"pvz_{level_id}__{agent_id}_seed42.json"
        out_path.write_text(json.dumps(replay, indent=2), encoding="utf-8")
        results.append(
            {
                "file": str(out_path.relative_to(repo_root)),
                "level_id": level_id,
                "agent_id": agent_id,
                "won": replay["extra"]["won"],
                "kills": replay["extra"]["kills"],
                "total_zombies": replay["extra"]["total_zombies"],
                "tick": replay["frames_or_moves"],
                "score": replay["final_score"],
                "sun_remaining": replay["extra"]["sun_remaining"],
                "determinism_hash": replay["determinism_hash"],
            }
        )
    print(json.dumps(results, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
