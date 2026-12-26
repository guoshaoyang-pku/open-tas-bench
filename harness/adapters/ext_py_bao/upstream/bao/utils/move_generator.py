"""
Bao la Kiswahili — Comprehensive move generation utility.

Provides the MoveGenerator class with utilities for generating, filtering,
and counting moves beyond what the core engine exposes:

    generate_all_moves(state, player) -> List[(Move, MoveResult)]
    generate_capture_moves(state, player) -> List[(Move, MoveResult)]
    generate_safe_moves(state, player) -> List[Move]
    count_branching(state, player) -> int

Each move-generating method executes the move on a *clone* and returns both
the Move and the resulting MoveResult, so callers can inspect the outcome
without mutating the original state.

Uses only stdlib + bao imports.
"""

from __future__ import annotations

from typing import List, Tuple

from bao.board import GameState, Move, MoveResult
from bao.engine import get_valid_moves, execute_move, has_capture_available
from bao.config import SOUTH, NORTH, OPPONENT


class MoveGenerator:
    """Comprehensive move generation utility for Bao."""

    @staticmethod
    def generate_all_moves(
        state: GameState, player: str
    ) -> List[Tuple[Move, MoveResult]]:
        """Return list of (Move, MoveResult) tuples for every legal move.

        Each move is executed on a clone of `state`, so the original state
        is never mutated. The MoveResult reflects the outcome of that move.
        """
        # Temporarily set turn to `player` so get_valid_moves generates
        # for the right player (it reads state.turn).
        original_turn = state.turn
        state.turn = player
        try:
            moves = get_valid_moves(state, player)
        finally:
            state.turn = original_turn

        results: List[Tuple[Move, MoveResult]] = []
        for move in moves:
            clone = state.clone()
            clone.turn = player
            result = execute_move(clone, move)
            results.append((move, result))
        return results

    @staticmethod
    def generate_capture_moves(
        state: GameState, player: str
    ) -> List[Tuple[Move, MoveResult]]:
        """Return only the moves that result in a capture (seeds_captured > 0)."""
        all_moves = MoveGenerator.generate_all_moves(state, player)
        return [(m, r) for (m, r) in all_moves if r.seeds_captured > 0]

    @staticmethod
    def generate_safe_moves(state: GameState, player: str) -> List[Move]:
        """Return moves that do NOT leave the opponent a capture on their turn.

        A move is "safe" if, after executing it, the opponent has no capture
        available (neither namua nor mtaji capture) in the resulting state.
        """
        all_moves = MoveGenerator.generate_all_moves(state, player)
        opp = OPPONENT[player]
        safe: List[Move] = []
        for move, result in all_moves:
            # Reconstruct the post-move state by applying the move to a clone
            clone = state.clone()
            clone.turn = player
            execute_move(clone, move)
            # Now it's the opponent's turn (execute_move switches turn)
            if not _opponent_can_capture(clone, opp):
                safe.append(move)
        return safe

    @staticmethod
    def count_branching(state: GameState, player: str) -> int:
        """Return the branching factor — number of legal moves for `player`."""
        original_turn = state.turn
        state.turn = player
        try:
            return len(get_valid_moves(state, player))
        finally:
            state.turn = original_turn


# ─── module-private helpers ────────────────────────────────────────────

def _opponent_can_capture(state: GameState, opp: str) -> bool:
    """Check whether `opp` has any capture available in `state`."""
    # Use the engine's capture-detection helpers directly.
    from bao.engine import has_mtaji_capture

    if has_capture_available(state, opp):
        return True
    if has_mtaji_capture(state, opp):
        return True
    # Also check: does any legal move result in a capture?
    original = state.turn
    state.turn = opp
    try:
        moves = get_valid_moves(state, opp)
    finally:
        state.turn = original
    for mv in moves:
        if mv.is_capture:
            return True
    return False


__all__ = ["MoveGenerator"]