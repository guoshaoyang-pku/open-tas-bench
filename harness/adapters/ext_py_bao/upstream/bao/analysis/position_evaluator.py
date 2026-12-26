"""
Bao la Kiswahili — Detailed position evaluation.

Provides the PositionEvaluator class for comprehensive static position
evaluation with a full breakdown of multiple strategic components:

    evaluate_detailed(state, player) -> dict with keys:
        'seed_balance', 'capture_potential', 'defensive_strength',
        'nyumba_value', 'mobility', 'phase_score', 'overall'

Each component is scored 0-100. Designed for display and analysis.
Uses only stdlib + bao imports.
"""

from __future__ import annotations

from typing import Dict

from bao.config import (
    COLS, SOUTH, NORTH, NAMUA, MTAJI, OPPONENT,
    PLAYER_INNER_ROW, PLAYER_BACK_ROW, PLAYER_NYUMBA_COL,
)
from bao.board import GameState
from bao.engine import (
    count_seeds, seed_difference, get_valid_moves,
    has_capture_available, has_mtaji_capture, is_marker,
)


class PositionEvaluator:
    """Comprehensive static position evaluation with component breakdown."""

    @staticmethod
    def _clamp(score: float) -> float:
        """Clamp a score to the 0-100 range and round to 1 decimal."""
        return round(max(0.0, min(100.0, score)), 1)

    @staticmethod
    def evaluate_detailed(state: GameState, player: str) -> Dict[str, float]:
        """Return a detailed position evaluation for `player`.

        Each key is scored 0-100 (higher is better for `player`):
            seed_balance      — relative seed control
            capture_potential — ability to capture now
            defensive_strength — protection of own inner-row pits
            nyumba_value       — nyumba health and seed count
            mobility          — move availability and branching
            phase_score       — phase-transition readiness
            overall           — weighted composite of the above
        """
        opp = OPPONENT[player]
        inner_row = PLAYER_INNER_ROW[player]
        back_row = PLAYER_BACK_ROW[player]
        opp_inner = PLAYER_INNER_ROW[opp]

        # ── Seed balance ────────────────────────────────────────────────
        my_seeds = count_seeds(state, player)
        opp_seeds = count_seeds(state, opp)
        total = my_seeds + opp_seeds
        if total > 0:
            seed_balance = (my_seeds / total) * 100.0
        else:
            seed_balance = 50.0

        # ── Capture potential ───────────────────────────────────────────
        markers = sum(
            1 for c in range(COLS)
            if is_marker(state, player, inner_row, c)
            and state.board.get(inner_row, c) > 0
        )
        cap_score = min(100.0, markers * 20.0)
        if state.phase == NAMUA and has_capture_available(state, player):
            cap_score = min(100.0, cap_score + 20.0)
        if state.phase == MTAJI and has_mtaji_capture(state, player):
            cap_score = min(100.0, cap_score + 25.0)

        # ── Defensive strength ──────────────────────────────────────────
        # Opponent markers facing our pits = vulnerability; invert for defense
        opp_markers = sum(
            1 for c in range(COLS)
            if state.board.get(opp_inner, c) > 0
            and state.board.get(inner_row, c) > 0
        )
        defense = max(0.0, 100.0 - opp_markers * 20.0)

        # ── Nyumba value ────────────────────────────────────────────────
        nyumba_col = PLAYER_NYUMBA_COL[player]
        nyumba_seeds = state.board.get(inner_row, nyumba_col)
        if state.nyumba_status[player] == "functional":
            nyumba_val = min(100.0, (nyumba_seeds / 6.0) * 100.0)
        else:
            nyumba_val = 0.0

        # ── Mobility ────────────────────────────────────────────────────
        moves = get_valid_moves(state, player)
        move_count = len(moves)
        mobility = min(100.0, move_count * 12.0)

        # ── Phase score ─────────────────────────────────────────────────
        # Namua: having seeds in hand is good; Mtaji: board control matters
        if state.phase == NAMUA:
            hand = state.hands.get(player, 0)
            phase_score = min(100.0, (hand / 22.0) * 100.0)
        else:
            inner_seeds = state.board.inner_row_seeds(player)
            phase_score = min(100.0, (inner_seeds / 16.0) * 100.0)

        # ── Overall (weighted composite) ───────────────────────────────
        overall = (
            seed_balance * 0.25
            + cap_score * 0.20
            + defense * 0.15
            + nyumba_val * 0.10
            + mobility * 0.15
            + phase_score * 0.15
        )

        return {
            "seed_balance": PositionEvaluator._clamp(seed_balance),
            "capture_potential": PositionEvaluator._clamp(cap_score),
            "defensive_strength": PositionEvaluator._clamp(defense),
            "nyumba_value": PositionEvaluator._clamp(nyumba_val),
            "mobility": PositionEvaluator._clamp(mobility),
            "phase_score": PositionEvaluator._clamp(phase_score),
            "overall": PositionEvaluator._clamp(overall),
        }


__all__ = ["PositionEvaluator"]