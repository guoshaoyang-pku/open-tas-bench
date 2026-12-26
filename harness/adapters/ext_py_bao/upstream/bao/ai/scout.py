"""
Bao la Kiswahili — SCOUT / Principal-Variation-Search AI.

SCOUT (Pearl 1980), also known as Principal Variation Search (PVS),
evaluates the first move with a full window, then tests all subsequent
moves with a zero-window search.  A zero-window test that fails high
proves the tested move is better than the current best, triggering a
full re-search.  With good move ordering this examines far fewer nodes
than plain minimax at the same depth.

Algorithm:
    1. Search the first child with a full window (alpha, beta).
    2. For every subsequent child:
       a. Test with a null window (alpha, alpha+1).
       b. If the test fails (score > alpha), re-search with the full
          window (alpha, beta) — the move is the new principal variation.
    3. Apply alpha-beta cutoffs normally.
"""

from __future__ import annotations

import time
from typing import Dict, List, Optional, Tuple

from bao.ai.base import BaoAI
from bao.ai.minimax import MinimaxAI
from bao.board import GameState, Move
from bao.engine import (
    execute_move, get_valid_moves, is_terminal,
)
from bao.config import OPPONENT, PLAYER_INNER_ROW


__all__ = ["ScoutAI"]


class ScoutAI(BaoAI):
    """SCOUT / Principal Variation Search with move ordering."""

    def __init__(self, depth: int = 3, time_limit: Optional[float] = None,
                 use_iterative_deepening: bool = False, **kwargs):
        super().__init__(name="Scout", **kwargs)
        self.depth = depth
        self.time_limit = time_limit
        self.use_iterative_deepening = use_iterative_deepening
        # Reuse MinimaxAI's evaluation and recursive alphabeta as a fallback.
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

        return self._scout_root(state, self._order_moves(moves, state),
                                 player, self.depth)

    def evaluate(self, state: GameState, player: str) -> float:
        return self._evaluator.evaluate(state, player)

    # ─── move ordering ────────────────────────────────────────────────

    def _order_moves(self, moves: List[Move], state: GameState) -> List[Move]:
        """
        Heuristic ordering: captures first, then nyumba interactions,
        then everything else.  Good ordering maximizes PVS cutoffs.
        """
        def key(m: Move) -> Tuple[int, int]:
            cap = 1 if m.is_capture else 0
            # Prefer moves in the inner row (more tactical relevance).
            inner = 1 if m.move_type == "namua" or m.row == \
                PLAYER_INNER_ROW[m.player] else 0
            return (cap, inner)
        return sorted(moves, key=key, reverse=True)

    # ─── SCOUT root ──────────────────────────────────────────────────

    def _scout_root(self, state: GameState, moves: List[Move],
                    player: str, depth: int) -> Optional[Move]:
        """SCOUT at the root; returns the best Move."""
        alpha = float("-inf")
        beta = float("inf")
        best_move = moves[0]

        # Search the first move with a full window.
        clone = state.clone()
        execute_move(clone, best_move)
        self.nodes_evaluated += 1
        best_score = self._scout(clone, depth - 1, alpha, beta, player)
        self.nodes_evaluated += 1

        # Test remaining moves with a null window; re-search on fail-high.
        for move in moves[1:]:
            if self._deadline is not None and time.time() > self._deadline:
                break
            clone = state.clone()
            execute_move(clone, move)
            self.nodes_evaluated += 1
            score = self._scout(clone, depth - 1, alpha, alpha + 1, player)
            if score > alpha:
                # Move is better — re-search with full window.
                score = self._scout(clone, depth - 1, alpha, beta, player)
                if score > alpha:
                    alpha = score
                    best_move = move
                    best_score = score
        return best_move

    # ─── recursive SCOUT ─────────────────────────────────────────────

    def _scout(self, state: GameState, depth: int,
               alpha: float, beta: float, root_player: str) -> float:
        """Recursive SCOUT/PVS.  ``root_player`` is the maximizing side."""
        if self._deadline is not None and time.time() > self._deadline:
            return self._evaluator.evaluate(state, root_player)

        if depth <= 0 or is_terminal(state):
            self.nodes_evaluated += 1
            return self._evaluator.evaluate(state, root_player)

        moves = get_valid_moves(state, state.turn)
        if not moves:
            self.nodes_evaluated += 1
            return self._evaluator.evaluate(state, root_player)

        moves = self._order_moves(moves, state)
        maximizing = state.turn == root_player

        if maximizing:
            value = float("-inf")
            # First child: full window.
            clone = state.clone()
            execute_move(clone, moves[0])
            self.nodes_evaluated += 1
            value = self._scout(clone, depth - 1, alpha, beta, root_player)
            if value < beta:
                for move in moves[1:]:
                    if self._deadline is not None and time.time() > self._deadline:
                        break
                    clone = state.clone()
                    execute_move(clone, move)
                    self.nodes_evaluated += 1
                    # Null-window test.
                    score = self._scout(clone, depth - 1, alpha,
                                         alpha + 1, root_player)
                    if score > alpha:
                        # Re-search full window.
                        score = self._scout(clone, depth - 1,
                                              alpha, beta, root_player)
                    if score > value:
                        value = score
                    if value >= beta:
                        break  # cutoff
                    alpha = max(alpha, value)
            return value
        else:
            value = float("inf")
            clone = state.clone()
            execute_move(clone, moves[0])
            self.nodes_evaluated += 1
            value = self._scout(clone, depth - 1, alpha, beta, root_player)
            if value > alpha:
                for move in moves[1:]:
                    if self._deadline is not None and time.time() > self._deadline:
                        break
                    clone = state.clone()
                    execute_move(clone, move)
                    self.nodes_evaluated += 1
                    score = self._scout(clone, depth - 1, beta - 1,
                                         beta, root_player)
                    if score < beta:
                        score = self._scout(clone, depth - 1,
                                              alpha, beta, root_player)
                    if score < value:
                        value = score
                    if value <= alpha:
                        break  # cutoff
                    beta = min(beta, value)
            return value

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
            move = self._scout_root(state, self._order_moves(moves, state),
                                     player, d)
            if move is not None:
                best_move = move
            if self._deadline is not None and time.time() > self._deadline:
                break
        self._deadline = None
        return best_move