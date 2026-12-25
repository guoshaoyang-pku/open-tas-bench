#!/usr/bin/env python3
"""Deterministic Ricochet Robots (sliding-ice multi-robot puzzle) environment.

Self-contained pure-Python implementation matching the open-tas-bench BaseEnv
contract, with an authentic 16x16 board (center 2x2 block, perimeter ticks, and
quadrant L-walls), 4 colored robots, sliding-until-obstacle physics, verified
puzzle levels, a greedy baseline agent, and an exact BFS optimal solver.

Usage:
    python3 harness/envs/ricochet_robots.py --run-all
    python3 harness/envs/ricochet_robots.py --verify-all
"""
from __future__ import annotations

import argparse
import collections
import datetime as dt
import hashlib
import json
import random
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

try:
    from harness.runner import BaseEnv
except Exception:  # pragma: no cover - standalone fallback
    class BaseEnv:  # type: ignore[no-redef]
        game_id: str
        tick_rate_hz: float
        metric_label: str
        higher_is_better: bool = True

        def state_hash(self) -> str:
            payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
            return "sha256:" + hashlib.sha256(payload).hexdigest()

        def metadata(self) -> dict[str, Any]:
            return {
                "game_id": self.game_id,
                "tick_rate_hz": self.tick_rate_hz,
                "metric_label": self.metric_label,
                "higher_is_better": self.higher_is_better,
            }

RUNS_DIR = ROOT / "submissions" / "runs"

BOARD_SIZE = 16
COLORS = ("R", "G", "B", "Y")
COLOR_NAMES = ("red", "green", "blue", "yellow")
DIRS: dict[str, tuple[int, int]] = {
    "U": (-1, 0),
    "D": (1, 0),
    "L": (0, -1),
    "R": (0, 1),
}
DIR_ORDER = ("U", "D", "L", "R")
CENTER_BLOCK = frozenset({(7, 7), (7, 8), (8, 7), (8, 8)})

# Authentic 16x16 Ricochet Robots board wall layout:
# Each wall is specified by a cell (r, c) and the side ('U', 'D', 'L', 'R')
# on which a thin barrier sits. Walls are symmetrized automatically.
#
# Perimeter tick walls (classic 2 per edge) + 16 quadrant L-walls (4 per quadrant)
# + 1 extra bumper pair per side = authentic board density.
_BOARD_WALL_SPECS: tuple[tuple[int, int, str], ...] = (
    # Outer edge perimeter ticks (north, south, west, east)
    (0, 4, "R"),
    (0, 11, "R"),
    (15, 5, "R"),
    (15, 10, "R"),
    (5, 0, "D"),
    (10, 0, "D"),
    (4, 15, "D"),
    (11, 15, "D"),
    # NW quadrant L-walls (4 classic L-corners)
    (1, 3, "D"), (1, 3, "R"),
    (2, 5, "U"), (2, 5, "L"),
    (4, 1, "D"), (4, 1, "L"),
    (5, 6, "U"), (5, 6, "R"),
    # NE quadrant L-walls
    (1, 13, "D"), (1, 13, "L"),
    (3, 9, "U"), (3, 9, "R"),
    (5, 12, "D"), (5, 12, "R"),
    (6, 14, "U"), (6, 14, "L"),
    # SW quadrant L-walls
    (9, 2, "U"), (9, 2, "R"),
    (11, 5, "D"), (11, 5, "L"),
    (13, 1, "U"), (13, 1, "L"),
    (14, 6, "U"), (14, 6, "R"),
    # SE quadrant L-walls
    (10, 11, "U"), (10, 11, "R"),
    (11, 13, "D"), (11, 13, "L"),
    (13, 9, "D"), (13, 9, "R"),
    (14, 12, "U"), (14, 12, "L"),
)


def _build_wall_masks() -> tuple[list[list[int]], list[list[int]]]:
    """Return bitmask grids (h_wall, v_wall) and directional move table.

    We encode blocked directions per cell using bitmask:
      U=1, D=2, L=4, R=8
    """
    dir_bit = {"U": 1, "D": 2, "L": 4, "R": 8}
    opp = {"U": ("D", -1, 0), "D": ("U", 1, 0), "L": ("R", 0, -1), "R": ("L", 0, 1)}
    blocked = [[0] * BOARD_SIZE for _ in range(BOARD_SIZE)]

    # Outer board boundaries
    for i in range(BOARD_SIZE):
        blocked[0][i] |= dir_bit["U"]
        blocked[BOARD_SIZE - 1][i] |= dir_bit["D"]
        blocked[i][0] |= dir_bit["L"]
        blocked[i][BOARD_SIZE - 1] |= dir_bit["R"]

    def add_wall(r: int, c: int, d: str) -> None:
        if not (0 <= r < BOARD_SIZE and 0 <= c < BOARD_SIZE):
            return
        blocked[r][c] |= dir_bit[d]
        od, dr, dc = opp[d]
        nr, nc = r + dr, c + dc
        if 0 <= nr < BOARD_SIZE and 0 <= nc < BOARD_SIZE:
            blocked[nr][nc] |= dir_bit[od]

    # Center 2x2 block walls
    for r, c in CENTER_BLOCK:
        for d in DIR_ORDER:
            add_wall(r, c, d)

    # Perimeter ticks and quadrant L-walls
    for r, c, d in _BOARD_WALL_SPECS:
        add_wall(r, c, d)

    # Build static wall-stop lookup: stop[dir_idx][r][c] -> (nr, nc)
    # when sliding ignoring other robots.
    stop_no_robots = [[[ (r, c) for c in range(BOARD_SIZE) ] for r in range(BOARD_SIZE)] for _ in range(4)]
    for di, d in enumerate(DIR_ORDER):
        dr, dc = DIRS[d]
        bit = dir_bit[d]
        for r in range(BOARD_SIZE):
            for c in range(BOARD_SIZE):
                if (r, c) in CENTER_BLOCK:
                    continue
                cr, cc = r, c
                while not (blocked[cr][cc] & bit):
                    nr, nc = cr + dr, cc + dc
                    if (nr, nc) in CENTER_BLOCK:
                        break
                    cr, cc = nr, nc
                stop_no_robots[di][r][c] = (cr, cc)

    return blocked, stop_no_robots


BLOCKED_MASK, _STOP_CACHE = _build_wall_masks()
DIR_TO_IDX = {d: i for i, d in enumerate(DIR_ORDER)}
DIR_BIT = {"U": 1, "D": 2, "L": 4, "R": 8}

# Verified puzzle setups on the shared authentic 16x16 board.
# Robots order: (R, G, B, Y) -> indices (0, 1, 2, 3).
LEVELS: dict[str, dict[str, Any]] = {
    "rr-level-01": {
        "description": "Red target inside NW L-wall corner (classic rebound)",
        "robots": [(0, 0), (3, 12), (10, 4), (12, 14)],
        "target": (1, 3),
        "target_color": 0,  # Red
    },
    "rr-level-02": {
        "description": "Blue target in NE L-wall pocket requiring multi-robot banking",
        "robots": [(2, 1), (14, 15), (0, 15), (12, 10)],
        "target": (5, 12),
        "target_color": 2,  # Blue
    },
    "rr-level-03": {
        "description": "Green target in SW quadrant L-wall (helper robot stop)",
        "robots": [(1, 10), (15, 14), (7, 0), (4, 5)],
        "target": (11, 5),
        "target_color": 1,  # Green
    },
    "rr-level-04": {
        "description": "Yellow target in SE quadrant L-wall (center-block bank)",
        "robots": [(6, 2), (2, 11), (15, 3), (0, 7)],
        "target": (10, 11),
        "target_color": 3,  # Yellow
    },
}


def _slide_robot(
    robots: tuple[tuple[int, int], ...],
    robot_idx: int,
    direction: str,
) -> tuple[int, int]:
    """Slide robot_idx in direction until hitting a wall, center block, or robot."""
    r, c = robots[robot_idx]
    dr, dc = DIRS[direction]
    bit = DIR_BIT[direction]
    occupied = set(robots)
    occupied.discard((r, c))

    while not (BLOCKED_MASK[r][c] & bit):
        nr, nc = r + dr, c + dc
        if (nr, nc) in CENTER_BLOCK or (nr, nc) in occupied:
            break
        r, c = nr, nc
    return (r, c)


def _normalize_action(action: Any) -> tuple[int, str]:
    """Normalize action into (robot_idx: int, dir: str)."""
    if isinstance(action, (tuple, list)) and len(action) == 2:
        robot_idx, d = action
    elif isinstance(action, dict):
        robot_idx = action["robot_idx"]
        d = action["dir"]
    else:
        raise ValueError(f"Invalid Ricochet Robots action: {action!r}")

    if not isinstance(robot_idx, int) or not (0 <= robot_idx < 4):
        raise ValueError(f"robot_idx must be int in 0..3, got {robot_idx!r}")
    if isinstance(d, str):
        d = d.upper()
    if d not in DIRS:
        raise ValueError(f"direction must be one of {DIR_ORDER}, got {d!r}")
    return (robot_idx, d)


class RicochetRobotsEnv(BaseEnv):
    """Pure-Python deterministic 16x16 Ricochet Robots environment."""

    game_id = "ricochet_robots"
    tick_rate_hz = 1.0
    metric_label = "slides"
    higher_is_better = False

    def __init__(self, max_moves: int = 80) -> None:
        self.max_moves = max_moves
        self.level_id: str = "rr-level-01"
        self.seed: int = 0
        self.robots: list[tuple[int, int]] = []
        self.target: tuple[int, int] = (0, 0)
        self.target_color: int = 0
        self.moves: int = 0
        self.solved: bool = False
        self.reset(level_id="rr-level-01", seed=0)

    def reset(self, level_id: str = "rr-level-01", seed: int = 0) -> dict[str, Any]:
        """Reset environment to initial deterministic state for level_id."""
        if level_id not in LEVELS:
            raise ValueError(f"Unknown level_id={level_id!r}. Available: {sorted(LEVELS)}")
        lvl = LEVELS[level_id]
        self.level_id = level_id
        self.seed = int(seed)
        self.robots = [tuple(pos) for pos in lvl["robots"]]
        self.target = tuple(lvl["target"])
        self.target_color = int(lvl["target_color"])
        self.moves = 0
        self.solved = self.robots[self.target_color] == self.target
        return self._obs()

    def _obs(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "robots": [list(p) for p in self.robots],
            "target": list(self.target),
            "target_color": self.target_color,
            "moves": self.moves,
            "solved": self.solved,
        }

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        """Execute one slide action: (robot_idx, dir)."""
        if self.solved or self.moves >= self.max_moves:
            return (
                self._obs(),
                0.0,
                True,
                {"solved": self.solved, "moved": False, "moves": self.moves},
            )

        robot_idx, direction = _normalize_action(action)
        old_pos = self.robots[robot_idx]
        new_pos = _slide_robot(tuple(self.robots), robot_idx, direction)
        moved = new_pos != old_pos

        self.robots[robot_idx] = new_pos
        self.moves += 1

        if self.robots[self.target_color] == self.target:
            self.solved = True
            reward = 100.0 - 1.0
            done = True
        else:
            reward = -1.0 if moved else -1.5
            done = self.moves >= self.max_moves

        info = {
            "solved": self.solved,
            "moved": moved,
            "robot": COLORS[robot_idx],
            "dir": direction,
            "from": list(old_pos),
            "to": list(new_pos),
            "moves": self.moves,
        }
        return self._obs(), reward, done, info

    def snapshot(self) -> dict[str, Any]:
        """Return a JSON-serializable deterministic snapshot of internal state."""
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "robots": [list(p) for p in self.robots],
            "target": list(self.target),
            "target_color": self.target_color,
            "moves": self.moves,
            "solved": self.solved,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        """Restore internal state from a prior snapshot."""
        self.level_id = str(snap["level_id"])
        self.seed = int(snap["seed"])
        self.robots = [(int(p[0]), int(p[1])) for p in snap["robots"]]
        self.target = (int(snap["target"][0]), int(snap["target"][1]))
        self.target_color = int(snap["target_color"])
        self.moves = int(snap["moves"])
        self.solved = bool(snap["solved"])

    def score(self) -> float:
        """Return slide count (lower is better; unsolved incurs +1000 penalty)."""
        if self.solved:
            return float(self.moves)
        return float(self.moves + 1000)

    def state_hash(self) -> str:
        """SHA-256 hash of canonical JSON snapshot."""
        payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
        return "sha256:" + hashlib.sha256(payload).hexdigest()

    def render_ascii(self) -> str:
        """Render the 16x16 board with walls, center block, target, and robots."""
        robot_map = {pos: COLORS[i] for i, pos in enumerate(self.robots)}
        lines: list[str] = []
        # Top border
        lines.append("+" + "---+" * BOARD_SIZE)
        for r in range(BOARD_SIZE):
            row_str = "|"
            for c in range(BOARD_SIZE):
                if (r, c) in CENTER_BLOCK:
                    cell = "###"
                elif (r, c) in robot_map:
                    cell = f" {robot_map[(r, c)]} "
                elif (r, c) == self.target:
                    cell = f"[{COLORS[self.target_color].lower()}]"
                else:
                    cell = "   "
                right_wall = "|" if (BLOCKED_MASK[r][c] & DIR_BIT["R"]) else " "
                row_str += cell + right_wall
            lines.append(row_str)
            # Bottom wall line
            bot = "+"
            for c in range(BOARD_SIZE):
                bot += ("---" if (BLOCKED_MASK[r][c] & DIR_BIT["D"]) else "   ") + "+"
            lines.append(bot)
        return "\n".join(lines)


def _canonical_key(robots: tuple[tuple[int, int], ...], target_color: int) -> tuple[Any, ...]:
    """Symmetry-reduced canonical key: target robot exact + helper robots sorted."""
    helpers = tuple(sorted(robots[i] for i in range(4) if i != target_color))
    return (robots[target_color], helpers)


def _manhattan(a: tuple[int, int], b: tuple[int, int]) -> int:
    return abs(a[0] - b[0]) + abs(a[1] - b[1])


def bfs_optimal_solver(
    level_id: str = "rr-level-01",
    seed: int = 0,
    max_depth: int = 16,
) -> tuple[list[list[Any]], dict[str, Any]]:
    """Exact BFS solver over canonicalized 4-robot state space.

    Guarantees minimum-slide optimal solutions. Helper robots are treated as
    interchangeable in the visited-set key while full robot indices are tracked
    for exact action reconstruction.
    """
    t0 = time.perf_counter()
    env = RicochetRobotsEnv(max_moves=max(max_depth, 80))
    env.reset(level_id=level_id, seed=seed)

    start = tuple(env.robots)
    target = env.target
    target_color = env.target_color

    if start[target_color] == target:
        return [], {"solved": True, "nodes_expanded": 0, "elapsed_ms": 0.0, "optimal_slides": 0}

    start_key = _canonical_key(start, target_color)
    visited: set[tuple[Any, ...]] = {start_key}
    # Store parent pointers to keep memory tiny:
    # nodes: list of (state, parent_idx, action)
    nodes: list[tuple[tuple[tuple[int, int], ...], int, tuple[int, str] | None]] = [(start, -1, None)]
    queue: collections.deque[tuple[int, int]] = collections.deque([(0, 0)])  # (node_idx, depth)

    nodes_expanded = 0
    found_idx = -1

    while queue:
        idx, depth = queue.popleft()
        if depth >= max_depth:
            continue
        state = nodes[idx][0]
        nodes_expanded += 1

        for ri in range(4):
            cur_pos = state[ri]
            for d in DIR_ORDER:
                new_pos = _slide_robot(state, ri, d)
                if new_pos == cur_pos:
                    continue
                next_state = list(state)
                next_state[ri] = new_pos
                next_t = tuple(next_state)

                if ri == target_color and new_pos == target:
                    nodes.append((next_t, idx, (ri, d)))
                    found_idx = len(nodes) - 1
                    break

                key = _canonical_key(next_t, target_color)
                if key not in visited:
                    visited.add(key)
                    nodes.append((next_t, idx, (ri, d)))
                    queue.append((len(nodes) - 1, depth + 1))
            if found_idx != -1:
                break
        if found_idx != -1:
            break

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    if found_idx == -1:
        return [], {
            "solved": False,
            "nodes_expanded": nodes_expanded,
            "visited_states": len(visited),
            "max_depth": max_depth,
            "elapsed_ms": round(elapsed_ms, 2),
        }

    actions_rev: list[list[Any]] = []
    cur = found_idx
    while nodes[cur][1] != -1:
        act = nodes[cur][2]
        assert act is not None
        actions_rev.append([act[0], act[1]])
        cur = nodes[cur][1]
    actions = list(reversed(actions_rev))

    return actions, {
        "solved": True,
        "nodes_expanded": nodes_expanded,
        "visited_states": len(visited),
        "optimal_slides": len(actions),
        "elapsed_ms": round(elapsed_ms, 2),
    }


def greedy_baseline(
    level_id: str = "rr-level-01",
    seed: int = 0,
    max_moves: int = 60,
) -> tuple[list[list[Any]], dict[str, Any]]:
    """Deterministic greedy Manhattan-distance baseline (no full lookahead).

    Prefers moves of the target robot that reduce Manhattan distance to the
    target cell while avoiding previously visited states. When stuck, moves
    a helper robot that brings any robot closer to the target row/col or
    deterministically picks a legal unvisited move.
    """
    t0 = time.perf_counter()
    rng = random.Random(seed)
    env = RicochetRobotsEnv(max_moves=max_moves)
    env.reset(level_id=level_id, seed=seed)

    actions: list[list[Any]] = []
    visited: set[tuple[tuple[int, int], ...]] = {tuple(env.robots)}
    target = env.target
    tc = env.target_color

    for _ in range(max_moves):
        if env.solved:
            break
        state = tuple(env.robots)
        candidates: list[tuple[int, int, int, int, str]] = []
        # Score: (not_target_robot, new_manhattan, row_col_align, tie, dir)
        for ri in range(4):
            for d in DIR_ORDER:
                new_pos = _slide_robot(state, ri, d)
                if new_pos == state[ri]:
                    continue
                next_state = list(state)
                next_state[ri] = new_pos
                nt = tuple(next_state)
                if ri == tc and new_pos == target:
                    candidates = [(0, -1, 0, 0, ri, d)]  # type: ignore[list-item]
                    break
                if nt in visited:
                    continue
                # Immediate target-robot distance reduction preferred
                t_pos = nt[tc]
                dist = _manhattan(t_pos, target)
                is_target = 0 if ri == tc else 1
                # Slight bonus for placing helper adjacent to target row/col
                helper_align = min(abs(new_pos[0] - target[0]), abs(new_pos[1] - target[1]))
                tie = rng.randint(0, 9999)
                candidates.append((is_target, dist, helper_align, tie, ri, d))  # type: ignore[arg-type]
            if candidates and candidates[0][1] == -1:
                break

        if not candidates:
            break

        candidates.sort()
        best = candidates[0]
        ri, d = best[4], best[5]  # type: ignore[index]
        actions.append([ri, d])
        env.step((ri, d))
        visited.add(tuple(env.robots))

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return actions, {
        "solved": env.solved,
        "moves_taken": len(actions),
        "visited_states": len(visited),
        "elapsed_ms": round(elapsed_ms, 2),
    }


def _get_commit_sha() -> str:
    try:
        res = subprocess.run(
            ["git", "rev-parse", "HEAD"],
            cwd=ROOT,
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


def _replay_once(level_id: str, seed: int, actions: list[list[Any]]) -> dict[str, Any]:
    env = RicochetRobotsEnv(max_moves=max(80, len(actions) + 1))
    env.reset(level_id=level_id, seed=seed)
    done = False
    steps = 0
    last_info: dict[str, Any] = {}
    for act in actions:
        if done:
            break
        _, _, done, last_info = env.step(act)
        steps += 1
    return {
        "solved": env.solved,
        "final_score": env.score(),
        "frames_or_moves": steps,
        "determinism_hash": env.state_hash(),
        "done": done,
        "info": last_info,
    }


def verify_double_run(record: dict[str, Any]) -> tuple[bool, str]:
    """Replay recorded actions twice and assert identical hash, score, and solved."""
    r1 = _replay_once(record["level_id"], int(record["rng_seed"]), record["actions"])
    r2 = _replay_once(record["level_id"], int(record["rng_seed"]), record["actions"])

    if r1["determinism_hash"] != r2["determinism_hash"]:
        return False, f"non-deterministic hash: {r1['determinism_hash']} != {r2['determinism_hash']}"
    if r1["final_score"] != r2["final_score"]:
        return False, f"non-deterministic score: {r1['final_score']} != {r2['final_score']}"
    if r1["determinism_hash"] != record["determinism_hash"]:
        return False, f"hash mismatch vs recorded: {r1['determinism_hash']} != {record['determinism_hash']}"
    if r1["final_score"] != record["final_score"]:
        return False, f"score mismatch vs recorded: {r1['final_score']} != {record['final_score']}"
    return True, f"OK solved={r1['solved']} slides={r1['frames_or_moves']} {r1['determinism_hash'][:19]}..."


def run_all() -> int:
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    commit_sha = _get_commit_sha()
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()
    seed = 0

    print(f"{'Level':<14} {'Agent':<20} {'Solved':<7} {'Slides':<7} {'Opt':<5} {'Gap':<7} {'Hash':<22} File")
    print("-" * 110)

    for level_id in sorted(LEVELS):
        opt_actions, opt_extra = bfs_optimal_solver(level_id=level_id, seed=seed, max_depth=14)
        opt_slides = len(opt_actions) if opt_extra.get("solved") else None

        agents = [
            ("greedy_baseline", "baseline", greedy_baseline(level_id=level_id, seed=seed, max_moves=60),
             "Deterministic greedy Manhattan-distance baseline with visited-state avoidance."),
            ("bfs_optimal_solver", "solver", (opt_actions, opt_extra),
             "Exact BFS state-space solver with helper-robot symmetry reduction (minimum slides)."),
        ]

        for agent_id, tier, (actions, extra), notes in agents:
            res = _replay_once(level_id, seed, actions)
            gap = (res["frames_or_moves"] - opt_slides) if (res["solved"] and opt_slides is not None) else None

            record = {
                "schema_version": "1.0",
                "game_id": RicochetRobotsEnv.game_id,
                "commit_sha": commit_sha,
                "level_id": level_id,
                "rng_seed": seed,
                "tick_rate_hz": RicochetRobotsEnv.tick_rate_hz,
                "actions": actions,
                "final_score": res["final_score"],
                "frames_or_moves": res["frames_or_moves"],
                "metric_label": RicochetRobotsEnv.metric_label,
                "higher_is_better": RicochetRobotsEnv.higher_is_better,
                "determinism_hash": res["determinism_hash"],
                "agent_id": agent_id,
                "agent_tier": tier,
                "verified_at": now_iso,
                "verified_double_run": False,
                "notes": notes,
                "extra": {
                    **res.get("info", {}),
                    **(extra or {}),
                    "optimal_slides": opt_slides,
                    "optimal_gap": gap,
                },
            }

            ok, msg = verify_double_run(record)
            if not ok:
                print(f"[FAIL] {level_id} / {agent_id}: {msg}", file=sys.stderr)
                return 1
            record["verified_double_run"] = True

            out_path = RUNS_DIR / f"ricochet_robots_{level_id}_{agent_id}.json"
            out_path.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")

            gap_str = str(gap) if gap is not None else "N/A"
            opt_str = str(opt_slides) if opt_slides is not None else "N/A"
            print(
                f"{level_id:<14} {agent_id:<20} {str(res['solved']):<7} {res['frames_or_moves']:<7} "
                f"{opt_str:<5} {gap_str:<7} {res['determinism_hash'][:20]:<22} {out_path.name}"
            )

    return 0


def verify_all() -> int:
    paths = sorted(RUNS_DIR.glob("ricochet_robots_*.json"))
    if not paths:
        print("No ricochet_robots_*.json files found.", file=sys.stderr)
        return 1
    for p in paths:
        rec = json.loads(p.read_text(encoding="utf-8"))
        ok, msg = verify_double_run(rec)
        print(f"[{'PASS' if ok else 'FAIL'}] {p.name}: {msg}")
        if not ok:
            return 1
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Ricochet Robots deterministic TAS benchmark env")
    parser.add_argument("--run-all", action="store_true", help="Run all levels/agents and write verified JSON runs")
    parser.add_argument("--verify-all", action="store_true", help="Double-run verify all ricochet_robots_*.json files")
    args = parser.parse_args()
    if args.verify_all:
        return verify_all()
    return run_all()


if __name__ == "__main__":
    raise SystemExit(main())
