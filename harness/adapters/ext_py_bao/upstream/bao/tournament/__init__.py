"""
Bao la Kiswahili — Tournament utilities.

Utility classes for running AI-vs-AI competitions:

    - MatchRunner / MatchResult — head-to-head match statistics
    - RatingSystem              — Elo rating tracking
    - SwissTournament           — Swiss-system round-robin pairing
    - SingleElimination         — knockout bracket with byes

These are *not* BaoAI subclasses; they are tournament orchestration tools.
"""

from bao.tournament.match_runner import MatchResult, MatchRunner
from bao.tournament.rating_system import RatingSystem
from bao.tournament.swiss import SwissTournament
from bao.tournament.single_elim import SingleElimination

__all__ = [
    "MatchResult",
    "MatchRunner",
    "RatingSystem",
    "SwissTournament",
    "SingleElimination",
]