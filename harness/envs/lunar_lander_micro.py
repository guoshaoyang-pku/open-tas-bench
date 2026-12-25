#!/usr/bin/env python3
"""Self-contained deterministic 60 Hz Lunar Lander Micro environment.

Features:
- 2D gravity, main/lateral thrust, finite fuel, and flat landing pad at x=0, y=0.
- Safe landing requires |x| <= PAD_HALF_W, |vx| <= MAX_SAFE_VX, |vy| <= MAX_SAFE_VY.
- Deterministic reset(level_id, seed), step(action) ('N'/'M'/'L'/'R'/'ML'/'MR'),
  snapshot(), restore(), score(), and state_hash().
- Baseline (hover_baseline) and solver (pd_fuel_opt_agent).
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

GRAVITY = -36.0       # px/s^2
MAIN_ACCEL = 85.0     # px/s^2 upward
SIDE_ACCEL = 42.0     # px/s^2 lateral
MAIN_FUEL_COST = 1.0
SIDE_FUEL_COST = 0.45

INITIAL_FUEL = 320.0
PAD_HALF_W = 28.0
MAX_SAFE_VX = 18.0
MAX_SAFE_VY = 28.0
MAX_FRAMES = 3600

VALID_ACTIONS = ("N", "M", "L", "R", "ML", "MR")


def _r(val: float) -> float:
    return round(float(val), 6)


class LunarLanderMicroEnv(BaseEnv):
    """Deterministic 60 Hz 2D lunar lander with fuel & safe-touchdown scoring."""

    game_id = "lunar_lander_micro"
    tick_rate_hz = TICK_RATE_HZ
    metric_label = "landing_fuel_score"
    higher_is_better = True

    def __init__(self) -> None:
        self.level_id: str = "mare-tranquillitatis"
        self.seed: int = 42
        self.frame: int = 0
        self.x: float = 0.0
        self.y: float = 260.0
        self.vx: float = 0.0
        self.vy: float = 0.0
        self.fuel: float = INITIAL_FUEL
        self.done: bool = False
        self.landed_safe: bool = False
        self.crashed: bool = False
        self.out_of_bounds: bool = False
        self.touchdown_x: float | None = None
        self.touchdown_vx: float | None = None
        self.touchdown_vy: float | None = None
        self.reset(level_id="mare-tranquillitatis", seed=42)

    def reset(self, level_id: str = "mare-tranquillitatis", seed: int = 42) -> dict[str, Any]:
        self.level_id = str(level_id)
        self.seed = int(seed)
        rng = random.Random(self.seed * 6151 + 101)
        side = -1.0 if rng.random() < 0.5 else 1.0
        self.frame = 0
        self.x = _r(side * rng.uniform(55.0, 90.0))
        self.y = 260.0
        self.vx = _r(-side * rng.uniform(4.0, 10.0))
        self.vy = _r(-rng.uniform(8.0, 14.0))
        self.fuel = INITIAL_FUEL
        self.done = False
        self.landed_safe = False
        self.crashed = False
        self.out_of_bounds = False
        self.touchdown_x = None
        self.touchdown_vx = None
        self.touchdown_vy = None
        return self._obs()

    def _obs(self) -> dict[str, Any]:
        return {
            "frame": self.frame,
            "x": _r(self.x),
            "y": _r(self.y),
            "vx": _r(self.vx),
            "vy": _r(self.vy),
            "fuel": _r(self.fuel),
            "pad_half_w": PAD_HALF_W,
            "done": self.done,
            "landed_safe": self.landed_safe,
            "crashed": self.crashed,
        }

    def step(self, action: str) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if action not in VALID_ACTIONS:
            raise ValueError(f"Invalid action={action!r}; expected one of {VALID_ACTIONS}")
        if self.done:
            return self._obs(), 0.0, True, self._info()

        prev_score = self.score()

        ax = 0.0
        ay = GRAVITY

        use_main = "M" in action
        use_left = "L" in action
        use_right = "R" in action

        if use_main and self.fuel >= MAIN_FUEL_COST:
            ay += MAIN_ACCEL
            self.fuel = _r(self.fuel - MAIN_FUEL_COST)
        if use_left and self.fuel >= SIDE_FUEL_COST:
            ax -= SIDE_ACCEL
            self.fuel = _r(self.fuel - SIDE_FUEL_COST)
        if use_right and self.fuel >= SIDE_FUEL_COST:
            ax += SIDE_ACCEL
            self.fuel = _r(self.fuel - SIDE_FUEL_COST)

        self.vx = _r(self.vx + ax * DT)
        self.vy = _r(self.vy + ay * DT)
        self.x = _r(self.x + self.vx * DT)
        self.y = _r(self.y + self.vy * DT)
        self.frame += 1

        if abs(self.x) > 320.0 or self.y > 420.0:
            self.out_of_bounds = True
            self.crashed = True
            self.done = True
        elif self.y <= 0.0:
            self.y = 0.0
            self.touchdown_x = _r(self.x)
            self.touchdown_vx = _r(self.vx)
            self.touchdown_vy = _r(self.vy)
            if (
                abs(self.x) <= PAD_HALF_W
                and abs(self.vx) <= MAX_SAFE_VX
                and abs(self.vy) <= MAX_SAFE_VY
            ):
                self.landed_safe = True
            else:
                self.crashed = True
            self.done = True
        elif self.frame >= MAX_FRAMES:
            self.crashed = True
            self.done = True

        return self._obs(), _r(self.score() - prev_score), self.done, self._info()

    def _info(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "landed_safe": self.landed_safe,
            "crashed": self.crashed,
            "out_of_bounds": self.out_of_bounds,
            "fuel_remaining": _r(self.fuel),
            "fuel_used": _r(INITIAL_FUEL - self.fuel),
            "frames": self.frame,
            "touchdown_x": self.touchdown_x,
            "touchdown_vx": self.touchdown_vx,
            "touchdown_vy": self.touchdown_vy,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "frame": self.frame,
            "x": _r(self.x),
            "y": _r(self.y),
            "vx": _r(self.vx),
            "vy": _r(self.vy),
            "fuel": _r(self.fuel),
            "done": self.done,
            "landed_safe": self.landed_safe,
            "crashed": self.crashed,
            "out_of_bounds": self.out_of_bounds,
            "touchdown_x": self.touchdown_x,
            "touchdown_vx": self.touchdown_vx,
            "touchdown_vy": self.touchdown_vy,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = str(snap["level_id"])
        self.seed = int(snap["seed"])
        self.frame = int(snap["frame"])
        self.x = _r(snap["x"])
        self.y = _r(snap["y"])
        self.vx = _r(snap["vx"])
        self.vy = _r(snap["vy"])
        self.fuel = _r(snap["fuel"])
        self.done = bool(snap["done"])
        self.landed_safe = bool(snap["landed_safe"])
        self.crashed = bool(snap["crashed"])
        self.out_of_bounds = bool(snap["out_of_bounds"])
        self.touchdown_x = snap["touchdown_x"]
        self.touchdown_vx = snap["touchdown_vx"]
        self.touchdown_vy = snap["touchdown_vy"]

    def score(self) -> float:
        if self.landed_safe:
            return _r(1000.0 + self.fuel)
        return _r(max(0.0, self.fuel * 0.25))


# ---------------------------------------------------------------------------
# Agents
# ---------------------------------------------------------------------------

def run_hover_baseline(level_id: str = "mare-tranquillitatis", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    """Naive vertical hover baseline: fires main engine when descending fast, ignores x."""
    env = LunarLanderMicroEnv()
    obs = env.reset(level_id=level_id, seed=seed)
    actions: list[str] = []
    while not env.done:
        act = "M" if obs["vy"] < -20.0 else "N"
        actions.append(act)
        obs, _, _, _ = env.step(act)
    return actions, {"policy": "vertical_hover_no_lateral"}


def run_pd_fuel_opt_agent(level_id: str = "mare-tranquillitatis", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    """PD lateral controller + suicide-burn vertical deceleration for max remaining fuel."""
    env = LunarLanderMicroEnv()
    obs = env.reset(level_id=level_id, seed=seed)
    actions: list[str] = []

    net_up_accel = MAIN_ACCEL + GRAVITY  # +49.0 px/s^2
    target_vy_touch = -22.0  # safely inside MAX_SAFE_VY = 28.0

    while not env.done:
        x, y, vx, vy = obs["x"], obs["y"], obs["vx"], obs["vy"]

        # Estimate horizontal PD command to center over pad with small velocity
        lat_cmd = -0.35 * x - 1.15 * vx
        side_act = ""
        if lat_cmd > 3.5 and (abs(x) > 8.0 or abs(vx) > 6.0):
            side_act = "R"
        elif lat_cmd < -3.5 and (abs(x) > 8.0 or abs(vx) > 6.0):
            side_act = "L"

        # Suicide-burn stopping distance to reach target_vy_touch
        if vy < target_vy_touch:
            stop_dist = (vy * vy - target_vy_touch * target_vy_touch) / (2.0 * net_up_accel)
        else:
            stop_dist = 0.0

        # Small safety buffer (5 px)
        burn_main = (y <= stop_dist + 6.0 and vy < target_vy_touch) or (y < 20.0 and vy < -21.0)

        if burn_main and side_act:
            act = "M" + side_act
        elif burn_main:
            act = "M"
        elif side_act:
            act = side_act
        else:
            act = "N"

        actions.append(act)
        obs, _, _, _ = env.step(act)

    return actions, {"policy": "pd_lateral_suicide_burn"}


def _get_commit_sha() -> str:
    try:
        res = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True, timeout=5, check=False)
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip()
    except Exception:
        pass
    return "0000000000000000000000000000000000000000"


def replay_once(level_id: str, seed: int, actions: list[str]) -> dict[str, Any]:
    env = LunarLanderMicroEnv()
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


def verify_snapshot_restore(level_id: str = "mare-tranquillitatis", seed: int = 42) -> bool:
    env = LunarLanderMicroEnv()
    env.reset(level_id=level_id, seed=seed)
    for act in ["N", "N", "L", "M", "MR", "N"]:
        env.step(act)
    snap = copy.deepcopy(env.snapshot())
    h0 = env.state_hash()
    for act in ["M", "ML", "N", "R"]:
        env.step(act)
    h1 = env.state_hash()
    env.restore(snap)
    assert env.state_hash() == h0
    for act in ["M", "ML", "N", "R"]:
        env.step(act)
    assert env.state_hash() == h1
    return True


def main() -> int:
    level_id = "mare-tranquillitatis"
    seed = 42
    runs_dir = ROOT / "submissions" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    commit_sha = _get_commit_sha()
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    assert verify_snapshot_restore(level_id=level_id, seed=seed)
    print("[OK] lunar_lander_micro snapshot/restore verified")

    suites = [
        ("hover_baseline", "baseline", run_hover_baseline, "Naive vertical hover thrust controller ignoring horizontal pad offset."),
        ("pd_fuel_opt_agent", "solver", run_pd_fuel_opt_agent, "Lateral PD controller + late suicide-burn deceleration for max remaining fuel."),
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
            "game_id": LunarLanderMicroEnv.game_id,
            "commit_sha": commit_sha,
            "level_id": level_id,
            "rng_seed": seed,
            "tick_rate_hz": LunarLanderMicroEnv.tick_rate_hz,
            "actions": actions,
            "final_score": r1["final_score"],
            "frames_or_moves": r1["frames_or_moves"],
            "metric_label": LunarLanderMicroEnv.metric_label,
            "higher_is_better": LunarLanderMicroEnv.higher_is_better,
            "determinism_hash": r1["determinism_hash"],
            "agent_id": agent_id,
            "agent_tier": tier,
            "verified_at": now_iso,
            "verified_double_run": True,
            "notes": notes,
            "extra": {**r1["info"], **extra},
        }
        out_path = runs_dir / f"lunar_lander_micro_{agent_id}_seed{seed}.json"
        out_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
        info = r1["info"]
        print(f"[VERIFIED] {agent_id}: safe={info['landed_safe']} fuel_rem={info['fuel_remaining']} frames={r1['frames_or_moves']} td=({info['touchdown_x']},{info['touchdown_vx']},{info['touchdown_vy']}) score={r1['final_score']} hash={r1['determinism_hash']} -> {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
