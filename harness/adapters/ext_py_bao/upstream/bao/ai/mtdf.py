"""
Bao la Kiswahili — MTD(f) AI.

MTD(f) (Memory-enhanced Test Driver) is an iterative-deepening search
that converges on the true minimax value through repeated zero-window
alpha-beta calls.  Each iteration produces a tighter bound ``g`` which
is used as the first guess for the next call.

Algorithm (Plaat 1996):
    g = f0
    for d = 1..max_depth:
        while True:
            beta = g + 1 if g > 0 else g
            g = alphabeta(state, d, beta-1, beta)
            if g < beta:  upper = g  else  lower = g
            if lower == upper: break
        best_move = move_at_root
        if time_limit reached: break

More memory-efficient than plain minimax at the same depth because each
alpha-beta call uses a minimal (zero-width) window, causing aggressive
pruning.  Requires a transposition-free fallback (we re-search every
call — the board state clone is cheap).
"""

from __future__ import annotations

import time
from typing import Dict, List, Optional, Tuple

from bao.ai.base import BaoAI
from bao.ai.minimax import MinimaxAI
from bao.board import GameState, Move
from bao.engine import execute_move, get_valid_moves, is_terminal
from bao.config import OPPONENT


__all__ = ["MTDfAI"]


class MTDfAI(BaoAI):
    """MTD(f) iterative deepening search with zero-window alpha-beta."""

    def __init__(self, depth: int = 4, time_limit: Optional[float] = None,
                 first_guess: float = 0.0, **kwargs):
        super().__init__(name="MTDf", **kwargs)
        self.depth = depth
        self.time_limit = time_limit
        self.first_guess = first_guess
        # Reuse MinimaxAI's evaluate() and alpha-beta engine.
        self._ab = MinimaxAI(depth=depth, time_limit=time_limit,
                             use_iterative_deepening=False, **kwargs)

    # ─── public interface ──────────────────────────────────────────────

    def select_move(self, state: GameState) -> Optional[Move]:
        self.nodes_evaluated = 0
        self._ab.nodes_evaluated = 0
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return None
        if len(moves) == 1:
            return moves[0]

        player = state.turn
        if self.time_limit is not None:
            deadline = time.time() + self.time_limit
        else:
            deadline = None

        best_move = moves[0]
        guess = self.first_guess
        max_depth = self.depth if self.depth > 0 else 1

        for d in range(1, max_depth + 1):
            move, value = self._mtdf(state, moves, player, d, guess, deadline)
            if move is not None:
                best_move = move
                guess = value
            if deadline is not None and time.time() > deadline:
                break
        # Merge node counts from the alpha-beta helper.
        self.nodes_evaluated = self._ab.nodes_evaluated
        return best_move

    def evaluate(self, state: GameState, player: str) -> float:
        """Delegates to the weighted MinimaxAI evaluation."""
        return self._ab.evaluate(state, player)

    # ─── MTD(f) core ───────────────────────────────────────────────────

    def _mtdf(self, state: GameState, moves: List[Move], player: str,
              depth: int, guess: float,
              deadline: Optional[float]) -> Tuple[Optional[Move], float]:
        """
        Run MTD(f) at a fixed ``depth``, starting from ``guess``.

        Returns (best_move, true_value).
        """
        bound_lower = float("-inf")
        bound_upper = float("inf")
        value = guess
        best_move: Optional[Move] = moves[0]

        # Iterate until upper and lower bounds converge.
        while bound_lower < bound_upper:
            if deadline is not None and time.time() > deadline:
                break

            beta = value + 1 if value > 0 else value
            # Zero-window alpha-beta: window is (beta-1, beta).
            move, score = self._ab_root(state, moves, player, depth,
                                        beta - 1, beta)
            if score < beta:
                bound_upper = score
            else:
                bound_lower = score
            value = score
            if move is not None:
                best_move = move

        return best_move, value

    def _ab_root(self, state: GameState, moves: List[Move], player: str,
                 depth: int, alpha: float, beta: float) \
            -> Tuple[Optional[Move], float]:
        """
        Alpha-beta at the root with a given window.  Returns (best_move, value).

        Because MTD(f) uses zero windows, the returned move is the one that
        failed high (proved to exceed alpha) or the last one searched.
        """
        best_move: Optional[Move] = None
        value = float("-inf")
        a = alpha
        for move in moves:
            clone = state.clone()
            execute_move(clone, move)
            self._ab.nodes_evaluated += 1
            score = self._ab._alphabeta(clone, depth - 1, a, beta, player)
            if score > value:
                value = score
                best_move = move
            if value >= beta:
                break  # cutoff
            a = max(a, value)
        return best_move, value