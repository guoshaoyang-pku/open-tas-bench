"""
Bao la Kiswahili — Game replay utilities.

Provides the GameReplay class for stepping through recorded game history:

    - Takes a list of MoveResult from GameState.move_history
    - Step forward / backward through moves
    - Jump to any move index
    - Export PGN-like notation
    - replay_from_start(state): create a fresh GameState and replay all moves
    - get_move_at_index(index): reconstruct the GameState at a given move

Uses only stdlib + bao imports.
"""

from __future__ import annotations

from typing import List, Optional

from bao.board import GameState, MoveResult
from bao.engine import execute_move
from bao.config import SOUTH, NORTH, NAMUA, MTAJI, CCW, CW


class GameReplay:
    """Step through and export the move history of a Bao game."""

    def __init__(self, history: List[MoveResult]):
        """Initialize with a list of MoveResult (e.g. state.move_history)."""
        self.history: List[MoveResult] = list(history)
        self.current_index: int = -1  # -1 = before any move

    # ── Navigation ──────────────────────────────────────────────────────

    def step_forward(self) -> Optional[MoveResult]:
        """Advance to the next move. Returns the MoveResult or None at end."""
        if self.current_index + 1 >= len(self.history):
            return None
        self.current_index += 1
        return self.history[self.current_index]

    def step_backward(self) -> Optional[MoveResult]:
        """Go back one move. Returns the MoveResult or None at start."""
        if self.current_index <= 0:
            self.current_index = -1
            return None
        self.current_index -= 1
        return self.history[self.current_index]

    def jump_to(self, index: int) -> Optional[MoveResult]:
        """Jump to move at `index` (0-based). Returns None if out of range."""
        if index < 0 or index >= len(self.history):
            return None
        self.current_index = index
        return self.history[index]

    def current_move(self) -> Optional[MoveResult]:
        """Return the MoveResult at the current replay position, or None."""
        if self.current_index < 0 or self.current_index >= len(self.history):
            return None
        return self.history[self.current_index]

    @property
    def total_moves(self) -> int:
        """Total number of recorded moves."""
        return len(self.history)

    # ── Board reconstruction ────────────────────────────────────────────

    def get_move_at_index(self, index: int) -> Optional[GameState]:
        """Reconstruct and return the GameState after move `index`.

        Replays from a fresh GameState up to and including the given move.
        Returns None if index is out of range.
        """
        if index < 0 or index >= len(self.history):
            return None
        state = GameState()
        for i in range(index + 1):
            move = self.history[i].move
            execute_move(state, move)
        return state

    @classmethod
    def replay_from_start(cls, state: GameState) -> "GameReplay":
        """Create a fresh GameState, replay all moves, return a GameReplay.

        Re-executes every move recorded in `state.move_history` against a
        new GameState so the original state is left untouched.
        """
        fresh = GameState()
        replay = cls([])
        for result in state.move_history:
            execute_move(fresh, result.move)
            replay.history = list(fresh.move_history)
        replay.current_index = len(replay.history) - 1
        return replay

    # ── Export ──────────────────────────────────────────────────────────

    def export_notation(self) -> str:
        """Export the game as PGN-like notation, one move per line.

        Format:  <n>. <player> <type>-<col>[<row>] <flag>(<captured>)
        """
        lines: List[str] = []
        for i, result in enumerate(self.history):
            move = result.move
            player = move.player[0].upper()  # 'S' or 'N'
            loc = f"r{move.row}c{move.col}" if move.move_type == MTAJI \
                else f"c{move.col}"
            flags = []
            if move.is_capture:
                flags.append("x")
            if move.direction:
                flags.append(move.direction)
            if result.nyumba_destroyed:
                flags.append("nyumba!")
            if result.ended_in_nyumba:
                flags.append("stop")
            flag_str = "".join(flags)
            lines.append(
                f"{i + 1}. {player} {move.move_type}-{loc} "
                f"{flag_str}({result.seeds_captured})"
            )
        return "\n".join(lines)


__all__ = ["GameReplay"]