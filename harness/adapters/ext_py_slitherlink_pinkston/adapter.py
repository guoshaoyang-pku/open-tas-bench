#!/usr/bin/env python3
"""open-tas-bench adapter for pinkston3/slitherlink (GPL-3.0, commit 18395840a60d).

Wraps upstream `upstream/slsolve.py` directly (unmodified) with a thin import
shim (suppressing module-level CLI output) and deterministic RNG seeding.

Benchmarks 8 diverse upstream Slitherlink puzzles (5x5 to 15x15) across two
deterministic policies:
  1. `baseline_local_rules`: Bounded basic local rule propagation only
     (`fill_in_xes`, `fill_in_links`, `update_dot_state`, max 3 iterations,
     no advanced pattern rules, no guessing/search).
  2. `tas_slsolve_search`: Full upstream deduction (`iter_solve()`) plus
     deterministic seeded upstream `solve_puzzle()` search loop (capped at
     `TAS_MAX_ATTEMPTS = 200` expanded nodes for clean termination).

Every resulting board is checked with an independent strict Slitherlink loop
verifier (exact clue counts, dot degrees in {0, 2}, non-empty links, single
connected closed loop via BFS).
"""
from __future__ import annotations

import argparse
import contextlib
import copy
import datetime as dt
import hashlib
import importlib.util
import io
import json
import os
import platform
import random
import sys
import time
from collections import deque
from pathlib import Path
from typing import Any

ADAPTER_ID = "ext_py_slitherlink_pinkston"
UPSTREAM_REPO = "pinkston3/slitherlink"
UPSTREAM_URL = "https://github.com/pinkston3/slitherlink"
UPSTREAM_COMMIT = "18395840a60da984cac13d70ad21af1989e5951a"
UPSTREAM_LICENSE = "GPL-3.0"
RNG_SEED = 703
BASELINE_MAX_ITERS = 3
TAS_MAX_ATTEMPTS = 200
METRIC_LABEL = (
    "slitherlink_score (solved_bonus=+100000, +100*satisfied_clues, "
    "+10*links_placed, -min(attempts,99999))"
)

HERE = Path(__file__).resolve().parent
UPSTREAM_DIR = HERE / "upstream"
PUZZLES_DIR = UPSTREAM_DIR / "puzzles"

PUZZLE_SUITE: list[dict[str, str]] = [
    {"id": "5x5_hard_1", "file": "5x5_hard_1.txt", "tier": "hard", "desc": "5x5 hard upstream puzzle"},
    {"id": "7x7_hard_1", "file": "7x7_hard_1.txt", "tier": "hard", "desc": "7x7 hard upstream puzzle #1"},
    {"id": "7x7_hard_3", "file": "7x7_hard_3.txt", "tier": "hard", "desc": "7x7 hard upstream puzzle #3"},
    {"id": "7x7_hard_5", "file": "7x7_hard_5.txt", "tier": "hard", "desc": "7x7 hard upstream puzzle #5"},
    {"id": "8x8_1", "file": "8x8_1.txt", "tier": "normal", "desc": "8x8 upstream puzzle #1"},
    {"id": "10x10_hard_1", "file": "10x10_hard_1.txt", "tier": "hard", "desc": "10x10 hard upstream puzzle #1"},
    {"id": "10x10_hard_2", "file": "10x10_hard_2.txt", "tier": "hard", "desc": "10x10 hard upstream puzzle #2"},
    {"id": "15x15_hard_1", "file": "15x15_hard_1.txt", "tier": "hard", "desc": "15x15 hard upstream puzzle #1"},
]


def _load_upstream_slsolve():
    """Import upstream/slsolve.py cleanly without triggering its CLI branch."""
    module_path = UPSTREAM_DIR / "slsolve.py"
    spec = importlib.util.spec_from_file_location("upstream_slsolve", str(module_path))
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Failed to load spec for {module_path}")
    mod = importlib.util.module_from_spec(spec)
    old_argv = sys.argv
    try:
        sys.argv = [str(module_path)]
        with contextlib.redirect_stdout(io.StringIO()):
            spec.loader.exec_module(mod)
    finally:
        sys.argv = old_argv
    return mod


slsolve = _load_upstream_slsolve()


def _canonical_json(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=True)


def _sha256_prefixed(obj: Any) -> str:
    return "sha256:" + hashlib.sha256(_canonical_json(obj).encode("utf-8")).hexdigest()


def _load_puzzle_file(filename: str) -> Any:
    path = PUZZLES_DIR / filename
    with open(path, "r", encoding="ascii") as f:
        lines = f.read().splitlines()
    rows, cols = map(int, lines[0].split())
    cell_values = []
    for r in range(rows):
        row = lines[1 + r] if (1 + r) < len(lines) else ""
        if len(row) < cols:
            row = row + " " * (cols - len(row))
        elif len(row) > cols:
            row = row[:cols]
        cell_values.append(row)
    return slsolve.Puzzle(rows, cols, cell_values)


def _extract_edges(puzzle: Any) -> tuple[list[dict[str, Any]], int, int]:
    """Return canonical list of placed edges ('-', '|', 'x'), link count, x count."""
    actions: list[dict[str, Any]] = []
    links = 0
    xes = 0
    idx = 0
    # Horizontal edges: odd dot row, even cell col
    # Vertical edges: even cell row, odd dot col
    for r in range(1, 2 * puzzle.rows + 2):
        if r % 2 == 1:
            cols = range(2, 2 * puzzle.cols + 1, 2)
        else:
            cols = range(1, 2 * puzzle.cols + 2, 2)
        for c in cols:
            val = puzzle.get_board(r, c)
            if val in ("-", "|", "x"):
                actions.append({"i": idx, "r": r, "c": c, "val": val})
                idx += 1
                if val in ("-", "|"):
                    links += 1
                else:
                    xes += 1
    return actions, links, xes


def verify_slitherlink(puzzle: Any) -> dict[str, Any]:
    """Independent strict Slitherlink legality verifier."""
    total_clues = 0
    satisfied_clues = 0
    clue_mismatch = 0

    for r in range(2, 2 * puzzle.rows + 1, 2):
        for c in range(2, 2 * puzzle.cols + 1, 2):
            val = puzzle.get_board(r, c)
            if val != " ":
                total_clues += 1
                req = int(val)
                act = puzzle.count_adjacent_links(r, c)
                if act == req:
                    satisfied_clues += 1
                else:
                    clue_mismatch += 1

    adj: dict[tuple[int, int], list[tuple[int, int]]] = {}
    bad_degree_dots = 0
    link_edges = 0

    for r in range(1, 2 * puzzle.rows + 2, 2):
        for c in range(1, 2 * puzzle.cols + 2, 2):
            nbrs: list[tuple[int, int]] = []
            if c - 2 >= 1 and puzzle.get_board(r, c - 1) == "-":
                nbrs.append((r, c - 2))
            if c + 2 <= 2 * puzzle.cols + 1 and puzzle.get_board(r, c + 1) == "-":
                nbrs.append((r, c + 2))
            if r - 2 >= 1 and puzzle.get_board(r - 1, c) == "|":
                nbrs.append((r - 2, c))
            if r + 2 <= 2 * puzzle.rows + 1 and puzzle.get_board(r + 1, c) == "|":
                nbrs.append((r + 2, c))
            deg = len(nbrs)
            if deg > 0:
                adj[(r, c)] = nbrs
                link_edges += deg
            if deg not in (0, 2):
                bad_degree_dots += 1

    link_edges //= 2

    # Count connected components over active dots
    visited: set[tuple[int, int]] = set()
    components = 0
    for start in sorted(adj.keys()):
        if start in visited:
            continue
        components += 1
        q = deque([start])
        visited.add(start)
        while q:
            node = q.popleft()
            for nb in adj[node]:
                if nb not in visited:
                    visited.add(nb)
                    q.append(nb)

    strict_solved = (
        clue_mismatch == 0
        and bad_degree_dots == 0
        and link_edges > 0
        and components == 1
    )

    return {
        "strict_solved": strict_solved,
        "total_clues": total_clues,
        "satisfied_clues": satisfied_clues,
        "clue_mismatch": clue_mismatch,
        "bad_degree_dots": bad_degree_dots,
        "link_edges": link_edges,
        "loop_components": components,
    }


def _board_lines(puzzle: Any) -> list[str]:
    lines: list[str] = []
    for r in range(1, 2 * puzzle.rows + 2):
        start = r * puzzle.board_width + 1
        end = start + (2 * puzzle.cols + 1)
        lines.append(puzzle.board[start:end].decode("ascii"))
    return lines


def run_baseline_local_rules(filename: str) -> dict[str, Any]:
    """Bounded basic local rule propagation only (no advanced rules or search)."""
    p = _load_puzzle_file(filename)
    t0 = time.perf_counter()
    iters = 0
    contradiction = False

    with contextlib.redirect_stdout(io.StringIO()):
        for it in range(1, BASELINE_MAX_ITERS + 1):
            iters = it
            made_change = False
            for op in (p.fill_in_xes, p.fill_in_links, p.update_dot_state):
                p.set_changed(False)
                try:
                    op()
                except slsolve.MoveError:
                    contradiction = True
                    break
                if p.is_changed():
                    made_change = True
            if contradiction:
                break
            if not p.can_solve():
                contradiction = True
                break
            if not made_change:
                break

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    check = verify_slitherlink(p)
    actions, links, xes = _extract_edges(p)
    solved = bool(check["strict_solved"] and not contradiction)
    reason = (
        "solved"
        if solved
        else ("contradiction" if contradiction else f"local_rules_capped_{iters}_iters")
    )
    return {
        "puzzle": p,
        "solved": solved,
        "attempts": iters,
        "termination_reason": reason,
        "check": check,
        "actions": actions,
        "links": links,
        "xes": xes,
        "elapsed_ms": elapsed_ms,
        "method": "bounded_local_rules_3_iters",
    }


def run_tas_slsolve_search(filename: str, seed: int = RNG_SEED) -> dict[str, Any]:
    """Full upstream deduction + deterministic seeded upstream search loop."""
    random.seed(seed)
    p0 = _load_puzzle_file(filename)
    t0 = time.perf_counter()

    attempts_expanded = 0
    best_puzzle = p0
    best_key = (-1, -1, -1)
    solved_puzzle = None
    termination_reason = "search_exhausted"
    board_set: set[str] = set()
    queue: list[tuple[Any, int, Any]] = [(p0, 1, None)]

    with contextlib.redirect_stdout(io.StringIO()):
        if not p0.can_solve():
            termination_reason = "initial_unsolvable"
            queue = []

        while queue and attempts_expanded < TAS_MAX_ATTEMPTS:
            attempts_expanded += 1
            idx = random.randint(0, len(queue) - 1)
            p, depth, _move = queue.pop(idx)

            try:
                p.iter_solve()
            except slsolve.MoveError:
                continue

            if not p.can_solve():
                continue

            check = verify_slitherlink(p)
            if check["strict_solved"]:
                solved_puzzle = p
                termination_reason = "solved"
                break

            _, links_now, xes_now = _extract_edges(p)
            key = (check["satisfied_clues"], links_now, xes_now)
            if key > best_key:
                best_key = key
                best_puzzle = p

            moves = p.enumerate_moves()
            move_infos = []
            for mv in moves:
                p_copy = copy.deepcopy(p)
                p_copy.clear_changed_count()
                try:
                    p_copy.apply_move(mv)
                except slsolve.MoveError:
                    continue
                bstr = p_copy.get_board_as_string()
                if bstr in board_set:
                    continue
                board_set.add(bstr)
                move_infos.append((p_copy, depth + 1, mv))

            if len(move_infos) > 10:
                random.shuffle(move_infos)
                move_infos = move_infos[:10]

            queue.extend(move_infos)

        if solved_puzzle is None and attempts_expanded >= TAS_MAX_ATTEMPTS and queue:
            termination_reason = "attempt_budget_exhausted"

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    final_p = solved_puzzle if solved_puzzle is not None else best_puzzle
    check = verify_slitherlink(final_p)
    actions, links, xes = _extract_edges(final_p)
    solved = bool(check["strict_solved"])
    return {
        "puzzle": final_p,
        "solved": solved,
        "attempts": attempts_expanded,
        "termination_reason": termination_reason,
        "check": check,
        "actions": actions,
        "links": links,
        "xes": xes,
        "elapsed_ms": elapsed_ms,
        "method": "upstream_slsolve_iter_plus_seeded_search",
    }


def _compute_score(solved: bool, satisfied_clues: int, links: int, attempts: int) -> int:
    return (100000 if solved else 0) + 100 * satisfied_clues + 10 * links - min(attempts, 99999)


def _run_once(puzzle_spec: dict[str, str], policy: str) -> dict[str, Any]:
    if policy == "baseline":
        res = run_baseline_local_rules(puzzle_spec["file"])
        agent_id = "baseline_local_rules"
    elif policy == "solver":
        res = run_tas_slsolve_search(puzzle_spec["file"], seed=RNG_SEED)
        agent_id = "tas_slsolve_search"
    else:
        raise ValueError(f"Unknown policy: {policy}")

    check = res["check"]
    solved = bool(res["solved"])
    final_score = _compute_score(solved, check["satisfied_clues"], res["links"], res["attempts"])
    board_lines = _board_lines(res["puzzle"])

    state_payload = {
        "board_lines": board_lines,
        "solved": solved,
        "total_clues": check["total_clues"],
        "satisfied_clues": check["satisfied_clues"],
        "clue_mismatch": check["clue_mismatch"],
        "bad_degree_dots": check["bad_degree_dots"],
        "link_edges": check["link_edges"],
        "loop_components": check["loop_components"],
        "xes_placed": res["xes"],
    }
    actions_sha = _sha256_prefixed(res["actions"])
    state_sha = _sha256_prefixed(state_payload)
    det_sha = _sha256_prefixed(
        {
            "game_id": ADAPTER_ID,
            "commit_sha": UPSTREAM_COMMIT,
            "puzzle_id": puzzle_spec["id"],
            "policy": policy,
            "agent_id": agent_id,
            "rng_seed": RNG_SEED,
            "final_score": final_score,
            "solved": solved,
            "frames_or_moves": len(res["actions"]),
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
        }
    )

    return {
        "agent_id": agent_id,
        "final_score": final_score,
        "solved": solved,
        "frames_or_moves": len(res["actions"]),
        "actions": res["actions"],
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "determinism_hash": det_sha,
        "board_lines": board_lines,
        "check": check,
        "links": res["links"],
        "xes": res["xes"],
        "attempts": res["attempts"],
        "termination_reason": res["termination_reason"],
        "elapsed_ms": res["elapsed_ms"],
        "method": res["method"],
        "rows": res["puzzle"].rows,
        "cols": res["puzzle"].cols,
    }


def run_benchmark(runs_dir: Path, out_summary: Path) -> dict[str, Any]:
    runs_dir.mkdir(parents=True, exist_ok=True)
    host = platform.node()
    now_iso = dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z")
    table_rows: list[dict[str, Any]] = []
    files_written: list[str] = []

    for pspec in PUZZLE_SUITE:
        for policy in ("baseline", "solver"):
            r1 = _run_once(pspec, policy)
            r2 = _run_once(pspec, policy)

            det_match = r1["determinism_hash"] == r2["determinism_hash"]
            act_match = r1["actions_sha256"] == r2["actions_sha256"]
            st_match = r1["state_sha256"] == r2["state_sha256"]
            verified = det_match and act_match and st_match

            level_id = f"{pspec['id']}_{policy}"
            fname = f"{ADAPTER_ID}_{pspec['id']}_{policy}.json"
            out_path = runs_dir / fname

            record = {
                "schema_version": "1.0",
                "game_id": ADAPTER_ID,
                "commit_sha": UPSTREAM_COMMIT,
                "level_id": level_id,
                "rng_seed": RNG_SEED,
                "tick_rate_hz": 0,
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
                    f"{pspec['id']} ({r1['rows']}x{r1['cols']}, "
                    f"{r1['check']['total_clues']} clues, {pspec['tier']}) {policy}. "
                    f"Double-run verified on {host}."
                ),
                "actions": r1["actions"],
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_url": UPSTREAM_URL,
                    "upstream_commit": UPSTREAM_COMMIT,
                    "license": UPSTREAM_LICENSE,
                    "puzzle_id": pspec["id"],
                    "puzzle_file": pspec["file"],
                    "puzzle_source": "upstream",
                    "difficulty_tier": pspec["tier"],
                    "description": pspec["desc"],
                    "rows": r1["rows"],
                    "cols": r1["cols"],
                    "policy": policy,
                    "method": r1["method"],
                    "total_clues": r1["check"]["total_clues"],
                    "satisfied_clues": r1["check"]["satisfied_clues"],
                    "clue_mismatch": r1["check"]["clue_mismatch"],
                    "bad_degree_dots": r1["check"]["bad_degree_dots"],
                    "link_edges": r1["links"],
                    "loop_components": r1["check"]["loop_components"],
                    "xes_placed": r1["xes"],
                    "solved": r1["solved"],
                    "search_attempts": r1["attempts"],
                    "termination_reason": r1["termination_reason"],
                    "actions_sha256": r1["actions_sha256"],
                    "state_sha256": r1["state_sha256"],
                    "determinism_hash_match": det_match,
                    "actions_sha256_match": act_match,
                    "state_sha256_match": st_match,
                    "final_board": r1["board_lines"],
                    "host": host,
                    "elapsed_ms": round(r1["elapsed_ms"], 3),
                    "run1_elapsed_ms": round(r1["elapsed_ms"], 3),
                    "run2_elapsed_ms": round(r2["elapsed_ms"], 3),
                    "double_run_elapsed_ms": round(r1["elapsed_ms"] + r2["elapsed_ms"], 3),
                },
            }

            with open(out_path, "w", encoding="utf-8") as f:
                json.dump(record, f, indent=2)
                f.write("\n")

            files_written.append(fname)
            table_rows.append(
                {
                    "puzzle_id": pspec["id"],
                    "policy": policy,
                    "agent_id": r1["agent_id"],
                    "rows": r1["rows"],
                    "cols": r1["cols"],
                    "solved": r1["solved"],
                    "score": r1["final_score"],
                    "clues": f"{r1['check']['satisfied_clues']}/{r1['check']['total_clues']}",
                    "links": r1["links"],
                    "xes": r1["xes"],
                    "moves": r1["frames_or_moves"],
                    "attempts": r1["attempts"],
                    "reason": r1["termination_reason"],
                    "det_match": verified,
                    "elapsed_ms": round(r1["elapsed_ms"], 3),
                    "determinism_hash": r1["determinism_hash"],
                    "actions_sha256": r1["actions_sha256"],
                    "state_sha256": r1["state_sha256"],
                    "filename": fname,
                }
            )

    summary = {
        "adapter_id": ADAPTER_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "upstream_commit": UPSTREAM_COMMIT,
        "license": UPSTREAM_LICENSE,
        "rng_seed": RNG_SEED,
        "host": host,
        "generated_at": now_iso,
        "total_runs": len(table_rows),
        "baseline_solved": sum(1 for r in table_rows if r["policy"] == "baseline" and r["solved"]),
        "solver_solved": sum(1 for r in table_rows if r["policy"] == "solver" and r["solved"]),
        "double_run_matches": sum(1 for r in table_rows if r["det_match"]),
        "rows": table_rows,
        "files_written": files_written,
    }
    with open(out_summary, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)
        f.write("\n")
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description=f"Run {ADAPTER_ID} benchmark.")
    parser.add_argument(
        "--runs-dir",
        type=Path,
        default=HERE.parents[2] / "submissions" / "runs",
        help="Directory to write replay JSONs.",
    )
    parser.add_argument(
        "--summary",
        type=Path,
        default=HERE / "summary.json",
        help="Path to write summary JSON.",
    )
    args = parser.parse_args()
    summary = run_benchmark(args.runs_dir, args.summary)
    print(
        f"DONE {ADAPTER_ID}: {summary['total_runs']} runs, "
        f"baseline_solved={summary['baseline_solved']}/8, "
        f"solver_solved={summary['solver_solved']}/8, "
        f"double_run_matches={summary['double_run_matches']}/{summary['total_runs']}"
    )


if __name__ == "__main__":
    main()
