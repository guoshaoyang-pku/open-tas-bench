"""
Bao la Kiswahili — Actor-Critic agent (ActorCriticAI).

Two coupled learned components drive action selection:

    Actor  — stochastic policy π(a|s) = softmax(θ · φ(s,a)) over the
             linear compatibility feature vector φ(s,a).
    Critic — linear value function V(s) = w · x(s) estimating the
             expected return from state *s*.

After each move the agent updates the *critic* first using the temporal-
difference error

    δ = r + γ V(s') − V(s)

then updates the *actor* using δ as the advantage signal:

    θ ← θ + α_actor · δ · ∇_θ log π(a|s)

Move selection during play samples from the softmax policy; a greedy
fallback (arg-max) is available for evaluation via ``deterministic=True``.
Both the actor weights θ and the critic weights w persist to / load from
JSON files for cross-session learning.

Parameters:
    alpha_actor   (float): actor learning rate (default 0.05)
    alpha_critic  (float): critic learning rate (default 0.1)
    gamma         (float): discount factor (default 0.99)
    feature_dim   (int):   dimensionality of φ(s,a) and x(s) (default 8)
    deterministic (bool):  if True, act greedily on the policy
    actor_file    (str):    path to JSON for actor weights
    critic_file   (str):   path to JSON for critic weights
"""

from __future__ import annotations

import json
import math
import os
import random
from typing import Dict, List, Optional, Tuple

from bao.ai.base import BaoAI
from bao.board import GameState, Move
from bao.engine import (
    get_valid_moves, execute_move, count_seeds, is_terminal,
    check_game_over,
)
from bao.config import SOUTH, NORTH, OPPONENT, NAMUA, MTAJI, PLAYER_INNER_ROW


__all__ = ["ActorCriticAI"]


class ActorCriticAI(BaoAI):
    """Actor-Critic agent with a softmax-over-features policy and linear V(s)."""

    def __init__(self, alpha_actor: float = 0.05, alpha_critic: float = 0.1,
                 gamma: float = 0.99, feature_dim: int = 8,
                 deterministic: bool = False,
                 actor_file: Optional[str] = None,
                 critic_file: Optional[str] = None, **kwargs):
        super().__init__(name="ActorCritic", **kwargs)
        self.alpha_actor = float(alpha_actor)
        self.alpha_critic = float(alpha_critic)
        self.gamma = float(gamma)
        self.feature_dim = int(feature_dim)
        self.deterministic = bool(deterministic)
        self.actor_file = actor_file
        self.critic_file = critic_file
        # Actor weights — one weight vector per action class.
        self.theta: Dict[str, List[float]] = {
            "capture": [0.0] * self.feature_dim,
            "sow":     [0.0] * self.feature_dim,
        }
        # Critic weights — single weight vector over state features x(s).
        self.critic_w: List[float] = [0.0] * self.feature_dim
        self._rng = random.Random(kwargs.get("seed"))
        self._load_weights()

    # ── Feature extraction ────────────────────────────────────────────────

    def state_features(self, state: GameState, player: str) -> List[float]:
        """x(s): features for the critic's value function V(s)."""
        opp = OPPONENT[player]
        board = state.board
        seed_diff = float(count_seeds(state, player) - count_seeds(state, opp))
        cap_diff = float(state.captures[player] - state.captures[opp])
        my_moves = float(len(get_valid_moves(state, player)))
        opp_moves = float(len(get_valid_moves(state, opp)))
        mobility = my_moves - opp_moves
        my_nyumba = 1.0 if state.nyumba_status[player] == "functional" else 0.0
        opp_nyumba = 1.0 if state.nyumba_status[opp] == "functional" else 0.0
        nyumba = my_nyumba - opp_nyumba
        inner_ctrl = float(
            board.inner_row_seeds(player) - board.inner_row_seeds(opp)
        )
        phase_val = 1.0 if state.phase == NAMUA else -1.0
        return [
            seed_diff / 64.0,
            cap_diff / 32.0,
            mobility / 16.0,
            nyumba,
            inner_ctrl / 32.0,
            phase_val,
            float(board.player_seeds(player)) / 64.0,
            float(board.player_seeds(opp)) / 64.0,
        ][: self.feature_dim]

    def action_features(self, state: GameState, move: Move) -> List[float]:
        """φ(s,a): compatibility features for the actor's policy."""
        player = state.turn
        opp = OPPONENT[player]
        board = state.board
        capture_val = float(move.is_capture)
        seed_diff = float(count_seeds(state, player) - count_seeds(state, opp))
        dir_val = 0.0
        if move.direction == "ccw":
            dir_val = 1.0
        elif move.direction == "cw":
            dir_val = -1.0
        is_nyumba = 0.0
        if move.move_type == "namua" and move.col >= 0:
            is_nyumba = float(
                state.is_nyumba(player, PLAYER_INNER_ROW[player], move.col)
            )
        phase_val = 1.0 if state.phase == NAMUA else -1.0
        mobility = float(len(get_valid_moves(state, player))) / 16.0
        pit_col = float(move.col) / 7.0 if move.col >= 0 else 0.5
        inner_seeds = float(board.inner_row_seeds(player)) / 32.0
        return [
            capture_val, is_nyumba, dir_val, phase_val,
            seed_diff / 64.0, mobility, pit_col, inner_seeds,
        ][: self.feature_dim]

    @staticmethod
    def _action_key(move: Move) -> str:
        return "capture" if move.is_capture else "sow"

    # ── Critic ─────────────────────────────────────────────────────────────

    def value(self, state: GameState, player: str) -> float:
        """V(s) = w · x(s)."""
        feats = self.state_features(state, player)
        return sum(w * f for w, f in zip(self.critic_w, feats))

    # ── Actor ──────────────────────────────────────────────────────────────

    def _logits(self, state: GameState,
                moves: List[Move]) -> Tuple[List[float], List[List[float]]]:
        feats_list = [self.action_features(state, m) for m in moves]
        logits = []
        for move, feats in zip(moves, feats_list):
            w = self.theta[self._action_key(move)]
            logits.append(sum(w[i] * feats[i] for i in range(len(w))))
        return logits, feats_list

    def _softmax(self, logits: List[float]) -> List[float]:
        m = max(logits)
        exps = [math.exp(l - m) for l in logits]
        total = sum(exps)
        return [e / total for e in exps] if total > 0 else [1.0 / len(logits)] * len(logits)

    # ── Move selection ────────────────────────────────────────────────────

    def select_move(self, state: GameState) -> Optional[Move]:
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return None
        self.nodes_evaluated += 1
        logits, _ = self._logits(state, moves)
        probs = self._softmax(logits)
        if self.deterministic:
            return moves[max(range(len(probs)), key=lambda i: probs[i])]
        r = self._rng.random()
        cumulative = 0.0
        for move, p in zip(moves, probs):
            cumulative += p
            if r <= cumulative:
                return move
        return moves[-1]

    # ── Learning: critic TD update, then actor advantage update ───────────

    def learn(self, state: GameState, move: Move, reward: float,
              next_state: Optional[GameState]) -> None:
        """Update critic with TD error, then update actor using δ as advantage."""
        player = move.player
        x = self.state_features(state, player)
        v_s = sum(w * f for w, f in zip(self.critic_w, x))

        if next_state is None or is_terminal(next_state):
            target = reward
        else:
            v_sp = self.value(next_state, player)
            target = reward + self.gamma * v_sp

        td_error = target - v_s

        # Critic update: w ← w + α_critic · δ · x(s)
        for i in range(len(self.critic_w)):
            self.critic_w[i] += self.alpha_critic * td_error * x[i]

        # Actor update: θ ← θ + α_actor · δ · ∇_θ log π(a|s)
        moves = get_valid_moves(state, player)
        if move not in moves:
            return
        logits, feats_list = self._logits(state, moves)
        probs = self._softmax(logits)
        akey = self._action_key(move)
        idx = moves.index(move)
        w = self.theta[akey]
        phi_sa = feats_list[idx]
        # ∇_θ log π(a|s) = φ(s,a) − Σ_b π(b|s) φ(s,b)
        grad = list(phi_sa)
        for b in range(len(moves)):
            for i in range(len(grad)):
                grad[i] -= probs[b] * feats_list[b][i]
        for i in range(len(w)):
            w[i] += self.alpha_actor * td_error * grad[i]

    def observe(self, state: GameState, move: Move, reward: float,
                next_state: Optional[GameState]) -> None:
        """Public learning hook for a training harness."""
        self.learn(state, move, reward, next_state)

    # ── Persistence ────────────────────────────────────────────────────────

    def save_weights(self) -> None:
        if self.actor_file:
            os.makedirs(os.path.dirname(self.actor_file), exist_ok=True) \
                if os.path.dirname(self.actor_file) else None
            with open(self.actor_file, "w") as f:
                json.dump(self.theta, f, indent=2)
        if self.critic_file:
            os.makedirs(os.path.dirname(self.critic_file), exist_ok=True) \
                if os.path.dirname(self.critic_file) else None
            with open(self.critic_file, "w") as f:
                json.dump(self.critic_w, f, indent=2)

    def _load_weights(self) -> None:
        if self.actor_file and os.path.isfile(self.actor_file):
            try:
                with open(self.actor_file, "r") as f:
                    data = json.load(f)
                for k in self.theta:
                    if k in data and len(data[k]) == self.feature_dim:
                        self.theta[k] = [float(v) for v in data[k]]
            except (json.JSONDecodeError, ValueError, KeyError):
                pass
        if self.critic_file and os.path.isfile(self.critic_file):
            try:
                with open(self.critic_file, "r") as f:
                    data = json.load(f)
                if isinstance(data, list) and len(data) == self.feature_dim:
                    self.critic_w = [float(v) for v in data]
            except (json.JSONDecodeError, ValueError):
                pass

    def reset(self) -> None:
        super().reset()
        self._rng = random.Random(self.kwargs.get("seed"))