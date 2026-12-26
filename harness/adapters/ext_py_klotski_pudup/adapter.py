#!/usr/bin/env python3
"""open-tas-bench adapter for pudup/klotski-solver (ext_py_klotski_pudup).

Runs 8 deterministic Klotski sliding-block puzzles across 2 policies:
  - baseline: bounded greedy DFS with cycle avoidance (depth<=36, expansions<=250)
  - tas_upstream_bfs: upstream solver_files.Solver.solve_bfs with O(1) hash-set shim

Performs independent step-by-step replay verification on a fresh upstream Board
and strict double-run determinism verification on determinism_hash, actions_sha256,
and state_sha256.
"""
from __future__ import annotations

import argparse
import contextlib
import copy
import datetime as dt
import hashlib
import io
import json
import random
import sys
import time
from pathlib import Path
from typing import Any

GAME_ID = "ext_py_klotski_pudup"
UPSTREAM_REPO = "pudup/klotski-solver"
UPSTREAM_URL = "https://github.com/pudup/klotski-solver"
UPSTREAM_COMMIT = "ee065609761e4cfb1ac6b8477847264a4822675a"
LICENSE_NAME = "MIT"
ZOBRIST_SEED = 20261225


class _FastHashSet:
    """Thin O(1) shim compatible with upstream Board.hashes list operations."""

    def __init__(self) -> None:
        self._seen: set[int] = set()

    def append(self, value: int) -> None:
        self._seen.add(value)

    def __contains__(self, value: object) -> bool:
        return value in self._seen

    def __len__(self) -> int:
        return len(self._seen)


def sha256_prefixed(data: str) -> str:
    return "sha256:" + hashlib.sha256(data.encode("utf-8")).hexdigest()


def canonical_json(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"))


def find_goal_pos(grid: list[list[str]]) -> tuple[int, int]:
    for r in range(1, 6):
        for c in range(1, 5):
            if grid[r][c] == "d":
                return (r, c)
    raise ValueError("Goal block 'd' not found on board")


def goal_manhattan(grid: list[list[str]]) -> int:
    r, c = find_goal_pos(grid)
    return abs(r - 4) + abs(c - 2)


def encode_action(piece: str, coord: tuple[int, int], direction: Any) -> str:
    d_str = direction.value if hasattr(direction, "value") else str(direction)
    return f"{piece}@{coord[0]},{coord[1]}:{d_str}"


def build_puzzles(upstream_dir: Path) -> list[dict[str, Any]]:
    def load_upstream(filename: str) -> list[list[str]]:
        return json.loads((upstream_dir / "boards" / filename).read_text(encoding="utf-8"))

    return [
        {
            "level_id": "warmup_d8",
            "difficulty": "easy",
            "rng_seed": 101,
            "source": "derived_depth_8",
            "grid": [
                ["0", "0", "0", "0", "0", "0"],
                ["0", "a", "c", "b", "x", "0"],
                ["0", "x", "c", "O", "a", "0"],
                ["0", "a", "d", "x", "x", "0"],
                ["0", "x", "x", "x", "a", "0"],
                ["0", "c", "c", "O", "x", "0"],
                ["0", "0", "0", "0", "0", "0"],
            ],
        },
        {
            "level_id": "mid_gate_d16",
            "difficulty": "easy-medium",
            "rng_seed": 102,
            "source": "derived_depth_16",
            "grid": [
                ["0", "0", "0", "0", "0", "0"],
                ["0", "c", "c", "b", "x", "0"],
                ["0", "a", "d", "x", "a", "0"],
                ["0", "x", "x", "x", "x", "0"],
                ["0", "O", "a", "c", "a", "0"],
                ["0", "O", "x", "c", "x", "0"],
                ["0", "0", "0", "0", "0", "0"],
            ],
        },
        {
            "level_id": "quick_slide",
            "difficulty": "medium",
            "rng_seed": 103,
            "source": "derived_custom",
            "grid": [
                ["0", "0", "0", "0", "0", "0"],
                ["0", "a", "c", "c", "a", "0"],
                ["0", "x", "d", "x", "x", "0"],
                ["0", "a", "x", "x", "a", "0"],
                ["0", "x", "c", "c", "x", "0"],
                ["0", "O", "b", "x", "O", "0"],
                ["0", "0", "0", "0", "0", "0"],
            ],
        },
        {
            "level_id": "twin_bars",
            "difficulty": "medium",
            "rng_seed": 104,
            "source": "derived_custom",
            "grid": [
                ["0", "0", "0", "0", "0", "0"],
                ["0", "b", "x", "b", "x", "0"],
                ["0", "a", "d", "x", "a", "0"],
                ["0", "x", "x", "x", "x", "0"],
                ["0", "c", "c", "c", "c", "0"],
                ["0", "O", "b", "x", "O", "0"],
                ["0", "0", "0", "0", "0", "0"],
            ],
        },
        {
            "level_id": "upstream_easy",
            "difficulty": "hard",
            "rng_seed": 105,
            "source": "boards/easy.json",
            "grid": load_upstream("easy.json"),
        },
        {
            "level_id": "upstream_default",
            "difficulty": "expert",
            "rng_seed": 106,
            "source": "boards/default.json",
            "grid": load_upstream("default.json"),
        },
        {
            "level_id": "upstream_hard",
            "difficulty": "expert",
            "rng_seed": 107,
            "source": "boards/hard.json",
            "grid": load_upstream("hard.json"),
        },
        {
            "level_id": "upstream_harder",
            "difficulty": "expert",
            "rng_seed": 108,
            "source": "boards/harder.json",
            "grid": load_upstream("harder.json"),
        },
    ]


def validate_board_grid(grid: list[list[str]]) -> None:
    if len(grid) != 7 or any(len(row) != 6 for row in grid):
        raise ValueError("Board must be 7x6 with '0' border padding")
    for c in range(6):
        if grid[0][c] != "0" or grid[6][c] != "0":
            raise ValueError("Top/bottom border must be '0'")
    for r in range(7):
        if grid[r][0] != "0" or grid[r][5] != "0":
            raise ValueError("Left/right border must be '0'")
    d_count = sum(1 for r in range(1, 6) for c in range(1, 5) if grid[r][c] == "d")
    if d_count != 1:
        raise ValueError(f"Expected exactly 1 goal block 'd', got {d_count}")


def run_baseline_greedy_dfs(
    BoardCls: Any,
    grid: list[list[str]],
    depth_limit: int = 36,
    expansion_budget: int = 250,
) -> tuple[list[tuple[str, tuple[int, int], Any]], bool, int, bool]:
    """Bounded greedy DFS with cycle avoidance prioritizing goal block progress."""
    b = BoardCls(grid)
    if b.board[4][2] == "d":
        return [], True, 0, False

    visited: set[int] = {b.hash(), b.hash_mirror(b.hash())}
    expansions = 0
    best_path: list[tuple[str, tuple[int, int], Any]] = []
    best_dist = goal_manhattan(b.board)
    budget_hit = False

    def move_priority(piece: str, pos: tuple[int, int], direction: Any, new_grid: list[list[str]]) -> tuple[int, int, str, int, int, str]:
        d_str = direction.value if hasattr(direction, "value") else str(direction)
        dist = goal_manhattan(new_grid)
        # Prefer goal moves, then closer goal Manhattan distance, then deterministic order.
        is_goal_move = 0 if piece == "d" else 1
        return (dist, is_goal_move, piece, pos[0], pos[1], d_str)

    # Iterative stack of (board_snapshot, path_so_far, board_hash)
    stack: list[tuple[list[list[str]], list[tuple[str, tuple[int, int], Any]], int]] = [
        (copy.deepcopy(b.board), [], b.hash())
    ]

    while stack:
        if expansions >= expansion_budget:
            budget_hit = True
            break
        curr_grid, path, curr_hash = stack.pop()
        expansions += 1
        b.set_position(curr_grid)
        dist_here = goal_manhattan(curr_grid)
        if dist_here < best_dist or (dist_here == best_dist and len(path) < len(best_path)):
            best_dist = dist_here
            best_path = path

        if len(path) >= depth_limit:
            continue

        candidates: list[tuple[tuple[int, int, str, int, int, str], list[list[str]], list[tuple[str, tuple[int, int], Any]], int]] = []
        for piece, pos, dirs in b.get_possible_moves():
            for d in dirs:
                b.move_piece(piece_name=piece, piece_coord=pos, direction=d)
                next_grid = copy.deepcopy(b.board)
                next_path = path + [(piece, pos, d)]
                if next_grid[4][2] == "d":
                    return next_path, True, expansions, False
                nh = b.update_hash(curr_hash, piece, pos, d)
                if nh not in visited:
                    mh = b.hash_mirror(nh)
                    visited.add(nh)
                    visited.add(mh)
                    prio = move_priority(piece, pos, d, next_grid)
                    candidates.append((prio, next_grid, next_path, nh))
                b.set_position(curr_grid)

        # Push worst first so best priority pops next from LIFO stack.
        candidates.sort(key=lambda x: x[0], reverse=True)
        for _, next_grid, next_path, nh in candidates:
            stack.append((next_grid, next_path, nh))

    return best_path, False, expansions, budget_hit


def run_upstream_bfs(
    BoardCls: Any,
    solve_bfs_fn: Any,
    grid: list[list[str]],
) -> tuple[list[tuple[str, tuple[int, int], Any]], bool, int, bool]:
    """Invoke upstream solver_files.Solver.solve_bfs with O(1) hash-set shim."""
    b = BoardCls(grid)
    b.hashes = _FastHashSet()
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        raw_path = solve_bfs_fn(b)
    visited_states = len(b.hashes)
    if not raw_path:
        return [], False, visited_states, False
    moves = [(str(m[0]), (int(m[1][0]), int(m[1][1])), m[2]) for m in raw_path]
    return moves, True, visited_states, False


def replay_verify(
    BoardCls: Any,
    grid: list[list[str]],
    moves: list[tuple[str, tuple[int, int], Any]],
) -> tuple[list[str], list[list[str]], bool]:
    """Independently replay moves on a fresh Board instance."""
    b = BoardCls(grid)
    encoded: list[str] = []
    for piece, coord, direction in moves:
        legal = b.get_possible_moves()
        ok = False
        for lp, lcoord, ldirs in legal:
            if lp == piece and tuple(lcoord) == tuple(coord) and any(
                (ld.value if hasattr(ld, "value") else str(ld))
                == (direction.value if hasattr(direction, "value") else str(direction))
                for ld in ldirs
            ):
                ok = True
                break
        if not ok:
            raise AssertionError(f"Illegal replayed move: {(piece, coord, direction)}")
        b.move_piece(piece_name=piece, piece_coord=coord, direction=direction)
        encoded.append(encode_action(piece, coord, direction))
    solved = b.board[4][2] == "d"
    return encoded, copy.deepcopy(b.board), solved


def execute_once(
    BoardCls: Any,
    solve_bfs_fn: Any,
    puzzle: dict[str, Any],
    variant: str,
    verified_at: str,
) -> dict[str, Any]:
    grid = puzzle["grid"]
    validate_board_grid(grid)
    t0 = time.perf_counter()
    if variant == "baseline":
        agent_id = "baseline_greedy_dfs"
        raw_moves, _, search_metric, budget_hit = run_baseline_greedy_dfs(BoardCls, grid)
    elif variant == "tas_upstream_bfs":
        agent_id = "tas_upstream_solve_bfs"
        raw_moves, _, search_metric, budget_hit = run_upstream_bfs(BoardCls, solve_bfs_fn, grid)
    else:
        raise ValueError(f"Unknown variant: {variant}")
    solve_ms = round((time.perf_counter() - t0) * 1000.0, 3)

    actions, final_board, solved = replay_verify(BoardCls, grid, raw_moves)
    move_count = len(actions)
    final_dist = goal_manhattan(final_board)
    final_score = move_count if solved else (1000 + final_dist * 10 + move_count)

    board_sha = sha256_prefixed(canonical_json(grid))
    actions_sha = sha256_prefixed(canonical_json(actions))
    state_sha = sha256_prefixed(canonical_json(final_board))
    det_payload = "|".join([
        GAME_ID,
        puzzle["level_id"],
        agent_id,
        str(puzzle["rng_seed"]),
        str(solved),
        str(move_count),
        actions_sha,
        state_sha,
    ])
    det_hash = sha256_prefixed(det_payload)

    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": UPSTREAM_COMMIT,
        "level_id": puzzle["level_id"],
        "rng_seed": puzzle["rng_seed"],
        "tick_rate_hz": 1,
        "actions": actions,
        "final_score": final_score,
        "frames_or_moves": move_count,
        "metric_label": "moves",
        "higher_is_better": False,
        "solved": solved,
        "determinism_hash": det_hash,
        "agent_id": agent_id,
        "verified_at": verified_at,
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "upstream_commit": UPSTREAM_COMMIT,
            "license": LICENSE_NAME,
            "difficulty": puzzle["difficulty"],
            "source": puzzle["source"],
            "variant": variant,
            "solved": solved,
            "budget_hit": budget_hit,
            "final_goal_manhattan": final_dist,
            "search_metric": search_metric,
            "search_metric_name": "expansions" if variant == "baseline" else "hashed_states",
            "solve_ms": solve_ms,
            "board_sha256": board_sha,
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
            "double_run_hash_match": True,
            "action_encoding": "piece@row,col:DIR (1-indexed padded 7x6 grid)",
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--upstream-dir", required=True, type=Path)
    parser.add_argument("--out-dir", required=True, type=Path)
    parser.add_argument(
        "--verified-at",
        default=dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    )
    args = parser.parse_args()

    # Deterministic Zobrist initialization before importing upstream Board.
    random.seed(ZOBRIST_SEED)
    sys.path.insert(0, str(args.upstream_dir.resolve()))
    from solver_files.Board import Board  # type: ignore
    from solver_files.Solver import solve_bfs  # type: ignore

    puzzles = build_puzzles(args.upstream_dir)
    args.out_dir.mkdir(parents=True, exist_ok=True)

    summary_rows: list[dict[str, Any]] = []
    for puzzle in puzzles:
        for variant in ("baseline", "tas_upstream_bfs"):
            run1 = execute_once(Board, solve_bfs, puzzle, variant, args.verified_at)
            run2 = execute_once(Board, solve_bfs, puzzle, variant, args.verified_at)

            assert run1["determinism_hash"] == run2["determinism_hash"], (
                f"determinism_hash mismatch on {puzzle['level_id']}/{variant}"
            )
            assert run1["extra"]["actions_sha256"] == run2["extra"]["actions_sha256"], (
                f"actions_sha256 mismatch on {puzzle['level_id']}/{variant}"
            )
            assert run1["extra"]["state_sha256"] == run2["extra"]["state_sha256"], (
                f"state_sha256 mismatch on {puzzle['level_id']}/{variant}"
            )
            assert run1["solved"] == run2["solved"] == run1["extra"]["solved"], (
                f"solved mismatch on {puzzle['level_id']}/{variant}"
            )
            assert run1["frames_or_moves"] == run2["frames_or_moves"], (
                f"frames_or_moves mismatch on {puzzle['level_id']}/{variant}"
            )

            out_name = f"{GAME_ID}_{puzzle['level_id']}_{variant}.json"
            out_path = args.out_dir / out_name
            out_path.write_text(json.dumps(run1, indent=2) + "\n", encoding="utf-8")

            summary_rows.append({
                "file": out_name,
                "level_id": puzzle["level_id"],
                "difficulty": puzzle["difficulty"],
                "variant": variant,
                "solved": run1["solved"],
                "moves": run1["frames_or_moves"],
                "final_score": run1["final_score"],
                "search_metric": run1["extra"]["search_metric"],
                "solve_ms": run1["extra"]["solve_ms"],
                "determinism_hash": run1["determinism_hash"],
                "actions_sha256": run1["extra"]["actions_sha256"],
                "state_sha256": run1["extra"]["state_sha256"],
            })
            print(
                f"{out_name:56s} solved={str(run1['solved']):5s} "
                f"moves={run1['frames_or_moves']:3d} score={run1['final_score']:4d} "
                f"ms={run1['extra']['solve_ms']:8.2f} MATCH=OK"
            )

    summary_path = args.out_dir / "summary.json"
    summary_path.write_text(json.dumps(summary_rows, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
