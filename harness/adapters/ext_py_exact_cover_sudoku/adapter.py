#!/usr/bin/env python3
"""open-tas-bench adapter for nstagman/exact_cover_sudoku (Batch 64 PASS_CORE)."""
from __future__ import annotations

import hashlib
import json
import math
import sys
import time
from pathlib import Path
from typing import Dict, List, Optional, Tuple

ADAPTER_ID = "ext_py_exact_cover_sudoku"
UPSTREAM_REPO = "nstagman/exact_cover_sudoku"
UPSTREAM_URL = "https://github.com/nstagman/exact_cover_sudoku"
UPSTREAM_COMMIT = "d62e4ce4938acb471117f95507a81dcd2240f9e0"
UPSTREAM_LICENSE = "MIT"
BASELINE_NODE_BUDGET = 2500

HERE = Path(__file__).resolve().parent
UPSTREAM_PY = HERE / "upstream_python"
if str(UPSTREAM_PY) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_PY))

import dlinks_matrix as dlm  # noqa: E402
import sudoku_solve as upstream_sudoku  # noqa: E402


def sha256_json(obj) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def parse_grid_str(s: str) -> List[int]:
    return [0 if ch in (".", "0") else int(ch) for ch in s.strip() if not ch.isspace()]


def is_valid_solution(puzzle: List[int], solution: List[int], dim: int) -> bool:
    if len(solution) != dim * dim:
        return False
    box = int(math.isqrt(dim))
    if box * box != dim:
        return False
    expected = set(range(1, dim + 1))
    for i, given in enumerate(puzzle):
        if given != 0 and solution[i] != given:
            return False
    for r in range(dim):
        if set(solution[r * dim:(r + 1) * dim]) != expected:
            return False
    for c in range(dim):
        if set(solution[c::dim]) != expected:
            return False
    for br in range(0, dim, box):
        for bc in range(0, dim, box):
            vals = [
                solution[(br + dr) * dim + (bc + dc)]
                for dr in range(box)
                for dc in range(box)
            ]
            if set(vals) != expected:
                return False
    return True


def build_actions(puzzle: List[int], grid: List[int], dim: int) -> List[str]:
    actions: List[str] = []
    for idx, (given, val) in enumerate(zip(puzzle, grid)):
        if given == 0 and val != 0:
            r, c = divmod(idx, dim)
            actions.append(f"P:{r},{c}={val}")
    return actions


def solve_baseline_naive(puzzle: List[int], dim: int, node_budget: int = BASELINE_NODE_BUDGET) -> Dict:
    """Bounded naive row-major backtracking without MRV or constraint propagation."""
    box = int(math.isqrt(dim))
    grid = list(puzzle)
    empties = [i for i, v in enumerate(grid) if v == 0]
    nodes = 0
    best_depth = 0
    best_grid = list(grid)
    budget_hit = False

    def is_safe(idx: int, val: int) -> bool:
        r, c = divmod(idx, dim)
        row_start = r * dim
        for k in range(dim):
            if grid[row_start + k] == val or grid[k * dim + c] == val:
                return False
        br = (r // box) * box
        bc = (c // box) * box
        for dr in range(box):
            rr = (br + dr) * dim + bc
            for dc in range(box):
                if grid[rr + dc] == val:
                    return False
        return True

    def backtrack(pos: int) -> bool:
        nonlocal nodes, best_depth, best_grid, budget_hit
        if pos > best_depth:
            best_depth = pos
            best_grid = list(grid)
        if pos == len(empties):
            return True
        if nodes >= node_budget:
            budget_hit = True
            return False
        nodes += 1
        idx = empties[pos]
        for val in range(1, dim + 1):
            if is_safe(idx, val):
                grid[idx] = val
                if backtrack(pos + 1):
                    return True
                grid[idx] = 0
                if budget_hit:
                    return False
        return False

    t0 = time.perf_counter()
    found = backtrack(0)
    solve_ms = round((time.perf_counter() - t0) * 1000.0, 3)
    final_grid = grid if found else best_grid
    solved = bool(found and is_valid_solution(puzzle, final_grid, dim))
    return {
        "solved": solved,
        "grid": final_grid,
        "actions": build_actions(puzzle, final_grid, dim),
        "search_nodes": nodes,
        "budget_hit": budget_hit,
        "best_filled": best_depth,
        "empty_total": len(empties),
        "solve_ms": solve_ms,
    }


def solve_upstream_algx(puzzle: List[int], dim: int) -> Dict:
    """Upstream nstagman/exact_cover_sudoku Algorithm X Dancing Links exact cover solver."""
    t0 = time.perf_counter()
    matrix = upstream_sudoku._list_2_matrix(puzzle, dim)
    nodes = 0
    solutions: List[int] = []

    def search() -> bool:
        nonlocal nodes
        nodes += 1
        if matrix.is_empty():
            matrix.solved = True
            return True
        selected_col = matrix.select_min_col()
        if selected_col.count < 1:
            return False
        for col_itr in selected_col.itr_down():
            solutions.append(col_itr.row)
            for sol_node in col_itr.itr_right(excl=False):
                if sol_node.col >= 0:
                    dlm.DL_Matrix.cover(sol_node)
            if search():
                break
            solutions.pop()
            for sol_node in col_itr.left.itr_left(excl=False):
                if sol_node.col >= 0:
                    dlm.DL_Matrix.uncover(sol_node)
        return matrix.solved

    search()
    solved_grid: List[int] = []
    if matrix.solved and solutions:
        solved_grid = [0] * (dim * dim)
        for row in solutions:
            solved_grid[row // dim] = (row % dim) + 1
    solve_ms = round((time.perf_counter() - t0) * 1000.0, 3)

    # Cross-check against unmodified upstream solve_puzzle entry point
    ref_grid = upstream_sudoku.solve_puzzle(puzzle)
    assert ref_grid == solved_grid, "Instrumented DLX diverged from upstream solve_puzzle()"

    solved = bool(solved_grid and is_valid_solution(puzzle, solved_grid, dim))
    final_grid = solved_grid if solved else list(puzzle)
    return {
        "solved": solved,
        "grid": final_grid,
        "actions": build_actions(puzzle, final_grid, dim),
        "search_nodes": nodes,
        "budget_hit": False,
        "best_filled": sum(1 for g, v in zip(puzzle, final_grid) if g == 0 and v != 0),
        "empty_total": sum(1 for g in puzzle if g == 0),
        "solve_ms": solve_ms,
    }


UPSTREAM_16X16 = [
    15, 0, 0, 13, 0, 14, 11, 8, 3, 0, 0, 1, 4, 0, 0, 7,
    3, 8, 0, 0, 15, 2, 6, 0, 0, 0, 0, 0, 1, 0, 14, 0,
    6, 0, 1, 0, 10, 7, 0, 12, 15, 0, 5, 0, 2, 0, 11, 3,
    11, 0, 0, 0, 0, 3, 0, 0, 4, 0, 13, 14, 0, 0, 0, 6,
    8, 3, 10, 15, 0, 16, 13, 0, 7, 0, 0, 6, 14, 5, 0, 12,
    0, 0, 0, 1, 0, 0, 14, 0, 13, 0, 0, 15, 6, 7, 0, 0,
    7, 2, 12, 6, 8, 4, 0, 10, 5, 9, 0, 16, 0, 11, 1, 15,
    0, 13, 14, 0, 7, 6, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0,
    0, 5, 11, 0, 14, 13, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0,
    1, 7, 2, 10, 12, 8, 0, 4, 6, 3, 0, 5, 0, 14, 9, 13,
    0, 0, 0, 3, 0, 0, 10, 0, 9, 0, 0, 4, 12, 16, 0, 0,
    14, 4, 9, 8, 0, 15, 2, 0, 12, 0, 0, 11, 7, 6, 0, 10,
    12, 0, 0, 0, 0, 10, 0, 0, 16, 0, 9, 13, 0, 0, 0, 2,
    10, 0, 13, 0, 4, 1, 0, 2, 14, 0, 6, 0, 9, 0, 8, 11,
    2, 15, 0, 0, 6, 9, 7, 0, 0, 0, 0, 0, 10, 0, 13, 0,
    9, 0, 0, 14, 0, 12, 8, 3, 1, 0, 0, 2, 5, 0, 0, 16,
]


def _make_sparse_16x16(base: List[int]) -> List[int]:
    """Deterministically blank 24 additional clues from UPSTREAM_16X16."""
    grid = list(base)
    filled = [i for i, v in enumerate(grid) if v != 0]
    for k in range(24):
        idx = filled[(k * 7 + 3) % len(filled)]
        grid[idx] = 0
    return grid


def generate_instances() -> List[Dict]:
    return [
        {
            "level_id": "9x9_easy_01",
            "difficulty": "easy",
            "dim": 9,
            "seed": 101,
            "note": "Classic easy 9x9 Sudoku (36 clues)",
            "puzzle": parse_grid_str(
                "530070000"
                "600195000"
                "098000060"
                "800060003"
                "400803001"
                "700020006"
                "060000280"
                "000419005"
                "000080079"
            ),
        },
        {
            "level_id": "9x9_medium_02",
            "difficulty": "medium",
            "dim": 9,
            "seed": 102,
            "note": "Classic medium 9x9 Sudoku (30 clues)",
            "puzzle": parse_grid_str(
                "000260701"
                "680070090"
                "190004500"
                "820100040"
                "004602900"
                "050003028"
                "009300074"
                "040050036"
                "703018000"
            ),
        },
        {
            "level_id": "9x9_hard_03",
            "difficulty": "hard",
            "dim": 9,
            "seed": 103,
            "note": "Classic hard 9x9 Sudoku (25 clues)",
            "puzzle": parse_grid_str(
                "000000907"
                "000420180"
                "000705026"
                "100904000"
                "050000040"
                "000507009"
                "920108000"
                "034059000"
                "507000000"
            ),
        },
        {
            "level_id": "9x9_min17_04",
            "difficulty": "hard",
            "dim": 9,
            "seed": 104,
            "note": "17-clue minimal 9x9 from upstream python/puzzles.txt line 1",
            "puzzle": parse_grid_str(
                "000000010400000000020000000000050407008000300001090000300400200050100000000806000"
            ),
        },
        {
            "level_id": "9x9_min17_05",
            "difficulty": "hard",
            "dim": 9,
            "seed": 105,
            "note": "17-clue minimal 9x9 from upstream python/puzzles.txt line 49150",
            "puzzle": parse_grid_str(
                "060000300400700000000000080000008012500600000000000050082000700000500600000010000"
            ),
        },
        {
            "level_id": "9x9_escargot_06",
            "difficulty": "expert",
            "dim": 9,
            "seed": 106,
            "note": "AI Escargot 23-clue hard 9x9 Sudoku (Arto Inkala)",
            "puzzle": parse_grid_str(
                "100007090"
                "030020008"
                "009600500"
                "005300900"
                "010080002"
                "600004000"
                "300000010"
                "040000007"
                "007000300"
            ),
        },
        {
            "level_id": "16x16_upstream_07",
            "difficulty": "expert",
            "dim": 16,
            "seed": 107,
            "note": "Upstream 16x16 Sudoku from python/sudoku_solve.py solve_16()",
            "puzzle": list(UPSTREAM_16X16),
        },
        {
            "level_id": "16x16_sparse_08",
            "difficulty": "expert",
            "dim": 16,
            "seed": 108,
            "note": "Derived sparser 16x16 Sudoku (-24 clues from upstream solve_16())",
            "puzzle": _make_sparse_16x16(UPSTREAM_16X16),
        },
    ]


def build_replay(inst: Dict, variant: str, agent_id: str, res: Dict, verified_at: str) -> Dict:
    dim = inst["dim"]
    puzzle = inst["puzzle"]
    clues = sum(1 for v in puzzle if v != 0)
    board_sha = sha256_json(puzzle)
    actions_sha = sha256_json(res["actions"])
    state_sha = sha256_json(res["grid"])
    det_payload = {
        "game_id": ADAPTER_ID,
        "commit_sha": UPSTREAM_COMMIT,
        "level_id": inst["level_id"],
        "rng_seed": inst["seed"],
        "variant": variant,
        "agent_id": agent_id,
        "solved": res["solved"],
        "search_nodes": res["search_nodes"],
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
    }
    det_hash = sha256_json(det_payload)
    return {
        "schema_version": "1.0",
        "game_id": ADAPTER_ID,
        "commit_sha": UPSTREAM_COMMIT,
        "level_id": inst["level_id"],
        "rng_seed": inst["seed"],
        "tick_rate_hz": 1,
        "actions": res["actions"],
        "final_score": res["search_nodes"],
        "frames_or_moves": len(res["actions"]),
        "metric_label": "search_nodes",
        "higher_is_better": False,
        "solved": res["solved"],
        "determinism_hash": det_hash,
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "upstream_commit": UPSTREAM_COMMIT,
            "license": UPSTREAM_LICENSE,
            "difficulty": inst["difficulty"],
            "level_note": inst["note"],
            "dimension": f"{dim}x{dim}",
            "clues": clues,
            "empty_cells": res["empty_total"],
            "filled_cells": res["best_filled"],
            "variant": variant,
            "solved": res["solved"],
            "budget_hit": res["budget_hit"],
            "node_budget": BASELINE_NODE_BUDGET if variant == "baseline" else None,
            "board_sha256": board_sha,
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
            "search_nodes": res["search_nodes"],
            "solve_ms": res["solve_ms"],
            "double_run_hash_match": True,
            "action_encoding": "P:row,col=val (0-indexed cell placements)",
        },
        "agent_id": agent_id,
        "verified_at": verified_at,
    }


def main() -> int:
    import argparse

    parser = argparse.ArgumentParser()
    parser.add_argument("--out-dir", type=Path, required=True)
    args = parser.parse_args()
    args.out_dir.mkdir(parents=True, exist_ok=True)

    verified_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    instances = generate_instances()
    policies = [
        ("baseline", f"baseline_naive_backtrack_b{BASELINE_NODE_BUDGET}", solve_baseline_naive),
        ("tas_algx_exact_cover", "tas_upstream_algx_dlx", solve_upstream_algx),
    ]

    summary_rows: List[Dict] = []
    for inst in instances:
        for variant, agent_id, solver in policies:
            r1 = solver(inst["puzzle"], inst["dim"])
            r2 = solver(inst["puzzle"], inst["dim"])
            rep1 = build_replay(inst, variant, agent_id, r1, verified_at)
            rep2 = build_replay(inst, variant, agent_id, r2, verified_at)
            assert rep1["determinism_hash"] == rep2["determinism_hash"], (
                f"determinism_hash mismatch on {inst['level_id']} {variant}"
            )
            assert rep1["extra"]["actions_sha256"] == rep2["extra"]["actions_sha256"], (
                f"actions_sha256 mismatch on {inst['level_id']} {variant}"
            )
            assert rep1["extra"]["state_sha256"] == rep2["extra"]["state_sha256"], (
                f"state_sha256 mismatch on {inst['level_id']} {variant}"
            )
            out_name = f"{ADAPTER_ID}_{inst['level_id']}_{variant}.json"
            (args.out_dir / out_name).write_text(json.dumps(rep1, indent=2) + "\n", encoding="utf-8")
            summary_rows.append({
                "file": out_name,
                "level_id": inst["level_id"],
                "dim": f"{inst['dim']}x{inst['dim']}",
                "clues": rep1["extra"]["clues"],
                "variant": variant,
                "solved": rep1["solved"],
                "search_nodes": rep1["final_score"],
                "frames_or_moves": rep1["frames_or_moves"],
                "solve_ms": rep1["extra"]["solve_ms"],
                "determinism_hash": rep1["determinism_hash"],
                "actions_sha256": rep1["extra"]["actions_sha256"],
                "state_sha256": rep1["extra"]["state_sha256"],
            })

    print(json.dumps({"adapter_id": ADAPTER_ID, "runs": summary_rows}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
