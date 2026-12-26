"""
Bao la Kiswahili — Monte Carlo Tree Search (MCTS) AI.

Pure MCTS with UCT-based selection, random rollout to terminal, and
backpropagation. Each tree node stores visit count, total reward, and
children. Selection uses the UCB1 formula. Expansion adds one child per
valid move. Simulation plays random moves until game over. Backpropagation
updates all ancestors along the path. The tree may optionally be reused
between successive moves to keep statistics warm.

Parameters:
    num_simulations (int):   number of MCTS simulations per move (default 1000)
    exploration_constant (float): UCT exploration term c (default sqrt(2))
    reuse_tree (bool):        keep the search tree between moves (default False)
    seed (int|None):          RNG seed for reproducible rollouts
"""

from __future__ import annotations

import math
import random
from typing import Dict, List, Optional

from bao.ai.base import BaoAI
from bao.board import GameState, Move
from bao.config import SOUTH, NORTH, OPPONENT
from bao.engine import (
    check_game_over,
    execute_move,
    get_valid_moves,
)

__all__ = ["MCTSAI"]


class _Node:
    """A single node in the MCTS search tree."""

    __slots__ = (
        "state_key", "parent", "move", "children",
        "visits", "total_reward", "untried_moves",
    )

    def __init__(self, state_key, parent=None, move=None,
                 untried_moves=None):
        self.state_key = state_key
        self.parent = parent
        self.move = move  # move that produced this node
        self.children: List[_Node] = []
        self.visits = 0
        self.total_reward = 0.0
        self.untried_moves = untried_moves


class MCTSAI(BaoAI):
    """Monte Carlo Tree Search with UCT selection and random rollouts."""

    def __init__(self, **kwargs):
        super().__init__(name="MCTS", **kwargs)
        self.num_simulations: int = int(kwargs.get("num_simulations", 1000))
        self.exploration_constant: float = float(
            kwargs.get("exploration_constant", math.sqrt(2))
        )
        self.reuse_tree: bool = bool(kwargs.get("reuse_tree", False))
        self._seed = kwargs.get("seed")
        self._rng = random.Random(self._seed)
        self._root: Optional[_Node] = None

    # ── BaoAI interface ────────────────────────────────────────────────

    def reset(self) -> None:
        super().reset()
        self._root = None
        self._rng = random.Random(self._seed)

    def select_move(self, state: GameState) -> Optional[Move]:
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return None
        if len(moves) == 1:
            return moves[0]

        self.time_move  # touch timer property path (no-op)
        start = __import__("time").time()

        root = self._root if self.reuse_tree else None
        if root is None:
            root = _Node(_state_key(state), untried_moves=list(moves))
        self._root = root

        player = state.turn
        for _ in range(self.num_simulations):
            self._simulate(state.clone(), root, player)
            self.nodes_evaluated += 1

        best = self._best_child(root, exploration=0.0)
        self.time_spent += __import__("time").time() - start

        if best is None:
            return moves[0]
        # Remember the chosen subtree for next move if reuse enabled
        if self.reuse_tree:
            self._root = best
            best.parent = None
        return best.move

    # ── Core MCTS phases ───────────────────────────────────────────────

    def _simulate(self, state: GameState, root: _Node, root_player: str) -> None:
        """Run one full selection-expansion-simulation-backprop cycle."""
        node = root

        # ── Selection: descend via UCB1 until a node with untried moves ──
        while not node.untried_moves and node.children:
            node = self._best_child(node, self.exploration_constant)
            if node is None:
                return
            execute_move(state, node.move)

        # ── Expansion: add one child for an untried move ─────────────────
        if node.untried_moves:
            move = node.untried_moves.pop()
            execute_move(state, move)
            child_moves = get_valid_moves(state, state.turn)
            child = _Node(
                _state_key(state), parent=node, move=move,
                untried_moves=child_moves if child_moves else [],
            )
            node.children.append(child)
            node = child

        # ── Simulation: random playout to terminal ──────────────────────
        reward = self._rollout(state, root_player)

        # ── Backpropagation: update all ancestors ────────────────────────
        while node is not None:
            node.visits += 1
            node.total_reward += reward
            node = node.parent

    def _rollout(self, state: GameState, root_player: str) -> float:
        """Random play to game over. Returns reward from root_player's view."""
        # Guard against infinite loops with a move cap.
        max_steps = 400
        for _ in range(max_steps):
            winner = check_game_over(state)
            if winner is not None:
                return 1.0 if winner == root_player else -1.0
            moves = get_valid_moves(state, state.turn)
            if not moves:
                winner = OPPONENT[state.turn]
                return 1.0 if winner == root_player else -1.0
            move = self._rng.choice(moves)
            execute_move(state, move)
        # Draw / cap reached
        return 0.0

    # ── UCB1 selection ──────────────────────────────────────────────────

    def _best_child(self, node: _Node, exploration: float) -> Optional[_Node]:
        if not node.children:
            return None
        log_n = math.log(node.visits) if node.visits > 0 else 0.0
        best, best_val = None, -float("inf")
        for child in node.children:
            if child.visits == 0:
                # Unvisited — pick immediately to force exploration.
                return child
            exploit = child.total_reward / child.visits
            explore = exploration * math.sqrt(log_n / child.visits)
            value = exploit + explore
            if value > best_val:
                best_val = value
                best = child
        return best


def _state_key(state: GameState):
    """Compact hashable key (ignores move history)."""
    return (
        tuple(tuple(r) for r in state.board.grid),
        state.hands[SOUTH],
        state.hands[NORTH],
        state.phase,
        state.turn,
        state.nyumba_status[SOUTH],
        state.nyumba_status[NORTH],
    )