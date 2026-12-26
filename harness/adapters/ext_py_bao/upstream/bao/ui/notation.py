"""
Bao la Kiswahili — Move notation system.

Provides BaoNotation for encoding and decoding Bao moves:

Notation format (English):
    <Player><[row]><col><dir>[*]
    Player:  S (South) or N (North)
    Row:     i (inner) or b (back) — mtaji only; omitted for namua
    Col:     0-7
    Dir:     L (Left/CW) or R (Right/CCW) — omitted for namua captures
    *:       capture marker

Examples:
    S2R    — South namua, col 2, Right/CCW, non-capture
    S2*    — South namua, col 2, capture (direction auto-determined)
    Si2L*  — South mtaji, inner row, col 2, Left/CW, capture
    Sb3R   — South mtaji, back row, col 3, Right/CCW, non-capture

Swahili notation:
    Player:  Ku (Kusini/South) or Ka (Kaskazini/North)
    Row:     m (mbele/inner) or n (nyuma/back)
    Dir:     Sh (Kushoto/Left/CW) or Kl (Kulia/Right/CCW)
    *:       capture marker (same symbol)

Uses only stdlib + bao imports.
"""

from __future__ import annotations

import re
from typing import List, Optional, Tuple

from bao.config import (
    SOUTH, NORTH, NAMUA, MTAJI, CCW, CW,
    PLAYER_INNER_ROW, PLAYER_BACK_ROW,
)
from bao.board import GameState, Move


class BaoNotation:
    """Encode and decode Bao moves in English or Swahili notation."""

    # English mappings
    _EN_PLAYER = {SOUTH: "S", NORTH: "N"}
    _EN_PLAYER_REV = {"S": SOUTH, "N": NORTH}
    _EN_DIR = {CCW: "R", CW: "L"}        # R = Right kichwa (CCW), L = Left (CW)
    _EN_DIR_REV = {"R": CCW, "L": CW}
    _EN_ROW = "ib"                        # i = inner, b = back
    _EN_ROW_REV = {"i": 0, "b": 0}       # filled at runtime per-player

    # Swahili mappings
    _SW_PLAYER = {SOUTH: "Ku", NORTH: "Ka"}
    _SW_PLAYER_REV = {"Ku": SOUTH, "Ka": NORTH, "ku": SOUTH, "ka": NORTH}
    _SW_DIR = {CCW: "Kl", CW: "Sh"}      # Kl = Kulia (right/CCW), Sh = Kushoto (left/CW)
    _SW_DIR_REV = {"Kl": CCW, "kl": CCW, "Sh": CW, "sh": CW,
                   "KL": CCW, "SH": CW}
    _SW_ROW = "mn"                        # m = mbele (inner), n = nyuma (back)
    _SW_ROW_REV = {"m": 0, "n": 0}

    # ── Public API ───────────────────────────────────────────────────

    @staticmethod
    def move_to_notation(move: Move, state: GameState,
                         swahili: bool = False) -> str:
        """Convert a Move to notation string. Uses `state` to determine row."""
        if swahili:
            return BaoNotation._encode_sw(move, state)
        return BaoNotation._encode_en(move, state)

    @staticmethod
    def notation_to_move(notation: str, state: GameState) -> Move:
        """Parse a notation string into a Move for the current state's turn."""
        notation = notation.strip()
        swahili = notation[0:1] in ("K", "k") and len(notation) > 1 \
            and notation[1:2] in ("u", "U", "a", "A")
        if swahili:
            return BaoNotation._decode_sw(notation, state)
        return BaoNotation._decode_en(notation, state)

    @staticmethod
    def parse_game(text: str, swahili: bool = False) -> List[Move]:
        """Parse a multi-line game record into a list of Moves.

        Each non-empty line is one move. Lines starting with # or [ are skipped.
        Move numbers (e.g. '1. S2R') are stripped automatically.
        """
        moves: List[Move] = []
        state = GameState()
        for raw_line in text.strip().splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or line.startswith("["):
                continue
            # Strip move number prefix: "1. " or "1... "
            line = re.sub(r"^\d+\.+\s*", "", line)
            if not line:
                continue
            try:
                move = BaoNotation.notation_to_move(line, state, )
                moves.append(move)
                from bao.engine import execute_move
                execute_move(state, move)
            except (ValueError, KeyError, IndexError):
                continue
        return moves

    @staticmethod
    def format_game(state: GameState, swahili: bool = False) -> str:
        """Render the full move history of `state` as notation, one per line."""
        lines: List[str] = []
        # Replay from a fresh state to get correct context per move
        fresh = GameState()
        for i, result in enumerate(state.move_history):
            move = result.move
            nota = BaoNotation.move_to_notation(move, fresh, swahili=swahili)
            lines.append(f"{i + 1}. {nota}")
            from bao.engine import execute_move
            execute_move(fresh, move)
        return "\n".join(lines)

    # ── English encoder ──────────────────────────────────────────────

    @staticmethod
    def _encode_en(move: Move, state: GameState) -> str:
        parts: List[str] = []
        parts.append(BaoNotation._EN_PLAYER[move.player])

        if move.move_type == MTAJI:
            inner_row = PLAYER_INNER_ROW[move.player]
            row_char = "i" if move.row == inner_row else "b"
            parts.append(row_char)

        parts.append(str(move.col))

        # Direction (omitted for namua captures — auto-determined)
        if move.direction and not (move.move_type == NAMUA and move.is_capture):
            parts.append(BaoNotation._EN_DIR.get(move.direction, ""))

        if move.is_capture:
            parts.append("*")
        return "".join(parts)

    @staticmethod
    def _decode_en(notation: str, state: GameState) -> Move:
        """Parse English notation like 'S2R', 'Si2L*', 'Sb3R'."""
        notation = notation.strip()
        if not notation:
            raise ValueError("Empty notation")

        player = state.turn
        expected = BaoNotation._EN_PLAYER[player]
        actual = notation[0]
        if actual not in BaoNotation._EN_PLAYER_REV:
            raise ValueError(f"Unknown player letter: {actual}")
        parsed_player = BaoNotation._EN_PLAYER_REV[actual]
        rest = notation[1:]

        is_capture = rest.endswith("*")
        if is_capture:
            rest = rest[:-1]

        # Check for row prefix (mtaji)
        if rest and rest[0] in ("i", "b"):
            row_prefix = rest[0]
            rest = rest[1:]
            move_type = MTAJI
            inner_row = PLAYER_INNER_ROW[parsed_player]
            back_row = PLAYER_BACK_ROW[parsed_player]
            row = inner_row if row_prefix == "i" else back_row
        else:
            move_type = NAMUA
            row = -1

        # Remaining: col + optional direction
        if not rest:
            raise ValueError(f"Missing column in notation: {notation}")

        # Direction is last char if it's L or R
        direction = ""
        if rest[-1] in ("L", "R"):
            direction = BaoNotation._EN_DIR_REV[rest[-1]]
            rest = rest[:-1]

        if not rest:
            raise ValueError(f"Missing column in notation: {notation}")
        col = int(rest)
        if col < 0 or col > 7:
            raise ValueError(f"Column out of range: {col}")

        return Move(
            move_type=move_type,
            player=parsed_player,
            col=col,
            row=row,
            direction=direction,
            is_capture=is_capture,
        )

    # ── Swahili encoder ──────────────────────────────────────────────

    @staticmethod
    def _encode_sw(move: Move, state: GameState) -> str:
        parts: List[str] = []
        parts.append(BaoNotation._SW_PLAYER[move.player])

        if move.move_type == MTAJI:
            inner_row = PLAYER_INNER_ROW[move.player]
            idx = 0 if move.row == inner_row else 1
            row_char = BaoNotation._SW_ROW[idx]
            parts.append(row_char)

        parts.append(str(move.col))

        if move.direction and not (move.move_type == NAMUA and move.is_capture):
            parts.append(BaoNotation._SW_DIR.get(move.direction, ""))

        if move.is_capture:
            parts.append("*")
        return "".join(parts)

    @staticmethod
    def _decode_sw(notation: str, state: GameState) -> Move:
        """Parse Swahili notation like 'Ku2Kl', 'Kum2Sh*', 'Kun3Kl'."""
        notation = notation.strip()
        if not notation:
            raise ValueError("Empty notation")

        # Player prefix: Ku or Ka (case-insensitive)
        prefix = notation[:2]
        lower_prefix = prefix.lower()
        if lower_prefix == "ku":
            parsed_player = SOUTH
        elif lower_prefix == "ka":
            parsed_player = NORTH
        else:
            raise ValueError(f"Unknown Swahili player prefix: {prefix}")
        rest = notation[2:]

        is_capture = rest.endswith("*")
        if is_capture:
            rest = rest[:-1]

        # Check for row prefix (mtaji): m (mbele/inner) or n (nyuma/back)
        if rest and rest[0] in ("m", "n", "M", "N"):
            row_prefix = rest[0].lower()
            rest = rest[1:]
            move_type = MTAJI
            inner_row = PLAYER_INNER_ROW[parsed_player]
            back_row = PLAYER_BACK_ROW[parsed_player]
            row = inner_row if row_prefix == "m" else back_row
        else:
            move_type = NAMUA
            row = -1

        # Direction: last 2 chars if Sh or Kl
        direction = ""
        if len(rest) >= 2 and rest[-2:].lower() in ("sh", "kl"):
            direction = BaoNotation._SW_DIR_REV.get(rest[-2:], "")
            rest = rest[:-2]

        if not rest:
            raise ValueError(f"Missing column in notation: {notation}")
        col = int(rest)
        if col < 0 or col > 7:
            raise ValueError(f"Column out of range: {col}")

        return Move(
            move_type=move_type,
            player=parsed_player,
            col=col,
            row=row,
            direction=direction,
            is_capture=is_capture,
        )


__all__ = ["BaoNotation"]