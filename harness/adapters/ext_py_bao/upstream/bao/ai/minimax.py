"""
Bao la Kiswahili — Minimax AI with alpha-beta pruning.

Classic minimax search using alpha-beta pruning to prune branches that
cannot influence the final decision.  The evaluation function combines
several positional heuristics: seed difference, capture count, nyumba
status, mobility (number of legal moves), and inner-row control.

Optional iterative deepening searches ply 1..max_depth, stopping early
when a wall-clock time limit is reached.
"""

from __future__ import annotations

import time
from typing import Callable, Dict, List, Optional, Tuple

from bao.ai.base import BaoAI
from bao.board import GameState, Move
from bao.engine import (
    check_game_over, execute_move, get_valid_moves,
    seed_difference, is_terminal,
)
from bao.config import COLS, NORTH, OPPONENT, PLAYER_INNER_ROW, SOUTH


__all__ = ["MinimaxAI"]


# Default weights for the multi-term evaluation function.
_W_SEEDS = 1.0       # seed-difference (material)
_W_CAPTURES = 0.8    # total captures accumulated
_W_NYUMBA = 2.0      # functional nyumba bonus
_W_MOBILITY = 0.3    # legal-move count
_W_INNER = 0.25      # inner-row seed control


class MinimaxAI(BaoAI):
    """Classic minimax with alpha-beta pruning and iterative deepening."""

    def __init__(self, depth: int = 3, time_limit: Optional[float] = None,
                 use_iterative_deepening: bool = False,
                 evaluate_fn: Optional[Callable[[GameState, str], float]] = None,
                 **kwargs):
        super().__init__(name="Minimax", **kwargs)
        self.depth = depth
        self.time_limit = time_limit
        self.use_iterative_deepening = use_iterative_deepening
        self._custom_eval = evaluate_fn
        self._deadline: Optional[float] = None

    # ─── public interface ──────────────────────────────────────────────

    def select_move(self, state: GameState) -> Optional[Move]:
        """Return the best move for the current player, or None."""
        self.nodes_evaluated = 0
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return None
        if len(moves) == 1:
            return moves[0]

        player = state.turn
        if self.use_iterative_deepening or self.time_limit:
            return self._iterative_deepening(state, moves, player)

        return self._search_root(state, moves, player, self.depth)

    def evaluate(self, state: GameState, player: str) -> float:
        """
        Weighted positional evaluation from ``player``'s perspective.

        Combines: seed difference, captures, nyumba status, mobility,
        and inner-row seed control.
        """
        if self._custom_eval is not None:
            return self._custom_eval(state, player)

        # Terminal-state shortcut: large score for win, large negative for loss.
        winner = check_game_over(state)
        if winner is not None:
            if winner == player:
                return 10_000.0
            return -10_000.0

        opp = OPPONENT[player]

        # 1. Material: seed difference (board + hand).
        seed_diff = float(seed_difference(state, player))

        # 2. Captures accumulated over the game.
        cap_diff = float(state.captures[player] - state.captures[opp])

        # 3. Nyumba: bonus for keeping a functional nyumba.
        my_nyumba = 1.0 if state.nyumba_status[player] == "functional" else 0.0
        opp_nyumba = 1.0 if state.nyumba_status[opp] == "functional" else 0.0
        nyumba_score = my_nyumba - opp_nyumba

        # 4. Mobility: number of legal moves for each side.
        my_moves = len(get_valid_moves(state, player))
        opp_moves = len(get_valid_moves(state, opp))
        mobility = float(my_moves - opp_moves)

        # 5. Inner-row control: seeds in the inner row (where captures form).
        inner_row = PLAYER_INNER_ROW[player]
        opp_inner_row = PLAYER_INNER_ROW[opp]
        my_inner = float(state.board.inner_row_seeds(player))
        opp_inner = float(state.board.inner_row_seeds(opp))
        inner_ctrl = my_inner - opp_inner

        return (
            _W_SEEDS * seed_diff
            + _W_CAPTURES * cap_diff
            + _W_NYUMBA * nyumba_score
            + _W_MOBILITY * mobility
            + _W_INNER * inner_ctrl
        )

    # ─── search internals ──────────────────────────────────────────────

    def _search_root(self, state: GameState, moves: List[Move],
                     player: str, depth: int) -> Optional[Move]:
        """Full-width search at the root; returns best Move."""
        best_move: Optional[Move] = None
        alpha = float("-inf")
        beta = float("inf")
        for move in moves:
            clone = state.clone()
            execute_move(clone, move)
            self.nodes_evaluated += 1
            score = self._alphabeta(clone, depth - 1, alpha, beta, player)
            if score > alpha:
                alpha = score
                best_move = move
        return best_move

    def _alphabeta(self, state: GameState, depth: int,
                   alpha: float, beta: float, root_player: str) -> float:
        """Recursive alpha-beta search. ``root_player`` is the maximizing side."""
        # Time-limit check.
        if self._deadline is not None and time.time() > self._deadline:
            return self.evaluate(state, root_player)

        if depth <= 0 or is_terminal(state):
            return self.evaluate(state, root_player)

        maximizing = state.turn == root_player
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return self.evaluate(state, root_player)

        if maximizing:
            value = float("-inf")
            for move in moves:
                clone = state.clone()
                execute_move(clone, move)
                self.nodes_evaluated += 1
                value = max(value, self._alphabeta(
                    clone, depth - 1, alpha, beta, root_player))
                if value >= beta:
                    break  # beta cutoff
                alpha = max(alpha, value)
            return value
        else:
            value = float("inf")
            for move in moves:
                clone = state.clone()
                execute_move(clone, move)
                self.nodes_evaluated += 1
                value = min(value, self._alphabeta(
                    clone, depth - 1, alpha, beta, root_player))
                if value <= alpha:
                    break  # alpha cutoff
                beta = min(beta, value)
            return value

    # ─── iterative deepening ──────────────────────────────────────────

    def _iterative_deepening(self, state: GameState, moves: List[Move],
                             player: str) -> Optional[Move]:
        """
        Search ply 1..self.depth, returning the best move from the deepest
        fully completed iteration.  Aborts when ``self.time_limit`` elapses.
        """
        if self.time_limit is not None:
            self._deadline = time.time() + self.time_limit
        else:
            self._deadline = None

        best_move = moves[0]
        max_depth = self.depth if self.depth > 0 else 1
        for d in range(1, max_depth + 1):
            move = self._search_root(state, moves, player, d)
            if move is not None:
                best_move = move
            # If we ran out of time mid-iteration, keep the last complete result.
            if self._deadline is not None and time.time() > self._deadline:
                break
        self._deadline = None
        return best_move