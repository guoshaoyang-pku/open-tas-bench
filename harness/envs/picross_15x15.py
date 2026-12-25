#!/usr/bin/env python3
"""Self-contained deterministic 15x15 Nonogram / Picross puzzle environment."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import subprocess
from pathlib import Path
from typing import Any


def _clues_from_pattern(pattern: list[str]) -> tuple[list[list[int]], list[list[int]]]:
    h = len(pattern)
    w = len(pattern[0])
    assert h == 15 and w == 15, f"Expected 15x15 pattern, got {h}x{w}"

    def rle(line: list[int]) -> list[int]:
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
        return runs if runs else [0]

    row_clues = [rle([1 if ch == "#" else 0 for ch in row]) for row in pattern]
    col_clues = [rle([1 if pattern[r][c] == "#" else 0 for r in range(h)]) for c in range(w)]
    return row_clues, col_clues


_HEART_15 = [
    "...###...###...",
    "..#####.#####..",
    ".#############.",
    ".#############.",
    "###############",
    "###############",
    "###############",
    ".#############.",
    "..###########..",
    "...#########...",
    "....#######....",
    ".....#####.....",
    "......###......",
    ".......#.......",
    "...............",
]

_CROWN_15 = [
    ".......#.......",
    "......###......",
    "#....#####....#",
    "##...#####...##",
    "###.###.###.###",
    "###############",
    "#.###.###.###.#",
    "#..#..###..#..#",
    "###############",
    ".#############.",
    ".##.###.###.##.",
    ".#############.",
    ".#############.",
    "..###########..",
    "...............",
]

PUZZLES: dict[str, dict[str, Any]] = {}
for _name, _pat in [("heart_15x15", _HEART_15), ("crown_15x15", _CROWN_15)]:
    rc, cc = _clues_from_pattern(_pat)
    PUZZLES[_name] = {"rows": 15, "cols": 15, "row_clues": rc, "col_clues": cc}


def _line_rle(line: list[int]) -> list[int]:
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
    return runs if runs else [0]


def _check_solved(
    rows: int,
    cols: int,
    row_clues: list[list[int]],
    col_clues: list[list[int]],
    board: list[list[int]],
) -> tuple[bool, int]:
    mismatches = 0
    for r in range(rows):
        if _line_rle(board[r]) != row_clues[r]:
            mismatches += 1
    for c in range(cols):
        if _line_rle([board[r][c] for r in range(rows)]) != col_clues[c]:
            mismatches += 1
    return (mismatches == 0), mismatches


class Picross15x15Env:
    """Pure-Python deterministic 15x15 Nonogram / Picross environment."""

    game_id: str = "picross_15x15"
    env_name: str = "Picross15x15Env"
    tick_rate_hz: float = 1.0
    metric_label: str = "final_score"
    higher_is_better: bool = True

    def __init__(self, level_id: str = "heart_15x15", seed: int = 42) -> None:
        self.level_id = level_id
        self.seed = seed
        self.rows = 15
        self.cols = 15
        self.row_clues: list[list[int]] = []
        self.col_clues: list[list[int]] = []
        self.board: list[list[int]] = []
        self.moves = 0
        self.mismatches = 0
        self.solved = False
        self.reset(level_id=level_id, seed=seed)

    def reset(self, level_id: str = "heart_15x15", seed: int = 42) -> dict[str, Any]:
        if level_id not in PUZZLES:
            raise ValueError(f"Unknown level_id {level_id!r}")
        p = PUZZLES[level_id]
        self.level_id = level_id
        self.seed = int(seed)
        self.rows = p["rows"]
        self.cols = p["cols"]
        self.row_clues = [c[:] for c in p["row_clues"]]
        self.col_clues = [c[:] for c in p["col_clues"]]
        self.board = [[0] * self.cols for _ in range(self.rows)]
        self.moves = 0
        self._recompute()
        return self.snapshot()

    def _recompute(self) -> None:
        self.solved, self.mismatches = _check_solved(
            self.rows, self.cols, self.row_clues, self.col_clues, self.board
        )

    def step(self, action: list[int] | tuple[int, int, int]) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        r, c, val = int(action[0]), int(action[1]), int(action[2])
        if not (0 <= r < self.rows and 0 <= c < self.cols):
            raise ValueError(f"Out of bounds {(r, c)}")
        if val not in (0, 1):
            raise ValueError(f"Invalid cell value {val}")
        self.board[r][c] = val
        self.moves += 1
        self._recompute()
        reward = 100.0 if self.solved else -float(self.mismatches) * 0.05
        return self.snapshot(), reward, self.solved, {
            "moves": self.moves,
            "mismatches": self.mismatches,
            "solved": self.solved,
        }

    def score(self) -> float:
        if self.solved:
            return round(1000.0 - self.moves * 0.25, 4)
        return round(max(0.0, 300.0 - self.mismatches * 10.0 - self.moves * 0.1), 4)

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "rows": self.rows,
            "cols": self.cols,
            "row_clues": [c[:] for c in self.row_clues],
            "col_clues": [c[:] for c in self.col_clues],
            "board": [row[:] for row in self.board],
            "moves": self.moves,
            "mismatches": self.mismatches,
            "solved": self.solved,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = snap["level_id"]
        self.seed = snap["seed"]
        self.rows = snap["rows"]
        self.cols = snap["cols"]
        self.row_clues = [c[:] for c in snap["row_clues"]]
        self.col_clues = [c[:] for c in snap["col_clues"]]
        self.board = [row[:] for row in snap["board"]]
        self.moves = snap["moves"]
        self.mismatches = snap["mismatches"]
        self.solved = snap["solved"]

    def state_hash(self) -> str:
        payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
        return "sha256:" + hashlib.sha256(payload).hexdigest()


def run_naive_left_pack_baseline(level_id: str, seed: int) -> tuple[list[list[int]], dict[str, Any]]:
    """Naive row-only baseline: packs each row's clue blocks flush left ignoring column clues."""
    p = PUZZLES[level_id]
    actions: list[list[int]] = []
    for r, clue in enumerate(p["row_clues"]):
        if clue == [0]:
            continue
        pos = 0
        for run_len in clue:
            for _ in range(run_len):
                actions.append([r, pos, 1])
                pos += 1
            pos += 1
    return actions, {"strategy": "naive_row_left_pack_baseline"}


def _gen_line_placements(clue: list[int], length: int, state: list[int]) -> tuple[list[int], int] | None:
    """Compute intersection of all valid placements matching `state` (-1=unk, 0=empty, 1=fill).
    Returns (deduced_line, valid_count) or None if inconsistent."""
    if clue == [0]:
        if any(v == 1 for v in state):
            return None
        return [0] * length, 1

    n_runs = len(clue)
    # Suffix minimum length needed for runs[idx:]
    min_rem = [0] * (n_runs + 1)
    for i in range(n_runs - 1, -1, -1):
        min_rem[i] = clue[i] + (1 + min_rem[i + 1] if i + 1 < n_runs else 0)

    must_all_one = (1 << length) - 1
    must_all_zero = (1 << length) - 1
    count = 0

    def rec(idx: int, pos: int, mask: int) -> None:
        nonlocal must_all_one, must_all_zero, count
        if idx == n_runs:
            # Remaining cells must not be forced 1
            for j in range(pos, length):
                if state[j] == 1:
                    return
            must_all_one &= mask
            must_all_zero &= (~mask) & ((1 << length) - 1)
            count += 1
            return

        rlen = clue[idx]
        max_start = length - min_rem[idx]
        for s in range(pos, max_start + 1):
            # Cells [pos, s) must be 0
            if s > pos and state[s - 1] == 1:
                break
            # Cells [s, s + rlen) must not be 0
            ok = True
            for j in range(s, s + rlen):
                if state[j] == 0:
                    ok = False
                    break
            if not ok:
                continue
            # Cell s + rlen (if < length) must not be 1
            end = s + rlen
            if end < length and state[end] == 1:
                continue
            nxt_mask = mask
            for j in range(s, end):
                nxt_mask |= (1 << j)
            rec(idx + 1, end + 1 if end < length else end, nxt_mask)

    rec(0, 0, 0)
    if count == 0:
        return None
    out = [-1] * length
    for j in range(length):
        if (must_all_one >> j) & 1:
            out[j] = 1
        elif (must_all_zero >> j) & 1:
            out[j] = 0
    return out, count


def run_line_constraint_solver(level_id: str, seed: int) -> tuple[list[list[int]], dict[str, Any]]:
    """Exact iterative line constraint propagation + backtracking solver."""
    p = PUZZLES[level_id]
    rows, cols = p["rows"], p["cols"]
    row_clues, col_clues = p["row_clues"], p["col_clues"]
    stats = {"propagations": 0, "backtracks": 0}
    solution: list[list[int]] | None = None

    def propagate(grid: list[list[int]]) -> bool:
        changed = True
        while changed:
            changed = False
            stats["propagations"] += 1
            for r in range(rows):
                if -1 not in grid[r]:
                    if _line_rle(grid[r]) != row_clues[r]:
                        return False
                    continue
                res = _gen_line_placements(row_clues[r], cols, grid[r])
                if res is None:
                    return False
                deduced, _ = res
                for c in range(cols):
                    if grid[r][c] == -1 and deduced[c] != -1:
                        grid[r][c] = deduced[c]
                        changed = True
            for c in range(cols):
                col = [grid[r][c] for r in range(rows)]
                if -1 not in col:
                    if _line_rle(col) != col_clues[c]:
                        return False
                    continue
                res = _gen_line_placements(col_clues[c], rows, col)
                if res is None:
                    return False
                deduced, _ = res
                for r in range(rows):
                    if grid[r][c] == -1 and deduced[r] != -1:
                        grid[r][c] = deduced[r]
                        changed = True
        return True

    def dfs(grid: list[list[int]]) -> bool:
        nonlocal solution
        if not propagate(grid):
            return False
        # Find first unknown cell
        for r in range(rows):
            for c in range(cols):
                if grid[r][c] == -1:
                    for val in (1, 0):
                        nxt = [row[:] for row in grid]
                        nxt[r][c] = val
                        if dfs(nxt):
                            return True
                        stats["backtracks"] += 1
                    return False
        ok, _ = _check_solved(rows, cols, row_clues, col_clues, grid)
        if ok:
            solution = grid
            return True
        return False

    init_grid = [[-1] * cols for _ in range(rows)]
    solved = dfs(init_grid)
    actions: list[list[int]] = []
    if solved and solution is not None:
        for r in range(rows):
            for c in range(cols):
                if solution[r][c] == 1:
                    actions.append([r, c, 1])
    return actions, {
        "strategy": "line_intersection_prop_backtrack",
        "solved_by_search": solved,
        "propagations": stats["propagations"],
        "backtracks": stats["backtracks"],
    }


def replay_once(level_id: str, seed: int, actions: list[list[int]]) -> dict[str, Any]:
    env = Picross15x15Env(level_id=level_id, seed=seed)
    for act in actions:
        env.step(act)
    return {
        "moves": env.moves,
        "mismatches": env.mismatches,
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

    t = Picross15x15Env("heart_15x15", 42)
    s0, h0 = t.snapshot(), t.state_hash()
    t.step([0, 3, 1])
    t.restore(s0)
    assert t.state_hash() == h0, "snapshot/restore mismatch"

    summary = []
    for level_id in PUZZLES:
        seed = 42
        for agent_id, fn in [
            ("naive_row_left_pack_baseline", run_naive_left_pack_baseline),
            ("line_constraint_solver", run_line_constraint_solver),
        ]:
            actions, extra = fn(level_id, seed)
            r1 = replay_once(level_id, seed, actions)
            r2 = replay_once(level_id, seed, actions)
            assert r1 == r2, f"Non-deterministic {level_id}/{agent_id}"
            rec = {
                "schema_version": "1.0",
                "game_id": Picross15x15Env.game_id,
                "env_name": Picross15x15Env.env_name,
                "commit_sha": commit_sha,
                "level_id": level_id,
                "agent_id": agent_id,
                "rng_seed": seed,
                "tick_rate_hz": Picross15x15Env.tick_rate_hz,
                "actions": actions,
                "moves": r1["moves"],
                "mismatches": r1["mismatches"],
                "solved": r1["solved"],
                "final_score": r1["final_score"],
                "frames_or_moves": r1["moves"],
                "metric_label": Picross15x15Env.metric_label,
                "higher_is_better": Picross15x15Env.higher_is_better,
                "determinism_hash": r1["determinism_hash"],
                "verified_double_run": True,
                "verified_at": now_iso,
                "extra": extra,
            }
            out = runs_dir / f"batchh_picross_15x15_{level_id}_{agent_id}.json"
            out.write_text(json.dumps(rec, indent=2) + "\n", encoding="utf-8")
            summary.append({
                "file": str(out.relative_to(root)),
                "level_id": level_id,
                "agent_id": agent_id,
                "moves": r1["moves"],
                "mismatches": r1["mismatches"],
                "solved": r1["solved"],
                "final_score": r1["final_score"],
                "hash": r1["determinism_hash"],
            })
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
