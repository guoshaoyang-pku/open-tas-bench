"""
Bao la Kiswahili — Negamax search AI.

Negamax formulation: maximize relative score from current player's perspective.
value = -negamax(child, depth-1, -beta, -alpha). Cleaner than minimax.
"""

from __future__ import annotations
import math
from typing import Optional

from bao.ai.base import BaoAI
from bao.board import GameState, Move
from bao.engine import get_valid_moves, execute_move, check_game_over, seed_difference
from bao.config import SOUTH

__all__ = ["NegamaxAI"]


class NegamaxAI(BaoAI):
    """Negamax with alpha-beta pruning."""

    def __init__(self, depth: int = 4, **kwargs):
        super().__init__("Negamax", **kwargs)
        self.depth = depth

    def evaluate(self, state: GameState, player: str) -> float:
        """Evaluate position from player's perspective."""
        diff = seed_difference(state, player)
        mob = len(get_valid_moves(state, player)) - len(get_valid_moves(state, 'north' if player == 'south' else 'south'))
        return float(diff * 10 + mob * 2)

    def negamax(self, state: GameState, depth: int, alpha: float, beta: float, player: str) -> float:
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
        best = -math.inf
        for move in get_valid_moves(state, player):
            clone = state.clone()
            execute_move(clone, move)
            val = -self.negamax(clone, depth - 1, -beta, -alpha, opponent)
            if val > best:
                best = val
            alpha = max(alpha, val)
            if alpha >= beta:
                break
        return best

    def select_move(self, state: GameState) -> Optional[Move]:
        self.nodes_evaluated = 0
        player = state.turn
        best_val = -math.inf
        best_move = None
        alpha, beta = -math.inf, math.inf
        opponent = 'north' if player == 'south' else 'south'

        for move in get_valid_moves(state, player):
            clone = state.clone()
            execute_move(clone, move)
            val = -self.negamax(clone, self.depth - 1, -beta, -alpha, opponent)
            if val > best_val:
                best_val = val
                best_move = move
            alpha = max(alpha, val)
        return best_move
