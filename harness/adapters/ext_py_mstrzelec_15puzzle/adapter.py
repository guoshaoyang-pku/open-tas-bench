#!/usr/bin/env python3
"""open-tas-bench adapter for m-strzelec/fifteen-puzzle-solver (MIT, commit 48e4932930f8).

Evaluates 8 diverse solvable 4x4 15-puzzle boards with two unmodified upstream agents:
  - baseline:   Algorithms(board).dfs("RDUL", limit=10)
  - tas_solver: Algorithms(board).astr("manh")

Every replay is double-run verified on fresh upstream Board instances and emits
strictly 16 JSON files under <out-dir>/ext_py_mstrzelec_15puzzle_<board>_<agent>.json.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import random
import socket
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

GAME_ID = "ext_py_mstrzelec_15puzzle"
UPSTREAM_REPO = "m-strzelec/fifteen-puzzle-solver"
UPSTREAM_URL = "https://github.com/m-strzelec/fifteen-puzzle-solver"
COMMIT_SHA = "48e4932930f828abc224f585b4b60db13046cab4"
LICENSE_NAME = "MIT"
METRIC_LABEL = "moves_to_solve (unsolved=+1000)"
DFS_DEPTH_LIMIT = 10
DFS_ORDER = "RDUL"
ASTR_HEURISTIC = "manh"
UNSOLVED_PENALTY = 1000

GOAL_STATE = [
    [1, 2, 3, 4],
    [5, 6, 7, 8],
    [9, 10, 11, 12],
    [13, 14, 15, 0],
]

BOARD_SPECS = [
    ("board_01_d04", 4, 101, "easy"),
    ("board_02_d06", 6, 102, "easy"),
    ("board_03_d08", 8, 103, "medium"),
    ("board_04_d10", 10, 104, "medium"),
    ("board_05_d12", 12, 205, "hard"),
    ("board_06_d14", 14, 206, "hard"),
    ("board_07_d15", 15, 207, "expert"),
    ("board_08_d16", 16, 208, "expert"),
]


def load_upstream(upstream_dir: Path):
    upstream_str = str(upstream_dir.resolve())
    if upstream_str not in sys.path:
        sys.path.insert(0, upstream_str)
    from Project.algorithms import Algorithms  # type: ignore
    from Project.board import Board  # type: ignore

    return Board, Algorithms


def manhattan_full(state: list[list[int]]) -> int:
    dist = 0
    for r in range(4):
        for c in range(4):
            val = state[r][c]
            if val != 0:
                gr, gc = divmod(val - 1, 4)
                dist += abs(r - gr) + abs(c - gc)
    return dist


def generate_board(Board: Any, steps: int, seed: int) -> list[list[int]]:
    rng = random.Random(seed)
    board = Board([row[:] for row in GOAL_STATE])
    opposite = {"U": "D", "D": "U", "L": "R", "R": "L"}
    last_dir: str | None = None
    for _ in range(steps):
        empty = board.find_empty()
        candidates = []
        for direction in ("U", "D", "L", "R"):
            if opposite.get(last_dir) == direction:
                continue
            next_state = board.move(empty, direction)
            if next_state is not None:
                candidates.append((direction, next_state))
        chosen_dir, chosen_state = rng.choice(candidates)
        board = Board(chosen_state)
        last_dir = chosen_dir
    return [row[:] for row in board.state]


def replay_and_check(Board: Any, initial_state: list[list[int]], actions: list[str]) -> tuple[list[list[int]], bool]:
    board = Board([row[:] for row in initial_state])
    for idx, direction in enumerate(actions):
        empty = board.find_empty()
        next_state = board.move(empty, direction)
        if next_state is None:
            raise RuntimeError(f"Illegal move {direction!r} at step {idx}")
        board = Board(next_state)
    return [row[:] for row in board.state], bool(board.is_solved())


def compute_hash(payload: dict[str, Any]) -> str:
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(canonical).hexdigest()


def run_agent(Board: Any, Algorithms: Any, initial_state: list[list[int]], agent_key: str) -> dict[str, Any]:
    board = Board([row[:] for row in initial_state])
    alg = Algorithms(board)
    t0 = time.perf_counter()
    if agent_key == "baseline":
        solution, num_states, num_processed, max_depth = alg.dfs(DFS_ORDER, DFS_DEPTH_LIMIT)
        agent_id = f"baseline_dfs_{DFS_ORDER.lower()}_d{DFS_DEPTH_LIMIT}"
    elif agent_key == "tas_solver":
        solution, num_states, num_processed, max_depth = alg.astr(ASTR_HEURISTIC)
        agent_id = f"tas_astar_{ASTR_HEURISTIC}"
    else:
        raise ValueError(f"Unknown agent_key: {agent_key}")
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)

    if solution == -1:
        actions: list[str] = []
        solved = False
        final_state = [row[:] for row in initial_state]
        final_score = UNSOLVED_PENALTY + manhattan_full(initial_state)
        frames_or_moves = 0
    else:
        actions = list(solution)
        final_state, solved = replay_and_check(Board, initial_state, actions)
        if not solved:
            raise RuntimeError(f"Agent {agent_key} claimed solution but replay did not solve!")
        frames_or_moves = len(actions)
        final_score = frames_or_moves

    hash_payload = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "agent_id": agent_id,
        "initial_state": initial_state,
        "actions": actions,
        "final_state": final_state,
        "solved": solved,
        "final_score": final_score,
        "num_states": int(num_states),
        "num_processed": int(num_processed),
        "max_depth": int(max_depth),
    }
    return {
        "agent_id": agent_id,
        "actions": actions,
        "final_state": final_state,
        "solved": solved,
        "final_score": final_score,
        "frames_or_moves": frames_or_moves,
        "num_states": int(num_states),
        "num_processed": int(num_processed),
        "max_depth": int(max_depth),
        "elapsed_ms": elapsed_ms,
        "determinism_hash": compute_hash(hash_payload),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Run ext_py_mstrzelec_15puzzle adapter")
    here = Path(__file__).resolve().parent
    parser.add_argument("--upstream-dir", type=Path, default=here / "upstream")
    parser.add_argument("--out-dir", type=Path, default=here.parent.parent.parent / "submissions" / "runs")
    parser.add_argument("--summary-out", type=Path, default=here / "summary.json")
    args = parser.parse_args()

    Board, Algorithms = load_upstream(args.upstream_dir)
    args.out_dir.mkdir(parents=True, exist_ok=True)

    host = socket.gethostname()
    now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    summary_runs: list[dict[str, Any]] = []
    written_files: list[str] = []

    for board_id, scramble_steps, seed, difficulty in BOARD_SPECS:
        initial_state = generate_board(Board, scramble_steps, seed)
        init_manh = manhattan_full(initial_state)

        for agent_key in ("baseline", "tas_solver"):
            run1 = run_agent(Board, Algorithms, initial_state, agent_key)
            run2 = run_agent(Board, Algorithms, initial_state, agent_key)

            if (
                run1["determinism_hash"] != run2["determinism_hash"]
                or run1["actions"] != run2["actions"]
                or run1["final_state"] != run2["final_state"]
                or run1["solved"] != run2["solved"]
                or run1["final_score"] != run2["final_score"]
            ):
                raise RuntimeError(f"Double-run mismatch for {board_id} / {agent_key}")

            replay_state, replay_solved = replay_and_check(Board, initial_state, run1["actions"])
            if replay_state != run1["final_state"] or replay_solved != run1["solved"]:
                raise RuntimeError(f"Clean replay mismatch for {board_id} / {agent_key}")

            level_id = f"{board_id}_{agent_key}"
            out_path = args.out_dir / f"{GAME_ID}_{board_id}_{agent_key}.json"

            record = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": level_id,
                "rng_seed": seed,
                "tick_rate_hz": 0,
                "final_score": run1["final_score"],
                "frames_or_moves": run1["frames_or_moves"],
                "metric_label": METRIC_LABEL,
                "higher_is_better": False,
                "determinism_hash": run1["determinism_hash"],
                "agent_id": run1["agent_id"],
                "verified_at": now_iso,
                "verified_double_run": True,
                "solved": run1["solved"],
                "is_cleared": run1["solved"],
                "notes": (
                    f"{board_id} ({difficulty}, scramble={scramble_steps}, init_manhattan={init_manh}) "
                    f"{agent_key}. Double-run verified on {host}."
                ),
                "actions": run1["actions"],
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_url": UPSTREAM_URL,
                    "upstream_commit": COMMIT_SHA,
                    "license": LICENSE_NAME,
                    "board_id": board_id,
                    "difficulty": difficulty,
                    "scramble_steps": scramble_steps,
                    "initial_manhattan": init_manh,
                    "initial_state": initial_state,
                    "final_state": run1["final_state"],
                    "solved": run1["solved"],
                    "strategy": "dfs" if agent_key == "baseline" else "astr",
                    "strategy_param": DFS_ORDER if agent_key == "baseline" else ASTR_HEURISTIC,
                    "dfs_depth_limit": DFS_DEPTH_LIMIT if agent_key == "baseline" else None,
                    "num_states_visited": run1["num_states"],
                    "num_states_processed": run1["num_processed"],
                    "max_depth": run1["max_depth"],
                    "elapsed_ms_run1": run1["elapsed_ms"],
                    "elapsed_ms_run2": run2["elapsed_ms"],
                    "double_run_hash_run1": run1["determinism_hash"],
                    "double_run_hash_run2": run2["determinism_hash"],
                    "host": host,
                },
            }

            out_path.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
            written_files.append(str(out_path))
            summary_runs.append(
                {
                    "file": out_path.name,
                    "board_id": board_id,
                    "difficulty": difficulty,
                    "scramble_steps": scramble_steps,
                    "agent_key": agent_key,
                    "agent_id": run1["agent_id"],
                    "solved": run1["solved"],
                    "frames_or_moves": run1["frames_or_moves"],
                    "final_score": run1["final_score"],
                    "num_states_visited": run1["num_states"],
                    "num_states_processed": run1["num_processed"],
                    "max_depth": run1["max_depth"],
                    "elapsed_ms_run1": run1["elapsed_ms"],
                    "elapsed_ms_run2": run2["elapsed_ms"],
                    "verified_double_run": True,
                    "determinism_hash": run1["determinism_hash"],
                }
            )
            print(
                f"[OK] {out_path.name}: solved={run1['solved']} moves={run1['frames_or_moves']} "
                f"score={run1['final_score']} states={run1['num_states']} "
                f"t1={run1['elapsed_ms']:.2f}ms t2={run2['elapsed_ms']:.2f}ms"
            )

    baseline_solved = sum(1 for r in summary_runs if r["agent_key"] == "baseline" and r["solved"])
    tas_solved = sum(1 for r in summary_runs if r["agent_key"] == "tas_solver" and r["solved"])
    baseline_moves = [r["frames_or_moves"] for r in summary_runs if r["agent_key"] == "baseline" and r["solved"]]
    tas_moves = [r["frames_or_moves"] for r in summary_runs if r["agent_key"] == "tas_solver" and r["solved"]]

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE_NAME,
        "verified_at": now_iso,
        "host": host,
        "total_runs": len(summary_runs),
        "verified_double_run_count": sum(1 for r in summary_runs if r["verified_double_run"]),
        "metric_label": METRIC_LABEL,
        "higher_is_better": False,
        "baseline_solved": baseline_solved,
        "baseline_total": len(BOARD_SPECS),
        "baseline_mean_moves_solved": round(sum(baseline_moves) / len(baseline_moves), 2) if baseline_moves else None,
        "tas_solved": tas_solved,
        "tas_total": len(BOARD_SPECS),
        "tas_mean_moves_solved": round(sum(tas_moves) / len(tas_moves), 2) if tas_moves else None,
        "runs": summary_runs,
    }
    args.summary_out.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(
        f"[DONE] Wrote {len(written_files)} replay JSONs and summary to {args.summary_out}. "
        f"baseline={baseline_solved}/{len(BOARD_SPECS)}, tas_solver={tas_solved}/{len(BOARD_SPECS)}."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
