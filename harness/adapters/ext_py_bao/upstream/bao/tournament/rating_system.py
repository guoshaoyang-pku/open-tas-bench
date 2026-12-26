"""
Bao la Kiswahili — Elo rating system.

A lightweight Elo rating manager for tracking AI strength across matches
and tournaments.  Uses the standard Elo formula:

    E_A = 1 / (1 + 10^((R_B - R_A) / 400))
    R'_A = R_A + K * (S_A - E_A)

where S_A is the actual score (1 win, 0.5 draw, 0 loss).

Public API:
    RatingSystem — register players, update ratings, query leaderboard
"""

from __future__ import annotations

from typing import Dict, List, Optional, Tuple


class RatingSystem:
    """Elo rating system for Bao AIs.

    Players are identified by a string name (typically ``ai.name``).
    New players start at the default rating unless specified.
    """

    DEFAULT_RATING = 1200.0
    DEFAULT_K = 32.0

    def __init__(self, default_rating: float = DEFAULT_RATING):
        self.default_rating = float(default_rating)
        self.ratings: Dict[str, float] = {}
        self.history: List[dict] = []

    # -- registration -------------------------------------------------------

    def register(
        self, name: str, rating: Optional[float] = None
    ) -> float:
        """Add a player if not already present. Returns current rating."""
        if name not in self.ratings:
            self.ratings[name] = (
                float(rating) if rating is not None else self.default_rating
            )
        return self.ratings[name]

    def add_player(self, name: str, rating: Optional[float] = None) -> float:
        """Alias for :meth:`register`."""
        return self.register(name, rating)

    # -- rating queries -----------------------------------------------------

    def get_rating(self, name: str) -> float:
        """Return the current rating, registering at default if unknown."""
        return self.register(name)

    def expected_score(self, a: str, b: str) -> float:
        """Expected score for player ``a`` against player ``b`` (0.0–1.0)."""
        rating_a = self.get_rating(a)
        rating_b = self.get_rating(b)
        return self._expected(rating_a, rating_b)

    def expected_score_raw(self, rating_a: float, rating_b: float) -> float:
        """Expected score from raw ratings (no registration side effect)."""
        return self._expected(rating_a, rating_b)

    @staticmethod
    def _expected(rating_a: float, rating_b: float) -> float:
        return 1.0 / (1.0 + 10.0 ** ((rating_b - rating_a) / 400.0))

    # -- rating updates -----------------------------------------------------

    def update(
        self,
        winner: str,
        loser: str,
        K: float = DEFAULT_K,
        draw: bool = False,
    ) -> Tuple[float, float]:
        """Update ratings after a game.

        If ``draw`` is False (default), *winner* gets score 1 and *loser*
        gets 0.  If ``draw`` is True, both get 0.5 (``winner``/``loser`` are
        still the two participants — order is irrelevant for draws).

        Returns (new_winner_rating, new_loser_rating).
        """
        self.register(winner)
        self.register(loser)

        r_a = self.ratings[winner]
        r_b = self.ratings[loser]

        if draw:
            score_a, score_b = 0.5, 0.5
        else:
            score_a, score_b = 1.0, 0.0

        exp_a = self._expected(r_a, r_b)
        exp_b = 1.0 - exp_a

        new_a = r_a + K * (score_a - exp_a)
        new_b = r_b + K * (score_b - exp_b)

        self.ratings[winner] = round(new_a, 2)
        self.ratings[loser] = round(new_b, 2)

        self.history.append({
            "winner": winner,
            "loser": loser,
            "draw": draw,
            "K": K,
            "r_a_before": round(r_a, 2),
            "r_b_before": round(r_b, 2),
            "r_a_after": self.ratings[winner],
            "r_b_after": self.ratings[loser],
        })

        return self.ratings[winner], self.ratings[loser]

    # -- leaderboard --------------------------------------------------------

    def leaderboard(self, top_n: Optional[int] = None) -> List[Tuple[str, float]]:
        """Return players sorted by rating (highest first).

        Returns list of (name, rating) tuples.  If ``top_n`` is given, only
        the top *n* players are returned.
        """
        ranked = sorted(self.ratings.items(), key=lambda kv: kv[1], reverse=True)
        if top_n is not None:
            ranked = ranked[:top_n]
        return ranked

    # -- bulk helpers -------------------------------------------------------

    def apply_match_result(self, result, k: float = DEFAULT_K) -> None:
        """Apply wins/draws from a :class:`~bao.tournament.match_runner.MatchResult`.

        For each game the winner gains and loser loses per the Elo formula.
        Draws apply 0.5/0.5.
        """
        names = list(result.wins.keys())
        if len(names) != 2:
            return
        p1, p2 = names[0], names[1]

        wins1 = result.wins.get(p1, 0)
        wins2 = result.wins.get(p2, 0)
        draws = result.draws

        for _ in range(wins1):
            self.update(p1, p2, k=k)
        for _ in range(wins2):
            self.update(p2, p1, k=k)
        for _ in range(draws):
            self.update(p1, p2, k=k, draw=True)

    # -- introspection ------------------------------------------------------

    def reset(self) -> None:
        """Reset all ratings to default and clear history."""
        for name in self.ratings:
            self.ratings[name] = self.default_rating
        self.history.clear()

    def __repr__(self) -> str:
        return f"RatingSystem(players={len(self.ratings)}, top={self.leaderboard(3)})"


__all__ = ["RatingSystem"]