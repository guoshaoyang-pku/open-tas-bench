#!/usr/bin/env python3
"""Run and verify ehgzao/DungeonScoundrel (ext_js_dungeonscoundrel) adapter."""
from __future__ import annotations

import datetime as dt
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
ADAPTER_DIR = Path(__file__).resolve().parent
ADAPTER_MJS = ADAPTER_DIR / "adapter.mjs"
RUNS_DIR = ROOT / "submissions" / "runs"

GAME_ID = "ext_js_dungeonscoundrel"
COMMIT_SHA = "ea1642b5b0e094d887abc5e55015699a46e05f37c"
UPSTREAM_REPO = "https://github.com/ehgzao/DungeonScoundrel"
LICENSE = "MIT"


def run_node_verify() -> dict:
    proc = subprocess.run(
        ["node", "--no-warnings", str(ADAPTER_MJS), "--verify-all"],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=True,
    )
    return json.loads(proc.stdout)


def build_replay(run: dict, verified_at: str, verified_double_run: bool, seed_divergence: bool) -> dict:
    agent_id = f"{GAME_ID}_{run['policy']}"
    notes = (
        f"Classic Hard ({run['level_id']}) | solved={run['solved']} | "
        f"end_reason={run['end_reason']} | slain_by={run.get('slain_by') or 'none'} | "
        f"hp={run['final_hp']}/{run['max_hp']} | rooms_cleared={run['rooms_cleared']} | "
        f"rooms_avoided={run['rooms_avoided']} | monsters_slain={run['monsters_slain']} | "
        f"deck_remaining={run['deck_remaining']} | final_boss_defeated={run['final_boss_defeated']}"
    )
    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": run["level_id"],
        "rng_seed": run["seed"],
        "tick_rate_hz": 0,
        "actions": run["actions"],
        "final_score": run["final_score"],
        "frames_or_moves": run["frames_or_moves"],
        "metric_label": "score",
        "higher_is_better": True,
        "determinism_hash": run["determinism_hash"],
        "agent_id": agent_id,
        "verified_at": verified_at,
        "verified_double_run": verified_double_run,
        "notes": notes,
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "license": LICENSE,
            "policy": run["policy"],
            "solved": run["solved"],
            "victory": run["victory"],
            "end_reason": run["end_reason"],
            "slain_by": run.get("slain_by"),
            "final_hp": run["final_hp"],
            "max_hp": run["max_hp"],
            "rooms_cleared": run["rooms_cleared"],
            "rooms_avoided": run["rooms_avoided"],
            "monsters_slain": run["monsters_slain"],
            "weapons_equipped": run["weapons_equipped"],
            "potions_used": run["potions_used"],
            "total_healing": run["total_healing"],
            "total_damage": run["total_damage"],
            "max_combo": run["max_combo"],
            "gold_earned": run["gold_earned"],
            "deck_remaining": run["deck_remaining"],
            "final_boss_spawned": run["final_boss_spawned"],
            "final_boss_defeated": run["final_boss_defeated"],
            "seed_divergence_verified": seed_divergence,
            "target": run["target"],
        },
    }


def main() -> int:
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    verified_at = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    report = run_node_verify()

    replay_files: list[str] = []
    summary_runs: dict = {}

    for policy, info in report.items():
        if not info["seed42_double_run_match"]:
            print(f"ERROR: double-run SHA-256 mismatch for {policy} on seed=42", file=sys.stderr)
            return 1
        if not info["seed_divergence"]:
            print(f"ERROR: seed=42 and seed=99 produced identical hash for {policy}", file=sys.stderr)
            return 1

        for seed_key in ("seed42", "seed99"):
            run = info[seed_key]
            replay = build_replay(
                run=run,
                verified_at=verified_at,
                verified_double_run=(seed_key == "seed42" and info["seed42_double_run_match"]),
                seed_divergence=info["seed_divergence"],
            )
            out_path = RUNS_DIR / f"{GAME_ID}_classic_hard_{policy}_{seed_key}.json"
            out_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
            replay_files.append(str(out_path.relative_to(ROOT)))

        summary_runs[policy] = {
            "seed42_double_run_match": info["seed42_double_run_match"],
            "seed_divergence": info["seed_divergence"],
            "seed42": {k: v for k, v in info["seed42"].items() if k != "actions"},
            "seed99": {k: v for k, v in info["seed99"].items() if k != "actions"},
        }

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "license": LICENSE,
        "commit_sha": COMMIT_SHA,
        "pinned_short": COMMIT_SHA[:12],
        "level_id": "classic-hard-clear-v1",
        "rng_mechanism": "upstream seedRunRng() / runRand() LCG in public/src/js/modules/game-state.js",
        "target": report["tactical_scoundrel"]["seed42"]["target"],
        "verified_at": verified_at,
        "all_double_runs_match": all(v["seed42_double_run_match"] for v in summary_runs.values()),
        "all_seed_divergences_ok": all(v["seed_divergence"] for v in summary_runs.values()),
        "any_solved": any(
            summary_runs[p][s]["solved"]
            for p in summary_runs
            for s in ("seed42", "seed99")
        ),
        "replay_files": replay_files,
        "runs": summary_runs,
    }
    summary_path = ADAPTER_DIR / "summary.json"
    summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")

    print(json.dumps({
        "summary": str(summary_path.relative_to(ROOT)),
        "replay_files": replay_files,
        "all_double_runs_match": summary["all_double_runs_match"],
        "all_seed_divergences_ok": summary["all_seed_divergences_ok"],
        "any_solved": summary["any_solved"],
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
