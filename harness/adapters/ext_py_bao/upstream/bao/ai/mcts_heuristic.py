"""
Bao la Kiswahili — MCTS with heuristic rollouts (MCTSHeuristicAI).

Standard Monte Carlo Tree Search with UCT selection, but the simulation
phase replaces pure-random playouts with a lightweight heuristic policy.
Three rollout policies are available:

    'random'         — pure random selection (same as plain MCTS)
    'greedy'         — pick the move that maximises immediate seed gain
    'capture_focused' — prefer captures, then prefer preserving the
                        nyumba, then fall back to greedy

Heuristic rollouts produce more realistic game trajectories than random
ones, so the value estimates converge faster and the search budget is
used more efficiently.

Parameters:
    num_simulations   (int):   simulations per move (default 1000)
    exploration_constant (float): UCT c term (default sqrt(2))
    rollout_policy    (str):   'random' | 'greedy' | 'capture_focused'
    rollout_depth     (int):  max plies in a rollout (0 = until terminal)
    seed              (int):  RNG seed for reproducibility
"""

from __future__ import annotations

import math
import random
from typing import List, Optional

from bao.ai.base import BaoAI
from bao.board import GameState, Move
from bao.config import SOUTH, NORTH, OPPONENT, PLAYER_INNER_ROW
from bao.engine import (
    check_game_over, execute_move, get_valid_moves,
)

__all__ = ["MCTSHeuristicAI"]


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
        self.move = move
        self.children: List[_Node] = []
        self.visits = 0
        self.total_reward = 0.0
        self.untried_moves = untried_moves


class MCTSHeuristicAI(BaoAI):
    """MCTS with heuristic (non-random) rollout policies."""

    def __init__(self, **kwargs):
        super().__init__(name="MCTSHeuristic", **kwargs)
        self.num_simulations: int = int(kwargs.get("num_simulations", 1000))
        self.exploration_constant: float = float(
            kwargs.get("exploration_constant", math.sqrt(2))
        )
        self.rollout_policy: str = kwargs.get("rollout_policy", "greedy")
        self.rollout_depth: int = int(kwargs.get("rollout_depth", 0))
        self._seed = kwargs.get("seed")
        self._rng = random.Random(self._seed)

    # ── BaoAI interface ────────────────────────────────────────────────

    def reset(self) -> None:
        super().reset()
        self._rng = random.Random(self._seed)

    def select_move(self, state: GameState) -> Optional[Move]:
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return None
        if len(moves) == 1:
            return moves[0]

        root = _Node(_state_key(state), untried_moves=list(moves))
        player = state.turn

        for _ in range(self.num_simulations):
            self._simulate(state.clone(), root, player)
            self.nodes_evaluated += 1

        best = self._best_child(root, exploration=0.0)
        if best is None:
            return moves[0]
        return best.move

    # ── Core MCTS phases ───────────────────────────────────────────────

    def _simulate(self, state: GameState, root: _Node,
                  root_player: str) -> None:
        """One full selection → expansion → simulation → backprop cycle."""
        node = root

        # Selection: descend via UCB1.
        while not node.untried_moves and node.children:
            node = self._best_child(node, self.exploration_constant)
            if node is None:
                return
            execute_move(state, node.move)

        # Expansion: add one child for an untried move.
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

        # Simulation: heuristic rollout.
        reward = self._heuristic_rollout(state, root_player)

        # Backpropagation.
        while node is not None:
            node.visits += 1
            node.total_reward += reward
            node = node.parent

    # ── Heuristic rollout ──────────────────────────────────────────────

    def _heuristic_rollout(self, state: GameState,
                           root_player: str) -> float:
        """Play to terminal (or depth limit) using the heuristic policy."""
        max_steps = self.rollout_depth if self.rollout_depth > 0 else 400
        for _ in range(max_steps):
            winner = check_game_over(state)
            if winner is not None:
                return 1.0 if winner == root_player else -1.0
            moves = get_valid_moves(state, state.turn)
            if not moves:
                winner = OPPONENT[state.turn]
                return 1.0 if winner == root_player else -1.0
            move = self._select_rollout_move(state, moves)
            execute_move(state, move)
        # Cap reached — evaluate by seed difference.
        from bao.engine import seed_difference
        sd = seed_difference(state, root_player)
        if sd > 0:
            return 1.0
        elif sd < 0:
            return -1.0
        return 0.0

    def _select_rollout_move(self, state: GameState,
                             moves: List[Move]) -> Move:
        """Select a move according to the configured rollout policy."""
        if self.rollout_policy == "random":
            return self._rng.choice(moves)
        elif self.rollout_policy == "greedy":
            return self._greedy_move(state, moves)
        elif self.rollout_policy == "capture_focused":
            return self._capture_focused_move(state, moves)
        return self._rng.choice(moves)

    def _greedy_move(self, state: GameState, moves: List[Move]) -> Move:
        """Pick the move that maximises immediate seed gain for the mover."""
        player = state.turn
        best_move = moves[0]
        best_gain = float("-inf")
        for move in moves:
            clone = state.clone()
            result = execute_move(clone, move)
            gain = result.seeds_captured * 10
            gain += clone.board.player_seeds(player) - \
                clone.board.player_seeds(OPPONENT[player])
            if gain > best_gain:
                best_gain = gain
                best_move = move
        return best_move

    def _capture_focused_move(self, state: GameState,
                               moves: List[Move]) -> Move:
        """Prefer captures, then preserve nyumba, then fall back to greedy."""
        player = state.turn
        captures = [m for m in moves if m.is_capture]
        if captures:
            # Among captures, pick the one with highest immediate gain.
            best = captures[0]
            best_cap = float("-inf")
            for m in captures:
                clone = state.clone()
                result = execute_move(clone, m)
                if result.seeds_captured > best_cap:
                    best_cap = result.seeds_captured
                    best = m
            return best
        # No captures: prefer moves that don't destroy our nyumba.
        safe_moves = []
        for m in moves:
            clone = state.clone()
            result = execute_move(clone, m)
            if not result.nyumba_destroyed:
                safe_moves.append(m)
        pool = safe_moves if safe_moves else moves
        return self._greedy_move(state, pool)

    # ── UCB1 selection ──────────────────────────────────────────────────

    def _best_child(self, node: _Node, exploration: float) -> Optional[_Node]:
        if not node.children:
            return None
        log_n = math.log(node.visits) if node.visits > 0 else 0.0
        best, best_val = None, -float("inf")
        for child in node.children:
            if child.visits == 0:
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