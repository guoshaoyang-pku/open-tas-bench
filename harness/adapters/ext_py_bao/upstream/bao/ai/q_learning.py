"""
Bao la Kiswahili — Q-learning agent (QLearningAI).

Tabular Q-learning with epsilon-greedy action selection.  States are
hashed via board.state_key(); actions are indexed by their position in
get_valid_moves().  The Q-table is a nested dict

    Q: dict[state_key][action_index] -> float

updated by the standard rule

    Q[s][a] ← Q[s][a] + α (r + γ max_a' Q[s'][a'] − Q[s][a])

The table persists to / loads from a JSON file for cross-session learning.
Move selection explores with probability ε, otherwise greedily.
"""

from __future__ import annotations

import json
import os
from typing import Dict, List, Optional

from bao.ai.base import BaoAI
from bao.board import GameState, Move, state_key
from bao.engine import (
    get_valid_moves, execute_move, is_terminal, check_game_over,
)
from bao.config import SOUTH, NORTH


class QLearningAI(BaoAI):
    """Tabular Q-learning agent with epsilon-greedy selection."""

    def __init__(self, alpha: float = 0.1, gamma: float = 0.9,
                 epsilon: float = 0.1, q_file: Optional[str] = None,
                 **kwargs):
        super().__init__(name="QLearning", **kwargs)
        self.alpha = float(alpha)
        self.gamma = float(gamma)
        self.epsilon = float(epsilon)
        self.q_file = q_file
        # Q[state_key_str][action_index_str] -> float (JSON-friendly keys)
        self.q_table: Dict[str, Dict[str, float]] = {}
        self._last_key: Optional[str] = None
        self._last_action: Optional[int] = None
        self._load_q()

    # ── Helpers ───────────────────────────────────────────────────────────

    @staticmethod
    def _state_str(state: GameState) -> str:
        return repr(state_key(state))

    def _get_qs(self, skey: str, n_actions: int) -> List[float]:
        """Return Q-values for all actions in state `skey`."""
        row = self.q_table.get(skey, {})
        return [row.get(str(a), 0.0) for a in range(n_actions)]

    def _max_q(self, skey: str, n_actions: int) -> float:
        if n_actions == 0:
            return 0.0
        return max(self._get_qs(skey, n_actions))

    # ── Learning ──────────────────────────────────────────────────────────

    def learn(self, state: GameState, action: int, reward: float,
              next_state: Optional[GameState]) -> None:
        """Apply the Q-learning update for a single transition."""
        skey = self._state_str(state)
        qs = self.q_table.setdefault(skey, {})
        q_sa = qs.get(str(action), 0.0)

        if next_state is None or is_terminal(next_state):
            target = reward
        else:
            next_key = self._state_str(next_state)
            n_next = len(get_valid_moves(next_state, next_state.turn))
            target = reward + self.gamma * self._max_q(next_key, n_next)

        qs[str(action)] = q_sa + self.alpha * (target - q_sa)

    def observe(self, state: GameState, action: int, reward: float,
                next_state: Optional[GameState]) -> None:
        """Public hook for a training harness."""
        self.learn(state, action, reward, next_state)

    # ── Move selection ───────────────────────────────────────────────────

    def select_move(self, state: GameState) -> Optional[Move]:
        import random

        moves = get_valid_moves(state, state.turn)
        if not moves:
            return None

        skey = self._state_str(state)
        n = len(moves)
        self.nodes_evaluated += 1

        if random.random() < self.epsilon:
            return random.choice(moves)

        qs = self._get_qs(skey, n)
        best_idx = 0
        best_q = float("-inf")
        for i, q in enumerate(qs):
            if q > best_q:
                best_q = q
                best_idx = i
        return moves[best_idx]

    # ── Persistence ───────────────────────────────────────────────────────

    def save_q(self) -> None:
        if not self.q_file:
            return
        d = os.path.dirname(self.q_file)
        if d:
            os.makedirs(d, exist_ok=True)
        with open(self.q_file, "w") as f:
            json.dump(self.q_table, f)

    def _load_q(self) -> None:
        if not self.q_file or not os.path.isfile(self.q_file):
            return
        try:
            with open(self.q_file, "r") as f:
                self.q_table = json.load(f)
        except (json.JSONDecodeError, ValueError):
            self.q_table = {}

    def reset(self) -> None:
        super().reset()
        self._last_key = None
        self._last_action = None


__all__ = ["QLearningAI"]