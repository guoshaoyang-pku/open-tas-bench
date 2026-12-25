#!/usr/bin/env python3
"""Batch J runner & double-run SHA-256 verifier.

Generates replay JSONs under submissions/runs/batchj_*.json without modifying
any existing harness, catalog, leaderboard, or site files.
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

from harness.runner import RUNS_DIR, get_commit_sha, replay_once, verify_replay_double_run
from harness.envs.celeste_micro import (
    CelesteMicroEnv,
    run_tas_search_solver,
    run_walk_jump_baseline,
)
from harness.envs.billiards_micro import (
    BilliardsMicroEnv,
    run_naive_aim_baseline,
    run_pocket_shot_solver,
)
from harness.envs.pendulum_cart import (
    PendulumCartEnv,
    run_lqr_discrete_solver,
    run_sign_angle_baseline,
)
from harness.envs.flappy_multi_seed import (
    FlappyMultiSeedEnv,
    run_adaptive_lookahead_solver,
    run_periodic_baseline,
)


def main() -> int:
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    commit_sha = get_commit_sha()
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    suites = [
        (
            CelesteMicroEnv,
            "summit-3rooms",
            0,
            "walk_jump_baseline",
            "baseline",
            run_walk_jump_baseline,
            "Naive walk-right + periodic jump/wall-climb baseline without air-dashes.",
            "batchj_celeste_micro_walk_jump_baseline.json",
        ),
        (
            CelesteMicroEnv,
            "summit-3rooms",
            0,
            "beam_search_tas_solver",
            "solver",
            run_tas_search_solver,
            "Room-by-room beam-search TAS solver using jumps, air-dashes, wall-climb, springs, and crystals.",
            "batchj_celeste_micro_beam_search_tas_solver.json",
        ),
        (
            BilliardsMicroEnv,
            "rack-3balls",
            42,
            "naive_aim_baseline",
            "baseline",
            run_naive_aim_baseline,
            "Naive straight-at-nearest-ball baseline with fixed medium power.",
            "batchj_billiards_micro_naive_aim_baseline.json",
        ),
        (
            BilliardsMicroEnv,
            "rack-3balls",
            42,
            "ghost_ball_search_solver",
            "solver",
            run_pocket_shot_solver,
            "Geometric ghost-ball + bankshot rollout search minimizing strokes and scratches.",
            "batchj_billiards_micro_ghost_ball_search_solver.json",
        ),
        (
            PendulumCartEnv,
            "waypoints-4",
            0,
            "sign_angle_baseline",
            "baseline",
            run_sign_angle_baseline,
            "Naive bang-bang sign(theta) stabilizer ignoring target x and angular velocity.",
            "batchj_pendulum_cart_sign_angle_baseline.json",
        ),
        (
            PendulumCartEnv,
            "waypoints-4",
            0,
            "lqr_discrete_solver",
            "solver",
            run_lqr_discrete_solver,
            "Discrete LQR state-feedback controller tracking 4 sequential x waypoints.",
            "batchj_pendulum_cart_lqr_discrete_solver.json",
        ),
        (
            FlappyMultiSeedEnv,
            "suite-5seeds",
            0,
            "periodic_flap_baseline",
            "baseline",
            run_periodic_baseline,
            "Fixed-interval periodic flap (every 26 ticks) evaluated across 5 fixed seeds.",
            "batchj_flappy_multi_seed_periodic_flap_baseline.json",
        ),
        (
            FlappyMultiSeedEnv,
            "suite-5seeds",
            0,
            "adaptive_lookahead_solver",
            "solver",
            run_adaptive_lookahead_solver,
            "Physics-informed gap-targeting pilot generalizing across 5 fixed seeds [7,42,101,2025,9999].",
            "batchj_flappy_multi_seed_adaptive_lookahead_solver.json",
        ),
    ]

    results: list[dict[str, Any]] = []
    for env_cls, level_id, seed, agent_id, tier, fn, notes, out_name in suites:
        actions, extra = fn(level_id=level_id, seed=seed)
        res = replay_once(env_cls, level_id, seed, actions)
        replay = {
            "schema_version": "1.0",
            "game_id": env_cls.game_id,
            "commit_sha": commit_sha,
            "level_id": level_id,
            "rng_seed": seed,
            "tick_rate_hz": env_cls.tick_rate_hz,
            "actions": actions,
            "final_score": res["final_score"],
            "frames_or_moves": res["frames_or_moves"],
            "metric_label": env_cls.metric_label,
            "higher_is_better": env_cls.higher_is_better,
            "determinism_hash": res["determinism_hash"],
            "agent_id": agent_id,
            "agent_tier": tier,
            "verified_at": now_iso,
            "verified_double_run": False,
            "notes": notes,
            "extra": {**res.get("info", {}), **(extra or {})},
        }
        ok, msg = verify_replay_double_run(env_cls, replay)
        if not ok:
            print(f"[FAIL] {out_name}: {msg}", file=sys.stderr)
            return 1
        replay["verified_double_run"] = True

        out_path = RUNS_DIR / out_name
        out_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
        print(f"[PASS] {out_path.relative_to(ROOT)} | score={res['final_score']} ({env_cls.metric_label}) | steps={res['frames_or_moves']} | {res['determinism_hash']} | extra={json.dumps(res.get('info', {}))}")
        results.append({
            "file": str(out_path.relative_to(ROOT)),
            "game_id": env_cls.game_id,
            "agent_id": agent_id,
            "tier": tier,
            "score": res["final_score"],
            "steps": res["frames_or_moves"],
            "hash": res["determinism_hash"],
            "info": res.get("info", {}),
        })

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
