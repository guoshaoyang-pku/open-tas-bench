#!/usr/bin/env python3
"""Open-TAS-Bench adapter for dgomes/ia-rush (Rush Hour 6x6, Python MIT).

Imports unmodified upstream common.py (Coordinates, Map, MapException) and
evaluates 8 diverse deterministic 6x6 puzzles across two deterministic policies:
  - baseline_bounded_dfs: bounded DFS (max_depth=14, node_budget=4000)
  - tas_astar_optimal: admissible A* optimal solver (node_budget=120000)

Usage:
  python3 adapter.py --out-dir <runs_dir> --summary-out <summary.json>
"""
from __future__ import annotations

import argparse
import hashlib
import heapq
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, FrozenSet, List, Tuple

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from upstream.common import Coordinates, Map, MapException  # noqa: E402

GAME_ID = "ext_py_ia_rush"
UPSTREAM_REPO = "dgomes/ia-rush"
UPSTREAM_URL = "https://github.com/dgomes/ia-rush"
COMMIT_SHA = "2e3188a9cb30126d9a07b89cc2673bd9837fc191"
LICENSE_NAME = "MIT"
GRID_SIZE = 6
METRIC_LABEL = "clear_efficiency_score"
DFS_MAX_DEPTH = 14
DFS_NODE_BUDGET = 4000
ASTAR_NODE_BUDGET = 120000

DIR_DELTAS: Dict[str, Tuple[int, int]] = {
    "L": (-1, 0),
    "R": (1, 0),
    "U": (0, -1),
    "D": (0, 1),
}

# 8 diverse deterministic 6x6 Rush Hour puzzles (mix of crafted & upstream levels.txt).
PUZZLES: List[Dict[str, object]] = [
    {
        "puzzle_id": "p01_easy_single_gate",
        "tier": "easy",
        "source": "crafted",
        "description": "Single vertical blocker B in front of player car A on row 2",
        "grid": "oooooooooBoooAABoooooooooooooooooooo",
    },
    {
        "puzzle_id": "p02_easy_wall_corridor",
        "tier": "easy",
        "source": "crafted",
        "description": "Compact corridor with fixed wall tile x and three vertical cars",
        "grid": "ooxooooooBoooAABoCoooDoCoooDoooooooo",
    },
    {
        "puzzle_id": "p03_easy_double_gate",
        "tier": "easy",
        "source": "crafted",
        "description": "Two coupled gates blocking row 2 with horizontal slider overhead",
        "grid": "ooooooooBoooAABCoDoooCoDoooooooooooo",
    },
    {
        "puzzle_id": "p04_med_upstream_l01",
        "tier": "medium",
        "source": "upstream levels.txt #1",
        "description": "Upstream level 1 with two fixed wall tiles x and tight 10-move clearance",
        "grid": "BBBCCoooHIooAAHIooGDDooxGooooooooxoo",
    },
    {
        "puzzle_id": "p05_hard_upstream_l07",
        "tier": "hard",
        "source": "upstream levels.txt #7",
        "description": "Upstream level 7 with wall tile x and dense interlocking trucks",
        "grid": "ooJBBBxoJKoLHAAKoLHDDEELHIFFoooIGGoo",
    },
    {
        "puzzle_id": "p06_hard_upstream_l04",
        "tier": "hard",
        "source": "upstream levels.txt #4",
        "description": "Upstream level 4 with no walls and long vertical-truck shuffle",
        "grid": "EoBBBoEooGIJEAAGIJCCCHIJooFHooooFDDo",
    },
    {
        "puzzle_id": "p07_expert_upstream_l02",
        "tier": "expert",
        "source": "upstream levels.txt #2",
        "description": "Upstream level 2 with two bottom-row walls and 68-move optimal chain",
        "grid": "ooKBBNCCKLoNJAALooJDDMEEFFFMoooxHHox",
    },
    {
        "puzzle_id": "p08_expert_upstream_l08",
        "tier": "expert",
        "source": "upstream levels.txt #8",
        "description": "Upstream level 8 with bottom wall tile and 76-move optimal solution",
        "grid": "BBCCCJooHooJooHAAJGoHIDDGEEIoooooxoo",
    },
]

PieceState = Tuple[Tuple[str, bool, int, int, int], ...]


def sha256_prefixed(payload: str) -> str:
    return "sha256:" + hashlib.sha256(payload.encode("utf-8")).hexdigest()


def format_board(grid: str) -> str:
    return "\n".join(grid[r * GRID_SIZE : (r + 1) * GRID_SIZE] for r in range(GRID_SIZE))


def map_grid_str(m: Map) -> str:
    return "".join("".join(row) for row in m.grid)


def make_map_string(grid: str) -> str:
    pieces = sorted({c for c in grid if c not in (Map.empty_tile, Map.wall_tile)})
    return f"{len(pieces)} {grid} 0"


def parse_pieces(m: Map) -> Tuple[PieceState, FrozenSet[Tuple[int, int]]]:
    coords_by_piece: Dict[str, List[Tuple[int, int]]] = {}
    walls: List[Tuple[int, int]] = []
    for x, y, val in m.coordinates:
        if val == Map.wall_tile:
            walls.append((x, y))
        else:
            coords_by_piece.setdefault(val, []).append((x, y))
    pieces = []
    for p in sorted(coords_by_piece):
        cs = sorted(coords_by_piece[p], key=lambda t: (t[1], t[0]))
        horiz = (cs[0][1] == cs[-1][1]) if len(cs) > 1 else True
        pieces.append((p, horiz, cs[0][0], cs[0][1], len(cs)))
    return tuple(pieces), frozenset(walls)


def render_grid(pieces: PieceState, walls: FrozenSet[Tuple[int, int]]) -> str:
    g = [Map.empty_tile] * (GRID_SIZE * GRID_SIZE)
    for wx, wy in walls:
        g[wy * GRID_SIZE + wx] = Map.wall_tile
    for p, horiz, x, y, ln in pieces:
        for i in range(ln):
            nx = x + (i if horiz else 0)
            ny = y + (0 if horiz else i)
            g[ny * GRID_SIZE + nx] = p
    return "".join(g)


def get_neighbors(pieces: PieceState, walls: FrozenSet[Tuple[int, int]]) -> List[Tuple[str, PieceState]]:
    g = render_grid(pieces, walls)
    out: List[Tuple[str, PieceState]] = []
    for idx, (p, horiz, x, y, ln) in enumerate(pieces):
        if horiz:
            if x > 0 and g[y * GRID_SIZE + (x - 1)] == Map.empty_tile:
                np = list(pieces)
                np[idx] = (p, horiz, x - 1, y, ln)
                out.append((f"{p}:L", tuple(np)))
            if x + ln < GRID_SIZE and g[y * GRID_SIZE + (x + ln)] == Map.empty_tile:
                np = list(pieces)
                np[idx] = (p, horiz, x + 1, y, ln)
                out.append((f"{p}:R", tuple(np)))
        else:
            if y > 0 and g[(y - 1) * GRID_SIZE + x] == Map.empty_tile:
                np = list(pieces)
                np[idx] = (p, horiz, x, y - 1, ln)
                out.append((f"{p}:U", tuple(np)))
            if y + ln < GRID_SIZE and g[(y + ln) * GRID_SIZE + x] == Map.empty_tile:
                np = list(pieces)
                np[idx] = (p, horiz, x, y + 1, ln)
                out.append((f"{p}:D", tuple(np)))
    return out


def is_win_state(pieces: PieceState) -> bool:
    for p, horiz, x, y, ln in pieces:
        if p == Map.player_car:
            return (x + ln - 1) == GRID_SIZE - 1
    return False


def heuristic(pieces: PieceState, walls: FrozenSet[Tuple[int, int]]) -> int:
    """Strictly admissible heuristic:
    distance of A's front to exit column + distinct movable pieces blocking A's row.
    """
    g = render_grid(pieces, walls)
    ax, ay, aln = 0, 0, 0
    for p, horiz, x, y, ln in pieces:
        if p == Map.player_car:
            ax, ay, aln = x, y, ln
            break
    dist = (GRID_SIZE - 1) - (ax + aln - 1)
    blockers = set()
    for cx in range(ax + aln, GRID_SIZE):
        c = g[ay * GRID_SIZE + cx]
        if c not in (Map.empty_tile, Map.wall_tile):
            blockers.add(c)
    return dist + len(blockers)


def solve_baseline_bounded_dfs(map_obj: Map) -> Tuple[bool, List[str], int, bool]:
    start, walls = parse_pieces(map_obj)
    stack: List[Tuple[PieceState, List[str], FrozenSet[PieceState]]] = [
        (start, [], frozenset((start,)))
    ]
    expanded = 0
    while stack and expanded < DFS_NODE_BUDGET:
        st, path, vis = stack.pop()
        expanded += 1
        if is_win_state(st):
            return True, path, expanded, False
        if len(path) >= DFS_MAX_DEPTH:
            continue
        for act, nxt in reversed(get_neighbors(st, walls)):
            if nxt not in vis:
                stack.append((nxt, path + [act], vis | {nxt}))
    budget_hit = expanded >= DFS_NODE_BUDGET
    return False, [], expanded, budget_hit


def solve_tas_astar_optimal(map_obj: Map) -> Tuple[bool, List[str], int, bool]:
    start, walls = parse_pieces(map_obj)
    tie = 0
    h0 = heuristic(start, walls)
    pq: List[Tuple[int, int, int, int, PieceState, List[str]]] = [(h0, h0, 0, tie, start, [])]
    best: Dict[PieceState, int] = {start: 0}
    expanded = 0
    while pq and expanded < ASTAR_NODE_BUDGET:
        _f, _h, g, _t, st, path = heapq.heappop(pq)
        if g > best.get(st, 10**9):
            continue
        expanded += 1
        if is_win_state(st):
            return True, path, expanded, False
        for act, nxt in get_neighbors(st, walls):
            ng = g + 1
            if ng < best.get(nxt, 10**9):
                best[nxt] = ng
                nh = heuristic(nxt, walls)
                tie += 1
                heapq.heappush(pq, (ng + nh, nh, ng, tie, nxt, path + [act]))
    budget_hit = expanded >= ASTAR_NODE_BUDGET
    return False, [], expanded, budget_hit


def verify_actions_on_upstream_map(map_str: str, actions: List[str], expect_solved: bool) -> Tuple[bool, str]:
    m = Map(map_str)
    for act in actions:
        piece, dcode = act.split(":")
        dx, dy = DIR_DELTAS[dcode]
        m.move(piece, Coordinates(dx, dy))
    won = m.test_win()
    if expect_solved and not won:
        raise AssertionError("Upstream Map.test_win() returned False on claimed solution")
    if not expect_solved and won:
        raise AssertionError("Upstream Map.test_win() returned True on unsolved run")
    return won, map_grid_str(m)


def run_once(puzzle: Dict[str, object], agent_id: str) -> Dict[str, object]:
    grid = str(puzzle["grid"])
    map_str = make_map_string(grid)
    m = Map(map_str)
    t0 = time.perf_counter()
    if agent_id == "baseline_bounded_dfs":
        solved, actions, nodes_expanded, budget_exceeded = solve_baseline_bounded_dfs(m)
        max_depth = DFS_MAX_DEPTH
        node_budget = DFS_NODE_BUDGET
    elif agent_id == "tas_astar_optimal":
        solved, actions, nodes_expanded, budget_exceeded = solve_tas_astar_optimal(m)
        max_depth = 0
        node_budget = ASTAR_NODE_BUDGET
    else:
        raise ValueError(f"Unknown agent_id: {agent_id}")
    elapsed_ms = (time.perf_counter() - t0) * 1000.0

    verified_win, final_grid = verify_actions_on_upstream_map(map_str, actions, solved)
    moves = len(actions)
    final_score = round(max(0.0, 100.0 - moves), 2) if solved else 0.0

    actions_payload = json.dumps(actions, separators=(",", ":"), ensure_ascii=True)
    state_payload = json.dumps(
        {
            "initial_grid": grid,
            "final_grid": final_grid,
            "solved": solved,
            "moves": moves,
            "nodes_expanded": nodes_expanded,
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    actions_sha256 = sha256_prefixed(actions_payload)
    state_sha256 = sha256_prefixed(state_payload)
    det_payload = json.dumps(
        {
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "puzzle_id": puzzle["puzzle_id"],
            "agent_id": agent_id,
            "solved": solved,
            "final_score": final_score,
            "frames_or_moves": moves,
            "actions_sha256": actions_sha256,
            "state_sha256": state_sha256,
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    determinism_hash = sha256_prefixed(det_payload)
    return {
        "solved": solved,
        "verified_solution": verified_win,
        "actions": actions,
        "moves": moves,
        "final_score": final_score,
        "nodes_expanded": nodes_expanded,
        "budget_exceeded": budget_exceeded,
        "max_depth": max_depth,
        "node_budget": node_budget,
        "initial_grid": grid,
        "final_grid": final_grid,
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
        "determinism_hash": determinism_hash,
        "elapsed_ms": round(elapsed_ms, 3),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Run ext_py_ia_rush benchmark with double-run verification.")
    parser.add_argument("--out-dir", type=Path, required=True, help="Directory for replay JSON outputs.")
    parser.add_argument("--summary-out", type=Path, required=True, help="Path for summary.json.")
    args = parser.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    args.summary_out.parent.mkdir(parents=True, exist_ok=True)

    agents = ["baseline_bounded_dfs", "tas_astar_optimal"]
    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    records = []

    for puzzle in PUZZLES:
        puzzle_id = str(puzzle["puzzle_id"])
        grid = str(puzzle["grid"])
        num_pieces = len({c for c in grid if c not in (Map.empty_tile, Map.wall_tile)})
        has_walls = Map.wall_tile in grid
        for agent_id in agents:
            r1 = run_once(puzzle, agent_id)
            r2 = run_once(puzzle, agent_id)
            for field in ("determinism_hash", "actions_sha256", "state_sha256", "solved", "final_score", "moves"):
                if r1[field] != r2[field]:
                    raise RuntimeError(
                        f"Double-run mismatch for {puzzle_id}__{agent_id} on {field}: {r1[field]!r} != {r2[field]!r}"
                    )

            status = "SOLVED" if r1["solved"] else ("BUDGET_EXCEEDED" if r1["budget_exceeded"] else "UNSOLVED")
            level_id = f"{puzzle_id}__{agent_id}"
            replay_name = f"{GAME_ID}_{puzzle_id}_{agent_id}.json"
            replay_path = args.out_dir / replay_name

            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": level_id,
                "rng_seed": 0,
                "tick_rate_hz": 0,
                "final_score": r1["final_score"],
                "frames_or_moves": r1["moves"],
                "metric_label": METRIC_LABEL,
                "higher_is_better": True,
                "solved": r1["solved"],
                "is_cleared": r1["solved"],
                "determinism_hash": r1["determinism_hash"],
                "agent_id": agent_id,
                "verified_at": verified_at,
                "verified_double_run": True,
                "notes": (
                    f"{UPSTREAM_REPO} {puzzle_id} ({num_pieces} pieces, walls={int(has_walls)}, tier={puzzle['tier']}). "
                    f"Mode={agent_id}; status={status}; moves={r1['moves']}; nodes_expanded={r1['nodes_expanded']}; "
                    f"budget={r1['node_budget']}."
                ),
                "actions": r1["actions"],
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_url": UPSTREAM_URL,
                    "license": LICENSE_NAME,
                    "puzzle_id": puzzle_id,
                    "tier": puzzle["tier"],
                    "source": puzzle["source"],
                    "description": puzzle["description"],
                    "num_pieces": num_pieces,
                    "has_walls": has_walls,
                    "solver_mode": agent_id,
                    "status": status,
                    "solved": r1["solved"],
                    "is_cleared": r1["solved"],
                    "verified_solution": r1["verified_solution"],
                    "budget_exceeded": r1["budget_exceeded"],
                    "max_depth": r1["max_depth"],
                    "node_budget": r1["node_budget"],
                    "moves": r1["moves"],
                    "clear_efficiency_score": r1["final_score"],
                    "nodes_expanded": r1["nodes_expanded"],
                    "elapsed_ms_run1": r1["elapsed_ms"],
                    "elapsed_ms_run2": r2["elapsed_ms"],
                    "actions_sha256": r1["actions_sha256"],
                    "state_sha256": r1["state_sha256"],
                    "initial_board": format_board(r1["initial_grid"]),
                    "final_board": format_board(r1["final_grid"]),
                },
            }
            replay_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
            records.append(
                {
                    "filename": replay_name,
                    "puzzle_id": puzzle_id,
                    "tier": puzzle["tier"],
                    "num_pieces": num_pieces,
                    "has_walls": has_walls,
                    "agent_id": agent_id,
                    "status": status,
                    "solved": r1["solved"],
                    "moves": r1["moves"],
                    "final_score": r1["final_score"],
                    "nodes_expanded": r1["nodes_expanded"],
                    "elapsed_ms_run1": r1["elapsed_ms"],
                    "elapsed_ms_run2": r2["elapsed_ms"],
                    "determinism_hash": r1["determinism_hash"],
                    "actions_sha256": r1["actions_sha256"],
                    "state_sha256": r1["state_sha256"],
                }
            )

    baseline_solved = sum(1 for r in records if r["agent_id"] == "baseline_bounded_dfs" and r["solved"])
    tas_solved = sum(1 for r in records if r["agent_id"] == "tas_astar_optimal" and r["solved"])
    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE_NAME,
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "verified_at": verified_at,
        "total_puzzles": len(PUZZLES),
        "total_runs": len(records),
        "double_run_matches": len(records),
        "baseline_solved": baseline_solved,
        "tas_solved": tas_solved,
        "total_solved": baseline_solved + tas_solved,
        "runs": records,
    }
    args.summary_out.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"OK: {len(records)} runs verified (double-run 100% match). Solved: baseline={baseline_solved}/{len(PUZZLES)}, tas={tas_solved}/{len(PUZZLES)}, total={baseline_solved + tas_solved}/{len(records)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
