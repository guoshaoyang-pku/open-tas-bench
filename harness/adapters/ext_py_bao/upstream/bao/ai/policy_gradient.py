"""
Bao la Kiswahili — Policy Gradient (REINFORCE) agent (PolicyGradientAI).

Maintains a stochastic policy π(a|s) = softmax(θ · φ(s,a)) over a linear
compatibility feature vector φ(s,a) that describes how well move *a*
fits state *s*.  After each completed episode the policy parameters are
updated via the REINFORCE gradient-ascent rule

    θ ← θ + α G_t ∇_θ log π(a_t | s_t)

where G_t is the (discounted) return from step t.  During play the agent
samples actions from the current policy; a greedy fallback (arg-max) is
available for evaluation.

Parameters persist to / load from a JSON file.
"""

from __future__ import annotations

import json
import math
import os
from typing import Dict, List, Optional, Tuple

from bao.ai.base import BaoAI
from bao.board import GameState, Move
from bao.engine import get_valid_moves, execute_move, is_terminal
from bao.config import (
    SOUTH, NORTH, OPPONENT, NAMUA, MTAJI, PLAYER_INNER_ROW,
)


class PolicyGradientAI(BaoAI):
    """REINFORCE policy-gradient agent with softmax-over-features policy."""

    def __init__(self, alpha: float = 0.01, feature_dim: int = 8,
                 gamma: float = 0.99, policy_file: Optional[str] = None,
                 deterministic: bool = False, **kwargs):
        super().__init__(name="PolicyGradient", **kwargs)
        self.alpha = float(alpha)
        self.gamma = float(gamma)
        self.feature_dim = int(feature_dim)
        self.policy_file = policy_file
        self.deterministic = bool(deterministic)
        # θ[a_type][direction][feature] — action-conditioned parameters
        self.theta: Dict[str, List[float]] = {
            "capture": [0.0] * self.feature_dim,
            "sow":     [0.0] * self.feature_dim,
        }
        # Episode log: list of (features, action_key, log_prob, state_features)
        self._episode_log: List[Tuple[List[float], str, float]] = []
        self._load_policy()

    # ── Feature extraction ────────────────────────────────────────────────

    def action_features(self, state: GameState, move: Move) -> List[float]:
        """φ(s,a): compatibility features for state-action pair."""
        player = state.turn
        opp = OPPONENT[player]
        board = state.board

        my_seeds = board.player_seeds(player)
        opp_seeds = board.player_seeds(opp)
        seed_diff = float(my_seeds - opp_seeds)

        capture_val = float(move.is_capture)
        is_nyumba = float(state.is_nyumba(player, 
                           __import__('bao.config', fromlist=['PLAYER_INNER_ROW']).PLAYER_INNER_ROW[player],
                           move.col) if move.col >= 0 else 0.0)

        # Direction encoding: ccw=1.0, cw=-1.0
        dir_val = 0.0
        if move.direction == "ccw":
            dir_val = 1.0
        elif move.direction == "cw":
            dir_val = -1.0

        phase_val = 1.0 if state.phase == NAMUA else -1.0
        inner_row_seeds = float(board.inner_row_seeds(player))
        mobility = float(len(get_valid_moves(state, player)))

        # Normalised pit column
        pit_col = float(move.col) / 7.0 if move.col >= 0 else 0.5

        return [
            capture_val, is_nyumba, dir_val, phase_val,
            seed_diff / 64.0, inner_row_seeds / 32.0,
            mobility / 16.0, pit_col,
        ][: self.feature_dim]

    @staticmethod
    def _action_key(move: Move) -> str:
        return "capture" if move.is_capture else "sow"

    # ── Policy ────────────────────────────────────────────────────────────

    def policy_logits(self, state: GameState,
                      moves: List[Move]) -> Tuple[List[float], List[List[float]]]:
        """Return (logits, feature_list) for all moves in the state."""
        feats_list = [self.action_features(state, m) for m in moves]
        logits = []
        for move, feats in zip(moves, feats_list):
            key = self._action_key(move)
            w = self.theta[key]
            logits.append(sum(w[i] * feats[i] for i in range(len(w))))
        return logits, feats_list

    def select_distribution(self, state: GameState
                             ) -> Tuple[List[Move], List[float], List[List[float]]]:
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return [], [], []
        logits, feats = self.policy_logits(state, moves)
        m = max(logits)
        exps = [math.exp(l - m) for l in logits]
        total = sum(exps)
        probs = [e / total for e in exps]
        return moves, probs, feats

    def select_move(self, state: GameState) -> Optional[Move]:
        import random

        moves, probs, feats = self.select_distribution(state)
        if not moves:
            return None
        self.nodes_evaluated += 1

        if self.deterministic:
            return moves[max(range(len(probs)), key=lambda i: probs[i])]

        # Sample from policy
        r = random.random()
        cumulative = 0.0
        for move, p in zip(moves, probs):
            cumulative += p
            if r <= cumulative:
                return move
        return moves[-1]

    # ── Learning (REINFORCE) ──────────────────────────────────────────────

    def record_step(self, state: GameState, move: Move,
                    feats: List[float], log_prob: float) -> None:
        """Record a step for end-of-episode update."""
        self._episode_log.append((feats, self._action_key(move), log_prob))

    def compute_log_prob(self, logits: List[float], idx: int) -> float:
        """log π(a|s) from a softmax distribution."""
        m = max(logits)
        exps = [math.exp(l - m) for l in logits]
        total = sum(exps)
        return math.log(exps[idx] / total)

    def finish_episode(self, returns: List[float]) -> None:
        """
        Apply REINFORCE update: θ ← θ + α G_t ∇_θ log π(a_t|s_t).

        `returns` is the discounted return G_t aligned with the episode log.
        """
        for (feats, akey, log_prob), g in zip(self._episode_log, returns):
            w = self.theta[akey]
            # ∇_θ log π = φ(s,a) − Σ π(a'|s) φ(s,a')
            # For simplicity, use the score-function approximation:
            # ∇ log π(a|s) ≈ φ(s,a) - Σ_b π(b|s) φ(s,b)
            # Here we use the simplified gradient: feats (baseline-free).
            for i in range(len(w)):
                w[i] += self.alpha * g * feats[i]
        self._episode_log.clear()

    # ── Persistence ───────────────────────────────────────────────────────

    def save_policy(self) -> None:
        if not self.policy_file:
            return
        d = os.path.dirname(self.policy_file)
        if d:
            os.makedirs(d, exist_ok=True)
        with open(self.policy_file, "w") as f:
            json.dump(self.theta, f, indent=2)

    def _load_policy(self) -> None:
        if not self.policy_file or not os.path.isfile(self.policy_file):
            return
        try:
            with open(self.policy_file, "r") as f:
                data = json.load(f)
            for k in self.theta:
                if k in data and len(data[k]) == self.feature_dim:
                    self.theta[k] = [float(v) for v in data[k]]
        except (json.JSONDecodeError, ValueError, KeyError):
            pass

    def reset(self) -> None:
        super().reset()
        self._episode_log.clear()


__all__ = ["PolicyGradientAI"]