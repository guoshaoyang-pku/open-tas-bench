#!/usr/bin/env python3
"""open-tas-bench adapter for MobinaAfsharii/kakuro (MIT, commit 220c77127cbd).

Reuses upstream kakuro.board.Board, kakuro.board.Neighbor, and kakuro.node.Node
to parse puzzle grids and build the intersecting clue-run constraint graph.

Two deterministic agents are evaluated on 8 diverse puzzles:
  - baseline (baseline_naive_backtracking): bounded row-major naive backtracking
    with partial-sum and no-duplicate checking only (no CP, no MRV).
  - tas_solver (tas_cp_mrv_solver): exact constraint-propagation (sum-tuple arc
    consistency across intersecting runs) + MRV backtracking solver.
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
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

GAME_ID = "ext_py_mobina_kakuro"
UPSTREAM_REPO = "MobinaAfsharii/kakuro"
UPSTREAM_URL = "https://github.com/MobinaAfsharii/kakuro"
UPSTREAM_COMMIT = "220c77127cbdccbcb00b39b1deca487e0f995f06"
LICENSE_NAME = "MIT"
SCHEMA_VERSION = "1.0"
METRIC_LABEL = (
    "kakuro_score (solved_bonus=+100000, +100*satisfied_clues, "
    "+10*filled_cells, -min(nodes_expanded,99999))"
)
BASELINE_NODE_BUDGET = 25000
SOLVER_NODE_BUDGET = 200000
RNG_SEED = 703

# Locate upstream MobinaAfsharii/kakuro source directory.
_ADAPTER_DIR = Path(__file__).resolve().parent
_DEFAULT_UPSTREAM = _ADAPTER_DIR / "upstream"
_UPSTREAM_DIR = Path(os.environ.get("MOBINA_KAKURO_DIR", str(_DEFAULT_UPSTREAM))).resolve()
if str(_UPSTREAM_DIR) not in sys.path:
    sys.path.insert(0, str(_UPSTREAM_DIR))

from kakuro.board import Board, Neighbor  # noqa: E402
from kakuro.node import Node  # noqa: E402
from tests import Test  # noqa: E402


PUZZLES: List[Dict[str, Any]] = [
    {
        "puzzle_id": "test3_upstream",
        "puzzle_source": "upstream",
        "difficulty_tier": "trivial",
        "description": "Upstream Test.TEST3 (3x3, 4 white cells)",
        "scheme": Test.TEST3,
    },
    {
        "puzzle_id": "4x4_easy",
        "puzzle_source": "constructed",
        "difficulty_tier": "easy",
        "description": "4x4 full 3x3 playable block (9 white cells)",
        "scheme": """
#|#   #|7   #|10  #|8
6|#   0|0   0|0   0|0
10|#  0|0   0|0   0|0
9|#   0|0   0|0   0|0
""",
    },
    {
        "puzzle_id": "5x5_easy_diag",
        "puzzle_source": "constructed",
        "difficulty_tier": "easy",
        "description": "5x5 stepped diagonal blocks (9 white cells)",
        "scheme": """
#|#   #|16  #|19  #|#   #|#
17|#  0|0   0|0   #|8   #|#
17|#  0|0   0|0   0|0   #|10
#|#   10|#  0|0   0|0   0|0
#|#   #|#   9|#   0|0   0|0
""",
    },
    {
        "puzzle_id": "5x5_medium_cross",
        "puzzle_source": "constructed",
        "difficulty_tier": "medium",
        "description": "5x5 cross/diamond layout (12 white cells)",
        "scheme": """
#|#   #|#   #|21  #|17  #|#
#|#   16|11 0|0   0|0   #|10
28|#  0|0   0|0   0|0   0|0
10|#  0|0   0|0   0|0   0|0
#|#   5|#   0|0   0|0   #|#
""",
    },
    {
        "puzzle_id": "6x6_medium_1",
        "puzzle_source": "constructed",
        "difficulty_tier": "medium",
        "description": "6x6 staggered 2-5 length runs (20 white cells)",
        "scheme": """
#|#   #|17  #|18  #|#   #|21  #|15
16|#  0|0   0|0   14|18 0|0   0|0
28|#  0|0   0|0   0|0   0|0   0|0
#|#   11|10 0|0   0|0   0|0   #|15
26|#  0|0   0|0   0|0   0|0   0|0
6|#   0|0   0|0   13|#  0|0   0|0
""",
    },
    {
        "puzzle_id": "test7_upstream",
        "puzzle_source": "upstream",
        "difficulty_tier": "hard",
        "description": "Upstream Test.TEST7 (7x7, 26 white cells)",
        "scheme": Test.TEST7,
    },
    {
        "puzzle_id": "7x7_hard_1",
        "puzzle_source": "constructed",
        "difficulty_tier": "hard",
        "description": "7x7 multi-region dense grid (26 white cells)",
        "scheme": """
#|#   #|#   #|18  #|24  #|#   #|11  #|15
#|#   17|14 0|0   0|0   13|22 0|0   0|0
36|#  0|0   0|0   0|0   0|0   0|0   0|0
18|#  0|0   0|0   0|0   0|0   #|11  #|9
#|#   #|14  24|7  0|0   0|0   0|0   0|0
25|#  0|0   0|0   0|0   0|0   0|0   0|0
9|#   0|0   0|0   3|#   0|0   0|0   #|#
""",
    },
    {
        "puzzle_id": "8x8_hard_1",
        "puzzle_source": "constructed",
        "difficulty_tier": "hard",
        "description": "8x8 large multi-block grid (35 white cells)",
        "scheme": """
#|#   #|#   #|38  #|26  #|#   #|#   #|24  #|12
#|#   17|13 0|0   0|0   #|26  13|#  0|0   0|0
25|#  0|0   0|0   0|0   0|0   14|26 0|0   0|0
31|#  0|0   0|0   0|0   0|0   0|0   0|0   0|0
#|#   26|22 0|0   0|0   0|0   0|0   0|0   #|#
18|#  0|0   0|0   0|0   0|0   0|0   #|5   #|12
17|#  0|0   0|0   20|#  0|0   0|0   0|0   0|0
11|#  0|0   0|0   #|#   12|#  0|0   0|0   0|0
""",
    },
]


@lru_cache(maxsize=None)
def _upstream_combinations_cached(space: int, target: int) -> Tuple[Tuple[int, ...], ...]:
    """Reuse upstream Node.combination(space, target) with memoization."""
    helper = Node("#", "#")
    combos = helper.combination(space, target)
    return tuple(tuple(c) for c in combos)


def _canonical_json_sha256(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


class KakuroProblem:
    """Constraint graph extracted directly from upstream Board/Node/Neighbor."""

    def __init__(self, scheme: str) -> None:
        self.upstream_board = Board(scheme)
        grid = self.upstream_board.board
        self.rows = len(grid)
        self.cols = len(grid[0]) if self.rows else 0

        # Collect white cells in row-major order.
        self.white_cells: List[Tuple[int, int]] = []
        self.cell_to_idx: Dict[Tuple[int, int], int] = {}
        for r in range(self.rows):
            for c in range(self.cols):
                node: Node = grid[r][c]
                if node.right_value == "0" and node.down_value == "0":
                    idx = len(self.white_cells)
                    self.white_cells.append((r, c))
                    self.cell_to_idx[(r, c)] = idx

        # Collect clue runs from upstream Node and Neighbor links.
        self.runs: List[Dict[str, Any]] = []
        self.cell_runs: List[List[Tuple[int, int]]] = [[] for _ in self.white_cells]
        self.neighbor_link_count = 0

        for r in range(self.rows):
            for c in range(self.cols):
                node = grid[r][c]
                if node.right_value not in ("0", "#") and node.right_space > 0:
                    cells = [self.cell_to_idx[(r, c + k)] for k in range(1, node.right_space + 1)]
                    run_id = len(self.runs)
                    self.runs.append(
                        {
                            "id": run_id,
                            "dir": "across",
                            "origin": (r, c),
                            "target": int(node.right_value),
                            "cells": cells,
                            "length": len(cells),
                        }
                    )
                    for pos, ci in enumerate(cells):
                        self.cell_runs[ci].append((run_id, pos))
                    self.neighbor_link_count += sum(
                        1 for nb in node.neighbores_right if isinstance(nb, Neighbor)
                    )

                if node.down_value not in ("0", "#") and node.down_space > 0:
                    cells = [self.cell_to_idx[(r + k, c)] for k in range(1, node.down_space + 1)]
                    run_id = len(self.runs)
                    self.runs.append(
                        {
                            "id": run_id,
                            "dir": "down",
                            "origin": (r, c),
                            "target": int(node.down_value),
                            "cells": cells,
                            "length": len(cells),
                        }
                    )
                    for pos, ci in enumerate(cells):
                        self.cell_runs[ci].append((run_id, pos))
                    self.neighbor_link_count += sum(
                        1 for nb in node.neighbores_down if isinstance(nb, Neighbor)
                    )

        self.num_cells = len(self.white_cells)
        self.num_runs = len(self.runs)

    def evaluate(self, assignment: Sequence[int]) -> Dict[str, Any]:
        """Independent Kakuro verifier."""
        filled = sum(1 for v in assignment if 1 <= v <= 9)
        satisfied = 0
        duplicate_runs = 0
        sum_mismatch_runs = 0
        for run in self.runs:
            vals = [assignment[ci] for ci in run["cells"]]
            if all(1 <= v <= 9 for v in vals):
                no_dup = len(vals) == len(set(vals))
                sum_ok = sum(vals) == run["target"]
                if not no_dup:
                    duplicate_runs += 1
                if not sum_ok:
                    sum_mismatch_runs += 1
                if no_dup and sum_ok:
                    satisfied += 1
        solved = (filled == self.num_cells) and (satisfied == self.num_runs)
        return {
            "filled_cells": filled,
            "total_cells": self.num_cells,
            "satisfied_clues": satisfied,
            "total_clues": self.num_runs,
            "duplicate_runs": duplicate_runs,
            "sum_mismatch_runs": sum_mismatch_runs,
            "solved": solved,
        }

    def render_board(self, assignment: Sequence[int]) -> List[str]:
        grid = self.upstream_board.board
        lines: List[str] = []
        for r in range(self.rows):
            toks: List[str] = []
            for c in range(self.cols):
                if (r, c) in self.cell_to_idx:
                    v = assignment[self.cell_to_idx[(r, c)]]
                    toks.append(str(v) if v else ".")
                else:
                    n = grid[r][c]
                    toks.append(f"{n.right_value}|{n.down_value}")
            lines.append(" ".join(f"{t:<5}" for t in toks).rstrip())
        return lines


def _compute_score(eval_info: Dict[str, Any], nodes_expanded: int) -> int:
    bonus = 100000 if eval_info["solved"] else 0
    return (
        bonus
        + 100 * eval_info["satisfied_clues"]
        + 10 * eval_info["filled_cells"]
        - min(nodes_expanded, 99999)
    )


def solve_baseline_naive(problem: KakuroProblem, budget: int = BASELINE_NODE_BUDGET) -> Dict[str, Any]:
    """Bounded naive row-major backtracking without CP or MRV."""
    n = problem.num_cells
    runs = problem.runs
    cell_runs = problem.cell_runs

    assignment = [0] * n
    best_assignment = [0] * n
    best_key = (-1, -1)
    run_sum = [0] * problem.num_runs
    run_filled = [0] * problem.num_runs
    run_used = [0] * problem.num_runs  # bitmask for digits 1..9

    nodes_expanded = 0
    backtracks = 0
    solved = False
    termination_reason = "exhausted"

    def record_best(filled_count: int) -> None:
        nonlocal best_key, best_assignment
        sat = 0
        for ri, run in enumerate(runs):
            if run_filled[ri] == run["length"] and run_sum[ri] == run["target"]:
                sat += 1
        key = (sat, filled_count)
        if key > best_key:
            best_key = key
            best_assignment = assignment.copy()

    def dfs(idx: int) -> bool:
        nonlocal nodes_expanded, backtracks, solved, termination_reason
        if idx == n:
            solved = True
            termination_reason = "solved"
            best_assignment[:] = assignment
            return True
        if nodes_expanded >= budget:
            termination_reason = "node_budget_exhausted"
            return False

        for val in range(1, 10):
            if nodes_expanded >= budget:
                termination_reason = "node_budget_exhausted"
                return False
            bit = 1 << val
            ok = True
            for ri, _ in cell_runs[idx]:
                run = runs[ri]
                if run_used[ri] & bit:
                    ok = False
                    break
                new_sum = run_sum[ri] + val
                new_filled = run_filled[ri] + 1
                rem = run["length"] - new_filled
                if new_sum > run["target"]:
                    ok = False
                    break
                if rem == 0:
                    if new_sum != run["target"]:
                        ok = False
                        break
                else:
                    # Simple min/max feasibility check for remaining slots.
                    min_add = rem * (rem + 1) // 2
                    max_add = rem * (19 - rem) // 2
                    if new_sum + min_add > run["target"] or new_sum + max_add < run["target"]:
                        ok = False
                        break
            if not ok:
                continue

            nodes_expanded += 1
            assignment[idx] = val
            for ri, _ in cell_runs[idx]:
                run_sum[ri] += val
                run_filled[ri] += 1
                run_used[ri] |= bit

            record_best(idx + 1)
            if dfs(idx + 1):
                return True

            backtracks += 1
            assignment[idx] = 0
            for ri, _ in cell_runs[idx]:
                run_sum[ri] -= val
                run_filled[ri] -= 1
                run_used[ri] ^= bit

            if termination_reason == "node_budget_exhausted":
                return False
        return False

    dfs(0)
    final_assignment = assignment if solved else best_assignment
    return {
        "assignment": final_assignment,
        "nodes_expanded": nodes_expanded,
        "backtracks": backtracks,
        "termination_reason": termination_reason,
    }


def solve_tas_cp_mrv(problem: KakuroProblem, budget: int = SOLVER_NODE_BUDGET) -> Dict[str, Any]:
    """Exact constraint-propagation + MRV backtracking solver on upstream Board/Node/Neighbor."""
    n = problem.num_cells
    runs = problem.runs
    cell_runs = problem.cell_runs

    # Precompute valid permutation tuples for each run using upstream Node.combination().
    run_combos: List[Tuple[Tuple[int, ...], ...]] = [
        _upstream_combinations_cached(run["length"], run["target"]) for run in runs
    ]
    initial_domains = [0] * n
    for ci in range(n):
        mask = 0b1111111110  # bits 1..9
        for ri, pos in cell_runs[ci]:
            run_mask = 0
            for tup in run_combos[ri]:
                run_mask |= 1 << tup[pos]
            mask &= run_mask
        initial_domains[ci] = mask

    nodes_expanded = 0
    backtracks = 0
    solved_assignment: Optional[List[int]] = None
    best_assignment = [0] * n
    best_key = (-1, -1)
    termination_reason = "exhausted"

    def propagate(domains: List[int]) -> Optional[List[int]]:
        """Fixed-point tuple-consistency propagation across all intersecting runs."""
        dom = domains.copy()
        changed = True
        while changed:
            changed = False
            for ri, run in enumerate(runs):
                cells = run["cells"]
                length = run["length"]
                allowed_pos_masks = [0] * length
                any_valid = False
                for tup in run_combos[ri]:
                    ok = True
                    for pos in range(length):
                        if not (dom[cells[pos]] & (1 << tup[pos])):
                            ok = False
                            break
                    if ok:
                        any_valid = True
                        for pos in range(length):
                            allowed_pos_masks[pos] |= 1 << tup[pos]
                if not any_valid:
                    return None
                for pos, ci in enumerate(cells):
                    new_mask = dom[ci] & allowed_pos_masks[pos]
                    if new_mask == 0:
                        return None
                    if new_mask != dom[ci]:
                        dom[ci] = new_mask
                        changed = True
        return dom

    def degree(ci: int) -> int:
        return sum(runs[ri]["length"] for ri, _ in cell_runs[ci])

    def search(domains: List[int]) -> bool:
        nonlocal nodes_expanded, backtracks, solved_assignment, best_key, best_assignment, termination_reason
        if nodes_expanded >= budget:
            termination_reason = "node_budget_exhausted"
            return False

        dom = propagate(domains)
        if dom is None:
            return False

        # Check unassigned cells and pick MRV variable.
        unassigned = [i for i in range(n) if dom[i].bit_count() > 1]
        if not unassigned:
            cand = [dom[i].bit_length() - 1 for i in range(n)]
            ev = problem.evaluate(cand)
            if ev["solved"]:
                solved_assignment = cand
                best_assignment = cand
                termination_reason = "solved"
                return True
            return False

        # Update best partial progress (singletons).
        partial = [dom[i].bit_length() - 1 if dom[i].bit_count() == 1 else 0 for i in range(n)]
        filled = sum(1 for v in partial if v)
        sat = sum(
            1
            for run in runs
            if all(partial[ci] for ci in run["cells"])
            and sum(partial[ci] for ci in run["cells"]) == run["target"]
            and len({partial[ci] for ci in run["cells"]}) == run["length"]
        )
        if (sat, filled) > best_key:
            best_key = (sat, filled)
            best_assignment = partial

        # MRV with tie-break by highest degree then lowest cell index.
        mrv_cell = min(unassigned, key=lambda ci: (dom[ci].bit_count(), -degree(ci), ci))
        mask = dom[mrv_cell]
        for val in range(1, 10):
            bit = 1 << val
            if not (mask & bit):
                continue
            nodes_expanded += 1
            next_dom = dom.copy()
            next_dom[mrv_cell] = bit
            if search(next_dom):
                return True
            backtracks += 1
            if termination_reason == "node_budget_exhausted":
                return False
        return False

    search(initial_domains)
    final_assignment = solved_assignment if solved_assignment is not None else best_assignment
    return {
        "assignment": final_assignment,
        "nodes_expanded": nodes_expanded,
        "backtracks": backtracks,
        "termination_reason": termination_reason,
    }


def _run_once(puzzle: Dict[str, Any], policy: str) -> Dict[str, Any]:
    t0 = time.perf_counter()
    problem = KakuroProblem(puzzle["scheme"])
    if policy == "baseline":
        res = solve_baseline_naive(problem, budget=BASELINE_NODE_BUDGET)
        agent_id = "baseline_naive_backtracking"
        method = "upstream_board_naive_backtracking_bounded"
    elif policy == "tas_solver":
        res = solve_tas_cp_mrv(problem, budget=SOLVER_NODE_BUDGET)
        agent_id = "tas_cp_mrv_solver"
        method = "upstream_board_tuple_cp_plus_mrv_backtracking"
    else:
        raise ValueError(f"Unknown policy: {policy}")

    assignment = res["assignment"]
    eval_info = problem.evaluate(assignment)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    final_score = _compute_score(eval_info, res["nodes_expanded"])

    actions: List[Dict[str, Any]] = []
    for i, ((r, c), val) in enumerate(zip(problem.white_cells, assignment)):
        actions.append({"i": i, "r": r, "c": c, "val": val})

    final_board = problem.render_board(assignment)
    state_obj = {
        "puzzle_id": puzzle["puzzle_id"],
        "policy": policy,
        "solved": eval_info["solved"],
        "final_score": final_score,
        "final_board": final_board,
    }
    actions_sha256 = _canonical_json_sha256(actions)
    state_sha256 = _canonical_json_sha256(state_obj)
    determinism_hash = _canonical_json_sha256(
        {
            "game_id": GAME_ID,
            "commit_sha": UPSTREAM_COMMIT,
            "puzzle_id": puzzle["puzzle_id"],
            "policy": policy,
            "actions_sha256": actions_sha256,
            "state_sha256": state_sha256,
        }
    )

    return {
        "agent_id": agent_id,
        "method": method,
        "problem": problem,
        "eval_info": eval_info,
        "final_score": final_score,
        "nodes_expanded": res["nodes_expanded"],
        "backtracks": res["backtracks"],
        "termination_reason": res["termination_reason"],
        "actions": actions,
        "final_board": final_board,
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
        "determinism_hash": determinism_hash,
        "elapsed_ms": round(elapsed_ms, 3),
    }


def run_double_verified(puzzle: Dict[str, Any], policy: str) -> Dict[str, Any]:
    r1 = _run_once(puzzle, policy)
    r2 = _run_once(puzzle, policy)

    det_match = r1["determinism_hash"] == r2["determinism_hash"]
    act_match = r1["actions_sha256"] == r2["actions_sha256"]
    st_match = r1["state_sha256"] == r2["state_sha256"]
    if not (det_match and act_match and st_match):
        raise RuntimeError(
            f"Double-run determinism mismatch for {puzzle['puzzle_id']}/{policy}: "
            f"det={det_match} act={act_match} state={st_match}"
        )

    ev = r1["eval_info"]
    prob = r1["problem"]
    solved = bool(ev["solved"])
    host = platform.node() or os.uname().nodename
    level_id = f"{puzzle['puzzle_id']}_{policy}"

    return {
        "schema_version": SCHEMA_VERSION,
        "game_id": GAME_ID,
        "commit_sha": UPSTREAM_COMMIT,
        "level_id": level_id,
        "rng_seed": RNG_SEED,
        "tick_rate_hz": 0,
        "final_score": r1["final_score"],
        "frames_or_moves": ev["filled_cells"],
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "determinism_hash": r1["determinism_hash"],
        "agent_id": r1["agent_id"],
        "verified_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "verified_double_run": True,
        "solved": solved,
        "is_cleared": solved,
        "notes": (
            f"{puzzle['puzzle_id']} ({prob.rows}x{prob.cols}, {ev['total_clues']} clues, "
            f"{puzzle['difficulty_tier']}) {policy}. Double-run verified on {host}."
        ),
        "actions": r1["actions"],
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "upstream_commit": UPSTREAM_COMMIT,
            "license": LICENSE_NAME,
            "puzzle_id": puzzle["puzzle_id"],
            "puzzle_source": puzzle["puzzle_source"],
            "difficulty_tier": puzzle["difficulty_tier"],
            "description": puzzle["description"],
            "rows": prob.rows,
            "cols": prob.cols,
            "neighbor_links": prob.neighbor_link_count,
            "policy": policy,
            "method": r1["method"],
            "total_cells": ev["total_cells"],
            "filled_cells": ev["filled_cells"],
            "total_clues": ev["total_clues"],
            "satisfied_clues": ev["satisfied_clues"],
            "duplicate_runs": ev["duplicate_runs"],
            "sum_mismatch_runs": ev["sum_mismatch_runs"],
            "solved": solved,
            "nodes_expanded": r1["nodes_expanded"],
            "backtracks": r1["backtracks"],
            "termination_reason": r1["termination_reason"],
            "actions_sha256": r1["actions_sha256"],
            "state_sha256": r1["state_sha256"],
            "determinism_hash_match": det_match,
            "actions_sha256_match": act_match,
            "state_sha256_match": st_match,
            "final_board": r1["final_board"],
            "host": host,
            "elapsed_ms": r1["elapsed_ms"],
            "run1_elapsed_ms": r1["elapsed_ms"],
            "run2_elapsed_ms": r2["elapsed_ms"],
            "double_run_elapsed_ms": round(r1["elapsed_ms"] + r2["elapsed_ms"], 3),
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="open-tas-bench adapter for MobinaAfsharii/kakuro")
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=Path(__file__).resolve().parents[3] / "submissions" / "runs",
        help="Output directory for replay JSON files",
    )
    parser.add_argument(
        "--summary-path",
        type=Path,
        default=_ADAPTER_DIR / "summary.json",
        help="Output path for summary JSON",
    )
    args = parser.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    args.summary_path.parent.mkdir(parents=True, exist_ok=True)

    runs_summary: List[Dict[str, Any]] = []
    for puzzle in PUZZLES:
        for policy in ("baseline", "tas_solver"):
            payload = run_double_verified(puzzle, policy)
            out_file = args.out_dir / f"{GAME_ID}_{puzzle['puzzle_id']}_{policy}.json"
            out_file.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")

            ev = payload["extra"]
            print(
                f"[{payload['level_id']}] solved={payload['solved']} "
                f"clues={ev['satisfied_clues']}/{ev['total_clues']} "
                f"cells={ev['filled_cells']}/{ev['total_cells']} "
                f"nodes={ev['nodes_expanded']} bt={ev['backtracks']} "
                f"score={payload['final_score']} ms={ev['run1_elapsed_ms']}+{ev['run2_elapsed_ms']} "
                f"reason={ev['termination_reason']}"
            )
            runs_summary.append(
                {
                    "file": out_file.name,
                    "level_id": payload["level_id"],
                    "puzzle_id": ev["puzzle_id"],
                    "policy": policy,
                    "agent_id": payload["agent_id"],
                    "difficulty_tier": ev["difficulty_tier"],
                    "rows": ev["rows"],
                    "cols": ev["cols"],
                    "solved": payload["solved"],
                    "final_score": payload["final_score"],
                    "satisfied_clues": ev["satisfied_clues"],
                    "total_clues": ev["total_clues"],
                    "filled_cells": ev["filled_cells"],
                    "total_cells": ev["total_cells"],
                    "nodes_expanded": ev["nodes_expanded"],
                    "backtracks": ev["backtracks"],
                    "termination_reason": ev["termination_reason"],
                    "determinism_hash": payload["determinism_hash"],
                    "verified_double_run": payload["verified_double_run"],
                    "double_run_elapsed_ms": ev["double_run_elapsed_ms"],
                }
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_commit": UPSTREAM_COMMIT,
        "license": LICENSE_NAME,
        "host": platform.node() or os.uname().nodename,
        "generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "total_runs": len(runs_summary),
        "baseline_solved": sum(1 for r in runs_summary if r["policy"] == "baseline" and r["solved"]),
        "tas_solver_solved": sum(1 for r in runs_summary if r["policy"] == "tas_solver" and r["solved"]),
        "runs": runs_summary,
    }
    args.summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(
        f"DONE: {len(runs_summary)} verified runs "
        f"(baseline {summary['baseline_solved']}/8, tas_solver {summary['tas_solver_solved']}/8)"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
