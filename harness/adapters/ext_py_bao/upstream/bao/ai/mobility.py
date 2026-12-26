"""
MobilityAI — Maximizes move options (mobility).

Evaluates each candidate move by simulating it and counting how many
valid moves the player will have AFTER the move. Prefers moves that
maintain high own mobility while reducing the opponent's mobility.

Parameters:
    mobility_weight: how strongly to weight own future move count
    block_weight:    how strongly to weight reducing opponent's move count
"""

from __future__ import annotations

from typing import Optional, List

from bao.ai.base import BaoAI
from bao.board import GameState, Move
from bao.engine import (
    get_valid_moves, execute_move, check_game_over,
)
from bao.config import SOUTH, NORTH, OPPONENT, NAMUA, MTAJI

__all__ = ["MobilityAI"]


class MobilityAI(BaoAI):
    """AI that maximizes own mobility while suppressing opponent options."""

    def __init__(self, **kwargs):
        super().__init__(name="Mobility", **kwargs)
        self.mobility_weight: float = kwargs.get("mobility_weight", 1.0)
        self.block_weight: float = kwargs.get("block_weight", 0.5)
        self.depth: int = kwargs.get("depth", 1)

    def select_move(self, state: GameState) -> Optional[Move]:
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return None

        best_move = None
        best_score = float("-inf")
        player = state.turn
        opponent = OPPONENT[player]

        for move in moves:
            clone = state.clone()
            execute_move(clone, move)
            self.nodes_evaluated += 1

            # Terminal check — winning moves are always best
            winner = check_game_over(clone)
            if winner == player:
                return move
            if winner == opponent:
                continue

            # Count mobility for both sides after the move
            my_mobility = len(get_valid_moves(clone, clone.turn))
            # If it's now opponent's turn, count their moves
            opp_mobility = len(get_valid_moves(clone, opponent))

            score = self._evaluate_mobility(clone, player, my_mobility, opp_mobility)

            if self.depth > 1:
                score += self._lookahead(clone, player, self.depth - 1)

            if score > best_score:
                best_score = score
                best_move = move

        return best_move

    def _evaluate_mobility(self, state: GameState, player: str,
                          my_mobility: int, opp_mobility: int) -> float:
        """Score state based on mobility differential."""
        score = 0.0
        score += my_mobility * self.mobility_weight
        score -= opp_mobility * self.block_weight

        # Bonus for moves that leave opponent with zero options (stalemate trap)
        if opp_mobility == 0:
            score += 50.0

        # Small seed-difference tiebreaker
        from bao.engine import seed_difference
        score += seed_difference(state, player) * 0.1

        return score

    def _lookahead(self, state: GameState, player: str, depth: int) -> float:
        """Simple recursive lookahead maximizing mobility score."""
        if depth <= 0:
            return 0.0

        winner = check_game_over(state)
        if winner == player:
            return 100.0
        if winner == OPPONENT[player]:
            return -100.0

        moves = get_valid_moves(state, state.turn)
        if not moves:
            return -50.0

        opponent = OPPONENT[player]
        is_my_turn = (state.turn == player)
        best = float("-inf") if is_my_turn else float("inf")

        for move in moves[:8]:  # limit branching for speed
            clone = state.clone()
            execute_move(clone, move)
            self.nodes_evaluated += 1

            my_mob = len(get_valid_moves(clone, clone.turn))
            opp_mob = len(get_valid_moves(clone, opponent))
            score = self._evaluate_mobility(clone, player, my_mob, opp_mob)
            score += self._lookahead(clone, player, depth - 1)

            if is_my_turn:
                best = max(best, score)
            else:
                best = min(best, score)

        return best

    @property
    def name(self) -> str:
        return "Mobility"