#!/usr/bin/env python3
"""open-tas-bench adapter for MohammadrezaAmani/Kakuro (MIT, commit 30953fd32aaf).

Compares two deterministic Kakuro solvers across 8 diverse puzzles (3x3 to 8x8,
including upstream main.py's 5x5 board):
  - baseline_naive_bt: naive bounded row-major backtracking (digits 1..9 ascending,
      local duplicate + partial/final sum checks)
  - tas_csp_mrv_ac: CSP solver using upstream Node.find() combination tables +
      iterative run-intersection arc-consistency pruning + MRV (max-degree tie-break)
      + backtracking

Uses unmodified upstream kakuro.board.Board, kakuro.config.Config, and
kakuro.node.Node for board parsing and distinct-digit sum-combination generation.
Every returned solution is independently verified against every clue run.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
import time
from collections import deque
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ADAPTER_DIR = Path(__file__).resolve().parent
UPSTREAM_DIR = ADAPTER_DIR / "upstream"
sys.path.insert(0, str(UPSTREAM_DIR))

from kakuro.board import Board  # noqa: E402
from kakuro.config import Config  # noqa: E402
from kakuro.node import Node  # noqa: E402

GAME_ID = "ext_py_kakuro_amani"
UPSTREAM_REPO = "MohammadrezaAmani/Kakuro"
UPSTREAM_URL = "https://github.com/MohammadrezaAmani/Kakuro"
COMMIT_SHA = "30953fd32aaf41cb681072752f2e3d568c05313d"
LICENSE = "MIT"
METRIC_LABEL = "nodes_expanded (CSP assignments attempted; lower is better)"
NODE_BUDGET = 25000

PUZZLES: list[dict[str, str]] = [
    {
        "id": "k3_mini_2x2",
        "name": "3x3 Mini (2x2 playable, upstream Game.test clues)",
        "difficulty": "easy",
        "board": """
#     16|#  10|#
#|17  ?     ?
#|9   ?     ?
""",
    },
    {
        "id": "k4_cross_3x3",
        "name": "4x4 Cross (7 white cells)",
        "difficulty": "easy",
        "board": """
#     #     21|#  9|#
#     7|17  ?     ?
#|13  ?     ?     ?
#|7   ?     ?     #
""",
    },
    {
        "id": "k5_upstream_main",
        "name": "5x5 Upstream main.py (10 white cells)",
        "difficulty": "easy",
        "board": """
#     #     #     24|#  16|#
#     #     6|17  ?     ?
#     17|18 ?     ?     ?
#|17  ?     ?     ?     #
#|11  ?     ?     #     #
""",
    },
    {
        "id": "k5_diamond_sym",
        "name": "5x5 Symmetric Diamond (12 white cells)",
        "difficulty": "medium",
        "board": """
#     #     20|#  22|#  #
#     13|16 ?     ?     6|#
#|25  ?     ?     ?     ?
#|13  ?     ?     ?     ?
#     #|7   ?     ?     #
""",
    },
    {
        "id": "k6_classic_sym",
        "name": "6x6 Classic Symmetric (16 white cells)",
        "difficulty": "medium",
        "board": """
#     #     19|#  27|#  #     #
#     16|17 ?     ?     17|#  #
#|20  ?     ?     ?     ?     14|#
#|25  ?     ?     ?     ?     ?
#     #|22  ?     ?     ?     ?
#     #     #|9   ?     ?     #
""",
    },
    {
        "id": "k6_dense_hard",
        "name": "6x6 Dense Grid (20 white cells)",
        "difficulty": "hard",
        "board": """
#     23|#  16|#  23|#  24|#  #
#|20  ?     ?     ?     ?     23|#
#|30  ?     ?     ?     ?     ?
#|28  ?     ?     ?     ?     ?
#     #|17  ?     ?     ?     ?
#     #     #|14  ?     ?     ?
""",
    },
    {
        "id": "k7_ladder_hard",
        "name": "7x7 Diagonal Ladder (24 white cells)",
        "difficulty": "hard",
        "board": """
#     23|#  18|#  22|#  26|#  #     #
#|20  ?     ?     ?     ?     22|#  #
#|25  ?     ?     ?     ?     ?     13|#
#|30  ?     ?     ?     ?     ?     ?
#     #|24  ?     ?     ?     ?     ?
#     #     #|16  ?     ?     ?     ?
#     #     #     #|9   ?     ?     #
""",
    },
    {
        "id": "k8_grand_expert",
        "name": "8x8 Grand Diagonal (30 white cells)",
        "difficulty": "expert",
        "board": """
#     15|#  23|#  21|#  30|#  #     #     #
#|21  ?     ?     ?     ?     26|#  #     #
#|24  ?     ?     ?     ?     ?     21|#  #
#|26  ?     ?     ?     ?     ?     ?     24|#
#     #|33  ?     ?     ?     ?     ?     ?
#     #     #|27  ?     ?     ?     ?     ?
#     #     #     #|15  ?     ?     ?     ?
#     #     #     #     #|14  ?     ?     ?
""",
    },
]


@dataclass(frozen=True)
class RunConstraint:
    run_id: int
    direction: str  # "right" or "down"
    target: int
    cells: tuple[tuple[int, int], ...]


@dataclass
class ParsedPuzzle:
    puzzle_id: str
    name: str
    difficulty: str
    rows: int
    cols: int
    white_cells: list[tuple[int, int]]
    runs: list[RunConstraint]
    cell_to_runs: dict[tuple[int, int], list[int]]
    run_combos: dict[int, list[tuple[int, ...]]]


def sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def parse_puzzle(entry: dict[str, str]) -> ParsedPuzzle:
    """Parse board text using upstream Board + Config, and build combo tables via upstream Node.find."""
    up_board = Board(entry["board"])
    grid = up_board.board
    rows = len(grid)
    cols = len(grid[0]) if rows else 0

    def is_white(r: int, c: int) -> bool:
        n = grid[r][c]
        return n.down == Config.UNKNOWN and n.right == Config.UNKNOWN

    white_cells = [(r, c) for r in range(rows) for c in range(cols) if is_white(r, c)]
    runs: list[RunConstraint] = []
    cell_to_runs: dict[tuple[int, int], list[int]] = {cell: [] for cell in white_cells}
    run_combos: dict[int, list[tuple[int, ...]]] = {}
    helper_node = Node(0, 0, Config.EMPTY, 0, Config.EMPTY, 0)

    rid = 0
    for r in range(rows):
        for c in range(cols):
            n = grid[r][c]
            if isinstance(n.right, int):
                cells = []
                cc = c + 1
                while cc < cols and is_white(r, cc):
                    cells.append((r, cc))
                    cc += 1
                if cells:
                    rc = RunConstraint(rid, "right", int(n.right), tuple(cells))
                    runs.append(rc)
                    for cell in cells:
                        cell_to_runs[cell].append(rid)
                    run_combos[rid] = [tuple(p) for p in helper_node.find(rc.target, len(rc.cells))]
                    rid += 1
            if isinstance(n.down, int):
                cells = []
                rr = r + 1
                while rr < rows and is_white(rr, c):
                    cells.append((rr, c))
                    rr += 1
                if cells:
                    rc = RunConstraint(rid, "down", int(n.down), tuple(cells))
                    runs.append(rc)
                    for cell in cells:
                        cell_to_runs[cell].append(rid)
                    run_combos[rid] = [tuple(p) for p in helper_node.find(rc.target, len(rc.cells))]
                    rid += 1

    return ParsedPuzzle(
        puzzle_id=entry["id"],
        name=entry["name"],
        difficulty=entry["difficulty"],
        rows=rows,
        cols=cols,
        white_cells=white_cells,
        runs=runs,
        cell_to_runs=cell_to_runs,
        run_combos=run_combos,
    )


def verify_solution(pz: ParsedPuzzle, asgn: dict[tuple[int, int], int] | None) -> bool:
    if not asgn or len(asgn) != len(pz.white_cells):
        return False
    for cell in pz.white_cells:
        v = asgn.get(cell)
        if not isinstance(v, int) or not (1 <= v <= 9):
            return False
    for run in pz.runs:
        vals = [asgn[c] for c in run.cells]
        if len(set(vals)) != len(vals):
            return False
        if sum(vals) != run.target:
            return False
    return True


def board_matrix(pz: ParsedPuzzle, asgn: dict[tuple[int, int], int] | None) -> list[list[int | str]]:
    mat: list[list[int | str]] = [["#" for _ in range(pz.cols)] for _ in range(pz.rows)]
    for cell in pz.white_cells:
        r, c = cell
        mat[r][c] = int(asgn[cell]) if (asgn and cell in asgn) else 0
    return mat


def actions_from_solution(pz: ParsedPuzzle, asgn: dict[tuple[int, int], int] | None) -> list[dict[str, Any]]:
    if not asgn:
        return []
    actions: list[dict[str, Any]] = []
    for step, cell in enumerate(pz.white_cells, start=1):
        actions.append({"step": step, "cell": [cell[0], cell[1]], "val": int(asgn[cell])})
    return actions


def solve_baseline(pz: ParsedPuzzle, budget: int) -> dict[str, Any]:
    """Naive bounded row-major backtracking with local duplicate and sum checks."""
    cells = pz.white_cells
    n_cells = len(cells)
    asgn: dict[tuple[int, int], int] = {}
    nodes = 0
    backtracks = 0
    budget_hit = False

    def is_locally_valid(cell: tuple[int, int], val: int) -> bool:
        for rid in pz.cell_to_runs[cell]:
            run = pz.runs[rid]
            cur_sum = val
            filled = 1
            for other in run.cells:
                if other == cell:
                    continue
                if other in asgn:
                    ov = asgn[other]
                    if ov == val:
                        return False
                    cur_sum += ov
                    filled += 1
            if filled == len(run.cells):
                if cur_sum != run.target:
                    return False
            else:
                if cur_sum >= run.target:
                    return False
        return True

    def dfs(idx: int) -> bool:
        nonlocal nodes, backtracks, budget_hit
        if idx == n_cells:
            return True
        cell = cells[idx]
        for val in range(1, 10):
            if nodes >= budget:
                budget_hit = True
                return False
            nodes += 1
            if is_locally_valid(cell, val):
                asgn[cell] = val
                if dfs(idx + 1):
                    return True
                del asgn[cell]
                backtracks += 1
                if budget_hit:
                    return False
        return False

    t0 = time.perf_counter()
    ok = dfs(0)
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)

    final_asgn = dict(asgn) if ok else None
    solved = bool(ok and verify_solution(pz, final_asgn))
    status = "solved" if solved else ("budget_exceeded" if budget_hit else "unsolvable")

    return {
        "policy": "baseline",
        "agent_id": "baseline_naive_bt",
        "solved": solved,
        "status": status,
        "nodes_expanded": nodes,
        "backtracks": backtracks,
        "propagations": 0,
        "solution_verified": solved,
        "final_board": board_matrix(pz, final_asgn),
        "actions": actions_from_solution(pz, final_asgn),
        "elapsed_ms": elapsed_ms,
    }


def solve_tas(pz: ParsedPuzzle, budget: int) -> dict[str, Any]:
    """Deterministic CSP solver: upstream Node.find combinations + AC intersection pruning + MRV."""
    init_dom: dict[tuple[int, int], int] = {cell: 0b1111111110 for cell in pz.white_cells}  # bits 1..9
    init_runs: dict[int, list[tuple[int, ...]]] = {rid: list(pz.run_combos[rid]) for rid in pz.run_combos}

    # Precompute peer degree for MRV tie-breaking.
    deg: dict[tuple[int, int], int] = {}
    for cell in pz.white_cells:
        peers = set()
        for rid in pz.cell_to_runs[cell]:
            peers.update(pz.runs[rid].cells)
        peers.discard(cell)
        deg[cell] = len(peers)

    nodes = 0
    backtracks = 0
    propagations = 0
    budget_hit = False

    def propagate(dom: dict[tuple[int, int], int], active_runs: dict[int, list[tuple[int, ...]]]) -> bool:
        nonlocal propagations
        q = deque(range(len(pz.runs)))
        in_q = set(q)
        while q:
            rid = q.popleft()
            in_q.discard(rid)
            run = pz.runs[rid]
            combos = active_runs[rid]
            k = len(run.cells)
            pos_masks = [dom[c] for c in run.cells]

            # Filter combinations consistent with current cell domains.
            new_combos = []
            union_masks = [0] * k
            for tup in combos:
                valid = True
                for i in range(k):
                    if not (pos_masks[i] & (1 << tup[i])):
                        valid = False
                        break
                if valid:
                    new_combos.append(tup)
                    for i in range(k):
                        union_masks[i] |= 1 << tup[i]

            if not new_combos:
                return False
            active_runs[rid] = new_combos

            for i, cell in enumerate(run.cells):
                cur_m = dom[cell]
                new_m = cur_m & union_masks[i]
                if new_m == 0:
                    return False
                if new_m != cur_m:
                    propagations += (cur_m ^ new_m).bit_count()
                    dom[cell] = new_m
                    for nrid in pz.cell_to_runs[cell]:
                        if nrid != rid and nrid not in in_q:
                            q.append(nrid)
                            in_q.add(nrid)
        return True

    def search(
        dom: dict[tuple[int, int], int],
        active_runs: dict[int, list[tuple[int, ...]]],
    ) -> dict[tuple[int, int], int] | None:
        nonlocal nodes, backtracks, budget_hit
        if not propagate(dom, active_runs):
            return None

        # Check completion & select MRV cell (max-degree, then row-major tie-break).
        best_cell: tuple[int, int] | None = None
        best_key: tuple[int, int, int, int] | None = None
        for cell in pz.white_cells:
            bc = dom[cell].bit_count()
            if bc == 1:
                continue
            key = (bc, -deg[cell], cell[0], cell[1])
            if best_key is None or key < best_key:
                best_key = key
                best_cell = cell

        if best_cell is None:
            return {c: (dom[c].bit_length() - 1) for c in pz.white_cells}

        mask = dom[best_cell]
        for val in range(1, 10):
            if not (mask & (1 << val)):
                continue
            if nodes >= budget:
                budget_hit = True
                return None
            nodes += 1
            ndom = dict(dom)
            ndom[best_cell] = 1 << val
            nruns = {rid: list(cs) for rid, cs in active_runs.items()}
            sol = search(ndom, nruns)
            if sol is not None:
                return sol
            backtracks += 1
            if budget_hit:
                return None
        return None

    t0 = time.perf_counter()
    sol = search(init_dom, init_runs)
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)

    solved = bool(sol is not None and verify_solution(pz, sol))
    status = "solved" if solved else ("budget_exceeded" if budget_hit else "unsolvable")

    return {
        "policy": "tas",
        "agent_id": "tas_csp_mrv_ac",
        "solved": solved,
        "status": status,
        "nodes_expanded": nodes,
        "backtracks": backtracks,
        "propagations": propagations,
        "solution_verified": solved,
        "final_board": board_matrix(pz, sol),
        "actions": actions_from_solution(pz, sol),
        "elapsed_ms": elapsed_ms,
    }


def make_replay(pz: ParsedPuzzle, res: dict[str, Any], verified_at: str) -> dict[str, Any]:
    level_id = f"{pz.puzzle_id}_{res['policy']}"
    actions_sha = sha256_json(res["actions"])
    state_payload = {
        "puzzle_id": pz.puzzle_id,
        "rows": pz.rows,
        "cols": pz.cols,
        "white_cells": len(pz.white_cells),
        "runs": len(pz.runs),
        "solved": res["solved"],
        "status": res["status"],
        "nodes_expanded": res["nodes_expanded"],
        "backtracks": res["backtracks"],
        "propagations": res["propagations"],
        "final_board": res["final_board"],
    }
    state_sha = sha256_json(state_payload)
    det_sha = sha256_json(
        {
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "level_id": level_id,
            "agent_id": res["agent_id"],
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
        }
    )

    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": 0,
        "tick_rate_hz": 0,
        "actions": res["actions"],
        "final_score": res["nodes_expanded"],
        "frames_or_moves": res["nodes_expanded"],
        "metric_label": METRIC_LABEL,
        "higher_is_better": False,
        "determinism_hash": det_sha,
        "agent_id": res["agent_id"],
        "verified_at": verified_at,
        "verified_double_run": True,
        "solved": bool(res["solved"]),
        "is_cleared": bool(res["solved"]),
        "notes": (
            f"{pz.name} | policy={res['policy']} | status={res['status']} | "
            f"nodes={res['nodes_expanded']} | backtracks={res['backtracks']} | "
            f"propagations={res['propagations']} | cells={len(pz.white_cells)} | "
            f"runs={len(pz.runs)} | parsed via upstream Board/Config/Node.find."
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "license": LICENSE,
            "instance_id": pz.puzzle_id,
            "instance_name": pz.name,
            "difficulty_tier": pz.difficulty,
            "rows": pz.rows,
            "cols": pz.cols,
            "white_cells": len(pz.white_cells),
            "runs": len(pz.runs),
            "policy": res["policy"],
            "solved": bool(res["solved"]),
            "is_cleared": bool(res["solved"]),
            "status": res["status"],
            "node_budget": NODE_BUDGET,
            "nodes_expanded": res["nodes_expanded"],
            "backtracks": res["backtracks"],
            "propagations": res["propagations"],
            "solution_verified": bool(res["solution_verified"]),
            "final_board": res["final_board"],
            "elapsed_ms": res["elapsed_ms"],
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Run ext_py_kakuro_amani benchmark with double-run verification.")
    parser.add_argument("--out-runs", type=Path, required=True, help="Output directory for replay JSON files.")
    parser.add_argument("--out-summary", type=Path, required=True, help="Output path for summary.json.")
    parser.add_argument("--budget", type=int, default=NODE_BUDGET, help="Node expansion budget per solver run.")
    args = parser.parse_args()

    args.out_runs.mkdir(parents=True, exist_ok=True)
    args.out_summary.parent.mkdir(parents=True, exist_ok=True)

    verified_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    summary_runs: list[dict[str, Any]] = []
    all_match = True
    baseline_solved = 0
    tas_solved = 0

    for entry in PUZZLES:
        pz = parse_puzzle(entry)
        for solver_fn in (solve_baseline, solve_tas):
            r1 = solver_fn(pz, args.budget)
            r2 = solver_fn(pz, args.budget)
            rep1 = make_replay(pz, r1, verified_at)
            rep2 = make_replay(pz, r2, verified_at)

            match = (
                rep1["determinism_hash"] == rep2["determinism_hash"]
                and rep1["extra"]["actions_sha256"] == rep2["extra"]["actions_sha256"]
                and rep1["extra"]["state_sha256"] == rep2["extra"]["state_sha256"]
            )
            if not match:
                all_match = False
                raise RuntimeError(f"Double-run hash mismatch for {rep1['level_id']}")

            if r1["policy"] == "baseline" and r1["solved"]:
                baseline_solved += 1
            if r1["policy"] == "tas" and r1["solved"]:
                tas_solved += 1

            fname = f"{GAME_ID}_{pz.puzzle_id}_{r1['policy']}.json"
            (args.out_runs / fname).write_text(json.dumps(rep1, indent=2) + "\n", encoding="utf-8")

            summary_runs.append(
                {
                    "file": fname,
                    "level_id": rep1["level_id"],
                    "instance_id": pz.puzzle_id,
                    "rows": pz.rows,
                    "cols": pz.cols,
                    "white_cells": len(pz.white_cells),
                    "runs": len(pz.runs),
                    "difficulty": pz.difficulty,
                    "policy": r1["policy"],
                    "agent_id": r1["agent_id"],
                    "solved": bool(r1["solved"]),
                    "status": r1["status"],
                    "nodes_expanded": r1["nodes_expanded"],
                    "backtracks": r1["backtracks"],
                    "propagations": r1["propagations"],
                    "elapsed_ms": r1["elapsed_ms"],
                    "verified_double_run": match,
                    "determinism_hash": rep1["determinism_hash"],
                    "actions_sha256": rep1["extra"]["actions_sha256"],
                    "state_sha256": rep1["extra"]["state_sha256"],
                }
            )
            print(
                f"{fname}: solved={r1['solved']} status={r1['status']} "
                f"nodes={r1['nodes_expanded']} bt={r1['backtracks']} prop={r1['propagations']} "
                f"ms={r1['elapsed_ms']} match={match}"
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE,
        "metric_label": METRIC_LABEL,
        "higher_is_better": False,
        "node_budget": args.budget,
        "total_runs": len(summary_runs),
        "baseline_solved": baseline_solved,
        "tas_solved": tas_solved,
        "double_run_all_match": all_match,
        "verified_at": verified_at,
        "runs": summary_runs,
    }
    args.out_summary.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"DONE: total={len(summary_runs)} baseline_solved={baseline_solved}/8 tas_solved={tas_solved}/8 all_match={all_match}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
