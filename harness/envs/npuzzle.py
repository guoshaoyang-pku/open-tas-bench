#!/usr/bin/env python3
"""Deterministic 15-Puzzle (4x4 N-Puzzle) environment and solvers for open-tas-bench.

Action space:
    "U", "D", "L", "R" — move the blank (0) tile up, down, left, or right.
    Goal state: (1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 0).

Solvers:
    - run_greedy_baseline: Greedy Manhattan + Linear Conflict non-revisiting baseline.
    - run_ida_star_solver: Exact IDA* with admissible Manhattan + Linear Conflict heuristic
      (guarantees minimum-move optimal solution).
"""
from __future__ import annotations

import datetime as dt
import json
import random
import sys
import time
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from harness.runner import BaseEnv, get_commit_sha, verify_replay_double_run

SIZE = 4
N_CELLS = SIZE * SIZE
GOAL: tuple[int, ...] = tuple(list(range(1, N_CELLS)) + [0])

GOAL_POS: dict[int, tuple[int, int]] = {
    val: (idx // SIZE, idx % SIZE) for idx, val in enumerate(GOAL)
}

DIRS: dict[str, tuple[int, int]] = {
    "U": (-1, 0),
    "D": (1, 0),
    "L": (0, -1),
    "R": (0, 1),
}
OPPOSITE: dict[str, str] = {"U": "D", "D": "U", "L": "R", "R": "L"}
DIR_ORDER: tuple[str, ...] = ("U", "D", "L", "R")

LEVEL_SCRAMBLE_STEPS: dict[str, int] = {
    "default": 28,
    "standard-4x4": 28,
    "scramble-28": 28,
    "scramble-40": 40,
    "scramble-50": 50,
}

# Precompute Manhattan distance table: MANHATTAN_DIST[tile][pos]
MANHATTAN_DIST: list[list[int]] = [[0] * N_CELLS for _ in range(N_CELLS)]
for _tile in range(1, N_CELLS):
    _gr, _gc = GOAL_POS[_tile]
    for _pos in range(N_CELLS):
        _r, _c = divmod(_pos, SIZE)
        MANHATTAN_DIST[_tile][_pos] = abs(_r - _gr) + abs(_c - _gc)


def is_solvable(board: tuple[int, ...] | list[int]) -> bool:
    """Check standard 4x4 15-puzzle solvability via inversion count + blank row."""
    flat = [x for x in board if x != 0]
    inversions = 0
    for i in range(len(flat)):
        for j in range(i + 1, len(flat)):
            if flat[i] > flat[j]:
                inversions += 1
    blank_row_from_bottom = SIZE - (list(board).index(0) // SIZE)
    return (inversions + blank_row_from_bottom) % 2 == 1


def manhattan(board: tuple[int, ...] | list[int]) -> int:
    total = 0
    for pos, tile in enumerate(board):
        if tile != 0:
            total += MANHATTAN_DIST[tile][pos]
    return total


def linear_conflict(board: tuple[int, ...] | list[int]) -> int:
    """Count admissible linear conflicts (2 extra moves per conflicting pair)."""
    conflicts = 0
    # Row conflicts
    for r in range(SIZE):
        row_start = r * SIZE
        goal_cols: list[int] = []
        for c in range(SIZE):
            tile = board[row_start + c]
            if tile != 0:
                gr, gc = GOAL_POS[tile]
                if gr == r:
                    goal_cols.append(gc)
        n = len(goal_cols)
        for i in range(n):
            for j in range(i + 1, n):
                if goal_cols[i] > goal_cols[j]:
                    conflicts += 2

    # Column conflicts
    for c in range(SIZE):
        goal_rows: list[int] = []
        for r in range(SIZE):
            tile = board[r * SIZE + c]
            if tile != 0:
                gr, gc = GOAL_POS[tile]
                if gc == c:
                    goal_rows.append(gr)
        n = len(goal_rows)
        for i in range(n):
            for j in range(i + 1, n):
                if goal_rows[i] > goal_rows[j]:
                    conflicts += 2

    return conflicts


def heuristic_mlc(board: tuple[int, ...] | list[int]) -> int:
    """Admissible Manhattan Distance + Linear Conflict heuristic."""
    return manhattan(board) + linear_conflict(board)


def generate_board(seed: int = 0, level_id: str = "standard-4x4") -> tuple[int, ...]:
    """Generate a guaranteed-solvable seeded scramble via non-backtracking random walk."""
    n_steps = LEVEL_SCRAMBLE_STEPS.get(level_id, 28)
    rng = random.Random(seed)
    board = list(GOAL)
    blank = N_CELLS - 1
    prev_move: str | None = None

    for _ in range(n_steps):
        br, bc = divmod(blank, SIZE)
        candidates: list[str] = []
        for d in DIR_ORDER:
            if prev_move is not None and d == OPPOSITE[prev_move]:
                continue
            dr, dc = DIRS[d]
            nr, nc = br + dr, bc + dc
            if 0 <= nr < SIZE and 0 <= nc < SIZE:
                candidates.append(d)
        move = rng.choice(candidates)
        dr, dc = DIRS[move]
        nblank = (br + dr) * SIZE + (bc + dc)
        board[blank], board[nblank] = board[nblank], board[blank]
        blank = nblank
        prev_move = move

    result = tuple(board)
    assert is_solvable(result), "Generated board must be solvable"
    return result


class EnvNPuzzle(BaseEnv):
    """Deterministic 4x4 15-Puzzle environment."""

    game_id = "npuzzle"
    tick_rate_hz = 1.0
    metric_label = "Moves (lower is better)"
    higher_is_better = False

    def __init__(self) -> None:
        self.board: list[int] = list(GOAL)
        self.blank: int = N_CELLS - 1
        self.moves: int = 0
        self.done: bool = True
        self.level_id: str = "standard-4x4"
        self.seed: int = 0

    def reset(self, seed: int = 0, level_id: str = "standard-4x4") -> dict[str, Any]:
        self.seed = int(seed)
        self.level_id = level_id
        self.board = list(generate_board(self.seed, self.level_id))
        self.blank = self.board.index(0)
        self.moves = 0
        self.done = tuple(self.board) == GOAL
        return self._obs()

    def legal_actions(self) -> list[str]:
        br, bc = divmod(self.blank, SIZE)
        acts: list[str] = []
        for d in DIR_ORDER:
            dr, dc = DIRS[d]
            nr, nc = br + dr, bc + dc
            if 0 <= nr < SIZE and 0 <= nc < SIZE:
                acts.append(d)
        return acts

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self._obs(), 0.0, True, self._info(valid_move=False)
        if action not in DIRS:
            raise ValueError(f"Invalid action {action!r}; expected one of {DIR_ORDER}")
        br, bc = divmod(self.blank, SIZE)
        dr, dc = DIRS[action]
        nr, nc = br + dr, bc + dc
        valid = 0 <= nr < SIZE and 0 <= nc < SIZE
        if valid:
            nblank = nr * SIZE + nc
            self.board[self.blank], self.board[nblank] = self.board[nblank], self.board[self.blank]
            self.blank = nblank
        self.moves += 1
        self.done = tuple(self.board) == GOAL
        reward = 100.0 if self.done else -1.0
        return self._obs(), reward, self.done, self._info(valid_move=valid)

    def snapshot(self) -> dict[str, Any]:
        return {
            "board": list(self.board),
            "blank": self.blank,
            "moves": self.moves,
            "done": self.done,
            "level_id": self.level_id,
            "seed": self.seed,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.board = list(snap["board"])
        self.blank = int(snap["blank"])
        self.moves = int(snap["moves"])
        self.done = bool(snap["done"])
        self.level_id = str(snap["level_id"])
        self.seed = int(snap["seed"])

    def score(self) -> float:
        return float(self.moves)

    def render_ascii(self) -> str:
        lines: list[str] = []
        for r in range(SIZE):
            row_vals = [f"{v:2d}" if v != 0 else " ." for v in self.board[r * SIZE : (r + 1) * SIZE]]
            lines.append(" ".join(row_vals))
        return "\n".join(lines)

    def _obs(self) -> dict[str, Any]:
        return {"board": tuple(self.board), "blank": self.blank, "moves": self.moves}

    def _info(self, valid_move: bool = True) -> dict[str, Any]:
        m = manhattan(self.board)
        lc = linear_conflict(self.board)
        return {
            "solved": tuple(self.board) == GOAL,
            "valid_move": valid_move,
            "manhattan": m,
            "linear_conflict": lc,
            "heuristic": m + lc,
        }


def run_greedy_baseline(
    level_id: str = "standard-4x4", seed: int = 42, max_moves: int = 200
) -> tuple[list[str], dict[str, Any]]:
    """Greedy Manhattan+LC policy preferring unvisited states, capped at max_moves."""
    env = EnvNPuzzle()
    env.reset(seed=seed, level_id=level_id)
    initial_m = manhattan(env.board)
    initial_lc = linear_conflict(env.board)

    visited: set[tuple[int, ...]] = {tuple(env.board)}
    actions: list[str] = []
    prev_move: str | None = None

    for _ in range(max_moves):
        if env.done:
            break
        br, bc = divmod(env.blank, SIZE)
        scored_unvisited: list[tuple[int, int, str, tuple[int, ...]]] = []
        scored_any: list[tuple[int, int, str, tuple[int, ...]]] = []

        for idx, d in enumerate(DIR_ORDER):
            if prev_move is not None and d == OPPOSITE[prev_move]:
                continue
            dr, dc = DIRS[d]
            nr, nc = br + dr, bc + dc
            if not (0 <= nr < SIZE and 0 <= nc < SIZE):
                continue
            nblank = nr * SIZE + nc
            nb = list(env.board)
            nb[env.blank], nb[nblank] = nb[nblank], nb[env.blank]
            nb_t = tuple(nb)
            h = heuristic_mlc(nb_t)
            entry = (h, idx, d, nb_t)
            scored_any.append(entry)
            if nb_t not in visited:
                scored_unvisited.append(entry)

        if scored_unvisited:
            _, _, chosen, chosen_board = min(scored_unvisited)
        elif scored_any:
            _, _, chosen, chosen_board = min(scored_any)
        else:
            break

        env.step(chosen)
        actions.append(chosen)
        visited.add(chosen_board)
        prev_move = chosen

    return actions, {
        "solver": "greedy_manhattan_lc_baseline",
        "solved": env.done,
        "initial_manhattan": initial_m,
        "initial_linear_conflict": initial_lc,
        "initial_heuristic": initial_m + initial_lc,
        "final_manhattan": manhattan(env.board),
        "final_linear_conflict": linear_conflict(env.board),
        "max_moves_cap": max_moves,
        "unique_states_visited": len(visited),
    }


def _ida_star_solve(
    start_board: tuple[int, ...], max_nodes: int = 5_000_000
) -> tuple[list[str] | None, int, list[int]]:
    """Fast in-place IDA* with incremental Manhattan + exact Linear Conflict."""
    board = list(start_board)
    blank = board.index(0)
    goal_list = list(GOAL)

    start_h = heuristic_mlc(board)
    if start_h == 0:
        return [], 0, [0]

    bound = start_h
    path: list[str] = []
    nodes = 0
    bounds_history: list[int] = []

    # Precompute legal neighbors for each blank index
    neighbors: list[list[tuple[str, int]]] = [[] for _ in range(N_CELLS)]
    for pos in range(N_CELLS):
        r, c = divmod(pos, SIZE)
        for d in DIR_ORDER:
            dr, dc = DIRS[d]
            nr, nc = r + dr, c + dc
            if 0 <= nr < SIZE and 0 <= nc < SIZE:
                neighbors[pos].append((d, nr * SIZE + nc))

    def dfs(g: int, blank_idx: int, prev_dir: str | None, cur_m: int) -> int | str:
        nonlocal nodes
        nodes += 1
        if nodes > max_nodes:
            return "LIMIT"
        h = cur_m + linear_conflict(board)
        f = g + h
        if f > bound:
            return f
        if board == goal_list:
            return "FOUND"

        min_excess = 10**9
        for d, nblank in neighbors[blank_idx]:
            if prev_dir is not None and d == OPPOSITE[prev_dir]:
                continue
            moved_tile = board[nblank]
            delta_m = MANHATTAN_DIST[moved_tile][blank_idx] - MANHATTAN_DIST[moved_tile][nblank]

            # Apply move in place
            board[blank_idx] = moved_tile
            board[nblank] = 0
            path.append(d)

            res = dfs(g + 1, nblank, d, cur_m + delta_m)
            if res == "FOUND" or res == "LIMIT":
                return res
            if isinstance(res, int) and res < min_excess:
                min_excess = res

            # Undo move in place
            path.pop()
            board[nblank] = moved_tile
            board[blank_idx] = 0

        return min_excess

    init_m = manhattan(board)
    while True:
        bounds_history.append(bound)
        res = dfs(0, blank, None, init_m)
        if res == "FOUND":
            return list(path), nodes, bounds_history
        if res == "LIMIT" or not isinstance(res, int) or res >= 10**9:
            return None, nodes, bounds_history
        bound = res


def run_ida_star_solver(
    level_id: str = "standard-4x4", seed: int = 42, max_nodes: int = 5_000_000
) -> tuple[list[str], dict[str, Any]]:
    """Exact IDA* solver with Manhattan + Linear Conflict heuristic."""
    env = EnvNPuzzle()
    env.reset(seed=seed, level_id=level_id)
    initial_board = tuple(env.board)
    initial_m = manhattan(initial_board)
    initial_lc = linear_conflict(initial_board)

    t0 = time.perf_counter()
    sol, nodes, bounds = _ida_star_solve(initial_board, max_nodes=max_nodes)
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)

    if sol is None:
        return [], {
            "solver": "ida_star_manhattan_lc",
            "solved": False,
            "nodes_expanded": nodes,
            "elapsed_ms": elapsed_ms,
        }

    return sol, {
        "solver": "ida_star_manhattan_lc",
        "solved": True,
        "optimal_moves": len(sol),
        "solvable_check": is_solvable(initial_board),
        "initial_manhattan": initial_m,
        "initial_linear_conflict": initial_lc,
        "initial_heuristic": initial_m + initial_lc,
        "nodes_expanded": nodes,
        "ida_bounds": bounds,
        "elapsed_ms": elapsed_ms,
    }


def _save_verified_runs(seed: int = 42, level_id: str = "standard-4x4") -> int:
    runs_dir = ROOT / "submissions" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    commit_sha = get_commit_sha()
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    suites = [
        (
            "greedy_baseline",
            "baseline",
            run_greedy_baseline,
            "Greedy Manhattan + Linear Conflict non-revisiting baseline (capped at 200 moves).",
        ),
        (
            "ida_star_mlc",
            "solver",
            run_ida_star_solver,
            "Exact IDA* solver with admissible Manhattan Distance + Linear Conflict heuristic.",
        ),
    ]

    for agent_id, tier, fn, notes in suites:
        actions, extra = fn(level_id=level_id, seed=seed)
        env = EnvNPuzzle()
        env.reset(seed=seed, level_id=level_id)
        done = False
        steps = 0
        last_info: dict[str, Any] = {}
        for act in actions:
            if done:
                break
            _, _, done, last_info = env.step(act)
            steps += 1

        replay = {
            "schema_version": "1.0",
            "game_id": EnvNPuzzle.game_id,
            "commit_sha": commit_sha,
            "level_id": level_id,
            "rng_seed": seed,
            "tick_rate_hz": EnvNPuzzle.tick_rate_hz,
            "actions": actions,
            "final_score": env.score(),
            "frames_or_moves": steps,
            "metric_label": EnvNPuzzle.metric_label,
            "higher_is_better": EnvNPuzzle.higher_is_better,
            "determinism_hash": env.state_hash(),
            "agent_id": agent_id,
            "agent_tier": tier,
            "verified_at": now_iso,
            "verified_double_run": False,
            "notes": notes,
            "extra": {**last_info, **extra},
        }
        ok, msg = verify_replay_double_run(EnvNPuzzle, replay)
        if not ok:
            print(f"[FAIL] npuzzle / {agent_id}: {msg}", file=sys.stderr)
            return 1
        replay["verified_double_run"] = True

        out_name = f"npuzzle__{level_id}__{agent_id}.json"
        out_path = runs_dir / out_name
        out_path.write_text(json.dumps(replay, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"[VERIFIED] {out_path} -> {msg} | solved={replay['extra'].get('solved')}")
    return 0


if __name__ == "__main__":
    raise SystemExit(_save_verified_runs())
