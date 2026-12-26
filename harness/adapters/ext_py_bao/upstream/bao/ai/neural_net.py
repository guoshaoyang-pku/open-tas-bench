"""
Bao la Kiswahili — Neural network AI.

NeuralNetAI uses a 2-layer MLP (input features → hidden tanh → scalar)
to evaluate game states. A minimax search at configurable depth uses
the network as its leaf evaluator. Weights can be pretrained and
saved/loaded as JSON. Falls back to pure-Python if numpy is absent.

Features (8): seed_diff, capture_diff, mobility, nyumba_status,
inner_control, back_safety, kichwa_control, phase.
"""

from __future__ import annotations

import json
import math
import random
from typing import Dict, List, Optional, Tuple

from bao.board import GameState, Move
from bao.engine import (
    get_valid_moves, execute_move, check_game_over, has_capture_available,
    has_mtaji_capture, seed_difference, count_seeds,
)
from bao.config import (
    SOUTH, NORTH, NAMUA, MTAJI, OPPONENT,
    PLAYER_INNER_ROW, PLAYER_BACK_ROW,
    PLAYER_RIGHT_KICHWA, PLAYER_LEFT_KICHWA,
)
from bao.ai.base import BaoAI

__all__ = ["NeuralNetAI"]

# Optional numpy — graceful fallback to pure Python
try:
    import numpy as _np
    _HAS_NUMPY = True
except ImportError:
    _np = None
    _HAS_NUMPY = False


class NeuralNetAI(BaoAI):
    """Neural-network-evaluated minimax AI for Bao."""

    FEATURE_NAMES = [
        "seed_diff", "capture_diff", "mobility", "nyumba_status",
        "inner_control", "back_safety", "kichwa_control", "phase",
    ]
    INPUT_SIZE = len(FEATURE_NAMES)  # 8

    def __init__(self, hidden_size: int = 16, weights: Optional[Dict] = None,
                 depth: int = 2, seed: Optional[int] = None, **kwargs):
        super().__init__(name="NeuralNet", **kwargs)
        self.hidden_size = hidden_size
        self.depth = max(1, depth)
        self._rng = random.Random(seed)
        if weights is not None:
            self._load_weights(weights)
        else:
            self._init_random_weights()
        if _HAS_NUMPY and _np is not None:
            self._np_W1 = _np.array(self._W1)
            self._np_b1 = _np.array(self._b1)
            self._np_W2 = _np.array(self._W2)
            self._np_b2 = _np.array(self._b2)

    # ── Weight management ──────────────────────────────────────────────

    def _init_random_weights(self) -> None:
        """Xavier-initialise W1, b1, W2, b2."""
        n_in, n_h = self.INPUT_SIZE, self.hidden_size
        l1, l2 = math.sqrt(2.0 / (n_in + n_h)), math.sqrt(2.0 / (n_h + 1))
        self._W1 = [[self._rng.gauss(0, l1) for _ in range(n_in)] for _ in range(n_h)]
        self._b1 = [0.0] * n_h
        self._W2 = [[self._rng.gauss(0, l2)] for _ in range(n_h)]
        self._b2 = [0.0]

    def _load_weights(self, w: Dict) -> None:
        """Load weights dict: {hidden_size, W1, b1, W2, b2}."""
        self.hidden_size = w.get("hidden_size", self.hidden_size)
        self._W1 = [list(r) for r in w["W1"]]
        self._b1 = list(w["b1"])
        w2 = w["W2"]
        self._W2 = [[v] for v in w2[0]] if isinstance(w2[0], list) else [[v] for v in w2]
        self._b2 = list(w["b2"])

    def get_weights(self) -> Dict:
        """Return current weights as a serialisable dict."""
        return {
            "hidden_size": self.hidden_size,
            "W1": self._W1,
            "b1": self._b1,
            "W2": [row[0] for row in self._W2],
            "b2": self._b2,
        }

    def save_weights(self, path: str) -> None:
        """Save weights to a JSON file."""
        with open(path, "w") as f:
            json.dump(self.get_weights(), f)

    def load_weights(self, path: str) -> None:
        """Load weights from a JSON file."""
        with open(path, "r") as f:
            self._load_weights(json.load(f))

    # ── Feature extraction ────────────────────────────────────────────

    def extract_features(self, state: GameState, player: str) -> List[float]:
        """Extract the 8-element feature vector for `player`."""
        opp = OPPONENT[player]
        b = state.board
        seed_diff = float(seed_difference(state, player)) / 64.0
        cap_diff = float(state.captures[player] - state.captures[opp]) / 32.0
        my_moves = len(get_valid_moves(state, player))
        opp_moves = len(get_valid_moves(state, opp))
        mobility = float(my_moves - opp_moves) / 16.0
        nyumba = (1.0 if state.nyumba_status[player] == "functional" else 0.0) - \
                 (1.0 if state.nyumba_status[opp] == "functional" else 0.0)
        inner = float(b.inner_row_seeds(player) - b.inner_row_seeds(opp)) / 32.0
        back = float(b.back_row_seeds(player) - b.back_row_seeds(opp)) / 32.0
        ir_p, ir_o = PLAYER_INNER_ROW[player], PLAYER_INNER_ROW[opp]
        rk_p = b.get(ir_p, PLAYER_RIGHT_KICHWA[player]) + b.get(ir_p, PLAYER_LEFT_KICHWA[player])
        rk_o = b.get(ir_o, PLAYER_RIGHT_KICHWA[opp]) + b.get(ir_o, PLAYER_LEFT_KICHWA[opp])
        kichwa = float(rk_p - rk_o) / 16.0
        phase = 0.0 if state.phase == NAMUA else 1.0
        return [seed_diff, cap_diff, mobility, nyumba, inner, back, kichwa, phase]

    # ── Forward pass ──────────────────────────────────────────────────

    def _forward_py(self, features: List[float]) -> float:
        """Pure-Python forward pass: input → tanh(hidden) → scalar."""
        h = [math.tanh(self._b1[j] + sum(self._W1[j][i] * features[i]
                      for i in range(self.INPUT_SIZE))) for j in range(self.hidden_size)]
        return self._b2[0] + sum(self._W2[j][0] * h[j] for j in range(self.hidden_size))

    def _forward_np(self, features) -> float:
        """Numpy forward pass."""
        assert _np is not None  # guarded by _HAS_NUMPY at call site
        h = _np.tanh(self._np_W1 @ _np.array(features) + self._np_b1)
        out = float(self._np_W2.T @ h + self._np_b2[0])
        return out

    def forward(self, features: List[float]) -> float:
        """Evaluate the feature vector through the MLP."""
        if _HAS_NUMPY and _np is not None:
            return self._forward_np(features)
        return self._forward_py(features)

    # ── Evaluation + search ───────────────────────────────────────────

    def evaluate(self, state: GameState, player: str) -> float:
        """Evaluate state from `player`'s perspective using the NN."""
        w = check_game_over(state)
        if w is not None:
            return 1000.0 if w == player else (-1000.0 if w == OPPONENT[player] else 0.0)
        self.nodes_evaluated += 1
        return self.forward(self.extract_features(state, player))

    def _minimax(self, state, depth, alpha, beta, maximizing, root_player):
        """Negamax-flavoured minimax with alpha-beta pruning."""
        w = check_game_over(state)
        if w is not None or depth == 0:
            return self.evaluate(state, root_player)
        self.nodes_evaluated += 1
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return -1000.0 if maximizing else 1000.0
        best = float("-inf") if maximizing else float("inf")
        for move in moves:
            clone = state.clone()
            execute_move(clone, move)
            val = self._minimax(clone, depth - 1, alpha, beta, not maximizing, root_player)
            best = max(best, val) if maximizing else min(best, val)
            if maximizing:
                alpha = max(alpha, val)
            else:
                beta = min(beta, val)
            if beta <= alpha:
                break
        return best

    def select_move(self, state: GameState) -> Optional[Move]:
        """Run minimax search with NN evaluation and return best move."""
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return None
        player = state.turn
        best_move, best_score = moves[0], float("-inf")
        alpha, beta = float("-inf"), float("inf")
        for move in moves:
            clone = state.clone()
            execute_move(clone, move)
            score = self._minimax(clone, self.depth - 1, alpha, beta, False, player)
            if score > best_score:
                best_score, best_move = score, move
            alpha = max(alpha, best_score)
        return best_move