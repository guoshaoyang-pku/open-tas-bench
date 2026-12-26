"""
Bao la Kiswahili — Temporal Difference learning agent (TDAI).

TD(0) value-function learner: maintains a linear value approximation
V(s) = w · features(s) and updates weights after each move via

    w ← w + α (r + γ V(s') − V(s)) features(s)

Features (from the perspective of the player to move):
    seed_diff       — net seed difference (player − opponent)
    capture_diff    — net capture difference (player − opponent)
    mobility_diff   — net legal-move-count difference
    nyumba_diff     — net functional-nyumba advantage
    inner_control   — net inner-row seed control

Weights persist to / load from a JSON file so learning survives across
sessions.  Move selection is one-ply greedy on V(s').
"""

from __future__ import annotations

import json
import os
from typing import Dict, List, Optional

from bao.ai.base import BaoAI
from bao.board import GameState, Move
from bao.engine import (
    get_valid_moves, execute_move, count_seeds, seed_difference,
    is_terminal,
)
from bao.config import SOUTH, NORTH, OPPONENT


FEATURE_NAMES = [
    "seed_diff",
    "capture_diff",
    "mobility_diff",
    "nyumba_diff",
    "inner_control",
]


class TDAI(BaoAI):
    """Temporal-Difference learning agent with a linear value function."""

    def __init__(self, alpha: float = 0.1, gamma: float = 0.9,
                 weights_file: Optional[str] = None, **kwargs):
        super().__init__(name="TD", **kwargs)
        self.alpha = float(alpha)
        self.gamma = float(gamma)
        self.weights_file = weights_file
        self.weights: Dict[str, float] = {n: 0.0 for n in FEATURE_NAMES}
        self._last_state: Optional[GameState] = None
        self._load_weights()

    # ── Feature extraction ────────────────────────────────────────────────

    def extract_features(self, state: GameState, player: str) -> Dict[str, float]:
        opp = OPPONENT[player]
        board = state.board

        my_seeds = count_seeds(state, player)
        opp_seeds = count_seeds(state, opp)
        seed_diff = float(my_seeds - opp_seeds)

        capture_diff = float(state.captures[player] - state.captures[opp])

        my_moves = len(get_valid_moves(state, player))
        # Turn-based: opponent's move count from the same state is a
        # light proxy for mobility; computing it precisely would require
        # a turn swap, so we estimate with a shallow heuristic.
        opp_moves = len(get_valid_moves(state, opp))
        mobility_diff = float(my_moves - opp_moves)

        my_nyumba = 1.0 if state.nyumba_status[player] == "functional" else 0.0
        opp_nyumba = 1.0 if state.nyumba_status[opp] == "functional" else 0.0
        nyumba_diff = my_nyumba - opp_nyumba

        inner_control = float(
            board.inner_row_seeds(player) - board.inner_row_seeds(opp)
        )

        return {
            "seed_diff": seed_diff,
            "capture_diff": capture_diff,
            "mobility_diff": mobility_diff,
            "nyumba_diff": nyumba_diff,
            "inner_control": inner_control,
        }

    def value(self, features: Dict[str, float]) -> float:
        """V(s) = w · features(s)."""
        return sum(self.weights[n] * features[n] for n in FEATURE_NAMES)

    # ── Learning ──────────────────────────────────────────────────────────

    def learn(self, state: GameState, player: str, reward: float,
              next_state: Optional[GameState]) -> None:
        """Apply TD(0) update using the transition state→next_state."""
        features = self.extract_features(state, player)
        v_s = self.value(features)

        if next_state is None or is_terminal(next_state):
            target = reward
        else:
            next_features = self.extract_features(next_state, player)
            v_sp = self.value(next_features)
            target = reward + self.gamma * v_sp

        td_error = target - v_s
        for n in FEATURE_NAMES:
            self.weights[n] += self.alpha * td_error * features[n]

    def observe(self, state: GameState, player: str, reward: float,
                next_state: Optional[GameState]) -> None:
        """Public learning hook for a training harness to call."""
        self.learn(state, player, reward, next_state)

    # ── Move selection ───────────────────────────────────────────────────

    def select_move(self, state: GameState) -> Optional[Move]:
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return None

        player = state.turn
        self._last_state = state.clone()

        best_move: Optional[Move] = None
        best_value = float("-inf")

        for move in moves:
            clone = state.clone()
            execute_move(clone, move)
            self.nodes_evaluated += 1
            features = self.extract_features(clone, player)
            v = self.value(features)
            if v > best_value:
                best_value = v
                best_move = move

        return best_move

    # ── Persistence ───────────────────────────────────────────────────────

    def save_weights(self) -> None:
        if not self.weights_file:
            return
        os.makedirs(os.path.dirname(self.weights_file), exist_ok=True) \
            if os.path.dirname(self.weights_file) else None
        with open(self.weights_file, "w") as f:
            json.dump(self.weights, f, indent=2)

    def _load_weights(self) -> None:
        if not self.weights_file or not os.path.isfile(self.weights_file):
            return
        try:
            with open(self.weights_file, "r") as f:
                data = json.load(f)
            for n in FEATURE_NAMES:
                if n in data:
                    self.weights[n] = float(data[n])
        except (json.JSONDecodeError, ValueError):
            pass

    def reset(self) -> None:
        super().reset()
        self._last_state = None


__all__ = ["TDAI"]