"""
Bao la Kiswahili — Threat detection utilities.

Provides the ThreatDetector class for detecting immediate and future
threats to a player's position:

    - find_immediate_threats(state, player): list of (pit, severity) pairs
    - find_forced_moves(state, player): moves that must be played
    - detect_nyumba_danger(state, player): nyumba threat level (0-10)
    - calculate_risk_score(state, player): overall risk score (0-100)

Uses only stdlib + bao imports. Read-only (never mutates state).
"""

from __future__ import annotations

from typing import List, Tuple

from bao.config import (
    COLS, SOUTH, NORTH, NAMUA, MTAJI, OPPONENT,
    PLAYER_INNER_ROW, PLAYER_BACK_ROW, PLAYER_NYUMBA_COL,
    PLAYER_KIMBI, MTAJI_CAPTURE_LIMIT,
)
from bao.board import GameState, Move
from bao.engine import (
    get_valid_moves, has_capture_available, has_mtaji_capture,
    is_marker, build_sow_path,
)


class ThreatDetector:
    """Detect immediate and future threats in a Bao position."""

    @staticmethod
    def find_immediate_threats(
        state: GameState, player: str
    ) -> List[Tuple[Tuple[int, int], int]]:
        """Return list of ((row, col), severity) for pits under threat.

        Severity is 1-10 based on how capturable the pit is. A pit is
        threatened when an opponent marker faces it (namua) or an opponent
        sowing path can land in a marker capturing it (mtaji).
        """
        opp = OPPONENT[player]
        opp_inner = PLAYER_INNER_ROW[opp]
        my_inner = PLAYER_INNER_ROW[player]
        threats: List[Tuple[Tuple[int, int], int]] = []

        # Namua marker threats: opponent can capture our pit at col c
        for col in range(COLS):
            my_seeds = state.board.get(my_inner, col)
            opp_seeds = state.board.get(opp_inner, col)
            if my_seeds > 0 and opp_seeds > 0:
                severity = min(10, 3 + my_seeds)
                threats.append(((my_inner, col), severity))

        # Mtaji: opponent sowing captures
        if state.phase == MTAJI or state.hands.get(opp, 0) == 0:
            if has_mtaji_capture(state, opp):
                for col in range(COLS):
                    if state.board.get(my_inner, col) > 0:
                        if ((my_inner, col), 8) not in threats:
                            threats.append(((my_inner, col), 8))
        return threats

    @staticmethod
    def find_forced_moves(state: GameState, player: str) -> List[Move]:
        """Return moves that must be played (forced by capture rules).

        In Bao, if a capture is available the player must take it.
        Returns the list of capture moves, or an empty list if none.
        """
        moves = get_valid_moves(state, player)
        return [m for m in moves if m.is_capture]

    @staticmethod
    def detect_nyumba_danger(state: GameState, player: str) -> int:
        """Return the threat level to the player's nyumba (0-10).

        Considers whether the nyumba is functional, its seed count, and
        whether opponent markers or sowing captures target its column.
        """
        if state.nyumba_status[player] != "functional":
            return 0  # already destroyed — no further danger
        inner_row = PLAYER_INNER_ROW[player]
        nyumba_col = PLAYER_NYUMBA_COL[player]
        nyumba_seeds = state.board.get(inner_row, nyumba_col)
        opp = OPPONENT[player]
        opp_inner = PLAYER_INNER_ROW[opp]

        danger = 0
        # Opponent marker facing nyumba column
        if state.board.get(opp_inner, nyumba_col) > 0:
            danger += 4
        # Low seed count makes nyumba vulnerable to losing functionality
        if nyumba_seeds < 6:
            danger += 3
        # Mtaji capture capability from opponent
        if has_mtaji_capture(state, opp):
            danger += 3
        return min(10, danger)

    @staticmethod
    def calculate_risk_score(state: GameState, player: str) -> int:
        """Return overall risk score for the player (0-100).

        Combines immediate threats, nyumba danger, low mobility, and
        seed deficit into a single risk metric. Higher = more at risk.
        """
        threats = ThreatDetector.find_immediate_threats(state, player)
        nyumba_danger = ThreatDetector.detect_nyumba_danger(state, player)
        moves = get_valid_moves(state, player)
        mobility = len(moves)

        # Threat component (0-40)
        threat_sum = min(40, sum(sev for _, sev in threats) * 4)

        # Nyumba danger (0-25)
        nyumba_risk = int((nyumba_danger / 10.0) * 25)

        # Mobility risk (0-20): fewer moves = higher risk
        if mobility == 0:
            mob_risk = 20
        else:
            mob_risk = max(0, 20 - mobility * 2)

        # Seed deficit risk (0-15)
        from bao.engine import seed_difference
        diff = seed_difference(state, player)
        if diff < 0:
            seed_risk = min(15, abs(diff) * 2)
        else:
            seed_risk = 0

        return min(100, threat_sum + nyumba_risk + mob_risk + seed_risk)


__all__ = ["ThreatDetector"]