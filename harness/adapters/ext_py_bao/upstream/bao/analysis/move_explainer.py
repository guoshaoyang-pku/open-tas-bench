"""
Bao la Kiswahili — Move and state explanation utilities.

Provides the MoveExplainer class for producing human-readable descriptions
of Bao moves and board states:

    - explain_move(state, move, result): full narrative of a single move
    - explain_state(state): concise board summary

Uses only stdlib + bao imports. Read-only (never mutates state).
"""

from __future__ import annotations

from typing import List

from bao.config import (
    COLS, SOUTH, NORTH, NAMUA, MTAJI, CCW, CW, OPPONENT,
    PLAYER_INNER_ROW, PLAYER_NYUMBA_COL,
)
from bao.board import GameState, Move, MoveResult
from bao.engine import get_board_display


class MoveExplainer:
    """Produce human-readable explanations of Bao moves and states."""

    @staticmethod
    def explain_move(state: GameState, move: Move, result: MoveResult) -> str:
        """Return a human-readable explanation of what happened in a move.

        Covers placement, sowing path, captures, nyumba status changes,
        and phase transitions, drawn from the move and its MoveResult.
        """
        lines: List[str] = []
        player = move.player
        inner_row = PLAYER_INNER_ROW[player]
        # Header
        move_kind = "capture" if move.is_capture else "takata"
        lines.append(
            f"{player.capitalize()} plays a {move.move_type} {move_kind} "
            f"move (col {move.col}"
            + (f", row {move.row}" if move.move_type == MTAJI else "")
            + (f", dir {move.direction}" if move.direction else "") + ")."
        )
        # Placement / source
        if move.move_type == NAMUA:
            if move.is_capture:
                lines.append(
                    f"  Places a seed from hand into inner-row col {move.col} "
                    f"(a marker), then captures the opponent's pit opposite."
                )
            else:
                lines.append(
                    f"  Places a seed from hand into inner-row col {move.col}, "
                    f"picks up the pit, and sows {move.direction}."
                )
        else:
            lines.append(
                f"  Picks up seeds from (row {move.row}, col {move.col}) "
                f"and sows {move.direction}."
            )
        # Sowing / laps
        if result.laps > 0:
            word = "lap" if result.laps == 1 else "laps"
            lines.append(f"  Sowing completed in {result.laps} {word}.")
        # Captures
        if result.seeds_captured > 0:
            lines.append(
                f"  Captured {result.seeds_captured} seed(s) from the opponent."
            )
        else:
            lines.append("  No seeds captured this move.")
        # Nyumba status
        if result.ended_in_nyumba:
            nyumba_col = PLAYER_NYUMBA_COL[player]
            lines.append(
                f"  Sowing ended in the nyumba (col {nyumba_col}) — turn stops "
                f"(takata rule)."
            )
        if result.nyumba_destroyed:
            lines.append("  The nyumba was destroyed (safari).")
        # Phase transition
        if result.phase_after == MTAJI:
            lines.append("  Phase transitioned to mtaji (no seeds left in hand).")
        return "\n".join(lines)

    @staticmethod
    def explain_state(state: GameState) -> str:
        """Return a concise human-readable summary of the current board state.

        Includes seed totals, hands, captures, phase, turn, nyumba status,
        and the full board display.
        """
        south_seeds = state.board.player_seeds(SOUTH) + state.hands[SOUTH]
        north_seeds = state.board.player_seeds(NORTH) + state.hands[NORTH]
        lines: List[str] = []
        lines.append(
            f"Phase: {state.phase}  |  Turn: {state.turn}  |  "
            f"Move #: {state.move_count}"
        )
        lines.append(
            f"South: {south_seeds} seeds (hand {state.hands[SOUTH]}, "
            f"captured {state.captures[SOUTH]}, nyumba {state.nyumba_status[SOUTH]})"
        )
        lines.append(
            f"North: {north_seeds} seeds (hand {state.hands[NORTH]}, "
            f"captured {state.captures[NORTH]}, nyumba {state.nyumba_status[NORTH]})"
        )
        lines.append("")
        lines.append(get_board_display(state))
        return "\n".join(lines)


__all__ = ["MoveExplainer"]