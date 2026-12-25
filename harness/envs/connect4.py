#!/usr/bin/env python3
"""Self-contained deterministic Connect Four environment, agents, and verifier."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import random
import subprocess
from pathlib import Path
from typing import Any

ROWS = 6
COLS = 7
COL_ORDER: tuple[int, ...] = (3, 2, 4, 1, 5, 0, 6)


def _check_win(board: list[list[int]], player: int) -> bool:
    for r in range(ROWS):
        for c in range(COLS - 3):
            if all(board[r][c + i] == player for i in range(4)):
                return True
    for r in range(ROWS - 3):
        for c in range(COLS):
            if all(board[r + i][c] == player for i in range(4)):
                return True
    for r in range(ROWS - 3):
        for c in range(COLS - 3):
            if all(board[r + i][c + i] == player for i in range(4)):
                return True
    for r in range(3, ROWS):
        for c in range(COLS - 3):
            if all(board[r - i][c + i] == player for i in range(4)):
                return True
    return False


def _drop_row(board: list[list[int]], col: int) -> int:
    for r in range(ROWS - 1, -1, -1):
        if board[r][col] == 0:
            return r
    return -1


def _legal_cols(board: list[list[int]]) -> list[int]:
    return [c for c in COL_ORDER if board[0][c] == 0]


def _fixed_opponent_move(board: list[list[int]]) -> int:
    """Deterministic opponent (player 2): win now, else block win, else center-out."""
    legal = _legal_cols(board)
    for c in legal:
        r = _drop_row(board, c)
        board[r][c] = 2
        win = _check_win(board, 2)
        board[r][c] = 0
        if win:
            return c
    for c in legal:
        r = _drop_row(board, c)
        board[r][c] = 1
        win = _check_win(board, 1)
        board[r][c] = 0
        if win:
            return c
    return legal[0]


def _eval_window(win: list[int], player: int) -> int:
    opp = 2 if player == 1 else 1
    p_cnt = win.count(player)
    o_cnt = win.count(opp)
    e_cnt = win.count(0)
    if p_cnt == 4:
        return 10000
    if p_cnt == 3 and e_cnt == 1:
        return 50
    if p_cnt == 2 and e_cnt == 2:
        return 8
    if o_cnt == 3 and e_cnt == 1:
        return -80
    if o_cnt == 2 and e_cnt == 2:
        return -6
    return 0


def _evaluate(board: list[list[int]], player: int = 1) -> int:
    score = 0
    center = [board[r][COLS // 2] for r in range(ROWS)]
    score += center.count(player) * 6
    for r in range(ROWS):
        for c in range(COLS - 3):
            score += _eval_window([board[r][c + i] for i in range(4)], player)
    for r in range(ROWS - 3):
        for c in range(COLS):
            score += _eval_window([board[r + i][c] for i in range(4)], player)
    for r in range(ROWS - 3):
        for c in range(COLS - 3):
            score += _eval_window([board[r + i][c + i] for i in range(4)], player)
    for r in range(3, ROWS):
        for c in range(COLS - 3):
            score += _eval_window([board[r - i][c + i] for i in range(4)], player)
    return score


class Connect4Env:
    """Pure-Python deterministic Connect Four env vs fixed opponent."""

    game_id: str = "connect4"
    env_name: str = "Connect4Env"
    tick_rate_hz: float = 1.0
    metric_label: str = "final_score"
    higher_is_better: bool = True

    def __init__(self, level_id: str = "standard_6x7", seed: int = 42) -> None:
        self.level_id = level_id
        self.seed = seed
        self.board: list[list[int]] = []
        self.plies = 0
        self.winner = 0  # 0 none/draw, 1 agent, 2 opponent
        self.done = False
        self.reset(level_id=level_id, seed=seed)

    def reset(self, level_id: str = "standard_6x7", seed: int = 42) -> dict[str, Any]:
        if level_id != "standard_6x7":
            raise ValueError(f"Unknown level_id {level_id!r}")
        self.level_id = level_id
        self.seed = int(seed)
        self.board = [[0 for _ in range(COLS)] for _ in range(ROWS)]
        self.plies = 0
        self.winner = 0
        self.done = False
        return self.snapshot()

    def legal_actions(self) -> list[int]:
        return [c for c in range(COLS) if self.board[0][c] == 0]

    def step(self, action: int) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        col = int(action)
        if not (0 <= col < COLS):
            raise ValueError(f"Invalid column {col}")
        if self.done:
            return self.snapshot(), 0.0, True, self._info()
        r = _drop_row(self.board, col)
        if r == -1:
            raise ValueError(f"Column {col} is full")
        prev = self.score()

        # Player 1 (agent) move
        self.board[r][col] = 1
        self.plies += 1
        if _check_win(self.board, 1):
            self.winner = 1
            self.done = True
            return self.snapshot(), self.score() - prev, True, self._info()
        if not self.legal_actions():
            self.winner = 0
            self.done = True
            return self.snapshot(), self.score() - prev, True, self._info()

        # Player 2 (fixed deterministic opponent) move
        opp_col = _fixed_opponent_move(self.board)
        orow = _drop_row(self.board, opp_col)
        self.board[orow][opp_col] = 2
        self.plies += 1
        if _check_win(self.board, 2):
            self.winner = 2
            self.done = True
        elif not self.legal_actions():
            self.winner = 0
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


def run_random_baseline(level_id: str, seed: int = 42) -> tuple[list[int], dict[str, Any]]:
    env = Connect4Env(level_id=level_id, seed=seed)
    rng = random.Random(seed)
    actions: list[int] = []
    while not env.done:
        col = rng.choice(env.legal_actions())
        actions.append(col)
        env.step(col)
    return actions, {"strategy": "seeded_random_legal_column"}


def _alphabeta(board: list[list[int]], depth: int, alpha: int, beta: int, maximizing: bool) -> tuple[int, int]:
    legal = _legal_cols(board)
    if _check_win(board, 1):
        return 100000 + depth, -1
    if _check_win(board, 2):
        return -100000 - depth, -1
    if depth == 0 or not legal:
        return _evaluate(board, 1), -1

    if maximizing:
        best_val, best_col = -10**9, legal[0]
        for c in legal:
            r = _drop_row(board, c)
            board[r][c] = 1
            val, _ = _alphabeta(board, depth - 1, alpha, beta, False)
            board[r][c] = 0
            if val > best_val:
                best_val, best_col = val, c
            alpha = max(alpha, best_val)
            if alpha >= beta:
                break
        return best_val, best_col
    else:
        # Opponent plays deterministically against fixed policy when modeled,
        # or standard min node for general strength.
        opp_c = _fixed_opponent_move(board)
        r = _drop_row(board, opp_c)
        board[r][opp_c] = 2
        val, _ = _alphabeta(board, depth - 1, alpha, beta, True)
        board[r][opp_c] = 0
        return val, opp_c


def run_alphabeta_agent(level_id: str, seed: int = 42, depth: int = 6) -> tuple[list[int], dict[str, Any]]:
    env = Connect4Env(level_id=level_id, seed=seed)
    actions: list[int] = []
    while not env.done:
        board_copy = [row[:] for row in env.board]
        _val, col = _alphabeta(board_copy, depth, -10**9, 10**9, True)
        actions.append(col)
        env.step(col)
    return actions, {"strategy": f"alphabeta_depth_{depth}"}


def replay_once(level_id: str, seed: int, actions: list[int]) -> dict[str, Any]:
    env = Connect4Env(level_id=level_id, seed=seed)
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

    # snapshot / restore check
    t = Connect4Env("standard_6x7", 42)
    s0, h0 = t.snapshot(), t.state_hash()
    t.step(3)
    t.restore(s0)
    assert t.state_hash() == h0, "snapshot/restore mismatch"

    summary = []
    for agent_id, fn in [
        ("random_baseline", run_random_baseline),
        ("alphabeta_agent", run_alphabeta_agent),
    ]:
        level_id, seed = "standard_6x7", 42
        actions, extra = fn(level_id, seed)
        r1 = replay_once(level_id, seed, actions)
        r2 = replay_once(level_id, seed, actions)
        assert r1 == r2, f"Non-deterministic {level_id}/{agent_id}"
        rec = {
            "schema_version": "1.0",
            "game_id": Connect4Env.game_id,
            "env_name": Connect4Env.env_name,
            "commit_sha": commit_sha,
            "level_id": level_id,
            "agent_id": agent_id,
            "rng_seed": seed,
            "tick_rate_hz": Connect4Env.tick_rate_hz,
            "actions": actions,
            "plies": r1["plies"],
            "winner": r1["winner"],
            "solved": r1["solved"],
            "final_score": r1["final_score"],
            "frames_or_moves": r1["plies"],
            "metric_label": Connect4Env.metric_label,
            "higher_is_better": Connect4Env.higher_is_better,
            "determinism_hash": r1["determinism_hash"],
            "double_run_verified": True,
            "verified_double_run": True,
            "verified_at": now_iso,
            "extra": extra,
        }
        out = runs_dir / f"connect4_{level_id}_{agent_id}.json"
        out.write_text(json.dumps(rec, indent=2) + "\n", encoding="utf-8")
        summary.append({
            "file": str(out.relative_to(root)),
            "level_id": level_id,
            "agent_id": agent_id,
            "plies": r1["plies"],
            "winner": r1["winner"],
            "solved": r1["solved"],
            "final_score": r1["final_score"],
            "hash": r1["determinism_hash"][:19],
        })
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
