#!/usr/bin/env python3
"""open-tas-bench adapter for ljiang9/hitori (MIT, commit 353740e).

Benchmarks two deterministic solvers on 8 curated Hitori puzzles (5x5..8x8):
- baseline: unmodified upstream hitori.Solver (row-major naive backtracking, 250k node budget)
- tas: exact deterministic constraint-propagation + connectivity-pruned backtracking solver

Pure Python stdlib. Zero GPU, zero clock/global RNG inside solving/verification.
"""
from __future__ import annotations

import hashlib
import json
import random
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
UPSTREAM_DIR = HERE / "upstream"
if str(UPSTREAM_DIR) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_DIR))

import hitori  # noqa: E402

GAME_ID = "ext_py_hitori"
UPSTREAM_REPO = "ljiang9/hitori"
UPSTREAM_URL = "https://github.com/ljiang9/hitori"
COMMIT_SHA = "353740eac83c44fc04aecd47a6c8b449cc5afc4e"
LICENSE_NAME = "MIT"
METRIC_LABEL = "shaded_edits (minimize cells shaded to reach valid Hitori solution)"
BASELINE_NODE_BUDGET = 250_000
TAS_NODE_BUDGET = 500_000

PUZZLE_SPECS: list[dict[str, Any]] = [
    {"puzzle_id": "5x5_s42", "n": 5, "seed": 42, "gen_mode": "upstream_generate"},
    {"puzzle_id": "5x5_s101", "n": 5, "seed": 101, "gen_mode": "upstream_generate"},
    {"puzzle_id": "6x6_s42", "n": 6, "seed": 42, "gen_mode": "latin_mutate_tas_verified"},
    {"puzzle_id": "6x6_s101", "n": 6, "seed": 101, "gen_mode": "latin_mutate_tas_verified"},
    {"puzzle_id": "7x7_s42", "n": 7, "seed": 42, "gen_mode": "latin_mutate_tas_verified"},
    {"puzzle_id": "7x7_s101", "n": 7, "seed": 101, "gen_mode": "latin_mutate_tas_verified"},
    {"puzzle_id": "8x8_s42", "n": 8, "seed": 42, "gen_mode": "latin_mutate_tas_verified"},
    {"puzzle_id": "8x8_s101", "n": 8, "seed": 101, "gen_mode": "latin_mutate_tas_verified"},
]


def sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def count_duplicate_cells(grid: list[list[int]]) -> int:
    n = len(grid)
    count = 0
    for r in range(n):
        for c in range(n):
            v = grid[r][c]
            row_dup = any(grid[r][cc] == v for cc in range(n) if cc != c)
            col_dup = any(grid[rr][c] == v for rr in range(n) if rr != r)
            if row_dup or col_dup:
                count += 1
    return count


class TASConstraintSolver:
    """Exact deterministic Hitori solver: constraint propagation + connectivity + MRV BT."""

    def __init__(self, grid: list[list[int]], max_nodes: int = TAS_NODE_BUDGET) -> None:
        self.grid = grid
        self.n = len(grid)
        self.max_nodes = max_nodes
        self.nodes = 0
        self.propagations = 0
        self.dup_count = self._build_dup_counts()
        # Precompute row/col same-value peer lists
        self.row_peers: list[list[list[tuple[int, int]]]] = []
        self.col_peers: list[list[list[tuple[int, int]]]] = []
        for r in range(self.n):
            rp_row: list[list[tuple[int, int]]] = []
            cp_row: list[list[tuple[int, int]]] = []
            for c in range(self.n):
                v = grid[r][c]
                rp_row.append([(r, cc) for cc in range(self.n) if cc != c and grid[r][cc] == v])
                cp_row.append([(rr, c) for rr in range(self.n) if rr != r and grid[rr][c] == v])
            self.row_peers.append(rp_row)
            self.col_peers.append(cp_row)

    def _build_dup_counts(self) -> list[list[int]]:
        n = self.n
        counts = [[0] * n for _ in range(n)]
        for r in range(n):
            for c in range(n):
                v = self.grid[r][c]
                rc = sum(1 for cc in range(n) if cc != c and self.grid[r][cc] == v)
                cc = sum(1 for rr in range(n) if rr != r and self.grid[rr][c] == v)
                counts[r][c] = rc + cc
        return counts

    def _assign(
        self,
        shade: list[list[bool | None]],
        r: int,
        c: int,
        val: bool,
        queue: list[tuple[int, int]],
    ) -> bool:
        cur = shade[r][c]
        if cur is not None:
            return cur == val
        shade[r][c] = val
        self.propagations += 1
        queue.append((r, c))
        return True

    def _white_connected_possible(self, shade: list[list[bool | None]]) -> bool:
        n = self.n
        unshaded: list[tuple[int, int]] = []
        for r in range(n):
            for c in range(n):
                if shade[r][c] is False:
                    unshaded.append((r, c))
        if len(unshaded) <= 1:
            return True
        start = unshaded[0]
        seen = {start}
        stack = [start]
        while stack:
            r, c = stack.pop()
            for nr, nc in hitori.neighbors(r, c, n):
                if shade[nr][nc] is not True and (nr, nc) not in seen:
                    seen.add((nr, nc))
                    stack.append((nr, nc))
        for cell in unshaded:
            if cell not in seen:
                return False
        return True

    def _init_patterns(self, shade: list[list[bool | None]]) -> list[tuple[int, int]] | None:
        n = self.n
        g = self.grid
        q: list[tuple[int, int]] = []
        # Rule A: sandwich A - B - A => middle B must be unshaded (False)
        for r in range(n):
            for c in range(n - 2):
                if g[r][c] == g[r][c + 2]:
                    if not self._assign(shade, r, c + 1, False, q):
                        return None
        for c in range(n):
            for r in range(n - 2):
                if g[r][c] == g[r + 2][c]:
                    if not self._assign(shade, r + 1, c, False, q):
                        return None
        # Rule B: adjacent pair A - A + another A in same row/col => third A must be shaded (True)
        for r in range(n):
            for c in range(n - 1):
                if g[r][c] == g[r][c + 1]:
                    v = g[r][c]
                    for cc in range(n):
                        if cc not in (c, c + 1) and g[r][cc] == v:
                            if not self._assign(shade, r, cc, True, q):
                                return None
        for c in range(n):
            for r in range(n - 1):
                if g[r][c] == g[r + 1][c]:
                    v = g[r][c]
                    for rr in range(n):
                        if rr not in (r, r + 1) and g[rr][c] == v:
                            if not self._assign(shade, rr, c, True, q):
                                return None
        # Rule C: unique in both row and col => safe to force unshaded (False)
        for r in range(n):
            for c in range(n):
                if self.dup_count[r][c] == 0:
                    if not self._assign(shade, r, c, False, q):
                        return None
        return q

    def _propagate(self, shade: list[list[bool | None]], queue: list[tuple[int, int]]) -> bool:
        n = self.n
        while queue:
            r, c = queue.pop()
            val = shade[r][c]
            if val is True:
                # Shaded cell: orthogonal neighbors must be unshaded (False)
                for nr, nc in hitori.neighbors(r, c, n):
                    if not self._assign(shade, nr, nc, False, queue):
                        return False
            elif val is False:
                # Unshaded cell: same-value peers in row/col must be shaded (True)
                for pr, pc in self.row_peers[r][c]:
                    if not self._assign(shade, pr, pc, True, queue):
                        return False
                for pr, pc in self.col_peers[r][c]:
                    if not self._assign(shade, pr, pc, True, queue):
                        return False
        return self._white_connected_possible(shade)

    def _choose_branch(self, shade: list[list[bool | None]]) -> tuple[int, int] | None:
        best: tuple[int, int] | None = None
        best_key: tuple[int, int, int, int] | None = None
        n = self.n
        for r in range(n):
            for c in range(n):
                if shade[r][c] is not None:
                    continue
                # Count currently unassigned peers with same value
                rem_dups = 0
                for pr, pc in self.row_peers[r][c]:
                    if shade[pr][pc] is None:
                        rem_dups += 1
                for pr, pc in self.col_peers[r][c]:
                    if shade[pr][pc] is None:
                        rem_dups += 1
                # Count shaded/unassigned orthogonal neighbors (tightness)
                adj_shaded_or_none = sum(
                    1 for nr, nc in hitori.neighbors(r, c, n) if shade[nr][nc] is None
                )
                key = (-rem_dups, adj_shaded_or_none, r, c)
                if best_key is None or key < best_key:
                    best_key = key
                    best = (r, c)
        return best

    def _search_first(self, shade: list[list[bool | None]]) -> list[list[bool]] | None:
        self.nodes += 1
        if self.nodes > self.max_nodes:
            return None
        cell = self._choose_branch(shade)
        if cell is None:
            ok, _ = hitori.check_solution(self.grid, shade)
            return [[bool(v) for v in row] for row in shade] if ok else None
        r, c = cell
        # Prefer unshaded (False) first to keep shaded edits minimal
        for val in (False, True):
            nxt = [row[:] for row in shade]
            q: list[tuple[int, int]] = []
            if not self._assign(nxt, r, c, val, q):
                continue
            if not self._propagate(nxt, q):
                continue
            res = self._search_first(nxt)
            if res is not None:
                return res
        return None

    def solve(self) -> list[list[bool]] | None:
        shade: list[list[bool | None]] = [[None] * self.n for _ in range(self.n)]
        q = self._init_patterns(shade)
        if q is None:
            return None
        if not self._propagate(shade, q):
            return None
        return self._search_first(shade)


def generate_puzzle(spec: dict[str, Any]) -> tuple[list[list[int]], dict[str, Any]]:
    n = spec["n"]
    seed = spec["seed"]
    rng = random.Random(seed)
    if spec["gen_mode"] == "upstream_generate":
        grid, _ = hitori.generate(n, rng)
        return grid, {"attempts": 1}

    # Exact same upstream random_latin + ~35% mutation scheme, verified with TAS solver
    for attempt in range(1, 201):
        grid = hitori.random_latin(n, rng)
        for r in range(n):
            for c in range(n):
                if rng.random() < 0.35:
                    grid[r][c] = rng.randint(1, n)
        solver = TASConstraintSolver(grid, max_nodes=100_000)
        sol = solver.solve()
        if sol is not None and hitori.check_solution(grid, sol)[0]:
            return grid, {"attempts": attempt}
    raise RuntimeError(f"Failed to generate solvable {n}x{n} puzzle for seed={seed}")


def actions_from_shade(grid: list[list[int]], shade: list[list[bool]] | None) -> list[dict[str, Any]]:
    if shade is None:
        return []
    n = len(grid)
    actions: list[dict[str, Any]] = []
    for r in range(n):
        for c in range(n):
            if shade[r][c]:
                actions.append({"r": r, "c": c, "val": grid[r][c], "action": "shade"})
    return actions


def replay_and_verify(grid: list[list[int]], actions: list[dict[str, Any]]) -> tuple[bool, str, list[list[bool]]]:
    n = len(grid)
    shade = [[False] * n for _ in range(n)]
    seen: set[tuple[int, int]] = set()
    for a in actions:
        r, c, v = a["r"], a["c"], a["val"]
        if not (0 <= r < n and 0 <= c < n):
            return False, f"out of bounds ({r},{c})", shade
        if (r, c) in seen:
            return False, f"duplicate edit ({r},{c})", shade
        if grid[r][c] != v:
            return False, f"value mismatch at ({r},{c}): expected {grid[r][c]}, got {v}", shade
        seen.add((r, c))
        shade[r][c] = True
    ok, msg = hitori.check_solution(grid, shade)
    return ok, msg, shade


def run_policy(
    spec: dict[str, Any],
    grid: list[list[int]],
    policy: str,
) -> dict[str, Any]:
    n = spec["n"]
    seed = spec["seed"]
    puzzle_id = spec["puzzle_id"]
    level_id = f"{puzzle_id}_{policy}"
    dup_cells = count_duplicate_cells(grid)

    t0 = time.perf_counter()
    if policy == "baseline":
        agent_id = "baseline_upstream_backtrack"
        node_budget = BASELINE_NODE_BUDGET
        solver = hitori.Solver(grid, max_nodes=node_budget)
        sol = solver.solve()
        nodes = solver.nodes
        propagations = 0
    elif policy == "tas":
        agent_id = "tas_constraint_propagation_bt"
        node_budget = TAS_NODE_BUDGET
        solver = TASConstraintSolver(grid, max_nodes=node_budget)
        sol = solver.solve()
        nodes = solver.nodes
        propagations = solver.propagations
    else:
        raise ValueError(f"Unknown policy: {policy}")
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)

    if sol is not None:
        actions = actions_from_shade(grid, sol)
        solved, msg, _ = replay_and_verify(grid, actions)
        status = "solved" if solved else "verification_failed"
    else:
        actions = []
        solved = False
        msg = f"node budget exceeded ({nodes}>{node_budget})" if nodes > node_budget else "no solution found"
        status = "budget_exceeded" if nodes > node_budget else "unsolved"

    shaded_count = len(actions)
    unshaded_count = (n * n) - shaded_count if solved else 0
    final_score = shaded_count if solved else n * n
    frames_or_moves = shaded_count

    actions_sha = sha256_json(actions)
    state_sha = sha256_json({
        "grid": grid,
        "shade": sol if sol is not None else None,
        "solved": solved,
        "status": status,
    })
    det_hash = sha256_json({
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": seed,
        "grid": grid,
        "actions": actions,
        "final_score": final_score,
        "frames_or_moves": frames_or_moves,
        "solved": solved,
        "status": status,
    })

    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": seed,
        "tick_rate_hz": 0,
        "actions": actions,
        "final_score": final_score,
        "frames_or_moves": frames_or_moves,
        "metric_label": METRIC_LABEL,
        "higher_is_better": False,
        "determinism_hash": det_hash,
        "agent_id": agent_id,
        "verified_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "verified_double_run": False,  # updated after double-run check
        "solved": solved,
        "is_cleared": solved,
        "notes": (
            f"Hitori {n}x{n} (seed={seed}) | policy={policy} | status={status} | "
            f"solved={solved} | shaded_edits={shaded_count} | nodes={nodes} | "
            f"upstream_check={msg}"
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "license": LICENSE_NAME,
            "puzzle_id": puzzle_id,
            "board_size": f"{n}x{n}",
            "n": n,
            "seed": seed,
            "gen_mode": spec["gen_mode"],
            "policy": policy,
            "solved": solved,
            "is_cleared": solved,
            "status": status,
            "shaded_count": shaded_count,
            "unshaded_count": unshaded_count,
            "duplicate_cells_initial": dup_cells,
            "nodes_expanded": nodes,
            "node_budget": node_budget,
            "propagations": propagations,
            "elapsed_ms": elapsed_ms,
            "upstream_check_ok": solved,
            "upstream_check_msg": msg,
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
            "initial_grid": grid,
        },
    }


def main() -> int:
    if len(sys.argv) < 2:
        print(f"Usage: {sys.argv[0]} <output_runs_dir>", file=sys.stderr)
        return 2
    out_dir = Path(sys.argv[1]).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    summary_rows: list[dict[str, Any]] = []
    all_double_ok = True

    for spec in PUZZLE_SPECS:
        grid, gen_meta = generate_puzzle(spec)
        # Verify puzzle generation itself is deterministic
        grid2, _ = generate_puzzle(spec)
        if grid != grid2:
            raise RuntimeError(f"Non-deterministic puzzle generation for {spec['puzzle_id']}")

        for policy in ("baseline", "tas"):
            r1 = run_policy(spec, grid, policy)
            r2 = run_policy(spec, grid, policy)

            match = (
                r1["determinism_hash"] == r2["determinism_hash"]
                and r1["extra"]["actions_sha256"] == r2["extra"]["actions_sha256"]
                and r1["extra"]["state_sha256"] == r2["extra"]["state_sha256"]
                and r1["final_score"] == r2["final_score"]
                and r1["frames_or_moves"] == r2["frames_or_moves"]
                and r1["solved"] == r2["solved"]
                and r1["extra"]["solved"] == r2["extra"]["solved"]
            )
            if not match:
                all_double_ok = False
                raise RuntimeError(f"Double-run determinism mismatch for {r1['level_id']}")

            r1["verified_double_run"] = True
            r1["extra"]["gen_attempts"] = gen_meta["attempts"]

            filename = f"{GAME_ID}_{r1['level_id']}.json"
            fp = out_dir / filename
            fp.write_text(json.dumps(r1, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

            summary_rows.append({
                "filename": filename,
                "puzzle_id": spec["puzzle_id"],
                "board_size": f"{spec['n']}x{spec['n']}",
                "seed": spec["seed"],
                "policy": policy,
                "solved": r1["solved"],
                "status": r1["extra"]["status"],
                "shaded_edits": r1["frames_or_moves"],
                "final_score": r1["final_score"],
                "nodes_expanded": r1["extra"]["nodes_expanded"],
                "propagations": r1["extra"]["propagations"],
                "elapsed_ms": r1["extra"]["elapsed_ms"],
                "verified_double_run": r1["verified_double_run"],
                "determinism_hash": r1["determinism_hash"],
                "actions_sha256": r1["extra"]["actions_sha256"],
                "state_sha256": r1["extra"]["state_sha256"],
            })

            print(
                f"{filename}: solved={r1['solved']} status={r1['extra']['status']} "
                f"edits={r1['frames_or_moves']} nodes={r1['extra']['nodes_expanded']} "
                f"ms={r1['extra']['elapsed_ms']} det={r1['determinism_hash'][:18]}..."
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE_NAME,
        "metric_label": METRIC_LABEL,
        "higher_is_better": False,
        "total_runs": len(summary_rows),
        "baseline_solved": sum(1 for r in summary_rows if r["policy"] == "baseline" and r["solved"]),
        "tas_solved": sum(1 for r in summary_rows if r["policy"] == "tas" and r["solved"]),
        "all_double_run_verified": all_double_ok,
        "rows": summary_rows,
    }
    (HERE / "summary.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"\nWrote {len(summary_rows)} replays to {out_dir} and summary to {HERE / 'summary.json'}")
    print(
        f"Baseline solved: {summary['baseline_solved']}/8 | "
        f"TAS solved: {summary['tas_solved']}/8 | "
        f"Double-run verified: {all_double_ok}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
