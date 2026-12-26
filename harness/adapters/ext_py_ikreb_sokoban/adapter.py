"""Headless open-tas-bench adapter for Ikreb1/Sokoban (MIT, commit 9a3ddaf88a07).

Wraps upstream ``sokoban.py`` (``ParseLevel``, ``movePlayer``, ``CheckWinState``)
with a minimal shim that:
  1. Suppresses ``playLevel()`` auto-play and ``nextLevel()`` recursion (which
     raises ``IndexError`` after the two built-in levels).
  2. Suppresses ``printLevel()`` console spam during headless stepping.
  3. Prevents upstream's ``movePlayer`` box-onto-``BOX_AND_GOAL`` overwrite bug
     (upstream checks ``!= WALL and != BOX`` but omits ``!= BOX_AND_GOAL``).
  4. Accepts custom rectangular XSB level strings in addition to upstream
     ``level1`` and ``level2``.
"""
from __future__ import annotations

import collections
import hashlib
import heapq
import importlib.util
import json
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

GAME_ID = "ext_py_ikreb_sokoban"
UPSTREAM_REPO = "Ikreb1/Sokoban"
UPSTREAM_URL = "https://github.com/Ikreb1/Sokoban"
COMMIT_SHA = "9a3ddaf88a0709addfbec1a3cdc662c4859a869f"
COMMIT_SHORT = "9a3ddaf88a07"
LICENSE = "MIT"
METRIC_LABEL = "moves_to_solve"

ACTIONS = ("up", "down", "left", "right")
ACTION_DELTA: dict[str, tuple[int, int]] = {
    "up": (-1, 0),    # (drow, dcol)
    "down": (1, 0),
    "left": (0, -1),
    "right": (0, 1),
}

# Exact 8-level suite: 2 verbatim upstream levels + 6 classic compact Sokoban levels.
LEVELS: list[dict[str, Any]] = [
    {
        "level_id": "upstream_01_twin_rooms",
        "source": "upstream:sokoban.py:level1",
        "difficulty": "easy",
        "upstream_ref_moves": 7,
        "note": "Upstream level1 verbatim (5x8, 2 boxes, 2 goals)",
        "xsb": None,  # Loaded verbatim from upstream sokoban.level1
    },
    {
        "level_id": "upstream_02_vault_5box",
        "source": "upstream:sokoban.py:level2",
        "difficulty": "hard",
        "upstream_ref_moves": 39,
        "note": "Upstream level2 verbatim (9x8, 5 boxes, 5 goals, 1 pre-placed)",
        "xsb": None,  # Loaded verbatim from upstream sokoban.level2
    },
    {
        "level_id": "classic_03_single_corridor",
        "source": "classic_xsb",
        "difficulty": "easy",
        "upstream_ref_moves": None,
        "note": "1-box corner-push warmup (5x7)",
        "xsb": (
            "#######\n"
            "#     #\n"
            "# @$ .#\n"
            "#     #\n"
            "#######"
        ),
    },
    {
        "level_id": "classic_04_two_box_turn",
        "source": "classic_xsb",
        "difficulty": "easy",
        "upstream_ref_moves": None,
        "note": "2-box turn pocket (6x7)",
        "xsb": (
            "#######\n"
            "# . . #\n"
            "#  $  #\n"
            "#  $  #\n"
            "#  @  #\n"
            "#######"
        ),
    },
    {
        "level_id": "classic_05_split_pocket",
        "source": "classic_xsb",
        "difficulty": "medium",
        "upstream_ref_moves": None,
        "note": "2-box split alcove with divider wall (7x7)",
        "xsb": (
            "#######\n"
            "# .   #\n"
            "# #$  #\n"
            "# @ $ #\n"
            "# # . #\n"
            "#     #\n"
            "#######"
        ),
    },
    {
        "level_id": "classic_06_tri_alcove",
        "source": "classic_xsb",
        "difficulty": "medium",
        "upstream_ref_moves": None,
        "note": "3-box alcove swap (7x7)",
        "xsb": (
            "#######\n"
            "#  .  #\n"
            "# .$. #\n"
            "# $@$ #\n"
            "#     #\n"
            "#     #\n"
            "#######"
        ),
    },
    {
        "level_id": "classic_07_cross_3box",
        "source": "classic_xsb",
        "difficulty": "medium",
        "upstream_ref_moves": None,
        "note": "3-box cross room with pillars (7x8)",
        "xsb": (
            "########\n"
            "#  ..  #\n"
            "# #  # #\n"
            "#  $$  #\n"
            "#  $@  #\n"
            "#  .   #\n"
            "########"
        ),
    },
    {
        "level_id": "classic_08_chamber_4box",
        "source": "classic_xsb",
        "difficulty": "hard",
        "upstream_ref_moves": None,
        "note": "4-box chamber with symmetric pillars (8x8)",
        "xsb": (
            "########\n"
            "# .  . #\n"
            "#  $$  #\n"
            "# #  # #\n"
            "#  $@  #\n"
            "#  $   #\n"
            "# .  . #\n"
            "########"
        ),
    },
]


def _sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def load_upstream_module(upstream_dir: Path, module_name: str = "ikreb_sokoban_upstream"):
    """Import upstream sokoban.py cleanly from upstream_dir without running __main__."""
    sokoban_path = (upstream_dir / "sokoban.py").resolve()
    if not sokoban_path.exists():
        raise FileNotFoundError(f"Upstream sokoban.py not found at {sokoban_path}")
    spec = importlib.util.spec_from_file_location(module_name, sokoban_path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Could not create module spec for {sokoban_path}")
    mod = importlib.util.module_from_spec(spec)
    sys.modules[module_name] = mod
    spec.loader.exec_module(mod)
    return mod


def get_level_xsb(mod: Any, level_spec: dict[str, Any]) -> str:
    if level_spec["xsb"] is not None:
        return str(level_spec["xsb"])
    src = str(level_spec["source"])
    if src == "upstream:sokoban.py:level1":
        return str(mod.level1)
    if src == "upstream:sokoban.py:level2":
        return str(mod.level2)
    raise ValueError(f"Unknown upstream level source: {src}")


class IkrebSokobanShim:
    """Headless deterministic shim around upstream Ikreb1/Sokoban module."""

    def __init__(self, upstream_dir: str | Path, level_spec: dict[str, Any]):
        self.upstream_dir = Path(upstream_dir).resolve()
        self.level_spec = level_spec
        self.mod = load_upstream_module(self.upstream_dir)
        self.xsb = get_level_xsb(self.mod, level_spec)
        self.map_sha256 = "sha256:" + hashlib.sha256(self.xsb.encode("utf-8")).hexdigest()

        # Suppress upstream auto-play/nextLevel recursion and console printing.
        self.mod.onMoveCompleted = lambda: None
        self.mod.printLevel = lambda: None

        self.reset()

    def reset(self) -> None:
        self.mod.playerLocation = {}
        self.mod.level = self.mod.ParseLevel(self.xsb)
        if not self.mod.level:
            raise ValueError(f"Upstream ParseLevel failed for {self.level_spec['level_id']}")
        self.rows = len(self.mod.level)
        self.cols = len(self.mod.level[0])
        self.moves = 0
        self.pushes = 0
        self.invalid_moves = 0
        self.total_boxes = sum(
            1
            for r in range(self.rows)
            for c in range(self.cols)
            if self.mod.level[r][c] in (self.mod.BOX, self.mod.BOX_AND_GOAL)
        )

    @property
    def solved(self) -> bool:
        return bool(self.mod.CheckWinState())

    def step(self, action: str) -> dict[str, Any]:
        if action not in ACTION_DELTA:
            raise ValueError(f"Invalid action '{action}', expected one of {ACTIONS}")
        dr, dc = ACTION_DELTA[action]
        pr = int(self.mod.playerLocation["row"])
        pc = int(self.mod.playerLocation["col"])
        nr, nc = pr + dr, pc + dc
        target = self.mod.level[nr][nc]

        # Guard upstream bug: movePlayer omits `!= BOX_AND_GOAL` when pushing a box.
        if target in (self.mod.BOX, self.mod.BOX_AND_GOAL):
            br, bc = nr + dr, nc + dc
            beyond = self.mod.level[br][bc]
            if beyond in (self.mod.WALL, self.mod.BOX, self.mod.BOX_AND_GOAL):
                self.invalid_moves += 1
                self.moves += 1
                return {"moved": False, "pushed": False, "solved": self.solved}

        before_boxes = self._box_positions()
        self.mod.execute(action)
        after_pos = (int(self.mod.playerLocation["row"]), int(self.mod.playerLocation["col"]))
        moved = after_pos != (pr, pc)
        pushed = self._box_positions() != before_boxes
        self.moves += 1
        if not moved:
            self.invalid_moves += 1
        if pushed:
            self.pushes += 1
        return {"moved": moved, "pushed": pushed, "solved": self.solved}

    def _box_positions(self) -> list[list[int]]:
        out: list[list[int]] = []
        for r in range(self.rows):
            for c in range(self.cols):
                if self.mod.level[r][c] in (self.mod.BOX, self.mod.BOX_AND_GOAL):
                    out.append([r, c])
        out.sort()
        return out

    def snapshot(self) -> dict[str, Any]:
        boxes_on_goal = sum(
            1
            for r in range(self.rows)
            for c in range(self.cols)
            if self.mod.level[r][c] == self.mod.BOX_AND_GOAL
        )
        return {
            "level_id": self.level_spec["level_id"],
            "player": [int(self.mod.playerLocation["row"]), int(self.mod.playerLocation["col"])],
            "boxes": self._box_positions(),
            "boxes_on_goal": boxes_on_goal,
            "total_boxes": self.total_boxes,
            "moves": self.moves,
            "pushes": self.pushes,
            "invalid_moves": self.invalid_moves,
            "solved": self.solved,
            "grid": [list(row) for row in self.mod.level],
        }

    def replay(self, actions: list[str]) -> dict[str, Any]:
        self.reset()
        for act in actions:
            self.step(act)
            if self.solved:
                break
        snap = self.snapshot()
        snap["actions_count"] = len(actions)
        return snap


@dataclass(frozen=True)
class Board:
    rows: int
    cols: int
    walls: frozenset[tuple[int, int]]
    goals: frozenset[tuple[int, int]]
    start_player: tuple[int, int]
    start_boxes: frozenset[tuple[int, int]]
    dead_squares: frozenset[tuple[int, int]]
    min_goal_dist: dict[tuple[int, int], int]


def parse_board_from_xsb(xsb: str) -> Board:
    lines = xsb.split("\n")
    rows = len(lines)
    cols = len(lines[0])
    walls: set[tuple[int, int]] = set()
    goals: set[tuple[int, int]] = set()
    boxes: set[tuple[int, int]] = set()
    player: tuple[int, int] | None = None

    for r, line in enumerate(lines):
        if len(line) != cols:
            raise ValueError(f"Non-rectangular XSB at row {r}: len={len(line)} expected={cols}")
        for c, ch in enumerate(line):
            pos = (r, c)
            if ch == "#":
                walls.add(pos)
            elif ch == ".":
                goals.add(pos)
            elif ch == "$":
                boxes.add(pos)
            elif ch == "@":
                player = pos
            elif ch == "*":
                boxes.add(pos)
                goals.add(pos)
            elif ch == "+":
                player = pos
                goals.add(pos)
            elif ch == " ":
                pass
            else:
                raise ValueError(f"Invalid XSB char {ch!r} at ({r},{c})")

    if player is None:
        raise ValueError("No player found in XSB")
    if len(boxes) != len(goals):
        raise ValueError(f"Box/goal mismatch: {len(boxes)} boxes vs {len(goals)} goals")

    # Reverse-push BFS from goals to compute exact static dead squares & lower bounds.
    min_goal_dist: dict[tuple[int, int], int] = {}
    q: collections.deque[tuple[int, int]] = collections.deque()
    for g in goals:
        min_goal_dist[g] = 0
        q.append(g)

    while q:
        r, c = q.popleft()
        d = min_goal_dist[(r, c)]
        for dr, dc in ACTION_DELTA.values():
            # Reverse push: box was at (r - dr, c - dc), player stood at (r - 2*dr, c - 2*dc)
            br, bc = r - dr, c - dc
            pr, pc = r - 2 * dr, c - 2 * dc
            if (br, bc) not in walls and (pr, pc) not in walls and 0 <= br < rows and 0 <= bc < cols and 0 <= pr < rows and 0 <= pc < cols:
                if (br, bc) not in min_goal_dist:
                    min_goal_dist[(br, bc)] = d + 1
                    q.append((br, bc))

    dead_squares: set[tuple[int, int]] = set()
    for r in range(rows):
        for c in range(cols):
            if (r, c) not in walls and (r, c) not in min_goal_dist:
                dead_squares.add((r, c))

    return Board(
        rows=rows,
        cols=cols,
        walls=frozenset(walls),
        goals=frozenset(goals),
        start_player=player,
        start_boxes=frozenset(boxes),
        dead_squares=frozenset(dead_squares),
        min_goal_dist=min_goal_dist,
    )


def _manhattan_heuristic(boxes: frozenset[tuple[int, int]], goals: frozenset[tuple[int, int]]) -> int:
    total = 0
    for br, bc in boxes:
        total += min(abs(br - gr) + abs(bc - gc) for gr, gc in goals)
    return total


def _dead_dist_heuristic(boxes: frozenset[tuple[int, int]], min_goal_dist: dict[tuple[int, int], int]) -> int:
    total = 0
    for b in boxes:
        d = min_goal_dist.get(b)
        if d is None:
            return 10**9
        total += d
    return total


def _has_2x2_deadlock(boxes: frozenset[tuple[int, int]], walls: frozenset[tuple[int, int]], goals: frozenset[tuple[int, int]]) -> bool:
    for r, c in boxes:
        if (r, c) in goals:
            continue
        for dr in (-1, 0):
            for dc in (-1, 0):
                cells = ((r + dr, c + dc), (r + dr + 1, c + dc), (r + dr, c + dc + 1), (r + dr + 1, c + dc + 1))
                if all(cell in walls or cell in boxes for cell in cells):
                    if any(cell in boxes and cell not in goals for cell in cells):
                        return True
    return False


def solve_baseline_greedy(board: Board, max_expansions: int = 4000) -> dict[str, Any]:
    """Simple baseline: greedy best-first search (Manhattan heuristic, no deadlock pruning)."""
    t0 = time.perf_counter()
    start = (board.start_player, board.start_boxes)
    if board.start_boxes == board.goals:
        return {
            "solved": True,
            "actions": [],
            "moves": 0,
            "pushes": 0,
            "expanded_nodes": 0,
            "solve_ms": round((time.perf_counter() - t0) * 1000.0, 3),
            "budget_exceeded": False,
        }

    # Greedy priority: (h, tie_break_counter, g_moves, g_pushes, player, boxes, path_str)
    # Using a simple greedy bias without g-cost produces honest suboptimal baseline routes
    # and can honestly exceed budget on harder multi-box puzzles.
    h0 = _manhattan_heuristic(board.start_boxes, board.goals)
    pq: list[tuple[int, int, int, tuple[int, int], frozenset[tuple[int, int]], str]] = []
    heapq.heappush(pq, (h0, 0, 0, board.start_player, board.start_boxes, ""))
    visited: set[tuple[tuple[int, int], frozenset[tuple[int, int]]]] = {start}
    expanded = 0
    counter = 0

    best_partial: tuple[int, int, int, str] = (
        sum(1 for b in board.start_boxes if b in board.goals),
        -h0,
        0,
        "",
    )

    char_to_action = {"u": "up", "d": "down", "l": "left", "r": "right"}
    action_chars = (("u", -1, 0), ("d", 1, 0), ("l", 0, -1), ("r", 0, 1))

    while pq and expanded < max_expansions:
        _h, _c, pushes, player, boxes, path = heapq.heappop(pq)
        expanded += 1
        pr, pc = player
        for ch, dr, dc in action_chars:
            nr, nc = pr + dr, pc + dc
            if (nr, nc) in board.walls:
                continue
            new_boxes = boxes
            new_pushes = pushes
            if (nr, nc) in boxes:
                br, bc = nr + dr, nc + dc
                if (br, bc) in board.walls or (br, bc) in boxes:
                    continue
                new_boxes = (boxes - {(nr, nc)}) | {(br, bc)}
                new_pushes += 1
            new_path = path + ch
            if new_boxes == board.goals:
                return {
                    "solved": True,
                    "actions": [char_to_action[x] for x in new_path],
                    "moves": len(new_path),
                    "pushes": new_pushes,
                    "expanded_nodes": expanded,
                    "solve_ms": round((time.perf_counter() - t0) * 1000.0, 3),
                    "budget_exceeded": False,
                }
            state = ((nr, nc), new_boxes)
            if state in visited:
                continue
            visited.add(state)
            hn = _manhattan_heuristic(new_boxes, board.goals)
            on_goal = sum(1 for b in new_boxes if b in board.goals)
            cand = (on_goal, -hn, -len(new_path), new_path)
            if cand > best_partial:
                best_partial = cand
            counter += 1
            heapq.heappush(pq, (hn, counter, new_pushes, (nr, nc), new_boxes, new_path))

    partial_path = best_partial[3]
    return {
        "solved": False,
        "actions": [char_to_action[x] for x in partial_path],
        "moves": len(partial_path),
        "pushes": 0,
        "expanded_nodes": expanded,
        "solve_ms": round((time.perf_counter() - t0) * 1000.0, 3),
        "budget_exceeded": expanded >= max_expansions,
    }


def solve_tas_astar(board: Board, max_expansions: int = 250000) -> dict[str, Any]:
    """Stronger TAS solver: move-optimal A* with static dead-square & 2x2 deadlock pruning."""
    t0 = time.perf_counter()
    start = (board.start_player, board.start_boxes)
    if board.start_boxes == board.goals:
        return {
            "solved": True,
            "actions": [],
            "moves": 0,
            "pushes": 0,
            "expanded_nodes": 0,
            "solve_ms": round((time.perf_counter() - t0) * 1000.0, 3),
            "budget_exceeded": False,
            "exact_optimal": True,
        }

    # Exact admissible lower bound on moves is sum of reverse-push distances of unplaced boxes.
    h0 = _dead_dist_heuristic(board.start_boxes, board.min_goal_dist)
    # Priority: (f = g + h, pushes, counter, g, player, boxes)
    pq: list[tuple[int, int, int, int, tuple[int, int], frozenset[tuple[int, int]]]] = []
    heapq.heappush(pq, (h0, 0, 0, 0, board.start_player, board.start_boxes))
    best_g: dict[tuple[tuple[int, int], frozenset[tuple[int, int]]], int] = {start: 0}
    parent: dict[tuple[tuple[int, int], frozenset[tuple[int, int]]], tuple[tuple[tuple[int, int], frozenset[tuple[int, int]]], str] | None] = {start: None}
    expanded = 0
    counter = 0

    action_chars = (("u", -1, 0), ("d", 1, 0), ("l", 0, -1), ("r", 0, 1))
    char_to_action = {"u": "up", "d": "down", "l": "left", "r": "right"}

    while pq and expanded < max_expansions:
        _f, pushes, _c, g, player, boxes = heapq.heappop(pq)
        state = (player, boxes)
        if best_g.get(state, 10**9) < g:
            continue
        expanded += 1
        if boxes == board.goals:
            seq: list[str] = []
            cur: tuple[tuple[int, int], frozenset[tuple[int, int]]] | None = state
            while cur is not None and parent[cur] is not None:
                prev, ch = parent[cur]  # type: ignore[misc]
                seq.append(char_to_action[ch])
                cur = prev
            seq.reverse()
            return {
                "solved": True,
                "actions": seq,
                "moves": len(seq),
                "pushes": pushes,
                "expanded_nodes": expanded,
                "solve_ms": round((time.perf_counter() - t0) * 1000.0, 3),
                "budget_exceeded": False,
                "exact_optimal": True,
            }

        pr, pc = player
        for ch, dr, dc in action_chars:
            nr, nc = pr + dr, pc + dc
            if (nr, nc) in board.walls:
                continue
            new_boxes = boxes
            new_pushes = pushes
            if (nr, nc) in boxes:
                br, bc = nr + dr, nc + dc
                if (br, bc) in board.walls or (br, bc) in boxes:
                    continue
                if (br, bc) in board.dead_squares:
                    continue
                new_boxes = (boxes - {(nr, nc)}) | {(br, bc)}
                if _has_2x2_deadlock(new_boxes, board.walls, board.goals):
                    continue
                new_pushes += 1

            ng = g + 1
            nstate = ((nr, nc), new_boxes)
            if ng >= best_g.get(nstate, 10**9):
                continue
            hn = _dead_dist_heuristic(new_boxes, board.min_goal_dist)
            if hn >= 10**9:
                continue
            best_g[nstate] = ng
            parent[nstate] = (state, ch)
            counter += 1
            heapq.heappush(pq, (ng + hn, new_pushes, counter, ng, (nr, nc), new_boxes))

    return {
        "solved": False,
        "actions": [],
        "moves": 0,
        "pushes": 0,
        "expanded_nodes": expanded,
        "solve_ms": round((time.perf_counter() - t0) * 1000.0, 3),
        "budget_exceeded": expanded >= max_expansions,
        "exact_optimal": False,
    }


def make_replay_payload(
    *,
    level_spec: dict[str, Any],
    variant: str,
    agent_id: str,
    actions: list[str],
    solve_info: dict[str, Any],
    shim: IkrebSokobanShim,
    snap_a: dict[str, Any],
    snap_b: dict[str, Any],
    verified_at: str,
) -> dict[str, Any]:
    actions_sha = _sha256_json(actions)
    state_sha_a = _sha256_json(snap_a)
    state_sha_b = _sha256_json(snap_b)
    if state_sha_a != state_sha_b:
        raise RuntimeError(
            f"Determinism mismatch for {level_spec['level_id']} ({variant}): {state_sha_a} != {state_sha_b}"
        )

    det_obj = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_spec["level_id"],
        "rng_seed": 0,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha_a,
    }
    det_hash = _sha256_json(det_obj)
    solved = bool(snap_a["solved"])
    moves = int(snap_a["moves"])
    pushes = int(snap_a["pushes"])

    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_spec["level_id"],
        "rng_seed": 0,
        "tick_rate_hz": 1,
        "actions": actions,
        "final_score": moves,
        "frames_or_moves": moves,
        "metric_label": METRIC_LABEL,
        "higher_is_better": False,
        "determinism_hash": det_hash,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha_a,
        "agent_id": agent_id,
        "verified_at": verified_at,
        "verified_double_run": True,
        "solved": solved,
        "notes": (
            f"{UPSTREAM_REPO} ({COMMIT_SHORT}, {LICENSE}); "
            f"source={level_spec['source']}, difficulty={level_spec['difficulty']}, "
            f"variant={variant}, solved={solved}, moves={moves}, pushes={pushes}."
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "upstream_commit": COMMIT_SHA,
            "license": LICENSE,
            "level_source": level_spec["source"],
            "difficulty": level_spec["difficulty"],
            "level_note": level_spec["note"],
            "variant": variant,
            "map_sha256": shim.map_sha256,
            "actions_sha256": actions_sha,
            "state_sha256": state_sha_a,
            "rows": shim.rows,
            "cols": shim.cols,
            "total_boxes": shim.total_boxes,
            "boxes_on_goal": int(snap_a["boxes_on_goal"]),
            "solved": solved,
            "moves": moves,
            "pushes": pushes,
            "invalid_moves": int(snap_a["invalid_moves"]),
            "expanded_nodes": int(solve_info["expanded_nodes"]),
            "solve_ms": float(solve_info["solve_ms"]),
            "budget_exceeded": bool(solve_info.get("budget_exceeded", False)),
            "exact_optimal": bool(solve_info.get("exact_optimal", False)),
            "upstream_ref_moves": level_spec.get("upstream_ref_moves"),
            "double_run_hash_match": True,
            "action_encoding": "up/down/left/right (upstream sokoban.execute commands)",
        },
    }
