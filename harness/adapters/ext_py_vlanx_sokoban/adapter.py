"""Headless open-tas-bench adapter for vlanx/Sokoban-AI (MIT, commit 33cd68b).

Wraps upstream ``Game`` (``game.py``) and ``Map`` (``mapa.py``) directly without
``server.py`` sockets, ``viewer.py``, or ``asyncio.sleep``.
"""
from __future__ import annotations

import collections
import hashlib
import heapq
import json
import os
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

GAME_ID = "ext_py_vlanx_sokoban"
UPSTREAM_REPO = "vlanx/Sokoban-AI"
UPSTREAM_URL = "https://github.com/vlanx/Sokoban-AI"
COMMIT_SHA = "33cd68b573d52f4983b6cddc1eeff353376e642e"
COMMIT_SHORT = "33cd68b"
LICENSE = "MIT"
METRIC_LABEL = "moves_to_solve"

DIRS = (
    ("w", 0, -1),
    ("s", 0, 1),
    ("a", -1, 0),
    ("d", 1, 0),
)
DIR_DELTA = {k: (dx, dy) for k, dx, dy in DIRS}

CURATED_LEVELS: list[dict[str, str]] = [
    {"level_id": "easy_001_corner_2box", "file": "1.xsb", "difficulty": "easy", "note": "2 boxes, 6x7 corner swap"},
    {"level_id": "easy_002_pocket_2box", "file": "2.xsb", "difficulty": "easy", "note": "2 boxes, 7x6 open pocket"},
    {"level_id": "medium_011_stacked_3box", "file": "11.xsb", "difficulty": "medium", "note": "3 boxes, 6x7 stacked room"},
    {"level_id": "medium_016_line_3box", "file": "16.xsb", "difficulty": "medium", "note": "3 boxes, 7x6 tight line"},
    {"level_id": "medium_049_corridor_4box", "file": "49.xsb", "difficulty": "medium", "note": "4 boxes, 6x8 symmetric corridor (2 pre-placed)"},
    {"level_id": "hard_050_tunnel_4box", "file": "50.xsb", "difficulty": "hard", "note": "4 boxes, 9x6 horizontal tunnel (3 pre-placed)"},
    {"level_id": "hard_063_zipper_5box", "file": "63.xsb", "difficulty": "hard", "note": "5 boxes, 6x10 vertical zipper shaft"},
    {"level_id": "expert_092_checker_6box", "file": "92.xsb", "difficulty": "expert", "note": "6 boxes, 7x8 checkerboard arena"},
]


def _sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def _import_upstream(upstream_dir: Path):
    """Import upstream consts, mapa, and game cleanly from upstream_dir."""
    u_str = str(upstream_dir.resolve())
    if u_str not in sys.path:
        sys.path.insert(0, u_str)
    import consts  # type: ignore
    import mapa  # type: ignore
    import game  # type: ignore
    return consts, mapa, game


class VlanxSokobanShim:
    """Synchronous headless shim wrapping upstream Game and Map without sockets."""

    def __init__(self, upstream_dir: str | Path, level_file: str, timeout: int = 10000):
        self.upstream_dir = Path(upstream_dir).resolve()
        self.level_file = level_file
        self.level_path = self.upstream_dir / "levels" / level_file
        if not self.level_path.exists():
            raise FileNotFoundError(f"Level file not found: {self.level_path}")

        self.consts, self.mapa, self.game_mod = _import_upstream(self.upstream_dir)
        self.timeout = timeout
        self.invalid_moves = 0
        self.map_sha256 = "sha256:" + hashlib.sha256(self.level_path.read_bytes()).hexdigest()

        prev_cwd = os.getcwd()
        try:
            # Game.__init__ calls next_level(self.level) which reads levels/<level>.xsb
            os.chdir(self.upstream_dir)
            level_num = 1
            self.game = self.game_mod.Game(level=level_num, timeout=timeout, player="tas")
            # Override map with exact requested .xsb file (supports non-numeric stems too).
            self.game.map = self.mapa.Map(str(self.level_path))
            self.game.level = level_file
            self.game.puzzles = 0
            self.game._step = 0
            self.game._total_steps = 0
            self.game._moves = 0
            self.game._pushes = 0
            self.game._papertrail = ""
            self.game._lastkeypress = ""
        finally:
            os.chdir(prev_cwd)

        self.total_boxes = len(self.game.map.boxes)
        self.width, self.height = self.game.map.size

    @property
    def solved(self) -> bool:
        return bool(self.game.map.completed)

    def step(self, action: str) -> dict[str, Any]:
        if action not in DIR_DELTA:
            raise ValueError(f"Invalid action '{action}', expected one of w/a/s/d")
        self.game.keypress(action)
        self.game._step += 1
        moved = self.game.move(self.game.map.keeper, action)
        if not moved:
            self.invalid_moves += 1
        self.game._papertrail += action
        self.game._lastkeypress = ""
        return {
            "moved": moved,
            "solved": self.solved,
            "step": self.game._step,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_file": self.level_file,
            "keeper": list(self.game.map.keeper),
            "boxes": sorted([list(b) for b in self.game.map.boxes]),
            "boxes_on_goal": int(self.game.map.on_goal),
            "total_boxes": self.total_boxes,
            "moves": int(self.game._moves),
            "pushes": int(self.game._pushes),
            "steps": int(self.game._step),
            "invalid_moves": int(self.invalid_moves),
            "solved": self.solved,
        }

    def replay(self, actions: list[str]) -> dict[str, Any]:
        for act in actions:
            self.step(act)
            if self.solved:
                break
        snap = self.snapshot()
        snap["actions_count"] = len(actions)
        snap["upstream_reduce_score"] = int(
            self.game_mod.reduce_score(
                1 if self.solved else 0,
                self.game._moves,
                self.game._pushes,
                self.game._step,
                self.game.map.on_goal,
            )
        )
        return snap


def verify_update_keeper_transition(upstream_dir: str | Path, level_file: str, actions: list[str]) -> bool:
    """Confirm unmodified Game.update_keeper() reports NEW_MAP when replaying a winning action list."""
    u_dir = Path(upstream_dir).resolve()
    consts, mapa, game_mod = _import_upstream(u_dir)
    prev_cwd = os.getcwd()
    try:
        os.chdir(u_dir)
        g = game_mod.Game(level=1, timeout=max(10000, len(actions) + 10), player="verify")
        g.map = mapa.Map(str(u_dir / "levels" / level_file))
        g.level = 1
        g._step = 0
        g._moves = 0
        g._pushes = 0
        g._papertrail = ""
        g._lastkeypress = ""
        for idx, act in enumerate(actions):
            g.keypress(act)
            status = g.update_keeper()
            if status == consts.GameStatus.NEW_MAP:
                return idx == len(actions) - 1
        return False
    finally:
        os.chdir(prev_cwd)


@dataclass
class StaticBoard:
    width: int
    height: int
    walls: frozenset[tuple[int, int]]
    goals: frozenset[tuple[int, int]]
    start_keeper: tuple[int, int]
    start_boxes: frozenset[tuple[int, int]]
    dead_squares: frozenset[tuple[int, int]]
    min_goal_dist: dict[tuple[int, int], int]


def parse_board_from_map(m) -> StaticBoard:
    w, h = m.size
    walls: set[tuple[int, int]] = set()
    goals: set[tuple[int, int]] = set()
    boxes: set[tuple[int, int]] = set()
    keeper: tuple[int, int] | None = None

    for y in range(h):
        for x in range(w):
            t = int(m.get_tile((x, y)))
            if t == 8:  # WALL
                walls.add((x, y))
            if t & 1:  # GOAL bit
                goals.add((x, y))
            if t & 4:  # BOX bit
                boxes.add((x, y))
            if t & 2:  # MAN bit
                keeper = (x, y)

    assert keeper is not None, "No keeper found on board"

    # Reverse-pull BFS from goals to compute exact single-box push distance lower bound
    # and provably dead non-goal squares.
    min_dist: dict[tuple[int, int], int] = {g: 0 for g in goals}
    q = collections.deque(goals)
    while q:
        bx, by = q.popleft()
        d = min_dist[(bx, by)]
        for _, dx, dy in DIRS:
            # Pulling box from (bx-dx, by-dy) to (bx, by) requires player standing at (bx-2*dx, by-2*dy)
            # Wait: pull from prev=(bx+dx, by+dy) -> box pushed in (-dx,-dy), player stood at (bx+2*dx, by+2*dy)
            px, py = bx + dx, by + dy
            kx, ky = bx + 2 * dx, by + 2 * dy
            if 0 <= px < w and 0 <= py < h and (px, py) not in walls:
                if 0 <= kx < w and 0 <= ky < h and (kx, ky) not in walls:
                    if (px, py) not in min_dist:
                        min_dist[(px, py)] = d + 1
                        q.append((px, py))

    dead = frozenset(
        (x, y)
        for y in range(h)
        for x in range(w)
        if (x, y) not in walls and (x, y) not in min_dist
    )
    return StaticBoard(
        width=w,
        height=h,
        walls=frozenset(walls),
        goals=frozenset(goals),
        start_keeper=keeper,
        start_boxes=frozenset(boxes),
        dead_squares=dead,
        min_goal_dist=min_dist,
    )


def _is_2x2_deadlock(board: StaticBoard, boxes: frozenset[tuple[int, int]], bx: int, by: int) -> bool:
    """Sound 2x2 block deadlock check around newly pushed box (bx, by)."""
    for ox in (-1, 0):
        for oy in (-1, 0):
            cells = [
                (bx + ox, by + oy),
                (bx + ox + 1, by + oy),
                (bx + ox, by + oy + 1),
                (bx + ox + 1, by + oy + 1),
            ]
            has_unplaced_box = False
            all_blocked = True
            for c in cells:
                if c in board.walls:
                    continue
                if c in boxes:
                    if c not in board.goals:
                        has_unplaced_box = True
                    continue
                all_blocked = False
                break
            if all_blocked and has_unplaced_box:
                return True
    return False


def _reachable_walks(
    board: StaticBoard,
    keeper: tuple[int, int],
    boxes: frozenset[tuple[int, int]],
) -> dict[tuple[int, int], str]:
    """BFS returning shortest walk string from keeper to every reachable empty cell."""
    seen: dict[tuple[int, int], str] = {keeper: ""}
    q = collections.deque([keeper])
    w, h = board.width, board.height
    walls = board.walls
    while q:
        cx, cy = q.popleft()
        path = seen[(cx, cy)]
        for k, dx, dy in DIRS:
            nx, ny = cx + dx, cy + dy
            if 0 <= nx < w and 0 <= ny < h and (nx, ny) not in walls and (nx, ny) not in boxes:
                if (nx, ny) not in seen:
                    seen[(nx, ny)] = path + k
                    q.append((nx, ny))
    return seen


def _heuristic(board: StaticBoard, boxes: frozenset[tuple[int, int]]) -> int:
    h = 0
    dist = board.min_goal_dist
    for b in boxes:
        d = dist.get(b)
        if d is None:
            return 10**9
        h += d
    return h


def solve_push_astar(
    board: StaticBoard,
    mode: str = "optimal_moves",
    max_expansions: int = 200000,
    timeout_s: float = 15.0,
) -> dict[str, Any]:
    """Push-macro A* / greedy solver.

    mode == 'optimal_moves': admissible f = g_moves + sum(min_push_dist), tie-break by g_pushes.
                             Provably optimal minimum total moves!
    mode == 'baseline_greedy': greedy best-first h-only (weighted w=10, no deadlock 2x2 check,
                               small expansion budget) to represent a non-optimal baseline.
    """
    t0 = time.perf_counter()
    start_boxes = board.start_boxes
    start_keeper = board.start_keeper
    goals = board.goals
    w, h_grid = board.width, board.height
    walls = board.walls
    dead = board.dead_squares

    if start_boxes == goals:
        return {
            "solved": True,
            "actions": [],
            "moves": 0,
            "pushes": 0,
            "expanded_nodes": 0,
            "exact_optimal": mode == "optimal_moves",
            "elapsed_ms": round((time.perf_counter() - t0) * 1000, 3),
            "best_boxes_on_goal": len(start_boxes & goals),
        }

    # Canonical state: (min_reachable_keeper, boxes_frozenset)
    # Using exact keeper position for optimal_moves reconstruction? No, because walk cost
    # from the canonical keeper differs! So for exact move-optimality we key by (keeper, boxes)
    # so g_moves is exact; for baseline_greedy we key by (min_reach_keeper, boxes).
    h0 = _heuristic(board, start_boxes)
    start_key = (start_keeper, start_boxes)
    if mode == "optimal_moves":
        pq: list[tuple[int, int, int, int, tuple[int, int], frozenset[tuple[int, int]]]] = [
            (h0, 0, 0, 0, start_keeper, start_boxes)
        ]
    else:
        pq = [(h0 * 100, 0, 0, 0, start_keeper, start_boxes)]

    best_g: dict[tuple[tuple[int, int], frozenset[tuple[int, int]]], tuple[int, int]] = {
        start_key: (0, 0)
    }
    parent: dict[
        tuple[tuple[int, int], frozenset[tuple[int, int]]],
        tuple[tuple[tuple[int, int], frozenset[tuple[int, int]]] | None, str],
    ] = {start_key: (None, "")}

    expanded = 0
    counter = 0
    best_on_goal = len(start_boxes & goals)
    best_partial_key = start_key
    best_partial_h = h0

    while pq:
        if expanded >= max_expansions or (time.perf_counter() - t0) > timeout_s:
            break
        _, g_moves, g_pushes, _, keeper, boxes = heapq.heappop(pq)

        cur_key = (keeper, boxes)

        recorded = best_g.get(cur_key)
        if recorded is None or (g_moves, g_pushes) > recorded:
            continue

        if boxes == goals:
            # Reconstruct exact move string
            chunks: list[str] = []
            node: tuple[tuple[int, int], frozenset[tuple[int, int]]] | None = cur_key
            while node is not None:
                pnode, seg = parent[node]
                if seg:
                    chunks.append(seg)
                node = pnode
            chunks.reverse()
            action_str = "".join(chunks)
            return {
                "solved": True,
                "actions": list(action_str),
                "moves": len(action_str),
                "pushes": g_pushes,
                "expanded_nodes": expanded,
                "exact_optimal": mode == "optimal_moves",
                "elapsed_ms": round((time.perf_counter() - t0) * 1000, 3),
                "best_boxes_on_goal": len(boxes & goals),
            }

        expanded += 1
        walks = _reachable_walks(board, keeper, boxes)

        for bx, by in sorted(boxes):
            for k, dx, dy in DIRS:
                px, py = bx - dx, by - dy  # player stands here to push
                nbx, nby = bx + dx, by + dy  # box moves here
                if (px, py) not in walks:
                    continue
                if not (0 <= nbx < w and 0 <= nby < h_grid):
                    continue
                if (nbx, nby) in walls or (nbx, nby) in boxes:
                    continue
                if mode == "optimal_moves" and (nbx, nby) in dead:
                    continue

                new_boxes = (boxes - {(bx, by)}) | {(nbx, nby)}
                if mode == "optimal_moves" and _is_2x2_deadlock(board, new_boxes, nbx, nby):
                    continue

                nh = _heuristic(board, new_boxes)
                if nh >= 10**8:
                    continue

                walk_seg = walks[(px, py)]
                seg = walk_seg + k
                ng_moves = g_moves + len(seg)
                ng_pushes = g_pushes + 1
                new_keeper = (bx, by)

                nkey = (new_keeper, new_boxes)

                prev_best = best_g.get(nkey)
                if prev_best is None or (ng_moves, ng_pushes) < prev_best:
                    best_g[nkey] = (ng_moves, ng_pushes)
                    parent[nkey] = (cur_key, seg)
                    on_goal = len(new_boxes & goals)
                    if (on_goal, -nh) > (best_on_goal, -best_partial_h):
                        best_on_goal = on_goal
                        best_partial_h = nh
                        best_partial_key = nkey
                    counter += 1
                    if mode == "optimal_moves":
                        prio = ng_moves + nh
                    else:
                        # Greedy heuristic-heavy priority for non-optimal baseline
                        prio = nh * 100 + ng_pushes
                    heapq.heappush(pq, (prio, ng_moves, ng_pushes, counter, new_keeper, new_boxes))

    # Budget/timeout exhausted: reconstruct best partial trajectory honestly
    chunks = []
    node = best_partial_key
    while node is not None:
        pnode, seg = parent[node]
        if seg:
            chunks.append(seg)
        node = pnode
    chunks.reverse()
    action_str = "".join(chunks)
    return {
        "solved": False,
        "actions": list(action_str),
        "moves": len(action_str),
        "pushes": best_g[best_partial_key][1],
        "expanded_nodes": expanded,
        "exact_optimal": False,
        "elapsed_ms": round((time.perf_counter() - t0) * 1000, 3),
        "best_boxes_on_goal": best_on_goal,
    }


def compute_hashes(
    level_id: str,
    actions: list[str],
    state_snap: dict[str, Any],
    rng_seed: int = 0,
) -> tuple[str, str, str]:
    actions_sha = _sha256_json(actions)
    state_sha = _sha256_json(state_snap)
    det_payload = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": rng_seed,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "moves": state_snap["moves"],
        "pushes": state_snap["pushes"],
        "solved": state_snap["solved"],
    }
    det_hash = _sha256_json(det_payload)
    return det_hash, actions_sha, state_sha


def double_run_verify(
    upstream_dir: str | Path,
    level_id: str,
    level_file: str,
    actions: list[str],
    rng_seed: int = 0,
) -> tuple[bool, dict[str, Any], str, str, str]:
    env1 = VlanxSokobanShim(upstream_dir, level_file)
    snap1 = env1.replay(actions)
    d1, a1, s1 = compute_hashes(level_id, actions, snap1, rng_seed)

    env2 = VlanxSokobanShim(upstream_dir, level_file)
    snap2 = env2.replay(actions)
    d2, a2, s2 = compute_hashes(level_id, actions, snap2, rng_seed)

    ok = (d1 == d2) and (a1 == a2) and (s1 == s2) and (snap1 == snap2)
    return ok, snap1, d1, a1, s1
