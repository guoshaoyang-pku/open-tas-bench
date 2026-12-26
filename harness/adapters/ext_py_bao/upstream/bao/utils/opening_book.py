"""
Bao la Kiswahili — Opening book.

Provides the OpeningBook class for storing, retrieving, and mining Bao
opening sequences. An opening is a named sequence of moves with an outcome
label (win/loss/draw/unresolved).

    add_opening(name, moves, outcome)
    get_opening(state_hash) -> Optional[List[Move]]
    build_from_games(games) -> int   (returns number of openings mined)
    to_json() / from_json(s)

State hashes are compact strings (see StateSerializer.to_compact). Move
sequences are stored as a list of move dicts for JSON portability.

Uses only stdlib + bao imports.
"""

from __future__ import annotations

import json
from collections import Counter, defaultdict
from typing import Dict, List, Optional, Any, Tuple

from bao.board import GameState, Move
from bao.engine import execute_move, get_valid_moves
from bao.config import SOUTH, NORTH


class OpeningBook:
    """Stores and retrieves opening sequences for Bao."""

    def __init__(self) -> None:
        # state_hash -> list of (name, moves_list, outcome)
        self._entries: Dict[str, List[Dict[str, Any]]] = {}
        # name -> opening dict (canonical)
        self._by_name: Dict[str, Dict[str, Any]] = {}

    # ── add / get ──────────────────────────────────────────────────────

    def add_opening(
        self,
        name: str,
        moves: List[Move],
        outcome: str = "unresolved",
    ) -> None:
        """Add an opening sequence to the book.

        `moves` is a list of Move objects. The book stores each prefix of
        the sequence keyed by the state hash that would exist after the
        prior moves, so that lookups can find matching continuations.
        """
        move_dicts = [_move_to_dict(m) for m in moves]
        entry = {"name": name, "moves": move_dicts, "outcome": outcome}
        self._by_name[name] = entry

        # Index by every prefix state-hash so get_opening can find the
        # continuation from any point in the opening.
        state = GameState()
        # index the initial state (empty opening prefix)
        key = _state_hash(state)
        self._entries.setdefault(key, []).append(entry)
        for mv in moves:
            # Ensure it's the right player's turn before executing
            state.turn = mv.player
            execute_move(state, mv)
            key = _state_hash(state)
            self._entries.setdefault(key, []).append(entry)

    def get_opening(self, state_hash: str) -> Optional[List[Move]]:
        """Return matching opening moves for `state_hash`, or None.

        If multiple openings match, returns the moves from the one with
        the best outcome priority (win > draw > unresolved > loss) and, as
        a tiebreaker, the shortest sequence.
        """
        entries = self._entries.get(state_hash)
        if not entries:
            return None
        best = _best_entry(entries)
        if best is None:
            return None
        return [_dict_to_move(d) for d in best["moves"]]

    def get_openings_by_name(self, name: str) -> Optional[Dict[str, Any]]:
        """Return the canonical opening dict for `name`, or None."""
        return self._by_name.get(name)

    def all_names(self) -> List[str]:
        """Return a list of all opening names in the book."""
        return list(self._by_name.keys())

    # ── build from games ───────────────────────────────────────────────

    def build_from_games(
        self,
        games: List[List[Move]],
        min_frequency: int = 2,
        min_length: int = 3,
        max_length: int = 10,
    ) -> int:
        """Mine common opening patterns from a list of game move-lists.

        Identifies move-sequence prefixes that appear in at least
        `min_frequency` games, and adds them to the book with auto-
        generated names like ``opening_001``. Returns the number of new
        openings added.
        """
        prefix_counts: Counter = Counter()
        prefix_outcomes: Dict[Tuple, List[str]] = defaultdict(list)

        for game_moves in games:
            # Track unique prefixes per game to avoid double-counting
            seen: set = set()
            prefix: List[Move] = []
            for i, mv in enumerate(game_moves[:max_length]):
                prefix = game_moves[: i + 1]
                key = tuple(_move_signature(m) for m in prefix)
                if key in seen:
                    continue
                seen.add(key)
                prefix_counts[key] += 1
                # outcome is unknown from move list alone
                prefix_outcomes[key].append("unresolved")

        added = 0
        for key, count in prefix_counts.items():
            if count < min_frequency or len(key) < min_length:
                continue
            moves = [_sig_to_move(s) for s in key]
            name = f"opening_{len(self._by_name) + added + 1:03d}"
            # If we can't perfectly reconstruct Moves, store as-is
            self.add_opening(name, moves, outcome="unresolved")
            added += 1
        return added

    # ── persistence ────────────────────────────────────────────────────

    def to_json(self, indent: int = None) -> str:
        """Serialize the entire book to a JSON string."""
        return json.dumps(
            {"openings": list(self._by_name.values())},
            indent=indent,
        )

    def from_json(self, s: str) -> None:
        """Load openings from a JSON string (replaces current contents)."""
        data = json.loads(s)
        self._entries.clear()
        self._by_name.clear()
        for entry in data.get("openings", []):
            moves = [_dict_to_move(d) for d in entry.get("moves", [])]
            self.add_opening(
                entry["name"], moves, entry.get("outcome", "unresolved")
            )

    def __len__(self) -> int:
        return len(self._by_name)

    def __repr__(self) -> str:
        return f"OpeningBook({len(self._by_name)} openings, {len(self._entries)} states)"


# ─── module-private helpers ────────────────────────────────────────────

def _state_hash(state: GameState) -> str:
    """Compact hash for state (delegates to StateSerializer if available)."""
    try:
        from bao.utils.state_serializer import StateSerializer
        return StateSerializer.to_compact(state)
    except Exception:
        # Fallback: tuple-based hash
        board = tuple(tuple(row) for row in state.board.grid)
        return f"{state.phase[0]}{state.turn[0]}{state.hands}_{board}"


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


def _move_signature(m: Move) -> Tuple:
    """Compact tuple signature of a move for prefix counting."""
    return (m.move_type, m.player, m.row, m.col, m.direction, m.is_capture)


def _sig_to_move(sig: Tuple) -> Move:
    return Move(
        move_type=sig[0],
        player=sig[1],
        col=sig[3],
        row=sig[2],
        direction=sig[4],
        is_capture=sig[5],
    )


def _best_entry(entries: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """Pick the best entry by outcome priority then shortest length."""
    priority = {"win": 4, "draw": 3, "unresolved": 2, "loss": 1}
    best: Optional[Dict[str, Any]] = None
    best_score = -1
    for e in entries:
        score = priority.get(e.get("outcome", "unresolved"), 0)
        # tiebreaker: shorter sequences preferred (more specific)
        score -= len(e.get("moves", [])) * 0.001
        if score > best_score:
            best_score = score
            best = e
    return best


__all__ = ["OpeningBook"]