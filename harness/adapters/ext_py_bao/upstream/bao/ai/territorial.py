"""
Bao la Kiswahili — Territorial AI.

Strategy:
    TerritorialAI focuses on controlling territory across the board. It
    divides the board into four strategic zones and scores moves based on
    seed density in favorable zones:

        kichwa zone  — kichwa corners and adjacent kimbi pits
        kimbi zone   — flanking pits next to the kichwa
        central zone — the four middle columns (flexible)
        nyumba zone  — the nyumba pit and its immediate neighbors

    In the namua phase, the AI prefers placing seeds in the central zone
    for flexibility. In the mtaji phase, it focuses on controlling the
    kichwa edges, which are entry points for capture sowing.
"""

from __future__ import annotations

from typing import Dict, List, Optional, Set, Tuple

from bao.ai.base import BaoAI
from bao.board import GameState, Move
from bao.engine import (
    get_valid_moves,
    execute_move,
    is_marker,
    seed_difference,
)
from bao.config import (
    SOUTH,
    NORTH,
    NAMUA,
    MTAJI,
    OPPONENT,
    PLAYER_INNER_ROW,
    PLAYER_BACK_ROW,
    PLAYER_NYUMBA_COL,
    PLAYER_RIGHT_KICHWA,
    PLAYER_LEFT_KICHWA,
    PLAYER_RIGHT_KIMBI,
    PLAYER_LEFT_KIMBI,
    PLAYER_KIMBI,
    SOUTH_CENTRAL,
    NORTH_CENTRAL,
    COLS,
    opponent_inner_row,
)

__all__ = ["TerritorialAI"]


# ─── Zone definitions ───────────────────────────────────────────────────────

def _kichwa_cols(player: str) -> Set[int]:
    """The two kichwa corner columns for a player."""
    return {PLAYER_RIGHT_KICHWA[player], PLAYER_LEFT_KICHWA[player]}

def _kimbi_cols(player: str) -> Set[int]:
    """The kimbi flanking columns (excluding the kichwa itself)."""
    return (PLAYER_RIGHT_KIMBI[player] | PLAYER_LEFT_KIMBI[player]) - _kichwa_cols(player)

def _central_cols(player: str) -> Set[int]:
    """The four central columns."""
    return set(SOUTH_CENTRAL) if player == SOUTH else set(NORTH_CENTRAL)

def _nyumba_cols(player: str) -> Set[int]:
    """The nyumba column and its immediate neighbors."""
    nyumba = PLAYER_NYUMBA_COL[player]
    neighbors = {nyumba}
    if nyumba - 1 >= 0:
        neighbors.add(nyumba - 1)
    if nyumba + 1 < COLS:
        neighbors.add(nyumba + 1)
    return neighbors


_DEFAULT_ZONE_WEIGHTS: Dict[str, float] = {
    "kichwa_zone": 3.0,
    "kimbi_zone": 2.0,
    "central_zone": 2.5,
    "nyumba_zone": 1.5,
}


class TerritorialAI(BaoAI):
    """
    Territory-focused AI that scores moves by seed density in zones.

    Zone weights are configurable via **kwargs. In namua the AI biases
    toward the central zone; in mtaji toward the kichwa edges.
    """

    def __init__(self, **kwargs):
        """
        Keyword arguments (all optional):
            kichwa_zone:  weight for kichwa corner control.
            kimbi_zone:   weight for kimbi flank control.
            central_zone: weight for central column control.
            nyumba_zone:  weight for nyumba-area control.
        """
        super().__init__(name="Territorial", **kwargs)
        self._zone_weights: Dict[str, float] = dict(_DEFAULT_ZONE_WEIGHTS)
        for key in _DEFAULT_ZONE_WEIGHTS:
            if key in kwargs:
                self._zone_weights[key] = float(kwargs[key])

    def select_move(self, state: GameState) -> Optional[Move]:
        """
        Evaluate all valid moves by territorial score and pick the best.
        Returns None if no moves exist.
        """
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return None

        player = state.turn
        best_move: Optional[Move] = None
        best_score = float("-inf")

        for move in moves:
            self.nodes_evaluated += 1
            clone = state.clone()
            result = execute_move(clone, move)
            score = self._evaluate_territory(clone, player, state.phase)
            # Small bonus for captures (territory + opportunism)
            score += result.seeds_captured * 0.5
            if score > best_score:
                best_score = score
                best_move = move

        return best_move

    # ─── Territorial evaluation ─────────────────────────────────────────

    def _evaluate_territory(
        self, state: GameState, player: str, phase: str
    ) -> float:
        """
        Score the board from `player`'s perspective based on seed
        density in favorable zones. Phase-dependent weighting shifts
        emphasis between central (namua) and kichwa (mtaji).
        """
        w = dict(self._zone_weights)

        # Phase-dependent emphasis shift
        if phase == NAMUA:
            # Namua: prefer central zone for flexibility
            w["central_zone"] *= 1.5
        else:
            # Mtaji: prefer kichwa edges for capture control
            w["kichwa_zone"] *= 1.5

        kichwa = self._zone_seed_count(state, player, _kichwa_cols(player))
        kimbi = self._zone_seed_count(state, player, _kimbi_cols(player))
        central = self._zone_seed_count(state, player, _central_cols(player))
        nyumba = self._zone_seed_count(state, player, _nyumba_cols(player))

        # Opponent zone counts (to compute net control)
        opp = OPPONENT[player]
        opp_kichwa = self._zone_seed_count(state, opp, _kichwa_cols(opp))
        opp_kimbi = self._zone_seed_count(state, opp, _kimbi_cols(opp))
        opp_central = self._zone_seed_count(state, opp, _central_cols(opp))
        opp_nyumba = self._zone_seed_count(state, opp, _nyumba_cols(opp))

        score = (
            w["kichwa_zone"] * (kichwa - opp_kichwa)
            + w["kimbi_zone"] * (kimbi - opp_kimbi)
            + w["central_zone"] * (central - opp_central)
            + w["nyumba_zone"] * (nyumba - opp_nyumba)
        )

        # Add raw seed difference as a baseline
        score += seed_difference(state, player) * 0.3
        return score

    # ─── Zone helpers ───────────────────────────────────────────────────

    def _zone_seed_count(
        self, state: GameState, player: str, cols: Set[int]
    ) -> int:
        """Count total seeds in `player`'s rows at the given columns."""
        inner_row = PLAYER_INNER_ROW[player]
        back_row = PLAYER_BACK_ROW[player]
        total = 0
        for c in cols:
            total += state.board.get(inner_row, c)
            total += state.board.get(back_row, c)
        return total

    @property
    def name(self) -> str:
        return "Territorial"