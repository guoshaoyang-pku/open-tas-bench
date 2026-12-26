"""
Bao la Kiswahili — Greedy Capture AI.

Strategy:
    GreedyCaptureAI maximizes immediate captures. It evaluates every valid
    move, picks the one that yields the most seeds_captured, and breaks ties
    by the seed difference after the move. In the namua phase it prefers the
    marker pit that captures the most seeds from the opponent.

    This is a shallow, one-ply greedy strategy — it does not look ahead at
    opponent responses. It is fast and aggressive but can be outplayed by
    deeper-search or positional opponents that set up counter-captures.
"""

from __future__ import annotations

from typing import List, Optional, Tuple

from bao.ai.base import BaoAI
from bao.board import GameState, Move, MoveResult
from bao.engine import (
    get_valid_moves,
    execute_move,
    check_game_over,
    is_marker,
    has_capture_available,
    seed_difference,
    count_seeds,
)
from bao.config import (
    SOUTH,
    NORTH,
    NAMUA,
    MTAJI,
    OPPONENT,
    PLAYER_INNER_ROW,
    PLAYER_BACK_ROW,
    COLS,
    opponent_inner_row,
)

__all__ = ["GreedyCaptureAI"]


class GreedyCaptureAI(BaoAI):
    """
    Greedy AI that maximizes immediate seed captures.

    Move scoring:
        Primary sort key: seeds_captured (descending).
        Tie-break:        seed_difference(state, player) after the move.

    In the namua phase, when multiple marker (capture) moves are available,
    the AI evaluates each by the number of opponent seeds that would be
    captured and selects the marker pit with the highest yield.
    """

    def __init__(self, **kwargs):
        """Accept optional 'capture_weight' multiplier (default 10)."""
        super().__init__(name="GreedyCapture", **kwargs)
        self._capture_weight = kwargs.get("capture_weight", 10)

    def select_move(self, state: GameState) -> Optional[Move]:
        """
        Evaluate all valid moves and return the one maximizing captures.

        Returns None if no moves are available (game over / no legal move).
        """
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return None

        player = state.turn
        scored: List[Tuple[float, Move]] = []

        for move in moves:
            self.nodes_evaluated += 1
            score = self._score_move(state, move, player)
            scored.append((score, move))

        # Sort by score descending; pick the best
        scored.sort(key=lambda pair: pair[0], reverse=True)
        return scored[0][1]

    # ─── Internal scoring ──────────────────────────────────────────────

    def _score_move(self, state: GameState, move: Move, player: str) -> float:
        """
        Score a single move by simulating it on a cloned state.

        Score = capture_weight * seeds_captured + seed_difference_after_move.
        This ensures captures dominate, with seed-diff as the tie-breaker.
        """
        clone = state.clone()
        result = execute_move(clone, move)

        captured = result.seeds_captured
        diff = seed_difference(clone, player)

        # In namua phase, give a bonus to marker captures so the AI
        # preferentially selects the marker pit that yields the most.
        bonus = 0.0
        if state.phase == NAMUA and move.is_capture:
            inner_row = PLAYER_INNER_ROW[player]
            if is_marker(state, player, inner_row, move.col):
                # Extra reward for capturing from a well-placed marker
                bonus = float(captured) * 0.5

        return self._capture_weight * captured + diff + bonus

    @property
    def name(self) -> str:
        return "GreedyCapture"