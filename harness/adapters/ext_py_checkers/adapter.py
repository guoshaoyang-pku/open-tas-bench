#!/usr/bin/env python3
"""open-tas-bench adapter for aryanap07/Checkers (ext_py_checkers).

Wraps the unmodified upstream Checkers engine (`upstream/engine/`) directly for
board representation, legal move generation (forced captures, multi-jumps, king
promotions), and step-by-step replay verification.

Benchmarks two deterministic policies against a fixed deterministic opponent:
  - baseline_greedy_d1: upstream `engine.minimax.best_move(game, depth=1)`
  - tas_id_alphabeta:   deterministic iterative-deepening negamax alpha-beta
                        with Zobrist transposition table, TT-move / capture /
                        promotion ordering, and enhanced positional eval
  - fixed_opp_d2:       upstream `engine.minimax.best_move(game, depth=2)`
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

ADAPTER_DIR = Path(__file__).resolve().parent
UPSTREAM_DIR = ADAPTER_DIR / "upstream"
if str(UPSTREAM_DIR) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_DIR))

from engine.board import Board  # noqa: E402
from engine.constants import BLACK, BOARD_SIZE, KING, MAN, WHITE  # noqa: E402
from engine.evaluation import WIN_SCORE, evaluate  # noqa: E402
from engine.game import Game  # noqa: E402
from engine.minimax import (  # noqa: E402
    EXACT,
    LOWER,
    NEG_INF,
    POS_INF,
    UPPER,
    _zobrist_key,
    best_move as upstream_best_move,
)
from engine.move import Move  # noqa: E402
from engine.perft import perft  # noqa: E402
from engine.piece import Piece  # noqa: E402

GAME_ID = "ext_py_checkers"
UPSTREAM_REPO = "aryanap07/Checkers"
UPSTREAM_URL = "https://github.com/aryanap07/Checkers"
UPSTREAM_COMMIT = "fa3e1c4987683617d92db5c149312e962066f03c"
UPSTREAM_LICENSE = "MIT"
METRIC_LABEL = "win_margin_score (win: 200+15*margin-plies, draw: 15*margin, loss: -200+15*margin+plies)"

MAX_PLIES = 120
TAS_MAX_DEPTH = 6
TAS_NODE_BUDGET = 25000
OPP_DEPTH = 2

COLOR_NAME = {WHITE: "WHITE", BLACK: "BLACK"}
OPP_COLOR = {WHITE: BLACK, BLACK: WHITE}


def sha256_hex(obj: Any) -> str:
    raw = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(raw).hexdigest()


def board_from_rows(rows: List[str]) -> Board:
    """Build an unmodified upstream Board from 8 ASCII rows.

    Legend: '.' empty, 'w' white man, 'W' white king, 'b' black man, 'B' black king.
    """
    assert len(rows) == BOARD_SIZE
    board = Board.__new__(Board)
    board.grid = [[None] * BOARD_SIZE for _ in range(BOARD_SIZE)]
    for r, row_str in enumerate(rows):
        tokens = row_str.split()
        assert len(tokens) == BOARD_SIZE, f"Row {r} has {len(tokens)} cells: {row_str!r}"
        for c, tok in enumerate(tokens):
            if tok == ".":
                continue
            assert (r + c) % 2 == 1, f"Piece {tok!r} on light square ({r},{c})"
            if tok == "w":
                board.grid[r][c] = Piece(WHITE, MAN)
            elif tok == "W":
                board.grid[r][c] = Piece(WHITE, KING)
            elif tok == "b":
                board.grid[r][c] = Piece(BLACK, MAN)
            elif tok == "B":
                board.grid[r][c] = Piece(BLACK, KING)
            else:
                raise ValueError(f"Unknown token {tok!r} at ({r},{c})")
    return board


def board_signature(board: Board) -> str:
    lines: List[str] = []
    for r in range(BOARD_SIZE):
        chars: List[str] = []
        for c in range(BOARD_SIZE):
            p = board.grid[r][c]
            if p is None:
                chars.append(".")
            elif p.color == WHITE:
                chars.append("W" if p.is_king else "w")
            else:
                chars.append("B" if p.is_king else "b")
        lines.append("".join(chars))
    return "/".join(lines)


def count_pieces(board: Board) -> Dict[str, int]:
    wm = wk = bm = bk = 0
    for r in range(BOARD_SIZE):
        for c in range(BOARD_SIZE):
            p = board.grid[r][c]
            if p is None:
                continue
            if p.color == WHITE:
                if p.is_king:
                    wk += 1
                else:
                    wm += 1
            else:
                if p.is_king:
                    bk += 1
                else:
                    bm += 1
    return {
        "WHITE": wm + wk,
        "BLACK": bm + bk,
        "WHITE_MEN": wm,
        "WHITE_KINGS": wk,
        "BLACK_MEN": bm,
        "BLACK_KINGS": bk,
    }


def format_sq(r: int, c: int) -> str:
    return f"{'abcdefgh'[c]}{8 - r}"


def format_move(move: Move) -> str:
    sep = "x" if move.is_capture else "-"
    suffix = "=K" if move.promoted else ""
    return f"{format_sq(*move.start)}{sep}{format_sq(*move.end)}{suffix}"


# Curated 8 diverse Checkers positions: openings, tactical midgames, endgames
POSITIONS: List[Dict[str, Any]] = [
    {
        "id": "std_opening_w",
        "name": "Standard Opening (Agent=White, 12v12)",
        "kind": "opening",
        "difficulty": "hard",
        "agent_color": WHITE,
        "turn": WHITE,
        "rows": None,  # default Board()
    },
    {
        "id": "std_opening_b",
        "name": "Standard Opening (Agent=Black, 12v12)",
        "kind": "opening",
        "difficulty": "hard",
        "agent_color": BLACK,
        "turn": WHITE,
        "rows": None,  # default Board()
    },
    {
        "id": "center_clash_mid_w",
        "name": "Center Clash Midgame (Agent=White, 8v8)",
        "kind": "midgame",
        "difficulty": "medium",
        "agent_color": WHITE,
        "turn": WHITE,
        "rows": [
            ". b . b . b . .",
            "b . . . b . . .",
            ". b . . . . . .",
            ". . b . b . . .",
            ". . . w . w . .",
            "w . w . . . . .",
            ". w . w . w . .",
            "w . . . . . . .",
        ],
    },
    {
        "id": "tactical_jump_mid_b",
        "name": "Tactical Double-Jump Motif (Agent=Black, 7v7)",
        "kind": "midgame",
        "difficulty": "medium",
        "agent_color": BLACK,
        "turn": BLACK,
        "rows": [
            ". b . . . b . b",
            ". . b . . . . .",
            ". b . . . b . .",
            ". . . . w . . .",
            ". . . w . . . w",
            ". . . . . . w .",
            ". w . w . w . .",
            ". . . . . . . .",
        ],
    },
    {
        "id": "king_hunt_mid_w",
        "name": "Asymmetric King Hunt (Agent=White, 6v6)",
        "kind": "midgame",
        "difficulty": "hard",
        "agent_color": WHITE,
        "turn": WHITE,
        "rows": [
            ". . . b . . . b",
            "b . . . b . . .",
            ". . . . . B . .",
            ". . . . . . w .",
            ". . . W . . . .",
            "w . . . w . . .",
            ". w . . . w . .",
            ". . . . . . . .",
        ],
    },
    {
        "id": "promotion_race_end_b",
        "name": "Promotion Race Endgame (Agent=Black, 4v4)",
        "kind": "endgame",
        "difficulty": "medium",
        "agent_color": BLACK,
        "turn": BLACK,
        "rows": [
            ". . . . . . . .",
            ". . b . . . b .",
            ". . . . . . . .",
            ". . w . . . . .",
            ". b . . . b . .",
            ". . . . w . . .",
            ". w . . . . . .",
            "w . . . . . . .",
        ],
    },
    {
        "id": "king_endgame_3v3_w",
        "name": "Mixed Kings & Men Endgame (Agent=White, 3v3)",
        "kind": "endgame",
        "difficulty": "medium",
        "agent_color": WHITE,
        "turn": WHITE,
        "rows": [
            ". . . . . B . .",
            ". . . . . . . .",
            ". b . . . . . .",
            ". . . . b . . .",
            ". . . W . . . .",
            ". . . . . . w .",
            ". . . w . . . .",
            ". . . . . . . .",
        ],
    },
    {
        "id": "precision_endgame_2v2_b",
        "name": "Sharp 2v2 King Endgame (Agent=Black, 2v2)",
        "kind": "endgame",
        "difficulty": "easy",
        "agent_color": BLACK,
        "turn": BLACK,
        "rows": [
            ". . . . . . . .",
            ". . B . . . . .",
            ". . . . . . . .",
            ". . . . . . w .",
            ". . . b . . . .",
            ". . . . . . . .",
            ". . . W . . . .",
            ". . . . . . . .",
        ],
    },
]


def _build_game(pos: Dict[str, Any]) -> Game:
    if pos["rows"] is None:
        return Game(board=Board(), turn=pos["turn"])
    return Game(board=board_from_rows(pos["rows"]), turn=pos["turn"])


def _tas_eval(game: Game) -> int:
    """Deterministic enhanced evaluation from side-to-move perspective."""
    board = game.board
    base = evaluate(board)
    bonus = 0
    grid = board.grid
    for r in range(BOARD_SIZE):
        row = grid[r]
        for c in range(BOARD_SIZE):
            p = row[c]
            if p is None:
                continue
            if p.is_king:
                # Encourage kings to control central files/ranks
                center_dist = abs(r - 3.5) + abs(c - 3.5)
                val = int(12 - 2 * center_dist)
                bonus += val if p.color == WHITE else -val
            else:
                # Slight extra push for passed/advanced men approaching promotion
                if p.color == WHITE:
                    if r <= 2:
                        bonus += (3 - r) * 6
                else:
                    if r >= 5:
                        bonus -= (r - 4) * 6
    # Small deterministic mobility tie-breaker for side to move
    mob = len(game.legal_moves)
    total = base + bonus
    return (total if game.turn == WHITE else -total) + mob


def _order_moves(moves: Tuple[Move, ...], tt_move: Optional[Move]) -> List[Move]:
    if len(moves) < 2:
        return list(moves)

    def _key(m: Move) -> Tuple[int, int, int, int, int, int, int]:
        return (
            1 if (tt_move is not None and m == tt_move) else 0,
            1 if m.promoted else 0,
            m.jump_count,
            -m.start[0],
            -m.start[1],
            -m.end[0],
            -m.end[1],
        )

    return sorted(moves, key=_key, reverse=True)


class TasSearch:
    """Deterministic iterative-deepening negamax alpha-beta with Zobrist TT."""

    def __init__(self, max_depth: int = TAS_MAX_DEPTH, node_budget: int = TAS_NODE_BUDGET) -> None:
        self.max_depth = max_depth
        self.node_budget = node_budget
        self.table: Dict[int, Tuple[int, int, int, Move]] = {}
        self.nodes = 0
        self.tt_hits = 0
        self.aborted = False

    def _negamax(self, game: Game, depth: int, alpha: int, beta: int, ply: int) -> int:
        if self.nodes >= self.node_budget:
            self.aborted = True
            return 0
        self.nodes += 1

        moves = game.legal_moves
        if not moves:
            return -(WIN_SCORE - ply)

        if depth == 0:
            return _tas_eval(game)

        key = _zobrist_key(game.board, game.turn)
        entry = self.table.get(key)
        tt_move: Optional[Move] = None
        alpha_orig = alpha

        if entry is not None:
            e_depth, e_score, e_flag, e_move = entry
            tt_move = e_move
            if e_depth >= depth:
                self.tt_hits += 1
                if e_flag == EXACT:
                    return e_score
                if e_flag == LOWER and e_score > alpha:
                    alpha = e_score
                elif e_flag == UPPER and e_score < beta:
                    beta = e_score
                if alpha >= beta:
                    return e_score

        best = NEG_INF
        best_mv = moves[0]

        for mv in _order_moves(moves, tt_move):
            game.make_move(mv)
            score = -self._negamax(game, depth - 1, -beta, -alpha, ply + 1)
            game.undo_move()
            if self.aborted:
                return 0
            if score > best:
                best = score
                best_mv = mv
            if best > alpha:
                alpha = best
            if alpha >= beta:
                break

        if best <= alpha_orig:
            flag = UPPER
        elif best >= beta:
            flag = LOWER
        else:
            flag = EXACT
        self.table[key] = (depth, best, flag, best_mv)
        return best

    def choose_move(self, game: Game) -> Tuple[Optional[Move], int, int, int, int]:
        """Returns (move, score, nodes_used, completed_depth, tt_hits_delta)."""
        moves = game.legal_moves
        if not moves:
            return None, -WIN_SCORE, 0, 0, 0
        if len(moves) == 1:
            return moves[0], _tas_eval(game), 1, 1, 0

        self.nodes = 0
        self.aborted = False
        hits_before = self.tt_hits
        chosen = moves[0]
        best_score = NEG_INF
        completed = 0

        for d in range(1, self.max_depth + 1):
            iter_best = NEG_INF
            iter_move = chosen
            alpha = NEG_INF
            beta = POS_INF
            key = _zobrist_key(game.board, game.turn)
            entry = self.table.get(key)
            tt_mv = entry[3] if entry is not None else chosen
            for mv in _order_moves(moves, tt_mv):
                game.make_move(mv)
                sc = -self._negamax(game, d - 1, -beta, -alpha, 1)
                game.undo_move()
                if self.aborted:
                    break
                if sc > iter_best:
                    iter_best = sc
                    iter_move = mv
                if sc > alpha:
                    alpha = sc
            if self.aborted:
                break
            chosen = iter_move
            best_score = iter_best
            completed = d
            self.table[key] = (d, best_score, EXACT, chosen)
            if abs(best_score) >= WIN_SCORE - self.max_depth - 2:
                break

        return chosen, best_score, self.nodes, completed, self.tt_hits - hits_before


def compute_score(outcome: str, margin: int, plies: int) -> int:
    if outcome == "win":
        return 200 + 15 * margin - plies
    if outcome == "loss":
        return -200 + 15 * margin + plies
    return 15 * margin


def run_single_match(pos: Dict[str, Any], policy: str) -> Dict[str, Any]:
    t0 = time.perf_counter()
    game = _build_game(pos)
    agent_color = pos["agent_color"]
    opp_color = OPP_COLOR[agent_color]
    start_counts = count_pieces(game.board)

    actions: List[Dict[str, Any]] = []
    seen_states: Dict[str, int] = {f"{game.turn}:{board_signature(game.board)}": 1}
    tas_engine = TasSearch(max_depth=TAS_MAX_DEPTH, node_budget=TAS_NODE_BUDGET)

    total_nodes = 0
    total_tt_hits = 0
    max_depth_reached = 0
    depth_sum = 0
    agent_moves = 0
    draw_reason: Optional[str] = None
    winner_color: Optional[int] = None

    for ply in range(1, MAX_PLIES + 1):
        legal = game.legal_moves
        if not legal:
            winner_color = OPP_COLOR[game.turn]
            break

        is_agent = game.turn == agent_color
        role = "agent" if is_agent else "opponent"

        if is_agent:
            agent_moves += 1
            if policy == "baseline":
                mv, _sc = upstream_best_move(game, depth=1, table={})
                total_nodes += len(legal)
                max_depth_reached = max(max_depth_reached, 1)
                depth_sum += 1
            elif policy == "tas":
                mv, _sc, n_used, comp_d, tt_d = tas_engine.choose_move(game)
                total_nodes += n_used
                total_tt_hits += tt_d
                max_depth_reached = max(max_depth_reached, comp_d)
                depth_sum += comp_d
            else:
                raise ValueError(f"Unknown policy: {policy}")
        else:
            mv, _sc = upstream_best_move(game, depth=OPP_DEPTH, table={})

        assert mv is not None and game.is_legal(mv), f"Illegal move {mv} at ply {ply}"
        game.make_move(mv)

        actions.append({
            "ply": ply,
            "player": COLOR_NAME[OPP_COLOR[game.turn]],
            "role": role,
            "move": format_move(mv),
            "start": [mv.start[0], mv.start[1]],
            "end": [mv.end[0], mv.end[1]],
            "captures": [[r, c] for r, c in mv.captures],
            "promoted": bool(mv.promoted),
        })

        sig = f"{game.turn}:{board_signature(game.board)}"
        seen_states[sig] = seen_states.get(sig, 0) + 1
        if not game.legal_moves:
            winner_color = OPP_COLOR[game.turn]
            break
        if seen_states[sig] >= 3:
            draw_reason = "threefold_repetition"
            break
    else:
        draw_reason = "max_plies"

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    final_counts = count_pieces(game.board)
    plies = len(actions)
    if winner_color is None:
        outcome = "draw"
        solved = False
    elif winner_color == agent_color:
        outcome = "win"
        solved = True
    else:
        outcome = "loss"
        solved = False

    agent_final = final_counts[COLOR_NAME[agent_color]]
    opp_final = final_counts[COLOR_NAME[opp_color]]
    margin = agent_final - opp_final
    final_score = compute_score(outcome, margin, plies)

    level_id = f"{pos['id']}_{policy}"
    agent_id = "baseline_greedy_d1" if policy == "baseline" else "tas_id_alphabeta"
    actions_sha = sha256_hex(actions)
    state_sha = sha256_hex({
        "final_board": board_signature(game.board),
        "turn": COLOR_NAME[game.turn],
        "plies": plies,
        "outcome": outcome,
        "draw_reason": draw_reason,
    })
    det_hash = sha256_hex({
        "game_id": GAME_ID,
        "level_id": level_id,
        "agent_id": agent_id,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "final_score": final_score,
    })

    avg_d = round(depth_sum / agent_moves, 2) if agent_moves else 0.0
    notes = (
        f"{pos['name']} | policy={policy} | opp=fixed_opp_d{OPP_DEPTH} | "
        f"outcome={outcome}" + (f"({draw_reason})" if draw_reason else "") +
        f" | pieces={agent_final}v{opp_final} | margin={margin} | plies={plies} | "
        f"score={final_score} | verified step-by-step against unmodified upstream engine.game.Game."
    )

    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": UPSTREAM_COMMIT,
        "level_id": level_id,
        "rng_seed": 0,
        "tick_rate_hz": 0,
        "actions": actions,
        "final_score": final_score,
        "frames_or_moves": plies,
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "determinism_hash": det_hash,
        "agent_id": agent_id,
        "verified_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "verified_double_run": False,  # set True after double-run check
        "solved": solved,
        "is_cleared": solved,
        "notes": notes,
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "license": UPSTREAM_LICENSE,
            "position_id": pos["id"],
            "position_name": pos["name"],
            "position_kind": pos["kind"],
            "difficulty_tier": pos["difficulty"],
            "agent_player": COLOR_NAME[agent_color],
            "policy": policy,
            "opponent": f"fixed_opp_d{OPP_DEPTH}",
            "outcome": outcome,
            "winner": COLOR_NAME[winner_color] if winner_color is not None else None,
            "is_draw": outcome == "draw",
            "draw_reason": draw_reason,
            "solved": solved,
            "is_cleared": solved,
            "plies": plies,
            "max_plies": MAX_PLIES,
            "agent_moves": agent_moves,
            "start_pieces": {"WHITE": start_counts["WHITE"], "BLACK": start_counts["BLACK"]},
            "final_pieces": {"WHITE": final_counts["WHITE"], "BLACK": final_counts["BLACK"]},
            "final_detail": final_counts,
            "piece_margin": margin,
            "search_nodes": total_nodes,
            "tt_hits": total_tt_hits,
            "max_depth_reached": max_depth_reached,
            "avg_completed_depth": avg_d,
            "tas_max_depth": TAS_MAX_DEPTH if policy == "tas" else 1,
            "tas_node_budget": TAS_NODE_BUDGET if policy == "tas" else None,
            "elapsed_ms": elapsed_ms,
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out-dir", type=Path, required=True)
    parser.add_argument("--summary-out", type=Path, default=None)
    parser.add_argument("--perft-check", action="store_true")
    args = parser.parse_args()

    if args.perft_check:
        g0 = Game()
        p1 = perft(g0, 1)
        p2 = perft(g0, 2)
        p3 = perft(g0, 3)
        print(f"PERFT_CHECK: depth1={p1} depth2={p2} depth3={p3}")
        assert p1 == 7 and p2 == 49 and p3 == 302, f"Unexpected perft: {p1},{p2},{p3}"

    args.out_dir.mkdir(parents=True, exist_ok=True)
    results: List[Dict[str, Any]] = []

    for pos in POSITIONS:
        for policy in ("baseline", "tas"):
            r1 = run_single_match(pos, policy)
            r2 = run_single_match(pos, policy)
            assert r1["determinism_hash"] == r2["determinism_hash"], f"Hash mismatch for {r1['level_id']}"
            assert r1["extra"]["actions_sha256"] == r2["extra"]["actions_sha256"], f"Actions mismatch for {r1['level_id']}"
            assert r1["extra"]["state_sha256"] == r2["extra"]["state_sha256"], f"State mismatch for {r1['level_id']}"
            assert r1["final_score"] == r2["final_score"], f"Score mismatch for {r1['level_id']}"
            assert r1["solved"] == r1["extra"]["solved"], "solved != extra.solved"
            r1["verified_double_run"] = True

            out_file = args.out_dir / f"{GAME_ID}_{pos['id']}_{policy}.json"
            out_file.write_text(json.dumps(r1, indent=2) + "\n", encoding="utf-8")

            results.append({
                "file": out_file.name,
                "position_id": pos["id"],
                "kind": pos["kind"],
                "agent_player": r1["extra"]["agent_player"],
                "policy": policy,
                "outcome": r1["extra"]["outcome"],
                "draw_reason": r1["extra"]["draw_reason"],
                "solved": r1["solved"],
                "plies": r1["frames_or_moves"],
                "piece_margin": r1["extra"]["piece_margin"],
                "final_score": r1["final_score"],
                "search_nodes": r1["extra"]["search_nodes"],
                "avg_completed_depth": r1["extra"]["avg_completed_depth"],
                "elapsed_ms": r1["extra"]["elapsed_ms"],
                "determinism_hash": r1["determinism_hash"],
                "actions_sha256": r1["extra"]["actions_sha256"],
                "state_sha256": r1["extra"]["state_sha256"],
                "verified_double_run": True,
            })
            print(
                f"OK {out_file.name}: {r1['extra']['outcome']:4s} "
                f"plies={r1['frames_or_moves']:3d} margin={r1['extra']['piece_margin']:+d} "
                f"score={r1['final_score']:+4d} nodes={r1['extra']['search_nodes']:6d} "
                f"avgD={r1['extra']['avg_completed_depth']:.2f} {r1['extra']['elapsed_ms']:.0f}ms "
                f"DET=True"
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": UPSTREAM_COMMIT,
        "license": UPSTREAM_LICENSE,
        "metric_label": METRIC_LABEL,
        "total_runs": len(results),
        "positions": len(POSITIONS),
        "double_run_verified": all(x["verified_double_run"] for x in results),
        "baseline_stats": {
            "wins": sum(1 for x in results if x["policy"] == "baseline" and x["outcome"] == "win"),
            "draws": sum(1 for x in results if x["policy"] == "baseline" and x["outcome"] == "draw"),
            "losses": sum(1 for x in results if x["policy"] == "baseline" and x["outcome"] == "loss"),
            "avg_score": round(sum(x["final_score"] for x in results if x["policy"] == "baseline") / len(POSITIONS), 2),
        },
        "tas_stats": {
            "wins": sum(1 for x in results if x["policy"] == "tas" and x["outcome"] == "win"),
            "draws": sum(1 for x in results if x["policy"] == "tas" and x["outcome"] == "draw"),
            "losses": sum(1 for x in results if x["policy"] == "tas" and x["outcome"] == "loss"),
            "avg_score": round(sum(x["final_score"] for x in results if x["policy"] == "tas") / len(POSITIONS), 2),
        },
        "runs": results,
    }
    if args.summary_out:
        args.summary_out.parent.mkdir(parents=True, exist_ok=True)
        args.summary_out.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"SUMMARY: baseline={summary['baseline_stats']} tas={summary['tas_stats']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
