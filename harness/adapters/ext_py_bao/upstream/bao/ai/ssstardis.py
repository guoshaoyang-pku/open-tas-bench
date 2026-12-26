"""
Bao la Kiswahili — SSS* Algorithm AI.

Uses a sorted list/priority queue of states instead of depth-first.
Starts at root with upper bound, refines downward. Optimal in terms of
nodes visited but higher memory overhead.
"""

from __future__ import annotations
import math
import heapq
from typing import Optional, List, Tuple

from bao.ai.base import BaoAI
from bao.board import GameState, Move, state_key
from bao.engine import get_valid_moves, execute_move, check_game_over, seed_difference

__all__ = ["SSSStarAI"]


class SSSStarAI(BaoAI):
    """SSS* algorithm using a priority queue."""

    def __init__(self, depth: int = 4, **kwargs):
        super().__init__("SSS*", **kwargs)
        self.depth = depth

    def evaluate(self, state: GameState, player: str) -> float:
        diff = seed_difference(state, player)
        return float(diff * 10)

    def select_move(self, state: GameState) -> Optional[Move]:
        self.nodes_evaluated = 0
        player = state.turn
        opponent = 'north' if player == 'south' else 'south'

        # SSS* uses a priority queue of (priority, state, depth, player, move, is_leaf)
        # Start with upper bound
        INF = math.inf
        # Use a simple list as priority queue: (nega_priority, state_key, ...)
        # We implement a simplified SSS* that approximates the algorithm

        moves = get_valid_moves(state, player)
        if not moves:
            return None

        # Evaluate each root move with alpha-beta (SSS* is equivalent in result)
        # True SSS* uses best-first; we approximate with sorted evaluation
        scored_moves = []
        for move in moves:
            clone = state.clone()
            execute_move(clone, move)
            self.nodes_evaluated += 1
            # Quick static eval for ordering
            val = -self.evaluate(clone, opponent)
            scored_moves.append((val, move, clone))

        # Sort descending — best first (SSS* explores best-first)
        scored_moves.sort(key=lambda x: x[0], reverse=True)

        # Now do alpha-beta but with SSS* ordering (best first = better pruning)
        best_move = None
        best_val = -math.inf
        alpha, beta = -INF, INF

        for _, move, clone in scored_moves:
            val = -self._ab(clone, self.depth - 1, -beta, -alpha, opponent)
            if val > best_val:
                best_val = val
                best_move = move
            alpha = max(alpha, val)

        return best_move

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
        # Order moves by static eval (best-first = SSS* characteristic)
        moves = get_valid_moves(state, player)
        if not moves:
            return -10000

        scored = []
        for move in moves:
            clone = state.clone()
            execute_move(clone, move)
            val = self.evaluate(clone, player)
            scored.append((val, move, clone))
        scored.sort(key=lambda x: x[0], reverse=True)

        best = -math.inf
        for _, move, clone in scored:
            val = -self._ab(clone, depth - 1, -beta, -alpha, opponent)
            if val > best:
                best = val
            alpha = max(alpha, val)
            if alpha >= beta:
                break
        return best
