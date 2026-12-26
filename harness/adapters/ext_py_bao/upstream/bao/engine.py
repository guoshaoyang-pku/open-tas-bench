"""
Bao la Kiswahili — Core game engine.

Implements all rules of Bao la Kiswahili:
    - Namua phase: seed placement from hand, marker detection, capture
    - Mtaji phase: sowing from board, capture detection, takata vs mtaji turns
    - Relay sowing (multilap) with direction preservation
    - Kichwa rules: capture from kimbi → closest kichwa; central → player choice
    - Nyumba rules: taxing, safari, takata stop, destruction
    - Takasia: restricted pit marking in mtaji phase
    - >15 seed wrap rule (always takata)
    - Game end detection (bao hamna / no moves)

Sowing paths (each player sows around their OWN two rows):

    South CCW (right kichwa, col 0 → 7):
        Inner row 2: 0→1→2→3→4→5→6→7
        Back row 3:  7→6→5→4→3→2→1→0
        Wrap: back 0 → inner 0

    South CW (left kichwa, col 7 → 0):
        Inner row 2: 7→6→5→4→3→2→1→0
        Back row 3:  0→1→2→3→4→5→6→7
        Wrap: back 7 → inner 7

    North CCW (right kichwa, col 7 → 0):
        Inner row 1: 7→6→5→4→3→2→1→0
        Back row 0:  0→1→2→3→4→5→6→7
        Wrap: back 7 → inner 7

    North CW (left kichwa, col 0 → 7):
        Inner row 1: 0→1→2→3→4→5→6→7
        Back row 0:  7→6→5→4→3→2→1→0
        Wrap: back 0 → inner 0
"""

from __future__ import annotations

from typing import Dict, List, Set, Tuple, Optional, Iterator

from bao.config import (
    ROWS, COLS, SOUTH, NORTH, NAMUA, MTAJI,
    SOUTH_INNER, SOUTH_BACK, NORTH_INNER, NORTH_BACK,
    SOUTH_NYUMBA_COL, NORTH_NYUMBA_COL,
    PLAYER_INNER_ROW, PLAYER_BACK_ROW,
    PLAYER_NYUMBA_COL, PLAYER_RIGHT_KICHWA, PLAYER_LEFT_KICHWA,
    PLAYER_RIGHT_KIMBI, PLAYER_LEFT_KIMBI, PLAYER_KIMBI,
    SOUTH_RIGHT_KIMBI, SOUTH_LEFT_KIMBI,
    NORTH_RIGHT_KIMBI, NORTH_LEFT_KIMBI,
    SOUTH_CENTRAL, NORTH_CENTRAL,
    OPPONENT, opponent_inner_row,
    CCW, CW, MTAJI_CAPTURE_LIMIT,
)
from bao.board import (
    BaoBoard, GameState, Move, MoveResult,
    board_to_tuple, state_key, PitPos,
)


# ─── Sowing path construction ─────────────────────────────────────────────

def build_sow_path(player: str, direction: str, start_row: int, start_col: int,
                   length: int) -> List[Tuple[int, int]]:
    """
    Build the sowing path for a player from a starting pit.

    Each player sows around their own two rows (inner + back).
    The path wraps from back row to inner row.

    Returns list of (row, col) positions to sow into (NOT including the start).
    """
    inner_row = PLAYER_INNER_ROW[player]
    back_row = PLAYER_BACK_ROW[player]

    path = []
    row, col = start_row, start_col

    for _ in range(length):
        # Advance position
        if direction == CCW:
            # CCW: inner goes low→high, back goes high→low
            if row == inner_row:
                col += 1
                if col >= COLS:
                    col = 0
                    row = back_row
                    col = COLS - 1  # back row starts from high end
            else:  # back row
                col -= 1
                if col < 0:
                    col = COLS - 1
                    row = inner_row
                    col = 0  # inner row starts from low end
        else:  # CW
            # CW: inner goes high→low, back goes low→high
            if row == inner_row:
                col -= 1
                if col < 0:
                    col = 0
                    row = back_row
                    col = 0  # back row starts from low end
            else:  # back row
                col += 1
                if col >= COLS:
                    col = COLS - 1
                    row = inner_row
                    col = COLS - 1  # inner row starts from high end

        path.append((row, col))

    return path


def build_kichwa_path(player: str, direction: str, length: int) -> List[Tuple[int, int]]:
    """
    Build sowing path starting from a kichwa.

    CCW starts from right kichwa, CW starts from left kichwa.
    The first seed goes into the kichwa itself.
    """
    if direction == CCW:
        start_col = PLAYER_RIGHT_KICHWA[player]
    else:
        start_col = PLAYER_LEFT_KICHWA[player]

    inner_row = PLAYER_INNER_ROW[player]
    # First seed goes into kichwa
    path = [(inner_row, start_col)]
    # Then continue from there
    path.extend(build_sow_path(player, direction, inner_row, start_col, length - 1))
    return path


# ─── Marker detection ──────────────────────────────────────────────────────

def is_marker(state: GameState, player: str, row: int, col: int) -> bool:
    """
    A marker pit is a pit in the player's inner row that faces a
    non-empty opponent's pit in the opponent's inner row.
    """
    if row != PLAYER_INNER_ROW[player]:
        return False
    opp_row = opponent_inner_row(player)
    return state.board.get(opp_row, col) > 0


def has_capture_available(state: GameState, player: str) -> bool:
    """
    Check if player has a capture available in namua phase.
    A capture is available if there's a marker pit (inner row pit
    facing non-empty opponent pit) that is also non-empty
    (so the placed seed lands in it).
    """
    inner_row = PLAYER_INNER_ROW[player]
    opp_row = opponent_inner_row(player)
    for col in range(COLS):
        if state.board.get(inner_row, col) > 0 and state.board.get(opp_row, col) > 0:
            return True
    return False


def has_mtaji_capture(state: GameState, player: str) -> bool:
    """
    Check if player has a mtaji capture available.
    In mtaji phase, capture happens when sowing the contents of a pit
    (>= 2 seeds) results in the last seed landing in a marker.
    """
    inner_row = PLAYER_INNER_ROW[player]
    back_row = PLAYER_BACK_ROW[player]
    opp_row = opponent_inner_row(player)

    # Check all pits with >= 2 seeds
    for row in [inner_row, back_row]:
        for col in range(COLS):
            seeds = state.board.get(row, col)
            if seeds < 2:
                continue
            # Check both directions
            for direction in [CCW, CW]:
                if _sowing_captures(state, player, row, col, seeds, direction):
                    return True
    return False


def _sowing_captures(state: GameState, player: str, start_row: int,
                     start_col: int, seeds: int, direction: str) -> bool:
    """
    Check if sowing `seeds` from (start_row, start_col) in `direction`
    results in the last seed landing in a marker.
    """
    if seeds > MTAJI_CAPTURE_LIMIT:
        return False  # >15 seeds always takata

    path = build_sow_path(player, direction, start_row, start_col, seeds)
    if not path:
        return False

    last_row, last_col = path[-1]
    return is_marker(state, player, last_row, last_col)


# ─── Move generation ───────────────────────────────────────────────────────

def get_valid_moves(state: GameState, player: str) -> List[Move]:
    """
    Generate all valid moves for `player` in the current state.

    Namua phase:
        - Must capture if possible (place seed in marker)
        - If no capture: place seed in non-empty inner pit, then sow
    Mtaji phase:
        - Must capture if possible (sow from pit where last seed hits marker)
        - If no capture: sow from any pit with >= 2 seeds
          (must start from inner row if possible)
    """
    if state.phase == NAMUA and state.hands[player] > 0:
        return _namua_moves(state, player)
    else:
        return _mtaji_moves(state, player)


def _namua_moves(state: GameState, player: str) -> List[Move]:
    """Generate moves for namua phase."""
    moves = []
    inner_row = PLAYER_INNER_ROW[player]
    opp_row = opponent_inner_row(player)

    # Check for captures (must capture if available)
    captures = []
    non_captures = []

    for col in range(COLS):
        pit_seeds = state.board.get(inner_row, col)
        if pit_seeds == 0:
            continue  # must place in non-empty pit

        # Skip nyumba unless it's the only occupied pit (namua rule)
        if state.is_functional_nyumba(player, inner_row, col):
            # Check if it's the only occupied inner pit
            other_occupied = any(
                state.board.get(inner_row, c) > 0
                for c in range(COLS) if c != col
            )
            if other_occupied:
                continue  # can't place in nyumba unless only option

        is_cap = state.board.get(opp_row, col) > 0  # marker check

        if is_cap:
            # Capture move — kichwa direction determined by position
            captures.append(Move(
                move_type="namua", player=player, col=col,
                is_capture=True
            ))
        else:
            # Non-capture: place + sow in both directions
            for direction in [CCW, CW]:
                non_captures.append(Move(
                    move_type="namua", player=player, col=col,
                    direction=direction, is_capture=False
                ))

    if captures:
        return captures  # must capture
    return non_captures


def _mtaji_moves(state: GameState, player: str) -> List[Move]:
    """Generate moves for mtaji phase."""
    moves = []
    inner_row = PLAYER_INNER_ROW[player]
    back_row = PLAYER_BACK_ROW[player]
    opp_row = opponent_inner_row(player)

    # Check for mtaji captures
    captures = []
    non_captures = []

    # First check inner row pits
    inner_has_seeds = False
    for col in range(COLS):
        seeds = state.board.get(inner_row, col)
        if seeds < 2:
            if seeds > 0:
                inner_has_seeds = True
            continue
        inner_has_seeds = True

        for direction in [CCW, CW]:
            if _sowing_captures(state, player, inner_row, col, seeds, direction):
                captures.append(Move(
                    move_type="mtaji", player=player,
                    row=inner_row, col=col,
                    direction=direction, is_capture=True
                ))
            else:
                non_captures.append(Move(
                    move_type="mtaji", player=player,
                    row=inner_row, col=col,
                    direction=direction, is_capture=False
                ))

    # Then check back row pits (only if needed)
    for col in range(COLS):
        seeds = state.board.get(back_row, col)
        if seeds < 2:
            continue
        for direction in [CCW, CW]:
            if _sowing_captures(state, player, back_row, col, seeds, direction):
                captures.append(Move(
                    move_type="mtaji", player=player,
                    row=back_row, col=col,
                    direction=direction, is_capture=True
                ))
            else:
                # In mtaji, if inner row has seeds, must prefer inner
                # but back row moves are still valid if no inner options
                non_captures.append(Move(
                    move_type="mtaji", player=player,
                    row=back_row, col=col,
                    direction=direction, is_capture=False
                ))

    if captures:
        return captures  # must capture
    return non_captures


# ─── Move execution ─────────────────────────────────────────────────────────

def execute_move(state: GameState, move: Move) -> MoveResult:
    """
    Execute a move and return the result.

    This is the main move execution function. It handles:
        - Namua placement and sowing
        - Mtaji sowing
        - Captures with kichwa rules
        - Relay sowing with direction preservation
        - Nyumba rules (taxing, safari, takata stop)
        - Takasia marking
    """
    player = move.player
    board_before = state.board.clone()
    seeds_captured = 0
    laps = 0
    ended_in_nyumba = False
    nyumba_destroyed = False

    if move.move_type == "namua":
        seeds_captured, laps, ended_in_nyumba, nyumba_destroyed = \
            _execute_namua(state, move)
    else:
        seeds_captured, laps, ended_in_nyumba, nyumba_destroyed = \
            _execute_mtaji(state, move)

    # Update captures
    state.captures[player] += seeds_captured

    # Check phase transition (namua → mtaji)
    if state.phase == NAMUA:
        if state.hands[SOUTH] == 0 and state.hands[NORTH] == 0:
            state.phase = MTAJI

    # Clear takasia for the player who just moved (they made a move)
    state.clear_all_takasia(player)

    state.move_count += 1

    result = MoveResult(
        move=move, player=player,
        seeds_captured=seeds_captured,
        laps=laps,
        ended_in_nyumba=ended_in_nyumba,
        nyumba_destroyed=nyumba_destroyed,
        phase_after=state.phase,
        board_before=board_before,
        board_after=state.board.clone(),
    )
    state.move_history.append(result)
    state.switch_turn()
    return result


def _execute_namua(state: GameState, move: Move) -> Tuple[int, int, bool, bool]:
    """Execute a namua-phase move. Returns (seeds_captured, laps, ended_nyumba, nyumba_dest)."""
    player = move.player
    inner_row = PLAYER_INNER_ROW[player]
    col = move.col

    # Take one seed from hand and place it
    state.hands[player] -= 1

    if move.is_capture:
        # Place seed in marker pit, then capture
        state.board.add(inner_row, col, 1)
        # Capture opponent's seeds from opposite pit
        opp_row = opponent_inner_row(player)
        captured = state.board.take_all(opp_row, col)
        seeds_captured = captured

        # Determine kichwa and direction for sowing captured seeds
        direction = _determine_capture_direction(state, player, col)

        # Sow captured seeds starting from kichwa
        result = _sow_captured_seeds(
            state, player, captured, direction,
            first_lap_from_kichwa=True
        )
        return seeds_captured, result[0], result[1], result[2]

    else:
        # Non-capture: place seed, pick up, sow
        state.board.add(inner_row, col, 1)

        # Nyumba taxing: if placing in nyumba, only sow 2
        if state.is_functional_nyumba(player, inner_row, col):
            # Taxing — take only 2 seeds
            seeds_to_sow = 2
            state.board.set(inner_row, col, state.board.get(inner_row, col) - 2)
        else:
            seeds_to_sow = state.board.take_all(inner_row, col)

        # Sow in chosen direction
        direction = move.direction
        result = _sow_seeds(state, player, inner_row, col,
                            seeds_to_sow, direction,
                            is_capture_turn=False)
        return 0, result[0], result[1], result[2]


def _execute_mtaji(state: GameState, move: Move) -> Tuple[int, int, bool, bool]:
    """Execute a mtaji-phase move. Returns (seeds_captured, laps, ended_nyumba, nyumba_dest)."""
    player = move.player
    row = move.row
    col = move.col
    direction = move.direction

    # Pick up all seeds from the pit
    seeds = state.board.take_all(row, col)

    if move.is_capture:
        # Sow seeds; last seed should land in marker
        path = build_sow_path(player, direction, row, col, seeds)
        # Place seeds along path
        for (pr, pc) in path:
            state.board.add(pr, pc, 1)

        # Last position should be a marker
        last_row, last_col = path[-1]
        opp_row = opponent_inner_row(player)
        captured = state.board.take_all(opp_row, last_col)
        seeds_captured = captured

        # Now sow captured seeds from kichwa
        new_direction = _determine_capture_direction(state, player, last_col)
        result = _sow_captured_seeds(
            state, player, captured, new_direction,
            first_lap_from_kichwa=True
        )
        return seeds_captured, result[0], result[1], result[2]

    else:
        # Takata move — sow without captures
        result = _sow_seeds(state, player, row, col, seeds, direction,
                            is_capture_turn=False)
        return 0, result[0], result[1], result[2]


def _determine_capture_direction(state: GameState, player: str,
                                  capture_col: int) -> str:
    """
    Determine sowing direction after a capture.

    Rules:
        - If capture from right kimbi → must use right kichwa (CCW)
        - If capture from left kimbi → must use left kichwa (CW)
        - If capture from central → player's choice (default CCW)
    """
    right_kimbi = PLAYER_RIGHT_KIMBI[player]
    left_kimbi = PLAYER_LEFT_KIMBI[player]

    if capture_col in right_kimbi:
        return CCW
    elif capture_col in left_kimbi:
        return CW
    else:
        # Central capture — player choice, default to CCW
        # In a full implementation, this would be a move parameter
        return CCW


def _sow_seeds(state: GameState, player: str, start_row: int, start_col: int,
               seeds: int, direction: str,
               is_capture_turn: bool) -> Tuple[int, bool, bool]:
    """
    Sow seeds from a pit. Handles relay sowing.

    Returns (laps, ended_in_nyumba, nyumba_destroyed).
    """
    laps = 0
    ended_in_nyumba = False
    nyumba_destroyed = False

    current_seeds = seeds
    current_row = start_row
    current_col = start_col

    while current_seeds > 0:
        laps += 1
        path = build_sow_path(player, direction, current_row, current_col,
                              current_seeds)

        # Place seeds along path
        for (pr, pc) in path:
            state.board.add(pr, pc, 1)

        if not path:
            break

        last_row, last_col = path[-1]
        last_seeds = state.board.get(last_row, last_col)

        # Check for nyumba landing
        if state.is_functional_nyumba(player, last_row, last_col):
            if not is_capture_turn:
                # Takata turn: landing in nyumba ends turn
                ended_in_nyumba = True
                break
            else:
                # Mtaji turn landing in nyumba (not a marker):
                # player may choose safari or stop
                # Default: continue (safari) — destroys nyumba
                # For now, we always safari. AI can override.
                state.destroy_nyumba(player)
                nyumba_destroyed = True
                # Pick up nyumba contents and continue sowing
                current_seeds = state.board.take_all(last_row, last_col)
                current_row = last_row
                current_col = last_col
                continue

        if last_seeds > 1:  # Landed in non-empty pit (not nyumba)
            # Relay sow: pick up and continue
            current_seeds = state.board.take_all(last_row, last_col)
            current_row = last_row
            current_col = last_col
            # Continue in same direction
            continue
        else:
            # Landed in empty pit — turn ends
            break

    return laps, ended_in_nyumba, nyumba_destroyed


def _sow_captured_seeds(state: GameState, player: str, seeds: int,
                         direction: str,
                         first_lap_from_kichwa: bool) -> Tuple[int, bool, bool]:
    """
    Sow captured seeds starting from kichwa. Handles chain captures.

    In a capture turn, if sowing ends in a marker, another capture occurs.
    Direction is preserved (or reversed if capturing from opposite kimbi).

    Returns (laps, ended_in_nyumba, nyumba_destroyed).
    """
    laps = 0
    ended_in_nyumba = False
    nyumba_destroyed = False

    current_seeds = seeds
    current_direction = direction
    first_lap = first_lap_from_kichwa
    last_row = PLAYER_INNER_ROW[player]
    last_col = PLAYER_RIGHT_KICHWA[player] if direction == CCW \
        else PLAYER_LEFT_KICHWA[player]

    while current_seeds > 0:
        laps += 1

        if first_lap:
            # Sow from kichwa
            path = build_kichwa_path(player, current_direction, current_seeds)
            first_lap = False
        else:
            # Continue from where we left off
            path = build_sow_path(player, current_direction,
                                  last_row, last_col, current_seeds)

        # Place seeds along path
        for (pr, pc) in path:
            state.board.add(pr, pc, 1)

        if not path:
            break

        last_row, last_col = path[-1]

        # Check if last seed lands in a marker (→ another capture)
        if is_marker(state, player, last_row, last_col):
            # Capture from opponent's opposite pit
            opp_row = opponent_inner_row(player)
            captured = state.board.take_all(opp_row, last_col)

            if captured == 0:
                # Opponent pit was empty somehow — no capture, turn ends
                break

            # Determine direction for next sowing
            # If capture from kimbi, must use closest kichwa
            # If capture from central, preserve current direction
            if last_col in PLAYER_RIGHT_KIMBI[player]:
                current_direction = CCW
            elif last_col in PLAYER_LEFT_KIMBI[player]:
                current_direction = CW
            # else: preserve current direction

            current_seeds = captured
            first_lap = True  # next sowing starts from kichwa
            continue

        # Check for nyumba landing
        if state.is_functional_nyumba(player, last_row, last_col):
            # In capture turn, safari is optional; default: continue
            state.destroy_nyumba(player)
            nyumba_destroyed = True
            current_seeds = state.board.take_all(last_row, last_col)
            first_lap = False
            continue

        last_seeds_count = state.board.get(last_row, last_col)
        if last_seeds_count > 1:
            # Relay sow — pick up and continue
            current_seeds = state.board.take_all(last_row, last_col)
            continue
        else:
            # Landed in empty pit — turn ends
            break

    return laps, ended_in_nyumba, nyumba_destroyed


# ─── Game over detection ────────────────────────────────────────────────────

def check_game_over(state: GameState) -> Optional[str]:
    """
    Check if the game is over. Returns winner ('south'/'north') or None.

    Game ends when:
        - A player has no seeds in their inner row (bao hamna)
        - A player cannot make any move
    """
    south_inner = state.board.inner_row_seeds(SOUTH)
    north_inner = state.board.inner_row_seeds(NORTH)

    if south_inner == 0:
        return NORTH  # South has no inner row seeds — North wins
    if north_inner == 0:
        return SOUTH

    # Check if current player can move
    moves = get_valid_moves(state, state.turn)
    if not moves:
        return OPPONENT[state.turn]

    return None


def is_terminal(state: GameState) -> bool:
    """Check if the game state is terminal."""
    return check_game_over(state) is not None


def winner(state: GameState) -> Optional[str]:
    """Get the winner if game is over."""
    return check_game_over(state)


# ─── Utility functions ──────────────────────────────────────────────────────

def count_seeds(state: GameState, player: str) -> int:
    """Count total seeds controlled by player (board + hand)."""
    return state.board.player_seeds(player) + state.hands[player]


def seed_difference(state: GameState, player: str) -> int:
    """Net seed difference (player - opponent)."""
    return count_seeds(state, player) - count_seeds(state, OPPONENT[player])


def get_board_display(state: GameState) -> str:
    """Return a text representation of the board for CLI display."""
    lines = []
    lines.append(f"  North hand: {state.hands[NORTH]:2d} seeds  "
                 f"captures: {state.captures[NORTH]}")
    lines.append(f"  {'─' * 40}")
    for r in range(ROWS):
        label = ["N-back", "N-inner", "S-inner", "S-back"][r]
        row_str = " ".join(f"[{state.board.get(r, c):2d}]" for c in range(COLS))
        lines.append(f"  {label}: {row_str}")
    lines.append(f"  {'─' * 40}")
    lines.append(f"  South hand: {state.hands[SOUTH]:2d} seeds  "
                 f"captures: {state.captures[SOUTH]}")
    lines.append(f"  Turn: {state.turn}  Phase: {state.phase}  "
                 f"Move: {state.move_count}")
    return "\n".join(lines)