#!/usr/bin/env python3
"""v2 TAS polish solver for ext_py_ghostline_racer (Ghostline2DRacerRL).

Focuses on three major improvements over v1 (298 ticks / 4.951597s):
1. Inner-wall hugging racing line with boost-pad targeting (inner perimeter is
   ~1818px vs ~2586px driven in v1).
2. Always-on max-speed throttle (650 px/s cap, not v1's 580 px/s cruise) and
   surgical drift-entry / drift-release timing (avoiding handbrake scrub where
   normal grip can hold the apex).
3. Multi-worker direct action-window polish using Simulation.snapshot/restore
   with strict zero-wall-contact enforcement (wall_hits == 0, wall_scrape_time == 0.0).
"""

from __future__ import annotations

import argparse
import json
import math
import multiprocessing as mp
import random
import sys
import time
from pathlib import Path
from typing import Any, Sequence

from adapter import (
    COMMIT_SHA,
    DEFAULT_TRACK_ID,
    GAME_ID,
    TICK_RATE_HZ,
    _serialize_action,
    _to_action,
    _wrap_angle,
    build_submission_payload,
    double_run_verify,
    ensure_repo_on_path,
)

# Globals initialized per worker process
_WORKER_REPO_DIR: str = ""
_WORKER_TRACK_ID: str = ""
_WORKER_SEED: int = 42


def _init_worker(repo_dir: str, track_id: str, seed: int) -> None:
    global _WORKER_REPO_DIR, _WORKER_TRACK_ID, _WORKER_SEED
    _WORKER_REPO_DIR = repo_dir
    _WORKER_TRACK_ID = track_id
    _WORKER_SEED = seed
    ensure_repo_on_path(repo_dir)


def _point_to_seg_dist(px: float, py: float, x1: float, y1: float, x2: float, y2: float) -> float:
    dx = x2 - x1
    dy = y2 - y1
    l2 = dx * dx + dy * dy
    if l2 <= 1e-12:
        return math.hypot(px - x1, py - y1)
    t = max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / l2))
    return math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))


def _min_wall_dist(px: float, py: float, walls: Sequence[Any]) -> float:
    best = math.inf
    for w in walls:
        d = _point_to_seg_dist(px, py, w.x1, w.y1, w.x2, w.y2)
        if d < best:
            best = d
    return best


def _build_inner_line(track: Any, offset_px: float = 22.0, smooth_iters: int = 6) -> list[tuple[float, float]]:
    """Build a closed inner-hugging racing line offset outward from surface_inner."""
    inner = list(track.surface_inner)
    outer = list(track.surface_outer)
    n = len(inner)
    pts: list[tuple[float, float]] = []
    for i in range(n):
        ix, iy = inner[i]
        ox, oy = outer[i]
        dx = ox - ix
        dy = oy - iy
        d = math.hypot(dx, dy)
        if d > 1e-6:
            frac = min(0.85, max(0.05, offset_px / d))
            pts.append((ix + dx * frac, iy + dy * frac))
        else:
            pts.append((ix, iy))

    # Light Laplacian smoothing while keeping points clear of the inner wall
    for _ in range(smooth_iters):
        new_pts: list[tuple[float, float]] = []
        for i in range(n):
            px0, py0 = pts[(i - 1) % n]
            px1, py1 = pts[i]
            px2, py2 = pts[(i + 1) % n]
            sx = 0.22 * px0 + 0.56 * px1 + 0.22 * px2
            sy = 0.22 * py0 + 0.56 * py1 + 0.22 * py2
            if _min_wall_dist(sx, sy, track.walls) >= offset_px * 0.82:
                new_pts.append((sx, sy))
            else:
                new_pts.append((px1, py1))
        pts = new_pts
    return pts


def _subdivide_closed(line: Sequence[tuple[float, float]], subdiv: int = 4) -> list[tuple[float, float]]:
    n = len(line)
    out: list[tuple[float, float]] = []
    for i in range(n):
        x0, y0 = line[i]
        x1, y1 = line[(i + 1) % n]
        for k in range(subdiv):
            t = k / subdiv
            out.append((x0 + t * (x1 - x0), y0 + t * (y1 - y0)))
    return out


def _nearest_idx(px: float, py: float, pts: Sequence[tuple[float, float]], hint: int = -1, win: int = 24) -> int:
    n = len(pts)
    best_i = 0 if hint < 0 else (hint % n)
    best_d2 = math.inf
    if hint < 0:
        for i in range(n):
            dx = px - pts[i][0]
            dy = py - pts[i][1]
            d2 = dx * dx + dy * dy
            if d2 < best_d2:
                best_d2 = d2
                best_i = i
    else:
        for d in range(-win, win + 1):
            i = (hint + d) % n
            dx = px - pts[i][0]
            dy = py - pts[i][1]
            d2 = dx * dx + dy * dy
            if d2 < best_d2:
                best_d2 = d2
                best_i = i
    return best_i


def _rollout_inner_pursuit(
    sim: Any,
    track: Any,
    dense_line: Sequence[tuple[float, float]],
    ActionCls: Any,
    seed: int,
    *,
    lookahead_pts: int,
    kp: float,
    kd: float,
    drift_err: float,
    drift_min_spd: float,
    drift_release_err: float,
    brake_err: float,
    brake_amt: float,
    hit_pad0: bool,
    hit_pad1: bool,
    cruise: float = 999.0,
    max_steps: int = 340,
) -> tuple[bool, int, float, int, float, list[list[Any]]]:
    sim.reset(track=track, seed=seed)
    n = len(dense_line)
    # Start near spawn
    idx = _nearest_idx(sim.world.car.px, sim.world.car.py, dense_line, hint=-1)
    prev_err = 0.0
    drifting_state = False
    actions: list[list[Any]] = []
    pads = track.boost_pads

    for _ in range(max_steps):
        w = sim.world
        car = w.car
        idx = _nearest_idx(car.px, car.py, dense_line, hint=idx, win=18)
        target = dense_line[(idx + lookahead_pts) % n]

        # Optional boost-pad steering pull when pad is close and not yet hit
        if hit_pad0 and len(pads) > 0 and w.boosts_used == 0:
            p0 = pads[0]
            # Aim toward inner-top corner of pad 0 (shortest path that still overlaps)
            px_t = 0.5 * (p0.x1 + p0.x2)
            py_t = p0.y1 + 16.0
            if 260.0 <= car.px <= 560.0 and car.py > 480.0:
                target = (px_t, py_t)
        elif hit_pad1 and len(pads) > 1 and w.boosts_used < 2:
            p1 = pads[1]
            if car.px >= 780.0 and car.py >= 430.0:
                target = (p1.x1 + 12.0, p1.y1 + 30.0)

        desired = math.atan2(target[1] - car.py, target[0] - car.px)
        err = _wrap_angle(desired - car.heading)
        derr = err - prev_err
        prev_err = err
        steer = max(-1.0, min(1.0, kp * err + kd * derr))

        # Hysteresis drift logic
        if drifting_state:
            if abs(err) <= drift_release_err or car.speed < drift_min_spd:
                drifting_state = False
        else:
            if abs(err) >= drift_err and car.speed >= drift_min_spd:
                drifting_state = True

        drift = drifting_state
        if abs(err) > brake_err and not drift:
            throttle = 0.0
            brake = brake_amt
        elif car.speed > cruise and not drift:
            throttle = 0.0
            brake = 0.0
        else:
            throttle = 1.0
            brake = 0.0

        sact = _serialize_action(throttle, brake, steer, drift)
        actions.append(sact)
        w = sim.step(_to_action(sact, ActionCls))
        if w.wall_hits > 0 or w.wall_scrape_time > 0.0:
            break
        if w.run.finished:
            break

    w = sim.world
    r = w.run
    if r.finished and r.valid and w.wall_hits == 0 and w.wall_scrape_time == 0.0:
        lt = (r.lap_ticks - (1.0 - r.finish_fraction)) / TICK_RATE_HZ
        return True, r.lap_ticks, lt, w.wall_hits, w.wall_scrape_time, actions
    return False, 999999, math.inf, w.wall_hits, w.wall_scrape_time, actions


def _sweep_chunk(params_chunk: list[dict[str, Any]]) -> tuple[int, float, list[list[Any]], dict[str, Any] | None]:
    from momentum_lab.config import CAR
    from momentum_lab.core.action import Action
    from momentum_lab.core.sim import Simulation
    from momentum_lab.tracks.loader import load_track_by_id

    track = load_track_by_id(_WORKER_TRACK_ID)
    sim = Simulation(CAR)
    line_cache: dict[tuple[float, int], list[tuple[float, float]]] = {}

    best_key = (999999, math.inf)
    best_acts: list[list[Any]] = []
    best_cfg: dict[str, Any] | None = None

    for p in params_chunk:
        lk = (p["offset"], p["smooth"])
        if lk not in line_cache:
            base_line = _build_inner_line(track, offset_px=p["offset"], smooth_iters=p["smooth"])
            line_cache[lk] = _subdivide_closed(base_line, subdiv=4)
        dense = line_cache[lk]

        ok, ticks, lt, hits, scrape, acts = _rollout_inner_pursuit(
            sim,
            track,
            dense,
            Action,
            _WORKER_SEED,
            lookahead_pts=p["lookahead"],
            kp=p["kp"],
            kd=p["kd"],
            drift_err=p["drift_err"],
            drift_min_spd=p["drift_min_spd"],
            drift_release_err=p["drift_release_err"],
            brake_err=p["brake_err"],
            brake_amt=p["brake_amt"],
            hit_pad0=p["hit_pad0"],
            hit_pad1=p["hit_pad1"],
            cruise=p.get("cruise", 999.0),
            max_steps=320,
        )
        if ok and hits == 0 and scrape == 0.0 and (ticks, lt) < best_key:
            best_key = (ticks, lt)
            best_acts = acts
            best_cfg = p

    return best_key[0], best_key[1], best_acts, best_cfg


def _record_snaps(sim: Any, track: Any, seed: int, actions: Sequence[Sequence[Any]], ActionCls: Any) -> list[Any]:
    sim.reset(track=track, seed=seed)
    snaps = [sim.snapshot()]
    for sact in actions:
        w = sim.step(_to_action(sact, ActionCls))
        snaps.append(sim.snapshot())
        if w.run.finished:
            break
    return snaps


def _eval_from_snap(
    sim: Any,
    snap: Any,
    actions: Sequence[Sequence[Any]],
    start_idx: int,
    max_ticks: int,
    ActionCls: Any,
) -> tuple[bool, int, float, int, float]:
    sim.restore(snap)
    for i in range(start_idx, len(actions)):
        w = sim.step(_to_action(actions[i], ActionCls))
        if w.wall_hits > 0 or w.wall_scrape_time > 0.0:
            return False, 999999, math.inf, w.wall_hits, w.wall_scrape_time
        if w.run.finished and w.run.valid:
            lt = (w.run.lap_ticks - (1.0 - w.run.finish_fraction)) / TICK_RATE_HZ
            return True, w.run.lap_ticks, lt, w.wall_hits, w.wall_scrape_time
        if w.tick > max_ticks:
            return False, 999999, math.inf, w.wall_hits, w.wall_scrape_time
    return False, 999999, math.inf, sim.world.wall_hits, sim.world.wall_scrape_time


def _mutate_batch(args: tuple[list[list[Any]], int, int, float, float]) -> tuple[int, float, list[list[Any]], str]:
    base_actions, batch_iters, rng_seed, frac, best_lt_cap = args
    from momentum_lab.config import CAR
    from momentum_lab.core.action import Action
    from momentum_lab.core.sim import Simulation
    from momentum_lab.tracks.loader import load_track_by_id

    track = load_track_by_id(_WORKER_TRACK_ID)
    sim = Simulation(CAR)
    rng = random.Random(rng_seed)

    cur_acts = [list(a) for a in base_actions]
    snaps = _record_snaps(sim, track, _WORKER_SEED, cur_acts, Action)
    last_w = sim.world
    best_ticks = last_w.run.lap_ticks if (last_w.run.finished and last_w.run.valid) else 999999
    best_lt = (
        (last_w.run.lap_ticks - (1.0 - last_w.run.finish_fraction)) / TICK_RATE_HZ
        if (last_w.run.finished and last_w.run.valid)
        else math.inf
    )
    best_tag = "none"

    for _ in range(batch_iters):
        n = len(cur_acts)
        if n < 8:
            break
        if frac < 0.35:
            win = rng.choice((10, 14, 18, 24, 32))
            sigma = 0.45
        elif frac < 0.70:
            win = rng.choice((4, 6, 8, 12, 16))
            sigma = 0.25
        else:
            win = rng.choice((1, 2, 3, 5, 8))
            sigma = 0.14

        start = rng.randrange(0, max(1, n - 2))
        end = min(n, start + win)
        cand = [list(a) for a in cur_acts]
        r = rng.random()
        tag = ""

        if r < 0.30:
            # Smooth cosine-shaped steering nudge
            amp = rng.gauss(0.0, sigma)
            L = max(1, end - start)
            for k, i in enumerate(range(start, end)):
                wgt = math.sin(math.pi * (k + 0.5) / L) if L > 2 else 1.0
                cand[i][2] = max(-1.0, min(1.0, round(cand[i][2] + amp * wgt, 4)))
            tag = "steer_bell"
        elif r < 0.50:
            # Bias steering inward (negative = CCW inner wall) and floor throttle
            amp = -abs(rng.gauss(0.0, sigma * 0.9))
            for i in range(start, end):
                cand[i][0] = 1.0
                cand[i][1] = 0.0
                cand[i][2] = max(-1.0, min(1.0, round(cand[i][2] + amp, 4)))
            tag = "inward_push"
        elif r < 0.65:
            # Toggle drift OFF (remove handbrake speed scrub)
            for i in range(start, end):
                cand[i][0] = 1.0
                cand[i][1] = 0.0
                cand[i][3] = False
            tag = "drift_off"
        elif r < 0.80:
            # Toggle drift ON with strong steer (tighter rotation into apex)
            s_val = rng.choice((-1.0, -0.9, -0.8, 1.0))
            if cand[start][2] > 0.2:
                s_val = rng.choice((1.0, 0.9))
            for i in range(start, end):
                cand[i][0] = 1.0
                cand[i][1] = 0.0
                cand[i][2] = s_val
                cand[i][3] = True
            tag = "drift_on"
        elif r < 0.90:
            # Full-steer turn window without drift
            s_val = -1.0 if cand[start][2] <= 0.0 else 1.0
            for i in range(start, end):
                cand[i][0] = 1.0
                cand[i][1] = 0.0
                cand[i][2] = s_val
                cand[i][3] = False
            tag = "full_steer_grip"
        else:
            # Time shift: delete 1 tick inside window
            if start < n - 3:
                del cand[start]
            tag = "delete_tick"

        # Eval
        snap_idx = min(start, len(snaps) - 1)
        ok, ticks, lt, hits, scrape = _eval_from_snap(
            sim, snaps[snap_idx], cand, snap_idx, best_ticks, Action
        )
        if ok and hits == 0 and scrape == 0.0 and (ticks, lt) < (best_ticks, best_lt - 1e-7):
            best_ticks = ticks
            best_lt = lt
            cur_acts = cand[:ticks + 1]
            # Trim exact finish length
            snaps = _record_snaps(sim, track, _WORKER_SEED, cur_acts, Action)
            cur_acts = cur_acts[: sim.world.tick]
            best_tag = tag

    return best_ticks, best_lt, cur_acts, best_tag


def _boundary_drift_sweep(repo_dir: str, track_id: str, seed: int, actions: list[list[Any]]) -> tuple[list[list[Any]], int]:
    """Deterministic coordinate polish on every drift-on/off segment boundary."""
    ensure_repo_on_path(repo_dir)
    from momentum_lab.config import CAR
    from momentum_lab.core.action import Action
    from momentum_lab.core.sim import Simulation
    from momentum_lab.tracks.loader import load_track_by_id

    track = load_track_by_id(track_id)
    sim = Simulation(CAR)
    cur = [list(a) for a in actions]
    improvements = 0

    def _eval_full(seq: list[list[Any]]) -> tuple[bool, int, float]:
        sim.reset(track=track, seed=seed)
        for a in seq:
            w = sim.step(_to_action(a, Action))
            if w.wall_hits > 0 or w.wall_scrape_time > 0.0:
                return False, 999999, math.inf
            if w.run.finished and w.run.valid:
                lt = (w.run.lap_ticks - (1.0 - w.run.finish_fraction)) / TICK_RATE_HZ
                return True, w.run.lap_ticks, lt
        return False, 999999, math.inf

    ok, best_ticks, best_lt = _eval_full(cur)
    if not ok:
        return cur, 0

    for pass_idx in range(3):
        changed = False
        n = len(cur)
        # 1. Try flipping drift off on every single tick where drift is currently True
        for i in range(n):
            if cur[i][3]:
                cand = [list(a) for a in cur]
                cand[i][3] = False
                ok, t, lt = _eval_full(cand)
                if ok and (t, lt) < (best_ticks, best_lt - 1e-7):
                    cur = cand[: t + 1]
                    best_ticks, best_lt = t, lt
                    improvements += 1
                    changed = True
                    n = len(cur)
        # 2. Try removing brake / forcing full throttle on every tick where brake > 0 or throttle < 1
        for i in range(len(cur)):
            if cur[i][0] < 1.0 or cur[i][1] > 0.0:
                cand = [list(a) for a in cur]
                cand[i][0] = 1.0
                cand[i][1] = 0.0
                ok, t, lt = _eval_full(cand)
                if ok and (t, lt) < (best_ticks, best_lt - 1e-7):
                    cur = cand[: t + 1]
                    best_ticks, best_lt = t, lt
                    improvements += 1
                    changed = True
        # 3. Try adding/removing small steer delta on single ticks
        if pass_idx >= 1:
            for i in range(len(cur)):
                for ds in (-0.15, 0.15):
                    s2 = max(-1.0, min(1.0, round(cur[i][2] + ds, 4)))
                    if s2 == cur[i][2]:
                        continue
                    cand = [list(a) for a in cur]
                    cand[i][2] = s2
                    ok, t, lt = _eval_full(cand)
                    if ok and (t, lt) < (best_ticks, best_lt - 1e-7):
                        cur = cand[: t + 1]
                        best_ticks, best_lt = t, lt
                        improvements += 1
                        changed = True
        if not changed:
            break

    # Trim to exact finish length
    sim.reset(track=track, seed=seed)
    exact: list[list[Any]] = []
    for a in cur:
        exact.append(a)
        w = sim.step(_to_action(a, Action))
        if w.run.finished:
            break
    return exact, improvements


def solve_v2(
    repo_dir: str,
    track_id: str,
    seed: int,
    *,
    workers: int = 16,
    opt_rounds: int = 40,
    iters_per_worker: int = 120,
    warmstart_json: str | None = None,
) -> tuple[list[list[Any]], dict[str, Any]]:
    t0 = time.monotonic()

    # Stage 1: build rich grid of inner-wall hugging pursuit + drift-entry configs
    grid: list[dict[str, Any]] = []
    for offset in (25.0, 40.0, 55.0, 72.0, 90.0):
        for smooth in (4,):
            for lookahead in (6, 9, 12, 16):
                for kp in (2.8, 3.8, 5.2):
                    for kd in (0.0, 3.0):
                        for cruise in (600.0, 650.0, 999.0):
                            for drift_err, drift_rel in ((0.30, 0.15), (0.42, 0.22), (0.58, 0.28), (9.0, 0.0)):
                                grid.append({
                                    "offset": offset,
                                    "smooth": smooth,
                                    "lookahead": lookahead,
                                    "kp": kp,
                                    "kd": kd,
                                    "cruise": cruise,
                                    "drift_err": drift_err,
                                    "drift_min_spd": 320.0,
                                    "drift_release_err": drift_rel,
                                    "brake_err": 0.9,
                                    "brake_amt": 0.6,
                                    "hit_pad0": False,
                                    "hit_pad1": False,
                                })

    # Chunk grid for workers
    chunk_size = max(1, (len(grid) + workers - 1) // workers)
    chunks = [grid[i : i + chunk_size] for i in range(0, len(grid), chunk_size)]

    print(f"[seed={seed}] Stage 1: sweeping {len(grid)} inner-line configs across {workers} workers...", flush=True)
    with mp.Pool(processes=workers, initializer=_init_worker, initargs=(repo_dir, track_id, seed)) as pool:
        results = pool.map(_sweep_chunk, chunks)

        best_ticks = 999999
        best_lt = math.inf
        best_actions: list[list[Any]] = []
        best_cfg: dict[str, Any] | None = None
        for t, lt, acts, cfg in results:
            if (t, lt) < (best_ticks, best_lt):
                best_ticks, best_lt, best_actions, best_cfg = t, lt, acts, cfg

        if warmstart_json:
            ws_data = json.loads(Path(warmstart_json).read_text(encoding="utf-8"))
            ws_res, ws_ok = double_run_verify(repo_dir, track_id, seed, ws_data["actions"])
            if ws_ok and ws_res.completed and ws_res.valid and ws_res.wall_hits == 0 and ws_res.wall_scrape_time == 0.0:
                if (ws_res.lap_ticks, ws_res.lap_time) < (best_ticks, best_lt):
                    best_ticks, best_lt, best_actions = ws_res.lap_ticks, ws_res.lap_time, ws_res.actions
                    best_cfg = {"source": f"warmstart_json:{Path(warmstart_json).name}"}

        stage1_ticks, stage1_lt = best_ticks, best_lt
        print(
            f"[seed={seed}] Stage 1 best: ticks={stage1_ticks} lap_time={stage1_lt:.6f}s "
            f"elapsed={time.monotonic()-t0:.1f}s cfg={best_cfg}",
            flush=True,
        )

        # Stage 2: parallel direct action-window mutation polish
        stage2_improvements = 0
        tag_counts: dict[str, int] = {}
        for rnd in range(opt_rounds):
            frac = rnd / max(1, opt_rounds)
            tasks = [
                (best_actions, iters_per_worker, seed * 100000 + rnd * 100 + w_id, frac, best_lt)
                for w_id in range(workers)
            ]
            batch_res = pool.map(_mutate_batch, tasks)
            improved = False
            for t, lt, acts, tag in batch_res:
                if (t, lt) < (best_ticks, best_lt - 1e-7):
                    best_ticks, best_lt, best_actions = t, lt, acts
                    improved = True
                    tag_counts[tag] = tag_counts.get(tag, 0) + 1
            if improved:
                stage2_improvements += 1
                print(
                    f"[seed={seed}]   round {rnd+1:02d}/{opt_rounds}: NEW BEST ticks={best_ticks} "
                    f"lap_time={best_lt:.6f}s elapsed={time.monotonic()-t0:.1f}s",
                    flush=True,
                )

    stage2_ticks, stage2_lt = best_ticks, best_lt

    # Stage 3: deterministic single-tick drift/throttle/steer boundary polish
    print(f"[seed={seed}] Stage 3: deterministic boundary polish...", flush=True)
    best_actions, stage3_imps = _boundary_drift_sweep(repo_dir, track_id, seed, best_actions)
    res_check, _ = double_run_verify(repo_dir, track_id, seed, best_actions)
    print(
        f"[seed={seed}] Stage 3 done: ticks={res_check.lap_ticks} lap_time={res_check.lap_time:.6f}s "
        f"hits={res_check.wall_hits} scrape={res_check.wall_scrape_time:.6f}s "
        f"boosts={res_check.boosts_used} drift={res_check.drift_time:.4f}s "
        f"dist={res_check.path_distance:.1f} imps={stage3_imps} total={time.monotonic()-t0:.1f}s",
        flush=True,
    )

    meta = {
        "controller": "tas_v2_inner_line_polish",
        "warmstart_config": best_cfg,
        "stage1_configs_swept": len(grid),
        "stage1_ticks": stage1_ticks,
        "stage1_lap_time": round(stage1_lt, 6),
        "stage2_opt_rounds": opt_rounds,
        "stage2_workers": workers,
        "stage2_round_improvements": stage2_improvements,
        "stage2_tag_counts": tag_counts,
        "stage2_ticks": stage2_ticks,
        "stage2_lap_time": round(stage2_lt, 6),
        "stage3_boundary_improvements": stage3_imps,
        "opt_seconds": round(time.monotonic() - t0, 3),
    }
    return best_actions, meta


def main() -> int:
    parser = argparse.ArgumentParser(description="v2 TAS polish runner for ext_py_ghostline_racer")
    parser.add_argument(
        "--repo-dir",
        default="/tmp/open-tas-ext-batch39/mreinhofferxd-pixel__Ghostline2DRacerRL",
    )
    parser.add_argument("--track", default=DEFAULT_TRACK_ID)
    parser.add_argument("--seeds", type=int, nargs="+", default=[42, 99])
    parser.add_argument("--out-dir", default="/tmp/open-tas-ext-batch39/runs_ghostline_v2")
    parser.add_argument("--workers", type=int, default=16)
    parser.add_argument("--opt-rounds", type=int, default=40)
    parser.add_argument("--iters-per-worker", type=int, default=120)
    parser.add_argument("--agent-id", default="tas_v2_inner_line_polish")
    parser.add_argument("--warmstart-json", default=None)
    args = parser.parse_args()

    out_dir = Path(args.out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    repo_dir = str(Path(args.repo_dir).resolve())

    # Solve once per unique seed (or reuse best across seeds if physics is seed-independent? No, run each seed cleanly!)
    for seed in args.seeds:
        actions, meta = solve_v2(
            repo_dir,
            args.track,
            seed,
            workers=args.workers,
            opt_rounds=args.opt_rounds,
            iters_per_worker=args.iters_per_worker,
            warmstart_json=args.warmstart_json,
        )
        res, ok = double_run_verify(repo_dir, args.track, seed, actions)
        if not ok:
            raise RuntimeError(f"Double-run verification FAILED for seed={seed}")
        if not (res.completed and res.valid and res.wall_hits == 0 and res.wall_scrape_time == 0.0):
            raise RuntimeError(
                f"Constraint violation for seed={seed}: completed={res.completed} valid={res.valid} "
                f"hits={res.wall_hits} scrape={res.wall_scrape_time}"
            )
        notes = (
            f"mreinhofferxd-pixel/Ghostline2DRacerRL ({COMMIT_SHA}, MIT) zero-dep Python 3.10 "
            f"headless harness; double-run exact-eq verified. v2 TAS polish: inner-wall hugging "
            f"racing line + boost-pad targeting + parallel snapshot/restore direct action-window "
            f"mutation + deterministic boundary polish (strict zero wall hits/scrapes)."
        )
        payload = build_submission_payload(
            track_id=args.track,
            seed=seed,
            agent_id=args.agent_id,
            result=res,
            verified_double_run=ok,
            notes=notes,
            meta=meta,
        )
        out_path = out_dir / f"{GAME_ID}_{args.track}_s{seed}_{args.agent_id}.json"
        out_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        print(
            f"[SAVED] {out_path.name}: ticks={res.lap_ticks} lap_time={res.lap_time:.6f}s "
            f"hits={res.wall_hits} scrape={res.wall_scrape_time:.6f}s boosts={res.boosts_used} "
            f"top_speed={res.top_speed:.2f} drift={res.drift_time:.4f}s dist={res.path_distance:.1f} "
            f"det={res.determinism_hash} act={res.actions_sha256}",
            flush=True,
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
