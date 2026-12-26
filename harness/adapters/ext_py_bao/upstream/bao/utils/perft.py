"""
Bao la Kiswahili — Performance test (perft) for move generation.

Provides the Perft class for counting leaf nodes in the full game tree at a
given depth. This is the standard way to verify that move generation is
correct and complete, and to measure its speed.

    perft(state, depth) -> int            : total leaf nodes at depth
    split_perft(state, depth) -> Dict     : per-move node counts at depth-1

Usage::

    from bao.board import GameState
    from bao.utils.perft import Perft

    state = GameState()
    print(Perft.perft(state, 3))          # total nodes at depth 3
    print(Perft.split_perft(state, 2))    # node count per top-level move

Uses only stdlib + bao imports.
"""

from __future__ import annotations

from typing import Dict

from bao.board import GameState, Move
from bao.engine import get_valid_moves, execute_move, is_terminal


class Perft:
    """Performance test / move-generation verification for Bao."""

    @staticmethod
    def perft(state: GameState, depth: int) -> int:
        """Count the number of leaf nodes in the game tree at `depth`.

        At depth 0, returns 1 (the current node is a leaf).  Otherwise
        generates all legal moves for the side to move, executes each on a
        clone, and recurses. Terminal states contribute 0 further children.
        """
        if depth <= 0:
            return 1
        if is_terminal(state):
            return 0
        moves = get_valid_moves(state, state.turn)
        if depth == 1:
            return len(moves)
        total = 0
        for move in moves:
            clone = state.clone()
            execute_move(clone, move)
            total += Perft.perft(clone, depth - 1)
        return total

    @staticmethod
    def split_perft(state: GameState, depth: int) -> Dict[str, int]:
        """Return per-move node counts at `depth`.

        For each top-level legal move, counts the number of leaf nodes at
        `depth - 1` in the resulting subtree. Keys are stringified Move
        reprs; values are the node counts.

        If ``depth <= 1``, every move maps to 1 (the leaf is the move itself).
        """
        if is_terminal(state):
            return {}
        moves = get_valid_moves(state, state.turn)
        result: Dict[str, int] = {}
        for move in moves:
            clone = state.clone()
            execute_move(clone, move)
            if depth <= 1:
                result[repr(move)] = 1
            else:
                result[repr(move)] = Perft.perft(clone, depth - 1)
        return result

    @staticmethod
    def timed_perft(state: GameState, depth: int) -> Dict:
        """Run perft and return a dict with nodes, depth, and elapsed seconds."""
        import time
        start = time.perf_counter()
        nodes = Perft.perft(state, depth)
        elapsed = time.perf_counter() - start
        return {
            "depth": depth,
            "nodes": nodes,
            "seconds": round(elapsed, 4),
            "nps": int(nodes / elapsed) if elapsed > 0 else 0,
        }


__all__ = ["Perft"]