"""
Bao la Kiswahili — Hyperparameter tuner for AI strategies.

Supports grid search and random search over constructor parameters of any
BaoAI subclass.  Each candidate configuration is instantiated, evaluated
via self-play games, and scored by win rate.  Returns the best parameter
set found.
"""

from __future__ import annotations

import itertools
import random
from typing import Any, Dict, List, Optional, Sequence, Tuple, Type

from bao.ai.base import BaoAI, RandomAI
from bao.board import GameState
from bao.config import SOUTH, NORTH, OPPONENT
from bao.engine import check_game_over, execute_move

__all__ = ["ParameterTuner"]


class ParameterTuner:
    """
    Grid / random search over AI hyperparameters.

    tune(ai_class, param_grid, num_games, mode)
        Run the search and return the best parameter dict plus score.
    """

    def __init__(self, seed: Optional[int] = None,
                 max_moves: int = 400):
        self._rng = random.Random(seed)
        self.max_moves = max_moves
        self.results: List[Dict] = []

    # ─── helpers ────────────────────────────────────────────────────

    @staticmethod
    def _expand_grid(param_grid: Dict[str, Sequence[Any]]) -> List[Dict]:
        """Expand a grid dict into a list of all parameter combinations."""
        keys = list(param_grid.keys())
        value_lists = [param_grid[k] for k in keys]
        combos = []
        for values in itertools.product(*value_lists):
            combos.append(dict(zip(keys, values)))
        return combos

    def _sample_random(self, param_grid: Dict[str, Sequence[Any]],
                       n_samples: int) -> List[Dict]:
        """Sample n_samples random combinations from the grid."""
        keys = list(param_grid.keys())
        combos = []
        for _ in range(n_samples):
            combo = {k: self._rng.choice(list(param_grid[k])) for k in keys}
            combos.append(combo)
        return combos

    def _play_game(self, ai1: BaoAI, ai2: BaoAI) -> Optional[str]:
        """Run one game; ai1=South, ai2=North. Return winner or None."""
        state = GameState()
        ai1.reset()
        ai2.reset()
        for _ in range(self.max_moves):
            w = check_game_over(state)
            if w is not None:
                return w
            player = state.turn
            ai = ai1 if player == SOUTH else ai2
            move = ai.select_move(state)
            if move is None:
                return OPPONENT[player]
            execute_move(state, move)
        s = state.board.player_seeds(SOUTH)
        n = state.board.player_seeds(NORTH)
        if s > n:
            return SOUTH
        if n > s:
            return NORTH
        return None

    def _evaluate(self, ai: BaoAI, opponent: BaoAI,
                  num_games: int) -> float:
        """Return win rate of ai vs opponent (sides swapped)."""
        wins = draws = 0
        for g in range(num_games):
            ai.reset()
            opponent.reset()
            if g % 2 == 0:
                winner = self._play_game(ai, opponent)
                ai_side = SOUTH
            else:
                winner = self._play_game(opponent, ai)
                ai_side = NORTH
            if winner is None:
                draws += 1
            elif winner == ai_side:
                wins += 1
        return (wins + 0.5 * draws) / num_games if num_games else 0.0

    # ─── public API ──────────────────────────────────────────────────

    def tune(self, ai_class: Type[BaoAI],
             param_grid: Dict[str, Sequence[Any]],
             num_games: int = 20,
             mode: str = "grid",
             n_random: int = 10,
             opponent: Optional[BaoAI] = None) -> Dict:
        """
        Search for the best hyperparameters.

        Args:
            ai_class:  BaoAI subclass to instantiate.
            param_grid: {param_name: [list of candidate values]}.
            num_games:  games per candidate evaluation.
            mode:       'grid' (exhaustive) or 'random' (sample n_random).
            n_random:   number of samples for random mode.
            opponent:   baseline opponent (default: RandomAI).

        Returns:
            {'best_params': dict, 'best_score': float, 'all_results': list}
        """
        opp = opponent if opponent is not None else RandomAI(
            seed=self._rng.randint(0, 9999))

        if mode == "grid":
            candidates = self._expand_grid(param_grid)
        elif mode == "random":
            candidates = self._sample_random(param_grid, n_random)
        else:
            raise ValueError(f"Unknown mode '{mode}'; use 'grid' or 'random'")

        self.results.clear()
        best_score = -1.0
        best_params: Dict[str, Any] = {}

        for params in candidates:
            try:
                ai = ai_class(**params)
            except Exception:
                # Skip invalid parameter combinations
                continue
            score = self._evaluate(ai, opp, num_games)
            entry = {"params": params, "score": round(score, 4),
                     "num_games": num_games}
            self.results.append(entry)
            if score > best_score:
                best_score = score
                best_params = dict(params)

        return {
            "best_params": best_params,
            "best_score": round(best_score, 4),
            "all_results": list(self.results),
            "mode": mode,
            "num_candidates": len(self.results),
        }

    def get_results(self) -> List[Dict]:
        """Return all candidate evaluation results, sorted by score desc."""
        return sorted(self.results, key=lambda r: -r["score"])