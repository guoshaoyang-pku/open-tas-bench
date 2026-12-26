"""
Bao la Kiswahili — Ensemble AI.

EnsembleAI combines multiple BaoAI strategies via voting or weighted
score aggregation. Three voting methods are supported:

    'majority' — each AI independently selects its preferred move; the
        move with the most votes wins (ties broken by first voter).
    'weighted' — each AI scores all candidate moves; weighted sum of
        scores selects the winner.
    'score'    — each AI scores all candidate moves; simple sum (equal
        weight) selects the winner.

Dynamic weight adjustment: after each move, weights are nudged toward
members whose chosen move matched the ensemble's final pick, simulating
reinforcement of well-performing strategies.
"""

from __future__ import annotations

import random
from typing import Dict, List, Optional, Tuple

from bao.board import GameState, Move
from bao.engine import get_valid_moves, execute_move, check_game_over
from bao.config import SOUTH, NORTH, OPPONENT
from bao.ai.base import BaoAI

__all__ = ["EnsembleAI"]


class EnsembleAI(BaoAI):
    """Combine multiple BaoAI instances via voting or weighted scoring."""

    VALID_METHODS = ("majority", "weighted", "score")

    def __init__(self, ais: List[BaoAI], voting_method: str = "weighted",
                 weights: Optional[List[float]] = None,
                 learning_rate: float = 0.05, seed: Optional[int] = None,
                 **kwargs):
        super().__init__(name="Ensemble", **kwargs)
        if not ais:
            raise ValueError("EnsembleAI requires at least one BaoAI instance")
        if voting_method not in self.VALID_METHODS:
            raise ValueError(f"voting_method must be one of {self.VALID_METHODS}")
        self.ais = list(ais)
        self.voting_method = voting_method
        self.learning_rate = learning_rate
        self._rng = random.Random(seed)
        n = len(self.ais)
        # Normalised initial weights
        if weights is not None and len(weights) == n:
            total = sum(weights)
            self.weights = [w / total for w in weights] if total > 0 else [1.0 / n] * n
        else:
            self.weights = [1.0 / n] * n
        self._performance_history: List[Dict] = []

    # ── Move scoring helpers ──────────────────────────────────────────

    def _score_all_moves(self, ai: BaoAI, state: GameState,
                         moves: List[Move], player: str) -> Dict[int, float]:
        """Score each move index using `ai.evaluate` on the resulting state."""
        scores: Dict[int, float] = {}
        for idx, move in enumerate(moves):
            clone = state.clone()
            execute_move(clone, move)
            scores[idx] = ai.evaluate(clone, player)
            self.nodes_evaluated += 1
        return scores

    def _move_key(self, move: Move) -> Tuple:
        """Hashable key for Move comparison."""
        return (move.move_type, move.row, move.col, move.direction,
                move.is_capture, move.safari_choice)

    # ── Voting methods ────────────────────────────────────────────────

    def _vote_majority(self, state: GameState, moves: List[Move]) -> Move:
        """Each AI votes for its preferred move; most votes wins."""
        votes: Dict[Tuple, int] = {}
        vote_moves: Dict[Tuple, Move] = {}
        for ai in self.ais:
            mv = ai.select_move(state)
            self.nodes_evaluated += 1
            if mv is None:
                continue
            key = self._move_key(mv)
            votes[key] = votes.get(key, 0) + 1
            vote_moves[key] = mv
        if not votes:
            return moves[0]
        # Pick highest vote count, tie → random among top
        max_v = max(votes.values())
        top = [vote_moves[k] for k, v in votes.items() if v == max_v]
        return self._rng.choice(top) if len(top) > 1 else top[0]

    def _vote_weighted(self, state: GameState, moves: List[Move]) -> Move:
        """Each AI scores all moves; weighted sum of scores picks winner."""
        player = state.turn
        combined: Dict[int, float] = {i: 0.0 for i in range(len(moves))}
        for ai, w in zip(self.ais, self.weights):
            scores = self._score_all_moves(ai, state, moves, player)
            for idx, sc in scores.items():
                combined[idx] += w * sc
        best_idx = max(combined, key=lambda i: combined[i])
        return moves[best_idx]

    def _vote_score(self, state: GameState, moves: List[Move]) -> Move:
        """Each AI scores all moves; simple sum picks winner."""
        player = state.turn
        combined: Dict[int, float] = {i: 0.0 for i in range(len(moves))}
        for ai in self.ais:
            scores = self._score_all_moves(ai, state, moves, player)
            for idx, sc in scores.items():
                combined[idx] += sc
        best_idx = max(combined, key=lambda i: combined[i])
        return moves[best_idx]

    # ── Dynamic weight adjustment ─────────────────────────────────────

    def _adjust_weights(self, member_moves: List[Optional[Move]],
                        final_move: Move) -> None:
        """Nudge weights toward members that agreed with the final pick."""
        final_key = self._move_key(final_move)
        total = 0.0
        for i, mv in enumerate(member_moves):
            if mv is not None and self._move_key(mv) == final_key:
                self.weights[i] += self.learning_rate
            total += self.weights[i]
        # Renormalise
        if total > 0:
            self.weights = [w / total for w in self.weights]

    def record_performance(self, member_move: Optional[Move],
                           final_move: Move, outcome: float) -> None:
        """Record a performance data point for external analysis."""
        self._performance_history.append({
            "member_move": str(member_move),
            "final_move": str(final_move),
            "outcome": outcome,
            "weights": list(self.weights),
        })

    # ── Public interface ──────────────────────────────────────────────

    def select_move(self, state: GameState) -> Optional[Move]:
        """Select move using the configured voting method."""
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return None
        if self.voting_method == "majority":
            # Collect individual choices for weight adjustment
            member_moves = [ai.select_move(state) for ai in self.ais]
            self.nodes_evaluated += len(member_moves)
            final = self._rng.choice([
                m for m in member_moves if m is not None
            ]) if any(m is not None for m in member_moves) else moves[0]
            # Proper majority vote
            votes: Dict[Tuple, int] = {}
            vote_moves: Dict[Tuple, Move] = {}
            for mv in member_moves:
                if mv is None:
                    continue
                key = self._move_key(mv)
                votes[key] = votes.get(key, 0) + 1
                vote_moves[key] = mv
            if votes:
                max_v = max(votes.values())
                top = [vote_moves[k] for k, v in votes.items() if v == max_v]
                final = self._rng.choice(top) if len(top) > 1 else top[0]
            self._adjust_weights(member_moves, final)
            return final
        elif self.voting_method == "weighted":
            final = self._vote_weighted(state, moves)
            # For weight adjustment, collect each AI's top move
            member_moves = []
            for ai in self.ais:
                scores = self._score_all_moves(ai, state, moves, state.turn)
                top_idx = max(scores, key=lambda i: scores[i]) if scores else 0
                member_moves.append(moves[top_idx])
            self._adjust_weights(member_moves, final)
            return final
        else:  # score
            return self._vote_score(state, moves)

    def reset(self) -> None:
        """Reset all ensemble members and renormalise weights."""
        super().reset()
        n = len(self.ais)
        self.weights = [1.0 / n] * n
        self._performance_history.clear()
        for ai in self.ais:
            ai.reset()