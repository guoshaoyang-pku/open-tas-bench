#!/usr/bin/env python3
"""open-tas-bench adapter for gliderkite/puzzle15 (MIT, commit 2598ea09134f)."""

from __future__ import annotations

import hashlib
import heapq
import json
import os
import platform
import random
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
UPSTREAM_DIR = HERE / "upstream"
if str(UPSTREAM_DIR) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_DIR))

import puzzle15  # noqa: E402

GAME_ID = "ext_py_gliderkite_puzzle15"
COMMIT_SHA = "2598ea09134f06b269a0983fde490f0fbb2ea3a8"
SCHEMA_VERSION = "1.0"
METRIC_LABEL = "solve_score (1000-moves if solved, else max(0, 100-final_manhattan))"
MAX_BASELINE_MOVES = 80
MAX_TAS_EXPANSIONS = 25000
SOLVED_BOARD = list(range(1, 17))


def _canonical_json(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=True)


def _sha256_prefixed(payload: Any) -> str:
    digest = hashlib.sha256(_canonical_json(payload).encode("utf-8")).hexdigest()
    return f"sha256:{digest}"


def _make_board(walk_steps: int, seed: int) -> list[int]:
    """Generate a deterministic solvable 15-puzzle by walking from the goal state."""
    rng = random.Random(seed)
    board = list(SOLVED_BOARD)
    prev_empty = -1
    for _ in range(walk_steps):
        empty = board.index(16)
        nbrs = [n for n in puzzle15._neighbors(board, empty) if n != prev_empty]
        nxt = rng.choice(nbrs)
        board[empty], board[nxt] = board[nxt], board[empty]
        prev_empty = empty
    assert puzzle15.is_solvable(board), f"Generated unsolvable board for seed={seed}"
    assert not puzzle15.is_solved(board), f"Generated already-solved board for seed={seed}"
    return board


PUZZLES: list[dict[str, Any]] = [
    {"id": "near_solved_5", "difficulty": "easy", "seed": 101, "walk_steps": 5},
    {"id": "shallow_8", "difficulty": "easy", "seed": 202, "walk_steps": 8},
    {"id": "corner_twist_12", "difficulty": "medium_easy", "seed": 303, "walk_steps": 12},
    {"id": "mid_scramble_16", "difficulty": "medium", "seed": 404, "walk_steps": 16},
    {"id": "cross_swap_20", "difficulty": "medium", "seed": 505, "walk_steps": 20},
    {"id": "deep_walk_26", "difficulty": "medium_hard", "seed": 606, "walk_steps": 26},
    {"id": "twisted_rows_34", "difficulty": "hard", "seed": 707, "walk_steps": 34},
    {"id": "full_mix_46", "difficulty": "hard", "seed": 808, "walk_steps": 46},
]


def _replay_and_verify(initial_board: list[int], raw_moves: list[tuple[int, int]]) -> tuple[list[int], list[dict[str, Any]]]:
    """Replay (tile_idx, empty_idx) moves on a copy of initial_board and verify legality."""
    board = list(initial_board)
    actions: list[dict[str, Any]] = []
    for i, (src, dst) in enumerate(raw_moves):
        if board[dst] != 16 and board[src] == 16:
            src, dst = dst, src
        if board[dst] != 16:
            raise ValueError(f"Illegal move {i}: neither {src} nor {dst} is empty")
        if src not in list(puzzle15._neighbors(board, dst)):
            raise ValueError(f"Illegal move {i}: {src} is not adjacent to {dst}")
        tile_val = board[src]
        board[src], board[dst] = board[dst], board[src]
        actions.append({
            "i": i,
            "tile": tile_val,
            "from_idx": src,
            "to_idx": dst,
        })
    return board, actions


def _run_baseline_greedy(initial_board: list[int]) -> dict[str, Any]:
    """Bounded greedy Manhattan descent using upstream manhattan_dist and _neighbors."""
    board = list(initial_board)
    raw_moves: list[tuple[int, int]] = []
    last_empty = -1
    cur_h = puzzle15.manhattan_dist(board)
    termination_reason = "max_moves_reached"

    for _ in range(MAX_BASELINE_MOVES):
        if puzzle15.is_solved(board):
            termination_reason = "solved"
            break
        empty = board.index(16)
        candidates: list[tuple[int, int, int]] = []
        for nbr in puzzle15._neighbors(board, empty):
            if nbr == last_empty:
                continue
            cand = list(board)
            cand[nbr], cand[empty] = cand[empty], cand[nbr]
            h = puzzle15.manhattan_dist(cand)
            candidates.append((h, nbr, board[nbr]))
        if not candidates:
            termination_reason = "no_legal_moves"
            break
        candidates.sort(key=lambda t: (t[0], t[1]))
        best_h, best_nbr, _ = candidates[0]
        if best_h > cur_h:
            termination_reason = "local_minimum_stuck"
            break
        board[best_nbr], board[empty] = board[empty], board[best_nbr]
        raw_moves.append((best_nbr, empty))
        last_empty = empty
        cur_h = best_h
    else:
        if puzzle15.is_solved(board):
            termination_reason = "solved"

    if puzzle15.is_solved(board):
        termination_reason = "solved"

    return {
        "raw_moves": raw_moves,
        "termination_reason": termination_reason,
        "expansions": len(raw_moves),
        "heuristic_seed_len": None,
        "search_exhausted": False,
    }


def _run_tas_upstream(initial_board: list[int]) -> dict[str, Any]:
    """Upstream puzzle15 solver: heuristic seed + bounded priority-queue refinement."""
    heuristic_sol = puzzle15.solve15_heuristic(list(initial_board), subOpt=True)
    best_steps: list[tuple[int, int]] | None = list(heuristic_sol) if heuristic_sol else None
    heuristic_seed_len = len(best_steps) if best_steps is not None else None

    if best_steps is None:
        # Fallback to plain upstream heuristic without subOpt 8-puzzle optimal search
        heuristic_plain = puzzle15.solve15_heuristic(list(initial_board), subOpt=False)
        if heuristic_plain:
            best_steps = list(heuristic_plain)
            heuristic_seed_len = len(best_steps)

    # Bounded priority-queue search using upstream Puzzle and _compute_priority
    start_h = puzzle15.manhattan_dist(initial_board)
    frontier: list[tuple[int, int, int, puzzle15.Puzzle]] = []
    counter = 0
    heapq.heappush(frontier, (start_h, 0, counter, puzzle15.Puzzle(list(initial_board), [], start_h)))
    visited_best: dict[tuple[int, ...], int] = {tuple(initial_board): 0}
    expansions = 0
    search_exhausted = False

    while frontier and expansions < MAX_TAS_EXPANSIONS:
        _, g_cur, _, curr_state = heapq.heappop(frontier)
        expansions += 1
        if puzzle15.is_solved(curr_state.puzzle):
            if best_steps is None or len(curr_state.steps) < len(best_steps):
                best_steps = list(curr_state.steps)
            continue
        if best_steps is not None and g_cur + curr_state.priority >= len(best_steps):
            continue
        for move in curr_state.valid_moves():
            priority = puzzle15._compute_priority(curr_state.puzzle, move, curr_state.priority)
            new_g = g_cur + 1
            if best_steps is not None and new_g + priority >= len(best_steps):
                continue
            nxt_state = curr_state.apply_move(move, priority)
            key = tuple(nxt_state.puzzle)
            prev_g = visited_best.get(key)
            if prev_g is not None and prev_g <= new_g:
                continue
            visited_best[key] = new_g
            counter += 1
            # Deterministic A* priority (f = g + h, tie-break by h then counter)
            heapq.heappush(frontier, (new_g + priority, new_g, counter, nxt_state))
    else:
        if not frontier:
            search_exhausted = True

    if best_steps is None:
        return {
            "raw_moves": [],
            "termination_reason": "unsolved_within_budget",
            "expansions": expansions,
            "heuristic_seed_len": heuristic_seed_len,
            "search_exhausted": search_exhausted,
        }

    termination_reason = "optimal_proven" if search_exhausted else "solved_upstream_bounded"
    return {
        "raw_moves": best_steps,
        "termination_reason": termination_reason,
        "expansions": expansions,
        "heuristic_seed_len": heuristic_seed_len,
        "search_exhausted": search_exhausted,
    }


def _execute_once(puzzle_spec: dict[str, Any], policy: str) -> dict[str, Any]:
    initial_board = _make_board(puzzle_spec["walk_steps"], puzzle_spec["seed"])
    initial_manhattan = puzzle15.manhattan_dist(initial_board)
    initial_hamming = puzzle15.hamming_dist(initial_board)

    t0 = time.perf_counter()
    if policy == "baseline":
        res = _run_baseline_greedy(initial_board)
        agent_id = "baseline_greedy_manhattan"
    elif policy == "tas":
        res = _run_tas_upstream(initial_board)
        agent_id = "tas_upstream_solver"
    else:
        raise ValueError(f"Unknown policy: {policy}")
    elapsed_ms = (time.perf_counter() - t0) * 1000.0

    final_board, actions = _replay_and_verify(initial_board, res["raw_moves"])
    solved = bool(puzzle15.is_solved(final_board))
    final_manhattan = int(puzzle15.manhattan_dist(final_board))
    final_hamming = int(puzzle15.hamming_dist(final_board))
    moves = len(actions)
    final_score = (1000 - moves) if solved else max(0, 100 - final_manhattan)

    level_id = f"{puzzle_spec['id']}_{policy}"
    actions_sha256 = _sha256_prefixed(actions)
    state_sha256 = _sha256_prefixed(final_board)
    determinism_payload = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "agent_id": agent_id,
        "rng_seed": puzzle_spec["seed"],
        "initial_board": initial_board,
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
        "solved": solved,
        "moves": moves,
        "final_score": final_score,
    }
    determinism_hash = _sha256_prefixed(determinism_payload)

    return {
        "schema_version": SCHEMA_VERSION,
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": puzzle_spec["seed"],
        "tick_rate_hz": 0,
        "actions": actions,
        "final_score": final_score,
        "frames_or_moves": moves,
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "determinism_hash": determinism_hash,
        "agent_id": agent_id,
        "verified_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "verified_double_run": True,
        "solved": solved,
        "is_cleared": solved,
        "extra": {
            "puzzle_id": puzzle_spec["id"],
            "difficulty": puzzle_spec["difficulty"],
            "walk_steps": puzzle_spec["walk_steps"],
            "policy": policy,
            "initial_board": initial_board,
            "final_board": final_board,
            "initial_manhattan": initial_manhattan,
            "final_manhattan": final_manhattan,
            "initial_hamming": initial_hamming,
            "final_hamming": final_hamming,
            "moves": moves,
            "solved": solved,
            "expansions": res["expansions"],
            "heuristic_seed_len": res["heuristic_seed_len"],
            "search_exhausted": res["search_exhausted"],
            "termination_reason": res["termination_reason"],
            "actions_sha256": actions_sha256,
            "state_sha256": state_sha256,
            "elapsed_ms": round(elapsed_ms, 3),
        },
    }


def main() -> int:
    out_dir = Path(os.environ.get("OUT_DIR", HERE / "out"))
    out_dir.mkdir(parents=True, exist_ok=True)
    host = platform.node()

    rows: list[dict[str, Any]] = []
    all_ok = True

    for spec in PUZZLES:
        for policy in ("baseline", "tas"):
            r1 = _execute_once(spec, policy)
            r2 = _execute_once(spec, policy)

            det_match = r1["determinism_hash"] == r2["determinism_hash"]
            act_match = r1["extra"]["actions_sha256"] == r2["extra"]["actions_sha256"]
            st_match = r1["extra"]["state_sha256"] == r2["extra"]["state_sha256"]
            if not (det_match and act_match and st_match):
                all_ok = False
                raise RuntimeError(
                    f"Double-run mismatch for {r1['level_id']}: det={det_match} act={act_match} st={st_match}"
                )

            r1_ms = r1["extra"].pop("elapsed_ms")
            r2_ms = r2["extra"].pop("elapsed_ms")
            r1["extra"]["determinism_hash_match"] = det_match
            r1["extra"]["actions_sha256_match"] = act_match
            r1["extra"]["state_sha256_match"] = st_match
            r1["extra"]["run1_elapsed_ms"] = r1_ms
            r1["extra"]["run2_elapsed_ms"] = r2_ms
            r1["extra"]["double_run_elapsed_ms"] = round(r1_ms + r2_ms, 3)
            r1["extra"]["host"] = host
            r1["notes"] = (
                f"{spec['id']} ({spec['difficulty']}, walk={spec['walk_steps']}) {policy}. "
                f"Double-run verified on {host}."
            )

            out_path = out_dir / f"{GAME_ID}_{spec['id']}_{policy}.json"
            out_path.write_text(json.dumps(r1, indent=2) + "\n", encoding="utf-8")

            rows.append({
                "file": out_path.name,
                "puzzle_id": spec["id"],
                "difficulty": spec["difficulty"],
                "walk_steps": spec["walk_steps"],
                "policy": policy,
                "initial_manhattan": r1["extra"]["initial_manhattan"],
                "final_manhattan": r1["extra"]["final_manhattan"],
                "moves": r1["frames_or_moves"],
                "solved": r1["solved"],
                "final_score": r1["final_score"],
                "expansions": r1["extra"]["expansions"],
                "heuristic_seed_len": r1["extra"]["heuristic_seed_len"],
                "search_exhausted": r1["extra"]["search_exhausted"],
                "termination_reason": r1["extra"]["termination_reason"],
                "determinism_hash": r1["determinism_hash"],
                "actions_sha256": r1["extra"]["actions_sha256"],
                "state_sha256": r1["extra"]["state_sha256"],
                "determinism_hash_match": det_match,
                "actions_sha256_match": act_match,
                "state_sha256_match": st_match,
                "double_run_elapsed_ms": r1["extra"]["double_run_elapsed_ms"],
            })

    summary = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "host": host,
        "python_version": platform.python_version(),
        "generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "total_runs": len(rows),
        "all_double_run_match": all_ok,
        "baseline_solved": sum(1 for r in rows if r["policy"] == "baseline" and r["solved"]),
        "tas_solved": sum(1 for r in rows if r["policy"] == "tas" and r["solved"]),
        "total_solved": sum(1 for r in rows if r["solved"]),
        "runs": rows,
    }
    (out_dir / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
