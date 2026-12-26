"""
Bao la Kiswahili — Swiss-system tournament.

Swiss pairing pairs players of similar score each round, avoiding rematches.
Buchholz (sum of opponents' scores) is used as the primary tiebreaker.

Public API:
    SwissTournament — register AIs, play rounds, get standings
"""

from __future__ import annotations

import logging
from typing import Dict, List, Optional, Tuple

from bao.ai.base import BaoAI
from bao.tournament.match_runner import MatchRunner


class SwissTournament:
    """Swiss-system tournament for Bao AIs.

    Each player plays one game per round against an opponent with a similar
    score.  No one is eliminated.  Buchholz tiebreak (sum of opponents' total
    scores) breaks ties in the standings.
    """

    DEFAULT_NUM_GAMES_PER_MATCH = 1
    DEFAULT_MAX_MOVES = 500

    def __init__(
        self,
        num_games_per_match: int = DEFAULT_NUM_GAMES_PER_MATCH,
        max_moves: int = DEFAULT_MAX_MOVES,
        logger: Optional[logging.Logger] = None,
    ):
        self.num_games_per_match = num_games_per_match
        self.max_moves = max_moves
        self.logger = logger or self._default_logger()

        # name → ai instance
        self.players: Dict[str, BaoAI] = {}
        self.player_order: List[str] = []          # registration order

        # name → score (points: 1 win, 0.5 draw)
        self.scores: Dict[str, float] = {}
        # name → list of opponent names played
        self.opponents_played: Dict[str, List[str]] = {}
        # name → Buchholz component (opponents' scores) — computed on demand
        # store opponent name lists; Buchholz = sum(opponent scores)
        self.round_results: List[dict] = []
        self.current_round = 0
        self.runner = MatchRunner(max_moves=max_moves, logger=self.logger)

    # -- registration -------------------------------------------------------

    def add_player(self, name: str, ai: BaoAI) -> None:
        """Register an AI under ``name``."""
        if name in self.players:
            raise ValueError(f"Player '{name}' already registered")
        self.players[name] = ai
        self.player_order.append(name)
        self.scores[name] = 0.0
        self.opponents_played[name] = []

    # -- pairing ------------------------------------------------------------

    def _generate_pairings(self) -> List[Tuple[str, str]]:
        """Generate Swiss pairings for the current round.

        Greedy approach: sort players by score descending, pair adjacent
        unplayed players, skipping rematches.
        """
        sorted_players = sorted(
            self.player_order,
            key=lambda n: (self.scores[n], self._buchholz(n)),
            reverse=True,
        )
        available = list(sorted_players)
        pairings: List[Tuple[str, str]] = []

        while len(available) >= 2:
            p1 = available[0]
            partner = None
            for candidate in available[1:]:
                if candidate not in self.opponents_played[p1]:
                    partner = candidate
                    break
            if partner is None:
                # No fresh opponent — allow rematch (shouldn't happen often)
                partner = available[1]

            pairings.append((p1, partner))
            available.remove(p1)
            available.remove(partner)

        return pairings

    # -- round execution ----------------------------------------------------

    def play_round(self) -> List[dict]:
        """Play one Swiss round. Returns list of per-match result dicts."""
        if self.current_round >= self._max_rounds():
            self.logger.info("Max rounds reached; no further rounds played.")
            return []

        pairings = self._generate_pairings()
        round_results = []
        self.current_round += 1

        for (p1_name, p2_name) in pairings:
            ai1 = self.players[p1_name]
            ai2 = self.players[p2_name]
            self.logger.info(
                "Round %d: %s (%.1f) vs %s (%.1f)",
                self.current_round, p1_name, self.scores[p1_name],
                p2_name, self.scores[p2_name],
            )
            match_res = self.runner.play_match(
                ai1, ai2,
                num_games=self.num_games_per_match,
                swap_sides=True,
            )

            wins1 = match_res.wins.get(p1_name, 0)
            wins2 = match_res.wins.get(p2_name, 0)
            draws = match_res.draws

            if wins1 > wins2:
                self.scores[p1_name] += 1.0
                result_str = f"{p1_name} wins match"
            elif wins2 > wins1:
                self.scores[p2_name] += 1.0
                result_str = f"{p2_name} wins match"
            else:
                self.scores[p1_name] += 0.5
                self.scores[p2_name] += 0.5
                result_str = "draw"

            self.opponents_played[p1_name].append(p2_name)
            self.opponents_played[p2_name].append(p1_name)

            record = {
                "round": self.current_round,
                "p1": p1_name,
                "p2": p2_name,
                "wins1": wins1,
                "wins2": wins2,
                "draws": draws,
                "result": result_str,
            }
            round_results.append(record)
            self.round_results.append(record)

        self.logger.info("Round %d complete.", self.current_round)
        return round_results

    def _max_rounds(self) -> int:
        """Swiss rounds ≈ ceil(log2(N)), capped at N-1."""
        n = len(self.player_order)
        if n <= 1:
            return 0
        import math
        return max(1, min(n - 1, math.ceil(math.log2(n) + 1)))

    # -- standings ----------------------------------------------------------

    def _buchholz(self, name: str) -> float:
        """Buchholz score: sum of all opponents' total scores."""
        return sum(self.scores.get(opp, 0.0) for opp in self.opponents_played[name])

    def get_standings(self) -> List[dict]:
        """Return standings sorted by (score desc, Buchholz desc, name asc)."""
        standings = []
        for name in self.player_order:
            standings.append({
                "name": name,
                "score": self.scores[name],
                "buchholz": self._buchholz(name),
                "opponents": self.opponents_played[name],
                "games_played": len(self.opponents_played[name]),
            })
        standings.sort(
            key=lambda r: (r["score"], r["buchholz"], r["name"]),
            reverse=False,
        )
        # Sort by score desc, buchholz desc; name asc for stability
        standings.sort(key=lambda r: (-r["score"], -r["buchholz"], r["name"]))
        return standings

    def get_winner(self) -> Optional[str]:
        """Return the player with the highest score (None if no players)."""
        standings = self.get_standings()
        if not standings:
            return None
        return standings[0]["name"]

    @staticmethod
    def _default_logger() -> logging.Logger:
        logger = logging.getLogger("bao.tournament.swiss")
        if not logger.handlers:
            logger.addHandler(logging.NullHandler())
        logger.setLevel(logging.WARNING)
        return logger

    def __repr__(self) -> str:
        return (
            f"SwissTournament(players={len(self.players)}, "
            f"round={self.current_round})"
        )


__all__ = ["SwissTournament"]