"""
Bao la Kiswahili — Alpha-Beta with Transposition Tables.

Uses state_key() for hashing, stores depth, value, flag (exact/upper/lower),
best_move. Avoids recomputing positions already searched.
"""

from __future__ import annotations
import math
from typing import Optional, Dict, Tuple

from bao.ai.base import BaoAI
from bao.board import GameState, Move, state_key
from bao.engine import get_valid_moves, execute_move, check_game_over, seed_difference

__all__ = ["AlphaBetaTtAI"]

# Transposition table entry flags
EXACT = 0
LOWER_BOUND = 1
UPPER_BOUND = 2


class AlphaBetaTtAI(BaoAI):
    """Alpha-beta with transposition table (Zobrist-style hashing via state_key)."""

    def __init__(self, depth: int = 4, max_table_size: int = 100000, **kwargs):
        super().__init__("AlphaBetaTT", **kwargs)
        self.depth = depth
        self.max_table_size = max_table_size
        self.tt: Dict[Tuple, Tuple] = {}  # key -> (depth, value, flag, best_move)

    def evaluate(self, state: GameState, player: str) -> float:
        diff = seed_difference(state, player)
        mob = len(get_valid_moves(state, player))
        return float(diff * 10 + mob)

    def _tt_lookup(self, key, depth, alpha, beta):
        if key not in self.tt:
            return None
        entry_depth, entry_val, entry_flag, entry_move = self.tt[key]
        if entry_depth < depth:
            return None
        if entry_flag == EXACT:
            return entry_val, entry_move
        elif entry_flag == LOWER_BOUND and entry_val >= beta:
            return entry_val, entry_move
        elif entry_flag == UPPER_BOUND and entry_val <= alpha:
            return entry_val, entry_move
        return None

    def _tt_store(self, key, depth, val, alpha, beta, best_move):
        if len(self.tt) >= self.max_table_size:
            self.tt.clear()
        if val <= alpha:
            flag = UPPER_BOUND
        elif val >= beta:
            flag = LOWER_BOUND
        else:
            flag = EXACT
        self.tt[key] = (depth, val, flag, best_move)

    def search(self, state: GameState, depth: int, alpha: float, beta: float, player: str) -> float:
        self.nodes_evaluated += 1
        key = state_key(state)
        tt_result = self._tt_lookup(key, depth, alpha, beta)
        if tt_result is not None:
            return tt_result[0]

        winner = check_game_over(state)
        if winner is not None:
            if winner == player:
                val = 10000
            elif winner == 'draw':
                val = 0
            else:
                val = -10000
            self._tt_store(key, depth, val, alpha, beta, None)
            return val
        if depth == 0:
            val = self.evaluate(state, player)
            self._tt_store(key, depth, val, alpha, beta, None)
            return val

        opponent = 'north' if player == 'south' else 'south'
        best = -math.inf
        best_move = None
        moves = get_valid_moves(state, player)
        if not moves:
            val = -10000
            self._tt_store(key, depth, val, alpha, beta, None)
            return val

        # Try TT best move first for move ordering
        if key in self.tt:
            _, _, _, tt_move = self.tt[key]
            if tt_move and tt_move in moves:
                moves.remove(tt_move)
                moves.insert(0, tt_move)

        for move in moves:
            clone = state.clone()
            execute_move(clone, move)
            val = -self.search(clone, depth - 1, -beta, -alpha, opponent)
            if val > best:
                best = val
                best_move = move
            alpha = max(alpha, val)
            if alpha >= beta:
                break
        self._tt_store(key, depth, best, alpha, beta, best_move)
        return best

    def select_move(self, state: GameState) -> Optional[Move]:
        self.nodes_evaluated = 0
        self.tt.clear()
        player = state.turn
        opponent = 'north' if player == 'south' else 'south'
        best_val = -math.inf
        best_move = None
        alpha, beta = -math.inf, math.inf

        for move in get_valid_moves(state, player):
            clone = state.clone()
            execute_move(clone, move)
            val = -self.search(clone, self.depth - 1, -beta, -alpha, opponent)
            if val > best_val:
                best_val = val
                best_move = move
            alpha = max(alpha, val)
        return best_move
