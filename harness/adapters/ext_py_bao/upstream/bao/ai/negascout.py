"""
Bao la Kiswahili — NegaScout (Principal Variation Search from negamax).

Tests moves with zero-window null-window search first, only re-searches
if the test shows the move might be better. Should outperform plain negamax.
"""

from __future__ import annotations
import math
from typing import Optional

from bao.ai.base import BaoAI
from bao.board import GameState, Move
from bao.engine import get_valid_moves, execute_move, check_game_over, seed_difference

__all__ = ["NegascoutAI"]


class NegascoutAI(BaoAI):
    """NegaScout / Principal Variation Search in negamax form."""

    def __init__(self, depth: int = 4, **kwargs):
        super().__init__("NegaScout", **kwargs)
        self.depth = depth

    def evaluate(self, state: GameState, player: str) -> float:
        diff = seed_difference(state, player)
        return float(diff * 10)

    def negascout(self, state: GameState, depth: int, alpha: float, beta: float, player: str) -> float:
        self.nodes_evaluated += 1
        winner = check_game_over(state)
        if winner is not None:
            if winner == player:
                return 10000
            elif winner == 'draw':
                return 0
            else:
                return -10000
        if depth == 0:
            return self.evaluate(state, player)

        opponent = 'north' if player == 'south' else 'south'
        moves = get_valid_moves(state, player)
        if not moves:
            return -10000

        best = -math.inf
        for i, move in enumerate(moves):
            clone = state.clone()
            execute_move(clone, move)
            if i == 0:
                # Full window for first move
                val = -self.negascout(clone, depth - 1, -beta, -alpha, opponent)
            else:
                # Null-window search
                val = -self.negascout(clone, depth - 1, -alpha - 1, -alpha, opponent)
                if alpha < val < beta:
                    # Re-search with full window
                    val = -self.negascout(clone, depth - 1, -beta, -val, opponent)
            if val > best:
                best = val
            alpha = max(alpha, val)
            if alpha >= beta:
                break
        return best

    def select_move(self, state: GameState) -> Optional[Move]:
        self.nodes_evaluated = 0
        player = state.turn
        opponent = 'north' if player == 'south' else 'south'
        best_val = -math.inf
        best_move = None
        alpha, beta = -math.inf, math.inf

        for move in get_valid_moves(state, player):
            clone = state.clone()
            execute_move(clone, move)
            val = -self.negascout(clone, self.depth - 1, -beta, -alpha, opponent)
            if val > best_val:
                best_val = val
                best_move = move
            alpha = max(alpha, val)
        return best_move
