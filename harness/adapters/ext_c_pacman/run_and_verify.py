#!/usr/bin/env python3
"""Run and double-run SHA-256 verify marianodato/Pacman headless C adapter."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import subprocess
from pathlib import Path

ADAPTER_DIR = Path(__file__).resolve().parent
ROOT = ADAPTER_DIR.parents[2]
BIN = ADAPTER_DIR / "bin" / "pacman_headless"
RUNS_DIR = ROOT / "submissions" / "runs"

ADAPTER_ID = "ext_c_pacman"
UPSTREAM_REPO = "https://github.com/marianodato/Pacman"
LICENSE = "MIT"
COMMIT_SHA = "80794bbc891da57fa6bd8adcda28538d8a201b03"
LEVEL_ID = "arena-153x38-first-to-100"
TICK_RATE_HZ = 60.0
METRIC_LABEL = "player_score"


def run_driver(mode: str, seed: int, actions: str | None = None, max_ticks: int = 2000) -> dict:
    cmd = [str(BIN), "--mode", mode, "--seed", str(seed), "--max-ticks", str(max_ticks)]
    if actions is not None:
        cmd.extend(["--actions", actions])
    proc = subprocess.run(cmd, capture_output=True, text=True, check=True)
    line = proc.stdout.strip().splitlines()[-1]
    return json.loads(line)


def canonical_hash(meta: dict) -> str:
    payload = {
        "seed": meta["seed"],
        "outcome": meta["outcome"],
        "won": meta["won"],
        "score_good": meta["score_good"],
        "score_bad": meta["score_bad"],
        "food_spawns": meta["food_spawns"],
        "ticks": meta["ticks"],
        "final_px": meta["final_px"],
        "final_py": meta["final_py"],
        "final_food_x": meta["final_food_x"],
        "final_food_y": meta["final_food_y"],
        "trace_fnv1a64": meta["trace_fnv1a64"],
        "actions": meta["actions"],
    }
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def verify_mode(mode: str, agent_id: str, out_filename: str, notes: str) -> tuple[dict, dict]:
    r1 = run_driver(mode, 42)
    r2 = run_driver(mode, 42)
    h1 = canonical_hash(r1)
    h2 = canonical_hash(r2)
    double_run_match = (h1 == h2)

    rt = run_driver("replay", 42, actions=r1["actions"])
    ht = canonical_hash(rt)
    tape_replay_match = (h1 == ht)

    r99 = run_driver(mode, 99)
    h99 = canonical_hash(r99)
    seed99_distinct = (h99 != h1)

    now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    replay_doc = {
        "schema_version": "1.0",
        "game_id": ADAPTER_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": LEVEL_ID,
        "rng_seed": 42,
        "tick_rate_hz": TICK_RATE_HZ,
        "actions": list(r1["actions"]),
        "final_score": r1["score_good"],
        "frames_or_moves": r1["ticks"],
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "determinism_hash": f"sha256:{h1}",
        "agent_id": agent_id,
        "verified_at": now,
        "verified_double_run": double_run_match and tape_replay_match,
        "notes": notes,
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "license": LICENSE,
            "outcome": r1["outcome"],
            "solved": r1["won"],
            "score_good": r1["score_good"],
            "score_bad": r1["score_bad"],
            "food_spawns": r1["food_spawns"],
            "final_px": r1["final_px"],
            "final_py": r1["final_py"],
            "final_food_x": r1["final_food_x"],
            "final_food_y": r1["final_food_y"],
            "trace_fnv1a64": r1["trace_fnv1a64"],
            "double_run_match": double_run_match,
            "tape_replay_match": tape_replay_match,
            "seed99_sha256": f"sha256:{h99}",
            "seed99_score": r99["score_good"],
            "seed99_enemy_score": r99["score_bad"],
            "seed99_won": r99["won"],
            "seed99_ticks": r99["ticks"],
            "seed99_distinct": seed99_distinct,
        },
    }
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    out_path = RUNS_DIR / out_filename
    out_path.write_text(json.dumps(replay_doc, indent=2) + "\n", encoding="utf-8")

    summary_entry = {
        "mode": mode,
        "agent_id": agent_id,
        "seed": 42,
        "sha256": h1,
        "double_run_match": double_run_match,
        "tape_replay_match": tape_replay_match,
        "seed99_sha256": h99,
        "seed99_score": r99["score_good"],
        "seed99_enemy_score": r99["score_bad"],
        "seed99_won": r99["won"],
        "seed99_moves": r99["ticks"],
        "seed99_distinct": seed99_distinct,
        "solved": r1["won"],
        "meta": {k: v for k, v in r1.items() if k != "actions"},
    }
    return replay_doc, summary_entry


def main() -> int:
    if not BIN.exists():
        raise SystemExit(f"Binary not found: {BIN}. Run build.sh first.")

    base_doc, base_sum = verify_mode(
        mode="baseline",
        agent_id="baseline_noop",
        out_filename="ext_c_pacman_baseline_noop_seed42.json",
        notes="No-op baseline on unmodified marianodato/Pacman (153x38 arena, race to 100 points).",
    )
    scr_doc, scr_sum = verify_mode(
        mode="scripted",
        agent_id="scripted_food_racer",
        out_filename="ext_c_pacman_scripted_food_racer_seed42.json",
        notes="Scripted food-seeking racer targeting upstream eat_food hitbox interior on unmodified marianodato/Pacman.",
    )

    all_passed = all([
        base_sum["double_run_match"],
        base_sum["tape_replay_match"],
        base_sum["seed99_distinct"],
        scr_sum["double_run_match"],
        scr_sum["tape_replay_match"],
        scr_sum["seed99_distinct"],
    ])
    beats_baseline = (
        scr_doc["final_score"] > base_doc["final_score"]
        or (scr_doc["extra"]["solved"] and not base_doc["extra"]["solved"])
    )

    now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    summary = {
        "adapter_id": ADAPTER_ID,
        "upstream_repo": UPSTREAM_REPO,
        "license": LICENSE,
        "commit_sha": COMMIT_SHA,
        "verified_at": now,
        "all_passed": all_passed,
        "beats_baseline": beats_baseline,
        "arena": {
            "width": 153,
            "height": 38,
            "pacman_width": 14,
            "pacman_height": 7,
            "velocity": 4,
            "target_score": 100,
        },
        "replays": [
            "submissions/runs/ext_c_pacman_baseline_noop_seed42.json",
            "submissions/runs/ext_c_pacman_scripted_food_racer_seed42.json",
        ],
        "baseline": base_sum,
        "scripted": scr_sum,
    }
    (ADAPTER_DIR / "verify_summary.json").write_text(
        json.dumps(summary, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps(summary, indent=2))
    return 0 if all_passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
