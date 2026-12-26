"""
Bao la Kiswahili — Single-elimination bracket tournament.

A classic knockout bracket: each round, winners advance and losers are
eliminated.  If the player count is not a power of two, byes are assigned
to the top-seeded players in round 1.

Public API:
    SingleElimination — register AIs, play rounds, get bracket / champion
"""

from __future__ import annotations

import logging
from typing import Dict, List, Optional, Tuple

from bao.ai.base import BaoAI
from bao.tournament.match_runner import MatchRunner


class SingleElimination:
    """Single-elimination bracket tournament for Bao AIs.

    Players are seeded by registration order (or can be shuffled).  Byes
    are distributed to the first players so the second round has a power
    of two participants.
    """

    DEFAULT_NUM_GAMES_PER_MATCH = 3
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

        self.players: Dict[str, BaoAI] = {}
        self.player_order: List[str] = []  # seed order
        self.bracket: List[List[dict]] = []  # rounds → matches
        self.current_round = 0
        self.champion: Optional[str] = None
        self.runner = MatchRunner(max_moves=max_moves, logger=self.logger)

    # -- registration -------------------------------------------------------

    def add_player(self, name: str, ai: BaoAI) -> None:
        """Register an AI under ``name`` (added as next seed)."""
        if name in self.players:
            raise ValueError(f"Player '{name}' already registered")
        self.players[name] = ai
        self.player_order.append(name)

    # -- bracket construction -----------------------------------------------

    def _build_initial_bracket(self) -> List[dict]:
        """Create round-1 matches with byes for non-power-of-two fields."""
        n = len(self.player_order)
        if n < 2:
            raise ValueError("Need at least 2 players for a bracket.")

        # Next power of two >= n
        bracket_size = 1
        while bracket_size < n:
            bracket_size *= 2

        num_byes = bracket_size - n
        seeds = list(self.player_order)
        # Top seeds get byes — pad with None sentinels at end positions
        slots: List[Optional[str]] = list(seeds) + [None] * num_byes
        matches: List[dict] = []
        i = 0
        while i < len(slots):
            p1 = slots[i] if i < len(slots) else None
            p2 = slots[i + 1] if i + 1 < len(slots) else None
            matches.append({
                "p1": p1,
                "p2": p2,
                "winner": None,
                "bye": p2 is None or p1 is None,
            })
            i += 2
        return matches

    # -- round execution ----------------------------------------------------

    def play_round(self) -> List[dict]:
        """Play the next bracket round. Returns list of match result dicts.

        On the first call, the initial bracket is constructed.  Subsequent
        calls advance winners into the next round.  Returns [] when the
        tournament is complete.
        """
        if self.champion is not None:
            self.logger.info("Tournament already complete; champion=%s", self.champion)
            return []

        # Build round 1 lazily
        if self.current_round == 0:
            round1 = self._build_initial_bracket()
            self.bracket.append(round1)
            self.current_round = 1
        else:
            # Build next round from previous winners
            prev = self.bracket[-1]
            winners = [m["winner"] for m in prev if m["winner"] is not None]
            if len(winners) <= 1:
                # Tournament done — but should be handled below
                pass
            new_matches: List[dict] = []
            for j in range(0, len(winners), 2):
                p1 = winners[j]
                p2 = winners[j + 1] if j + 1 < len(winners) else None
                new_matches.append({
                    "p1": p1,
                    "p2": p2,
                    "winner": None,
                    "bye": p2 is None,
                })
            self.bracket.append(new_matches)
            self.current_round = len(self.bracket)

        current_round_matches = self.bracket[-1]
        results: List[dict] = []

        for match in current_round_matches:
            p1, p2 = match["p1"], match["p2"]

            # Bye — p1 auto-advances
            if p2 is None:
                match["winner"] = p1
                match["bye"] = True
                results.append({
                    "round": self.current_round,
                    "p1": p1, "p2": None,
                    "winner": p1, "bye": True,
                })
                self.logger.info("Round %d: %s gets a bye", self.current_round, p1)
                continue
            if p1 is None:
                match["winner"] = p2
                match["bye"] = True
                results.append({
                    "round": self.current_round,
                    "p1": None, "p2": p2,
                    "winner": p2, "bye": True,
                })
                self.logger.info("Round %d: %s gets a bye", self.current_round, p2)
                continue

            # Actual match
            ai1 = self.players[p1]
            ai2 = self.players[p2]
            self.logger.info(
                "Round %d: %s vs %s", self.current_round, p1, p2,
            )
            match_res = self.runner.play_match(
                ai1, ai2,
                num_games=self.num_games_per_match,
                swap_sides=True,
            )
            wins1 = match_res.wins.get(p1, 0)
            wins2 = match_res.wins.get(p2, 0)

            if wins1 > wins2:
                winner = p1
            elif wins2 > wins1:
                winner = p2
            else:
                # Tie — decide by total captures, then fallback to seed order
                cap1 = match_res.total_captures.get(p1, 0)
                cap2 = match_res.total_captures.get(p2, 0)
                if cap1 >= cap2:
                    winner = p1
                else:
                    winner = p2
                self.logger.info(
                    "Round %d: tie → %s advances (captures %d vs %d)",
                    self.current_round, winner, cap1, cap2,
                )

            match["winner"] = winner
            results.append({
                "round": self.current_round,
                "p1": p1, "p2": p2,
                "wins1": wins1, "wins2": wins2,
                "draws": match_res.draws,
                "winner": winner,
                "bye": False,
            })
            self.logger.info(
                "Round %d: %s defeats %s (%d-%d)",
                self.current_round, winner,
                p2 if winner == p1 else p1, wins1, wins2,
            )

        # Check if champion is decided
        winners = [m["winner"] for m in current_round_matches if m["winner"]]
        if len(winners) == 1:
            self.champion = winners[0]
            self.logger.info("Champion: %s", self.champion)

        return results

    # -- queries ------------------------------------------------------------

    def get_bracket(self) -> List[List[dict]]:
        """Return the full bracket structure (rounds → matches)."""
        return self.bracket

    def get_champion(self) -> Optional[str]:
        """Return champion name, or None if tournament incomplete."""
        return self.champion

    def is_complete(self) -> bool:
        return self.champion is not None

    @staticmethod
    def _default_logger() -> logging.Logger:
        logger = logging.getLogger("bao.tournament.single_elim")
        if not logger.handlers:
            logger.addHandler(logging.NullHandler())
        return logger

    def __repr__(self) -> str:
        return (
            f"SingleElimination(players={len(self.players)}, "
            f"round={self.current_round}, champion={self.champion})"
        )


__all__ = ["SingleElimination"]