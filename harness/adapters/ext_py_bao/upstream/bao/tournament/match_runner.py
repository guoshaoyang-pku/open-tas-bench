"""
Bao la Kiswahili — Match runner.

Runs head-to-head matches between two AIs over a configurable number of games,
collecting win/draw statistics, average game length, and total captures.

Public API:
    MatchResult  — dataclass summarising a completed match
    MatchRunner  — runs play_match() between two BaoAI instances
"""

from __future__ import annotations

import logging
import random
from dataclasses import dataclass, field
from typing import Optional

from bao.board import GameState
from bao.engine import (
    get_valid_moves,
    execute_move,
    check_game_over,
)
from bao.config import SOUTH, NORTH
from bao.ai.base import BaoAI


# ─── Result container ───────────────────────────────────────────────────────


@dataclass
class MatchResult:
    """Summary statistics for a completed head-to-head match.

    ``wins`` is keyed by the *name* of each AI so callers can identify sides
    even when the same strategy class is used twice with different names.
    """

    ai1_name: str
    ai2_name: str
    num_games: int
    wins: dict = field(default_factory=dict)          # {name: count}
    draws: int = 0
    avg_game_length: float = 0.0
    total_captures: dict = field(default_factory=dict)  # {name: count}
    game_lengths: list = field(default_factory=list)   # per-game move counts

    def __post_init__(self):
        self.wins.setdefault(self.ai1_name, 0)
        self.wins.setdefault(self.ai2_name, 0)
        self.total_captures.setdefault(self.ai1_name, 0)
        self.total_captures.setdefault(self.ai2_name, 0)

    def __repr__(self) -> str:
        return (
            f"MatchResult({self.ai1_name} vs {self.ai2_name}, "
            f"games={self.num_games}, wins={self.wins}, draws={self.draws}, "
            f"avg_len={self.avg_game_length:.1f}, "
            f"captures={self.total_captures})"
        )


# ─── Match runner ───────────────────────────────────────────────────────────


class MatchRunner:
    """Run head-to-head matches between two BaoAI instances.

    Parameters
        max_moves   — hard cap on moves per game before calling it a draw
        logger       — optional logging.Logger; if None a default logger is used
    """

    DEFAULT_MAX_MOVES = 500

    def __init__(
        self,
        max_moves: int = DEFAULT_MAX_MOVES,
        logger: Optional[logging.Logger] = None,
    ):
        self.max_moves = max_moves
        self.logger = logger or self._default_logger()

    # -- public API ---------------------------------------------------------

    def play_match(
        self,
        ai1: BaoAI,
        ai2: BaoAI,
        num_games: int = 10,
        swap_sides: bool = True,
        max_moves: Optional[int] = None,
    ) -> MatchResult:
        """Play ``num_games`` games between *ai1* and *ai2*.

        Side assignment alternates each game when ``swap_sides`` is True so
        neither AI is favoured by always playing South (which moves first).
        Returns a :class:`MatchResult` with aggregated statistics.
        """
        cap = max_moves if max_moves is not None else self.max_moves
        result = MatchResult(
            ai1_name=ai1.name,
            ai2_name=ai2.name,
            num_games=num_games,
        )

        self.logger.info(
            "Starting match: %s vs %s (%d games, max_moves=%d)",
            ai1.name, ai2.name, num_games, cap,
        )

        for game_idx in range(num_games):
            # Side assignment: ai1 is South on even games, North on odd (if swapping)
            if swap_sides and (game_idx % 2 == 1):
                south_ai, north_ai = ai2, ai1
            else:
                south_ai, north_ai = ai1, ai2

            winner_name, moves, captures = self._play_single_game(
                south_ai, north_ai, cap, game_idx,
            )

            result.game_lengths.append(moves)
            # Map winner back to ai1/ai2 name
            if winner_name is None:
                result.draws += 1
                self.logger.info("Game %d: draw (%d moves)", game_idx + 1, moves)
            else:
                result.wins[winner_name] += 1
                self.logger.info(
                    "Game %d: %s wins (%d moves)", game_idx + 1, winner_name, moves,
                )

            # Accumulate captures by AI name
            result.total_captures[ai1.name] += captures.get(ai1.name, 0)
            result.total_captures[ai2.name] += captures.get(ai2.name, 0)

        result.avg_game_length = (
            sum(result.game_lengths) / len(result.game_lengths)
            if result.game_lengths else 0.0
        )

        self.logger.info(
            "Match complete: %s",
            result,
        )
        return result

    # -- internals ----------------------------------------------------------

    def _play_single_game(
        self,
        south_ai: BaoAI,
        north_ai: BaoAI,
        max_moves: int,
        game_idx: int,
    ) -> tuple:
        """Play one game. Returns (winner_name, move_count, {name: captures})."""
        state = GameState()
        south_ai.reset()
        north_ai.reset()
        captures = {south_ai.name: 0, north_ai.name: 0}
        move_count = 0

        while move_count < max_moves:
            player = state.turn
            ai = south_ai if player == SOUTH else north_ai

            move = ai.select_move(state)
            if move is None:
                # No move available — opponent wins
                winner = SOUTH if player == NORTH else NORTH
                winner_name = south_ai.name if winner == SOUTH else north_ai.name
                return winner_name, move_count, captures

            before_caps = state.captures[player]
            execute_move(state, move)
            gained = state.captures[player] - before_caps
            if gained > 0:
                captures[ai.name] += gained

            move_count += 1

            over = check_game_over(state)
            if over is not None:
                winner_name = south_ai.name if over == SOUTH else north_ai.name
                return winner_name, move_count, captures

        # Hit move cap — draw
        self.logger.info(
            "Game %d: move cap reached (%d) — draw", game_idx + 1, max_moves,
        )
        return None, move_count, captures

    @staticmethod
    def _default_logger() -> logging.Logger:
        logger = logging.getLogger("bao.tournament.match_runner")
        if not logger.handlers:
            handler = logging.NullHandler()
            logger.addHandler(handler)
        logger.setLevel(logging.WARNING)
        return logger


__all__ = ["MatchResult", "MatchRunner"]