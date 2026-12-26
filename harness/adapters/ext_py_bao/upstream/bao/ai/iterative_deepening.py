"""
Bao la Kiswahili — Iterative Deepening AI.

Searches depth 1, 2, 3, ... until time runs out. Returns best move from
deepest completed search. Uses previous iteration's best move for ordering.
"""

from __future__ import annotations
import math
import time
from typing import Optional

from bao.ai.base import BaoAI
from bao.board import GameState, Move
from bao.engine import get_valid_moves, execute_move, check_game_over, seed_difference

__all__ = ["IterativeDeepeningAI"]


class IterativeDeepeningAI(BaoAI):
    """Iterative deepening with time limit."""

    def __init__(self, time_limit: float = 5.0, max_depth: int = 10, **kwargs):
        super().__init__("IterativeDeepening", **kwargs)
        self.time_limit = time_limit
        self.max_depth = max_depth

    def evaluate(self, state: GameState, player: str) -> float:
        diff = seed_difference(state, player)
        mob = len(get_valid_moves(state, player))
        return float(diff * 10 + mob)

    def _ab(self, state, depth, alpha, beta, player, deadline):
        self.nodes_evaluated += 1
        if time.time() > deadline:
            raise TimeoutError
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
            val = -self._ab(clone, depth - 1, -beta, -alpha, opponent, deadline)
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
        deadline = time.time() + self.time_limit
        best_move = None

        for depth in range(1, self.max_depth + 1):
            try:
                alpha, beta = -math.inf, math.inf
                depth_best_val = -math.inf
                depth_best_move = None
                # Try previous best first for better pruning
                moves = get_valid_moves(state, player)
                if best_move and best_move in moves:
                    moves.remove(best_move)
                    moves.insert(0, best_move)

                for move in moves:
                    clone = state.clone()
                    execute_move(clone, move)
                    val = -self._ab(clone, depth - 1, -beta, -alpha, opponent, deadline)
                    if val > depth_best_val:
                        depth_best_val = val
                        depth_best_move = move
                    alpha = max(alpha, val)

                best_move = depth_best_move
            except TimeoutError:
                break
        return best_move
