#!/usr/bin/env python3
"""Self-contained deterministic Net (pipe rotation) environment & solvers."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import random
import subprocess
from collections import deque
from pathlib import Path
from typing import Any

# Direction bitmasks: N=1, E=2, S=4, W=8
N, E, S, W = 1, 2, 4, 8
DIRS: tuple[tuple[int, int, int, int], ...] = (
    (-1, 0, N, S),
    (0, 1, E, W),
    (1, 0, S, N),
    (0, -1, W, E),
)


def _rot_cw(mask: int, turns: int = 1) -> int:
    t = turns % 4
    m = mask & 0xF
    for _ in range(t):
        m = ((m << 1) & 0xF) | ((m >> 3) & 1)
    return m


def _generate_level(size: int, seed: int) -> tuple[list[list[int]], list[list[int]], tuple[int, int]]:
    """Generate a deterministic spanning-tree pipe network and scramble rotations."""
    rng = random.Random(seed)
    source = (size // 2, size // 2)
    solved_masks = [[0 for _ in range(size)] for _ in range(size)]
    visited = {source}
    stack = [source]
    while stack:
        r, c = stack[-1]
        nbrs = []
        for dr, dc, bit, opp in DIRS:
            nr, nc = r + dr, c + dc
            if 0 <= nr < size and 0 <= nc < size and (nr, nc) not in visited:
                nbrs.append((nr, nc, bit, opp))
        if not nbrs:
            stack.pop()
            continue
        nr, nc, bit, opp = rng.choice(nbrs)
        solved_masks[r][c] |= bit
        solved_masks[nr][nc] |= opp
        visited.add((nr, nc))
        stack.append((nr, nc))

    scrambled = [[0 for _ in range(size)] for _ in range(size)]
    for r in range(size):
        for c in range(size):
            turns = rng.randint(0, 3)
            scrambled[r][c] = _rot_cw(solved_masks[r][c], turns)
    # Ensure at least one tile is not already solved
    if scrambled == solved_masks:
        scrambled[0][0] = _rot_cw(scrambled[0][0], 1)
    return solved_masks, scrambled, source


class NetPipesEnv:
    """Pure-Python deterministic Simon Tatham Net-style pipe rotation env."""

    game_id: str = "net_pipes"
    env_name: str = "NetPipesEnv"
    tick_rate_hz: float = 1.0
    metric_label: str = "final_score"
    higher_is_better: bool = True

    def __init__(self, level_id: str = "grid_5x5", seed: int = 42) -> None:
        self.level_id = level_id
        self.seed = seed
        self.size = 5
        self.source: tuple[int, int] = (2, 2)
        self.masks: list[list[int]] = []
        self.rotations = 0
        self.solved = False
        self.reset(level_id=level_id, seed=seed)

    def reset(self, level_id: str = "grid_5x5", seed: int = 42) -> dict[str, Any]:
        if level_id != "grid_5x5":
            raise ValueError(f"Unknown level_id {level_id!r}")
        self.level_id = level_id
        self.seed = int(seed)
        self.size = 5
        _target, scrambled, source = _generate_level(self.size, self.seed)
        self.masks = [row[:] for row in scrambled]
        self.source = source
        self.rotations = 0
        self.solved = self._is_solved()
        return self.snapshot()

    def _dangling_edges(self) -> int:
        dangling = 0
        for r in range(self.size):
            for c in range(self.size):
                m = self.masks[r][c]
                for dr, dc, bit, opp in DIRS:
                    if not (m & bit):
                        continue
                    nr, nc = r + dr, c + dc
                    if not (0 <= nr < self.size and 0 <= nc < self.size) or not (self.masks[nr][nc] & opp):
                        dangling += 1
        return dangling

    def _connected_count(self) -> int:
        seen = {self.source}
        q = deque([self.source])
        while q:
            r, c = q.popleft()
            m = self.masks[r][c]
            for dr, dc, bit, opp in DIRS:
                if not (m & bit):
                    continue
                nr, nc = r + dr, c + dc
                if 0 <= nr < self.size and 0 <= nc < self.size and (nr, nc) not in seen:
                    if self.masks[nr][nc] & opp:
                        seen.add((nr, nc))
                        q.append((nr, nc))
        return len(seen)

    def _is_solved(self) -> bool:
        return self._connected_count() == self.size * self.size and self._dangling_edges() == 0

    def step(self, action: list[int] | tuple[int, int]) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        r, c = int(action[0]), int(action[1])
        if not (0 <= r < self.size and 0 <= c < self.size):
            raise ValueError(f"Invalid action {action!r}")
        if self.solved:
            return self.snapshot(), 0.0, True, self._info()
        prev = self.score()
        self.masks[r][c] = _rot_cw(self.masks[r][c], 1)
        self.rotations += 1
        self.solved = self._is_solved()
        return self.snapshot(), self.score() - prev, self.solved, self._info()

    def _info(self) -> dict[str, Any]:
        return {
            "rotations": self.rotations,
            "connected": self._connected_count(),
            "total_tiles": self.size * self.size,
            "dangling_edges": self._dangling_edges(),
            "solved": self.solved,
        }

    def score(self) -> float:
        conn = self._connected_count()
        dangling = self._dangling_edges()
        return (1000.0 if self.solved else 0.0) + 2.0 * conn - 5.0 * dangling - 1.0 * self.rotations

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "masks": [row[:] for row in self.masks],
            "rotations": self.rotations,
            "solved": self.solved,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        if snap["level_id"] != self.level_id:
            self.reset(level_id=snap["level_id"], seed=int(snap["seed"]))
        self.seed = int(snap["seed"])
        self.masks = [row[:] for row in snap["masks"]]
        self.rotations = int(snap["rotations"])
        self.solved = bool(snap["solved"])

    def state_hash(self) -> str:
        payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
        return "sha256:" + hashlib.sha256(payload).hexdigest()


def run_random_baseline(level_id: str, seed: int = 42, max_steps: int = 120) -> tuple[list[list[int]], dict[str, Any]]:
    env = NetPipesEnv(level_id=level_id, seed=seed)
    rng = random.Random(seed)
    actions: list[list[int]] = []
    for _ in range(max_steps):
        if env.solved:
            break
        r, c = rng.randrange(env.size), rng.randrange(env.size)
        actions.append([r, c])
        env.step([r, c])
    return actions, {"strategy": "seeded_random_rotations", "max_steps": max_steps}


def _unique_rotations(mask: int) -> list[tuple[int, int]]:
    """Return unique (turns, rotated_mask) sorted by min turns."""
    seen: set[int] = set()
    out: list[tuple[int, int]] = []
    for t in range(4):
        rm = _rot_cw(mask, t)
        if rm not in seen:
            seen.add(rm)
            out.append((t, rm))
    return out


def run_constraint_dfs_solver(level_id: str, seed: int = 42) -> tuple[list[list[int]], dict[str, Any]]:
    """Constraint-propagation + backtracking DFS solver minimizing total rotations."""
    env = NetPipesEnv(level_id=level_id, seed=seed)
    size = env.size
    init_masks = env.masks

    # Domain of legal (turns, mask) respecting border walls (no edges pointing out).
    domains: list[list[list[tuple[int, int]]]] = []
    for r in range(size):
        row_d = []
        for c in range(size):
            opts = []
            for t, rm in _unique_rotations(init_masks[r][c]):
                if r == 0 and (rm & N):
                    continue
                if r == size - 1 and (rm & S):
                    continue
                if c == 0 and (rm & W):
                    continue
                if c == size - 1 and (rm & E):
                    continue
                opts.append((t, rm))
            row_d.append(opts)
        domains.append(row_d)

    grid: list[list[int | None]] = [[None for _ in range(size)] for _ in range(size)]
    best_turns = [[0 for _ in range(size)] for _ in range(size)]
    nodes = 0

    def is_consistent(r: int, c: int, rm: int) -> bool:
        for dr, dc, bit, opp in DIRS:
            nr, nc = r + dr, c + dc
            if not (0 <= nr < size and 0 <= nc < size):
                if rm & bit:
                    return False
                continue
            nb = grid[nr][nc]
            if nb is not None:
                if bool(rm & bit) != bool(nb & opp):
                    return False
        return True

    def is_fully_connected() -> bool:
        seen = {env.source}
        q = deque([env.source])
        while q:
            r, c = q.popleft()
            m = grid[r][c]
            assert m is not None
            for dr, dc, bit, opp in DIRS:
                if m & bit:
                    nr, nc = r + dr, c + dc
                    if 0 <= nr < size and 0 <= nc < size and (nr, nc) not in seen:
                        nm = grid[nr][nc]
                        if nm is not None and (nm & opp):
                            seen.add((nr, nc))
                            q.append((nr, nc))
        return len(seen) == size * size

    def dfs(idx: int) -> bool:
        nonlocal nodes
        if idx == size * size:
            return is_fully_connected()
        nodes += 1
        # Choose unassigned cell with fewest consistent options (MRV).
        best_cell: tuple[int, int] | None = None
        best_opts: list[tuple[int, int]] = []
        for r in range(size):
            for c in range(size):
                if grid[r][c] is not None:
                    continue
                opts = [o for o in domains[r][c] if is_consistent(r, c, o[1])]
                if not opts:
                    return False
                if best_cell is None or len(opts) < len(best_opts):
                    best_cell = (r, c)
                    best_opts = opts
                    if len(best_opts) == 1:
                        break
            if best_cell is not None and len(best_opts) == 1:
                break
        assert best_cell is not None
        r, c = best_cell
        for t, rm in best_opts:
            grid[r][c] = rm
            best_turns[r][c] = t
            if dfs(idx + 1):
                return True
            grid[r][c] = None
            best_turns[r][c] = 0
        return False

    solved = dfs(0)
    actions: list[list[int]] = []
    if solved:
        for r in range(size):
            for c in range(size):
                for _ in range(best_turns[r][c]):
                    actions.append([r, c])
    return actions, {"strategy": "mrv_constraint_dfs", "dfs_nodes": nodes, "solved_by_search": solved}


def replay_once(level_id: str, seed: int, actions: list[list[int]]) -> dict[str, Any]:
    env = NetPipesEnv(level_id=level_id, seed=seed)
    info: dict[str, Any] = {}
    for act in actions:
        if env.solved:
            break
        _, _, _, info = env.step(act)
    return {
        "rotations": env.rotations,
        "connected": info.get("connected", env._connected_count()),
        "dangling_edges": info.get("dangling_edges", env._dangling_edges()),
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
    t = NetPipesEnv("grid_5x5", 42)
    s0, h0 = t.snapshot(), t.state_hash()
    t.step([0, 0])
    t.restore(s0)
    assert t.state_hash() == h0, "snapshot/restore mismatch"

    summary = []
    for agent_id, fn in [
        ("random_baseline", run_random_baseline),
        ("constraint_dfs_solver", run_constraint_dfs_solver),
    ]:
        level_id, seed = "grid_5x5", 42
        actions, extra = fn(level_id, seed)
        r1 = replay_once(level_id, seed, actions)
        r2 = replay_once(level_id, seed, actions)
        assert r1 == r2, f"Non-deterministic {level_id}/{agent_id}"
        rec = {
            "schema_version": "1.0",
            "game_id": NetPipesEnv.game_id,
            "env_name": NetPipesEnv.env_name,
            "commit_sha": commit_sha,
            "level_id": level_id,
            "agent_id": agent_id,
            "rng_seed": seed,
            "tick_rate_hz": NetPipesEnv.tick_rate_hz,
            "actions": actions,
            "rotations": r1["rotations"],
            "connected": r1["connected"],
            "dangling_edges": r1["dangling_edges"],
            "solved": r1["solved"],
            "final_score": r1["final_score"],
            "frames_or_moves": r1["rotations"],
            "metric_label": NetPipesEnv.metric_label,
            "higher_is_better": NetPipesEnv.higher_is_better,
            "determinism_hash": r1["determinism_hash"],
            "double_run_verified": True,
            "verified_double_run": True,
            "verified_at": now_iso,
            "extra": extra,
        }
        out = runs_dir / f"net_pipes_{level_id}_{agent_id}.json"
        out.write_text(json.dumps(rec, indent=2) + "\n", encoding="utf-8")
        summary.append({
            "file": str(out.relative_to(root)),
            "level_id": level_id,
            "agent_id": agent_id,
            "rotations": r1["rotations"],
            "connected": r1["connected"],
            "dangling_edges": r1["dangling_edges"],
            "solved": r1["solved"],
            "final_score": round(r1["final_score"], 2),
            "hash": r1["determinism_hash"][:19],
        })
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
