"""Deterministic Python harness & TAS solvers for ruelalarcon/minorail (MIT, 8450f5e9b716)."""
from __future__ import annotations

from collections import deque
from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib
import json
import sys
import time
from pathlib import Path
from typing import Any

GAME_ID = "ext_py_minorail"
REPO_URL = "https://github.com/ruelalarcon/minorail"
LICENSE_NAME = "MIT"
COMMIT_SHA = "8450f5e9b716"
COMMIT_SHA_FULL = "8450f5e9b7166e4c87be4b2e0a7bb61b401774cf"
LEVEL_ID = "sbp_7bag_120p"
TICK_RATE_HZ = 1.0
DEFAULT_MAX_PIECES = 120
TARGET_LINES_FOR_SOLVE = 40
METRIC_LABEL = "Attack Sent (Modern Guideline, 120 pieces, 7-bag SRS+180)"
BOARD_WIDTH = 10
VISIBLE_HEIGHT = 22
QUEUE_PREVIEW_LEN = 5


def ensure_minorail(repo_path: str | Path) -> None:
    # Python 3.10 compatibility shim for enum.StrEnum (added in 3.11).
    import enum

    if not hasattr(enum, "StrEnum"):
        class _StrEnum(str, enum.Enum):
            def __str__(self) -> str:
                return str(self.value)

        enum.StrEnum = _StrEnum  # type: ignore[attr-defined]

    root = str(Path(repo_path).resolve())
    if root not in sys.path:
        sys.path.insert(0, root)


def _sha256_canonical(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def _board_digest(board: Any) -> str:
    # Hash only occupied rows (from bottom up) for speed and determinism.
    active_rows = []
    for y, row in enumerate(board.rows):
        if any(row):
            active_rows.append(f"{y}:" + bytes(row).hex())
    return hashlib.sha256("|".join(active_rows).encode("utf-8")).hexdigest()[:16]


def format_placement_action(placement: Any) -> str:
    loc = placement.location
    return f"{loc.piece.value}-{loc.rotation.value}-x{loc.x}-y{loc.y}-{placement.spin.value}"


def parse_placement_action(token: str) -> Any:
    from tetris.model.location import PieceLocation
    from tetris.model.piece import Piece
    from tetris.model.placement import Placement
    from tetris.model.rotation import Rotation
    from tetris.model.spin import Spin

    parts = token.split("-")
    if len(parts) != 5:
        raise ValueError(f"Invalid placement token: {token!r}")
    piece_str, rot_str, x_str, y_str, spin_str = parts
    if not x_str.startswith("x") or not y_str.startswith("y"):
        raise ValueError(f"Invalid coordinate fields in token: {token!r}")
    return Placement(
        location=PieceLocation(
            piece=Piece(piece_str),
            rotation=Rotation(rot_str),
            x=int(x_str[1:]),
            y=int(y_str[1:]),
        ),
        spin=Spin(spin_str),
    )


def clone_board(board: Any) -> Any:
    from tetris.model.board import Board

    b = Board.__new__(Board)
    b.rows = [bytearray(row) for row in board.rows]
    return b


def clone_state(state: Any) -> Any:
    from tetris.game.state import GameState

    return GameState(
        board=clone_board(state.board),
        active=state.active,
        queue=list(state.queue),
        hold=state.hold,
        combo=state.combo,
        back_to_back=state.back_to_back,
        hold_used_this_turn=state.hold_used_this_turn,
    )


def make_initial_state(seed: int, rules: Any, num_pieces: int = DEFAULT_MAX_PIECES) -> Any:
    from tetris.game.state import GameState, spawn_location
    from tetris.model.board import Board
    from tetris.randomizer.seven_bag import SevenBag

    bag = SevenBag(seed=seed)
    # Generate enough pieces so hold + queue never exhausts within budget.
    total_gen = num_pieces + QUEUE_PREVIEW_LEN + 10
    stream = [bag.next() for _ in range(total_gen)]
    active = spawn_location(stream[0], x=rules.spawn_x, y=rules.spawn_y)
    return GameState(
        board=Board.empty(width=rules.board_width, height=rules.board_height),
        active=active,
        queue=stream[1:],
        hold=None,
        combo=0,
        back_to_back=0,
        hold_used_this_turn=False,
    )


def _board_drop_distance(board: Any, piece: Any, rot: Any, x: int, y: int) -> int:
    from tetris.pieces.cells import relative_piece_cells

    offsets = relative_piece_cells(piece, rot)
    w = board.width
    h = board.height
    rows = board.rows
    d = 0
    while True:
        nd = d + 1
        for dx, dy in offsets:
            nx = x + dx
            ny = y - nd + dy
            if ny < 0 or ny >= h or nx < 0 or nx >= w or rows[ny][nx]:
                return d
        d = nd


def enumerate_placements(board: Any, piece: Any, rules: Any) -> list[Any]:
    """Enumerate reachable placements (including T-spin kicks) fast via sonic-drop BFS."""
    from tetris.kicks.registry import kick_table
    from tetris.model.location import PieceLocation
    from tetris.model.placement import Placement
    from tetris.model.rotation import Rotation, rot_ccw, rot_cw
    from tetris.model.spin import Spin
    from tetris.movegen.collision import obstructed
    from tetris.movegen.rotation import try_rotate, try_rotate_180
    from tetris.spin.detection import detect_spin

    spawn_x, spawn_y, spawn_rot = rules.spawn_x, rules.spawn_y, Rotation.North
    if obstructed(board, piece, spawn_rot, spawn_x, spawn_y):
        spawn_y += 1
        if obstructed(board, piece, spawn_rot, spawn_x, spawn_y):
            return []

    kt = kick_table(rules.kickset)
    use_rot180 = rules.rot180
    is_t = piece.value == "T"
    w = board.width
    rows = board.rows

    # Compute surface top_y for fast sky skipping
    top_y = -1
    for y in range(board.height - 1, -1, -1):
        if any(rows[y]):
            top_y = y
            break

    # Phase 1: sweep all (x, rot) reachable at spawn height without obstruction
    start_sky = (spawn_x, spawn_y, spawn_rot)
    sky_visited = {start_sky}
    sky_q: deque[tuple[int, int, Any]] = deque([start_sky])
    spin_rank = {Spin.none: 0, Spin.mini: 1, Spin.full: 2}
    landings: dict[tuple[int, int, Any], Any] = {}
    tuck_q: deque[tuple[int, int, Any, bool, int]] = deque()
    tuck_visited: set[tuple[int, int, Any, bool, int]] = set()

    while sky_q:
        cx, cy, crot = sky_q.popleft()
        dd = _board_drop_distance(board, piece, crot, cx, cy)
        ly = cy - dd
        key = (cx, ly, crot)
        if key not in landings:
            landings[key] = Placement(
                location=PieceLocation(piece, crot, cx, ly),
                spin=Spin.none,
            )
        # Seed tuck/spin search from the sonic-dropped landing position (and if stack is tall enough)
        if top_y >= 1:
            ts = (cx, ly, crot, False, 0)
            if ts not in tuck_visited:
                tuck_visited.add(ts)
                tuck_q.append(ts)

        # Horizontal shifts at spawn height
        if not obstructed(board, piece, crot, cx - 1, cy):
            ns = (cx - 1, cy, crot)
            if ns not in sky_visited:
                sky_visited.add(ns)
                sky_q.append(ns)
        if not obstructed(board, piece, crot, cx + 1, cy):
            ns = (cx + 1, cy, crot)
            if ns not in sky_visited:
                sky_visited.add(ns)
                sky_q.append(ns)
        # Rotations at spawn height (keep sky sweep bounded near spawn_y)
        for target_rot in (rot_cw(crot), rot_ccw(crot)):
            r = try_rotate(board, piece, crot, target_rot, cx, cy, rules.kickset)
            if r is not None and abs(r[1] - spawn_y) <= 1 and r not in sky_visited:
                sky_visited.add(r)
                sky_q.append(r)
        if use_rot180:
            r = try_rotate_180(board, piece, crot, cx, cy, rules.kickset)
            if r is not None and abs(r[1] - spawn_y) <= 1 and r not in sky_visited:
                sky_visited.add(r)
                sky_q.append(r)

    # Phase 2: explore tucks, kicks, and T-spins near/under the stack surface
    max_tuck_y = top_y + 2
    while tuck_q:
        cx, cy, crot, rotated, kick_idx = tuck_q.popleft()
        dd = _board_drop_distance(board, piece, crot, cx, cy)
        ly = cy - dd
        land_spin = Spin.none
        if is_t and rotated and dd == 0:
            land_spin = detect_spin(
                PieceLocation(piece, crot, cx, ly),
                board,
                rules=rules,
                rotated=True,
                kick_index=kick_idx,
            )
        key = (cx, ly, crot)
        prev = landings.get(key)
        if prev is None or spin_rank[land_spin] > spin_rank[prev.spin]:
            landings[key] = Placement(
                location=PieceLocation(piece, crot, cx, ly),
                spin=land_spin,
            )

        if cy > max_tuck_y:
            continue

        # Only explore horizontal/soft-drop/rotations near the stack
        if not obstructed(board, piece, crot, cx - 1, cy):
            ns = (cx - 1, cy, crot, False, 0)
            if ns not in tuck_visited:
                tuck_visited.add(ns)
                tuck_q.append(ns)
        if not obstructed(board, piece, crot, cx + 1, cy):
            ns = (cx + 1, cy, crot, False, 0)
            if ns not in tuck_visited:
                tuck_visited.add(ns)
                tuck_q.append(ns)
        if dd > 0:
            ns = (cx, ly, crot, False, 0)
            if ns not in tuck_visited:
                tuck_visited.add(ns)
                tuck_q.append(ns)
        for target_rot in (rot_cw(crot), rot_ccw(crot)):
            r = try_rotate(board, piece, crot, target_rot, cx, cy, rules.kickset)
            if r is not None:
                nx, ny, nrot = r
                if ny <= max_tuck_y:
                    ki = 0
                    if is_t:
                        kicks = kt.kicks_between(piece, crot, nrot)
                        ki = kicks.index((nx - cx, ny - cy))
                    ns = (nx, ny, nrot, is_t, ki)
                    if ns not in tuck_visited:
                        tuck_visited.add(ns)
                        tuck_q.append(ns)
        if use_rot180:
            r = try_rotate_180(board, piece, crot, cx, cy, rules.kickset)
            if r is not None:
                nx, ny, nrot = r
                if ny <= max_tuck_y:
                    ki = 0
                    if is_t:
                        kicks = kt.kicks_between(piece, crot, nrot)
                        ki = kicks.index((nx - cx, ny - cy))
                    ns = (nx, ny, nrot, is_t, ki)
                    if ns not in tuck_visited:
                        tuck_visited.add(ns)
                        tuck_q.append(ns)

    return [landings[k] for k in sorted(landings.keys(), key=lambda t: (t[0], t[1], t[2].value))]


def get_candidate_pieces(state: Any) -> list[Any]:
    """Return distinct playable pieces this turn (active, and hold/next if allowed)."""
    active = state.active.piece
    if state.hold_used_this_turn:
        return [active]
    alt = state.hold if state.hold is not None else (state.queue[0] if state.queue else None)
    if alt is not None and alt != active:
        return [active, alt]
    return [active]


def board_metrics(board: Any) -> tuple[int, int, int, int, int, int]:
    """Return (agg_height, max_height, holes, bumpiness, well_sum, row_trans)."""
    w = board.width
    rows = board.rows
    # Only scan up to highest non-empty row + 1
    top_y = -1
    for y in range(board.height - 1, -1, -1):
        if any(rows[y]):
            top_y = y
            break
    if top_y < 0:
        return 0, 0, 0, 0, 0, 0

    heights = [0] * w
    holes = 0
    for x in range(w):
        col_top = -1
        for y in range(top_y, -1, -1):
            if rows[y][x]:
                col_top = y
                break
        if col_top >= 0:
            heights[x] = col_top + 1
            for y in range(col_top - 1, -1, -1):
                if not rows[y][x]:
                    holes += 1

    agg_h = sum(heights)
    max_h = max(heights)
    bump = sum(abs(heights[i] - heights[i + 1]) for i in range(w - 1))

    well_sum = 0
    for x in range(w):
        left_h = heights[x - 1] if x > 0 else max_h + 2
        right_h = heights[x + 1] if x < w - 1 else max_h + 2
        min_nb = min(left_h, right_h)
        if heights[x] < min_nb:
            well_sum += min_nb - heights[x]

    row_trans = 0
    for y in range(top_y + 1):
        row = rows[y]
        prev = True
        for x in range(w):
            cur = bool(row[x])
            if cur != prev:
                row_trans += 1
            prev = cur
        if not prev:
            row_trans += 1

    return agg_h, max_h, holes, bump, well_sum, row_trans


def eval_baseline_state(board: Any, lines_cleared: int) -> float:
    """Naive 1-ply stacker minimizing height, holes, and bumpiness."""
    agg_h, max_h, holes, bump, _, _ = board_metrics(board)
    return (
        -0.51 * agg_h
        - 0.36 * holes
        - 0.18 * bump
        - 0.30 * max_h
        + 0.76 * lines_cleared
    )


def eval_tas_board(
    board: Any,
    *,
    combo: int,
    back_to_back: int,
    has_hold_t: bool,
    has_hold_i: bool,
    attack_gain: int,
    lines_cleared: int,
    perfect_clear: bool,
    is_tspin: bool,
    profile: str = "balanced",
) -> float:
    """Rich heuristic for placement-search TAS targeting Modern Guideline attack & PCs."""
    agg_h, max_h, holes, bump, well_sum, row_trans = board_metrics(board)

    if profile == "pc_hunter":
        w_atk = 18.0
        w_pc = 400.0
        w_hole = -14.0
        w_bump = -2.0
        w_agg = -1.2
        w_max = -2.2
        w_b2b = 14.0
        w_tspin = 22.0
        w_well = -0.8
        w_single_pen = -5.0
    elif profile == "b2b_attack":
        w_atk = 26.0
        w_pc = 320.0
        w_hole = -12.0
        w_bump = -1.6
        w_agg = -0.7
        w_max = -2.0
        w_b2b = 20.0
        w_tspin = 30.0
        w_well = 0.0
        w_single_pen = -6.0
    elif profile == "right_well":
        w_atk = 30.0
        w_pc = 360.0
        w_hole = -16.0
        w_bump = -1.4
        w_agg = -0.4
        w_max = -1.6
        w_b2b = 26.0
        w_tspin = 28.0
        w_well = 0.0
        w_single_pen = -16.0
    else:  # balanced
        w_atk = 22.0
        w_pc = 350.0
        w_hole = -13.0
        w_bump = -1.8
        w_agg = -0.9
        w_max = -2.1
        w_b2b = 16.0
        w_tspin = 26.0
        w_well = -0.4
        w_single_pen = -5.5

    score = (
        w_atk * attack_gain
        + (w_pc if perfect_clear else 0.0)
        + (w_tspin if is_tspin else 0.0)
        + w_b2b * (1.0 if back_to_back > 0 else 0.0)
        + 4.0 * max(0, combo - 1)
        + w_hole * holes
        + w_bump * bump
        + w_agg * agg_h
        + w_max * max_h
        + w_well * well_sum
        - 1.4 * row_trans
    )

    if max_h > 14:
        score -= (max_h - 14) * 18.0
    if max_h > 18:
        score -= (max_h - 18) * 60.0

    # Slight penalty for wasting lines on singles/doubles when board is low & safe
    if max_h < 12 and not perfect_clear and not is_tspin:
        if lines_cleared == 1:
            score += w_single_pen
        elif lines_cleared == 2:
            score += w_single_pen * 0.4
    if lines_cleared == 4:
        score += 18.0

    # Bonus for keeping T or I in hold
    if has_hold_t:
        score += 2.5
    if has_hold_i:
        score += 2.0

    # Slight reward for parity-friendly clean 1-wide well when safe
    if max_h < 12 and holes == 0 and well_sum >= 3 and well_sum <= 5:
        score += 3.5

    if profile == "right_well" and max_h < 16:
        # Reward keeping column 9 completely open as a Tetris well while keeping cols 0..8 flat.
        rows = board.rows
        col9_blocked = any(rows[y][9] for y in range(max_h + 1))
        if not col9_blocked:
            score += 18.0
        heights9 = []
        for x in range(9):
            ch = 0
            for y in range(max_h, -1, -1):
                if rows[y][x]:
                    ch = y + 1
                    break
            heights9.append(ch)
        min9 = min(heights9)
        if min9 > 0 and max(heights9) - min9 <= 3:
            score += 6.0
        if lines_cleared == 4:
            score += 45.0
        elif lines_cleared in (1, 2, 3) and not is_tspin and not perfect_clear and max_h < 13:
            score -= 10.0

    return score


@dataclass
class RunResult:
    agent_id: str
    seed: int
    actions: list[str]
    final_score: int
    lines_cleared: int
    perfect_clears: int
    t_spins: int
    tetrises: int
    max_combo: int
    max_b2b: int
    pieces_placed: int
    topped_out: bool
    budget_exceeded: bool
    solved: bool
    determinism_hash: str
    actions_sha256: str
    line_clear_counts: dict[str, int]
    elapsed_s: float
    extra_solver: dict[str, Any]


def _step_stats_trace(
    pieces_placed: int,
    total_attack: int,
    lines_cleared: int,
    combo: int,
    b2b: int,
    topped_out: bool,
    board: Any,
) -> dict[str, Any]:
    return {
        "p": pieces_placed,
        "atk": total_attack,
        "l": lines_cleared,
        "c": combo,
        "b2b": b2b,
        "top": topped_out,
        "bh": _board_digest(board),
    }


def run_baseline(repo_path: str | Path, seed: int, max_pieces: int = DEFAULT_MAX_PIECES) -> RunResult:
    ensure_minorail(repo_path)
    from tetris.attack.modern_guideline import ModernGuidelineAttackCalculator
    from tetris.model.rules import Rules
    from tetris.model.spin import Spin

    t0 = time.perf_counter()
    rules = Rules()
    calc = ModernGuidelineAttackCalculator()
    state = make_initial_state(seed, rules, max_pieces)

    actions: list[str] = []
    trace: list[dict[str, Any]] = []
    total_attack = 0
    total_lines = 0
    perfect_clears = 0
    t_spins = 0
    tetrises = 0
    max_combo = 0
    max_b2b = 0
    line_clear_counts = {"1": 0, "2": 0, "3": 0, "4": 0}
    topped_out = False

    for _ in range(max_pieces):
        # Naive baseline plays active piece only (no hold, 1-ply).
        placements = enumerate_placements(state.board, state.active.piece, rules)
        if not placements:
            topped_out = True
            break

        best_p = None
        best_val = -1e18
        for p in placements:
            ns = clone_state(state)
            applied = ns.apply_move(p, rules)
            if applied is None:
                continue
            val = eval_baseline_state(ns.board, applied.lines_cleared)
            if val > best_val:
                best_val = val
                best_p = p

        if best_p is None:
            topped_out = True
            break

        applied = state.apply_move(best_p, rules)
        if applied is None:
            topped_out = True
            break

        actions.append(format_placement_action(best_p))
        atk = sum(calc.packets(applied))
        total_attack += atk
        total_lines += applied.lines_cleared
        if applied.lines_cleared in (1, 2, 3, 4):
            line_clear_counts[str(applied.lines_cleared)] += 1
        if applied.lines_cleared == 4:
            tetrises += 1
        if applied.perfect_clear:
            perfect_clears += 1
        if best_p.location.piece.value == "T" and best_p.spin != Spin.none and applied.lines_cleared > 0:
            t_spins += 1
        if state.combo > max_combo:
            max_combo = state.combo
        if state.back_to_back > max_b2b:
            max_b2b = state.back_to_back

        trace.append(
            _step_stats_trace(len(actions), total_attack, total_lines, state.combo, state.back_to_back, False, state.board)
        )

    elapsed = time.perf_counter() - t0
    solved = (total_lines >= TARGET_LINES_FOR_SOLVE) and (not topped_out)
    budget_exceeded = (len(actions) >= max_pieces) and (not solved)
    return RunResult(
        agent_id="baseline",
        seed=seed,
        actions=actions,
        final_score=total_attack,
        lines_cleared=total_lines,
        perfect_clears=perfect_clears,
        t_spins=t_spins,
        tetrises=tetrises,
        max_combo=max_combo,
        max_b2b=max_b2b,
        pieces_placed=len(actions),
        topped_out=topped_out,
        budget_exceeded=budget_exceeded,
        solved=solved,
        determinism_hash=_sha256_canonical(trace),
        actions_sha256=_sha256_canonical(actions),
        line_clear_counts=line_clear_counts,
        elapsed_s=round(elapsed, 4),
        extra_solver={"strategy": "naive_1ply_no_hold"},
    )


def _run_tas_profile(
    seed: int,
    max_pieces: int,
    profile: str,
    beam_width: int = 8,
    second_ply_k: int = 6,
) -> RunResult:
    from tetris.attack.modern_guideline import ModernGuidelineAttackCalculator
    from tetris.model.rules import Rules
    from tetris.model.spin import Spin

    t0 = time.perf_counter()
    rules = Rules()
    calc = ModernGuidelineAttackCalculator()
    state = make_initial_state(seed, rules, max_pieces)

    actions: list[str] = []
    trace: list[dict[str, Any]] = []
    total_attack = 0
    total_lines = 0
    perfect_clears = 0
    t_spins = 0
    tetrises = 0
    max_combo = 0
    max_b2b = 0
    line_clear_counts = {"1": 0, "2": 0, "3": 0, "4": 0}
    topped_out = False

    # Beam search with rolling lookahead: at each step, pick the best first move
    # among top-beam candidates evaluated via 2-ply lookahead with hold.
    for _ in range(max_pieces):
        cand_pieces = get_candidate_pieces(state)
        ply1: list[tuple[float, Any, Any, int, int, bool, bool]] = []
        for piece in cand_pieces:
            placements = enumerate_placements(state.board, piece, rules)
            for p in placements:
                ns = clone_state(state)
                applied = ns.apply_move(p, rules)
                if applied is None:
                    continue
                atk1 = sum(calc.packets(applied))
                is_ts1 = piece.value == "T" and p.spin != Spin.none and applied.lines_cleared > 0
                has_ht = ns.hold is not None and ns.hold.value == "T"
                has_hi = ns.hold is not None and ns.hold.value == "I"
                v1 = eval_tas_board(
                    ns.board,
                    combo=ns.combo,
                    back_to_back=ns.back_to_back,
                    has_hold_t=has_ht,
                    has_hold_i=has_hi,
                    attack_gain=atk1,
                    lines_cleared=applied.lines_cleared,
                    perfect_clear=applied.perfect_clear,
                    is_tspin=is_ts1,
                    profile=profile,
                )
                ply1.append((v1, p, ns, atk1, applied.lines_cleared, applied.perfect_clear, is_ts1))

        if not ply1:
            topped_out = True
            break

        # Deterministic sort descending by v1, tie-broken by action token
        ply1.sort(key=lambda item: (-item[0], format_placement_action(item[1])))
        top_cands = ply1[:beam_width]

        best_p = None
        best_val = -1e18
        for v1, p1, s1, atk1, lc1, pc1, ts1 in top_cands:
            best_v2 = v1
            if second_ply_k > 0 and s1.queue:
                cand2 = get_candidate_pieces(s1)
                found2 = False
                max_v2 = -1e18
                for piece2 in cand2:
                    placements2 = enumerate_placements(s1.board, piece2, rules)
                    for p2 in placements2:
                        s2 = clone_state(s1)
                        app2 = s2.apply_move(p2, rules)
                        if app2 is None:
                            continue
                        found2 = True
                        atk2 = sum(calc.packets(app2))
                        is_ts2 = piece2.value == "T" and p2.spin != Spin.none and app2.lines_cleared > 0
                        has_ht2 = s2.hold is not None and s2.hold.value == "T"
                        has_hi2 = s2.hold is not None and s2.hold.value == "I"
                        v2 = eval_tas_board(
                            s2.board,
                            combo=s2.combo,
                            back_to_back=s2.back_to_back,
                            has_hold_t=has_ht2,
                            has_hold_i=has_hi2,
                            attack_gain=atk1 + atk2,
                            lines_cleared=app2.lines_cleared,
                            perfect_clear=app2.perfect_clear or pc1,
                            is_tspin=is_ts2,
                            profile=profile,
                        )
                        if ts1:
                            v2 += 12.0
                        if pc1:
                            v2 += 250.0
                        if v2 > max_v2:
                            max_v2 = v2
                if found2:
                    best_v2 = max_v2
                else:
                    best_v2 = -1e12
            if best_v2 > best_val:
                best_val = best_v2
                best_p = p1

        if best_p is None:
            topped_out = True
            break

        applied = state.apply_move(best_p, rules)
        if applied is None:
            topped_out = True
            break

        actions.append(format_placement_action(best_p))
        atk = sum(calc.packets(applied))
        total_attack += atk
        total_lines += applied.lines_cleared
        if applied.lines_cleared in (1, 2, 3, 4):
            line_clear_counts[str(applied.lines_cleared)] += 1
        if applied.lines_cleared == 4:
            tetrises += 1
        if applied.perfect_clear:
            perfect_clears += 1
        if best_p.location.piece.value == "T" and best_p.spin != Spin.none and applied.lines_cleared > 0:
            t_spins += 1
        if state.combo > max_combo:
            max_combo = state.combo
        if state.back_to_back > max_b2b:
            max_b2b = state.back_to_back

        trace.append(
            _step_stats_trace(len(actions), total_attack, total_lines, state.combo, state.back_to_back, False, state.board)
        )

    elapsed = time.perf_counter() - t0
    solved = (total_lines >= TARGET_LINES_FOR_SOLVE) and (not topped_out)
    budget_exceeded = (len(actions) >= max_pieces) and (not solved)
    return RunResult(
        agent_id="tas_solver",
        seed=seed,
        actions=actions,
        final_score=total_attack,
        lines_cleared=total_lines,
        perfect_clears=perfect_clears,
        t_spins=t_spins,
        tetrises=tetrises,
        max_combo=max_combo,
        max_b2b=max_b2b,
        pieces_placed=len(actions),
        topped_out=topped_out,
        budget_exceeded=budget_exceeded,
        solved=solved,
        determinism_hash=_sha256_canonical(trace),
        actions_sha256=_sha256_canonical(actions),
        line_clear_counts=line_clear_counts,
        elapsed_s=round(elapsed, 4),
        extra_solver={"profile": profile, "beam_width": beam_width},
    )


def run_tas_solver(repo_path: str | Path, seed: int, max_pieces: int = DEFAULT_MAX_PIECES) -> RunResult:
    """Deterministic portfolio of 2-ply hold-aware placement-search TAS profiles."""
    ensure_minorail(repo_path)
    t0 = time.perf_counter()
    profiles = [
        ("balanced", 8),
        ("b2b_attack", 8),
        ("pc_hunter", 8),
        ("right_well", 8),
    ]
    candidates: list[RunResult] = []
    for prof, bw in profiles:
        candidates.append(_run_tas_profile(seed, max_pieces, prof, beam_width=bw))

    # Pick best by (solved, attack, lines, perfect_clears, -topped_out)
    best = max(
        candidates,
        key=lambda r: (
            1 if r.solved else 0,
            r.final_score,
            r.lines_cleared,
            r.perfect_clears,
            0 if r.topped_out else 1,
        ),
    )
    total_elapsed = round(time.perf_counter() - t0, 4)
    best.elapsed_s = total_elapsed
    best.extra_solver = {
        "selected_profile": best.extra_solver.get("profile"),
        "elapsed_s": total_elapsed,
        "candidates": [
            {
                "profile": c.extra_solver.get("profile"),
                "attack": c.final_score,
                "lines": c.lines_cleared,
                "perfect_clears": c.perfect_clears,
                "t_spins": c.t_spins,
                "tetrises": c.tetrises,
                "solved": c.solved,
                "elapsed_s": c.elapsed_s,
            }
            for c in candidates
        ],
    }
    return best


def replay_actions(
    repo_path: str | Path,
    seed: int,
    actions: list[str],
    max_pieces: int = DEFAULT_MAX_PIECES,
) -> dict[str, Any]:
    """Re-execute a recorded action list strictly through minorail's GameState."""
    ensure_minorail(repo_path)
    from tetris.attack.modern_guideline import ModernGuidelineAttackCalculator
    from tetris.model.rules import Rules
    from tetris.model.spin import Spin

    rules = Rules()
    calc = ModernGuidelineAttackCalculator()
    state = make_initial_state(seed, rules, max_pieces)

    trace: list[dict[str, Any]] = []
    total_attack = 0
    total_lines = 0
    perfect_clears = 0
    t_spins = 0
    tetrises = 0
    max_combo = 0
    max_b2b = 0
    topped_out = False

    for i, token in enumerate(actions):
        placement = parse_placement_action(token)
        applied = state.apply_move(placement, rules)
        if applied is None:
            raise ValueError(f"Illegal action at index {i}: {token}")
        atk = sum(calc.packets(applied))
        total_attack += atk
        total_lines += applied.lines_cleared
        if applied.lines_cleared == 4:
            tetrises += 1
        if applied.perfect_clear:
            perfect_clears += 1
        if placement.location.piece.value == "T" and placement.spin != Spin.none and applied.lines_cleared > 0:
            t_spins += 1
        if state.combo > max_combo:
            max_combo = state.combo
        if state.back_to_back > max_b2b:
            max_b2b = state.back_to_back
        trace.append(
            _step_stats_trace(i + 1, total_attack, total_lines, state.combo, state.back_to_back, False, state.board)
        )

    solved = (total_lines >= TARGET_LINES_FOR_SOLVE) and (not topped_out)
    budget_exceeded = (len(actions) >= max_pieces) and (not solved)
    return {
        "final_score": total_attack,
        "lines_cleared": total_lines,
        "perfect_clears": perfect_clears,
        "t_spins": t_spins,
        "tetrises": tetrises,
        "max_combo": max_combo,
        "max_b2b": max_b2b,
        "pieces_placed": len(actions),
        "topped_out": topped_out,
        "budget_exceeded": budget_exceeded,
        "solved": solved,
        "determinism_hash": _sha256_canonical(trace),
        "actions_sha256": _sha256_canonical(actions),
    }


def result_to_replay_json(res: RunResult, *, double_run_ok: bool, notes: str) -> dict[str, Any]:
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": LEVEL_ID,
        "rng_seed": res.seed,
        "tick_rate_hz": TICK_RATE_HZ,
        "actions": res.actions,
        "final_score": res.final_score,
        "frames_or_moves": res.pieces_placed,
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "solved": res.solved,
        "determinism_hash": res.determinism_hash,
        "actions_sha256": res.actions_sha256,
        "agent_id": res.agent_id,
        "verified_at": now,
        "verified_double_run": bool(double_run_ok),
        "notes": notes,
        "extra": {
            "solved": res.solved,
            "lines_cleared": res.lines_cleared,
            "target_lines": TARGET_LINES_FOR_SOLVE,
            "perfect_clears": res.perfect_clears,
            "t_spins": res.t_spins,
            "tetrises": res.tetrises,
            "max_combo": res.max_combo,
            "max_b2b": res.max_b2b,
            "pieces_placed": res.pieces_placed,
            "max_pieces": DEFAULT_MAX_PIECES,
            "topped_out": res.topped_out,
            "budget_exceeded": res.budget_exceeded,
            "line_clear_counts": res.line_clear_counts,
            "double_run_match": bool(double_run_ok),
            "elapsed_s": res.elapsed_s,
            "commit_sha_full": COMMIT_SHA_FULL,
            "license": LICENSE_NAME,
            "repo_url": REPO_URL,
            "solver": res.extra_solver,
        },
    }


def verify_replay_dict(repo_path: str | Path, payload: dict[str, Any]) -> tuple[bool, str]:
    seed = int(payload["rng_seed"])
    actions = list(payload["actions"])
    max_pieces = int(payload.get("extra", {}).get("max_pieces", DEFAULT_MAX_PIECES))
    r1 = replay_actions(repo_path, seed, actions, max_pieces)
    r2 = replay_actions(repo_path, seed, actions, max_pieces)
    if r1 != r2:
        return False, "Double-run mismatch between run1 and run2"
    if r1["determinism_hash"] != payload["determinism_hash"]:
        return False, f"determinism_hash mismatch: {r1['determinism_hash']} != {payload['determinism_hash']}"
    if r1["actions_sha256"] != payload["actions_sha256"]:
        return False, f"actions_sha256 mismatch: {r1['actions_sha256']} != {payload['actions_sha256']}"
    if r1["final_score"] != payload["final_score"]:
        return False, f"final_score mismatch: {r1['final_score']} != {payload['final_score']}"
    if r1["solved"] != payload["solved"]:
        return False, f"solved mismatch: {r1['solved']} != {payload['solved']}"
    if payload.get("extra", {}).get("solved") != payload["solved"]:
        return False, "extra.solved != top-level solved"
    return True, "OK"
