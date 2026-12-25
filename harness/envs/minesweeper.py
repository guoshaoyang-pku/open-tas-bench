#!/usr/bin/env python3
"""Isolated, pure-Python deterministic Minesweeper environment for open-tas-bench.

Supports:
  - Beginner (9x9, 10 mines)
  - Intermediate (16x16, 40 mines)
  - Seeded mine layout (fixed 3x3 safe zone around center for fair cross-agent 3BV)
  - Exact BFS flood-fill opening
  - Chording (["chord", r, c])
  - Exact 3BV (Bechtel's Board Benchmark Value) calculation
  - Click count and IOE (3BV / clicks)
  - Snapshot / restore / SHA-256 state_hash
  - Two agents: random_safe_baseline and constraint_solver
"""
from __future__ import annotations

import copy
import datetime as dt
import hashlib
import json
import random
import subprocess
import sys
from collections import deque
from pathlib import Path
from typing import Any

try:
    from harness.runner import BaseEnv
except ImportError:
    import abc

    class BaseEnv(abc.ABC):  # type: ignore[no-redef]
        game_id: str
        tick_rate_hz: float
        metric_label: str
        higher_is_better: bool = True

        @abc.abstractmethod
        def reset(self, seed: int = 0, level_id: str = "default") -> Any: ...

        @abc.abstractmethod
        def step(self, action: Any) -> tuple[Any, float, bool, dict[str, Any]]: ...

        @abc.abstractmethod
        def snapshot(self) -> Any: ...

        @abc.abstractmethod
        def restore(self, snap: Any) -> None: ...

        @abc.abstractmethod
        def score(self) -> float: ...

        def state_hash(self) -> str:
            payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
            return "sha256:" + hashlib.sha256(payload).hexdigest()


LEVEL_CONFIGS: dict[str, tuple[int, int, int]] = {
    "beginner": (9, 9, 10),
    "intermediate": (16, 16, 40),
}

# Cell visibility states
UNREVEALED = 0
REVEALED = 1
FLAGGED = 2


def _neighbors(r: int, c: int, rows: int, cols: int) -> list[tuple[int, int]]:
    out: list[tuple[int, int]] = []
    for dr in (-1, 0, 1):
        nr = r + dr
        if 0 <= nr < rows:
            for dc in (-1, 0, 1):
                if dr == 0 and dc == 0:
                    continue
                nc = c + dc
                if 0 <= nc < cols:
                    out.append((nr, nc))
    return out


def compute_3bv(rows: int, cols: int, mines: set[tuple[int, int]], adj: list[list[int]]) -> int:
    """Compute exact 3BV (Bechtel's Board Benchmark Value) for a mine layout.

    1. Each 8-connected component of zero-adjacent safe cells counts as 1 opening.
       Mark all zero cells in the component AND all numbered border cells adjacent to them.
    2. Each remaining unmarked safe cell counts as 1.
    """
    covered: list[list[bool]] = [[False] * cols for _ in range(rows)]
    bbbv = 0

    for r in range(rows):
        for c in range(cols):
            if (r, c) in mines or adj[r][c] != 0 or covered[r][c]:
                continue
            bbbv += 1
            q: deque[tuple[int, int]] = deque([(r, c)])
            covered[r][c] = True
            while q:
                cr, cc = q.popleft()
                for nr, nc in _neighbors(cr, cc, rows, cols):
                    if (nr, nc) in mines:
                        continue
                    if not covered[nr][nc]:
                        covered[nr][nc] = True
                        if adj[nr][nc] == 0:
                            q.append((nr, nc))

    for r in range(rows):
        for c in range(cols):
            if (r, c) not in mines and not covered[r][c]:
                bbbv += 1

    return bbbv


class MinesweeperEnv(BaseEnv):
    """Pure-Python deterministic Minesweeper environment."""

    game_id = "minesweeper"
    tick_rate_hz = 1.0
    metric_label = "IOE (3BV/clicks)"
    higher_is_better = True

    def __init__(self) -> None:
        self.level_id: str = "beginner"
        self.seed: int = 0
        self.rows: int = 9
        self.cols: int = 9
        self.num_mines: int = 10
        self.mines: set[tuple[int, int]] = set()
        self.adj: list[list[int]] = []
        self.state: list[list[int]] = []
        self.clicks: int = 0
        self.bbbv: int = 0
        self.revealed_safe: int = 0
        self.total_safe: int = 0
        self.done: bool = False
        self.won: bool = False
        self.lost: bool = False
        self.exploded_at: tuple[int, int] | None = None
        self.start_cell: tuple[int, int] = (4, 4)

    def reset(self, level_id: str | int = "beginner", seed: int = 0) -> dict[str, Any]:
        # Accept both reset(level_id, seed) and BaseEnv's reset(seed=..., level_id=...)
        if isinstance(level_id, int) and isinstance(seed, str):
            level_id, seed = seed, level_id
        if level_id not in LEVEL_CONFIGS:
            raise ValueError(f"Unknown level_id={level_id!r}; expected one of {sorted(LEVEL_CONFIGS)}")

        self.level_id = str(level_id)
        self.seed = int(seed)
        self.rows, self.cols, self.num_mines = LEVEL_CONFIGS[self.level_id]
        self.start_cell = (self.rows // 2, self.cols // 2)

        # Deterministic mine layout excluding the 3x3 safe zone around start_cell
        sr, sc = self.start_cell
        safe_zone = {(sr, sc)} | set(_neighbors(sr, sc, self.rows, self.cols))
        candidates = [
            (r, c)
            for r in range(self.rows)
            for c in range(self.cols)
            if (r, c) not in safe_zone
        ]
        rng = random.Random(self.seed)
        chosen = sorted(rng.sample(candidates, self.num_mines))
        self.mines = set(chosen)

        self.adj = [[0] * self.cols for _ in range(self.rows)]
        for mr, mc in self.mines:
            for nr, nc in _neighbors(mr, mc, self.rows, self.cols):
                self.adj[nr][nc] += 1

        self.state = [[UNREVEALED] * self.cols for _ in range(self.rows)]
        self.clicks = 0
        self.bbbv = compute_3bv(self.rows, self.cols, self.mines, self.adj)
        self.revealed_safe = 0
        self.total_safe = self.rows * self.cols - self.num_mines
        self.done = False
        self.won = False
        self.lost = False
        self.exploded_at = None
        return self.observation()

    def _reveal_cell(self, r: int, c: int) -> int:
        """Reveal cell (r, c) with BFS flood-fill on zeros. Returns newly revealed safe cells."""
        if self.state[r][c] != UNREVEALED:
            return 0
        if (r, c) in self.mines:
            self.state[r][c] = REVEALED
            self.done = True
            self.lost = True
            self.exploded_at = (r, c)
            return 0

        newly_revealed = 0
        q: deque[tuple[int, int]] = deque([(r, c)])
        self.state[r][c] = REVEALED
        newly_revealed += 1
        while q:
            cr, cc = q.popleft()
            if self.adj[cr][cc] == 0:
                for nr, nc in _neighbors(cr, cc, self.rows, self.cols):
                    if self.state[nr][nc] == UNREVEALED and (nr, nc) not in self.mines:
                        self.state[nr][nc] = REVEALED
                        newly_revealed += 1
                        if self.adj[nr][nc] == 0:
                            q.append((nr, nc))

        self.revealed_safe += newly_revealed
        if self.revealed_safe >= self.total_safe:
            self.done = True
            self.won = True
        return newly_revealed

    def _parse_action(self, action: Any) -> tuple[str, int, int]:
        if isinstance(action, dict):
            op = str(action.get("op") or action.get("type") or "reveal").lower()
            r = int(action["r"])
            c = int(action["c"])
        elif isinstance(action, (list, tuple)) and len(action) == 3:
            op = str(action[0]).lower()
            r = int(action[1])
            c = int(action[2])
        else:
            raise ValueError(f"Unsupported action format: {action!r}")

        if op in ("r", "reveal", "open"):
            op = "reveal"
        elif op in ("f", "flag", "toggle_flag"):
            op = "flag"
        elif op in ("c", "chord"):
            op = "chord"
        else:
            raise ValueError(f"Unknown action op: {op!r}")

        if not (0 <= r < self.rows and 0 <= c < self.cols):
            raise ValueError(f"Action out of bounds: ({r}, {c}) for {self.rows}x{self.cols}")
        return op, r, c

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self.observation(), 0.0, True, self.info()

        op, r, c = self._parse_action(action)
        newly_revealed = 0
        effective = False

        if op == "reveal":
            if self.state[r][c] == UNREVEALED:
                effective = True
                self.clicks += 1
                newly_revealed = self._reveal_cell(r, c)
        elif op == "flag":
            if self.state[r][c] == UNREVEALED:
                effective = True
                self.clicks += 1
                self.state[r][c] = FLAGGED
            elif self.state[r][c] == FLAGGED:
                effective = True
                self.clicks += 1
                self.state[r][c] = UNREVEALED
        elif op == "chord":
            if self.state[r][c] == REVEALED and self.adj[r][c] > 0:
                nbs = _neighbors(r, c, self.rows, self.cols)
                flagged_cnt = sum(1 for nr, nc in nbs if self.state[nr][nc] == FLAGGED)
                unrevealed_nbs = [(nr, nc) for nr, nc in nbs if self.state[nr][nc] == UNREVEALED]
                if flagged_cnt == self.adj[r][c] and unrevealed_nbs:
                    effective = True
                    self.clicks += 1
                    for nr, nc in unrevealed_nbs:
                        if self.done:
                            break
                        newly_revealed += self._reveal_cell(nr, nc)

        if self.won:
            reward = 100.0 + self.ioe() * 10.0
        elif self.lost:
            reward = -100.0
        elif newly_revealed > 0:
            reward = float(newly_revealed)
        else:
            reward = 0.0

        info = self.info()
        info["effective"] = effective
        info["newly_revealed"] = newly_revealed
        return self.observation(), reward, self.done, info

    def ioe(self) -> float:
        """Index of Efficiency: 3BV / clicks."""
        if self.clicks <= 0:
            return 0.0
        return round(self.bbbv / self.clicks, 6)

    def observation(self) -> dict[str, Any]:
        """Visible board state only (no mine locations leaked)."""
        board: list[list[int | str]] = []
        for r in range(self.rows):
            row: list[int | str] = []
            for c in range(self.cols):
                st = self.state[r][c]
                if st == UNREVEALED:
                    row.append("?")
                elif st == FLAGGED:
                    row.append("F")
                else:
                    row.append("*" if (r, c) in self.mines else self.adj[r][c])
            board.append(row)
        return {
            "rows": self.rows,
            "cols": self.cols,
            "num_mines": self.num_mines,
            "board": board,
            "clicks": self.clicks,
            "done": self.done,
            "won": self.won,
            "lost": self.lost,
        }

    def info(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "rows": self.rows,
            "cols": self.cols,
            "num_mines": self.num_mines,
            "won": self.won,
            "lost": self.lost,
            "clicks": self.clicks,
            "3bv": self.bbbv,
            "ioe": self.ioe(),
            "revealed_safe": self.revealed_safe,
            "total_safe": self.total_safe,
            "clear_ratio": round(self.revealed_safe / self.total_safe, 6) if self.total_safe else 0.0,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "game_id": self.game_id,
            "level_id": self.level_id,
            "seed": self.seed,
            "rows": self.rows,
            "cols": self.cols,
            "num_mines": self.num_mines,
            "mines": [list(p) for p in sorted(self.mines)],
            "state": copy.deepcopy(self.state),
            "clicks": self.clicks,
            "bbbv": self.bbbv,
            "revealed_safe": self.revealed_safe,
            "total_safe": self.total_safe,
            "done": self.done,
            "won": self.won,
            "lost": self.lost,
            "exploded_at": list(self.exploded_at) if self.exploded_at is not None else None,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = str(snap["level_id"])
        self.seed = int(snap["seed"])
        self.rows = int(snap["rows"])
        self.cols = int(snap["cols"])
        self.num_mines = int(snap["num_mines"])
        self.start_cell = (self.rows // 2, self.cols // 2)
        self.mines = {(int(r), int(c)) for r, c in snap["mines"]}
        self.adj = [[0] * self.cols for _ in range(self.rows)]
        for mr, mc in self.mines:
            for nr, nc in _neighbors(mr, mc, self.rows, self.cols):
                self.adj[nr][nc] += 1
        self.state = copy.deepcopy(snap["state"])
        self.clicks = int(snap["clicks"])
        self.bbbv = int(snap["bbbv"])
        self.revealed_safe = int(snap["revealed_safe"])
        self.total_safe = int(snap["total_safe"])
        self.done = bool(snap["done"])
        self.won = bool(snap["won"])
        self.lost = bool(snap["lost"])
        exp = snap.get("exploded_at")
        self.exploded_at = (int(exp[0]), int(exp[1])) if exp is not None else None

    def score(self) -> float:
        """Primary scalar metric: IOE (3BV/clicks) on win, 0.0 otherwise."""
        if not self.won or self.clicks <= 0:
            return 0.0
        return self.ioe()

    def render_ascii(self) -> str:
        lines: list[str] = []
        for r in range(self.rows):
            chars: list[str] = []
            for c in range(self.cols):
                st = self.state[r][c]
                if st == UNREVEALED:
                    chars.append(".")
                elif st == FLAGGED:
                    chars.append("F")
                elif (r, c) in self.mines:
                    chars.append("*")
                else:
                    v = self.adj[r][c]
                    chars.append(" " if v == 0 else str(v))
            lines.append(" ".join(chars))
        return "\n".join(lines)


# ---------------------------------------------------------------------------
# Agents (observation-only: zero peeking at env.mines)
# ---------------------------------------------------------------------------

def run_random_safe_baseline(level_id: str = "beginner", seed: int = 0) -> tuple[list[list[Any]], dict[str, Any]]:
    """Blind/minimal-inference baseline: opens safe center, then random unrevealed cells."""
    env = MinesweeperEnv()
    obs = env.reset(level_id=level_id, seed=seed)
    rows, cols = obs["rows"], obs["cols"]
    rng = random.Random(seed * 1009 + 17)
    actions: list[list[Any]] = []

    # First move at deterministic start cell
    first = ["reveal", rows // 2, cols // 2]
    actions.append(first)
    obs, _, done, _ = env.step(first)

    while not done:
        board = obs["board"]
        unrevealed = [
            (r, c)
            for r in range(rows)
            for c in range(cols)
            if board[r][c] == "?"
        ]
        if not unrevealed:
            break
        r, c = rng.choice(unrevealed)
        act = ["reveal", r, c]
        actions.append(act)
        obs, _, done, _ = env.step(act)

    return actions, {"agent_note": "Blind seeded random reveals after safe center start."}


def _deduce_moves(
    board: list[list[int | str]],
    rows: int,
    cols: int,
    num_mines: int,
    known_mines: set[tuple[int, int]],
    known_safe: set[tuple[int, int]],
) -> tuple[set[tuple[int, int]], set[tuple[int, int]], int]:
    """Run fixed-point single-cell + subset/difference constraint propagation."""
    deduction_steps = 0
    changed = True
    while changed:
        changed = False
        constraints: list[tuple[frozenset[tuple[int, int]], int]] = []

        for r in range(rows):
            for c in range(cols):
                val = board[r][c]
                if not isinstance(val, int) or val <= 0:
                    continue
                nbs = _neighbors(r, c, rows, cols)
                flagged_or_known = 0
                unknown: list[tuple[int, int]] = []
                for nr, nc in nbs:
                    cell = board[nr][nc]
                    if cell == "F" or (nr, nc) in known_mines:
                        flagged_or_known += 1
                    elif cell == "?" and (nr, nc) not in known_safe:
                        unknown.append((nr, nc))
                rem = val - flagged_or_known
                if not unknown:
                    continue
                if rem == 0:
                    for u in unknown:
                        if u not in known_safe:
                            known_safe.add(u)
                            changed = True
                            deduction_steps += 1
                elif rem == len(unknown):
                    for u in unknown:
                        if u not in known_mines:
                            known_mines.add(u)
                            changed = True
                            deduction_steps += 1
                elif rem > 0:
                    constraints.append((frozenset(unknown), rem))

        # Deduplicate constraints
        uniq_constraints = list(set(constraints))
        n_c = len(uniq_constraints)
        # Subset / difference rule: if U1 < U2, then (U2 - U1) has (m2 - m1) mines
        for i in range(n_c):
            u1, m1 = uniq_constraints[i]
            for j in range(n_c):
                if i == j:
                    continue
                u2, m2 = uniq_constraints[j]
                if len(u1) >= len(u2) or not u1.issubset(u2):
                    continue
                diff = u2 - u1
                dm = m2 - m1
                if dm == 0:
                    for u in diff:
                        if u not in known_safe:
                            known_safe.add(u)
                            changed = True
                            deduction_steps += 1
                elif dm == len(diff):
                    for u in diff:
                        if u not in known_mines:
                            known_mines.add(u)
                            changed = True
                            deduction_steps += 1

        # Global remaining-mine constraint
        unrevealed_unknown = [
            (r, c)
            for r in range(rows)
            for c in range(cols)
            if board[r][c] == "?" and (r, c) not in known_mines and (r, c) not in known_safe
        ]
        mines_left = num_mines - len(known_mines)
        if unrevealed_unknown:
            if mines_left == 0:
                for u in unrevealed_unknown:
                    known_safe.add(u)
                    changed = True
                    deduction_steps += 1
            elif mines_left == len(unrevealed_unknown):
                for u in unrevealed_unknown:
                    known_mines.add(u)
                    changed = True
                    deduction_steps += 1

    return known_mines, known_safe, deduction_steps


def _pick_forced_guess(
    board: list[list[int | str]],
    rows: int,
    cols: int,
    num_mines: int,
    known_mines: set[tuple[int, int]],
) -> tuple[int, int]:
    """Deterministic minimum-local-mine-probability guess when no safe deduction exists."""
    unrevealed = [
        (r, c)
        for r in range(rows)
        for c in range(cols)
        if board[r][c] == "?" and (r, c) not in known_mines
    ]
    if not unrevealed:
        return (0, 0)

    mines_left = max(0, num_mines - len(known_mines))
    base_prob = mines_left / len(unrevealed)
    risk: dict[tuple[int, int], float] = {}

    for r in range(rows):
        for c in range(cols):
            val = board[r][c]
            if not isinstance(val, int) or val <= 0:
                continue
            nbs = _neighbors(r, c, rows, cols)
            flagged_or_known = sum(1 for nr, nc in nbs if board[nr][nc] == "F" or (nr, nc) in known_mines)
            unknown = [(nr, nc) for nr, nc in nbs if board[nr][nc] == "?" and (nr, nc) not in known_mines]
            if unknown:
                p = max(0.0, (val - flagged_or_known) / len(unknown))
                for u in unknown:
                    if u not in risk or p > risk[u]:
                        risk[u] = p

    def key_fn(cell: tuple[int, int]) -> tuple[float, int, int]:
        # Prefer interior/edge with lowest estimated mine risk; tie-break deterministically
        return (round(risk.get(cell, base_prob), 6), cell[0], cell[1])

    return min(unrevealed, key=key_fn)


def run_constraint_solver(level_id: str = "beginner", seed: int = 0) -> tuple[list[list[Any]], dict[str, Any]]:
    """Deterministic neighbor constraint propagation + subset/difference deduction."""
    env = MinesweeperEnv()
    obs = env.reset(level_id=level_id, seed=seed)
    rows, cols, num_mines = obs["rows"], obs["cols"], obs["num_mines"]
    actions: list[list[Any]] = []
    known_mines: set[tuple[int, int]] = set()
    known_safe: set[tuple[int, int]] = set()
    forced_guesses = 0
    total_deductions = 0

    # Deterministic safe center opening
    first = ["reveal", rows // 2, cols // 2]
    actions.append(first)
    obs, _, done, _ = env.step(first)

    while not done:
        board = obs["board"]
        # Remove already-revealed cells from known_safe
        known_safe = {p for p in known_safe if board[p[0]][p[1]] == "?"}
        known_mines, known_safe, d_steps = _deduce_moves(board, rows, cols, num_mines, known_mines, known_safe)
        total_deductions += d_steps

        safe_ready = sorted(p for p in known_safe if board[p[0]][p[1]] == "?")
        if safe_ready:
            r, c = safe_ready[0]
            known_safe.discard((r, c))
            act = ["reveal", r, c]
        else:
            r, c = _pick_forced_guess(board, rows, cols, num_mines, known_mines)
            forced_guesses += 1
            act = ["reveal", r, c]

        actions.append(act)
        obs, _, done, _ = env.step(act)

    return actions, {
        "forced_guesses": forced_guesses,
        "total_deductions": total_deductions,
        "known_mines_deduced": len(known_mines),
    }


def _replay_once(level_id: str, seed: int, actions: list[list[Any]]) -> dict[str, Any]:
    env = MinesweeperEnv()
    env.reset(level_id=level_id, seed=seed)
    done = False
    steps = 0
    last_info: dict[str, Any] = env.info()
    for act in actions:
        if done:
            break
        _, _, done, last_info = env.step(act)
        steps += 1
    return {
        "final_score": env.score(),
        "frames_or_moves": steps,
        "determinism_hash": env.state_hash(),
        "done": done,
        "info": last_info,
    }


def _get_commit_sha(root: Path) -> str:
    try:
        res = subprocess.run(
            ["git", "rev-parse", "HEAD"],
            cwd=root,
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip()
    except Exception:
        pass
    return "0000000000000000000000000000000000000000"


def main() -> int:
    root = Path(__file__).resolve().parent.parent.parent
    runs_dir = root / "submissions" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    commit_sha = _get_commit_sha(root)
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    suites = [
        ("beginner", 0),
        ("beginner", 42),
        ("intermediate", 7),
    ]
    agents = [
        ("random_safe_baseline", "baseline", run_random_safe_baseline, "Blind seeded random reveals after safe center start."),
        ("constraint_solver", "solver", run_constraint_solver, "Deterministic single-cell + subset/difference constraint propagation, fallback guess only if forced."),
    ]

    # Sanity-check snapshot/restore roundtrip
    e_snap = MinesweeperEnv()
    e_snap.reset("beginner", 0)
    h0 = e_snap.state_hash()
    snap = e_snap.snapshot()
    e_snap.step(["reveal", 4, 4])
    h1 = e_snap.state_hash()
    assert h1 != h0, "state_hash did not change after step"
    e_snap.restore(snap)
    assert e_snap.state_hash() == h0, "restore did not reproduce exact state_hash"

    # Sanity-check chord behavior on a synthetic controlled board
    e_chord = MinesweeperEnv()
    e_chord.reset("beginner", 0)
    e_chord.mines = {(0, 0)}
    e_chord.adj = [[0] * 9 for _ in range(9)]
    for nr, nc in _neighbors(0, 0, 9, 9):
        e_chord.adj[nr][nc] = 1
    e_chord.bbbv = compute_3bv(9, 9, e_chord.mines, e_chord.adj)
    e_chord.total_safe = 80
    e_chord.step(["reveal", 0, 1])  # reveals '1'
    e_chord.step(["flag", 0, 0])    # flag the mine
    _, _, _, c_info = e_chord.step(["chord", 0, 1])
    assert c_info["newly_revealed"] > 1, f"chord failed to flood-fill: {c_info}"

    results: list[dict[str, Any]] = []
    for level_id, seed in suites:
        for agent_id, tier, fn, notes in agents:
            actions, extra = fn(level_id=level_id, seed=seed)
            r1 = _replay_once(level_id, seed, actions)
            r2 = _replay_once(level_id, seed, actions)

            assert r1["determinism_hash"] == r2["determinism_hash"], f"Hash mismatch for {level_id} s{seed} {agent_id}"
            assert r1["final_score"] == r2["final_score"], f"Score mismatch for {level_id} s{seed} {agent_id}"

            replay = {
                "schema_version": "1.0",
                "game_id": MinesweeperEnv.game_id,
                "commit_sha": commit_sha,
                "level_id": level_id,
                "rng_seed": seed,
                "tick_rate_hz": MinesweeperEnv.tick_rate_hz,
                "actions": actions,
                "final_score": r1["final_score"],
                "frames_or_moves": r1["frames_or_moves"],
                "metric_label": MinesweeperEnv.metric_label,
                "higher_is_better": MinesweeperEnv.higher_is_better,
                "determinism_hash": r1["determinism_hash"],
                "agent_id": agent_id,
                "agent_tier": tier,
                "verified_at": now_iso,
                "verified_double_run": True,
                "notes": notes,
                "extra": {**r1["info"], **(extra or {})},
            }

            out_name = f"minesweeper_{level_id}_s{seed}_{agent_id}.json"
            out_path = runs_dir / out_name
            out_path.write_text(json.dumps(replay, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            results.append({
                "file": f"submissions/runs/{out_name}",
                "level_id": level_id,
                "seed": seed,
                "agent_id": agent_id,
                "won": r1["info"]["won"],
                "clicks": r1["info"]["clicks"],
                "3bv": r1["info"]["3bv"],
                "ioe": r1["info"]["ioe"],
                "score": r1["final_score"],
                "forced_guesses": (extra or {}).get("forced_guesses"),
                "hash": r1["determinism_hash"],
            })

    print(json.dumps(results, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
