"""
Bao la Kiswahili — Best-First Search Alpha-Beta AI.

Orders all moves at each node and searches the most promising first.
Includes move ordering: captures first, then by heuristic score.
"""

from __future__ import annotations
import math
from typing import Optional, List

from bao.ai.base import BaoAI
from bao.board import GameState, Move
from bao.engine import get_valid_moves, execute_move, check_game_over, seed_difference

__all__ = ["BestFirstAI"]


class BestFirstAI(BaoAI):
    """Best-first search alpha-beta with heuristic move ordering."""

    def __init__(self, depth: int = 4, **kwargs):
        super().__init__("BestFirst", **kwargs)
        self.depth = depth

    def evaluate(self, state: GameState, player: str) -> float:
        diff = seed_difference(state, player)
        mob = len(get_valid_moves(state, player))
        captures = sum(1 for m in get_valid_moves(state, player) if m.is_capture)
        return float(diff * 10 + mob + captures * 5)

    def _order_moves(self, state: GameState, moves: List[Move], player: str) -> List[Move]:
        """Order moves by heuristic score (best first)."""
        scored = []
        for move in moves:
            clone = state.clone()
            execute_move(clone, move)
            # Evaluate from opponent's perspective, negate for ours
            opp = 'north' if player == 'south' else 'south'
            val = -self.evaluate(clone, opp)
            # Bonus for captures
            if move.is_capture:
                val += 50
            scored.append((val, move))
        scored.sort(key=lambda x: x[0], reverse=True)
        return [m for _, m in scored]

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
        moves = get_valid_moves(state, player)
        if not moves:
            return -10000

        ordered = self._order_moves(state, moves, player)
        best = -math.inf
        for move in ordered:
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
        moves = get_valid_moves(state, player)
        if not moves:
            return None

        ordered = self._order_moves(state, moves, player)
        best_val = -math.inf
        best_move = None
        alpha, beta = -math.inf, math.inf

        for move in ordered:
            clone = state.clone()
            execute_move(clone, move)
            val = -self._ab(clone, self.depth - 1, -beta, -alpha, opponent)
            if val > best_val:
                best_val = val
                best_move = move
            alpha = max(alpha, val)
        return best_move
