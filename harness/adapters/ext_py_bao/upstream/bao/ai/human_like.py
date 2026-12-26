"""
Bao la Kiswahili — Human-like AI with bounded rationality.

HumanLikeAI simulates a human player whose strength is governed by a
``skill_level`` from 1 (beginner) to 10 (expert). The skill level controls:

    - search depth       (1–4, scaled from skill)
    - mistake probability (high at low skill, near-zero at high skill)
    - softmax temperature  (high → noisy / low → sharp)

At each turn the AI evaluates all legal moves, computes a quality score
via shallow minimax, then samples from a softmax of those scores with
the skill-derived temperature. At low skill levels it occasionally
ignores scores entirely and picks uniformly at random.
"""

from __future__ import annotations

import math
import random
from typing import Dict, List, Optional

from bao.board import GameState, Move
from bao.engine import (
    get_valid_moves, execute_move, check_game_over, seed_difference,
    has_capture_available, has_mtaji_capture,
)
from bao.config import SOUTH, NORTH, NAMUA, MTAJI, OPPONENT
from bao.ai.base import BaoAI

__all__ = ["HumanLikeAI"]


class HumanLikeAI(BaoAI):
    """Human-like player with bounded rationality governed by skill_level."""

    def __init__(self, skill_level: int = 5, seed: Optional[int] = None,
                 **kwargs):
        super().__init__(name="HumanLike", **kwargs)
        self.skill_level = max(1, min(10, skill_level))
        self._rng = random.Random(seed)
        self.base_depth = self._depth_from_skill()
        self.mistake_rate = self._mistake_rate_from_skill()
        self.temperature = self._temperature_from_skill()

    # ── Skill-derived parameters ─────────────────────────────────────

    def _depth_from_skill(self) -> int:
        """Map skill 1-10 to search depth 1-4."""
        # 1-2 → 1, 3-4 → 2, 5-7 → 3, 8-10 → 4
        if self.skill_level <= 2:
            return 1
        elif self.skill_level <= 4:
            return 2
        elif self.skill_level <= 7:
            return 3
        return 4

    def _mistake_rate_from_skill(self) -> float:
        """Probability of making a random suboptimal move."""
        # skill 1 → 0.60, skill 10 → 0.01
        return max(0.01, 0.60 - (self.skill_level - 1) * 0.065)

    def _temperature_from_skill(self) -> float:
        """Softmax temperature: high (noisy) at low skill, low (sharp) at high."""
        # skill 1 → 3.0, skill 10 → 0.05
        return max(0.05, 3.0 - (self.skill_level - 1) * 0.327)

    # ── Softmax utilities ─────────────────────────────────────────────

    @staticmethod
    def _softmax(scores: List[float], temperature: float) -> List[float]:
        """Compute softmax probabilities with temperature."""
        if temperature <= 0:
            # Greedy — all weight on the max
            probs = [0.0] * len(scores)
            probs[scores.index(max(scores))] = 1.0
            return probs
        max_s = max(scores)
        exps = [math.exp((s - max_s) / temperature) for s in scores]
        total = sum(exps)
        if total == 0:
            return [1.0 / len(scores)] * len(scores)
        return [e / total for e in exps]

    def _sample(self, moves: List[Move], probs: List[float]) -> Move:
        """Sample a move according to probability distribution."""
        r = self._rng.random()
        cum = 0.0
        for move, p in zip(moves, probs):
            cum += p
            if r <= cum:
                return move
        return moves[-1]

    # ── Move evaluation ───────────────────────────────────────────────

    def _evaluate_move(self, state: GameState, move: Move,
                       player: str) -> float:
        """Evaluate a single move using shallow minimax."""
        clone = state.clone()
        execute_move(clone, move)
        # Check for immediate wins
        w = check_game_over(clone)
        if w == player:
            return 1000.0
        elif w == OPPONENT[player]:
            return -1000.0
        if self.base_depth > 1:
            return self._minimax(clone, self.base_depth - 1,
                                 float("-inf"), float("inf"),
                                 False, player)
        # Depth 1: just evaluate the resulting position
        self.nodes_evaluated += 1
        return float(seed_difference(clone, player))

    def _minimax(self, state: GameState, depth: int, alpha: float,
                 beta: float, maximizing: bool, root_player: str) -> float:
        """Negamax-flavoured minimax with alpha-beta pruning."""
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
                val = self._minimax(clone, depth - 1, alpha, beta,
                                    False, root_player)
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
                val = self._minimax(clone, depth - 1, alpha, beta,
                                    True, root_player)
                best = min(best, val)
                beta = min(beta, val)
                if beta <= alpha:
                    break
            return best

    # ── Public interface ──────────────────────────────────────────────

    def select_move(self, state: GameState) -> Optional[Move]:
        """Select a move with human-like bounded rationality."""
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return None
        if len(moves) == 1:
            return moves[0]

        # Low-skill random blunder
        if self._rng.random() < self.mistake_rate:
            self.nodes_evaluated += 1
            return self._rng.choice(moves)

        player = state.turn
        scores = []
        for move in moves:
            score = self._evaluate_move(state, move, player)
            scores.append(score)

        # Softmax sampling — high skill → sharp, low skill → noisy
        probs = self._softmax(scores, self.temperature)
        return self._sample(moves, probs)

    def reset(self) -> None:
        """Reset internal state and re-derive parameters from skill_level."""
        super().reset()
        self.base_depth = self._depth_from_skill()
        self.mistake_rate = self._mistake_rate_from_skill()
        self.temperature = self._temperature_from_skill()

    def get_stats(self) -> Dict:
        """Augment base stats with skill parameters."""
        stats = super().get_stats()
        stats.update({
            "skill_level": self.skill_level,
            "search_depth": self.base_depth,
            "mistake_rate": round(self.mistake_rate, 3),
            "temperature": round(self.temperature, 3),
        })
        return stats