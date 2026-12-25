#!/usr/bin/env python3
"""Pure-Python deterministic 5x5 Hex connection environment, agents, and replay runner."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import random
import subprocess
from collections import deque
from pathlib import Path
from typing import Any

SIZE = 5
N_CELLS = SIZE * SIZE
HEX_DIRS: tuple[tuple[int, int], ...] = (
    (-1, 0),
    (-1, 1),
    (0, -1),
    (0, 1),
    (1, -1),
    (1, 0),
)
# P1 (agent) connects top row (r == 0) to bottom row (r == SIZE - 1).
# P2 (opponent) connects left col (c == 0) to right col (c == SIZE - 1).


def _neighbors(r: int, c: int) -> list[tuple[int, int]]:
    out: list[tuple[int, int]] = []
    for dr, dc in HEX_DIRS:
        nr, nc = r + dr, c + dc
        if 0 <= nr < SIZE and 0 <= nc < SIZE:
            out.append((nr, nc))
    return out


def _shortest_path_cost(board: list[list[int]], player: int) -> int:
    """0-1 BFS minimum empty cells needed for `player` to connect their sides."""
    INF = 10**6
    opp = 2 if player == 1 else 1
    dist = [[INF] * SIZE for _ in range(SIZE)]
    dq: deque[tuple[int, int]] = deque()

    if player == 1:
        for c in range(SIZE):
            cell = board[0][c]
            if cell == opp:
                continue
            cost = 0 if cell == player else 1
            dist[0][c] = cost
            if cost == 0:
                dq.appendleft((0, c))
            else:
                dq.append((0, c))
    else:
        for r in range(SIZE):
            cell = board[r][0]
            if cell == opp:
                continue
            cost = 0 if cell == player else 1
            dist[r][0] = cost
            if cost == 0:
                dq.appendleft((r, 0))
            else:
                dq.append((r, 0))

    while dq:
        r, c = dq.popleft()
        d = dist[r][c]
        if (player == 1 and r == SIZE - 1) or (player == 2 and c == SIZE - 1):
            return d
        for nr, nc in _neighbors(r, c):
            cell = board[nr][nc]
            if cell == opp:
                continue
            w = 0 if cell == player else 1
            nd = d + w
            if nd < dist[nr][nc]:
                dist[nr][nc] = nd
                if w == 0:
                    dq.appendleft((nr, nc))
                else:
                    dq.append((nr, nc))
    return INF


def _check_win(board: list[list[int]], player: int) -> bool:
    return _shortest_path_cost(board, player) == 0


def _legal_cells(board: list[list[int]]) -> list[int]:
    return [r * SIZE + c for r in range(SIZE) for c in range(SIZE) if board[r][c] == 0]


def _center_dist(cell: int) -> float:
    r, c = divmod(cell, SIZE)
    mid = (SIZE - 1) / 2.0
    return abs(r - mid) + abs(c - mid)


def _fixed_opponent_move(board: list[list[int]]) -> int:
    """Deterministic P2 policy: win now, block P1 win, else minimize P2 path - 0.8*P1 path."""
    legal = _legal_cells(board)
    for cell in legal:
        r, c = divmod(cell, SIZE)
        board[r][c] = 2
        win = _check_win(board, 2)
        board[r][c] = 0
        if win:
            return cell
    for cell in legal:
        r, c = divmod(cell, SIZE)
        board[r][c] = 1
        win = _check_win(board, 1)
        board[r][c] = 0
        if win:
            return cell

    best_key: tuple[float, float, int] | None = None
    best_cell = legal[0]
    for cell in legal:
        r, c = divmod(cell, SIZE)
        board[r][c] = 2
        p2_cost = _shortest_path_cost(board, 2)
        p1_cost = _shortest_path_cost(board, 1)
        board[r][c] = 0
        key = (p2_cost - 0.8 * p1_cost, _center_dist(cell), cell)
        if best_key is None or key < best_key:
            best_key = key
            best_cell = cell
    return best_cell


def _evaluate(board: list[list[int]]) -> float:
    p1 = _shortest_path_cost(board, 1)
    p2 = _shortest_path_cost(board, 2)
    if p1 == 0:
        return 10000.0
    if p2 == 0:
        return -10000.0
    return float((p2 - p1) * 100)


class Hex5x5Env:
    """Pure-Python deterministic 5x5 Hex environment vs fixed opponent."""

    game_id: str = "hex_5x5"
    env_name: str = "Hex5x5Env"
    tick_rate_hz: float = 1.0
    metric_label: str = "final_score"
    higher_is_better: bool = True

    def __init__(self, level_id: str = "standard_5x5", seed: int = 42) -> None:
        self.level_id = level_id
        self.seed = int(seed)
        self.board: list[list[int]] = []
        self.plies = 0
        self.winner = 0
        self.done = False
        self.reset(level_id=level_id, seed=seed)

    def reset(self, level_id: str = "standard_5x5", seed: int = 42) -> dict[str, Any]:
        if level_id != "standard_5x5":
            raise ValueError(f"Unknown level_id {level_id!r}")
        self.level_id = level_id
        self.seed = int(seed)
        self.board = [[0] * SIZE for _ in range(SIZE)]
        self.plies = 0
        self.winner = 0
        self.done = False
        return self.snapshot()

    def legal_actions(self) -> list[int]:
        return _legal_cells(self.board)

    def step(self, action: int) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        cell = int(action)
        if not (0 <= cell < N_CELLS):
            raise ValueError(f"Invalid cell {cell}")
        if self.done:
            return self.snapshot(), 0.0, True, self._info()
        r, c = divmod(cell, SIZE)
        if self.board[r][c] != 0:
            raise ValueError(f"Cell {cell} already occupied")
        prev = self.score()

        self.board[r][c] = 1
        self.plies += 1
        if _check_win(self.board, 1):
            self.winner = 1
            self.done = True
            return self.snapshot(), self.score() - prev, True, self._info()

        opp = _fixed_opponent_move(self.board)
        orow, ocol = divmod(opp, SIZE)
        self.board[orow][ocol] = 2
        self.plies += 1
        if _check_win(self.board, 2):
            self.winner = 2
            self.done = True

        return self.snapshot(), self.score() - prev, self.done, self._info()

    def _info(self) -> dict[str, Any]:
        return {
            "plies": self.plies,
            "winner": self.winner,
            "won": self.winner == 1,
            "solved": self.winner == 1,
            "done": self.done,
        }

    def score(self) -> float:
        if self.winner == 1:
            return 1000.0 - float(self.plies)
        if self.winner == 2:
            return -1000.0 + float(self.plies)
        return -float(self.plies)

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "board": [row[:] for row in self.board],
            "plies": self.plies,
            "winner": self.winner,
            "done": self.done,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = snap["level_id"]
        self.seed = int(snap["seed"])
        self.board = [row[:] for row in snap["board"]]
        self.plies = int(snap["plies"])
        self.winner = int(snap["winner"])
        self.done = bool(snap["done"])

    def state_hash(self) -> str:
        payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
        return "sha256:" + hashlib.sha256(payload).hexdigest()


def run_random_baseline(level_id: str = "standard_5x5", seed: int = 42) -> tuple[list[int], dict[str, Any]]:
    env = Hex5x5Env(level_id=level_id, seed=seed)
    rng = random.Random(seed)
    actions: list[int] = []
    while not env.done:
        cell = rng.choice(env.legal_actions())
        actions.append(cell)
        env.step(cell)
    return actions, {"strategy": "seeded_random_legal_cell"}


def _ordered_candidates(board: list[list[int]], max_k: int = 10) -> list[int]:
    legal = _legal_cells(board)
    scored: list[tuple[float, float, int]] = []
    for cell in legal:
        r, c = divmod(cell, SIZE)
        board[r][c] = 1
        p1 = _shortest_path_cost(board, 1)
        p2 = _shortest_path_cost(board, 2)
        board[r][c] = 0
        if p1 == 0:
            return [cell]
        scored.append((float(p1 - p2), _center_dist(cell), cell))
    scored.sort()
    return [cell for _, _, cell in scored[:max_k]]


def _alphabeta(
    board: list[list[int]],
    depth: int,
    alpha: float,
    beta: float,
    maximizing: bool,
) -> tuple[float, int]:
    if _check_win(board, 1):
        return 10000.0 + depth, -1
    if _check_win(board, 2):
        return -10000.0 - depth, -1
    legal = _legal_cells(board)
    if depth == 0 or not legal:
        return _evaluate(board), -1

    if maximizing:
        best_val = -1e9
        best_cell = legal[0]
        for cell in _ordered_candidates(board, max_k=10):
            r, c = divmod(cell, SIZE)
            board[r][c] = 1
            val, _ = _alphabeta(board, depth - 1, alpha, beta, False)
            board[r][c] = 0
            if val > best_val:
                best_val = val
                best_cell = cell
            alpha = max(alpha, best_val)
            if alpha >= beta:
                break
        return best_val, best_cell
    else:
        opp = _fixed_opponent_move(board)
        r, c = divmod(opp, SIZE)
        board[r][c] = 2
        val, _ = _alphabeta(board, depth - 1, alpha, beta, True)
        board[r][c] = 0
        return val, opp


def run_alphabeta_agent(
    level_id: str = "standard_5x5",
    seed: int = 42,
    depth: int = 6,
) -> tuple[list[int], dict[str, Any]]:
    env = Hex5x5Env(level_id=level_id, seed=seed)
    actions: list[int] = []
    while not env.done:
        _val, cell = _alphabeta([row[:] for row in env.board], depth, -1e9, 1e9, True)
        actions.append(cell)
        env.step(cell)
    return actions, {"strategy": f"alphabeta_01bfs_depth_{depth}_fixed_opp"}


def replay_once(level_id: str, seed: int, actions: list[int]) -> dict[str, Any]:
    env = Hex5x5Env(level_id=level_id, seed=seed)
    for act in actions:
        if env.done:
            break
        env.step(act)
    return {
        "plies": env.plies,
        "winner": env.winner,
        "solved": env.winner == 1,
        "final_score": env.score(),
        "determinism_hash": env.state_hash(),
    }


def _get_commit_sha(root: Path) -> str:
    try:
        r = subprocess.run(["git", "rev-parse", "HEAD"], cwd=root, capture_output=True, text=True, timeout=5)
        if r.returncode == 0 and r.stdout.strip():
            return r.stdout.strip()
    except Exception:
        pass
    return "0000000000000000000000000000000000000000"


def main() -> int:
    root = Path(__file__).resolve().parent.parent.parent
    runs_dir = root / "submissions" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    commit_sha = _get_commit_sha(root)
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    t = Hex5x5Env("standard_5x5", 42)
    s0, h0 = t.snapshot(), t.state_hash()
    t.step(12)
    t.restore(s0)
    assert t.state_hash() == h0, "snapshot/restore mismatch"

    summary = []
    for agent_id, fn in [
        ("random_baseline", run_random_baseline),
        ("alphabeta_agent", run_alphabeta_agent),
    ]:
        level_id, seed = "standard_5x5", 42
        actions, extra = fn(level_id, seed)
        r1 = replay_once(level_id, seed, actions)
        r2 = replay_once(level_id, seed, actions)
        assert r1 == r2, f"Non-deterministic {level_id}/{agent_id}"
        rec = {
            "schema_version": "1.0",
            "game_id": Hex5x5Env.game_id,
            "env_name": Hex5x5Env.env_name,
            "commit_sha": commit_sha,
            "level_id": level_id,
            "agent_id": agent_id,
            "rng_seed": seed,
            "tick_rate_hz": Hex5x5Env.tick_rate_hz,
            "actions": actions,
            "plies": r1["plies"],
            "winner": r1["winner"],
            "solved": r1["solved"],
            "final_score": r1["final_score"],
            "frames_or_moves": r1["plies"],
            "metric_label": Hex5x5Env.metric_label,
            "higher_is_better": Hex5x5Env.higher_is_better,
            "determinism_hash": r1["determinism_hash"],
            "double_run_verified": True,
            "verified_double_run": True,
            "verified_at": now_iso,
            "extra": extra,
        }
        out = runs_dir / f"batchi_hex_5x5_{agent_id}.json"
        out.write_text(json.dumps(rec, indent=2) + "\n", encoding="utf-8")
        summary.append({"file": str(out.relative_to(root)), **r1, "agent_id": agent_id})
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
