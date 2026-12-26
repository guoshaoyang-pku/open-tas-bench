"""
Bao la Kiswahili — GameState serialization utilities.

Provides the StateSerializer class for converting GameState objects to/from
serializable dicts, JSON strings, and compact hash strings. Used for
persistence, transposition-table keys, and inter-process communication.

Uses only stdlib + bao imports.
"""

from __future__ import annotations

import json
from typing import Dict, Any, List

from bao.config import (
    ROWS, COLS, SOUTH, NORTH, NAMUA, MTAJI, OPPONENT,
    PLAYER_NYUMBA_COL,
)
from bao.board import GameState


class StateSerializer:
    """Serialize and deserialize GameState to dict, JSON, and compact string."""

    # ── to dict ────────────────────────────────────────────────────────

    @staticmethod
    def to_dict(state: GameState) -> Dict[str, Any]:
        """Return a JSON-serializable dict representation of `state`."""
        return {
            "version": 1,
            "board": [row[:] for row in state.board.grid],
            "hands": {SOUTH: state.hands[SOUTH], NORTH: state.hands[NORTH]},
            "phase": state.phase,
            "turn": state.turn,
            "nyumba_status": dict(state.nyumba_status),
            "captures": dict(state.captures),
            "move_count": state.move_count,
            "takasia_pits": {
                SOUTH: [list(p) for p in state.takasia_pits[SOUTH]],
                NORTH: [list(p) for p in state.takasia_pits[NORTH]],
            },
            # move_history is large & contains non-serializable boards; store
            # only compact metadata. Full replay should use game_replay.
            "move_count_history": len(state.move_history),
        }

    # ── from dict ──────────────────────────────────────────────────────

    @staticmethod
    def from_dict(d: Dict[str, Any]) -> GameState:
        """Reconstruct a GameState from a dict produced by to_dict()."""
        state = GameState.__new__(GameState)
        from bao.board import BaoBoard
        state.board = BaoBoard()
        grid: List[List[int]] = d.get("board", [[0] * COLS for _ in range(ROWS)])
        # ensure correct dimensions
        state.board.grid = [list(row)[:COLS] for row in grid[:ROWS]]
        while len(state.board.grid) < ROWS:
            state.board.grid.append([0] * COLS)
        state.hands = {
            SOUTH: d.get("hands", {}).get(SOUTH, 0),
            NORTH: d.get("hands", {}).get(NORTH, 0),
        }
        state.phase = d.get("phase", NAMUA)
        state.turn = d.get("turn", SOUTH)
        state.nyumba_status = {
            SOUTH: d.get("nyumba_status", {}).get(SOUTH, "functional"),
            NORTH: d.get("nyumba_status", {}).get(NORTH, "functional"),
        }
        state.captures = {
            SOUTH: d.get("captures", {}).get(SOUTH, 0),
            NORTH: d.get("captures", {}).get(NORTH, 0),
        }
        state.move_count = d.get("move_count", 0)
        state.takasia_pits = {
            SOUTH: set(tuple(p) for p in d.get("takasia_pits", {}).get(SOUTH, [])),
            NORTH: set(tuple(p) for p in d.get("takasia_pits", {}).get(NORTH, [])),
        }
        state.move_history = []  # not fully reconstructed
        return state

    # ── JSON ───────────────────────────────────────────────────────────

    @staticmethod
    def to_json(state: GameState, indent: int = None) -> str:
        """Serialize `state` to a JSON string."""
        return json.dumps(StateSerializer.to_dict(state), indent=indent)

    @staticmethod
    def from_json(s: str) -> GameState:
        """Deserialize a GameState from a JSON string."""
        return StateSerializer.from_dict(json.loads(s))

    # ── Compact string ─────────────────────────────────────────────────

    @staticmethod
    def to_compact(state: GameState) -> str:
        """Return a short, deterministic hash string for `state`.

        Format: ``<phase><turn><hands>_<board_hex>`` where board is a
        hex-encoded run-length of each pit's seed count. Compact enough for
        transposition-table keys where collisions are acceptable.
        """
        board_str = "".join(
            f"{r:02x}{c:02x}{state.board.get(r, c):02x}"
            for r in range(ROWS)
            for c in range(COLS)
        )
        hands = f"{state.hands[SOUTH]:02x}{state.hands[NORTH]:02x}"
        takasia = "".join(
            f"{r:02x}{c:02x}"
            for player in (SOUTH, NORTH)
            for (r, c) in sorted(state.takasia_pits[player])
        )
        return f"{state.phase[0]}{state.turn[0]}{hands}_{board_str}{'T' + takasia if takasia else ''}"


__all__ = ["StateSerializer"]