"""
Bao la Kiswahili — Arena: round-robin tournament engine.

Pits multiple AI strategies against each other in a round-robin format
with configurable rounds, tracks wins/losses/draws, and exports standings
as CSV.
"""

from __future__ import annotations

import csv
import random
from typing import Dict, List, Optional, Tuple

from bao.ai.base import BaoAI
from bao.board import GameState
from bao.config import SOUTH, NORTH, OPPONENT
from bao.engine import check_game_over, execute_move

__all__ = ["Arena"]


class Arena:
    """
    Round-robin tournament among registered AIs.

    add_ai(name, ai)        — register a competitor.
    play_round_robin(n)     — every pair plays n games (sides swapped).
    get_results()           — return standings sorted by score.
    export_csv(filepath)    — write standings to a CSV file.
    """

    def __init__(self, max_moves: int = 500, seed: Optional[int] = None):
        self.competitors: Dict[str, BaoAI] = {}
        self.order: List[str] = []
        self.max_moves = max_moves
        self._rng = random.Random(seed)
        # standings[name] = {wins, losses, draws, points, games_played}
        self.standings: Dict[str, Dict] = {}
        self.match_log: List[Dict] = []

    def add_ai(self, name: str, ai: BaoAI) -> None:
        """Register an AI competitor under a display name."""
        if name in self.competitors:
            raise ValueError(f"AI '{name}' already registered")
        self.competitors[name] = ai
        self.order.append(name)
        self.standings[name] = {
            "wins": 0, "losses": 0, "draws": 0,
            "points": 0.0, "games_played": 0,
        }

    # ─── single game ────────────────────────────────────────────────

    def _play_game(self, ai1: BaoAI, ai2: BaoAI) -> Optional[str]:
        """Run one game; ai1=South, ai2=North. Return winner or None."""
        state = GameState()
        ai1.reset()
        ai2.reset()
        for _ in range(self.max_moves):
            w = check_game_over(state)
            if w is not None:
                return w
            player = state.turn
            ai = ai1 if player == SOUTH else ai2
            move = ai.select_move(state)
            if move is None:
                return OPPONENT[player]
            execute_move(state, move)
        # Move cap — decide by seeds
        s = state.board.player_seeds(SOUTH)
        n = state.board.player_seeds(NORTH)
        if s > n:
            return SOUTH
        if n > s:
            return NORTH
        return None

    # ─── tournament ──────────────────────────────────────────────────

    def play_round_robin(self, num_rounds: int = 2) -> List[Dict]:
        """
        Every pair of AIs plays num_rounds games (sides swapped each game).

        Win = 1 point, draw = 0.5, loss = 0.
        Returns the final standings list (sorted by points desc).
        """
        self.standings = {
            n: {"wins": 0, "losses": 0, "draws": 0,
                "points": 0.0, "games_played": 0}
            for n in self.order
        }
        self.match_log.clear()

        for i in range(len(self.order)):
            for j in range(i + 1, len(self.order)):
                name_a = self.order[i]
                name_b = self.order[j]
                ai_a = self.competitors[name_a]
                ai_b = self.competitors[name_b]
                for r in range(num_rounds):
                    if r % 2 == 0:
                        winner = self._play_game(ai_a, ai_b)
                        a_side = SOUTH
                    else:
                        winner = self._play_game(ai_b, ai_a)
                        a_side = NORTH

                    self.standings[name_a]["games_played"] += 1
                    self.standings[name_b]["games_played"] += 1

                    if winner is None:
                        self.standings[name_a]["draws"] += 1
                        self.standings[name_b]["draws"] += 1
                        self.standings[name_a]["points"] += 0.5
                        self.standings[name_b]["points"] += 0.5
                        res = "draw"
                    elif winner == a_side:
                        self.standings[name_a]["wins"] += 1
                        self.standings[name_b]["losses"] += 1
                        self.standings[name_a]["points"] += 1.0
                        res = name_a
                    else:
                        self.standings[name_b]["wins"] += 1
                        self.standings[name_a]["losses"] += 1
                        self.standings[name_b]["points"] += 1.0
                        res = name_b

                    self.match_log.append({
                        "round": r,
                        "player_a": name_a,
                        "player_b": name_b,
                        "winner": res,
                    })

        return self.get_results()

    # ─── results ────────────────────────────────────────────────────

    def get_results(self) -> List[Dict]:
        """
        Return standings sorted by points (desc), then wins (desc).
        Each entry: name, wins, losses, draws, points, games_played, win_rate.
        """
        rows = []
        for name in self.order:
            s = self.standings[name]
            gp = s["games_played"]
            wr = (s["wins"] + 0.5 * s["draws"]) / gp if gp > 0 else 0.0
            rows.append({
                "name": name,
                "wins": s["wins"],
                "losses": s["losses"],
                "draws": s["draws"],
                "points": s["points"],
                "games_played": gp,
                "win_rate": round(wr, 4),
            })
        rows.sort(key=lambda r: (-r["points"], -r["wins"]))
        return rows

    def export_csv(self, filepath: str) -> str:
        """Write the current standings to a CSV file. Returns filepath."""
        rows = self.get_results()
        with open(filepath, "w", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=[
                "name", "wins", "losses", "draws",
                "points", "games_played", "win_rate",
            ])
            writer.writeheader()
            writer.writerows(rows)
        return filepath