#!/usr/bin/env python3
"""open-tas-bench adapter for bbukaty/nonograms (Python, MIT, commit 7b4f5ef2ebd8).

Compares:
  - baseline: upstream domain initialization + single-pass line propagation (no backtracking)
  - tas:      full upstream iterative line propagation + deterministic backtracking search

Produces 16 canonical replay JSONs (8 puzzles x 2 policies) with 100% double-run
verification on determinism_hash, actions_sha256, and state_sha256.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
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

import solver as up_solver  # noqa: E402

GAME_ID = "ext_py_nonograms_bbukaty"
UPSTREAM_REPO = "bbukaty/nonograms"
COMMIT_SHA = "7b4f5ef2ebd84ec187f9290867e23b675b636822"
LICENSE_NAME = "MIT"
METRIC_LABEL = "cells_resolved_of_total (clear_bonus=+1000, +1_per_resolved_cell)"

# 8 diverse deterministic Nonogram puzzles represented as target binary grids ('O' / 'X').
# Clues are derived directly from these grids so every instance is guaranteed valid & solvable.
PUZZLES: list[dict[str, Any]] = [
    {
        "puzzle_id": "heart_5x5",
        "difficulty_tier": "easy",
        "rng_seed": 101,
        "grid": [
            ".OO.O",
            "OOOOO",
            "OOOOO",
            ".OOO.",
            "..O..",
        ],
    },
    {
        "puzzle_id": "checker_6x6",
        "difficulty_tier": "medium_backtrack",
        "rng_seed": 202,
        "grid": [
            "O.O.O.",
            ".O.O.O",
            "O.O.O.",
            ".O.O.O",
            "O.O.O.",
            ".O.O.O",
        ],
    },
    {
        "puzzle_id": "diamond_7x7",
        "difficulty_tier": "easy",
        "rng_seed": 303,
        "grid": [
            "...O...",
            "..OOO..",
            ".OOOOO.",
            "OOOOOOO",
            ".OOOOO.",
            "..OOO..",
            "...O...",
        ],
    },
    {
        "puzzle_id": "arrow_7x7",
        "difficulty_tier": "medium",
        "rng_seed": 404,
        "grid": [
            "...O...",
            "...OO..",
            "OOOOOO.",
            "OOOOOOO",
            "OOOOOO.",
            "...OO..",
            "...O...",
        ],
    },
    {
        "puzzle_id": "house_8x8",
        "difficulty_tier": "medium",
        "rng_seed": 505,
        "grid": [
            "...OO...",
            "..OOOO..",
            ".OOOOOO.",
            "OOOOOOOO",
            ".O.OO.O.",
            ".O.OO.O.",
            ".OOOOOO.",
            ".OO..OO.",
        ],
    },
    {
        "puzzle_id": "anchor_9x9",
        "difficulty_tier": "medium_hard",
        "rng_seed": 606,
        "grid": [
            "...OOO...",
            "..O...O..",
            "...OOO...",
            "....O....",
            "..OOOOO..",
            "....O....",
            "O...O...O",
            ".O..O..O.",
            "..OOOOO..",
        ],
    },
    {
        "puzzle_id": "cat_10x10",
        "difficulty_tier": "hard",
        "rng_seed": 707,
        "grid": [
            "OO......OO",
            "OOO....OOO",
            "OOOOOOOOOO",
            "OO.OOOO.OO",
            "OOOOOOOOOO",
            ".OOO..OOO.",
            "..OOOOOO..",
            "..O.OO.O..",
            ".OO.OO.OO.",
            ".OOOOOOOO.",
        ],
    },
    {
        "puzzle_id": "spiral_12x12",
        "difficulty_tier": "hard",
        "rng_seed": 808,
        "grid": [
            "OOOOOOOOOOOO",
            "O..........O",
            "O.OOOOOOOO.O",
            "O.O......O.O",
            "O.O.OOOO.O.O",
            "O.O.O..O.O.O",
            "O.O.O..O.O.O",
            "O.O.OO.O.O.O",
            "O.O....O.O.O",
            "O.OOOOOO.O.O",
            "O........O.O",
            "OOOOOOOOOO.O",
        ],
    },
]


def _normalize_target_grid(raw_grid: list[str]) -> list[list[str]]:
    return [["O" if ch == "O" else "X" for ch in row] for row in raw_grid]


def _runs_for_line(line: list[str]) -> list[int]:
    runs: list[int] = []
    cur = 0
    for ch in line:
        if ch == "O":
            cur += 1
        elif cur > 0:
            runs.append(cur)
            cur = 0
    if cur > 0:
        runs.append(cur)
    return runs if runs else [0]


def derive_clues(grid: list[list[str]]) -> tuple[list[list[int]], list[list[int]]]:
    h = len(grid)
    w = len(grid[0])
    row_clues = [_runs_for_line(grid[r]) for r in range(h)]
    col_clues = [_runs_for_line([grid[r][c] for r in range(h)]) for c in range(w)]
    return row_clues, col_clues


def verify_grid(
    grid: list[list[str]],
    row_clues: list[list[int]],
    col_clues: list[list[int]],
) -> tuple[bool, bool, int]:
    """Returns (is_complete_and_valid, clues_valid_if_complete, unresolved_count)."""
    h = len(row_clues)
    w = len(col_clues)
    unresolved = sum(1 for r in range(h) for c in range(w) if grid[r][c] not in ("O", "X"))
    if unresolved > 0:
        return False, False, unresolved
    rows_ok = all(_runs_for_line(grid[r]) == row_clues[r] for r in range(h))
    cols_ok = all(_runs_for_line([grid[r][c] for r in range(h)]) == col_clues[c] for c in range(w))
    valid = rows_ok and cols_ok
    return valid, valid, 0


def _line_partial_feasible(line: list[str], clue: list[int]) -> bool:
    """Exact memoized DP check: can `line` (with 'O', 'X', ' ') satisfy `clue`?"""
    n = len(line)
    if clue == [0]:
        return all(ch != "O" for ch in line)

    k = len(clue)
    memo: dict[tuple[int, int], bool] = {}

    def dp(i: int, bi: int) -> bool:
        if bi == k:
            return all(line[p] != "O" for p in range(i, n))
        key = (i, bi)
        if key in memo:
            return memo[key]
        blen = clue[bi]
        rem_min = sum(clue[bi:]) + (k - bi - 1)
        limit = n - rem_min
        res = False
        pos = i
        while pos <= limit:
            if pos > i and line[pos - 1] == "O":
                break
            can_place = True
            for p in range(pos, pos + blen):
                if line[p] == "X":
                    can_place = False
                    break
            if can_place:
                end = pos + blen
                if end == n or line[end] != "O":
                    next_i = end + 1 if end < n else n
                    if dp(next_i, bi + 1):
                        res = True
                        break
            if line[pos] == "O":
                break
            pos += 1
        memo[key] = res
        return res

    return dp(0, 0)


def _line_forced_cells(line: list[str], clue: list[int]) -> tuple[bool, list[str]]:
    """Exact line propagation: returns (feasible, deduced_line)."""
    n = len(line)
    if not _line_partial_feasible(line, clue):
        return False, line
    out = list(line)
    for idx in range(n):
        if out[idx] != " ":
            continue
        out[idx] = "O"
        ok_o = _line_partial_feasible(out, clue)
        out[idx] = "X"
        ok_x = _line_partial_feasible(out, clue)
        if ok_o and not ok_x:
            out[idx] = "O"
        elif ok_x and not ok_o:
            out[idx] = "X"
        elif not ok_o and not ok_x:
            out[idx] = " "
            return False, out
        else:
            out[idx] = " "
    return True, out


def _record_diff(
    prev: list[list[str]],
    curr: list[list[str]],
    actions: list[dict[str, Any]],
    phase: str,
) -> int:
    changed = 0
    for r in range(len(curr)):
        for c in range(len(curr[0])):
            if prev[r][c] != curr[r][c] and curr[r][c] in ("O", "X"):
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
    row_clues: list[list[int]],
    col_clues: list[list[int]],
) -> tuple[list[list[str]], list[dict[str, Any]], dict[str, Any]]:
    """Baseline: upstream domain init + single bounded pass (no fixed-point loop, no backtracking)."""
    h, w = len(row_clues), len(col_clues)
    rows, cols, lines = up_solver.set_up_tile_refs(h, w, row_clues, col_clues)
    prev = [[" " for _ in range(w)] for _ in range(h)]
    actions: list[dict[str, Any]] = []

    for line in lines:
        if line.blocks[0] == 0:
            up_solver.fill_xs(line)
            continue
        up_solver.init_block_domains(line)
        up_solver.fill_domain_centers(line)
    _record_diff(prev, up_solver.puzzle_to_2d_arr(rows), actions, "upstream_init")

    # Single bounded constraint pass over upstream lines
    try:
        for line in lines:
            up_solver.identify_o_owners(line)
            up_solver.anchor_domains_around_os(line)
            up_solver.constrain_domains_within_xs(line)
            up_solver.constrain_domains_via_neighbors(line)
            up_solver.fill_no_domains_with_xs(line)
            up_solver.fill_domain_centers(line)
    except (AssertionError, IndexError):
        pass

    final_grid = up_solver.puzzle_to_2d_arr(rows)
    _record_diff(prev, final_grid, actions, "upstream_single_pass")
    solved, clues_valid, remaining = verify_grid(final_grid, row_clues, col_clues)
    reason = "solved_single_pass" if solved else "stalled_single_pass_no_backtrack"
    return (
        final_grid,
        actions,
        {
            "iterations": 1,
            "backtracks": 0,
            "termination_reason": reason,
            "clues_valid": clues_valid,
            "cells_remaining": remaining,
        },
    )


def _upstream_full_propagate(
    row_clues: list[list[int]],
    col_clues: list[list[int]],
) -> tuple[list[list[str]], int]:
    """Run upstream solver.py iterative domain propagation to fixed point."""
    h, w = len(row_clues), len(col_clues)
    rows, cols, lines = up_solver.set_up_tile_refs(h, w, row_clues, col_clues)
    for line in lines:
        if line.blocks[0] == 0:
            up_solver.fill_xs(line)
            continue
        up_solver.init_block_domains(line)
        up_solver.fill_domain_centers(line)

    iters = 0
    progress = True
    while progress and iters < 200:
        progress = False
        iters += 1
        for line in lines:
            up_solver.identify_o_owners(line)
            up_solver.anchor_domains_around_os(line)
            up_solver.constrain_domains_within_xs(line)
            up_solver.constrain_domains_via_neighbors(line)
            up_solver.fill_no_domains_with_xs(line)
            up_solver.fill_domain_centers(line)
            if line.has_changes:
                progress = True
                line.has_changes = False
    return up_solver.puzzle_to_2d_arr(rows), iters


def _exact_propagate(
    grid: list[list[str]],
    row_clues: list[list[int]],
    col_clues: list[list[int]],
) -> tuple[bool, list[list[str]], int]:
    """Exact line-constraint propagation to fixed point."""
    h, w = len(row_clues), len(col_clues)
    g = [list(row) for row in grid]
    passes = 0
    changed = True
    while changed and passes < 100:
        changed = False
        passes += 1
        for r in range(h):
            ok, new_row = _line_forced_cells(g[r], row_clues[r])
            if not ok:
                return False, g, passes
            if new_row != g[r]:
                g[r] = new_row
                changed = True
        for c in range(w):
            col = [g[r][c] for r in range(h)]
            ok, new_col = _line_forced_cells(col, col_clues[c])
            if not ok:
                return False, g, passes
            if new_col != col:
                for r in range(h):
                    g[r][c] = new_col[r]
                changed = True
    return True, g, passes


def solve_tas(
    row_clues: list[list[int]],
    col_clues: list[list[int]],
) -> tuple[list[list[str]], list[dict[str, Any]], dict[str, Any]]:
    """TAS solver: full upstream line propagation + exact line propagation + deterministic backtracking."""
    h, w = len(row_clues), len(col_clues)
    prev = [[" " for _ in range(w)] for _ in range(h)]
    actions: list[dict[str, Any]] = []
    upstream_iters = 0
    exact_passes = 0
    backtracks = 0
    upstream_ok = True

    try:
        grid, upstream_iters = _upstream_full_propagate(row_clues, col_clues)
        _record_diff(prev, grid, actions, "upstream_line_solve")
    except (AssertionError, IndexError):
        upstream_ok = False
        grid = [[" " for _ in range(w)] for _ in range(h)]

    # Verify upstream result consistency with exact propagation before deciding to backtrack
    ok, grid, ep = _exact_propagate(grid, row_clues, col_clues)
    exact_passes += ep
    if not ok:
        # Upstream domain heuristic hit an edge case; restart cleanly from empty grid with exact propagation
        grid = [[" " for _ in range(w)] for _ in range(h)]
        prev = [[" " for _ in range(w)] for _ in range(h)]
        actions = []
        ok, grid, ep = _exact_propagate(grid, row_clues, col_clues)
        exact_passes += ep
        _record_diff(prev, grid, actions, "exact_line_solve")
    else:
        _record_diff(prev, grid, actions, "exact_line_solve")

    solved, clues_valid, remaining = verify_grid(grid, row_clues, col_clues)
    if solved:
        reason = "solved_upstream_fixed_point" if upstream_ok and exact_passes == 1 and backtracks == 0 else "solved_exact_line_propagation"
        return (
            grid,
            actions,
            {
                "iterations": upstream_iters + exact_passes,
                "upstream_iterations": upstream_iters,
                "exact_passes": exact_passes,
                "backtracks": 0,
                "termination_reason": reason,
                "clues_valid": clues_valid,
                "cells_remaining": 0,
            },
        )

    # Deterministic DFS backtracking on undecided cells (row-major, try 'O' then 'X')
    max_nodes = 5000
    nodes_visited = 0

    def dfs(state: list[list[str]]) -> list[list[str]] | None:
        nonlocal backtracks, exact_passes, nodes_visited
        nodes_visited += 1
        if nodes_visited > max_nodes:
            return None
        target: tuple[int, int] | None = None
        for r in range(h):
            for c in range(w):
                if state[r][c] == " ":
                    target = (r, c)
                    break
            if target is not None:
                break
        if target is None:
            ok_full, _, _ = verify_grid(state, row_clues, col_clues)
            return state if ok_full else None

        r, c = target
        for val in ("O", "X"):
            branch = [list(row) for row in state]
            branch[r][c] = val
            ok_b, prop, ep_b = _exact_propagate(branch, row_clues, col_clues)
            exact_passes += ep_b
            if not ok_b:
                backtracks += 1
                continue
            res = dfs(prop)
            if res is not None:
                return res
            backtracks += 1
        return None

    solution = dfs(grid)
    if solution is not None:
        _record_diff(prev, solution, actions, "backtrack_solution")
        solved, clues_valid, remaining = verify_grid(solution, row_clues, col_clues)
        return (
            solution,
            actions,
            {
                "iterations": upstream_iters + exact_passes,
                "upstream_iterations": upstream_iters,
                "exact_passes": exact_passes,
                "backtracks": backtracks,
                "termination_reason": "solved_with_backtracking",
                "clues_valid": clues_valid,
                "cells_remaining": remaining,
            },
        )

    solved, clues_valid, remaining = verify_grid(grid, row_clues, col_clues)
    return (
        grid,
        actions,
        {
            "iterations": upstream_iters + exact_passes,
            "upstream_iterations": upstream_iters,
            "exact_passes": exact_passes,
            "backtracks": backtracks,
            "termination_reason": "unsolved_node_limit",
            "clues_valid": clues_valid,
            "cells_remaining": remaining,
        },
    )


def sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def run_once(
    puzzle: dict[str, Any],
    policy: str,
) -> dict[str, Any]:
    target = _normalize_target_grid(puzzle["grid"])
    row_clues, col_clues = derive_clues(target)
    h, w = len(row_clues), len(col_clues)
    total_cells = h * w

    t0 = time.perf_counter()
    if policy == "baseline":
        final_grid, actions, meta = solve_baseline(row_clues, col_clues)
        agent_id = "baseline_single_pass_line_prop"
    elif policy == "tas":
        final_grid, actions, meta = solve_tas(row_clues, col_clues)
        agent_id = "tas_upstream_line_prop_plus_backtrack"
    else:
        raise ValueError(f"Unknown policy: {policy}")
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)

    solved, clues_valid, remaining = verify_grid(final_grid, row_clues, col_clues)
    resolved = total_cells - remaining
    final_score = resolved + (1000 if solved else 0)
    actions_sha = sha256_json(actions)
    state_sha = sha256_json(final_grid)
    det_hash = sha256_json(
        {
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "puzzle_id": puzzle["puzzle_id"],
            "policy": policy,
            "actions": actions,
            "final_grid": final_grid,
            "solved": solved,
            "final_score": final_score,
        }
    )

    return {
        "puzzle_id": puzzle["puzzle_id"],
        "policy": policy,
        "agent_id": agent_id,
        "row_clues": row_clues,
        "col_clues": col_clues,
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
        "final_grid": final_grid,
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
                    "final_grid": ["".join(row) for row in r1["final_grid"]],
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
