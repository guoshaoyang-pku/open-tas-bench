"""
Bao la Kiswahili — Curriculum learning trainer.

Progressive-difficulty training that advances the student AI through a
ladder of increasingly strong opponents:

    Level 0: RandomAI
    Level 1: GreedyAI
    Level 2: MinimaxAI depth 1
    Level 3: MinimaxAI depth 2
    Level 4: MinimaxAI depth 3

The student advances when its win rate against the current opponent
exceeds the configured threshold (default 0.65).
"""

from __future__ import annotations

from typing import Dict, List, Optional

from bao.ai.base import BaoAI, RandomAI, GreedyAI
from bao.board import GameState
from bao.config import SOUTH, NORTH, OPPONENT
from bao.engine import check_game_over, execute_move
from bao.training.trainer import Trainer

__all__ = ["CurriculumTrainer"]


def _make_opponent(level: int) -> BaoAI:
    """Build the opponent AI for a given curriculum level."""
    if level == 0:
        return RandomAI(seed=42)
    if level == 1:
        return GreedyAI()
    # Levels 2+ use MinimaxAI with increasing depth
    from bao.ai.minimax import MinimaxAI
    depth = level - 1  # level 2 → depth 1, level 3 → depth 2, ...
    return MinimaxAI(depth=depth)


class CurriculumTrainer:
    """
    Progressive-difficulty trainer.

    train(ai, games_per_level) runs the student through the ladder,
    advancing only when win_rate > advance_threshold.
    """

    LEVELS = ["random", "greedy", "minimax-d1", "minimax-d2", "minimax-d3"]

    def __init__(self, advance_threshold: float = 0.65,
                 seed: Optional[int] = None):
        self.advance_threshold = advance_threshold
        self.trainer = Trainer(seed=seed)
        self.progress: List[Dict] = []
        self.current_level: int = 0

    def _play_match(self, student: BaoAI, opponent: BaoAI,
                    num_games: int) -> Dict:
        """Run num_games between student and opponent, sides swapped."""
        from bao.board import GameState as GS
        wins = losses = draws = 0
        total_moves = 0

        for g in range(num_games):
            student.reset()
            opponent.reset()
            if g % 2 == 0:
                winner, state = self.trainer.play_game(student, opponent)
                student_side = SOUTH
            else:
                winner, state = self.trainer.play_game(opponent, student)
                student_side = NORTH
            total_moves += state.move_count
            if winner is None:
                draws += 1
            elif winner == student_side:
                wins += 1
            else:
                losses += 1

        n = num_games
        return {
            "wins": wins, "losses": losses, "draws": draws,
            "win_rate": wins / n,
            "avg_game_length": total_moves / n,
        }

    def train(self, ai: BaoAI, games_per_level: int = 20,
              max_level: Optional[int] = None) -> Dict:
        """
        Train ai through the curriculum.

        Returns a summary dict with final_level, level_history, total_games.
        """
        max_lvl = max_level if max_level is not None else len(self.LEVELS) - 1
        total_games = 0
        level_history: List[Dict] = []

        for level in range(len(self.LEVELS)):
            if level > max_lvl:
                break
            self.current_level = level
            opponent = _make_opponent(level)
            result = self._play_match(ai, opponent, games_per_level)
            total_games += games_per_level

            entry = {
                "level": level,
                "level_name": self.LEVELS[level],
                "games": games_per_level,
                "win_rate": result["win_rate"],
                "wins": result["wins"],
                "losses": result["losses"],
                "draws": result["draws"],
                "avg_game_length": result["avg_game_length"],
                "advanced": result["win_rate"] > self.advance_threshold,
            }
            level_history.append(entry)
            self.progress.append(entry)

            if result["win_rate"] <= self.advance_threshold:
                # Did not pass — stop here
                break

        return {
            "final_level": self.current_level,
            "final_level_name": self.LEVELS[self.current_level],
            "level_history": level_history,
            "total_games": total_games,
            "advance_threshold": self.advance_threshold,
        }

    def get_progress(self) -> List[Dict]:
        """Return the full progress log across all training runs."""
        return list(self.progress)

    def reset(self) -> None:
        """Clear all progress."""
        self.progress.clear()
        self.current_level = 0