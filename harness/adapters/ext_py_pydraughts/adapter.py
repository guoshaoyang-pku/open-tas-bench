#!/usr/bin/env python3
"""open-tas-bench adapter for AttackingOrDefending/pydraughts (MIT).

Compares a deterministic 1-ply greedy material baseline against a deeper
deterministic alpha-beta TAS agent with positional evaluation across 8 diverse
International Standard (10x10) and Italian (8x8) draughts positions against a
fixed deterministic depth-2 opponent.

Note: Uses `standard` (10x10) and `italian` (8x8) variants because both have
consistent internal player numbering (WHITE=2 bottom, BLACK=1 top) matching
`Board.turn`, `Board.winner()`, and `Board.fen` verbatim.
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

from draughts import BLACK, WHITE, Board, Move  # noqa: E402

GAME_ID = "ext_py_pydraughts"
UPSTREAM_REPO = "AttackingOrDefending/pydraughts"
COMMIT_SHA = "3277325ccc17cca75e46da454dc7fb8c0c32150b"
LICENSE_NAME = "MIT"
METRIC_LABEL = (
    "draughts_match_score (win=1000+10*mat_diff+speed_bonus, "
    "draw=500+10*mat_diff, loss=max(0,100+10*mat_diff))"
)
INF = 10_000_000
WIN_SCORE = 1_000_000


def _make_board(variant: str, fen: str | None) -> Board:
    return Board(variant=variant, fen=fen) if fen else Board(variant=variant)


# 8 diverse deterministic starting positions (5 standard 10x10 + 3 italian 8x8).
# Agent always plays WHITE (2), moving first from the bottom rows toward row 0.
SCENARIOS: list[dict[str, Any]] = [
    {
        "name": "std_opening_start",
        "variant": "standard",
        "difficulty_tier": "opening",
        "rng_seed": 6401,
        "fen": None,
        "max_plies": 120,
        "tas_depth": 3,
        "opp_depth": 2,
    },
    {
        "name": "std_tactical_skirmish",
        "variant": "standard",
        "difficulty_tier": "tactical",
        "rng_seed": 6402,
        "fen": "W:W27,28,32,33,38,42:B13,17,18,22,23,24",
        "max_plies": 100,
        "tas_depth": 3,
        "opp_depth": 2,
    },
    {
        "name": "std_midgame_center",
        "variant": "standard",
        "difficulty_tier": "middlegame",
        "rng_seed": 6403,
        "fen": "W:W28,29,32,33,34,37,38,43:B8,12,13,14,17,18,19,23",
        "max_plies": 120,
        "tas_depth": 3,
        "opp_depth": 2,
    },
    {
        "name": "std_endgame_flying_kings",
        "variant": "standard",
        "difficulty_tier": "endgame",
        "rng_seed": 6404,
        "fen": "W:WK10,K35,28,32,37:BK18,K43,12,17,23",
        "max_plies": 100,
        "tas_depth": 3,
        "opp_depth": 2,
    },
    {
        "name": "std_endgame_king_hunt",
        "variant": "standard",
        "difficulty_tier": "endgame",
        "rng_seed": 6405,
        "fen": "W:WK15,K38,33:BK21,14,19",
        "max_plies": 80,
        "tas_depth": 4,
        "opp_depth": 2,
    },
    {
        "name": "ita_opening_start",
        "variant": "italian",
        "difficulty_tier": "opening",
        "rng_seed": 6406,
        "fen": None,
        "max_plies": 120,
        "tas_depth": 4,
        "opp_depth": 2,
    },
    {
        "name": "ita_midgame_balanced",
        "variant": "italian",
        "difficulty_tier": "middlegame",
        "rng_seed": 6407,
        "fen": "W:W19,22,23,26,27,30:B3,6,7,10,11,14",
        "max_plies": 100,
        "tas_depth": 4,
        "opp_depth": 2,
    },
    {
        "name": "ita_endgame_kings",
        "variant": "italian",
        "difficulty_tier": "endgame",
        "rng_seed": 6408,
        "fen": "W:WK14,K27,23:BK10,12,18",
        "max_plies": 80,
        "tas_depth": 4,
        "opp_depth": 2,
    },
]


def _canonical_json(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"))


def _sha256_prefixed(text: str) -> str:
    return "sha256:" + hashlib.sha256(text.encode("utf-8")).hexdigest()


def _piece_counts(board: Board) -> tuple[int, int, int, int]:
    """Return (white_men, white_kings, black_men, black_kings)."""
    wm = wk = bm = bk = 0
    for p in board._game.board.pieces:
        if p.captured:
            continue
        if p.player == WHITE:
            if p.king:
                wk += 1
            else:
                wm += 1
        else:
            if p.king:
                bk += 1
            else:
                bm += 1
    return wm, wk, bm, bk


def _eval_simple(board: Board, perspective: int) -> int:
    """Simple material + mild advancement evaluation for baseline and opponent."""
    b_obj = board._game.board
    h = b_obj.height
    score_w = 0
    score_b = 0
    for p in b_obj.pieces:
        if p.captured:
            continue
        if p.king:
            val = 300
        else:
            r = p.get_row()
            # WHITE promotes toward row 0; BLACK promotes toward row h-1
            adv = (h - 1 - r) if p.player == WHITE else r
            val = 100 + adv
        if p.player == WHITE:
            score_w += val
        else:
            score_b += val
    diff = score_w - score_b
    return diff if perspective == WHITE else -diff


def _eval_positional(board: Board, perspective: int, lm_count: int = 0) -> int:
    """Stronger positional evaluation for the TAS alpha-beta agent."""
    b_obj = board._game.board
    h = b_obj.height
    w = b_obj.width
    mid_c = (w - 1) / 2.0
    mid_r = (h - 1) / 2.0

    score_w = 0
    score_b = 0
    men_w = kings_w = men_b = kings_b = 0

    for p in b_obj.pieces:
        if p.captured:
            continue
        r = p.get_row()
        c = p.get_column()
        center_bonus = int(round((mid_c - abs(c - mid_c)) * 3.0))
        if p.king:
            king_center = int(round((mid_r - abs(r - mid_r)) * 4.0))
            val = 320 + center_bonus + king_center
            if p.player == WHITE:
                score_w += val
                kings_w += 1
            else:
                score_b += val
                kings_b += 1
        else:
            adv = (h - 1 - r) if p.player == WHITE else r
            home_row = (h - 1) if p.player == WHITE else 0
            back_guard = 12 if r == home_row else 0
            edge_pen = -5 if (c == 0 or c == w - 1) else 0
            val = 100 + adv * 4 + center_bonus + back_guard + edge_pen
            if p.player == WHITE:
                score_w += val
                men_w += 1
            else:
                score_b += val
                men_b += 1

    # Mild mobility term from side-to-move perspective
    mob_bonus = lm_count * 2
    if board.turn == WHITE:
        score_w += mob_bonus
    else:
        score_b += mob_bonus

    # Slight trade incentive when ahead in material
    total_w = men_w + 3 * kings_w
    total_b = men_b + 3 * kings_b
    if total_w > total_b and (men_b + kings_b) > 0:
        score_w += max(0, (12 - (men_b + kings_b))) * 2
    elif total_b > total_w and (men_w + kings_w) > 0:
        score_b += max(0, (12 - (men_w + kings_w))) * 2

    diff = score_w - score_b
    return diff if perspective == WHITE else -diff


def _move_order_key(m: Move, use_positional: bool) -> tuple[int, int, str]:
    cap_count = len(m.captures) if m.has_captures else 0
    pdn = m.pdn_move
    if not use_positional:
        return (-cap_count, 0, pdn)
    return (-cap_count, -len(m.steps_move), pdn)


def _alphabeta(
    board: Board,
    depth: int,
    alpha: int,
    beta: int,
    perspective: int,
    use_positional: bool,
    nodes_counter: list[int],
) -> int:
    nodes_counter[0] += 1
    legal = board.legal_moves()
    if not legal:
        return -(WIN_SCORE + depth * 100) if board.turn == perspective else (WIN_SCORE + depth * 100)

    if depth == 0:
        return _eval_positional(board, perspective, len(legal)) if use_positional else _eval_simple(board, perspective)

    legal_sorted = sorted(legal, key=lambda m: _move_order_key(m, use_positional))
    maximizing = board.turn == perspective

    if maximizing:
        best = -INF
        for m in legal_sorted:
            board.push(m)
            val = _alphabeta(board, depth - 1, alpha, beta, perspective, use_positional, nodes_counter)
            board.pop()
            if val > best:
                best = val
            if best > alpha:
                alpha = best
            if alpha >= beta:
                break
        return best
    else:
        best = INF
        for m in legal_sorted:
            board.push(m)
            val = _alphabeta(board, depth - 1, alpha, beta, perspective, use_positional, nodes_counter)
            board.pop()
            if val < best:
                best = val
            if best < beta:
                beta = best
            if alpha >= beta:
                break
        return best


def _choose_move(
    board: Board,
    depth: int,
    use_positional: bool,
) -> tuple[Move, int, int]:
    perspective = board.turn
    legal = board.legal_moves()
    legal_sorted = sorted(legal, key=lambda m: _move_order_key(m, use_positional))
    nodes_counter = [0]

    best_move = legal_sorted[0]
    best_val = -INF
    alpha = -INF
    beta = INF

    for m in legal_sorted:
        board.push(m)
        if depth <= 1:
            nodes_counter[0] += 1
            if board.is_over():
                w = board.winner()
                val = 0 if w is None else (WIN_SCORE if w == perspective else -WIN_SCORE)
            else:
                val = _eval_positional(board, perspective, len(board.legal_moves())) if use_positional else _eval_simple(board, perspective)
        else:
            val = _alphabeta(board, depth - 1, alpha, beta, perspective, use_positional, nodes_counter)
        board.pop()

        if val > best_val:
            best_val = val
            best_move = m
        if val > alpha:
            alpha = val

    return best_move, best_val, nodes_counter[0]


def _color_label(c: int) -> str:
    return "W" if c == WHITE else "B"


def run_match(scenario: dict[str, Any], policy: str) -> dict[str, Any]:
    board = _make_board(scenario["variant"], scenario["fen"])
    agent_color = board.turn
    agent_depth = 1 if policy == "baseline" else scenario["tas_depth"]
    agent_positional = policy != "baseline"
    opp_depth = scenario["opp_depth"]
    max_plies = scenario["max_plies"]

    actions: list[dict[str, Any]] = []
    seen_fens: dict[str, int] = {board.fen: 1}
    nodes_agent = 0
    nodes_opp = 0
    termination_reason = "ply_limit"
    outcome = "draw"

    for ply in range(max_plies):
        if board.is_over():
            w = board.winner()
            if w is None:
                outcome = "draw"
                termination_reason = "engine_draw"
            elif w == agent_color:
                outcome = "win"
                termination_reason = "elimination_or_stalemate"
            else:
                outcome = "loss"
                termination_reason = "elimination_or_stalemate"
            break

        legal = board.legal_moves()
        if not legal:
            outcome = "loss" if board.turn == agent_color else "win"
            termination_reason = "no_legal_moves"
            break

        is_agent = board.turn == agent_color
        if is_agent:
            move, score, nodes = _choose_move(board, agent_depth, agent_positional)
            nodes_agent += nodes
        else:
            move, score, nodes = _choose_move(board, opp_depth, False)
            nodes_opp += nodes

        actions.append({
            "i": ply,
            "player": _color_label(board.turn),
            "move": move.pdn_move,
            "captures": len(move.captures) if move.has_captures else 0,
            "eval": int(score),
        })
        board.push(move)

        fen_now = board.fen
        seen_fens[fen_now] = seen_fens.get(fen_now, 0) + 1
        if seen_fens[fen_now] >= 3:
            outcome = "draw"
            termination_reason = "threefold_repetition"
            break
    else:
        if board.is_over():
            w = board.winner()
            if w is None:
                outcome = "draw"
                termination_reason = "engine_draw"
            elif w == agent_color:
                outcome = "win"
                termination_reason = "elimination_or_stalemate"
            else:
                outcome = "loss"
                termination_reason = "elimination_or_stalemate"

    plies = len(actions)
    wm, wk, bm, bk = _piece_counts(board)
    agent_men, agent_kings = (wm, wk) if agent_color == WHITE else (bm, bk)
    opp_men, opp_kings = (bm, bk) if agent_color == WHITE else (wm, wk)
    mat_diff = (agent_men + 3 * agent_kings) - (opp_men + 3 * opp_kings)
    speed_bonus = max(0, max_plies - plies) if outcome == "win" else 0

    if outcome == "win":
        final_score = 1000 + 10 * mat_diff + speed_bonus
    elif outcome == "draw":
        final_score = 500 + 10 * mat_diff
    else:
        final_score = max(0, 100 + 10 * mat_diff)

    solved = outcome == "win"
    level_id = f"{scenario['name']}_{policy}"
    agent_id = "baseline_greedy_depth1" if policy == "baseline" else f"tas_alphabeta_depth{agent_depth}"

    actions_sha256 = _sha256_prefixed(_canonical_json(actions))
    state_payload = {
        "final_fen": board.fen,
        "outcome": outcome,
        "termination_reason": termination_reason,
        "plies": plies,
        "agent_men": agent_men,
        "agent_kings": agent_kings,
        "opp_men": opp_men,
        "opp_kings": opp_kings,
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
            "variant": scenario["variant"],
            "difficulty_tier": scenario["difficulty_tier"],
            "policy": policy,
            "agent_color": _color_label(agent_color),
            "agent_depth": agent_depth,
            "opp_depth": opp_depth,
            "outcome": outcome,
            "termination_reason": termination_reason,
            "solved": solved,
            "agent_men": agent_men,
            "agent_kings": agent_kings,
            "opp_men": opp_men,
            "opp_kings": opp_kings,
            "mat_diff": mat_diff,
            "nodes_agent": nodes_agent,
            "nodes_opp": nodes_opp,
            "final_fen": board.fen,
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
                f"{sc['name']} ({sc['variant']}, {sc['difficulty_tier']}) {policy}: "
                f"{r1['extra']['outcome']} in {r1['frames_or_moves']} plies "
                f"(score={r1['final_score']}, mat_diff={r1['extra']['mat_diff']}). "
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
                "variant": sc["variant"],
                "tier": sc["difficulty_tier"],
                "policy": policy,
                "agent_id": r1["agent_id"],
                "outcome": r1["extra"]["outcome"],
                "termination_reason": r1["extra"]["termination_reason"],
                "solved": r1["solved"],
                "plies": r1["frames_or_moves"],
                "mat_diff": r1["extra"]["mat_diff"],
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
                f"mat_diff={row['mat_diff']} | match={verified} | {r1_ms:.1f}ms/{r2_ms:.1f}ms",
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
