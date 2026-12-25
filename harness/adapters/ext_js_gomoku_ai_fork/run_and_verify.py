#!/usr/bin/env python3
"""Deterministic double-run harness for ext_js_gomoku_ai_fork.

Runs harness/adapters/ext_js_gomoku_ai_fork/runner.mjs twice, verifies identical
canonical SHA-256 hashes (excluding wall-clock timings), writes summary.json
and submissions/runs/ext_js_gomoku_ai_fork_*.json replays.
"""
from __future__ import annotations

import hashlib
import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[3]
ADAPTER_DIR = Path(__file__).resolve().parent
RUNNER_PATH = ADAPTER_DIR / "runner.mjs"
RUNS_DIR = ROOT / "submissions" / "runs"

GAME_ID = "ext_js_gomoku_ai_fork"
AGENT_ID = "gomoku_ai_fork_ts_ab"
UPSTREAM_REPO = "https://github.com/sen-ltd/gomoku-ai"
COMMIT_SHA = "e24995dad2f010a4420190433171907cb1099bd0"


def canonical_sha256(payload: Any) -> str:
    blob = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(blob).hexdigest()


def run_once() -> dict[str, Any]:
    proc = subprocess.run(
        ["node", str(RUNNER_PATH)],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=True,
        timeout=300,
    )
    return json.loads(proc.stdout)


def strip_tactical_timings(tactical: dict[str, Any]) -> dict[str, Any]:
    return {
        "suite": tactical["suite"],
        "total": tactical["total"],
        "fork_solved": tactical["fork_solved"],
        "medium_solved": tactical["medium_solved"],
        "puzzles": [
            {k: v for k, v in p.items() if k not in ("fork_ms", "medium_ms")}
            for p in tactical["puzzles"]
        ],
    }


def main() -> int:
    run1 = run_once()
    run2 = run_once()

    t1 = strip_tactical_timings(run1["tactical"])
    t2 = strip_tactical_timings(run2["tactical"])
    h_tac_1 = canonical_sha256(t1)
    h_tac_2 = canonical_sha256(t2)
    if h_tac_1 != h_tac_2:
        raise RuntimeError(f"Tactical determinism mismatch: {h_tac_1} != {h_tac_2}")

    verified_at = datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    RUNS_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Tactical replay
    tac_replay = {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": t1["suite"],
        "rng_seed": 0,
        "tick_rate_hz": 0,
        "actions": [
            {"id": p["id"], "move": p["fork_move"], "solved": p["fork_solved"]}
            for p in t1["puzzles"]
        ],
        "final_score": t1["fork_solved"],
        "frames_or_moves": t1["total"],
        "metric_label": "tactical_puzzles_solved",
        "higher_is_better": True,
        "determinism_hash": h_tac_1,
        "agent_id": AGENT_ID,
        "verified_at": verified_at,
        "verified_double_run": True,
        "notes": (
            f"{AGENT_ID} solved {t1['fork_solved']}/{t1['total']} tactical puzzles "
            f"vs upstream gomoku_ai_medium_d2 {t1['medium_solved']}/{t1['total']}."
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "baseline_medium_d2_solved": t1["medium_solved"],
            "puzzles": t1["puzzles"],
        },
    }
    tac_path = RUNS_DIR / f"{GAME_ID}_hard_tactical_v1.json"
    tac_path.write_text(json.dumps(tac_replay, indent=2) + "\n", encoding="utf-8")

    # 2. Match replays
    match_summaries = []
    for m1, m2 in zip(run1["matches"], run2["matches"]):
        hm1 = canonical_sha256(m1)
        hm2 = canonical_sha256(m2)
        if hm1 != hm2:
            raise RuntimeError(f"Match determinism mismatch for {m1['match_id']}: {hm1} != {hm2}")

        mid = m1["match_id"]
        fork_is_black = m1["black_agent"] == AGENT_ID
        fork_is_white = m1["white_agent"] == AGENT_ID
        if fork_is_black and fork_is_white:
            final_score = 1 if m1["winner"] == "black" else (0 if m1["winner"] == "draw" else -1)
            metric_label = "selfplay_black_outcome"
        elif fork_is_black:
            final_score = 1 if m1["winner"] == "black" else (0 if m1["winner"] == "draw" else -1)
            metric_label = "match_outcome_fork_black"
        else:
            final_score = 1 if m1["winner"] == "white" else (0 if m1["winner"] == "draw" else -1)
            metric_label = "match_outcome_fork_white"

        file_slug = mid.replace("-", "_")
        replay = {
            "schema_version": "1.0",
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "level_id": mid,
            "rng_seed": 0,
            "tick_rate_hz": 0,
            "actions": [[mv["r"], mv["c"]] for mv in m1["moves"]],
            "final_score": final_score,
            "frames_or_moves": m1["plies"],
            "metric_label": metric_label,
            "higher_is_better": True,
            "determinism_hash": hm1,
            "agent_id": AGENT_ID,
            "verified_at": verified_at,
            "verified_double_run": True,
            "notes": (
                f"{m1['black_agent']} (Black) vs {m1['white_agent']} (White): "
                f"winner={m1['winner']} ({m1['reason']}) in {m1['plies']} plies."
            ),
            "extra": {
                "upstream_repo": UPSTREAM_REPO,
                "black_agent": m1["black_agent"],
                "white_agent": m1["white_agent"],
                "winner": m1["winner"],
                "reason": m1["reason"],
                "plies": m1["plies"],
            },
        }
        mp = RUNS_DIR / f"{GAME_ID}_{file_slug}.json"
        mp.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")

        match_summaries.append({
            "match_id": mid,
            "replay_file": f"submissions/runs/{mp.name}",
            "black_agent": m1["black_agent"],
            "white_agent": m1["white_agent"],
            "winner": m1["winner"],
            "reason": m1["reason"],
            "plies": m1["plies"],
            "fork_score": final_score,
            "determinism_hash": hm1,
            "verified_double_run": True,
        })

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "license": "MIT",
        "commit_sha": COMMIT_SHA,
        "local_source": "/tmp/open-tas-ext-batch16/gomoku-ai",
        "ruleset": "freestyle_gomoku_15x15_5plus",
        "agent_id": AGENT_ID,
        "baseline_opponent": "gomoku_ai_medium_d2",
        "verified_at": verified_at,
        "tactical": {
            "suite": t1["suite"],
            "replay_file": f"submissions/runs/{tac_path.name}",
            "fork_solved": t1["fork_solved"],
            "medium_solved": t1["medium_solved"],
            "total": t1["total"],
            "determinism_hash": h_tac_1,
            "verified_double_run": True,
            "missed_by_fork": [p["id"] for p in t1["puzzles"] if not p["fork_solved"]],
            "missed_by_medium": [p["id"] for p in t1["puzzles"] if not p["medium_solved"]],
            "puzzles": run1["tactical"]["puzzles"],
        },
        "matches": match_summaries,
    }
    summary_path = ADAPTER_DIR / "summary.json"
    summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")

    print(f"OK double-run verified for {GAME_ID} ({COMMIT_SHA[:12]})")
    print(
        f"  tactical: fork {t1['fork_solved']}/{t1['total']} "
        f"(missed: {summary['tactical']['missed_by_fork']}), "
        f"medium_d2 {t1['medium_solved']}/{t1['total']} "
        f"(missed: {summary['tactical']['missed_by_medium']})"
    )
    print(f"  tactical hash: {h_tac_1}")
    for ms in match_summaries:
        print(
            f"  {ms['match_id']}: winner={ms['winner']} ({ms['reason']}) "
            f"plies={ms['plies']} fork_score={ms['fork_score']} "
            f"hash={ms['determinism_hash'][:19]}..."
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
