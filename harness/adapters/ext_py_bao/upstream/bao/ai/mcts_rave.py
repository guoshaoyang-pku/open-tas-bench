"""
Bao la Kiswahili — MCTS with RAVE (Rapid Action Value Estimation).

Uses the AMAF (All Moves As First) heuristic to provide early estimates
for unvisited nodes. Combines direct node statistics with AMAF values
using a beta parameter. Better performance with fewer simulations.
"""

from __future__ import annotations
import math
import random
from typing import Optional, Dict, List, Tuple

from bao.ai.base import BaoAI
from bao.board import GameState, Move, state_key
from bao.engine import get_valid_moves, execute_move, check_game_over

__all__ = ["MCTSRAVEAI"]


class _RAVENode:
    """MCTS node with RAVE/AMAF statistics."""

    def __init__(self, state_key_val=None, move=None, parent=None):
        self.state_key = state_key_val
        self.move = move
        self.parent = parent
        self.children: List[_RAVENode] = []
        self.visits = 0
        self.total_reward = 0.0
        # RAVE/AMAF stats
        self.amaf_visits = 0
        self.amaf_total_reward = 0.0
        self.untried_moves: List[Move] = []
        self.is_expanded = False

    def uct_rave_value(self, parent_visits: int, exploration: float, rave_weight: float) -> float:
        """Compute UCB1 with RAVE combination."""
        if self.visits == 0:
            return math.inf

        # Direct MC value
        mc_value = self.total_reward / self.visits
        # AMAF value
        amaf_value = (self.amaf_total_reward / self.amaf_visits) if self.amaf_visits > 0 else 0.0

        # Beta: weight on AMAF (decreases as direct visits increase)
        b = (rave_weight * self.amaf_visits) / (self.visits + rave_weight * self.amaf_visits + 1e-6)

        # Combined value
        combined = (1 - b) * mc_value + b * amaf_value

        # UCB1 exploration
        uct = combined + exploration * math.sqrt(math.log(max(parent_visits, 1)) / self.visits)
        return uct


class MCTSRAVEAI(BaoAI):
    """MCTS with RAVE/AMAF values."""

    def __init__(self, num_simulations: int = 500, exploration_constant: float = 1.414,
                 rave_weight: float = 300, **kwargs):
        super().__init__("MCTS-RAVE", **kwargs)
        self.num_simulations = num_simulations
        self.exploration_constant = exploration_constant
        self.rave_weight = rave_weight

    def _rollout(self, state: GameState, first_move: Optional[Move] = None) -> Tuple[str, List[Tuple]]:
        """Random rollout. Returns (winner, move_list for AMAF)."""
        moves_played = []
        if first_move:
            execute_move(state, first_move)
            moves_played.append((state.turn, first_move))

        max_depth = 100
        for _ in range(max_depth):
            w = check_game_over(state)
            if w:
                return w, moves_played
            moves = get_valid_moves(state, state.turn)
            if not moves:
                opp = 'north' if state.turn == 'south' else 'south'
                return opp, moves_played
            move = random.choice(moves)
            execute_move(state, move)
            moves_played.append((state.turn, move))
        return 'draw', moves_played

    def select_move(self, state: GameState) -> Optional[Move]:
        self.nodes_evaluated = 0
        root_moves = get_valid_moves(state, state.turn)
        if not root_moves:
            return None
        if len(root_moves) == 1:
            return root_moves[0]

        root = _RAVENode(state_key_val=state_key(state))
        root.untried_moves = list(root_moves)

        for _ in range(self.num_simulations):
            # Selection
            node = root
            sim_state = state.clone()

            while node.is_expanded and node.children:
                best_child = max(node.children,
                    key=lambda c: c.uct_rave_value(node.visits, self.exploration_constant, self.rave_weight))
                node = best_child
                if node.move:
                    execute_move(sim_state, node.move)

            # Expansion
            if node.untried_moves:
                move = node.untried_moves.pop(0)
                clone = sim_state.clone()
                execute_move(clone, move)
                child = _RAVENode(state_key_val=state_key(clone), move=move, parent=node)
                node.children.append(child)
                node = child
                sim_state = clone
                self.nodes_evaluated += 1

                if not node.untried_moves and not get_valid_moves(sim_state, sim_state.turn):
                    node.is_expanded = True
            node.is_expanded = True

            # Simulation
            rollout_state = sim_state.clone()
            winner, moves_played = self._rollout(rollout_state)

            # Backpropagation with AMAF update
            # Track which moves were played first by each player
            first_moves: Dict[str, Move] = {}
            for player, move in moves_played:
                if player not in first_moves:
                    first_moves[player] = move

            curr = node
            while curr is not None:
                curr.visits += 1
                root_player = state.turn
                if winner == root_player:
                    reward = 1.0
                elif winner == 'draw':
                    reward = 0.5
                else:
                    reward = 0.0
                curr.total_reward += reward

                # AMAF: update RAVE stats for siblings whose move matches
                # an AMAF first move
                if curr.parent:
                    for sibling in curr.parent.children:
                        amaf_move = first_moves.get(sibling.move.player if sibling.move else None)
                        if sibling.move and amaf_move and \
                           sibling.move.col == amaf_move.col and \
                           sibling.move.row == amaf_move.row and \
                           sibling.move.move_type == amaf_move.move_type:
                            sibling.amaf_visits += 1
                            sibling.amaf_total_reward += reward

                curr = curr.parent

        # Select most visited child
        best = max(root.children, key=lambda c: c.visits)
        return best.move
