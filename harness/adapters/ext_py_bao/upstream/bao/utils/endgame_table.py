"""
Bao la Kiswahili — Endgame tablebase.

Provides the EndgameTable class for precomputing optimal solutions to
endgame positions with a small number of seeds (default < 10 total seeds
on the board). The table is built via retrograde analysis: start from
terminal positions and work backwards, labelling each position with its
game-theoretic value (win/draw/loss in N plies).

    generate(depth)  -> int   (builds table, returns entry count)
    lookup(state)    -> Optional[Dict]

Lookup returns a dict with keys: ``value`` ('win'|'draw'|'loss'|None),
``distance`` (plies to terminal), ``best_move`` (Move or None), all from
the perspective of the side to move.

Because Bao's state space is enormous even for small seed counts, the
table is built lazily and stored as a dict keyed by compact state hash.
This is a best-effort tablebase suitable for verification and small
endgame studies, not a full 64-seed tablebase.

Uses only stdlib + bao imports.
"""

from __future__ import annotations

from typing import Dict, Optional, Any, Tuple

from bao.board import GameState, Move
from bao.engine import get_valid_moves, execute_move, check_game_over, is_terminal
from bao.config import SOUTH, NORTH, OPPONENT


# Game-theoretic values (from perspective of side to move)
WIN = "win"
DRAW = "draw"
LOSS = "loss"
UNKNOWN = None


class EndgameTable:
    """Precomputed endgame solutions for small seed counts."""

    def __init__(self, max_seeds: int = 10) -> None:
        """Create an endgame table for positions with <= `max_seeds` seeds."""
        self.max_seeds = max_seeds
        # compact_hash -> {value, distance, best_move}
        self._table: Dict[str, Dict[str, Any]] = {}

    # ── eligibility ───────────────────────────────────────────────────

    def is_endgame(self, state: GameState) -> bool:
        """True if the position has <= max_seeds total seeds on the board."""
        return state.total_seeds_on_board() <= self.max_seeds

    # ── lookup ────────────────────────────────────────────────────────

    def lookup(self, state: GameState) -> Optional[Dict[str, Any]]:
        """Look up a precomputed solution for `state`.

        Returns a dict with ``value``, ``distance``, ``best_move`` or
        None if the state is not in the table (or not an endgame position).
        """
        if not self.is_endgame(state):
            return None
        key = self._hash(state)
        entry = self._table.get(key)
        if entry is None:
            return None
        result = dict(entry)
        # Reconstruct Move from stored dict if present
        if entry.get("best_move_dict"):
            result["best_move"] = _dict_to_move(entry["best_move_dict"])
        else:
            result["best_move"] = None
        return result

    # ── generate (retrograde analysis) ────────────────────────────────

    def generate(self, depth: int = 20) -> int:
        """Build the endgame table via retrograde analysis up to `depth` plies.

        Iterates from distance=0 (terminal) upwards. For each non-terminal
        position, if ANY move leads to a loss for the opponent (i.e. a win
        for us), label it a win. If ALL moves lead to a win for the opponent,
        label it a loss. Otherwise draw (or unknown if depth exhausted).

        This is an iterative-deepening approach that works forward from
        reachable positions rather than true retrograde analysis, which is
        impractical for Bao's full state space.

        Returns the number of entries stored.
        """
        from bao.board import GameState as GS

        # We can't enumerate all small-seed positions, so we do a forward
        # search from the standard initial position, pruning branches where
        # the total seeds exceed max_seeds. This captures reachable
        # endgames.
        visited: Dict[str, Dict[str, Any]] = {}
        # BFS frontier: (state, distance_from_root)
        start = GS()
        frontier = [start]
        for d in range(depth):
            next_frontier = []
            for state in frontier:
                key = self._hash(state)
                if key in visited:
                    continue
                # Evaluate terminal
                winner = check_game_over(state)
                if winner is not None:
                    if winner == state.turn:
                        visited[key] = {"value": LOSS, "distance": 0, "best_move_dict": None}
                    else:
                        visited[key] = {"value": WIN, "distance": 0, "best_move_dict": None}
                    continue
                if not self.is_endgame(state):
                    continue
                # Expand children
                moves = get_valid_moves(state, state.turn)
                child_results = []
                for mv in moves:
                    clone = state.clone()
                    execute_move(clone, mv)
                    child_key = self._hash(clone)
                    child_results.append((mv, clone, child_key))
                    next_frontier.append(clone)
                # Determine value from children (will be filled in next pass)
                visited.setdefault(key, {"value": UNKNOWN, "distance": -1, "best_move_dict": None})
                visited[key]["_children"] = [(mv, ck) for mv, _, ck in child_results]
            frontier = next_frontier
            if not frontier:
                break

        # Now resolve values bottom-up by distance
        self._resolve_values(visited)
        self._table = {k: {kk: vv for kk, vv in v.items() if not kk.startswith("_")}
                       for k, v in visited.items()}
        return len(self._table)

    def _resolve_values(self, visited: Dict[str, Dict[str, Any]]) -> None:
        """Resolve game-theoretic values from terminal nodes upward."""
        # Iterative resolution: keep looping until no changes
        changed = True
        iterations = 0
        max_iterations = 100
        while changed and iterations < max_iterations:
            changed = False
            iterations += 1
            for key, entry in visited.items():
                if entry["value"] is not None and entry["value"] != UNKNOWN:
                    continue
                children = entry.get("_children", [])
                if not children:
                    continue
                # Check children
                best_dist = None
                best_move = None
                worst_dist = None
                all_win_for_opp = True
                any_win_for_us = False
                for mv, child_key in children:
                    child = visited.get(child_key)
                    if child is None:
                        all_win_for_opp = False
                        continue
                    # Child value is from opponent's perspective (they move next)
                    cv = child["value"]
                    cd = child["distance"]
                    if cv == LOSS:
                        # Opponent loses → we win
                        any_win_for_us = True
                        if best_dist is None or cd + 1 < best_dist:
                            best_dist = cd + 1
                            best_move = mv
                    elif cv == WIN:
                        # Opponent wins → bad for us
                        if worst_dist is None or cd + 1 > worst_dist:
                            worst_dist = cd + 1
                    elif cv == DRAW:
                        all_win_for_opp = False
                    else:
                        all_win_for_opp = False

                if any_win_for_us:
                    entry["value"] = WIN
                    entry["distance"] = best_dist if best_dist is not None else 0
                    entry["best_move_dict"] = _move_to_dict(best_move) if best_move else None
                    changed = True
                elif all_win_for_opp and worst_dist is not None:
                    entry["value"] = LOSS
                    entry["distance"] = worst_dist
                    entry["best_move_dict"] = None
                    changed = True
                elif worst_dist is not None:
                    # At least one draw → draw
                    entry["value"] = DRAW
                    entry["distance"] = worst_dist
                    entry["best_move_dict"] = None
                    changed = True

    # ── hash ──────────────────────────────────────────────────────────

    def _hash(self, state: GameState) -> str:
        """Compact hash for a state. Falls back to tuple if serializer absent."""
        try:
            from bao.utils.state_serializer import StateSerializer
            return StateSerializer.to_compact(state)
        except Exception:
            board = tuple(tuple(row) for row in state.board.grid)
            return f"{state.phase[0]}{state.turn[0]}{state.hands}_{board}"

    def __len__(self) -> int:
        return len(self._table)

    def __repr__(self) -> str:
        return f"EndgameTable({len(self._table)} entries, max_seeds={self.max_seeds})"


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


def _dict_to_move(d: Dict[str, Any]) -> Move:
    return Move(
        move_type=d["move_type"],
        player=d["player"],
        col=d.get("col", -1),
        row=d.get("row", -1),
        direction=d.get("direction", ""),
        is_capture=d.get("is_capture", False),
        safari_choice=d.get("safari_choice", True),
    )


__all__ = ["EndgameTable"]