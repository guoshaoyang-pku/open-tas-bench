#!/usr/bin/env python3
"""open-tas-bench adapter for RenaudGaudron/connect-4-game-engine (MIT).

Benchmarks:
  - baseline_shallow_greedy: unmodified upstream Connect4Engine(depth=1)
  - tas_id_alphabeta: deterministic iterative-deepening alpha-beta search with
    64-bit bitboard representation, transposition table, and center-first /
    TT-move ordering (fixed depth & node cap for 100% determinism).

Both policies play against the same fixed deterministic opponent:
  - opponent: unmodified upstream Connect4Engine(depth=3)

Every game is verified move-by-move against unmodified upstream
connect4_engine.history.parse_history and connect4_engine.board.detect_winner,
and double-run verified for identical determinism_hash, actions_sha256, and
state_sha256.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ADAPTER_DIR = Path(__file__).resolve().parent
UPSTREAM_SRC = ADAPTER_DIR / "upstream" / "src"
if str(UPSTREAM_SRC) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_SRC))

from connect4_engine import board as c4_board  # noqa: E402
from connect4_engine import history as c4_history  # noqa: E402
from connect4_engine.engine import Connect4Engine  # noqa: E402

GAME_ID = "ext_py_connect4"
COMMIT_SHA = "f631fcfc9f00d2194833986837ce81d07ee78b9e"
UPSTREAM_REPO = "RenaudGaudron/connect-4-game-engine"
UPSTREAM_URL = "https://github.com/RenaudGaudron/connect-4-game-engine"
LICENSE = "MIT"
METRIC_LABEL = "win_speed_score (win: 100-plies, draw: 0, loss: plies-100)"

ROWS = 6
COLS = 7
WIN_LEN = 4
OPPONENT_DEPTH = 3
BASELINE_DEPTH = 1
TAS_MAX_DEPTH = 8
TAS_NODE_BUDGET = 120_000


@dataclass(frozen=True)
class OpeningSpec:
    opening_id: str
    name: str
    starter: int
    history_str: str
    difficulty_tier: str
    description: str


OPENINGS: list[OpeningSpec] = [
    OpeningSpec(
        opening_id="empty_center_p1",
        name="Empty Board (P1 to move)",
        starter=1,
        history_str="",
        difficulty_tier="standard",
        description="Standard empty Connect 4 starting position with Player 1 to move.",
    ),
    OpeningSpec(
        opening_id="center_mirror_p1",
        name="Center Mirror 33 (P1)",
        starter=1,
        history_str="33",
        difficulty_tier="standard",
        description="Symmetric center-column stack after 1.d1 d2.",
    ),
    OpeningSpec(
        opening_id="offcenter_flank_p1",
        name="Off-Center Flank 3242 (P1)",
        starter=1,
        history_str="3242",
        difficulty_tier="medium",
        description="Asymmetric center vs flank battle opening.",
    ),
    OpeningSpec(
        opening_id="edge_gambit_p1",
        name="Edge Gambit 0615 (P1)",
        starter=1,
        history_str="0615",
        difficulty_tier="medium",
        description="Wide edge opening leaving the entire center contested.",
    ),
    OpeningSpec(
        opening_id="smoke_334221_p1",
        name="Batch 49 Smoke 334221 (P1)",
        starter=1,
        history_str="334221",
        difficulty_tier="medium",
        description="Exact Batch 49 smoke-test position with 6 plies played.",
    ),
    OpeningSpec(
        opening_id="diagonal_clash_p2",
        name="Diagonal Clash 33245 (P2)",
        starter=1,
        history_str="33245",
        difficulty_tier="hard",
        description="Second-player defense facing early diagonal expansion.",
    ),
    OpeningSpec(
        opening_id="center_stack_p2",
        name="Center Stack 3332244 (P2)",
        starter=1,
        history_str="3332244",
        difficulty_tier="hard",
        description="High-tension second-player position with contested center columns.",
    ),
    OpeningSpec(
        opening_id="tactical_double_p1",
        name="Tactical Mid-Opening 32344213 (P1)",
        starter=1,
        history_str="32344213",
        difficulty_tier="hard",
        description="Complex 8-ply position with interlocking threats in columns 1-4.",
    ),
]


# ---------------------------------------------------------------------------
# Fast deterministic 64-bit bitboard engine with transposition table
# Bit layout: column c in [0..6], row r in [0..5] -> bit index = c * 7 + r
# Row 6 is a sentinel 0 bit preventing vertical wrap-around.
# ---------------------------------------------------------------------------
MOVE_ORDER = (3, 2, 4, 1, 5, 0, 6)
BOTTOM_MASK = sum(1 << (c * 7) for c in range(COLS))
COL_MASKS = [((1 << ROWS) - 1) << (c * 7) for c in range(COLS)]
TOP_COL_BITS = [1 << (c * 7 + (ROWS - 1)) for c in range(COLS)]
BOARD_MASK = sum(COL_MASKS)
WIN_SCORE = 100_000

# Precompute all 69 4-in-a-row bitmasks for fast heuristic evaluation.
_WIN_MASKS: list[int] = []
for _r in range(ROWS):
    for _c in range(COLS - 3):
        _WIN_MASKS.append(sum(1 << ((_c + k) * 7 + _r) for k in range(4)))
for _c in range(COLS):
    for _r in range(ROWS - 3):
        _WIN_MASKS.append(sum(1 << (_c * 7 + (_r + k)) for k in range(4)))
for _r in range(ROWS - 3):
    for _c in range(COLS - 3):
        _WIN_MASKS.append(sum(1 << ((_c + k) * 7 + (_r + k)) for k in range(4)))
for _r in range(3, ROWS):
    for _c in range(COLS - 3):
        _WIN_MASKS.append(sum(1 << ((_c + k) * 7 + (_r - k)) for k in range(4)))
WIN_MASKS = tuple(_WIN_MASKS)
CENTER_COL_MASK = COL_MASKS[3]

EXACT = 0
LOWER = 1
UPPER = 2


def _has_won(bb: int) -> bool:
    # Horizontal
    m = bb & (bb >> 7)
    if m & (m >> 14):
        return True
    # Vertical
    m = bb & (bb >> 1)
    if m & (m >> 2):
        return True
    # Diagonal \
    m = bb & (bb >> 6)
    if m & (m >> 12):
        return True
    # Diagonal /
    m = bb & (bb >> 8)
    if m & (m >> 16):
        return True
    return False


def _bitboard_from_board(board: list[list[int]], player: int) -> tuple[int, int, int]:
    """Return (current_bb, mask_bb, moves_played) matching upstream board."""
    cur_bb = 0
    mask_bb = 0
    plies = 0
    for r in range(ROWS):
        for c in range(COLS):
            cell = board[r][c]
            if cell != 0:
                bit = 1 << (c * 7 + r)
                mask_bb |= bit
                plies += 1
                if cell == player:
                    cur_bb |= bit
    return cur_bb, mask_bb, plies


def _eval_bitboard(cur_bb: int, opp_bb: int) -> int:
    score = (cur_bb & CENTER_COL_MASK).bit_count() * 6 - (opp_bb & CENTER_COL_MASK).bit_count() * 6
    for wm in WIN_MASKS:
        c_hit = cur_bb & wm
        o_hit = opp_bb & wm
        if c_hit and o_hit:
            continue
        if c_hit:
            n = c_hit.bit_count()
            if n == 3:
                score += 120
            elif n == 2:
                score += 12
            elif n == 1:
                score += 2
        elif o_hit:
            n = o_hit.bit_count()
            if n == 3:
                score -= 130
            elif n == 2:
                score -= 12
            elif n == 1:
                score -= 2
    return score


class _SearchBudgetExceeded(Exception):
    pass


class BitboardAlphaBetaAgent:
    """Deterministic iterative-deepening alpha-beta TAS agent."""

    def __init__(self, max_depth: int = TAS_MAX_DEPTH, node_budget: int = TAS_NODE_BUDGET) -> None:
        self.max_depth = max_depth
        self.node_budget = node_budget
        self.tt: dict[int, tuple[int, int, int, int]] = {}
        self.nodes = 0
        self.total_nodes = 0
        self.max_depth_reached = 0
        self.tt_hits = 0

    def _negamax(
        self,
        cur_bb: int,
        mask_bb: int,
        depth: int,
        alpha: int,
        beta: int,
        plies_left: int,
    ) -> tuple[int, int | None]:
        self.nodes += 1
        if self.nodes > self.node_budget:
            raise _SearchBudgetExceeded()

        opp_bb = mask_bb ^ cur_bb
        if plies_left == 0:
            return 0, None

        # Immediate winning move check (1-ply tactical shortcut)
        legal_cols: list[tuple[int, int]] = []
        for col in MOVE_ORDER:
            if not (mask_bb & TOP_COL_BITS[col]):
                bit = (mask_bb + (1 << (col * 7))) & COL_MASKS[col]
                if _has_won(cur_bb | bit):
                    return WIN_SCORE + plies_left, col
                legal_cols.append((col, bit))

        if depth == 0:
            return _eval_bitboard(cur_bb, opp_bb), None

        # Canonical unique key for any Connect 4 position: cur_bb + mask_bb
        key = cur_bb + mask_bb + BOTTOM_MASK
        tt_move: int | None = None
        orig_alpha = alpha
        entry = self.tt.get(key)
        if entry is not None:
            e_depth, e_flag, e_val, e_move = entry
            tt_move = e_move if e_move >= 0 else None
            if e_depth >= depth:
                self.tt_hits += 1
                if e_flag == EXACT:
                    return e_val, tt_move
                if e_flag == LOWER and e_val > alpha:
                    alpha = e_val
                elif e_flag == UPPER and e_val < beta:
                    beta = e_val
                if alpha >= beta:
                    return e_val, tt_move

        if tt_move is not None:
            legal_cols.sort(key=lambda pair: 0 if pair[0] == tt_move else 1)

        best_val = -10**9
        best_col = legal_cols[0][0]
        for col, bit in legal_cols:
            val, _ = self._negamax(
                opp_bb,
                mask_bb | bit,
                depth - 1,
                -beta,
                -alpha,
                plies_left - 1,
            )
            val = -val
            if val > best_val:
                best_val = val
                best_col = col
            if best_val > alpha:
                alpha = best_val
            if alpha >= beta:
                break

        if best_val <= orig_alpha:
            flag = UPPER
        elif best_val >= beta:
            flag = LOWER
        else:
            flag = EXACT
        self.tt[key] = (depth, flag, best_val, best_col)
        return best_val, best_col

    def choose_move(self, board: list[list[int]], player: int) -> tuple[int, dict[str, Any]]:
        cur_bb, mask_bb, plies_played = _bitboard_from_board(board, player)
        plies_left = ROWS * COLS - plies_played
        self.tt.clear()
        self.nodes = 0

        best_col = next(c for c in MOVE_ORDER if c4_board.is_valid_location(board, c, ROWS))
        best_val = 0
        completed_depth = 0
        target_depth = min(self.max_depth, plies_left)

        for d in range(1, target_depth + 1):
            try:
                val, col = self._negamax(cur_bb, mask_bb, d, -10**9, 10**9, plies_left)
                if col is not None:
                    best_col = col
                    best_val = val
                completed_depth = d
                if abs(val) >= WIN_SCORE:
                    break
            except _SearchBudgetExceeded:
                break

        self.total_nodes += self.nodes
        if completed_depth > self.max_depth_reached:
            self.max_depth_reached = completed_depth
        return best_col, {
            "completed_depth": completed_depth,
            "eval": best_val,
            "nodes": self.nodes,
        }


def _sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def _board_snapshot(board: list[list[int]]) -> list[str]:
    return ["".join(str(cell) for cell in row) for row in board]


def _win_speed_score(outcome: str, plies_from_opening: int) -> int:
    if outcome == "win":
        return 100 - plies_from_opening
    if outcome == "draw":
        return 0
    return plies_from_opening - 100


def run_single_match(opening: OpeningSpec, policy: str) -> dict[str, Any]:
    t0 = time.perf_counter()
    baseline_engine = Connect4Engine(depth=BASELINE_DEPTH, row_count=ROWS, column_count=COLS, window_length=WIN_LEN)
    opponent_engine = Connect4Engine(depth=OPPONENT_DEPTH, row_count=ROWS, column_count=COLS, window_length=WIN_LEN)
    tas_agent = BitboardAlphaBetaAgent(max_depth=TAS_MAX_DEPTH, node_budget=TAS_NODE_BUDGET)

    initial_state = c4_history.parse_history(opening.starter, opening.history_str, ROWS, COLS, WIN_LEN)
    agent_player = initial_state.next_player
    assert agent_player in (1, 2), f"Opening {opening.opening_id} is already terminal"

    history_str = opening.history_str
    actions: list[dict[str, Any]] = []
    search_depths: list[int] = []

    while True:
        state = c4_history.parse_history(opening.starter, history_str, ROWS, COLS, WIN_LEN)
        if state.winner or state.is_draw:
            break

        cur_player = state.next_player
        if cur_player == agent_player:
            if policy == "baseline":
                res = baseline_engine.suggest_move(opening.starter, history_str, depth=BASELINE_DEPTH)
                assert res.column is not None
                col = int(res.column)
                role = "agent"
            elif policy == "tas":
                col, info = tas_agent.choose_move(state.board, cur_player)
                search_depths.append(int(info["completed_depth"]))
                role = "agent"
            else:
                raise ValueError(f"Unknown policy: {policy}")
        else:
            res = opponent_engine.suggest_move(opening.starter, history_str, depth=OPPONENT_DEPTH)
            assert res.column is not None
            col = int(res.column)
            role = "opponent"

        # Step-by-step verification against unmodified upstream parser & rules.
        history_str += str(col)
        after = c4_history.parse_history(opening.starter, history_str, ROWS, COLS, WIN_LEN)
        actions.append({
            "ply": after.moves_played,
            "player": cur_player,
            "role": role,
            "column": col,
        })

    final_state = c4_history.parse_history(opening.starter, history_str, ROWS, COLS, WIN_LEN)
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)
    plies_from_opening = len(actions)
    agent_moves = sum(1 for a in actions if a["role"] == "agent")

    if final_state.is_draw:
        outcome = "draw"
    elif final_state.winner == agent_player:
        outcome = "win"
    else:
        outcome = "loss"

    solved = outcome == "win"
    final_score = _win_speed_score(outcome, plies_from_opening)
    actions_sha = _sha256_json(actions)
    state_payload = {
        "opening_id": opening.opening_id,
        "initial_history": opening.history_str,
        "final_history": history_str,
        "final_board": _board_snapshot(final_state.board),
        "winner": final_state.winner,
        "is_draw": final_state.is_draw,
        "agent_player": agent_player,
        "outcome": outcome,
    }
    state_sha = _sha256_json(state_payload)
    det_payload = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": f"{opening.opening_id}_{policy}",
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "final_score": final_score,
        "frames_or_moves": plies_from_opening,
    }
    det_hash = _sha256_json(det_payload)

    agent_id = "baseline_shallow_greedy" if policy == "baseline" else "tas_id_alphabeta"
    notes = (
        f"{opening.name} | init='{opening.history_str}' | agent=P{agent_player} "
        f"| policy={policy} | opp=upstream_d{OPPONENT_DEPTH} | outcome={outcome} "
        f"| plies_from_opening={plies_from_opening} | score={final_score} "
        f"| verified step-by-step against unmodified upstream history.py/board.py."
    )

    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": f"{opening.opening_id}_{policy}",
        "rng_seed": 0,
        "tick_rate_hz": 0,
        "actions": actions,
        "final_score": final_score,
        "frames_or_moves": plies_from_opening,
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "determinism_hash": det_hash,
        "agent_id": agent_id,
        "verified_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ"),
        "verified_double_run": False,
        "solved": solved,
        "is_cleared": solved,
        "notes": notes,
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "license": LICENSE,
            "opening_id": opening.opening_id,
            "opening_name": opening.name,
            "opening_history": opening.history_str,
            "starter": opening.starter,
            "agent_player": agent_player,
            "difficulty_tier": opening.difficulty_tier,
            "policy": policy,
            "opponent": f"upstream_minimax_d{OPPONENT_DEPTH}",
            "outcome": outcome,
            "winner": final_state.winner,
            "is_draw": final_state.is_draw,
            "solved": solved,
            "is_cleared": solved,
            "plies_from_opening": plies_from_opening,
            "total_plies": final_state.moves_played,
            "agent_moves": agent_moves,
            "final_history": history_str,
            "search_nodes": tas_agent.total_nodes if policy == "tas" else None,
            "tt_hits": tas_agent.tt_hits if policy == "tas" else None,
            "max_depth_reached": tas_agent.max_depth_reached if policy == "tas" else BASELINE_DEPTH,
            "avg_completed_depth": (
                round(sum(search_depths) / len(search_depths), 2)
                if policy == "tas" and search_depths
                else BASELINE_DEPTH
            ),
            "tas_node_budget": TAS_NODE_BUDGET if policy == "tas" else None,
            "elapsed_ms": elapsed_ms,
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Run ext_py_connect4 benchmark and double-run verification.")
    parser.add_argument(
        "--runs-dir",
        type=Path,
        default=ADAPTER_DIR.parent.parent.parent / "submissions" / "runs",
        help="Output directory for canonical replay JSON files.",
    )
    parser.add_argument(
        "--summary-path",
        type=Path,
        default=ADAPTER_DIR / "summary.json",
        help="Output path for benchmark summary JSON.",
    )
    args = parser.parse_args()
    args.runs_dir.mkdir(parents=True, exist_ok=True)
    args.summary_path.parent.mkdir(parents=True, exist_ok=True)

    results: list[dict[str, Any]] = []
    all_det_ok = True

    for opening in OPENINGS:
        for policy in ("baseline", "tas"):
            run1 = run_single_match(opening, policy)
            run2 = run_single_match(opening, policy)

            det_match = (
                run1["determinism_hash"] == run2["determinism_hash"]
                and run1["extra"]["actions_sha256"] == run2["extra"]["actions_sha256"]
                and run1["extra"]["state_sha256"] == run2["extra"]["state_sha256"]
            )
            if not det_match:
                all_det_ok = False
                raise RuntimeError(
                    f"Determinism mismatch on {opening.opening_id}_{policy}: "
                    f"{run1['determinism_hash']} != {run2['determinism_hash']}"
                )
            run1["verified_double_run"] = True

            filename = f"{GAME_ID}_{opening.opening_id}_{policy}.json"
            out_path = args.runs_dir / filename
            out_path.write_text(json.dumps(run1, indent=2) + "\n", encoding="utf-8")

            results.append({
                "filename": filename,
                "opening_id": opening.opening_id,
                "opening_name": opening.name,
                "policy": policy,
                "agent_player": run1["extra"]["agent_player"],
                "difficulty_tier": opening.difficulty_tier,
                "outcome": run1["extra"]["outcome"],
                "solved": run1["solved"],
                "plies_from_opening": run1["extra"]["plies_from_opening"],
                "total_plies": run1["extra"]["total_plies"],
                "final_score": run1["final_score"],
                "max_depth_reached": run1["extra"]["max_depth_reached"],
                "avg_completed_depth": run1["extra"]["avg_completed_depth"],
                "search_nodes": run1["extra"]["search_nodes"],
                "tt_hits": run1["extra"]["tt_hits"],
                "elapsed_ms_run1": run1["extra"]["elapsed_ms"],
                "elapsed_ms_run2": run2["extra"]["elapsed_ms"],
                "determinism_hash": run1["determinism_hash"],
                "actions_sha256": run1["extra"]["actions_sha256"],
                "state_sha256": run1["extra"]["state_sha256"],
                "verified_double_run": run1["verified_double_run"],
            })
            print(
                f"[{opening.opening_id} | {policy:8s}] outcome={run1['extra']['outcome']:4s} "
                f"plies={run1['extra']['plies_from_opening']:2d} score={run1['final_score']:4d} "
                f"d_avg={run1['extra']['avg_completed_depth']} det_ok={det_match} "
                f"t1={run1['extra']['elapsed_ms']:.1f}ms",
                flush=True,
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE,
        "opponent": f"upstream_minimax_d{OPPONENT_DEPTH}",
        "baseline_agent": f"baseline_shallow_greedy (upstream depth={BASELINE_DEPTH})",
        "tas_agent": f"tas_id_alphabeta (bitboard IDAB, max_depth={TAS_MAX_DEPTH}, node_budget={TAS_NODE_BUDGET})",
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "num_openings": len(OPENINGS),
        "total_runs": len(results),
        "all_double_run_verified": all_det_ok,
        "baseline_wins": sum(1 for r in results if r["policy"] == "baseline" and r["outcome"] == "win"),
        "baseline_draws": sum(1 for r in results if r["policy"] == "baseline" and r["outcome"] == "draw"),
        "baseline_losses": sum(1 for r in results if r["policy"] == "baseline" and r["outcome"] == "loss"),
        "tas_wins": sum(1 for r in results if r["policy"] == "tas" and r["outcome"] == "win"),
        "tas_draws": sum(1 for r in results if r["policy"] == "tas" and r["outcome"] == "draw"),
        "tas_losses": sum(1 for r in results if r["policy"] == "tas" and r["outcome"] == "loss"),
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ"),
        "runs": results,
    }
    args.summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(
        f"\nDONE: {len(results)}/{len(results)} verified | "
        f"baseline W-D-L={summary['baseline_wins']}-{summary['baseline_draws']}-{summary['baseline_losses']} | "
        f"tas W-D-L={summary['tas_wins']}-{summary['tas_draws']}-{summary['tas_losses']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
