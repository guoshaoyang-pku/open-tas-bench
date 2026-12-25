#!/usr/bin/env python3
"""Batch K runner, schema validator & double-run SHA-256 verifier.

Generates replay JSONs under submissions/runs/batchk_*.json without modifying
any existing harness, catalog, leaderboard, data, or site files.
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
from harness.envs.touhou_micro import (
    TouhouMicroEnv,
    run_graze_lookahead_solver,
    run_weave_baseline,
)
from harness.envs.rhythm_4k import (
    Rhythm4KEnv,
    run_exact_tick_solver,
    run_late_tap_baseline,
)
from harness.envs.tower_defense_micro import (
    TowerDefenseMicroEnv,
    run_single_archer_baseline,
    run_upgrade_timing_solver,
)
from harness.envs.roguelike_micro import (
    RoguelikeMicroEnv,
    run_astar_dungeon_solver,
    run_greedy_bfs_baseline,
)

SCHEMA_PATH = ROOT / "harness" / "schema" / "replay.schema.json"
HASH_RE = re.compile(r"^sha256:[0-9a-f]{64}$")


def validate_against_schema(replay: dict[str, Any], schema: dict[str, Any]) -> tuple[bool, str]:
    """Validate replay dict against replay.schema.json (uses jsonschema if installed + stdlib check)."""
    required = schema.get("required", [])
    for key in required:
        if key not in replay:
            return False, f"missing required field: {key}"

    if replay.get("schema_version") != "1.0":
        return False, "schema_version != '1.0'"
    if not isinstance(replay.get("game_id"), str) or not replay["game_id"]:
        return False, "invalid game_id"
    if not isinstance(replay.get("commit_sha"), str) or len(replay["commit_sha"]) < 7:
        return False, "invalid commit_sha"
    if not isinstance(replay.get("level_id"), str) or not replay["level_id"]:
        return False, "invalid level_id"
    if not isinstance(replay.get("rng_seed"), (int, str)) or isinstance(replay.get("rng_seed"), bool):
        return False, "invalid rng_seed"
    if not isinstance(replay.get("tick_rate_hz"), (int, float)) or isinstance(replay.get("tick_rate_hz"), bool) or replay["tick_rate_hz"] < 0:
        return False, "invalid tick_rate_hz"
    if not isinstance(replay.get("actions"), list):
        return False, "actions must be array"
    if not isinstance(replay.get("final_score"), (int, float)) or isinstance(replay.get("final_score"), bool):
        return False, "invalid final_score"
    if not isinstance(replay.get("frames_or_moves"), int) or isinstance(replay.get("frames_or_moves"), bool) or replay["frames_or_moves"] < 0:
        return False, "invalid frames_or_moves"
    if not isinstance(replay.get("metric_label"), str) or not replay["metric_label"]:
        return False, "invalid metric_label"
    if not isinstance(replay.get("higher_is_better"), bool):
        return False, "invalid higher_is_better"
    if not isinstance(replay.get("determinism_hash"), str) or not HASH_RE.match(replay["determinism_hash"]):
        return False, "invalid determinism_hash"
    if not isinstance(replay.get("agent_id"), str) or not replay["agent_id"]:
        return False, "invalid agent_id"
    if not isinstance(replay.get("verified_at"), str) or len(replay["verified_at"]) < 10:
        return False, "invalid verified_at"

    try:
        import jsonschema  # type: ignore
        jsonschema.validate(instance=replay, schema=schema)
        return True, "jsonschema+stdlib OK"
    except ImportError:
        return True, "stdlib OK (jsonschema not installed)"
    except Exception as exc:
        return False, f"jsonschema error: {exc}"


def main() -> int:
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    commit_sha = get_commit_sha()
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    suites = [
        (
            TouhouMicroEnv,
            "stage1-lunatic",
            0,
            "blind_weave_baseline",
            "baseline",
            run_weave_baseline,
            "Blind horizontal weave baseline ignoring bullet positions.",
            "batchk_touhou_micro_blind_weave_baseline.json",
        ),
        (
            TouhouMicroEnv,
            "stage1-lunatic",
            0,
            "graze_lookahead_solver",
            "solver",
            run_graze_lookahead_solver,
            "Multi-step safety & graze lookahead solver maximizing graze score and survival.",
            "batchk_touhou_micro_graze_lookahead_solver.json",
        ),
        (
            Rhythm4KEnv,
            "chart-4k-140bpm",
            0,
            "late_tap_baseline",
            "baseline",
            run_late_tap_baseline,
            "Reactive baseline hitting notes 3 ticks late and dropping extra chord notes.",
            "batchk_rhythm_4k_late_tap_baseline.json",
        ),
        (
            Rhythm4KEnv,
            "chart-4k-140bpm",
            0,
            "exact_tick_solver",
            "solver",
            run_exact_tick_solver,
            "Exact tick bitmask solver achieving 100% PERFECT and full combo.",
            "batchk_rhythm_4k_exact_tick_solver.json",
        ),
        (
            TowerDefenseMicroEnv,
            "lane-8x5-w4",
            0,
            "single_archer_baseline",
            "baseline",
            run_single_archer_baseline,
            "Naive baseline building a single archer tower and waiting.",
            "batchk_tower_defense_micro_single_archer_baseline.json",
        ),
        (
            TowerDefenseMicroEnv,
            "lane-8x5-w4",
            0,
            "choke_upgrade_solver",
            "solver",
            run_upgrade_timing_solver,
            "Choke-coverage build & upgrade timing planner maximizing gold efficiency and base HP.",
            "batchk_tower_defense_micro_choke_upgrade_solver.json",
        ),
        (
            RoguelikeMicroEnv,
            "crypt-11x9",
            0,
            "naive_key_bfs_baseline",
            "baseline",
            run_greedy_bfs_baseline,
            "Naive wall-only shortest-path BFS ignoring combat prep, potion, and sword.",
            "batchk_roguelike_micro_naive_key_bfs_baseline.json",
        ),
        (
            RoguelikeMicroEnv,
            "crypt-11x9",
            0,
            "astar_dungeon_solver",
            "solver",
            run_astar_dungeon_solver,
            "Exact A* state-space solver minimizing turns to collect keys and exit alive.",
            "batchk_roguelike_micro_astar_dungeon_solver.json",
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
        ok, msg = verify_replay_double_run(env_cls, replay)
        if not ok:
            print(f"[FAIL-DET] {out_name}: {msg}", file=sys.stderr)
            return 1
        replay["verified_double_run"] = True

        s_ok, s_msg = validate_against_schema(replay, schema)
        if not s_ok:
            print(f"[FAIL-SCHEMA] {out_name}: {s_msg}", file=sys.stderr)
            return 1

        out_path = RUNS_DIR / out_name
        out_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
        print(
            f"[PASS] {out_path.relative_to(ROOT)} | "
            f"score={res['final_score']} ({env_cls.metric_label}, higher_is_better={env_cls.higher_is_better}) | "
            f"steps={res['frames_or_moves']} | schema={s_msg} | "
            f"hash={res['determinism_hash']} | extra={json.dumps(res.get('info', {}))}"
        )

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
