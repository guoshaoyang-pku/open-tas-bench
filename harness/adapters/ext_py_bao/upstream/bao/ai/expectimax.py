"""
Bao la Kiswahili — Expectimax AI.

Expectimax search models the opponent as a *stochastic* agent rather than
an optimal minimizer.  Instead of taking the min over opponent responses
at chance nodes, it takes a probability-weighted average according to an
``opponent_model``.

Two built-in models:
    - "uniform"   (default): every legal opponent move is equally likely.
    - "capture"  : moves that capture are weighted higher (opponent is
                   biased toward capturing), reflecting an aggressive but
                   imperfect human player.

A callable can also be supplied as ``opponent_model`` — it receives
(state, moves) and returns a list of probability weights (will be
normalized).

This is useful when the opponent's behaviour is uncertain (e.g. human
players, or weak bots that do not always play the optimal move).
"""

from __future__ import annotations

import time
from typing import Callable, Dict, List, Optional, Sequence, Tuple, Union

from bao.ai.base import BaoAI
from bao.ai.minimax import MinimaxAI
from bao.board import GameState, Move
from bao.engine import (
    execute_move, get_valid_moves, is_terminal,
)
from bao.config import OPPONENT


__all__ = ["ExpectimaxAI"]

OpponentModel = Union[str, Callable[[GameState, List[Move]], List[float]]]


class ExpectimaxAI(BaoAI):
    """Expectimax search with a stochastic opponent model."""

    def __init__(self, depth: int = 3, time_limit: Optional[float] = None,
                 opponent_model: OpponentModel = "uniform",
                 use_iterative_deepening: bool = False, **kwargs):
        super().__init__(name="Expectimax", **kwargs)
        self.depth = depth
        self.time_limit = time_limit
        self.opponent_model = opponent_model
        self.use_iterative_deepening = use_iterative_deepening
        # Reuse MinimaxAI's weighted evaluate() for leaf evaluation.
        self._evaluator = MinimaxAI(depth=depth, time_limit=time_limit,
                                    use_iterative_deepening=False, **kwargs)
        self._deadline: Optional[float] = None

    # ─── public interface ──────────────────────────────────────────────

    def select_move(self, state: GameState) -> Optional[Move]:
        self.nodes_evaluated = 0
        self._evaluator.nodes_evaluated = 0
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return None
        if len(moves) == 1:
            return moves[0]

        player = state.turn
        if self.use_iterative_deepening or self.time_limit:
            return self._iterative_deepening(state, moves, player)
        return self._expectimax_root(state, moves, player, self.depth)

    def evaluate(self, state: GameState, player: str) -> float:
        return self._evaluator.evaluate(state, player)

    # ─── opponent model ────────────────────────────────────────────────

    def _opponent_weights(self, state: GameState,
                           moves: List[Move]) -> List[float]:
        """
        Return a probability weight for each opponent move (not necessarily
        normalized — we normalize at the call site).
        """
        model = self.opponent_model
        if callable(model):
            weights = list(model(state, moves))
        elif model == "uniform":
            weights = [1.0] * len(moves)
        elif model == "capture":
            weights = []
            for m in moves:
                # Captures get a weight boost; nyumba moves slightly less.
                w = 3.0 if m.is_capture else 1.0
                weights.append(w)
        else:
            # Unknown model string → fall back to uniform.
            weights = [1.0] * len(moves)

        total = sum(weights)
        if total <= 0:
            return [1.0 / len(moves)] * len(moves)
        return [w / total for w in weights]

    # ─── expectimax root ──────────────────────────────────────────────

    def _expectimax_root(self, state: GameState, moves: List[Move],
                         player: str, depth: int) -> Optional[Move]:
        """Search the root (max node) and return the best Move."""
        best_move: Optional[Move] = None
        best_score = float("-inf")
        for move in moves:
            if self._deadline is not None and time.time() > self._deadline:
                break
            clone = state.clone()
            execute_move(clone, move)
            self.nodes_evaluated += 1
            score = self._expectimax(clone, depth - 1, player)
            if score > best_score:
                best_score = score
                best_move = move
        return best_move

    # ─── recursive expectimax ─────────────────────────────────────────

    def _expectimax(self, state: GameState, depth: int,
                    root_player: str) -> float:
        """
        Recursive expectimax.

        - At the root-player's turn (max node): take the max over children.
        - At the opponent's turn (chance node): take the probability-weighted
          average of children according to the opponent model.
        - At depth 0 or terminal: evaluate.
        """
        if self._deadline is not None and time.time() > self._deadline:
            return self._evaluator.evaluate(state, root_player)

        if depth <= 0 or is_terminal(state):
            self.nodes_evaluated += 1
            return self._evaluator.evaluate(state, root_player)

        moves = get_valid_moves(state, state.turn)
        if not moves:
            self.nodes_evaluated += 1
            return self._evaluator.evaluate(state, root_player)

        # Max node — root player maximizes.
        if state.turn == root_player:
            value = float("-inf")
            for move in moves:
                clone = state.clone()
                execute_move(clone, move)
                self.nodes_evaluated += 1
                value = max(value, self._expectimax(clone, depth - 1,
                                                     root_player))
            return value

        # Chance node — opponent is stochastic.
        weights = self._opponent_weights(state, moves)
        expected = 0.0
        for move, w in zip(moves, weights):
            if w == 0.0:
                continue
            clone = state.clone()
            execute_move(clone, move)
            self.nodes_evaluated += 1
            expected += w * self._expectimax(clone, depth - 1, root_player)
        return expected

    # ─── iterative deepening ──────────────────────────────────────────

    def _iterative_deepening(self, state: GameState, moves: List[Move],
                             player: str) -> Optional[Move]:
        if self.time_limit is not None:
            self._deadline = time.time() + self.time_limit
        else:
            self._deadline = None

        best_move = moves[0]
        max_depth = self.depth if self.depth > 0 else 1
        for d in range(1, max_depth + 1):
            move = self._expectimax_root(state, moves, player, d)
            if move is not None:
                best_move = move
            if self._deadline is not None and time.time() > self._deadline:
                break
        self._deadline = None
        # Merge child evaluator node count.
        self.nodes_evaluated += self._evaluator.nodes_evaluated
        return best_move