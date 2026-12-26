#!/usr/bin/env python3
"""open-tas-bench adapter for markus-ebke/python-billiards (exact-collision 2D billiards).

Runs headlessly on Python 3.10+ stdlib via numpy_shim.py when numpy is absent.
Benchmarks:
  - baseline_straight_line: naive straight-line aim at the nearest unpotted target ball
  - tas_coarse_to_fine: deterministic angle/speed coarse-to-fine search using exact
    upstream physics lookahead
"""
from __future__ import annotations

import hashlib
import json
import math
import os
import sys
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ADAPTER_DIR = Path(__file__).resolve().parent
UPSTREAM_SRC = ADAPTER_DIR / "upstream" / "src"

# Inject pure-Python numpy shim if real numpy is not installed
try:
    import numpy as _np  # noqa: F401
    NUMPY_BACKEND = f"numpy-{_np.__version__}"
except ModuleNotFoundError:
    if str(ADAPTER_DIR) not in sys.path:
        sys.path.insert(0, str(ADAPTER_DIR))
    import numpy_shim as _np_shim

    sys.modules["numpy"] = _np_shim  # type: ignore[assignment]
    NUMPY_BACKEND = "numpy_shim (pure-stdlib)"

if str(UPSTREAM_SRC) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_SRC))

from billiards import Billiard, Disk, InfiniteWall, LineSegment  # noqa: E402

GAME_ID = "ext_py_billiards"
UPSTREAM_REPO = "https://github.com/markus-ebke/python-billiards"
COMMIT_SHA = "c2569e3acc50e91649a0c308ffc32f56b4a391ef"
LICENSE = "MIT"
METRIC_LABEL = (
    "Billiards score (1000 per target ball potted + pocket proximity bonus [0..100] "
    "- 300 scratch penalty; higher is better)"
)

TABLE_W = 2.0
TABLE_H = 1.0
TABLE_DIAG = math.hypot(TABLE_W, TABLE_H)
BALL_RADIUS = 0.0285
POCKET_RADIUS = 0.078
DT = 0.025
TICK_RATE_HZ = 40
POCKETS = (
    (0.0, 0.0),
    (TABLE_W * 0.5, 0.0),
    (TABLE_W, 0.0),
    (0.0, TABLE_H),
    (TABLE_W * 0.5, TABLE_H),
    (TABLE_W, TABLE_H),
)


@dataclass(frozen=True)
class Scenario:
    level_id: str
    difficulty: str
    description: str
    cue_pos: tuple[float, float]
    target_balls: tuple[tuple[float, float], ...]
    max_shots: int
    shot_duration: float
    disks: tuple[tuple[float, float, float], ...] = ()
    segments: tuple[tuple[tuple[float, float], tuple[float, float]], ...] = ()


SCENARIOS: tuple[Scenario, ...] = (
    Scenario(
        level_id="s01_straight_cut",
        difficulty="easy",
        description="Aligned single-ball shot straight toward the bottom-right corner pocket.",
        cue_pos=(0.60, 0.70),
        target_balls=((1.30, 0.35),),
        max_shots=1,
        shot_duration=1.8,
    ),
    Scenario(
        level_id="s02_angled_cut",
        difficulty="medium",
        description="Off-center angled cut toward bottom-right corner; direct aim misses wide.",
        cue_pos=(0.50, 0.50),
        target_balls=((1.45, 0.30),),
        max_shots=1,
        shot_duration=1.8,
    ),
    Scenario(
        level_id="s03_bank_one_cushion",
        difficulty="medium",
        description="Central disk bumper blocks direct line; requires bank or curve off cushion.",
        cue_pos=(0.40, 0.42),
        target_balls=((1.60, 0.25),),
        max_shots=1,
        shot_duration=2.2,
        disks=((1.00, 0.33, 0.11),),
    ),
    Scenario(
        level_id="s04_bumper_baffle",
        difficulty="medium",
        description="Vertical baffle blocks direct center shot; requires rail bank or high clearance.",
        cue_pos=(0.45, 0.28),
        target_balls=((1.55, 0.28),),
        max_shots=1,
        shot_duration=2.4,
        segments=(((1.00, 0.0), (1.00, 0.62)),),
    ),
    Scenario(
        level_id="s05_combo_two_ball",
        difficulty="medium",
        description="Two-ball combination setup near the right corner pocket in a single shot.",
        cue_pos=(0.35, 0.50),
        target_balls=((1.10, 0.44), (1.68, 0.20)),
        max_shots=1,
        shot_duration=2.2,
    ),
    Scenario(
        level_id="s06_cluster_multi_pot",
        difficulty="hard",
        description="Four-ball diamond cluster near the right half; 2-shot sequence maximizing pots.",
        cue_pos=(0.35, 0.50),
        target_balls=((1.32, 0.50), (1.50, 0.36), (1.50, 0.64), (1.68, 0.50)),
        max_shots=2,
        shot_duration=2.0,
    ),
    Scenario(
        level_id="s07_double_baffle_gauntlet",
        difficulty="hard",
        description="Tight double-baffle chicane blocking direct line; requires multi-bank trick shot.",
        cue_pos=(0.35, 0.22),
        target_balls=((1.68, 0.78),),
        max_shots=1,
        shot_duration=2.6,
        segments=(
            ((0.80, 0.0), (0.80, 0.68)),
            ((1.30, 0.32), (1.30, 1.0)),
        ),
    ),
    Scenario(
        level_id="s08_six_ball_spread",
        difficulty="hard",
        description="Six-ball table with central bumper disk; 2-shot sequence maximizing pots without scratch.",
        cue_pos=(0.28, 0.50),
        target_balls=(
            (0.68, 0.22),
            (0.68, 0.78),
            (1.32, 0.22),
            (1.32, 0.78),
            (1.62, 0.38),
            (1.62, 0.62),
        ),
        max_shots=2,
        shot_duration=2.0,
        disks=((1.00, 0.50, 0.075),),
    ),
)


def _sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def _make_obstacles(sc: Scenario):
    obs: list[Any] = [
        InfiniteWall((0.0, 0.0), (TABLE_W, 0.0), "right"),
        InfiniteWall((TABLE_W, 0.0), (TABLE_W, TABLE_H), "right"),
        InfiniteWall((TABLE_W, TABLE_H), (0.0, TABLE_H), "right"),
        InfiniteWall((0.0, TABLE_H), (0.0, 0.0), "right"),
    ]
    for cx, cy, r in sc.disks:
        obs.append(Disk((cx, cy), r))
    for p1, p2 in sc.segments:
        obs.append(LineSegment(p1, p2, blocked="none"))
    return obs


def _nearest_pocket_dist(x: float, y: float) -> float:
    return min(math.hypot(x - px, y - py) for px, py in POCKETS)


def _in_pocket(x: float, y: float) -> bool:
    return _nearest_pocket_dist(x, y) <= POCKET_RADIUS


def _simulate_shot(
    sc: Scenario,
    cue_pos: tuple[float, float],
    active_targets: list[tuple[int, tuple[float, float]]],
    angle_rad: float,
    speed: float,
    prev_potted: set[int],
) -> dict[str, Any]:
    """Run one exact-collision shot using upstream billiards.Billiard."""
    obstacles = _make_obstacles(sc)
    vx = math.cos(angle_rad) * speed
    vy = math.sin(angle_rad) * speed

    # Track ball ids: index 0 in sim is cue ball if not scratched
    sim_ids: list[int] = [0]
    cur_pos: dict[int, tuple[float, float]] = {0: cue_pos}
    for tid, tpos in active_targets:
        sim_ids.append(tid)
        cur_pos[tid] = tpos

    potted_this_shot: set[int] = set()
    scratched = False
    events = 0
    steps = max(1, int(round(sc.shot_duration / DT)))
    t_now = 0.0

    def build_bld(ids: list[int], positions: dict[int, tuple[float, float]], vels: dict[int, tuple[float, float]]) -> Billiard:
        bld = Billiard(obstacles=obstacles)
        for bid in ids:
            bld.add_ball(positions[bid], vels[bid], radius=BALL_RADIUS)
        return bld

    cur_vel: dict[int, tuple[float, float]] = {bid: ((vx, vy) if bid == 0 else (0.0, 0.0)) for bid in sim_ids}
    bld = build_bld(sim_ids, cur_pos, cur_vel)

    for _ in range(steps):
        ev = bld.evolve(DT)
        events += len(ev)

        removed: list[int] = []
        new_pos: dict[int, tuple[float, float]] = {}
        new_vel: dict[int, tuple[float, float]] = {}
        for idx, bid in enumerate(sim_ids):
            px, py = float(bld.balls_position[idx, 0]), float(bld.balls_position[idx, 1])
            pvx, pvy = float(bld.balls_velocity[idx, 0]), float(bld.balls_velocity[idx, 1])
            if _in_pocket(px, py):
                removed.append(bid)
                if bid == 0:
                    scratched = True
                else:
                    potted_this_shot.add(bid)
            else:
                new_pos[bid] = (px, py)
                new_vel[bid] = (pvx, pvy)

        if removed:
            for bid in removed:
                sim_ids.remove(bid)
            if not sim_ids:
                break
            cur_pos = new_pos
            cur_vel = new_vel
            bld = build_bld(sim_ids, cur_pos, cur_vel)
            # Stop early if all target balls are potted
            if not any(bid != 0 for bid in sim_ids):
                break
        else:
            cur_pos = new_pos
            cur_vel = new_vel

    all_potted = prev_potted | potted_this_shot
    remaining_targets = [(tid, cur_pos[tid]) for tid, _ in active_targets if tid not in potted_this_shot]
    next_cue = sc.cue_pos if scratched else cur_pos.get(0, sc.cue_pos)

    return {
        "next_cue": next_cue,
        "remaining_targets": remaining_targets,
        "potted_total": all_potted,
        "potted_this_shot": sorted(potted_this_shot),
        "scratched": scratched,
        "events": events,
    }


def _score_state(sc: Scenario, potted_total: set[int], remaining_targets: list[tuple[int, tuple[float, float]]], scratched: bool) -> float:
    n_potted = len(potted_total)
    n_total = len(sc.target_balls)
    if remaining_targets:
        prox_terms = [max(0.0, 1.0 - _nearest_pocket_dist(x, y) / TABLE_DIAG) for _, (x, y) in remaining_targets]
        prox_bonus = 100.0 * (sum(prox_terms) / n_total)
    else:
        prox_bonus = 100.0
    penalty = 300.0 if scratched else 0.0
    return round(1000.0 * n_potted + prox_bonus - penalty, 4)


def run_episode(sc: Scenario, actions: list[dict[str, float]]) -> dict[str, Any]:
    cue_pos = sc.cue_pos
    active_targets = [(i + 1, pos) for i, pos in enumerate(sc.target_balls)]
    potted_total: set[int] = set()
    scratched_any = False
    total_events = 0

    for act in actions:
        if not active_targets:
            break
        res = _simulate_shot(sc, cue_pos, active_targets, float(act["angle_rad"]), float(act["speed"]), potted_total)
        cue_pos = res["next_cue"]
        active_targets = res["remaining_targets"]
        potted_total = res["potted_total"]
        scratched_any = scratched_any or res["scratched"]
        total_events += res["events"]

    final_score = _score_state(sc, potted_total, active_targets, scratched_any)
    solved = (len(potted_total) == len(sc.target_balls)) and (not scratched_any)

    state_summary = {
        "potted_ids": sorted(potted_total),
        "potted_count": len(potted_total),
        "target_count": len(sc.target_balls),
        "scratched": scratched_any,
        "cue_final": [round(cue_pos[0], 6), round(cue_pos[1], 6)],
        "remaining": [[tid, round(p[0], 6), round(p[1], 6)] for tid, p in active_targets],
        "events": total_events,
        "final_score": final_score,
        "solved": solved,
    }
    return state_summary


def plan_baseline(sc: Scenario) -> list[dict[str, float]]:
    """Naive straight-line aim at nearest unpotted target ball at fixed speed."""
    actions: list[dict[str, float]] = []
    cue_pos = sc.cue_pos
    active_targets = [(i + 1, pos) for i, pos in enumerate(sc.target_balls)]
    potted_total: set[int] = set()
    speed = 2.0

    for _ in range(sc.max_shots):
        if not active_targets:
            break
        _, tpos = min(active_targets, key=lambda it: math.hypot(it[1][0] - cue_pos[0], it[1][1] - cue_pos[1]))
        angle = round(math.atan2(tpos[1] - cue_pos[1], tpos[0] - cue_pos[0]), 6)
        actions.append({"angle_rad": angle, "speed": speed})
        res = _simulate_shot(sc, cue_pos, active_targets, angle, speed, potted_total)
        cue_pos = res["next_cue"]
        active_targets = res["remaining_targets"]
        potted_total = res["potted_total"]
    return actions


def _search_best_shot(
    sc: Scenario,
    cue_pos: tuple[float, float],
    active_targets: list[tuple[int, tuple[float, float]]],
    prev_potted: set[int],
) -> tuple[float, float, int]:
    """Deterministic coarse-to-fine angle/speed search using exact upstream lookahead."""
    evals = 0
    candidates: list[tuple[float, float, float]] = []

    def eval_pair(ang: float, spd: float) -> float:
        nonlocal evals
        # Normalize angle to [-pi, pi]
        a = (ang + math.pi) % (2.0 * math.pi) - math.pi
        a = round(a, 6)
        s = round(max(1.2, min(4.8, spd)), 4)
        res = _simulate_shot(sc, cue_pos, active_targets, a, s, prev_potted)
        evals += 1
        return _score_state(sc, res["potted_total"], res["remaining_targets"], res["scratched"])

    # Stage 1: coarse uniform angle grid x 3 speeds
    n_coarse = 48
    for k in range(n_coarse):
        ang = -math.pi + (2.0 * math.pi * k) / n_coarse
        for spd in (2.2, 3.4):
            score = eval_pair(ang, spd)
            candidates.append((score, (ang + math.pi) % (2.0 * math.pi) - math.pi, spd))

    # Stage 2: analytical direct-aim fan around each active target ball
    for _, tpos in active_targets:
        base_ang = math.atan2(tpos[1] - cue_pos[1], tpos[0] - cue_pos[0])
        for offset in (-0.28, -0.18, -0.10, -0.05, -0.02, 0.0, 0.02, 0.05, 0.10, 0.18, 0.28):
            for spd in (2.2, 3.2):
                ang = base_ang + offset
                score = eval_pair(ang, spd)
                candidates.append((score, (ang + math.pi) % (2.0 * math.pi) - math.pi, spd))

    candidates.sort(key=lambda x: (-x[0], x[1], x[2]))
    best_score, best_ang, best_spd = candidates[0]

    # Stage 3: deterministic 2-round local refinement around top 5 seeds
    ang_step = 0.04
    spd_step = 0.45
    top_seeds = candidates[:5]
    for _round in range(2):
        round_best: list[tuple[float, float, float]] = []
        for sc0, a0, s0 in top_seeds:
            round_best.append((sc0, a0, s0))
            for da in (-2, -1, 1, 2):
                for ds in (-1, 0, 1):
                    ang = a0 + da * ang_step
                    spd = max(1.2, min(4.8, s0 + ds * spd_step))
                    score = eval_pair(ang, spd)
                    round_best.append((score, (ang + math.pi) % (2.0 * math.pi) - math.pi, spd))
        round_best.sort(key=lambda x: (-x[0], x[1], x[2]))
        if round_best[0][0] > best_score:
            best_score, best_ang, best_spd = round_best[0]
        top_seeds = round_best[:4]
        ang_step *= 0.25
        spd_step *= 0.4

    return round(best_ang, 6), round(best_spd, 4), evals


def plan_tas(sc: Scenario) -> tuple[list[dict[str, float]], int]:
    actions: list[dict[str, float]] = []
    cue_pos = sc.cue_pos
    active_targets = [(i + 1, pos) for i, pos in enumerate(sc.target_balls)]
    potted_total: set[int] = set()
    total_evals = 0

    for _ in range(sc.max_shots):
        if not active_targets:
            break
        ang, spd, evals = _search_best_shot(sc, cue_pos, active_targets, potted_total)
        total_evals += evals
        actions.append({"angle_rad": ang, "speed": spd})
        res = _simulate_shot(sc, cue_pos, active_targets, ang, spd, potted_total)
        cue_pos = res["next_cue"]
        active_targets = res["remaining_targets"]
        potted_total = res["potted_total"]
        if len(potted_total) == len(sc.target_balls):
            break
    return actions, total_evals


def build_replay(
    sc: Scenario,
    agent_id: str,
    agent_tier: str,
    actions: list[dict[str, float]],
    search_evals: int,
    elapsed_sec: float,
    rng_seed: int = 42,
) -> dict[str, Any]:
    # Double-run determinism verification
    run1 = run_episode(sc, actions)
    run2 = run_episode(sc, actions)
    actions_sha = _sha256_json(actions)
    state_sha1 = _sha256_json(run1)
    state_sha2 = _sha256_json(run2)
    assert state_sha1 == state_sha2, f"Non-deterministic replay on {sc.level_id}/{agent_id}"

    det_payload = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": sc.level_id,
        "rng_seed": rng_seed,
        "agent_id": agent_id,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha1,
    }
    det_hash = _sha256_json(det_payload)
    solved = bool(run1["solved"])

    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": sc.level_id,
        "rng_seed": rng_seed,
        "tick_rate_hz": TICK_RATE_HZ,
        "actions": actions,
        "final_score": run1["final_score"],
        "frames_or_moves": len(actions),
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "solved": solved,
        "determinism_hash": det_hash,
        "agent_id": agent_id,
        "verified_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z",
        "verified_double_run": True,
        "notes": (
            f"Upstream {UPSTREAM_REPO} ({LICENSE}, commit {COMMIT_SHA[:12]}). "
            f"Scenario={sc.level_id} ({sc.difficulty}), agent={agent_id}, "
            f"potted={run1['potted_count']}/{run1['target_count']}, scratched={run1['scratched']}, "
            f"solved={solved}, score={run1['final_score']}, events={run1['events']}, "
            f"backend={NUMPY_BACKEND}."
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "license": LICENSE,
            "agent_tier": agent_tier,
            "difficulty": sc.difficulty,
            "description": sc.description,
            "numpy_backend": NUMPY_BACKEND,
            "max_shots": sc.max_shots,
            "shot_duration_sec": sc.shot_duration,
            "table_size": [TABLE_W, TABLE_H],
            "ball_radius": BALL_RADIUS,
            "pocket_radius": POCKET_RADIUS,
            "potted_count": run1["potted_count"],
            "target_count": run1["target_count"],
            "potted_ids": run1["potted_ids"],
            "scratched": run1["scratched"],
            "collision_events": run1["events"],
            "cue_final": run1["cue_final"],
            "remaining_targets": run1["remaining"],
            "solved": solved,
            "search_evals": search_evals,
            "actions_sha256": actions_sha,
            "state_sha256": state_sha1,
            "replay_verified": True,
            "double_run_match": True,
            "elapsed_sec": round(elapsed_sec, 6),
        },
    }


def _run_scenario_pair(args: tuple[Scenario, str]) -> dict[str, Any]:
    sc, out_dir_s = args
    out_dir = Path(out_dir_s)
    # Baseline
    t0 = time.perf_counter()
    base_actions = plan_baseline(sc)
    base_elapsed = time.perf_counter() - t0
    base_rep = build_replay(sc, "baseline_straight_line", "baseline", base_actions, len(base_actions), base_elapsed)
    base_file = f"{GAME_ID}_{sc.level_id}_baseline_straight_line_seed42.json"
    (out_dir / base_file).write_text(json.dumps(base_rep, indent=2) + "\n", encoding="utf-8")

    # TAS
    t1 = time.perf_counter()
    tas_actions, tas_evals = plan_tas(sc)
    tas_elapsed = time.perf_counter() - t1
    tas_rep = build_replay(sc, "tas_coarse_to_fine", "tas", tas_actions, tas_evals, tas_elapsed)
    tas_file = f"{GAME_ID}_{sc.level_id}_tas_coarse_to_fine_seed42.json"
    (out_dir / tas_file).write_text(json.dumps(tas_rep, indent=2) + "\n", encoding="utf-8")

    return {
        "level_id": sc.level_id,
        "difficulty": sc.difficulty,
        "target_count": len(sc.target_balls),
        "max_shots": sc.max_shots,
        "baseline_file": base_file,
        "baseline_potted": base_rep["extra"]["potted_count"],
        "baseline_scratched": base_rep["extra"]["scratched"],
        "baseline_score": base_rep["final_score"],
        "baseline_solved": base_rep["solved"],
        "baseline_det_hash": base_rep["determinism_hash"],
        "tas_file": tas_file,
        "tas_potted": tas_rep["extra"]["potted_count"],
        "tas_scratched": tas_rep["extra"]["scratched"],
        "tas_score": tas_rep["final_score"],
        "tas_solved": tas_rep["solved"],
        "tas_evals": tas_evals,
        "tas_elapsed_sec": round(tas_elapsed, 3),
        "tas_det_hash": tas_rep["determinism_hash"],
        "double_run_match": bool(base_rep["extra"]["double_run_match"] and tas_rep["extra"]["double_run_match"]),
    }


def main() -> None:
    out_dir = Path(os.environ.get("EXT_PY_BILLIARDS_OUT", str(ADAPTER_DIR / "out_runs")))
    out_dir.mkdir(parents=True, exist_ok=True)
    summary_path = Path(os.environ.get("EXT_PY_BILLIARDS_SUMMARY", str(ADAPTER_DIR / "summary.json")))

    from concurrent.futures import ProcessPoolExecutor

    workers = int(os.environ.get("EXT_PY_BILLIARDS_WORKERS", "8"))
    with ProcessPoolExecutor(max_workers=workers) as ex:
        results = list(ex.map(_run_scenario_pair, [(sc, str(out_dir)) for sc in SCENARIOS]))
    for row in results:
        print(
            f"{row['level_id']:26s} | base={row['baseline_potted']}/{row['target_count']} ({row['baseline_score']:8.2f}, solved={row['baseline_solved']}) "
            f"| tas={row['tas_potted']}/{row['target_count']} ({row['tas_score']:8.2f}, solved={row['tas_solved']}, evals={row['tas_evals']}, {row['tas_elapsed_sec']:.2f}s)",
            flush=True,
        )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE,
        "numpy_backend": NUMPY_BACKEND,
        "scenarios_count": len(SCENARIOS),
        "runs_count": len(SCENARIOS) * 2,
        "baseline_solved": sum(1 for r in results if r["baseline_solved"]),
        "tas_solved": sum(1 for r in results if r["tas_solved"]),
        "baseline_total_potted": sum(r["baseline_potted"] for r in results),
        "tas_total_potted": sum(r["tas_potted"] for r in results),
        "total_targets": sum(r["target_count"] for r in results),
        "all_double_run_match": all(r["double_run_match"] for r in results),
        "results": results,
    }
    summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(
        f"\nDONE: base_solved={summary['baseline_solved']}/{summary['scenarios_count']} "
        f"tas_solved={summary['tas_solved']}/{summary['scenarios_count']} "
        f"base_potted={summary['baseline_total_potted']}/{summary['total_targets']} "
        f"tas_potted={summary['tas_total_potted']}/{summary['total_targets']} "
        f"double_run_all={summary['all_double_run_match']}",
        flush=True,
    )


if __name__ == "__main__":
    main()
