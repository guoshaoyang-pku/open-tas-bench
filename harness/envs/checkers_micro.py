#!/usr/bin/env python3
"""Pure-Python deterministic 6x6 checkers endgame environment, agents, and replay runner."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import random
import subprocess
from pathlib import Path
from typing import Any

SIZE = 6
MAX_PLIES = 80

# Piece encoding:
#  0 = empty
#  1 = P1 (agent) man (moves up: dr = -1)
#  2 = P1 (agent) king (moves +-1, +-1)
# -1 = P2 (opponent) man (moves down: dr = +1)
# -2 = P2 (opponent) king (moves +-1, +-1)

# Fixed 6x6 endgame board (dark squares: (r + c) % 2 == 1)
# Balanced tactical endgame with 4 P1 vs 4 P2 pieces.
ENDGAME_BOARD: list[list[int]] = [
    [0, -1, 0, -2, 0, -1],
    [0, 0, 0, 0, -1, 0],
    [0, 0, 0, 0, 0, 0],
    [0, 0, 1, 0, 0, 0],
    [0, 1, 0, 0, 0, 1],
    [2, 0, 0, 0, 0, 0],
]


def _encode_path(path: list[tuple[int, int]]) -> str:
    return "->".join(f"{r},{c}" for r, c in path)


def _in_bounds(r: int, c: int) -> bool:
    return 0 <= r < SIZE and 0 <= c < SIZE


def _is_own(piece: int, player: int) -> bool:
    return piece > 0 if player == 1 else piece < 0


def _is_opp(piece: int, player: int) -> bool:
    return piece < 0 if player == 1 else piece > 0


def _dirs(piece: int) -> list[tuple[int, int]]:
    if abs(piece) == 2:
        return [(-1, -1), (-1, 1), (1, -1), (1, 1)]
    if piece == 1:
        return [(-1, -1), (-1, 1)]
    return [(1, -1), (1, 1)]


def _jump_chains(
    board: list[list[int]],
    r: int,
    c: int,
    piece: int,
    player: int,
) -> list[list[tuple[int, int]]]:
    results: list[list[tuple[int, int]]] = []
    found_any = False
    for dr, dc in _dirs(piece):
        mr, mc = r + dr, c + dc
        lr, lc = r + 2 * dr, c + 2 * dc
        if _in_bounds(lr, lc) and _is_opp(board[mr][mc], player) and board[lr][lc] == 0:
            found_any = True
            captured = board[mr][mc]
            board[r][c] = 0
            board[mr][mc] = 0
            promoted = (player == 1 and lr == 0 and piece == 1) or (
                player == 2 and lr == SIZE - 1 and piece == -1
            )
            new_piece = (2 if player == 1 else -2) if promoted else piece
            board[lr][lc] = new_piece
            if promoted:
                results.append([(r, c), (lr, lc)])
            else:
                sub = _jump_chains(board, lr, lc, new_piece, player)
                if sub:
                    for s in sub:
                        results.append([(r, c)] + s)
                else:
                    results.append([(r, c), (lr, lc)])
            board[lr][lc] = 0
            board[mr][mc] = captured
            board[r][c] = piece
    return results if found_any else []


def _legal_moves(board: list[list[int]], player: int) -> list[list[tuple[int, int]]]:
    captures: list[list[tuple[int, int]]] = []
    quiets: list[list[tuple[int, int]]] = []
    for r in range(SIZE):
        for c in range(SIZE):
            p = board[r][c]
            if not _is_own(p, player):
                continue
            chains = _jump_chains(board, r, c, p, player)
            if chains:
                captures.extend(chains)
            elif not captures:
                for dr, dc in _dirs(p):
                    nr, nc = r + dr, c + dc
                    if _in_bounds(nr, nc) and board[nr][nc] == 0:
                        quiets.append([(r, c), (nr, nc)])
    moves = captures if captures else quiets
    moves.sort(key=lambda m: _encode_path(m))
    return moves


def _apply_move(board: list[list[int]], move: list[tuple[int, int]], player: int) -> None:
    sr, sc = move[0]
    piece = board[sr][sc]
    board[sr][sc] = 0
    for i in range(len(move) - 1):
        r0, c0 = move[i]
        r1, c1 = move[i + 1]
        if abs(r1 - r0) == 2:
            board[(r0 + r1) // 2][(c0 + c1) // 2] = 0
    er, ec = move[-1]
    if player == 1 and er == 0 and piece == 1:
        piece = 2
    elif player == 2 and er == SIZE - 1 and piece == -1:
        piece = -2
    board[er][ec] = piece


def _material(board: list[list[int]], player: int) -> int:
    total = 0
    for row in board:
        for p in row:
            if _is_own(p, player):
                total += 3 if abs(p) == 2 else 1
    return total


def _evaluate(board: list[list[int]]) -> int:
    score = 0
    for r in range(SIZE):
        for c in range(SIZE):
            p = board[r][c]
            if p == 1:
                score += 100 + (SIZE - 1 - r) * 8 + (2 if 1 <= c <= 4 else 0)
            elif p == 2:
                score += 240 + (2 if 1 <= r <= 4 and 1 <= c <= 4 else 0)
            elif p == -1:
                score -= 100 + r * 8 + (2 if 1 <= c <= 4 else 0)
            elif p == -2:
                score -= 240 + (2 if 1 <= r <= 4 and 1 <= c <= 4 else 0)
    p1_moves = len(_legal_moves(board, 1))
    p2_moves = len(_legal_moves(board, 2))
    if p1_moves == 0:
        return -50000
    if p2_moves == 0:
        return 50000
    score += (p1_moves - p2_moves) * 4
    return score


def _fixed_opponent_move(board: list[list[int]]) -> list[tuple[int, int]] | None:
    """Deterministic P2 policy: longest capture, promotion, advancement, center bias."""
    moves = _legal_moves(board, 2)
    if not moves:
        return None

    def key(m: list[tuple[int, int]]) -> tuple[int, int, int, int, str]:
        is_cap = len(m) - 1 if abs(m[1][0] - m[0][0]) == 2 else 0
        sr, sc = m[0]
        er, ec = m[-1]
        promotes = 1 if (board[sr][sc] == -1 and er == SIZE - 1) else 0
        advance = er - sr
        center = -abs(ec * 2 - (SIZE - 1))
        return (-is_cap, -promotes, -advance, -center, _encode_path(m))

    return min(moves, key=key)


class CheckersMicroEnv:
    """Pure-Python deterministic 6x6 checkers endgame env vs fixed opponent."""

    game_id: str = "checkers_micro"
    env_name: str = "CheckersMicroEnv"
    tick_rate_hz: float = 1.0
    metric_label: str = "final_score"
    higher_is_better: bool = True

    def __init__(self, level_id: str = "endgame_6x6", seed: int = 42) -> None:
        self.level_id = level_id
        self.seed = int(seed)
        self.board: list[list[int]] = []
        self.plies = 0
        self.winner = 0  # 0 draw/ongoing, 1 P1 win, 2 P2 win
        self.done = False
        self.reset(level_id=level_id, seed=seed)

    def reset(self, level_id: str = "endgame_6x6", seed: int = 42) -> dict[str, Any]:
        if level_id != "endgame_6x6":
            raise ValueError(f"Unknown level_id {level_id!r}")
        self.level_id = level_id
        self.seed = int(seed)
        self.board = [row[:] for row in ENDGAME_BOARD]
        self.plies = 0
        self.winner = 0
        self.done = False
        return self.snapshot()

    def legal_actions(self) -> list[str]:
        return [_encode_path(m) for m in _legal_moves(self.board, 1)]

    def step(self, action: str) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self.snapshot(), 0.0, True, self._info()
        legal = _legal_moves(self.board, 1)
        by_code = {_encode_path(m): m for m in legal}
        if action not in by_code:
            raise ValueError(f"Illegal move {action!r}; legal={list(by_code)}")
        prev = self.score()

        _apply_move(self.board, by_code[action], 1)
        self.plies += 1
        if not _legal_moves(self.board, 2):
            self.winner = 1
            self.done = True
            return self.snapshot(), self.score() - prev, True, self._info()
        if self.plies >= MAX_PLIES:
            self.winner = 0
            self.done = True
            return self.snapshot(), self.score() - prev, True, self._info()

        opp = _fixed_opponent_move(self.board)
        if opp is None:
            self.winner = 1
            self.done = True
            return self.snapshot(), self.score() - prev, True, self._info()
        _apply_move(self.board, opp, 2)
        self.plies += 1
        if not _legal_moves(self.board, 1):
            self.winner = 2
            self.done = True
        elif self.plies >= MAX_PLIES:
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
            "p1_material": _material(self.board, 1),
            "p2_material": _material(self.board, 2),
        }

    def score(self) -> float:
        mat_diff = float(_material(self.board, 1) - _material(self.board, 2))
        if self.winner == 1:
            return 1000.0 + 20.0 * mat_diff - float(self.plies)
        if self.winner == 2:
            return -1000.0 + 20.0 * mat_diff + float(self.plies)
        return 20.0 * mat_diff - float(self.plies)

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


def run_random_baseline(level_id: str = "endgame_6x6", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    env = CheckersMicroEnv(level_id=level_id, seed=seed)
    rng = random.Random(seed)
    actions: list[str] = []
    while not env.done:
        move = rng.choice(env.legal_actions())
        actions.append(move)
        env.step(move)
    return actions, {"strategy": "seeded_random_legal_move"}


def _alphabeta(
    board: list[list[int]],
    depth: int,
    alpha: int,
    beta: int,
    maximizing: bool,
) -> tuple[int, list[tuple[int, int]] | None]:
    if maximizing:
        legal = _legal_moves(board, 1)
        if not legal:
            return -50000 - depth, None
        if depth == 0:
            return _evaluate(board), None
        best_val = -10**9
        best_move = legal[0]
        for m in legal:
            nb = [row[:] for row in board]
            _apply_move(nb, m, 1)
            val, _ = _alphabeta(nb, depth - 1, alpha, beta, False)
            if val > best_val:
                best_val = val
                best_move = m
            alpha = max(alpha, best_val)
            if alpha >= beta:
                break
        return best_val, best_move
    else:
        opp = _fixed_opponent_move(board)
        if opp is None:
            return 50000 + depth, None
        if depth == 0:
            return _evaluate(board), None
        nb = [row[:] for row in board]
        _apply_move(nb, opp, 2)
        val, _ = _alphabeta(nb, depth - 1, alpha, beta, True)
        return val, opp


def run_alphabeta_agent(
    level_id: str = "endgame_6x6",
    seed: int = 42,
    depth: int = 6,
) -> tuple[list[str], dict[str, Any]]:
    env = CheckersMicroEnv(level_id=level_id, seed=seed)
    actions: list[str] = []
    while not env.done:
        _val, move = _alphabeta([row[:] for row in env.board], depth, -10**9, 10**9, True)
        assert move is not None
        code = _encode_path(move)
        actions.append(code)
        env.step(code)
    return actions, {"strategy": f"alphabeta_depth_{depth}_fixed_opp"}


def replay_once(level_id: str, seed: int, actions: list[str]) -> dict[str, Any]:
    env = CheckersMicroEnv(level_id=level_id, seed=seed)
    for act in actions:
        if env.done:
            break
        env.step(act)
    return {
        "plies": env.plies,
        "winner": env.winner,
        "solved": env.winner == 1,
        "final_score": env.score(),
        "p1_material": _material(env.board, 1),
        "p2_material": _material(env.board, 2),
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

    t = CheckersMicroEnv("endgame_6x6", 42)
    s0, h0 = t.snapshot(), t.state_hash()
    t.step(t.legal_actions()[0])
    t.restore(s0)
    assert t.state_hash() == h0, "snapshot/restore mismatch"

    summary = []
    for agent_id, fn in [
        ("random_baseline", run_random_baseline),
        ("alphabeta_agent", run_alphabeta_agent),
    ]:
        level_id, seed = "endgame_6x6", 42
        actions, extra = fn(level_id, seed)
        r1 = replay_once(level_id, seed, actions)
        r2 = replay_once(level_id, seed, actions)
        assert r1 == r2, f"Non-deterministic {level_id}/{agent_id}"
        rec = {
            "schema_version": "1.0",
            "game_id": CheckersMicroEnv.game_id,
            "env_name": CheckersMicroEnv.env_name,
            "commit_sha": commit_sha,
            "level_id": level_id,
            "agent_id": agent_id,
            "rng_seed": seed,
            "tick_rate_hz": CheckersMicroEnv.tick_rate_hz,
            "actions": actions,
            "plies": r1["plies"],
            "winner": r1["winner"],
            "solved": r1["solved"],
            "final_score": r1["final_score"],
            "frames_or_moves": r1["plies"],
            "metric_label": CheckersMicroEnv.metric_label,
            "higher_is_better": CheckersMicroEnv.higher_is_better,
            "determinism_hash": r1["determinism_hash"],
            "double_run_verified": True,
            "verified_double_run": True,
            "verified_at": now_iso,
            "extra": {
                **extra,
                "p1_material": r1["p1_material"],
                "p2_material": r1["p2_material"],
            },
        }
        out = runs_dir / f"batchi_checkers_micro_{agent_id}.json"
        out.write_text(json.dumps(rec, indent=2) + "\n", encoding="utf-8")
        summary.append({"file": str(out.relative_to(root)), **r1, "agent_id": agent_id})
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
