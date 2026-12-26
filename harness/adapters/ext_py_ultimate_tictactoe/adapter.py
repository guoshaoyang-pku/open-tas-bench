#!/usr/bin/env python3
"""open-tas-bench adapter for jbradberry/ultimate_tictactoe (MIT, commit af1146f55a55).

Compares a 1-ply greedy baseline against a deterministic depth-4 alpha-beta
negamax TAS solver (with transposition table and strategic meta-board heuristics)
playing as Player 1 (X) against a fixed deterministic depth-2 alpha-beta
opponent (Player 2, O) across 8 deterministic UTTT openings.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import platform
import sys
import time
from pathlib import Path
from typing import Dict, List, Optional, Tuple

ADAPTER_DIR = Path(__file__).resolve().parent
UPSTREAM_DIR = ADAPTER_DIR / "upstream"
if str(UPSTREAM_DIR) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_DIR))

from t3.board import Board  # noqa: E402

GAME_ID = "ext_py_ultimate_tictactoe"
UPSTREAM_REPO = "jbradberry/ultimate_tictactoe"
UPSTREAM_COMMIT = "af1146f55a55f57d7f0f0f052f5e42edf3e1c46c"
LICENSE_NAME = "MIT"
METRIC_LABEL = "uttt_match_score (win=1000+max(0,81-moves), draw=500, loss=max(0,100+moves))"

WIN_MASKS = (0o7, 0o70, 0o700, 0o111, 0o222, 0o444, 0o421, 0o124)
# Positional weights for 9 squares/sub-boards (row-major 0..8)
CELL_WEIGHTS = (3, 2, 3, 2, 4, 2, 3, 2, 3)

INF = 10**9
WIN_SCORE = 1_000_000

# Precompute 3^9=19683? No, just fast per-bitmask lookup (512 * 512 is tiny if needed,
# or fast 8-line scan with memoization).
_SUB_EVAL_CACHE: Dict[Tuple[int, int], float] = {}


def _eval_lines(p1: int, p2: int, line_two: float, line_one: float) -> float:
    score = 0.0
    for w in WIN_MASKS:
        m1 = p1 & w
        m2 = p2 & w
        if m1 and not m2:
            c = m1.bit_count()
            if c == 2:
                score += line_two
            elif c == 1:
                score += line_one
        elif m2 and not m1:
            c = m2.bit_count()
            if c == 2:
                score -= line_two
            elif c == 1:
                score -= line_one
    return score


def _eval_subboard(p1: int, p2: int) -> float:
    key = (p1, p2)
    cached = _SUB_EVAL_CACHE.get(key)
    if cached is not None:
        return cached
    val = _eval_lines(p1, p2, 18.0, 2.5)
    for i in range(9):
        bit = 1 << i
        if p1 & bit:
            val += CELL_WEIGHTS[i] * 0.6
        elif p2 & bit:
            val -= CELL_WEIGHTS[i] * 0.6
    _SUB_EVAL_CACHE[key] = val
    return val


def evaluate_state(state: Tuple, perspective: int, mode: str = "tas") -> float:
    """Return heuristic evaluation from `perspective`'s point of view (1 or 2)."""
    p1_won = state[18] & ~state[19]
    p2_won = state[19] & ~state[18]

    for w in WIN_MASKS:
        if (p1_won & w) == w:
            return WIN_SCORE if perspective == 1 else -WIN_SCORE
        if (p2_won & w) == w:
            return -WIN_SCORE if perspective == 1 else WIN_SCORE

    finished = state[18] | state[19]
    if finished == 0o777:
        return 0.0

    # Baseline uses a shallow, naive evaluator (undervalues meta threats and free moves).
    if mode == "baseline":
        val = 0.0
        for i in range(9):
            bit = 1 << i
            if p1_won & bit:
                val += 100.0
            elif p2_won & bit:
                val -= 100.0
            elif not (finished & bit):
                val += _eval_lines(state[2 * i], state[2 * i + 1], 10.0, 1.0)
        return val if perspective == 1 else -val

    # Rich strategic evaluator for opponent / TAS solver.
    val = 0.0
    # Meta-board threats (two won sub-boards in a line without opponent block)
    val += _eval_lines(p1_won, p2_won, 380.0, 45.0)
    # Meta-board squares won
    for i in range(9):
        bit = 1 << i
        w = CELL_WEIGHTS[i]
        if p1_won & bit:
            val += 120.0 + 22.0 * w
        elif p2_won & bit:
            val -= 120.0 + 22.0 * w
        elif not (finished & bit):
            sub_val = _eval_subboard(state[2 * i], state[2 * i + 1])
            val += sub_val * (0.85 + 0.12 * w)

    # Free-move bonus/penalty for the player whose turn it is next.
    if state[20] is None:
        turn_bonus = 28.0
        val += turn_bonus if state[22] == 1 else -turn_bonus

    return val if perspective == 1 else -val


def _order_key(board: Board, state: Tuple, action: Tuple[int, int, int, int], player: int) -> Tuple:
    R, C, r, c = action
    bidx = 2 * (3 * R + C)
    p_mask = state[bidx + player - 1]
    new_mask = p_mask | (1 << (3 * r + c))
    wins_sub = 1 if any((new_mask & w) == w for w in WIN_MASKS) else 0
    finished = state[18] | state[19]
    sends_free = 1 if (finished & (1 << (3 * r + c))) else 0
    # Winning a sub-board is great; sending opponent to a finished board (free move) is bad.
    return (
        -wins_sub,
        sends_free,
        -CELL_WEIGHTS[3 * r + c],
        -CELL_WEIGHTS[3 * R + C],
        R,
        C,
        r,
        c,
    )


class SearchStats:
    __slots__ = ("nodes",)

    def __init__(self) -> None:
        self.nodes = 0


def negamax(
    board: Board,
    state: Tuple,
    depth: int,
    alpha: float,
    beta: float,
    mode: str,
    stats: SearchStats,
    tt: Dict[Tuple, Tuple[int, float, int]],
) -> float:
    stats.nodes += 1
    player = state[22]

    if board.is_ended(state):
        wv = board.win_values(state)
        v = wv[player]
        if v == 1:
            return WIN_SCORE + depth
        if v == 0:
            return -(WIN_SCORE + depth)
        return 0.0

    if depth == 0:
        return evaluate_state(state, player, mode=mode)

    tt_entry = tt.get(state)
    alpha_orig = alpha
    if tt_entry is not None:
        tt_depth, tt_val, tt_flag = tt_entry
        if tt_depth >= depth:
            if tt_flag == 0:
                return tt_val
            if tt_flag == 1 and tt_val > alpha:
                alpha = tt_val
            elif tt_flag == -1 and tt_val < beta:
                beta = tt_val
            if alpha >= beta:
                return tt_val

    actions = board.legal_actions(state)
    if not actions:
        return 0.0

    # Deterministic move ordering and mild beam cap on wide free moves for bounded runtime.
    actions.sort(key=lambda a: _order_key(board, state, a, player))
    if len(actions) > 14 and depth >= 3:
        actions = actions[:14]

    best = -INF
    history_stub = [state]
    for a in actions:
        nxt = board.next_state(history_stub, a)
        val = -negamax(board, nxt, depth - 1, -beta, -alpha, mode, stats, tt)
        if val > best:
            best = val
        if val > alpha:
            alpha = val
        if alpha >= beta:
            break

    if best <= alpha_orig:
        flag = -1  # upper bound
    elif best >= beta:
        flag = 1  # lower bound
    else:
        flag = 0  # exact
    tt[state] = (depth, best, flag)
    return best


def choose_move(
    board: Board,
    state: Tuple,
    depth: int,
    eval_mode: str,
    stats: SearchStats,
    free_move_depth_cap: Optional[int] = None,
) -> Tuple[Tuple[int, int, int, int], float]:
    player = state[22]
    actions = board.legal_actions(state)
    actions.sort(key=lambda a: _order_key(board, state, a, player))

    if free_move_depth_cap is not None and len(actions) > 12:
        eff_depth = min(depth, free_move_depth_cap)
    else:
        eff_depth = depth

    if eff_depth <= 1:
        history_stub = [state]
        best_action = actions[0]
        best_val = -INF
        for a in actions:
            stats.nodes += 1
            nxt = board.next_state(history_stub, a)
            val = evaluate_state(nxt, player, mode=eval_mode)
            if val > best_val:
                best_val = val
                best_action = a
        return best_action, best_val

    tt: Dict[Tuple, Tuple[int, float, int]] = {}
    history_stub = [state]
    best_action = actions[0]
    best_val = -INF
    alpha = -INF
    beta = INF
    search_actions = actions[:18] if (len(actions) > 18 and eff_depth >= 3) else actions

    for a in search_actions:
        nxt = board.next_state(history_stub, a)
        val = -negamax(board, nxt, eff_depth - 1, -beta, -alpha, eval_mode, stats, tt)
        if val > best_val:
            best_val = val
            best_action = a
        if val > alpha:
            alpha = val
    return best_action, best_val


OPENINGS: List[Dict] = [
    {
        "id": "uttt_open_empty",
        "rng_seed": 6701,
        "tier": "opening",
        "prefix": [],
    },
    {
        "id": "uttt_center_lock",
        "rng_seed": 6702,
        "tier": "early",
        "prefix": [(1, 1, 1, 1), (1, 1, 0, 0)],
    },
    {
        "id": "uttt_corner_mirror",
        "rng_seed": 6703,
        "tier": "early",
        "prefix": [(0, 0, 0, 0), (0, 0, 2, 2)],
    },
    {
        "id": "uttt_diagonal_clash",
        "rng_seed": 6704,
        "tier": "early_mid",
        "prefix": [(0, 0, 2, 2), (2, 2, 1, 1), (1, 1, 0, 0), (0, 0, 1, 1)],
    },
    {
        "id": "uttt_edge_gambit",
        "rng_seed": 6705,
        "tier": "early",
        "prefix": [(0, 1, 1, 0), (1, 0, 1, 1)],
    },
    {
        "id": "uttt_cross_corners",
        "rng_seed": 6706,
        "tier": "early_mid",
        "prefix": [(0, 2, 2, 0), (2, 0, 0, 2), (0, 2, 1, 1), (1, 1, 0, 2)],
    },
    {
        "id": "uttt_mid_skirmish",
        "rng_seed": 6707,
        "tier": "early_mid",
        "prefix": [(1, 1, 0, 1), (0, 1, 2, 1), (2, 1, 1, 1), (1, 1, 2, 2)],
    },
    {
        "id": "uttt_outer_ring",
        "rng_seed": 6708,
        "tier": "early_mid",
        "prefix": [(2, 0, 0, 1), (0, 1, 1, 2), (1, 2, 2, 1), (2, 1, 0, 0)],
    },
]

POLICIES: Dict[str, Dict] = {
    "baseline": {
        "agent_id": "baseline_greedy_depth1",
        "depth": 1,
        "eval_mode": "baseline",
        "free_move_depth_cap": 1,
    },
    "tas_solver": {
        "agent_id": "tas_alphabeta_depth4",
        "depth": 4,
        "eval_mode": "tas",
        "free_move_depth_cap": 3,
    },
}

OPP_DEPTH = 2
OPP_EVAL_MODE = "tas"
OPP_FREE_CAP = 2


def _sha256_json(obj) -> str:
    raw = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(raw).hexdigest()


def run_episode(opening: Dict, policy_name: str) -> Dict:
    t0 = time.perf_counter()
    board = Board()
    state = board.starting_state()
    history = [state]

    for mv in opening["prefix"]:
        if not board.is_legal(state, mv):
            raise ValueError(f"Illegal prefix move {mv} in opening {opening['id']}")
        state = board.next_state(history, mv)
        history.append(state)

    if state[22] != 1:
        raise ValueError(f"Opening {opening['id']} must leave Player 1 to move, got {state[22]}")

    pol = POLICIES[policy_name]
    stats_agent = SearchStats()
    stats_opp = SearchStats()
    actions_log: List[Dict] = []

    max_moves = 81 - len(opening["prefix"])
    for step in range(max_moves):
        if board.is_ended(state):
            break
        player = state[22]
        if player == 1:
            move, val = choose_move(
                board,
                state,
                depth=pol["depth"],
                eval_mode=pol["eval_mode"],
                stats=stats_agent,
                free_move_depth_cap=pol["free_move_depth_cap"],
            )
        else:
            move, val = choose_move(
                board,
                state,
                depth=OPP_DEPTH,
                eval_mode=OPP_EVAL_MODE,
                stats=stats_opp,
                free_move_depth_cap=OPP_FREE_CAP,
            )

        if not board.is_legal(state, move):
            raise RuntimeError(f"Engine generated illegal move {move}")

        state = board.next_state(history, move)
        history.append(state)
        R, C, r, c = move
        actions_log.append(
            {
                "i": step,
                "player": "X" if player == 1 else "O",
                "R": R,
                "C": C,
                "r": r,
                "c": c,
                "eval": round(val, 2),
                "next_constraint": [state[20], state[21]],
            }
        )

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)
    if not board.is_ended(state):
        raise RuntimeError(f"Episode {opening['id']}/{policy_name} did not terminate")

    wv = board.win_values(state)
    p1_val = wv[1]
    moves = len(actions_log)
    if p1_val == 1:
        outcome = "win"
        final_score = 1000 + max(0, 81 - moves)
        solved = True
        is_cleared = True
    elif p1_val == 0.5:
        outcome = "draw"
        final_score = 500
        solved = False
        is_cleared = True
    else:
        outcome = "loss"
        final_score = max(0, 100 + moves)
        solved = False
        is_cleared = False

    actions_sha = _sha256_json(actions_log)
    state_sha = _sha256_json(list(state))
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
        "final_state": list(state),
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
        "winner_message": board.winner_message(wv),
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
            f"{r1['outcome']} in {r1['moves']} plies "
            f"(score={r1['final_score']}, {r1['winner_message']}). "
            f"Double-run verified on {host}."
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_commit": UPSTREAM_COMMIT,
            "license": LICENSE_NAME,
            "opening_id": opening["id"],
            "difficulty_tier": opening["tier"],
            "policy": policy_name,
            "agent_player": "X",
            "agent_depth": pol["depth"],
            "opp_depth": OPP_DEPTH,
            "initial_moves_count": len(opening["prefix"]),
            "outcome": r1["outcome"],
            "winner_message": r1["winner_message"],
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
    parser = argparse.ArgumentParser(description="open-tas-bench adapter for jbradberry/ultimate_tictactoe")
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
                f"{opening['id']:22s} {policy_name:10s} "
                f"outcome={rec['extra']['outcome']:4s} solved={str(rec['solved']):5s} "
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
