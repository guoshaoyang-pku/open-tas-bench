#!/usr/bin/env python3
"""Run and verify deterministic headless replays for Sheep42/ncurses-snake."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import subprocess
from pathlib import Path
from typing import Any

ADAPTER_DIR = Path(__file__).resolve().parent
ROOT = ADAPTER_DIR.parent.parent.parent
BIN_PATH = ADAPTER_DIR / "bin" / "sheep_snake_headless"
RUNS_DIR = ROOT / "submissions" / "runs"
SUMMARY_PATH = ADAPTER_DIR / "verify_summary.json"

COMMIT_SHA = "0def0d67ee05e7a174e7a7ab636998f71f25f477"
WIDTH = 30
HEIGHT = 16
MAX_STEPS = 5000
TARGET_LENGTH = 240  # 50.0% of 30x16 = 480 cells


def run_driver(
    mode: str,
    seed: int,
    tape: str | None = None,
) -> tuple[dict[str, Any], str]:
    cmd = [
        str(BIN_PATH),
        "--mode", mode,
        "--seed", str(seed),
        "--width", str(WIDTH),
        "--height", str(HEIGHT),
        "--max-steps", str(MAX_STEPS),
        "--target-length", str(TARGET_LENGTH),
    ]
    res = subprocess.run(
        cmd,
        input=tape,
        text=True,
        capture_output=True,
        check=True,
    )
    data = json.loads(res.stdout)
    canonical = json.dumps(data, sort_keys=True, separators=(",", ":"))
    digest = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
    return data, digest


def build_replay_payload(
    *,
    agent_id: str,
    level_id: str,
    seed: int,
    digest: str,
    run_data: dict[str, Any],
    verified_double_run: bool,
    verified_at: str,
    notes: str,
) -> dict[str, Any]:
    return {
        "schema_version": "1.0",
        "game_id": "ext_sheep_snake",
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": seed,
        "tick_rate_hz": 33.33,
        "actions": run_data["actions"],
        "final_score": run_data["score"],
        "frames_or_moves": run_data["steps"],
        "metric_label": "score (5 pts/food; target >= 1175, length >= 240 / 50% fill)",
        "higher_is_better": True,
        "determinism_hash": f"sha256:{digest}",
        "agent_id": agent_id,
        "verified_at": verified_at,
        "verified_double_run": verified_double_run,
        "notes": notes,
        "extra": {
            "upstream_repo": "https://github.com/Sheep42/ncurses-snake",
            "license": "MIT",
            "board_width": run_data["width"],
            "board_height": run_data["height"],
            "board_area": run_data["board_area"],
            "target_length": run_data["target_length"],
            "target_fill_pct": run_data["target_fill_pct"],
            "max_steps": run_data["max_steps"],
            "status": run_data["status"],
            "solved": run_data["solved"],
            "game_over": run_data["game_over"],
            "final_length": run_data["final_length"],
            "foods_eaten": run_data["foods_eaten"],
            "fill_pct": run_data["fill_pct"],
            "final_state_summary": run_data["final_state_summary"],
        },
    }


def verify_mode(mode: str, agent_id: str, replay_filename: str, notes: str, verified_at: str) -> dict[str, Any]:
    r1, h1 = run_driver(mode, seed=42)
    r2, h2 = run_driver(mode, seed=42)
    double_match = (h1 == h2)

    tape = "".join(r1["actions"])
    r_tape, h_tape = run_driver("replay", seed=42, tape=tape)
    tape_match = (
        r_tape["final_state_summary"] == r1["final_state_summary"]
        and r_tape["score"] == r1["score"]
        and r_tape["final_length"] == r1["final_length"]
        and r_tape["steps"] == r1["steps"]
        and r_tape["actions"] == r1["actions"]
    )

    r99, h99 = run_driver(mode, seed=99)
    seed99_distinct = (h99 != h1)

    level_id = f"board_{WIDTH}x{HEIGHT}_target{TARGET_LENGTH}"
    payload = build_replay_payload(
        agent_id=agent_id,
        level_id=level_id,
        seed=42,
        digest=h1,
        run_data=r1,
        verified_double_run=double_match and tape_match,
        verified_at=verified_at,
        notes=notes,
    )
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    out_path = RUNS_DIR / replay_filename
    out_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")

    meta = {k: v for k, v in r1.items() if k != "actions"}
    return {
        "mode": mode,
        "agent_id": agent_id,
        "replay_file": f"submissions/runs/{replay_filename}",
        "seed": 42,
        "sha256": h1,
        "double_run_match": double_match,
        "tape_replay_match": tape_match,
        "solved": r1["solved"],
        "seed99_sha256": h99,
        "seed99_score": r99["score"],
        "seed99_final_length": r99["final_length"],
        "seed99_steps": r99["steps"],
        "seed99_solved": r99["solved"],
        "seed99_distinct": seed99_distinct,
        "meta": meta,
    }


def main() -> int:
    if not BIN_PATH.exists():
        raise FileNotFoundError(f"Missing binary: {BIN_PATH} (run build.sh first)")

    verified_at = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    baseline = verify_mode(
        mode="baseline",
        agent_id="baseline_noop",
        replay_filename="ext_sheep_snake_baseline_noop_seed42.json",
        notes="No-op baseline travels straight right into the wall (solved: false).",
        verified_at=verified_at,
    )
    scripted = verify_mode(
        mode="scripted",
        agent_id="scripted_food_seeker",
        replay_filename="ext_sheep_snake_scripted_food_seeker_seed42.json",
        notes="Greedy Manhattan food-seeker with 1-step safe-exit avoidance; honestly solved: false vs strict 50% fill (240 length / 1175 score) target.",
        verified_at=verified_at,
    )

    all_passed = (
        baseline["double_run_match"]
        and baseline["tape_replay_match"]
        and baseline["seed99_distinct"]
        and scripted["double_run_match"]
        and scripted["tape_replay_match"]
        and scripted["seed99_distinct"]
    )
    beats_baseline = scripted["meta"]["score"] > baseline["meta"]["score"]

    summary = {
        "adapter_id": "ext_sheep_snake",
        "upstream_repo": "https://github.com/Sheep42/ncurses-snake",
        "license": "MIT",
        "commit_sha": COMMIT_SHA,
        "verified_at": verified_at,
        "all_passed": all_passed,
        "beats_baseline": beats_baseline,
        "board": {
            "width": WIDTH,
            "height": HEIGHT,
            "area": WIDTH * HEIGHT,
            "target_length": TARGET_LENGTH,
            "target_fill_pct": round(100.0 * TARGET_LENGTH / (WIDTH * HEIGHT), 2),
            "target_score": (TARGET_LENGTH - 5) * 5,
            "max_steps": MAX_STEPS,
        },
        "replays": [
            baseline["replay_file"],
            scripted["replay_file"],
        ],
        "baseline": baseline,
        "scripted": scripted,
    }
    SUMMARY_PATH.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")

    print(
        f"ext_sheep_snake: all_passed={all_passed}, beats_baseline={beats_baseline}, "
        f"baseline_score={baseline['meta']['score']} (len={baseline['meta']['final_length']}, solved={baseline['solved']}), "
        f"scripted_score={scripted['meta']['score']} (len={scripted['meta']['final_length']}, solved={scripted['solved']}), "
        f"scripted_seed99_score={scripted['seed99_score']} (len={scripted['seed99_final_length']})"
    )
    return 0 if all_passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
