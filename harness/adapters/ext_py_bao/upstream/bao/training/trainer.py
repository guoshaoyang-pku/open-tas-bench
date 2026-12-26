"""
Bao la Kiswahili — Self-play training module.

Provides the Trainer class for running self-play and supervised games,
measuring AI performance, and collecting game statistics.
"""

from __future__ import annotations

import random
from typing import Dict, List, Optional, Tuple

from bao.ai.base import BaoAI, RandomAI
from bao.board import GameState
from bao.config import SOUTH, NORTH, OPPONENT
from bao.engine import (
    check_game_over, execute_move, get_valid_moves,
)

__all__ = ["Trainer"]


class Trainer:
    """
    Self-play and supervised-game training utility.

    play_game(ai1, ai2)  — run one full game, return (winner, state).
    train(ai, ...)        — run many games (self-play if no opponent).
    evaluate_performance  — measure win rate, game length, captures.
    """

    def __init__(self, seed: Optional[int] = None):
        self._rng = random.Random(seed)
        self.history: List[Dict] = []

    # ─── single game ────────────────────────────────────────────────

    def play_game(self, ai1: BaoAI, ai2: BaoAI,
                  max_moves: int = 500) -> Tuple[Optional[str], GameState]:
        """
        Play one game: ai1 = South, ai2 = North.

        Returns (winner, final_state). winner is 'south'/'north' or None
        if the game was drawn or hit the move cap.
        """
        state = GameState()
        ai_map = {SOUTH: ai1, NORTH: ai2}
        ai1.reset()
        ai2.reset()

        for _ in range(max_moves):
            w = check_game_over(state)
            if w is not None:
                return w, state

            player = state.turn
            ai = ai_map[player]
            move = ai.select_move(state)
            if move is None:
                # No legal moves — opponent wins
                return OPPONENT[player], state
            execute_move(state, move)

        # Hit move cap — decide by seed count, else draw
        south_seeds = state.board.player_seeds(SOUTH)
        north_seeds = state.board.player_seeds(NORTH)
        if south_seeds > north_seeds:
            return SOUTH, state
        if north_seeds > south_seeds:
            return NORTH, state
        return None, state

    # ─── batch training ──────────────────────────────────────────────

    def train(self, ai: BaoAI, num_games: int = 100,
              opponent: Optional[BaoAI] = None) -> Dict:
        """
        Run num_games games. If opponent is None, self-play (ai vs ai).
        The trained ai plays South; opponent (or ai clone) plays North.
        Sides are swapped every other game for fairness.

        Returns summary dict with wins, losses, draws, total_games.
        """
        opp = opponent if opponent is not None else ai
        wins = losses = draws = 0
        total_moves = 0
        total_captures = {SOUTH: 0, NORTH: 0}

        for g in range(num_games):
            ai.reset()
            opp.reset()
            # Swap sides every other game
            if g % 2 == 0:
                winner, state = self.play_game(ai, opp)
                ai_is = SOUTH
            else:
                winner, state = self.play_game(opp, ai)
                ai_is = NORTH

            total_moves += state.move_count
            total_captures[SOUTH] += state.captures[SOUTH]
            total_captures[NORTH] += state.captures[NORTH]

            if winner is None:
                draws += 1
            elif winner == ai_is:
                wins += 1
            else:
                losses += 1

            self.history.append({
                "game": g, "winner": winner,
                "moves": state.move_count,
                "captures_south": state.captures[SOUTH],
                "captures_north": state.captures[NORTH],
            })

        return {
            "wins": wins, "losses": losses, "draws": draws,
            "total_games": num_games,
            "win_rate": wins / num_games if num_games else 0.0,
            "avg_moves": total_moves / num_games if num_games else 0.0,
        }

    # ─── performance evaluation ───────────────────────────────────────

    def evaluate_performance(self, ai: BaoAI, num_games: int = 50,
                             opponent: Optional[BaoAI] = None) -> Dict:
        """
        Evaluate ai against an opponent (default: RandomAI).

        Returns dict with:
            win_rate, loss_rate, draw_rate,
            avg_game_length, avg_captures (by ai).
        """
        opp = opponent if opponent is not None else RandomAI(seed=self._rng.randint(0, 9999))
        wins = losses = draws = 0
        game_lengths: List[int] = []
        ai_captures: List[int] = []

        for g in range(num_games):
            ai.reset()
            opp.reset()
            if g % 2 == 0:
                winner, state = self.play_game(ai, opp)
                ai_side = SOUTH
            else:
                winner, state = self.play_game(opp, ai)
                ai_side = NORTH

            game_lengths.append(state.move_count)
            ai_captures.append(state.captures[ai_side])

            if winner is None:
                draws += 1
            elif winner == ai_side:
                wins += 1
            else:
                losses += 1

        n = num_games
        return {
            "win_rate": wins / n,
            "loss_rate": losses / n,
            "draw_rate": draws / n,
            "avg_game_length": sum(game_lengths) / n,
            "avg_captures": sum(ai_captures) / n,
            "games_played": n,
        }