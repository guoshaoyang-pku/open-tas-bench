#!/usr/bin/env python3
"""Deterministic headless adapter & solvers for rumbleFTW/sokobot (MIT, b4c6445f13)."""
from __future__ import annotations

import copy
import hashlib
import heapq
import importlib.util
import json
import os
import sys
import time
from collections import deque
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

GAME_ID = "ext_py_sokobot"
UPSTREAM_REPO = "rumbleFTW/sokobot"
UPSTREAM_COMMIT = "b4c6445f134055bc8712f98312ff0c6162f8f535"
UPSTREAM_COMMIT_SHORT = "b4c6445f13"
UPSTREAM_LICENSE = "MIT"
METRIC_LABEL = "Move-optimal score (10000 - move_count when solved; higher is better)"

# Upstream tile encoding from rumbleFTW/sokobot
TILE_FLOOR = 0
TILE_WALL = 1
TILE_GOAL = 2
TILE_BOX = 3
TILE_BOX_ON_GOAL = 5
TILE_VOID = 6

# Action mapping: canonical WASD <-> upstream (dx, dy)
DIRS: tuple[tuple[str, int, int], ...] = (
    ("s", 0, 1),   # Down  (matches upstream breadthFirstSearch.possibleMoves order)
    ("d", 1, 0),   # Right
    ("w", 0, -1),  # Up
    ("a", -1, 0),  # Left
)
ACTION_TO_DELTA: dict[str, tuple[int, int]] = {a: (dx, dy) for a, dx, dy in DIRS}
DELTA_TO_ACTION: dict[tuple[int, int], str] = {(dx, dy): a for a, dx, dy in DIRS}

# Curated diverse 8-level suite across levels.py, boxxle1.py, boxxle2.py
CURATED_LEVELS: list[tuple[str, str, str]] = [
    ("levels_l1", "levels", "l1"),
    ("levels_l3", "levels", "l3"),
    ("levels_l4", "levels", "l4"),
    ("levels_l5", "levels", "l5"),
    ("levels_l6", "levels", "l6"),
    ("boxxle1_l1", "boxxle1", "l1"),
    ("boxxle1_l3", "boxxle1", "l3"),
    ("boxxle2_l1", "boxxle2", "l1"),
]

INF = 10**9


def _canonical_sha256(obj: Any) -> str:
    raw = json.dumps(obj, separators=(",", ":"), sort_keys=True).encode("utf-8")
    return "sha256:" + hashlib.sha256(raw).hexdigest()


def load_upstream_modules(repo_path: str | Path) -> dict[str, Any]:
    """Import upstream sokobot pure-Python modules without touching pygame."""
    rp = Path(repo_path).resolve()
    if not rp.is_dir():
        raise FileNotFoundError(f"sokobot repo not found: {rp}")
    rp_str = str(rp)
    if rp_str not in sys.path:
        sys.path.insert(0, rp_str)
    mods: dict[str, Any] = {}
    for name in ("level", "funcs", "levels", "boxxle1", "boxxle2"):
        spec = importlib.util.spec_from_file_location(f"sokobot_{name}", rp / f"{name}.py")
        if spec is None or spec.loader is None:
            raise ImportError(f"Cannot load {name}.py from {rp}")
        mod = importlib.util.module_from_spec(spec)
        # Ensure sibling `from level import Level` resolves against rp_str
        spec.loader.exec_module(mod)
        mods[name] = mod
    return mods


@dataclass(frozen=True)
class Board:
    level_id: str
    source_module: str
    source_attr: str
    rows: int
    cols: int
    walls: frozenset[tuple[int, int]]
    goals: tuple[tuple[int, int], ...]
    goal_set: frozenset[tuple[int, int]]
    init_player: tuple[int, int]
    init_boxes: frozenset[tuple[int, int]]
    walkable: frozenset[tuple[int, int]]
    init_matrix: tuple[tuple[int, ...], ...]

    @property
    def num_boxes(self) -> int:
        return len(self.init_boxes)


def load_board(mods: dict[str, Any], level_id: str, module_name: str, attr_name: str) -> Board:
    lv = getattr(mods[module_name], attr_name)
    mat = lv.matrix
    rows = len(mat)
    cols = len(mat[0])
    walls: set[tuple[int, int]] = set()
    goals: list[tuple[int, int]] = []
    boxes: set[tuple[int, int]] = set()
    walkable: set[tuple[int, int]] = set()
    for r in range(rows):
        for c in range(cols):
            v = mat[r][c]
            if v in (TILE_WALL, TILE_VOID):
                walls.add((r, c))
            else:
                walkable.add((r, c))
                if v in (TILE_GOAL, TILE_BOX_ON_GOAL):
                    goals.append((r, c))
                if v in (TILE_BOX, TILE_BOX_ON_GOAL):
                    boxes.add((r, c))
    goals_sorted = tuple(sorted(goals))
    return Board(
        level_id=level_id,
        source_module=module_name,
        source_attr=attr_name,
        rows=rows,
        cols=cols,
        walls=frozenset(walls),
        goals=goals_sorted,
        goal_set=frozenset(goals_sorted),
        init_player=(int(lv.playerY), int(lv.playerX)),
        init_boxes=frozenset(boxes),
        walkable=frozenset(walkable),
        init_matrix=tuple(tuple(int(x) for x in row) for row in mat),
    )


def load_curated_boards(repo_path: str | Path) -> list[Board]:
    mods = load_upstream_modules(repo_path)
    return [load_board(mods, lid, m, a) for lid, m, a in CURATED_LEVELS]


def _is_corner_deadlock(board: Board, pos: tuple[int, int]) -> bool:
    if pos in board.goal_set:
        return False
    r, c = pos
    w = board.walls
    u = (r - 1, c) in w
    d = (r + 1, c) in w
    l = (r, c - 1) in w
    ri = (r, c + 1) in w
    return (u and l) or (u and ri) or (d and l) or (d and ri)


def compute_goal_distances(board: Board) -> tuple[list[dict[tuple[int, int], int]], frozenset[tuple[int, int]]]:
    """Reverse-push BFS from every goal. Returns per-goal min-push distances and dead squares."""
    dist_per_goal: list[dict[tuple[int, int], int]] = []
    alive: set[tuple[int, int]] = set()
    w = board.walls
    walk = board.walkable
    for g in board.goals:
        dist: dict[tuple[int, int], int] = {g: 0}
        dq = deque([g])
        while dq:
            br, bc = dq.popleft()
            cur_d = dist[(br, bc)]
            for _, dx, dy in DIRS:
                # Reverse push: box was at (br - dy, bc - dx), player pushed from (br - 2*dy, bc - 2*dx)
                prev_b = (br - dy, bc - dx)
                prev_p = (br - 2 * dy, bc - 2 * dx)
                if prev_b in walk and prev_p in walk and prev_b not in w and prev_p not in w:
                    if prev_b not in dist:
                        dist[prev_b] = cur_d + 1
                        dq.append(prev_b)
        dist_per_goal.append(dist)
        alive.update(dist.keys())
    dead = frozenset(cell for cell in walk if cell not in alive)
    return dist_per_goal, dead


def _has_2x2_freeze_deadlock(board: Board, boxes: frozenset[tuple[int, int]], changed_pos: tuple[int, int]) -> bool:
    """Detect any 2x2 block of walls/boxes containing an unplaced box."""
    cr, cc = changed_pos
    w = board.walls
    gs = board.goal_set
    for dr in (-1, 0):
        for dc in (-1, 0):
            r0, c0 = cr + dr, cc + dc
            cells = ((r0, c0), (r0, c0 + 1), (r0 + 1, c0), (r0 + 1, c0 + 1))
            if all(cell in w or cell in boxes for cell in cells):
                if any(cell in boxes and cell not in gs for cell in cells):
                    return True
    return False


def _min_matching_cost(
    boxes_list: list[tuple[int, int]],
    dist_per_goal: list[dict[tuple[int, int], int]],
) -> int:
    """Exact minimum-weight bipartite matching (bitmask DP) from boxes to goals."""
    n = len(boxes_list)
    m = len(dist_per_goal)
    if n == 0:
        return 0
    if n > m:
        return INF
    dp = [INF] * (1 << m)
    dp[0] = 0
    for i in range(n):
        b = boxes_list[i]
        ndp = [INF] * (1 << m)
        row_costs = [d.get(b, INF) for d in dist_per_goal]
        for mask in range(1 << m):
            base = dp[mask]
            if base >= INF:
                continue
            for j in range(m):
                if not (mask & (1 << j)):
                    c = row_costs[j]
                    if c < INF:
                        nm = mask | (1 << j)
                        val = base + c
                        if val < ndp[nm]:
                            ndp[nm] = val
        dp = ndp
    best = min(dp)
    return best


def replay_actions(board: Board, actions: list[str]) -> dict[str, Any]:
    """Deterministic step-by-step replay matching upstream funcs.isLegal/move/check."""
    pr, pc = board.init_player
    boxes = set(board.init_boxes)
    move_count = 0
    push_count = 0
    blocked_moves = 0
    trace: list[dict[str, Any]] = []

    def _snap(step_idx: int) -> dict[str, Any]:
        on_goal = sum(1 for b in boxes if b in board.goal_set)
        return {
            "step": step_idx,
            "player": [pr, pc],
            "boxes": [list(b) for b in sorted(boxes)],
            "on_goal": on_goal,
            "move_count": move_count,
            "push_count": push_count,
            "blocked": blocked_moves,
            "solved": on_goal == len(board.goal_set) and len(boxes) == len(board.goal_set),
        }

    trace.append(_snap(0))
    for i, act in enumerate(actions, start=1):
        if act not in ACTION_TO_DELTA:
            blocked_moves += 1
            trace.append(_snap(i))
            continue
        dx, dy = ACTION_TO_DELTA[act]
        nr, nc = pr + dy, pc + dx
        if (nr, nc) not in board.walkable:
            blocked_moves += 1
        elif (nr, nc) in boxes:
            br, bc = nr + dy, nc + dx
            if (br, bc) not in board.walkable or (br, bc) in boxes:
                blocked_moves += 1
            else:
                boxes.remove((nr, nc))
                boxes.add((br, bc))
                pr, pc = nr, nc
                move_count += 1
                push_count += 1
        else:
            pr, pc = nr, nc
            move_count += 1
        trace.append(_snap(i))

    on_goal = sum(1 for b in boxes if b in board.goal_set)
    solved = (on_goal == len(board.goal_set)) and (len(boxes) == len(board.goal_set))
    final_score = (10000 - move_count) if solved else 0
    actions_sha = _canonical_sha256(actions)
    state_sha = _canonical_sha256(trace)
    return {
        "solved": solved,
        "move_count": move_count,
        "push_count": push_count,
        "blocked_moves": blocked_moves,
        "on_goal": on_goal,
        "final_score": final_score,
        "frames_or_moves": move_count,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "determinism_hash": state_sha,
        "trace_len": len(trace),
    }


def cross_check_upstream(repo_path: str | Path, board: Board, actions: list[str]) -> bool:
    """Verify replay actions directly against upstream funcs.isLegal/move/check."""
    mods = load_upstream_modules(repo_path)
    lv_cls = mods["level"].Level
    funcs = mods["funcs"]
    lv = lv_cls([list(row) for row in board.init_matrix], list(board.init_player))
    for act in actions:
        vals = ACTION_TO_DELTA[act]
        if not funcs.isLegal(lv, vals):
            return False
        funcs.move(lv, vals)
    return bool(funcs.check(lv))


def solve_baseline_bfs(
    board: Board,
    max_expansions: int = 250000,
    time_limit_sec: float = 15.0,
) -> dict[str, Any]:
    """Deterministic BFS following upstream breadthFirstSearch move order & corner pruning."""
    t0 = time.perf_counter()
    start_state = (board.init_player, board.init_boxes)
    if board.init_boxes == board.goal_set:
        return {
            "solved": True,
            "actions": [],
            "pushes": 0,
            "expanded_states": 1,
            "generated_states": 1,
            "deadlocks_pruned": 0,
            "budget_exceeded": False,
            "elapsed_sec": round(time.perf_counter() - t0, 6),
        }

    q: deque[tuple[tuple[int, int], frozenset[tuple[int, int]], int, str]] = deque()
    q.append((board.init_player, board.init_boxes, 0, ""))
    visited: set[tuple[tuple[int, int], frozenset[tuple[int, int]]]] = {start_state}
    expanded = 0
    generated = 1
    pruned = 0
    budget_exceeded = False
    walk = board.walkable
    gs = board.goal_set

    while q:
        if expanded >= max_expansions or (time.perf_counter() - t0) > time_limit_sec:
            budget_exceeded = True
            break
        (pr, pc), boxes, pushes, path = q.popleft()
        expanded += 1
        for act, dx, dy in DIRS:
            nr, nc = pr + dy, pc + dx
            if (nr, nc) not in walk:
                continue
            if (nr, nc) in boxes:
                br, bc = nr + dy, nc + dx
                if (br, bc) not in walk or (br, bc) in boxes:
                    continue
                if _is_corner_deadlock(board, (br, bc)):
                    pruned += 1
                    continue
                new_boxes = (boxes - {(nr, nc)}) | {(br, bc)}
                new_pushes = pushes + 1
            else:
                new_boxes = boxes
                new_pushes = pushes
            ns = ((nr, nc), new_boxes)
            if ns in visited:
                continue
            visited.add(ns)
            generated += 1
            npath = path + act
            if new_boxes == gs:
                return {
                    "solved": True,
                    "actions": list(npath),
                    "pushes": new_pushes,
                    "expanded_states": expanded,
                    "generated_states": generated,
                    "deadlocks_pruned": pruned,
                    "budget_exceeded": False,
                    "elapsed_sec": round(time.perf_counter() - t0, 6),
                }
            q.append(((nr, nc), new_boxes, new_pushes, npath))

    return {
        "solved": False,
        "actions": [],
        "pushes": 0,
        "expanded_states": expanded,
        "generated_states": generated,
        "deadlocks_pruned": pruned,
        "budget_exceeded": budget_exceeded,
        "elapsed_sec": round(time.perf_counter() - t0, 6),
    }


def solve_tas_astar_deadlock(
    board: Board,
    max_expansions: int = 500000,
    time_limit_sec: float = 30.0,
) -> dict[str, Any]:
    """Exact move-optimal A* (w=1.0) with reverse-push bipartite matching & deadlock pruning."""
    t0 = time.perf_counter()
    dist_per_goal, dead_squares = compute_goal_distances(board)
    gs = board.goal_set
    walk = board.walkable

    def _heuristic(player: tuple[int, int], boxes: frozenset[tuple[int, int]]) -> int:
        if boxes == gs:
            return 0
        b_list = sorted(boxes)
        match = _min_matching_cost(b_list, dist_per_goal)
        if match >= INF:
            return INF
        pr, pc = player
        unplaced = [b for b in b_list if b not in gs]
        if unplaced:
            min_p = min(abs(pr - br) + abs(pc - bc) for br, bc in unplaced)
            walk_lb = max(0, min_p - 1)
        else:
            walk_lb = 0
        return match + walk_lb

    if board.init_boxes == gs:
        return {
            "solved": True,
            "actions": [],
            "pushes": 0,
            "optimal_proven": True,
            "lower_bound_root": 0,
            "expanded_states": 1,
            "generated_states": 1,
            "deadlocks_pruned": 0,
            "dead_squares_count": len(dead_squares),
            "budget_exceeded": False,
            "elapsed_sec": round(time.perf_counter() - t0, 6),
        }

    h0 = _heuristic(board.init_player, board.init_boxes)
    if h0 >= INF:
        return {
            "solved": False,
            "actions": [],
            "pushes": 0,
            "optimal_proven": False,
            "lower_bound_root": -1,
            "expanded_states": 0,
            "generated_states": 0,
            "deadlocks_pruned": 0,
            "dead_squares_count": len(dead_squares),
            "budget_exceeded": False,
            "elapsed_sec": round(time.perf_counter() - t0, 6),
        }

    start_state = (board.init_player, board.init_boxes)
    best_g: dict[tuple[tuple[int, int], frozenset[tuple[int, int]]], tuple[int, int]] = {
        start_state: (0, 0)
    }
    tie = 0
    # Heap key: (f, h, pushes, g, tie, player, boxes, path)
    heap: list[tuple[int, int, int, int, int, tuple[int, int], frozenset[tuple[int, int]], str]] = [
        (h0, h0, 0, 0, tie, board.init_player, board.init_boxes, "")
    ]
    expanded = 0
    generated = 1
    pruned = 0
    budget_exceeded = False

    while heap:
        if expanded >= max_expansions or (time.perf_counter() - t0) > time_limit_sec:
            budget_exceeded = True
            break
        f, h, pushes, g, _, (pr, pc), boxes, path = heapq.heappop(heap)
        state = ((pr, pc), boxes)
        if best_g.get(state, (INF, INF)) < (g, pushes):
            continue
        if boxes == gs:
            return {
                "solved": True,
                "actions": list(path),
                "pushes": pushes,
                "optimal_proven": True,
                "lower_bound_root": h0,
                "expanded_states": expanded,
                "generated_states": generated,
                "deadlocks_pruned": pruned,
                "dead_squares_count": len(dead_squares),
                "budget_exceeded": False,
                "elapsed_sec": round(time.perf_counter() - t0, 6),
            }
        expanded += 1
        for act, dx, dy in DIRS:
            nr, nc = pr + dy, pc + dx
            if (nr, nc) not in walk:
                continue
            if (nr, nc) in boxes:
                br, bc = nr + dy, nc + dx
                if (br, bc) not in walk or (br, bc) in boxes:
                    continue
                if (br, bc) in dead_squares or _is_corner_deadlock(board, (br, bc)):
                    pruned += 1
                    continue
                new_boxes = (boxes - {(nr, nc)}) | {(br, bc)}
                if _has_2x2_freeze_deadlock(board, new_boxes, (br, bc)):
                    pruned += 1
                    continue
                new_pushes = pushes + 1
            else:
                new_boxes = boxes
                new_pushes = pushes
            ng = g + 1
            ns = ((nr, nc), new_boxes)
            prev = best_g.get(ns)
            if prev is not None and prev <= (ng, new_pushes):
                continue
            nh = _heuristic((nr, nc), new_boxes)
            if nh >= INF:
                pruned += 1
                continue
            best_g[ns] = (ng, new_pushes)
            tie += 1
            generated += 1
            heapq.heappush(heap, (ng + nh, nh, new_pushes, ng, tie, (nr, nc), new_boxes, path + act))

    return {
        "solved": False,
        "actions": [],
        "pushes": 0,
        "optimal_proven": False,
        "lower_bound_root": h0,
        "expanded_states": expanded,
        "generated_states": generated,
        "deadlocks_pruned": pruned,
        "dead_squares_count": len(dead_squares),
        "budget_exceeded": budget_exceeded,
        "elapsed_sec": round(time.perf_counter() - t0, 6),
    }


def build_replay_record(
    board: Board,
    agent_id: str,
    solver_name: str,
    solver_res: dict[str, Any],
    repo_path: str | Path,
) -> dict[str, Any]:
    actions = solver_res["actions"]
    r1 = replay_actions(board, actions)
    r2 = replay_actions(board, actions)
    double_ok = (
        r1["determinism_hash"] == r2["determinism_hash"]
        and r1["actions_sha256"] == r2["actions_sha256"]
        and r1["state_sha256"] == r2["state_sha256"]
        and r1["final_score"] == r2["final_score"]
        and r1["frames_or_moves"] == r2["frames_or_moves"]
        and r1["solved"] == r2["solved"]
    )
    if not double_ok:
        raise RuntimeError(f"Double-run determinism mismatch for {board.level_id}/{agent_id}")

    upstream_ok = cross_check_upstream(repo_path, board, actions) if actions else r1["solved"]
    if r1["solved"] and not upstream_ok:
        raise RuntimeError(f"Upstream check failed for {board.level_id}/{agent_id}")

    solved = bool(r1["solved"])
    verified_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    notes = (
        f"level={board.level_id} ({board.source_module}.{board.source_attr}, {board.rows}x{board.cols}, "
        f"{board.num_boxes} boxes), solved={str(solved).lower()}, move_count={r1['move_count']}, "
        f"push_count={r1['push_count']}, blocked={r1['blocked_moves']}, "
        f"expanded={solver_res['expanded_states']}, pruned={solver_res['deadlocks_pruned']}, "
        f"budget_exceeded={str(solver_res.get('budget_exceeded', False)).lower()}, rng_used=false"
    )
    if solver_res.get("optimal_proven"):
        notes += f", optimal_proven=true, lb0={solver_res['lower_bound_root']}"

    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": UPSTREAM_COMMIT_SHORT,
        "level_id": board.level_id,
        "rng_seed": 0,
        "tick_rate_hz": 1,
        "actions": actions,
        "final_score": r1["final_score"],
        "frames_or_moves": r1["frames_or_moves"],
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "determinism_hash": r1["determinism_hash"],
        "agent_id": agent_id,
        "verified_at": verified_at,
        "verified_double_run": True,
        "solved": solved,
        "notes": notes,
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_commit": UPSTREAM_COMMIT,
            "upstream_commit_short": UPSTREAM_COMMIT_SHORT,
            "upstream_license": UPSTREAM_LICENSE,
            "source_module": f"{board.source_module}.py",
            "source_attr": board.source_attr,
            "board_size": f"{board.rows}x{board.cols}",
            "num_boxes": board.num_boxes,
            "solved": solved,
            "upstream_verified": upstream_ok,
            "rng_used": False,
            "move_count": r1["move_count"],
            "push_count": r1["push_count"],
            "blocked_moves": r1["blocked_moves"],
            "on_goal": r1["on_goal"],
            "solver": solver_name,
            "optimal_proven": bool(solver_res.get("optimal_proven", False)),
            "lower_bound_root": solver_res.get("lower_bound_root"),
            "expanded_states": solver_res["expanded_states"],
            "generated_states": solver_res["generated_states"],
            "deadlocks_pruned": solver_res["deadlocks_pruned"],
            "dead_squares_count": solver_res.get("dead_squares_count"),
            "budget_exceeded": bool(solver_res.get("budget_exceeded", False)),
            "solve_elapsed_sec": solver_res["elapsed_sec"],
            "actions_sha256": r1["actions_sha256"],
            "state_sha256": r1["state_sha256"],
            "determinism_hash": r1["determinism_hash"],
            "double_run_match": True,
        },
    }
