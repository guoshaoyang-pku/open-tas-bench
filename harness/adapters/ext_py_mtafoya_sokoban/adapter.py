"""Headless open-tas-bench adapter for mtafoya-web/sokoban (MIT, commit 79c534b2fe).

Wraps upstream ``game.Board``, ``game.Rules``, ``driver.try_move``, and
``driver.goal_test`` directly (pure Python 3.10.12 stdlib, zero RNG/clock/DOM).
"""
from __future__ import annotations

import collections
import copy
import hashlib
import heapq
import json
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

GAME_ID = "ext_py_mtafoya_sokoban"
UPSTREAM_REPO = "mtafoya-web/sokoban"
UPSTREAM_URL = "https://github.com/mtafoya-web/sokoban"
COMMIT_SHA = "79c534b2fe567aa67984a4d6b4c3bd8397352ea4"
COMMIT_SHORT = "79c534b2fe"
LICENSE = "MIT"
METRIC_LABEL = "moves_to_solve"

# Action characters -> upstream (d_row, d_col) direction tuples
DIRS = (
    ("U", -1, 0),
    ("D", 1, 0),
    ("L", 0, -1),
    ("R", 0, 1),
)
DIR_MAP = {k: (dr, dc) for k, dr, dc in DIRS}

# Curated 8-level suite across 4 difficulty tiers.
# Note: upstream repo bundles 1 preset board in game.Board.__fillBoard().
# Levels 2-8 are curated Sokoban layouts instantiated as game.Board objects
# and executed strictly through upstream driver.try_move & driver.goal_test.
CURATED_LEVELS: list[dict[str, Any]] = [
    {
        "level_id": "easy_001_upstream_preset_2box",
        "difficulty": "easy",
        "source": "upstream_game_Board_preset",
        "note": "Exact upstream game.Board.__fillBoard() preset (6x9, 2 boxes)",
        "grid": None,
    },
    {
        "level_id": "easy_002_alcove_2box",
        "difficulty": "easy",
        "source": "adapter_curated",
        "note": "6x7, 2 boxes, corner alcove maneuver",
        "grid": [
            "#######",
            "#  .  #",
            "# $#$ #",
            "#  @  #",
            "#  .  #",
            "#######",
        ],
    },
    {
        "level_id": "medium_003_split_3box",
        "difficulty": "medium",
        "source": "adapter_curated",
        "note": "7x7, 3 boxes, split room staging",
        "grid": [
            "#######",
            "# . . #",
            "# $ $ #",
            "#  #  #",
            "#  $. #",
            "#  @  #",
            "#######",
        ],
    },
    {
        "level_id": "medium_004_corridor_3box",
        "difficulty": "medium",
        "source": "adapter_curated",
        "note": "7x8, 3 boxes, narrow corridor ordering",
        "grid": [
            "########",
            "#   .  #",
            "# $#$ .#",
            "#  $   #",
            "#  @ . #",
            "#      #",
            "########",
        ],
    },
    {
        "level_id": "hard_005_chamber_4box",
        "difficulty": "hard",
        "source": "adapter_curated",
        "note": "7x8, 4 boxes, central chamber sorting",
        "grid": [
            "########",
            "#  . . #",
            "#  $ $ #",
            "#  #@# #",
            "#  $ $ #",
            "#  . . #",
            "########",
        ],
    },
    {
        "level_id": "hard_006_cross_4box",
        "difficulty": "hard",
        "source": "adapter_curated",
        "note": "8x9, 4 boxes, cross-pillar routing",
        "grid": [
            "#########",
            "#   .   #",
            "#  $#$  #",
            "# . # . #",
            "#  $@$  #",
            "#   #   #",
            "#   .   #",
            "#########",
        ],
    },
    {
        "level_id": "expert_007_hall_5box",
        "difficulty": "expert",
        "source": "adapter_curated",
        "note": "8x9, 5 boxes, tight symmetric hall",
        "grid": [
            "#########",
            "# . . . #",
            "#  $$$  #",
            "#  #@#  #",
            "# $ . $ #",
            "#   .   #",
            "#       #",
            "#########",
        ],
    },
    {
        "level_id": "expert_008_gallery_5box",
        "difficulty": "expert",
        "source": "adapter_curated",
        "note": "8x10, 5 boxes, twin-pillar gallery",
        "grid": [
            "##########",
            "# .  . . #",
            "#  $ $   #",
            "# # @ #  #",
            "#  $ $ $ #",
            "# .   .  #",
            "#        #",
            "##########",
        ],
    },
]


def _sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def _import_upstream(upstream_dir: Path):
    u_str = str(upstream_dir.resolve())
    if u_str not in sys.path:
        sys.path.insert(0, u_str)
    import game  # type: ignore
    import driver  # type: ignore
    return game, driver


def _grid_to_board(game_mod: Any, grid: list[str] | None):
    if grid is None:
        return game_mod.Board()
    char_map = {
        " ": game_mod.BLANK,
        "#": game_mod.WALL,
        "$": game_mod.BOX,
        "@": game_mod.KEEPER,
        ".": game_mod.GOAL,
        "*": game_mod.BOXPLUSGOAL,
        "+": game_mod.KEEPERPLUSGOAL,
    }
    rows = len(grid)
    cols = max(len(r) for r in grid)
    mat: list[list[int]] = []
    goals: list[tuple[int, int]] = []
    keeper: tuple[int, int] | None = None
    for r, line in enumerate(grid):
        row_vals: list[int] = []
        for c in range(cols):
            ch = line[c] if c < len(line) else " "
            val = char_map[ch]
            row_vals.append(val)
            if val in (game_mod.GOAL, game_mod.BOXPLUSGOAL, game_mod.KEEPERPLUSGOAL):
                goals.append((r, c))
            if val in (game_mod.KEEPER, game_mod.KEEPERPLUSGOAL):
                keeper = (r, c)
        mat.append(row_vals)
    if keeper is None:
        raise ValueError("Grid has no keeper (@/+)")
    b = game_mod.Board.__new__(game_mod.Board)
    b.rows = rows
    b.cols = cols
    b.board = mat
    b.goals = goals
    b.keeper = keeper
    return b


def _render_board(game_mod: Any, b: Any) -> list[str]:
    return ["".join(game_mod.hashmap[v] for v in row) for row in b.board]


class MtafoyaSokobanShim:
    """Synchronous headless shim wrapping upstream game.Board + driver.try_move."""

    def __init__(self, upstream_dir: str | Path, level_spec: dict[str, Any]):
        self.upstream_dir = Path(upstream_dir).resolve()
        self.level_spec = level_spec
        self.game_mod, self.driver_mod = _import_upstream(self.upstream_dir)
        self.state = _grid_to_board(self.game_mod, level_spec["grid"])
        self.init_grid = _render_board(self.game_mod, self.state)
        self.map_sha256 = _sha256_json(self.init_grid)
        self.moves = 0
        self.pushes = 0
        self.invalid_moves = 0
        self.total_boxes = len(self.state.goals)

    @property
    def solved(self) -> bool:
        return bool(self.driver_mod.goal_test(self.state))

    def _box_set(self) -> set[tuple[int, int]]:
        res: set[tuple[int, int]] = set()
        for r in range(self.state.rows):
            for c in range(self.state.cols):
                v = self.state.board[r][c]
                if v in (self.game_mod.BOX, self.game_mod.BOXPLUSGOAL):
                    res.add((r, c))
        return res

    def step(self, action: str) -> dict[str, Any]:
        if action not in DIR_MAP:
            raise ValueError(f"Invalid action '{action}', expected one of U/D/L/R")
        d = DIR_MAP[action]
        prev_boxes = self._box_set()
        nxt = self.driver_mod.try_move(copy.deepcopy(self.state), d)
        self.moves += 1
        if nxt is None:
            self.invalid_moves += 1
            return {"moved": False, "pushed": False, "solved": self.solved}
        self.state = nxt
        new_boxes = self._box_set()
        pushed = new_boxes != prev_boxes
        if pushed:
            self.pushes += 1
        return {"moved": True, "pushed": pushed, "solved": self.solved}

    def replay(self, actions: list[str]) -> dict[str, Any]:
        for act in actions:
            self.step(act)
        return self.snapshot()

    def snapshot(self) -> dict[str, Any]:
        boxes_on_goal = sum(
            1 for r, c in self.state.goals if self.state.board[r][c] == self.game_mod.BOXPLUSGOAL
        )
        return {
            "level_id": self.level_spec["level_id"],
            "rows": self.state.rows,
            "cols": self.state.cols,
            "keeper": list(self.state.keeper),
            "board": _render_board(self.game_mod, self.state),
            "total_boxes": self.total_boxes,
            "boxes_on_goal": boxes_on_goal,
            "solved": self.solved,
            "moves": self.moves,
            "pushes": self.pushes,
            "invalid_moves": self.invalid_moves,
        }


@dataclass(frozen=True)
class StaticBoard:
    rows: int
    cols: int
    walls: frozenset[tuple[int, int]]
    goals: frozenset[tuple[int, int]]
    goal_list: tuple[tuple[int, int], ...]
    init_keeper: tuple[int, int]
    init_boxes: frozenset[tuple[int, int]]
    dead_squares: frozenset[tuple[int, int]]
    goal_push_dist: tuple[dict[tuple[int, int], int], ...]


def _build_static_board(game_mod: Any, board: Any) -> StaticBoard:
    walls: set[tuple[int, int]] = set()
    goals: set[tuple[int, int]] = set(board.goals)
    init_boxes: set[tuple[int, int]] = set()
    for r in range(board.rows):
        for c in range(board.cols):
            v = board.board[r][c]
            if v == game_mod.WALL:
                walls.add((r, c))
            elif v in (game_mod.BOX, game_mod.BOXPLUSGOAL):
                init_boxes.add((r, c))
    goal_list = tuple(sorted(goals))
    wall_f = frozenset(walls)

    # Reverse-pull BFS from each goal to compute exact lower-bound push distance
    # ignoring other boxes (strictly admissible for both pushes and keeper moves).
    goal_push_dist: list[dict[tuple[int, int], int]] = []
    alive: set[tuple[int, int]] = set()
    for g in goal_list:
        dist: dict[tuple[int, int], int] = {g: 0}
        q = collections.deque([g])
        while q:
            br, bc = q.popleft()
            d0 = dist[(br, bc)]
            for _, dr, dc in DIRS:
                # Box could have been pushed from (br - dr, bc - dc) with keeper at (br - 2*dr, bc - 2*dc)
                pr, pc = br - dr, bc - dc
                kr, kc = br - 2 * dr, bc - 2 * dc
                if (pr, pc) in wall_f or (kr, kc) in wall_f:
                    continue
                if not (0 <= pr < board.rows and 0 <= pc < board.cols):
                    continue
                if not (0 <= kr < board.rows and 0 <= kc < board.cols):
                    continue
                if (pr, pc) not in dist:
                    dist[(pr, pc)] = d0 + 1
                    q.append((pr, pc))
        goal_push_dist.append(dist)
        alive.update(dist.keys())

    dead_squares = frozenset(
        (r, c)
        for r in range(board.rows)
        for c in range(board.cols)
        if (r, c) not in wall_f and (r, c) not in alive
    )

    return StaticBoard(
        rows=board.rows,
        cols=board.cols,
        walls=wall_f,
        goals=frozenset(goals),
        goal_list=goal_list,
        init_keeper=board.keeper,
        init_boxes=frozenset(init_boxes),
        dead_squares=dead_squares,
        goal_push_dist=tuple(goal_push_dist),
    )


def _is_2x2_deadlock(sb: StaticBoard, boxes: frozenset[tuple[int, int]], br: int, bc: int) -> bool:
    for dr in (-1, 0):
        for dc in (-1, 0):
            cells = (
                (br + dr, bc + dc),
                (br + dr, bc + dc + 1),
                (br + dr + 1, bc + dc),
                (br + dr + 1, bc + dc + 1),
            )
            has_non_goal_box = False
            all_solid = True
            for cell in cells:
                if cell in sb.walls:
                    continue
                if cell in boxes:
                    if cell not in sb.goals:
                        has_non_goal_box = True
                else:
                    all_solid = False
                    break
            if all_solid and has_non_goal_box:
                return True
    return False


def _heuristic_matching(sb: StaticBoard, boxes: frozenset[tuple[int, int]], cache: dict[Any, int]) -> int:
    key = tuple(sorted(boxes))
    cached = cache.get(key)
    if cached is not None:
        return cached
    n = len(key)
    m = len(sb.goal_list)
    if n == 0:
        return 0
    # Build cost matrix (n x m)
    costs = [[sb.goal_push_dist[j].get(key[i], 10**9) for j in range(m)] for i in range(n)]
    # Exact min-cost bipartite matching via bitmask DP (n <= m, small n)
    INF = 10**9
    dp = [INF] * (1 << m)
    dp[0] = 0
    for i in range(n):
        ndp = [INF] * (1 << m)
        row_c = costs[i]
        for mask in range(1 << m):
            base = dp[mask]
            if base >= INF:
                continue
            for j in range(m):
                if not (mask & (1 << j)):
                    cj = row_c[j]
                    if cj < INF:
                        nm = mask | (1 << j)
                        nv = base + cj
                        if nv < ndp[nm]:
                            ndp[nm] = nv
        dp = ndp
    ans = min(dp)
    cache[key] = ans
    return ans


def _bfs_walks(sb: StaticBoard, keeper: tuple[int, int], boxes: frozenset[tuple[int, int]]) -> dict[tuple[int, int], str]:
    walks: dict[tuple[int, int], str] = {keeper: ""}
    q = collections.deque([keeper])
    while q:
        r, c = q.popleft()
        path = walks[(r, c)]
        for ch, dr, dc in DIRS:
            nr, nc = r + dr, c + dc
            if (nr, nc) in sb.walls or (nr, nc) in boxes or (nr, nc) in walks:
                continue
            if not (0 <= nr < sb.rows and 0 <= nc < sb.cols):
                continue
            walks[(nr, nc)] = path + ch
            q.append((nr, nc))
    return walks


def solve_sokoban(
    upstream_dir: str | Path,
    level_spec: dict[str, Any],
    mode: str = "optimal_moves",
    max_expansions: int = 120000,
    max_seconds: float = 20.0,
) -> dict[str, Any]:
    """Deterministic push-macro search for Sokoban.

    - ``optimal_moves``: Exact move-optimal A* (f = g_moves + h_min_push_match),
      reverse-pull dead-square pruning, and sound 2x2 deadlock pruning.
    - ``greedy_baseline``: Greedy weighted best-first push search
      (f = 100 * h_min_push_match + g_pushes), no 2x2 or dead-square pruning.
    """
    t0 = time.perf_counter()
    game_mod, _ = _import_upstream(Path(upstream_dir).resolve())
    board = _grid_to_board(game_mod, level_spec["grid"])
    sb = _build_static_board(game_mod, board)

    h_cache: dict[Any, int] = {}
    start_key = (sb.init_keeper, sb.init_boxes)
    start_h = _heuristic_matching(sb, sb.init_boxes, h_cache)
    best_g: dict[tuple[tuple[int, int], frozenset[tuple[int, int]]], tuple[int, int]] = {start_key: (0, 0)}
    parent: dict[tuple[tuple[int, int], frozenset[tuple[int, int]]], tuple[Any, str]] = {start_key: (None, "")}

    counter = 0
    init_prio = start_h if mode == "optimal_moves" else start_h * 100
    pq: list[tuple[int, int, int, int, tuple[int, int], frozenset[tuple[int, int]]]] = [
        (init_prio, 0, 0, counter, sb.init_keeper, sb.init_boxes)
    ]

    expanded = 0
    budget_exceeded = False
    best_partial_key = start_key
    best_on_goal = len(sb.init_boxes & sb.goals)
    best_partial_h = start_h

    while pq:
        if expanded >= max_expansions or (time.perf_counter() - t0) >= max_seconds:
            budget_exceeded = True
            break
        _, g_moves, g_pushes, _, keeper, boxes = heapq.heappop(pq)
        cur_key = (keeper, boxes)
        recorded = best_g.get(cur_key)
        if recorded is not None and (g_moves, g_pushes) > recorded:
            continue

        if boxes == sb.goals:
            chunks: list[str] = []
            node: Any = cur_key
            while node is not None:
                pnode, seg = parent[node]
                if seg:
                    chunks.append(seg)
                node = pnode
            chunks.reverse()
            action_str = "".join(chunks)
            return {
                "solved": True,
                "budget_exceeded": False,
                "actions": list(action_str),
                "moves": len(action_str),
                "pushes": g_pushes,
                "expanded_nodes": expanded,
                "exact_optimal": (mode == "optimal_moves"),
                "elapsed_ms": round((time.perf_counter() - t0) * 1000, 3),
                "best_boxes_on_goal": len(sb.goals),
            }

        expanded += 1
        walks = _bfs_walks(sb, keeper, boxes)
        for br, bc in sorted(boxes):
            for ch, dr, dc in DIRS:
                pr, pc = br - dr, bc - dc
                if (pr, pc) not in walks:
                    continue
                nbr, nbc = br + dr, bc + dc
                if (nbr, nbc) in sb.walls or (nbr, nbc) in boxes:
                    continue
                if not (0 <= nbr < sb.rows and 0 <= nbc < sb.cols):
                    continue
                if mode == "optimal_moves" and (nbr, nbc) in sb.dead_squares:
                    continue
                new_boxes = (boxes - {(br, bc)}) | {(nbr, nbc)}
                if mode == "optimal_moves" and _is_2x2_deadlock(sb, new_boxes, nbr, nbc):
                    continue
                nh = _heuristic_matching(sb, new_boxes, h_cache)
                if nh >= 10**9:
                    continue

                seg = walks[(pr, pc)] + ch
                ng_moves = g_moves + len(seg)
                ng_pushes = g_pushes + 1
                new_keeper = (br, bc)
                nkey = (new_keeper, new_boxes)

                prev_best = best_g.get(nkey)
                if prev_best is None or (ng_moves, ng_pushes) < prev_best:
                    best_g[nkey] = (ng_moves, ng_pushes)
                    parent[nkey] = (cur_key, seg)
                    on_goal = len(new_boxes & sb.goals)
                    if (on_goal, -nh) > (best_on_goal, -best_partial_h):
                        best_on_goal = on_goal
                        best_partial_h = nh
                        best_partial_key = nkey
                    counter += 1
                    prio = (ng_moves + nh) if mode == "optimal_moves" else (nh * 100 + ng_pushes)
                    heapq.heappush(pq, (prio, ng_moves, ng_pushes, counter, new_keeper, new_boxes))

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
        "budget_exceeded": budget_exceeded,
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
    level_spec: dict[str, Any],
    actions: list[str],
    rng_seed: int = 0,
) -> tuple[bool, dict[str, Any], str, str, str]:
    env1 = MtafoyaSokobanShim(upstream_dir, level_spec)
    snap1 = env1.replay(actions)
    d1, a1, s1 = compute_hashes(level_spec["level_id"], actions, snap1, rng_seed)

    env2 = MtafoyaSokobanShim(upstream_dir, level_spec)
    snap2 = env2.replay(actions)
    d2, a2, s2 = compute_hashes(level_spec["level_id"], actions, snap2, rng_seed)

    ok = (d1 == d2) and (a1 == a2) and (s1 == s2) and (snap1 == snap2)
    return ok, snap1, d1, a1, s1
