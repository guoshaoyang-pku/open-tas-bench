#!/usr/bin/env python3
"""Secondary / bonus track (`bonus_rare_solution`) 20 Hz micro-defense puzzles.

Inspired by @ClashPerfect low-budget, frame-sensitive Clash Royale defenses:
  1. ranged_vs_swarm          (Princess vs Bats analog: tiny tile + timing window)
  2. melee_noncontiguous_hole (Lumberjack vs Skeletons analog: non-contiguous frame holes)
  3. runner_two_card_combo    (2-card Hog/Ram defense analog: factored 2-card search)

Strictly isolated bonus track:
  - Does NOT modify data/, site/, harness/runner.py, or scripts/validate_submission.py.
  - Pure stdlib, deterministic 20 Hz (0.05 s/tick) simulation.
  - Computes exact exhaustive solution density directly from the simulator.
  - Compares naive brute-force traversal vs coarse-to-fine + prior-pruned solver.
  - Double-run SHA-256 verifies replays and writes submissions/runs/bonus_clash_perfect_*.json.
"""
from __future__ import annotations

import hashlib
import json
import math
import subprocess
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

TRACK = "bonus_rare_solution"
GAME_ID = "clash_perfect_micro"
TICK_RATE_HZ = 20
DT = 1.0 / TICK_RATE_HZ  # 0.05 s/tick
TOWER_POS = (9.0, 29.0)
TOWER_RADIUS = 1.5
TOWER_HP_INIT = 2500.0
SCHEMA_VERSION = "1.0"

ROOT = Path(__file__).resolve().parents[2]
RUNS_DIR = ROOT / "submissions" / "runs"
SCHEMA_PATH = ROOT / "harness" / "schema" / "replay.schema.json"


def _dist(a: tuple[float, float], b: tuple[float, float]) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def _step_toward(
    x: float, y: float, tx: float, ty: float, speed_per_tick: float
) -> tuple[float, float]:
    dx = tx - x
    dy = ty - y
    d = math.hypot(dx, dy)
    if d <= speed_per_tick or d < 1e-12:
        return tx, ty
    s = speed_per_tick / d
    return x + dx * s, y + dy * s


def _canonical_hash(payload: dict[str, Any]) -> str:
    blob = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(blob).hexdigest()


def _git_commit_sha() -> str:
    try:
        out = subprocess.check_output(
            ["git", "rev-parse", "HEAD"], cwd=ROOT, text=True, stderr=subprocess.DEVNULL
        ).strip()
        if len(out) >= 7:
            return out
    except Exception:
        pass
    return "0000000"


@dataclass(frozen=True)
class SimResult:
    won: bool
    tower_hp: float
    tower_damage: float
    enemies_alive: int
    ticks: int
    score: float
    digest_payload: dict[str, Any]
    determinism_hash: str
    actions: list[dict[str, Any]]


# ---------------------------------------------------------------------------
# Puzzle 1: ranged_vs_swarm (Princess vs Bats analog)
# ---------------------------------------------------------------------------
# Tiny (tile_x, tile_y, deploy_tick) window where a single slow splash volley
# intercepts all 5 flying bats before any bat touches the tower.

RANGED_SPACE_X = list(range(6, 13))        # 7 values: 6..12
RANGED_SPACE_Y = list(range(19, 28))       # 9 values: 19..27
RANGED_SPACE_T = list(range(0, 40))        # 40 values: 0..39
# Total search space: 7 * 9 * 40 = 2,520 exact candidates


def simulate_ranged_vs_swarm(tile_x: int, tile_y: int, deploy_tick: int) -> SimResult:
    """20 Hz deterministic simulator for Princess-analog vs 5-bat V-swarm."""
    # 5 bats in a tight V formation descending toward tower at (9.0, 29.0)
    bats = [
        {"x": 9.0, "y": 16.0, "hp": 60.0},
        {"x": 7.3, "y": 15.0, "hp": 60.0},
        {"x": 10.7, "y": 15.0, "hp": 60.0},
        {"x": 6.3, "y": 14.0, "hp": 60.0},
        {"x": 11.7, "y": 14.0, "hp": 60.0},
    ]
    bat_speed = 4.4 * DT       # 0.22 tiles/tick
    bat_reach = 1.6
    bat_dmg = 67.0
    bat_cd_max = 26            # 1.3s attack interval

    bat_cds = [0] * len(bats)

    ux, uy = float(tile_x), float(tile_y)
    deploy_time = 20           # 1.0s deploy
    u_range = 9.0
    u_splash = 1.45
    u_proj_speed = 9.0 * DT    # 0.45 tiles/tick
    u_dmg = 140.0
    u_reload = 999             # strictly one volley before bats reach tower
    u_first_hit = 8            # 0.4s first-shot windup
    u_cd = u_first_hit
    u_active = False

    # In-flight splash projectiles: (x, y, tx, ty)
    projectiles: list[list[float]] = []
    tower_hp = TOWER_HP_INIT
    events: list[tuple[int, str]] = []
    max_ticks = 140

    for tick in range(max_ticks):
        if tick == deploy_tick + deploy_time:
            u_active = True

        # 1. Defender firing logic (targets nearest alive bat in range)
        if u_active:
            if u_cd > 0:
                u_cd -= 1
            if u_cd == 0:
                in_range = [
                    (i, _dist((ux, uy), (b["x"], b["y"])))
                    for i, b in enumerate(bats)
                    if b["hp"] > 0 and _dist((ux, uy), (b["x"], b["y"])) <= u_range
                ]
                if in_range:
                    # Target bat closest to tower (most urgent) or nearest unit
                    tgt_idx = min(in_range, key=lambda p: (p[1], p[0]))[0]
                    tx, ty = bats[tgt_idx]["x"], bats[tgt_idx]["y"]
                    # Lead-free straight ballistic splash at current target coords
                    projectiles.append([ux, uy, tx, ty])
                    u_cd = u_reload
                    events.append((tick, f"fire:{round(tx,2)},{round(ty,2)}"))

        # 2. Projectile movement & splash impact
        next_proj: list[list[float]] = []
        for p in projectiles:
            px, py, tx, ty = p
            nx, ny = _step_toward(px, py, tx, ty, u_proj_speed)
            if _dist((nx, ny), (tx, ty)) <= 1e-6:
                hits = 0
                for i, b in enumerate(bats):
                    if b["hp"] > 0 and _dist((tx, ty), (b["x"], b["y"])) <= u_splash:
                        b["hp"] -= u_dmg
                        hits += 1
                events.append((tick, f"splash:{hits}"))
            else:
                next_proj.append([nx, ny, tx, ty])
        projectiles = next_proj

        # 3. Bat movement & tower attack
        alive = 0
        for i, b in enumerate(bats):
            if b["hp"] <= 0:
                continue
            alive += 1
            d_tower = _dist((b["x"], b["y"]), TOWER_POS)
            if d_tower <= bat_reach:
                if bat_cds[i] == 0:
                    tower_hp -= bat_dmg
                    bat_cds[i] = bat_cd_max
                    events.append((tick, f"thit:{i}"))
                else:
                    bat_cds[i] -= 1
            else:
                b["x"], b["y"] = _step_toward(b["x"], b["y"], TOWER_POS[0], TOWER_POS[1], bat_speed)

        if alive == 0 and not projectiles:
            break
        if tower_hp < TOWER_HP_INIT:
            # Keep running briefly to get exact damage for scoring
            if tick >= deploy_tick + deploy_time + 30:
                break

    alive = sum(1 for b in bats if b["hp"] > 0)
    dmg = round(TOWER_HP_INIT - tower_hp, 2)
    won = (dmg == 0.0 and alive == 0)
    score = round(1000.0 if won else max(0.0, 500.0 - 90.0 * alive - 1.5 * dmg), 2)
    actions = [{"tick": deploy_tick, "card": "princess_analog", "x": tile_x, "y": tile_y}]
    digest = {
        "puzzle": "ranged_vs_swarm",
        "actions": actions,
        "won": won,
        "tower_hp": round(tower_hp, 2),
        "alive": alive,
        "ticks": tick + 1,
        "events": events,
    }
    return SimResult(
        won=won,
        tower_hp=round(tower_hp, 2),
        tower_damage=dmg,
        enemies_alive=alive,
        ticks=tick + 1,
        score=score,
        digest_payload=digest,
        determinism_hash=_canonical_hash(digest),
        actions=actions,
    )


# ---------------------------------------------------------------------------
# Puzzle 2: melee_noncontiguous_hole (Lumberjack vs Skeletons analog)
# ---------------------------------------------------------------------------
# Incommensurate cadence between tower volley (16 ticks), melee swing (14 ticks),
# and mid-windup retarget reset creates genuine non-contiguous winning frame holes.

MELEE_SPACE_X = list(range(7, 12))         # 5 values: 7..11
MELEE_SPACE_Y = list(range(20, 26))        # 6 values: 20..25
MELEE_SPACE_T = list(range(0, 60))         # 60 values: 0..59
# Total search space: 5 * 6 * 60 = 1,800 exact candidates


def simulate_melee_noncontiguous_hole(tile_x: int, tile_y: int, deploy_tick: int) -> SimResult:
    """20 Hz deterministic simulator exhibiting non-contiguous winning frame holes."""
    # 5 staggered skeletons approaching tower at (9.0, 29.0)
    skeletons = [
        {"x": 9.0, "y": 20.4, "hp": 200.0, "cd": 0},
        {"x": 7.8, "y": 19.4, "hp": 200.0, "cd": 0},
        {"x": 10.2, "y": 19.0, "hp": 200.0, "cd": 0},
        {"x": 8.3, "y": 18.0, "hp": 200.0, "cd": 0},
        {"x": 9.7, "y": 17.3, "hp": 200.0, "cd": 0},
    ]
    sk_speed = 3.4 * DT        # 0.17 tiles/tick
    sk_reach = 1.65
    sk_dmg = 67.0
    sk_cd_max = 20             # 1.0s

    # Tower shoots every 16 ticks (0.8s) at nearest alive skeleton within 7.5 tiles
    tower_range = 7.5
    tower_reload = 16
    tower_cd = 6
    tower_dmg = 90.0
    tower_hp = TOWER_HP_INIT

    # Lumberjack analog: fast melee, small deploy time, retarget resets windup
    ux, uy = float(tile_x), float(tile_y)
    u_deploy = 10              # 0.5s deploy
    u_speed = 4.6 * DT         # 0.23 tiles/tick
    u_reach = 1.05
    u_aggro = 5.0
    u_reload = 14              # 0.7s swing cadence (incommensurate with tower's 16)
    u_windup = 5               # 0.25s hit windup
    u_cd = 0
    u_target: int | None = None
    u_winding = False
    u_active = False

    events: list[tuple[int, str]] = []
    max_ticks = 160

    for tick in range(max_ticks):
        if tick == deploy_tick + u_deploy:
            u_active = True

        # 1. Tower volley (targets closest skeleton in range)
        if tower_cd > 0:
            tower_cd -= 1
        if tower_cd == 0:
            in_tr = [
                (i, _dist(TOWER_POS, (s["x"], s["y"])))
                for i, s in enumerate(skeletons)
                if s["hp"] > 0 and _dist(TOWER_POS, (s["x"], s["y"])) <= tower_range
            ]
            if in_tr:
                tidx = min(in_tr, key=lambda p: (p[1], p[0]))[0]
                skeletons[tidx]["hp"] -= tower_dmg
                tower_cd = tower_reload
                events.append((tick, f"tw:{tidx}"))

        # 2. Lumberjack movement & swing (retarget mid-windup incurs reset!)
        if u_active:
            alive_idx = [i for i, s in enumerate(skeletons) if s["hp"] > 0]
            if alive_idx:
                # Re-evaluate target if dead or idle
                if u_target is None or skeletons[u_target]["hp"] <= 0:
                    in_aggro = [
                        (i, _dist((ux, uy), (skeletons[i]["x"], skeletons[i]["y"])))
                        for i in alive_idx
                    ]
                    best_i, best_d = min(in_aggro, key=lambda p: (p[1], p[0]))
                    if best_d <= u_aggro:
                        if u_winding and u_target is not None:
                            # Wasted swing + reacquire penalty (classic discrete frame hole source)
                            u_cd = u_windup + 2
                            events.append((tick, f"rst:{best_i}"))
                        u_target = best_i
                        u_winding = False
                    else:
                        u_target = None
                        u_winding = False

                if u_cd > 0:
                    u_cd -= 1

                if u_target is not None and skeletons[u_target]["hp"] > 0:
                    sx, sy = skeletons[u_target]["x"], skeletons[u_target]["y"]
                    d = _dist((ux, uy), (sx, sy))
                    if d <= u_reach:
                        if u_winding:
                            if u_cd == 0:
                                skeletons[u_target]["hp"] -= 120.0
                                events.append((tick, f"lj:{u_target}"))
                                u_winding = False
                                u_cd = u_reload - u_windup
                        elif u_cd == 0:
                            u_winding = True
                            u_cd = u_windup
                    else:
                        if u_winding:
                            # Target moved out of reach mid-swing -> reset
                            u_winding = False
                        ux, uy = _step_toward(ux, uy, sx, sy, u_speed)

        # 3. Skeleton movement & tower damage (attack tower OR block on Lumberjack)
        alive = 0
        for i, s in enumerate(skeletons):
            if s["hp"] <= 0:
                continue
            alive += 1
            d_tower = _dist((s["x"], s["y"]), TOWER_POS)
            if d_tower <= sk_reach:
                if s["cd"] == 0:
                    tower_hp -= sk_dmg
                    s["cd"] = sk_cd_max
                    events.append((tick, f"sh:{i}"))
                else:
                    s["cd"] -= 1
            else:
                # Slight lane jitter/pull toward Lumberjack if very close
                tx, ty = TOWER_POS
                if u_active and _dist((s["x"], s["y"]), (ux, uy)) <= 1.25:
                    tx, ty = ux, uy
                s["x"], s["y"] = _step_toward(s["x"], s["y"], tx, ty, sk_speed)

        if alive == 0:
            break

    alive = sum(1 for s in skeletons if s["hp"] > 0)
    dmg = round(TOWER_HP_INIT - tower_hp, 2)
    won = (dmg == 0.0 and alive == 0)
    score = round(1000.0 if won else max(0.0, 500.0 - 80.0 * alive - 2.0 * dmg), 2)
    actions = [{"tick": deploy_tick, "card": "lumberjack_analog", "x": tile_x, "y": tile_y}]
    digest = {
        "puzzle": "melee_noncontiguous_hole",
        "actions": actions,
        "won": won,
        "tower_hp": round(tower_hp, 2),
        "alive": alive,
        "ticks": tick + 1,
        "events": events,
    }
    return SimResult(
        won=won,
        tower_hp=round(tower_hp, 2),
        tower_damage=dmg,
        enemies_alive=alive,
        ticks=tick + 1,
        score=score,
        digest_payload=digest,
        determinism_hash=_canonical_hash(digest),
        actions=actions,
    )


# ---------------------------------------------------------------------------
# Puzzle 3: runner_two_card_combo (2-card Hog/Ram defense analog)
# ---------------------------------------------------------------------------
# Factored 2-card search:
#   Card 1: building lure (Cannon analog) at (x1, y1, t1)
#   Card 2: knockback/stun reset spell (Log/Snowball analog) at (y2, t2)
# Neither card alone yields 0 tower damage.

C1_X = [6, 7, 8, 9, 10, 11, 12]            # 7 values
C1_Y = [21, 22, 23, 24, 25, 26]            # 6 values
C1_T = list(range(0, 24, 2))               # 12 values: 0,2,...,22
C2_Y = [19, 21, 23, 25, 27]                # 5 values
C2_T = list(range(10, 50, 4))              # 10 values: 10,14,...,46
# Total search space: (7 * 6 * 12) * (5 * 10) = 504 * 50 = 25,200 exact combos


def simulate_runner_two_card_combo(
    c1_x: int, c1_y: int, c1_t: int, c2_y: int, c2_t: int
) -> SimResult:
    """20 Hz deterministic simulator for 2-card Hog-analog defense."""
    # Hog Rider analog spawns at (9.0, 14.0), rushes buildings then tower
    hx, hy = 9.0, 17.5
    hog_hp = 1800.0
    hog_speed = 4.2 * DT       # 0.21 tiles/tick
    hog_reach = 1.35
    hog_dmg = 260.0
    hog_cd_max = 32            # 1.6s hit speed
    hog_cd = 0
    hog_stun = 0

    # Building lure (Cannon analog)
    bx, by = float(c1_x), float(c1_y)
    b_deploy = 20              # 1.0s deploy
    b_hp = 480.0
    b_range = 5.5
    b_pull = 6.0               # pull cone radius once deployed
    b_dmg = 145.0
    b_reload = 18              # 0.9s
    b_cd = 0
    b_active = False

    # Tower shoots every 16 ticks (0.8s)
    tower_range = 7.5
    tower_reload = 16
    tower_cd = 0
    tower_dmg = 109.0
    tower_hp = TOWER_HP_INIT

    # Reset/knockback spell (Snowball/Log analog)
    s_delay = 6                # 0.3s cast/travel delay
    s_radius = 2.4
    s_push = 2.1
    s_stun = 14                # 0.7s stun + retarget reset
    s_dmg = 180.0
    s_center = (9.0, float(c2_y))

    events: list[tuple[int, str]] = []
    max_ticks = 220

    for tick in range(max_ticks):
        if tick == c1_t + b_deploy:
            b_active = True

        # Reset/knockback spell lands
        if tick == c2_t + s_delay:
            if _dist((hx, hy), s_center) <= s_radius:
                hog_hp -= s_dmg
                # Push hog straight back toward spawn (north / -y)
                hy = max(12.0, hy - s_push)
                hog_stun = max(hog_stun, s_stun)
                hog_cd = max(hog_cd, 8)
                events.append((tick, "spell_hit"))
            else:
                events.append((tick, "spell_miss"))

        if hog_hp <= 0:
            break

        # Tower attack
        if tower_cd > 0:
            tower_cd -= 1
        if tower_cd == 0 and _dist(TOWER_POS, (hx, hy)) <= tower_range:
            hog_hp -= tower_dmg
            tower_cd = tower_reload
            events.append((tick, "tw"))

        # Building attack
        if b_active and b_hp > 0:
            if b_cd > 0:
                b_cd -= 1
            if b_cd == 0 and _dist((bx, by), (hx, hy)) <= b_range:
                hog_hp -= b_dmg
                b_cd = b_reload
                events.append((tick, "bn"))

        if hog_hp <= 0:
            break

        # Hog movement / attack
        if hog_stun > 0:
            hog_stun -= 1
            continue

        target_kind = "tower"
        tx, ty = TOWER_POS
        if b_active and b_hp > 0 and _dist((hx, hy), (bx, by)) <= b_pull:
            if _dist((hx, hy), (bx, by)) < _dist((hx, hy), TOWER_POS):
                target_kind = "building"
                tx, ty = bx, by

        d = _dist((hx, hy), (tx, ty))
        if d <= hog_reach:
            if hog_cd == 0:
                if target_kind == "building":
                    b_hp -= hog_dmg
                    events.append((tick, "hb"))
                    if b_hp <= 0:
                        b_active = False
                else:
                    tower_hp -= hog_dmg
                    events.append((tick, "ht"))
                hog_cd = hog_cd_max
            else:
                hog_cd -= 1
        else:
            hx, hy = _step_toward(hx, hy, tx, ty, hog_speed)

    alive = 1 if hog_hp > 0 else 0
    dmg = round(TOWER_HP_INIT - tower_hp, 2)
    won = (dmg == 0.0 and alive == 0)
    score = round(1000.0 if won else max(0.0, 500.0 - 1.5 * dmg - 0.1 * max(0.0, hog_hp)), 2)
    actions = [
        {"tick": c1_t, "card": "cannon_analog", "x": c1_x, "y": c1_y},
        {"tick": c2_t, "card": "snowball_reset_analog", "x": 9, "y": c2_y},
    ]
    digest = {
        "puzzle": "runner_two_card_combo",
        "actions": actions,
        "won": won,
        "tower_hp": round(tower_hp, 2),
        "hog_hp": round(max(0.0, hog_hp), 2),
        "ticks": tick + 1,
        "events": events,
    }
    return SimResult(
        won=won,
        tower_hp=round(tower_hp, 2),
        tower_damage=dmg,
        enemies_alive=alive,
        ticks=tick + 1,
        score=score,
        digest_payload=digest,
        determinism_hash=_canonical_hash(digest),
        actions=actions,
    )


# ---------------------------------------------------------------------------
# Search spaces & solvers: naive brute force vs coarse-to-fine + prior-pruned
# ---------------------------------------------------------------------------

def _iter_ranged_space() -> list[tuple[int, int, int]]:
    return [
        (x, y, t)
        for x in RANGED_SPACE_X
        for y in RANGED_SPACE_Y
        for t in RANGED_SPACE_T
    ]


def _iter_melee_space() -> list[tuple[int, int, int]]:
    return [
        (x, y, t)
        for x in MELEE_SPACE_X
        for y in MELEE_SPACE_Y
        for t in MELEE_SPACE_T
    ]


def _iter_runner_space() -> list[tuple[int, int, int, int, int]]:
    return [
        (x1, y1, t1, y2, t2)
        for x1 in C1_X
        for y1 in C1_Y
        for t1 in C1_T
        for y2 in C2_Y
        for t2 in C2_T
    ]


def _find_noncontiguous_tick_holes(
    winning_by_xy: dict[tuple[int, int], list[int]]
) -> list[dict[str, Any]]:
    """Detect (x, y) slices with >= 2 disconnected winning tick islands."""
    holes: list[dict[str, Any]] = []
    for (x, y), ticks in sorted(winning_by_xy.items()):
        ts = sorted(set(ticks))
        if len(ts) < 2:
            continue
        islands: list[list[int]] = []
        for t in ts:
            if not islands or t > islands[-1][-1] + 1:
                islands.append([t])
            else:
                islands[-1].append(t)
        if len(islands) >= 2:
            holes.append({
                "x": x,
                "y": y,
                "num_islands": len(islands),
                "winning_ticks": ts,
                "islands": [[a[0], a[-1]] for a in islands],
            })
    holes.sort(key=lambda h: (-h["num_islands"], h["x"], h["y"]))
    return holes


def _brute_force_solve(
    space: list[tuple[int, ...]], sim_fn: Callable[..., SimResult]
) -> tuple[tuple[int, ...] | None, SimResult | None, int]:
    """Naive lexicographic brute-force traversal stopping at first win."""
    evals = 0
    best_params: tuple[int, ...] | None = None
    best_res: SimResult | None = None
    for params in space:
        res = sim_fn(*params)
        evals += 1
        if best_res is None or res.score > best_res.score:
            best_params, best_res = params, res
        if res.won:
            return params, res, evals
    return best_params, best_res, evals


def _smart_solve_ranged() -> tuple[tuple[int, ...] | None, SimResult | None, int]:
    """Coarse-to-fine + symmetry/intercept-prior solver for ranged_vs_swarm."""
    evals = 0
    # Prior: center lane x near 9, intercept y in mid-backfield, coarse stride 4 in t
    xs = sorted(RANGED_SPACE_X, key=lambda x: abs(x - 9))
    ys = sorted(RANGED_SPACE_Y, key=lambda y: abs(y - 23))
    coarse_ts = list(range(0, 40, 4))
    seen: set[tuple[int, int, int]] = set()
    scored: list[tuple[float, tuple[int, int, int]]] = []
    best_params: tuple[int, int, int] | None = None
    best_res: SimResult | None = None

    # Stage 1: coarse grid ordered by geometric prior
    for x in xs:
        if abs(x - 9) > 2:
            continue
        for y in ys:
            for t in coarse_ts:
                p = (x, y, t)
                seen.add(p)
                res = simulate_ranged_vs_swarm(*p)
                evals += 1
                if best_res is None or res.score > best_res.score:
                    best_params, best_res = p, res
                if res.won:
                    return p, res, evals
                scored.append((res.score, p))

    # Stage 2: refine local neighborhood around top coarse anchors
    scored.sort(key=lambda item: -item[0])
    for _, (cx, cy, ct) in scored[:12]:
        for dx in (0, -1, 1):
            for dy in (0, -1, 1):
                for dt in range(-3, 4):
                    p = (cx + dx, cy + dy, ct + dt)
                    if p in seen:
                        continue
                    if p[0] not in RANGED_SPACE_X or p[1] not in RANGED_SPACE_Y or p[2] not in RANGED_SPACE_T:
                        continue
                    seen.add(p)
                    res = simulate_ranged_vs_swarm(*p)
                    evals += 1
                    if best_res is None or res.score > best_res.score:
                        best_params, best_res = p, res
                    if res.won:
                        return p, res, evals
    return best_params, best_res, evals


def _smart_solve_melee() -> tuple[tuple[int, ...] | None, SimResult | None, int]:
    """Coarse-to-fine + tower-cadence-aware solver for melee_noncontiguous_hole."""
    evals = 0
    xs = sorted(MELEE_SPACE_X, key=lambda x: abs(x - 9))
    ys = sorted(MELEE_SPACE_Y, key=lambda y: abs(y - 23))
    coarse_ts = list(range(0, 60, 5))
    seen: set[tuple[int, int, int]] = set()
    scored: list[tuple[float, tuple[int, int, int]]] = []
    best_params: tuple[int, int, int] | None = None
    best_res: SimResult | None = None

    for x in xs[:3]:
        for y in ys:
            for t in coarse_ts:
                p = (x, y, t)
                seen.add(p)
                res = simulate_melee_noncontiguous_hole(*p)
                evals += 1
                if best_res is None or res.score > best_res.score:
                    best_params, best_res = p, res
                if res.won:
                    return p, res, evals
                scored.append((res.score, p))

    # Fine-scan around top anchors (necessary because of non-contiguous frame holes!)
    scored.sort(key=lambda item: -item[0])
    for _, (cx, cy, ct) in scored[:10]:
        for dt in range(-4, 5):
            for dx in (0, -1, 1):
                for dy in (0, -1, 1):
                    p = (cx + dx, cy + dy, ct + dt)
                    if p in seen:
                        continue
                    if p[0] not in MELEE_SPACE_X or p[1] not in MELEE_SPACE_Y or p[2] not in MELEE_SPACE_T:
                        continue
                    seen.add(p)
                    res = simulate_melee_noncontiguous_hole(*p)
                    evals += 1
                    if best_res is None or res.score > best_res.score:
                        best_params, best_res = p, res
                    if res.won:
                        return p, res, evals
    return best_params, best_res, evals


def _smart_solve_runner() -> tuple[tuple[int, ...] | None, SimResult | None, int]:
    """Factored coarse-to-fine + pull-cone prior solver for runner_two_card_combo."""
    evals = 0
    best_params: tuple[int, int, int, int, int] | None = None
    best_res: SimResult | None = None
    seen: set[tuple[int, int, int, int, int]] = set()

    # Stage 1: coarse factored scan over pull-cone building placements + mid-lane reset probe
    # Prior: Hog travels straight down x=9, so pull-cone center y1 in [21..25], |x1-9|<=2.
    c1_best: dict[tuple[int, int, int], float] = {}
    probe_c2 = [(25, 34), (23, 26), (25, 30)]
    for x1 in sorted(C1_X, key=lambda v: abs(v - 9)):
        if abs(x1 - 9) > 2:
            continue
        for y1 in (23, 22, 24, 21, 25):
            for t1 in (8, 12, 16, 4, 0, 20):
                top_s = -1.0
                for y2, t2 in probe_c2:
                    p = (x1, y1, t1, y2, t2)
                    seen.add(p)
                    res = simulate_runner_two_card_combo(*p)
                    evals += 1
                    if best_res is None or res.score > best_res.score:
                        best_params, best_res = p, res
                    if res.won:
                        return p, res, evals
                    if res.score > top_s:
                        top_s = res.score
                c1_best[(x1, y1, t1)] = top_s

    # Stage 2: refine card-2 timing/position and local t1 around top card-1 anchors
    ranked_c1 = sorted(c1_best.items(), key=lambda item: -item[1])
    for (x1, y1, t1), _ in ranked_c1[:10]:
        for t1_off in (0, 2, -2):
            tt1 = t1 + t1_off
            if tt1 not in C1_T:
                continue
            for y2 in sorted(C2_Y, key=lambda v: abs(v - 25)):
                for t2 in C2_T:
                    p = (x1, y1, tt1, y2, t2)
                    if p in seen:
                        continue
                    seen.add(p)
                    res = simulate_runner_two_card_combo(*p)
                    evals += 1
                    if best_res is None or res.score > best_res.score:
                        best_params, best_res = p, res
                    if res.won:
                        return p, res, evals
    return best_params, best_res, evals


def _validate_replay_dict(replay: dict[str, Any]) -> None:
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    for field in schema["required"]:
        if field not in replay or replay[field] in (None, ""):
            raise ValueError(f"Missing required schema field: {field}")
    if replay["schema_version"] != "1.0":
        raise ValueError("schema_version must be '1.0'")
    if not isinstance(replay["determinism_hash"], str) or not replay["determinism_hash"].startswith("sha256:"):
        raise ValueError("Invalid determinism_hash")
    if len(replay["determinism_hash"]) != 7 + 64:
        raise ValueError("determinism_hash must be sha256:<64 hex>")


def _double_run_and_save(
    puzzle_id: str,
    agent_id: str,
    params: tuple[int, ...],
    sim_fn: Callable[..., SimResult],
    commit_sha: str,
    evals_to_first: int,
    total_space: int,
    exact_wins: int,
    extra_meta: dict[str, Any],
) -> dict[str, Any]:
    r1 = sim_fn(*params)
    r2 = sim_fn(*params)
    if r1.determinism_hash != r2.determinism_hash:
        raise RuntimeError(f"Determinism mismatch on {puzzle_id}/{agent_id}!")

    verified_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    density = exact_wins / total_space if total_space else 0.0
    replay: dict[str, Any] = {
        "schema_version": SCHEMA_VERSION,
        "game_id": GAME_ID,
        "commit_sha": commit_sha,
        "level_id": puzzle_id,
        "rng_seed": 0,
        "tick_rate_hz": TICK_RATE_HZ,
        "actions": r1.actions,
        "final_score": float(r1.score),
        "frames_or_moves": int(r1.ticks),
        "metric_label": "score",
        "higher_is_better": True,
        "determinism_hash": r1.determinism_hash,
        "agent_id": agent_id,
        "verified_at": verified_at,
        "verified_double_run": True,
        "notes": (
            f"Bonus track ({TRACK}) 20 Hz puzzle '{puzzle_id}' solved by {agent_id}. "
            f"evals={evals_to_first}/{total_space}, exact_wins={exact_wins} ({density:.4%})."
        ),
        "extra": {
            "track": TRACK,
            "puzzle_id": puzzle_id,
            "won": r1.won,
            "tower_hp": r1.tower_hp,
            "tower_damage": r1.tower_damage,
            "enemies_alive": r1.enemies_alive,
            "evaluations_to_first_solution": evals_to_first,
            "total_search_space": total_space,
            "exact_winning_count": exact_wins,
            "solution_density": round(density, 6),
            **extra_meta,
        },
    }
    _validate_replay_dict(replay)
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    out_path = RUNS_DIR / f"bonus_clash_perfect_{puzzle_id}_{agent_id}.json"
    out_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
    return {"file": str(out_path.relative_to(ROOT)), "replay": replay}


def run_all() -> dict[str, Any]:
    commit_sha = _git_commit_sha()
    puzzles = [
        ("ranged_vs_swarm", _iter_ranged_space(), simulate_ranged_vs_swarm, _smart_solve_ranged),
        ("melee_noncontiguous_hole", _iter_melee_space(), simulate_melee_noncontiguous_hole, _smart_solve_melee),
        ("runner_two_card_combo", _iter_runner_space(), simulate_runner_two_card_combo, _smart_solve_runner),
    ]
    report: dict[str, Any] = {"track": TRACK, "tick_rate_hz": TICK_RATE_HZ, "puzzles": {}}

    for puzzle_id, space, sim_fn, smart_fn in puzzles:
        total_space = len(space)
        winning_params: list[tuple[int, ...]] = []
        winning_by_xy: dict[tuple[int, int], list[int]] = {}
        for params in space:
            res = sim_fn(*params)
            if res.won:
                winning_params.append(params)
                if len(params) == 3:
                    winning_by_xy.setdefault((params[0], params[1]), []).append(params[2])
        exact_wins = len(winning_params)
        density = exact_wins / total_space if total_space else 0.0

        extra_meta: dict[str, Any] = {}
        if puzzle_id == "melee_noncontiguous_hole":
            holes = _find_noncontiguous_tick_holes(winning_by_xy)
            extra_meta["noncontiguous_hole_count"] = len(holes)
            extra_meta["noncontiguous_hole_examples"] = holes[:5]

        b_params, b_res, b_evals = _brute_force_solve(space, sim_fn)
        s_params, s_res, s_evals = smart_fn()
        assert b_params is not None and s_params is not None

        b_saved = _double_run_and_save(
            puzzle_id, "naive_bruteforce_baseline", b_params, sim_fn,
            commit_sha, b_evals, total_space, exact_wins, extra_meta,
        )
        s_saved = _double_run_and_save(
            puzzle_id, "coarse_to_fine_prior_solver", s_params, sim_fn,
            commit_sha, s_evals, total_space, exact_wins, extra_meta,
        )

        report["puzzles"][puzzle_id] = {
            "total_search_space": total_space,
            "exact_winning_count": exact_wins,
            "solution_density": round(density, 6),
            "baseline": {
                "won": bool(b_res and b_res.won),
                "evaluations_to_first_solution": b_evals,
                "params": list(b_params),
                "determinism_hash": b_saved["replay"]["determinism_hash"],
                "file": b_saved["file"],
            },
            "smart_solver": {
                "won": bool(s_res and s_res.won),
                "evaluations_to_first_solution": s_evals,
                "params": list(s_params),
                "determinism_hash": s_saved["replay"]["determinism_hash"],
                "file": s_saved["file"],
            },
            "speedup_x": round(b_evals / s_evals, 2) if s_evals else 0.0,
            **extra_meta,
        }

    return report


def main() -> int:
    report = run_all()
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
