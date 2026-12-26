#!/usr/bin/env python3
"""open-tas-bench adapter for shinbatsu/Nonogram-Solver (Python, MIT, commit 2a4a1af2a96d).

Compares:
  - baseline: single-pass upstream solve_lines propagation (rows once, cols once; no backtracking)
  - tas:      upstream iterative cycle (solve_lines + memoized dp) + deterministic probing/backtracking

Produces 16 canonical replay JSONs (8 puzzles x 2 policies) with 100% double-run
verification on determinism_hash, actions_sha256, and state_sha256.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import platform
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
UPSTREAM_DIR = HERE / "upstream"
if str(UPSTREAM_DIR) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_DIR))

import line_solver as up_line_solver  # noqa: E402
import main as up_main  # noqa: E402

GAME_ID = "ext_py_nonogram_shinbatsu"
UPSTREAM_REPO = "shinbatsu/Nonogram-Solver"
COMMIT_SHA = "2a4a1af2a96d067270c57900c5053309515314ac"
LICENSE_NAME = "MIT"
METRIC_LABEL = "cells_resolved_of_total (clear_bonus=+1000, +1_per_resolved_cell)"
MAX_BACKTRACK_NODES = 512

# 8 diverse deterministic Nonogram puzzles spanning 5x5 to 20x20.
# Target-grid puzzles derive row/col clues directly; upstream_20x20 uses the
# exact (column_clues, row_clues) tuple shipped in upstream main.py.
PUZZLES: list[dict[str, Any]] = [
    {
        "puzzle_id": "plus_5x5",
        "difficulty_tier": "easy",
        "rng_seed": 1101,
        "grid": [
            "..X..",
            "..X..",
            "XXXXX",
            "..X..",
            "..X..",
        ],
    },
    {
        "puzzle_id": "stairs_6x6",
        "difficulty_tier": "easy",
        "rng_seed": 1202,
        "grid": [
            "X.....",
            "XX....",
            "XXX...",
            "XXXX..",
            "XXXXX.",
            "XXXXXX",
        ],
    },
    {
        "puzzle_id": "diag_checker_6x6",
        "difficulty_tier": "medium_backtrack",
        "rng_seed": 1303,
        "grid": [
            "X.X.X.",
            ".X.X.X",
            "X.X.X.",
            ".X.X.X",
            "X.X.X.",
            ".X.X.X",
        ],
    },
    {
        "puzzle_id": "frame_8x8",
        "difficulty_tier": "medium",
        "rng_seed": 1404,
        "grid": [
            "XXXXXXXX",
            "X......X",
            "X.XXXX.X",
            "X.X..X.X",
            "X.X..X.X",
            "X.XXXX.X",
            "X......X",
            "XXXXXXXX",
        ],
    },
    {
        "puzzle_id": "smile_8x8",
        "difficulty_tier": "medium",
        "rng_seed": 1505,
        "grid": [
            "..XXXX..",
            ".X....X.",
            "X.X..X.X",
            "X......X",
            "X.X..X.X",
            "X..XX..X",
            ".X....X.",
            "..XXXX..",
        ],
    },
    {
        "puzzle_id": "windmill_10x10",
        "difficulty_tier": "medium_hard",
        "rng_seed": 1606,
        "grid": [
            "....XX..XX",
            "....XX.XX.",
            "....XXXX..",
            "XXXX.XX...",
            ".XXXXXXXX.",
            "..XX.XXXX.",
            "...XXXX...",
            "..XX.XX...",
            ".XX..XX...",
            "XX...XX...",
        ],
    },
    {
        "puzzle_id": "lighthouse_12x12",
        "difficulty_tier": "hard",
        "rng_seed": 1707,
        "grid": [
            ".....XX.....",
            "....XXXX....",
            "...X.XX.X...",
            "....XXXX....",
            "....XXXX....",
            "....X..X....",
            "....XXXX....",
            "...X....X...",
            "...XXXXXX...",
            "..XX.XX.XX..",
            ".XXXXXXXXXX.",
            "XXXXXXXXXXXX",
        ],
    },
    {
        "puzzle_id": "upstream_20x20",
        "difficulty_tier": "hard_upstream",
        "rng_seed": 1808,
        "col_clues": [
            [1, 1, 3], [3, 2, 1, 3], [2, 2], [3, 6, 3], [3, 8, 2],
            [15], [8, 5], [15], [7, 1, 4, 2], [7, 9],
            [6, 4, 2], [2, 1, 5, 4], [6, 4], [2, 6], [2, 5],
            [5, 2, 1], [6, 1], [3, 1], [1, 4, 2, 1], [2, 2, 2, 2],
        ],
        "row_clues": [
            [2, 1, 1], [3, 4, 2], [4, 4, 2], [8, 3], [7, 2, 2],
            [7, 5], [9, 4], [8, 2, 3], [7, 1, 1], [6, 2],
            [5, 3], [3, 6, 3], [2, 9, 2], [1, 8], [1, 6, 1],
            [3, 1, 6], [5, 5], [1, 3, 8], [1, 2, 6, 1], [1, 1, 1, 3, 2],
        ],
    },
]


def _runs_for_line(line: list[str]) -> tuple[int, ...]:
    runs: list[int] = []
    cur = 0
    for ch in line:
        if ch == "X":
            cur += 1
        elif cur > 0:
            runs.append(cur)
            cur = 0
    if cur > 0:
        runs.append(cur)
    return tuple(runs)


def get_clues(puzzle: dict[str, Any]) -> tuple[tuple[tuple[int, ...], ...], tuple[tuple[int, ...], ...]]:
    if "row_clues" in puzzle and "col_clues" in puzzle:
        row_clues = tuple(tuple(c) for c in puzzle["row_clues"])
        col_clues = tuple(tuple(c) for c in puzzle["col_clues"])
        return row_clues, col_clues
    raw = puzzle["grid"]
    h = len(raw)
    w = len(raw[0])
    grid = [["X" if ch == "X" else "." for ch in row] for row in raw]
    row_clues = tuple(_runs_for_line(grid[r]) for r in range(h))
    col_clues = tuple(_runs_for_line([grid[r][c] for r in range(h)]) for c in range(w))
    return row_clues, col_clues


def verify_board(
    board: list[list[str]],
    row_clues: tuple[tuple[int, ...], ...],
    col_clues: tuple[tuple[int, ...], ...],
) -> tuple[bool, bool, int]:
    """Returns (solved, clues_valid, unresolved_count)."""
    h = len(row_clues)
    w = len(col_clues)
    unresolved = sum(1 for r in range(h) for c in range(w) if board[r][c] not in ("X", "."))
    if unresolved > 0:
        return False, False, unresolved
    rows_ok = all(_runs_for_line(board[r]) == row_clues[r] for r in range(h))
    cols_ok = all(_runs_for_line([board[r][c] for r in range(h)]) == col_clues[c] for c in range(w))
    valid = rows_ok and cols_ok
    return valid, valid, 0


def _record_diff(
    prev: list[list[str]],
    curr: list[list[str]],
    actions: list[dict[str, Any]],
    phase: str,
) -> int:
    changed = 0
    for r in range(len(curr)):
        for c in range(len(curr[0])):
            if prev[r][c] != curr[r][c] and curr[r][c] in ("X", "."):
                actions.append(
                    {
                        "i": len(actions),
                        "r": r,
                        "c": c,
                        "value": curr[r][c],
                        "phase": phase,
                    }
                )
                prev[r][c] = curr[r][c]
                changed += 1
    return changed


def solve_baseline(
    row_clues: tuple[tuple[int, ...], ...],
    col_clues: tuple[tuple[int, ...], ...],
) -> tuple[list[list[str]], list[dict[str, Any]], dict[str, Any]]:
    """Single-pass upstream line propagation (rows once, then cols once), no backtracking."""
    h, w = len(row_clues), len(col_clues)
    board = [["?" for _ in range(w)] for _ in range(h)]
    prev = [["?" for _ in range(w)] for _ in range(h)]
    actions: list[dict[str, Any]] = []

    changed_cols: set[int] = set()
    res_r = up_line_solver.solve_lines(board, row_clues, set(range(h)), changed_cols, 0, rotate=False)
    if res_r is None:
        return prev, actions, {
            "iterations": 1,
            "backtracks": 0,
            "termination_reason": "row_pass_contradiction",
            "clues_valid": False,
            "cells_remaining": h * w,
        }
    _record_diff(prev, board, actions, "single_pass_rows")

    changed_rows: set[int] = set()
    res_c = up_line_solver.solve_lines(board, col_clues, set(range(w)), changed_rows, res_r, rotate=True)
    if res_c is None:
        return prev, actions, {
            "iterations": 1,
            "backtracks": 0,
            "termination_reason": "col_pass_contradiction",
            "clues_valid": False,
            "cells_remaining": sum(1 for r in range(h) for c in range(w) if prev[r][c] == "?"),
        }
    _record_diff(prev, board, actions, "single_pass_cols")

    solved, clues_valid, remaining = verify_board(board, row_clues, col_clues)
    return board, actions, {
        "iterations": 1,
        "backtracks": 0,
        "termination_reason": "solved_single_pass" if solved else "stalled_single_pass",
        "clues_valid": clues_valid,
        "cells_remaining": remaining,
    }


def _upstream_cycle(
    board: list[list[str]],
    row_clues: tuple[tuple[int, ...], ...],
    col_clues: tuple[tuple[int, ...], ...],
) -> tuple[bool, int]:
    """Run upstream main.cycle (iterative solve_lines + dp fixed point)."""
    h, w = len(row_clues), len(col_clues)
    total_cells = h * w
    res = up_main.cycle(board, row_clues, col_clues, h, w, total_cells)
    if res is None:
        return False, 0
    _solved_delta, iters = res
    return True, iters


def _cell_sort_key(
    pos: tuple[int, int],
    board: list[list[str]],
    row_clues: tuple[tuple[int, ...], ...],
    col_clues: tuple[tuple[int, ...], ...],
) -> tuple[int, int, int]:
    r, c = pos
    h = len(row_clues)
    rem_r = sum(row_clues[r]) - sum(1 for ch in board[r] if ch == "X")
    rem_c = sum(col_clues[c]) - sum(1 for rr in range(h) if board[rr][c] == "X")
    return (min(rem_r, rem_c), r, c)


def solve_tas(
    row_clues: tuple[tuple[int, ...], ...],
    col_clues: tuple[tuple[int, ...], ...],
) -> tuple[list[list[str]], list[dict[str, Any]], dict[str, Any]]:
    """Full upstream iterative solve_lines/DP cycle + upstream probing + deterministic backtracking."""
    h, w = len(row_clues), len(col_clues)
    board = [["?" for _ in range(w)] for _ in range(h)]
    prev = [["?" for _ in range(w)] for _ in range(h)]
    actions: list[dict[str, Any]] = []
    total_iters = 0
    backtracks = 0

    ok, iters = _upstream_cycle(board, row_clues, col_clues)
    total_iters += iters
    if not ok:
        return prev, actions, {
            "iterations": total_iters,
            "backtracks": 0,
            "termination_reason": "initial_cycle_contradiction",
            "clues_valid": False,
            "cells_remaining": h * w,
        }
    _record_diff(prev, board, actions, "upstream_cycle")

    solved, clues_valid, remaining = verify_board(board, row_clues, col_clues)
    if solved:
        return board, actions, {
            "iterations": total_iters,
            "backtracks": 0,
            "termination_reason": "solved_by_upstream_cycle",
            "clues_valid": clues_valid,
            "cells_remaining": remaining,
        }

    # Upstream probing loop (mirrors shinbatsu main.py clue-slack ordering).
    unsolved = [(r, c) for r in range(h) for c in range(w) if board[r][c] == "?"]
    unsolved.sort(key=lambda p: _cell_sort_key(p, board, row_clues, col_clues))
    for r, c in unsolved:
        if board[r][c] != "?":
            continue
        snapshot = [row.copy() for row in board]
        board[r][c] = "X"
        ok_probe, it_probe = _upstream_cycle(board, row_clues, col_clues)
        total_iters += it_probe
        if not ok_probe:
            board = snapshot
            board[r][c] = "."
            backtracks += 1
            ok_after, it_after = _upstream_cycle(board, row_clues, col_clues)
            total_iters += it_after
            if not ok_after:
                board = snapshot
                break
            _record_diff(prev, board, actions, "upstream_probe_deduced")
        else:
            s_ok, _cv, _rem = verify_board(board, row_clues, col_clues)
            if s_ok:
                _record_diff(prev, board, actions, "upstream_probe_solved")
                return board, actions, {
                    "iterations": total_iters,
                    "backtracks": backtracks,
                    "termination_reason": "solved_by_upstream_probe",
                    "clues_valid": True,
                    "cells_remaining": 0,
                }
            board = snapshot

    solved, clues_valid, remaining = verify_board(board, row_clues, col_clues)
    if solved:
        return board, actions, {
            "iterations": total_iters,
            "backtracks": backtracks,
            "termination_reason": "solved_by_upstream_probe",
            "clues_valid": clues_valid,
            "cells_remaining": remaining,
        }

    # Deterministic recursive backtracking fallback using upstream cycle propagation.
    nodes = 0

    def backtrack(cur: list[list[str]]) -> list[list[str]] | None:
        nonlocal total_iters, backtracks, nodes
        if nodes >= MAX_BACKTRACK_NODES:
            return None
        nodes += 1

        s_ok, _cv, _rem = verify_board(cur, row_clues, col_clues)
        if s_ok:
            return cur

        cands = [(r, c) for r in range(h) for c in range(w) if cur[r][c] == "?"]
        if not cands:
            return None
        cands.sort(key=lambda p: _cell_sort_key(p, cur, row_clues, col_clues))
        br, bc = cands[0]

        for val in ("X", "."):
            nxt = [row.copy() for row in cur]
            nxt[br][bc] = val
            ok_n, it_n = _upstream_cycle(nxt, row_clues, col_clues)
            total_iters += it_n
            if not ok_n:
                backtracks += 1
                continue
            ans = backtrack(nxt)
            if ans is not None:
                return ans
            backtracks += 1
        return None

    solution = backtrack(board)
    if solution is not None:
        _record_diff(prev, solution, actions, "backtrack_solution")
        solved, clues_valid, remaining = verify_board(solution, row_clues, col_clues)
        return solution, actions, {
            "iterations": total_iters,
            "backtracks": backtracks,
            "termination_reason": "solved_with_backtracking",
            "clues_valid": clues_valid,
            "cells_remaining": remaining,
        }

    solved, clues_valid, remaining = verify_board(board, row_clues, col_clues)
    return board, actions, {
        "iterations": total_iters,
        "backtracks": backtracks,
        "termination_reason": "unsolved_node_limit",
        "clues_valid": clues_valid,
        "cells_remaining": remaining,
    }


def sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def run_once(puzzle: dict[str, Any], policy: str) -> dict[str, Any]:
    row_clues, col_clues = get_clues(puzzle)
    h, w = len(row_clues), len(col_clues)
    total_cells = h * w

    t0 = time.perf_counter()
    if policy == "baseline":
        final_board, actions, meta = solve_baseline(row_clues, col_clues)
        agent_id = "baseline_single_pass_solve_lines"
    elif policy == "tas":
        final_board, actions, meta = solve_tas(row_clues, col_clues)
        agent_id = "tas_upstream_dp_cycle_plus_backtrack"
    else:
        raise ValueError(f"Unknown policy: {policy}")
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)

    solved, clues_valid, remaining = verify_board(final_board, row_clues, col_clues)
    resolved = total_cells - remaining
    final_score = resolved + (1000 if solved else 0)
    actions_sha = sha256_json(actions)
    state_sha = sha256_json(final_board)
    det_hash = sha256_json(
        {
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "puzzle_id": puzzle["puzzle_id"],
            "policy": policy,
            "actions": actions,
            "final_board": final_board,
            "solved": solved,
            "final_score": final_score,
        }
    )

    return {
        "puzzle_id": puzzle["puzzle_id"],
        "policy": policy,
        "agent_id": agent_id,
        "rows": h,
        "cols": w,
        "total_cells": total_cells,
        "cells_resolved": resolved,
        "cells_remaining": remaining,
        "solved": solved,
        "clues_valid": clues_valid,
        "final_score": final_score,
        "frames_or_moves": len(actions),
        "actions": actions,
        "final_board": final_board,
        "determinism_hash": det_hash,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "elapsed_ms": elapsed_ms,
        "meta": meta,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output-dir", required=True, help="Directory to write replay JSON files")
    parser.add_argument("--summary-path", required=True, help="Path to write summary.json")
    args = parser.parse_args()

    out_dir = Path(args.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    summary_path = Path(args.summary_path)
    summary_path.parent.mkdir(parents=True, exist_ok=True)

    host = platform.node()
    now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    summary_rows: list[dict[str, Any]] = []
    all_ok = True

    for puzzle in PUZZLES:
        for policy in ("baseline", "tas"):
            r1 = run_once(puzzle, policy)
            r2 = run_once(puzzle, policy)

            det_match = r1["determinism_hash"] == r2["determinism_hash"]
            act_match = r1["actions_sha256"] == r2["actions_sha256"]
            st_match = r1["state_sha256"] == r2["state_sha256"]
            verified = det_match and act_match and st_match
            if not verified:
                all_ok = False

            level_id = f"{puzzle['puzzle_id']}_{policy}"
            filename = f"{GAME_ID}_{level_id}.json"
            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": level_id,
                "rng_seed": puzzle["rng_seed"],
                "tick_rate_hz": 0,
                "actions": r1["actions"],
                "final_score": r1["final_score"],
                "frames_or_moves": r1["frames_or_moves"],
                "metric_label": METRIC_LABEL,
                "higher_is_better": True,
                "determinism_hash": r1["determinism_hash"],
                "agent_id": r1["agent_id"],
                "verified_at": now_iso,
                "verified_double_run": verified,
                "solved": r1["solved"],
                "is_cleared": r1["solved"],
                "notes": (
                    f"{puzzle['puzzle_id']} ({r1['rows']}x{r1['cols']}, "
                    f"{puzzle['difficulty_tier']}) {policy}. "
                    f"Double-run verified on {host}."
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_commit": COMMIT_SHA,
                    "license": LICENSE_NAME,
                    "difficulty_tier": puzzle["difficulty_tier"],
                    "policy": policy,
                    "rows": r1["rows"],
                    "cols": r1["cols"],
                    "total_cells": r1["total_cells"],
                    "cells_resolved": r1["cells_resolved"],
                    "cells_remaining": r1["cells_remaining"],
                    "solved": r1["solved"],
                    "clues_valid": r1["clues_valid"],
                    "iterations": r1["meta"]["iterations"],
                    "backtracks": r1["meta"]["backtracks"],
                    "termination_reason": r1["meta"]["termination_reason"],
                    "actions_sha256": r1["actions_sha256"],
                    "state_sha256": r1["state_sha256"],
                    "determinism_hash_match": det_match,
                    "actions_sha256_match": act_match,
                    "state_sha256_match": st_match,
                    "final_grid": ["".join(row) for row in r1["final_board"]],
                    "run1_elapsed_ms": r1["elapsed_ms"],
                    "run2_elapsed_ms": r2["elapsed_ms"],
                    "double_run_elapsed_ms": round(r1["elapsed_ms"] + r2["elapsed_ms"], 3),
                    "host": host,
                },
            }

            (out_dir / filename).write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
            summary_rows.append(
                {
                    "filename": filename,
                    "puzzle_id": puzzle["puzzle_id"],
                    "size": f"{r1['rows']}x{r1['cols']}",
                    "difficulty_tier": puzzle["difficulty_tier"],
                    "policy": policy,
                    "solved": r1["solved"],
                    "cells_resolved": r1["cells_resolved"],
                    "total_cells": r1["total_cells"],
                    "final_score": r1["final_score"],
                    "frames_or_moves": r1["frames_or_moves"],
                    "backtracks": r1["meta"]["backtracks"],
                    "termination_reason": r1["meta"]["termination_reason"],
                    "verified_double_run": verified,
                    "determinism_hash": r1["determinism_hash"],
                    "actions_sha256": r1["actions_sha256"],
                    "state_sha256": r1["state_sha256"],
                    "run1_elapsed_ms": r1["elapsed_ms"],
                    "run2_elapsed_ms": r2["elapsed_ms"],
                }
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE_NAME,
        "host": host,
        "python_version": sys.version.split()[0],
        "total_runs": len(summary_rows),
        "all_verified_double_run": all_ok,
        "baseline_solved": sum(1 for r in summary_rows if r["policy"] == "baseline" and r["solved"]),
        "tas_solved": sum(1 for r in summary_rows if r["policy"] == "tas" and r["solved"]),
        "metric_label": METRIC_LABEL,
        "runs": summary_rows,
    }
    summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))
    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
