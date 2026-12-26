"""
Bao la Kiswahili — Comprehensive AI evaluator.

The Evaluator runs a battery of tests on a single AI (move quality, speed,
consistency, endgame performance) and provides a head-to-head comparison
between two AIs.
"""

from __future__ import annotations

import random
import statistics
import time
from typing import Dict, List, Optional, Tuple

from bao.ai.base import BaoAI, RandomAI
from bao.board import GameState
from bao.config import SOUTH, NORTH, OPPONENT, NAMUA, MTAJI
from bao.engine import (
    check_game_over, execute_move, get_valid_moves, seed_difference,
)

__all__ = ["Evaluator"]


class Evaluator:
    """
    Comprehensive evaluation suite for BaoAI instances.

    run_tests(ai)          — full battery on a single AI.
    compare_ais(ai1, ai2)  — head-to-head comparative stats.
    """

    def __init__(self, seed: Optional[int] = None, max_moves: int = 400):
        self._rng = random.Random(seed)
        self.max_moves = max_moves

    # ─── game runner ────────────────────────────────────────────────

    def _play_game(self, ai1: BaoAI, ai2: BaoAI
                   ) -> Tuple[Optional[str], GameState, List[float], List[float]]:
        """Return (winner, state, move_times_south, move_times_north)."""
        state = GameState()
        ai1.reset()
        ai2.reset()
        times_s: List[float] = []
        times_n: List[float] = []
        for _ in range(self.max_moves):
            w = check_game_over(state)
            if w is not None:
                return w, state, times_s, times_n
            player = state.turn
            ai = ai1 if player == SOUTH else ai2
            t0 = time.perf_counter()
            move = ai.select_move(state)
            t1 = time.perf_counter()
            if player == SOUTH:
                times_s.append(t1 - t0)
            else:
                times_n.append(t1 - t0)
            if move is None:
                return OPPONENT[player], state, times_s, times_n
            execute_move(state, move)
        s = state.board.player_seeds(SOUTH)
        n = state.board.player_seeds(NORTH)
        if s > n:
            return SOUTH, state, times_s, times_n
        if n > s:
            return NORTH, state, times_s, times_n
        return None, state, times_s, times_n

    # ─── move quality ────────────────────────────────────────────────

    def _move_quality(self, ai: BaoAI, num_positions: int = 30) -> float:
        """
        Measure how often the AI's chosen move is among the top-scoring
        moves by immediate seed gain (capture + seed difference).
        Returns a 0..1 quality ratio.
        """
        good = total = 0
        for _ in range(num_positions):
            state = GameState()
            # Play random moves to reach a random mid-game position
            depth = self._rng.randint(5, 40)
            for _ in range(depth):
                moves = get_valid_moves(state, state.turn)
                if not moves:
                    break
                execute_move(state, self._rng.choice(moves))
            if check_game_over(state):
                continue

            moves = get_valid_moves(state, state.turn)
            if len(moves) <= 1:
                continue
            # Score every move
            scored: List[Tuple[float, object]] = []
            for m in moves:
                clone = state.clone()
                res = execute_move(clone, m)
                sc = res.seeds_captured * 10 + seed_difference(clone, state.turn)
                scored.append((sc, m))
            scored.sort(key=lambda x: -x[0])
            best_score = scored[0][0]
            # AI's choice
            ai.reset()
            chosen = ai.select_move(state)
            chosen_score = None
            for sc, m in scored:
                if m == chosen:
                    chosen_score = sc
                    break
            if chosen_score is None:
                chosen_score = -999
            total += 1
            # Good if within 10% of best (or equal)
            if best_score <= 0 or chosen_score >= best_score * 0.9:
                good += 1
        return good / total if total else 0.0

    # ─── endgame performance ─────────────────────────────────────────

    def _endgame_performance(self, ai: BaoAI, num_games: int = 15) -> float:
        """Win rate of ai (as South) vs RandomAI from random late positions."""
        opp = RandomAI(seed=self._rng.randint(0, 9999))
        wins = draws = 0
        for _ in range(num_games):
            state = GameState()
            # Play ~50 random moves to reach mtaji / late game
            for _ in range(50):
                moves = get_valid_moves(state, state.turn)
                if not moves or check_game_over(state):
                    break
                execute_move(state, self._rng.choice(moves))
            if check_game_over(state):
                continue
            # Run from this position: ai=South, opp=North
            ai.reset()
            opp.reset()
            w: Optional[str] = None
            for _ in range(self.max_moves):
                w = check_game_over(state)
                if w is not None:
                    break
                player = state.turn
                mover = ai if player == SOUTH else opp
                move = mover.select_move(state)
                if move is None:
                    w = OPPONENT[player]
                    break
                execute_move(state, move)
            if w == SOUTH:
                wins += 1
            elif w is None:
                draws += 1
        return (wins + 0.5 * draws) / num_games if num_games else 0.0

    # ─── full test battery ───────────────────────────────────────────

    def run_tests(self, ai: BaoAI, num_games: int = 30) -> Dict:
        """
        Run a comprehensive evaluation.

        Returns dict with:
            move_quality, speed (avg ms/move),
            consistency (stddev of move times), endgame_performance,
            win_rate_vs_random, avg_game_length.
        """
        opp = RandomAI(seed=self._rng.randint(0, 9999))
        wins = draws = 0
        game_lengths: List[int] = []
        all_move_times: List[float] = []

        for g in range(num_games):
            ai.reset()
            opp.reset()
            if g % 2 == 0:
                winner, state, ts, _ = self._play_game(ai, opp)
                ai_side = SOUTH
            else:
                winner, state, _, ts = self._play_game(opp, ai)
                ai_side = NORTH
            game_lengths.append(state.move_count)
            all_move_times.extend(ts)
            if winner is None:
                draws += 1
            elif winner == ai_side:
                wins += 1

        n = num_games
        avg_ms = (sum(all_move_times) / len(all_move_times) * 1000) \
            if all_move_times else 0.0
        consistency = (statistics.stdev(all_move_times) * 1000) \
            if len(all_move_times) > 1 else 0.0

        return {
            "move_quality": round(self._move_quality(ai), 4),
            "speed_ms_per_move": round(avg_ms, 3),
            "consistency_ms_stddev": round(consistency, 3),
            "endgame_performance": round(self._endgame_performance(ai), 4),
            "win_rate_vs_random": round((wins + 0.5 * draws) / n, 4),
            "avg_game_length": round(sum(game_lengths) / n, 1),
            "games_played": n,
        }

    # ─── head-to-head comparison ─────────────────────────────────────

    def compare_ais(self, ai1: BaoAI, ai2: BaoAI,
                    num_games: int = 50) -> Dict:
        """
        Play ai1 vs ai2 (sides swapped each game).

        Returns comparative stats:
            ai1_wins, ai2_wins, draws, ai1_win_rate,
            ai1_avg_captures, ai2_avg_captures, avg_game_length.
        """
        a1w = a2w = draws = 0
        a1_caps: List[int] = []
        a2_caps: List[int] = []
        lengths: List[int] = []

        for g in range(num_games):
            ai1.reset()
            ai2.reset()
            if g % 2 == 0:
                winner, state, _, _ = self._play_game(ai1, ai2)
                a1_side = SOUTH
            else:
                winner, state, _, _ = self._play_game(ai2, ai1)
                a1_side = NORTH
            lengths.append(state.move_count)
            a1_caps.append(state.captures[a1_side])
            a2_caps.append(state.captures[OPPONENT[a1_side]])
            if winner is None:
                draws += 1
            elif winner == a1_side:
                a1w += 1
            else:
                a2w += 1

        n = num_games
        return {
            "ai1_wins": a1w,
            "ai2_wins": a2w,
            "draws": draws,
            "ai1_win_rate": round(a1w / n, 4),
            "ai2_win_rate": round(a2w / n, 4),
            "ai1_avg_captures": round(sum(a1_caps) / n, 2),
            "ai2_avg_captures": round(sum(a2_caps) / n, 2),
            "avg_game_length": round(sum(lengths) / n, 1),
            "games_played": n,
        }