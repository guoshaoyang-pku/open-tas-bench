#!/usr/bin/env python3
"""open-tas-bench adapter for ctkano/TicTacToe (MIT, commit de7237005dc4).

Compares a deterministic 1-ply greedy baseline against a full-depth exact
minimax TAS solver (with alpha-beta pruning) playing as machine mark 'X'
against a fixed deterministic opponent ('O') across 8 distinct opening states.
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

from src.application.services.board.board_base import Board_Base  # noqa: E402
from src.application.services.board.free_fields import Free_Fields  # noqa: E402
from src.application.services.game.marks import Marks  # noqa: E402
from src.application.services.game_over.winning_criteria import Winning_Criteria  # noqa: E402
from src.application.services.game_over.winning_message import Winning_Message  # noqa: E402

GAME_ID = "ext_py_ctkano_tictactoe"
UPSTREAM_REPO = "ctkano/TicTacToe"
UPSTREAM_COMMIT = "de7237005dc4a0275216df194060d0c41d714098"
LICENSE_NAME = "MIT"
METRIC_LABEL = "ttt_match_score (win=1000+max(0,9-moves), draw=500, loss=max(0,100+moves))"

MARKS = Marks()
AGENT_MARK = MARKS.get("machine")  # "X"
OPP_MARK = MARKS.get("human")  # "O"
BOARD_BASE = Board_Base()
FREE_FIELDS = Free_Fields()
WIN_CRITERIA = Winning_Criteria()
WIN_MESSAGE = Winning_Message()

# Fixed deterministic preference order for baseline (edges, then corners, then center).
BASELINE_ORDER: Tuple[Tuple[int, int], ...] = (
    (0, 1),
    (1, 0),
    (1, 2),
    (2, 1),
    (0, 0),
    (0, 2),
    (2, 0),
    (2, 2),
    (1, 1),
)

# Fixed deterministic preference order for opponent (row-major).
OPP_ORDER: Tuple[Tuple[int, int], ...] = (
    (0, 0),
    (0, 1),
    (0, 2),
    (1, 0),
    (1, 1),
    (1, 2),
    (2, 0),
    (2, 1),
    (2, 2),
)

POLICIES: Dict[str, Dict[str, str]] = {
    "baseline": {
        "agent_id": "baseline_greedy_1ply",
        "description": "1-ply greedy win-check with edge-first fallback (no blocking/lookahead)",
    },
    "tas_solver": {
        "agent_id": "tas_minimax_exact",
        "description": "Full-depth exact alpha-beta minimax solver (fastest win, draw, slowest loss)",
    },
}

# 8 distinct deterministic opening states (every prefix leaves X to move).
OPENINGS: List[Dict] = [
    {"id": "ttt_open_empty", "rng_seed": 1001, "tier": "open", "prefix": []},
    {"id": "ttt_x_center_o_corner", "rng_seed": 1002, "tier": "standard", "prefix": [("X", 1, 1), ("O", 0, 0)]},
    {"id": "ttt_x_center_o_edge", "rng_seed": 1003, "tier": "tactical", "prefix": [("X", 1, 1), ("O", 0, 1)]},
    {"id": "ttt_x_corner_o_center", "rng_seed": 1004, "tier": "defensive", "prefix": [("X", 0, 0), ("O", 1, 1)]},
    {"id": "ttt_x_corner_o_edge", "rng_seed": 1005, "tier": "tactical", "prefix": [("X", 0, 0), ("O", 0, 1)]},
    {"id": "ttt_x_corner_o_opp_corner", "rng_seed": 1006, "tier": "tactical", "prefix": [("X", 0, 0), ("O", 2, 2)]},
    {"id": "ttt_x_edge_o_center", "rng_seed": 1007, "tier": "defensive", "prefix": [("X", 0, 1), ("O", 1, 1)]},
    {"id": "ttt_x_edge_o_corner", "rng_seed": 1008, "tier": "sharp", "prefix": [("X", 0, 1), ("O", 0, 0)]},
]


def _sha256_json(obj: object) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def _clone_board(board: List[List[object]]) -> List[List[object]]:
    return [row[:] for row in board]


def _find_immediate_win(board: List[List[object]], mark: str) -> Optional[Tuple[int, int]]:
    for r, c in FREE_FIELDS.make_list_of_free_fields(board):
        prev = board[r][c]
        board[r][c] = mark
        won = WIN_CRITERIA.check_victory_for(board, mark) is not None
        board[r][c] = prev
        if won:
            return (r, c)
    return None


def _board_key(board: List[List[object]], mark: str) -> Tuple:
    return (tuple(tuple(row) for row in board), mark)


def _minimax(
    board: List[List[object]],
    to_move: str,
    depth: int,
    alpha: int,
    beta: int,
    stats: Dict[str, int],
) -> int:
    stats["nodes"] += 1

    if WIN_CRITERIA.check_victory_for(board, AGENT_MARK) is not None:
        return 10 - depth
    if WIN_CRITERIA.check_victory_for(board, OPP_MARK) is not None:
        return depth - 10

    free = FREE_FIELDS.make_list_of_free_fields(board)
    if not free:
        return 0

    if to_move == AGENT_MARK:
        best = -100
        for r, c in free:
            prev = board[r][c]
            board[r][c] = AGENT_MARK
            val = _minimax(board, OPP_MARK, depth + 1, alpha, beta, stats)
            board[r][c] = prev
            if val > best:
                best = val
            if best > alpha:
                alpha = best
            if alpha >= beta:
                break
        return best
    else:
        best = 100
        for r, c in free:
            prev = board[r][c]
            board[r][c] = OPP_MARK
            val = _minimax(board, AGENT_MARK, depth + 1, alpha, beta, stats)
            board[r][c] = prev
            if val < best:
                best = val
            if best < beta:
                beta = best
            if alpha >= beta:
                break
        return best


def choose_agent_move(
    board: List[List[object]],
    policy_name: str,
    stats: Dict[str, int],
) -> Tuple[Tuple[int, int], float]:
    free = FREE_FIELDS.make_list_of_free_fields(board)
    free_set = set(free)

    if policy_name == "baseline":
        stats["nodes"] += 1
        win_move = _find_immediate_win(board, AGENT_MARK)
        if win_move is not None:
            return win_move, 10.0
        for pos in BASELINE_ORDER:
            if pos in free_set:
                return pos, 0.0
        return free[0], 0.0

    best_val = -100
    best_move = free[0]
    for r, c in free:
        prev = board[r][c]
        board[r][c] = AGENT_MARK
        val = _minimax(board, OPP_MARK, 1, -100, 100, stats)
        board[r][c] = prev
        if val > best_val:
            best_val = val
            best_move = (r, c)
    return best_move, float(best_val)


def choose_opponent_move(
    board: List[List[object]],
    stats: Dict[str, int],
) -> Tuple[int, int]:
    stats["nodes"] += 1
    win_move = _find_immediate_win(board, OPP_MARK)
    if win_move is not None:
        return win_move
    block_move = _find_immediate_win(board, AGENT_MARK)
    if block_move is not None:
        return block_move
    free_set = set(FREE_FIELDS.make_list_of_free_fields(board))
    for pos in OPP_ORDER:
        if pos in free_set:
            return pos
    return FREE_FIELDS.make_list_of_free_fields(board)[0]


def run_episode(opening: Dict, policy_name: str) -> Dict:
    t0 = time.perf_counter()
    board = BOARD_BASE.empty_board()
    actions_log: List[Dict] = []
    stats_agent = {"nodes": 0}
    stats_opp = {"nodes": 0}

    for ply_idx, (mark, r, c) in enumerate(opening["prefix"]):
        board[r][c] = mark
        actions_log.append(
            {
                "i": ply_idx,
                "player": mark,
                "row": r,
                "col": c,
                "cell": 3 * r + c + 1,
                "source": "opening_prefix",
                "eval": 0.0,
            }
        )

    victory: Optional[str] = None
    is_agent_turn = True
    step = len(actions_log)

    while True:
        free = FREE_FIELDS.make_list_of_free_fields(board)
        if not free:
            break

        if is_agent_turn:
            (r, c), eval_val = choose_agent_move(board, policy_name, stats_agent)
            mark = AGENT_MARK
            player_label = "X"
        else:
            r, c = choose_opponent_move(board, stats_opp)
            eval_val = 0.0
            mark = OPP_MARK
            player_label = "O"

        board[r][c] = mark
        actions_log.append(
            {
                "i": step,
                "player": player_label,
                "row": r,
                "col": c,
                "cell": 3 * r + c + 1,
                "source": policy_name if is_agent_turn else "fixed_opponent",
                "eval": round(eval_val, 2),
            }
        )
        step += 1

        victory = WIN_CRITERIA.check_victory_for(board, mark)
        if victory is not None:
            break

        is_agent_turn = not is_agent_turn

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)
    moves = len(actions_log)
    winner_msg = WIN_MESSAGE.check_victory_message(victory).strip()

    if victory == "me":
        outcome = "win"
        final_score = 1000 + max(0, 9 - moves)
        solved = True
        is_cleared = True
    elif victory is None:
        outcome = "draw"
        final_score = 500
        solved = False
        is_cleared = True
    else:
        outcome = "loss"
        final_score = max(0, 100 + moves)
        solved = False
        is_cleared = False

    final_state = [[str(cell) for cell in row] for row in board]
    actions_sha = _sha256_json(actions_log)
    state_sha = _sha256_json(final_state)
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
        "final_state": final_state,
        "final_score": final_score,
        "moves": moves,
        "outcome": outcome,
        "solved": solved,
        "is_cleared": is_cleared,
        "nodes_agent": stats_agent["nodes"],
        "nodes_opp": stats_opp["nodes"],
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "determinism_hash": det_sha,
        "elapsed_ms": elapsed_ms,
        "winner_message": winner_msg,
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
            "opponent_policy": "fixed_win_block_rowmajor",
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
    parser = argparse.ArgumentParser(description="open-tas-bench adapter for ctkano/TicTacToe")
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
                f"{opening['id']:26s} {policy_name:10s} "
                f"outcome={rec['extra']['outcome']:4s} solved={str(rec['solved']):5s} "
                f"moves={rec['frames_or_moves']:2d} score={rec['final_score']:4d} "
                f"verified={rec['verified_double_run']} ms={rec['extra']['double_run_elapsed_ms']:.2f}",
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
