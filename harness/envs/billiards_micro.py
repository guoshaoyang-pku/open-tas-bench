"""Deterministic 2D elastic-collision billiards pocket-shot puzzle.

Features:
- 6 pockets (4 corner, 2 side), elastic cushion reflections.
- Substepped 2D circle-circle elastic impulse collisions (cut shots, caroms, banks).
- Rolling friction deceleration until all balls rest.
- Min strokes to pocket all object balls (lower is better).
- Pure Python stdlib, bit-exact deterministic snapshot/restore.
"""
from __future__ import annotations

import math
from typing import Any

from harness.runner import BaseEnv

TABLE_W = 800.0
TABLE_H = 400.0
BALL_R = 11.0
POCKET_R = 23.0
WALL_RESTITUTION = 0.88
BALL_RESTITUTION = 0.96
FRICTION_DECEL = 165.0  # px/s^2 rolling deceleration
MIN_SPEED = 6.0
MAX_POWER = 620.0
DT = 1.0 / 60.0
SUBSTEPS = 4
MAX_TICKS_PER_SHOT = 420
MAX_STROKES = 14

POCKETS: list[tuple[float, float]] = [
    (0.0, 0.0),
    (TABLE_W / 2.0, -2.0),
    (TABLE_W, 0.0),
    (0.0, TABLE_H),
    (TABLE_W / 2.0, TABLE_H + 2.0),
    (TABLE_W, TABLE_H),
]

LEVELS: dict[str, dict[str, Any]] = {
    "rack-3balls": {
        "cue": (180.0, 200.0),
        "balls": [
            (540.0, 200.0),  # 1 - straight/cut toward right pockets
            (610.0, 125.0),  # 2 - upper right area
            (620.0, 285.0),  # 3 - lower right area
        ],
    },
    "bank-1ball": {
        "cue": (160.0, 310.0),
        "balls": [
            (460.0, 100.0),
        ],
    },
    "carom-2balls": {
        "cue": (180.0, 200.0),
        "balls": [
            (440.0, 155.0),
            (590.0, 250.0),
        ],
    },
}


def _r(val: float) -> float:
    return round(val, 4)


def parse_shot(action: Any) -> tuple[float, float]:
    """Parse 'angle_deg:power' string or (angle_deg, power) tuple."""
    if isinstance(action, str):
        a_str, p_str = action.split(":")
        angle_deg = float(a_str)
        power = float(p_str)
    elif isinstance(action, (list, tuple)) and len(action) == 2:
        angle_deg = float(action[0])
        power = float(action[1])
    else:
        raise ValueError(f"Invalid shot action: {action!r}")
    power = max(40.0, min(MAX_POWER, power))
    return angle_deg, power


class BilliardsMicroEnv(BaseEnv):
    game_id = "billiards_micro"
    tick_rate_hz = 60.0
    metric_label = "total_strokes"
    higher_is_better = False

    def __init__(self) -> None:
        self.level_id = "rack-3balls"
        self.seed = 0
        self.strokes = 0
        self.scratches = 0
        self.total_ticks = 0
        self.done = False
        self.cue_spawn = (180.0, 200.0)
        # balls[0] is always the cue ball; balls[1:] are object balls
        self.balls: list[dict[str, Any]] = []
        self.pocketed_count = 0

    def reset(self, seed: int = 0, level_id: str = "rack-3balls") -> dict[str, Any]:
        self.seed = int(seed)
        self.level_id = level_id if level_id in LEVELS else "rack-3balls"
        spec = LEVELS[self.level_id]
        self.cue_spawn = tuple(spec["cue"])
        self.strokes = 0
        self.scratches = 0
        self.total_ticks = 0
        self.done = False
        self.pocketed_count = 0
        self.balls = [
            {
                "id": 0,
                "x": _r(spec["cue"][0]),
                "y": _r(spec["cue"][1]),
                "vx": 0.0,
                "vy": 0.0,
                "pocketed": False,
            }
        ]
        for idx, (bx, by) in enumerate(spec["balls"], start=1):
            self.balls.append(
                {
                    "id": idx,
                    "x": _r(bx),
                    "y": _r(by),
                    "vx": 0.0,
                    "vy": 0.0,
                    "pocketed": False,
                }
            )
        return self.snapshot()

    def _active_object_balls(self) -> list[dict[str, Any]]:
        return [b for b in self.balls[1:] if not b["pocketed"]]

    def _respot_cue(self) -> None:
        sx, sy = self.cue_spawn
        # Shift left/right slightly if spawn occupied
        for offset in (0.0, -28.0, 28.0, -56.0, 56.0):
            cx = max(BALL_R + 4.0, min(TABLE_W - BALL_R - 4.0, sx + offset))
            cy = sy
            clear = True
            for b in self.balls[1:]:
                if not b["pocketed"] and math.hypot(b["x"] - cx, b["y"] - cy) < 2.1 * BALL_R:
                    clear = False
                    break
            if clear:
                self.balls[0]["x"] = _r(cx)
                self.balls[0]["y"] = _r(cy)
                break
        self.balls[0]["vx"] = 0.0
        self.balls[0]["vy"] = 0.0
        self.balls[0]["pocketed"] = False

    def _simulate_shot(self) -> tuple[int, bool]:
        """Simulates until all balls stop. Returns (newly_pocketed_obj_balls, scratched)."""
        sub_dt = DT / SUBSTEPS
        newly_pocketed = 0
        scratched = False
        n = len(self.balls)

        for _ in range(MAX_TICKS_PER_SHOT):
            self.total_ticks += 1
            any_moving = False
            for _ in range(SUBSTEPS):
                # Integrate positions
                for b in self.balls:
                    if b["pocketed"]:
                        continue
                    b["x"] += b["vx"] * sub_dt
                    b["y"] += b["vy"] * sub_dt

                # Check pockets before wall bounce
                for b in self.balls:
                    if b["pocketed"]:
                        continue
                    for px, py in POCKETS:
                        if math.hypot(b["x"] - px, b["y"] - py) <= POCKET_R:
                            b["pocketed"] = True
                            b["vx"] = 0.0
                            b["vy"] = 0.0
                            if b["id"] == 0:
                                scratched = True
                            else:
                                newly_pocketed += 1
                                self.pocketed_count += 1
                            break

                # Elastic cushion reflections
                for b in self.balls:
                    if b["pocketed"]:
                        continue
                    if b["x"] - BALL_R < 0.0:
                        b["x"] = BALL_R
                        b["vx"] = abs(b["vx"]) * WALL_RESTITUTION
                    elif b["x"] + BALL_R > TABLE_W:
                        b["x"] = TABLE_W - BALL_R
                        b["vx"] = -abs(b["vx"]) * WALL_RESTITUTION
                    if b["y"] - BALL_R < 0.0:
                        b["y"] = BALL_R
                        b["vy"] = abs(b["vy"]) * WALL_RESTITUTION
                    elif b["y"] + BALL_R > TABLE_H:
                        b["y"] = TABLE_H - BALL_R
                        b["vy"] = -abs(b["vy"]) * WALL_RESTITUTION

                # Elastic circle-circle collisions
                min_dist = 2.0 * BALL_R
                for i in range(n):
                    bi = self.balls[i]
                    if bi["pocketed"]:
                        continue
                    for j in range(i + 1, n):
                        bj = self.balls[j]
                        if bj["pocketed"]:
                            continue
                        dx = bj["x"] - bi["x"]
                        dy = bj["y"] - bi["y"]
                        dist = math.hypot(dx, dy)
                        if 0.0 < dist < min_dist:
                            nx = dx / dist
                            ny = dy / dist
                            # Positional separation
                            overlap = 0.5 * (min_dist - dist)
                            bi["x"] -= nx * overlap
                            bi["y"] -= ny * overlap
                            bj["x"] += nx * overlap
                            bj["y"] += ny * overlap
                            # Relative velocity along normal
                            rvx = bj["vx"] - bi["vx"]
                            rvy = bj["vy"] - bi["vy"]
                            vel_along_normal = rvx * nx + rvy * ny
                            if vel_along_normal < 0.0:
                                imp = -0.5 * (1.0 + BALL_RESTITUTION) * vel_along_normal
                                bi["vx"] -= imp * nx
                                bi["vy"] -= imp * ny
                                bj["vx"] += imp * nx
                                bj["vy"] += imp * ny

            # Rolling friction once per 60Hz tick
            for b in self.balls:
                if b["pocketed"]:
                    continue
                spd = math.hypot(b["vx"], b["vy"])
                if spd <= MIN_SPEED:
                    b["vx"] = 0.0
                    b["vy"] = 0.0
                else:
                    new_spd = max(0.0, spd - FRICTION_DECEL * DT)
                    scale = new_spd / spd
                    b["vx"] *= scale
                    b["vy"] *= scale
                    if new_spd > MIN_SPEED:
                        any_moving = True

            if not any_moving:
                break

        # Round state for determinism
        for b in self.balls:
            b["x"] = _r(b["x"])
            b["y"] = _r(b["y"])
            b["vx"] = _r(b["vx"])
            b["vy"] = _r(b["vy"])

        return newly_pocketed, scratched

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self.snapshot(), 0.0, True, self._info()

        angle_deg, power = parse_shot(action)
        rad = math.radians(angle_deg)
        cue = self.balls[0]
        cue["vx"] = math.cos(rad) * power
        cue["vy"] = math.sin(rad) * power
        self.strokes += 1

        newly_pocketed, scratched = self._simulate_shot()
        reward = -1.0 + newly_pocketed * 20.0
        if scratched:
            self.scratches += 1
            reward -= 12.0
            self._respot_cue()

        if len(self._active_object_balls()) == 0 or self.strokes >= MAX_STROKES:
            self.done = True

        return self.snapshot(), reward, self.done, self._info()

    def _info(self) -> dict[str, Any]:
        total_obj = len(self.balls) - 1
        rem = len(self._active_object_balls())
        return {
            "level_id": self.level_id,
            "total_strokes": self.strokes,
            "scratches": self.scratches,
            "pocketed": total_obj - rem,
            "total_object_balls": total_obj,
            "all_cleared": rem == 0,
            "total_ticks": self.total_ticks,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "strokes": self.strokes,
            "scratches": self.scratches,
            "total_ticks": self.total_ticks,
            "pocketed_count": self.pocketed_count,
            "done": self.done,
            "balls": [
                {
                    "id": b["id"],
                    "x": _r(b["x"]),
                    "y": _r(b["y"]),
                    "vx": _r(b["vx"]),
                    "vy": _r(b["vy"]),
                    "pocketed": b["pocketed"],
                }
                for b in self.balls
            ],
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = snap["level_id"]
        self.strokes = snap["strokes"]
        self.scratches = snap["scratches"]
        self.total_ticks = snap["total_ticks"]
        self.pocketed_count = snap["pocketed_count"]
        self.done = snap["done"]
        self.balls = [dict(b) for b in snap["balls"]]

    def score(self) -> float:
        rem = len(self._active_object_balls())
        if rem == 0:
            return float(self.strokes + self.scratches)
        return float(MAX_STROKES + rem * 10 + self.scratches)


def _nearest_pocket_dist(x: float, y: float) -> float:
    return min(math.hypot(x - px, y - py) for px, py in POCKETS)


def run_naive_aim_baseline(
    level_id: str = "rack-3balls", seed: int = 42
) -> tuple[list[str], dict[str, Any]]:
    """Baseline: aim straight at nearest object ball with fixed medium power."""
    env = BilliardsMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []
    for _ in range(MAX_STROKES):
        if env.done:
            break
        cue = env.balls[0]
        objs = env._active_object_balls()
        if not objs:
            break
        target = min(objs, key=lambda b: math.hypot(b["x"] - cue["x"], b["y"] - cue["y"]))
        ang = math.degrees(math.atan2(target["y"] - cue["y"], target["x"] - cue["x"]))
        act = f"{ang:.1f}:380.0"
        actions.append(act)
        env.step(act)
    return actions, {"policy": "naive_straight_at_ball_baseline"}


def _candidate_shots(env: BilliardsMicroEnv) -> list[tuple[float, float]]:
    """Generate geometric ghost-ball shots + fine local fan + coarse bank shots."""
    cue = env.balls[0]
    cx, cy = cue["x"], cue["y"]
    objs = env._active_object_balls()
    cands: list[tuple[float, float]] = []

    # 1. Ghost-ball aim lines for every (object ball, pocket) pair
    for b in objs:
        bx, by = b["x"], b["y"]
        for px, py in POCKETS:
            dx = px - bx
            dy = py - by
            d = math.hypot(dx, dy)
            if d < 1e-3:
                continue
            ux, uy = dx / d, dy / d
            # Ghost ball position 2*BALL_R behind object ball along pocket line
            gx = bx - ux * (2.0 * BALL_R)
            gy = by - uy * (2.0 * BALL_R)
            cdx = gx - cx
            cdy = gy - cy
            # Only forward cut angles (< ~82 deg)
            if cdx * ux + cdy * uy <= 0.1 * math.hypot(cdx, cdy):
                continue
            base_ang = math.degrees(math.atan2(cdy, cdx))
            for delta in (-2.5, -1.0, 0.0, 1.0, 2.5):
                for pwr in (360.0, 460.0, 560.0):
                    cands.append((round(base_ang + delta, 1), pwr))

    # 2. Coarse 360-degree sweep fallback for bank shots / caroms
    for deg in range(-180, 180, 12):
        cands.append((float(deg), 480.0))

    return cands


def run_pocket_shot_solver(
    level_id: str = "rack-3balls", seed: int = 42
) -> tuple[list[str], dict[str, Any]]:
    """Geometric ghost-ball + rollout search solver minimizing total strokes."""
    env = BilliardsMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    sim = BilliardsMicroEnv()
    actions: list[str] = []

    for _ in range(MAX_STROKES):
        if env.done:
            break
        base_snap = env.snapshot()
        before_rem = len(env._active_object_balls())
        best_key: tuple[float, float, float] | None = None
        best_shot: tuple[float, float] = (0.0, 400.0)

        for ang, pwr in _candidate_shots(env):
            sim.restore(base_snap)
            sim.step(f"{ang:.1f}:{pwr:.1f}")
            after_rem = len(sim._active_object_balls())
            scratched = 1.0 if sim.scratches > base_snap["scratches"] else 0.0
            pocketed = before_rem - after_rem
            # Heuristic: maximize pocketed, penalize scratch, minimize sum of object distances to pockets
            dist_sum = sum(_nearest_pocket_dist(b["x"], b["y"]) for b in sim._active_object_balls())
            key = (
                scratched * 500.0 - pocketed * 1000.0 + dist_sum,
                scratched,
                pwr,
            )
            if best_key is None or key < best_key:
                best_key = key
                best_shot = (ang, pwr)
                if pocketed >= 2 and scratched == 0.0:
                    break

        act = f"{best_shot[0]:.1f}:{best_shot[1]:.1f}"
        actions.append(act)
        env.step(act)

    return actions, {"policy": "ghost_ball_rollout_search_solver"}


__all__ = [
    "BilliardsMicroEnv",
    "LEVELS",
    "POCKETS",
    "run_naive_aim_baseline",
    "run_pocket_shot_solver",
]
