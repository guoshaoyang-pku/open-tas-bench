#!/usr/bin/env python3
"""Self-contained deterministic 60 Hz Tower Stack (pendulum overhang-trim) environment.

Features:
- Swinging pendulum block with height-dependent angular velocity.
- Overhang trimming on non-perfect drops; snap bonus within PERFECT_TOL.
- Deterministic reset(level_id, seed), step(action) ('N'/'D'), snapshot(),
  restore(), score(), and state_hash().
- Baseline (naive_center_baseline) and solver (phase_lock_agent).
"""
from __future__ import annotations

import copy
import datetime as dt
import hashlib
import json
import math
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

BASE_WIDTH = 120.0
SWING_AMP = 140.0
BASE_OMEGA = 2.0  # rad/s
OMEGA_RAMP = 0.08  # rad/s per block
PERFECT_TOL = 2.0  # px snap tolerance
TARGET_HEIGHT = 40
MAX_FRAMES = 6000
VALID_ACTIONS = ("N", "D")


def _r(val: float) -> float:
    return round(float(val), 6)


class TowerStackEnv(BaseEnv):
    """Deterministic 60 Hz pendulum block-stacking environment."""

    game_id = "tower_stack"
    tick_rate_hz = TICK_RATE_HZ
    metric_label = "height_and_perfects_score"
    higher_is_better = True

    def __init__(self) -> None:
        self.level_id: str = "pendulum-60hz"
        self.seed: int = 42
        self.frame: int = 0
        self.top_x: float = 0.0
        self.top_w: float = BASE_WIDTH
        self.height: int = 0
        self.block_x: float = 0.0
        self.block_phase: float = 0.0
        self.block_omega: float = BASE_OMEGA
        self.consecutive_perfects: int = 0
        self.max_consecutive_perfects: int = 0
        self.perfects_total: int = 0
        self.done: bool = False
        self.missed: bool = False
        self.reached_target: bool = False
        self.reset(level_id="pendulum-60hz", seed=42)

    def _spawn_block(self) -> None:
        rng = random.Random(self.seed * 4099 + self.height * 71 + 19)
        self.block_omega = _r(BASE_OMEGA + self.height * OMEGA_RAMP)
        side = -1.0 if (self.height % 2 == 0) else 1.0
        self.block_phase = _r(side * rng.uniform(1.1, 1.55))
        self.block_x = _r(SWING_AMP * math.sin(self.block_phase))

    def reset(self, level_id: str = "pendulum-60hz", seed: int = 42) -> dict[str, Any]:
        self.level_id = str(level_id)
        self.seed = int(seed)
        self.frame = 0
        self.top_x = 0.0
        self.top_w = BASE_WIDTH
        self.height = 0
        self.consecutive_perfects = 0
        self.max_consecutive_perfects = 0
        self.perfects_total = 0
        self.done = False
        self.missed = False
        self.reached_target = False
        self._spawn_block()
        return self._obs()

    def _obs(self) -> dict[str, Any]:
        return {
            "frame": self.frame,
            "height": self.height,
            "top_x": _r(self.top_x),
            "top_w": _r(self.top_w),
            "block_x": _r(self.block_x),
            "block_phase": _r(self.block_phase),
            "block_omega": _r(self.block_omega),
            "consecutive_perfects": self.consecutive_perfects,
            "max_consecutive_perfects": self.max_consecutive_perfects,
            "perfects_total": self.perfects_total,
            "done": self.done,
            "missed": self.missed,
        }

    def step(self, action: str) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if action not in VALID_ACTIONS:
            raise ValueError(f"Invalid action={action!r}; expected one of {VALID_ACTIONS}")
        if self.done:
            return self._obs(), 0.0, True, self._info()

        prev_score = self.score()

        if action == "D":
            err = abs(self.block_x - self.top_x)
            if err <= PERFECT_TOL:
                # Perfect snap: no width loss
                self.height += 1
                self.consecutive_perfects += 1
                self.perfects_total += 1
                if self.consecutive_perfects > self.max_consecutive_perfects:
                    self.max_consecutive_perfects = self.consecutive_perfects
            else:
                left = max(self.top_x - self.top_w / 2.0, self.block_x - self.top_w / 2.0)
                right = min(self.top_x + self.top_w / 2.0, self.block_x + self.top_w / 2.0)
                overlap = right - left
                if overlap <= 0.0:
                    self.missed = True
                    self.done = True
                else:
                    self.top_w = _r(overlap)
                    self.top_x = _r((left + right) / 2.0)
                    self.height += 1
                    self.consecutive_perfects = 0

            if not self.done:
                if self.height >= TARGET_HEIGHT:
                    self.reached_target = True
                    self.done = True
                else:
                    self._spawn_block()
        else:
            # Pendulum swing
            self.block_phase = _r(self.block_phase + self.block_omega * DT)
            self.block_x = _r(SWING_AMP * math.sin(self.block_phase))

        self.frame += 1
        if not self.done and self.frame >= MAX_FRAMES:
            self.done = True

        return self._obs(), _r(self.score() - prev_score), self.done, self._info()

    def _info(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "height": self.height,
            "target_height": TARGET_HEIGHT,
            "max_consecutive_perfects": self.max_consecutive_perfects,
            "perfects_total": self.perfects_total,
            "final_width": _r(self.top_w),
            "frames": self.frame,
            "missed": self.missed,
            "reached_target": self.reached_target,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "frame": self.frame,
            "top_x": _r(self.top_x),
            "top_w": _r(self.top_w),
            "height": self.height,
            "block_x": _r(self.block_x),
            "block_phase": _r(self.block_phase),
            "block_omega": _r(self.block_omega),
            "consecutive_perfects": self.consecutive_perfects,
            "max_consecutive_perfects": self.max_consecutive_perfects,
            "perfects_total": self.perfects_total,
            "done": self.done,
            "missed": self.missed,
            "reached_target": self.reached_target,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = str(snap["level_id"])
        self.seed = int(snap["seed"])
        self.frame = int(snap["frame"])
        self.top_x = _r(snap["top_x"])
        self.top_w = _r(snap["top_w"])
        self.height = int(snap["height"])
        self.block_x = _r(snap["block_x"])
        self.block_phase = _r(snap["block_phase"])
        self.block_omega = _r(snap["block_omega"])
        self.consecutive_perfects = int(snap["consecutive_perfects"])
        self.max_consecutive_perfects = int(snap["max_consecutive_perfects"])
        self.perfects_total = int(snap["perfects_total"])
        self.done = bool(snap["done"])
        self.missed = bool(snap["missed"])
        self.reached_target = bool(snap["reached_target"])

    def score(self) -> float:
        return _r(self.height * 100.0 + self.max_consecutive_perfects * 10.0)


def run_naive_center_baseline(level_id: str = "pendulum-60hz", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    """Fixed-cadence baseline dropping every 42 ticks without phase tracking."""
    env = TowerStackEnv()
    env.reset(level_id=level_id, seed=seed)
    actions: list[str] = []
    period = 42
    ticks_since_drop = 0
    while not env.done:
        ticks_since_drop += 1
        if ticks_since_drop >= period:
            act = "D"
            ticks_since_drop = 0
        else:
            act = "N"
        actions.append(act)
        env.step(act)
    return actions, {"policy": "fixed_period_drop", "period_ticks": period}


def run_phase_lock_agent(level_id: str = "pendulum-60hz", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    """Phase-locked release agent: drops at the tick minimizing |block_x - top_x|."""
    env = TowerStackEnv()
    obs = env.reset(level_id=level_id, seed=seed)
    actions: list[str] = []
    while not env.done:
        cur_err = abs(obs["block_x"] - obs["top_x"])
        next_phase = obs["block_phase"] + obs["block_omega"] * DT
        next_x = SWING_AMP * math.sin(next_phase)
        next_err = abs(next_x - obs["top_x"])
        if cur_err <= PERFECT_TOL and cur_err <= next_err:
            act = "D"
        else:
            act = "N"
        actions.append(act)
        obs, _, _, _ = env.step(act)
    return actions, {"policy": "phase_lock_zero_crossing", "perfect_tol_px": PERFECT_TOL}


def _get_commit_sha() -> str:
    try:
        res = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True, timeout=5, check=False)
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip()
    except Exception:
        pass
    return "0000000000000000000000000000000000000000"


def replay_once(level_id: str, seed: int, actions: list[str]) -> dict[str, Any]:
    env = TowerStackEnv()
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


def verify_snapshot_restore(level_id: str = "pendulum-60hz", seed: int = 42) -> bool:
    env = TowerStackEnv()
    env.reset(level_id=level_id, seed=seed)
    for act in ["N"] * 10 + ["D"] + ["N"] * 5:
        env.step(act)
    snap = copy.deepcopy(env.snapshot())
    h0 = env.state_hash()
    for act in ["N", "N", "D", "N", "N"]:
        env.step(act)
    h1 = env.state_hash()
    env.restore(snap)
    assert env.state_hash() == h0
    for act in ["N", "N", "D", "N", "N"]:
        env.step(act)
    assert env.state_hash() == h1
    return True


def main() -> int:
    level_id = "pendulum-60hz"
    seed = 42
    runs_dir = ROOT / "submissions" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    commit_sha = _get_commit_sha()
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    assert verify_snapshot_restore(level_id=level_id, seed=seed)
    print("[OK] tower_stack snapshot/restore verified")

    suites = [
        ("naive_center_baseline", "baseline", run_naive_center_baseline, "Fixed-period drop every 42 ticks without phase tracking."),
        ("phase_lock_agent", "solver", run_phase_lock_agent, "Phase-locked release targeting minimum overhang zero-crossing."),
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
            "game_id": TowerStackEnv.game_id,
            "commit_sha": commit_sha,
            "level_id": level_id,
            "rng_seed": seed,
            "tick_rate_hz": TowerStackEnv.tick_rate_hz,
            "actions": actions,
            "final_score": r1["final_score"],
            "frames_or_moves": r1["frames_or_moves"],
            "metric_label": TowerStackEnv.metric_label,
            "higher_is_better": TowerStackEnv.higher_is_better,
            "determinism_hash": r1["determinism_hash"],
            "agent_id": agent_id,
            "agent_tier": tier,
            "verified_at": now_iso,
            "verified_double_run": True,
            "notes": notes,
            "extra": {**r1["info"], **extra},
        }
        out_path = runs_dir / f"tower_stack_{agent_id}_seed{seed}.json"
        out_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
        info = r1["info"]
        print(f"[VERIFIED] {agent_id}: height={info['height']}/{TARGET_HEIGHT} max_perf={info['max_consecutive_perfects']} frames={r1['frames_or_moves']} w={info['final_width']} score={r1['final_score']} hash={r1['determinism_hash']} -> {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
