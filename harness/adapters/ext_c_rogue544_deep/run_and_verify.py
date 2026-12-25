#!/usr/bin/env python3
"""Long-horizon (5,000-tick) permadeath descent verifier for Rogue 5.4.4.

Reuses the unmodified native Rogue 5.4.4 binary and BFS explorer/combat agent
from harness/adapters/ext_c_rogue544/ strictly read-only (no bytecode written).
"""
from __future__ import annotations

import datetime
import hashlib
import importlib.util
import json
import sys
from pathlib import Path
from typing import Any

# Prevent writing __pycache__ inside harness/adapters/ext_c_rogue544/
sys.dont_write_bytecode = True

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parent.parent.parent
BASE_ADAPTER = REPO_ROOT / "harness" / "adapters" / "ext_c_rogue544"
BASE_SCRIPT = BASE_ADAPTER / "run_and_verify.py"
RUNS_DIR = REPO_ROOT / "submissions" / "runs"

GAME_ID = "ext_c_rogue544_deep"
BASE_GAME_ID = "ext_c_rogue544"
COMMIT_SHA = "f4653c2a2ee6981a73abe9dfda055134285e1e79"
LEVEL_ID = "dungeon_amulet_of_yendor_5k"
AGENT_ID = "scripted_explorer_combat"
MAX_TICKS = 5000
SEEDS = [42, 99]


def _load_base_adapter():
    spec = importlib.util.spec_from_file_location("_rogue544_base_ro", BASE_SCRIPT)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Failed to load base adapter from {BASE_SCRIPT}")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _compute_hash(ep: dict[str, Any], seed: int) -> str:
    payload = json.dumps(
        {
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "level_id": LEVEL_ID,
            "agent_id": AGENT_ID,
            "seed": seed,
            "max_ticks": MAX_TICKS,
            "actions": ep["actions"],
            "max_floor": ep["max_floor"],
            "final_floor": ep["final_floor"],
            "gold": ep["gold"],
            "hp": ep["hp"],
            "max_hp": ep["max_hp"],
            "exp_level": ep["exp_level"],
            "exp_pts": ep["exp_pts"],
            "death_cause": ep["death_cause"],
            "death_tick": ep["death_tick"],
            "solved": ep["solved"],
        },
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def main() -> int:
    base = _load_base_adapter()
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    results: list[dict[str, Any]] = []

    for seed in SEEDS:
        r1 = base.run_episode(AGENT_ID, seed, max_ticks=MAX_TICKS)
        r2 = base.run_episode(AGENT_ID, seed, max_ticks=MAX_TICKS)
        h1 = _compute_hash(r1, seed)
        h2 = _compute_hash(r2, seed)
        matched = h1 == h2
        print(
            f"[{AGENT_ID}] seed={seed} solved={r1['solved']} "
            f"floor={r1['max_floor']} (final={r1['final_floor']}) "
            f"gold={r1['gold']} xp=L{r1['exp_level']}/{r1['exp_pts']} "
            f"hp={r1['hp']}/{r1['max_hp']} ticks={r1['ticks']} "
            f"death={r1['death_cause']!r}@{r1['death_tick']} "
            f"hash={h1[:23]}... double_run={matched}",
            flush=True,
        )
        if not matched:
            print(f"  WARN: run1 != run2 hash ({h1} vs {h2})", flush=True)

        fname = f"ext_c_rogue544_deep_scripted_explorer_seed{seed}.json"
        replay = {
            "schema_version": "1.0",
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "level_id": LEVEL_ID,
            "rng_seed": seed,
            "tick_rate_hz": 0,
            "actions": r1["actions"],
            "final_score": r1["gold"],
            "frames_or_moves": r1["ticks"],
            "metric_label": "gold",
            "higher_is_better": True,
            "determinism_hash": h1,
            "agent_id": AGENT_ID,
            "verified_at": now,
            "verified_double_run": matched,
            "notes": (
                f"Long-horizon 5,000-tick permadeath descent on Rogue 5.4.4 (reusing {BASE_GAME_ID} read-only). "
                f"Strict clear target: reach floor 26+, retrieve Amulet of Yendor, and return alive. "
                f"solved={r1['solved']}, max_floor={r1['max_floor']}, final_floor={r1['final_floor']}, "
                f"gold={r1['gold']}, xp=L{r1['exp_level']}/{r1['exp_pts']}, "
                f"hp={r1['hp']}/{r1['max_hp']}, death_cause={r1['death_cause']!r}, "
                f"death_tick={r1['death_tick']}."
            ),
            "extra": {
                "base_adapter": BASE_GAME_ID,
                "max_ticks_budget": MAX_TICKS,
                "solved": r1["solved"],
                "max_floor": r1["max_floor"],
                "final_floor": r1["final_floor"],
                "gold": r1["gold"],
                "hp": r1["hp"],
                "max_hp": r1["max_hp"],
                "exp_level": r1["exp_level"],
                "exp_pts": r1["exp_pts"],
                "death_cause": r1["death_cause"],
                "death_tick": r1["death_tick"],
                "clear_target": "Reach dungeon floor 26+, retrieve Amulet of Yendor, and escape alive",
                "final_screen_tail": r1["final_screen_tail"],
            },
        }
        (RUNS_DIR / fname).write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")

        results.append(
            {
                "agent_id": AGENT_ID,
                "run_file": f"submissions/runs/{fname}",
                "seed": seed,
                "solved": r1["solved"],
                "max_floor": r1["max_floor"],
                "final_floor": r1["final_floor"],
                "gold": r1["gold"],
                "hp": r1["hp"],
                "max_hp": r1["max_hp"],
                "exp_level": r1["exp_level"],
                "exp_pts": r1["exp_pts"],
                "death_cause": r1["death_cause"],
                "death_tick": r1["death_tick"],
                "ticks": r1["ticks"],
                "determinism_hash": h1,
                "verified_double_run": matched,
                "final_screen_tail": r1["final_screen_tail"],
            }
        )

    all_matched = all(x["verified_double_run"] for x in results)
    summary = {
        "game_id": GAME_ID,
        "base_adapter": BASE_GAME_ID,
        "upstream": "https://github.com/Davidslv/rogue",
        "license": "BSD-3-Clause",
        "commit_sha": COMMIT_SHA,
        "engine": "Classic Rogue 5.4.4 (native C + ncurses, unmodified upstream, reused read-only)",
        "build": "Reuses harness/adapters/ext_c_rogue544/bin/rogue54 (clang -O2 + det_seed_link.c shim)",
        "clear_target": "Reach dungeon floor 26+, retrieve Amulet of Yendor, and escape alive",
        "max_ticks": MAX_TICKS,
        "seeds": SEEDS,
        "all_double_run_verified": all_matched,
        "verified_at": now,
        "runs": results,
    }
    (HERE / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    return 0 if all_matched else 1


if __name__ == "__main__":
    raise SystemExit(main())
