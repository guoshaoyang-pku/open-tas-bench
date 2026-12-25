#!/usr/bin/env python3
"""Self-contained deterministic 2D MiniGolf (3 holes, 60 Hz physics) environment.

Features:
- 3 handcrafted courses with outer walls, interior obstacle walls, and round bumpers.
- Exact 60 Hz fixed-tick ball motion with friction, wall/bumper reflections, and cup capture.
- Deterministic reset(level_id, seed), step(action) ('angle_deg:power'), snapshot(),
  restore(), score() (total strokes, lower is better), and state_hash().
- Baseline (straight_baseline) and solver (bankshot_search_agent).
"""
from __future__ import annotations

import copy
import datetime as dt
import hashlib
import json
import math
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
        higher_is_better: bool = False

        def state_hash(self) -> str:
            payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
            return "sha256:" + hashlib.sha256(payload).hexdigest()


TICK_RATE_HZ = 60.0
DT = 1.0 / TICK_RATE_HZ

ARENA_W = 480.0
ARENA_H = 300.0
BALL_R = 6.0
CUP_R = 13.0
CUP_MAX_SPEED = 175.0
FRICTION_PER_TICK = 0.985
STOP_SPEED = 4.0
WALL_RESTITUTION = 0.85
BUMPER_RESTITUTION = 0.90
MAX_POWER = 520.0
MAX_TICKS_PER_STROKE = 420
MAX_STROKES_PER_HOLE = 8


def _r(val: float) -> float:
    return round(float(val), 6)


# Three deterministic holes requiring bank shots / bumper navigation
HOLES: list[dict[str, Any]] = [
    {
        "name": "hole_1_wall_bank",
        "par": 2,
        "tee": (55.0, 150.0),
        "cup": (420.0, 150.0),
        # Center vertical divider blocks direct straight shot
        "walls": [(225.0, 75.0, 245.0, 225.0)],
        "bumpers": [],
    },
    {
        "name": "hole_2_bumper_corridor",
        "par": 2,
        "tee": (55.0, 240.0),
        "cup": (420.0, 60.0),
        "walls": [(170.0, 120.0, 190.0, 300.0), (290.0, 0.0, 310.0, 175.0)],
        "bumpers": [(240.0, 150.0, 18.0)],
    },
    {
        "name": "hole_3_dogleg_island",
        "par": 3,
        "tee": (55.0, 55.0),
        "cup": (425.0, 245.0),
        "walls": [(135.0, 0.0, 155.0, 200.0), (320.0, 100.0, 340.0, 300.0)],
        "bumpers": [(238.0, 110.0, 16.0), (238.0, 210.0, 16.0)],
    },
]


class MiniGolf2DEnv(BaseEnv):
    """Deterministic 3-hole 2D minigolf with 60 Hz impulse & reflection physics."""

    game_id = "minigolf_2d"
    tick_rate_hz = TICK_RATE_HZ
    metric_label = "total_strokes"
    higher_is_better = False

    def __init__(self) -> None:
        self.level_id: str = "tour-3holes"
        self.seed: int = 42
        self.hole_idx: int = 0
        self.ball_x: float = 0.0
        self.ball_y: float = 0.0
        self.strokes_this_hole: int = 0
        self.total_strokes: int = 0
        self.hole_strokes: list[int] = []
        self.hole_in_ones: int = 0
        self.holes_cleared: int = 0
        self.total_ticks: int = 0
        self.done: bool = False
        self.reset(level_id="tour-3holes", seed=42)

    def _cur_hole(self) -> dict[str, Any]:
        return HOLES[self.hole_idx]

    def reset(self, level_id: str = "tour-3holes", seed: int = 42) -> dict[str, Any]:
        self.level_id = str(level_id)
        self.seed = int(seed)
        self.hole_idx = 0
        self.strokes_this_hole = 0
        self.total_strokes = 0
        self.hole_strokes = []
        self.hole_in_ones = 0
        self.holes_cleared = 0
        self.total_ticks = 0
        self.done = False
        tx, ty = self._cur_hole()["tee"]
        self.ball_x, self.ball_y = _r(tx), _r(ty)
        return self._obs()

    def _obs(self) -> dict[str, Any]:
        hole = self._cur_hole() if self.hole_idx < len(HOLES) else HOLES[-1]
        return {
            "hole_idx": self.hole_idx,
            "hole_name": hole["name"],
            "ball_x": _r(self.ball_x),
            "ball_y": _r(self.ball_y),
            "cup": list(hole["cup"]),
            "strokes_this_hole": self.strokes_this_hole,
            "total_strokes": self.total_strokes,
            "holes_cleared": self.holes_cleared,
            "hole_in_ones": self.hole_in_ones,
            "done": self.done,
        }

    def _parse_action(self, action: Any) -> tuple[float, float]:
        if isinstance(action, str):
            parts = action.split(":")
            if len(parts) != 2:
                raise ValueError(f"Invalid action string={action!r}; expected 'angle_deg:power'")
            ang, pwr = float(parts[0]), float(parts[1])
        elif isinstance(action, (list, tuple)) and len(action) == 2:
            ang, pwr = float(action[0]), float(action[1])
        else:
            raise ValueError(f"Invalid action={action!r}")
        pwr = max(20.0, min(MAX_POWER, pwr))
        return ang, pwr

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self._obs(), 0.0, True, self._info()

        ang_deg, power = self._parse_action(action)
        rad = math.radians(ang_deg)
        vx = _r(power * math.cos(rad))
        vy = _r(power * math.sin(rad))

        hole = self._cur_hole()
        cx, cy = hole["cup"]
        walls = hole["walls"]
        bumpers = hole["bumpers"]

        self.strokes_this_hole += 1
        self.total_strokes += 1
        sunk = False

        for _ in range(MAX_TICKS_PER_STROKE):
            self.total_ticks += 1
            prev_x, prev_y = self.ball_x, self.ball_y
            self.ball_x = _r(self.ball_x + vx * DT)
            self.ball_y = _r(self.ball_y + vy * DT)

            # Outer boundary reflections
            if self.ball_x - BALL_R < 0.0:
                self.ball_x = _r(BALL_R)
                vx = _r(abs(vx) * WALL_RESTITUTION)
            elif self.ball_x + BALL_R > ARENA_W:
                self.ball_x = _r(ARENA_W - BALL_R)
                vx = _r(-abs(vx) * WALL_RESTITUTION)

            if self.ball_y - BALL_R < 0.0:
                self.ball_y = _r(BALL_R)
                vy = _r(abs(vy) * WALL_RESTITUTION)
            elif self.ball_y + BALL_R > ARENA_H:
                self.ball_y = _r(ARENA_H - BALL_R)
                vy = _r(-abs(vy) * WALL_RESTITUTION)

            # Interior AABB walls
            for x0, y0, x1, y1 in walls:
                clx = max(x0, min(self.ball_x, x1))
                cly = max(y0, min(self.ball_y, y1))
                dx = self.ball_x - clx
                dy = self.ball_y - cly
                if dx * dx + dy * dy < BALL_R * BALL_R:
                    if prev_y + BALL_R <= y0:
                        self.ball_y = _r(y0 - BALL_R)
                        vy = _r(-abs(vy) * WALL_RESTITUTION)
                    elif prev_y - BALL_R >= y1:
                        self.ball_y = _r(y1 + BALL_R)
                        vy = _r(abs(vy) * WALL_RESTITUTION)
                    elif prev_x + BALL_R <= x0:
                        self.ball_x = _r(x0 - BALL_R)
                        vx = _r(-abs(vx) * WALL_RESTITUTION)
                    elif prev_x - BALL_R >= x1:
                        self.ball_x = _r(x1 + BALL_R)
                        vx = _r(abs(vx) * WALL_RESTITUTION)
                    else:
                        vx = _r(-vx * WALL_RESTITUTION)
                        vy = _r(-vy * WALL_RESTITUTION)

            # Circular bumpers
            for bx, by, br in bumpers:
                dx = self.ball_x - bx
                dy = self.ball_y - by
                dist = math.hypot(dx, dy)
                min_d = br + BALL_R
                if dist < min_d and dist > 1e-6:
                    nx, ny = dx / dist, dy / dist
                    self.ball_x = _r(bx + nx * min_d)
                    self.ball_y = _r(by + ny * min_d)
                    vn = vx * nx + vy * ny
                    if vn < 0.0:
                        vx = _r((vx - 2.0 * vn * nx) * BUMPER_RESTITUTION)
                        vy = _r((vy - 2.0 * vn * ny) * BUMPER_RESTITUTION)

            # Cup check
            speed = math.hypot(vx, vy)
            if math.hypot(self.ball_x - cx, self.ball_y - cy) <= CUP_R and speed <= CUP_MAX_SPEED:
                self.ball_x, self.ball_y = _r(cx), _r(cy)
                sunk = True
                break

            # Friction decay
            vx = _r(vx * FRICTION_PER_TICK)
            vy = _r(vy * FRICTION_PER_TICK)
            if math.hypot(vx, vy) < STOP_SPEED:
                break

        if sunk or self.strokes_this_hole >= MAX_STROKES_PER_HOLE:
            self.hole_strokes.append(self.strokes_this_hole)
            if sunk:
                self.holes_cleared += 1
                if self.strokes_this_hole == 1:
                    self.hole_in_ones += 1
            self.hole_idx += 1
            self.strokes_this_hole = 0
            if self.hole_idx >= len(HOLES):
                self.done = True
            else:
                tx, ty = self._cur_hole()["tee"]
                self.ball_x, self.ball_y = _r(tx), _r(ty)

        reward = 10.0 if sunk else -1.0
        return self._obs(), reward, self.done, self._info()

    def _info(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "total_strokes": self.total_strokes,
            "hole_strokes": list(self.hole_strokes),
            "holes_cleared": self.holes_cleared,
            "total_holes": len(HOLES),
            "hole_in_ones": self.hole_in_ones,
            "total_ticks": self.total_ticks,
            "done": self.done,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "hole_idx": self.hole_idx,
            "ball_x": _r(self.ball_x),
            "ball_y": _r(self.ball_y),
            "strokes_this_hole": self.strokes_this_hole,
            "total_strokes": self.total_strokes,
            "hole_strokes": list(self.hole_strokes),
            "hole_in_ones": self.hole_in_ones,
            "holes_cleared": self.holes_cleared,
            "total_ticks": self.total_ticks,
            "done": self.done,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = str(snap["level_id"])
        self.seed = int(snap["seed"])
        self.hole_idx = int(snap["hole_idx"])
        self.ball_x = _r(snap["ball_x"])
        self.ball_y = _r(snap["ball_y"])
        self.strokes_this_hole = int(snap["strokes_this_hole"])
        self.total_strokes = int(snap["total_strokes"])
        self.hole_strokes = list(snap["hole_strokes"])
        self.hole_in_ones = int(snap["hole_in_ones"])
        self.holes_cleared = int(snap["holes_cleared"])
        self.total_ticks = int(snap["total_ticks"])
        self.done = bool(snap["done"])

    def score(self) -> float:
        return float(self.total_strokes)


# ---------------------------------------------------------------------------
# Agents
# ---------------------------------------------------------------------------

def run_straight_baseline(level_id: str = "tour-3holes", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    """Naive baseline: aims straight at the cup on every stroke."""
    env = MiniGolf2DEnv()
    obs = env.reset(level_id=level_id, seed=seed)
    actions: list[str] = []
    while not env.done:
        cx, cy = obs["cup"]
        dx = cx - obs["ball_x"]
        dy = cy - obs["ball_y"]
        ang = _r(math.degrees(math.atan2(dy, dx)))
        dist = math.hypot(dx, dy)
        pwr = _r(max(60.0, min(MAX_POWER, dist * 1.15)))
        act = f"{ang}:{pwr}"
        actions.append(act)
        obs, _, _, _ = env.step(act)
    return actions, {"policy": "straight_aim_cup"}


def _search_best_shot(env: MiniGolf2DEnv) -> str:
    """Grid search over angle & power using exact snapshot/restore rollouts."""
    base_snap = env.snapshot()
    start_hole = env.hole_idx
    hole = HOLES[start_hole]
    cx, cy = hole["cup"]

    sim = MiniGolf2DEnv()
    best_dist = 1e18
    best_act = "0.0:200.0"

    # Coarse 360-degree bankshot search
    powers = [220.0, 290.0, 360.0, 430.0, 500.0]
    for ang in range(-180, 180, 6):
        for pwr in powers:
            act = f"{float(ang)}:{pwr}"
            sim.restore(base_snap)
            sim.step(act)
            if sim.hole_idx > start_hole:
                # Found a direct or bank-shot sink!
                return act
            d = math.hypot(sim.ball_x - cx, sim.ball_y - cy)
            if d < best_dist:
                best_dist = d
                best_act = act

    # Fine refinement around best angle/power
    ba, bp = [float(x) for x in best_act.split(":")]
    for da in (-4.0, -2.0, -1.0, 0.0, 1.0, 2.0, 4.0):
        for dp in (-40.0, -20.0, 0.0, 20.0, 40.0):
            ang = ba + da
            pwr = max(40.0, min(MAX_POWER, bp + dp))
            act = f"{_r(ang)}:{_r(pwr)}"
            sim.restore(base_snap)
            sim.step(act)
            if sim.hole_idx > start_hole:
                return act
            d = math.hypot(sim.ball_x - cx, sim.ball_y - cy)
            if d < best_dist:
                best_dist = d
                best_act = act
    return best_act


def run_bankshot_search_agent(level_id: str = "tour-3holes", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    env = MiniGolf2DEnv()
    env.reset(level_id=level_id, seed=seed)
    actions: list[str] = []
    while not env.done:
        act = _search_best_shot(env)
        actions.append(act)
        env.step(act)
    return actions, {"policy": "bankshot_coarse_to_fine_search"}


def _get_commit_sha() -> str:
    try:
        res = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True, timeout=5, check=False)
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip()
    except Exception:
        pass
    return "0000000000000000000000000000000000000000"


def replay_once(level_id: str, seed: int, actions: list[str]) -> dict[str, Any]:
    env = MiniGolf2DEnv()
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


def verify_snapshot_restore(level_id: str = "tour-3holes", seed: int = 42) -> bool:
    env = MiniGolf2DEnv()
    env.reset(level_id=level_id, seed=seed)
    env.step("25.0:300.0")
    snap = copy.deepcopy(env.snapshot())
    h0 = env.state_hash()
    env.step("-15.0:250.0")
    h1 = env.state_hash()
    env.restore(snap)
    assert env.state_hash() == h0
    env.step("-15.0:250.0")
    assert env.state_hash() == h1
    return True


def main() -> int:
    level_id = "tour-3holes"
    seed = 42
    runs_dir = ROOT / "submissions" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    commit_sha = _get_commit_sha()
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    assert verify_snapshot_restore(level_id=level_id, seed=seed)
    print("[OK] minigolf_2d snapshot/restore verified")

    suites = [
        ("straight_baseline", "baseline", run_straight_baseline, "Direct straight-line aim at the cup on every stroke."),
        ("bankshot_search_agent", "solver", run_bankshot_search_agent, "Coarse-to-fine 360-degree angle/power bankshot rollout search."),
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
            "game_id": MiniGolf2DEnv.game_id,
            "commit_sha": commit_sha,
            "level_id": level_id,
            "rng_seed": seed,
            "tick_rate_hz": MiniGolf2DEnv.tick_rate_hz,
            "actions": actions,
            "final_score": r1["final_score"],
            "frames_or_moves": r1["frames_or_moves"],
            "metric_label": MiniGolf2DEnv.metric_label,
            "higher_is_better": MiniGolf2DEnv.higher_is_better,
            "determinism_hash": r1["determinism_hash"],
            "agent_id": agent_id,
            "agent_tier": tier,
            "verified_at": now_iso,
            "verified_double_run": True,
            "notes": notes,
            "extra": {**r1["info"], **extra},
        }
        out_path = runs_dir / f"minigolf_2d_{agent_id}_seed{seed}.json"
        out_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
        info = r1["info"]
        print(f"[VERIFIED] {agent_id}: strokes={r1['final_score']} holes={info['holes_cleared']}/3 hio={info['hole_in_ones']} per_hole={info['hole_strokes']} hash={r1['determinism_hash']} -> {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
