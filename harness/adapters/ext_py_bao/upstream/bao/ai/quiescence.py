"""
Bao la Kiswahili — Quiescence Search AI.

At depth 0, continues searching capture-only moves until position is 'quiet'.
Prevents horizon effect where captures are missed at the search boundary.
"""

from __future__ import annotations
import math
from typing import Optional

from bao.ai.base import BaoAI
from bao.board import GameState, Move
from bao.engine import get_valid_moves, execute_move, check_game_over, seed_difference

__all__ = ["QuiescenceAI"]


class QuiescenceAI(BaoAI):
    """Alpha-beta with quiescence search."""

    def __init__(self, depth: int = 4, max_quiescence_depth: int = 4, **kwargs):
        super().__init__("Quiescence", **kwargs)
        self.depth = depth
        self.max_quiescence_depth = max_quiescence_depth

    def evaluate(self, state: GameState, player: str) -> float:
        diff = seed_difference(state, player)
        return float(diff * 10)

    def _quiescence(self, state, alpha, beta, player, qdepth):
        self.nodes_evaluated += 1
        stand_pat = self.evaluate(state, player)
        if qdepth <= 0:
            return stand_pat
        if stand_pat >= beta:
            return beta
        if stand_pat > alpha:
            alpha = stand_pat

        opponent = 'north' if player == 'south' else 'south'
        # Only search capture moves
        captures = [m for m in get_valid_moves(state, player) if m.is_capture]
        for move in captures:
            clone = state.clone()
            execute_move(clone, move)
            val = -self._quiescence(clone, -beta, -alpha, opponent, qdepth - 1)
            if val >= beta:
                return beta
            if val > alpha:
                alpha = val
        return alpha

    def _ab(self, state, depth, alpha, beta, player):
        self.nodes_evaluated += 1
        winner = check_game_over(state)
        if winner is not None:
            if winner == player: return 10000
            elif winner == 'draw': return 0
            else: return -10000
        if depth == 0:
            return self._quiescence(state, alpha, beta, player, self.max_quiescence_depth)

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
            val = -self._ab(clone, self.depth - 1, -beta, -alpha, opponent)
            if val > best_val:
                best_val = val
                best_move = move
            alpha = max(alpha, val)
        return best_move
