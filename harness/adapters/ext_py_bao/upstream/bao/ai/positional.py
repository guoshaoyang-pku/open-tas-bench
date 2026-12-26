"""
Bao la Kiswahili — Positional AI.

Strategy:
    PositionalAI uses a weighted positional evaluation function to score
    each candidate move. It balances five positional factors:

        inner_row_control    — seeds held in the inner (front) row
        back_row_safety      — seeds kept in the back (outer) row
        kichwa_control       — seeds positioned near kichwa corners
        nyumba_preservation  — penalty for destroying the nyumba
        seed_balance         — reward for even seed distribution

    All weights are configurable via keyword arguments.
"""

from __future__ import annotations

import math
from typing import Dict, List, Optional, Tuple

from bao.ai.base import BaoAI
from bao.board import GameState, Move
from bao.engine import (
    get_valid_moves,
    execute_move,
    is_marker,
    seed_difference,
)
from bao.config import (
    SOUTH,
    NORTH,
    NAMUA,
    MTAJI,
    OPPONENT,
    PLAYER_INNER_ROW,
    PLAYER_BACK_ROW,
    PLAYER_NYUMBA_COL,
    PLAYER_KIMBI,
    COLS,
    opponent_inner_row,
)

__all__ = ["PositionalAI"]


# ─── Default weight values ──────────────────────────────────────────────────

_DEFAULT_WEIGHTS: Dict[str, float] = {
    "inner_row_control": 2.0,
    "back_row_safety": 1.0,
    "kichwa_control": 1.5,
    "nyumba_preservation": 4.0,
    "seed_balance": 0.5,
}


class PositionalAI(BaoAI):
    """
    Positional AI with configurable weighted evaluation.

    The evaluate function combines five factors, each multiplied by its
    weight. Weights are set at construction time via **kwargs and can be
    partially overridden — any key not supplied falls back to the default.
    """

    def __init__(self, **kwargs):
        """
        Keyword arguments (all optional):
            inner_row_control:    weight for inner-row seed count.
            back_row_safety:      weight for back-row seed count.
            kichwa_control:       weight for kichwa/kimbi seed presence.
            nyumba_preservation:  weight (penalty) for nyumba destruction.
            seed_balance:         weight for even seed distribution.
        """
        super().__init__(name="Positional", **kwargs)
        self._weights: Dict[str, float] = dict(_DEFAULT_WEIGHTS)
        # Allow caller overrides
        for key in _DEFAULT_WEIGHTS:
            if key in kwargs:
                self._weights[key] = float(kwargs[key])

    def select_move(self, state: GameState) -> Optional[Move]:
        """
        Evaluate all valid moves using the positional function and
        return the highest-scoring move. Returns None if no moves.
        """
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return None

        player = state.turn
        best_move: Optional[Move] = None
        best_score = float("-inf")

        for move in moves:
            self.nodes_evaluated += 1
            clone = state.clone()
            execute_move(clone, move)
            score = self.evaluate(clone, player)
            if score > best_score:
                best_score = score
                best_move = move

        return best_move

    # ─── Positional evaluation ──────────────────────────────────────────

    def evaluate(self, state: GameState, player: str) -> float:
        """
        Compute the weighted positional score for `player` in `state`.

        Positive = favorable for `player`.
        """
        w = self._weights

        inner = self._inner_row_control(state, player)
        back = self._back_row_safety(state, player)
        kichwa = self._kichwa_control(state, player)
        nyumba_pen = self._nyumba_preservation(state, player)
        balance = self._seed_balance(state, player)

        return (
            w["inner_row_control"] * inner
            + w["back_row_safety"] * back
            + w["kichwa_control"] * kichwa
            - w["nyumba_preservation"] * nyumba_pen  # penalty (subtracted)
            + w["seed_balance"] * balance
        )

    # ─── Factor implementations ──────────────────────────────────────────

    def _inner_row_control(self, state: GameState, player: str) -> float:
        """Net inner-row seed count (player minus opponent)."""
        own = state.board.inner_row_seeds(player)
        opp = state.board.inner_row_seeds(OPPONENT[player])
        return float(own - opp)

    def _back_row_safety(self, state: GameState, player: str) -> float:
        """Net back-row seed count (player minus opponent)."""
        own = state.board.back_row_seeds(player)
        opp = state.board.back_row_seeds(OPPONENT[player])
        return float(own - opp)

    def _kichwa_control(self, state: GameState, player: str) -> float:
        """Net seed count in kichwa and kimbi positions (strategic corners)."""
        inner_row = PLAYER_INNER_ROW[player]
        opp_inner = PLAYER_INNER_ROW[OPPONENT[player]]
        own_kichwa = sum(state.board.get(inner_row, c) for c in PLAYER_KIMBI[player])
        opp_kichwa = sum(state.board.get(opp_inner, c) for c in PLAYER_KIMBI[OPPONENT[player]])
        return float(own_kichwa - opp_kichwa)

    def _nyumba_preservation(self, state: GameState, player: str) -> float:
        """Penalty for nyumba destruction; positive value to be subtracted."""
        if state.nyumba_status[player] == "destroyed":
            return 10.0
        seeds = state.board.get(PLAYER_INNER_ROW[player], PLAYER_NYUMBA_COL[player])
        if seeds < 6:
            return (6 - seeds) * 1.5
        return 0.0

    def _seed_balance(self, state: GameState, player: str) -> float:
        """Reward even distribution across the player's 16 pits ([-1, 1] range)."""
        inner_row = PLAYER_INNER_ROW[player]
        back_row = PLAYER_BACK_ROW[player]
        all_seeds = [state.board.get(inner_row, c) for c in range(COLS)] + \
                    [state.board.get(back_row, c) for c in range(COLS)]
        total = sum(all_seeds)
        if total == 0:
            return 0.0
        mean = total / len(all_seeds)
        if mean == 0:
            return 0.0
        variance = sum((s - mean) ** 2 for s in all_seeds) / len(all_seeds)
        cv = math.sqrt(variance) / mean
        return 1.0 - min(cv, 1.0)

    @property
    def name(self) -> str:
        return "Positional"