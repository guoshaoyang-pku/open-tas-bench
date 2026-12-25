#!/usr/bin/env python3
"""Self-contained deterministic Sokoban environment, solvers, and verifier.

Provides:
- SokobanEnv: pure-Python deterministic grid environment with snapshot/restore
  and SHA-256 canonical state hashing.
- random_baseline: seeded deterministic random-walk baseline agent.
- bfs_astar_solver: A* state-space solver minimizing (pushes, moves) with
  simple corner-deadlock pruning and Manhattan lower-bound heuristic.

Running this module directly verifies all 5 levels, executes double-run
determinism checks for both agents across all levels, and writes verified run
JSON records to submissions/runs/sokoban_<level>_<agent>.json.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import heapq
import json
import random
import subprocess
from pathlib import Path
from typing import Any

# Standard Sokoban symbols:
# '#' = wall, ' ' = floor, '.' = goal, '$' = box, '@' = player
# '*' = box on goal, '+' = player on goal
LEVELS: dict[str, list[str]] = {
    "level_01": [
        "#######",
        "#     #",
        "# @$ .#",
        "#     #",
        "#######",
    ],
    "level_02": [
        "######",
        "#    #",
        "# @$ #",
        "# $. #",
        "#  . #",
        "######",
    ],
    "level_03": [
        "#######",
        "# . . #",
        "#  #  #",
        "# $ $ #",
        "#  @  #",
        "#     #",
        "#######",
    ],
    "level_04": [
        "#######",
        "# . . #",
        "#  $  #",
        "# $@$ #",
        "#  .  #",
        "#     #",
        "#######",
    ],
    "level_05": [
        "########",
        "#  .   #",
        "# $#$  #",
        "# .@.  #",
        "#  $#  #",
        "#      #",
        "########",
    ],
}

ACTIONS: dict[str, tuple[int, int]] = {
    "U": (-1, 0),
    "D": (1, 0),
    "L": (0, -1),
    "R": (0, 1),
}
ACTION_ORDER: tuple[str, ...] = ("U", "D", "L", "R")
SOLVED_BONUS: float = 1000.0
PUSH_PENALTY: float = 0.5
MOVE_PENALTY: float = 1.0


def _parse_level(
    rows: list[str],
) -> tuple[int, int, frozenset[tuple[int, int]], frozenset[tuple[int, int]], set[tuple[int, int]], tuple[int, int]]:
    height = len(rows)
    width = max(len(r) for r in rows)
    walls: set[tuple[int, int]] = set()
    goals: set[tuple[int, int]] = set()
    boxes: set[tuple[int, int]] = set()
    player: tuple[int, int] | None = None

    for r, row in enumerate(rows):
        padded = row.ljust(width, "#")
        for c, ch in enumerate(padded):
            pos = (r, c)
            if ch == "#":
                walls.add(pos)
            elif ch == ".":
                goals.add(pos)
            elif ch == "$":
                boxes.add(pos)
            elif ch == "@":
                if player is not None:
                    raise ValueError(f"Multiple players in level at {pos}")
                player = pos
            elif ch == "*":
                boxes.add(pos)
                goals.add(pos)
            elif ch == "+":
                if player is not None:
                    raise ValueError(f"Multiple players in level at {pos}")
                player = pos
                goals.add(pos)
            elif ch != " ":
                raise ValueError(f"Invalid Sokoban character {ch!r} at {pos}")

    if player is None:
        raise ValueError("Level has no player '@'")
    if len(boxes) == 0:
        raise ValueError("Level has no boxes '$'")
    if len(boxes) != len(goals):
        raise ValueError(f"Box count ({len(boxes)}) != goal count ({len(goals)})")

    return height, width, frozenset(walls), frozenset(goals), boxes, player


class SokobanEnv:
    """Pure-Python deterministic Sokoban environment."""

    game_id: str = "sokoban"
    env_name: str = "SokobanEnv"
    tick_rate_hz: float = 1.0
    metric_label: str = "final_score"
    higher_is_better: bool = True

    def __init__(self, level_id: str = "level_01", seed: int = 0) -> None:
        self.level_id: str = level_id
        self.seed: int = seed
        self.height: int = 0
        self.width: int = 0
        self.walls: frozenset[tuple[int, int]] = frozenset()
        self.goals: frozenset[tuple[int, int]] = frozenset()
        self.boxes: set[tuple[int, int]] = set()
        self.player: tuple[int, int] = (0, 0)
        self.moves: int = 0
        self.pushes: int = 0
        self.solved: bool = False
        self.reset(level_id=level_id, seed=seed)

    def reset(self, level_id: str = "level_01", seed: int = 0) -> dict[str, Any]:
        if level_id not in LEVELS:
            raise ValueError(f"Unknown level_id {level_id!r}. Valid: {sorted(LEVELS)}")
        self.level_id = level_id
        self.seed = int(seed)
        h, w, walls, goals, boxes, player = _parse_level(LEVELS[level_id])
        self.height = h
        self.width = w
        self.walls = walls
        self.goals = goals
        self.boxes = boxes
        self.player = player
        self.moves = 0
        self.pushes = 0
        self.solved = self.boxes == self.goals
        return self.snapshot()

    def _is_valid_step(self, action: str) -> tuple[bool, bool]:
        """Return (can_move, is_push)."""
        dr, dc = ACTIONS[action]
        nr, nc = self.player[0] + dr, self.player[1] + dc
        nxt = (nr, nc)
        if nxt in self.walls:
            return False, False
        if nxt in self.boxes:
            br, bc = nr + dr, nc + dc
            beyond = (br, bc)
            if beyond in self.walls or beyond in self.boxes:
                return False, False
            return True, True
        return True, False

    def legal_actions(self) -> list[str]:
        return [a for a in ACTION_ORDER if self._is_valid_step(a)[0]]

    def step(self, action: str) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if action not in ACTIONS:
            raise ValueError(f"Invalid action {action!r}. Expected one of {ACTION_ORDER}")
        if self.solved:
            return self.snapshot(), 0.0, True, self._info(moved=False, pushed=False)

        prev_score = self.score()
        can_move, is_push = self._is_valid_step(action)
        self.moves += 1

        if can_move:
            dr, dc = ACTIONS[action]
            nxt = (self.player[0] + dr, self.player[1] + dc)
            if is_push:
                beyond = (nxt[0] + dr, nxt[1] + dc)
                self.boxes.remove(nxt)
                self.boxes.add(beyond)
                self.pushes += 1
            self.player = nxt
            self.solved = self.boxes == self.goals

        reward = self.score() - prev_score
        return self.snapshot(), reward, self.solved, self._info(moved=can_move, pushed=is_push)

    def _info(self, moved: bool, pushed: bool) -> dict[str, Any]:
        return {
            "moves": self.moves,
            "pushes": self.pushes,
            "solved": self.solved,
            "moved": moved,
            "pushed": pushed,
            "boxes_on_goals": len(self.boxes & self.goals),
            "total_boxes": len(self.goals),
        }

    def score(self) -> float:
        base = -(MOVE_PENALTY * self.moves + PUSH_PENALTY * self.pushes)
        return base + (SOLVED_BONUS if self.solved else 0.0)

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "player": [self.player[0], self.player[1]],
            "boxes": sorted([r, c] for r, c in self.boxes),
            "moves": self.moves,
            "pushes": self.pushes,
            "solved": self.solved,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        level_id = snap["level_id"]
        if level_id != self.level_id:
            self.reset(level_id=level_id, seed=int(snap["seed"]))
        self.seed = int(snap["seed"])
        self.player = (int(snap["player"][0]), int(snap["player"][1]))
        self.boxes = {(int(r), int(c)) for r, c in snap["boxes"]}
        self.moves = int(snap["moves"])
        self.pushes = int(snap["pushes"])
        self.solved = bool(snap["solved"])

    def state_hash(self) -> str:
        payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
        return "sha256:" + hashlib.sha256(payload).hexdigest()

    def render_ascii(self) -> str:
        lines: list[str] = []
        for r in range(self.height):
            row_chars: list[str] = []
            for c in range(self.width):
                pos = (r, c)
                if pos in self.walls:
                    row_chars.append("#")
                elif pos == self.player:
                    row_chars.append("+" if pos in self.goals else "@")
                elif pos in self.boxes:
                    row_chars.append("*" if pos in self.goals else "$")
                elif pos in self.goals:
                    row_chars.append(".")
                else:
                    row_chars.append(" ")
            lines.append("".join(row_chars))
        return "\n".join(lines)


def _is_corner_deadlock(
    pos: tuple[int, int],
    walls: frozenset[tuple[int, int]],
    goals: frozenset[tuple[int, int]],
) -> bool:
    if pos in goals:
        return False
    r, c = pos
    up = (r - 1, c) in walls
    down = (r + 1, c) in walls
    left = (r, c - 1) in walls
    right = (r, c + 1) in walls
    return (up or down) and (left or right)


def _heuristic(boxes: frozenset[tuple[int, int]], goals: frozenset[tuple[int, int]]) -> int:
    # Admissible sum of min Manhattan distance from each box to its nearest goal.
    total = 0
    for br, bc in boxes:
        total += min(abs(br - gr) + abs(bc - gc) for gr, gc in goals)
    return total


def run_random_baseline(
    level_id: str,
    seed: int = 0,
    max_steps: int = 150,
) -> tuple[list[str], dict[str, Any]]:
    env = SokobanEnv(level_id=level_id, seed=seed)
    rng = random.Random(seed)
    actions: list[str] = []
    for _ in range(max_steps):
        if env.solved:
            break
        legal = env.legal_actions()
        if not legal:
            break
        act = rng.choice(legal)
        actions.append(act)
        env.step(act)
    return actions, {"strategy": "seeded_random_legal_walk", "max_steps": max_steps}


def run_bfs_astar_solver(
    level_id: str,
    seed: int = 0,
    max_expansions: int = 250000,
) -> tuple[list[str], dict[str, Any]]:
    """A* solver minimizing (pushes, moves) with admissible Manhattan heuristic."""
    env = SokobanEnv(level_id=level_id, seed=seed)
    walls = env.walls
    goals = env.goals
    start_boxes = frozenset(env.boxes)
    start_state = (env.player, start_boxes)

    if start_boxes == goals:
        return [], {"strategy": "astar_min_pushes_moves", "expansions": 0, "optimal": True}

    # Priority tuple: (h_plus_pushes, moves, pushes, state)
    # Using exact cost (pushes, moves) with tie-broken admissible heuristic.
    h0 = _heuristic(start_boxes, goals)
    heap: list[tuple[int, int, int, int, tuple[tuple[int, int], frozenset[tuple[int, int]]]]] = [
        (h0, 0, 0, 0, start_state)
    ]
    best_cost: dict[tuple[tuple[int, int], frozenset[tuple[int, int]]], tuple[int, int]] = {
        start_state: (0, 0)
    }
    parent: dict[
        tuple[tuple[int, int], frozenset[tuple[int, int]]],
        tuple[tuple[tuple[int, int], frozenset[tuple[int, int]]] | None, str],
    ] = {start_state: (None, "")}

    expansions = 0
    counter = 1
    goal_state: tuple[tuple[int, int], frozenset[tuple[int, int]]] | None = None

    while heap and expansions < max_expansions:
        _f, g_pushes, g_moves, _cid, state = heapq.heappop(heap)
        if best_cost.get(state) != (g_pushes, g_moves):
            continue
        player, boxes = state
        if boxes == goals:
            goal_state = state
            break
        expansions += 1
        pr, pc = player

        for act in ACTION_ORDER:
            dr, dc = ACTIONS[act]
            nxt = (pr + dr, pc + dc)
            if nxt in walls:
                continue
            if nxt in boxes:
                beyond = (nxt[0] + dr, nxt[1] + dc)
                if beyond in walls or beyond in boxes:
                    continue
                if _is_corner_deadlock(beyond, walls, goals):
                    continue
                new_boxes = frozenset((boxes - {nxt}) | {beyond})
                new_cost = (g_pushes + 1, g_moves + 1)
            else:
                new_boxes = boxes
                new_cost = (g_pushes, g_moves + 1)

            nxt_state = (nxt, new_boxes)
            prev_best = best_cost.get(nxt_state)
            if prev_best is None or new_cost < prev_best:
                best_cost[nxt_state] = new_cost
                parent[nxt_state] = (state, act)
                h = _heuristic(new_boxes, goals)
                f_pushes = new_cost[0] + h
                heapq.heappush(heap, (f_pushes, new_cost[0], new_cost[1], counter, nxt_state))
                counter += 1

    if goal_state is None:
        return [], {
            "strategy": "astar_min_pushes_moves",
            "expansions": expansions,
            "optimal": False,
            "status": "unsolved_or_limit",
        }

    # Reconstruct optimal action tape
    actions: list[str] = []
    cur: tuple[tuple[int, int], frozenset[tuple[int, int]]] | None = goal_state
    while cur is not None:
        prev, act = parent[cur]
        if prev is not None:
            actions.append(act)
        cur = prev
    actions.reverse()

    return actions, {
        "strategy": "astar_min_pushes_moves",
        "expansions": expansions,
        "optimal": True,
    }


def replay_once(level_id: str, seed: int, actions: list[str]) -> dict[str, Any]:
    env = SokobanEnv(level_id=level_id, seed=seed)
    done = False
    for act in actions:
        if done:
            break
        _, _, done, _ = env.step(act)
    return {
        "moves": env.moves,
        "pushes": env.pushes,
        "solved": env.solved,
        "final_score": env.score(),
        "determinism_hash": env.state_hash(),
    }


def double_run_verify(level_id: str, seed: int, actions: list[str]) -> tuple[bool, dict[str, Any]]:
    r1 = replay_once(level_id, seed, actions)
    r2 = replay_once(level_id, seed, actions)
    ok = (
        r1["determinism_hash"] == r2["determinism_hash"]
        and r1["final_score"] == r2["final_score"]
        and r1["moves"] == r2["moves"]
        and r1["pushes"] == r2["pushes"]
        and r1["solved"] == r2["solved"]
    )
    return ok, r1


def _get_commit_sha(repo_root: Path) -> str:
    try:
        res = subprocess.run(
            ["git", "rev-parse", "HEAD"],
            cwd=repo_root,
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip()
    except Exception:
        pass
    return "0000000000000000000000000000000000000000"


def main() -> int:
    repo_root = Path(__file__).resolve().parent.parent.parent
    runs_dir = repo_root / "submissions" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    commit_sha = _get_commit_sha(repo_root)
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    # Sanity-check snapshot/restore determinism on level_01
    test_env = SokobanEnv(level_id="level_01", seed=0)
    snap0 = test_env.snapshot()
    h0 = test_env.state_hash()
    test_env.step("R")
    test_env.restore(snap0)
    assert test_env.state_hash() == h0, "snapshot/restore hash mismatch"

    agents = [
        ("random_baseline", lambda lid, s: run_random_baseline(lid, seed=s, max_steps=150)),
        ("bfs_astar_solver", lambda lid, s: run_bfs_astar_solver(lid, seed=s, max_expansions=250000)),
    ]

    summary: list[dict[str, Any]] = []
    for level_id in LEVELS:
        seed = 42
        for agent_id, agent_fn in agents:
            actions, extra = agent_fn(level_id, seed)
            ok, metrics = double_run_verify(level_id, seed, actions)
            if not ok:
                raise RuntimeError(f"Double-run determinism failed for {level_id}/{agent_id}")

            record = {
                "schema_version": "1.0",
                "game_id": SokobanEnv.game_id,
                "env_name": SokobanEnv.env_name,
                "commit_sha": commit_sha,
                "level_id": level_id,
                "agent_id": agent_id,
                "rng_seed": seed,
                "tick_rate_hz": SokobanEnv.tick_rate_hz,
                "actions": actions,
                "moves": metrics["moves"],
                "pushes": metrics["pushes"],
                "solved": metrics["solved"],
                "final_score": metrics["final_score"],
                "frames_or_moves": metrics["moves"],
                "metric_label": SokobanEnv.metric_label,
                "higher_is_better": SokobanEnv.higher_is_better,
                "determinism_hash": metrics["determinism_hash"],
                "double_run_verified": True,
                "verified_double_run": True,
                "verified_at": now_iso,
                "extra": extra,
            }

            out_path = runs_dir / f"sokoban_{level_id}_{agent_id}.json"
            out_path.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
            summary.append(
                {
                    "file": str(out_path.relative_to(repo_root)),
                    "level_id": level_id,
                    "agent_id": agent_id,
                    "moves": metrics["moves"],
                    "pushes": metrics["pushes"],
                    "solved": metrics["solved"],
                    "final_score": metrics["final_score"],
                    "determinism_hash": metrics["determinism_hash"],
                    "double_run_verified": True,
                }
            )

    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
