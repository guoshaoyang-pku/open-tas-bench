#!/usr/bin/env python3
"""Self-contained deterministic 9x9 Sudoku environment, solvers, and verifier."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import subprocess
from pathlib import Path
from typing import Any

PUZZLES: dict[str, str] = {
    "easy_9x9": (
        "530070000"
        "600195000"
        "098000060"
        "800060003"
        "400803001"
        "700020006"
        "060000280"
        "000419005"
        "000080079"
    ),
    "hard_9x9": (
        "800000000"
        "003600000"
        "070090200"
        "050007000"
        "000045700"
        "000100030"
        "001000068"
        "008500010"
        "090000400"
    ),
}


def _parse_puzzle(s: str) -> list[list[int]]:
    assert len(s) == 81
    return [[int(s[r * 9 + c]) for c in range(9)] for r in range(9)]


def _count_conflicts(grid: list[list[int]]) -> int:
    conflicts = 0
    for r in range(9):
        seen = [v for v in grid[r] if v != 0]
        conflicts += len(seen) - len(set(seen))
    for c in range(9):
        seen = [grid[r][c] for r in range(9) if grid[r][c] != 0]
        conflicts += len(seen) - len(set(seen))
    for br in range(0, 9, 3):
        for bc in range(0, 9, 3):
            seen = [
                grid[r][c]
                for r in range(br, br + 3)
                for c in range(bc, bc + 3)
                if grid[r][c] != 0
            ]
            conflicts += len(seen) - len(set(seen))
    return conflicts


class SudokuEnv:
    """Pure-Python deterministic 9x9 Sudoku environment."""

    game_id: str = "sudoku"
    env_name: str = "SudokuEnv"
    tick_rate_hz: float = 1.0
    metric_label: str = "final_score"
    higher_is_better: bool = True

    def __init__(self, level_id: str = "easy_9x9", seed: int = 42) -> None:
        self.level_id = level_id
        self.seed = seed
        self.fixed: set[tuple[int, int]] = set()
        self.board: list[list[int]] = []
        self.moves = 0
        self.conflicts = 0
        self.solved = False
        self.reset(level_id=level_id, seed=seed)

    def reset(self, level_id: str = "easy_9x9", seed: int = 42) -> dict[str, Any]:
        if level_id not in PUZZLES:
            raise ValueError(f"Unknown level_id {level_id!r}")
        self.level_id = level_id
        self.seed = int(seed)
        self.board = _parse_puzzle(PUZZLES[level_id])
        self.fixed = {(r, c) for r in range(9) for c in range(9) if self.board[r][c] != 0}
        self.moves = 0
        self.conflicts = _count_conflicts(self.board)
        self.solved = self._is_solved()
        return self.snapshot()

    def _is_solved(self) -> bool:
        if any(self.board[r][c] == 0 for r in range(9) for c in range(9)):
            return False
        return _count_conflicts(self.board) == 0

    def step(self, action: list[int] | tuple[int, int, int]) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        r, c, val = int(action[0]), int(action[1]), int(action[2])
        if not (0 <= r < 9 and 0 <= c < 9 and 1 <= val <= 9):
            raise ValueError(f"Invalid action {action!r}")
        if (r, c) in self.fixed:
            raise ValueError(f"Cannot modify fixed clue at ({r}, {c})")
        prev = self.score()
        self.board[r][c] = val
        self.moves += 1
        self.conflicts = _count_conflicts(self.board)
        self.solved = self._is_solved()
        return self.snapshot(), self.score() - prev, self.solved, {
            "moves": self.moves,
            "conflicts": self.conflicts,
            "solved": self.solved,
        }

    def score(self) -> float:
        empty = sum(1 for r in range(9) for c in range(9) if self.board[r][c] == 0)
        return (1000.0 if self.solved else 0.0) - 10.0 * self.conflicts - 2.0 * empty - 0.1 * self.moves

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "board": [row[:] for row in self.board],
            "moves": self.moves,
            "conflicts": self.conflicts,
            "solved": self.solved,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        if snap["level_id"] != self.level_id:
            self.reset(level_id=snap["level_id"], seed=int(snap["seed"]))
        self.seed = int(snap["seed"])
        self.board = [row[:] for row in snap["board"]]
        self.moves = int(snap["moves"])
        self.conflicts = int(snap["conflicts"])
        self.solved = bool(snap["solved"])

    def state_hash(self) -> str:
        payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
        return "sha256:" + hashlib.sha256(payload).hexdigest()


def _candidates(grid: list[list[int]], r: int, c: int) -> list[int]:
    used = set(grid[r])
    used.update(grid[i][c] for i in range(9))
    br, bc = (r // 3) * 3, (c // 3) * 3
    for i in range(br, br + 3):
        for j in range(bc, bc + 3):
            used.add(grid[i][j])
    return [d for d in range(1, 10) if d not in used]


def run_naive_fill_baseline(level_id: str, seed: int = 42) -> tuple[list[list[int]], dict[str, Any]]:
    """Deterministically fills each empty cell with first row-unused digit (fallback 1)."""
    env = SudokuEnv(level_id=level_id, seed=seed)
    grid = [row[:] for row in env.board]
    actions: list[list[int]] = []
    for r in range(9):
        for c in range(9):
            if grid[r][c] == 0:
                cands = _candidates(grid, r, c)
                val = cands[0] if cands else 1
                grid[r][c] = val
                actions.append([r, c, val])
    return actions, {"strategy": "naive_greedy_first_candidate", "backtracks": 0}


def run_constraint_backtrack_solver(level_id: str, seed: int = 42) -> tuple[list[list[int]], dict[str, Any]]:
    """MRV constraint backtracking solver recording exact solution assignments."""
    env = SudokuEnv(level_id=level_id, seed=seed)
    orig = [row[:] for row in env.board]
    grid = [row[:] for row in env.board]
    backtracks = 0

    def solve() -> bool:
        nonlocal backtracks
        best: tuple[int, int] | None = None
        best_cands: list[int] = []
        for r in range(9):
            for c in range(9):
                if grid[r][c] != 0:
                    continue
                cands = _candidates(grid, r, c)
                if not cands:
                    return False
                if best is None or len(cands) < len(best_cands):
                    best = (r, c)
                    best_cands = cands
                    if len(best_cands) == 1:
                        break
            if best is not None and len(best_cands) == 1:
                break
        if best is None:
            return True
        r, c = best
        for d in best_cands:
            grid[r][c] = d
            if solve():
                return True
            grid[r][c] = 0
            backtracks += 1
        return False

    solved = solve()
    actions: list[list[int]] = []
    if solved:
        for r in range(9):
            for c in range(9):
                if orig[r][c] == 0:
                    actions.append([r, c, grid[r][c]])
    return actions, {"strategy": "mrv_constraint_backtracking", "backtracks": backtracks}


def replay_once(level_id: str, seed: int, actions: list[list[int]]) -> dict[str, Any]:
    env = SudokuEnv(level_id=level_id, seed=seed)
    for act in actions:
        env.step(act)
    return {
        "moves": env.moves,
        "conflicts": env.conflicts,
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

    # snapshot / restore check
    t = SudokuEnv("easy_9x9", 42)
    s0, h0 = t.snapshot(), t.state_hash()
    t.step([0, 2, 4])
    t.restore(s0)
    assert t.state_hash() == h0, "snapshot/restore mismatch"

    summary = []
    for level_id in PUZZLES:
        seed = 42
        for agent_id, fn in [
            ("naive_fill_baseline", run_naive_fill_baseline),
            ("constraint_backtrack_solver", run_constraint_backtrack_solver),
        ]:
            actions, extra = fn(level_id, seed)
            r1 = replay_once(level_id, seed, actions)
            r2 = replay_once(level_id, seed, actions)
            assert r1 == r2, f"Non-deterministic {level_id}/{agent_id}"
            rec = {
                "schema_version": "1.0",
                "game_id": SudokuEnv.game_id,
                "env_name": SudokuEnv.env_name,
                "commit_sha": commit_sha,
                "level_id": level_id,
                "agent_id": agent_id,
                "rng_seed": seed,
                "tick_rate_hz": SudokuEnv.tick_rate_hz,
                "actions": actions,
                "moves": r1["moves"],
                "conflicts": r1["conflicts"],
                "backtracks": extra.get("backtracks", 0),
                "solved": r1["solved"],
                "final_score": r1["final_score"],
                "frames_or_moves": r1["moves"],
                "metric_label": SudokuEnv.metric_label,
                "higher_is_better": SudokuEnv.higher_is_better,
                "determinism_hash": r1["determinism_hash"],
                "double_run_verified": True,
                "verified_double_run": True,
                "verified_at": now_iso,
                "extra": extra,
            }
            out = runs_dir / f"sudoku_{level_id}_{agent_id}.json"
            out.write_text(json.dumps(rec, indent=2) + "\n", encoding="utf-8")
            summary.append({
                "file": str(out.relative_to(root)),
                "level_id": level_id,
                "agent_id": agent_id,
                "moves": r1["moves"],
                "conflicts": r1["conflicts"],
                "backtracks": extra.get("backtracks", 0),
                "solved": r1["solved"],
                "final_score": round(r1["final_score"], 2),
                "hash": r1["determinism_hash"][:19],
            })
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
