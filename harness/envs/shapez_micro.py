#!/usr/bin/env python3
"""Deterministic micro factory throughput environment (shapez_micro) for open-tas-bench.

Grid: 8x6 (x in 0..7, y in 0..5).
Sources:
    (0, 1) emits "FULL" every 2 ticks.
    (0, 4) emits "FULL" every 2 ticks.
Hub (sink):
    (7, 2) and (7, 3) accept target shape "HALF_N" (north half).

Shapes & transforms:
    CUTTER (facing dir): consumes "FULL", emits:
        - "HALF_W" along primary dir
        - "HALF_E" along perpendicular right-hand dir (90 deg CW from dir)
    ROTATOR (facing dir): rotates 90 deg CW:
        "HALF_W" -> "HALF_N" -> "HALF_E" -> "HALF_S" -> "HALF_W"
    BELT (facing dir): moves any shape 1 cell/tick along dir.
    MERGER (facing dir): forwards any shape placed in it along dir.

Action space (1 step == 1 tick):
    "BUILD:<kind>:<x>:<y>:<dir>"  place/replace machine & advance 1 tick
    "TICK"                        advance 1 tick without building

Metric: total target shapes ("HALF_N") delivered to Hub over 200 ticks (higher is better).
"""
from __future__ import annotations

import datetime as dt
import json
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from harness.runner import BaseEnv, get_commit_sha, verify_replay_double_run

WIDTH = 8
HEIGHT = 6
TOTAL_TICKS = 200
SOURCES: tuple[tuple[int, int], ...] = ((0, 1), (0, 4))
HUBS: tuple[tuple[int, int], ...] = ((7, 2), (7, 3))
TARGET_SHAPE = "HALF_N"

DIRS: dict[str, tuple[int, int]] = {
    "E": (1, 0),
    "S": (0, 1),
    "W": (-1, 0),
    "N": (0, -1),
}
CW_DIR: dict[str, str] = {"E": "S", "S": "W", "W": "N", "N": "E"}
ROT_CW: dict[str, str] = {
    "FULL": "FULL",
    "HALF_W": "HALF_N",
    "HALF_N": "HALF_E",
    "HALF_E": "HALF_S",
    "HALF_S": "HALF_W",
}
VALID_KINDS = {"BELT", "CUTTER", "ROTATOR", "MERGER"}


def _in_bounds(x: int, y: int) -> bool:
    return 0 <= x < WIDTH and 0 <= y < HEIGHT


def _key(x: int, y: int) -> str:
    return f"{x},{y}"


class EnvShapezMicro(BaseEnv):
    """Deterministic 8x6 conveyor/cutter/rotator/merger factory sim."""

    game_id = "shapez_micro"
    tick_rate_hz = 1.0
    metric_label = "Target shapes delivered (higher is better)"
    higher_is_better = True

    def __init__(self) -> None:
        self.tick: int = 0
        self.max_ticks: int = TOTAL_TICKS
        self.delivered: int = 0
        self.wasted: int = 0
        self.machines: dict[str, list[str]] = {}  # "x,y" -> [kind, dir]
        self.items: dict[str, str] = {}           # "x,y" -> shape
        self.done: bool = False
        self.level_id: str = "factory-200t"
        self.seed: int = 0

    def reset(self, seed: int = 0, level_id: str = "factory-200t") -> dict[str, Any]:
        self.seed = int(seed)
        self.level_id = level_id
        self.tick = 0
        self.max_ticks = TOTAL_TICKS
        self.delivered = 0
        self.wasted = 0
        self.machines = {}
        self.items = {}
        self.done = False
        return self._obs()

    def _apply_build(self, action: str) -> None:
        parts = action.split(":")
        if len(parts) != 5 or parts[0] != "BUILD":
            raise ValueError(f"Invalid action {action!r}")
        kind, xs, ys, d = parts[1], parts[2], parts[3], parts[4]
        if kind not in VALID_KINDS or d not in DIRS:
            raise ValueError(f"Invalid machine spec {action!r}")
        x, y = int(xs), int(ys)
        if not _in_bounds(x, y):
            raise ValueError(f"Out of bounds build {action!r}")
        if (x, y) in HUBS or (x, y) in SOURCES:
            raise ValueError(f"Cannot overwrite source/hub at {(x, y)}")
        self.machines[_key(x, y)] = [kind, d]

    def _simulate_one_tick(self) -> None:
        new_items: dict[str, str] = {}
        blocked: list[tuple[str, str]] = []

        coords = sorted(self.items.keys(), key=lambda s: (int(s.split(",")[1]), int(s.split(",")[0])))
        for k in coords:
            shape = self.items[k]
            x, y = map(int, k.split(","))

            if (x, y) in HUBS:
                if shape == TARGET_SHAPE:
                    self.delivered += 1
                else:
                    self.wasted += 1
                continue

            if (x, y) in SOURCES:
                nx, ny = x + 1, y
                nk = _key(nx, ny)
                if nk not in new_items:
                    new_items[nk] = shape
                else:
                    blocked.append((k, shape))
                continue

            m = self.machines.get(k)
            if m is None:
                blocked.append((k, shape))
                continue

            kind, d = m
            dx, dy = DIRS[d]

            if kind in ("BELT", "MERGER"):
                nx, ny = x + dx, y + dy
                if _in_bounds(nx, ny):
                    nk = _key(nx, ny)
                    if (nx, ny) in HUBS:
                        if shape == TARGET_SHAPE:
                            self.delivered += 1
                        else:
                            self.wasted += 1
                    elif nk not in new_items:
                        new_items[nk] = shape
                    else:
                        blocked.append((k, shape))
                else:
                    blocked.append((k, shape))

            elif kind == "ROTATOR":
                rshape = ROT_CW.get(shape, shape)
                nx, ny = x + dx, y + dy
                if _in_bounds(nx, ny):
                    nk = _key(nx, ny)
                    if (nx, ny) in HUBS:
                        if rshape == TARGET_SHAPE:
                            self.delivered += 1
                        else:
                            self.wasted += 1
                    elif nk not in new_items:
                        new_items[nk] = rshape
                    else:
                        blocked.append((k, shape))
                else:
                    blocked.append((k, shape))

            elif kind == "CUTTER":
                if shape != "FULL":
                    blocked.append((k, shape))
                    continue
                px, py = x + dx, y + dy
                sd = CW_DIR[d]
                sdx, sdy = DIRS[sd]
                sx, sy = x + sdx, y + sdy
                pk = _key(px, py)
                sk = _key(sx, sy)
                p_ok = _in_bounds(px, py) and (pk not in new_items or (px, py) in HUBS)
                s_ok = _in_bounds(sx, sy) and (sk not in new_items or (sx, sy) in HUBS)
                if p_ok and s_ok:
                    if (px, py) in HUBS:
                        self.wasted += 1
                    else:
                        new_items[pk] = "HALF_W"
                    if (sx, sy) in HUBS:
                        self.wasted += 1
                    else:
                        new_items[sk] = "HALF_E"
                else:
                    blocked.append((k, shape))

        for k, shape in blocked:
            if k not in new_items:
                new_items[k] = shape

        if self.tick % 2 == 0:
            for sx, sy in SOURCES:
                sk = _key(sx, sy)
                if sk not in new_items:
                    new_items[sk] = "FULL"

        self.items = new_items
        self.tick += 1
        self.done = self.tick >= self.max_ticks

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self._obs(), 0.0, True, self._info()
        prev_deliv = self.delivered
        if action != "TICK":
            self._apply_build(str(action))
        self._simulate_one_tick()
        reward = float(self.delivered - prev_deliv)
        return self._obs(), reward, self.done, self._info()

    def snapshot(self) -> dict[str, Any]:
        return {
            "tick": self.tick,
            "delivered": self.delivered,
            "wasted": self.wasted,
            "machines": {k: list(v) for k, v in sorted(self.machines.items())},
            "items": dict(sorted(self.items.items())),
            "done": self.done,
            "level_id": self.level_id,
            "seed": self.seed,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.tick = int(snap["tick"])
        self.delivered = int(snap["delivered"])
        self.wasted = int(snap["wasted"])
        self.machines = {k: list(v) for k, v in snap["machines"].items()}
        self.items = dict(snap["items"])
        self.done = bool(snap["done"])
        self.level_id = str(snap["level_id"])
        self.seed = int(snap["seed"])

    def score(self) -> float:
        return float(self.delivered)

    def _obs(self) -> dict[str, Any]:
        return {"tick": self.tick, "delivered": self.delivered, "items_on_grid": len(self.items)}

    def _info(self) -> dict[str, Any]:
        return {
            "tick": self.tick,
            "delivered": self.delivered,
            "wasted": self.wasted,
            "machines_placed": len(self.machines),
            "items_on_grid": len(self.items),
        }


def run_naive_route_baseline(
    level_id: str = "factory-200t", seed: int = 0
) -> tuple[list[str], dict[str, Any]]:
    """Single-lane naive layout: uses only source (0,1), wastes HALF_E, ignores source (0,4)."""
    builds = [
        "BUILD:CUTTER:1:1:E",
        "BUILD:ROTATOR:2:1:E",
        "BUILD:BELT:3:1:E",
        "BUILD:BELT:4:1:E",
        "BUILD:BELT:5:1:E",
        "BUILD:BELT:6:1:S",
        "BUILD:MERGER:6:2:E",
    ]
    actions = builds + ["TICK"] * (TOTAL_TICKS - len(builds))
    return actions, {
        "solver": "naive_route_baseline",
        "active_sources": 1,
        "recycled_east_halves": False,
        "build_ticks": len(builds),
    }


def run_balanced_layout_agent(
    level_id: str = "factory-200t", seed: int = 0
) -> tuple[list[str], dict[str, Any]]:
    """Balanced dual-source, dual-half layout: converts BOTH HALF_W and HALF_E from BOTH sources."""
    builds = [
        # --- Upper source (0,1) -> hub (7,2) ---
        "BUILD:CUTTER:1:1:E",   # E->(2,1) HALF_W, S->(1,2) HALF_E
        "BUILD:ROTATOR:2:1:E",  # HALF_W -> HALF_N
        "BUILD:BELT:3:1:E",
        "BUILD:BELT:4:1:E",
        "BUILD:BELT:5:1:E",
        "BUILD:BELT:6:1:S",
        "BUILD:MERGER:6:2:E",   # enters hub (7,2)
        # Upper HALF_E branch: (1,2)->(2,2)->(3,2)->(4,2)->(5,2)->(6,2) with 3x CW rotate
        "BUILD:ROTATOR:1:2:E",  # HALF_E -> HALF_S
        "BUILD:ROTATOR:2:2:E",  # HALF_S -> HALF_W
        "BUILD:ROTATOR:3:2:E",  # HALF_W -> HALF_N
        "BUILD:BELT:4:2:E",
        "BUILD:BELT:5:2:E",
        # --- Lower source (0,4) -> hub (7,3) ---
        "BUILD:CUTTER:1:4:E",   # E->(2,4) HALF_W, S->(1,5) HALF_E
        "BUILD:ROTATOR:2:4:E",  # HALF_W -> HALF_N
        "BUILD:BELT:3:4:E",
        "BUILD:BELT:4:4:E",
        "BUILD:BELT:5:4:E",
        "BUILD:BELT:6:4:N",
        "BUILD:MERGER:6:3:E",   # enters hub (7,3)
        # Lower HALF_E branch: (1,5)->(2,5)->(3,5)->(4,5)->(5,5)->(6,5)->(6,4)->(6,3)->(7,3)
        "BUILD:ROTATOR:1:5:E",  # HALF_E -> HALF_S
        "BUILD:ROTATOR:2:5:E",  # HALF_S -> HALF_W
        "BUILD:ROTATOR:3:5:E",  # HALF_W -> HALF_N
        "BUILD:BELT:4:5:E",
        "BUILD:BELT:5:5:E",
        "BUILD:BELT:6:5:N",
    ]
    actions = builds + ["TICK"] * (TOTAL_TICKS - len(builds))
    return actions, {
        "solver": "balanced_layout_agent",
        "active_sources": 2,
        "recycled_east_halves": True,
        "build_ticks": len(builds),
    }


def _save_verified_runs(seed: int = 0, level_id: str = "factory-200t") -> int:
    runs_dir = ROOT / "submissions" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    commit_sha = get_commit_sha()
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    suites = [
        (
            "naive_route_baseline",
            "baseline",
            run_naive_route_baseline,
            "Single-source lane wasting HALF_E secondary cutter output over 200 ticks.",
        ),
        (
            "balanced_layout_agent",
            "solver",
            run_balanced_layout_agent,
            "Dual-source balanced layout converting both HALF_W (1x rotate) and HALF_E (3x rotate) over 200 ticks.",
        ),
    ]

    for agent_id, tier, fn, notes in suites:
        actions, extra = fn(level_id=level_id, seed=seed)
        env = EnvShapezMicro()
        env.reset(seed=seed, level_id=level_id)
        last_info: dict[str, Any] = {}
        steps = 0
        for act in actions:
            if env.done:
                break
            _, _, _, last_info = env.step(act)
            steps += 1

        replay = {
            "schema_version": "1.0",
            "game_id": EnvShapezMicro.game_id,
            "commit_sha": commit_sha,
            "level_id": level_id,
            "rng_seed": seed,
            "tick_rate_hz": EnvShapezMicro.tick_rate_hz,
            "actions": actions,
            "final_score": env.score(),
            "frames_or_moves": steps,
            "metric_label": EnvShapezMicro.metric_label,
            "higher_is_better": EnvShapezMicro.higher_is_better,
            "determinism_hash": env.state_hash(),
            "agent_id": agent_id,
            "agent_tier": tier,
            "verified_at": now_iso,
            "verified_double_run": False,
            "notes": notes,
            "extra": {**last_info, **extra},
        }
        ok, msg = verify_replay_double_run(EnvShapezMicro, replay)
        if not ok:
            print(f"[FAIL] shapez_micro / {agent_id}: {msg}", file=sys.stderr)
            return 1
        replay["verified_double_run"] = True

        out_path = runs_dir / f"shapez_micro__{level_id}__{agent_id}.json"
        out_path.write_text(json.dumps(replay, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"[VERIFIED] {out_path} -> {msg} | delivered={replay['extra'].get('delivered')}")
    return 0


if __name__ == "__main__":
    raise SystemExit(_save_verified_runs())
