"""
EndgameSolverAI — Specialized for endgame positions.

Activates in mtaji phase when total seeds on board < 30. Uses deeper
search (depth 6-8) with a simplified evaluation focused on:
    - Emptying opponent's inner row (bao hamna)
    - Maximizing seed advantage
    - Avoiding stalemate (keeping own moves available)
    - Detecting bao-hamna (capture all inner-row seeds) opportunities

When not in an endgame position, falls back to a shallow 1-ply search.
"""

from __future__ import annotations

from typing import Optional, List

from bao.ai.base import BaoAI
from bao.board import GameState, Move
from bao.engine import (
    get_valid_moves, execute_move, check_game_over,
    seed_difference, count_seeds,
)
from bao.config import (
    SOUTH, NORTH, OPPONENT, NAMUA, MTAJI,
    PLAYER_INNER_ROW, PLAYER_BACK_ROW, COLS,
)

__all__ = ["EndgameSolverAI"]


class EndgameSolverAI(BaoAI):
    """Deep-search AI specialized for endgame positions."""

    def __init__(self, **kwargs):
        super().__init__(name="EndgameSolver", **kwargs)
        self.endgame_threshold: int = kwargs.get("endgame_threshold", 30)
        self.max_depth: int = kwargs.get("max_depth", 6)
        self.min_depth: int = kwargs.get("min_depth", 3)

    def select_move(self, state: GameState) -> Optional[Move]:
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return None

        player = state.turn
        total_seeds = state.board.total_seeds()

        # Determine search depth based on position complexity
        if state.phase == MTAJI and total_seeds < self.endgame_threshold:
            depth = self._compute_depth(total_seeds)
        else:
            depth = 1  # shallow fallback for non-endgame

        best_move = None
        best_score = float("-inf")

        for move in moves:
            clone = state.clone()
            execute_move(clone, move)
            self.nodes_evaluated += 1

            winner = check_game_over(clone)
            if winner == player:
                return move  # immediate win
            if winner == OPPONENT[player]:
                continue  # avoid losing moves

            score = self._negamax(clone, depth - 1, float("-inf"),
                                  float("inf"), False, player)

            if score > best_score:
                best_score = score
                best_move = move

        return best_move

    def _compute_depth(self, total_seeds: int) -> int:
        """Deeper search as seeds decrease (fewer branches)."""
        if total_seeds <= 10:
            return self.max_depth + 2  # very deep for tiny positions
        elif total_seeds <= 15:
            return self.max_depth
        elif total_seeds <= 20:
            return self.max_depth - 1
        else:
            return self.min_depth

    def _negamax(self, state: GameState, depth: int, alpha: float,
                 beta: float, is_maximizing: bool, root_player: str) -> float:
        """Negamax with alpha-beta pruning for endgame search."""
        self.nodes_evaluated += 1

        winner = check_game_over(state)
        if winner is not None:
            if winner == root_player:
                return 10000.0 - (self.max_depth - depth)  # prefer faster wins
            else:
                return -10000.0 + (self.max_depth - depth)

        if depth <= 0:
            return self._evaluate_endgame(state, root_player)

        moves = get_valid_moves(state, state.turn)
        if not moves:
            # Stalemate — bad for the player who can't move
            if state.turn == root_player:
                return -5000.0
            else:
                return 5000.0

        current_player = state.turn
        sign = 1.0 if current_player == root_player else -1.0

        if is_maximizing:
            best = float("-inf")
            for move in moves:
                clone = state.clone()
                execute_move(clone, move)
                val = self._negamax(clone, depth - 1, alpha, beta,
                                    False, root_player)
                best = max(best, val)
                alpha = max(alpha, best)
                if beta <= alpha:
                    break
            return best
        else:
            best = float("inf")
            for move in moves:
                clone = state.clone()
                execute_move(clone, move)
                val = self._negamax(clone, depth - 1, alpha, beta,
                                    True, root_player)
                best = min(best, val)
                beta = min(beta, best)
                if beta <= alpha:
                    break
            return best

    def _evaluate_endgame(self, state: GameState, player: str) -> float:
        """Simplified evaluation for endgame positions."""
        score = 0.0
        opponent = OPPONENT[player]

        # 1. Seed advantage (most important in endgame)
        score += float(seed_difference(state, player)) * 10.0

        # 2. Emptying opponent's inner row (sets up bao hamna)
        opp_inner = state.board.inner_row_seeds(opponent)
        my_inner = state.board.inner_row_seeds(player)

        # Fewer opponent inner seeds = closer to winning
        score += (8 - opp_inner) * 15.0 if opp_inner < 8 else 0
        # If opponent inner is already very low, big bonus
        if opp_inner <= 2:
            score += (3 - opp_inner) * 50.0

        # 3. Bao hamna detection: if we can capture all opponent inner seeds
        if opp_inner > 0:
            # Check if opponent inner row has very few occupied pits
            opp_inner_pits = sum(
                1 for col in range(COLS)
                if state.board.get(PLAYER_INNER_ROW[opponent], col) > 0
            )
            if opp_inner_pits <= 2:
                score += 100.0  # close to bao hamna

        # 4. Avoid stalemate — keep own moves available
        my_moves = len(get_valid_moves(state, player))
        score += my_moves * 5.0
        if my_moves == 0:
            score -= 5000.0

        # 5. Keep own inner row populated (avoid losing by bao hamna)
        if my_inner == 0:
            score -= 10000.0
        elif my_inner <= 2:
            score -= (3 - my_inner) * 30.0

        return score

    @property
    def name(self) -> str:
        return "EndgameSolver"