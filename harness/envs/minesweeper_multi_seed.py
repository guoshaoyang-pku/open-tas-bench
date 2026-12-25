"""Multi-seed (10 fixed seeds) no-guess Minesweeper logic suite.

Runs a single deterministic action tape sequentially across 10 fixed seeds
[7, 13, 29, 42, 101, 256, 512, 1024, 2025, 9999] on 9x9 / 10-mine boards.
Every board is deterministically selected to be 100% solvable by pure
constraint logic (single-cell + pairwise subset elimination) from the
guaranteed-safe center opening (4, 4) with ZERO guesses.

Primary metric: boards_cleared across the 10 seeds (higher is better, max 10).
Pure Python stdlib, bit-exact deterministic JSON-serializable snapshot/restore.
"""
from __future__ import annotations

import copy
import random
from collections import deque
from typing import Any

from harness.runner import BaseEnv

FIXED_SEEDS: list[int] = [7, 13, 29, 42, 101, 256, 512, 1024, 2025, 9999]
ROWS = 9
COLS = 9
NUM_MINES = 10
START_POS = (4, 4)

UNREVEALED = 0
REVEALED = 1
FLAGGED = 2


def _neighbors(r: int, c: int, rows: int = ROWS, cols: int = COLS) -> list[tuple[int, int]]:
    out: list[tuple[int, int]] = []
    for dr in (-1, 0, 1):
        nr = r + dr
        if 0 <= nr < rows:
            for dc in (-1, 0, 1):
                if dr == 0 and dc == 0:
                    continue
                nc = c + dc
                if 0 <= nc < cols:
                    out.append((nr, nc))
    return out


def _build_adj(mines: set[tuple[int, int]], rows: int = ROWS, cols: int = COLS) -> list[list[int]]:
    adj = [[0] * cols for _ in range(rows)]
    for r in range(rows):
        for c in range(cols):
            if (r, c) in mines:
                adj[r][c] = -1
            else:
                adj[r][c] = sum(1 for nr, nc in _neighbors(r, c, rows, cols) if (nr, nc) in mines)
    return adj


def _logic_solvable_no_guess(mines: set[tuple[int, int]], adj: list[list[int]]) -> bool:
    """Verify a board is 100% solvable from START_POS using pure logical deduction."""
    vis = [[UNREVEALED] * COLS for _ in range(ROWS)]

    def reveal(sr: int, sc: int) -> None:
        if vis[sr][sc] != UNREVEALED:
            return
        q: deque[tuple[int, int]] = deque([(sr, sc)])
        vis[sr][sc] = REVEALED
        while q:
            cr, cc = q.popleft()
            if adj[cr][cc] == 0:
                for nr, nc in _neighbors(cr, cc):
                    if vis[nr][nc] == UNREVEALED:
                        vis[nr][nc] = REVEALED
                        if adj[nr][nc] == 0:
                            q.append((nr, nc))

    reveal(*START_POS)
    total_safe = ROWS * COLS - NUM_MINES

    while True:
        revealed_count = sum(1 for r in range(ROWS) for c in range(COLS) if vis[r][c] == REVEALED)
        if revealed_count == total_safe:
            return True

        progressed = False
        constraints: list[tuple[frozenset[tuple[int, int]], int]] = []
        for r in range(ROWS):
            for c in range(COLS):
                if vis[r][c] != REVEALED or adj[r][c] <= 0:
                    continue
                nbrs = _neighbors(r, c)
                unrev = [p for p in nbrs if vis[p[0]][p[1]] == UNREVEALED]
                if not unrev:
                    continue
                flagged = sum(1 for p in nbrs if vis[p[0]][p[1]] == FLAGGED)
                rem = adj[r][c] - flagged
                if rem == 0:
                    for nr, nc in unrev:
                        reveal(nr, nc)
                    progressed = True
                elif rem == len(unrev):
                    for nr, nc in unrev:
                        vis[nr][nc] = FLAGGED
                    progressed = True
                else:
                    constraints.append((frozenset(unrev), rem))

        if progressed:
            continue

        # Pairwise subset deduction: if A is subset of B, (B - A) has (mB - mA) mines
        deduced_safe: set[tuple[int, int]] = set()
        deduced_mine: set[tuple[int, int]] = set()
        n = len(constraints)
        for i in range(n):
            sa, ma = constraints[i]
            for j in range(n):
                if i == j:
                    continue
                sb, mb = constraints[j]
                if len(sa) < len(sb) and sa.issubset(sb):
                    diff = sb - sa
                    dm = mb - ma
                    if dm == 0:
                        deduced_safe.update(diff)
                    elif dm == len(diff):
                        deduced_mine.update(diff)

        if deduced_safe or deduced_mine:
            for r, c in deduced_mine:
                vis[r][c] = FLAGGED
            for r, c in deduced_safe:
                reveal(r, c)
            continue

        return False


_BOARD_CACHE: dict[int, tuple[list[list[int]], set[tuple[int, int]], int]] = {}


def _get_no_guess_board(seed: int) -> tuple[list[list[int]], set[tuple[int, int]], int]:
    """Deterministically generate and cache a verified no-guess board for `seed`."""
    if seed in _BOARD_CACHE:
        adj, mines, attempt = _BOARD_CACHE[seed]
        return [list(row) for row in adj], set(mines), attempt

    safe_zone = {(r, c) for r in range(START_POS[0] - 1, START_POS[0] + 2)
                 for c in range(START_POS[1] - 1, START_POS[1] + 2)}
    candidates = [(r, c) for r in range(ROWS) for c in range(COLS) if (r, c) not in safe_zone]

    for attempt in range(500):
        rng = random.Random(seed * 100003 + attempt)
        mines = set(rng.sample(candidates, NUM_MINES))
        adj = _build_adj(mines)
        if _logic_solvable_no_guess(mines, adj):
            _BOARD_CACHE[seed] = (adj, mines, attempt)
            return [list(row) for row in adj], set(mines), attempt

    raise RuntimeError(f"Could not generate no-guess board for seed {seed}")


class MinesweeperMultiSeedEnv(BaseEnv):
    game_id = "minesweeper_multi_seed"
    tick_rate_hz = 1.0
    metric_label = "boards_cleared"
    higher_is_better = True

    MAX_ACTIONS_PER_SEED = 120

    def __init__(self) -> None:
        self.level_id = "suite-10seeds-noguess"
        self.suite_seed = 0
        self.seeds: list[int] = list(FIXED_SEEDS)
        self.seed_idx = 0
        self.per_seed_cleared: list[bool] = []
        self.per_seed_clicks: list[int] = []
        self.per_seed_revealed: list[int] = []
        self.per_seed_attempt: list[int] = []
        self.total_actions = 0
        self.done = False

        # Active board state
        self.mines: set[tuple[int, int]] = set()
        self.adj: list[list[int]] = []
        self.vis: list[list[int]] = []
        self.board_attempt = 0
        self.board_clicks = 0

    def _reveal_flood(self, r: int, c: int) -> bool:
        """Returns True if a mine was hit."""
        if self.vis[r][c] != UNREVEALED:
            return False
        if (r, c) in self.mines:
            self.vis[r][c] = REVEALED
            return True
        q: deque[tuple[int, int]] = deque([(r, c)])
        self.vis[r][c] = REVEALED
        while q:
            cr, cc = q.popleft()
            if self.adj[cr][cc] == 0:
                for nr, nc in _neighbors(cr, cc):
                    if self.vis[nr][nc] == UNREVEALED and (nr, nc) not in self.mines:
                        self.vis[nr][nc] = REVEALED
                        if self.adj[nr][nc] == 0:
                            q.append((nr, nc))
        return False

    def _load_seed(self, idx: int) -> None:
        adj, mines, attempt = _get_no_guess_board(self.seeds[idx])
        self.adj = adj
        self.mines = mines
        self.board_attempt = attempt
        self.vis = [[UNREVEALED] * COLS for _ in range(ROWS)]
        self.board_clicks = 0

    def reset(self, seed: int = 0, level_id: str = "suite-10seeds-noguess") -> dict[str, Any]:
        self.suite_seed = int(seed)
        self.level_id = str(level_id)
        self.seeds = list(FIXED_SEEDS)
        self.seed_idx = 0
        self.per_seed_cleared = []
        self.per_seed_clicks = []
        self.per_seed_revealed = []
        self.per_seed_attempt = []
        self.total_actions = 0
        self.done = False
        self._load_seed(0)
        return self.snapshot()

    def _revealed_safe_count(self) -> int:
        return sum(
            1
            for r in range(ROWS)
            for c in range(COLS)
            if self.vis[r][c] == REVEALED and (r, c) not in self.mines
        )

    def _finish_current_board(self, cleared: bool) -> None:
        self.per_seed_cleared.append(cleared)
        self.per_seed_clicks.append(self.board_clicks)
        self.per_seed_revealed.append(self._revealed_safe_count())
        self.per_seed_attempt.append(self.board_attempt)
        self.seed_idx += 1
        if self.seed_idx >= len(self.seeds):
            self.done = True
        else:
            self._load_seed(self.seed_idx)

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self.snapshot(), 0.0, True, self._info()

        self.total_actions += 1
        self.board_clicks += 1
        kind = str(action[0])
        r, c = int(action[1]), int(action[2])
        hit_mine = False

        if 0 <= r < ROWS and 0 <= c < COLS:
            if kind == "reveal":
                hit_mine = self._reveal_flood(r, c)
            elif kind == "flag":
                if self.vis[r][c] == UNREVEALED:
                    self.vis[r][c] = FLAGGED
                elif self.vis[r][c] == FLAGGED:
                    self.vis[r][c] = UNREVEALED
            elif kind == "chord":
                if self.vis[r][c] == REVEALED and self.adj[r][c] > 0:
                    nbrs = _neighbors(r, c)
                    flagged = sum(1 for nr, nc in nbrs if self.vis[nr][nc] == FLAGGED)
                    if flagged == self.adj[r][c]:
                        for nr, nc in nbrs:
                            if self.vis[nr][nc] == UNREVEALED:
                                if self._reveal_flood(nr, nc):
                                    hit_mine = True
                                    break

        total_safe = ROWS * COLS - NUM_MINES
        reward = 0.0
        if hit_mine:
            self._finish_current_board(False)
        elif self._revealed_safe_count() == total_safe:
            reward = 1.0
            self._finish_current_board(True)
        elif self.board_clicks >= self.MAX_ACTIONS_PER_SEED:
            self._finish_current_board(False)

        return self.snapshot(), reward, self.done, self._info()

    def _info(self) -> dict[str, Any]:
        cleared_list = list(self.per_seed_cleared)
        n_cleared = sum(1 for ok in cleared_list if ok)
        return {
            "level_id": self.level_id,
            "seeds": list(self.seeds),
            "seeds_completed": len(cleared_list),
            "boards_cleared": n_cleared,
            "clear_rate": round(n_cleared / len(self.seeds), 4),
            "per_seed_cleared": cleared_list,
            "per_seed_clicks": list(self.per_seed_clicks),
            "per_seed_revealed": list(self.per_seed_revealed),
            "per_seed_board_attempt": list(self.per_seed_attempt),
            "total_actions": self.total_actions,
            "mean_clicks": (
                round(sum(self.per_seed_clicks) / len(self.per_seed_clicks), 2)
                if self.per_seed_clicks
                else 0.0
            ),
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "suite_seed": self.suite_seed,
            "seed_idx": self.seed_idx,
            "per_seed_cleared": list(self.per_seed_cleared),
            "per_seed_clicks": list(self.per_seed_clicks),
            "per_seed_revealed": list(self.per_seed_revealed),
            "per_seed_attempt": list(self.per_seed_attempt),
            "total_actions": self.total_actions,
            "done": self.done,
            "board_attempt": self.board_attempt,
            "board_clicks": self.board_clicks,
            "vis": [list(row) for row in self.vis],
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = snap["level_id"]
        self.suite_seed = snap["suite_seed"]
        self.seed_idx = snap["seed_idx"]
        self.per_seed_cleared = list(snap["per_seed_cleared"])
        self.per_seed_clicks = list(snap["per_seed_clicks"])
        self.per_seed_revealed = list(snap["per_seed_revealed"])
        self.per_seed_attempt = list(snap["per_seed_attempt"])
        self.total_actions = snap["total_actions"]
        self.done = snap["done"]
        if not self.done and self.seed_idx < len(self.seeds):
            adj, mines, attempt = _get_no_guess_board(self.seeds[self.seed_idx])
            self.adj = adj
            self.mines = mines
            self.board_attempt = attempt
        self.board_clicks = snap["board_clicks"]
        self.vis = [list(row) for row in snap["vis"]]

    def score(self) -> float:
        return float(sum(1 for ok in self.per_seed_cleared if ok))


def run_naive_sweep_baseline(
    level_id: str = "suite-10seeds-noguess", seed: int = 0
) -> tuple[list[list[Any]], dict[str, Any]]:
    """Baseline: open center (4,4), then sweep unrevealed cells row-by-row with no deduction."""
    env = MinesweeperMultiSeedEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[list[Any]] = []

    while not env.done:
        cur_idx = env.seed_idx
        if env.board_clicks == 0:
            act: list[Any] = ["reveal", START_POS[0], START_POS[1]]
            actions.append(act)
            env.step(act)
            continue
        chosen: list[Any] | None = None
        for r in range(ROWS):
            for c in range(COLS):
                if env.vis[r][c] == UNREVEALED:
                    chosen = ["reveal", r, c]
                    break
            if chosen is not None:
                break
        if chosen is None or env.seed_idx != cur_idx:
            break
        actions.append(chosen)
        env.step(chosen)

    return actions, {"policy": "naive_row_sweep_10seeds"}


def run_constraint_logic_solver(
    level_id: str = "suite-10seeds-noguess", seed: int = 0
) -> tuple[list[list[Any]], dict[str, Any]]:
    """Pure constraint-logic solver (single-cell + pairwise subset elimination, zero guesses)."""
    env = MinesweeperMultiSeedEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[list[Any]] = []

    while not env.done:
        if env.board_clicks == 0:
            act: list[Any] = ["reveal", START_POS[0], START_POS[1]]
            actions.append(act)
            env.step(act)
            continue

        # 1. Single-cell rules
        emitted: list[Any] | None = None
        constraints: list[tuple[frozenset[tuple[int, int]], int]] = []
        for r in range(ROWS):
            for c in range(COLS):
                if env.vis[r][c] != REVEALED or env.adj[r][c] <= 0:
                    continue
                nbrs = _neighbors(r, c)
                unrev = [p for p in nbrs if env.vis[p[0]][p[1]] == UNREVEALED]
                if not unrev:
                    continue
                flagged = sum(1 for p in nbrs if env.vis[p[0]][p[1]] == FLAGGED)
                rem = env.adj[r][c] - flagged
                if rem == 0:
                    emitted = ["reveal", unrev[0][0], unrev[0][1]]
                    break
                if rem == len(unrev):
                    emitted = ["flag", unrev[0][0], unrev[0][1]]
                    break
                constraints.append((frozenset(unrev), rem))
            if emitted is not None:
                break

        # 2. Pairwise subset elimination
        if emitted is None:
            n = len(constraints)
            for i in range(n):
                sa, ma = constraints[i]
                for j in range(n):
                    if i == j:
                        continue
                    sb, mb = constraints[j]
                    if len(sa) < len(sb) and sa.issubset(sb):
                        diff = sorted(sb - sa)
                        dm = mb - ma
                        if dm == 0:
                            emitted = ["reveal", diff[0][0], diff[0][1]]
                            break
                        if dm == len(diff):
                            emitted = ["flag", diff[0][0], diff[0][1]]
                            break
                if emitted is not None:
                    break

        if emitted is None:
            # Should never trigger on verified no-guess boards.
            break

        actions.append(emitted)
        env.step(emitted)

    return actions, {"policy": "constraint_logic_no_guess_10seeds"}


__all__ = [
    "MinesweeperMultiSeedEnv",
    "FIXED_SEEDS",
    "run_naive_sweep_baseline",
    "run_constraint_logic_solver",
]
