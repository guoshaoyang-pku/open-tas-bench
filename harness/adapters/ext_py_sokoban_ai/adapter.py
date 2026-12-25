from __future__ import annotations

import hashlib
import heapq
import json
import sys
import time
from collections import deque
from pathlib import Path
from typing import Any

ACTIONS = ('w', 'a', 's', 'd')
DIRS = {'w': (0, -1), 'a': (-1, 0), 's': (0, 1), 'd': (1, 0)}


def _load_upstream_modules(repo_path: Path):
    rp = str(repo_path.resolve())
    if rp not in sys.path:
        sys.path.insert(0, rp)
    import consts  # type: ignore
    import mapa  # type: ignore
    return consts, mapa


def reduce_score(puzzles: int, moves: int, pushes: int, steps: int, box_on_goal: int) -> int:
    return 50000 * puzzles + 5000 * box_on_goal - 100 * pushes - steps


def canonical_json(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(',', ':'))


def sha256_hex(text: str) -> str:
    return 'sha256:' + hashlib.sha256(text.encode('utf-8')).hexdigest()


class SokobanEnv:
    """Pure-Python wrapper around vlanx/Sokoban-AI's mapa.Map and game.py step rules."""

    def __init__(self, repo_path: str | Path, level_id: str):
        self.repo_path = Path(repo_path)
        self.level_id = str(level_id)
        self.level_path = self.repo_path / 'levels' / f'{self.level_id}.xsb'
        if not self.level_path.exists():
            raise FileNotFoundError(f'Level not found: {self.level_path}')
        self.consts, self.mapa = _load_upstream_modules(self.repo_path)
        self.Tiles = self.consts.Tiles
        self.reset()

    def reset(self) -> dict[str, Any]:
        self.map = self.mapa.Map(str(self.level_path))
        self.steps = 0
        self.moves = 0
        self.pushes = 0
        self.blocked_moves = 0
        self.solved = self.map.completed
        self.goals = frozenset(
            self.map.filter_tiles([self.Tiles.GOAL, self.Tiles.MAN_ON_GOAL, self.Tiles.BOX_ON_GOAL])
        )
        self.walls = frozenset(self.map.filter_tiles([self.Tiles.WALL]))
        self.w = self.map.hor_tiles
        self.h = self.map.ver_tiles
        return self.snapshot()

    def _move_entity(self, cur: tuple[int, int], direction: str) -> bool:
        dx, dy = DIRS[direction]
        ctile = self.map.get_tile(cur)
        npos = (cur[0] + dx, cur[1] + dy)
        if self.map.is_blocked(npos):
            return False
        if self.map.get_tile(npos) in (self.Tiles.BOX, self.Tiles.BOX_ON_GOAL):
            if ctile & self.Tiles.MAN == self.Tiles.MAN:
                if not self._move_entity(npos, direction):
                    return False
            else:
                return False
            self.pushes += 1
        else:
            self.moves += 1
        self.map.set_tile(npos, ctile)
        self.map.clear_tile(cur)
        return True

    def step(self, action: str) -> tuple[dict[str, Any], bool]:
        if action not in DIRS:
            raise ValueError(f'Invalid action {action!r}; expected one of {ACTIONS}')
        self.steps += 1
        ok = self._move_entity(self.map.keeper, action)
        if not ok:
            self.blocked_moves += 1
        self.solved = self.map.completed
        return self.snapshot(), self.solved

    def snapshot(self) -> dict[str, Any]:
        return {
            'step': self.steps,
            'keeper': list(self.map.keeper),
            'boxes': [list(b) for b in self.map.boxes],
            'on_goal': int(self.map.on_goal),
            'moves': int(self.moves),
            'pushes': int(self.pushes),
            'blocked': int(self.blocked_moves),
            'solved': bool(self.solved),
        }

    def final_score(self) -> int:
        puzzles = 1 if self.solved else 0
        return reduce_score(puzzles, self.moves, self.pushes, self.steps, int(self.map.on_goal))


def _precompute_geometry(env: SokobanEnv):
    w, h = env.w, env.h
    walls = set(env.walls)
    goals = sorted(env.goals)
    free_cells = set()
    for y in range(h):
        for x in range(w):
            if (x, y) not in walls:
                free_cells.add((x, y))

    # Reverse push-BFS distance from each goal to every cell (ignores other boxes)
    # A box can be pulled from p to p - d if both p - d (new box) and p - 2d (puller) are free.
    goal_dists: list[dict[tuple[int, int], int]] = []
    alive_cells: set[tuple[int, int]] = set()
    for g in goals:
        dist = {g: 0}
        q = deque([g])
        while q:
            bx, by = q.popleft()
            cd = dist[(bx, by)]
            for dx, dy in DIRS.values():
                prev_box = (bx - dx, by - dy)
                puller = (bx - 2 * dx, by - 2 * dy)
                if prev_box in free_cells and puller in free_cells and prev_box not in dist:
                    dist[prev_box] = cd + 1
                    q.append(prev_box)
        goal_dists.append(dist)
        alive_cells.update(dist.keys())

    dead_squares = free_cells - alive_cells
    return goals, goal_dists, dead_squares, free_cells


def _min_matching_cost(boxes: tuple[tuple[int, int], ...], goal_dists: list[dict[tuple[int, int], int]]) -> int:
    n = len(boxes)
    if n == 0:
        return 0
    INF = 10**9
    # Bitmask DP over goals for exact min-weight bipartite matching (fast for n <= 12)
    cost = [[goal_dists[j].get(boxes[i], INF) for j in range(n)] for i in range(n)]
    if any(min(row) >= INF for row in cost):
        return INF
    size = 1 << n
    dp = [INF] * size
    dp[0] = 0
    for mask in range(size):
        base = dp[mask]
        if base >= INF:
            continue
        i = mask.bit_count()
        if i >= n:
            continue
        row = cost[i]
        for j in range(n):
            if not (mask & (1 << j)):
                c = row[j]
                if c < INF:
                    nm = mask | (1 << j)
                    nv = base + c
                    if nv < dp[nm]:
                        dp[nm] = nv
    return dp[size - 1]


def _heuristic(
    keeper: tuple[int, int],
    boxes: tuple[tuple[int, int], ...],
    goal_set: frozenset[tuple[int, int]],
    goal_dists: list[dict[tuple[int, int], int]],
    add_keeper_lb: bool = True,
) -> int:
    match_lb = _min_matching_cost(boxes, goal_dists)
    if match_lb >= 10**9:
        return 10**9
    if not add_keeper_lb:
        return match_lb
    unplaced = [b for b in boxes if b not in goal_set]
    if not unplaced:
        return 0
    kx, ky = keeper
    kdist = min(abs(kx - bx) + abs(ky - by) for bx, by in unplaced) - 1
    if kdist > 0:
        return match_lb + kdist
    return match_lb


def _is_2x2_deadlock(
    box: tuple[int, int],
    box_set: set[tuple[int, int]],
    walls: frozenset[tuple[int, int]],
    goal_set: frozenset[tuple[int, int]],
) -> bool:
    bx, by = box
    # Check all 4 2x2 squares containing box
    for ox in (-1, 0):
        for oy in (-1, 0):
            cells = [
                (bx + ox, by + oy),
                (bx + ox + 1, by + oy),
                (bx + ox, by + oy + 1),
                (bx + ox + 1, by + oy + 1),
            ]
            blocked_boxes = []
            all_solid = True
            for c in cells:
                if c in walls:
                    continue
                if c in box_set:
                    blocked_boxes.append(c)
                else:
                    all_solid = False
                    break
            if all_solid and blocked_boxes:
                if any(b not in goal_set for b in blocked_boxes):
                    return True
    return False


def solve_astar(
    repo_path: str | Path,
    level_id: str,
    weight: float = 1.0,
    max_expansions: int = 2_000_000,
    time_limit_sec: float = 60.0,
) -> dict[str, Any]:
    """Exact move-optimal A* (weight=1.0) or suboptimal weighted-A* (weight>1.0)."""
    t0 = time.perf_counter()
    env = SokobanEnv(repo_path, level_id)
    goals, goal_dists, dead_squares, free_cells = _precompute_geometry(env)
    goal_set = frozenset(goals)
    walls = env.walls
    init_keeper = env.map.keeper
    init_boxes = tuple(sorted(env.map.boxes))

    h0 = _heuristic(init_keeper, init_boxes, goal_set, goal_dists, add_keeper_lb=(weight == 1.0))
    if init_boxes and set(init_boxes) == goal_set:
        return {
            'solved': True, 'actions': [], 'moves': 0, 'pushes': 0,
            'expanded': 0, 'generated': 0, 'lower_bound_root': 0,
            'optimal_proven': (weight == 1.0), 'elapsed_sec': round(time.perf_counter() - t0, 4),
            'dead_squares': len(dead_squares), 'end_reason': 'already_solved',
        }

    # Priority queue: (f, h, g, tie, keeper, boxes)
    start_state = (init_keeper, init_boxes)
    pq: list[tuple[float, int, int, int, tuple[int, int], tuple[tuple[int, int], ...]]] = []
    heapq.heappush(pq, (weight * h0, h0, 0, 0, init_keeper, init_boxes))
    g_best: dict[tuple[tuple[int, int], tuple[tuple[int, int], ...]], int] = {start_state: 0}
    parent: dict[tuple[tuple[int, int], tuple[tuple[int, int], ...]], tuple[tuple[tuple[int, int], tuple[tuple[int, int], ...]], str] | None] = {start_state: None}
    h_cache: dict[tuple[tuple[int, int], ...], int] = {init_boxes: _min_matching_cost(init_boxes, goal_dists)}

    expanded = 0
    generated = 1
    tie = 1
    solved_state = None
    end_reason = 'exhausted'

    while pq:
        if expanded >= max_expansions:
            end_reason = 'max_expansions'
            break
        if (expanded & 4095) == 0 and (time.perf_counter() - t0) > time_limit_sec:
            end_reason = 'time_limit'
            break

        f, h, g, _, keeper, boxes = heapq.heappop(pq)
        state = (keeper, boxes)
        if g != g_best.get(state, -1):
            continue

        if all(b in goal_set for b in boxes):
            solved_state = state
            end_reason = 'solved'
            break

        expanded += 1
        kx, ky = keeper
        box_set = set(boxes)

        for act in ACTIONS:
            dx, dy = DIRS[act]
            nx, ny = kx + dx, ky + dy
            npos = (nx, ny)
            if npos not in free_cells:
                continue
            if npos in box_set:
                bx2, by2 = nx + dx, ny + dy
                bpos2 = (bx2, by2)
                if bpos2 not in free_cells or bpos2 in box_set:
                    continue
                if bpos2 in dead_squares:
                    continue
                new_box_set = (box_set - {npos}) | {bpos2}
                if _is_2x2_deadlock(bpos2, new_box_set, walls, goal_set):
                    continue
                new_boxes = tuple(sorted(new_box_set))
                bm = h_cache.get(new_boxes)
                if bm is None:
                    bm = _min_matching_cost(new_boxes, goal_dists)
                    h_cache[new_boxes] = bm
                if bm >= 10**9:
                    continue
                if weight == 1.0:
                    # Wait: keeper just stepped onto npos; check min dist to unplaced box
                    unplaced = [b for b in new_boxes if b not in goal_set]
                    if unplaced:
                        kd = min(abs(nx - ux) + abs(ny - uy) for ux, uy in unplaced) - 1
                        nh = bm + (kd if kd > 0 else 0)
                    else:
                        nh = 0
                else:
                    nh = bm
            else:
                new_boxes = boxes
                bm = h_cache.get(new_boxes)
                if bm is None:
                    bm = _min_matching_cost(new_boxes, goal_dists)
                    h_cache[new_boxes] = bm
                if weight == 1.0:
                    unplaced = [b for b in new_boxes if b not in goal_set]
                    if unplaced:
                        kd = min(abs(nx - ux) + abs(ny - uy) for ux, uy in unplaced) - 1
                        nh = bm + (kd if kd > 0 else 0)
                    else:
                        nh = 0
                else:
                    nh = bm

            ng = g + 1
            nstate = (npos, new_boxes)
            if ng < g_best.get(nstate, 10**9):
                g_best[nstate] = ng
                parent[nstate] = (state, act)
                tie += 1
                generated += 1
                nf = ng + weight * nh
                heapq.heappush(pq, (nf, nh, ng, tie, npos, new_boxes))

    actions: list[str] = []
    if solved_state is not None:
        cur = solved_state
        while parent[cur] is not None:
            prev, act = parent[cur]
            actions.append(act)
            cur = prev
        actions.reverse()

    elapsed = round(time.perf_counter() - t0, 4)
    return {
        'solved': solved_state is not None,
        'actions': actions,
        'moves': len(actions),
        'expanded': expanded,
        'generated': generated,
        'lower_bound_root': int(h0),
        'optimal_proven': (solved_state is not None and weight == 1.0),
        'weight': weight,
        'elapsed_sec': elapsed,
        'dead_squares': len(dead_squares),
        'end_reason': end_reason,
    }


def replay_and_hash(repo_path: str | Path, level_id: str, actions: list[str]) -> dict[str, Any]:
    env = SokobanEnv(repo_path, level_id)
    trace = [env.snapshot()]
    for act in actions:
        snap, _ = env.step(act)
        trace.append(snap)
    det_hash = sha256_hex(canonical_json(trace))
    act_hash = sha256_hex(canonical_json(actions))
    return {
        'level_id': level_id,
        'solved': bool(env.solved),
        'steps': int(env.steps),
        'moves': int(env.moves),
        'pushes': int(env.pushes),
        'blocked_moves': int(env.blocked_moves),
        'on_goal': int(env.map.on_goal),
        'num_boxes': len(env.goals),
        'final_score': int(env.final_score()),
        'determinism_hash': det_hash,
        'actions_sha256': act_hash,
        'trace': trace,
    }
