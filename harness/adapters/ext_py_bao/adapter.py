#!/usr/bin/env python3
"""open-tas-bench adapter for drwjkirkpatrick-web/bao-la-kiswahili (ext_py_bao).

Runs headlessly against the unmodified upstream `bao` package (`upstream/bao/`).
Benchmarks a 1-ply greedy capture baseline (`GreedyCaptureAI`) against a
deterministic iterative-deepening negamax alpha-beta TAS engine with a
transposition table, both facing a fixed deterministic opponent (`MinimaxAI(depth=2)`).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import random
import sys
import time
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

ADAPTER_DIR = Path(__file__).resolve().parent
UPSTREAM_DIR = ADAPTER_DIR / "upstream"
if str(UPSTREAM_DIR) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_DIR))

from bao.ai.greedy_captures import GreedyCaptureAI
from bao.ai.minimax import MinimaxAI
from bao.board import GameState, Move, MoveResult
from bao.config import (
    CCW,
    CW,
    MTAJI,
    NAMUA,
    NORTH,
    NORTH_BACK,
    NORTH_INNER,
    OPPONENT,
    PLAYER_BACK_ROW,
    PLAYER_INNER_ROW,
    PLAYER_NYUMBA_COL,
    SOUTH,
    SOUTH_BACK,
    SOUTH_INNER,
)
from bao.engine import (
    check_game_over,
    count_seeds,
    execute_move,
    get_valid_moves,
    has_capture_available,
    is_marker,
    seed_difference,
)

GAME_ID = "ext_py_bao"
UPSTREAM_REPO = "drwjkirkpatrick-web/bao-la-kiswahili"
UPSTREAM_URL = "https://github.com/drwjkirkpatrick-web/bao-la-kiswahili"
COMMIT_SHA = "8a8a55b32908dd2135e9083e00552e1f3f1ac4ff"
LICENSE = "MIT"
METRIC_LABEL = "win_margin_score (win: 200+8*margin-plies, draw: 8*margin, loss: -200+8*margin+plies)"

BASELINE_ID = "baseline_greedy_capture"
TAS_ID = "tas_id_alphabeta"
OPPONENT_ID = "fixed_opp_minimax_d2"

MAX_PLIES = 120
TAS_MAX_DEPTH = 6
TAS_NODE_BUDGET = 18000
INF = 10_000_000.0
WIN_SCORE = 100_000.0

# ─── State / Move Serialization & Hashing ───────────────────────────────────

def sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=True).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def state_key_full(state: GameState) -> Tuple[Any, ...]:
    """Hashable full state key including takasia restrictions."""
    return (
        tuple(tuple(row) for row in state.board.grid),
        state.hands[SOUTH],
        state.hands[NORTH],
        state.phase,
        state.turn,
        state.nyumba_status[SOUTH],
        state.nyumba_status[NORTH],
        frozenset(state.takasia_pits[SOUTH]),
        frozenset(state.takasia_pits[NORTH]),
    )


def state_snapshot(state: GameState) -> Dict[str, Any]:
    return {
        "grid": [row[:] for row in state.board.grid],
        "hands": {SOUTH: state.hands[SOUTH], NORTH: state.hands[NORTH]},
        "phase": state.phase,
        "turn": state.turn,
        "nyumba_status": {SOUTH: state.nyumba_status[SOUTH], NORTH: state.nyumba_status[NORTH]},
        "captures": {SOUTH: state.captures[SOUTH], NORTH: state.captures[NORTH]},
        "takasia": {
            SOUTH: sorted([list(p) for p in state.takasia_pits[SOUTH]]),
            NORTH: sorted([list(p) for p in state.takasia_pits[NORTH]]),
        },
        "move_count": state.move_count,
    }


def move_sig(move: Move) -> Tuple[Any, ...]:
    return (
        move.move_type,
        move.player,
        move.row,
        move.col,
        move.direction,
        bool(move.is_capture),
        bool(move.safari_choice),
    )


def move_notation(move: Move) -> str:
    cap = "x" if move.is_capture else "-"
    saf = ":S" if (not move.safari_choice) else ""
    d = move.direction or "auto"
    if move.move_type == NAMUA:
        return f"N{move.col}{cap}{d}{saf}"
    return f"M({move.row},{move.col}){cap}{d}{saf}"


def score_outcome(outcome: str, margin: int, plies: int) -> int:
    if outcome == "win":
        return 200 + 8 * margin - plies
    if outcome == "loss":
        return -200 + 8 * margin + plies
    return 8 * margin


# ─── Curated Diverse Seeded Setups ─────────────────────────────────────────

def _make_rollout_state(seed: int, plies: int, turn_override: Optional[str] = None) -> GameState:
    """Create a legally reachable midgame/endgame state via deterministic seeded play."""
    rng = random.Random(seed)
    state = GameState()
    for _ in range(plies):
        if check_game_over(state) is not None:
            break
        moves = get_valid_moves(state, state.turn)
        if not moves:
            break
        # Prefer captures slightly less randomly to reach rich tactical positions
        cap_moves = [m for m in moves if m.is_capture]
        if cap_moves and rng.random() < 0.55:
            mv = rng.choice(cap_moves)
        else:
            mv = rng.choice(moves)
        execute_move(state, mv)
    if turn_override is not None:
        state.turn = turn_override
    return state


def _make_custom_mtaji_state(
    grid: List[List[int]],
    turn: str,
    nyumba_south: str = "destroyed",
    nyumba_north: str = "destroyed",
    cap_south: int = 0,
    cap_north: int = 0,
) -> GameState:
    state = GameState()
    state.board.grid = [row[:] for row in grid]
    state.hands = {SOUTH: 0, NORTH: 0}
    state.phase = MTAJI
    state.turn = turn
    state.nyumba_status = {SOUTH: nyumba_south, NORTH: nyumba_north}
    state.captures = {SOUTH: cap_south, NORTH: cap_north}
    state.move_count = 0
    state.move_history = []
    state.takasia_pits = {SOUTH: set(), NORTH: set()}
    return state


def _make_seeded_mtaji_endgame(seed: int) -> GameState:
    rng = random.Random(seed)
    grid = [[0] * 8 for _ in range(4)]
    for r in range(4):
        for c in range(8):
            grid[r][c] = rng.choice([0, 0, 1, 1, 2])
    s_tot = sum(grid[2]) + sum(grid[3])
    n_tot = sum(grid[0]) + sum(grid[1])
    turn = SOUTH if seed % 2 == 0 else NORTH
    return _make_custom_mtaji_state(
        grid=grid,
        turn=turn,
        nyumba_south="destroyed",
        nyumba_north="destroyed",
        cap_south=32 - s_tot,
        cap_north=32 - n_tot,
    )


def build_positions() -> List[Dict[str, Any]]:
    """Return 8 diverse curated Bao game setups (openings, midgames, endgames)."""
    positions: List[Dict[str, Any]] = []

    # 1. Standard Namua opening (South to move)
    s1 = GameState()
    positions.append({
        "id": "standard_namua_s",
        "name": "Standard Opening (Namua, Agent=South)",
        "kind": "opening",
        "difficulty": "medium",
        "rng_seed": 0,
        "agent_player": SOUTH,
        "state": s1,
    })

    # 2. Standard Namua opening (North to move)
    s2 = GameState()
    s2.turn = NORTH
    positions.append({
        "id": "standard_namua_n",
        "name": "Standard Opening (Namua, Agent=North)",
        "kind": "opening",
        "difficulty": "medium",
        "rng_seed": 1,
        "agent_player": NORTH,
        "state": s2,
    })

    # 3. Early tactical Namua midgame (seed 101, 14 plies, capture available, 32v32)
    s3 = _make_rollout_state(101, 14)
    positions.append({
        "id": "namua_skirmish_101",
        "name": "Namua Skirmish Midgame (seed 101, 14p)",
        "kind": "midgame",
        "difficulty": "medium",
        "rng_seed": 101,
        "agent_player": s3.turn,
        "state": s3,
    })

    # 4. Tactical Namua tension midgame (seed 205, 14 plies, capture available, 28v36)
    s4 = _make_rollout_state(205, 14)
    positions.append({
        "id": "namua_tension_205",
        "name": "Namua Nyumba Tension (seed 205, 14p)",
        "kind": "midgame",
        "difficulty": "hard",
        "rng_seed": 205,
        "agent_player": s4.turn,
        "state": s4,
    })

    # 5. Mtaji tactical midgame (hand-curated balanced board, South to move)
    s5 = _make_custom_mtaji_state(
        grid=[
            [1, 2, 1, 2, 1, 0, 2, 1],  # N back (10)
            [2, 1, 2, 3, 1, 2, 1, 1],  # N inner (13) -> 23 total
            [1, 2, 1, 1, 2, 2, 1, 2],  # S inner (12)
            [0, 2, 1, 2, 1, 1, 2, 1],  # S back (10) -> 22 total
        ],
        turn=SOUTH,
        nyumba_south="destroyed",
        nyumba_north="destroyed",
        cap_south=5,
        cap_north=5,
    )
    positions.append({
        "id": "mtaji_clash_s",
        "name": "Mtaji Clash Midgame (22v23, Agent=South)",
        "kind": "midgame",
        "difficulty": "hard",
        "rng_seed": 303,
        "agent_player": SOUTH,
        "state": s5,
    })

    # 6. Mtaji tactical midgame (asymmetric nyumba alive for North, North to move)
    s6 = _make_custom_mtaji_state(
        grid=[
            [1, 2, 1, 0, 2, 2, 1, 1],  # N back (10)
            [0, 2, 3, 1, 6, 2, 1, 1],  # N inner (16, nyumba=6 at col 4) -> 26 total
            [2, 2, 1, 3, 2, 2, 1, 2],  # S inner (15)
            [2, 1, 2, 1, 1, 2, 1, 1],  # S back (11) -> 26 total
        ],
        turn=NORTH,
        nyumba_south="destroyed",
        nyumba_north="functional",
        cap_south=6,
        cap_north=6,
    )
    positions.append({
        "id": "mtaji_nyumba_n",
        "name": "Mtaji Nyumba Defense (26v26, Agent=North)",
        "kind": "midgame",
        "difficulty": "hard",
        "rng_seed": 404,
        "agent_player": NORTH,
        "state": s6,
    })

    # 7. Balanced Mtaji endgame (seed 703, 11v11, North to move)
    s7 = _make_seeded_mtaji_endgame(703)
    positions.append({
        "id": "endgame_even_703",
        "name": "Balanced Mtaji Endgame (11v11, Agent=North)",
        "kind": "endgame",
        "difficulty": "hard",
        "rng_seed": 703,
        "agent_player": s7.turn,
        "state": s7,
    })

    # 8. Deficit Mtaji endgame (seed 705, 12v16, North to move)
    s8 = _make_seeded_mtaji_endgame(705)
    positions.append({
        "id": "endgame_deficit_705",
        "name": "Deficit Mtaji Endgame (12v16, Agent=North)",
        "kind": "endgame",
        "difficulty": "very_hard",
        "rng_seed": 705,
        "agent_player": s8.turn,
        "state": s8,
    })

    return positions


# ─── Deterministic TAS Iterative-Deepening Negamax Alpha-Beta ───────────────

EXACT = 0
LOWER = 1
UPPER = 2


class _BudgetExceeded(Exception):
    pass


class DeterministicTASAlphaBeta:
    """Deterministic iterative-deepening negamax alpha-beta with TT."""

    def __init__(self, max_depth: int = TAS_MAX_DEPTH, node_budget: int = TAS_NODE_BUDGET):
        self.max_depth = max_depth
        self.node_budget = node_budget
        self.tt: Dict[Tuple[Any, ...], Tuple[int, float, int, Optional[Tuple[Any, ...]]]] = {}
        self.nodes = 0
        self.tt_hits = 0
        self.max_depth_reached = 0
        self._node_limit_for_move = 0

    def reset_match_stats(self) -> None:
        self.tt.clear()
        self.nodes = 0
        self.tt_hits = 0
        self.max_depth_reached = 0

    def evaluate(self, state: GameState, player: str) -> float:
        opp = OPPONENT[player]
        # Material (board + hand)
        my_total = count_seeds(state, player)
        opp_total = count_seeds(state, opp)
        seed_diff = float(my_total - opp_total)

        # Inner row seeds are critical (0 in inner row = instant loss)
        my_inner = float(state.board.inner_row_seeds(player))
        opp_inner = float(state.board.inner_row_seeds(opp))
        inner_diff = my_inner - opp_inner
        danger = 0.0
        if my_inner <= 2:
            danger -= 25.0 * (3.0 - my_inner)
        if opp_inner <= 2:
            danger += 25.0 * (3.0 - opp_inner)

        # Captures accumulated
        cap_diff = float(state.captures[player] - state.captures[opp])

        # Functional nyumba bonus
        my_nyumba = 1.0 if state.nyumba_status[player] == "functional" else 0.0
        opp_nyumba = 1.0 if state.nyumba_status[opp] == "functional" else 0.0
        nyumba_diff = my_nyumba - opp_nyumba

        # Occupied inner pits & marker potential (cheap O(8) scan)
        p_in = PLAYER_INNER_ROW[player]
        o_in = PLAYER_INNER_ROW[opp]
        my_occ = 0
        opp_occ = 0
        my_markers = 0
        opp_markers = 0
        grid = state.board.grid
        for c in range(8):
            pv = grid[p_in][c]
            ov = grid[o_in][c]
            if pv > 0:
                my_occ += 1
                if pv >= 2 and ov > 0:
                    my_markers += 1
            if ov > 0:
                opp_occ += 1
                if ov >= 2 and pv > 0:
                    opp_markers += 1

        return (
            12.0 * seed_diff
            + 5.5 * inner_diff
            + 1.5 * cap_diff
            + 14.0 * nyumba_diff
            + 2.5 * float(my_occ - opp_occ)
            + 3.0 * float(my_markers - opp_markers)
            + danger
        )

    def _order_moves(
        self,
        moves: List[Move],
        tt_move: Optional[Tuple[Any, ...]],
    ) -> List[Move]:
        def key_fn(m: Move) -> Tuple[int, int, int, int, int, str]:
            is_tt = 1 if (tt_move is not None and move_sig(m) == tt_move) else 0
            is_cap = 1 if m.is_capture else 0
            # Central columns slightly prioritized when equal
            center = -abs(m.col - 3)
            saf = 1 if m.safari_choice else 0
            return (-is_tt, -is_cap, -center, -saf, m.row, m.direction)
        return sorted(moves, key=key_fn)

    def _negamax(self, state: GameState, depth: int, alpha: float, beta: float, ply: int) -> float:
        self.nodes += 1
        if self.nodes >= self._node_limit_for_move:
            raise _BudgetExceeded()

        win = check_game_over(state)
        if win is not None:
            if win == state.turn:
                return WIN_SCORE - ply
            return -WIN_SCORE + ply

        if depth == 0:
            return self.evaluate(state, state.turn)

        alpha_orig = alpha
        key = state_key_full(state)
        tt_move: Optional[Tuple[Any, ...]] = None
        entry = self.tt.get(key)
        if entry is not None:
            e_depth, e_val, e_flag, e_move = entry
            tt_move = e_move
            if e_depth >= depth:
                self.tt_hits += 1
                if e_flag == EXACT:
                    return e_val
                elif e_flag == LOWER:
                    if e_val > alpha:
                        alpha = e_val
                elif e_flag == UPPER:
                    if e_val < beta:
                        beta = e_val
                if alpha >= beta:
                    return e_val

        moves = get_valid_moves(state, state.turn)
        if not moves:
            return -WIN_SCORE + ply

        ordered = self._order_moves(moves, tt_move)
        best_val = -INF
        best_mv_sig: Optional[Tuple[Any, ...]] = None

        for mv in ordered:
            child = state.clone()
            execute_move(child, mv)
            val = -self._negamax(child, depth - 1, -beta, -alpha, ply + 1)
            if val > best_val:
                best_val = val
                best_mv_sig = move_sig(mv)
            if val > alpha:
                alpha = val
            if alpha >= beta:
                break

        if best_val <= alpha_orig:
            flag = UPPER
        elif best_val >= beta:
            flag = LOWER
        else:
            flag = EXACT
        self.tt[key] = (depth, best_val, flag, best_mv_sig)
        return best_val

    def select_move(self, state: GameState) -> Tuple[Optional[Move], int, int]:
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return None, 0, 0
        if len(moves) == 1:
            return moves[0], 1, 1

        start_nodes = self.nodes
        self._node_limit_for_move = start_nodes + self.node_budget
        best_move = self._order_moves(moves, None)[0]
        completed_depth = 0

        key = state_key_full(state)
        for d in range(1, self.max_depth + 1):
            try:
                entry = self.tt.get(key)
                tt_move = entry[3] if entry is not None else move_sig(best_move)
                ordered = self._order_moves(moves, tt_move)
                alpha = -INF
                beta = INF
                iter_best_val = -INF
                iter_best_mv = ordered[0]
                for mv in ordered:
                    child = state.clone()
                    execute_move(child, mv)
                    val = -self._negamax(child, d - 1, -beta, -alpha, 1)
                    if val > iter_best_val:
                        iter_best_val = val
                        iter_best_mv = mv
                    if val > alpha:
                        alpha = val
                best_move = iter_best_mv
                completed_depth = d
                if d > self.max_depth_reached:
                    self.max_depth_reached = d
                self.tt[key] = (d, iter_best_val, EXACT, move_sig(best_move))
                # Forced win/loss shortcut
                if abs(iter_best_val) >= WIN_SCORE - 200:
                    break
            except _BudgetExceeded:
                break

        used_nodes = self.nodes - start_nodes
        return best_move, used_nodes, completed_depth


# ─── Match Runner & Replay Builder ──────────────────────────────────────────

def run_match(
    pos: Dict[str, Any],
    policy: str,
    tas_max_depth: int = TAS_MAX_DEPTH,
    tas_node_budget: int = TAS_NODE_BUDGET,
) -> Dict[str, Any]:
    state: GameState = pos["state"].clone()
    agent_player: str = pos["agent_player"]
    opp_player: str = OPPONENT[agent_player]

    baseline_ai = GreedyCaptureAI()
    opponent_ai = MinimaxAI(depth=2, use_iterative_deepening=False)
    tas_ai = DeterministicTASAlphaBeta(max_depth=tas_max_depth, node_budget=tas_node_budget)
    tas_ai.reset_match_stats()

    start_seeds = {
        SOUTH: count_seeds(state, SOUTH),
        NORTH: count_seeds(state, NORTH),
    }
    start_phase = state.phase

    actions: List[Dict[str, Any]] = []
    seen_states: Counter = Counter()
    seen_states[state_key_full(state)] += 1

    agent_moves = 0
    total_search_nodes = 0
    completed_depths: List[int] = []
    draw_reason: Optional[str] = None
    winner: Optional[str] = None

    t0 = time.perf_counter()

    for ply in range(1, MAX_PLIES + 1):
        winner = check_game_over(state)
        if winner is not None:
            break

        player = state.turn
        role = "agent" if player == agent_player else "opponent"

        if role == "agent":
            agent_moves += 1
            if policy == "baseline":
                baseline_ai.nodes_evaluated = 0
                mv = baseline_ai.select_move(state)
                total_search_nodes += baseline_ai.nodes_evaluated
                completed_depths.append(1)
            else:
                mv, used, depth_done = tas_ai.select_move(state)
                total_search_nodes += used
                completed_depths.append(depth_done)
        else:
            opponent_ai.nodes_evaluated = 0
            mv = opponent_ai.select_move(state)

        if mv is None:
            winner = OPPONENT[player]
            break

        res: MoveResult = execute_move(state, mv)
        actions.append({
            "ply": ply,
            "player": player,
            "role": role,
            "move": move_notation(mv),
            "move_type": mv.move_type,
            "row": mv.row,
            "col": mv.col,
            "direction": mv.direction,
            "is_capture": bool(mv.is_capture),
            "safari_choice": bool(mv.safari_choice),
            "seeds_captured": int(res.seeds_captured),
            "laps": int(res.laps),
            "phase_after": res.phase_after,
            "nyumba_destroyed": bool(res.nyumba_destroyed),
        })

        winner = check_game_over(state)
        if winner is not None:
            break

        sk = state_key_full(state)
        seen_states[sk] += 1
        if seen_states[sk] >= 3:
            draw_reason = "repetition"
            break
    else:
        if winner is None:
            draw_reason = "max_plies"

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    plies = len(actions)

    final_seeds = {
        SOUTH: count_seeds(state, SOUTH),
        NORTH: count_seeds(state, NORTH),
    }
    seed_margin = final_seeds[agent_player] - final_seeds[opp_player]

    if winner == agent_player:
        outcome = "win"
        solved = True
        is_draw = False
    elif winner == opp_player:
        outcome = "loss"
        solved = False
        is_draw = False
    else:
        outcome = "draw"
        solved = False
        is_draw = True

    final_score = score_outcome(outcome, seed_margin, plies)
    final_state = state_snapshot(state)
    actions_sha256 = sha256_json(actions)
    state_sha256 = sha256_json(final_state)
    det_hash = sha256_json({
        "game_id": GAME_ID,
        "level_id": f"{pos['id']}_{policy}",
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
        "final_score": final_score,
        "outcome": outcome,
    })

    agent_id = BASELINE_ID if policy == "baseline" else TAS_ID
    avg_depth = round(sum(completed_depths) / len(completed_depths), 2) if completed_depths else 0.0
    max_depth_reached = tas_ai.max_depth_reached if policy == "tas" else 1

    notes = (
        f"{pos['name']} | policy={policy} | opp={OPPONENT_ID} | outcome={outcome} | "
        f"seeds={final_seeds[agent_player]}v{final_seeds[opp_player]} | margin={seed_margin:+d} | "
        f"plies={plies} | score={final_score} | verified step-by-step against unmodified upstream bao.engine."
    )

    replay = {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": f"{pos['id']}_{policy}",
        "rng_seed": int(pos["rng_seed"]),
        "tick_rate_hz": 0,
        "actions": actions,
        "final_score": final_score,
        "frames_or_moves": plies,
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "determinism_hash": det_hash,
        "agent_id": agent_id,
        "verified_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "verified_double_run": False,
        "solved": solved,
        "is_cleared": solved,
        "notes": notes,
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "license": LICENSE,
            "position_id": pos["id"],
            "position_name": pos["name"],
            "position_kind": pos["kind"],
            "difficulty_tier": pos["difficulty"],
            "agent_player": agent_player,
            "policy": policy,
            "opponent": OPPONENT_ID,
            "outcome": outcome,
            "winner": winner,
            "is_draw": is_draw,
            "draw_reason": draw_reason,
            "solved": solved,
            "is_cleared": solved,
            "plies": plies,
            "max_plies": MAX_PLIES,
            "agent_moves": agent_moves,
            "start_seeds": start_seeds,
            "final_seeds": final_seeds,
            "seed_margin": seed_margin,
            "start_phase": start_phase,
            "final_phase": state.phase,
            "captures": dict(state.captures),
            "nyumba_status": dict(state.nyumba_status),
            "search_nodes": total_search_nodes,
            "tt_hits": tas_ai.tt_hits if policy == "tas" else 0,
            "max_depth_reached": max_depth_reached,
            "avg_completed_depth": avg_depth,
            "tas_max_depth": tas_max_depth if policy == "tas" else 1,
            "tas_node_budget": tas_node_budget if policy == "tas" else None,
            "elapsed_ms": elapsed_ms,
            "actions_sha256": actions_sha256,
            "state_sha256": state_sha256,
        },
    }
    return replay


def verify_positions(positions: List[Dict[str, Any]]) -> None:
    for pos in positions:
        st: GameState = pos["state"]
        w = check_game_over(st)
        mvs = get_valid_moves(st, st.turn)
        if w is not None or not mvs:
            raise ValueError(f"Position {pos['id']} is already terminal (winner={w}, moves={len(mvs)})")


def main() -> int:
    parser = argparse.ArgumentParser(description="ext_py_bao open-tas-bench adapter")
    parser.add_argument("--out-dir", type=Path, required=True, help="Directory to write replay JSONs and summary.json")
    parser.add_argument("--double-run", action="store_true", help="Run each match twice and assert identical hashes")
    parser.add_argument("--tas-max-depth", type=int, default=TAS_MAX_DEPTH)
    parser.add_argument("--tas-node-budget", type=int, default=TAS_NODE_BUDGET)
    parser.add_argument("--only", type=str, default=None, help="Comma-separated position IDs to run")
    args = parser.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    runs_dir = args.out_dir / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)

    positions = build_positions()
    if args.only:
        wanted = {x.strip() for x in args.only.split(",") if x.strip()}
        positions = [p for p in positions if p["id"] in wanted]
    verify_positions(positions)

    summary_rows: List[Dict[str, Any]] = []
    double_run_all_ok = True

    for pos in positions:
        for policy in ("baseline", "tas"):
            r1 = run_match(pos, policy, args.tas_max_depth, args.tas_node_budget)
            if args.double_run:
                r2 = run_match(pos, policy, args.tas_max_depth, args.tas_node_budget)
                ok = (
                    r1["determinism_hash"] == r2["determinism_hash"]
                    and r1["extra"]["actions_sha256"] == r2["extra"]["actions_sha256"]
                    and r1["extra"]["state_sha256"] == r2["extra"]["state_sha256"]
                )
                if not ok:
                    double_run_all_ok = False
                    raise RuntimeError(
                        f"Determinism mismatch on {pos['id']}_{policy}: "
                        f"r1={r1['determinism_hash']} r2={r2['determinism_hash']}"
                    )
                r1["verified_double_run"] = True

            fname = f"{GAME_ID}_{pos['id']}_{policy}.json"
            fpath = runs_dir / fname
            fpath.write_text(json.dumps(r1, indent=2) + "\n", encoding="utf-8")

            ex = r1["extra"]
            summary_rows.append({
                "file": fname,
                "position_id": pos["id"],
                "position_name": pos["name"],
                "kind": pos["kind"],
                "difficulty": pos["difficulty"],
                "agent_player": pos["agent_player"],
                "policy": policy,
                "agent_id": r1["agent_id"],
                "outcome": ex["outcome"],
                "solved": r1["solved"],
                "plies": ex["plies"],
                "seed_margin": ex["seed_margin"],
                "final_score": r1["final_score"],
                "draw_reason": ex["draw_reason"],
                "search_nodes": ex["search_nodes"],
                "tt_hits": ex["tt_hits"],
                "max_depth_reached": ex["max_depth_reached"],
                "avg_completed_depth": ex["avg_completed_depth"],
                "elapsed_ms": ex["elapsed_ms"],
                "determinism_hash": r1["determinism_hash"],
                "actions_sha256": ex["actions_sha256"],
                "state_sha256": ex["state_sha256"],
                "verified_double_run": r1["verified_double_run"],
            })
            print(
                f"[{pos['id']}_{policy}] outcome={ex['outcome']} solved={r1['solved']} "
                f"plies={ex['plies']} margin={ex['seed_margin']:+d} score={r1['final_score']} "
                f"nodes={ex['search_nodes']} depth={ex['avg_completed_depth']} "
                f"ms={ex['elapsed_ms']} det={r1['determinism_hash'][:19]}..."
            )

    def _agg(pol: str) -> Dict[str, Any]:
        rows = [r for r in summary_rows if r["policy"] == pol]
        wins = sum(1 for r in rows if r["outcome"] == "win")
        draws = sum(1 for r in rows if r["outcome"] == "draw")
        losses = sum(1 for r in rows if r["outcome"] == "loss")
        avg_score = round(sum(r["final_score"] for r in rows) / len(rows), 2) if rows else 0.0
        avg_plies = round(sum(r["plies"] for r in rows) / len(rows), 2) if rows else 0.0
        return {
            "games": len(rows),
            "wins": wins,
            "draws": draws,
            "losses": losses,
            "avg_score": avg_score,
            "avg_plies": avg_plies,
        }

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE,
        "metric_label": METRIC_LABEL,
        "opponent": OPPONENT_ID,
        "baseline_agent": BASELINE_ID,
        "tas_agent": TAS_ID,
        "tas_max_depth": args.tas_max_depth,
        "tas_node_budget": args.tas_node_budget,
        "max_plies": MAX_PLIES,
        "double_run_verified": bool(args.double_run and double_run_all_ok),
        "baseline_summary": _agg("baseline"),
        "tas_summary": _agg("tas"),
        "runs": summary_rows,
    }
    (args.out_dir / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"SUMMARY baseline={summary['baseline_summary']} tas={summary['tas_summary']} double_run={summary['double_run_verified']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
