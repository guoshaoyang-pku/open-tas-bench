#!/usr/bin/env python3
"""Pure-Python deterministic Kalah/Mancala environment, agents, and replay runner."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import random
import subprocess
from pathlib import Path
from typing import Any

PITS_PER_SIDE = 6
INITIAL_SEEDS = 4
P1_STORE = 6
P2_STORE = 13


def _initial_board() -> list[int]:
    return [INITIAL_SEEDS] * PITS_PER_SIDE + [0] + [INITIAL_SEEDS] * PITS_PER_SIDE + [0]


def _legal_pits(board: list[int], player: int) -> list[int]:
    start = 0 if player == 1 else 7
    return [i for i in range(start, start + PITS_PER_SIDE) if board[i] > 0]


def _sweep_if_done(board: list[int]) -> bool:
    p1_empty = all(board[i] == 0 for i in range(0, PITS_PER_SIDE))
    p2_empty = all(board[i] == 0 for i in range(7, 7 + PITS_PER_SIDE))
    if not (p1_empty or p2_empty):
        return False
    if p1_empty:
        board[P2_STORE] += sum(board[7:13])
        for i in range(7, 13):
            board[i] = 0
    if p2_empty:
        board[P1_STORE] += sum(board[0:6])
        for i in range(0, 6):
            board[i] = 0
    return True


def _apply_pit(board: list[int], pit: int, player: int) -> tuple[bool, bool, int]:
    """Sow seeds from `pit`. Returns (extra_turn, game_done, captured_seeds)."""
    seeds = board[pit]
    assert seeds > 0
    board[pit] = 0
    own_store = P1_STORE if player == 1 else P2_STORE
    opp_store = P2_STORE if player == 1 else P1_STORE
    own_range = range(0, 6) if player == 1 else range(7, 13)

    idx = pit
    while seeds > 0:
        idx = (idx + 1) % 14
        if idx == opp_store:
            continue
        board[idx] += 1
        seeds -= 1

    captured = 0
    extra_turn = idx == own_store
    if not extra_turn and idx in own_range and board[idx] == 1:
        opp_idx = 12 - idx
        if board[opp_idx] > 0:
            captured = board[opp_idx] + 1
            board[own_store] += captured
            board[opp_idx] = 0
            board[idx] = 0

    done = _sweep_if_done(board)
    if done:
        extra_turn = False
    return extra_turn, done, captured


def _fixed_opponent_pit(board: list[int]) -> int:
    """Deterministic P2 greedy policy: extra turn (closest to store), max capture, max store delta."""
    legal = _legal_pits(board, 2)
    best_key: tuple[int, int, int, int] | None = None
    best_pit = legal[-1]
    base_store = board[P2_STORE]
    for pit in legal:
        nb = board[:]
        extra, _done, cap = _apply_pit(nb, pit, 2)
        gain = nb[P2_STORE] - base_store
        key = (1 if extra else 0, cap, gain, pit)
        if best_key is None or key > best_key:
            best_key = key
            best_pit = pit
    return best_pit


def _evaluate(board: list[int]) -> int:
    store_diff = board[P1_STORE] - board[P2_STORE]
    side_diff = sum(board[0:6]) - sum(board[7:13])
    return store_diff * 10 + side_diff


class MancalaEnv:
    """Pure-Python deterministic Kalah (6 pits x 4 seeds) env vs fixed greedy opponent."""

    game_id: str = "mancala"
    env_name: str = "MancalaEnv"
    tick_rate_hz: float = 1.0
    metric_label: str = "score_delta"
    higher_is_better: bool = True

    def __init__(self, level_id: str = "kalah_6x4", seed: int = 42) -> None:
        self.level_id = level_id
        self.seed = int(seed)
        self.board: list[int] = []
        self.turn = 1  # Always 1 when returning from step() unless done
        self.plies = 0
        self.winner = 0
        self.done = False
        self.reset(level_id=level_id, seed=seed)

    def reset(self, level_id: str = "kalah_6x4", seed: int = 42) -> dict[str, Any]:
        if level_id != "kalah_6x4":
            raise ValueError(f"Unknown level_id {level_id!r}")
        self.level_id = level_id
        self.seed = int(seed)
        self.board = _initial_board()
        self.turn = 1
        self.plies = 0
        self.winner = 0
        self.done = False
        return self.snapshot()

    def legal_actions(self) -> list[int]:
        if self.done:
            return []
        return _legal_pits(self.board, 1)

    def _finalize(self) -> None:
        self.done = True
        if self.board[P1_STORE] > self.board[P2_STORE]:
            self.winner = 1
        elif self.board[P2_STORE] > self.board[P1_STORE]:
            self.winner = 2
        else:
            self.winner = 0

    def step(self, action: int) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        pit = int(action)
        if self.done:
            return self.snapshot(), 0.0, True, self._info()
        legal = _legal_pits(self.board, 1)
        if pit not in legal:
            raise ValueError(f"Illegal pit {pit}; legal={legal}")
        prev = self.score()

        extra, done, _cap = _apply_pit(self.board, pit, 1)
        self.plies += 1
        if done:
            self._finalize()
            return self.snapshot(), self.score() - prev, True, self._info()

        if extra:
            self.turn = 1
            return self.snapshot(), self.score() - prev, False, self._info()

        # Run all consecutive P2 turns under the fixed deterministic opponent.
        self.turn = 2
        while not done:
            opp_pit = _fixed_opponent_pit(self.board)
            opp_extra, done, _cap = _apply_pit(self.board, opp_pit, 2)
            self.plies += 1
            if done:
                self._finalize()
                break
            if not opp_extra:
                self.turn = 1
                break

        return self.snapshot(), self.score() - prev, self.done, self._info()

    def _info(self) -> dict[str, Any]:
        return {
            "plies": self.plies,
            "p1_store": self.board[P1_STORE],
            "p2_store": self.board[P2_STORE],
            "score_delta": self.board[P1_STORE] - self.board[P2_STORE],
            "winner": self.winner,
            "won": self.winner == 1,
            "solved": self.winner == 1,
            "done": self.done,
        }

    def score(self) -> float:
        return float(self.board[P1_STORE] - self.board[P2_STORE])

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "board": self.board[:],
            "turn": self.turn,
            "plies": self.plies,
            "winner": self.winner,
            "done": self.done,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = snap["level_id"]
        self.seed = int(snap["seed"])
        self.board = snap["board"][:]
        self.turn = int(snap["turn"])
        self.plies = int(snap["plies"])
        self.winner = int(snap["winner"])
        self.done = bool(snap["done"])

    def state_hash(self) -> str:
        payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
        return "sha256:" + hashlib.sha256(payload).hexdigest()


def run_random_baseline(level_id: str = "kalah_6x4", seed: int = 42) -> tuple[list[int], dict[str, Any]]:
    env = MancalaEnv(level_id=level_id, seed=seed)
    rng = random.Random(seed)
    actions: list[int] = []
    while not env.done:
        pit = rng.choice(env.legal_actions())
        actions.append(pit)
        env.step(pit)
    return actions, {"strategy": "seeded_random_legal_pit"}


def _alphabeta(
    board: list[int],
    turn: int,
    depth: int,
    alpha: int,
    beta: int,
) -> tuple[int, int]:
    if _sweep_if_done(board[:]):
        nb = board[:]
        _sweep_if_done(nb)
        delta = nb[P1_STORE] - nb[P2_STORE]
        return delta * 1000, -1
    if depth == 0:
        return _evaluate(board), -1

    if turn == 1:
        legal = _legal_pits(board, 1)
        if not legal:
            nb = board[:]
            _sweep_if_done(nb)
            return (nb[P1_STORE] - nb[P2_STORE]) * 1000, -1
        best_val = -10**9
        best_pit = legal[-1]
        # Prefer pits closer to store first for pruning
        for pit in reversed(legal):
            nb = board[:]
            extra, done, _cap = _apply_pit(nb, pit, 1)
            if done:
                val = (nb[P1_STORE] - nb[P2_STORE]) * 1000
            elif extra:
                val, _ = _alphabeta(nb, 1, depth - 1, alpha, beta)
            else:
                val, _ = _alphabeta(nb, 2, depth - 1, alpha, beta)
            if val > best_val:
                best_val = val
                best_pit = pit
            alpha = max(alpha, best_val)
            if alpha >= beta:
                break
        return best_val, best_pit
    else:
        opp_pit = _fixed_opponent_pit(board)
        nb = board[:]
        extra, done, _cap = _apply_pit(nb, opp_pit, 2)
        if done:
            val = (nb[P1_STORE] - nb[P2_STORE]) * 1000
        elif extra:
            val, _ = _alphabeta(nb, 2, depth - 1, alpha, beta)
        else:
            val, _ = _alphabeta(nb, 1, depth - 1, alpha, beta)
        return val, opp_pit


def run_alphabeta_agent(
    level_id: str = "kalah_6x4",
    seed: int = 42,
    depth: int = 8,
) -> tuple[list[int], dict[str, Any]]:
    env = MancalaEnv(level_id=level_id, seed=seed)
    actions: list[int] = []
    while not env.done:
        _val, pit = _alphabeta(env.board[:], 1, depth, -10**9, 10**9)
        actions.append(pit)
        env.step(pit)
    return actions, {"strategy": f"alphabeta_depth_{depth}_fixed_opp"}


def replay_once(level_id: str, seed: int, actions: list[int]) -> dict[str, Any]:
    env = MancalaEnv(level_id=level_id, seed=seed)
    for act in actions:
        if env.done:
            break
        env.step(act)
    return {
        "plies": env.plies,
        "p1_store": env.board[P1_STORE],
        "p2_store": env.board[P2_STORE],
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

    t = MancalaEnv("kalah_6x4", 42)
    s0, h0 = t.snapshot(), t.state_hash()
    t.step(2)
    t.restore(s0)
    assert t.state_hash() == h0, "snapshot/restore mismatch"

    summary = []
    for agent_id, fn in [
        ("random_baseline", run_random_baseline),
        ("alphabeta_agent", run_alphabeta_agent),
    ]:
        level_id, seed = "kalah_6x4", 42
        actions, extra = fn(level_id, seed)
        r1 = replay_once(level_id, seed, actions)
        r2 = replay_once(level_id, seed, actions)
        assert r1 == r2, f"Non-deterministic {level_id}/{agent_id}"
        rec = {
            "schema_version": "1.0",
            "game_id": MancalaEnv.game_id,
            "env_name": MancalaEnv.env_name,
            "commit_sha": commit_sha,
            "level_id": level_id,
            "agent_id": agent_id,
            "rng_seed": seed,
            "tick_rate_hz": MancalaEnv.tick_rate_hz,
            "actions": actions,
            "plies": r1["plies"],
            "winner": r1["winner"],
            "solved": r1["solved"],
            "final_score": r1["final_score"],
            "frames_or_moves": r1["plies"],
            "metric_label": MancalaEnv.metric_label,
            "higher_is_better": MancalaEnv.higher_is_better,
            "determinism_hash": r1["determinism_hash"],
            "double_run_verified": True,
            "verified_double_run": True,
            "verified_at": now_iso,
            "extra": {
                **extra,
                "p1_store": r1["p1_store"],
                "p2_store": r1["p2_store"],
                "score_delta": int(r1["final_score"]),
            },
        }
        out = runs_dir / f"batchi_mancala_{agent_id}.json"
        out.write_text(json.dumps(rec, indent=2) + "\n", encoding="utf-8")
        summary.append({"file": str(out.relative_to(root)), **r1, "agent_id": agent_id})
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
