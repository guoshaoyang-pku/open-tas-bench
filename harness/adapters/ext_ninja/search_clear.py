#!/usr/bin/env python3
"""Deterministic macro-block / beam search solver for tombackert/ninja-game.

Uses NinjaGameTrainingEnvAdapter directly (headless dummy SDL, fast_sim=True)
to search over extended-action macro blocks guided by a tilemap BFS potential
field from the level flag, solid-roof / void-column awareness, and moving-
platform elevator macros. Optimizes for clearing the flag with zero lives lost
and minimum ticks, then double-run SHA-256 verifies the winning action tape and
writes a schema-valid canonical replay JSON.

Strictly isolated: writes only submissions/runs/ext_ninja_game_level00_search_v2.json
when double-run verification succeeds.
"""
from __future__ import annotations

import collections
import datetime as dt
import json
import logging
import re
import subprocess
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable

# Suppress upstream per-reset RNG DEBUG spam for clean search logs.
logging.disable(logging.CRITICAL)

ROOT = Path(__file__).resolve().parents[3]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from harness.adapters.ext_ninja.adapter import (  # noqa: E402
    DEFAULT_UPSTREAM_DIR,
    PINNED_COMMIT_SHA,
    NinjaGameTrainingEnvAdapter,
    replay_tape,
)

def _reseed_rng(seed: int) -> None:
    """Re-seed upstream RNGService after reset() to avoid post-reset state drift."""
    upstream = str(DEFAULT_UPSTREAM_DIR)
    if upstream not in sys.path:
        sys.path.insert(0, upstream)
    from scripts.rng_service import RNGService
    RNGService.get().seed(seed)


def _replay_deterministic(
    level_id: str | int,
    seed: int,
    actions: list[int],
    *,
    action_space: str = "extended",
    max_steps: int = 4800,
) -> dict[str, Any]:
    env = NinjaGameTrainingEnvAdapter(
        upstream_dir=DEFAULT_UPSTREAM_DIR,
        action_space=action_space,
        max_steps=max_steps,
        fast_sim=True,
    )
    env.reset(seed=seed, level_id=level_id)
    _reseed_rng(seed)
    done = False
    steps = 0
    for act in actions:
        if done:
            break
        _, _, done, _ = env.step(act)
        steps += 1
    return {
        "final_score": env.score(),
        "frames_or_moves": steps,
        "determinism_hash": env.state_hash(),
        "done": done,
        "progress": env.progress_metrics(),
        "snapshot": env.snapshot(),
    }


RUNS_DIR = ROOT / "submissions" / "runs"
SCHEMA_PATH = ROOT / "harness" / "schema" / "replay.schema.json"
OUT_PATH = RUNS_DIR / "ext_ninja_game_level00_search_v2.json"
SHA256_RE = re.compile(r"^sha256:[0-9a-f]{64}$")

# EXTENDED_ACTIONS indices in tombackert/ninja-game scripts/training_env.py:
#   0: [], 1: ["left"], 2: ["right"], 3: ["jump"], 4: ["left","jump"],
#   5: ["right","jump"], 6: ["left","dash"], 7: ["right","dash"],
#   8: ["dash"], 9: ["shoot"], 10: ["left","roll"], 11: ["right","roll"]
ACT_NOOP = 0
ACT_LEFT = 1
ACT_RIGHT = 2
ACT_JUMP = 3
ACT_LEFT_JUMP = 4
ACT_RIGHT_JUMP = 5
ACT_LEFT_DASH = 6
ACT_RIGHT_DASH = 7
ACT_DASH = 8
ACT_SHOOT = 9

MacroFn = Callable[[NinjaGameTrainingEnvAdapter, int], list[int]]


def _git_head(repo_dir: Path) -> str:
    try:
        res = subprocess.run(
            ["git", "rev-parse", "HEAD"],
            cwd=repo_dir,
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip()
    except Exception:
        pass
    return "0000000000000000000000000000000000000000"


class LevelGuide:
    """Tilemap-derived BFS distance field, roof/void sensors, and hazard map."""

    def __init__(self, env: NinjaGameTrainingEnvAdapter) -> None:
        g = env.raw_env.game
        tm = g.tilemap
        self.ts: int = int(tm.tile_size)
        self.flag_x: float = float(g.flags[0].x) if g.flags else 4112.0
        self.flag_y: float = float(g.flags[0].y) if g.flags else 64.0
        goal_cell = (int(self.flag_x // self.ts), int(self.flag_y // self.ts))

        xs: list[int] = [goal_cell[0]]
        ys: list[int] = [goal_cell[1]]
        self.solid: set[tuple[int, int]] = set()
        self.spikes: set[tuple[int, int]] = set()
        self.crumble: set[tuple[int, int]] = set()

        for loc, tile in tm.tilemap.items():
            cx, cy = map(int, loc.split(";"))
            xs.append(cx)
            ys.append(cy)
            ttype = tile["type"]
            if ttype == "spikes":
                self.spikes.add((cx, cy))
            elif ttype == "crumble":
                self.crumble.add((cx, cy))
            if tm.solid_check((cx * self.ts + self.ts // 2, cy * self.ts + self.ts // 2)):
                self.solid.add((cx, cy))

        self.min_x = min(xs) - 2
        self.max_x = max(xs) + 2
        self.min_y = min(ys) - 6
        self.max_y = max(ys) + 4

        # Backward weighted BFS over non-solid tiles from goal_cell
        self.dist: dict[tuple[int, int], float] = {goal_cell: 0.0}
        q: collections.deque[tuple[int, int]] = collections.deque([goal_cell])
        while q:
            cx, cy = q.popleft()
            d0 = self.dist[(cx, cy)]
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = cx + dx, cy + dy
                if not (self.min_x <= nx <= self.max_x and self.min_y <= ny <= self.max_y):
                    continue
                if (nx, ny) in self.solid:
                    continue
                step_cost = 1.0
                if (nx, ny) in self.spikes:
                    step_cost = 25.0
                if (nx, ny) not in self.dist or d0 + step_cost < self.dist[(nx, ny)]:
                    self.dist[(nx, ny)] = d0 + step_cost
                    q.append((nx, ny))

        self.saw_xs = [float(s.cx0) for s in g.hazards.saws] if g.hazards else []
        self.jet_xs = [float(j.pos[0]) * self.ts for j in g.hazards.jets] if g.hazards else []
        self.vertical_platforms: list[tuple[float, float, float]] = []
        if g.hazards:
            for mp in g.hazards.platforms:
                if abs(float(mp.dy_px)) > 16.0:
                    # (x0, y_bottom, y_top)
                    y0 = float(mp.y0)
                    y1 = y0 + float(mp.dy_px)
                    self.vertical_platforms.append((float(mp.x0), max(y0, y1), min(y0, y1)))

    def bfs_dist(self, px: float, py: float) -> float:
        cx = int(px // self.ts)
        cy = int(py // self.ts)
        best = self.dist.get((cx, cy))
        if best is not None:
            return best
        vals = [
            self.dist[(cx + dx, cy + dy)] + abs(dx) + abs(dy)
            for dx in range(-3, 4)
            for dy in range(-3, 4)
            if (cx + dx, cy + dy) in self.dist
        ]
        if vals:
            return min(vals)
        return abs(self.flag_x - px) / self.ts + abs(self.flag_y - py) / self.ts

    def has_solid_above(self, px: float, py: float, tiles_up: int = 6) -> bool:
        cx = int((px + 4.0) // self.ts)
        cy = int(py // self.ts)
        for dy in range(1, tiles_up + 1):
            if (cx, cy - dy) in self.solid:
                return True
        return False

    def has_solid_below(self, px: float, py: float, tiles_down: int = 8) -> bool:
        cx = int((px + 4.0) // self.ts)
        cy = int((py + 12.0) // self.ts)
        for dy in range(0, tiles_down + 1):
            if (cx, cy + dy) in self.solid:
                return True
        return False

    def has_wall_ahead(self, env: NinjaGameTrainingEnvAdapter, dx: float = 14.0, dy: float = 8.0) -> bool:
        tm = env.raw_env.game.tilemap
        p = env.raw_env.game.player
        return bool(tm.solid_check((float(p.pos[0]) + dx, float(p.pos[1]) + dy)))

    def has_ground(self, env: NinjaGameTrainingEnvAdapter, dx: float = 4.0, dy: float = 18.0) -> bool:
        tm = env.raw_env.game.tilemap
        p = env.raw_env.game.player
        return bool(tm.solid_check((float(p.pos[0]) + dx, float(p.pos[1]) + dy)))

    def has_spike_ahead(self, px: float, py: float, look_px: float = 34.0) -> bool:
        cx0 = int((px + 2) // self.ts)
        cx1 = int((px + look_px) // self.ts)
        cy = int((py + 8) // self.ts)
        for cx in range(cx0, cx1 + 1):
            for dy in (-1, 0, 1):
                if (cx, cy + dy) in self.spikes:
                    return True
        return False


def _make_fixed_macro(actions_seq: list[int]) -> MacroFn:
    def _fn(env: NinjaGameTrainingEnvAdapter, _horizon: int) -> list[int]:
        out: list[int] = []
        for a in actions_seq:
            _, _, done, _ = env.step(a)
            out.append(a)
            if done:
                break
        return out
    return _fn


def _macro_smart_run(
    guide: LevelGuide,
    *,
    use_dash: bool = True,
    jump_on_wall: bool = True,
    jump_on_gap: bool = True,
    jump_on_spike: bool = True,
    jump_on_hazard: bool = True,
    dir_sign: int = 1,
) -> MacroFn:
    def _fn(env: NinjaGameTrainingEnvAdapter, horizon: int) -> list[int]:
        out: list[int] = []
        g = env.raw_env.game
        p = g.player
        act_move = ACT_RIGHT if dir_sign > 0 else ACT_LEFT
        act_jump = ACT_RIGHT_JUMP if dir_sign > 0 else ACT_LEFT_JUMP
        act_dash = ACT_RIGHT_DASH if dir_sign > 0 else ACT_LEFT_DASH
        for _ in range(horizon):
            px, py = float(p.pos[0]), float(p.pos[1])
            wall = guide.has_wall_ahead(env, 18.0 * dir_sign, 8.0) or guide.has_wall_ahead(env, 24.0 * dir_sign, 8.0)
            ground_now = guide.has_ground(env, 4.0, 18.0)
            ground_ahead = guide.has_ground(env, 20.0 * dir_sign, 18.0) or guide.has_ground(env, 32.0 * dir_sign, 18.0)
            gap = ground_now and not ground_ahead
            spike = dir_sign > 0 and guide.has_spike_ahead(px, py, 34.0)
            near_saw = any(-8.0 <= (sx - px) <= 32.0 and abs(py - (-8.0)) < 64.0 for sx in guide.saw_xs)
            near_jet = any(-8.0 <= (jx - px) <= 32.0 and abs(py - 0.0) < 48.0 for jx in guide.jet_xs)
            hazard = near_saw or near_jet

            if (jump_on_wall and wall and p.jumps > 0) or (jump_on_gap and gap and p.jumps > 0) or (jump_on_spike and spike and p.jumps > 0) or (jump_on_hazard and hazard and p.jumps > 0):
                a = act_jump
            elif use_dash and p.dashing == 0 and not wall and not spike and not hazard:
                a = act_dash
            else:
                a = act_move

            _, _, done, _ = env.step(a)
            out.append(a)
            if done:
                break
        return out
    return _fn


def _macro_wall_climb(center_x: float = 555.0) -> MacroFn:
    """Alternating wall-kick macro for vertical chimneys."""
    def _fn(env: NinjaGameTrainingEnvAdapter, horizon: int) -> list[int]:
        out: list[int] = []
        g = env.raw_env.game
        p = g.player
        for _ in range(horizon):
            px, py = float(p.pos[0]), float(p.pos[1])
            if p.wall_slide:
                a = ACT_LEFT_JUMP if px > center_x else ACT_RIGHT_JUMP
            elif py > 130 and px > center_x + 15 and p.jumps > 0:
                a = ACT_RIGHT_JUMP
            elif float(p.velocity[1]) >= 0:
                a = ACT_RIGHT if px > center_x else ACT_LEFT
            else:
                if px > center_x and float(p.velocity[0]) < 0:
                    a = ACT_LEFT
                elif px <= center_x and float(p.velocity[0]) > 0:
                    a = ACT_RIGHT
                else:
                    a = ACT_RIGHT if px > center_x else ACT_LEFT
            _, _, done, _ = env.step(a)
            out.append(a)
            if done:
                break
        return out
    return _fn


def _macro_ride_elevator(plat_x: float, plat_y_top: float) -> MacroFn:
    """Jump onto a vertical moving platform, stay centered while rising, then exit right."""
    def _fn(env: NinjaGameTrainingEnvAdapter, horizon: int) -> list[int]:
        out: list[int] = []
        g = env.raw_env.game
        p = g.player
        target_x = plat_x + 12.0
        for _ in range(horizon):
            px, py = float(p.pos[0]), float(p.pos[1])
            mp = None
            for cand in g.hazards.platforms:
                if abs(float(cand.x0) - plat_x) < 16.0:
                    mp = cand
                    break
            if mp is None:
                a = ACT_RIGHT
            else:
                mx, my = float(mp.ix), float(mp.iy)
                # If already at or above the top deck, exit right
                if py <= plat_y_top - 4.0:
                    a = ACT_RIGHT_JUMP if p.jumps > 0 and px < plat_x + 48.0 else ACT_RIGHT
                # If not horizontally over the platform yet, move toward it; jump only when platform is reachable
                elif abs(px - (mx + 12.0)) > 10.0:
                    want_right = px < (mx + 12.0)
                    if abs(py - my) < 42.0 and p.jumps > 0 and my <= py + 12.0:
                        a = ACT_RIGHT_JUMP if want_right else ACT_LEFT_JUMP
                    elif my > py + 24.0:
                        # Platform is below us; hold position on cliff waiting for it
                        a = ACT_NOOP
                    else:
                        a = ACT_RIGHT if want_right else ACT_LEFT
                else:
                    # Centered on/near platform: stay centered while riding up
                    if px < target_x - 3.0:
                        a = ACT_RIGHT
                    elif px > target_x + 3.0:
                        a = ACT_LEFT
                    else:
                        a = ACT_NOOP
            _, _, done, _ = env.step(a)
            out.append(a)
            if done:
                break
        return out
    return _fn


@dataclass
class BeamNode:
    actions: list[int]
    score: float
    x: float
    y: float
    lives: int
    coins: int
    bfs: float
    cleared: bool
    dead: bool
    ticks: int


def _score_state(
    guide: LevelGuide,
    x: float,
    y: float,
    lives: int,
    coins: int,
    ticks: int,
    cleared: bool,
    dead: bool,
) -> float:
    if dead:
        return -1e9 - ticks
    if cleared:
        # Prefer zero lives lost, then fewest ticks
        return 1e8 + lives * 1e5 - ticks * 10.0 + coins
    bfs = guide.bfs_dist(x, y)
    # Penalize being trapped underneath a solid bridge / roof with void below
    under_bridge_penalty = 0.0
    if 1700.0 <= x <= 2720.0 and y > 16.0:
        under_bridge_penalty = 1500.0 + (y - 16.0) * 15.0
    elif guide.has_solid_above(x, y, 5) and not guide.has_solid_below(x, y, 6):
        under_bridge_penalty = 800.0
    # Slight elevation bonus when approaching a vertical elevator platform
    elevator_bonus = 0.0
    for plat_x, y_bot, y_top in guide.vertical_platforms:
        if plat_x - 40.0 <= x <= plat_x + 80.0 and y_top - 20.0 <= y <= y_bot + 24.0:
            elevator_bonus = max(elevator_bonus, (y_bot - y) * 3.5)
    return (
        -bfs * 20.0
        + x * 0.25
        + lives * 5000.0
        + coins * 15.0
        - ticks * 0.05
        - under_bridge_penalty
        + elevator_bonus
    )


def evaluate_prefix_and_macro(
    env: NinjaGameTrainingEnvAdapter,
    guide: LevelGuide,
    prefix: list[int],
    macro: MacroFn,
    horizon: int,
    seed: int,
    level_id: str,
) -> BeamNode:
    env.reset(seed=seed, level_id=level_id)
    _reseed_rng(seed)
    done = False
    actions = list(prefix)
    for a in prefix:
        _, _, done, _ = env.step(a)
        if done:
            break
    if not done:
        seg = macro(env, horizon)
        actions.extend(seg)
    g = env.raw_env.game
    p = g.player
    x, y = float(p.pos[0]), float(p.pos[1])
    lives = int(p.lives)
    coins = int(g.cm.coins)
    cleared = bool(g.endpoint)
    dead = bool(p.lives <= 0 or g.dead)
    bfs = guide.bfs_dist(x, y)
    ticks = len(actions)
    return BeamNode(
        actions=actions,
        score=_score_state(guide, x, y, lives, coins, ticks, cleared, dead),
        x=x,
        y=y,
        lives=lives,
        coins=coins,
        bfs=bfs,
        cleared=cleared,
        dead=dead,
        ticks=ticks,
    )


def run_beam_search(
    level_id: str = "level-00",
    seed: int = 42,
    max_steps: int = 4800,
    beam_width: int = 5,
    macro_horizon: int = 60,
    max_segments: int = 85,
) -> tuple[list[int], dict[str, Any]]:
    env = NinjaGameTrainingEnvAdapter(
        upstream_dir=DEFAULT_UPSTREAM_DIR,
        action_space="extended",
        max_steps=max_steps,
        fast_sim=True,
    )
    env.reset(seed=seed, level_id=level_id)
    guide = LevelGuide(env)

    def build_macros(node: BeamNode) -> list[tuple[str, MacroFn]]:
        macros: list[tuple[str, MacroFn]] = [
            ("smart_run_dash", _macro_smart_run(guide, use_dash=True)),
            ("smart_run_nodash", _macro_smart_run(guide, use_dash=False)),
            ("jump_dash_run", _make_fixed_macro([ACT_RIGHT_JUMP] + [ACT_RIGHT_DASH] + [ACT_RIGHT] * (macro_horizon - 2))),
            ("hold_right_jump", _make_fixed_macro([ACT_RIGHT_JUMP] * macro_horizon)),
            ("hold_right_dash_first", _make_fixed_macro([ACT_RIGHT_DASH] + [ACT_RIGHT] * (macro_horizon - 1))),
            ("wait_then_jump_dash", _make_fixed_macro([ACT_NOOP] * 25 + [ACT_RIGHT_JUMP] + [ACT_RIGHT_DASH] + [ACT_RIGHT] * max(0, macro_horizon - 27))),
            ("step_left_jump", _make_fixed_macro([ACT_LEFT] * 12 + [ACT_RIGHT_JUMP] * 8 + [ACT_RIGHT] * max(0, macro_horizon - 20))),
        ]
        # Wall-climb macro when near vertical chimney walls
        if 490.0 <= node.x <= 630.0 and node.y > 10.0:
            macros.append(("wall_climb", _macro_wall_climb(center_x=555.0)))
        # Elevator ride macros near any vertical moving platform
        for plat_x, _y_bot, y_top in guide.vertical_platforms:
            if plat_x - 140.0 <= node.x <= plat_x + 80.0 and node.y > y_top:
                macros.append(("ride_elevator", _macro_ride_elevator(plat_x, y_top)))
                macros.append(("wait_elevator_30", _make_fixed_macro([ACT_NOOP] * 30)))
                macros.append(("wait_elevator_60", _make_fixed_macro([ACT_NOOP] * 60)))
        return macros

    start_node = BeamNode(
        actions=[],
        score=_score_state(guide, 48.0, 176.0, 3, 0, 0, False, False),
        x=48.0,
        y=176.0,
        lives=3,
        coins=0,
        bfs=guide.bfs_dist(48.0, 176.0),
        cleared=False,
        dead=False,
        ticks=0,
    )
    beam: list[BeamNode] = [start_node]
    best_overall: BeamNode = start_node
    total_sim_steps = 0
    t0 = time.perf_counter()

    for seg_idx in range(max_segments):
        candidates: list[BeamNode] = []
        for parent in beam:
            if parent.cleared or parent.dead or parent.ticks >= max_steps:
                candidates.append(parent)
                continue
            for _name, macro_fn in build_macros(parent):
                child = evaluate_prefix_and_macro(
                    env, guide, parent.actions, macro_fn, macro_horizon, seed, level_id
                )
                total_sim_steps += child.ticks
                if child.cleared:
                    if not best_overall.cleared or child.score > best_overall.score:
                        best_overall = child
                elif not best_overall.cleared and child.score > best_overall.score:
                    best_overall = child
                if not child.dead:
                    candidates.append(child)

        if not candidates:
            break

        # Diversity-preserving pruning: bucket by (x//48, y//32, lives) keeping best per bucket
        candidates.sort(key=lambda n: n.score, reverse=True)
        pruned: list[BeamNode] = []
        seen_buckets: set[tuple[int, int, int]] = set()
        for n in candidates:
            bucket = (int(n.x // 48), int(n.y // 32), n.lives)
            if bucket in seen_buckets:
                continue
            seen_buckets.add(bucket)
            pruned.append(n)
            if len(pruned) >= beam_width:
                break
        if len(pruned) < beam_width:
            for n in candidates:
                if n not in pruned:
                    pruned.append(n)
                    if len(pruned) >= beam_width:
                        break
        beam = pruned

        if seg_idx % 2 == 0 or best_overall.cleared:
            elapsed = time.perf_counter() - t0
            top = beam[0]
            print(
                f"[seg {seg_idx:02d}] top x={top.x:6.1f} y={top.y:5.1f} | "
                f"best x={best_overall.x:6.1f} y={best_overall.y:5.1f} "
                f"bfs={best_overall.bfs:5.1f} lives={best_overall.lives} ticks={best_overall.ticks:4d} "
                f"cleared={best_overall.cleared} elapsed={elapsed:.1f}s ({total_sim_steps/max(elapsed,1e-6):.0f} steps/s)",
                flush=True,
            )

        if best_overall.cleared and best_overall.lives == 3:
            break
        if best_overall.ticks >= max_steps:
            break

    elapsed = time.perf_counter() - t0
    stats = {
        "search_elapsed_s": round(elapsed, 3),
        "total_sim_steps": int(total_sim_steps),
        "search_steps_per_s": round(total_sim_steps / elapsed, 1) if elapsed > 0 else 0.0,
        "beam_width": beam_width,
        "macro_horizon": macro_horizon,
        "max_steps": max_steps,
        "segments_run": seg_idx + 1 if max_segments > 0 else 0,
    }
    return best_overall.actions, stats


def validate_against_schema(replay: dict[str, Any]) -> list[str]:
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    errors: list[str] = []
    for field in schema.get("required", []):
        if field not in replay or replay[field] is None or replay[field] == "":
            errors.append(f"missing required field '{field}'")
    if replay.get("schema_version") != "1.0":
        errors.append("schema_version must be '1.0'")
    if not isinstance(replay.get("actions"), list):
        errors.append("'actions' must be a list")
    if not isinstance(replay.get("frames_or_moves"), int) or replay["frames_or_moves"] < 0:
        errors.append("'frames_or_moves' must be non-negative int")
    if not isinstance(replay.get("final_score"), (int, float)):
        errors.append("'final_score' must be numeric")
    if not isinstance(replay.get("higher_is_better"), bool):
        errors.append("'higher_is_better' must be boolean")
    h = replay.get("determinism_hash", "")
    if not isinstance(h, str) or not SHA256_RE.match(h):
        errors.append(f"invalid determinism_hash '{h}'")
    return errors


def main() -> int:
    level_id = "level-00"
    seed = 42
    max_steps = 4800

    actions, search_stats = run_beam_search(
        level_id=level_id,
        seed=seed,
        max_steps=max_steps,
        beam_width=5,
        macro_horizon=60,
        max_segments=85,
    )

    # Double-run SHA-256 verification on two fresh TrainingEnv instances
    r1 = _replay_deterministic(
        level_id=level_id,
        seed=seed,
        actions=actions,
        action_space="extended",
        max_steps=max_steps,
    )
    r2 = _replay_deterministic(
        level_id=level_id,
        seed=seed,
        actions=actions,
        action_space="extended",
        max_steps=max_steps,
    )

    if r1["determinism_hash"] != r2["determinism_hash"]:
        print(
            f"[FAIL] hash mismatch r1={r1['determinism_hash']} r2={r2['determinism_hash']}",
            file=sys.stderr,
        )
        s1, s2 = r1["snapshot"], r2["snapshot"]
        for k in sorted(set(s1) | set(s2)):
            if s1.get(k) != s2.get(k):
                print(f"  DIFF {k}: r1={s1.get(k)} | r2={s2.get(k)}", file=sys.stderr)
        return 1
    if r1["final_score"] != r2["final_score"] or r1["frames_or_moves"] != r2["frames_or_moves"]:
        print("[FAIL] metric mismatch between double runs", file=sys.stderr)
        return 1

    upstream_sha = _git_head(DEFAULT_UPSTREAM_DIR)
    bench_sha = _git_head(ROOT)
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    replay = {
        "schema_version": "1.0",
        "game_id": "ninja-game",
        "commit_sha": upstream_sha,
        "level_id": level_id,
        "rng_seed": seed,
        "tick_rate_hz": 60.0,
        "actions": actions,
        "final_score": r1["final_score"],
        "frames_or_moves": r1["frames_or_moves"],
        "metric_label": "frames",
        "higher_is_better": False,
        "determinism_hash": r1["determinism_hash"],
        "agent_id": "bfs_macro_beam_search_v2",
        "agent_tier": "search_agent",
        "verified_at": now_iso,
        "verified_double_run": True,
        "notes": (
            "Deterministic macro-block/beam search guided by a tilemap BFS distance field, "
            "roof/void awareness, and moving-platform elevator macros over "
            "tombackert/ninja-game EXTENDED_ACTIONS."
        ),
        "extra": {
            "upstream_repo": "tombackert/ninja-game",
            "upstream_license": "MIT",
            "upstream_pinned_sha": PINNED_COMMIT_SHA,
            "bench_commit_sha": bench_sha,
            "action_space": "extended",
            "fast_sim": True,
            **search_stats,
            **r1["progress"],
        },
    }

    errs = validate_against_schema(replay)
    if errs:
        print(f"[FAIL] schema errors: {errs}", file=sys.stderr)
        return 1

    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(replay, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(
        json.dumps(
            {
                "file": str(OUT_PATH.relative_to(ROOT)),
                "agent_id": replay["agent_id"],
                "level_id": level_id,
                "seed": seed,
                "frames": r1["frames_or_moves"],
                "progress": r1["progress"],
                "search_stats": search_stats,
                "determinism_hash": r1["determinism_hash"],
                "double_run_verified": True,
            },
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
