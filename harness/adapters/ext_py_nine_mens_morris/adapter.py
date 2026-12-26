#!/usr/bin/env python3
"""Open-TAS-Bench adapter for rajko-z/nine-mens-morris-python.

Directly integrates upstream vendored modules:
  - upstream/global_config.py
  - upstream/state.py
  - upstream/heuristic_state_functions.py

Runs 8 diverse deterministic Nine Men's Morris starting positions (INIT, MOVE,
and FLY phases) with Black ('B') controlled by either:
  - baseline: depth-1 greedy heuristic (upstream evalute)
  - tas:      depth-3 alpha-beta search with deterministic move ordering
against a fixed deterministic White ('W') depth-2 alpha-beta opponent.

Zero wall-clock cutoffs are used during search; every run is double-run
verified for 100% hash equality (determinism_hash, actions_sha256, state_sha256).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import platform
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

ADAPTER_DIR = Path(__file__).resolve().parent
UPSTREAM_DIR = ADAPTER_DIR / "upstream"
if str(UPSTREAM_DIR) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_DIR))

import global_config as g  # type: ignore  # noqa: E402
import heuristic_state_functions as h  # type: ignore  # noqa: E402
from state import State  # type: ignore  # noqa: E402

GAME_ID = "ext_py_nine_mens_morris"
UPSTREAM_REPO = "rajko-z/nine-mens-morris-python"
UPSTREAM_COMMIT = "2ffa20b9baf4d2aed985552d03910ace299a121e"
UPSTREAM_LICENSE = "MIT"
METRIC_LABEL = (
    "morris_match_score "
    "(win=1000+10*mat_diff+speed_bonus, draw=500+10*mat_diff, "
    "loss=max(0,100+10*mat_diff))"
)

MAX_PLIES = 120
MAX_FLY_PLIES = 20
INF = 10_000_000_000

# Deterministic junction-degree preference for tie-breaking / move ordering
JUNCTION_ORDER = {
    4: 4, 10: 4, 13: 4, 19: 4,
    1: 3, 7: 3, 9: 3, 11: 3, 12: 3, 14: 3, 16: 3, 22: 3,
}


def empty_board() -> List[str]:
    return [g.EMPTYCELL[i] for i in range(24)]


def make_board(black: List[int], white: List[int]) -> List[str]:
    board = empty_board()
    for idx in black:
        assert 0 <= idx < 24 and board[idx] == g.EMPTYCELL[idx], f"Invalid black idx {idx}"
        board[idx] = "B"
    for idx in white:
        assert 0 <= idx < 24 and board[idx] == g.EMPTYCELL[idx], f"Invalid white idx {idx}"
        board[idx] = "W"
    return board


POSITIONS: List[Dict[str, Any]] = [
    {
        "position_id": "init_empty_opening",
        "difficulty_tier": "opening",
        "rng_seed": 6101,
        "black": [],
        "white": [],
        "placed_b": 0,
        "placed_w": 0,
        "description": "Empty board opening placement phase (Black to move).",
    },
    {
        "position_id": "init_mid_placement",
        "difficulty_tier": "early_mid",
        "rng_seed": 6102,
        "black": [1, 4, 10, 19],
        "white": [0, 3, 13, 16],
        "placed_b": 4,
        "placed_w": 4,
        "description": "Balanced mid-placement with 4 pieces each contesting outer/middle rings.",
    },
    {
        "position_id": "init_late_placement",
        "difficulty_tier": "midgame",
        "rng_seed": 6103,
        "black": [0, 4, 7, 10, 12, 19, 22],
        "white": [2, 3, 5, 9, 13, 16, 21],
        "placed_b": 7,
        "placed_w": 7,
        "description": "Late placement (7 placed each) with immediate transition into MOVE phase.",
    },
    {
        "position_id": "move_even_ring",
        "difficulty_tier": "midgame",
        "rng_seed": 6104,
        "black": [1, 4, 9, 12, 19, 22],
        "white": [0, 3, 7, 13, 16, 23],
        "placed_b": 9,
        "placed_w": 9,
        "description": "Balanced 6v6 MOVE-phase ring battle across outer and middle squares.",
    },
    {
        "position_id": "move_mill_pressure",
        "difficulty_tier": "tactical",
        "rng_seed": 6105,
        "black": [0, 1, 7, 10, 13, 19],
        "white": [2, 4, 9, 14, 18, 22],
        "placed_b": 9,
        "placed_w": 9,
        "description": "Tactical 6v6 MOVE phase with active mill threats on both sides.",
    },
    {
        "position_id": "move_cramped_endgame",
        "difficulty_tier": "hard",
        "rng_seed": 6106,
        "black": [3, 6, 10, 15, 19],
        "white": [4, 7, 11, 16, 22],
        "placed_b": 9,
        "placed_w": 9,
        "description": "Tight 5v5 MOVE endgame centered on inner-ring mobility and blocking.",
    },
    {
        "position_id": "fly_black_advantage",
        "difficulty_tier": "endgame",
        "rng_seed": 6107,
        "black": [0, 13, 22],
        "white": [3, 7, 12, 19],
        "placed_b": 9,
        "placed_w": 9,
        "description": "Asymmetric 3v4 endgame where Black has unlocked FLY phase while White slides.",
    },
    {
        "position_id": "fly_mutual_endgame",
        "difficulty_tier": "endgame_hard",
        "rng_seed": 6108,
        "black": [1, 10, 23],
        "white": [2, 13, 18],
        "placed_b": 9,
        "placed_w": 9,
        "description": "Mutual 3v3 FLY endgame with global jumps and mill races.",
    },
]


def count_pieces(board: List[str], player: str) -> int:
    return sum(1 for c in board if c == player)


def get_phase(board: List[str], black_to_move: bool, placed_b: int, placed_w: int) -> str:
    placed = placed_b if black_to_move else placed_w
    if placed < 9:
        return "INIT"
    player = "B" if black_to_move else "W"
    if count_pieces(board, player) == 3:
        return "FLY"
    return "MOVE"


def has_new_mill(prev_board: List[str], new_board: List[str], player: str) -> bool:
    for a, b, c in g.MILLS:
        if new_board[a] == new_board[b] == new_board[c] == player:
            if not (prev_board[a] == prev_board[b] == prev_board[c] == player):
                return True
    return False


def generate_turn_actions(
    board: List[str],
    black_to_move: bool,
    placed_b: int,
    placed_w: int,
) -> List[Tuple[Tuple[int, ...], Optional[int], List[str], int, int, str]]:
    """Generate all legal complete turns (move + optional mill removal).

    Uses upstream State.makeChildren for INIT/MOVE/FLY and MILL phases.
    Returns list of tuples:
      (move_tuple, remove_idx_or_None, next_board, next_placed_b, next_placed_w, phase_used)
    """
    phase = get_phase(board, black_to_move, placed_b, placed_w)
    player = "B" if black_to_move else "W"
    root = State(list(board), black_to_move, [], None, [])
    root.makeChildren(phase)

    next_placed_b = placed_b + (1 if (phase == "INIT" and black_to_move) else 0)
    next_placed_w = placed_w + (1 if (phase == "INIT" and not black_to_move) else 0)

    results: List[Tuple[Tuple[int, ...], Optional[int], List[str], int, int, str]] = []
    for child in root.nextStates:
        mv = tuple(child.move)
        if has_new_mill(board, child.board, player):
            # Upstream State.nextStatesMill expects blackToMove == remover
            mill_state = State(list(child.board), black_to_move, [], child, [])
            mill_state.makeChildren("MILL")
            if mill_state.nextStates:
                for rem_child in mill_state.nextStates:
                    results.append(
                        (mv, int(rem_child.move[0]), rem_child.board, next_placed_b, next_placed_w, phase)
                    )
            else:
                results.append((mv, None, child.board, next_placed_b, next_placed_w, phase))
        else:
            results.append((mv, None, child.board, next_placed_b, next_placed_w, phase))
    return results


def terminal_winner(
    board: List[str],
    black_to_move: bool,
    placed_b: int,
    placed_w: int,
) -> Optional[str]:
    """Return 'B' if Black wins, 'W' if White wins, else None."""
    b_count = count_pieces(board, "B")
    w_count = count_pieces(board, "W")
    if placed_b >= 9 and b_count < 3:
        return "W"
    if placed_w >= 9 and w_count < 3:
        return "B"
    # Check blocked condition only in MOVE phase (flying players can jump anywhere)
    phase = get_phase(board, black_to_move, placed_b, placed_w)
    if phase == "MOVE":
        player = "B" if black_to_move else "W"
        st = State(list(board), black_to_move, [], None, [])
        if h.allPlayerPiecesClosed(st, player):
            return "W" if black_to_move else "B"
    return None


def eval_board(
    board: List[str],
    parent_board: Optional[List[str]],
    black_to_move: bool,
    placed_b: int,
    placed_w: int,
) -> int:
    phase = get_phase(board, black_to_move, placed_b, placed_w)
    parent = State(list(parent_board), not black_to_move, [], None, []) if parent_board is not None else None
    st = State(list(board), black_to_move, [], parent, [])
    score = int(h.evalute(st, phase))
    # Slight deterministic positional preference for junctions to break ties cleanly
    b_junc = sum(JUNCTION_ORDER.get(i, 2) for i in range(24) if board[i] == "B")
    w_junc = sum(JUNCTION_ORDER.get(i, 2) for i in range(24) if board[i] == "W")
    return score * 10 + (b_junc - w_junc)


def order_key(
    action: Tuple[Tuple[int, ...], Optional[int], List[str], int, int, str],
    parent_board: List[str],
    black_to_move: bool,
) -> Tuple[int, int, int, Tuple[int, ...]]:
    mv, rem, nxt_board, npb, npw, _ = action
    ev = eval_board(nxt_board, parent_board, not black_to_move, npb, npw)
    mill_bonus = 1 if rem is not None else 0
    if black_to_move:
        return (-mill_bonus, -ev, -1 if rem is not None else 0, mv)
    return (-mill_bonus, ev, -1 if rem is not None else 0, mv)


def alphabeta(
    board: List[str],
    parent_board: Optional[List[str]],
    black_to_move: bool,
    placed_b: int,
    placed_w: int,
    depth: int,
    alpha: int,
    beta: int,
    stats: Dict[str, int],
) -> int:
    stats["nodes"] += 1
    winner = terminal_winner(board, black_to_move, placed_b, placed_w)
    if winner == "B":
        return INF + depth
    if winner == "W":
        return -INF - depth

    if depth <= 0:
        return eval_board(board, parent_board, black_to_move, placed_b, placed_w)

    actions = generate_turn_actions(board, black_to_move, placed_b, placed_w)
    if not actions:
        return (-INF - depth) if black_to_move else (INF + depth)

    if depth >= 2:
        actions.sort(key=lambda a: order_key(a, board, black_to_move))

    if black_to_move:
        best = -INF * 2
        for _, _, nxt_board, npb, npw, _ in actions:
            val = alphabeta(nxt_board, board, False, npb, npw, depth - 1, alpha, beta, stats)
            if val > best:
                best = val
            if best > alpha:
                alpha = best
            if beta <= alpha:
                break
        return best
    else:
        best = INF * 2
        for _, _, nxt_board, npb, npw, _ in actions:
            val = alphabeta(nxt_board, board, True, npb, npw, depth - 1, alpha, beta, stats)
            if val < best:
                best = val
            if best < beta:
                beta = best
            if beta <= alpha:
                break
        return best


def choose_move(
    board: List[str],
    black_to_move: bool,
    placed_b: int,
    placed_w: int,
    depth: int,
) -> Tuple[Tuple[int, ...], Optional[int], List[str], int, int, str, int, int]:
    """Return (move, remove_idx, next_board, npb, npw, phase, score, nodes)."""
    stats = {"nodes": 0}
    actions = generate_turn_actions(board, black_to_move, placed_b, placed_w)
    if not actions:
        raise RuntimeError("choose_move called on terminal position with no legal actions")

    if depth >= 2:
        actions.sort(key=lambda a: order_key(a, board, black_to_move))

    best_action = actions[0]
    best_score = (-INF * 2) if black_to_move else (INF * 2)
    alpha = -INF * 2
    beta = INF * 2

    for act in actions:
        _, _, nxt_board, npb, npw, _ = act
        if depth <= 1:
            stats["nodes"] += 1
            winner = terminal_winner(nxt_board, not black_to_move, npb, npw)
            if winner == "B":
                val = INF
            elif winner == "W":
                val = -INF
            else:
                val = eval_board(nxt_board, board, not black_to_move, npb, npw)
        else:
            val = alphabeta(nxt_board, board, not black_to_move, npb, npw, depth - 1, alpha, beta, stats)

        if black_to_move:
            if val > best_score:
                best_score = val
                best_action = act
            if best_score > alpha:
                alpha = best_score
        else:
            if val < best_score:
                best_score = val
                best_action = act
            if best_score < beta:
                beta = best_score

    mv, rem, nxt_board, npb, npw, phase = best_action
    return mv, rem, nxt_board, npb, npw, phase, int(best_score), stats["nodes"]


def canonical_json(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"))


def sha256_hex(text: str) -> str:
    return "sha256:" + hashlib.sha256(text.encode("utf-8")).hexdigest()


def board_key(board: List[str], black_to_move: bool, placed_b: int, placed_w: int) -> str:
    return f"{''.join('.' if c not in ('B', 'W') else c for c in board)}|{'B' if black_to_move else 'W'}|{placed_b}|{placed_w}"


def play_match(pos: Dict[str, Any], policy: str) -> Dict[str, Any]:
    """Run one complete deterministic match of Black (policy) vs White (depth-2 AB)."""
    if policy == "baseline":
        black_depth = 1
        agent_id = "baseline_greedy_depth1"
    elif policy == "tas":
        black_depth = 3
        agent_id = "tas_alphabeta_depth3"
    else:
        raise ValueError(f"Unknown policy: {policy}")
    white_depth = 2

    board = make_board(pos["black"], pos["white"])
    placed_b = int(pos["placed_b"])
    placed_w = int(pos["placed_w"])
    black_to_move = True

    actions: List[Dict[str, Any]] = []
    seen_states: Dict[str, int] = {}
    fly_plies = 0
    total_nodes_b = 0
    total_nodes_w = 0
    mills_b = 0
    mills_w = 0

    outcome = "draw"
    termination_reason = "max_plies_draw"

    for ply in range(MAX_PLIES):
        winner = terminal_winner(board, black_to_move, placed_b, placed_w)
        if winner is not None:
            outcome = "win" if winner == "B" else "loss"
            termination_reason = "black_win" if winner == "B" else "white_win"
            break

        bkey = board_key(board, black_to_move, placed_b, placed_w)
        seen_states[bkey] = seen_states.get(bkey, 0) + 1
        if seen_states[bkey] >= 3:
            outcome = "draw"
            termination_reason = "threefold_repetition"
            break

        b_cnt = count_pieces(board, "B")
        w_cnt = count_pieces(board, "W")
        if placed_b >= 9 and placed_w >= 9 and b_cnt == 3 and w_cnt == 3:
            if fly_plies >= MAX_FLY_PLIES:
                outcome = "draw"
                termination_reason = "fly_20_move_draw"
                break
            fly_plies += 1
        else:
            fly_plies = 0

        depth = black_depth if black_to_move else white_depth
        mv, rem, nxt_board, npb, npw, phase, score, nodes = choose_move(
            board, black_to_move, placed_b, placed_w, depth
        )

        if black_to_move:
            total_nodes_b += nodes
            if rem is not None:
                mills_b += 1
        else:
            total_nodes_w += nodes
            if rem is not None:
                mills_w += 1

        actions.append(
            {
                "i": ply,
                "player": "B" if black_to_move else "W",
                "phase": phase,
                "move": list(mv),
                "remove": rem,
                "eval": int(score),
            }
        )

        board = nxt_board
        placed_b = npb
        placed_w = npw
        black_to_move = not black_to_move
    else:
        winner = terminal_winner(board, black_to_move, placed_b, placed_w)
        if winner is not None:
            outcome = "win" if winner == "B" else "loss"
            termination_reason = "black_win" if winner == "B" else "white_win"

    final_b = count_pieces(board, "B")
    final_w = count_pieces(board, "W")
    mat_diff = final_b - final_w
    plies = len(actions)
    solved = outcome == "win"

    if outcome == "win":
        final_score = 1000 + 10 * mat_diff + max(0, MAX_PLIES - plies)
    elif outcome == "draw":
        final_score = 500 + 10 * mat_diff
    else:
        final_score = max(0, 100 + 10 * mat_diff)

    final_state_obj = {
        "board": board,
        "phase": get_phase(board, black_to_move, placed_b, placed_w),
        "placed_b": placed_b,
        "placed_w": placed_w,
        "black_to_move": black_to_move,
        "pieces_b": final_b,
        "pieces_w": final_w,
        "outcome": outcome,
        "plies": plies,
    }

    level_id = f"{pos['position_id']}_{policy}"
    actions_sha = sha256_hex(canonical_json(actions))
    state_sha = sha256_hex(canonical_json(final_state_obj))
    det_payload = {
        "game_id": GAME_ID,
        "level_id": level_id,
        "commit_sha": UPSTREAM_COMMIT,
        "rng_seed": pos["rng_seed"],
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "final_score": final_score,
        "solved": solved,
    }
    det_hash = sha256_hex(canonical_json(det_payload))

    return {
        "level_id": level_id,
        "position_id": pos["position_id"],
        "difficulty_tier": pos["difficulty_tier"],
        "policy": policy,
        "agent_id": agent_id,
        "black_depth": black_depth,
        "white_depth": white_depth,
        "rng_seed": pos["rng_seed"],
        "actions": actions,
        "final_score": final_score,
        "frames_or_moves": plies,
        "solved": solved,
        "is_cleared": solved,
        "outcome": outcome,
        "termination_reason": termination_reason,
        "pieces_b": final_b,
        "pieces_w": final_w,
        "mat_diff": mat_diff,
        "mills_b": mills_b,
        "mills_w": mills_w,
        "nodes_b": total_nodes_b,
        "nodes_w": total_nodes_w,
        "final_board_compact": "".join("." if c not in ("B", "W") else c for c in board),
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "determinism_hash": det_hash,
    }


def run_double_verified(out_runs_dir: Path, summary_path: Path) -> Dict[str, Any]:
    out_runs_dir.mkdir(parents=True, exist_ok=True)
    host = platform.node() or os.uname().nodename
    now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

    rows: List[Dict[str, Any]] = []
    for pos in POSITIONS:
        for policy in ("baseline", "tas"):
            t0 = time.perf_counter()
            r1 = play_match(pos, policy)
            t1 = time.perf_counter()
            r2 = play_match(pos, policy)
            t2 = time.perf_counter()

            det_match = r1["determinism_hash"] == r2["determinism_hash"]
            act_match = r1["actions_sha256"] == r2["actions_sha256"]
            st_match = r1["state_sha256"] == r2["state_sha256"]
            assert det_match and act_match and st_match, (
                f"Determinism mismatch on {r1['level_id']}: "
                f"det={det_match}, act={act_match}, st={st_match}"
            )

            r1_ms = round((t1 - t0) * 1000.0, 3)
            r2_ms = round((t2 - t1) * 1000.0, 3)
            tot_ms = round((t2 - t0) * 1000.0, 3)

            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": UPSTREAM_COMMIT,
                "level_id": r1["level_id"],
                "rng_seed": r1["rng_seed"],
                "tick_rate_hz": 0,
                "actions": r1["actions"],
                "final_score": r1["final_score"],
                "frames_or_moves": r1["frames_or_moves"],
                "metric_label": METRIC_LABEL,
                "higher_is_better": True,
                "determinism_hash": r1["determinism_hash"],
                "agent_id": r1["agent_id"],
                "verified_at": now_iso,
                "verified_double_run": True,
                "solved": r1["solved"],
                "is_cleared": r1["is_cleared"],
                "notes": (
                    f"{r1['position_id']} ({r1['difficulty_tier']}) {policy}: "
                    f"{r1['outcome']} in {r1['frames_or_moves']} plies "
                    f"(B:{r1['pieces_b']} vs W:{r1['pieces_w']}). "
                    f"Double-run verified on {host}."
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_commit": UPSTREAM_COMMIT,
                    "license": UPSTREAM_LICENSE,
                    "difficulty_tier": r1["difficulty_tier"],
                    "policy": policy,
                    "black_depth": r1["black_depth"],
                    "white_depth": r1["white_depth"],
                    "outcome": r1["outcome"],
                    "termination_reason": r1["termination_reason"],
                    "solved": r1["solved"],
                    "pieces_b": r1["pieces_b"],
                    "pieces_w": r1["pieces_w"],
                    "mat_diff": r1["mat_diff"],
                    "mills_b": r1["mills_b"],
                    "mills_w": r1["mills_w"],
                    "nodes_b": r1["nodes_b"],
                    "nodes_w": r1["nodes_w"],
                    "final_board_compact": r1["final_board_compact"],
                    "actions_sha256": r1["actions_sha256"],
                    "state_sha256": r1["state_sha256"],
                    "determinism_hash_match": det_match,
                    "actions_sha256_match": act_match,
                    "state_sha256_match": st_match,
                    "run1_elapsed_ms": r1_ms,
                    "run2_elapsed_ms": r2_ms,
                    "double_run_elapsed_ms": tot_ms,
                    "host": host,
                },
            }

            filename = f"{GAME_ID}_{r1['level_id']}.json"
            out_path = out_runs_dir / filename
            out_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")

            row = {
                "filename": filename,
                "position_id": r1["position_id"],
                "level_id": r1["level_id"],
                "difficulty_tier": r1["difficulty_tier"],
                "policy": policy,
                "outcome": r1["outcome"],
                "solved": r1["solved"],
                "final_score": r1["final_score"],
                "plies": r1["frames_or_moves"],
                "pieces_b": r1["pieces_b"],
                "pieces_w": r1["pieces_w"],
                "mills_b": r1["mills_b"],
                "mills_w": r1["mills_w"],
                "nodes_b": r1["nodes_b"],
                "determinism_hash": r1["determinism_hash"],
                "actions_sha256": r1["actions_sha256"],
                "state_sha256": r1["state_sha256"],
                "double_run_elapsed_ms": tot_ms,
            }
            rows.append(row)
            print(
                f"[OK] {filename}: {r1['outcome']} score={r1['final_score']} "
                f"plies={r1['frames_or_moves']} B={r1['pieces_b']} W={r1['pieces_w']} "
                f"det={det_match} ms={tot_ms:.1f}",
                flush=True,
            )

    baseline_rows = [r for r in rows if r["policy"] == "baseline"]
    tas_rows = [r for r in rows if r["policy"] == "tas"]
    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_commit": UPSTREAM_COMMIT,
        "license": UPSTREAM_LICENSE,
        "verified_at": now_iso,
        "host": host,
        "total_runs": len(rows),
        "double_run_all_matched": True,
        "baseline_wins": sum(1 for r in baseline_rows if r["outcome"] == "win"),
        "baseline_draws": sum(1 for r in baseline_rows if r["outcome"] == "draw"),
        "baseline_losses": sum(1 for r in baseline_rows if r["outcome"] == "loss"),
        "baseline_avg_score": round(sum(r["final_score"] for r in baseline_rows) / len(baseline_rows), 2),
        "tas_wins": sum(1 for r in tas_rows if r["outcome"] == "win"),
        "tas_draws": sum(1 for r in tas_rows if r["outcome"] == "draw"),
        "tas_losses": sum(1 for r in tas_rows if r["outcome"] == "loss"),
        "tas_avg_score": round(sum(r["final_score"] for r in tas_rows) / len(tas_rows), 2),
        "runs": rows,
    }
    summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    return summary


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--out-runs-dir",
        type=Path,
        default=ADAPTER_DIR.parents[2] / "submissions" / "runs",
    )
    parser.add_argument(
        "--summary-path",
        type=Path,
        default=ADAPTER_DIR / "summary.json",
    )
    args = parser.parse_args()
    summary = run_double_verified(args.out_runs_dir, args.summary_path)
    print(
        f"DONE: {summary['total_runs']} runs | "
        f"baseline W/D/L={summary['baseline_wins']}/{summary['baseline_draws']}/{summary['baseline_losses']} "
        f"(avg {summary['baseline_avg_score']}) | "
        f"tas W/D/L={summary['tas_wins']}/{summary['tas_draws']}/{summary['tas_losses']} "
        f"(avg {summary['tas_avg_score']})",
        flush=True,
    )


if __name__ == "__main__":
    main()
