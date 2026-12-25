#!/usr/bin/env python3
"""Multi-seed Expert (30x16, 99 mines) double-run verifier for ext_ncurses_minesweeper_hard.

Reuses harness/adapters/ext_ncurses_minesweeper/bin/minesweeper_headless read-only.
Never modifies ext_ncurses_minesweeper/, data/, or site/.
"""
from __future__ import annotations

import hashlib
import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path

ADAPTER_DIR = Path(__file__).resolve().parent
REPO_ROOT = ADAPTER_DIR.parent.parent.parent
REUSED_BIN = REPO_ROOT / "harness" / "adapters" / "ext_ncurses_minesweeper" / "bin" / "minesweeper_headless"
RUNS_DIR = REPO_ROOT / "submissions" / "runs"
SUMMARY_PATH = ADAPTER_DIR / "summary.json"

ADAPTER_ID = "ext_ncurses_minesweeper_hard"
UPSTREAM_REPO = "https://github.com/JoshuaS3/ncurses-minesweeper"
COMMIT_SHA = "48085a200e5ba1b0431b64474d1c19da5226db1d"

WIDTH, HEIGHT, MINES = 30, 16, 99
SAFE_TOTAL = WIDTH * HEIGHT - MINES
MINE_DENSITY = round(MINES / (WIDTH * HEIGHT), 5)
LEVEL_ID = f"{WIDTH}x{HEIGHT}_m{MINES}"
SEEDS = [1, 7, 13, 42, 99]

AGENTS = [
    ("baseline", "baseline_row_sweep", "baseline"),
    ("scripted", "scripted_deductive_solver", "deductive"),
]


def run_driver(mode: str, seed: int, actions: list[str] | None = None) -> dict:
    cmd = [
        str(REUSED_BIN),
        "--seed", str(seed),
        "--mode", mode,
        "--width", str(WIDTH),
        "--height", str(HEIGHT),
        "--mines", str(MINES),
    ]
    stdin_data = "".join(actions) if actions is not None else None
    proc = subprocess.run(cmd, input=stdin_data, text=True, capture_output=True, check=True)
    return json.loads(proc.stdout)


def canonical_hash(result: dict) -> str:
    payload = {
        "seed": result["seed"],
        "width": result["width"],
        "height": result["height"],
        "mines": result["mines"],
        "status": result["status"],
        "won": result["won"],
        "safe_cells_opened": result["safe_cells_opened"],
        "flags_placed": result["flags_placed"],
        "mines_left": result["mines_left"],
        "moves": result["moves"],
        "board_state": result["board_state"],
        "actions": result["actions"],
    }
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def verify_seed(mode: str, agent_id: str, seed: int) -> tuple[dict, dict]:
    r1 = run_driver(mode, seed)
    r2 = run_driver(mode, seed)
    h1, h2 = canonical_hash(r1), canonical_hash(r2)
    assert h1 == h2, f"{mode} seed={seed} double-run mismatch: {h1} != {h2}"

    rep = run_driver("replay", seed, actions=r1["actions"])
    h_rep = canonical_hash(rep)
    assert h_rep == h1, f"{mode} seed={seed} tape-replay mismatch: {h_rep} != {h1}"

    info = {
        "seed": seed,
        "mode": mode,
        "agent_id": agent_id,
        "status": r1["status"],
        "solved": bool(r1["won"]),
        "won": bool(r1["won"]),
        "score": r1["score"],
        "safe_cells_opened": r1["safe_cells_opened"],
        "safe_cells_total": r1["safe_cells_total"],
        "flags_placed": r1["flags_placed"],
        "mines_left": r1["mines_left"],
        "moves": r1["moves"],
        "sha256": h1,
        "double_run_match": True,
        "tape_replay_match": True,
    }
    return info, r1


def main() -> None:
    if not REUSED_BIN.exists():
        raise FileNotFoundError(
            f"Missing reused binary: {REUSED_BIN}. Build ext_ncurses_minesweeper first."
        )

    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    agent_summaries: dict[str, dict] = {}
    replay_paths: list[str] = []
    all_hashes: list[str] = []

    for mode, agent_id, slug in AGENTS:
        seed_results: list[dict] = []
        for seed in SEEDS:
            info, run = verify_seed(mode, agent_id, seed)
            rel_path = f"submissions/runs/{ADAPTER_ID}_{slug}_expert_seed{seed}.json"
            replay_doc = {
                "schema_version": "1.0",
                "game_id": ADAPTER_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": LEVEL_ID,
                "rng_seed": seed,
                "tick_rate_hz": 1,
                "actions": run["actions"],
                "final_score": run["score"],
                "frames_or_moves": run["moves"],
                "metric_label": "safe_cells_opened",
                "higher_is_better": True,
                "determinism_hash": f"sha256:{info['sha256']}",
                "agent_id": agent_id,
                "verified_at": verified_at,
                "verified_double_run": True,
                "notes": (
                    "JoshuaS3/ncurses-minesweeper Expert 30x16 (99 mines) hard stress suite. "
                    "Reuses harness/adapters/ext_ncurses_minesweeper/bin/minesweeper_headless read-only "
                    "(unmodified upstream src/game/*.c via shim/ncurses.h). "
                    "Deductive solver uses public board state only (no peeking at hidden is_bomb flags)."
                ),
                "extra": {
                    "status": run["status"],
                    "solved": bool(run["won"]),
                    "won": bool(run["won"]),
                    "safe_cells_total": run["safe_cells_total"],
                    "safe_cells_opened": run["safe_cells_opened"],
                    "flags_placed": run["flags_placed"],
                    "mines_left": run["mines_left"],
                    "mine_density": MINE_DENSITY,
                    "tape_replay_match": info["tape_replay_match"],
                    "reused_engine": "harness/adapters/ext_ncurses_minesweeper/bin/minesweeper_headless",
                },
            }
            (REPO_ROOT / rel_path).write_text(json.dumps(replay_doc, indent=2) + "\n", encoding="utf-8")
            info["replay_file"] = rel_path
            seed_results.append(info)
            replay_paths.append(rel_path)
            all_hashes.append(info["sha256"])

        wins = sum(1 for r in seed_results if r["solved"])
        losses = len(seed_results) - wins
        total_score = sum(r["safe_cells_opened"] for r in seed_results)
        avg_score = round(total_score / len(seed_results), 2)
        agent_summaries[mode] = {
            "agent_id": agent_id,
            "wins": wins,
            "losses": losses,
            "total_seeds": len(seed_results),
            "win_rate": round(wins / len(seed_results), 4),
            "total_safe_cells_opened": total_score,
            "max_possible_safe_cells": SAFE_TOTAL * len(seed_results),
            "avg_safe_cells_opened": avg_score,
            "seeds": seed_results,
        }

    distinct_hashes = len(set(all_hashes)) == len(all_hashes)
    base_s = agent_summaries["baseline"]
    ded_s = agent_summaries["scripted"]
    beats_baseline = (
        ded_s["wins"] > base_s["wins"]
        or ded_s["total_safe_cells_opened"] > base_s["total_safe_cells_opened"]
    )
    all_double_and_replay = all(
        r["double_run_match"] and r["tape_replay_match"]
        for m in ("baseline", "scripted")
        for r in agent_summaries[m]["seeds"]
    )

    summary = {
        "adapter_id": ADAPTER_ID,
        "upstream_repo": UPSTREAM_REPO,
        "reused_adapter": "harness/adapters/ext_ncurses_minesweeper",
        "license": "MIT",
        "commit_sha": COMMIT_SHA,
        "verified_at": verified_at,
        "board": {
            "preset": "expert",
            "width": WIDTH,
            "height": HEIGHT,
            "mines": MINES,
            "safe_cells_total": SAFE_TOTAL,
            "mine_density": MINE_DENSITY,
        },
        "seeds": SEEDS,
        "all_passed": bool(all_double_and_replay and distinct_hashes and beats_baseline),
        "all_hashes_distinct": distinct_hashes,
        "beats_baseline": beats_baseline,
        "has_honest_losses": bool(ded_s["losses"] > 0 and base_s["losses"] > 0),
        "replays": replay_paths,
        "baseline": base_s,
        "scripted_deductive": ded_s,
    }
    SUMMARY_PATH.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")

    print(json.dumps({
        "all_passed": summary["all_passed"],
        "all_hashes_distinct": distinct_hashes,
        "beats_baseline": beats_baseline,
        "has_honest_losses": summary["has_honest_losses"],
        "replays_written": len(replay_paths),
        "baseline": {
            "wins": base_s["wins"],
            "losses": base_s["losses"],
            "avg_score": base_s["avg_safe_cells_opened"],
        },
        "scripted_deductive": {
            "wins": ded_s["wins"],
            "losses": ded_s["losses"],
            "avg_score": ded_s["avg_safe_cells_opened"],
        },
    }, indent=2))


if __name__ == "__main__":
    main()
