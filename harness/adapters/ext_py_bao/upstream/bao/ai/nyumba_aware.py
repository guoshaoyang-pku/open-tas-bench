"""
NyumbaAwareAI — Strategically manages the nyumba (house).

In namua phase:
    - Avoids taxing the nyumba unless forced (only option).
    - Penalizes moves that would destroy the nyumba.
In mtaji phase:
    - Delays safari (continuing from nyumba) as long as possible.
    - When a capture threatens the nyumba, takes preventive action.
    - Penalizes moves that would land in and destroy the nyumba.

Parameter:
    nyumba_preservation_weight: how strongly to penalize nyumba destruction
"""

from __future__ import annotations

from typing import Optional, List

from bao.ai.base import BaoAI
from bao.board import GameState, Move
from bao.engine import (
    get_valid_moves, execute_move, check_game_over,
    is_marker, has_capture_available, seed_difference,
)
from bao.config import (
    SOUTH, NORTH, OPPONENT, NAMUA, MTAJI,
    PLAYER_INNER_ROW, PLAYER_NYUMBA_COL,
)

__all__ = ["NyumbaAwareAI"]


class NyumbaAwareAI(BaoAI):
    """AI that strategically preserves and manages the nyumba."""

    def __init__(self, **kwargs):
        super().__init__(name="NyumbaAware", **kwargs)
        self.nyumba_preservation_weight: float = kwargs.get(
            "nyumba_preservation_weight", 10.0
        )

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
            result = execute_move(clone, move)
            self.nodes_evaluated += 1

            # Terminal check
            winner = check_game_over(clone)
            if winner == player:
                return move
            if winner == opponent:
                continue

            score = self._evaluate(clone, player, result)

            if score > best_score:
                best_score = score
                best_move = move

        return best_move

    def _evaluate(self, state: GameState, player: str, result) -> float:
        """Evaluate state with nyumba-preservation heuristics."""
        score = float(seed_difference(state, player))

        # Strong penalty if our nyumba was destroyed by this move
        if result.nyumba_destroyed and result.player == player:
            # Only penalize if it was OUR nyumba
            nyumba_row = PLAYER_INNER_ROW[player]
            nyumba_col = PLAYER_NYUMBA_COL[player]
            if state.nyumba_status[player] == "destroyed":
                score -= self.nyumba_preservation_weight

        # Namua phase: penalize taxing the nyumba
        if state.phase == NAMUA:
            score += self._namua_nyumba_penalty(state, player)

        # Mtaji phase: evaluate safari timing and threats
        if state.phase == MTAJI:
            score += self._mtaji_nyumba_evaluation(state, player)

        # Bonus for capturing opponent seeds
        if result.player == player:
            score += result.seeds_captured * 2.0

        # Bonus for destroying opponent's nyumba
        if result.nyumba_destroyed and result.player == player:
            opp_nyumba_col = PLAYER_NYUMBA_COL[OPPONENT[player]]
            # Check if the destroyed nyumba was opponent's
            if state.nyumba_status[OPPONENT[player]] == "destroyed":
                score += self.nyumba_preservation_weight * 0.5

        return score

    def _namua_nyumba_penalty(self, state: GameState, player: str) -> float:
        """In namua, penalize moves that tax or endanger our nyumba."""
        score = 0.0
        nyumba_row = PLAYER_INNER_ROW[player]
        nyumba_col = PLAYER_NYUMBA_COL[player]

        # If our nyumba is still functional, bonus for keeping it
        if state.is_functional_nyumba(player, nyumba_row, nyumba_col):
            score += 3.0
            # Extra bonus if nyumba has more than minimum seeds
            seeds = state.board.get(nyumba_row, nyumba_col)
            if seeds > 6:
                score += (seeds - 6) * 0.5

        return score

    def _mtaji_nyumba_evaluation(self, state: GameState, player: str) -> float:
        """In mtaji, evaluate nyumba status and threats."""
        score = 0.0
        nyumba_row = PLAYER_INNER_ROW[player]
        nyumba_col = PLAYER_NYUMBA_COL[player]
        opp_row = PLAYER_INNER_ROW[OPPONENT[player]]
        opp_nyumba_col = PLAYER_NYUMBA_COL[OPPONENT[player]]

        # Bonus for keeping functional nyumba
        if state.is_functional_nyumba(player, nyumba_row, nyumba_col):
            score += 5.0

        # Check if opponent has a capture that could threaten our nyumba
        # A threat exists if opponent can capture into a marker facing our nyumba
        if state.nyumba_status[player] == "functional":
            opp_can_capture = has_capture_available(state, OPPONENT[player]) \
                if state.phase == NAMUA else self._has_mtaji_threat(state, player)
            if opp_can_capture:
                score -= self.nyumba_preservation_weight * 0.3

        # Penalize moves that leave our nyumba vulnerable (low seed count)
        if state.nyumba_status[player] == "functional":
            nyumba_seeds = state.board.get(nyumba_row, nyumba_col)
            if 6 <= nyumba_seeds <= 8:
                # Nyumba is close to being endangered
                score -= 1.0

        return score

    def _has_mtaji_threat(self, state: GameState, player: str) -> bool:
        """Check if opponent has an mtaji capture that threatens our nyumba."""
        from bao.engine import has_mtaji_capture
        return has_mtaji_capture(state, OPPONENT[player])

    @property
    def name(self) -> str:
        return "NyumbaAware"