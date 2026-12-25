"""Deterministic Python harness & TAS solvers for fchange/tetris_for_laya (MIT, 700826f4)."""
from __future__ import annotations

import hashlib
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

GAME_ID = "ext_py_tetris_for_laya"
COMMIT_SHA = "700826f4"
LEVEL_ID = "standard_10x20_200p"
TICK_RATE_HZ = 1.0  # placement-turn mode via TetrisGame.apply_placement()
DEFAULT_MAX_PIECES = 200
BOARD_WIDTH = 10
BOARD_HEIGHT = 20


def ensure_tetris_for_laya(repo_path: str | Path) -> None:
    """Add ``<repo>/src`` to sys.path so ``tetris_for_laya.game`` can be imported."""
    root = Path(repo_path).resolve()
    src = root / "src"
    target = str(src if src.is_dir() else root)
    if target not in sys.path:
        sys.path.insert(0, target)


def _sha256_canonical(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def compute_actions_sha256(actions: list[str]) -> str:
    return _sha256_canonical(actions)


def _board_digest(board: list[list[str | None]]) -> str:
    rows = ["".join(cell if cell is not None else "." for cell in row) for row in board]
    return hashlib.sha256("\n".join(rows).encode("utf-8")).hexdigest()[:16]


def _state_snapshot(g: Any) -> dict[str, Any]:
    return {
        "pieces": g.pieces,
        "score": g.score,
        "lines": g.lines,
        "level": g.level,
        "game_over": bool(g.game_over),
        "current": g.current.kind,
        "next": g.next_kind,
        "board_hash": _board_digest(g._board),
    }


def clone_game(g: Any, TetrisGameCls: Any) -> Any:
    """Exact deterministic clone of ``TetrisGame`` including RNG state and bag."""
    c = TetrisGameCls.__new__(TetrisGameCls)
    c._random = type(g._random)()
    c._random.setstate(g._random.getstate())
    c._bag = list(g._bag)
    c._board = [row.copy() for row in g._board]
    c.score = g.score
    c.lines = g.lines
    c.start_level = g.start_level
    c.level = g.level
    c.game_over = g.game_over
    c.pieces = g.pieces
    c.steps = g.steps
    c.gravity_phase = g.gravity_phase
    c.current = g.current
    c.next_kind = g.next_kind
    return c


def board_features(
    board: list[list[str | None]],
    piece_cells_y: tuple[int, ...],
) -> tuple[float, int, int, int, int, int, int]:
    """Compute El-Tetris / Pierre Dellacherie board features after a lock."""
    row_trans = 0
    for y in range(BOARD_HEIGHT):
        row = board[y]
        prev = True
        for x in range(BOARD_WIDTH):
            cur = row[x] is not None
            if cur != prev:
                row_trans += 1
            prev = cur
        if not prev:
            row_trans += 1

    col_trans = 0
    holes = 0
    well_sums = 0
    heights = [0] * BOARD_WIDTH
    for x in range(BOARD_WIDTH):
        first_filled = BOARD_HEIGHT
        for y in range(BOARD_HEIGHT):
            if board[y][x] is not None:
                first_filled = y
                break
        heights[x] = BOARD_HEIGHT - first_filled
        prev = False
        for y in range(BOARD_HEIGHT):
            cur = board[y][x] is not None
            if cur != prev:
                col_trans += 1
            if y > first_filled and not cur:
                holes += 1
            prev = cur
        if not prev:
            col_trans += 1

    for x in range(BOARD_WIDTH):
        for y in range(BOARD_HEIGHT):
            if board[y][x] is not None:
                continue
            left_filled = x == 0 or board[y][x - 1] is not None
            right_filled = x == BOARD_WIDTH - 1 or board[y][x + 1] is not None
            if left_filled and right_filled:
                depth = 1
                yy = y + 1
                while yy < BOARD_HEIGHT and board[yy][x] is None:
                    depth += 1
                    yy += 1
                well_sums += depth

    landing_height = BOARD_HEIGHT - ((min(piece_cells_y) + max(piece_cells_y)) / 2.0)
    max_height = max(heights) if heights else 0
    bumpiness = sum(abs(heights[i] - heights[i + 1]) for i in range(BOARD_WIDTH - 1))
    return landing_height, row_trans, col_trans, holes, well_sums, max_height, bumpiness


def evaluate_board_dellacherie(
    board: list[list[str | None]],
    cleared: int,
    top_out: bool,
    piece_cells_y: tuple[int, ...],
    *,
    weights: tuple[float, float, float, float, float, float, float] | None = None,
    tetris_bonus: float = 0.0,
    line_penalty_single: float = 0.0,
    prefer_right_well: float = 0.0,
    score_bonus: float = 0.0,
) -> float:
    """Return heuristic value (higher is better) for a post-placement board."""
    if top_out:
        return -1e9
    lh, row_t, col_t, holes, wells, max_h, bump = board_features(board, piece_cells_y)
    if weights is None:
        # Classic El-Tetris / Dellacherie weights
        w_lh, w_cl, w_rt, w_ct, w_h, w_w, w_mh = (
            -4.500158825082766,
            3.4181268101392694,
            -3.2178882868487753,
            -9.348695305445199,
            -7.899265427351652,
            -3.3855972247263626,
            0.0,
        )
    else:
        w_lh, w_cl, w_rt, w_ct, w_h, w_w, w_mh = weights

    val = (
        w_lh * lh
        + w_cl * cleared
        + w_rt * row_t
        + w_ct * col_t
        + w_h * holes
        + w_w * wells
        + w_mh * max_h
        + score_bonus
    )
    if cleared == 4:
        val += tetris_bonus
    elif cleared == 1 and max_h < 14:
        val -= line_penalty_single
    elif cleared == 2 and max_h < 14:
        val -= line_penalty_single * 0.4

    if prefer_right_well > 0.0 and max_h < 15:
        col9_empty = all(
            board[y][BOARD_WIDTH - 1] is None for y in range(max(0, BOARD_HEIGHT - 12), BOARD_HEIGHT)
        )
        if col9_empty:
            val += prefer_right_well
        heights9 = []
        for x in range(BOARD_WIDTH - 1):
            ff = next((y for y in range(BOARD_HEIGHT) if board[y][x] is not None), BOARD_HEIGHT)
            heights9.append(BOARD_HEIGHT - ff)
        min9 = min(heights9)
        if min9 > 0 and max(heights9) - min9 <= 2:
            val += prefer_right_well * 0.5
        val -= bump * 0.08
    return val



def evaluate_board_tetris_well(
    board: list[list[str | None]],
    cleared: int,
    top_out: bool,
    piece_cells_y: tuple[int, ...],
    *,
    well_col: int = 9,
    penalty_1: float = 120.0,
    penalty_2: float = 180.0,
    penalty_3: float = 200.0,
    bonus_4: float = 2500.0,
    ready_row_bonus: float = 35.0,
    hole_penalty: float = 85.0,
    well_block_penalty: float = 140.0,
    panic_height: int = 15,
) -> float:
    """Specialized Tetris-farming evaluator: build 0..8 flat with col ``well_col`` open, cash in I-piece Tetrises."""
    if top_out:
        return -1e9
    heights = [0] * BOARD_WIDTH
    holes_9 = 0
    for x in range(BOARD_WIDTH):
        ff = BOARD_HEIGHT
        for y in range(BOARD_HEIGHT):
            if board[y][x] is not None:
                ff = y
                break
        heights[x] = BOARD_HEIGHT - ff
        if x != well_col:
            for y in range(ff + 1, BOARD_HEIGHT):
                if board[y][x] is None:
                    holes_9 += 1

    well_h = heights[well_col]
    other_heights = [heights[x] for x in range(BOARD_WIDTH) if x != well_col]
    max_h = max(other_heights)
    avg_h = sum(other_heights) / len(other_heights)
    bump_9 = sum(
        abs(other_heights[i] - other_heights[i + 1]) for i in range(len(other_heights) - 1)
    )
    # Count rows ready for Tetris (all 9 non-well cols filled, well col empty)
    ready_rows = 0
    for y in range(BOARD_HEIGHT):
        row = board[y]
        if row[well_col] is None and all(row[x] is not None for x in range(BOARD_WIDTH) if x != well_col):
            ready_rows += 1

    # Row/col transitions in non-well cols
    row_t = 0
    for y in range(BOARD_HEIGHT):
        row = board[y]
        prev = True
        for x in range(BOARD_WIDTH):
            if x == well_col:
                continue
            cur = row[x] is not None
            if cur != prev:
                row_t += 1
            prev = cur
        if not prev:
            row_t += 1

    val = (
        ready_rows * ready_row_bonus
        - holes_9 * hole_penalty
        - bump_9 * 4.5
        - row_t * 1.8
        - avg_h * (2.5 if max_h < panic_height else 14.0)
        - max(0, max_h - (panic_height - 2)) * 28.0
    )

    # Penalize blocking the well column
    if well_h > 0:
        val -= well_h * well_block_penalty

    # Reward Tetrises massively, strongly penalize burning lines early unless near top
    if cleared == 4:
        val += bonus_4
    elif max_h < panic_height:
        if cleared == 1:
            val -= penalty_1
        elif cleared == 2:
            val -= penalty_2
        elif cleared == 3:
            val -= penalty_3
    else:
        val += cleared * 18.0
    return val


def solve_tetris_well_beam(
    seed: int,
    repo_path: str | Path,
    max_pieces: int = DEFAULT_MAX_PIECES,
    *,
    beam_width: int = 12,
    top_k: int = 4,
    score_weight: float = 0.08,
    well_col: int = 9,
    panic_height: int = 15,
) -> tuple[list[str], dict[str, Any]]:
    """Beam search specialized for Tetris-well farming across exact cloned ``TetrisGame`` states."""
    ensure_tetris_for_laya(repo_path)
    from tetris_for_laya.game import Piece, TetrisGame, piece_cells

    t0 = time.perf_counter()
    root = TetrisGame(seed=seed)
    beam: list[tuple[float, Any, list[str]]] = [(0.0, root, [])]
    finished: list[tuple[int, int, int, Any, list[str]]] = []

    for _step in range(max_pieces):
        next_beam: list[tuple[float, str, Any, list[str]]] = []
        for _rank, g, acts in beam:
            if g.game_over:
                finished.append((g.score, g.lines, 0, g, acts))
                continue
            landings = g.legal_landings()
            kind = g.current.kind
            scored_opts = []
            for ld in landings:
                board, cleared, top_out = g._simulate_landing(ld)
                if top_out:
                    continue
                pc = Piece(kind, ld.rotation, ld.x, ld.y)
                ys = tuple(y for _, y in piece_cells(pc))
                h = evaluate_board_tetris_well(
                    board, cleared, False, ys, well_col=well_col, panic_height=panic_height
                )
                scored_opts.append((h, cleared, ld))
            if not scored_opts:
                finished.append((g.score, g.lines, 0, g, acts))
                continue
            scored_opts.sort(key=lambda t: t[0], reverse=True)
            for h, _cleared, ld in scored_opts[:top_k]:
                c = clone_game(g, TetrisGame)
                c.current = Piece(kind, ld.rotation, ld.x, ld.y)
                c._lock_current()
                act_id = f"{kind}-r{ld.rotation}-x{ld.x}-y{ld.y}"
                new_acts = acts + [act_id]
                board_hash = _board_digest(c._board)
                rank = h + score_weight * c.score
                next_beam.append((rank, board_hash, c, new_acts))
        if not next_beam:
            break
        dedup: dict[tuple[str, int, int], tuple[float, Any, list[str]]] = {}
        for rank, bhash, c, new_acts in next_beam:
            key = (bhash, c.score, c.lines)
            prev = dedup.get(key)
            if prev is None or rank > prev[0]:
                dedup[key] = (rank, c, new_acts)
        candidates = sorted(
            dedup.values(),
            key=lambda item: (item[0], item[1].score, item[1].lines),
            reverse=True,
        )
        beam = candidates[:beam_width]

    for _rank, g, acts in beam:
        finished.append((g.score, g.lines, 0 if g.game_over else 1, g, acts))
    finished.sort(key=lambda t: (t[0], t[1], t[2]), reverse=True)
    best_score, best_lines, _alive, _best_g, best_acts = finished[0]
    return best_acts, {
        "elapsed_s": round(time.perf_counter() - t0, 4),
        "beam_width": beam_width,
        "top_k": top_k,
        "score_weight": score_weight,
        "well_col": well_col,
        "panic_height": panic_height,
        "best_score": best_score,
        "best_lines": best_lines,
    }


def replay_actions(
    seed: int,
    actions: list[str],
    repo_path: str | Path,
    max_pieces: int = DEFAULT_MAX_PIECES,
) -> dict[str, Any]:
    """Replay canonical placement ID actions directly on ``TetrisGame``."""
    ensure_tetris_for_laya(repo_path)
    from tetris_for_laya.game import TetrisGame

    g = TetrisGame(seed=seed)
    trace: list[dict[str, Any]] = [_state_snapshot(g)]
    line_clear_counts = {1: 0, 2: 0, 3: 0, 4: 0}
    for act in actions:
        if g.game_over or g.pieces >= max_pieces:
            break
        opts = {opt.id: opt for opt in g.placement_options()}
        if act not in opts:
            raise ValueError(f"Illegal placement action {act!r} at piece {g.pieces} (seed={seed})")
        cleared = g.apply_placement(opts[act])
        if cleared in line_clear_counts:
            line_clear_counts[cleared] += 1
        trace.append(_state_snapshot(g))
    return {
        "seed": seed,
        "actions_executed": g.pieces,
        "score": g.score,
        "lines": g.lines,
        "level": g.level,
        "game_over": bool(g.game_over),
        "line_clear_counts": {str(k): v for k, v in line_clear_counts.items()},
        "determinism_hash": _sha256_canonical(trace),
        "actions_sha256": compute_actions_sha256(actions),
        "final_state": trace[-1],
    }


def verify_double_run(
    seed: int,
    actions: list[str],
    repo_path: str | Path,
    max_pieces: int = DEFAULT_MAX_PIECES,
) -> tuple[bool, dict[str, Any], dict[str, Any]]:
    r1 = replay_actions(seed, actions, repo_path, max_pieces=max_pieces)
    r2 = replay_actions(seed, actions, repo_path, max_pieces=max_pieces)
    ok = (
        r1["determinism_hash"] == r2["determinism_hash"]
        and r1["actions_sha256"] == r2["actions_sha256"]
        and r1["score"] == r2["score"]
        and r1["lines"] == r2["lines"]
        and r1["actions_executed"] == r2["actions_executed"]
        and r1["game_over"] == r2["game_over"]
    )
    return ok, r1, r2


def solve_baseline(
    seed: int,
    repo_path: str | Path,
    max_pieces: int = DEFAULT_MAX_PIECES,
) -> tuple[list[str], dict[str, Any]]:
    """Baseline 1-ply greedy placement minimizing holes, height, and bumpiness."""
    ensure_tetris_for_laya(repo_path)
    from tetris_for_laya.game import TetrisGame

    t0 = time.perf_counter()
    g = TetrisGame(seed=seed)
    actions: list[str] = []
    while not g.game_over and g.pieces < max_pieces:
        opts = g.placement_options()
        best = max(
            opts,
            key=lambda o: (
                0 if not o.top_out else -1,
                o.lines * 5.0
                - o.holes * 10.0
                - o.max_height * 2.0
                - o.aggregate_height * 0.5
                - o.bumpiness * 0.5,
                -o.landing.y,
                -o.landing.x,
            ),
        )
        actions.append(best.id)
        g.apply_placement(best)
    return actions, {"elapsed_s": round(time.perf_counter() - t0, 4)}


def solve_dellacherie(
    seed: int,
    repo_path: str | Path,
    max_pieces: int = DEFAULT_MAX_PIECES,
    **eval_kwargs: Any,
) -> tuple[list[str], dict[str, Any]]:
    """1-ply Pierre Dellacherie / El-Tetris heuristic solver."""
    ensure_tetris_for_laya(repo_path)
    from tetris_for_laya.game import Piece, TetrisGame, piece_cells

    t0 = time.perf_counter()
    g = TetrisGame(seed=seed)
    actions: list[str] = []
    while not g.game_over and g.pieces < max_pieces:
        opts = g.placement_options()
        best_opt = None
        best_val = -1e18
        for o in opts:
            board, cleared, top_out = g._simulate_landing(o.landing)
            p = Piece(g.current.kind, o.landing.rotation, o.landing.x, o.landing.y)
            ys = tuple(y for _, y in piece_cells(p))
            val = evaluate_board_dellacherie(board, cleared, top_out, ys, **eval_kwargs)
            if val > best_val:
                best_val = val
                best_opt = o
        actions.append(best_opt.id)
        g.apply_placement(best_opt)
    return actions, {"elapsed_s": round(time.perf_counter() - t0, 4)}


def solve_beam_profile(
    seed: int,
    repo_path: str | Path,
    max_pieces: int = DEFAULT_MAX_PIECES,
    *,
    beam_width: int = 8,
    top_k: int = 4,
    score_weight: float = 0.0,
    eval_kwargs: dict[str, Any] | None = None,
) -> tuple[list[str], dict[str, Any]]:
    """Fast deterministic beam search over exact cloned ``TetrisGame`` states."""
    ensure_tetris_for_laya(repo_path)
    from tetris_for_laya.game import Piece, TetrisGame, piece_cells

    t0 = time.perf_counter()
    kw = eval_kwargs or {}
    root = TetrisGame(seed=seed)
    beam: list[tuple[float, Any, list[str]]] = [(0.0, root, [])]
    finished: list[tuple[int, int, int, Any, list[str]]] = []

    for _step in range(max_pieces):
        next_beam: list[tuple[float, str, Any, list[str]]] = []
        for _rank, g, acts in beam:
            if g.game_over:
                finished.append((g.score, g.lines, 0, g, acts))
                continue
            landings = g.legal_landings()
            kind = g.current.kind
            scored_opts = []
            for ld in landings:
                board, cleared, top_out = g._simulate_landing(ld)
                if top_out:
                    continue
                pc = Piece(kind, ld.rotation, ld.x, ld.y)
                ys = tuple(y for _, y in piece_cells(pc))
                h = evaluate_board_dellacherie(board, cleared, False, ys, **kw)
                scored_opts.append((h, cleared, ld))
            if not scored_opts:
                finished.append((g.score, g.lines, 0, g, acts))
                continue
            scored_opts.sort(key=lambda t: t[0], reverse=True)
            for h, _cleared, ld in scored_opts[:top_k]:
                c = clone_game(g, TetrisGame)
                # Direct internal lock after legal_landings() check (identical to apply_placement)
                c.current = Piece(kind, ld.rotation, ld.x, ld.y)
                c._lock_current()
                act_id = f"{kind}-r{ld.rotation}-x{ld.x}-y{ld.y}"
                new_acts = acts + [act_id]
                board_hash = _board_digest(c._board)
                rank = h + score_weight * c.score
                next_beam.append((rank, board_hash, c, new_acts))
        if not next_beam:
            break
        dedup: dict[tuple[str, int, int], tuple[float, Any, list[str]]] = {}
        for rank, bhash, c, new_acts in next_beam:
            key = (bhash, c.score, c.lines)
            prev = dedup.get(key)
            if prev is None or rank > prev[0]:
                dedup[key] = (rank, c, new_acts)
        candidates = sorted(
            dedup.values(),
            key=lambda item: (item[0], item[1].score, item[1].lines),
            reverse=True,
        )
        beam = candidates[:beam_width]

    for _rank, g, acts in beam:
        finished.append((g.score, g.lines, 0 if g.game_over else 1, g, acts))
    finished.sort(key=lambda t: (t[0], t[1], t[2]), reverse=True)
    best_score, best_lines, _alive, _best_g, best_acts = finished[0]
    return best_acts, {
        "elapsed_s": round(time.perf_counter() - t0, 4),
        "beam_width": beam_width,
        "top_k": top_k,
        "score_weight": score_weight,
        "best_score": best_score,
        "best_lines": best_lines,
    }


def solve_tas_portfolio(
    seed: int,
    repo_path: str | Path,
    max_pieces: int = DEFAULT_MAX_PIECES,
) -> tuple[list[str], dict[str, Any]]:
    """Deterministic multi-strategy TAS portfolio optimizing (score, lines, alive)."""
    t0 = time.perf_counter()
    profiles: list[tuple[str, Any]] = [
        ("dellacherie_classic", lambda: solve_dellacherie(seed, repo_path, max_pieces)),
        (
            "twell_r9_w12_p15",
            lambda: solve_tetris_well_beam(
                seed, repo_path, max_pieces, beam_width=12, top_k=4, score_weight=0.06, well_col=9, panic_height=15
            ),
        ),
        (
            "twell_r9_w16_p16",
            lambda: solve_tetris_well_beam(
                seed, repo_path, max_pieces, beam_width=16, top_k=4, score_weight=0.10, well_col=9, panic_height=16
            ),
        ),
        (
            "twell_r9_w16_p17",
            lambda: solve_tetris_well_beam(
                seed, repo_path, max_pieces, beam_width=16, top_k=4, score_weight=0.15, well_col=9, panic_height=17
            ),
        ),
        (
            "twell_l0_w12_p16",
            lambda: solve_tetris_well_beam(
                seed, repo_path, max_pieces, beam_width=12, top_k=4, score_weight=0.10, well_col=0, panic_height=16
            ),
        ),
    ]
    best_name = ""
    best_acts: list[str] = []
    best_res: dict[str, Any] = {}
    candidates_summary: list[dict[str, Any]] = []
    best_key = (-1, -1, -1)

    for name, fn in profiles:
        acts, info = fn()
        res = replay_actions(seed, acts, repo_path, max_pieces=max_pieces)
        key = (res["score"], res["lines"], 0 if res["game_over"] else 1)
        candidates_summary.append(
            {
                "profile": name,
                "score": res["score"],
                "lines": res["lines"],
                "level": res["level"],
                "game_over": res["game_over"],
                "tetrises": int(res["line_clear_counts"].get("4", 0)),
                "elapsed_s": info.get("elapsed_s"),
            }
        )
        if key > best_key:
            best_key = key
            best_name = name
            best_acts = acts
            best_res = res

    return best_acts, {
        "selected_profile": best_name,
        "elapsed_s": round(time.perf_counter() - t0, 4),
        "candidates": candidates_summary,
        "best_score": best_res["score"],
        "best_lines": best_res["lines"],
    }

def build_replay_record(
    *,
    seed: int,
    agent_id: str,
    actions: list[str],
    verify_info: dict[str, Any],
    verified_double_run: bool,
    notes: str,
    extra: dict[str, Any],
) -> dict[str, Any]:
    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": LEVEL_ID,
        "rng_seed": seed,
        "tick_rate_hz": TICK_RATE_HZ,
        "actions": actions,
        "final_score": verify_info["score"],
        "frames_or_moves": verify_info["actions_executed"],
        "metric_label": "Score (200 pieces, lines & Tetrises optimized)",
        "higher_is_better": True,
        "determinism_hash": verify_info["determinism_hash"],
        "actions_sha256": verify_info["actions_sha256"],
        "agent_id": agent_id,
        "verified_at": datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "verified_double_run": verified_double_run,
        "notes": notes,
        "extra": extra,
    }
