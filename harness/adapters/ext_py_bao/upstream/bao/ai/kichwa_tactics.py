"""
KichwaTacticsAI — Exploits kichwa (head) direction rules.

When capturing from central pits, strategically chooses CCW vs CW
direction based on which leads to better chain capture sequences.
Simulates both kichwa options and picks the one with higher expected
captures. In mtaji phase, sets up multi-capture combos via kichwa
direction choice.

The engine's _determine_capture_direction defaults central captures
to CCW. This AI generates both-direction variants of capture moves
for central pits, simulates each, and picks the better outcome.
"""

from __future__ import annotations

from typing import Optional, List

from bao.ai.base import BaoAI
from bao.board import GameState, Move
from bao.engine import (
    get_valid_moves, execute_move, check_game_over,
    is_marker, seed_difference,
)
from bao.config import (
    SOUTH, NORTH, OPPONENT, NAMUA, MTAJI,
    CCW, CW,
    PLAYER_INNER_ROW, PLAYER_RIGHT_KIMBI, PLAYER_LEFT_KIMBI,
    PLAYER_RIGHT_KICHWA, PLAYER_LEFT_KICHWA,
)

__all__ = ["KichwaTacticsAI"]


class KichwaTacticsAI(BaoAI):
    """AI that exploits kichwa direction choice for better captures."""

    def __init__(self, **kwargs):
        super().__init__(name="KichwaTactics", **kwargs)
        self.combo_weight: float = kwargs.get("combo_weight", 3.0)
        self.setup_depth: int = kwargs.get("setup_depth", 2)

    def select_move(self, state: GameState) -> Optional[Move]:
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return None

        best_move = None
        best_score = float("-inf")
        player = state.turn
        opponent = OPPONENT[player]

        for move in moves:
            # For central capture moves, try both directions
            if move.is_capture and self._is_central_capture(state, move):
                score, chosen = self._evaluate_central_capture(state, move, player)
                if chosen is not None and score > best_score:
                    best_score = score
                    best_move = chosen
                continue

            # Normal move evaluation
            clone = state.clone()
            result = execute_move(clone, move)
            self.nodes_evaluated += 1

            winner = check_game_over(clone)
            if winner == player:
                return move
            if winner == opponent:
                continue

            score = self._evaluate_move(clone, player, result)
            if score > best_score:
                best_score = score
                best_move = move

        return best_move

    def _is_central_capture(self, state: GameState, move: Move) -> bool:
        """Check if a capture move originates from a central (non-kimbi) pit."""
        player = move.player
        if move.move_type == NAMUA:
            col = move.col
        else:
            col = move.col
        right_kimbi = PLAYER_RIGHT_KIMBI[player]
        left_kimbi = PLAYER_LEFT_KIMBI[player]
        return col not in right_kimbi and col not in left_kimbi

    def _evaluate_central_capture(self, state: GameState, move: Move,
                                   player: str) -> tuple:
        """Simulate both CCW and CW kichwa directions for a central capture.
        Returns (best_score, best_move_with_direction)."""
        best_score = float("-inf")
        best_move = None

        # The engine uses _determine_capture_direction which defaults to CCW
        # for central captures. We simulate executing the move as-is (CCW)
        # and also try creating a CW-variant move to see which is better.
        for direction in [CCW, CW]:
            # Create move variant — the engine handles direction internally
            # for captures, but we create a variant to track our preference
            variant = Move(
                move_type=move.move_type, player=move.player,
                col=move.col, row=move.row,
                direction=direction,
                is_capture=move.is_capture,
                safari_choice=move.safari_choice,
            )

            clone = state.clone()
            result = execute_move(clone, variant)
            self.nodes_evaluated += 1

            winner = check_game_over(clone)
            if winner == player:
                return float("inf"), variant
            if winner == OPPONENT[player]:
                continue

            score = self._evaluate_move(clone, player, result)

            # Extra weight for chain captures (combo potential)
            if result.laps > 1:
                score += (result.laps - 1) * self.combo_weight

            if score > best_score:
                best_score = score
                best_move = variant

        return best_score, best_move

    def _evaluate_move(self, state: GameState, player: str, result) -> float:
        """Evaluate a move's outcome with kichwa-aware heuristics."""
        score = float(seed_difference(state, player))

        # Reward captures
        if result.player == player:
            score += result.seeds_captured * 5.0

        # Reward chain captures (multi-lap = combo)
        if result.laps > 1:
            score += (result.laps - 1) * self.combo_weight

        # In mtaji, evaluate setup potential for future captures
        if state.phase == MTAJI:
            score += self._evaluate_setup(state, player)

        return score

    def _evaluate_setup(self, state: GameState, player: str) -> float:
        """Evaluate how well the position sets up future kichwa captures."""
        score = 0.0
        inner_row = PLAYER_INNER_ROW[player]
        opp_row = PLAYER_INNER_ROW[OPPONENT[player]]

        # Count markers (inner pits facing non-empty opponent pits)
        markers = 0
        for col in range(8):
            if state.board.get(inner_row, col) > 0 and \
               state.board.get(opp_row, col) > 0:
                markers += 1

        # More markers = more capture opportunities
        score += markers * 1.5

        # Bonus for seeds near kichwa positions (easier to set up captures)
        right_kichwa = PLAYER_RIGHT_KICHWA[player]
        left_kichwa = PLAYER_LEFT_KICHWA[player]

        for col in [right_kichwa, left_kichwa]:
            if state.board.get(inner_row, col) >= 2:
                score += 1.0  # kichwa pit has enough seeds for mtaji capture

        return score

    @property
    def name(self) -> str:
        return "KichwaTactics"