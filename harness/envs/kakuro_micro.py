#!/usr/bin/env python3
"""Self-contained deterministic Kakuro sum crossword puzzle environment."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import subprocess
from pathlib import Path
from typing import Any


def _build_from_solution(grid: list[list[int]]) -> dict[str, Any]:
    rows = len(grid)
    cols = len(grid[0])
    white = [[grid[r][c] > 0 for c in range(cols)] for r in range(rows)]
    runs: list[dict[str, Any]] = []

    # Across runs (length >= 2)
    for r in range(rows):
        c = 0
        while c < cols:
            if not white[r][c]:
                c += 1
                continue
            start = c
            while c < cols and white[r][c]:
                c += 1
            if c - start >= 2:
                cells = [[r, cc] for cc in range(start, c)]
                vals = [grid[r][cc] for cc in range(start, c)]
                assert len(vals) == len(set(vals)), f"Duplicate in across run row {r}"
                runs.append({"dir": "across", "sum": sum(vals), "cells": cells})

    # Down runs (length >= 2)
    for c in range(cols):
        r = 0
        while r < rows:
            if not white[r][c]:
                r += 1
                continue
            start = r
            while r < rows and white[r][c]:
                r += 1
            if r - start >= 2:
                cells = [[rr, c] for rr in range(start, r)]
                vals = [grid[rr][c] for rr in range(start, r)]
                assert len(vals) == len(set(vals)), f"Duplicate in down run col {c}"
                runs.append({"dir": "down", "sum": sum(vals), "cells": cells})

    return {"rows": rows, "cols": cols, "white": white, "runs": runs}


PUZZLES: dict[str, dict[str, Any]] = {
    "micro_4x4": _build_from_solution([
        [0, 3, 1, 0],
        [4, 2, 9, 8],
        [1, 5, 3, 7],
        [0, 9, 6, 0],
    ]),
    "micro_5x5": _build_from_solution([
        [0, 0, 4, 2, 0],
        [0, 7, 9, 1, 3],
        [8, 6, 1, 3, 2],
        [5, 2, 7, 9, 4],
        [0, 3, 2, 0, 0],
    ]),
}


def _evaluate_board(
    rows: int,
    cols: int,
    white: list[list[bool]],
    runs: list[dict[str, Any]],
    board: list[list[int]],
) -> tuple[bool, int, int]:
    """Return (solved, conflicts, filled_white_cells)."""
    filled = 0
    total_white = 0
    for r in range(rows):
        for c in range(cols):
            if white[r][c]:
                total_white += 1
                if board[r][c] != 0:
                    filled += 1

    conflicts = 0
    for run in runs:
        vals = [board[r][c] for r, c in run["cells"]]
        nz = [v for v in vals if v != 0]
        # Duplicate digits in a run
        conflicts += len(nz) - len(set(nz))
        s = sum(nz)
        target = run["sum"]
        if s > target:
            conflicts += 1
        elif len(nz) == len(vals) and s != target:
            conflicts += 1

    solved = (filled == total_white and conflicts == 0)
    return solved, conflicts, filled


class KakuroMicroEnv:
    """Pure-Python deterministic Kakuro environment."""

    game_id: str = "kakuro_micro"
    env_name: str = "KakuroMicroEnv"
    tick_rate_hz: float = 1.0
    metric_label: str = "final_score"
    higher_is_better: bool = True

    def __init__(self, level_id: str = "micro_4x4", seed: int = 42) -> None:
        self.level_id = level_id
        self.seed = seed
        self.rows = 0
        self.cols = 0
        self.white: list[list[bool]] = []
        self.runs: list[dict[str, Any]] = []
        self.board: list[list[int]] = []
        self.moves = 0
        self.conflicts = 0
        self.filled = 0
        self.solved = False
        self.reset(level_id=level_id, seed=seed)

    def reset(self, level_id: str = "micro_4x4", seed: int = 42) -> dict[str, Any]:
        if level_id not in PUZZLES:
            raise ValueError(f"Unknown level_id {level_id!r}")
        p = PUZZLES[level_id]
        self.level_id = level_id
        self.seed = int(seed)
        self.rows = int(p["rows"])
        self.cols = int(p["cols"])
        self.white = [row[:] for row in p["white"]]
        self.runs = [
            {"dir": r["dir"], "sum": r["sum"], "cells": [c[:] for c in r["cells"]]}
            for r in p["runs"]
        ]
        self.board = [[0 if self.white[r][c] else -1 for c in range(self.cols)] for r in range(self.rows)]
        self.moves = 0
        self._recompute()
        return self.snapshot()

    def _recompute(self) -> None:
        self.solved, self.conflicts, self.filled = _evaluate_board(
            self.rows, self.cols, self.white, self.runs, self.board
        )

    def step(self, action: list[int] | tuple[int, int, int]) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        r, c, val = int(action[0]), int(action[1]), int(action[2])
        if not (0 <= r < self.rows and 0 <= c < self.cols):
            raise ValueError(f"Out of bounds cell {(r, c)}")
        if not self.white[r][c]:
            raise ValueError(f"Cannot write to black cell {(r, c)}")
        if not (0 <= val <= 9):
            raise ValueError(f"Invalid digit {val}")
        self.board[r][c] = val
        self.moves += 1
        self._recompute()
        reward = 100.0 if self.solved else -float(self.conflicts) * 0.2
        return self.snapshot(), reward, self.solved, {
            "moves": self.moves,
            "conflicts": self.conflicts,
            "filled": self.filled,
            "solved": self.solved,
        }

    def score(self) -> float:
        if self.solved:
            return round(1000.0 - self.moves * 0.5, 4)
        return round(max(0.0, 150.0 + self.filled * 4.0 - self.conflicts * 20.0 - self.moves * 0.2), 4)

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "rows": self.rows,
            "cols": self.cols,
            "white": [row[:] for row in self.white],
            "board": [row[:] for row in self.board],
            "runs": self.runs,
            "moves": self.moves,
            "conflicts": self.conflicts,
            "filled": self.filled,
            "solved": self.solved,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = snap["level_id"]
        self.seed = snap["seed"]
        self.rows = snap["rows"]
        self.cols = snap["cols"]
        self.white = [row[:] for row in snap["white"]]
        self.board = [row[:] for row in snap["board"]]
        self.runs = [
            {"dir": r["dir"], "sum": r["sum"], "cells": [c[:] for c in r["cells"]]}
            for r in snap["runs"]
        ]
        self.moves = snap["moves"]
        self.conflicts = snap["conflicts"]
        self.filled = snap["filled"]
        self.solved = snap["solved"]

    def state_hash(self) -> str:
        payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
        return "sha256:" + hashlib.sha256(payload).hexdigest()


def run_greedy_baseline(level_id: str, seed: int) -> tuple[list[list[int]], dict[str, Any]]:
    """Naive first-fit digit baseline: picks smallest non-duplicate digit per cell without sum checking."""
    p = PUZZLES[level_id]
    rows, cols, white, runs = p["rows"], p["cols"], p["white"], p["runs"]
    cell_runs: dict[tuple[int, int], list[int]] = {}
    for ri, run in enumerate(runs):
        for r, c in run["cells"]:
            cell_runs.setdefault((r, c), []).append(ri)

    board = [[0 if white[r][c] else -1 for c in range(cols)] for r in range(rows)]
    actions: list[list[int]] = []
    for r in range(rows):
        for c in range(cols):
            if not white[r][c]:
                continue
            used = set()
            for ri in cell_runs.get((r, c), []):
                for rr, cc in runs[ri]["cells"]:
                    if board[rr][cc] > 0:
                        used.add(board[rr][cc])
            choice = 1
            for d in range(1, 10):
                if d not in used:
                    choice = d
                    break
            board[r][c] = choice
            actions.append([r, c, choice])
    return actions, {"strategy": "greedy_first_fit_no_sum_baseline"}


def _min_max_sum(k: int, avail: list[int]) -> tuple[int, int]:
    if k == 0:
        return 0, 0
    return sum(avail[:k]), sum(avail[-k:])


def run_constraint_backtrack_solver(level_id: str, seed: int) -> tuple[list[list[int]], dict[str, Any]]:
    """Exact MRV + sum-bound constraint backtracking solver."""
    p = PUZZLES[level_id]
    rows, cols, white, runs = p["rows"], p["cols"], p["white"], p["runs"]
    white_cells = [(r, c) for r in range(rows) for c in range(cols) if white[r][c]]
    cell_runs: dict[tuple[int, int], list[int]] = {cell: [] for cell in white_cells}
    for ri, run in enumerate(runs):
        for r, c in run["cells"]:
            cell_runs[(r, c)].append(ri)

    board = [[0 if white[r][c] else -1 for c in range(cols)] for r in range(rows)]
    stats = {"backtracks": 0, "nodes": 0}

    def run_domain(ri: int) -> list[int] | None:
        run = runs[ri]
        used = set()
        rem_sum = run["sum"]
        empty = 0
        for r, c in run["cells"]:
            v = board[r][c]
            if v > 0:
                if v in used:
                    return None
                used.add(v)
                rem_sum -= v
            else:
                empty += 1
        if rem_sum < 0:
            return None
        if empty == 0:
            return [] if rem_sum == 0 else None
        avail = [d for d in range(1, 10) if d not in used]
        if len(avail) < empty:
            return None
        lo, hi = _min_max_sum(empty, avail)
        if not (lo <= rem_sum <= hi):
            return None
        # Filter each digit d: after picking d, remaining (empty-1) digits must reach rem_sum - d
        allowed: list[int] = []
        for d in avail:
            rem_after = rem_sum - d
            if rem_after < 0:
                continue
            rest = [x for x in avail if x != d]
            lo2, hi2 = _min_max_sum(empty - 1, rest)
            if lo2 <= rem_after <= hi2:
                allowed.append(d)
        return allowed if allowed else None

    def pick_mrv() -> tuple[tuple[int, int] | None, list[int]]:
        best_cell: tuple[int, int] | None = None
        best_dom: list[int] = []
        for r, c in white_cells:
            if board[r][c] != 0:
                continue
            dom = set(range(1, 10))
            for ri in cell_runs[(r, c)]:
                rd = run_domain(ri)
                if rd is None:
                    return (r, c), []
                dom &= set(rd)
                if not dom:
                    return (r, c), []
            dlist = sorted(dom)
            if best_cell is None or len(dlist) < len(best_dom):
                best_cell = (r, c)
                best_dom = dlist
                if len(best_dom) == 1:
                    break
        return best_cell, best_dom

    def dfs() -> bool:
        stats["nodes"] += 1
        cell, dom = pick_mrv()
        if cell is None:
            ok, _, _ = _evaluate_board(rows, cols, white, runs, board)
            return ok
        if not dom:
            return False
        r, c = cell
        for d in dom:
            board[r][c] = d
            if dfs():
                return True
            stats["backtracks"] += 1
        board[r][c] = 0
        return False

    solved = dfs()
    actions: list[list[int]] = []
    if solved:
        for r, c in white_cells:
            actions.append([r, c, board[r][c]])
    return actions, {
        "strategy": "mrv_sum_bounds_backtracking",
        "solved_by_search": solved,
        "backtracks": stats["backtracks"],
        "nodes": stats["nodes"],
    }


def replay_once(level_id: str, seed: int, actions: list[list[int]]) -> dict[str, Any]:
    env = KakuroMicroEnv(level_id=level_id, seed=seed)
    for act in actions:
        env.step(act)
    return {
        "moves": env.moves,
        "conflicts": env.conflicts,
        "filled": env.filled,
        "solved": env.solved,
        "final_score": env.score(),
        "determinism_hash": env.state_hash(),
    }


def _get_commit_sha(root: Path) -> str:
    try:
        r = subprocess.run(["git", "rev-parse", "HEAD"], cwd=root, capture_output=True, text=True, timeout=5)
        if r.returncode == 0 and r.stdout.strip():
            return r.stdout.strip()
    except Exception:
        pass
    return "0000000000000000000000000000000000000000"


def main() -> int:
    root = Path(__file__).resolve().parent.parent.parent
    runs_dir = root / "submissions" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    commit_sha = _get_commit_sha(root)
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    t = KakuroMicroEnv("micro_4x4", 42)
    s0, h0 = t.snapshot(), t.state_hash()
    t.step([0, 1, 3])
    t.restore(s0)
    assert t.state_hash() == h0, "snapshot/restore mismatch"

    summary = []
    for level_id in PUZZLES:
        seed = 42
        for agent_id, fn in [
            ("greedy_first_fit_baseline", run_greedy_baseline),
            ("constraint_backtrack_solver", run_constraint_backtrack_solver),
        ]:
            actions, extra = fn(level_id, seed)
            r1 = replay_once(level_id, seed, actions)
            r2 = replay_once(level_id, seed, actions)
            assert r1 == r2, f"Non-deterministic {level_id}/{agent_id}"
            rec = {
                "schema_version": "1.0",
                "game_id": KakuroMicroEnv.game_id,
                "env_name": KakuroMicroEnv.env_name,
                "commit_sha": commit_sha,
                "level_id": level_id,
                "agent_id": agent_id,
                "rng_seed": seed,
                "tick_rate_hz": KakuroMicroEnv.tick_rate_hz,
                "actions": actions,
                "moves": r1["moves"],
                "conflicts": r1["conflicts"],
                "filled": r1["filled"],
                "solved": r1["solved"],
                "final_score": r1["final_score"],
                "frames_or_moves": r1["moves"],
                "metric_label": KakuroMicroEnv.metric_label,
                "higher_is_better": KakuroMicroEnv.higher_is_better,
                "determinism_hash": r1["determinism_hash"],
                "verified_double_run": True,
                "verified_at": now_iso,
                "extra": extra,
            }
            out = runs_dir / f"batchh_kakuro_micro_{level_id}_{agent_id}.json"
            out.write_text(json.dumps(rec, indent=2) + "\n", encoding="utf-8")
            summary.append({
                "file": str(out.relative_to(root)),
                "level_id": level_id,
                "agent_id": agent_id,
                "moves": r1["moves"],
                "conflicts": r1["conflicts"],
                "filled": r1["filled"],
                "solved": r1["solved"],
                "final_score": r1["final_score"],
                "hash": r1["determinism_hash"],
            })
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
