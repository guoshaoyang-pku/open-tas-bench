#!/usr/bin/env python3
"""Self-contained deterministic 60 Hz T-Rex Endless Runner environment.

Features:
- Fixed 60 Hz physics with gravity, jump impulse, duck hitbox, and fast-fall.
- Seeded cacti (small, tall, cluster) and flying birds (low, high) with speed ramp.
- Deterministic reset(level_id, seed), step(action) ('N'/'J'/'D'), snapshot(),
  restore(), score(), and state_hash().
- Baseline (periodic_jump_baseline) and solver (lookahead_timing_agent).
"""
from __future__ import annotations

import copy
import datetime as dt
import hashlib
import json
import random
import subprocess
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

try:
    from harness.runner import BaseEnv
except Exception:  # pragma: no cover
    class BaseEnv:  # type: ignore[no-redef]
        game_id: str
        tick_rate_hz: float
        metric_label: str
        higher_is_better: bool = True

        def state_hash(self) -> str:
            payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
            return "sha256:" + hashlib.sha256(payload).hexdigest()


TICK_RATE_HZ = 60.0
DT = 1.0 / TICK_RATE_HZ

PLAYER_X = 40.0
PLAYER_W = 22.0
STAND_H = 44.0
DUCK_H = 24.0

GRAVITY = -1650.0
JUMP_VY = 610.0
FAST_FALL_VY = -720.0

BASE_SPEED = 280.0
MAX_SPEED = 540.0
SPEED_RAMP_PER_SEC = 6.0

MAX_FRAMES = 6000  # 100 s cap at 60 Hz
VALID_ACTIONS = ("N", "J", "D")


def _r(val: float) -> float:
    return round(float(val), 6)


class TRexRunnerEnv(BaseEnv):
    """Deterministic 60 Hz endless runner with seeded cacti/birds and speed ramp."""

    game_id = "trex_runner"
    tick_rate_hz = TICK_RATE_HZ
    metric_label = "distance"
    higher_is_better = True

    def __init__(self) -> None:
        self.level_id: str = "desert-60hz"
        self.seed: int = 42
        self.frame: int = 0
        self.distance: float = 0.0
        self.speed: float = BASE_SPEED
        self.player_y: float = 0.0
        self.player_vy: float = 0.0
        self.ducking: bool = False
        self.obstacles: list[dict[str, Any]] = []
        self.next_spawn_dist: float = 0.0
        self.spawn_counter: int = 0
        self.obstacles_passed: int = 0
        self.done: bool = False
        self.crashed: bool = False
        self.survived_cap: bool = False
        self.reset(level_id="desert-60hz", seed=42)

    def _spawn_obstacle(self, dist_at: float) -> dict[str, Any]:
        rng = random.Random(self.seed * 7919 + self.spawn_counter * 101 + 13)
        self.spawn_counter += 1
        kind_roll = rng.random()
        if self.distance < 350.0:
            kind_roll *= 0.65  # early game: cacti only

        if kind_roll < 0.25:
            return {"id": self.spawn_counter, "kind": "cactus_sm", "x": _r(dist_at), "w": 18.0, "y": 0.0, "h": 34.0, "passed": False}
        if kind_roll < 0.48:
            return {"id": self.spawn_counter, "kind": "cactus_lg", "x": _r(dist_at), "w": 24.0, "y": 0.0, "h": 48.0, "passed": False}
        if kind_roll < 0.68:
            return {"id": self.spawn_counter, "kind": "cactus_cluster", "x": _r(dist_at), "w": 40.0, "y": 0.0, "h": 40.0, "passed": False}
        if kind_roll < 0.85:
            return {"id": self.spawn_counter, "kind": "bird_low", "x": _r(dist_at), "w": 30.0, "y": 29.0, "h": 20.0, "passed": False}
        return {"id": self.spawn_counter, "kind": "bird_high", "x": _r(dist_at), "w": 30.0, "y": 54.0, "h": 20.0, "passed": False}

    def _next_gap(self) -> float:
        rng = random.Random(self.seed * 3571 + self.spawn_counter * 53 + 29)
        min_gap = max(210.0, 0.56 * self.speed + 55.0)
        max_gap = min_gap + 170.0
        return _r(rng.uniform(min_gap, max_gap))

    def reset(self, level_id: str = "desert-60hz", seed: int = 42) -> dict[str, Any]:
        self.level_id = str(level_id)
        self.seed = int(seed)
        self.frame = 0
        self.distance = 0.0
        self.speed = BASE_SPEED
        self.player_y = 0.0
        self.player_vy = 0.0
        self.ducking = False
        self.obstacles = []
        self.spawn_counter = 0
        self.obstacles_passed = 0
        self.done = False
        self.crashed = False
        self.survived_cap = False

        first_dist = 320.0
        self.obstacles.append(self._spawn_obstacle(first_dist))
        self.next_spawn_dist = _r(first_dist + self._next_gap())
        return self._obs()

    def _obs(self) -> dict[str, Any]:
        player_h = DUCK_H if (self.ducking and self.player_y == 0.0) else STAND_H
        rel_obs = []
        for ob in self.obstacles:
            rel_x = _r(ob["x"] - self.distance)
            if rel_x + ob["w"] >= PLAYER_X - 4.0 and rel_x <= 600.0:
                rel_obs.append({
                    "kind": ob["kind"],
                    "rel_x": rel_x,
                    "w": ob["w"],
                    "y": ob["y"],
                    "h": ob["h"],
                })
        return {
            "frame": self.frame,
            "distance": _r(self.distance),
            "speed": _r(self.speed),
            "player_y": _r(self.player_y),
            "player_vy": _r(self.player_vy),
            "player_h": player_h,
            "ducking": self.ducking,
            "obstacles": rel_obs,
            "obstacles_passed": self.obstacles_passed,
            "done": self.done,
            "crashed": self.crashed,
        }

    def step(self, action: str) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if action not in VALID_ACTIONS:
            raise ValueError(f"Invalid action={action!r}; expected one of {VALID_ACTIONS}")
        if self.done:
            return self._obs(), 0.0, True, self._info()

        prev_dist = self.distance

        # Action handling
        on_ground = self.player_y <= 0.0
        if action == "J" and on_ground:
            self.player_vy = JUMP_VY
            self.ducking = False
        elif action == "D":
            self.ducking = True
            if not on_ground and self.player_vy > FAST_FALL_VY:
                self.player_vy = FAST_FALL_VY
        else:
            self.ducking = False

        # Vertical integration
        if self.player_y > 0.0 or self.player_vy > 0.0:
            self.player_vy = _r(self.player_vy + GRAVITY * DT)
            self.player_y = _r(self.player_y + self.player_vy * DT)
            if self.player_y <= 0.0:
                self.player_y = 0.0
                self.player_vy = 0.0

        # Horizontal progression & speed ramp
        self.speed = _r(min(MAX_SPEED, BASE_SPEED + (self.frame * DT) * SPEED_RAMP_PER_SEC))
        self.distance = _r(self.distance + self.speed * DT)

        # Spawn future obstacles
        while self.next_spawn_dist < self.distance + 800.0:
            self.obstacles.append(self._spawn_obstacle(self.next_spawn_dist))
            self.next_spawn_dist = _r(self.next_spawn_dist + self._next_gap())

        # Collision & passed check
        px0 = PLAYER_X + 2.0
        px1 = PLAYER_X + PLAYER_W - 2.0
        py0 = self.player_y + 2.0
        py1 = self.player_y + (DUCK_H if (self.ducking and self.player_y == 0.0) else STAND_H) - 2.0

        for ob in self.obstacles:
            ox0 = ob["x"] - self.distance + 2.0
            ox1 = ob["x"] - self.distance + ob["w"] - 2.0
            oy0 = ob["y"] + 2.0
            oy1 = ob["y"] + ob["h"] - 2.0
            if not ob["passed"] and (ob["x"] + ob["w"] - self.distance) < PLAYER_X:
                ob["passed"] = True
                self.obstacles_passed += 1
            if px0 < ox1 and px1 > ox0 and py0 < oy1 and py1 > oy0:
                self.crashed = True
                self.done = True
                break

        # Prune far-behind obstacles
        self.obstacles = [ob for ob in self.obstacles if ob["x"] + ob["w"] > self.distance - 50.0]

        self.frame += 1
        if not self.done and self.frame >= MAX_FRAMES:
            self.done = True
            self.survived_cap = True

        reward = _r(self.distance - prev_dist)
        return self._obs(), reward, self.done, self._info()

    def _info(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "distance": _r(self.distance),
            "frames_survived": self.frame,
            "obstacles_passed": self.obstacles_passed,
            "final_speed": _r(self.speed),
            "crashed": self.crashed,
            "survived_cap": self.survived_cap,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "frame": self.frame,
            "distance": _r(self.distance),
            "speed": _r(self.speed),
            "player_y": _r(self.player_y),
            "player_vy": _r(self.player_vy),
            "ducking": self.ducking,
            "obstacles": copy.deepcopy(self.obstacles),
            "next_spawn_dist": _r(self.next_spawn_dist),
            "spawn_counter": self.spawn_counter,
            "obstacles_passed": self.obstacles_passed,
            "done": self.done,
            "crashed": self.crashed,
            "survived_cap": self.survived_cap,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = str(snap["level_id"])
        self.seed = int(snap["seed"])
        self.frame = int(snap["frame"])
        self.distance = _r(snap["distance"])
        self.speed = _r(snap["speed"])
        self.player_y = _r(snap["player_y"])
        self.player_vy = _r(snap["player_vy"])
        self.ducking = bool(snap["ducking"])
        self.obstacles = copy.deepcopy(snap["obstacles"])
        self.next_spawn_dist = _r(snap["next_spawn_dist"])
        self.spawn_counter = int(snap["spawn_counter"])
        self.obstacles_passed = int(snap["obstacles_passed"])
        self.done = bool(snap["done"])
        self.crashed = bool(snap["crashed"])
        self.survived_cap = bool(snap["survived_cap"])

    def score(self) -> float:
        return _r(self.distance)


# ---------------------------------------------------------------------------
# Agents
# ---------------------------------------------------------------------------

def run_periodic_jump_baseline(level_id: str = "desert-60hz", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    env = TRexRunnerEnv()
    env.reset(level_id=level_id, seed=seed)
    actions: list[str] = []
    period = 52
    while not env.done:
        act = "J" if (env.frame % period == 0) else "N"
        actions.append(act)
        env.step(act)
    return actions, {"policy": "periodic_jump", "period_ticks": period}


def _sim_jump_safe(env: TRexRunnerEnv) -> bool:
    """Check via snapshot rollout if jumping now avoids collision for the jump arc."""
    sim = TRexRunnerEnv()
    sim.restore(env.snapshot())
    for t in range(48):
        act = "J" if t == 0 else "N"
        _, _, done, info = sim.step(act)
        if info["crashed"]:
            return False
        if done or (t > 4 and sim.player_y == 0.0):
            return True
    return True


def run_lookahead_timing_agent(level_id: str = "desert-60hz", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    """Obstacle-aware lookahead agent: duck under birds, time jumps over cacti via rollout."""
    env = TRexRunnerEnv()
    obs = env.reset(level_id=level_id, seed=seed)
    actions: list[str] = []

    while not env.done:
        act = "N"
        upcoming = [o for o in obs["obstacles"] if o["rel_x"] + o["w"] >= PLAYER_X]
        if upcoming:
            ob = upcoming[0]
            dist_to_lead = ob["rel_x"] - (PLAYER_X + PLAYER_W)
            kind = ob["kind"]

            if kind in ("bird_low", "bird_high"):
                # Safe to duck straight underneath any bird (bird y >= 29 > DUCK_H=24)
                if env.player_y > 0.0:
                    act = "D"  # fast-fall to duck
                elif dist_to_lead <= 85.0:
                    act = "D"
            else:
                # Cactus: jump when close enough that peak clears it
                if env.player_y == 0.0:
                    jump_trigger = max(46.0, 0.22 * obs["speed"])
                    if dist_to_lead <= jump_trigger and dist_to_lead >= -ob["w"]:
                        if _sim_jump_safe(env):
                            act = "J"
                        else:
                            act = "N"
                else:
                    # Fast-fall once past the cactus trailing edge
                    if ob["rel_x"] + ob["w"] < PLAYER_X - 2.0:
                        act = "D"
        elif env.player_y > 0.0:
            act = "D"

        actions.append(act)
        obs, _, _, _ = env.step(act)

    return actions, {"policy": "lookahead_duck_and_jump_rollout"}


def _get_commit_sha() -> str:
    try:
        res = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True, timeout=5, check=False)
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip()
    except Exception:
        pass
    return "0000000000000000000000000000000000000000"


def replay_once(level_id: str, seed: int, actions: list[str]) -> dict[str, Any]:
    env = TRexRunnerEnv()
    env.reset(level_id=level_id, seed=seed)
    done = False
    steps = 0
    last_info: dict[str, Any] = {}
    for act in actions:
        if done:
            break
        _, _, done, last_info = env.step(act)
        steps += 1
    return {
        "final_score": env.score(),
        "frames_or_moves": steps,
        "determinism_hash": env.state_hash(),
        "done": done,
        "info": last_info,
    }


def verify_snapshot_restore(level_id: str = "desert-60hz", seed: int = 42) -> bool:
    env = TRexRunnerEnv()
    env.reset(level_id=level_id, seed=seed)
    for act in ["N", "N", "J", "N", "N", "D", "N", "J", "N", "N"]:
        env.step(act)
    snap = copy.deepcopy(env.snapshot())
    h0 = env.state_hash()
    for act in ["N", "D", "N", "J", "N", "N"]:
        env.step(act)
    h1 = env.state_hash()
    env.restore(snap)
    assert env.state_hash() == h0
    for act in ["N", "D", "N", "J", "N", "N"]:
        env.step(act)
    assert env.state_hash() == h1
    return True


def main() -> int:
    level_id = "desert-60hz"
    seed = 42
    runs_dir = ROOT / "submissions" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    commit_sha = _get_commit_sha()
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    assert verify_snapshot_restore(level_id=level_id, seed=seed)
    print("[OK] trex_runner snapshot/restore verified")

    suites = [
        ("periodic_jump_baseline", "baseline", run_periodic_jump_baseline, "Fixed-interval periodic jump every 52 ticks."),
        ("lookahead_timing_agent", "solver", run_lookahead_timing_agent, "Obstacle-aware lookahead agent with ducking, fast-fall, and jump-arc rollout."),
    ]
    for agent_id, tier, fn, notes in suites:
        actions, extra = fn(level_id=level_id, seed=seed)
        r1 = replay_once(level_id, seed, actions)
        r2 = replay_once(level_id, seed, actions)
        assert r1["determinism_hash"] == r2["determinism_hash"]
        assert r1["final_score"] == r2["final_score"]
        assert r1["frames_or_moves"] == r2["frames_or_moves"]

        replay = {
            "schema_version": "1.0",
            "game_id": TRexRunnerEnv.game_id,
            "commit_sha": commit_sha,
            "level_id": level_id,
            "rng_seed": seed,
            "tick_rate_hz": TRexRunnerEnv.tick_rate_hz,
            "actions": actions,
            "final_score": r1["final_score"],
            "frames_or_moves": r1["frames_or_moves"],
            "metric_label": TRexRunnerEnv.metric_label,
            "higher_is_better": TRexRunnerEnv.higher_is_better,
            "determinism_hash": r1["determinism_hash"],
            "agent_id": agent_id,
            "agent_tier": tier,
            "verified_at": now_iso,
            "verified_double_run": True,
            "notes": notes,
            "extra": {**r1["info"], **extra},
        }
        out_path = runs_dir / f"trex_runner_{agent_id}_seed{seed}.json"
        out_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
        print(f"[VERIFIED] {agent_id}: dist={r1['final_score']} frames={r1['frames_or_moves']} obs={r1['info']['obstacles_passed']} cap={r1['info']['survived_cap']} hash={r1['determinism_hash']} -> {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
