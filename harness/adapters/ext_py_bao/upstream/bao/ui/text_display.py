"""
Bao la Kiswahili — Rich text board rendering.

Provides TextDisplay for terminal-friendly board visualization:

    - render_board(state): multi-line string with box-drawing chars,
      seed counts, nyumba markers (■), and kichwa labels.
    - render_move_history(state): formatted move log.
    - render_stats(state): game statistics summary.

Board layout (row indices):
    Row 0: North back/outer
    Row 1: North inner  (kichwa at col 7 right, col 0 left)
    Row 2: South inner  (kichwa at col 0 right, col 7 left)
    Row 3: South back/outer

Uses only stdlib + bao imports.
"""

from __future__ import annotations

from typing import List

from bao.config import (
    ROWS, COLS, SOUTH, NORTH, NAMUA, MTAJI, CCW, CW,
    NORTH_BACK, NORTH_INNER, SOUTH_INNER, SOUTH_BACK,
    SOUTH_NYUMBA_COL, NORTH_NYUMBA_COL,
    PLAYER_INNER_ROW, PLAYER_NYUMBA_COL,
    PLAYER_RIGHT_KICHWA, PLAYER_LEFT_KICHWA,
)
from bao.board import GameState


class TextDisplay:
    """Render the Bao board and game state as rich text."""

    NYUMBA_MARKER = "■"

    # ── Board rendering ──────────────────────────────────────────────

    @staticmethod
    def render_board(state: GameState) -> str:
        """Return a multi-line string showing the full board with box-drawing chars."""
        lines: List[str] = []
        # North header
        lines.append(TextDisplay._player_header(state, NORTH))
        lines.append(TextDisplay._kichwa_label(NORTH, "top"))

        # North back row (row 0) and inner row (row 1)
        lines.append(TextDisplay._render_row(state, NORTH_BACK, NORTH,
                                             "back"))
        lines.append(TextDisplay._render_row(state, NORTH_INNER, NORTH,
                                             "inner"))
        lines.append("    " + "─" * (COLS * 5 + 1))
        # South inner row (row 2) and back row (row 3)
        lines.append(TextDisplay._render_row(state, SOUTH_INNER, SOUTH,
                                             "inner"))
        lines.append(TextDisplay._render_row(state, SOUTH_BACK, SOUTH,
                                             "back"))

        lines.append(TextDisplay._kichwa_label(SOUTH, "bottom"))
        # South header
        lines.append(TextDisplay._player_header(state, SOUTH))
        # Status line
        lines.append(f"  Phase: {state.phase}  |  Turn: {state.turn}  "
                     f"|  Move #: {state.move_count}")
        return "\n".join(lines)

    @staticmethod
    def _player_header(state: GameState, player: str) -> str:
        cap = state.captures[player]
        hand = state.hands[player]
        nyumba = state.nyumba_status[player]
        label = player.capitalize()
        return f"  {label}: hand={hand:2d}  captured={cap:2d}  nyumba={nyumba}"

    @staticmethod
    def _kichwa_label(player: str, position: str) -> str:
        """Return a kichwa label line. position is 'top' (north) or 'bottom' (south)."""
        rk = PLAYER_RIGHT_KICHWA[player]
        lk = PLAYER_LEFT_KICHWA[player]
        # Build label showing R (right kichwa) and L (left kichwa)
        labels = ["    "] + ["     "] * COLS
        labels[rk + 1] = "  R↗ "
        labels[lk + 1] = " L↖  "
        return "".join(labels)

    @staticmethod
    def _render_row(state: GameState, row: int, player: str,
                    row_type: str) -> str:
        """Render a single row of pits."""
        inner_row = PLAYER_INNER_ROW[player]
        nyumba_col = PLAYER_NYUMBA_COL[player]

        cells: List[str] = []
        for col in range(COLS):
            seeds = state.board.get(row, col)
            is_nyumba = (row == inner_row and col == nyumba_col
                         and state.nyumba_status[player] == "functional")
            marker = TextDisplay.NYUMBA_MARKER if is_nyumba else " "
            cells.append(f"{marker}{seeds:2d}{marker}")
        return "    " + "│".join(cells) + "│"

    # ── Move history ──────────────────────────────────────────────────

    @staticmethod
    def render_move_history(state: GameState, last_n: int = 0) -> str:
        """Return a formatted log of moves. last_n=0 means all moves."""
        from bao.ui.notation import BaoNotation
        history = state.move_history
        if last_n > 0:
            history = history[-last_n:]
        start_idx = state.move_count - len(history)

        lines: List[str] = ["  Move History:"]
        if not history:
            lines.append("    (no moves yet)")
            return "\n".join(lines)

        # Replay to get context for notation
        fresh = GameState()
        from bao.engine import execute_move
        replay_idx = 0
        for result in state.move_history:
            if replay_idx >= start_idx:
                nota = BaoNotation.move_to_notation(result.move, fresh)
                cap_str = f" (+{result.seeds_captured} cap)" if result.seeds_captured else ""
                nyumba_str = " [nyumba!]" if result.nyumba_destroyed else ""
                stop_str = " [stop]" if result.ended_in_nyumba else ""
                lines.append(f"    {replay_idx + 1:3d}. {result.player:5s} "
                             f"{nota:8s}{cap_str}{nyumba_str}{stop_str}")
            execute_move(fresh, result.move)
            replay_idx += 1
        return "\n".join(lines)

    # ── Statistics ───────────────────────────────────────────────────

    @staticmethod
    def render_stats(state: GameState) -> str:
        """Return a game statistics summary string."""
        from bao.engine import seed_difference, count_seeds
        lines: List[str] = ["  ═══ Game Statistics ═══"]
        lines.append(f"  Total moves:    {state.move_count}")
        lines.append(f"  Phase:          {state.phase}")
        lines.append(f"  Current turn:   {state.turn}")
        lines.append("")
        lines.append("  Player   Board  Hand  Total  Captured  Nyumba")
        lines.append("  " + "─" * 50)
        for player in (SOUTH, NORTH):
            board_seeds = state.board.player_seeds(player)
            hand = state.hands[player]
            total = count_seeds(state, player)
            cap = state.captures[player]
            nyumba = state.nyumba_status[player]
            lines.append(
                f"  {player:6s}  {board_seeds:5d}  {hand:4d}  {total:5d}  "
                f"{cap:8d}  {nyumba}"
            )
        lines.append("")
        diff = seed_difference(state, SOUTH)
        leader = "South" if diff > 0 else ("North" if diff < 0 else "Even")
        lines.append(f"  Seed difference: {abs(diff)} ({leader} ahead)")
        # Capture stats
        total_caps = state.captures[SOUTH] + state.captures[NORTH]
        lines.append(f"  Total captures:  {total_caps}")
        if state.move_count > 0:
            avg = total_caps / state.move_count
            lines.append(f"  Avg cap/move:    {avg:.2f}")
        return "\n".join(lines)

    # ── Compact board (for logs / quick view) ─────────────────────────

    @staticmethod
    def render_compact(state: GameState) -> str:
        """Return a compact single-block text representation (no box chars)."""
        lines: List[str] = []
        for r in range(ROWS):
            label = ["Nb", "Ni", "Si", "Sb"][r]
            row_str = " ".join(f"{state.board.get(r, c):2d}"
                               for c in range(COLS))
            lines.append(f"{label}: {row_str}")
        lines.append(f"phase={state.phase} turn={state.turn} "
                     f"mv={state.move_count}")
        return "\n".join(lines)


__all__ = ["TextDisplay"]