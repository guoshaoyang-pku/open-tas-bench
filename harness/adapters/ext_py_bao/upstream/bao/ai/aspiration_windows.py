"""
Bao la Kiswahili — Aspiration Windows AI.

Alpha-beta with aspiration windows. Uses previous iteration's score to
narrow the window. If search fails, re-searches with wider window.
"""

from __future__ import annotations
import math
from typing import Optional

from bao.ai.base import BaoAI
from bao.board import GameState, Move
from bao.engine import get_valid_moves, execute_move, check_game_over, seed_difference

__all__ = ["AspirationWindowAI"]


class AspirationWindowAI(BaoAI):
    """Alpha-beta with aspiration windows."""

    def __init__(self, initial_window: int = 50, max_depth: int = 4, **kwargs):
        super().__init__("AspirationWindow", **kwargs)
        self.initial_window = initial_window
        self.max_depth = max_depth

    def evaluate(self, state: GameState, player: str) -> float:
        diff = seed_difference(state, player)
        return float(diff * 10)

    def _ab(self, state, depth, alpha, beta, player):
        self.nodes_evaluated += 1
        winner = check_game_over(state)
        if winner is not None:
            if winner == player: return 10000
            elif winner == 'draw': return 0
            else: return -10000
        if depth == 0:
            return self.evaluate(state, player)

        opponent = 'north' if player == 'south' else 'south'
        best = -math.inf
        for move in get_valid_moves(state, player):
            clone = state.clone()
            execute_move(clone, move)
            val = -self._ab(clone, depth - 1, -beta, -alpha, opponent)
            if val > best:
                best = val
            alpha = max(alpha, val)
            if alpha >= beta:
                break
        return best

    def _search_with_window(self, state, depth, prev_score, player):
        """Search with aspiration window, re-search if fails."""
        window = self.initial_window
        alpha = prev_score - window
        beta = prev_score + window

        while True:
            val = self._ab(state, depth, alpha, beta, player)
            if val <= alpha:
                # Fail low — widen lower bound
                alpha = -math.inf
            elif val >= beta:
                # Fail high — widen upper bound
                beta = math.inf
            else:
                return val
            # Full re-search
            val = self._ab(state, depth, alpha, beta, player)
            return val

    def select_move(self, state: GameState) -> Optional[Move]:
        self.nodes_evaluated = 0
        player = state.turn
        opponent = 'north' if player == 'south' else 'south'
        best_move = None
        prev_score = 0

        for depth in range(1, self.max_depth + 1):
            best_val = -math.inf
            depth_best = None
            for move in get_valid_moves(state, player):
                clone = state.clone()
                execute_move(clone, move)
                val = -self._search_with_window(clone, depth - 1, -prev_score, opponent)
                if val > best_val:
                    best_val = val
                    depth_best = move
            best_move = depth_best
            prev_score = best_val
        return best_move
