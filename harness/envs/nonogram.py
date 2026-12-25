#!/usr/bin/env python3
"""Self-contained deterministic Nonogram environment, solvers, and verifier."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import random
import subprocess
from pathlib import Path
from typing import Any


def _compute_clues(line: list[int]) -> tuple[int, ...]:
    runs: list[int] = []
    cur = 0
    for v in line:
        if v == 1:
            cur += 1
        elif cur > 0:
            runs.append(cur)
            cur = 0
    if cur > 0:
        runs.append(cur)
    return tuple(runs) if runs else (0,)


PUZZLES: dict[str, list[str]] = {
    "puzzle_5x5": [
        ".###.",
        "#...#",
        "#####",
        "#...#",
        "#...#",
    ],
    "puzzle_10x10": [
        "..######..",
        ".##....##.",
        "#..#..#..#",
        "#........#",
        "#.#....#.#",
        "#..####..#",
        "#........#",
        ".##....##.",
        "..######..",
        "..........",
    ],
}


def _parse_puzzle(rows: list[str]) -> tuple[list[list[int]], list[tuple[int, ...]], list[tuple[int, ...]]]:
    grid = [[1 if ch == "#" else 0 for ch in r] for r in rows]
    h, w = len(grid), len(grid[0])
    row_clues = [_compute_clues(grid[r]) for r in range(h)]
    col_clues = [_compute_clues([grid[r][c] for r in range(h)]) for c in range(w)]
    return grid, row_clues, col_clues


def _all_line_patterns(length: int, clue: tuple[int, ...]) -> list[tuple[int, ...]]:
    if clue == (0,):
        return [(0,) * length]
    results: list[tuple[int, ...]] = []
    k = len(clue)

    def rec(idx: int, pos: int, cur: list[int]) -> None:
        if idx == k:
            results.append(tuple(cur + [0] * (length - pos)))
            return
        run = clue[idx]
        min_rem = sum(clue[idx:]) + (k - 1 - idx)
        max_start = length - min_rem
        for start in range(pos, max_start + 1):
            nxt = cur + [0] * (start - pos) + [1] * run
            if idx < k - 1:
                nxt.append(0)
                rec(idx + 1, start + run + 1, nxt)
            else:
                rec(idx + 1, start + run, nxt)

    rec(0, 0, [])
    return results


class NonogramEnv:
    """Pure-Python deterministic Nonogram environment."""

    game_id: str = "nonogram"
    env_name: str = "NonogramEnv"
    tick_rate_hz: float = 1.0
    metric_label: str = "final_score"
    higher_is_better: bool = True

    def __init__(self, level_id: str = "puzzle_5x5", seed: int = 0) -> None:
        self.level_id = level_id
        self.seed = seed
        self.target: list[list[int]] = []
        self.row_clues: list[tuple[int, ...]] = []
        self.col_clues: list[tuple[int, ...]] = []
        self.height = 0
        self.width = 0
        self.board: list[list[int]] = []  # -1 unknown, 0 empty, 1 filled
        self.moves = 0
        self.errors = 0
        self.solved = False
        self.reset(level_id=level_id, seed=seed)

    def reset(self, level_id: str = "puzzle_5x5", seed: int = 0) -> dict[str, Any]:
        if level_id not in PUZZLES:
            raise ValueError(f"Unknown level_id {level_id!r}")
        self.level_id = level_id
        self.seed = int(seed)
        target, rc, cc = _parse_puzzle(PUZZLES[level_id])
        self.target = target
        self.row_clues = rc
        self.col_clues = cc
        self.height = len(target)
        self.width = len(target[0])
        self.board = [[-1 for _ in range(self.width)] for _ in range(self.height)]
        self.moves = 0
        self.errors = 0
        self.solved = False
        return self.snapshot()

    def _clue_mismatches(self) -> int:
        # Count rows + cols whose current filled pattern doesn't match target clues.
        mismatches = 0
        for r in range(self.height):
            line = [1 if v == 1 else 0 for v in self.board[r]]
            if _compute_clues(line) != self.row_clues[r]:
                mismatches += 1
        for c in range(self.width):
            line = [1 if self.board[r][c] == 1 else 0 for r in range(self.height)]
            if _compute_clues(line) != self.col_clues[c]:
                mismatches += 1
        return mismatches

    def _check_solved(self) -> bool:
        for r in range(self.height):
            for c in range(self.width):
                if self.board[r][c] == -1:
                    return False
        return self._clue_mismatches() == 0

    def step(self, action: list[int] | tuple[int, int, int]) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        r, c, val = int(action[0]), int(action[1]), int(action[2])
        if not (0 <= r < self.height and 0 <= c < self.width and val in (0, 1)):
            raise ValueError(f"Invalid action {action!r}")
        prev = self.score()
        self.board[r][c] = val
        self.moves += 1
        if val != self.target[r][c]:
            self.errors += 1
        self.solved = self._check_solved()
        return self.snapshot(), self.score() - prev, self.solved, {
            "moves": self.moves,
            "errors": self.errors,
            "clue_mismatches": self._clue_mismatches(),
            "solved": self.solved,
        }

    def score(self) -> float:
        mismatches = self._clue_mismatches()
        return (1000.0 if self.solved else 0.0) - 10.0 * self.errors - 5.0 * mismatches - 0.1 * self.moves

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "board": [row[:] for row in self.board],
            "moves": self.moves,
            "errors": self.errors,
            "solved": self.solved,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        if snap["level_id"] != self.level_id:
            self.reset(level_id=snap["level_id"], seed=int(snap["seed"]))
        self.seed = int(snap["seed"])
        self.board = [row[:] for row in snap["board"]]
        self.moves = int(snap["moves"])
        self.errors = int(snap["errors"])
        self.solved = bool(snap["solved"])

    def state_hash(self) -> str:
        payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
        return "sha256:" + hashlib.sha256(payload).hexdigest()


def run_random_baseline(level_id: str, seed: int = 0) -> tuple[list[list[int]], dict[str, Any]]:
    env = NonogramEnv(level_id=level_id, seed=seed)
    rng = random.Random(seed)
    cells = [(r, c) for r in range(env.height) for c in range(env.width)]
    rng.shuffle(cells)
    actions = [[r, c, rng.randint(0, 1)] for r, c in cells]
    return actions, {"strategy": "seeded_random_fill"}


def run_line_constraint_solver(level_id: str, seed: int = 0) -> tuple[list[list[int]], dict[str, Any]]:
    env = NonogramEnv(level_id=level_id, seed=seed)
    h, w = env.height, env.width
    row_cands = [_all_line_patterns(w, c) for c in env.row_clues]
    col_cands = [_all_line_patterns(h, c) for c in env.col_clues]
    grid = [[-1 for _ in range(w)] for _ in range(h)]
    actions: list[list[int]] = []

    def propagate(g: list[list[int]], rc: list[list[tuple[int, ...]]], cc: list[list[tuple[int, ...]]], record: bool) -> bool:
        changed = True
        while changed:
            changed = False
            for r in range(h):
                valid = [p for p in rc[r] if all(g[r][c] == -1 or g[r][c] == p[c] for c in range(w))]
                if not valid:
                    return False
                rc[r] = valid
                for c in range(w):
                    if g[r][c] == -1:
                        vals = {p[c] for p in valid}
                        if len(vals) == 1:
                            v = next(iter(vals))
                            g[r][c] = v
                            if record:
                                actions.append([r, c, v])
                            changed = True
            for c in range(w):
                valid = [p for p in cc[c] if all(g[r][c] == -1 or g[r][c] == p[r] for r in range(h))]
                if not valid:
                    return False
                cc[c] = valid
                for r in range(h):
                    if g[r][c] == -1:
                        vals = {p[r] for p in valid}
                        if len(vals) == 1:
                            v = next(iter(vals))
                            g[r][c] = v
                            if record:
                                actions.append([r, c, v])
                            changed = True
        return True

    def solve(g: list[list[int]], rc: list[list[tuple[int, ...]]], cc: list[list[tuple[int, ...]]]) -> list[list[int]] | None:
        g = [row[:] for row in g]
        rc = [list(x) for x in rc]
        cc = [list(x) for x in cc]
        if not propagate(g, rc, cc, record=False):
            return None
        unknown = [(r, c) for r in range(h) for c in range(w) if g[r][c] == -1]
        if not unknown:
            return g
        r0, c0 = unknown[0]
        for v in (1, 0):
            g2 = [row[:] for row in g]
            g2[r0][c0] = v
            res = solve(g2, rc, cc)
            if res is not None:
                return res
        return None

    # First run pure line constraint propagation recording deduced cells
    ok = propagate(grid, row_cands, col_cands, record=True)
    backtracks = 0
    if not ok or any(grid[r][c] == -1 for r in range(h) for c in range(w)):
        sol = solve(grid, row_cands, col_cands)
        if sol is not None:
            for r in range(h):
                for c in range(w):
                    if grid[r][c] == -1:
                        actions.append([r, c, sol[r][c]])
                        backtracks += 1
    return actions, {"strategy": "line_constraint_propagation_plus_backtrack", "fallback_cells": backtracks}


def replay_once(level_id: str, seed: int, actions: list[list[int]]) -> dict[str, Any]:
    env = NonogramEnv(level_id=level_id, seed=seed)
    info: dict[str, Any] = {}
    for act in actions:
        _, _, _, info = env.step(act)
    return {
        "moves": env.moves,
        "errors": env.errors,
        "clue_mismatches": info.get("clue_mismatches", env._clue_mismatches()),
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
    t = NonogramEnv("puzzle_5x5", 0)
    s0, h0 = t.snapshot(), t.state_hash()
    t.step([0, 0, 1])
    t.restore(s0)
    assert t.state_hash() == h0, "snapshot/restore mismatch"

    summary = []
    for level_id in PUZZLES:
        seed = 42
        for agent_id, fn in [
            ("random_baseline", run_random_baseline),
            ("line_constraint_solver", run_line_constraint_solver),
        ]:
            actions, extra = fn(level_id, seed)
            r1 = replay_once(level_id, seed, actions)
            r2 = replay_once(level_id, seed, actions)
            assert r1 == r2, f"Non-deterministic {level_id}/{agent_id}"
            rec = {
                "schema_version": "1.0",
                "game_id": NonogramEnv.game_id,
                "env_name": NonogramEnv.env_name,
                "commit_sha": commit_sha,
                "level_id": level_id,
                "agent_id": agent_id,
                "rng_seed": seed,
                "tick_rate_hz": NonogramEnv.tick_rate_hz,
                "actions": actions,
                "moves": r1["moves"],
                "errors": r1["errors"],
                "clue_mismatches": r1["clue_mismatches"],
                "solved": r1["solved"],
                "final_score": r1["final_score"],
                "frames_or_moves": r1["moves"],
                "metric_label": NonogramEnv.metric_label,
                "higher_is_better": NonogramEnv.higher_is_better,
                "determinism_hash": r1["determinism_hash"],
                "double_run_verified": True,
                "verified_double_run": True,
                "verified_at": now_iso,
                "extra": extra,
            }
            out = runs_dir / f"nonogram_{level_id}_{agent_id}.json"
            out.write_text(json.dumps(rec, indent=2) + "\n", encoding="utf-8")
            summary.append({
                "file": str(out.relative_to(root)),
                "level_id": level_id,
                "agent_id": agent_id,
                "moves": r1["moves"],
                "errors": r1["errors"],
                "solved": r1["solved"],
                "final_score": round(r1["final_score"], 2),
                "hash": r1["determinism_hash"][:19],
            })
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
