"""
Bao la Kiswahili — Board representation and state.

The board is a 4×8 grid of pits (shimo). Each player owns two adjacent rows:
    South: rows 2 (inner) and 3 (back/outer)
    North: rows 0 (back/outer) and 1 (inner)

Seeds (kete) are the game pieces. Total 64 seeds on the board.

The GameState tracks:
    - board[4][8]: seed counts per pit
    - hands[player]: seeds in hand (nemo) during namua phase
    - phase: 'namua' or 'mtaji'
    - turn: current player
    - nyumba_status[player]: 'functional' | 'taxed' | 'destroyed'
    - nyumba_row/col: position of each player's nyumba
    - captures[player]: total seeds captured by player (for scoring)
    - move_history: list of executed moves for replay/analysis
    - takasia_pits[player]: set of pits under takasia restriction

Sowing direction for each player (around own two rows):

    South sowing CCW (right kichwa start, col 0 → 1 → 2 → ... → 7 → back row):
        Inner: 0 → 1 → 2 → 3 → 4 → 5 → 6 → 7
        Back:  7 → 6 → 5 → 4 → 3 → 2 → 1 → 0
        (wraps: back 0 → inner 0)

    South sowing CW (left kichwa start, col 7 → 6 → 5 → ... → 0 → back row):
        Inner: 7 → 6 → 5 → 4 → 3 → 2 → 1 → 0
        Back:  0 → 1 → 2 → 3 → 4 → 5 → 6 → 7
        (wraps: back 7 → inner 7)

    North sowing CCW (right kichwa start, col 7 → 6 → 5 → ... → 0 → back row):
        Inner: 7 → 6 → 5 → 4 → 3 → 2 → 1 → 0
        Back:  0 → 1 → 2 → 3 → 4 → 5 → 6 → 7
        (wraps: back 7 → inner 7)

    North sowing CW (left kichwa start, col 0 → 1 → 2 → ... → 7 → back row):
        Inner: 0 → 1 → 2 → 3 → 4 → 5 → 6 → 7
        Back:  7 → 6 → 5 → 4 → 3 → 2 → 1 → 0
        (wraps: back 0 → inner 0)

    Note: CCW for South == CW for North in terms of physical direction,
    but each player sows around their OWN two rows only.
"""

from __future__ import annotations

import copy
from dataclasses import dataclass, field
from typing import Dict, List, Set, Tuple, Optional

from bao.config import (
    ROWS, COLS, SOUTH, NORTH, NAMUA, MTAJI,
    SOUTH_INNER, SOUTH_BACK, NORTH_INNER, NORTH_BACK,
    SOUTH_NYUMBA_COL, NORTH_NYUMBA_COL,
    PLAYER_INNER_ROW, PLAYER_BACK_ROW,
    PLAYER_NYUMBA_COL, OPPONENT,
    CCW, CW,
)


@dataclass
class PitPos:
    """A pit position on the board."""
    row: int
    col: int

    def __eq__(self, other):
        if not isinstance(other, PitPos):
            return NotImplemented
        return self.row == other.row and self.col == other.col

    def __hash__(self):
        return hash((self.row, self.col))

    def __repr__(self):
        return f"PitPos({self.row},{self.col})"


class BaoBoard:
    """
    The 4×8 Bao board with seed counts.

    board[row][col] = number of seeds in that pit.
    Row 0 = North back, Row 1 = North inner,
    Row 2 = South inner, Row 3 = South back.
    """

    def __init__(self):
        self.grid: List[List[int]] = [[0] * COLS for _ in range(ROWS)]

    def get(self, row: int, col: int) -> int:
        return self.grid[row][col]

    def set(self, row: int, col: int, value: int) -> None:
        self.grid[row][col] = value

    def add(self, row: int, col: int, amount: int = 1) -> None:
        self.grid[row][col] += amount

    def take_all(self, row: int, col: int) -> int:
        """Remove and return all seeds from a pit."""
        seeds = self.grid[row][col]
        self.grid[row][col] = 0
        return seeds

    def is_empty(self, row: int, col: int) -> bool:
        return self.grid[row][col] == 0

    def clone(self) -> "BaoBoard":
        new = BaoBoard()
        new.grid = [row[:] for row in self.grid]
        return new

    def total_seeds(self) -> int:
        return sum(sum(row) for row in self.grid)

    def player_seeds(self, player: str) -> int:
        """Total seeds on player's side (both rows)."""
        inner = sum(self.grid[PLAYER_INNER_ROW[player]])
        back = sum(self.grid[PLAYER_BACK_ROW[player]])
        return inner + back

    def inner_row_seeds(self, player: str) -> int:
        return sum(self.grid[PLAYER_INNER_ROW[player]])

    def back_row_seeds(self, player: str) -> int:
        return sum(self.grid[PLAYER_BACK_ROW[player]])

    def __eq__(self, other):
        if not isinstance(other, BaoBoard):
            return NotImplemented
        return self.grid == other.grid

    def __repr__(self):
        lines = []
        for r in range(ROWS):
            lines.append(f"  Row {r}: {self.grid[r]}")
        return "BaoBoard(\n" + "\n".join(lines) + "\n)"


class GameState:
    """
    Full game state for Bao la Kiswahili.

    Attributes:
        board: BaoBoard with seed counts
        hands: {SOUTH: int, NORTH: int} — seeds in hand (nemo)
        phase: 'namua' or 'mtaji'
        turn: current player ('south' or 'north')
        nyumba_status: {player: 'functional' | 'destroyed'}
        captures: {player: int} — total seeds captured (for scoring/analytics)
        move_count: total moves made
        move_history: list of MoveResult for replay
        takasia_pits: {player: set of (row, col)} — restricted pits
    """

    def __init__(self):
        self.board = BaoBoard()
        self.hands: Dict[str, int] = {SOUTH: 22, NORTH: 22}
        self.phase: str = NAMUA
        self.turn: str = SOUTH
        self.nyumba_status: Dict[str, str] = {
            SOUTH: "functional",
            NORTH: "functional",
        }
        self.captures: Dict[str, int] = {SOUTH: 0, NORTH: 0}
        self.move_count: int = 0
        self.move_history: List["MoveResult"] = []
        self.takasia_pits: Dict[str, Set[Tuple[int, int]]] = {
            SOUTH: set(),
            NORTH: set(),
        }
        self._setup_initial_board()

    def _setup_initial_board(self) -> None:
        """Place initial seeds: 6 in nyumba, 2 in each of 2 pits right of nyumba."""
        # South nyumba at row 2, col 3
        self.board.set(SOUTH_INNER, SOUTH_NYUMBA_COL, 6)
        # South: 2 seeds in cols 1 and 2 (right of nyumba = lower cols)
        self.board.set(SOUTH_INNER, 2, 2)
        self.board.set(SOUTH_INNER, 1, 2)

        # North nyumba at row 1, col 4
        self.board.set(NORTH_INNER, NORTH_NYUMBA_COL, 6)
        # North: 2 seeds in cols 5 and 6 (right of nyumba = higher cols)
        self.board.set(NORTH_INNER, 5, 2)
        self.board.set(NORTH_INNER, 6, 2)

    def clone(self) -> "GameState":
        """Deep copy of game state. Used by AI for search."""
        new = GameState.__new__(GameState)
        new.board = self.board.clone()
        new.hands = dict(self.hands)
        new.phase = self.phase
        new.turn = self.turn
        new.nyumba_status = dict(self.nyumba_status)
        new.captures = dict(self.captures)
        new.move_count = self.move_count
        new.move_history = list(self.move_history)  # shallow ok for search
        new.takasia_pits = {
            SOUTH: set(self.takasia_pits[SOUTH]),
            NORTH: set(self.takasia_pits[NORTH]),
        }
        return new

    def is_nyumba(self, player: str, row: int, col: int) -> bool:
        """Check if (row, col) is the player's nyumba pit."""
        return (
            row == PLAYER_INNER_ROW[player]
            and col == PLAYER_NYUMBA_COL[player]
        )

    def is_functional_nyumba(self, player: str, row: int, col: int) -> bool:
        """Check if (row, col) is a functional nyumba (status + min seeds)."""
        if self.nyumba_status[player] != "functional":
            return False
        if not self.is_nyumba(player, row, col):
            return False
        return self.board.get(row, col) >= 6  # must have >= 6 seeds

    def destroy_nyumba(self, player: str) -> None:
        """Permanently destroy nyumba status (safari or capture)."""
        self.nyumba_status[player] = "destroyed"

    def is_takasia(self, player: str, row: int, col: int) -> bool:
        """Check if a pit is under takasia restriction for player."""
        return (row, col) in self.takasia_pits[player]

    def add_takasia(self, player: str, row: int, col: int) -> None:
        self.takasia_pits[player].add((row, col))

    def clear_takasia(self, player: str, row: int, col: int) -> None:
        self.takasia_pits[player].discard((row, col))

    def clear_all_takasia(self, player: str) -> None:
        self.takasia_pits[player].clear()

    def switch_turn(self) -> None:
        self.turn = OPPONENT[self.turn]

    def total_seeds_on_board(self) -> int:
        return self.board.total_seeds()

    def seeds_in_hand(self, player: str) -> int:
        return self.hands[player]

    def has_seeds_in_hand(self, player: str) -> bool:
        return self.hands[player] > 0

    def __repr__(self):
        return (
            f"GameState(turn={self.turn}, phase={self.phase}, "
            f"hands={self.hands}, captures={self.captures}, "
            f"nyumba={self.nyumba_status})"
        )


@dataclass
class Move:
    """
    A Bao move representation.

    Move types:
        - NAMUA_PLACE: place seed from hand into inner row pit
            data = {col: int}  (inner row column to place into)
        - MTAJI_SOW: pick up seeds from a pit and sow
            data = {row: int, col: int, direction: 'cw' | 'ccw'}
            If it captures, the engine handles kichwa rules.
        - NAMUA_PLACE_SOW: place seed + sow (namua non-capture)
            data = {col: int, direction: 'cw' | 'ccw'}
    """
    move_type: str  # 'namua' or 'mtaji'
    player: str
    col: int = -1
    row: int = -1
    direction: str = ""  # 'cw' or 'ccw' for sowing direction choice
    is_capture: bool = False  # whether this is a capture move
    safari_choice: bool = True  # if landing in nyumba, continue (True) or stop (False)

    def __repr__(self):
        return (
            f"Move(type={self.move_type}, player={self.player}, "
            f"row={self.row}, col={self.col}, dir={self.direction}, "
            f"capture={self.is_capture}, safari={self.safari_choice})"
        )


@dataclass
class MoveResult:
    """Result of executing a move — for replay and analysis."""
    move: Move
    player: str
    seeds_captured: int
    laps: int  # number of sowing laps
    ended_in_nyumba: bool
    nyumba_destroyed: bool
    phase_after: str
    board_before: BaoBoard
    board_after: BaoBoard
    description: str = ""

    def __repr__(self):
        return (
            f"MoveResult(player={self.player}, captured={self.seeds_captured}, "
            f"laps={self.laps}, nyumba_destroyed={self.nyumba_destroyed})"
        )


def board_to_tuple(board: BaoBoard) -> Tuple:
    """Convert board to hashable tuple for transposition tables."""
    return tuple(tuple(row) for row in board.grid)


def state_key(state: GameState) -> Tuple:
    """Hashable key for transposition tables (ignores move history)."""
    return (
        board_to_tuple(state.board),
        state.hands[SOUTH],
        state.hands[NORTH],
        state.phase,
        state.turn,
        state.nyumba_status[SOUTH],
        state.nyumba_status[NORTH],
    )