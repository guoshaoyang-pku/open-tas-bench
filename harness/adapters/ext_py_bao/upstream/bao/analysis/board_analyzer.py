"""
Bao la Kiswahili — Board analysis utilities.

Provides the BoardAnalyzer class with static methods for analyzing board
positions without modifying game state:

    - count_threats(state, player): opponent pits facing capture threats
    - evaluate_mobility(state, player): move count and average branching
    - find_markers(state, player): marker pit positions
    - pit_density(state, player): seed distribution statistics
    - zone_control(state, player): kichwa / kimbi / central zone scores

All methods are pure (read-only). Uses only stdlib + bao imports.
"""

from __future__ import annotations

from typing import Dict, List, Tuple

from bao.config import (
    COLS, SOUTH, NORTH, NAMUA, MTAJI, OPPONENT,
    PLAYER_INNER_ROW, PLAYER_BACK_ROW, PLAYER_KIMBI,
    PLAYER_RIGHT_KIMBI, PLAYER_LEFT_KIMBI,
    SOUTH_CENTRAL, NORTH_CENTRAL,
)
from bao.board import GameState
from bao.engine import is_marker, has_mtaji_capture, get_valid_moves


class BoardAnalyzer:
    """Static utility methods for analyzing Bao board positions."""

    @staticmethod
    def count_threats(state: GameState, player: str) -> int:
        """Count how many opponent inner-row pits face capture threats.

        A threat exists when the player can capture seeds from an opponent
        pit. In namua this is a marker (player's inner-row pit non-empty
        facing a non-empty opponent pit). In mtaji, sowing captures add
        further threats when a mtaji capture is available.
        """
        opp = OPPONENT[player]
        inner_row = PLAYER_INNER_ROW[player]
        opp_row = PLAYER_INNER_ROW[opp]
        count = 0
        for col in range(COLS):
            if (state.board.get(opp_row, col) > 0
                    and state.board.get(inner_row, col) > 0):
                count += 1
        if state.phase == MTAJI and has_mtaji_capture(state, player):
            count += 1
        return count

    @staticmethod
    def evaluate_mobility(state: GameState, player: str) -> Dict[str, float]:
        """Return move count and average branching for the player.

        Returns dict with:
            'move_count': number of valid moves available
            'avg_branching': average move options per active source pit
        """
        moves = get_valid_moves(state, player)
        move_count = len(moves)
        inner_row = PLAYER_INNER_ROW[player]
        back_row = PLAYER_BACK_ROW[player]
        if state.phase == NAMUA and state.hands.get(player, 0) > 0:
            source_count = sum(
                1 for c in range(COLS)
                if state.board.get(inner_row, c) > 0
            )
        else:
            source_count = sum(
                1 for r in (inner_row, back_row) for c in range(COLS)
                if state.board.get(r, c) >= 2
            )
        avg_branching = move_count / source_count if source_count else 0.0
        return {"move_count": move_count, "avg_branching": round(avg_branching, 2)}

    @staticmethod
    def find_markers(state: GameState, player: str) -> List[Tuple[int, int]]:
        """Return list of (row, col) marker pit positions for the player.

        A marker is a player inner-row pit that faces a non-empty opponent
        inner-row pit in the same column.
        """
        inner_row = PLAYER_INNER_ROW[player]
        markers = []
        for col in range(COLS):
            if is_marker(state, player, inner_row, col):
                markers.append((inner_row, col))
        return markers

    @staticmethod
    def pit_density(state: GameState, player: str) -> Dict[str, object]:
        """Return seed distribution stats over the player's 16 pits.

        Returns dict with 'mean', 'variance', and 'max_pit' (the (row, col)
        of the pit with the most seeds, or None if all empty).
        """
        inner_row = PLAYER_INNER_ROW[player]
        back_row = PLAYER_BACK_ROW[player]
        seeds: List[int] = []
        positions: List[Tuple[int, int]] = []
        for row in (inner_row, back_row):
            for col in range(COLS):
                seeds.append(state.board.get(row, col))
                positions.append((row, col))
        if not seeds:
            return {"mean": 0.0, "variance": 0.0, "max_pit": None}
        avg = sum(seeds) / len(seeds)
        var = sum((s - avg) ** 2 for s in seeds) / len(seeds)
        max_idx = seeds.index(max(seeds))
        return {
            "mean": round(avg, 2),
            "variance": round(var, 2),
            "max_pit": positions[max_idx],
        }

    @staticmethod
    def zone_control(state: GameState, player: str) -> Dict[str, float]:
        """Score zone control for kichwa, kimbi, and central regions (0-100).

        Each score reflects seed presence in the player's inner row for
        that zone's columns, normalized against a 6-seeds-per-pit ceiling.
        """
        inner_row = PLAYER_INNER_ROW[player]
        right_kimbi = PLAYER_RIGHT_KIMBI[player]
        left_kimbi = PLAYER_LEFT_KIMBI[player]
        kimbi = PLAYER_KIMBI[player]
        central = SOUTH_CENTRAL if player == SOUTH else NORTH_CENTRAL

        def zone_score(cols) -> float:
            if not cols:
                return 0.0
            total = sum(state.board.get(inner_row, c) for c in cols)
            return min(100.0, (total / (len(cols) * 6)) * 100.0)

        kichwa_cols = {min(right_kimbi), min(left_kimbi)}
        return {
            "kichwa": round(zone_score(kichwa_cols), 1),
            "kimbi": round(zone_score(kimbi), 1),
            "central": round(zone_score(central), 1),
        }


__all__ = ["BoardAnalyzer"]