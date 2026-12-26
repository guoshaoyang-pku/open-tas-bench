"""
Bao la Kiswahili — Defensive AI.

Strategy:
    DefensiveAI minimizes risk. Instead of chasing captures, it evaluates
    each move by how few capture threats the opponent will have after the
    move is played. It penalizes leaving markers — i.e. own inner-row pits
    that face non-empty opponent pits — and prefers moves that block or
    reduce the opponent's capture opportunities.

    A 'risk_threshold' parameter controls how aggressively the AI avoids
    risk: above the threshold, the AI will refuse to play a move that
    leaves the opponent with a capture available, even if that move would
    itself capture seeds.

    This AI plays cautiously and is strong against greedy opponents that
    over-commit to captures, as it tends to starve them of opportunities.
"""

from __future__ import annotations

from typing import Dict, List, Optional, Tuple

from bao.ai.base import BaoAI
from bao.board import GameState, Move, MoveResult
from bao.engine import (
    get_valid_moves,
    execute_move,
    check_game_over,
    is_marker,
    has_capture_available,
    has_mtaji_capture,
    seed_difference,
)
from bao.config import (
    SOUTH,
    NORTH,
    NAMUA,
    MTAJI,
    OPPONENT,
    PLAYER_INNER_ROW,
    PLAYER_BACK_ROW,
    COLS,
    opponent_inner_row,
)

__all__ = ["DefensiveAI"]

# Default penalty applied per marker left after a move
_MARKER_PENALTY = 5.0
# Default penalty applied per opponent capture threat after a move
_THREAT_PENALTY = 10.0


class DefensiveAI(BaoAI):
    """
    Risk-minimizing AI that suppresses opponent capture opportunities.

    Move scoring (lower risk = better):
        score = seed_diff_after
                - threat_penalty * opponent_capture_threats
                - marker_penalty * own_markers_left
                + capture_bonus * seeds_captured

    The 'risk_threshold' parameter (default 2) sets the maximum number of
    opponent capture threats the AI tolerates before it deprioritizes a
    move entirely.
    """

    def __init__(self, **kwargs):
        """
        Keyword arguments:
            risk_threshold:  max tolerated opponent capture threats (int).
            threat_penalty:  per-threat score deduction (float).
            marker_penalty:  per-left-marker score deduction (float).
            capture_bonus:   reward for seeds captured (float).
        """
        super().__init__(name="Defensive", **kwargs)
        self._risk_threshold: int = kwargs.get("risk_threshold", 2)
        self._threat_penalty: float = kwargs.get("threat_penalty", _THREAT_PENALTY)
        self._marker_penalty: float = kwargs.get("marker_penalty", _MARKER_PENALTY)
        self._capture_bonus: float = kwargs.get("capture_bonus", 3.0)

    def select_move(self, state: GameState) -> Optional[Move]:
        """
        Evaluate all valid moves defensively and pick the safest one
        (highest defensive score). Returns None if no moves exist.
        """
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return None

        player = state.turn
        opponent = OPPONENT[player]

        best_move: Optional[Move] = None
        best_score = float("-inf")

        for move in moves:
            self.nodes_evaluated += 1
            score = self._evaluate_move_defensively(state, move, player, opponent)
            if score > best_score:
                best_score = score
                best_move = move

        return best_move

    # ─── Internal evaluation ────────────────────────────────────────────

    def _evaluate_move_defensively(
        self,
        state: GameState,
        move: Move,
        player: str,
        opponent: str,
    ) -> float:
        """
        Simulate a move and score it based on defensive criteria.
        """
        clone = state.clone()
        result = execute_move(clone, move)

        # Base: seed difference after move
        seed_diff = seed_difference(clone, player)

        # Count opponent capture threats in the resulting state
        threats = self._count_opponent_threats(clone, opponent)

        # Count own markers left (inner pits facing non-empty opponent pits)
        own_markers = self._count_own_markers(clone, player)

        # Small reward for captures (we still want to grab free seeds)
        captured = result.seeds_captured

        score = (
            seed_diff
            + self._capture_bonus * captured
            - self._threat_penalty * threats
            - self._marker_penalty * own_markers
        )

        # Hard penalty if threats exceed the risk threshold
        if threats > self._risk_threshold:
            score -= (threats - self._risk_threshold) * self._threat_penalty

        return score

    def _count_opponent_threats(self, state: GameState, opponent: str) -> int:
        """
        Count the number of pits where the opponent can capture
        in the next move. In namua: count marker pits for opponent.
        In mtaji: count pits that can capture (mtaji capture available).
        """
        if state.phase == NAMUA and state.hands[opponent] > 0:
            return self._count_namua_threats(state, opponent)
        else:
            return self._count_mtaji_threats(state, opponent)

    def _count_namua_threats(self, state: GameState, opponent: str) -> int:
        """Count opponent's non-empty inner pits facing our non-empty inner pits."""
        opp_inner = PLAYER_INNER_ROW[opponent]
        our_inner = PLAYER_INNER_ROW[OPPONENT[opponent]]
        count = 0
        for col in range(COLS):
            if state.board.get(opp_inner, col) > 0 and state.board.get(our_inner, col) > 0:
                count += 1
        return count

    def _count_mtaji_threats(self, state: GameState, opponent: str) -> int:
        """
        Estimate opponent mtaji capture threats by checking if
        has_mtaji_capture is true (binary: 0 or a scaled count).
        """
        if has_mtaji_capture(state, opponent):
            return 1
        return 0

    def _count_own_markers(self, state: GameState, player: str) -> int:
        """Count own inner-row pits that face non-empty opponent inner pits."""
        inner_row = PLAYER_INNER_ROW[player]
        opp_inner = opponent_inner_row(player)
        count = 0
        for col in range(COLS):
            if state.board.get(inner_row, col) > 0 and state.board.get(opp_inner, col) > 0:
                count += 1
        return count

    @property
    def name(self) -> str:
        return "Defensive"