#!/usr/bin/env python3
"""open-tas-bench adapter for Esgrove/othellogame (MIT, commit c642317f568c).

Compares upstream's default greedy flip baseline (`moves[0]`) against a
deterministic depth-4 alpha-beta negamax TAS solver (with transposition table,
positional/mobility heuristics, and exact endgame search) playing as BLACK
against a fixed deterministic depth-2 alpha-beta opponent (WHITE) across 8
deterministic 4-ply Othello openings.
"""

from __future__ import annotations

import argparse
import datetime as dt
import enum
import hashlib
import importlib.abc
import importlib.util
import json
import os
import platform
import sys
import time
import types
from pathlib import Path
from typing import Dict, List, Optional, Tuple

ADAPTER_DIR = Path(__file__).resolve().parent
UPSTREAM_DIR = ADAPTER_DIR / "upstream"


def _install_upstream_shims() -> None:
    """Install minimal stdlib-only shims so unmodified upstream files run on Python 3.10+."""
    if not hasattr(enum, "StrEnum"):
        class _StrEnum(str, enum.Enum):
            pass
        enum.StrEnum = _StrEnum  # type: ignore[attr-defined]

    if "colorama" not in sys.modules:
        colorama_stub = types.ModuleType("colorama")
        colorama_stub.init = lambda *args, **kwargs: None  # type: ignore[attr-defined]
        colorama_stub.Fore = types.SimpleNamespace(  # type: ignore[attr-defined]
            BLUE="\033[34m",
            CYAN="\033[36m",
            GREEN="\033[32m",
            MAGENTA="\033[35m",
            RED="\033[31m",
            WHITE="\033[37m",
            YELLOW="\033[33m",
        )
        colorama_stub.Style = types.SimpleNamespace(  # type: ignore[attr-defined]
            BRIGHT="\033[1m",
            RESET_ALL="\033[0m",
        )
        sys.modules["colorama"] = colorama_stub

    if sys.version_info < (3, 14):
        models_path = UPSTREAM_DIR / "othello" / "models.py"

        class _FutureAnnotationsLoader(importlib.abc.Loader):
            def create_module(self, spec):
                return None

            def exec_module(self, module):
                src = models_path.read_text(encoding="utf-8")
                patched = "from __future__ import annotations\n" + src
                code = compile(patched, str(models_path), "exec")
                exec(code, module.__dict__)

        class _ModelsFinder(importlib.abc.MetaPathFinder):
            def find_spec(self, fullname, path, target=None):
                if fullname == "othello.models":
                    return importlib.util.spec_from_loader(
                        fullname, _FutureAnnotationsLoader(), origin=str(models_path)
                    )
                return None

        sys.meta_path.insert(0, _ModelsFinder())


_install_upstream_shims()
if str(UPSTREAM_DIR) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_DIR))

from othello.board import Board  # noqa: E402
from othello.models import Disk, Move, Square  # noqa: E402

GAME_ID = "ext_py_esgrove_othello"
UPSTREAM_REPO = "Esgrove/othellogame"
UPSTREAM_COMMIT = "c642317f568c2528e58027864061969601c0e7df"
LICENSE_NAME = "MIT"
METRIC_LABEL = "othello_match_score (win=1000+disk_diff, draw=500, loss=max(0,100+disk_diff))"

FULL_MASK = (1 << 64) - 1
NOT_A_FILE = 0xFEFEFEFEFEFEFEFE
NOT_H_FILE = 0x7F7F7F7F7F7F7F7F

# Classic 8x8 Othello positional weights (indexed by y*8 + x)
POS_WEIGHTS: Tuple[int, ...] = (
    120, -25,  20,   5,   5,  20, -25, 120,
    -25, -45,  -5,  -5,  -5,  -5, -45, -25,
     20,  -5,  15,   3,   3,  15,  -5,  20,
      5,  -5,   3,   3,   3,   3,  -5,   5,
      5,  -5,   3,   3,   3,   3,  -5,   5,
     20,  -5,  15,   3,   3,  15,  -5,  20,
    -25, -45,  -5,  -5,  -5,  -5, -45, -25,
    120, -25,  20,   5,   5,  20, -25, 120,
)

CORNERS_MASK = (1 << 0) | (1 << 7) | (1 << 56) | (1 << 63)
X_SQUARES = ((9, 0), (14, 7), (49, 56), (54, 63))
C_SQUARES = ((1, 0), (8, 0), (6, 7), (15, 7), (48, 56), (57, 56), (55, 63), (62, 63))

INF = 10**9
WIN_BONUS = 100_000
ENDGAME_EXACT_EMPTY = 8


def _board_to_bitboards(board: Board) -> Tuple[int, int]:
    """Convert upstream Board to (black_bb, white_bb) bitboards."""
    black_bb = 0
    white_bb = 0
    for idx, disk in enumerate(board._board):
        if disk == Disk.BLACK:
            black_bb |= 1 << idx
        elif disk == Disk.WHITE:
            white_bb |= 1 << idx
    return black_bb, white_bb


def _shift_dir(bb: int, d: int) -> int:
    if d == 1:
        return (bb << 1) & NOT_A_FILE
    if d == -1:
        return (bb >> 1) & NOT_H_FILE
    if d == 8:
        return (bb << 8) & FULL_MASK
    if d == -8:
        return bb >> 8
    if d == 9:
        return (bb << 9) & NOT_A_FILE
    if d == 7:
        return (bb << 7) & NOT_H_FILE
    if d == -7:
        return (bb >> 7) & NOT_A_FILE
    if d == -9:
        return (bb >> 9) & NOT_H_FILE
    return 0


_DIRS = (1, -1, 8, -8, 9, 7, -7, -9)


def _legal_moves_bb(me: int, opp: int) -> int:
    empty = ~(me | opp) & FULL_MASK
    moves = 0
    for d in _DIRS:
        t = _shift_dir(me, d) & opp
        t |= _shift_dir(t, d) & opp
        t |= _shift_dir(t, d) & opp
        t |= _shift_dir(t, d) & opp
        t |= _shift_dir(t, d) & opp
        t |= _shift_dir(t, d) & opp
        moves |= _shift_dir(t, d) & empty
    return moves


def _apply_move_bb(me: int, opp: int, sq_idx: int) -> Tuple[int, int]:
    move_bit = 1 << sq_idx
    flips = 0
    for d in _DIRS:
        line = 0
        t = _shift_dir(move_bit, d)
        while t & opp:
            line |= t
            t = _shift_dir(t, d)
        if t & me:
            flips |= line
    return (me | move_bit | flips), (opp & ~flips)


def _iter_bits(bb: int):
    while bb:
        lsb = bb & -bb
        yield lsb.bit_length() - 1
        bb ^= lsb


def _eval_bb(me: int, opp: int) -> int:
    if me == 0:
        return -WIN_BONUS
    if opp == 0:
        return WIN_BONUS
    my_moves = _legal_moves_bb(me, opp).bit_count()
    op_moves = _legal_moves_bb(opp, me).bit_count()

    if my_moves == 0 and op_moves == 0:
        diff = me.bit_count() - opp.bit_count()
        if diff > 0:
            return WIN_BONUS + diff * 100
        if diff < 0:
            return -WIN_BONUS + diff * 100
        return 0

    empty_count = 64 - (me | opp).bit_count()

    pos_score = 0
    for idx in _iter_bits(me):
        pos_score += POS_WEIGHTS[idx]
    for idx in _iter_bits(opp):
        pos_score -= POS_WEIGHTS[idx]

    # Reduce penalty for X/C squares once their adjacent corner is owned.
    for x_sq, c_sq in X_SQUARES:
        c_bit = 1 << c_sq
        x_bit = 1 << x_sq
        if me & c_bit:
            if me & x_bit:
                pos_score += 55
            elif opp & x_bit:
                pos_score -= 35
        elif opp & c_bit:
            if opp & x_bit:
                pos_score -= 55
            elif me & x_bit:
                pos_score += 35

    for c_adj, corner in C_SQUARES:
        c_bit = 1 << corner
        a_bit = 1 << c_adj
        if me & c_bit:
            if me & a_bit:
                pos_score += 30
        elif opp & c_bit:
            if opp & a_bit:
                pos_score -= 30

    mob_score = 0
    if my_moves + op_moves > 0:
        mob_score = int(120 * (my_moves - op_moves) / (my_moves + op_moves))

    my_corners = (me & CORNERS_MASK).bit_count()
    op_corners = (opp & CORNERS_MASK).bit_count()
    corner_score = 65 * (my_corners - op_corners)

    disk_diff = me.bit_count() - opp.bit_count()
    # Early/midgame values mobility & corners; late game values disk count.
    if empty_count <= 14:
        return pos_score + mob_score + corner_score + disk_diff * 8
    return pos_score + mob_score * 2 + corner_score - disk_diff


class SearchStats:
    __slots__ = ("nodes",)

    def __init__(self) -> None:
        self.nodes = 0


def _exact_endgame(
    me: int,
    opp: int,
    alpha: int,
    beta: int,
    passed: bool,
    stats: SearchStats,
    tt: Dict[Tuple[int, int], Tuple[int, int, int]],
) -> int:
    stats.nodes += 1
    moves_bb = _legal_moves_bb(me, opp)
    if moves_bb == 0:
        if passed:
            return me.bit_count() - opp.bit_count()
        return -_exact_endgame(opp, me, -beta, -alpha, True, stats, tt)

    key = (me, opp)
    tt_entry = tt.get(key)
    alpha_orig = alpha
    if tt_entry is not None:
        tt_val, tt_flag, _ = tt_entry
        if tt_flag == 0:
            return tt_val
        if tt_flag == 1 and tt_val > alpha:
            alpha = tt_val
        elif tt_flag == -1 and tt_val < beta:
            beta = tt_val
        if alpha >= beta:
            return tt_val

    ordered = sorted(_iter_bits(moves_bb), key=lambda sq: (-POS_WEIGHTS[sq], sq))
    best = -INF
    for sq in ordered:
        n_me, n_opp = _apply_move_bb(me, opp, sq)
        val = -_exact_endgame(n_opp, n_me, -beta, -alpha, False, stats, tt)
        if val > best:
            best = val
        if val > alpha:
            alpha = val
        if alpha >= beta:
            break

    flag = -1 if best <= alpha_orig else (1 if best >= beta else 0)
    tt[key] = (best, flag, 64)
    return best


def _negamax(
    me: int,
    opp: int,
    depth: int,
    alpha: int,
    beta: int,
    passed: bool,
    stats: SearchStats,
    tt: Dict[Tuple[int, int], Tuple[int, int, int]],
) -> int:
    stats.nodes += 1
    empty_count = 64 - (me | opp).bit_count()
    if empty_count == 0:
        diff = me.bit_count() - opp.bit_count()
        if diff > 0:
            return WIN_BONUS + diff * 100
        if diff < 0:
            return -WIN_BONUS + diff * 100
        return 0

    if depth == 0:
        return _eval_bb(me, opp)

    key = (me, opp)
    alpha_orig = alpha
    tt_entry = tt.get(key)
    if tt_entry is not None:
        tt_val, tt_flag, tt_depth = tt_entry
        if tt_depth >= depth:
            if tt_flag == 0:
                return tt_val
            if tt_flag == 1 and tt_val > alpha:
                alpha = tt_val
            elif tt_flag == -1 and tt_val < beta:
                beta = tt_val
            if alpha >= beta:
                return tt_val

    moves_bb = _legal_moves_bb(me, opp)
    if moves_bb == 0:
        if passed:
            diff = me.bit_count() - opp.bit_count()
            if diff > 0:
                return WIN_BONUS + diff * 100
            if diff < 0:
                return -WIN_BONUS + diff * 100
            return 0
        return -_negamax(opp, me, depth, -beta, -alpha, True, stats, tt)

    ordered = sorted(_iter_bits(moves_bb), key=lambda sq: (-POS_WEIGHTS[sq], sq))
    best = -INF
    for sq in ordered:
        n_me, n_opp = _apply_move_bb(me, opp, sq)
        val = -_negamax(n_opp, n_me, depth - 1, -beta, -alpha, False, stats, tt)
        if val > best:
            best = val
        if val > alpha:
            alpha = val
        if alpha >= beta:
            break

    flag = -1 if best <= alpha_orig else (1 if best >= beta else 0)
    tt[key] = (best, flag, depth)
    return best


def choose_move_upstream(
    board: Board,
    disk: Disk,
    legal_moves: List[Move],
    policy: str,
    depth: int,
    stats: SearchStats,
    use_endgame_exact: bool = False,
) -> Tuple[Move, int]:
    """Select one Move object from upstream `board.possible_moves(disk)`."""
    if policy == "baseline":
        stats.nodes += len(legal_moves)
        # Upstream's own default deterministic computer heuristic:
        # `moves[0]` (max flips, then ascending Square coordinate per Move.__lt__).
        return legal_moves[0], legal_moves[0].value

    black_bb, white_bb = _board_to_bitboards(board)
    me, opp = (black_bb, white_bb) if disk == Disk.BLACK else (white_bb, black_bb)
    empty_count = 64 - (me | opp).bit_count()

    move_map: Dict[int, Move] = {m.square.y * 8 + m.square.x: m for m in legal_moves}
    # Sanity check bitboard move generator matches upstream Board exactly.
    bb_moves = _legal_moves_bb(me, opp)
    bb_set = set(_iter_bits(bb_moves))
    if bb_set != set(move_map.keys()):
        raise RuntimeError(
            f"Bitboard mismatch against upstream Board: bb={sorted(bb_set)} vs up={sorted(move_map.keys())}"
        )

    ordered = sorted(move_map.keys(), key=lambda sq: (-POS_WEIGHTS[sq], sq))
    tt: Dict[Tuple[int, int], Tuple[int, int, int]] = {}
    best_sq = ordered[0]
    best_val = -INF
    alpha = -INF
    beta = INF

    if use_endgame_exact and empty_count <= ENDGAME_EXACT_EMPTY:
        for sq in ordered:
            n_me, n_opp = _apply_move_bb(me, opp, sq)
            val = -_exact_endgame(n_opp, n_me, -beta, -alpha, False, stats, tt)
            if val > best_val:
                best_val = val
                best_sq = sq
            if val > alpha:
                alpha = val
        return move_map[best_sq], best_val

    for sq in ordered:
        n_me, n_opp = _apply_move_bb(me, opp, sq)
        val = -_negamax(n_opp, n_me, depth - 1, -beta, -alpha, False, stats, tt)
        if val > best_val:
            best_val = val
            best_sq = sq
        if val > alpha:
            alpha = val
    return move_map[best_sq], best_val


# 8 deterministic 4-ply Othello openings (2 Black, 2 White, leaving Black to move).
# Coordinates are (x, y) matching upstream othello.models.Square(x, y).
OPENINGS: List[Dict] = [
    {
        "id": "oth_diag_corner",
        "rng_seed": 6711,
        "tier": "opening",
        "prefix": [(2, 3), (2, 2), (2, 1), (1, 1)],
    },
    {
        "id": "oth_diag_center",
        "rng_seed": 6712,
        "tier": "opening",
        "prefix": [(2, 3), (2, 2), (3, 2), (2, 4)],
    },
    {
        "id": "oth_diag_south",
        "rng_seed": 6713,
        "tier": "opening",
        "prefix": [(2, 3), (2, 2), (4, 5), (3, 5)],
    },
    {
        "id": "oth_par_edge",
        "rng_seed": 6714,
        "tier": "early",
        "prefix": [(2, 3), (2, 4), (2, 5), (1, 4)],
    },
    {
        "id": "oth_par_cross",
        "rng_seed": 6715,
        "tier": "early",
        "prefix": [(2, 3), (2, 4), (4, 5), (4, 2)],
    },
    {
        "id": "oth_par_wing",
        "rng_seed": 6716,
        "tier": "early",
        "prefix": [(2, 3), (2, 4), (1, 5), (4, 2)],
    },
    {
        "id": "oth_perp_north",
        "rng_seed": 6717,
        "tier": "early",
        "prefix": [(2, 3), (4, 2), (5, 1), (1, 3)],
    },
    {
        "id": "oth_perp_flank",
        "rng_seed": 6718,
        "tier": "early",
        "prefix": [(2, 3), (4, 2), (5, 2), (2, 4)],
    },
]

POLICIES: Dict[str, Dict] = {
    "baseline": {
        "agent_id": "baseline_greedy_flips",
        "depth": 1,
        "use_endgame_exact": False,
    },
    "tas_solver": {
        "agent_id": "tas_alphabeta_depth4",
        "depth": 4,
        "use_endgame_exact": True,
    },
}

OPP_DEPTH = 2


def _sha256_json(obj) -> str:
    raw = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(raw).hexdigest()


def run_episode(opening: Dict, policy_name: str) -> Dict:
    t0 = time.perf_counter()
    board = Board(size=8)

    turn = Disk.BLACK
    for x, y in opening["prefix"]:
        legal = board.possible_moves(turn)
        target = Square(x, y)
        chosen = next((m for m in legal if m.square == target), None)
        if chosen is None:
            raise ValueError(
                f"Illegal prefix move ({x},{y}) for {turn.name} in opening {opening['id']}; "
                f"legal={[str(m.square) for m in legal]}"
            )
        board.place_disk(chosen)
        turn = turn.opponent()

    if turn != Disk.BLACK:
        raise ValueError(f"Opening {opening['id']} must leave BLACK to move, got {turn.name}")

    pol = POLICIES[policy_name]
    stats_agent = SearchStats()
    stats_opp = SearchStats()
    actions_log: List[Dict] = []

    consecutive_passes = 0
    step = 0
    while board.can_play() and consecutive_passes < 2:
        legal = board.possible_moves(turn)
        if not legal:
            consecutive_passes += 1
            actions_log.append(
                {
                    "i": step,
                    "player": turn.board_char(),
                    "pass": True,
                }
            )
            step += 1
            turn = turn.opponent()
            continue

        consecutive_passes = 0
        if turn == Disk.BLACK:
            move, val = choose_move_upstream(
                board,
                turn,
                legal,
                policy=policy_name,
                depth=pol["depth"],
                stats=stats_agent,
                use_endgame_exact=pol["use_endgame_exact"],
            )
        else:
            move, val = choose_move_upstream(
                board,
                turn,
                legal,
                policy="alphabeta",
                depth=OPP_DEPTH,
                stats=stats_opp,
                use_endgame_exact=False,
            )

        board.place_disk(move)
        actions_log.append(
            {
                "i": step,
                "player": turn.board_char(),
                "x": move.square.x,
                "y": move.square.y,
                "flips": move.value,
                "eval": val,
            }
        )
        step += 1
        turn = turn.opponent()

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)
    black_count, white_count = board._player_scores()
    disk_diff = black_count - white_count
    winner = board.result()
    moves = sum(1 for a in actions_log if not a.get("pass"))

    if winner == Disk.BLACK:
        outcome = "win"
        final_score = 1000 + disk_diff
        solved = True
        is_cleared = True
    elif winner == Disk.EMPTY:
        outcome = "draw"
        final_score = 500
        solved = False
        is_cleared = True
    else:
        outcome = "loss"
        final_score = max(0, 100 + disk_diff)
        solved = False
        is_cleared = False

    final_board_str = board.log_entry()
    actions_sha = _sha256_json(actions_log)
    state_sha = _sha256_json(
        {
            "board": final_board_str,
            "black": black_count,
            "white": white_count,
            "winner": winner.name,
        }
    )
    det_sha = _sha256_json(
        {
            "game_id": GAME_ID,
            "commit": UPSTREAM_COMMIT,
            "opening": opening["id"],
            "policy": policy_name,
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
            "final_score": final_score,
            "moves": moves,
        }
    )

    return {
        "actions_log": actions_log,
        "final_board": final_board_str,
        "black_disks": black_count,
        "white_disks": white_count,
        "disk_diff": disk_diff,
        "final_score": final_score,
        "moves": moves,
        "outcome": outcome,
        "solved": solved,
        "is_cleared": is_cleared,
        "nodes_agent": stats_agent.nodes,
        "nodes_opp": stats_opp.nodes,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "determinism_hash": det_sha,
        "elapsed_ms": elapsed_ms,
        "winner_name": winner.name,
    }


def verify_and_build(opening: Dict, policy_name: str, host: str) -> Dict:
    r1 = run_episode(opening, policy_name)
    r2 = run_episode(opening, policy_name)

    det_match = r1["determinism_hash"] == r2["determinism_hash"]
    act_match = r1["actions_sha256"] == r2["actions_sha256"]
    st_match = r1["state_sha256"] == r2["state_sha256"]
    verified = det_match and act_match and st_match

    pol = POLICIES[policy_name]
    level_id = f"{opening['id']}_{policy_name}"
    now_iso = dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z")

    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": UPSTREAM_COMMIT,
        "level_id": level_id,
        "rng_seed": opening["rng_seed"],
        "tick_rate_hz": 0,
        "actions": r1["actions_log"],
        "final_score": r1["final_score"],
        "frames_or_moves": r1["moves"],
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "determinism_hash": r1["determinism_hash"],
        "agent_id": pol["agent_id"],
        "verified_at": now_iso,
        "verified_double_run": verified,
        "solved": r1["solved"],
        "is_cleared": r1["is_cleared"],
        "notes": (
            f"{opening['id']} ({opening['tier']}) {policy_name}: "
            f"{r1['outcome']} ({r1['black_disks']}-{r1['white_disks']}, "
            f"diff={r1['disk_diff']:+d}) in {r1['moves']} plies "
            f"(score={r1['final_score']}). Double-run verified on {host}."
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_commit": UPSTREAM_COMMIT,
            "license": LICENSE_NAME,
            "opening_id": opening["id"],
            "difficulty_tier": opening["tier"],
            "policy": policy_name,
            "agent_player": "B",
            "agent_depth": pol["depth"],
            "opp_depth": OPP_DEPTH,
            "endgame_exact": pol["use_endgame_exact"],
            "initial_moves_count": len(opening["prefix"]),
            "outcome": r1["outcome"],
            "black_disks": r1["black_disks"],
            "white_disks": r1["white_disks"],
            "disk_diff": r1["disk_diff"],
            "winner": r1["winner_name"],
            "solved": r1["solved"],
            "nodes_agent": r1["nodes_agent"],
            "nodes_opp": r1["nodes_opp"],
            "actions_sha256": r1["actions_sha256"],
            "state_sha256": r1["state_sha256"],
            "determinism_hash_match": det_match,
            "actions_sha256_match": act_match,
            "state_sha256_match": st_match,
            "run1_elapsed_ms": r1["elapsed_ms"],
            "run2_elapsed_ms": r2["elapsed_ms"],
            "double_run_elapsed_ms": round(r1["elapsed_ms"] + r2["elapsed_ms"], 3),
            "host": host,
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="open-tas-bench adapter for Esgrove/othellogame")
    parser.add_argument("--out-dir", type=Path, required=True, help="Directory to write replay JSON files")
    parser.add_argument("--summary", type=Path, default=None, help="Optional path for summary JSON")
    args = parser.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    host = platform.node() or os.uname().nodename

    results = []
    summary_rows = []
    for opening in OPENINGS:
        for policy_name in ("baseline", "tas_solver"):
            rec = verify_and_build(opening, policy_name, host)
            out_path = args.out_dir / f"{GAME_ID}_{opening['id']}_{policy_name}.json"
            out_path.write_text(json.dumps(rec, indent=2) + "\n", encoding="utf-8")
            results.append(rec)
            summary_rows.append(
                {
                    "file": out_path.name,
                    "opening": opening["id"],
                    "policy": policy_name,
                    "outcome": rec["extra"]["outcome"],
                    "black_disks": rec["extra"]["black_disks"],
                    "white_disks": rec["extra"]["white_disks"],
                    "disk_diff": rec["extra"]["disk_diff"],
                    "solved": rec["solved"],
                    "is_cleared": rec["is_cleared"],
                    "moves": rec["frames_or_moves"],
                    "final_score": rec["final_score"],
                    "nodes_agent": rec["extra"]["nodes_agent"],
                    "nodes_opp": rec["extra"]["nodes_opp"],
                    "verified_double_run": rec["verified_double_run"],
                    "double_run_elapsed_ms": rec["extra"]["double_run_elapsed_ms"],
                }
            )
            print(
                f"{opening['id']:18s} {policy_name:10s} "
                f"outcome={rec['extra']['outcome']:4s} "
                f"{rec['extra']['black_disks']:2d}-{rec['extra']['white_disks']:2d} "
                f"solved={str(rec['solved']):5s} "
                f"moves={rec['frames_or_moves']:2d} score={rec['final_score']:4d} "
                f"verified={rec['verified_double_run']} ms={rec['extra']['double_run_elapsed_ms']:.1f}",
                flush=True,
            )

    if args.summary is not None:
        base_wins = sum(1 for r in summary_rows if r["policy"] == "baseline" and r["solved"])
        tas_wins = sum(1 for r in summary_rows if r["policy"] == "tas_solver" and r["solved"])
        base_cleared = sum(1 for r in summary_rows if r["policy"] == "baseline" and r["is_cleared"])
        tas_cleared = sum(1 for r in summary_rows if r["policy"] == "tas_solver" and r["is_cleared"])
        summary = {
            "game_id": GAME_ID,
            "upstream_repo": UPSTREAM_REPO,
            "upstream_commit": UPSTREAM_COMMIT,
            "license": LICENSE_NAME,
            "host": host,
            "total_runs": len(summary_rows),
            "verified_double_run_count": sum(1 for r in summary_rows if r["verified_double_run"]),
            "baseline_wins": base_wins,
            "baseline_cleared": base_cleared,
            "tas_solver_wins": tas_wins,
            "tas_solver_cleared": tas_cleared,
            "runs": summary_rows,
        }
        args.summary.parent.mkdir(parents=True, exist_ok=True)
        args.summary.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")

    all_ok = all(r["verified_double_run"] for r in results)
    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
