#!/usr/bin/env python3
"""open-tas-bench adapter for cash/minesweeper (Batch 63 PASS_WITH_SHIM).

Uses upstream minesweeper/minesweeper.py directly (zero pygame dependency).
Compares two deterministic policies across 8 diverse seeded boards:
  - baseline: single-cell safe/mine inference + lexicographic guess
  - tas:      fixed-point single-cell + pairwise subset reduction +
              connected-component exact CSP solver with minimum-risk fallback
"""

from __future__ import annotations

import argparse
import hashlib
import itertools
import json
import os
import random
import socket
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple

ADAPTER_DIR = Path(__file__).resolve().parent
UPSTREAM_DIR = ADAPTER_DIR / "upstream"
if str(UPSTREAM_DIR) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_DIR))

from minesweeper import Game, GameConfig, GameStatus  # type: ignore  # noqa: E402

GAME_ID = "ext_py_minesweeper_cash"
UPSTREAM_REPO = "cash/minesweeper"
UPSTREAM_COMMIT = "804d49abecf5f9797b65344578fa9087fcaecc76"
LICENSE = "MIT"
METRIC_LABEL = "safe_cells_revealed (clear_bonus=+1000, +1_per_safe_cell)"
CSP_MAX_COMPONENT_VARS = 20

BOARDS: List[Dict[str, object]] = [
    {"id": "tiny_6x6_m5_s101", "tier": "easy", "width": 6, "height": 6, "num_mines": 5, "seed": 101},
    {"id": "small_7x7_m8_s202", "tier": "easy", "width": 7, "height": 7, "num_mines": 8, "seed": 202},
    {"id": "classic_8x8_m10_s303", "tier": "classic_8x8", "width": 8, "height": 8, "num_mines": 10, "seed": 303},
    {"id": "dense_8x8_m14_s404", "tier": "medium_dense", "width": 8, "height": 8, "num_mines": 14, "seed": 404},
    {"id": "beginner_9x9_m10_s508", "tier": "beginner_9x9", "width": 9, "height": 9, "num_mines": 10, "seed": 508},
    {"id": "medium_10x10_m18_s606", "tier": "medium", "width": 10, "height": 10, "num_mines": 18, "seed": 606},
    {"id": "rect_12x8_m16_s707", "tier": "rectangular", "width": 12, "height": 8, "num_mines": 16, "seed": 707},
    {"id": "hard_12x12_m26_s808", "tier": "hard", "width": 12, "height": 12, "num_mines": 26, "seed": 808},
]

Coord = Tuple[int, int]


def canonical_json(obj: object) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=True)


def sha256_prefixed(data: object) -> str:
    raw = canonical_json(data).encode("utf-8") if not isinstance(data, bytes) else data
    return "sha256:" + hashlib.sha256(raw).hexdigest()


def neighbors(x: int, y: int, width: int, height: int) -> List[Coord]:
    res: List[Coord] = []
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            if dx == 0 and dy == 0:
                continue
            nx, ny = x + dx, y + dy
            if 0 <= nx < width and 0 <= ny < height:
                res.append((nx, ny))
    return res


def board_to_ascii(game: Game) -> List[str]:
    rows: List[str] = []
    for y in range(game.height):
        line: List[str] = []
        for x in range(game.width):
            if not game.exposed[x][y]:
                line.append("#")
            elif game.mines[x][y]:
                line.append("*")
            else:
                line.append(str(game.counts[x][y]))
        rows.append("".join(line))
    return rows


def count_exposed_safe(game: Game) -> int:
    total = 0
    for x in range(game.width):
        for y in range(game.height):
            if game.exposed[x][y] and not game.mines[x][y]:
                total += 1
    return total


def pick_baseline_move(
    game: Game, flags: Set[Coord], move_idx: int
) -> Tuple[Coord, str]:
    """Single-cell safe/mine inference + lexicographic fallback guess."""
    w, h = game.width, game.height
    if move_idx == 0:
        return (w // 2, h // 2), "opening"

    safe: Set[Coord] = set()
    changed = True
    while changed:
        changed = False
        for x in range(w):
            for y in range(h):
                if not game.exposed[x][y]:
                    continue
                c = game.counts[x][y]
                if c == 0:
                    continue
                nbrs = neighbors(x, y, w, h)
                unrev = [n for n in nbrs if not game.exposed[n[0]][n[1]] and n not in flags]
                if not unrev:
                    continue
                f_cnt = sum(1 for n in nbrs if n in flags)
                if c - f_cnt == len(unrev):
                    for n in unrev:
                        if n not in flags:
                            flags.add(n)
                            changed = True
                elif c == f_cnt:
                    for n in unrev:
                        safe.add(n)

    if safe:
        return min(safe), "single_cell_safe"

    candidates = [
        (x, y)
        for x in range(w)
        for y in range(h)
        if not game.exposed[x][y] and (x, y) not in flags
    ]
    if not candidates:
        # Fallback if flags ever over-constrained (impossible under sound rules)
        candidates = [(x, y) for x in range(w) for y in range(h) if not game.exposed[x][y]]
    return min(candidates), "guess_lex"


def _build_constraints(game: Game, flags: Set[Coord]) -> List[Tuple[frozenset, int]]:
    w, h = game.width, game.height
    cons_map: Dict[frozenset, int] = {}
    for x in range(w):
        for y in range(h):
            if not game.exposed[x][y]:
                continue
            c = game.counts[x][y]
            nbrs = neighbors(x, y, w, h)
            unrev = frozenset(n for n in nbrs if not game.exposed[n[0]][n[1]] and n not in flags)
            if not unrev:
                continue
            rem = c - sum(1 for n in nbrs if n in flags)
            cons_map[unrev] = rem
    return [(cells, rem) for cells, rem in cons_map.items()]


def _solve_component_csp(
    comp_vars: List[Coord],
    comp_cons: List[Tuple[frozenset, int]],
    max_total_mines: int,
) -> Optional[Tuple[int, Dict[Coord, int]]]:
    """Enumerate all valid mine assignments for a connected frontier component."""
    var_index = {v: i for i, v in enumerate(comp_vars)}
    n = len(comp_vars)
    if n > CSP_MAX_COMPONENT_VARS:
        return None

    idx_cons: List[Tuple[Tuple[int, ...], int]] = []
    var_to_cons: List[List[int]] = [[] for _ in range(n)]
    for ci, (cells, rem) in enumerate(comp_cons):
        idxs = tuple(sorted(var_index[c] for c in cells))
        idx_cons.append((idxs, rem))
        for vi in idxs:
            var_to_cons[vi].append(ci)

    # Order variables by highest constraint degree for faster pruning
    order = sorted(range(n), key=lambda i: (-len(var_to_cons[i]), comp_vars[i]))
    assigned = [-1] * n
    cons_ones = [0] * len(idx_cons)
    cons_unassigned = [len(idxs) for idxs, _ in idx_cons]
    sol_count = 0
    mine_hits = [0] * n

    def backtrack(pos: int, mines_used: int) -> None:
        nonlocal sol_count
        if mines_used > max_total_mines:
            return
        if pos == n:
            sol_count += 1
            for i in range(n):
                if assigned[i] == 1:
                    mine_hits[i] += 1
            return

        vi = order[pos]
        for val in (0, 1):
            if mines_used + val > max_total_mines:
                continue
            ok = True
            for ci in var_to_cons[vi]:
                _, target = idx_cons[ci]
                new_ones = cons_ones[ci] + val
                new_un = cons_unassigned[ci] - 1
                if new_ones > target or new_ones + new_un < target:
                    ok = False
                    break
            if not ok:
                continue

            assigned[vi] = val
            for ci in var_to_cons[vi]:
                cons_ones[ci] += val
                cons_unassigned[ci] -= 1

            backtrack(pos + 1, mines_used + val)

            assigned[vi] = -1
            for ci in var_to_cons[vi]:
                cons_ones[ci] -= val
                cons_unassigned[ci] += 1

    backtrack(0, 0)
    if sol_count == 0:
        return None
    return sol_count, {comp_vars[i]: mine_hits[i] for i in range(n)}


def pick_tas_move(
    game: Game, flags: Set[Coord], move_idx: int
) -> Tuple[Coord, str]:
    """Fixed-point single-cell + pairwise subset reduction + connected-component CSP."""
    w, h = game.width, game.height
    if move_idx == 0:
        return (w // 2, h // 2), "opening"

    safe: Set[Coord] = set()
    used_subset = False

    # Step 1: fixed-point single-cell and coupled pairwise subset deduction
    changed = True
    while changed:
        changed = False
        cons = _build_constraints(game, flags)

        # Single-cell rules
        for cells, rem in cons:
            if rem == 0:
                for c in cells:
                    if c not in safe:
                        safe.add(c)
            elif rem == len(cells):
                for c in cells:
                    if c not in flags:
                        flags.add(c)
                        changed = True

        if changed:
            continue

        # Pairwise subset rules: if A subset B, then (B - A) has (remB - remA) mines
        cons_sorted = sorted(cons, key=lambda kv: (len(kv[0]), sorted(kv[0])))
        for i in range(len(cons_sorted)):
            a_cells, a_rem = cons_sorted[i]
            for j in range(i + 1, len(cons_sorted)):
                b_cells, b_rem = cons_sorted[j]
                if len(a_cells) >= len(b_cells):
                    continue
                if a_cells.issubset(b_cells):
                    diff = b_cells - a_cells
                    d_rem = b_rem - a_rem
                    if d_rem == 0:
                        for c in diff:
                            if c not in safe:
                                safe.add(c)
                                used_subset = True
                    elif d_rem == len(diff):
                        for c in diff:
                            if c not in flags:
                                flags.add(c)
                                used_subset = True
                                changed = True

    if safe:
        return min(safe), ("subset_safe" if used_subset else "single_cell_safe")

    # Step 2: connected-component exact CSP inference & exact marginal probabilities
    cons = _build_constraints(game, flags)
    unrev_all = [
        (x, y)
        for x in range(w)
        for y in range(h)
        if not game.exposed[x][y] and (x, y) not in flags
    ]
    rem_mines_total = max(0, game.num_mines - len(flags))

    frontier_vars: Set[Coord] = set()
    adj_cons: Dict[Coord, List[int]] = {}
    for ci, (cells, _) in enumerate(cons):
        for c in cells:
            frontier_vars.add(c)
            adj_cons.setdefault(c, []).append(ci)

    visited_vars: Set[Coord] = set()
    prob_map: Dict[Coord, float] = {}
    csp_safe: Set[Coord] = set()
    csp_mine_found = False

    for v in sorted(frontier_vars):
        if v in visited_vars:
            continue
        # BFS to collect connected component of variables and constraints
        comp_vars_set: Set[Coord] = set()
        comp_cons_idx: Set[int] = set()
        stack = [v]
        while stack:
            cur = stack.pop()
            if cur in comp_vars_set:
                continue
            comp_vars_set.add(cur)
            for ci in adj_cons.get(cur, ()):
                if ci not in comp_cons_idx:
                    comp_cons_idx.add(ci)
                    for nc in cons[ci][0]:
                        if nc not in comp_vars_set:
                            stack.append(nc)

        visited_vars.update(comp_vars_set)
        comp_vars = sorted(comp_vars_set)
        comp_cons = [cons[ci] for ci in sorted(comp_cons_idx)]
        csp_res = _solve_component_csp(comp_vars, comp_cons, rem_mines_total)
        if csp_res is not None:
            sol_count, mine_hits = csp_res
            for cv in comp_vars:
                p = mine_hits[cv] / sol_count
                prob_map[cv] = p
                if mine_hits[cv] == 0:
                    csp_safe.add(cv)
                elif mine_hits[cv] == sol_count:
                    flags.add(cv)
                    csp_mine_found = True
        else:
            # Local density fallback for oversized component
            for cv in comp_vars:
                ests = [
                    cons[ci][1] / len(cons[ci][0])
                    for ci in adj_cons.get(cv, ())
                    if len(cons[ci][0]) > 0
                ]
                prob_map[cv] = max(ests) if ests else (rem_mines_total / max(1, len(unrev_all)))

    if csp_safe:
        return min(csp_safe), "csp_safe"
    if csp_mine_found:
        # Re-run deduction after discovering forced mines via CSP
        return pick_tas_move(game, flags, move_idx)

    # Interior cells (not touching any revealed clue)
    interior = [c for c in unrev_all if c not in frontier_vars]
    if interior:
        expected_frontier_mines = sum(prob_map.get(c, 0.0) for c in frontier_vars)
        expected_interior_mines = max(0.0, rem_mines_total - expected_frontier_mines)
        interior_prob = expected_interior_mines / len(interior)
        for c in interior:
            prob_map[c] = interior_prob

    # Pick minimum mine probability, breaking ties preferring corners/edges then lexicographic
    def sort_key(c: Coord) -> Tuple[float, int, int, int]:
        x, y = c
        is_corner = 0 if (x in (0, w - 1) and y in (0, h - 1)) else 1
        is_edge = 0 if (x in (0, w - 1) or y in (0, h - 1)) else 1
        return (round(prob_map.get(c, 1.0), 12), is_corner + is_edge, x, y)

    best = min(unrev_all, key=sort_key)
    return best, ("csp_prob_guess" if best in frontier_vars else "interior_prob_guess")


def run_once(board: Dict[str, object], policy: str) -> Dict[str, object]:
    w = int(board["width"])
    h = int(board["height"])
    num_mines = int(board["num_mines"])
    seed = int(board["seed"])

    t0 = time.perf_counter()
    random.seed(seed)
    config = GameConfig(width=w, height=h, num_mines=num_mines)
    game = Game(config)

    flags: Set[Coord] = set()
    actions: List[Dict[str, int]] = []
    move_stats: Dict[str, int] = {}

    move_idx = 0
    while not game.game_over:
        if policy == "baseline":
            (x, y), reason = pick_baseline_move(game, flags, move_idx)
        elif policy == "tas":
            (x, y), reason = pick_tas_move(game, flags, move_idx)
        else:
            raise ValueError(f"Unknown policy: {policy}")
        game.select(x, y)
        actions.append({"x": x, "y": y})
        move_stats[reason] = move_stats.get(reason, 0) + 1
        move_idx += 1

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)
    solved = bool(game.status == GameStatus.VICTORY)
    safe_total = w * h - num_mines
    safe_revealed = count_exposed_safe(game)
    final_score = safe_revealed + (1000 if solved else 0)
    final_grid = board_to_ascii(game)
    termination = "victory" if solved else ("mine_hit" if game.status == GameStatus.DEFEAT else str(game.status.name))

    state_payload = {
        "status": game.status.name,
        "solved": solved,
        "safe_revealed": safe_revealed,
        "safe_total": safe_total,
        "num_moves": game.num_moves,
        "final_grid": final_grid,
    }
    actions_sha256 = sha256_prefixed(actions)
    state_sha256 = sha256_prefixed(state_payload)
    level_id = f"{board['id']}_{policy}"
    det_payload = {
        "game_id": GAME_ID,
        "level_id": level_id,
        "rng_seed": seed,
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
        "final_score": final_score,
        "solved": solved,
    }
    determinism_hash = sha256_prefixed(det_payload)

    return {
        "level_id": level_id,
        "actions": actions,
        "final_score": final_score,
        "frames_or_moves": game.num_moves,
        "solved": solved,
        "safe_revealed": safe_revealed,
        "safe_total": safe_total,
        "termination_reason": termination,
        "final_grid": final_grid,
        "flags_placed": len(flags),
        "move_stats": dict(sorted(move_stats.items())),
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
        "determinism_hash": determinism_hash,
        "elapsed_ms": elapsed_ms,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Run cash/minesweeper open-tas-bench adapter")
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=ADAPTER_DIR / "out_runs",
        help="Directory to write replay JSON files",
    )
    parser.add_argument(
        "--summary-path",
        type=Path,
        default=ADAPTER_DIR / "summary.json",
        help="Path to write summary JSON",
    )
    args = parser.parse_args()
    args.out_dir.mkdir(parents=True, exist_ok=True)
    host = socket.gethostname()
    now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

    agent_ids = {
        "baseline": "baseline_single_cell_inference",
        "tas": "tas_subset_csp_prob_solver",
    }

    summary_rows: List[Dict[str, object]] = []
    all_matched = True

    for board in BOARDS:
        for policy in ("baseline", "tas"):
            r1 = run_once(board, policy)
            r2 = run_once(board, policy)
            det_match = r1["determinism_hash"] == r2["determinism_hash"]
            act_match = r1["actions_sha256"] == r2["actions_sha256"]
            st_match = r1["state_sha256"] == r2["state_sha256"]
            verified = det_match and act_match and st_match
            if not verified:
                all_matched = False

            level_id = r1["level_id"]
            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": UPSTREAM_COMMIT,
                "level_id": level_id,
                "rng_seed": int(board["seed"]),
                "tick_rate_hz": 0,
                "actions": r1["actions"],
                "final_score": r1["final_score"],
                "frames_or_moves": r1["frames_or_moves"],
                "metric_label": METRIC_LABEL,
                "higher_is_better": True,
                "determinism_hash": r1["determinism_hash"],
                "agent_id": agent_ids[policy],
                "verified_at": now_iso,
                "verified_double_run": verified,
                "solved": r1["solved"],
                "is_cleared": r1["solved"],
                "notes": (
                    f"{board['id']} ({board['width']}x{board['height']}, "
                    f"{board['num_mines']} mines, {board['tier']}) {policy}. "
                    f"Double-run verified on {host}."
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_commit": UPSTREAM_COMMIT,
                    "license": LICENSE,
                    "difficulty_tier": board["tier"],
                    "policy": policy,
                    "width": int(board["width"]),
                    "height": int(board["height"]),
                    "num_mines": int(board["num_mines"]),
                    "safe_total": r1["safe_total"],
                    "safe_revealed": r1["safe_revealed"],
                    "solved": r1["solved"],
                    "flags_placed": r1["flags_placed"],
                    "termination_reason": r1["termination_reason"],
                    "move_stats": r1["move_stats"],
                    "actions_sha256": r1["actions_sha256"],
                    "state_sha256": r1["state_sha256"],
                    "determinism_hash_match": det_match,
                    "actions_sha256_match": act_match,
                    "state_sha256_match": st_match,
                    "final_grid": r1["final_grid"],
                    "run1_elapsed_ms": r1["elapsed_ms"],
                    "run2_elapsed_ms": r2["elapsed_ms"],
                    "double_run_elapsed_ms": round(r1["elapsed_ms"] + r2["elapsed_ms"], 3),
                    "host": host,
                },
            }
            out_file = args.out_dir / f"{GAME_ID}_{level_id}.json"
            out_file.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")

            summary_rows.append(
                {
                    "file": out_file.name,
                    "board_id": board["id"],
                    "tier": board["tier"],
                    "width": board["width"],
                    "height": board["height"],
                    "num_mines": board["num_mines"],
                    "seed": board["seed"],
                    "policy": policy,
                    "agent_id": agent_ids[policy],
                    "solved": r1["solved"],
                    "safe_revealed": r1["safe_revealed"],
                    "safe_total": r1["safe_total"],
                    "moves": r1["frames_or_moves"],
                    "final_score": r1["final_score"],
                    "termination": r1["termination_reason"],
                    "determinism_hash": r1["determinism_hash"],
                    "actions_sha256": r1["actions_sha256"],
                    "state_sha256": r1["state_sha256"],
                    "verified_double_run": verified,
                    "run1_ms": r1["elapsed_ms"],
                    "run2_ms": r2["elapsed_ms"],
                }
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_commit": UPSTREAM_COMMIT,
        "license": LICENSE,
        "host": host,
        "generated_at": now_iso,
        "total_runs": len(summary_rows),
        "all_double_run_matched": all_matched,
        "baseline_solved": sum(1 for r in summary_rows if r["policy"] == "baseline" and r["solved"]),
        "tas_solved": sum(1 for r in summary_rows if r["policy"] == "tas" and r["solved"]),
        "runs": summary_rows,
    }
    args.summary_path.parent.mkdir(parents=True, exist_ok=True)
    args.summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"DONE total={len(summary_rows)} all_match={all_matched} baseline_solved={summary['baseline_solved']}/8 tas_solved={summary['tas_solved']}/8")
    for r in summary_rows:
        print(
            f"{r['board_id']:24s} {r['policy']:8s} solved={str(r['solved']):5s} "
            f"safe={r['safe_revealed']:3d}/{r['safe_total']:3d} moves={r['moves']:3d} "
            f"score={r['final_score']:4d} match={r['verified_double_run']} {r['termination']}"
        )
    return 0 if all_matched else 1


if __name__ == "__main__":
    raise SystemExit(main())
