#!/usr/bin/env python3
"""Deterministic open-tas-bench adapter for pavlosdais/Quoridor (bin/ipquoridor).

Drives the unmodified C engine binary strictly over its stdin/stdout QTP
protocol (`boardsize`, `walls`, `playmove`, `playwall`, `winner`, `showboard`,
`quit`) as the authoritative referee/state machine, while running a pure
Python 3 stdlib deterministic search mirror for the baseline agent, TAS agent,
and fixed deterministic opponent.
"""
from __future__ import annotations

import argparse
import collections
import datetime as dt
import hashlib
import json
import subprocess
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

GAME_ID = "ext_c_quoridor"
UPSTREAM_REPO = "pavlosdais/Quoridor"
UPSTREAM_URL = "https://github.com/pavlosdais/Quoridor"
COMMIT_SHA = "1882a2eb7653d9f275a04f94934e66b3359e9077"
LICENSE = "MIT"
SCHEMA_VERSION = "1.0"
METRIC_LABEL = "win_speed_score (win: 120-plies, draw: 0, loss: plies-120)"
MAX_PLIES = 120
BOARD_SIZE = 9
COLS = "abcdefghi"
BLACK = "black"
WHITE = "white"

# Evaluation weights aligned with upstream README formula plus light positional tie-breaks
DIRS = ((1, 0), (-1, 0), (0, 1), (0, -1))


def opp_color(color: str) -> str:
    return WHITE if color == BLACK else BLACK


def sq_to_str(r: int, c: int) -> str:
    return f"{COLS[c]}{r + 1}"


def str_to_sq(s: str) -> Tuple[int, int]:
    s = s.strip().lower()
    return int(s[1:]) - 1, COLS.index(s[0])


def sha256_text(text: str) -> str:
    return "sha256:" + hashlib.sha256(text.encode("utf-8")).hexdigest()


def sha256_json(obj: object) -> str:
    raw = json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    return sha256_text(raw)


def format_action_cmd(color: str, move: Tuple) -> str:
    kind = move[0]
    if kind == "move":
        _, r, c = move
        return f"playmove {color} {sq_to_str(r, c)}"
    _, ori, r, c = move
    return f"playwall {color} {sq_to_str(r, c)} {ori}"


def parse_action_cmd(cmd: str) -> Tuple[str, Tuple]:
    parts = cmd.strip().lower().split()
    if parts[0] == "playmove":
        r, c = str_to_sq(parts[2])
        return parts[1], ("move", r, c)
    if parts[0] == "playwall":
        r, c = str_to_sq(parts[2])
        ori = "h" if parts[3].startswith("h") else "v"
        return parts[1], ("wall", ori, r, c)
    raise ValueError(f"Unsupported setup command: {cmd}")


@dataclass
class QuoridorState:
    size: int = BOARD_SIZE
    walls_per_player: int = 10
    pawns: Dict[str, Tuple[int, int]] = field(
        default_factory=lambda: {BLACK: (8, 4), WHITE: (0, 4)}
    )
    walls_left: Dict[str, int] = field(
        default_factory=lambda: {BLACK: 10, WHITE: 10}
    )
    h_walls: set = field(default_factory=set)  # (r, c): blocks (r,c)<->(r-1,c) and (r,c+1)<->(r-1,c+1)
    v_walls: set = field(default_factory=set)  # (r, c): blocks (r,c)<->(r,c+1) and (r-1,c)<->(r-1,c+1)
    turn: str = BLACK
    plies: int = 0

    def clone(self) -> "QuoridorState":
        return QuoridorState(
            size=self.size,
            walls_per_player=self.walls_per_player,
            pawns=dict(self.pawns),
            walls_left=dict(self.walls_left),
            h_walls=set(self.h_walls),
            v_walls=set(self.v_walls),
            turn=self.turn,
            plies=self.plies,
        )

    def key(self) -> Tuple:
        return (
            self.pawns[BLACK],
            self.pawns[WHITE],
            self.walls_left[BLACK],
            self.walls_left[WHITE],
            self.turn,
            frozenset(self.h_walls),
            frozenset(self.v_walls),
        )

    def goal_row(self, color: str) -> int:
        return 0 if color == BLACK else self.size - 1

    def winner(self) -> Optional[str]:
        if self.pawns[BLACK][0] == 0:
            return BLACK
        if self.pawns[WHITE][0] == self.size - 1:
            return WHITE
        return None

    def is_blocked(self, r1: int, c1: int, r2: int, c2: int) -> bool:
        if r2 < 0 or r2 >= self.size or c2 < 0 or c2 >= self.size:
            return True
        if r2 == r1 + 1 and c2 == c1:
            # moving up from (r1,c1) to (r1+1,c1): blocked by h_wall at (r1+1, c1) or (r1+1, c1-1)
            return (r2, c1) in self.h_walls or (r2, c1 - 1) in self.h_walls
        if r2 == r1 - 1 and c2 == c1:
            # moving down from (r1,c1) to (r1-1,c1): blocked by h_wall at (r1, c1) or (r1, c1-1)
            return (r1, c1) in self.h_walls or (r1, c1 - 1) in self.h_walls
        if c2 == c1 + 1 and r2 == r1:
            # moving right from (r1,c1) to (r1,c1+1): blocked by v_wall at (r1, c1) or (r1+1, c1)
            return (r1, c1) in self.v_walls or (r1 + 1, c1) in self.v_walls
        if c2 == c1 - 1 and r2 == r1:
            # moving left from (r1,c1) to (r1,c1-1): blocked by v_wall at (r1, c1-1) or (r1+1, c1-1)
            return (r1, c1 - 1) in self.v_walls or (r1 + 1, c1 - 1) in self.v_walls
        return True

    def shortest_path_info(self, color: str) -> Tuple[int, List[Tuple[int, int]]]:
        """Return (distance, one shortest path excluding start) using deterministic BFS."""
        start = self.pawns[color]
        goal = self.goal_row(color)
        if start[0] == goal:
            return 0, []
        # Preferred forward direction first for clean deterministic paths
        step_order = ((-1, 0), (0, -1), (0, 1), (1, 0)) if color == BLACK else ((1, 0), (0, 1), (0, -1), (-1, 0))
        q = collections.deque([start])
        parent: Dict[Tuple[int, int], Optional[Tuple[int, int]]] = {start: None}
        found = None
        while q:
            r, c = q.popleft()
            for dr, dc in step_order:
                nr, nc = r + dr, c + dc
                if (nr, nc) in parent:
                    continue
                if self.is_blocked(r, c, nr, nc):
                    continue
                parent[(nr, nc)] = (r, c)
                if nr == goal:
                    found = (nr, nc)
                    break
                q.append((nr, nc))
            if found is not None:
                break
        if found is None:
            return 999, []
        path = []
        cur: Optional[Tuple[int, int]] = found
        while cur is not None and cur != start:
            path.append(cur)
            cur = parent[cur]
        path.reverse()
        return len(path), path

    def shortest_dist(self, color: str) -> int:
        start = self.pawns[color]
        goal = self.goal_row(color)
        if start[0] == goal:
            return 0
        q = collections.deque([(start[0], start[1], 0)])
        seen = {start}
        while q:
            r, c, d = q.popleft()
            for dr, dc in DIRS:
                nr, nc = r + dr, c + dc
                if (nr, nc) in seen:
                    continue
                if self.is_blocked(r, c, nr, nc):
                    continue
                if nr == goal:
                    return d + 1
                seen.add((nr, nc))
                q.append((nr, nc, d + 1))
        return 999

    def legal_pawn_moves(self, color: str) -> List[Tuple]:
        r, c = self.pawns[color]
        opr, opc = self.pawns[opp_color(color)]
        moves: List[Tuple] = []
        for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            nr, nc = r + dr, c + dc
            if self.is_blocked(r, c, nr, nc):
                continue
            if (nr, nc) == (opr, opc):
                jr, jc = nr + dr, nc + dc
                if not self.is_blocked(nr, nc, jr, jc):
                    moves.append(("move", jr, jc))
                else:
                    # Diagonal side-steps
                    for sdr, sdc in ((dc, dr), (-dc, -dr)):
                        sr, sc = nr + sdr, nc + sdc
                        if not self.is_blocked(nr, nc, sr, sc):
                            moves.append(("move", sr, sc))
            else:
                moves.append(("move", nr, nc))
        # Deduplicate preserving deterministic sorted order
        return sorted(set(moves))

    def can_place_wall_geom(self, ori: str, r: int, c: int) -> bool:
        if r < 1 or r >= self.size or c < 0 or c >= self.size - 1:
            return False
        if ori == "h":
            if (r, c) in self.h_walls or (r, c - 1) in self.h_walls or (r, c + 1) in self.h_walls:
                return False
            if (r, c) in self.v_walls:
                return False
            return True
        if ori == "v":
            if (r, c) in self.v_walls or (r - 1, c) in self.v_walls or (r + 1, c) in self.v_walls:
                return False
            if (r, c) in self.h_walls:
                return False
            return True
        return False

    def is_wall_legal(self, color: str, ori: str, r: int, c: int) -> bool:
        if self.walls_left[color] <= 0:
            return False
        if not self.can_place_wall_geom(ori, r, c):
            return False
        target = self.h_walls if ori == "h" else self.v_walls
        target.add((r, c))
        ok = self.shortest_dist(BLACK) < 999 and self.shortest_dist(WHITE) < 999
        target.remove((r, c))
        return ok

    def apply(self, color: str, move: Tuple) -> None:
        if move[0] == "move":
            self.pawns[color] = (move[1], move[2])
        else:
            _, ori, r, c = move
            if ori == "h":
                self.h_walls.add((r, c))
            else:
                self.v_walls.add((r, c))
            self.walls_left[color] -= 1
        self.turn = opp_color(color)
        self.plies += 1

    def undo(self, color: str, move: Tuple, prev_pawn: Tuple[int, int]) -> None:
        self.plies -= 1
        self.turn = color
        if move[0] == "move":
            self.pawns[color] = prev_pawn
        else:
            _, ori, r, c = move
            if ori == "h":
                self.h_walls.remove((r, c))
            else:
                self.v_walls.remove((r, c))
            self.walls_left[color] += 1

    def evaluate(self, perspective: str) -> float:
        w = self.winner()
        if w == perspective:
            return 1000.0 - self.plies * 0.01
        if w == opp_color(perspective):
            return -1000.0 + self.plies * 0.01
        other = opp_color(perspective)
        d_me = self.shortest_dist(perspective)
        d_op = self.shortest_dist(other)
        # Stronger focus on shortest-path differential, plus modest wall reserve and progress tie-break
        prog_me = (self.size - 1 - self.pawns[perspective][0]) if perspective == BLACK else self.pawns[perspective][0]
        prog_op = (self.size - 1 - self.pawns[other][0]) if other == BLACK else self.pawns[other][0]
        return (
            1.4 * (d_op - d_me)
            + 0.55 * (self.walls_left[perspective] - self.walls_left[other])
            + 0.05 * (prog_me - prog_op)
        )

    def candidate_walls(self, color: str, max_walls: int) -> List[Tuple[float, Tuple]]:
        """Generate high-value legal walls near opponent's shortest path and both pawns."""
        if self.walls_left[color] <= 0 or max_walls <= 0:
            return []
        other = opp_color(color)
        base_d_me = self.shortest_dist(color)
        base_d_op, op_path = self.shortest_path_info(other)
        anchors = set()
        # Focus on first 5 steps of opponent's shortest path
        for (pr, pc) in [self.pawns[other]] + op_path[:5]:
            for dr in (0, 1):
                for dc in (-1, 0):
                    anchors.add((pr + dr, pc + dc))
        # Also include immediate box around existing pawns for defensive/blocking tactics
        for (pr, pc) in (self.pawns[color],):
            for dr in (0, 1):
                for dc in (-1, 0):
                    anchors.add((pr + dr, pc + dc))

        scored: List[Tuple[float, Tuple]] = []
        for r, c in sorted(anchors):
            for ori in ("h", "v"):
                if not self.can_place_wall_geom(ori, r, c):
                    continue
                target = self.h_walls if ori == "h" else self.v_walls
                target.add((r, c))
                new_d_me = self.shortest_dist(color)
                new_d_op = self.shortest_dist(other)
                target.remove((r, c))
                if new_d_me >= 999 or new_d_op >= 999:
                    continue
                delta_op = new_d_op - base_d_op
                delta_me = new_d_me - base_d_me
                gain = delta_op - delta_me
                if gain > 0:
                    scored.append((gain + 0.1 * delta_op, ("wall", ori, r, c)))
        # Deterministic ordering: highest gain first, then lexicographic move tuple
        scored.sort(key=lambda item: (-item[0], item[1]))
        return scored[:max_walls]


# ---------------- QTP Subprocess Client ----------------

class QTPClient:
    """Authoritative stdin/stdout driver for unmodified bin/ipquoridor."""

    def __init__(self, binary_path: str):
        self.binary_path = binary_path
        self.proc = subprocess.Popen(
            [binary_path],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            bufsize=1,
        )

    def send(self, cmd: str) -> str:
        assert self.proc.stdin is not None and self.proc.stdout is not None
        self.proc.stdin.write(cmd + "\n")
        self.proc.stdin.flush()
        lines: List[str] = []
        while True:
            line = self.proc.stdout.readline()
            if line == "":
                raise RuntimeError(f"Engine EOF while running '{cmd}'")
            line = line.rstrip("\n")
            if line == "":
                if lines:
                    break
                continue
            lines.append(line)
        resp = "\n".join(lines)
        if not resp.startswith("="):
            raise RuntimeError(f"Engine rejected '{cmd}': {resp}")
        return resp[1:].strip()

    def close(self) -> None:
        if self.proc.poll() is None:
            try:
                self.send("quit")
            except Exception:
                pass
            try:
                self.proc.wait(timeout=2.0)
            except subprocess.TimeoutExpired:
                self.proc.kill()
                self.proc.wait()


# ---------------- Deterministic Policies ----------------

class SearchStats:
    def __init__(self) -> None:
        self.nodes = 0
        self.tt_hits = 0
        self.max_depth = 0


def choose_greedy_shortest_path(state: QuoridorState, color: str) -> Tuple:
    """Baseline: pure pawn-only BFS shortest-path step (never places walls)."""
    legal = state.legal_pawn_moves(color)
    best_move = legal[0]
    best_key = None
    for mv in legal:
        prev = state.pawns[color]
        state.apply(color, mv)
        d = state.shortest_dist(color)
        w = state.winner()
        state.undo(color, mv, prev)
        win_bonus = -1000 if w == color else 0
        goal_dist_row = mv[1] if color == BLACK else (state.size - 1 - mv[1])
        key = (win_bonus, d, goal_dist_row, mv[2], mv[1])
        if best_key is None or key < best_key:
            best_key = key
            best_move = mv
    return best_move


def choose_fixed_opponent(state: QuoridorState, color: str, stats: SearchStats) -> Tuple:
    """Fixed deterministic opponent: 1-ply wall-aware evaluator (top 6 walls + pawn moves)."""
    pawn_moves = state.legal_pawn_moves(color)
    wall_moves = [mv for _, mv in state.candidate_walls(color, max_walls=6)]
    best_move = pawn_moves[0]
    best_score = -1e18
    for mv in pawn_moves + wall_moves:
        stats.nodes += 1
        prev = state.pawns[color]
        state.apply(color, mv)
        sc = state.evaluate(color)
        state.undo(color, mv, prev)
        if sc > best_score + 1e-12:
            best_score = sc
            best_move = mv
    stats.max_depth = max(stats.max_depth, 1)
    return best_move


def choose_tas_alphabeta(
    state: QuoridorState,
    color: str,
    depth: int,
    max_walls: int,
    stats: SearchStats,
    tt: Dict,
) -> Tuple:
    """Deterministic alpha-beta wall-aware search with transposition table."""
    root_color = color

    def order_moves(st: QuoridorState, cur: str, wall_cap: int) -> List[Tuple]:
        pm = st.legal_pawn_moves(cur)
        # Order pawn moves by resulting shortest distance ascending
        scored_pm = []
        for mv in pm:
            prev = st.pawns[cur]
            st.apply(cur, mv)
            w = st.winner()
            d = 0 if w == cur else st.shortest_dist(cur)
            st.undo(cur, mv, prev)
            scored_pm.append((d, mv))
        scored_pm.sort(key=lambda x: (x[0], x[1]))
        ordered = [mv for _, mv in scored_pm]
        if wall_cap > 0 and st.walls_left[cur] > 0:
            cw = st.candidate_walls(cur, max_walls=wall_cap)
            ordered.extend(mv for _, mv in cw)
        return ordered

    def alphabeta(st: QuoridorState, d: int, alpha: float, beta: float, maximizing: bool) -> float:
        stats.nodes += 1
        w = st.winner()
        if d == 0 or w is not None:
            return st.evaluate(root_color)
        tk = (st.key(), d, maximizing)
        if tk in tt:
            stats.tt_hits += 1
            return tt[tk]
        cur = st.turn
        wall_cap = max_walls if d == depth else max(4, max_walls // 2)
        moves = order_moves(st, cur, wall_cap)
        if maximizing:
            val = -1e18
            for mv in moves:
                prev = st.pawns[cur]
                st.apply(cur, mv)
                child = alphabeta(st, d - 1, alpha, beta, False)
                st.undo(cur, mv, prev)
                if child > val:
                    val = child
                if val > alpha:
                    alpha = val
                if beta <= alpha:
                    break
        else:
            val = 1e18
            for mv in moves:
                prev = st.pawns[cur]
                st.apply(cur, mv)
                child = alphabeta(st, d - 1, alpha, beta, True)
                st.undo(cur, mv, prev)
                if child < val:
                    val = child
                if val < beta:
                    beta = val
                if beta <= alpha:
                    break
        tt[tk] = val
        return val

    stats.max_depth = max(stats.max_depth, depth)
    # Check immediate winning pawn move first
    for mv in state.legal_pawn_moves(color):
        prev = state.pawns[color]
        state.apply(color, mv)
        if state.winner() == color:
            state.undo(color, mv, prev)
            return mv
        state.undo(color, mv, prev)

    moves = order_moves(state, color, max_walls)
    best_move = moves[0]
    best_val = -1e18
    alpha = -1e18
    beta = 1e18
    for mv in moves:
        prev = state.pawns[color]
        state.apply(color, mv)
        val = alphabeta(state, depth - 1, alpha, beta, False)
        state.undo(color, mv, prev)
        if val > best_val + 1e-12:
            best_val = val
            best_move = mv
        if best_val > alpha:
            alpha = best_val
    return best_move


# ---------------- Curated 8 Scenarios ----------------

SCENARIOS: List[Dict] = [
    {
        "id": "std_black_opening",
        "name": "Standard 9x9 Opening (Black)",
        "tier": "standard",
        "walls": 10,
        "agent_color": BLACK,
        "setup": [],
    },
    {
        "id": "std_white_opening",
        "name": "Standard 9x9 Opening (White)",
        "tier": "standard",
        "walls": 10,
        "agent_color": WHITE,
        "setup": [
            "playmove black e8",
        ],
    },
    {
        "id": "central_wall_clash_black",
        "name": "Central Wall Clash Midgame (Black)",
        "tier": "tactical",
        "walls": 10,
        "agent_color": BLACK,
        "setup": [
            "playmove black e8",
            "playmove white e2",
            "playmove black e7",
            "playmove white e3",
            "playwall black d4 h",
            "playwall white e7 h",
        ],
    },
    {
        "id": "corridor_maze_white",
        "name": "Staggered Corridor Maze (White)",
        "tier": "tactical",
        "walls": 10,
        "agent_color": WHITE,
        "setup": [
            "playmove black e8",
            "playmove white e2",
            "playwall black b3 h",
            "playwall white f7 h",
            "playwall black d3 h",
            "playwall white d7 h",
            "playwall black f4 v",
            "playwall white c6 v",
            "playmove black e7",
        ],
    },
    {
        "id": "wall_advantage_black",
        "name": "Wall Advantage Midgame (Black +3 walls)",
        "tier": "asymmetric",
        "walls": 10,
        "agent_color": BLACK,
        "setup": [
            "playmove black e8",
            "playmove white e2",
            "playmove black e7",
            "playwall white e7 h",
            "playmove black d7",
            "playwall white c7 h",
            "playwall black c3 h",
            "playwall white d6 v",
        ],
    },
    {
        "id": "wall_deficit_white",
        "name": "Wall Deficit Defense (White -2 walls)",
        "tier": "hard",
        "walls": 6,
        "agent_color": WHITE,
        "setup": [
            "playmove black e8",
            "playwall white d6 h",
            "playmove black e7",
            "playwall white f5 h",
            "playmove black e6",
            "playwall white c5 h",
            "playmove black f6",
        ],
    },
    {
        "id": "endgame_race_black",
        "name": "Low-Wall Endgame Race (Black, 2 walls each)",
        "tier": "endgame",
        "walls": 2,
        "agent_color": BLACK,
        "setup": [
            "playmove black e8",
            "playmove white e2",
            "playmove black e7",
            "playmove white e3",
            "playmove black e6",
            "playmove white e4",
            "playwall black e5 h",
            "playwall white c6 h",
            "playmove black f6",
        ],
    },
    {
        "id": "no_wall_sprint_white",
        "name": "No-Wall Labyrinth Sprint (White, 0 walls left)",
        "tier": "endgame",
        "walls": 2,
        "agent_color": WHITE,
        "setup": [
            "playmove black e8",
            "playmove white e2",
            "playmove black e7",
            "playmove white e3",
            "playwall black d4 h",
            "playwall white e6 h",
            "playwall black f4 v",
            "playwall white c6 v",
            "playmove black d7",
            "playmove white f3",
            "playmove black d6",
        ],
    },
]


def play_match(binary_path: str, scenario: Dict, policy: str, tas_depth: int, tas_walls: int) -> Dict:
    qtp = QTPClient(binary_path)
    state = QuoridorState(size=BOARD_SIZE, walls_per_player=scenario["walls"])
    state.walls_left = {BLACK: scenario["walls"], WHITE: scenario["walls"]}

    agent_color = scenario["agent_color"]
    opponent_color = opp_color(agent_color)
    agent_id = "greedy_shortest_path" if policy == "baseline" else f"tas_ab_wallaware_d{tas_depth}"
    opponent_id = "fixed_opp_d1_wallaware"

    agent_stats = SearchStats()
    opp_stats = SearchStats()
    tt: Dict = {}
    actions: List[Dict] = []

    t0 = time.perf_counter()
    try:
        qtp.send(f"boardsize {BOARD_SIZE}")
        qtp.send(f"walls {scenario['walls']}")
        for cmd in scenario["setup"]:
            qtp.send(cmd)
            col, mv = parse_action_cmd(cmd)
            state.apply(col, mv)

        walls_start_agent = state.walls_left[agent_color]
        walls_start_opp = state.walls_left[opponent_color]
        start_plies = state.plies
        engine_winner: Optional[str] = None

        for _ in range(MAX_PLIES):
            w_str = qtp.send("winner").lower()
            if w_str.startswith("true"):
                engine_winner = BLACK if BLACK in w_str else WHITE
                break
            cur = state.turn
            if cur == agent_color:
                if policy == "baseline":
                    mv = choose_greedy_shortest_path(state, cur)
                else:
                    mv = choose_tas_alphabeta(state, cur, tas_depth, tas_walls, agent_stats, tt)
                role = "agent"
            else:
                mv = choose_fixed_opponent(state, cur, opp_stats)
                role = "opponent"

            cmd = format_action_cmd(cur, mv)
            qtp.send(cmd)
            state.apply(cur, mv)
            actions.append(
                {
                    "ply": state.plies - start_plies,
                    "player": cur,
                    "role": role,
                    "cmd": cmd,
                }
            )
            local_w = state.winner()
            w_str = qtp.send("winner").lower()
            if w_str.startswith("true") or local_w is not None:
                if w_str.startswith("true"):
                    engine_winner = BLACK if BLACK in w_str else WHITE
                else:
                    engine_winner = local_w
                break

        final_board = qtp.send("showboard")
    finally:
        qtp.close()

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)
    plies_from_opening = len(actions)

    if engine_winner == agent_color:
        outcome = "win"
        solved = True
        final_score = MAX_PLIES - plies_from_opening
    elif engine_winner == opponent_color:
        outcome = "loss"
        solved = False
        final_score = plies_from_opening - MAX_PLIES
    else:
        outcome = "draw"
        solved = False
        final_score = 0

    actions_sha = sha256_json(actions)
    state_sha = sha256_text(final_board)
    det_payload = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": f"{scenario['id']}_{policy}",
        "actions": actions,
        "final_board_sha256": state_sha,
        "winner": engine_winner,
        "final_score": final_score,
        "plies_from_opening": plies_from_opening,
    }
    det_hash = sha256_json(det_payload)

    replay = {
        "schema_version": SCHEMA_VERSION,
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": f"{scenario['id']}_{policy}",
        "rng_seed": 0,
        "tick_rate_hz": 0,
        "actions": actions,
        "final_score": final_score,
        "frames_or_moves": plies_from_opening,
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "determinism_hash": det_hash,
        "agent_id": agent_id,
        "verified_at": dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z"),
        "verified_double_run": False,
        "solved": solved,
        "is_cleared": solved,
        "notes": (
            f"{scenario['name']} | policy={policy} | agent={agent_color} | opp={opponent_id} "
            f"| outcome={outcome} | plies={plies_from_opening} | score={final_score} "
            f"| verified move-by-move via unmodified bin/ipquoridor QTP protocol."
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "license": LICENSE,
            "scenario_id": scenario["id"],
            "scenario_name": scenario["name"],
            "difficulty_tier": scenario["tier"],
            "board_size": BOARD_SIZE,
            "walls_per_player": scenario["walls"],
            "setup_commands": list(scenario["setup"]),
            "agent_color": agent_color,
            "policy": policy,
            "opponent": opponent_id,
            "outcome": outcome,
            "winner": engine_winner,
            "is_draw": outcome == "draw",
            "solved": solved,
            "is_cleared": solved,
            "plies_from_opening": plies_from_opening,
            "walls_used_agent": walls_start_agent - state.walls_left[agent_color],
            "walls_used_opp": walls_start_opp - state.walls_left[opponent_color],
            "final_dist_agent": state.shortest_dist(agent_color),
            "final_dist_opp": state.shortest_dist(opponent_color),
            "search_nodes": agent_stats.nodes,
            "tt_hits": agent_stats.tt_hits,
            "max_depth_reached": agent_stats.max_depth,
            "tas_depth": tas_depth if policy == "tas" else 0,
            "tas_max_walls": tas_walls if policy == "tas" else 0,
            "elapsed_ms": elapsed_ms,
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
        },
    }
    return replay


def main() -> int:
    parser = argparse.ArgumentParser(description="Run ext_c_quoridor benchmark & double-run verification.")
    parser.add_argument("--engine-bin", required=True, help="Path to unmodified bin/ipquoridor binary")
    parser.add_argument("--out-dir", required=True, help="Directory to write replay JSON files")
    parser.add_argument("--summary-out", required=True, help="Path to write summary.json")
    parser.add_argument("--tas-depth", type=int, default=2, help="TAS alpha-beta depth (default: 2)")
    parser.add_argument("--tas-walls", type=int, default=10, help="TAS candidate wall cap at root (default: 10)")
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    rows = []
    all_det_ok = True
    for sc in SCENARIOS:
        for policy in ("baseline", "tas"):
            r1 = play_match(args.engine_bin, sc, policy, args.tas_depth, args.tas_walls)
            r2 = play_match(args.engine_bin, sc, policy, args.tas_depth, args.tas_walls)

            det_match = (
                r1["determinism_hash"] == r2["determinism_hash"]
                and r1["extra"]["actions_sha256"] == r2["extra"]["actions_sha256"]
                and r1["extra"]["state_sha256"] == r2["extra"]["state_sha256"]
            )
            if not det_match:
                all_det_ok = False
                raise RuntimeError(
                    f"Determinism mismatch on {sc['id']}_{policy}: "
                    f"{r1['determinism_hash']} vs {r2['determinism_hash']}"
                )
            r1["verified_double_run"] = True
            filename = f"{GAME_ID}_{sc['id']}_{policy}.json"
            (out_dir / filename).write_text(json.dumps(r1, indent=2) + "\n", encoding="utf-8")

            rows.append(
                {
                    "filename": filename,
                    "scenario_id": sc["id"],
                    "scenario_name": sc["name"],
                    "tier": sc["tier"],
                    "agent_color": sc["agent_color"],
                    "policy": policy,
                    "agent_id": r1["agent_id"],
                    "outcome": r1["extra"]["outcome"],
                    "solved": r1["solved"],
                    "plies": r1["frames_or_moves"],
                    "final_score": r1["final_score"],
                    "walls_used_agent": r1["extra"]["walls_used_agent"],
                    "walls_used_opp": r1["extra"]["walls_used_opp"],
                    "search_nodes": r1["extra"]["search_nodes"],
                    "elapsed_ms": r1["extra"]["elapsed_ms"],
                    "determinism_hash": r1["determinism_hash"],
                    "actions_sha256": r1["extra"]["actions_sha256"],
                    "state_sha256": r1["extra"]["state_sha256"],
                    "verified_double_run": r1["verified_double_run"],
                }
            )
            print(
                f"[OK] {filename}: outcome={r1['extra']['outcome']} solved={r1['solved']} "
                f"plies={r1['frames_or_moves']} score={r1['final_score']} "
                f"walls={r1['extra']['walls_used_agent']}/{r1['extra']['walls_used_opp']} "
                f"nodes={r1['extra']['search_nodes']} ms={r1['extra']['elapsed_ms']} det=100%"
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE,
        "metric_label": METRIC_LABEL,
        "all_double_run_verified": all_det_ok,
        "total_runs": len(rows),
        "baseline_wins": sum(1 for r in rows if r["policy"] == "baseline" and r["solved"]),
        "tas_wins": sum(1 for r in rows if r["policy"] == "tas" and r["solved"]),
        "baseline_avg_score": round(
            sum(r["final_score"] for r in rows if r["policy"] == "baseline") / max(1, len(SCENARIOS)), 2
        ),
        "tas_avg_score": round(
            sum(r["final_score"] for r in rows if r["policy"] == "tas") / max(1, len(SCENARIOS)), 2
        ),
        "runs": rows,
    }
    Path(args.summary_out).write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(
        f"SUMMARY: baseline_wins={summary['baseline_wins']}/{len(SCENARIOS)} "
        f"(avg_score={summary['baseline_avg_score']}) | "
        f"tas_wins={summary['tas_wins']}/{len(SCENARIOS)} "
        f"(avg_score={summary['tas_avg_score']}) | det_ok={all_det_ok}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
