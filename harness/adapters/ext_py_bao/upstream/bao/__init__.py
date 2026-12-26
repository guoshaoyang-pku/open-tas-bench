"""
Bao la Kiswahili — The most complex mancala game in existence.

A Python implementation of Bao la Kiswahili with a comprehensive AI module library
covering every major approach to game AI, plus 30 additional analysis, training,
tournament, and utility modules.

Modules:
    bao.config    — Constants and configuration
    bao.board    — Board representation and game state
    bao.engine    — Core game rules and move execution
    bao.ai.base   — AI base class with Random/Greedy implementations
    bao.ai.*      — 30+ AI strategy modules (see ai/__init__.py for registry)
"""

from bao.config import (
    SOUTH, NORTH, NAMUA, MTAJI, CCW, CW,
    ROWS, COLS, TOTAL_PITS,
    OPPONENT,
)

from bao.board import GameState, BaoBoard, Move, MoveResult, PitPos
from bao.engine import (
    get_valid_moves, execute_move, check_game_over, is_terminal,
    winner, build_sow_path, build_kichwa_path,
    is_marker, has_capture_available, has_mtaji_capture,
    seed_difference, count_seeds, get_board_display,
)
from bao.ai.base import BaoAI, RandomAI, GreedyAI

__version__ = "1.0.0"
__all__ = [
    "GameState", "BaoBoard", "Move", "MoveResult", "PitPos",
    "BaoAI", "RandomAI", "GreedyAI",
    "get_valid_moves", "execute_move", "check_game_over",
    "is_terminal", "winner", "build_sow_path", "build_kichwa_path",
    "is_marker", "has_capture_available", "has_mtaji_capture",
    "seed_difference", "count_seeds", "get_board_display",
    "SOUTH", "NORTH", "NAMUA", "MTAJI", "CCW", "CW",
]