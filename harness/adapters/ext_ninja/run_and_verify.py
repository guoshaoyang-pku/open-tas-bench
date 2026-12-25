#!/usr/bin/env python3
"""Run baseline + scripted agents on tombackert/ninja-game, double-run SHA-256 verify,
and save schema-valid replay JSONs under submissions/runs/ext_ninja_game_*.json.
"""
from __future__ import annotations

import datetime as dt
import json
import re
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Callable

ROOT = Path(__file__).resolve().parents[3]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from harness.adapters.ext_ninja.adapter import (  # noqa: E402
    DEFAULT_UPSTREAM_DIR,
    PINNED_COMMIT_SHA,
    NinjaGameTrainingEnvAdapter,
    replay_tape,
)

RUNS_DIR = ROOT / "submissions" / "runs"
SCHEMA_PATH = ROOT / "harness" / "schema" / "replay.schema.json"
SHA256_RE = re.compile(r"^sha256:[0-9a-f]{64}$")

# EXTENDED_ACTIONS indices in tombackert/ninja-game scripts/training_env.py:
#   0: [], 1: ["left"], 2: ["right"], 3: ["jump"], 4: ["left","jump"], 5: ["right","jump"],
#   6: ["left","dash"], 7: ["right","dash"], 8: ["dash"], 9: ["shoot"], 10: ["left","roll"], 11: ["right","roll"]
ACT_RIGHT = 2
ACT_RIGHT_JUMP = 5
ACT_RIGHT_DASH = 7
ACT_SHOOT = 9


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


def run_baseline_walk_right(env: NinjaGameTrainingEnvAdapter, max_steps: int) -> list[int]:
    actions: list[int] = []
    for _ in range(max_steps):
        act = ACT_RIGHT
        _, _, done, _ = env.step(act)
        actions.append(act)
        if done:
            break
    return actions


def run_scripted_runner(env: NinjaGameTrainingEnvAdapter, max_steps: int) -> list[int]:
    """Deterministic obstacle/gap/enemy-aware scripted runner using live game state."""
    actions: list[int] = []
    last_x = float(env.raw_env.game.player.pos[0])
    stuck_ticks = 0
    for step_idx in range(max_steps):
        g = env.raw_env.game
        p = g.player
        px, py = float(p.pos[0]), float(p.pos[1])
        tm = g.tilemap

        if abs(px - last_x) < 0.15:
            stuck_ticks += 1
        else:
            stuck_ticks = 0
        last_x = px

        # Look ahead for walls or floor drop-offs
        wall_ahead = False
        gap_ahead = False
        try:
            wall_ahead = bool(
                tm.solid_check((px + 20, py + 8)) or tm.solid_check((px + 24, py + 2))
            )
            has_ground_now = bool(tm.solid_check((px + 8, py + 22)))
            has_ground_ahead = bool(
                tm.solid_check((px + 26, py + 22)) or tm.solid_check((px + 34, py + 22))
            )
            gap_ahead = has_ground_now and not has_ground_ahead
        except Exception:
            pass

        enemy_close = any(
            0.0 < (float(e.pos[0]) - px) < 90.0 and abs(float(e.pos[1]) - py) < 28.0
            for e in g.enemies
        )
        can_shoot = getattr(p, "shoot_cooldown", 0) == 0 and getattr(g.cm, "ammo", 0) > 0
        can_dash = abs(int(getattr(p, "dashing", 0))) == 0 and (step_idx % 45 == 10)

        if enemy_close and can_shoot:
            act = ACT_SHOOT
        elif wall_ahead or gap_ahead or stuck_ticks >= 6 or (step_idx % 38 == 0):
            act = ACT_RIGHT_JUMP
        elif can_dash:
            act = ACT_RIGHT_DASH
        else:
            act = ACT_RIGHT

        _, _, done, _ = env.step(act)
        actions.append(act)
        if done:
            break
    return actions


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
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    upstream_sha = _git_head(DEFAULT_UPSTREAM_DIR)
    bench_sha = _git_head(ROOT)
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    suites: list[tuple[str, str, int, str, str, int, Callable[[NinjaGameTrainingEnvAdapter, int], list[int]], str]] = [
        (
            "ext_ninja_game_level00_baseline_walk_right.json",
            "level-00",
            42,
            "baseline_walk_right",
            "baseline",
            600,
            run_baseline_walk_right,
            "Headless tombackert/ninja-game TrainingEnv baseline: hold right (EXTENDED_ACTIONS index 2).",
        ),
        (
            "ext_ninja_game_level00_scripted_agent.json",
            "level-00",
            42,
            "scripted_runner_jumper",
            "scripted_agent",
            1800,
            run_scripted_runner,
            "Deterministic obstacle/gap/enemy-aware scripted runner using live tilemap + enemy sensors.",
        ),
    ]

    for filename, level_id, seed, agent_id, tier, max_steps, policy_fn, notes in suites:
        env = NinjaGameTrainingEnvAdapter(
            upstream_dir=DEFAULT_UPSTREAM_DIR,
            action_space="extended",
            max_steps=max_steps,
            fast_sim=True,
        )
        env.reset(seed=seed, level_id=level_id)
        t0 = time.perf_counter()
        actions = policy_fn(env, max_steps)
        elapsed = time.perf_counter() - t0
        steps_per_s = round(len(actions) / elapsed, 1) if elapsed > 0 else 0.0

        # Double-run SHA-256 verification on two fresh TrainingEnv instances
        r1 = replay_tape(
            level_id=level_id,
            seed=seed,
            actions=actions,
            action_space="extended",
            max_steps=max_steps,
            upstream_dir=DEFAULT_UPSTREAM_DIR,
        )
        r2 = replay_tape(
            level_id=level_id,
            seed=seed,
            actions=actions,
            action_space="extended",
            max_steps=max_steps,
            upstream_dir=DEFAULT_UPSTREAM_DIR,
        )

        if r1["determinism_hash"] != r2["determinism_hash"]:
            print(f"[FAIL] {filename}: hash mismatch r1={r1['determinism_hash']} r2={r2['determinism_hash']}", file=sys.stderr)
            return 1
        if r1["final_score"] != r2["final_score"] or r1["frames_or_moves"] != r2["frames_or_moves"]:
            print(f"[FAIL] {filename}: metric mismatch between double runs", file=sys.stderr)
            return 1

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
            "agent_id": agent_id,
            "agent_tier": tier,
            "verified_at": now_iso,
            "verified_double_run": True,
            "notes": notes,
            "extra": {
                "upstream_repo": "tombackert/ninja-game",
                "upstream_license": "MIT",
                "upstream_pinned_sha": PINNED_COMMIT_SHA,
                "bench_commit_sha": bench_sha,
                "action_space": "extended",
                "fast_sim": True,
                "headless_steps_per_s": steps_per_s,
                "policy_elapsed_s": round(elapsed, 4),
                **r1["progress"],
            },
        }

        errs = validate_against_schema(replay)
        if errs:
            print(f"[FAIL] {filename}: schema errors: {errs}", file=sys.stderr)
            return 1

        out_path = RUNS_DIR / filename
        out_path.write_text(json.dumps(replay, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(json.dumps({
            "file": str(out_path.relative_to(ROOT)),
            "agent_id": agent_id,
            "level_id": level_id,
            "seed": seed,
            "frames": r1["frames_or_moves"],
            "steps_per_s": steps_per_s,
            "progress": r1["progress"],
            "determinism_hash": r1["determinism_hash"],
            "double_run_verified": True,
        }))

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
