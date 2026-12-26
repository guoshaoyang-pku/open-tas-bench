"""
Bao la Kiswahili — Game statistics aggregation.

Provides the BaoStats class for collecting statistics across multiple
games:

    - record_game(game_state): extract final stats from a finished game
    - get_summary(): aggregate dict with totals, averages, openings
    - export_csv(path): write all recorded game stats to a CSV file

Uses only stdlib + bao imports.
"""

from __future__ import annotations

import csv
from typing import Dict, List, Optional

from bao.config import SOUTH, NORTH, NAMUA, MTAJI, PLAYER_INNER_ROW
from bao.board import GameState
from bao.engine import check_game_over


class BaoStats:
    """Collect and summarize statistics across multiple Bao games."""

    def __init__(self):
        """Initialize an empty stats collector."""
        self.games: List[Dict] = []

    def record_game(self, game_state: GameState) -> None:
        """Extract and record final statistics from a completed game.

        Pulls winner, move count, captures, opening move, and the move
        index at which the phase transitioned to mtaji.
        """
        winner = check_game_over(game_state)
        history = game_state.move_history
        move_count = game_state.move_count

        # Opening move notation (first move)
        opening = ""
        if history:
            m = history[0].move
            loc = f"r{m.row}c{m.col}" if m.move_type == MTAJI else f"c{m.col}"
            opening = f"{m.player[0].upper()}-{m.move_type}-{loc}"

        # Phase transition move index
        phase_transition = None
        for i, result in enumerate(history):
            if result.phase_after == MTAJI:
                phase_transition = i + 1
                break

        # Total captures across both players
        total_captures = (
            game_state.captures[SOUTH] + game_state.captures[NORTH]
        )

        self.games.append({
            "winner": winner or "ongoing",
            "move_count": move_count,
            "south_captures": game_state.captures[SOUTH],
            "north_captures": game_state.captures[NORTH],
            "total_captures": total_captures,
            "opening": opening,
            "phase_transition_move": phase_transition,
        })

    def get_summary(self) -> Dict:
        """Return aggregated statistics across all recorded games.

        Keys: total_games, avg_game_length, win_rate_south, avg_captures,
        most_common_opening, phase_transition_move (avg index).
        """
        n = len(self.games)
        if n == 0:
            return {
                "total_games": 0,
                "avg_game_length": 0.0,
                "win_rate_south": 0.0,
                "avg_captures": 0.0,
                "most_common_opening": "",
                "phase_transition_move": 0.0,
            }
        south_wins = sum(1 for g in self.games if g["winner"] == SOUTH)
        total_len = sum(g["move_count"] for g in self.games)
        total_caps = sum(g["total_captures"] for g in self.games)
        openings: Dict[str, int] = {}
        transitions = []
        for g in self.games:
            if g["opening"]:
                openings[g["opening"]] = openings.get(g["opening"], 0) + 1
            if g["phase_transition_move"] is not None:
                transitions.append(g["phase_transition_move"])
        most_common = max(openings, key=lambda k: openings[k]) if openings else ""
        avg_transition = (
            sum(transitions) / len(transitions) if transitions else 0.0
        )
        return {
            "total_games": n,
            "avg_game_length": round(total_len / n, 1),
            "win_rate_south": round(south_wins / n, 3),
            "avg_captures": round(total_caps / n, 1),
            "most_common_opening": most_common,
            "phase_transition_move": round(avg_transition, 1),
        }

    def export_csv(self, path: str) -> None:
        """Export all recorded game statistics to a CSV file at `path`."""
        if not self.games:
            return
        fields = [
            "winner", "move_count", "south_captures", "north_captures",
            "total_captures", "opening", "phase_transition_move",
        ]
        with open(path, "w", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=fields)
            writer.writeheader()
            for game in self.games:
                writer.writerow(game)


__all__ = ["BaoStats"]