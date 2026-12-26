"""
Bao la Kiswahili — Game recorder.

Provides GameRecorder for saving and loading Bao games:

    - save_game(state, filepath): save as JSON with full move history
    - load_game(filepath): load and replay a saved game, returning GameState
    - save_pgn(state, filepath): save in PGN-like notation
    - load_pgn(filepath): load a PGN-like file and replay
    - list_saved_games(directory): list saved game files

JSON format includes metadata (timestamp, final position) and the full
list of moves in notation form so games can be replayed exactly.

Uses only stdlib + bao imports.
"""

from __future__ import annotations

import json
import os
import re
from datetime import datetime
from typing import Dict, List, Optional

from bao.config import SOUTH, NORTH, NAMUA, MTAJI
from bao.board import GameState, Move, MoveResult
from bao.engine import execute_move, check_game_over


class GameRecorder:
    """Save and load Bao games in JSON and PGN-like formats."""

    JSON_EXTENSION = ".bao.json"
    PGN_EXTENSION = ".bao.pgn"

    # ── JSON save/load ───────────────────────────────────────────────

    @staticmethod
    def save_game(state: GameState, filepath: str,
                  metadata: Optional[Dict] = None) -> str:
        """Save the full game state and move history as JSON.

        Returns the actual filepath used (adds extension if missing).
        """
        from bao.ui.notation import BaoNotation
        if not filepath.endswith(GameRecorder.JSON_EXTENSION):
            if not filepath.endswith(".json"):
                filepath = filepath + GameRecorder.JSON_EXTENSION
            else:
                filepath = filepath + ".bao"  # unlikely collision path

        # Build move list from history
        moves_data: List[Dict] = []
        fresh = GameState()
        for i, result in enumerate(state.move_history):
            move = result.move
            nota = BaoNotation.move_to_notation(move, fresh)
            moves_data.append({
                "index": i,
                "player": move.player,
                "notation": nota,
                "move_type": move.move_type,
                "col": move.col,
                "row": move.row,
                "direction": move.direction,
                "is_capture": move.is_capture,
                "seeds_captured": result.seeds_captured,
                "laps": result.laps,
                "ended_in_nyumba": result.ended_in_nyumba,
                "nyumba_destroyed": result.nyumba_destroyed,
                "phase_after": result.phase_after,
            })
            execute_move(fresh, move)

        winner = check_game_over(state)
        record = {
            "format": "bao-la-kiswahili-v1",
            "saved_at": datetime.now().isoformat(),
            "metadata": metadata or {},
            "final_state": {
                "phase": state.phase,
                "turn": state.turn,
                "move_count": state.move_count,
                "hands": dict(state.hands),
                "captures": dict(state.captures),
                "nyumba_status": dict(state.nyumba_status),
                "board": [row[:] for row in state.board.grid],
                "winner": winner,
            },
            "moves": moves_data,
        }

        with open(filepath, "w", encoding="utf-8") as f:
            json.dump(record, f, indent=2, ensure_ascii=False)
        return filepath

    @staticmethod
    def load_game(filepath: str) -> GameState:
        """Load a saved JSON game and replay it, returning the final GameState."""
        with open(filepath, "r", encoding="utf-8") as f:
            record = json.load(f)

        if record.get("format", "").startswith("bao"):
            return GameRecorder._load_json_v1(record)
        raise ValueError(f"Unknown game format: {record.get('format')}")

    @staticmethod
    def _load_json_v1(record: Dict) -> GameState:
        """Replay a v1 JSON game record."""
        from bao.ui.notation import BaoNotation
        state = GameState()
        for entry in record.get("moves", []):
            move = BaoNotation.notation_to_move(entry["notation"], state)
            execute_move(state, move)
        return state

    # ── PGN-like save/load ────────────────────────────────────────────

    @staticmethod
    def save_pgn(state: GameState, filepath: str,
                 metadata: Optional[Dict] = None) -> str:
        """Save the game in PGN-like notation."""
        from bao.ui.notation import BaoNotation
        if not filepath.endswith(GameRecorder.PGN_EXTENSION):
            if not filepath.endswith(".pgn"):
                filepath = filepath + GameRecorder.PGN_EXTENSION

        lines: List[str] = []
        # Header tags
        meta = metadata or {}
        lines.append('[Event "Bao la Kiswahili"]')
        lines.append(f'[Date "{datetime.now().strftime("%Y.%m.%d")}"]')
        lines.append(f'[Phase "{state.phase}"]')
        lines.append(f'[Moves "{state.move_count}"]')
        lines.append(f'[SouthCaptures "{state.captures[SOUTH]}"]')
        lines.append(f'[NorthCaptures "{state.captures[NORTH]}"]')
        winner = check_game_over(state)
        if winner:
            lines.append(f'[Result "{winner}"]')
        for k, v in meta.items():
            lines.append(f'[{k} "{v}"]')
        lines.append("")

        # Moves (replay for context)
        fresh = GameState()
        move_lines: List[str] = []
        for i, result in enumerate(state.move_history):
            nota = BaoNotation.move_to_notation(result.move, fresh)
            move_lines.append(f"{i + 1}. {nota}")
            execute_move(fresh, result.move)
        lines.append(" ".join(move_lines))
        lines.append("")

        with open(filepath, "w", encoding="utf-8") as f:
            f.write("\n".join(lines))
        return filepath

    @staticmethod
    def load_pgn(filepath: str) -> GameState:
        """Load a PGN-like file and replay moves, returning final GameState."""
        with open(filepath, "r", encoding="utf-8") as f:
            text = f.read()
        from bao.ui.notation import BaoNotation
        moves = BaoNotation.parse_game(text)
        state = GameState()
        for move in moves:
            execute_move(state, move)
        return state

    # ── Listing ──────────────────────────────────────────────────────

    @staticmethod
    def list_saved_games(directory: str = ".") -> List[Dict]:
        """List all saved game files in a directory.

        Returns a list of dicts with keys: filename, path, format,
        size_bytes, modified_time.
        """
        results: List[Dict] = []
        if not os.path.isdir(directory):
            return results
        for name in sorted(os.listdir(directory)):
            if name.endswith(GameRecorder.JSON_EXTENSION):
                fmt = "json"
            elif name.endswith(GameRecorder.PGN_EXTENSION):
                fmt = "pgn"
            elif name.endswith(".json"):
                fmt = "json"
            elif name.endswith(".pgn"):
                fmt = "pgn"
            else:
                continue
            full = os.path.join(directory, name)
            if not os.path.isfile(full):
                continue
            stat = os.stat(full)
            results.append({
                "filename": name,
                "path": full,
                "format": fmt,
                "size_bytes": stat.st_size,
                "modified_time": datetime.fromtimestamp(
                    stat.st_mtime).isoformat(),
            })
        return results

    @staticmethod
    def delete_saved_game(filepath: str) -> bool:
        """Delete a saved game file. Returns True if deleted."""
        try:
            os.remove(filepath)
            return True
        except OSError:
            return False


__all__ = ["GameRecorder"]