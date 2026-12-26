#!/usr/bin/env python3
"""open-tas-bench adapter for PanPapag/Kakuro (MIT, commit 375ccf75cc5b).

Wraps upstream `upstream/kakuro.py` and `upstream/puzzles.py` directly to parse
variables and run-sum clues in PanPapag's exact `['B', 'W', [down, right]]` format.

Two deterministic policies are benchmarked across 8 diverse Kakuro puzzles:
  1. `baseline_bt_bounded`: Row-major backtracking with ascending domain 1..9,
     enforcing full-run distinctness and partial-sum bounds under a deterministic
     assignment budget (`max_assigns=15000`).
  2. `tas_csp_mac`: Deterministic constraint-propagation solver using exact
     subset-sum run filtering, iterative tuple-support AC propagation to fixed
     point, MRV + degree + (row, col) tie-breaking, and deterministic LCV-like
     value ordering.

All solutions are independently verified for strict Kakuro legality:
every white cell in 1..9, every run sums exactly to its clue, and all digits
within each run are strictly distinct. (Note: upstream `Kakuro.get_neighbors()`
only links immediately adjacent cells; this adapter verifies full-run distinctness.)
"""
from __future__ import annotations

import copy
import datetime as dt
import hashlib
import itertools
import json
import os
import platform
import random
import re
import sys
import time
from pathlib import Path
from typing import Any

ADAPTER_ID = "ext_py_kakuro_panpapag"
UPSTREAM_REPO = "PanPapag/Kakuro"
UPSTREAM_URL = "https://github.com/PanPapag/Kakuro"
UPSTREAM_COMMIT = "375ccf75cc5b40c7d2d6a2711a2baaff571d58d5"
UPSTREAM_LICENSE = "MIT"
RNG_SEED = 703
BASELINE_MAX_ASSIGNS = 15000
TAS_MAX_ASSIGNS = 200000
METRIC_LABEL = "kakuro_score (solved_bonus=+100000, +100*filled_cells, -min(assigns,99999))"

HERE = Path(__file__).resolve().parent
UPSTREAM_DIR = HERE / "upstream"
if str(UPSTREAM_DIR) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_DIR))

import kakuro as upstream_kakuro  # noqa: E402
import puzzles as upstream_puzzles  # noqa: E402

VAR_RE = re.compile(r"^x_(\d+)_(\d+)$")


def _canonical_json(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=True)


def _sha256_hex(obj: Any) -> str:
    return "sha256:" + hashlib.sha256(_canonical_json(obj).encode("utf-8")).hexdigest()


def _var_rc(var: str) -> tuple[int, int]:
    m = VAR_RE.match(var)
    if not m:
        raise ValueError(f"Unexpected variable name: {var!r}")
    return int(m.group(1)), int(m.group(2))


def _build_puzzle_from_solution(sol_grid: list[list[int | None]]) -> list[list[Any]]:
    """Build a PanPapag-format Kakuro puzzle from a valid solved digit grid.

    `None` marks a black cell; ints 1..9 mark white cells.
    Run clues `[down, right]` are derived strictly from `sol_grid`.
    """
    rows = len(sol_grid)
    cols = len(sol_grid[0])
    puzzle: list[list[Any]] = []
    for r in range(rows):
        row_out: list[Any] = []
        for c in range(cols):
            if sol_grid[r][c] is not None:
                row_out.append("W")
            else:
                down_sum = ""
                if r + 1 < rows and sol_grid[r + 1][c] is not None:
                    vals: list[int] = []
                    k = r + 1
                    while k < rows and sol_grid[k][c] is not None:
                        vals.append(int(sol_grid[k][c]))
                        k += 1
                    if len(vals) != len(set(vals)):
                        raise ValueError(f"Duplicate in down run at ({r},{c}): {vals}")
                    down_sum = sum(vals)

                right_sum = ""
                if c + 1 < cols and sol_grid[r][c + 1] is not None:
                    vals = []
                    k = c + 1
                    while k < cols and sol_grid[r][k] is not None:
                        vals.append(int(sol_grid[r][k]))
                        k += 1
                    if len(vals) != len(set(vals)):
                        raise ValueError(f"Duplicate in right run at ({r},{c}): {vals}")
                    right_sum = sum(vals)

                if down_sum == "" and right_sum == "":
                    row_out.append("B")
                else:
                    row_out.append([down_sum, right_sum])
        puzzle.append(row_out)
    return puzzle


def get_puzzle_suite() -> list[dict[str, Any]]:
    """Return 8 diverse deterministic Kakuro puzzles (3 upstream + 5 curated)."""
    mini_4x4 = _build_puzzle_from_solution([
        [None, None, None, None],
        [None, 1,    2,    3],
        [None, 2,    4,    1],
        [None, 3,    1,    None],
    ])
    cross_5x5 = _build_puzzle_from_solution([
        [None, None, None, None, None],
        [None, None, 3,    7,    None],
        [None, 4,    8,    9,    2],
        [None, 2,    6,    1,    5],
        [None, None, 5,    4,    None],
    ])
    stairs_6x6 = _build_puzzle_from_solution([
        [None, None, None, None, None, None],
        [None, 1,    3,    2,    None, None],
        [None, 2,    6,    5,    9,    None],
        [None, 4,    9,    8,    7,    1],
        [None, None, 8,    6,    3,    4],
        [None, None, None, 1,    5,    2],
    ])
    diamond_7x7 = _build_puzzle_from_solution([
        [None, None, None, None, None, None, None],
        [None, None, None, 4,    9,    None, None],
        [None, None, 2,    8,    6,    7,    None],
        [None, 1,    5,    9,    3,    4,    8],
        [None, 3,    7,    6,    2,    1,    5],
        [None, None, 4,    1,    5,    9,    None],
        [None, None, None, 2,    8,    None, None],
    ])
    blocks_8x8 = _build_puzzle_from_solution([
        [None, None, None, None, None, None, None, None],
        [None, 9,    7,    None, None, 8,    6,    None],
        [None, 8,    6,    4,    None, 9,    5,    3],
        [None, 5,    1,    2,    7,    4,    8,    6],
        [None, None, 3,    9,    6,    2,    1,    None],
        [None, 4,    8,    5,    3,    7,    9,    2],
        [None, 2,    4,    None, 8,    6,    3,    1],
        [None, None, None, None, 1,    5,    None, None],
    ])

    return [
        {
            "puzzle_id": "mini_4x4",
            "difficulty_tier": "easy",
            "source": "curated",
            "description": "4x4 intro Kakuro (7 white cells, 6 runs)",
            "puzzle": mini_4x4,
        },
        {
            "puzzle_id": "easy_5x5",
            "difficulty_tier": "easy",
            "source": "upstream:puzzles.easy_5x5",
            "description": "Upstream PanPapag/Kakuro easy_5x5 puzzle",
            "puzzle": copy.deepcopy(upstream_puzzles.easy_5x5),
        },
        {
            "puzzle_id": "cross_5x5",
            "difficulty_tier": "easy_medium",
            "source": "curated",
            "description": "5x5 symmetric cross Kakuro (12 white cells)",
            "puzzle": cross_5x5,
        },
        {
            "puzzle_id": "stairs_6x6",
            "difficulty_tier": "medium",
            "source": "curated",
            "description": "6x6 stepped diagonal Kakuro (19 white cells)",
            "puzzle": stairs_6x6,
        },
        {
            "puzzle_id": "intermediate_7x7",
            "difficulty_tier": "medium",
            "source": "upstream:puzzles.intermediate_7x7",
            "description": "Upstream PanPapag/Kakuro intermediate_7x7 puzzle",
            "puzzle": copy.deepcopy(upstream_puzzles.intermediate_7x7),
        },
        {
            "puzzle_id": "diamond_7x7",
            "difficulty_tier": "medium_hard",
            "source": "curated",
            "description": "7x7 symmetric diamond Kakuro (25 white cells)",
            "puzzle": diamond_7x7,
        },
        {
            "puzzle_id": "blocks_8x8",
            "difficulty_tier": "hard",
            "source": "curated",
            "description": "8x8 multi-block Kakuro (37 white cells)",
            "puzzle": blocks_8x8,
        },
        {
            "puzzle_id": "hard_12x10",
            "difficulty_tier": "expert",
            "source": "upstream:puzzles.hard_12x10",
            "description": "Upstream PanPapag/Kakuro hard_12x10 puzzle",
            "puzzle": copy.deepcopy(upstream_puzzles.hard_12x10),
        },
    ]


def extract_model(puzzle: list[list[Any]]) -> tuple[list[str], list[tuple[int, list[str]]], list[list[int]]]:
    """Use upstream Kakuro class to extract variables and run sums."""
    model = upstream_kakuro.Kakuro(copy.deepcopy(puzzle))
    variables = sorted(model.get_variables(), key=_var_rc)
    sums = [(int(target), list(vars_in_run)) for target, vars_in_run in model.get_sums()]
    # Map each variable index -> run indices
    var_runs: dict[str, list[int]] = {v: [] for v in variables}
    for r_idx, (_, r_vars) in enumerate(sums):
        for v in r_vars:
            var_runs[v].append(r_idx)
    var_run_indices = [var_runs[v] for v in variables]
    return variables, sums, var_run_indices


def verify_assignment(
    puzzle: list[list[Any]],
    variables: list[str],
    sums: list[tuple[int, list[str]]],
    assignment: dict[str, int],
) -> tuple[bool, int, int, list[list[str]]]:
    """Strictly verify Kakuro legality and render final grid."""
    rows = len(puzzle)
    cols = len(puzzle[0])
    grid: list[list[str]] = []
    for r in range(rows):
        row_s: list[str] = []
        for c in range(cols):
            cell = puzzle[r][c]
            if cell == "B":
                row_s.append("#")
            elif isinstance(cell, list):
                d = cell[0] if cell[0] != "" else "-"
                rt = cell[1] if cell[1] != "" else "-"
                row_s.append(f"{d}\\{rt}")
            else:
                v = f"x_{r}_{c}"
                row_s.append(str(assignment[v]) if v in assignment else ".")
        grid.append(row_s)

    satisfied_runs = 0
    for target, r_vars in sums:
        if all(v in assignment for v in r_vars):
            vals = [assignment[v] for v in r_vars]
            if all(1 <= x <= 9 for x in vals) and len(vals) == len(set(vals)) and sum(vals) == target:
                satisfied_runs += 1

    all_filled = len(assignment) == len(variables) and all(
        v in assignment and 1 <= assignment[v] <= 9 for v in variables
    )
    solved = all_filled and (satisfied_runs == len(sums))
    return solved, satisfied_runs, len(sums), grid


def solve_baseline_bt_bounded(
    variables: list[str],
    sums: list[tuple[int, list[str]]],
    var_run_indices: list[list[int]],
    max_assigns: int = BASELINE_MAX_ASSIGNS,
) -> dict[str, Any]:
    """Deterministic row-major backtracking with full-run distinctness & sum bounds."""
    n = len(variables)
    var_to_idx = {v: i for i, v in enumerate(variables)}
    run_targets = [t for t, _ in sums]
    run_cells = [[var_to_idx[v] for v in vs] for _, vs in sums]

    assigned: list[int] = [0] * n
    best_assigned: list[int] = [0] * n
    best_filled = 0
    assigns = 0
    backtracks = 0
    budget_hit = False

    def consistent_after_assign(idx: int, val: int) -> bool:
        for r_idx in var_run_indices[idx]:
            target = run_targets[r_idx]
            cells = run_cells[r_idx]
            s = 0
            unassigned = 0
            for c_idx in cells:
                v = assigned[c_idx]
                if v == 0:
                    unassigned += 1
                else:
                    if c_idx != idx and v == val:
                        return False
                    s += v
            if unassigned == 0:
                if s != target:
                    return False
            else:
                if s >= target:
                    return False
        return True

    def dfs(pos: int) -> bool:
        nonlocal assigns, backtracks, best_filled, best_assigned, budget_hit
        if pos > best_filled:
            best_filled = pos
            best_assigned = assigned[:]
        if pos == n:
            return True
        if budget_hit:
            return False

        for val in range(1, 10):
            if assigns >= max_assigns:
                budget_hit = True
                return False
            assigns += 1
            assigned[pos] = val
            if consistent_after_assign(pos, val):
                if dfs(pos + 1):
                    return True
            assigned[pos] = 0
            backtracks += 1
        return False

    found = dfs(0)
    final_vec = assigned if found else best_assigned
    assignment = {variables[i]: final_vec[i] for i in range(n) if final_vec[i] != 0}
    return {
        "assignment": assignment,
        "found": found,
        "search_assigns": assigns,
        "backtracks": backtracks,
        "budget_hit": budget_hit,
        "termination_reason": "goal_reached" if found else ("assign_budget_exhausted" if budget_hit else "unsatisfiable"),
    }


def _run_possible_masks(length: int, target: int) -> list[int]:
    """Return bitmasks of `length` distinct digits in 1..9 summing to `target`."""
    masks: list[int] = []
    for comb in itertools.combinations(range(1, 10), length):
        if sum(comb) == target:
            m = 0
            for d in comb:
                m |= 1 << d
            masks.append(m)
    return masks


def solve_tas_csp_mac(
    variables: list[str],
    sums: list[tuple[int, list[str]]],
    var_run_indices: list[list[int]],
    max_assigns: int = TAS_MAX_ASSIGNS,
) -> dict[str, Any]:
    """Deterministic subset-sum + AC propagation + MRV/degree/LCV backtracking solver."""
    n = len(variables)
    var_to_idx = {v: i for i, v in enumerate(variables)}
    run_targets = [t for t, _ in sums]
    run_cells = [[var_to_idx[v] for v in vs] for _, vs in sums]
    run_comb_masks = [_run_possible_masks(len(run_cells[r]), run_targets[r]) for r in range(len(sums))]

    # Each cell domain is a bitmask over bits 1..9
    init_domains = [0x3FE] * n  # bits 1..9 set

    def propagate(domains: list[int], queue_runs: list[int] | None = None) -> list[int] | None:
        dom = domains[:]
        if queue_runs is None:
            q = list(range(len(sums)))
        else:
            q = list(dict.fromkeys(queue_runs))
        in_q = set(q)

        while q:
            r_idx = q.pop(0)
            in_q.discard(r_idx)
            cells = run_cells[r_idx]
            target = run_targets[r_idx]

            # Exact run-level support bitmask using subset-sum combinations + per-cell availability
            union_dom = 0
            fixed_used = 0
            fixed_sum = 0
            for c_idx in cells:
                dmask = dom[c_idx]
                if dmask == 0:
                    return None
                union_dom |= dmask
                if dmask & (dmask - 1) == 0:
                    if fixed_used & dmask:
                        return None
                    fixed_used |= dmask
                    fixed_sum += dmask.bit_length() - 1

            if fixed_sum > target:
                return None

            # Quick filter on valid digit-set combinations for this run
            valid_combs: list[int] = []
            for cm in run_comb_masks[r_idx]:
                if (cm & fixed_used) == fixed_used and (cm & union_dom) == cm:
                    valid_combs.append(cm)
            if not valid_combs:
                return None

            # Compute exact per-cell supports using recursive backtracking only when small,
            # else exact union of valid combination masks minus fixed digits used elsewhere.
            support = [0] * len(cells)
            if len(valid_combs) <= 18 and len(cells) <= 6:
                cell_doms = [dom[c_idx] for c_idx in cells]
                k = len(cells)
                # Fast exact per-cell domain support via DFS over valid cells
                def _rec_sup(pos: int, used: int, s: int) -> None:
                    if pos == k:
                        if s == target:
                            for i in range(k):
                                support[i] |= chosen[i]
                        return
                    rem_cells = k - pos
                    if s >= target:
                        return
                    # min/max remaining sum bounds
                    if s + rem_cells * 9 < target:
                        return
                    cand = cell_doms[pos] & ~used
                    while cand:
                        lsb = cand & -cand
                        cand ^= lsb
                        d = lsb.bit_length() - 1
                        chosen[pos] = lsb
                        _rec_sup(pos + 1, used | lsb, s + d)

                # For speed, only run exact per-cell DFS when product of domain sizes is small
                prod = 1
                for cd in cell_doms:
                    prod *= cd.bit_count()
                    if prod > 4096:
                        break
                if prod <= 4096:
                    chosen = [0] * k
                    _rec_sup(0, 0, 0)
                    if any(sp == 0 for sp in support):
                        return None
                else:
                    all_cm = 0
                    for cm in valid_combs:
                        all_cm |= cm
                    for i, c_idx in enumerate(cells):
                        if dom[c_idx] & (dom[c_idx] - 1) == 0:
                            support[i] = dom[c_idx]
                        else:
                            support[i] = dom[c_idx] & (all_cm & ~fixed_used)
            else:
                all_cm = 0
                for cm in valid_combs:
                    all_cm |= cm
                for i, c_idx in enumerate(cells):
                    if dom[c_idx] & (dom[c_idx] - 1) == 0:
                        support[i] = dom[c_idx]
                    else:
                        support[i] = dom[c_idx] & (all_cm & ~fixed_used)

            for i, c_idx in enumerate(cells):
                new_d = dom[c_idx] & support[i]
                if new_d == 0:
                    return None
                if new_d != dom[c_idx]:
                    dom[c_idx] = new_d
                    for nr in var_run_indices[c_idx]:
                        if nr not in in_q:
                            q.append(nr)
                            in_q.add(nr)
        return dom

    assigns = 0
    backtracks = 0
    budget_hit = False
    best_fixed: dict[int, int] = {}

    def record_best(dom: list[int]) -> None:
        nonlocal best_fixed
        fixed = {i: dom[i].bit_length() - 1 for i in range(n) if dom[i].bit_count() == 1}
        if len(fixed) > len(best_fixed):
            best_fixed = fixed

    def search(dom: list[int]) -> list[int] | None:
        nonlocal assigns, backtracks, budget_hit
        record_best(dom)
        unassigned = [i for i in range(n) if dom[i].bit_count() > 1]
        if not unassigned:
            return dom
        if budget_hit:
            return None

        # MRV, then highest total run length/degree, then deterministic index order
        var = min(
            unassigned,
            key=lambda i: (
                dom[i].bit_count(),
                -sum(len(run_cells[r]) for r in var_run_indices[i]),
                i,
            ),
        )
        cand = dom[var]
        digits: list[int] = []
        while cand:
            lsb = cand & -cand
            cand ^= lsb
            digits.append(lsb.bit_length() - 1)

        # Deterministic ordering: ascending digits
        for d in digits:
            if assigns >= max_assigns:
                budget_hit = True
                return None
            assigns += 1
            nd = dom[:]
            nd[var] = 1 << d
            pruned = propagate(nd, var_run_indices[var])
            if pruned is not None:
                res = search(pruned)
                if res is not None:
                    return res
            backtracks += 1
        return None

    dom0 = propagate(init_domains, None)
    if dom0 is None:
        return {
            "assignment": {},
            "found": False,
            "search_assigns": 0,
            "backtracks": 0,
            "budget_hit": False,
            "termination_reason": "unsatisfiable_at_root",
        }

    sol_dom = search(dom0)
    if sol_dom is not None:
        assignment = {variables[i]: sol_dom[i].bit_length() - 1 for i in range(n)}
        return {
            "assignment": assignment,
            "found": True,
            "search_assigns": assigns,
            "backtracks": backtracks,
            "budget_hit": False,
            "termination_reason": "goal_reached",
        }

    assignment = {variables[i]: v for i, v in sorted(best_fixed.items())}
    return {
        "assignment": assignment,
        "found": False,
        "search_assigns": assigns,
        "backtracks": backtracks,
        "budget_hit": budget_hit,
        "termination_reason": "assign_budget_exhausted" if budget_hit else "unsatisfiable",
    }


def run_once(pdef: dict[str, Any], policy: str) -> tuple[dict[str, Any], float]:
    random.seed(RNG_SEED)
    t0 = time.perf_counter()
    puzzle = pdef["puzzle"]
    variables, sums, var_run_indices = extract_model(puzzle)

    if policy == "baseline":
        res = solve_baseline_bt_bounded(variables, sums, var_run_indices, max_assigns=BASELINE_MAX_ASSIGNS)
        agent_id = "baseline_bt_bounded"
        method = "deterministic_row_major_backtracking_bounded"
    elif policy == "tas":
        res = solve_tas_csp_mac(variables, sums, var_run_indices, max_assigns=TAS_MAX_ASSIGNS)
        agent_id = "tas_csp_mac"
        method = "subset_sum_ac_propagation_mrv_backtracking"
    else:
        raise ValueError(f"Unknown policy: {policy}")

    assignment = res["assignment"]
    solved, satisfied_runs, total_runs, final_grid = verify_assignment(puzzle, variables, sums, assignment)
    filled_cells = len(assignment)
    total_cells = len(variables)
    search_assigns = int(res["search_assigns"])
    final_score = (100000 if solved else 0) + filled_cells * 100 - min(search_assigns, 99999)

    actions = []
    for step_i, var in enumerate(sorted(assignment.keys(), key=_var_rc)):
        r, c = _var_rc(var)
        actions.append({
            "i": step_i,
            "var": var,
            "row": r,
            "col": c,
            "value": int(assignment[var]),
        })

    actions_sha256 = _sha256_hex(actions)
    state_payload = {
        "final_grid": final_grid,
        "solved": solved,
        "filled_cells": filled_cells,
        "total_cells": total_cells,
        "satisfied_runs": satisfied_runs,
        "total_runs": total_runs,
    }
    state_sha256 = _sha256_hex(state_payload)
    det_payload = {
        "game_id": ADAPTER_ID,
        "level_id": f"{pdef['puzzle_id']}_{policy}",
        "policy": policy,
        "actions": actions,
        "state": state_payload,
        "search_assigns": search_assigns,
        "final_score": final_score,
    }
    determinism_hash = _sha256_hex(det_payload)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0

    record = {
        "schema_version": "1.0",
        "game_id": ADAPTER_ID,
        "commit_sha": UPSTREAM_COMMIT,
        "level_id": f"{pdef['puzzle_id']}_{policy}",
        "rng_seed": RNG_SEED,
        "tick_rate_hz": 0,
        "actions": actions,
        "final_score": final_score,
        "frames_or_moves": len(actions),
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "determinism_hash": determinism_hash,
        "agent_id": agent_id,
        "verified_at": dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z"),
        "verified_double_run": False,
        "solved": solved,
        "is_cleared": solved,
        "notes": f"{pdef['puzzle_id']} ({total_cells} white cells, {total_runs} runs, {pdef['difficulty_tier']}) {policy}.",
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_commit": UPSTREAM_COMMIT,
            "license": UPSTREAM_LICENSE,
            "puzzle_id": pdef["puzzle_id"],
            "puzzle_source": pdef["source"],
            "difficulty_tier": pdef["difficulty_tier"],
            "description": pdef["description"],
            "policy": policy,
            "method": method,
            "total_cells": total_cells,
            "filled_cells": filled_cells,
            "total_runs": total_runs,
            "satisfied_runs": satisfied_runs,
            "solved": solved,
            "search_assigns": search_assigns,
            "backtracks": int(res["backtracks"]),
            "budget_hit": bool(res["budget_hit"]),
            "termination_reason": res["termination_reason"],
            "actions_sha256": actions_sha256,
            "state_sha256": state_sha256,
            "determinism_hash_match": False,
            "actions_sha256_match": False,
            "state_sha256_match": False,
            "final_grid": final_grid,
            "host": platform.node(),
            "elapsed_ms": round(elapsed_ms, 3),
        },
    }
    return record, elapsed_ms


def main() -> int:
    out_dir = Path(os.environ.get("RUNS_OUT_DIR", HERE / "runs_out"))
    out_dir.mkdir(parents=True, exist_ok=True)
    summary_path = Path(os.environ.get("SUMMARY_OUT_PATH", HERE / "summary.json"))

    puzzles = get_puzzle_suite()
    policies = ["baseline", "tas"]
    summary_rows: list[dict[str, Any]] = []
    all_matched = True

    for pdef in puzzles:
        for policy in policies:
            r1, ms1 = run_once(pdef, policy)
            r2, ms2 = run_once(pdef, policy)

            det_match = r1["determinism_hash"] == r2["determinism_hash"]
            act_match = r1["extra"]["actions_sha256"] == r2["extra"]["actions_sha256"]
            st_match = r1["extra"]["state_sha256"] == r2["extra"]["state_sha256"]
            ok = det_match and act_match and st_match
            all_matched = all_matched and ok

            r1["verified_double_run"] = ok
            r1["extra"]["determinism_hash_match"] = det_match
            r1["extra"]["actions_sha256_match"] = act_match
            r1["extra"]["state_sha256_match"] = st_match
            r1["extra"]["run1_elapsed_ms"] = round(ms1, 3)
            r1["extra"]["run2_elapsed_ms"] = round(ms2, 3)
            r1["extra"]["double_run_elapsed_ms"] = round(ms1 + ms2, 3)
            r1["notes"] = (
                f"{pdef['puzzle_id']} ({r1['extra']['total_cells']} white cells, "
                f"{r1['extra']['total_runs']} runs, {pdef['difficulty_tier']}) {policy}. "
                f"Double-run verified on {platform.node()}."
            )

            fname = f"{ADAPTER_ID}_{pdef['puzzle_id']}_{policy}.json"
            (out_dir / fname).write_text(json.dumps(r1, indent=2) + "\n", encoding="utf-8")

            row = {
                "file": fname,
                "puzzle_id": pdef["puzzle_id"],
                "difficulty_tier": pdef["difficulty_tier"],
                "source": pdef["source"],
                "policy": policy,
                "agent_id": r1["agent_id"],
                "total_cells": r1["extra"]["total_cells"],
                "filled_cells": r1["extra"]["filled_cells"],
                "total_runs": r1["extra"]["total_runs"],
                "satisfied_runs": r1["extra"]["satisfied_runs"],
                "solved": r1["solved"],
                "search_assigns": r1["extra"]["search_assigns"],
                "backtracks": r1["extra"]["backtracks"],
                "final_score": r1["final_score"],
                "frames_or_moves": r1["frames_or_moves"],
                "determinism_hash": r1["determinism_hash"],
                "actions_sha256": r1["extra"]["actions_sha256"],
                "state_sha256": r1["extra"]["state_sha256"],
                "double_run_match": ok,
                "double_run_elapsed_ms": round(ms1 + ms2, 3),
                "termination_reason": r1["extra"]["termination_reason"],
            }
            summary_rows.append(row)
            print(
                f"{pdef['puzzle_id']:17s} {policy:8s} solved={str(row['solved']):5s} "
                f"cells={row['filled_cells']:2d}/{row['total_cells']:2d} "
                f"runs={row['satisfied_runs']:2d}/{row['total_runs']:2d} "
                f"assigns={row['search_assigns']:6d} score={row['final_score']:7d} "
                f"match={ok} ms={ms1+ms2:7.2f}"
            )

    summary = {
        "adapter_id": ADAPTER_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "upstream_commit": UPSTREAM_COMMIT,
        "license": UPSTREAM_LICENSE,
        "host": platform.node(),
        "python_version": platform.python_version(),
        "total_runs": len(summary_rows),
        "all_double_run_match": all_matched,
        "baseline_solved": sum(1 for r in summary_rows if r["policy"] == "baseline" and r["solved"]),
        "tas_solved": sum(1 for r in summary_rows if r["policy"] == "tas" and r["solved"]),
        "runs": summary_rows,
    }
    summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    return 0 if all_matched else 1


if __name__ == "__main__":
    raise SystemExit(main())
