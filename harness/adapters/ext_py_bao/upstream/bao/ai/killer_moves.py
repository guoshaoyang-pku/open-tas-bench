"""
Bao la Kiswahili — Killer Move Heuristic AI.

Alpha-beta with killer move heuristic. Maintains two killer moves per
depth level. Moves that cause beta cutoffs at a given depth are remembered
and tried early at the same depth in sibling nodes. Combined with history
heuristic for move ordering.
"""

from __future__ import annotations
import math
from typing import Optional, List, Dict, Tuple

from bao.ai.base import BaoAI
from bao.board import GameState, Move
from bao.engine import get_valid_moves, execute_move, check_game_over, seed_difference

__all__ = ["KillerMoveAI"]


class KillerMoveAI(BaoAI):
    """Alpha-beta with killer move and history heuristic."""

    def __init__(self, depth: int = 4, **kwargs):
        super().__init__("KillerMoves", **kwargs)
        self.depth = depth
        self.killers: Dict[int, List[Optional[Move]]] = {}
        self.history: Dict[Tuple, int] = {}

    def evaluate(self, state: GameState, player: str) -> float:
        diff = seed_difference(state, player)
        mob = len(get_valid_moves(state, player))
        return float(diff * 10 + mob)

    def _get_killers(self, depth: int) -> List[Optional[Move]]:
        if depth not in self.killers:
            self.killers[depth] = [None, None]
        return self.killers[depth]

    def _add_killer(self, depth: int, move: Move) -> None:
        kl = self._get_killers(depth)
        if move != kl[0]:
            kl[1] = kl[0]
            kl[0] = move

    def _order_moves(self, moves: List[Move], depth: int) -> List[Move]:
        kl = self._get_killers(depth)
        ordered = []
        # Captures first
        captures = [m for m in moves if m.is_capture]
        non_captures = [m for m in moves if not m.is_capture]
        # Killer moves next
        killers_in = [m for m in non_captures if m == kl[0] or m == kl[1]]
        rest = [m for m in non_captures if m != kl[0] and m != kl[1]]
        # Sort rest by history score
        rest.sort(key=lambda m: self.history.get((m.move_type, m.row, m.col), 0), reverse=True)
        return captures + killers_in + rest

    def search(self, state: GameState, depth: int, alpha: float, beta: float, player: str) -> float:
        self.nodes_evaluated += 1
        winner = check_game_over(state)
        if winner is not None:
            if winner == player: return 10000
            elif winner == 'draw': return 0
            else: return -10000
        if depth == 0:
            return self.evaluate(state, player)

        opponent = 'north' if player == 'south' else 'south'
        moves = self._order_moves(get_valid_moves(state, player), depth)
        if not moves:
            return -10000

        best = -math.inf
        for move in moves:
            clone = state.clone()
            execute_move(clone, move)
            val = -self.search(clone, depth - 1, -beta, -alpha, opponent)
            if val > best:
                best = val
            if best >= beta:
                # Beta cutoff — record killer
                self._add_killer(depth, move)
                self.history[(move.move_type, move.row, move.col)] = \
                    self.history.get((move.move_type, move.row, move.col), 0) + 1
                break
            alpha = max(alpha, best)
        return best

    def select_move(self, state: GameState) -> Optional[Move]:
        self.nodes_evaluated = 0
        self.killers.clear()
        self.history.clear()
        player = state.turn
        opponent = 'north' if player == 'south' else 'south'
        best_val = -math.inf
        best_move = None
        alpha, beta = -math.inf, math.inf

        for move in self._order_moves(get_valid_moves(state, player), self.depth):
            clone = state.clone()
            execute_move(clone, move)
            val = -self.search(clone, self.depth - 1, -beta, -alpha, opponent)
            if val > best_val:
                best_val = val
                best_move = move
            alpha = max(alpha, val)
        return best_move
