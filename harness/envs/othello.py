#!/usr/bin/env python3
"""Isolated, pure-Python deterministic Othello (Reversi) environment for open-tas-bench.

8x8 board; Agent plays Black (1) vs fixed deterministic greedy White (-1) opponent.
Metric: final disc differential (black - white, higher is better).
Agents: random_baseline vs alphabeta_agent.
"""
from __future__ import annotations

import copy
import datetime as dt
import hashlib
import json
import random
import subprocess
from pathlib import Path
from typing import Any

try:
    from harness.runner import BaseEnv
except ImportError:
    import abc

    class BaseEnv(abc.ABC):  # type: ignore[no-redef]
        game_id: str
        tick_rate_hz: float
        metric_label: str
        higher_is_better: bool = True

        @abc.abstractmethod
        def reset(self, seed: int = 0, level_id: str = "default") -> Any: ...
        @abc.abstractmethod
        def step(self, action: Any) -> tuple[Any, float, bool, dict[str, Any]]: ...
        @abc.abstractmethod
        def snapshot(self) -> Any: ...
        @abc.abstractmethod
        def restore(self, snap: Any) -> None: ...
        @abc.abstractmethod
        def score(self) -> float: ...
        def state_hash(self) -> str:
            payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
            return "sha256:" + hashlib.sha256(payload).hexdigest()


DIRECTIONS = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]
WEIGHTS = [
    [120, -20, 20,  5,  5, 20, -20, 120],
    [-20, -40, -5, -5, -5, -5, -40, -20],
    [ 20,  -5, 15,  3,  3, 15,  -5,  20],
    [  5,  -5,  3,  3,  3,  3,  -5,   5],
    [  5,  -5,  3,  3,  3,  3,  -5,   5],
    [ 20,  -5, 15,  3,  3, 15,  -5,  20],
    [-20, -40, -5, -5, -5, -5, -40, -20],
    [120, -20, 20,  5,  5, 20, -20, 120],
]


def _flips_for_move(board: list[list[int]], r: int, c: int, player: int) -> list[tuple[int, int]]:
    if board[r][c] != 0:
        return []
    opp = -player
    flips: list[tuple[int, int]] = []
    for dr, dc in DIRECTIONS:
        line: list[tuple[int, int]] = []
        nr, nc = r + dr, c + dc
        while 0 <= nr < 8 and 0 <= nc < 8 and board[nr][nc] == opp:
            line.append((nr, nc))
            nr += dr
            nc += dc
        if line and 0 <= nr < 8 and 0 <= nc < 8 and board[nr][nc] == player:
            flips.extend(line)
    return flips


def _legal_moves(board: list[list[int]], player: int) -> list[tuple[int, int]]:
    moves: list[tuple[int, int]] = []
    for r in range(8):
        for c in range(8):
            if _flips_for_move(board, r, c, player):
                moves.append((r, c))
    return moves


def _apply_move(board: list[list[int]], r: int, c: int, player: int) -> list[list[int]]:
    nb = [row[:] for row in board]
    flips = _flips_for_move(nb, r, c, player)
    nb[r][c] = player
    for fr, fc in flips:
        nb[fr][fc] = player
    return nb


def _counts(board: list[list[int]]) -> tuple[int, int]:
    black = sum(1 for r in range(8) for c in range(8) if board[r][c] == 1)
    white = sum(1 for r in range(8) for c in range(8) if board[r][c] == -1)
    return black, white


def _greedy_opponent_move(board: list[list[int]]) -> tuple[int, int] | None:
    moves = _legal_moves(board, -1)
    if not moves:
        return None
    # Deterministic greedy: max flipped discs, tie-break smallest (r, c)
    return max(moves, key=lambda m: (len(_flips_for_move(board, m[0], m[1], -1)), -m[0], -m[1]))


class OthelloEnv(BaseEnv):
    game_id = "othello"
    tick_rate_hz = 1.0
    metric_label = "Disc Diff (Black - White)"
    higher_is_better = True

    def __init__(self) -> None:
        self.level_id = "standard-8x8"
        self.seed = 0
        self.board: list[list[int]] = []
        self.moves_played = 0
        self.done = False
        self.won = False

    def reset(self, level_id: str | int = "standard-8x8", seed: int = 0) -> dict[str, Any]:
        if isinstance(level_id, int) and isinstance(seed, str):
            level_id, seed = seed, level_id
        self.level_id = str(level_id)
        self.seed = int(seed)
        self.board = [[0] * 8 for _ in range(8)]
        self.board[3][3] = -1
        self.board[3][4] = 1
        self.board[4][3] = 1
        self.board[4][4] = -1
        self.moves_played = 0
        self.done = False
        self.won = False
        return self.observation()

    def legal_actions(self) -> list[list[Any]]:
        moves = _legal_moves(self.board, 1)
        if not moves:
            return [["pass"]]
        return [[r, c] for r, c in moves]

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self.observation(), 0.0, True, self.info()

        prev_b, prev_w = _counts(self.board)
        if action == ["pass"] or action == "pass":
            pass
        else:
            r, c = int(action[0]), int(action[1])
            flips = _flips_for_move(self.board, r, c, 1)
            if not flips:
                raise ValueError(f"Illegal Othello move for Black: {action!r}")
            self.board = _apply_move(self.board, r, c, 1)
            self.moves_played += 1

        # Fixed deterministic greedy White opponent responds (auto-advances if Black has no move)
        while True:
            om = _greedy_opponent_move(self.board)
            if om is not None:
                self.board = _apply_move(self.board, om[0], om[1], -1)
                self.moves_played += 1
            b_moves = _legal_moves(self.board, 1)
            if b_moves:
                break
            w_moves = _legal_moves(self.board, -1)
            if not w_moves:
                self.done = True
                break

        b, w = _counts(self.board)
        if self.done:
            self.won = b > w
        rew = float((b - w) - (prev_b - prev_w))
        return self.observation(), rew, self.done, self.info()

    def observation(self) -> dict[str, Any]:
        b, w = _counts(self.board)
        return {
            "board": copy.deepcopy(self.board),
            "black": b,
            "white": w,
            "moves_played": self.moves_played,
            "done": self.done,
        }

    def info(self) -> dict[str, Any]:
        b, w = _counts(self.board)
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "black": b,
            "white": w,
            "disc_diff": b - w,
            "won": b > w if self.done else False,
            "moves_played": self.moves_played,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "game_id": self.game_id,
            "level_id": self.level_id,
            "seed": self.seed,
            "board": copy.deepcopy(self.board),
            "moves_played": self.moves_played,
            "done": self.done,
            "won": self.won,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = str(snap["level_id"])
        self.seed = int(snap["seed"])
        self.board = copy.deepcopy(snap["board"])
        self.moves_played = int(snap["moves_played"])
        self.done = bool(snap["done"])
        self.won = bool(snap["won"])

    def score(self) -> float:
        b, w = _counts(self.board)
        return float(b - w)


def _evaluate(board: list[list[int]]) -> float:
    b, w = _counts(board)
    b_moves = _legal_moves(board, 1)
    w_moves = _legal_moves(board, -1)
    if not b_moves and not w_moves:
        return (b - w) * 1000.0
    pos = sum(WEIGHTS[r][c] * board[r][c] for r in range(8) for c in range(8))
    mob = 8.0 * (len(b_moves) - len(w_moves))
    # Weight disc parity higher in endgame
    parity = (b - w) * (4.0 if (b + w) > 50 else 0.5)
    return float(pos) + mob + parity


def _alphabeta(board: list[list[int]], depth: int, alpha: float, beta: float, maximizing: bool) -> float:
    player = 1 if maximizing else -1
    moves = _legal_moves(board, player)
    opp_moves = _legal_moves(board, -player)
    if depth == 0 or (not moves and not opp_moves):
        return _evaluate(board)
    if not moves:
        return _alphabeta(board, depth - 1, alpha, beta, not maximizing)

    if maximizing:
        val = -1e18
        for r, c in moves:
            nb = _apply_move(board, r, c, 1)
            val = max(val, _alphabeta(nb, depth - 1, alpha, beta, False))
            alpha = max(alpha, val)
            if alpha >= beta:
                break
        return val
    else:
        val = 1e18
        for r, c in moves:
            nb = _apply_move(board, r, c, -1)
            val = min(val, _alphabeta(nb, depth - 1, alpha, beta, True))
            beta = min(beta, val)
            if alpha >= beta:
                break
        return val


def run_random_baseline(level_id: str = "standard-8x8", seed: int = 0) -> tuple[list[list[Any]], dict[str, Any]]:
    env = OthelloEnv()
    env.reset(level_id=level_id, seed=seed)
    rng = random.Random(seed * 313 + 9)
    actions: list[list[Any]] = []
    while not env.done:
        legal = env.legal_actions()
        act = rng.choice(legal)
        actions.append(act)
        env.step(act)
    return actions, {"agent_note": "Uniform random legal Black move vs fixed greedy White."}


def run_alphabeta_agent(level_id: str = "standard-8x8", seed: int = 0) -> tuple[list[list[Any]], dict[str, Any]]:
    env = OthelloEnv()
    env.reset(level_id=level_id, seed=seed)
    actions: list[list[Any]] = []
    while not env.done:
        moves = _legal_moves(env.board, 1)
        if not moves:
            actions.append(["pass"])
            env.step(["pass"])
            continue
        best_m = moves[0]
        best_v = -1e18
        for r, c in moves:
            nb = _apply_move(env.board, r, c, 1)
            v = _alphabeta(nb, depth=3, alpha=-1e18, beta=1e18, maximizing=False)
            if v > best_v:
                best_v = v
                best_m = (r, c)
        act = [best_m[0], best_m[1]]
        actions.append(act)
        env.step(act)
    return actions, {"agent_note": "Depth-3 alpha-beta minimax with positional weights, mobility, and endgame disc parity."}


def _replay_once(level_id: str, seed: int, actions: list[list[Any]]) -> dict[str, Any]:
    env = OthelloEnv()
    env.reset(level_id=level_id, seed=seed)
    done = False
    steps = 0
    last_info = env.info()
    for act in actions:
        if done:
            break
        _, _, done, last_info = env.step(act)
        steps += 1
    return {
        "final_score": env.score(),
        "frames_or_moves": steps,
        "determinism_hash": env.state_hash(),
        "info": last_info,
    }


def _get_commit_sha(root: Path) -> str:
    try:
        res = subprocess.run(["git", "rev-parse", "HEAD"], cwd=root, capture_output=True, text=True, timeout=5, check=False)
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip()
    except Exception:
        pass
    return "0000000000000000000000000000000000000000"


def main() -> int:
    root = Path(__file__).resolve().parent.parent.parent
    runs_dir = root / "submissions" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    commit_sha = _get_commit_sha(root)
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    e = OthelloEnv()
    e.reset("standard-8x8", 0)
    h0 = e.state_hash()
    snap = e.snapshot()
    e.step(e.legal_actions()[0])
    assert e.state_hash() != h0
    e.restore(snap)
    assert e.state_hash() == h0

    level_id, seed = "standard-8x8", 0
    agents = [
        ("random_baseline", "baseline", run_random_baseline),
        ("alphabeta_agent", "solver", run_alphabeta_agent),
    ]
    out = []
    for agent_id, tier, fn in agents:
        actions, extra = fn(level_id=level_id, seed=seed)
        r1 = _replay_once(level_id, seed, actions)
        r2 = _replay_once(level_id, seed, actions)
        assert r1["determinism_hash"] == r2["determinism_hash"]
        assert r1["final_score"] == r2["final_score"]
        replay = {
            "schema_version": "1.0",
            "game_id": OthelloEnv.game_id,
            "commit_sha": commit_sha,
            "level_id": level_id,
            "rng_seed": seed,
            "tick_rate_hz": OthelloEnv.tick_rate_hz,
            "actions": actions,
            "final_score": r1["final_score"],
            "frames_or_moves": r1["frames_or_moves"],
            "metric_label": OthelloEnv.metric_label,
            "higher_is_better": OthelloEnv.higher_is_better,
            "determinism_hash": r1["determinism_hash"],
            "agent_id": agent_id,
            "agent_tier": tier,
            "verified_at": now_iso,
            "verified_double_run": True,
            "notes": extra.get("agent_note", ""),
            "extra": {**r1["info"], **extra},
        }
        name = f"othello_{level_id}_s{seed}_{agent_id}.json"
        (runs_dir / name).write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
        out.append({
            "file": f"submissions/runs/{name}",
            "agent_id": agent_id,
            "disc_diff": r1["final_score"],
            "black": r1["info"]["black"],
            "white": r1["info"]["white"],
            "won": r1["info"]["won"],
            "moves": r1["frames_or_moves"],
            "hash": r1["determinism_hash"],
        })
    print(json.dumps(out, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
