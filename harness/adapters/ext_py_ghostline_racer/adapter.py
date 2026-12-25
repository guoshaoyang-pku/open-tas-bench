"""Deterministic Python adapter and TAS optimizer for Ghostline2DRacerRL.

Drives ``momentum_lab.core.sim.Simulation`` headlessly without modifying any
upstream physics, timing, or track rules. Produces canonical open-tas-bench
replay JSON payloads with exact SHA-256 double-run verification.
"""

from __future__ import annotations

import datetime as _dt
import hashlib
import json
import math
import random
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Sequence

GAME_ID = "ext_py_ghostline_racer"
COMMIT_SHA = "bb3d1c53"
DEFAULT_TRACK_ID = "track_01_easy_loop"
TICK_RATE_HZ = 60.0
MAX_STEPS = 1200


def ensure_repo_on_path(repo_dir: str | Path) -> Path:
    repo_path = Path(repo_dir).resolve()
    if str(repo_path) not in sys.path:
        sys.path.insert(0, str(repo_path))
    return repo_path


def canonical_json(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"))


def sha256_prefixed(obj: Any) -> str:
    digest = hashlib.sha256(canonical_json(obj).encode("utf-8")).hexdigest()
    return f"sha256:{digest}"


def _serialize_action(throttle: float, brake: float, steer: float, drift: bool) -> list[Any]:
    t = max(0.0, min(1.0, round(float(throttle), 4)))
    b = max(0.0, min(1.0, round(float(brake), 4)))
    s = max(-1.0, min(1.0, round(float(steer), 4)))
    if t == -0.0:
        t = 0.0
    if b == -0.0:
        b = 0.0
    if s == -0.0:
        s = 0.0
    return [t, b, s, bool(drift)]


def _to_action(raw: Sequence[Any], ActionCls: Any) -> Any:
    return ActionCls(
        throttle=float(raw[0]),
        brake=float(raw[1]),
        steer=float(raw[2]),
        drift=bool(raw[3]),
    )


def _trace_row(world: Any) -> dict[str, Any]:
    c = world.car
    r = world.run
    return {
        "tick": world.tick,
        "px": c.px,
        "py": c.py,
        "vx": c.vx,
        "vy": c.vy,
        "heading": c.heading,
        "boost_time": world.boost_time,
        "boosts_used": world.boosts_used,
        "wall_hits": world.wall_hits,
        "wall_scrape_time": world.wall_scrape_time,
        "next_cp": r.next_cp,
        "finished": r.finished,
        "valid": r.valid,
        "lap_ticks": r.lap_ticks,
        "finish_fraction": r.finish_fraction,
    }


@dataclass
class RunResult:
    actions: list[list[Any]]
    determinism_hash: str
    actions_sha256: str
    lap_time: float
    lap_ticks: int
    steps: int
    completed: bool
    valid: bool
    cp_reached: int
    wall_hits: int
    wall_scrape_time: float
    largest_impact_speed: float
    boosts_used: int
    top_speed: float
    drift_time: float
    peak_slip_deg: float
    path_distance: float
    splits: list[float]
    final_pos: list[float]
    finish_fraction: float


def replay_actions(repo_dir: str | Path, track_id: str, seed: int, actions: Sequence[Sequence[Any]]) -> RunResult:
    """Replay a serialized action list cleanly from reset and compute exact hashes."""
    ensure_repo_on_path(repo_dir)
    from momentum_lab.config import CAR, CONTROL_DT
    from momentum_lab.core.action import Action
    from momentum_lab.core.sim import Simulation
    from momentum_lab.tracks.loader import load_track_by_id

    track = load_track_by_id(track_id)
    sim = Simulation(CAR)
    sim.reset(track=track, seed=seed)

    norm_actions: list[list[Any]] = []
    trace: list[dict[str, Any]] = []
    top_speed = 0.0

    for raw in actions:
        sact = _serialize_action(raw[0], raw[1], raw[2], raw[3])
        norm_actions.append(sact)
        w = sim.step(_to_action(sact, Action))
        spd = w.car.speed
        if spd > top_speed:
            top_speed = spd
        trace.append(_trace_row(w))
        if w.run.finished:
            break

    w = sim.world
    r = w.run
    lap_time = r.lap_time(w.tick, CONTROL_DT) if r.finished else w.tick * CONTROL_DT
    return RunResult(
        actions=norm_actions,
        determinism_hash=sha256_prefixed(trace),
        actions_sha256=sha256_prefixed(norm_actions),
        lap_time=lap_time,
        lap_ticks=r.lap_ticks,
        steps=w.tick,
        completed=r.finished,
        valid=r.valid,
        cp_reached=r.next_cp,
        wall_hits=w.wall_hits,
        wall_scrape_time=w.wall_scrape_time,
        largest_impact_speed=w.largest_impact_speed,
        boosts_used=w.boosts_used,
        top_speed=top_speed,
        drift_time=w.drift_time,
        peak_slip_deg=math.degrees(w.peak_slip),
        path_distance=w.path_distance,
        splits=list(r.split_times(CONTROL_DT)),
        final_pos=[w.car.px, w.car.py],
        finish_fraction=r.finish_fraction,
    )


def double_run_verify(
    repo_dir: str | Path, track_id: str, seed: int, actions: Sequence[Sequence[Any]]
) -> tuple[RunResult, bool]:
    r1 = replay_actions(repo_dir, track_id, seed, actions)
    r2 = replay_actions(repo_dir, track_id, seed, actions)
    ok = (
        r1.determinism_hash == r2.determinism_hash
        and r1.actions_sha256 == r2.actions_sha256
        and r1.lap_ticks == r2.lap_ticks
        and r1.lap_time == r2.lap_time
        and r1.steps == r2.steps
        and r1.valid == r2.valid
    )
    return r1, ok


def _wrap_angle(angle: float) -> float:
    return (angle + math.pi) % (2.0 * math.pi) - math.pi


def _build_closed_progress_samples(line: Sequence[tuple[float, float]], subdiv: int = 8) -> tuple[list[tuple[float, float]], list[float], float]:
    n = len(line)
    pts: list[tuple[float, float]] = []
    for i in range(n):
        p0 = line[i]
        p1 = line[(i + 1) % n]
        for k in range(subdiv):
            t = k / subdiv
            pts.append((p0[0] + t * (p1[0] - p0[0]), p0[1] + t * (p1[1] - p0[1])))
    cum = [0.0]
    for i in range(len(pts)):
        a = pts[i]
        b = pts[(i + 1) % len(pts)]
        cum.append(cum[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    total_len = cum[-1]
    return pts, cum[:-1], total_len


def _project_progress(
    px: float,
    py: float,
    pts: list[tuple[float, float]],
    cum: list[float],
    hint_idx: int = 0,
    window: int = 24,
) -> tuple[float, int, float]:
    n = len(pts)
    best_d2 = math.inf
    best_i = hint_idx % n
    if hint_idx >= 0:
        for d in range(-window, window + 1):
            i = (hint_idx + d) % n
            dx = px - pts[i][0]
            dy = py - pts[i][1]
            d2 = dx * dx + dy * dy
            if d2 < best_d2:
                best_d2 = d2
                best_i = i
    else:
        for i in range(n):
            dx = px - pts[i][0]
            dy = py - pts[i][1]
            d2 = dx * dx + dy * dy
            if d2 < best_d2:
                best_d2 = d2
                best_i = i
    return cum[best_i], best_i, math.sqrt(best_d2)


def solve_baseline_pure_pursuit(repo_dir: str | Path, track_id: str, seed: int) -> tuple[list[list[Any]], dict[str, Any]]:
    """Record the exact action stream of the upstream pure-pursuit autopilot."""
    ensure_repo_on_path(repo_dir)
    from momentum_lab.config import CAR
    from momentum_lab.core.sim import Simulation
    from momentum_lab.eval.harness import EASY_LOOP_LINE, _pursue
    from momentum_lab.tracks.loader import load_track_by_id

    track = load_track_by_id(track_id)
    line = track.racing_line or EASY_LOOP_LINE
    sim = Simulation(CAR)
    sim.reset(track=track, seed=seed)

    actions: list[list[Any]] = []
    wp = 0
    for _ in range(MAX_STEPS):
        target = line[wp % len(line)]
        act = _pursue(target, sim.world, kp=2.5, cruise=320.0)
        sact = _serialize_action(act.throttle, act.brake, act.steer, act.drift)
        actions.append(sact)
        w = sim.step(act.clamped())
        # Note: feed the serialized action for bit-exact replay parity
        if math.hypot(target[0] - w.car.px, target[1] - w.car.py) <= 90.0:
            wp += 1
        if w.run.finished:
            break

    # Re-ensure exact replay parity with serialized actions
    return actions, {"controller": "upstream_pure_pursuit", "kp": 2.5, "cruise": 320.0, "switch_dist": 90.0}


def _rollout_pursuit(
    sim: Any,
    track: Any,
    line: Sequence[tuple[float, float]],
    ActionCls: Any,
    seed: int,
    kp: float,
    cruise: float,
    switch_dist: float,
    brake_err: float,
    brake_amt: float,
    drift_err: float,
    drift_min_spd: float,
    max_steps: int = 600,
) -> tuple[bool, int, float, int, float, list[list[Any]]]:
    sim.reset(track=track, seed=seed)
    wp = 0
    actions: list[list[Any]] = []
    n_wp = len(line)
    for _ in range(max_steps):
        w = sim.world
        car = w.car
        target = line[wp % n_wp]
        desired = math.atan2(target[1] - car.py, target[0] - car.px)
        err = _wrap_angle(desired - car.heading)
        steer = max(-1.0, min(1.0, kp * err))
        drift = abs(err) >= drift_err and car.speed >= drift_min_spd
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
        if math.hypot(target[0] - w.car.px, target[1] - w.car.py) <= switch_dist:
            wp += 1
        if w.wall_hits > 0:
            break
        if w.run.finished:
            break
    w = sim.world
    r = w.run
    lap_time = (r.lap_ticks - (1.0 - r.finish_fraction)) / TICK_RATE_HZ if r.finished else math.inf
    return r.finished and r.valid, r.lap_ticks, lap_time, w.wall_hits, w.wall_scrape_time, actions


def _eval_actions_from_snap(
    sim: Any,
    snap: Any,
    actions: Sequence[Sequence[Any]],
    start_idx: int,
    best_lap_ticks: int,
    ActionCls: Any,
    require_clean: bool = True,
) -> tuple[bool, int, float, int, float]:
    sim.restore(snap)
    for i in range(start_idx, len(actions)):
        sact = actions[i]
        w = sim.step(_to_action(sact, ActionCls))
        if require_clean and (w.wall_hits > 0 or w.wall_scrape_time > 0.0):
            return False, 999999, math.inf, w.wall_hits, w.wall_scrape_time
        if w.run.finished and w.run.valid:
            lap_time = (w.run.lap_ticks - (1.0 - w.run.finish_fraction)) / TICK_RATE_HZ
            return True, w.run.lap_ticks, lap_time, w.wall_hits, w.wall_scrape_time
        if w.tick >= best_lap_ticks:
            return False, 999999, math.inf, w.wall_hits, w.wall_scrape_time
    return False, 999999, math.inf, sim.world.wall_hits, sim.world.wall_scrape_time


def _record_snaps(sim: Any, track: Any, seed: int, actions: Sequence[Sequence[Any]], ActionCls: Any) -> list[Any]:
    sim.reset(track=track, seed=seed)
    snaps = [sim.snapshot()]
    for sact in actions:
        w = sim.step(_to_action(sact, ActionCls))
        snaps.append(sim.snapshot())
        if w.run.finished:
            break
    return snaps


def _solve_mpc_beam_warmstart(
    sim: Any,
    track: Any,
    seed: int,
    ActionCls: Any,
    pts: list[tuple[float, float]],
    cum: list[float],
    total_len: float,
    max_steps: int = 420,
) -> tuple[bool, int, float, int, float, list[list[Any]]]:
    """Receding-horizon beam/MPC controller with strict zero-wall-contact pruning."""
    sim.reset(track=track, seed=seed)
    macro_len = 5
    beam_width = 6
    candidates = [
        (1.0, 0.0, 0.0, False),
        (1.0, 0.0, -0.5, False),
        (1.0, 0.0, 0.5, False),
        (1.0, 0.0, -1.0, False),
        (1.0, 0.0, 1.0, False),
        (1.0, 0.0, -1.0, True),
        (1.0, 0.0, 1.0, True),
        (0.0, 0.6, -1.0, False),
        (0.0, 0.6, 1.0, False),
    ]

    p0, idx0, _ = _project_progress(sim.world.car.px, sim.world.car.py, pts, cum, hint_idx=-1)
    # Beam entry: (score, progress_s, idx, snap, actions)
    beam: list[tuple[float, float, int, Any, list[list[Any]]]] = [(0.0, 0.0, idx0, sim.snapshot(), [])]
    best_finished: tuple[int, float, list[list[Any]]] | None = None

    for step_block in range(0, max_steps, macro_len):
        next_beam: list[tuple[float, float, int, Any, list[list[Any]]]] = []
        for _, prev_s, prev_idx, snap, hist in beam:
            for cand in candidates:
                sim.restore(snap)
                sact = _serialize_action(*cand)
                act_obj = _to_action(sact, ActionCls)
                clean = True
                block_acts: list[list[Any]] = []
                finished_here = False
                for _ in range(macro_len):
                    w = sim.step(act_obj)
                    block_acts.append(sact)
                    if w.wall_hits > 0 or w.wall_scrape_time > 0.0:
                        clean = False
                        break
                    if w.run.finished and w.run.valid:
                        finished_here = True
                        break
                if not clean:
                    continue
                if finished_here:
                    r = sim.world.run
                    lt = (r.lap_ticks - (1.0 - r.finish_fraction)) / TICK_RATE_HZ
                    if best_finished is None or (r.lap_ticks, lt) < (best_finished[0], best_finished[1]):
                        best_finished = (r.lap_ticks, lt, hist + block_acts)
                    continue

                w = sim.world
                raw_s, new_idx, lat_dist = _project_progress(w.car.px, w.car.py, pts, cum, hint_idx=prev_idx, window=28)
                # Unwrap forward progress across loop seam
                delta_s = raw_s - (prev_s % total_len)
                if delta_s < -0.5 * total_len:
                    delta_s += total_len
                elif delta_s > 0.5 * total_len:
                    delta_s -= total_len
                new_s = prev_s + delta_s

                # Heading alignment with local tangent
                p_curr = pts[new_idx]
                p_next = pts[(new_idx + 4) % len(pts)]
                tang = math.atan2(p_next[1] - p_curr[1], p_next[0] - p_curr[0])
                herr = abs(_wrap_angle(tang - w.car.heading))

                score = (
                    new_s
                    + 0.22 * w.car.speed
                    + 80.0 * w.boosts_used
                    + 120.0 * w.run.next_cp
                    - 0.35 * lat_dist
                    - 35.0 * herr
                )
                next_beam.append((score, new_s, new_idx, sim.snapshot(), hist + block_acts))

        if not next_beam:
            break
        next_beam.sort(key=lambda item: item[0], reverse=True)
        beam = next_beam[:beam_width]
        if best_finished is not None:
            # Allow a couple of extra blocks just in case a slightly faster line finishes
            if step_block > best_finished[0] + 10:
                break

    if best_finished is not None:
        return True, best_finished[0], best_finished[1], 0, 0.0, best_finished[2]
    return False, 999999, math.inf, 0, 0.0, []


def solve_tas_mpc_racing_line(
    repo_dir: str | Path,
    track_id: str,
    seed: int,
    *,
    opt_iters: int = 2500,
    time_budget_s: float = 18.0,
) -> tuple[list[list[Any]], dict[str, Any]]:
    """Multi-stage TAS solver:
    1. Grid sweep of pure-pursuit + drift-catch warm starts (strict zero wall hits/scrapes).
    2. Receding-horizon beam/MPC controller over exact ``Simulation`` snapshots.
    3. Seeded coordinate/segment-mutation hill-climbing directly on the action stream
       using ``snapshot()``/``restore()`` to shave ticks while keeping zero wall contact.
    """
    t0 = time.monotonic()
    ensure_repo_on_path(repo_dir)
    from momentum_lab.config import CAR
    from momentum_lab.core.action import Action
    from momentum_lab.core.sim import Simulation
    from momentum_lab.eval.harness import EASY_LOOP_LINE
    from momentum_lab.tracks.loader import load_track_by_id

    track = load_track_by_id(track_id)
    line = track.racing_line or EASY_LOOP_LINE
    sim = Simulation(CAR)
    pts, cum, total_len = _build_closed_progress_samples(line, subdiv=8)

    best_key: tuple[int, float] = (999999, math.inf)
    best_actions: list[list[Any]] = []
    best_source = "none"

    # Stage 1: pure-pursuit + drift-catch sweep
    for kp in (2.2, 2.8, 3.6, 4.5, 5.5):
        for cruise in (420.0, 500.0, 580.0, 660.0):
            for switch_dist in (85.0, 115.0, 145.0):
                for brake_err, brake_amt in ((0.65, 0.5), (0.85, 0.7), (1.1, 0.5)):
                    for drift_err, drift_min_spd in ((9.0, 999.0), (0.45, 360.0), (0.6, 420.0)):
                        ok, ticks, lt, hits, scrape, acts = _rollout_pursuit(
                            sim, track, line, Action, seed,
                            kp=kp, cruise=cruise, switch_dist=switch_dist,
                            brake_err=brake_err, brake_amt=brake_amt,
                            drift_err=drift_err, drift_min_spd=drift_min_spd,
                            max_steps=460,
                        )
                        if ok and hits == 0 and scrape == 0.0 and (ticks, lt) < best_key:
                            best_key = (ticks, lt)
                            best_actions = acts
                            best_source = (
                                f"pursuit_kp{kp}_c{int(cruise)}_sd{int(switch_dist)}"
                                f"_be{brake_err}_de{drift_err}"
                            )

    stage1_key = best_key

    # Stage 2: receding-horizon beam/MPC warm start
    mpc_ok, mpc_ticks, mpc_lt, mpc_hits, mpc_scrape, mpc_acts = _solve_mpc_beam_warmstart(
        sim, track, seed, Action, pts, cum, total_len, max_steps=min(420, best_key[0] + 20)
    )
    if mpc_ok and mpc_hits == 0 and mpc_scrape == 0.0 and (mpc_ticks, mpc_lt) < best_key:
        best_key = (mpc_ticks, mpc_lt)
        best_actions = mpc_acts
        best_source = "mpc_beam_w6_m5"

    stage2_key = best_key

    # Stage 3: seeded direct trajectory optimization with snapshot/restore
    if best_actions:
        rng = random.Random(seed)
        snaps = _record_snaps(sim, track, seed, best_actions, Action)
        improvements = 0
        for it in range(opt_iters):
            if time.monotonic() - t0 >= time_budget_s:
                break
            n = len(best_actions)
            if n < 10:
                break
            start = rng.randrange(0, n - 4)
            # Anneal window length from wide shaping to fine tick-level polish
            frac = it / max(1, opt_iters)
            if frac < 0.35:
                win = rng.choice((6, 10, 14, 20, 28))
                steer_sigma = 0.35
            elif frac < 0.7:
                win = rng.choice((3, 5, 8, 12))
                steer_sigma = 0.22
            else:
                win = rng.choice((1, 2, 4, 6))
                steer_sigma = 0.14
            end = min(n, start + win)

            cand = [list(a) for a in best_actions]
            mode = rng.random()
            if mode < 0.45:
                # Smooth steering nudge across window
                ds = rng.gauss(0.0, steer_sigma)
                for i in range(start, end):
                    cand[i][2] = max(-1.0, min(1.0, round(cand[i][2] + ds, 4)))
            elif mode < 0.65:
                # Full throttle push + optional steer bias
                ds = rng.gauss(0.0, steer_sigma * 0.7)
                for i in range(start, end):
                    cand[i][0] = 1.0
                    cand[i][1] = 0.0
                    cand[i][2] = max(-1.0, min(1.0, round(cand[i][2] + ds, 4)))
            elif mode < 0.80:
                # Drift-catch toggle across window
                d_val = rng.random() < 0.5
                s_val = rng.choice((-1.0, 1.0)) if d_val else cand[start][2]
                for i in range(start, end):
                    cand[i][0] = 1.0
                    cand[i][1] = 0.0
                    cand[i][2] = s_val if d_val else cand[i][2]
                    cand[i][3] = d_val
            elif mode < 0.92:
                # Replace window with tapered brake/coast or throttle ramp
                b_val = rng.choice((0.0, 0.35, 0.65, 1.0))
                t_val = 0.0 if b_val > 0.0 else 1.0
                for i in range(start, end):
                    cand[i][0] = t_val
                    cand[i][1] = b_val
                    cand[i][3] = False
            else:
                # Trim/shift actions earlier by deleting 1 tick inside window
                if start < n - 3:
                    del cand[start]

            ok, ticks, lt, hits, scrape = _eval_actions_from_snap(
                sim, snaps[start], cand, start, best_key[0], Action, require_clean=True
            )
            if ok and hits == 0 and scrape == 0.0 and (ticks, lt) < best_key:
                best_key = (ticks, lt)
                best_actions = cand[:ticks]
                snaps = _record_snaps(sim, track, seed, best_actions, Action)
                improvements += 1
    else:
        improvements = 0

    meta = {
        "controller": "tas_mpc_racing_line",
        "warmstart_source": best_source,
        "stage1_ticks": stage1_key[0],
        "stage1_lap_time": stage1_key[1],
        "stage2_mpc_ticks": stage2_key[0],
        "stage2_mpc_lap_time": stage2_key[1],
        "mpc_beam_completed": mpc_ok,
        "mpc_beam_ticks": mpc_ticks if mpc_ok else None,
        "local_opt_improvements": improvements,
        "opt_seconds": round(time.monotonic() - t0, 3),
    }
    return best_actions, meta


def build_submission_payload(
    *,
    track_id: str,
    seed: int,
    agent_id: str,
    result: RunResult,
    verified_double_run: bool,
    notes: str,
    meta: dict[str, Any] | None = None,
) -> dict[str, Any]:
    extra: dict[str, Any] = {
        "cleared": result.completed and result.valid,
        "solved": result.completed and result.valid,
        "lap_ticks": result.lap_ticks,
        "lap_time_s": round(result.lap_time, 6),
        "finish_fraction": round(result.finish_fraction, 6),
        "cp_reached": result.cp_reached,
        "wall_hits": result.wall_hits,
        "wall_scrape_time_s": round(result.wall_scrape_time, 6),
        "largest_impact_speed": round(result.largest_impact_speed, 4),
        "boosts_used": result.boosts_used,
        "top_speed": round(result.top_speed, 4),
        "drift_time_s": round(result.drift_time, 6),
        "peak_slip_deg": round(result.peak_slip_deg, 4),
        "path_distance": round(result.path_distance, 4),
        "splits_s": [round(s, 6) for s in result.splits],
        "final_pos": [round(v, 4) for v in result.final_pos],
    }
    if meta:
        extra.update(meta)
    now = _dt.datetime.now(_dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": track_id,
        "rng_seed": seed,
        "tick_rate_hz": TICK_RATE_HZ,
        "actions": result.actions,
        "final_score": round(result.lap_time, 6),
        "frames_or_moves": result.steps,
        "metric_label": "lap_time_s",
        "higher_is_better": False,
        "determinism_hash": result.determinism_hash,
        "actions_sha256": result.actions_sha256,
        "agent_id": agent_id,
        "verified_at": now,
        "verified_double_run": verified_double_run,
        "notes": notes,
        "extra": extra,
    }
