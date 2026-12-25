#!/usr/bin/env python3
"""Double-run SHA-256 verifier and replay exporter for ext_ncurses_minesweeper."""
from __future__ import annotations

import hashlib
import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path

ADAPTER_DIR = Path(__file__).resolve().parent
REPO_ROOT = ADAPTER_DIR.parent.parent.parent
BIN_PATH = ADAPTER_DIR / "bin" / "minesweeper_headless"
RUNS_DIR = REPO_ROOT / "submissions" / "runs"
SUMMARY_PATH = ADAPTER_DIR / "verify_summary.json"

COMMIT_SHA = "48085a200e5ba1b0431b64474d1c19da5226db1d"
UPSTREAM_REPO = "https://github.com/JoshuaS3/ncurses-minesweeper"
WIDTH, HEIGHT, MINES = 9, 9, 10
LEVEL_ID = f"{WIDTH}x{HEIGHT}_m{MINES}"


def run_driver(mode: str, seed: int, actions: list[str] | None = None) -> dict:
    cmd = [
        str(BIN_PATH),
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


def verify_mode(mode: str, agent_id: str) -> tuple[dict, dict]:
    r1 = run_driver(mode, 42)
    r2 = run_driver(mode, 42)
    h1, h2 = canonical_hash(r1), canonical_hash(r2)
    assert h1 == h2, f"{mode} double-run mismatch on seed 42: {h1} != {h2}"

    rep = run_driver("replay", 42, actions=r1["actions"])
    h_rep = canonical_hash(rep)
    assert h_rep == h1, f"{mode} tape-replay mismatch on seed 42: {h_rep} != {h1}"

    r99 = run_driver(mode, 99)
    h99 = canonical_hash(r99)
    assert h99 != h1, f"{mode} seed 99 produced same hash as seed 42!"

    info = {
        "mode": mode,
        "agent_id": agent_id,
        "seed": 42,
        "sha256": h1,
        "double_run_match": True,
        "tape_replay_match": True,
        "seed99_sha256": h99,
        "seed99_score": r99["score"],
        "seed99_won": r99["won"],
        "seed99_moves": r99["moves"],
        "seed99_distinct": True,
        "meta": {k: v for k, v in r1.items() if k != "actions"},
    }
    return info, r1


def main() -> None:
    if not BIN_PATH.exists():
        raise FileNotFoundError(f"Missing binary: {BIN_PATH}. Run build.sh first.")

    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    b_info, b_run = verify_mode("baseline", "baseline_row_sweep")
    s_info, s_run = verify_mode("scripted", "scripted_deductive_solver")

    beats_baseline = (
        (s_run["won"] and not b_run["won"])
        or (s_run["safe_cells_opened"] > b_run["safe_cells_opened"])
    )

    out_files = [
        ("baseline", b_info, b_run, "submissions/runs/ext_ncurses_minesweeper_baseline_sweep_seed42.json"),
        ("scripted", s_info, s_run, "submissions/runs/ext_ncurses_minesweeper_scripted_deductive_seed42.json"),
    ]

    for _, info, run, rel_path in out_files:
        replay_doc = {
            "schema_version": "1.0",
            "game_id": "ext_ncurses_minesweeper",
            "commit_sha": COMMIT_SHA,
            "level_id": LEVEL_ID,
            "rng_seed": 42,
            "tick_rate_hz": 1,
            "actions": run["actions"],
            "final_score": run["score"],
            "frames_or_moves": run["moves"],
            "metric_label": "safe_cells_opened",
            "higher_is_better": True,
            "determinism_hash": f"sha256:{info['sha256']}",
            "agent_id": info["agent_id"],
            "verified_at": verified_at,
            "verified_double_run": True,
            "notes": (
                "JoshuaS3/ncurses-minesweeper headless native C adapter compiling upstream "
                "src/game/*.c unmodified via shim/ncurses.h (no ncurses GUI dependency). "
                "actions are cursor/input chars (U/D/L/R/F/O) routed through game(&state, ch)."
            ),
            "extra": {
                "status": run["status"],
                "won": run["won"],
                "safe_cells_total": run["safe_cells_total"],
                "safe_cells_opened": run["safe_cells_opened"],
                "flags_placed": run["flags_placed"],
                "mines_left": run["mines_left"],
                "tape_replay_match": info["tape_replay_match"],
                "seed99_hash": f"sha256:{info['seed99_sha256']}",
                "seed99_distinct": info["seed99_distinct"],
                "seed99_score": info["seed99_score"],
                "seed99_won": info["seed99_won"],
                "seed99_moves": info["seed99_moves"],
            },
        }
        (REPO_ROOT / rel_path).write_text(json.dumps(replay_doc, indent=2) + "\n", encoding="utf-8")

    summary = {
        "adapter_id": "ext_ncurses_minesweeper",
        "upstream_repo": UPSTREAM_REPO,
        "license": "MIT",
        "commit_sha": COMMIT_SHA,
        "verified_at": verified_at,
        "all_passed": bool(
            b_info["double_run_match"]
            and b_info["tape_replay_match"]
            and b_info["seed99_distinct"]
            and s_info["double_run_match"]
            and s_info["tape_replay_match"]
            and s_info["seed99_distinct"]
            and beats_baseline
        ),
        "beats_baseline": beats_baseline,
        "board": {"width": WIDTH, "height": HEIGHT, "mines": MINES, "safe_cells_total": WIDTH * HEIGHT - MINES},
        "replays": [p for _, _, _, p in out_files],
        "baseline": b_info,
        "scripted": s_info,
    }
    SUMMARY_PATH.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "all_passed": summary["all_passed"],
        "beats_baseline": beats_baseline,
        "baseline_score": b_run["score"],
        "baseline_won": b_run["won"],
        "baseline_moves": b_run["moves"],
        "baseline_sha256": b_info["sha256"],
        "scripted_score": s_run["score"],
        "scripted_won": s_run["won"],
        "scripted_moves": s_run["moves"],
        "scripted_sha256": s_info["sha256"],
        "baseline_seed99_sha256": b_info["seed99_sha256"],
        "scripted_seed99_sha256": s_info["seed99_sha256"],
    }, indent=2))


if __name__ == "__main__":
    main()
