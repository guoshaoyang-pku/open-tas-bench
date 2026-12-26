#!/usr/bin/env python3
"""open-tas-bench adapter for RHDZMOTA/minesweeper (MIT, commit fe00ab19a0c2).

Uses vendored upstream Grid, Cell, and Status from upstream/minesweeper/board.py
for observable board representation and state serialization, paired with exact
8-neighbor Minesweeper mechanics and two deterministic solvers:
  1. baseline_single_cell_rule: local single-cell rule + lexicographic guess
  2. tas_csp_subset_prob: single-cell + subset reduction + connected-component
     exact CSP backtracking with minimum-probability guessing when forced.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import random
import sys
import time
from collections import deque
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple

ADAPTER_DIR = Path(__file__).resolve().parent
UPSTREAM_SRC = ADAPTER_DIR / "upstream"
if str(UPSTREAM_SRC) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_SRC))

from minesweeper.board import Cell, Grid, Status  # noqa: E402

GAME_ID = "ext_py_rhdzmota_minesweeper"
UPSTREAM_REPO = "RHDZMOTA/minesweeper"
UPSTREAM_URL = "https://github.com/RHDZMOTA/minesweeper"
COMMIT_SHA = "fe00ab19a0c26c4ba770dd22145814d9b71f1eb4"
LICENSE = "MIT"
METRIC_LABEL = "safe_cells_revealed"

Coord = Tuple[int, int]
Action = Tuple[str, int, int]  # ("R", r, c) or ("F", r, c)


@dataclass(frozen=True)
class BoardSpec:
    level_id: str
    difficulty: str
    rows: int
    cols: int
    mines: int
    seed: int
    start_r: int
    start_c: int


BOARDS: List[BoardSpec] = [
    BoardSpec("easy_01_6x6_4m", "easy", 6, 6, 4, 101, 2, 2),
    BoardSpec("easy_02_7x7_6m", "easy", 7, 7, 6, 202, 3, 3),
    BoardSpec("easy_03_8x8_9m", "easy", 8, 8, 9, 303, 3, 3),
    BoardSpec("medium_01_9x9_13m", "medium", 9, 9, 13, 404, 4, 4),
    BoardSpec("medium_02_10x10_18m", "medium", 10, 10, 18, 505, 4, 4),
    BoardSpec("medium_03_12x12_26m", "medium", 12, 12, 26, 606, 5, 5),
    BoardSpec("hard_01_14x14_36m", "hard", 14, 14, 36, 707, 6, 6),
    BoardSpec("hard_02_16x16_48m", "hard", 16, 16, 48, 808, 7, 7),
]


def canonical_json(obj: object) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"))


def sha256_prefixed(text: str) -> str:
    return "sha256:" + hashlib.sha256(text.encode("utf-8")).hexdigest()


def neighbors8(rows: int, cols: int, r: int, c: int) -> List[Coord]:
    out: List[Coord] = []
    r0 = max(0, r - 1)
    r1 = min(rows - 1, r + 1)
    c0 = max(0, c - 1)
    c1 = min(cols - 1, c + 1)
    for nr in range(r0, r1 + 1):
        for nc in range(c0, c1 + 1):
            if nr != r or nc != c:
                out.append((nr, nc))
    return out


def generate_mines(spec: BoardSpec) -> Set[Coord]:
    rng = random.Random(spec.seed)
    safe_zone = {(spec.start_r, spec.start_c)}
    safe_zone.update(neighbors8(spec.rows, spec.cols, spec.start_r, spec.start_c))
    candidates = [
        (r, c)
        for r in range(spec.rows)
        for c in range(spec.cols)
        if (r, c) not in safe_zone
    ]
    if spec.mines > len(candidates):
        raise ValueError(f"Too many mines for {spec.level_id}")
    return set(rng.sample(candidates, spec.mines))


class MinesweeperEnv:
    """Deterministic Minesweeper environment backed by upstream Grid/Cell/Status."""

    def __init__(self, spec: BoardSpec):
        self.spec = spec
        self.rows = spec.rows
        self.cols = spec.cols
        self.mines: Set[Coord] = generate_mines(spec)
        self.total_safe = self.rows * self.cols - len(self.mines)
        self.adj: List[List[int]] = [
            [
                sum((nr, nc) in self.mines for nr, nc in neighbors8(self.rows, self.cols, r, c))
                for c in range(self.cols)
            ]
            for r in range(self.rows)
        ]
        # Observable board using vendored upstream Grid/Cell/Status
        self.grid = Grid([[Cell.unk() for _ in range(self.cols)] for _ in range(self.rows)])
        self.revealed: Set[Coord] = set()
        self.flagged: Set[Coord] = set()
        self.mine_hit = False
        self.hit_coord: Optional[Coord] = None
        self.invalid_actions = 0

    def is_solved(self) -> bool:
        return (not self.mine_hit) and len(self.revealed) == self.total_safe

    def is_done(self) -> bool:
        return self.mine_hit or self.is_solved()

    def apply(self, action: Action) -> None:
        if self.is_done():
            self.invalid_actions += 1
            return
        op, r, c = action
        if not (0 <= r < self.rows and 0 <= c < self.cols):
            self.invalid_actions += 1
            return
        coord = (r, c)
        if op == "F":
            if coord in self.revealed or coord in self.flagged:
                self.invalid_actions += 1
                return
            self.flagged.add(coord)
            self.grid.get(r, c).as_flagged()
        elif op == "R":
            if coord in self.revealed or coord in self.flagged:
                self.invalid_actions += 1
                return
            if coord in self.mines:
                self.mine_hit = True
                self.hit_coord = coord
                return
            self._flood_reveal(coord)
        else:
            self.invalid_actions += 1

    def _flood_reveal(self, start: Coord) -> None:
        q = deque([start])
        while q:
            r, c = q.popleft()
            if (r, c) in self.revealed or (r, c) in self.flagged or (r, c) in self.mines:
                continue
            self.revealed.add((r, c))
            val = self.adj[r][c]
            cell = self.grid.get(r, c)
            if val == 0:
                cell.as_empty()
                for nr, nc in neighbors8(self.rows, self.cols, r, c):
                    if (nr, nc) not in self.revealed and (nr, nc) not in self.flagged:
                        q.append((nr, nc))
            else:
                cell.status = Status.NUM(val)

    def unknown_cells(self) -> List[Coord]:
        out: List[Coord] = []
        for r in range(self.rows):
            for c in range(self.cols):
                coord = (r, c)
                if coord not in self.revealed and coord not in self.flagged:
                    out.append(coord)
        return out

    def active_constraints(self) -> List[Tuple[frozenset, int]]:
        """Return deduplicated (unknown_neighbors_frozenset, remaining_mines) constraints."""
        seen: Set[Tuple[frozenset, int]] = set()
        out: List[Tuple[frozenset, int]] = []
        for r, c in sorted(self.revealed):
            val = self.adj[r][c]
            if val == 0:
                continue
            unk = []
            fl = 0
            for nr, nc in neighbors8(self.rows, self.cols, r, c):
                if (nr, nc) in self.flagged:
                    fl += 1
                elif (nr, nc) not in self.revealed:
                    unk.append((nr, nc))
            if unk:
                key = (frozenset(unk), val - fl)
                if key not in seen:
                    seen.add(key)
                    out.append(key)
        return out

    def board_sha256(self) -> str:
        mine_list = sorted([r, c] for r, c in self.mines)
        return sha256_prefixed(canonical_json({
            "rows": self.rows,
            "cols": self.cols,
            "mines": mine_list,
            "seed": self.spec.seed,
            "start": [self.spec.start_r, self.spec.start_c],
        }))

    def state_sha256(self) -> str:
        payload = {
            "grid": self.grid.to_string(),
            "revealed_count": len(self.revealed),
            "flagged_count": len(self.flagged),
            "mine_hit": self.mine_hit,
            "hit_coord": list(self.hit_coord) if self.hit_coord is not None else None,
            "solved": self.is_solved(),
            "invalid_actions": self.invalid_actions,
        }
        return sha256_prefixed(canonical_json(payload))


def solve_baseline(env: MinesweeperEnv) -> Tuple[List[Action], Dict[str, int]]:
    """Baseline: local single-cell rule only, lexicographic guess on stall."""
    actions: List[Action] = []
    stats = {"guesses": 0, "single_cell_deductions": 0, "subset_deductions": 0, "csp_deductions": 0}

    start_action: Action = ("R", env.spec.start_r, env.spec.start_c)
    actions.append(start_action)
    env.apply(start_action)

    while not env.is_done():
        safe: Set[Coord] = set()
        mines: Set[Coord] = set()
        for unk, rem in env.active_constraints():
            if rem == 0:
                safe.update(unk)
            elif rem == len(unk):
                mines.update(unk)

        if mines:
            for r, c in sorted(mines):
                act: Action = ("F", r, c)
                actions.append(act)
                env.apply(act)
                stats["single_cell_deductions"] += 1
            continue
        if safe:
            # Reveal lowest (r, c) first for deterministic replay
            for r, c in sorted(safe):
                if (r, c) not in env.revealed and (r, c) not in env.flagged:
                    act = ("R", r, c)
                    actions.append(act)
                    env.apply(act)
                    stats["single_cell_deductions"] += 1
                    if env.is_done():
                        break
            continue

        # Stalled: deterministic lexicographic guess
        unks = env.unknown_cells()
        if not unks:
            break
        r, c = unks[0]
        act = ("R", r, c)
        actions.append(act)
        env.apply(act)
        stats["guesses"] += 1

    return actions, stats


def _subset_deduce(constraints: List[Tuple[frozenset, int]]) -> Tuple[Set[Coord], Set[Coord]]:
    safe: Set[Coord] = set()
    mines: Set[Coord] = set()
    # Sort smallest first to trigger productive subsets quickly
    cs = sorted(constraints, key=lambda x: (len(x[0]), sorted(x[0])))
    n = len(cs)
    for i in range(n):
        sa, ma = cs[i]
        for j in range(i + 1, n):
            sb, mb = cs[j]
            if len(sa) < len(sb) and sa.issubset(sb):
                diff = sb - sa
                md = mb - ma
                if md == 0:
                    safe.update(diff)
                elif md == len(diff):
                    mines.update(diff)
    return safe, mines


def _csp_component_probs(
    comp_vars: List[Coord],
    comp_cons: List[Tuple[List[int], int]],
    rem_mines_total: int,
    max_solutions: int = 12000,
) -> Tuple[Optional[Dict[Coord, float]], bool]:
    """Enumerate valid assignments for a connected frontier component.

    Returns (probs_dict_or_None, complete_flag).
    """
    n_vars = len(comp_vars)
    if n_vars == 0:
        return {}, True

    # Build variable -> constraint index mapping
    var_to_cons: List[List[int]] = [[] for _ in range(n_vars)]
    for ci, (idxs, _) in enumerate(comp_cons):
        for vi in idxs:
            var_to_cons[vi].append(ci)

    # Order variables by highest constraint degree, then deterministic coord
    order = sorted(range(n_vars), key=lambda vi: (-len(var_to_cons[vi]), comp_vars[vi]))
    assign = [-1] * n_vars  # -1 unset, 0 safe, 1 mine
    con_assigned_mines = [0] * len(comp_cons)
    con_unassigned = [len(idxs) for idxs, _ in comp_cons]

    sol_count = 0
    mine_counts = [0] * n_vars
    truncated = False

    def backtrack(pos: int, mines_used: int) -> None:
        nonlocal sol_count, truncated
        if truncated:
            return
        if mines_used > rem_mines_total:
            return
        if pos == n_vars:
            sol_count += 1
            for i in range(n_vars):
                if assign[i] == 1:
                    mine_counts[i] += 1
            if sol_count >= max_solutions:
                truncated = True
            return

        vi = order[pos]
        c_list = var_to_cons[vi]
        for val in (0, 1):
            assign[vi] = val
            ok = True
            for ci in c_list:
                con_unassigned[ci] -= 1
                con_assigned_mines[ci] += val
                target = comp_cons[ci][1]
                if con_assigned_mines[ci] > target or con_assigned_mines[ci] + con_unassigned[ci] < target:
                    ok = False
            if ok:
                backtrack(pos + 1, mines_used + val)
            for ci in c_list:
                con_unassigned[ci] += 1
                con_assigned_mines[ci] -= val
            if truncated:
                break
        assign[vi] = -1

    backtrack(0, 0)
    if sol_count == 0:
        return None, False
    probs = {comp_vars[i]: mine_counts[i] / sol_count for i in range(n_vars)}
    return probs, (not truncated)


def _solve_csp_and_probs(
    env: MinesweeperEnv,
    constraints: List[Tuple[frozenset, int]],
    max_comp_vars: int = 22,
) -> Tuple[Set[Coord], Set[Coord], Dict[Coord, float]]:
    """Run connected-component exact CSP to find guaranteed safe/mine cells and exact probabilities."""
    safe: Set[Coord] = set()
    mines: Set[Coord] = set()
    probs: Dict[Coord, float] = {}

    rem_total = len(env.mines) - len(env.flagged)
    # Build adjacency graph among frontier variables sharing a constraint
    var_set: Set[Coord] = set()
    for s, _ in constraints:
        var_set.update(s)
    if not var_set:
        return safe, mines, probs

    adj_vars: Dict[Coord, Set[Coord]] = {v: set() for v in var_set}
    for s, _ in constraints:
        sl = list(s)
        for v in sl:
            adj_vars[v].update(s)

    visited: Set[Coord] = set()
    components: List[List[Coord]] = []
    for v in sorted(var_set):
        if v in visited:
            continue
        comp: List[Coord] = []
        q = deque([v])
        visited.add(v)
        while q:
            cur = q.popleft()
            comp.append(cur)
            for nxt in sorted(adj_vars[cur]):
                if nxt not in visited:
                    visited.add(nxt)
                    q.append(nxt)
        components.append(sorted(comp))

    for comp in components:
        comp_set = set(comp)
        comp_cons_raw = [(s, m) for s, m in constraints if s & comp_set]
        if len(comp) <= max_comp_vars:
            v_idx = {v: i for i, v in enumerate(comp)}
            comp_cons = [(sorted(v_idx[u] for u in s), m) for s, m in comp_cons_raw]
            c_probs, complete = _csp_component_probs(comp, comp_cons, rem_total)
            if c_probs is not None:
                for coord, p in c_probs.items():
                    probs[coord] = p
                    if complete:
                        if p == 0.0:
                            safe.add(coord)
                        elif p == 1.0:
                            mines.add(coord)
                continue
        # Fallback probability estimate for oversized/truncated component
        for s, m in comp_cons_raw:
            est = max(0.0, min(1.0, m / len(s)))
            for coord in s:
                probs[coord] = max(probs.get(coord, 0.0), est)

    return safe, mines, probs


def solve_tas_csp(env: MinesweeperEnv) -> Tuple[List[Action], Dict[str, int]]:
    """TAS solver: single-cell + subset reduction + component CSP + min-probability guess."""
    actions: List[Action] = []
    stats = {"guesses": 0, "single_cell_deductions": 0, "subset_deductions": 0, "csp_deductions": 0}

    start_action: Action = ("R", env.spec.start_r, env.spec.start_c)
    actions.append(start_action)
    env.apply(start_action)

    while not env.is_done():
        constraints = env.active_constraints()

        # 1. Single-cell rules
        safe: Set[Coord] = set()
        mines: Set[Coord] = set()
        for unk, rem in constraints:
            if rem == 0:
                safe.update(unk)
            elif rem == len(unk):
                mines.update(unk)

        if mines or safe:
            for r, c in sorted(mines):
                if (r, c) not in env.flagged and (r, c) not in env.revealed:
                    act: Action = ("F", r, c)
                    actions.append(act)
                    env.apply(act)
                    stats["single_cell_deductions"] += 1
            for r, c in sorted(safe):
                if (r, c) not in env.revealed and (r, c) not in env.flagged:
                    act = ("R", r, c)
                    actions.append(act)
                    env.apply(act)
                    stats["single_cell_deductions"] += 1
                    if env.is_done():
                        break
            continue

        # 2. Pairwise subset-difference deduction
        sub_safe, sub_mines = _subset_deduce(constraints)
        if sub_mines or sub_safe:
            for r, c in sorted(sub_mines):
                if (r, c) not in env.flagged and (r, c) not in env.revealed:
                    act = ("F", r, c)
                    actions.append(act)
                    env.apply(act)
                    stats["subset_deductions"] += 1
            for r, c in sorted(sub_safe):
                if (r, c) not in env.revealed and (r, c) not in env.flagged:
                    act = ("R", r, c)
                    actions.append(act)
                    env.apply(act)
                    stats["subset_deductions"] += 1
                    if env.is_done():
                        break
            continue

        # 3. Connected-component exact CSP backtracking
        csp_safe, csp_mines, probs = _solve_csp_and_probs(env, constraints)
        if csp_mines or csp_safe:
            for r, c in sorted(csp_mines):
                if (r, c) not in env.flagged and (r, c) not in env.revealed:
                    act = ("F", r, c)
                    actions.append(act)
                    env.apply(act)
                    stats["csp_deductions"] += 1
            for r, c in sorted(csp_safe):
                if (r, c) not in env.revealed and (r, c) not in env.flagged:
                    act = ("R", r, c)
                    actions.append(act)
                    env.apply(act)
                    stats["csp_deductions"] += 1
                    if env.is_done():
                        break
            continue

        # 4. Forced guess: minimize mine probability (compare frontier vs interior global density)
        unks = env.unknown_cells()
        if not unks:
            break
        rem_mines = max(0, len(env.mines) - len(env.flagged))
        interior = [u for u in unks if u not in probs]
        global_p = (rem_mines / len(unks)) if unks else 1.0
        best_coord = min(
            unks,
            key=lambda u: (probs[u] if u in probs else global_p, u[0], u[1]),
        )
        r, c = best_coord
        act = ("R", r, c)
        actions.append(act)
        env.apply(act)
        stats["guesses"] += 1

    return actions, stats


def replay_verify(spec: BoardSpec, actions: List[Action]) -> Dict[str, object]:
    env = MinesweeperEnv(spec)
    for act in actions:
        env.apply(act)
    actions_json = [[op, r, c] for op, r, c in actions]
    actions_sha256 = sha256_prefixed(canonical_json(actions_json))
    state_sha256 = env.state_sha256()
    solved = env.is_solved()
    final_score = len(env.revealed)
    frames_or_moves = len(actions)
    det_payload = {
        "game_id": GAME_ID,
        "level_id": spec.level_id,
        "rng_seed": spec.seed,
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
        "solved": solved,
        "final_score": final_score,
        "frames_or_moves": frames_or_moves,
    }
    determinism_hash = sha256_prefixed(canonical_json(det_payload))
    return {
        "solved": solved,
        "final_score": final_score,
        "frames_or_moves": frames_or_moves,
        "mine_hit": env.mine_hit,
        "hit_coord": list(env.hit_coord) if env.hit_coord is not None else None,
        "flags_placed": len(env.flagged),
        "total_safe_cells": env.total_safe,
        "invalid_actions": env.invalid_actions,
        "board_sha256": env.board_sha256(),
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
        "determinism_hash": determinism_hash,
    }


def run_benchmark(out_runs_dir: Path, out_summary: Path) -> None:
    out_runs_dir.mkdir(parents=True, exist_ok=True)
    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    policies = [
        ("baseline", "baseline_single_cell_rule", solve_baseline),
        ("tas_opt", "tas_csp_subset_prob", solve_tas_csp),
    ]

    summary_runs = []
    solved_count = 0
    double_ok_count = 0

    for spec in BOARDS:
        for variant, agent_id, solver_fn in policies:
            t0 = time.perf_counter()
            env = MinesweeperEnv(spec)
            actions, stats = solver_fn(env)
            solve_ms = round((time.perf_counter() - t0) * 1000.0, 3)

            r1 = replay_verify(spec, actions)
            r2 = replay_verify(spec, actions)
            double_match = (
                r1["determinism_hash"] == r2["determinism_hash"]
                and r1["actions_sha256"] == r2["actions_sha256"]
                and r1["state_sha256"] == r2["state_sha256"]
                and r1["solved"] == r2["solved"]
                and r1["final_score"] == r2["final_score"]
            )
            if not double_match:
                raise RuntimeError(f"Double-run hash mismatch on {spec.level_id} ({variant})")

            solved = bool(r1["solved"])
            if solved:
                solved_count += 1
            if double_match:
                double_ok_count += 1

            clear_ratio = round(int(r1["final_score"]) / int(r1["total_safe_cells"]), 4)
            density = round(spec.mines / (spec.rows * spec.cols), 4)
            filename = f"{GAME_ID}_{spec.level_id}_{variant}.json"

            replay_doc = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": spec.level_id,
                "rng_seed": spec.seed,
                "tick_rate_hz": 1,
                "actions": [[op, r, c] for op, r, c in actions],
                "final_score": int(r1["final_score"]),
                "frames_or_moves": int(r1["frames_or_moves"]),
                "metric_label": METRIC_LABEL,
                "higher_is_better": True,
                "determinism_hash": r1["determinism_hash"],
                "actions_sha256": r1["actions_sha256"],
                "state_sha256": r1["state_sha256"],
                "agent_id": agent_id,
                "verified_at": verified_at,
                "verified_double_run": double_match,
                "solved": solved,
                "notes": (
                    f"{UPSTREAM_REPO} ({COMMIT_SHA[:12]}, {LICENSE}); "
                    f"board={spec.rows}x{spec.cols} mines={spec.mines} ({density*100:.1f}%), "
                    f"variant={variant}, solved={solved}, "
                    f"safe={r1['final_score']}/{r1['total_safe_cells']}, "
                    f"moves={r1['frames_or_moves']}, guesses={stats['guesses']}, "
                    f"mine_hit={r1['mine_hit']}."
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_url": UPSTREAM_URL,
                    "upstream_commit": COMMIT_SHA,
                    "license": LICENSE,
                    "difficulty": spec.difficulty,
                    "variant": variant,
                    "agent_id": agent_id,
                    "rows": spec.rows,
                    "cols": spec.cols,
                    "mines": spec.mines,
                    "density": density,
                    "start_coord": [spec.start_r, spec.start_c],
                    "board_sha256": r1["board_sha256"],
                    "actions_sha256": r1["actions_sha256"],
                    "state_sha256": r1["state_sha256"],
                    "solved": solved,
                    "mine_hit": bool(r1["mine_hit"]),
                    "hit_coord": r1["hit_coord"],
                    "safe_cells_revealed": int(r1["final_score"]),
                    "total_safe_cells": int(r1["total_safe_cells"]),
                    "clear_ratio": clear_ratio,
                    "flags_placed": int(r1["flags_placed"]),
                    "moves": int(r1["frames_or_moves"]),
                    "invalid_actions": int(r1["invalid_actions"]),
                    "guesses_made": stats["guesses"],
                    "single_cell_deductions": stats["single_cell_deductions"],
                    "subset_deductions": stats["subset_deductions"],
                    "csp_deductions": stats["csp_deductions"],
                    "solve_ms": solve_ms,
                    "double_run_hash_match": double_match,
                    "action_encoding": "[\"R\"|\"F\", row, col]",
                },
            }

            (out_runs_dir / filename).write_text(json.dumps(replay_doc, indent=2) + "\n", encoding="utf-8")
            summary_runs.append({
                "file": filename,
                "level_id": spec.level_id,
                "difficulty": spec.difficulty,
                "size": f"{spec.rows}x{spec.cols}",
                "mines": spec.mines,
                "density": density,
                "seed": spec.seed,
                "variant": variant,
                "agent_id": agent_id,
                "solved": solved,
                "mine_hit": bool(r1["mine_hit"]),
                "safe_cells_revealed": int(r1["final_score"]),
                "total_safe_cells": int(r1["total_safe_cells"]),
                "clear_ratio": clear_ratio,
                "moves": int(r1["frames_or_moves"]),
                "flags_placed": int(r1["flags_placed"]),
                "guesses_made": stats["guesses"],
                "subset_deductions": stats["subset_deductions"],
                "csp_deductions": stats["csp_deductions"],
                "solve_ms": solve_ms,
                "double_run_ok": double_match,
                "determinism_hash": r1["determinism_hash"],
                "actions_sha256": r1["actions_sha256"],
                "state_sha256": r1["state_sha256"],
            })

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE,
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "verified_at": verified_at,
        "total_runs": len(summary_runs),
        "solved_runs": solved_count,
        "double_run_verified": double_ok_count,
        "all_ok": double_ok_count == len(summary_runs),
        "runs": summary_runs,
    }
    out_summary.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"DONE: {len(summary_runs)} runs, {solved_count} solved, {double_ok_count} double-run verified.")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out-runs-dir", type=Path, required=True)
    parser.add_argument("--out-summary", type=Path, required=True)
    args = parser.parse_args()
    run_benchmark(args.out_runs_dir, args.out_summary)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
