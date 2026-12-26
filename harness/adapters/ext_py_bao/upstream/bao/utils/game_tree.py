"""
Bao la Kiswahili — Game tree builder and visualizer.

Provides the GameTree class for building, analyzing, and serializing the
game tree from a given position. Each node stores the move that led to it,
a static evaluation, and its children.

    build_tree(state, max_depth=3) -> TreeNode
    count_nodes(tree) -> int
    get_principal_variation(tree) -> List[TreeNode]
    to_dict(tree) -> dict

The TreeNode is a simple dataclass. Evaluation uses the seed-difference
heuristic from the engine, suitable for quick analysis. For deeper
search, use the dedicated AI modules (minimax, mcts, etc.).

Uses only stdlib + bao imports.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import List, Optional, Dict, Any

from bao.board import GameState, Move
from bao.engine import (
    get_valid_moves, execute_move, seed_difference,
    check_game_over, is_terminal,
)
from bao.config import SOUTH, NORTH, OPPONENT


@dataclass
class TreeNode:
    """A node in the game tree."""
    move: Optional[Move]          # Move that led to this node (None for root)
    player: str                    # Player who made `move`
    evaluation: float              # Static eval from root-player perspective
    children: List["TreeNode"] = field(default_factory=list)
    is_terminal: bool = False
    depth: int = 0

    def __repr__(self) -> str:
        mv = repr(self.move) if self.move else "root"
        return f"TreeNode(move={mv}, eval={self.evaluation:.2f}, children={len(self.children)})"


class GameTree:
    """Builds and visualizes game trees for Bao positions."""

    @staticmethod
    def build_tree(state: GameState, max_depth: int = 3) -> TreeNode:
        """Build a game tree from `state` up to `max_depth` plies.

        The root node has move=None. Each child represents a legal move
        from the parent position, executed on a clone. Evaluation is the
        seed difference from the root player's perspective.
        """
        root_player = state.turn
        return GameTree._build(state, None, root_player, 0, max_depth, root_player)

    @staticmethod
    def _build(
        state: GameState,
        move: Optional[Move],
        move_player: str,
        depth: int,
        max_depth: int,
        root_player: str,
    ) -> TreeNode:
        """Recursive tree builder."""
        eval_score = float(seed_difference(state, root_player))
        terminal = is_terminal(state)

        node = TreeNode(
            move=move,
            player=move_player,
            evaluation=eval_score,
            is_terminal=terminal,
            depth=depth,
        )

        if terminal or depth >= max_depth:
            return node

        moves = get_valid_moves(state, state.turn)
        for mv in moves:
            clone = state.clone()
            execute_move(clone, mv)
            child = GameTree._build(
                clone, mv, state.turn, depth + 1, max_depth, root_player
            )
            node.children.append(child)

        return node

    @staticmethod
    def count_nodes(tree: TreeNode) -> int:
        """Return the total number of nodes in the tree (including root)."""
        count = 1
        for child in tree.children:
            count += GameTree.count_nodes(child)
        return count

    @staticmethod
    def get_principal_variation(tree: TreeNode) -> List[TreeNode]:
        """Return the best line of play (principal variation).

        At each node, picks the child with the best evaluation for the
        player who is moving at that node (maximizing for root player,
        minimizing for opponent). Returns the list of nodes from root to
        the deepest leaf along this line.
        """
        line: List[TreeNode] = [tree]
        current = tree
        while current.children:
            # The children represent moves by the opponent of the player
            # who made the move to reach `current`. The side to move at
            # `current` is the opponent of current.player (or root_player
            # for the root). We pick the best move for the side to move.
            if current.move is None:
                # Root: root player is moving (maximize)
                best = max(current.children, key=lambda n: n.evaluation)
            else:
                # Non-root: the side to move is the opponent of current.player
                # If current.player == root_player, opponent is minimizing
                # Simple heuristic: maximize if it's root_player's move,
                # minimize if opponent's. We can tell by depth parity.
                if current.depth % 2 == 0:
                    best = max(current.children, key=lambda n: n.evaluation)
                else:
                    best = min(current.children, key=lambda n: n.evaluation)
            line.append(best)
            current = best
        return line

    @staticmethod
    def to_dict(tree: TreeNode) -> Dict[str, Any]:
        """Serialize a tree to a nested dict for JSON export."""
        return {
            "move": _move_to_dict(tree.move) if tree.move else None,
            "player": tree.player,
            "evaluation": round(tree.evaluation, 3),
            "is_terminal": tree.is_terminal,
            "depth": tree.depth,
            "children": [GameTree.to_dict(c) for c in tree.children],
        }

    @staticmethod
    def to_text(tree: TreeNode, indent: int = 0) -> str:
        """Return a text representation of the tree for CLI display."""
        lines: List[str] = []
        prefix = "  " * indent
        if tree.move is None:
            label = "root"
        else:
            label = repr(tree.move)
        lines.append(
            f"{prefix}[d{tree.depth}] {label}  eval={tree.evaluation:+.2f}"
            f"{' (terminal)' if tree.is_terminal else ''}"
        )
        for child in tree.children:
            lines.append(GameTree.to_text(child, indent + 1))
        return "\n".join(lines)

    @staticmethod
    def max_depth(tree: TreeNode) -> int:
        """Return the maximum depth of the tree (root = 0)."""
        if not tree.children:
            return tree.depth
        return max(GameTree.max_depth(c) for c in tree.children)


# ─── module-private helpers ────────────────────────────────────────────

def _move_to_dict(m: Move) -> Dict[str, Any]:
    return {
        "move_type": m.move_type,
        "player": m.player,
        "col": m.col,
        "row": m.row,
        "direction": m.direction,
        "is_capture": m.is_capture,
        "safari_choice": m.safari_choice,
    }


__all__ = ["GameTree", "TreeNode"]