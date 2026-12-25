#!/usr/bin/env python3
"""Batch L runner & double-run SHA-256 verifier.

Generates replay JSONs under submissions/runs/batchl_*.json without modifying
any existing harness, catalog, leaderboard, or site files.
"""
from __future__ import annotations

import datetime as dt
import json
import re
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from harness.runner import RUNS_DIR, get_commit_sha, replay_once, verify_replay_double_run
from harness.envs.ddnet_hook_micro import (
    DdnetHookMicroEnv,
    run_hook_swing_solver,
    run_walk_jump_baseline,
)
from harness.envs.drift_race_2d import (
    DriftRace2DEnv,
    run_cruise_baseline,
    run_waypoint_drift_solver,
)
from harness.envs.bhop_1d import (
    Bhop1DEnv,
    run_airstrafe_bhop_solver,
    run_walk_baseline,
)
from harness.envs.falling_sand_micro import (
    FallingSandMicroEnv,
    run_noop_baseline,
    run_ramp_router_solver,
)

SCHEMA_PATH = ROOT / "harness" / "schema" / "replay.schema.json"
SHA256_RE = re.compile(r"^sha256:[0-9a-f]{64}$")


def validate_against_schema(replay: dict[str, Any], schema: dict[str, Any]) -> list[str]:
    errs: list[str] = []
    for req in schema.get("required", []):
        if req not in replay:
            errs.append(f"missing required field '{req}'")
    if replay.get("schema_version") != "1.0":
        errs.append("schema_version must be '1.0'")
    if not isinstance(replay.get("game_id"), str) or not replay["game_id"]:
        errs.append("game_id must be non-empty string")
    if not isinstance(replay.get("commit_sha"), str) or len(replay["commit_sha"]) < 7:
        errs.append("commit_sha must have length >= 7")
    if not isinstance(replay.get("level_id"), str) or not replay["level_id"]:
        errs.append("level_id must be non-empty string")
    if not isinstance(replay.get("rng_seed"), (int, str)) or isinstance(replay.get("rng_seed"), bool):
        errs.append("rng_seed must be int or string")
    if not isinstance(replay.get("tick_rate_hz"), (int, float)) or isinstance(replay.get("tick_rate_hz"), bool) or replay["tick_rate_hz"] < 0:
        errs.append("tick_rate_hz must be number >= 0")
    if not isinstance(replay.get("actions"), list):
        errs.append("actions must be array")
    if not isinstance(replay.get("final_score"), (int, float)) or isinstance(replay.get("final_score"), bool):
        errs.append("final_score must be number")
    if not isinstance(replay.get("frames_or_moves"), int) or isinstance(replay.get("frames_or_moves"), bool) or replay["frames_or_moves"] < 0:
        errs.append("frames_or_moves must be int >= 0")
    if not isinstance(replay.get("metric_label"), str) or not replay["metric_label"]:
        errs.append("metric_label must be non-empty string")
    if not isinstance(replay.get("higher_is_better"), bool):
        errs.append("higher_is_better must be boolean")
    if not isinstance(replay.get("determinism_hash"), str) or not SHA256_RE.match(replay["determinism_hash"]):
        errs.append("determinism_hash invalid pattern")
    if not isinstance(replay.get("agent_id"), str) or not replay["agent_id"]:
        errs.append("agent_id must be non-empty string")
    if not isinstance(replay.get("verified_at"), str) or len(replay["verified_at"]) < 10:
        errs.append("verified_at must be string length >= 10")
    return errs


def main() -> int:
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    commit_sha = get_commit_sha()
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    suites = [
        (
            DdnetHookMicroEnv,
            "hook-gap-course",
            0,
            "walk_jump_baseline",
            "baseline",
            run_walk_jump_baseline,
            "Naive walk-right + periodic jump baseline without grapple hook.",
            "batchl_ddnet_hook_micro_walk_jump_baseline.json",
        ),
        (
            DdnetHookMicroEnv,
            "hook-gap-course",
            0,
            "hook_swing_solver",
            "solver",
            run_hook_swing_solver,
            "Deterministic grapple-hook momentum pilot swinging across spike pits to finish gate.",
            "batchl_ddnet_hook_micro_hook_swing_solver.json",
        ),
        (
            DriftRace2DEnv,
            "hairpin-1lap",
            0,
            "cruise_no_drift_baseline",
            "baseline",
            run_cruise_baseline,
            "Pulsed-throttle checkpoint-seeking baseline with no handbrake drift.",
            "batchl_drift_race_2d_cruise_no_drift_baseline.json",
        ),
        (
            DriftRace2DEnv,
            "hairpin-1lap",
            0,
            "apex_drift_solver",
            "solver",
            run_waypoint_drift_solver,
            "Full-throttle apex-waypoint racing controller with drift-assisted corner rotation.",
            "batchl_drift_race_2d_apex_drift_solver.json",
        ),
        (
            Bhop1DEnv,
            "corridor-120u",
            0,
            "plain_run_baseline",
            "baseline",
            run_walk_baseline,
            "Plain straight-ahead run baseline without bunnyhop timing or air-strafing.",
            "batchl_bhop_1d_plain_run_baseline.json",
        ),
        (
            Bhop1DEnv,
            "corridor-120u",
            0,
            "airstrafe_bhop_solver",
            "solver",
            run_airstrafe_bhop_solver,
            "Frame-perfect landing-tick bunnyhop + alternating air-strafe speedrun solver.",
            "batchl_bhop_1d_airstrafe_bhop_solver.json",
        ),
        (
            FallingSandMicroEnv,
            "offset-bin-40",
            0,
            "noop_baseline",
            "baseline",
            run_noop_baseline,
            "No-deflector baseline letting all sand fall straight into the hazard drain.",
            "batchl_falling_sand_micro_noop_baseline.json",
        ),
        (
            FallingSandMicroEnv,
            "offset-bin-40",
            0,
            "ramp_router_solver",
            "solver",
            run_ramp_router_solver,
            "Diagonal deflector chute router diverting sand stream into the offset target bin.",
            "batchl_falling_sand_micro_ramp_router_solver.json",
        ),
    ]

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
        schema_errs = validate_against_schema(replay, schema)
        if schema_errs:
            print(f"[SCHEMA FAIL] {out_name}: {schema_errs}", file=sys.stderr)
            return 1

        ok, msg = verify_replay_double_run(env_cls, replay)
        if not ok:
            print(f"[VERIFY FAIL] {out_name}: {msg}", file=sys.stderr)
            return 1
        replay["verified_double_run"] = True

        out_path = RUNS_DIR / out_name
        out_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
        print(
            f"[PASS] {out_path.relative_to(ROOT)} | score={res['final_score']} "
            f"({env_cls.metric_label}) | steps={res['frames_or_moves']} | "
            f"{res['determinism_hash']} | info={json.dumps(res.get('info', {}))}"
        )

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
