"""
Bao la Kiswahili — Interactive command-line interface.

Provides BaoCLI for playing Bao interactively in the terminal:

    - play_game(ai=None): run a full interactive game
    - display_board(state): print the board
    - get_user_move(state): prompt user for a move, return Move

Handles both namua and mtaji phases. Supports move notation input
(English 'S2R' or Swahili 'Ku2Kl'). When an AI is provided, the AI
plays automatically for its player; the human plays the other side.

Uses only stdlib + bao imports.
"""

from __future__ import annotations

import sys
from typing import Optional, List

from bao.config import (
    SOUTH, NORTH, NAMUA, MTAJI, CCW, CW,
    PLAYER_INNER_ROW, PLAYER_BACK_ROW,
)
from bao.board import GameState, Move, MoveResult
from bao.engine import (
    get_valid_moves, execute_move, check_game_over, is_terminal,
)
from bao.ai.base import BaoAI
from bao.ui.text_display import TextDisplay
from bao.ui.notation import BaoNotation


class BaoCLI:
    """Interactive command-line interface for Bao la Kiswahili."""

    HELP_TEXT = """
Commands:
  <notation>   Play a move, e.g. S2R (South, col 2, Right/CCW)
                Si2L*  = South, inner, col 2, Left/CW, capture
                Sb3R   = South, back, col 3, Right/CCW
                Swahili: Ku2Kl, Kum2Sh*, Kun3Kl
  list         Show all valid moves with notation
  board        Redisplay the board
  help         Show this help
  quit / exit  Resign and quit
""".strip()

    def __init__(self, human_player: str = SOUTH, swahili: bool = False,
                 display: Optional[TextDisplay] = None):
        self.human_player = human_player
        self.swahili = swahili
        self.display = display or TextDisplay()

    # ── Main game loop ───────────────────────────────────────────────

    def play_game(self, ai: Optional[BaoAI] = None) -> str:
        """Run an interactive game. Returns the winner ('south'/'north')."""
        state = GameState()
        if ai is not None:
            ai.reset()
        print("\n" + "=" * 50)
        print("  Bao la Kiswahili — Interactive Game")
        print("=" * 50)
        if ai:
            print(f"  You play: {self.human_player}  |  AI: {ai.name}")
        else:
            print("  Two-player mode (no AI)")
        print()

        while not is_terminal(state):
            self.display_board(state)

            current = state.turn
            if ai is not None and current != self.human_player:
                # AI turn
                print(f"\n  {ai.name} ({current}) is thinking...")
                move = ai.select_move(state)
                if move is None:
                    print("  No moves available — game over.")
                    break
                nota = BaoNotation.move_to_notation(move, state, self.swahili)
                print(f"  AI plays: {nota}")
                result = execute_move(state, move)
                self._announce_move(result, state)
                continue

            # Human turn
            move = self.get_user_move(state)
            if move is None:
                # User quit
                winner = NORTH if current == SOUTH else SOUTH
                print(f"\n  {current} resigns. {winner} wins!")
                return winner
            result = execute_move(state, move)
            self._announce_move(result, state)

        # Game over
        self.display_board(state)
        winner = check_game_over(state)
        if winner:
            print(f"\n  ★ Game Over ★  {winner.capitalize()} wins!")
        else:
            print("\n  Game ended (no moves).")
        return winner or SOUTH

    # ── Display ──────────────────────────────────────────────────────

    def display_board(self, state: GameState) -> None:
        """Print the current board to stdout."""
        print()
        print(self.display.render_board(state))
        print()

    # ── User input ───────────────────────────────────────────────────

    def get_user_move(self, state: GameState) -> Optional[Move]:
        """Prompt the user for a move. Returns Move or None (quit)."""
        valid_moves = get_valid_moves(state, state.turn)
        if not valid_moves:
            print("  No valid moves available.")
            return None

        while True:
            try:
                raw = input(f"  {state.turn} [{state.phase}] > ").strip()
            except EOFError:
                return None
            if not raw:
                continue
            cmd = raw.lower()
            if cmd in ("quit", "exit", "q"):
                return None
            if cmd == "help" or cmd == "?":
                print(self.HELP_TEXT)
                continue
            if cmd == "board" or cmd == "b":
                self.display_board(state)
                continue
            if cmd == "list" or cmd == "l":
                self._list_moves(state, valid_moves)
                continue

            # Try parsing as notation
            try:
                move = BaoNotation.notation_to_move(raw, state)
            except (ValueError, KeyError, IndexError) as e:
                print(f"  Invalid notation: {e}")
                print("  Type 'help' for commands, 'list' for valid moves.")
                continue

            # Validate against legal moves
            matched = self._match_move(move, valid_moves)
            if matched is None:
                print(f"  Move not legal: {raw}")
                print("  Type 'list' to see valid moves.")
                continue
            return matched

    def _match_move(self, move: Move,
                    valid_moves: List[Move]) -> Optional[Move]:
        """Match a parsed move against the list of valid moves."""
        for vm in valid_moves:
            if (vm.move_type == move.move_type
                    and vm.player == move.player
                    and vm.col == move.col
                    and vm.row == move.row
                    and vm.is_capture == move.is_capture):
                # Direction: captures auto-determine direction, so match any.
                # For non-captures, direction must match.
                if vm.is_capture or vm.direction == move.direction:
                    return vm
        return None

    def _list_moves(self, state: GameState,
                    valid_moves: List[Move]) -> None:
        """Print all valid moves with notation."""
        print("  Valid moves:")
        for i, move in enumerate(valid_moves):
            nota = BaoNotation.move_to_notation(move, state, self.swahili)
            kind = "capture" if move.is_capture else "takata"
            row_info = ""
            if move.move_type == MTAJI:
                row_info = f" (row {move.row})"
            print(f"    {i + 1:2d}. {nota:8s}  [{kind}{row_info}]")

    def _announce_move(self, result: MoveResult, state: GameState) -> None:
        """Print a short announcement after a move executes."""
        move = result.move
        nota = BaoNotation.move_to_notation(move, state, self.swahili)
        parts = [f"  → {move.player}: {nota}"]
        if result.seeds_captured:
            parts.append(f"+{result.seeds_captured} captured")
        if result.nyumba_destroyed:
            parts.append("nyumba destroyed!")
        if result.ended_in_nyumba:
            parts.append("stopped in nyumba")
        if result.phase_after == MTAJI and state.phase == MTAJI:
            parts.append("→ mtaji phase!")
        print(" ".join(parts) + "\n")


__all__ = ["BaoCLI"]