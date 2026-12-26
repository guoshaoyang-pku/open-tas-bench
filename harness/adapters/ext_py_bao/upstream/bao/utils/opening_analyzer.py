"""
Bao la Kiswahili — Opening analysis.

Provides the OpeningAnalyzer class for classifying and evaluating Bao
opening move sequences. Bao openings are not standardized like chess
openings, so this module uses heuristics and pattern matching:

    classify_opening(moves) -> str          : opening type / name
    get_popular_openings() -> List[Dict]    : known opening patterns
    evaluate_opening_quality(state, moves) -> float : 0.0–1.0 score

Classification is based on the first few moves' characteristics: which
side captures first, nyumba involvement, direction of first sow, and
aggressiveness (early captures vs quiet development).

Uses only stdlib + bao imports.
"""

from __future__ import annotations

from typing import List, Dict, Any, Optional

from bao.board import GameState, Move
from bao.engine import execute_move, get_valid_moves
from bao.config import (
    SOUTH, NORTH, NAMUA, MTAJI, CCW, CW,
    PLAYER_INNER_ROW, PLAYER_NYUMBA_COL,
)


class OpeningAnalyzer:
    """Analyzes opening move sequences for Bao la Kiswahili."""

    # Known opening patterns (heuristic — Bao has no formal opening names)
    _KNOWN_OPENINGS: List[Dict[str, Any]] = [
        {
            "name": "Nyumba Defense",
            "description": "South/North preserves nyumba, places seeds in adjacent pits",
            "pattern": {"first_capture_move": 0, "nyumba_preserved": True},
            "aggressiveness": "defensive",
        },
        {
            "name": "Early Capture (Kimbi Rush)",
            "description": "First move is a capture from the kimbi (edge) pits",
            "pattern": {"first_capture_move": 1, "kimbi_capture": True},
            "aggressiveness": "aggressive",
        },
        {
            "name": "Central Development",
            "description": "First moves place seeds in central pits without capture",
            "pattern": {"first_capture_move": 0, "central_play": True},
            "aggressiveness": "positional",
        },
        {
            "name": "Takata Opening",
            "description": "No captures in first 4 moves; both sides build up",
            "pattern": {"first_capture_move": 0, "min_moves": 4},
            "aggressiveness": "quiet",
        },
        {
            "name": "Safari Gambit",
            "description": "Early nyumba destruction for tempo advantage",
            "pattern": {"first_capture_move": 1, "nyumba_destroyed": True},
            "aggressiveness": "gambit",
        },
    ]

    @staticmethod
    def classify_opening(moves: List[Move]) -> str:
        """Classify an opening move sequence and return a descriptive name.

        Analyzes the first up-to-8 moves and matches against known patterns.
        Falls back to a generic descriptive label if no pattern matches.
        """
        if not moves:
            return "Unknown"

        features = OpeningAnalyzer._extract_features(moves[:8])

        # Match against known patterns
        for opening in OpeningAnalyzer._KNOWN_OPENINGS:
            pattern = opening["pattern"]
            match = True
            if "first_capture_move" in pattern:
                expected = pattern["first_capture_move"]
                actual = features["first_capture_move"]
                if expected == 0 and actual > 0:
                    match = False  # expected no early capture
                elif expected == 1 and actual == 0:
                    match = False  # expected early capture
            if "nyumba_preserved" in pattern and pattern["nyumba_preserved"]:
                if not features["nyumba_preserved"]:
                    match = False
            if "nyumba_destroyed" in pattern and pattern["nyumba_destroyed"]:
                if not features["nyumba_destroyed"]:
                    match = False
            if "kimbi_capture" in pattern and pattern["kimbi_capture"]:
                if not features["kimbi_capture"]:
                    match = False
            if "central_play" in pattern and pattern["central_play"]:
                if not features["central_play"]:
                    match = False
            if "min_moves" in pattern:
                if len(moves) < pattern["min_moves"]:
                    match = False
            if match:
                return opening["name"]

        # Fallback descriptive label
        if features["first_capture_move"] <= 2:
            return "Aggressive Opening"
        if features["nyumba_preserved"]:
            return "Conservative Opening"
        return "Mixed Opening"

    @staticmethod
    def get_popular_openings() -> List[Dict[str, Any]]:
        """Return a list of known/common Bao opening patterns."""
        return [
            {
                "name": o["name"],
                "description": o["description"],
                "aggressiveness": o["aggressiveness"],
            }
            for o in OpeningAnalyzer._KNOWN_OPENINGS
        ]

    @staticmethod
    def evaluate_opening_quality(state: GameState, moves: List[Move]) -> float:
        """Score the quality of an opening sequence from 0.0 to 1.0.

        Replays `moves` from the given `state` and evaluates the resulting
        position. A higher score indicates a better opening for the player
        who made the first move. Considers seed balance, capture
        efficiency, nyumba preservation, and mobility.
        """
        if not moves:
            return 0.5

        player = moves[0].player
        replay = state.clone()
        total_captured = 0
        nyumba_lost = False

        for mv in moves:
            replay.turn = mv.player
            valid = get_valid_moves(replay, mv.player)
            if mv not in valid:
                # Move not legal in this line; skip
                continue
            result = execute_move(replay, mv)
            total_captured += result.seeds_captured
            if result.nyumba_destroyed and mv.player == player:
                nyumba_lost = True

        # ── Scoring components ────────────────────────────────────────
        from bao.engine import seed_difference, count_seeds

        seed_diff = seed_difference(replay, player)
        my_seeds = count_seeds(replay, player)
        opp_seeds = count_seeds(replay, _opponent(player))

        # Seed balance: normalize to 0-1
        if my_seeds + opp_seeds > 0:
            balance = (my_seeds / (my_seeds + opp_seeds))
        else:
            balance = 0.5

        # Capture efficiency: captures are good, but only relative to moves
        capture_score = min(1.0, total_captured / (len(moves) * 2 + 1))

        # Nyumba preservation bonus (don't destroy own nyumba early)
        nyumba_bonus = 0.0 if nyumba_lost else 0.1

        # Mobility: more available moves = better
        replay.turn = player
        mobility = len(get_valid_moves(replay, player))
        mobility_score = min(1.0, mobility / 8.0)

        # Weighted composite
        score = (
            0.35 * balance
            + 0.25 * capture_score
            + 0.20 * mobility_score
            + nyumba_bonus
            + 0.10 * (1.0 if seed_diff >= 0 else 0.3)
        )
        return round(max(0.0, min(1.0, score)), 3)

    # ── private ───────────────────────────────────────────────────────

    @staticmethod
    def _extract_features(moves: List[Move]) -> Dict[str, Any]:
        """Extract heuristic features from a move sequence."""
        features: Dict[str, Any] = {
            "first_capture_move": 0,       # index (1-based) of first capture
            "nyumba_preserved": True,
            "nyumba_destroyed": False,
            "kimbi_capture": False,
            "central_play": False,
        }
        from bao.config import PLAYER_KIMBI, SOUTH_CENTRAL, NORTH_CENTRAL

        for i, mv in enumerate(moves):
            if mv.is_capture and features["first_capture_move"] == 0:
                features["first_capture_move"] = i + 1
                # Check if capture from kimbi
                from bao.config import PLAYER_RIGHT_KIMBI, PLAYER_LEFT_KIMBI
                if mv.col in PLAYER_RIGHT_KIMBI.get(mv.player, set()) or \
                   mv.col in PLAYER_LEFT_KIMBI.get(mv.player, set()):
                    features["kimbi_capture"] = True
            # Central play: first non-capture moves in central columns
            if not mv.is_capture and mv.col in SOUTH_CENTRAL:
                features["central_play"] = True

        return features


def _opponent(player: str) -> str:
    from bao.config import OPPONENT
    return OPPONENT[player]


__all__ = ["OpeningAnalyzer"]