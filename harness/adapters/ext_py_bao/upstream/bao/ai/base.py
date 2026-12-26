"""
Bao la Kiswahili — AI base class.

All AI strategy modules inherit from BaoAI. The base class provides:
    - A common interface (select_move, evaluate)
    - Utility methods for game analysis
    - Optional transposition table support
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Dict, List, Optional, Tuple
import time

from bao.board import GameState, Move, MoveResult
from bao.engine import get_valid_moves, execute_move, check_game_over
from bao.config import SOUTH, NORTH, OPPONENT


class BaoAI(ABC):
    """
    Abstract base class for all Bao AI strategies.

    Subclasses must implement:
        - select_move(state) -> Move: choose the best move
        - name() -> str: return strategy name

    Optional overrides:
        - evaluate(state, player) -> float: positional evaluation
        - reset(): reset any internal state between games
    """

    def __init__(self, name: str = "Base", **kwargs):
        self._name = name
        self.kwargs = kwargs
        self.nodes_evaluated = 0
        self.time_spent = 0.0

    @abstractmethod
    def select_move(self, state: GameState) -> Optional[Move]:
        """Choose the best move for the current player. Return None if no moves."""
        pass

    def evaluate(self, state: GameState, player: str) -> float:
        """
        Evaluate the game state from `player`'s perspective.
        Positive = good for player, negative = good for opponent.
        Default: seed difference. Override for richer evaluation.
        """
        from bao.engine import seed_difference
        return float(seed_difference(state, player))

    @property
    def name(self) -> str:
        return self._name

    def reset(self) -> None:
        """Reset internal state for a new game."""
        self.nodes_evaluated = 0
        self.time_spent = 0.0

    def get_stats(self) -> Dict:
        """Return performance statistics."""
        return {
            "name": self._name,
            "nodes_evaluated": self.nodes_evaluated,
            "time_spent": round(self.time_spent, 3),
        }

    def time_move(self, fn, *args, **kwargs):
        """Time a function call and update stats."""
        start = time.time()
        result = fn(*args, **kwargs)
        self.time_spent += time.time() - start
        return result


class RandomAI(BaoAI):
    """Simplest AI — picks a random valid move."""

    def __init__(self, **kwargs):
        super().__init__(name="Random", **kwargs)
        import random
        self._rng = random.Random(kwargs.get("seed"))

    def select_move(self, state: GameState) -> Optional[Move]:
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return None
        return self._rng.choice(moves)

    @property
    def name(self) -> str:
        return "Random"


class GreedyAI(BaoAI):
    """Greedy AI — picks the move that maximizes immediate seed gain."""

    def __init__(self, **kwargs):
        super().__init__(name="Greedy", **kwargs)

    def select_move(self, state: GameState) -> Optional[Move]:
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return None

        best_move = None
        best_score = float("-inf")
        player = state.turn

        for move in moves:
            clone = state.clone()
            result = execute_move(clone, move)
            # Score = seeds captured + seed difference after move
            score = result.seeds_captured * 10 + self.evaluate(clone, player)
            self.nodes_evaluated += 1
            if score > best_score:
                best_score = score
                best_move = move

        return best_move

    @property
    def name(self) -> str:
        return "Greedy"