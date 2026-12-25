#!/usr/bin/env python3
"""open-tas-bench adapter for Scriptim/Abalone-BoAI (ext_py_abalone).

Wraps the unmodified upstream Abalone-BoAI engine (`upstream/abalone/`) for
canonical position construction and step-by-step replay verification, while
providing a deterministic fast flat-array Abalone search engine (zero RNG,
zero wall-clock calls in search decisions) to benchmark:
  - baseline_greedy_d1: shallow depth-1 greedy evaluation
  - tas_id_alphabeta:   deterministic iterative-deepening negamax alpha-beta
                        with Zobrist transposition table & sumito-first ordering
against a fixed deterministic opponent (`fixed_opp_d2`).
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

from abalone.enums import Direction, InitialPosition, Marble, Player, Space  # noqa: E402
from abalone.game import Game  # noqa: E402

GAME_ID = "ext_py_abalone"
UPSTREAM_REPO = "Scriptim/Abalone-BoAI"
UPSTREAM_URL = "https://github.com/Scriptim/Abalone-BoAI"
UPSTREAM_COMMIT = "08aff8dc280cce804a5c922dead8cc68cddf517d"
UPSTREAM_LICENSE = "MIT"
METRIC_LABEL = "win_margin_score (win: 200+10*margin-plies, draw: 10*margin, loss: -200+10*margin+plies)"

# Board indexing: 61 hex cells (A1..I9)
ROWS = "ABCDEFGHI"
COLS = "123456789"
DIR_ENUMS = [
    Direction.NORTH_EAST,
    Direction.EAST,
    Direction.SOUTH_EAST,
    Direction.SOUTH_WEST,
    Direction.WEST,
    Direction.NORTH_WEST,
]
DIR_SHORT = ["NE", "E", "SE", "SW", "W", "NW"]
DIR_DELTAS = [
    (1, 1),   # NE
    (0, 1),   # E
    (-1, 0),  # SE
    (-1, -1), # SW
    (0, -1),  # W
    (1, 0),   # NW
]
# Opposite directions: NE<->SW (0<->3), E<->W (1<->4), SE<->NW (2<->5)
DIR_OPP = [3, 4, 5, 0, 1, 2]
# Line-generation canonical directions matching upstream generate_own_marble_lines
LINE_DIRS = [5, 0, 1]  # NW, NE, E
# Broadside directions (exclude parallel d and opposite d)
BROADSIDE_DIRS = [[k for k in range(6) if k != d and k != DIR_OPP[d]] for d in range(6)]

CELL_NAMES: List[str] = []
CELL_SPACES: List[Space] = []
NAME_TO_IDX: Dict[str, int] = {}
CELL_COORDS: List[Tuple[int, int]] = []
DIST_CENTER: List[int] = []
IS_RIM: List[bool] = []

for _xi, _r in enumerate(ROWS):
    for _yi, _c in enumerate(COLS):
        if -4 <= _xi - _yi <= 4:
            _name = f"{_r}{_c}"
            _idx = len(CELL_NAMES)
            CELL_NAMES.append(_name)
            CELL_SPACES.append(Space[_name])
            NAME_TO_IDX[_name] = _idx
            CELL_COORDS.append((_xi, _yi))
            _dx, _dy = _xi - 4, _yi - 4
            _dist = max(abs(_dx), abs(_dy), abs(_dx - _dy))
            DIST_CENTER.append(_dist)
            IS_RIM.append(_dist == 4)

NUM_CELLS = len(CELL_NAMES)
assert NUM_CELLS == 61

NEIGHBOR: List[List[int]] = [[-1] * 6 for _ in range(NUM_CELLS)]
for _i, (_xi, _yi) in enumerate(CELL_COORDS):
    for _d, (_dx, _dy) in enumerate(DIR_DELTAS):
        _nx, _ny = _xi + _dx, _yi + _dy
        if 0 <= _nx < 9 and 0 <= _ny < 9 and -4 <= _nx - _ny <= 4:
            NEIGHBOR[_i][_d] = NAME_TO_IDX[f"{ROWS[_nx]}{COLS[_ny]}"]

# Center-proximity score table (higher = better position near center E5)
CENTER_BONUS = [40, 26, 14, 4, -18]
RIM_PENALTY = 12


def _splitmix64(x: int) -> int:
    x = (x + 0x9E3779B97F4A7C15) & 0xFFFFFFFFFFFFFFFF
    x = ((x ^ (x >> 30)) * 0xBF58476D1CE4E5B9) & 0xFFFFFFFFFFFFFFFF
    x = ((x ^ (x >> 27)) * 0x94D049BB133111EB) & 0xFFFFFFFFFFFFFFFF
    return x ^ (x >> 31)


ZOBRIST: List[List[int]] = [[0, 0, 0] for _ in range(NUM_CELLS)]
_seed = 0xAB410E2026122501
for _i in range(NUM_CELLS):
    for _s in (1, 2):  # 1 = BLACK, 2 = WHITE
        _seed = _splitmix64(_seed)
        ZOBRIST[_i][_s] = _seed
ZOBRIST_TURN = _splitmix64(_seed + 1)

# Internal player encoding: 1 = BLACK (upstream Player.BLACK = 1), 2 = WHITE (upstream Player.WHITE = -1)
BLACK = 1
WHITE = 2
EMPTY = 0
OPP_SIDE = [0, 2, 1]
WIN_MARBLE_THRESHOLD = 8  # Standard Abalone rule: losing 6 of 14 marbles (<= 8 remaining) loses


def sha256_hex(obj: Any) -> str:
    raw = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(raw).hexdigest()


def board_from_upstream(game: Game) -> List[int]:
    board = [EMPTY] * NUM_CELLS
    for i, sp in enumerate(CELL_SPACES):
        m = game.get_marble(sp)
        if m is Marble.BLACK:
            board[i] = BLACK
        elif m is Marble.WHITE:
            board[i] = WHITE
    return board


def board_hash(board: List[int], side: int) -> int:
    h = 0 if side == BLACK else ZOBRIST_TURN
    for i, v in enumerate(board):
        if v:
            h ^= ZOBRIST[i][v]
    return h


def board_state_signature(board: List[int], side: int) -> str:
    chars = [".", "B", "W"]
    return f"{chars[side]}:" + "".join(chars[v] for v in board)


def count_marbles(board: List[int]) -> Tuple[int, int]:
    b = 0
    w = 0
    for v in board:
        if v == BLACK:
            b += 1
        elif v == WHITE:
            w += 1
    return b, w


# Move tuple format:
#   Inline:    (0, caboose_idx, d_idx, own_len, opp_len, ejected_flag)
#   Broadside: (1, start_idx, end_idx, line_d, move_d, m_len)
# All tuples are pure ints for speed and deterministic sorting.
Move = Tuple[int, int, int, int, int, int]


def generate_moves(board: List[int], side: int) -> List[Tuple[int, Move]]:
    """Generate all legal moves with deterministic ordering priority scores."""
    opp = OPP_SIDE[side]
    moves: List[Tuple[int, Move]] = []
    nb = NEIGHBOR
    dc = DIST_CENTER

    for i in range(NUM_CELLS):
        if board[i] != side:
            continue
        nb_i = nb[i]

        # 1) Inline moves from caboose i
        for d in range(6):
            c1 = nb_i[d]
            if c1 == -1:
                continue
            v1 = board[c1]
            if v1 == EMPTY:
                prio = 20 + (dc[i] - dc[c1]) * 4
                moves.append((prio, (0, i, d, 1, 0, 0)))
            elif v1 == side:
                c2 = nb[c1][d]
                if c2 == -1:
                    continue
                v2 = board[c2]
                if v2 == EMPTY:
                    prio = 32 + (dc[i] - dc[c2]) * 4
                    moves.append((prio, (0, i, d, 2, 0, 0)))
                elif v2 == opp:
                    c3 = nb[c2][d]
                    if c3 == -1:
                        moves.append((1000, (0, i, d, 2, 1, 1)))
                    elif board[c3] == EMPTY:
                        prio = 180 + dc[c3] * 10
                        moves.append((prio, (0, i, d, 2, 1, 0)))
                else:  # v2 == side
                    c3 = nb[c2][d]
                    if c3 == -1:
                        continue
                    v3 = board[c3]
                    if v3 == EMPTY:
                        prio = 42 + (dc[i] - dc[c3]) * 4
                        moves.append((prio, (0, i, d, 3, 0, 0)))
                    elif v3 == opp:
                        c4 = nb[c3][d]
                        if c4 == -1:
                            moves.append((1050, (0, i, d, 3, 1, 1)))
                        else:
                            v4 = board[c4]
                            if v4 == EMPTY:
                                prio = 220 + dc[c4] * 10
                                moves.append((prio, (0, i, d, 3, 1, 0)))
                            elif v4 == opp:
                                c5 = nb[c4][d]
                                if c5 == -1:
                                    moves.append((1040, (0, i, d, 3, 2, 1)))
                                elif board[c5] == EMPTY:
                                    prio = 240 + dc[c5] * 10
                                    moves.append((prio, (0, i, d, 3, 2, 0)))

        # 2) Broadside moves starting at i along canonical line directions (NW, NE, E)
        for ld in LINE_DIRS:
            n1 = nb_i[ld]
            if n1 == -1 or board[n1] != side:
                continue
            nb_n1 = nb[n1]
            bdirs = BROADSIDE_DIRS[ld]
            for md in bdirs:
                t0 = nb_i[md]
                if t0 != -1 and board[t0] == EMPTY:
                    t1 = nb_n1[md]
                    if t1 != -1 and board[t1] == EMPTY:
                        delta = (dc[i] - dc[t0]) + (dc[n1] - dc[t1])
                        moves.append((28 + delta * 3, (1, i, n1, ld, md, 2)))
            n2 = nb_n1[ld]
            if n2 != -1 and board[n2] == side:
                nb_n2 = nb[n2]
                for md in bdirs:
                    t0 = nb_i[md]
                    if t0 != -1 and board[t0] == EMPTY:
                        t1 = nb_n1[md]
                        if t1 != -1 and board[t1] == EMPTY:
                            t2 = nb_n2[md]
                            if t2 != -1 and board[t2] == EMPTY:
                                delta = (dc[i] - dc[t0]) + (dc[n1] - dc[t1]) + (dc[n2] - dc[t2])
                                moves.append((36 + delta * 3, (1, i, n2, ld, md, 3)))

    return moves


def apply_move(board: List[int], side: int, move: Move, h: int) -> Tuple[int, int]:
    """Mutate board in place; return (new_hash, ejected_flag)."""
    opp = OPP_SIDE[side]
    nb = NEIGHBOR
    z = ZOBRIST
    kind = move[0]
    if kind == 0:
        _, cab, d, own_len, opp_len, ejected = move
        # Remove caboose
        board[cab] = EMPTY
        h ^= z[cab][side]
        # Advance own front
        cur = cab
        for _ in range(own_len):
            cur = nb[cur][d]
        if opp_len > 0:
            # Replace first opp marble with own
            board[cur] = side
            h ^= z[cur][opp] ^ z[cur][side]
            if not ejected:
                end = cur
                for _ in range(opp_len):
                    end = nb[end][d]
                board[end] = opp
                h ^= z[end][opp]
        else:
            board[cur] = side
            h ^= z[cur][side]
        return h ^ ZOBRIST_TURN, ejected
    else:
        _, s0, _, ld, md, m_len = move
        cur = s0
        for _ in range(m_len):
            dst = nb[cur][md]
            board[cur] = EMPTY
            board[dst] = side
            h ^= z[cur][side] ^ z[dst][side]
            cur = nb[cur][ld]
        return h ^ ZOBRIST_TURN, 0


def undo_move(board: List[int], side: int, move: Move) -> None:
    """Undo a move made by side."""
    opp = OPP_SIDE[side]
    nb = NEIGHBOR
    kind = move[0]
    if kind == 0:
        _, cab, d, own_len, opp_len, ejected = move
        board[cab] = side
        cur = cab
        for _ in range(own_len):
            cur = nb[cur][d]
        if opp_len > 0:
            board[cur] = opp
            if not ejected:
                end = cur
                for _ in range(opp_len):
                    end = nb[end][d]
                board[end] = EMPTY
        else:
            board[cur] = EMPTY
    else:
        _, s0, _, ld, md, m_len = move
        cur = s0
        for _ in range(m_len):
            dst = nb[cur][md]
            board[cur] = side
            board[dst] = EMPTY
            cur = nb[cur][ld]


def format_move_str(move: Move) -> str:
    if move[0] == 0:
        _, cab, d, _, _, _ = move
        return f"{CELL_NAMES[cab]}->{DIR_SHORT[d]}"
    else:
        _, s0, s1, _, md, _ = move
        return f"{CELL_NAMES[s0]}-{CELL_NAMES[s1]}->{DIR_SHORT[md]}"


def apply_move_upstream(game: Game, move: Move) -> None:
    if move[0] == 0:
        _, cab, d, _, _, _ = move
        game.move(CELL_SPACES[cab], DIR_ENUMS[d])
    else:
        _, s0, s1, _, md, _ = move
        game.move((CELL_SPACES[s0], CELL_SPACES[s1]), DIR_ENUMS[md])
    game.switch_player()


def evaluate(board: List[int], side: int, b_cnt: int, w_cnt: int) -> int:
    """Deterministic symmetric static evaluation from `side`'s perspective."""
    own_cnt = b_cnt if side == BLACK else w_cnt
    opp_cnt = w_cnt if side == BLACK else b_cnt
    score = (own_cnt - opp_cnt) * 1200

    cb = CENTER_BONUS
    rim = IS_RIM
    nb = NEIGHBOR
    own_pos = 0
    opp_pos = 0
    own_coh = 0
    opp_coh = 0

    for i in range(NUM_CELLS):
        v = board[i]
        if v == EMPTY:
            continue
        c = cb[DIST_CENTER[i]]
        if rim[i]:
            c -= RIM_PENALTY
        if v == side:
            own_pos += c
            nb_i = nb[i]
            if nb_i[0] != -1 and board[nb_i[0]] == side:
                own_coh += 1
            if nb_i[1] != -1 and board[nb_i[1]] == side:
                own_coh += 1
            if nb_i[5] != -1 and board[nb_i[5]] == side:
                own_coh += 1
        else:
            opp_pos += c
            nb_i = nb[i]
            if nb_i[0] != -1 and board[nb_i[0]] == v:
                opp_coh += 1
            if nb_i[1] != -1 and board[nb_i[1]] == v:
                opp_coh += 1
            if nb_i[5] != -1 and board[nb_i[5]] == v:
                opp_coh += 1

    return score + (own_pos - opp_pos) + (own_coh - opp_coh) * 5


def evaluate_simple(board: List[int], side: int, b_cnt: int, w_cnt: int) -> int:
    """Simpler material + center evaluation used by the fixed opponent and baseline."""
    own_cnt = b_cnt if side == BLACK else w_cnt
    opp_cnt = w_cnt if side == BLACK else b_cnt
    score = (own_cnt - opp_cnt) * 1000
    cb = CENTER_BONUS
    for i in range(NUM_CELLS):
        v = board[i]
        if v == side:
            score += cb[DIST_CENTER[i]]
        elif v != EMPTY:
            score -= cb[DIST_CENTER[i]]
    return score


INF = 10_000_000
WIN_SCORE = 1_000_000
TT_EXACT = 0
TT_LOWER = 1
TT_UPPER = 2


class NodeBudgetExceeded(Exception):
    pass


class DeterministicSearcher:
    """Deterministic negamax alpha-beta searcher with Zobrist TT and ID."""

    def __init__(self, use_rich_eval: bool = True, use_tt: bool = True) -> None:
        self.use_rich_eval = use_rich_eval
        self.use_tt = use_tt
        self.tt: Dict[int, Tuple[int, int, int, Optional[Move]]] = {}
        self.nodes = 0
        self.tt_hits = 0
        self.node_limit = 0
        self.eval_fn = evaluate if use_rich_eval else evaluate_simple

    def _negamax(
        self,
        board: List[int],
        side: int,
        b_cnt: int,
        w_cnt: int,
        depth: int,
        alpha: int,
        beta: int,
        h: int,
        ply: int,
        recent_hashes: Dict[int, int],
    ) -> Tuple[int, Optional[Move]]:
        self.nodes += 1
        if self.node_limit and self.nodes > self.node_limit:
            raise NodeBudgetExceeded()

        own_cnt = b_cnt if side == BLACK else w_cnt
        opp_cnt = w_cnt if side == BLACK else b_cnt
        if own_cnt <= WIN_MARBLE_THRESHOLD:
            return -WIN_SCORE + ply, None
        if opp_cnt <= WIN_MARBLE_THRESHOLD:
            return WIN_SCORE - ply, None

        if depth <= 0:
            return self.eval_fn(board, side, b_cnt, w_cnt), None

        alpha_orig = alpha
        tt_move: Optional[Move] = None
        if self.use_tt:
            entry = self.tt.get(h)
            if entry is not None:
                e_depth, e_flag, e_val, e_move = entry
                tt_move = e_move
                if e_depth >= depth:
                    self.tt_hits += 1
                    if e_flag == TT_EXACT:
                        return e_val, e_move
                    elif e_flag == TT_LOWER:
                        if e_val > alpha:
                            alpha = e_val
                    elif e_flag == TT_UPPER:
                        if e_val < beta:
                            beta = e_val
                    if alpha >= beta:
                        return e_val, e_move

        moves = generate_moves(board, side)
        if not moves:
            return -WIN_SCORE + ply, None

        if tt_move is not None:
            moves = [
                (100000 if m == tt_move else p, m)
                for p, m in moves
            ]
        # Stable deterministic sort: higher priority first, then canonical move tuple
        moves.sort(key=lambda item: (-item[0], item[1]))

        best_val = -INF
        best_move: Optional[Move] = moves[0][1]

        for _, mv in moves:
            nh, ej = apply_move(board, side, mv, h)
            nb_cnt = b_cnt - (ej if side == WHITE else 0)
            nw_cnt = w_cnt - (ej if side == BLACK else 0)

            try:
                # Light repetition avoidance at shallow root/tree
                if recent_hashes.get(nh, 0) >= 2:
                    val = 0
                else:
                    val, _ = self._negamax(
                        board,
                        OPP_SIDE[side],
                        nb_cnt,
                        nw_cnt,
                        depth - 1,
                        -beta,
                        -alpha,
                        nh,
                        ply + 1,
                        recent_hashes,
                    )
                    val = -val
            finally:
                undo_move(board, side, mv)

            if val > best_val:
                best_val = val
                best_move = mv
            if val > alpha:
                alpha = val
            if alpha >= beta:
                break

        if self.use_tt:
            if best_val <= alpha_orig:
                flag = TT_UPPER
            elif best_val >= beta:
                flag = TT_LOWER
            else:
                flag = TT_EXACT
            self.tt[h] = (depth, flag, best_val, best_move)

        return best_val, best_move

    def choose_fixed_depth(
        self,
        board: List[int],
        side: int,
        depth: int,
        recent_hashes: Dict[int, int],
    ) -> Tuple[Move, Dict[str, Any]]:
        b_cnt, w_cnt = count_marbles(board)
        h = board_hash(board, side)
        self.nodes = 0
        self.tt_hits = 0
        self.node_limit = 0
        val, best = self._negamax(board, side, b_cnt, w_cnt, depth, -INF, INF, h, 0, recent_hashes)
        assert best is not None
        return best, {"score": val, "depth": depth, "nodes": self.nodes, "tt_hits": self.tt_hits}

    def choose_iterative_deepening(
        self,
        board: List[int],
        side: int,
        max_depth: int,
        node_budget: int,
        recent_hashes: Dict[int, int],
    ) -> Tuple[Move, Dict[str, Any]]:
        b_cnt, w_cnt = count_marbles(board)
        h = board_hash(board, side)
        self.nodes = 0
        self.tt_hits = 0
        self.node_limit = node_budget
        best_move: Optional[Move] = None
        best_val = 0
        completed_depth = 0
        for d in range(1, max_depth + 1):
            try:
                val, mv = self._negamax(board, side, b_cnt, w_cnt, d, -INF, INF, h, 0, recent_hashes)
                if mv is not None:
                    best_move = mv
                    best_val = val
                    completed_depth = d
                if abs(val) >= WIN_SCORE - 500:
                    break
            except NodeBudgetExceeded:
                break
        if best_move is None:
            moves = generate_moves(board, side)
            moves.sort(key=lambda item: (-item[0], item[1]))
            best_move = moves[0][1]
        return best_move, {
            "score": best_val,
            "depth": completed_depth,
            "nodes": self.nodes,
            "tt_hits": self.tt_hits,
        }


def build_custom_game(black_cells: List[str], white_cells: List[str], first_turn: Player) -> Game:
    game = Game(InitialPosition.DEFAULT, first_turn=first_turn)
    for sp in CELL_SPACES:
        game.set_marble(sp, Marble.BLANK)
    for name in black_cells:
        game.set_marble(Space[name], Marble.BLACK)
    for name in white_cells:
        game.set_marble(Space[name], Marble.WHITE)
    return game


def get_positions() -> List[Dict[str, Any]]:
    """Curate 8 diverse Abalone starting and tactical positions."""
    return [
        {
            "id": "standard_default_b",
            "name": "Standard Default (Agent=Black, 14v14)",
            "kind": "opening",
            "difficulty_tier": "standard",
            "init": "DEFAULT",
            "first_turn": "BLACK",
            "agent_side": BLACK,
            "max_plies": 100,
        },
        {
            "id": "standard_default_w",
            "name": "Standard Default (Agent=White, 14v14)",
            "kind": "opening",
            "difficulty_tier": "standard",
            "init": "DEFAULT",
            "first_turn": "BLACK",
            "agent_side": WHITE,
            "max_plies": 100,
        },
        {
            "id": "belgian_daisy_b",
            "name": "Belgian Daisy (Agent=Black, 14v14)",
            "kind": "opening",
            "difficulty_tier": "hard",
            "init": "BELGIAN_DAISY",
            "first_turn": "BLACK",
            "agent_side": BLACK,
            "max_plies": 100,
        },
        {
            "id": "belgian_daisy_w",
            "name": "Belgian Daisy (Agent=White, 14v14)",
            "kind": "opening",
            "difficulty_tier": "hard",
            "init": "BELGIAN_DAISY",
            "first_turn": "BLACK",
            "agent_side": WHITE,
            "max_plies": 100,
        },
        {
            "id": "german_daisy_b",
            "name": "German Daisy (Agent=Black, 14v14)",
            "kind": "opening",
            "difficulty_tier": "hard",
            "init": "GERMAN_DAISY",
            "first_turn": "BLACK",
            "agent_side": BLACK,
            "max_plies": 100,
        },
        {
            "id": "german_daisy_w",
            "name": "German Daisy (Agent=White, 14v14)",
            "kind": "opening",
            "difficulty_tier": "hard",
            "init": "GERMAN_DAISY",
            "first_turn": "BLACK",
            "agent_side": WHITE,
            "max_plies": 100,
        },
        {
            "id": "tactical_sumito_midgame",
            "name": "Tactical Sumito Clash (Agent=Black, 10v10)",
            "kind": "tactical_midgame",
            "difficulty_tier": "tactical",
            "init": "CUSTOM",
            "first_turn": "BLACK",
            "agent_side": BLACK,
            "max_plies": 60,
            "black": ["B3", "C4", "D5", "E4", "E5", "E6", "D4", "C3", "F5", "F6"],
            "white": ["G7", "F7", "E7", "E8", "D6", "D7", "C5", "G5", "G6", "H7"],
        },
        {
            "id": "tactical_flank_endgame",
            "name": "Tactical Rim Flank (Agent=Black, 11v11)",
            "kind": "tactical_endgame",
            "difficulty_tier": "tactical",
            "init": "CUSTOM",
            "first_turn": "BLACK",
            "agent_side": BLACK,
            "max_plies": 60,
            "black": ["B4", "C4", "D4", "E5", "E6", "D5", "C5", "D3", "E3", "F4", "F5"],
            "white": ["A5", "B5", "C6", "D6", "E7", "F6", "F7", "G6", "G7", "H6", "H7"],
        },
    ]


def instantiate_position(pos: Dict[str, Any]) -> Game:
    ft = Player.BLACK if pos["first_turn"] == "BLACK" else Player.WHITE
    if pos["init"] == "CUSTOM":
        return build_custom_game(pos["black"], pos["white"], ft)
    return Game(InitialPosition[pos["init"]], first_turn=ft)


def compute_score(outcome: str, opp_lost: int, own_lost: int, plies: int) -> int:
    margin = opp_lost - own_lost
    if outcome == "win":
        return 200 + 10 * margin - plies
    elif outcome == "draw":
        return 10 * margin
    else:
        return -200 + 10 * margin + plies


def run_single(
    pos: Dict[str, Any],
    policy: str,
    tas_max_depth: int = 4,
    tas_node_budget: int = 12000,
    opp_depth: int = 2,
) -> Dict[str, Any]:
    t0 = time.perf_counter()
    game = instantiate_position(pos)
    board = board_from_upstream(game)
    side = BLACK if game.turn is Player.BLACK else WHITE
    agent_side = pos["agent_side"]
    max_plies = pos["max_plies"]

    start_b, start_w = count_marbles(board)
    agent_start = start_b if agent_side == BLACK else start_w
    opp_start = start_w if agent_side == BLACK else start_b

    agent_searcher = DeterministicSearcher(
        use_rich_eval=(policy == "tas"),
        use_tt=(policy == "tas"),
    )
    opp_searcher = DeterministicSearcher(use_rich_eval=False, use_tt=False)

    actions: List[Dict[str, Any]] = []
    state_trace: List[str] = [board_state_signature(board, side)]
    recent_hashes: Dict[int, int] = {board_hash(board, side): 1}

    total_nodes = 0
    total_tt_hits = 0
    depths: List[int] = []
    agent_moves = 0

    outcome = "draw"
    winner: Optional[str] = None

    for ply in range(1, max_plies + 1):
        b_cnt, w_cnt = count_marbles(board)
        if b_cnt <= WIN_MARBLE_THRESHOLD:
            winner = "WHITE"
            outcome = "win" if agent_side == WHITE else "loss"
            break
        if w_cnt <= WIN_MARBLE_THRESHOLD:
            winner = "BLACK"
            outcome = "win" if agent_side == BLACK else "loss"
            break

        is_agent = side == agent_side
        if is_agent:
            if policy == "baseline":
                mv, stats = agent_searcher.choose_fixed_depth(board, side, 1, recent_hashes)
            else:
                mv, stats = agent_searcher.choose_iterative_deepening(
                    board, side, tas_max_depth, tas_node_budget, recent_hashes
                )
            total_nodes += stats["nodes"]
            total_tt_hits += stats["tt_hits"]
            depths.append(stats["depth"])
            agent_moves += 1
            role = "agent"
        else:
            mv, stats = opp_searcher.choose_fixed_depth(board, side, opp_depth, recent_hashes)
            role = "opponent"

        # Apply to fast board AND verify step-by-step on unmodified upstream Game
        h = board_hash(board, side)
        nh, ej = apply_move(board, side, mv, h)
        apply_move_upstream(game, mv)
        side = OPP_SIDE[side]

        ub, uw = game.get_score()
        fb, fw = count_marbles(board)
        assert (fb, fw) == (ub, uw), f"Score mismatch: fast={(fb, fw)} upstream={(ub, uw)}"

        actions.append({
            "ply": ply,
            "player": "BLACK" if OPP_SIDE[side] == BLACK else "WHITE",
            "role": role,
            "move": format_move_str(mv),
            "kind": "inline" if mv[0] == 0 else "broadside",
            "ejected": bool(ej),
        })
        state_trace.append(board_state_signature(board, side))
        recent_hashes[nh] = recent_hashes.get(nh, 0) + 1

        if fb <= WIN_MARBLE_THRESHOLD:
            winner = "WHITE"
            outcome = "win" if agent_side == WHITE else "loss"
            break
        if fw <= WIN_MARBLE_THRESHOLD:
            winner = "BLACK"
            outcome = "win" if agent_side == BLACK else "loss"
            break

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    final_b, final_w = count_marbles(board)
    agent_final = final_b if agent_side == BLACK else final_w
    opp_final = final_w if agent_side == BLACK else final_b
    own_lost = agent_start - agent_final
    opp_lost = opp_start - opp_final
    plies = len(actions)
    final_score = compute_score(outcome, opp_lost, own_lost, plies)
    solved = outcome == "win"

    actions_sha = sha256_hex(actions)
    state_sha = sha256_hex(state_trace)
    det_sha = sha256_hex({
        "game_id": GAME_ID,
        "commit_sha": UPSTREAM_COMMIT,
        "position_id": pos["id"],
        "policy": policy,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "final_score": final_score,
        "outcome": outcome,
    })

    agent_id = "baseline_greedy_d1" if policy == "baseline" else "tas_id_alphabeta"
    level_id = f"{pos['id']}_{policy}"
    now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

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
        "determinism_hash": det_sha,
        "agent_id": agent_id,
        "verified_at": now_iso,
        "verified_double_run": False,
        "solved": solved,
        "is_cleared": solved,
        "notes": (
            f"{pos['name']} | policy={policy} | opp=fixed_opp_d{opp_depth} | "
            f"outcome={outcome} | ejected={opp_lost} | lost={own_lost} | plies={plies} | "
            f"score={final_score} | verified step-by-step against unmodified upstream abalone.game.Game."
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "license": UPSTREAM_LICENSE,
            "position_id": pos["id"],
            "position_name": pos["name"],
            "position_kind": pos["kind"],
            "difficulty_tier": pos["difficulty_tier"],
            "initial_position": pos["init"],
            "agent_player": "BLACK" if agent_side == BLACK else "WHITE",
            "policy": policy,
            "opponent": f"fixed_opp_d{opp_depth}",
            "outcome": outcome,
            "winner": winner,
            "is_draw": outcome == "draw",
            "solved": solved,
            "is_cleared": solved,
            "plies": plies,
            "max_plies": max_plies,
            "agent_moves": agent_moves,
            "start_marbles": {"BLACK": start_b, "WHITE": start_w},
            "final_marbles": {"BLACK": final_b, "WHITE": final_w},
            "opponent_ejected": opp_lost,
            "own_lost": own_lost,
            "marble_margin": opp_lost - own_lost,
            "search_nodes": total_nodes,
            "tt_hits": total_tt_hits,
            "max_depth_reached": max(depths) if depths else 0,
            "avg_completed_depth": round(sum(depths) / len(depths), 2) if depths else 0.0,
            "tas_node_budget": tas_node_budget if policy == "tas" else None,
            "elapsed_ms": elapsed_ms,
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
        },
    }


def verify_movegen_parity() -> int:
    """Verify fast move generator matches unmodified upstream Game.generate_legal_moves."""
    checked = 0
    for pos in get_positions():
        g = instantiate_position(pos)
        b = board_from_upstream(g)
        side = BLACK if g.turn is Player.BLACK else WHITE

        fast_set = {format_move_str(m) for _, m in generate_moves(b, side)}
        up_set = set()
        for marbles, direction in g.generate_legal_moves():
            d_short = DIR_SHORT[DIR_ENUMS.index(direction)]
            if isinstance(marbles, Space):
                up_set.add(f"{marbles.name}->{d_short}")
            else:
                s0, s1 = marbles
                up_set.add(f"{s0.name}-{s1.name}->{d_short}")

        if fast_set != up_set:
            only_fast = sorted(fast_set - up_set)[:10]
            only_up = sorted(up_set - fast_set)[:10]
            raise AssertionError(
                f"Movegen mismatch on {pos['id']}: only_fast={only_fast} only_up={only_up}"
            )
        checked += 1
    return checked


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out-dir", type=str, required=True, help="Directory for replay JSON files")
    parser.add_argument("--summary", type=str, required=True, help="Path to summary.json")
    parser.add_argument("--tas-max-depth", type=int, default=4)
    parser.add_argument("--tas-node-budget", type=int, default=12000)
    parser.add_argument("--opp-depth", type=int, default=2)
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    parity_count = verify_movegen_parity()
    print(f"[parity] OK on {parity_count}/8 positions (100% match with upstream generate_legal_moves)", flush=True)

    results = []
    for pos in get_positions():
        for policy in ("baseline", "tas"):
            r1 = run_single(pos, policy, args.tas_max_depth, args.tas_node_budget, args.opp_depth)
            r2 = run_single(pos, policy, args.tas_max_depth, args.tas_node_budget, args.opp_depth)

            assert r1["determinism_hash"] == r2["determinism_hash"], f"det mismatch on {r1['level_id']}"
            assert r1["extra"]["actions_sha256"] == r2["extra"]["actions_sha256"], f"actions mismatch on {r1['level_id']}"
            assert r1["extra"]["state_sha256"] == r2["extra"]["state_sha256"], f"state mismatch on {r1['level_id']}"
            r1["verified_double_run"] = True

            fname = f"{GAME_ID}_{pos['id']}_{policy}.json"
            (out_dir / fname).write_text(json.dumps(r1, indent=2) + "\n", encoding="utf-8")

            ex = r1["extra"]
            print(
                f"[{pos['id']}:{policy}] outcome={ex['outcome']} score={r1['final_score']} "
                f"ejected={ex['opponent_ejected']} lost={ex['own_lost']} plies={ex['plies']} "
                f"nodes={ex['search_nodes']} avg_d={ex['avg_completed_depth']} ms={ex['elapsed_ms']} "
                f"det={r1['determinism_hash'][:18]}...",
                flush=True,
            )
            results.append({
                "file": fname,
                "position_id": pos["id"],
                "position_name": pos["name"],
                "position_kind": pos["kind"],
                "difficulty_tier": pos["difficulty_tier"],
                "policy": policy,
                "agent_id": r1["agent_id"],
                "outcome": ex["outcome"],
                "solved": r1["solved"],
                "final_score": r1["final_score"],
                "plies": ex["plies"],
                "opponent_ejected": ex["opponent_ejected"],
                "own_lost": ex["own_lost"],
                "marble_margin": ex["marble_margin"],
                "search_nodes": ex["search_nodes"],
                "tt_hits": ex["tt_hits"],
                "max_depth_reached": ex["max_depth_reached"],
                "avg_completed_depth": ex["avg_completed_depth"],
                "elapsed_ms": ex["elapsed_ms"],
                "determinism_hash": r1["determinism_hash"],
                "actions_sha256": ex["actions_sha256"],
                "state_sha256": ex["state_sha256"],
                "verified_double_run": True,
            })

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": UPSTREAM_COMMIT,
        "license": UPSTREAM_LICENSE,
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "opponent": f"fixed_opp_d{args.opp_depth}",
        "tas_max_depth": args.tas_max_depth,
        "tas_node_budget": args.tas_node_budget,
        "positions_count": len(get_positions()),
        "replays_count": len(results),
        "verified_double_run_count": sum(1 for r in results if r["verified_double_run"]),
        "baseline_wins": sum(1 for r in results if r["policy"] == "baseline" and r["outcome"] == "win"),
        "baseline_draws": sum(1 for r in results if r["policy"] == "baseline" and r["outcome"] == "draw"),
        "baseline_losses": sum(1 for r in results if r["policy"] == "baseline" and r["outcome"] == "loss"),
        "tas_wins": sum(1 for r in results if r["policy"] == "tas" and r["outcome"] == "win"),
        "tas_draws": sum(1 for r in results if r["policy"] == "tas" and r["outcome"] == "draw"),
        "tas_losses": sum(1 for r in results if r["policy"] == "tas" and r["outcome"] == "loss"),
        "runs": results,
    }
    Path(args.summary).write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
