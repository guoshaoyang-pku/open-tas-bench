"""
Bao la Kiswahili — Paranoid AI.

Maximizes worst-case loss. Assumes opponent always picks the worst
possible move for this player. More conservative than minimax.
"""

from __future__ import annotations
import math
from typing import Optional

from bao.ai.base import BaoAI
from bao.board import GameState, Move
from bao.engine import get_valid_moves, execute_move, check_game_over, seed_difference

__all__ = ["ParanoidAI"]


class ParanoidAI(BaoAI):
    """Paranoid search — assumes opponent picks worst move for us."""

    def __init__(self, depth: int = 4, risk_aversion: float = 1.5, **kwargs):
        super().__init__("Paranoid", **kwargs)
        self.depth = depth
        self.risk_aversion = risk_aversion

    def evaluate(self, state: GameState, player: str) -> float:
        diff = seed_difference(state, player)
        # Penalize risk factors heavily
        opp = 'north' if player == 'south' else 'south'
        opp_moves = len(get_valid_moves(state, opp))
        opp_captures = sum(1 for m in get_valid_moves(state, opp) if m.is_capture)
        risk = opp_moves + opp_captures * 5
        return float(diff * 10 - risk * self.risk_aversion)

    def paranoid_search(self, state: GameState, depth: int, alpha: float, beta: float,
                        player: str, root_player: str) -> float:
        self.nodes_evaluated += 1
        winner = check_game_over(state)
        if winner is not None:
            if winner == root_player:
                return 10000
            elif winner == 'draw':
                return 0
            else:
                return -10000
        if depth == 0:
            return self.evaluate(state, root_player)

        moves = get_valid_moves(state, player)
        if not moves:
            return -10000 if player == root_player else 10000

        opponent = 'north' if player == 'south' else 'south'

        if player == root_player:
            # Maximize
            best = -math.inf
            for move in moves:
                clone = state.clone()
                execute_move(clone, move)
                val = self.paranoid_search(clone, depth - 1, alpha, beta, opponent, root_player)
                best = max(best, val)
                alpha = max(alpha, val)
                if alpha >= beta:
                    break
            return best
        else:
            # Paranoid: opponent minimizes our score (worst case)
            best = math.inf
            for move in moves:
                clone = state.clone()
                execute_move(clone, move)
                val = self.paranoid_search(clone, depth - 1, alpha, beta, opponent, root_player)
                best = min(best, val)
                beta = min(beta, val)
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
            val = self.paranoid_search(clone, self.depth - 1, alpha, beta, opponent, player)
            if val > best_val:
                best_val = val
                best_move = move
            alpha = max(alpha, val)
        return best_move
