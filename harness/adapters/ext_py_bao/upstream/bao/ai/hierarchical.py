"""
Bao la Kiswahili — Hierarchical (phase-aware) AI.

HierarchicalAI delegates to different BaoAI strategies depending on
the current game phase:

    Namua phase   — positional / nyumba-preserving strategy
    Early mtaji   — aggressive capture-seeking strategy
    Late endgame  — deep-search endgame solver

Phase boundaries are determined by:
    - phase == 'namua'                          → namua strategy
    - phase == 'mtaji' and seeds_on_board > 20  → early-mtaji strategy
    - phase == 'mtaji' and seeds_on_board <= 20 → endgame strategy

If no strategy is mapped for a phase, the AI falls back to an internal
minimax search with the base evaluate() function.
"""

from __future__ import annotations

from typing import Dict, Optional

from bao.board import GameState, Move
from bao.engine import (
    get_valid_moves, execute_move, check_game_over, seed_difference,
    has_capture_available, has_mtaji_capture,
)
from bao.config import SOUTH, NORTH, NAMUA, MTAJI, OPPONENT
from bao.ai.base import BaoAI

__all__ = ["HierarchicalAI"]

# Seed-count threshold separating early-mtaji from late-endgame
ENDGAME_SEED_THRESHOLD = 20


class HierarchicalAI(BaoAI):
    """Multi-phase AI that switches strategy by game stage."""

    def __init__(self,
                 namua_strategy: Optional[BaoAI] = None,
                 early_mtaji_strategy: Optional[BaoAI] = None,
                 endgame_strategy: Optional[BaoAI] = None,
                 fallback_depth: int = 3,
                 seed: Optional[int] = None,
                 **kwargs):
        super().__init__(name="Hierarchical", **kwargs)
        self.strategies: Dict[str, Optional[BaoAI]] = {
            "namua": namua_strategy,
            "early_mtaji": early_mtaji_strategy,
            "endgame": endgame_strategy,
        }
        self.fallback_depth = max(1, fallback_depth)
        self._phase_used: str = ""

    # ── Phase detection ──────────────────────────────────────────────

    def detect_phase(self, state: GameState) -> str:
        """Return the current phase key: 'namua', 'early_mtaji', or 'endgame'."""
        if state.phase == NAMUA:
            return "namua"
        # Mtaji phase: subdivide by remaining seeds
        total = state.board.total_seeds()
        if total > ENDGAME_SEED_THRESHOLD:
            return "early_mtaji"
        return "endgame"

    def current_strategy(self, state: GameState) -> Optional[BaoAI]:
        """Return the strategy mapped for the detected phase, or None."""
        phase = self.detect_phase(state)
        self._phase_used = phase
        return self.strategies.get(phase)

    # ── Fallback minimax ──────────────────────────────────────────────

    def _minimax(self, state: GameState, depth: int, alpha: float,
                 beta: float, maximizing: bool, root_player: str) -> float:
        """Internal minimax used when no phase strategy is mapped."""
        w = check_game_over(state)
        if w is not None:
            if w == root_player:
                return 1000.0
            elif w == OPPONENT[root_player]:
                return -1000.0
            return 0.0
        if depth == 0:
            self.nodes_evaluated += 1
            return float(seed_difference(state, root_player))
        self.nodes_evaluated += 1
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return -1000.0 if maximizing else 1000.0
        if maximizing:
            best = float("-inf")
            for move in moves:
                clone = state.clone()
                execute_move(clone, move)
                val = self._minimax(clone, depth - 1, alpha, beta, False, root_player)
                best = max(best, val)
                alpha = max(alpha, val)
                if beta <= alpha:
                    break
            return best
        else:
            best = float("inf")
            for move in moves:
                clone = state.clone()
                execute_move(clone, move)
                val = self._minimax(clone, depth - 1, alpha, beta, True, root_player)
                best = min(best, val)
                beta = min(beta, val)
                if beta <= alpha:
                    break
            return best

    def _fallback_select(self, state: GameState) -> Optional[Move]:
        """Fallback minimax move selection."""
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return None
        player = state.turn
        best_move = moves[0]
        best_score = float("-inf")
        alpha, beta = float("-inf"), float("inf")
        for move in moves:
            clone = state.clone()
            execute_move(clone, move)
            score = self._minimax(clone, self.fallback_depth - 1,
                                   alpha, beta, False, player)
            if score > best_score:
                best_score = score
                best_move = move
            alpha = max(alpha, best_score)
        return best_move

    # ── Public interface ──────────────────────────────────────────────

    def select_move(self, state: GameState) -> Optional[Move]:
        """Select move using the phase-appropriate strategy or fallback."""
        strategy = self.current_strategy(state)
        if strategy is not None:
            move = strategy.select_move(state)
            self.nodes_evaluated += strategy.nodes_evaluated
            if move is not None:
                return move
        return self._fallback_select(state)

    @property
    def phase_used(self) -> str:
        """Name of the phase strategy used in the last select_move call."""
        return self._phase_used

    def reset(self) -> None:
        """Reset all sub-strategies."""
        super().reset()
        self._phase_used = ""
        for s in self.strategies.values():
            if s is not None:
                s.reset()

    def get_stats(self) -> Dict:
        """Augment base stats with the last phase used."""
        stats = super().get_stats()
        stats["phase_used"] = self._phase_used
        return stats