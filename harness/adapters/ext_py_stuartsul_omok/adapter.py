#!/usr/bin/env python3
"""open-tas-bench adapter for StuartSul/five-in-a-row (MIT).

Compares a deterministic 1-ply greedy pattern baseline against a deeper
deterministic depth-3 alpha-beta TAS agent across 8 diverse square Omok/Gomoku
positions (9x9, 11x11, 13x13) against a fixed deterministic depth-2 opponent.

Uses square boards verbatim with upstream `omok.core.board.Board` and
`omok.core.rules.Rules` (no modifications to upstream source files). Square
dimensions avoid the upstream `Rules.count` width/height bounds quirk
(`_j >= height`) while preserving exact-5 Omok win detection (`== 5`).
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import platform
import sys
import time
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
UPSTREAM_DIR = HERE / "upstream"
if str(UPSTREAM_DIR) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_DIR))

from omok.core.board import Board  # noqa: E402
from omok.core.rules import Rules  # noqa: E402

GAME_ID = "ext_py_stuartsul_omok"
UPSTREAM_REPO = "StuartSul/five-in-a-row"
COMMIT_SHA = "bf6c1bb35f1e9947383f75af05a0828a32299e3c"
LICENSE_NAME = "MIT"
METRIC_LABEL = (
    "omok_match_score (win=1000+max(0,max_plies-plies), "
    "draw=500, loss=max(0,100+plies))"
)
WIN_SCORE = 1_000_000
INF = 10_000_000

DIRS: tuple[tuple[int, int], ...] = (
    Rules.DIRECTIONS["W-E"],
    Rules.DIRECTIONS["NW-SE"],
    Rules.DIRECTIONS["N-S"],
    Rules.DIRECTIONS["NE-SW"],
)

# 8 diverse deterministic starting positions (even move counts => Black to move).
# Agent always plays BLACK ('B') against fixed deterministic WHITE ('W') opponent.
SCENARIOS: list[dict[str, Any]] = [
    {
        "name": "omok9_empty_opening",
        "size": 9,
        "difficulty_tier": "opening",
        "rng_seed": 6421,
        "initial_moves": [],
        "max_plies": 81,
        "tas_depth": 3,
        "opp_depth": 2,
    },
    {
        "name": "omok9_center_duel",
        "size": 9,
        "difficulty_tier": "opening",
        "rng_seed": 6422,
        "initial_moves": [(4, 4), (4, 5), (3, 4), (3, 3)],
        "max_plies": 77,
        "tas_depth": 3,
        "opp_depth": 2,
    },
    {
        "name": "omok9_open_three_tactic",
        "size": 9,
        "difficulty_tier": "tactical",
        "rng_seed": 6423,
        "initial_moves": [
            (4, 4), (3, 3),
            (4, 5), (3, 4),
            (5, 3), (3, 5),
            (2, 4), (2, 3),
        ],
        "max_plies": 73,
        "tas_depth": 3,
        "opp_depth": 2,
    },
    {
        "name": "omok11_diagonal_clash",
        "size": 11,
        "difficulty_tier": "middlegame",
        "rng_seed": 6424,
        "initial_moves": [
            (5, 5), (4, 6),
            (6, 6), (5, 4),
            (4, 4), (6, 4),
        ],
        "max_plies": 80,
        "tas_depth": 3,
        "opp_depth": 2,
    },
    {
        "name": "omok11_edge_pressure",
        "size": 11,
        "difficulty_tier": "tactical",
        "rng_seed": 6425,
        "initial_moves": [
            (2, 2), (3, 3),
            (2, 3), (4, 4),
            (2, 4), (3, 5),
            (4, 3), (5, 5),
        ],
        "max_plies": 80,
        "tas_depth": 3,
        "opp_depth": 2,
    },
    {
        "name": "omok11_fork_race",
        "size": 11,
        "difficulty_tier": "endgame",
        "rng_seed": 6426,
        "initial_moves": [
            (5, 4), (4, 5),
            (5, 5), (4, 6),
            (6, 5), (3, 5),
            (6, 4), (4, 4),
            (7, 4), (3, 7),
        ],
        "max_plies": 80,
        "tas_depth": 3,
        "opp_depth": 2,
    },
    {
        "name": "omok13_standard_opening",
        "size": 13,
        "difficulty_tier": "opening",
        "rng_seed": 6427,
        "initial_moves": [(6, 6), (6, 7), (7, 6), (5, 5)],
        "max_plies": 90,
        "tas_depth": 3,
        "opp_depth": 2,
    },
    {
        "name": "omok13_midgame_web",
        "size": 13,
        "difficulty_tier": "middlegame",
        "rng_seed": 6428,
        "initial_moves": [
            (6, 6), (5, 6),
            (6, 7), (5, 7),
            (7, 5), (5, 5),
            (7, 7), (4, 6),
            (8, 6), (6, 5),
        ],
        "max_plies": 90,
        "tas_depth": 3,
        "opp_depth": 2,
    },
]


def _canonical_json(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"))


def _sha256_prefixed(text: str) -> str:
    return "sha256:" + hashlib.sha256(text.encode("utf-8")).hexdigest()


def _make_board(size: int, initial_moves: list[tuple[int, int]]) -> Board:
    board = Board(width=size, height=size, silent=True)
    for r, c in initial_moves:
        status = board.place(r, c)
        if status in (Board.INVALID_CALL, Board.BLACK_WIN, Board.WHITE_WIN, Board.DRAW):
            raise ValueError(f"Invalid or terminal initial move ({r}, {c}) -> status={status}")
    return board


def _board_snapshot(board: Board) -> str:
    return "".join("".join(row) for row in board.board)


def _line_score(length: int, open_ends: int) -> int:
    if length == 5:
        return WIN_SCORE
    if length > 5:
        # Upstream Rules.is_defeat checks exact 5 (== 5), not overline.
        return -50
    if open_ends == 0:
        return 0
    if length == 4:
        return 120_000 if open_ends == 2 else 18_000
    if length == 3:
        return 12_000 if open_ends == 2 else 1_200
    if length == 2:
        return 600 if open_ends == 2 else 80
    return 15 if open_ends == 2 else 3


def _eval_side_patterns(grid: list[list[str]], size: int, stone: str) -> int:
    """Evaluate contiguous lines for `stone` matching exact-5 Omok rules."""
    total = 0
    for dr, dc in DIRS:
        for r in range(size):
            for c in range(size):
                if grid[r][c] != stone:
                    continue
                pr, pc = r - dr, c - dc
                if 0 <= pr < size and 0 <= pc < size and grid[pr][pc] == stone:
                    continue
                length = 1
                nr, nc = r + dr, c + dc
                while 0 <= nr < size and 0 <= nc < size and grid[nr][nc] == stone:
                    length += 1
                    nr += dr
                    nc += dc
                open_ends = 0
                if 0 <= pr < size and 0 <= pc < size and grid[pr][pc] == Board.EMPTY_SLOT:
                    open_ends += 1
                if 0 <= nr < size and 0 <= nc < size and grid[nr][nc] == Board.EMPTY_SLOT:
                    open_ends += 1
                total += _line_score(length, open_ends)
    return total


def _eval_board(grid: list[list[str]], size: int, perspective: str) -> int:
    opp = Board.WHITE_SLOT if perspective == Board.BLACK_SLOT else Board.BLACK_SLOT
    me_score = _eval_side_patterns(grid, size, perspective)
    opp_score = _eval_side_patterns(grid, size, opp)
    # Mild defensive weighting keeps tactical play honest
    return me_score - int(opp_score * 1.15)


def _point_threat_score(grid: list[list[str]], size: int, r: int, c: int, stone: str) -> int:
    """Fast local heuristic scoring the immediate tactical value of placing `stone` at (r, c)."""
    score = 0
    for dr, dc in DIRS:
        left = 0
        lr, lc = r - dr, c - dc
        while 0 <= lr < size and 0 <= lc < size and grid[lr][lc] == stone:
            left += 1
            lr -= dr
            lc -= dc
        left_open = 1 if (0 <= lr < size and 0 <= lc < size and grid[lr][lc] == Board.EMPTY_SLOT) else 0

        right = 0
        rr, rc = r + dr, c + dc
        while 0 <= rr < size and 0 <= rc < size and grid[rr][rc] == stone:
            right += 1
            rr += dr
            rc += dc
        right_open = 1 if (0 <= rr < size and 0 <= rc < size and grid[rr][rc] == Board.EMPTY_SLOT) else 0

        score += _line_score(left + 1 + right, left_open + right_open)
    return score


def _candidate_moves(grid: list[list[str]], size: int, stone: str, top_k: int) -> list[tuple[int, int]]:
    opp = Board.WHITE_SLOT if stone == Board.BLACK_SLOT else Board.BLACK_SLOT
    occupied = [(r, c) for r in range(size) for c in range(size) if grid[r][c] != Board.EMPTY_SLOT]
    if not occupied:
        mid = size // 2
        return [(mid, mid)]

    cand_set: set[tuple[int, int]] = set()
    for r, c in occupied:
        r0, r1 = max(0, r - 2), min(size - 1, r + 2)
        c0, c1 = max(0, c - 2), min(size - 1, c + 2)
        for rr in range(r0, r1 + 1):
            for cc in range(c0, c1 + 1):
                if grid[rr][cc] == Board.EMPTY_SLOT:
                    cand_set.add((rr, cc))

    mid = (size - 1) / 2.0
    scored: list[tuple[int, float, int, int]] = []
    for r, c in cand_set:
        atk = _point_threat_score(grid, size, r, c, stone)
        dfn = _point_threat_score(grid, size, r, c, opp)
        center_bias = -(abs(r - mid) + abs(c - mid))
        # Prioritize own exact-5 win, then blocking opp exact-5, then combined threat
        priority = atk + dfn
        if atk >= WIN_SCORE:
            priority = 100_000_000
        elif dfn >= WIN_SCORE:
            priority = 50_000_000
        scored.append((-priority, -center_bias, r, c))
    scored.sort()
    return [(r, c) for _, _, r, c in scored[:top_k]]


def _search(
    grid: list[list[str]],
    size: int,
    to_move: str,
    root_player: str,
    depth: int,
    alpha: int,
    beta: int,
    top_k: int,
    nodes_ref: list[int],
    is_baseline_simple: bool = False,
) -> tuple[int, tuple[int, int] | None]:
    nodes_ref[0] += 1
    moves = _candidate_moves(grid, size, to_move, top_k)
    if not moves:
        return 0, None

    # Immediate exact-5 check shortcut
    for r, c in moves:
        grid[r][c] = to_move
        won = Rules.is_defeat(grid, r, c)
        grid[r][c] = Board.EMPTY_SLOT
        if won:
            val = (WIN_SCORE + depth * 1000) if to_move == root_player else -(WIN_SCORE + depth * 1000)
            return val, (r, c)

    if depth <= 1 and is_baseline_simple:
        best_val = -INF
        best_mv = moves[0]
        for r, c in moves:
            grid[r][c] = to_move
            val = _eval_board(grid, size, root_player)
            grid[r][c] = Board.EMPTY_SLOT
            if val > best_val:
                best_val = val
                best_mv = (r, c)
        return best_val, best_mv

    maximizing = to_move == root_player
    next_player = Board.WHITE_SLOT if to_move == Board.BLACK_SLOT else Board.BLACK_SLOT
    best_move: tuple[int, int] | None = moves[0]

    if maximizing:
        best_val = -INF
        for r, c in moves:
            grid[r][c] = to_move
            if depth == 1:
                val = _eval_board(grid, size, root_player)
            else:
                val, _ = _search(grid, size, next_player, root_player, depth - 1, alpha, beta, top_k, nodes_ref)
            grid[r][c] = Board.EMPTY_SLOT
            if val > best_val:
                best_val = val
                best_move = (r, c)
            if best_val > alpha:
                alpha = best_val
            if beta <= alpha:
                break
        return best_val, best_move

    best_val = INF
    for r, c in moves:
        grid[r][c] = to_move
        if depth == 1:
            val = _eval_board(grid, size, root_player)
        else:
            val, _ = _search(grid, size, next_player, root_player, depth - 1, alpha, beta, top_k, nodes_ref)
        grid[r][c] = Board.EMPTY_SLOT
        if val < best_val:
            best_val = val
            best_move = (r, c)
        if best_val < beta:
            beta = best_val
        if beta <= alpha:
            break
    return best_val, best_move


def run_match(scenario: dict[str, Any], policy: str) -> dict[str, Any]:
    size = scenario["size"]
    max_plies = scenario["max_plies"]
    tas_depth = scenario["tas_depth"]
    opp_depth = scenario["opp_depth"]
    agent_depth = 1 if policy == "baseline" else tas_depth
    agent_topk = 14 if policy == "baseline" else 10
    opp_topk = 8

    board = _make_board(size, scenario["initial_moves"])
    assert board.status == Board.BLACK_TURN
    agent_color = Board.BLACK_SLOT

    actions: list[dict[str, Any]] = []
    nodes_agent = 0
    nodes_opp = 0
    outcome = "draw"
    termination_reason = "max_plies_reached"

    for ply in range(max_plies):
        if board.status == Board.BLACK_WIN:
            outcome = "win"
            termination_reason = "exact_five_in_a_row"
            break
        if board.status == Board.WHITE_WIN:
            outcome = "loss"
            termination_reason = "exact_five_in_a_row"
            break
        if board.status == Board.DRAW:
            outcome = "draw"
            termination_reason = "board_full"
            break

        to_move = Board.BLACK_SLOT if board.status == Board.BLACK_TURN else Board.WHITE_SLOT
        nodes_ref = [0]
        if to_move == agent_color:
            score, mv = _search(
                board.board,
                size,
                to_move,
                to_move,
                agent_depth,
                -INF,
                INF,
                agent_topk,
                nodes_ref,
                is_baseline_simple=(policy == "baseline"),
            )
            nodes_agent += nodes_ref[0]
        else:
            score, mv = _search(
                board.board,
                size,
                to_move,
                to_move,
                opp_depth,
                -INF,
                INF,
                opp_topk,
                nodes_ref,
            )
            nodes_opp += nodes_ref[0]

        if mv is None:
            outcome = "draw"
            termination_reason = "no_legal_moves"
            break

        r, c = mv
        status = board.place(r, c)
        if status == Board.INVALID_CALL:
            raise RuntimeError(f"Engine rejected move ({r}, {c}) on ply {ply}")

        actions.append({
            "i": ply,
            "player": to_move,
            "row": r,
            "col": c,
            "eval": int(score),
            "status_after": int(status),
        })

        if status == Board.BLACK_WIN:
            outcome = "win"
            termination_reason = "exact_five_in_a_row"
            break
        if status == Board.WHITE_WIN:
            outcome = "loss"
            termination_reason = "exact_five_in_a_row"
            break
        if status == Board.DRAW:
            outcome = "draw"
            termination_reason = "board_full"
            break

    plies = len(actions)
    if outcome == "win":
        final_score = 1000 + max(0, max_plies - plies)
    elif outcome == "draw":
        final_score = 500
    else:
        final_score = max(0, 100 + plies)

    solved = outcome == "win"
    level_id = f"{scenario['name']}_{policy}"
    agent_id = "baseline_greedy_depth1" if policy == "baseline" else f"tas_alphabeta_depth{agent_depth}"

    final_board_str = _board_snapshot(board)
    actions_sha256 = _sha256_prefixed(_canonical_json(actions))
    state_payload = {
        "board_size": size,
        "final_status": int(board.status),
        "final_board": final_board_str,
        "outcome": outcome,
        "termination_reason": termination_reason,
        "plies": plies,
        "final_score": final_score,
    }
    state_sha256 = _sha256_prefixed(_canonical_json(state_payload))
    det_payload = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": scenario["rng_seed"],
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
    }
    determinism_hash = _sha256_prefixed(_canonical_json(det_payload))

    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": scenario["rng_seed"],
        "tick_rate_hz": 0,
        "actions": actions,
        "final_score": final_score,
        "frames_or_moves": plies,
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "determinism_hash": determinism_hash,
        "agent_id": agent_id,
        "verified_at": dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z"),
        "verified_double_run": False,
        "solved": solved,
        "is_cleared": solved,
        "notes": "",
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_commit": COMMIT_SHA,
            "license": LICENSE_NAME,
            "board_size": size,
            "difficulty_tier": scenario["difficulty_tier"],
            "policy": policy,
            "agent_color": "B",
            "agent_depth": agent_depth,
            "opp_depth": opp_depth,
            "initial_moves_count": len(scenario["initial_moves"]),
            "outcome": outcome,
            "termination_reason": termination_reason,
            "solved": solved,
            "nodes_agent": nodes_agent,
            "nodes_opp": nodes_opp,
            "final_status": int(board.status),
            "actions_sha256": actions_sha256,
            "state_sha256": state_sha256,
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out-dir", type=Path, required=True, help="Directory to write replay JSONs")
    parser.add_argument("--summary-out", type=Path, default=HERE / "summary.json")
    args = parser.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    host = platform.node()
    results = []
    all_matched = True

    for sc in SCENARIOS:
        for policy in ("baseline", "tas"):
            t0 = time.perf_counter()
            r1 = run_match(sc, policy)
            t1 = time.perf_counter()
            r2 = run_match(sc, policy)
            t2 = time.perf_counter()

            det_match = r1["determinism_hash"] == r2["determinism_hash"]
            act_match = r1["extra"]["actions_sha256"] == r2["extra"]["actions_sha256"]
            st_match = r1["extra"]["state_sha256"] == r2["extra"]["state_sha256"]
            verified = det_match and act_match and st_match
            if not verified:
                all_matched = False

            r1_ms = round((t1 - t0) * 1000, 3)
            r2_ms = round((t2 - t1) * 1000, 3)

            r1["verified_double_run"] = verified
            r1["notes"] = (
                f"{sc['name']} ({sc['size']}x{sc['size']}, {sc['difficulty_tier']}) {policy}: "
                f"{r1['extra']['outcome']} in {r1['frames_or_moves']} plies "
                f"(score={r1['final_score']}, reason={r1['extra']['termination_reason']}). "
                f"Double-run verified on {host}."
            )
            r1["extra"]["determinism_hash_match"] = det_match
            r1["extra"]["actions_sha256_match"] = act_match
            r1["extra"]["state_sha256_match"] = st_match
            r1["extra"]["run1_elapsed_ms"] = r1_ms
            r1["extra"]["run2_elapsed_ms"] = r2_ms
            r1["extra"]["double_run_elapsed_ms"] = round(r1_ms + r2_ms, 3)
            r1["extra"]["host"] = host

            filename = f"{GAME_ID}_{sc['name']}_{policy}.json"
            out_path = args.out_dir / filename
            out_path.write_text(json.dumps(r1, indent=2) + "\n", encoding="utf-8")

            row = {
                "filename": filename,
                "scenario": sc["name"],
                "size": sc["size"],
                "tier": sc["difficulty_tier"],
                "policy": policy,
                "agent_id": r1["agent_id"],
                "outcome": r1["extra"]["outcome"],
                "termination_reason": r1["extra"]["termination_reason"],
                "solved": r1["solved"],
                "plies": r1["frames_or_moves"],
                "final_score": r1["final_score"],
                "nodes_agent": r1["extra"]["nodes_agent"],
                "determinism_hash": r1["determinism_hash"],
                "actions_sha256": r1["extra"]["actions_sha256"],
                "state_sha256": r1["extra"]["state_sha256"],
                "verified_double_run": verified,
                "run1_ms": r1_ms,
                "run2_ms": r2_ms,
            }
            results.append(row)
            print(
                f"{filename}: {row['outcome']} | solved={row['solved']} | "
                f"plies={row['plies']} | score={row['final_score']} | "
                f"nodes={row['nodes_agent']} | match={verified} | {r1_ms:.1f}ms/{r2_ms:.1f}ms",
                flush=True,
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE_NAME,
        "host": host,
        "total_runs": len(results),
        "all_double_run_matched": all_matched,
        "baseline_wins": sum(1 for r in results if r["policy"] == "baseline" and r["solved"]),
        "tas_wins": sum(1 for r in results if r["policy"] == "tas" and r["solved"]),
        "baseline_draws": sum(1 for r in results if r["policy"] == "baseline" and r["outcome"] == "draw"),
        "tas_draws": sum(1 for r in results if r["policy"] == "tas" and r["outcome"] == "draw"),
        "baseline_losses": sum(1 for r in results if r["policy"] == "baseline" and r["outcome"] == "loss"),
        "tas_losses": sum(1 for r in results if r["policy"] == "tas" and r["outcome"] == "loss"),
        "runs": results,
    }
    args.summary_out.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    return 0 if all_matched else 1


if __name__ == "__main__":
    raise SystemExit(main())
