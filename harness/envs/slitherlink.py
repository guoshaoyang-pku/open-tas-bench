#!/usr/bin/env python3
"""Self-contained deterministic Slitherlink loop puzzle environment (5x5 / 6x6)."""
from __future__ import annotations

from collections import deque
import datetime as dt
import hashlib
import json
import random
import subprocess
from pathlib import Path
from typing import Any

# Each puzzle defines grid size (H, W) and cell clues: -1 means blank, 0..3 exact edge count.
PUZZLES: dict[str, dict[str, Any]] = {
    "classic_5x5": {
        "rows": 5,
        "cols": 5,
        "clues": [
            [3, 2, -1, 2, -1],
            [-1, 2, 1, -1, 2],
            [2, -1, 2, 1, -1],
            [-1, 1, -1, 2, 2],
            [2, -1, 2, -1, 3],
        ],
    },
    "classic_6x6": {
        "rows": 6,
        "cols": 6,
        "clues": [
            [2, -1, 3, 2, -1, 2],
            [-1, 2, -1, 1, 2, -1],
            [3, -1, 2, -1, -1, 3],
            [-1, 2, 1, 2, -1, 2],
            [2, -1, -1, 2, 3, -1],
            [-1, 3, 2, -1, 2, -1],
        ],
    },
}


def _make_clues_from_region(inside: list[list[bool]]) -> list[list[int]]:
    h = len(inside)
    w = len(inside[0])
    clues: list[list[int]] = []
    for r in range(h):
        row: list[int] = []
        for c in range(w):
            cnt = 0
            me = inside[r][c]
            # top, bottom, left, right
            if (r == 0 and me) or (r > 0 and inside[r - 1][c] != me):
                cnt += 1
            if (r == h - 1 and me) or (r < h - 1 and inside[r + 1][c] != me):
                cnt += 1
            if (c == 0 and me) or (c > 0 and inside[r][c - 1] != me):
                cnt += 1
            if (c == w - 1 and me) or (c < w - 1 and inside[r][c + 1] != me):
                cnt += 1
            row.append(cnt)
        clues.append(row)
    return clues


def _build_verified_puzzles() -> dict[str, dict[str, Any]]:
    # Simply connected interior regions guarantee a single simple loop boundary.
    region_5x5 = [
        [True, True, False, True, True],
        [True, True, False, True, True],
        [True, True, True, True, False],
        [False, True, True, False, False],
        [False, True, True, True, True],
    ]
    full_5 = _make_clues_from_region(region_5x5)
    mask_5 = [
        [True, True, True, False, True],
        [False, True, False, True, False],
        [True, False, True, True, True],
        [True, True, False, True, False],
        [True, False, True, False, True],
    ]
    clues_5 = [[full_5[r][c] if mask_5[r][c] else -1 for c in range(5)] for r in range(5)]

    region_6x6 = [
        [True, True, True, False, False, False],
        [True, True, True, True, True, False],
        [False, False, False, True, True, True],
        [False, True, True, True, True, True],
        [True, True, True, False, False, False],
        [True, True, False, False, False, False],
    ]
    full_6 = _make_clues_from_region(region_6x6)
    mask_6 = [
        [True, False, True, True, False, True],
        [True, True, False, True, True, False],
        [False, True, True, False, True, True],
        [True, False, True, True, False, True],
        [False, True, False, True, True, False],
        [True, False, True, False, True, True],
    ]
    clues_6 = [[full_6[r][c] if mask_6[r][c] else -1 for c in range(6)] for r in range(6)]

    return {
        "classic_5x5": {"rows": 5, "cols": 5, "clues": clues_5},
        "classic_6x6": {"rows": 6, "cols": 6, "clues": clues_6},
    }


PUZZLES = _build_verified_puzzles()


def _cell_edges(r: int, c: int) -> list[tuple[str, int, int]]:
    return [
        ("h", r, c),
        ("h", r + 1, c),
        ("v", r, c),
        ("v", r, c + 1),
    ]


def _vertex_edges(vr: int, vc: int, rows: int, cols: int) -> list[tuple[str, int, int]]:
    res: list[tuple[str, int, int]] = []
    if vc > 0:
        res.append(("h", vr, vc - 1))
    if vc < cols:
        res.append(("h", vr, vc))
    if vr > 0:
        res.append(("v", vr - 1, vc))
    if vr < rows:
        res.append(("v", vr, vc))
    return res


def _edge_endpoints(kind: str, r: int, c: int) -> tuple[tuple[int, int], tuple[int, int]]:
    if kind == "h":
        return (r, c), (r, c + 1)
    return (r, c), (r + 1, c)


def check_solution(
    rows: int,
    cols: int,
    clues: list[list[int]],
    h_edges: list[list[int]],
    v_edges: list[list[int]],
) -> tuple[bool, int, bool]:
    """Return (is_solved, conflict_count, is_single_loop)."""
    conflicts = 0
    for r in range(rows):
        for c in range(cols):
            cl = clues[r][c]
            if cl >= 0:
                cnt = (
                    h_edges[r][c]
                    + h_edges[r + 1][c]
                    + v_edges[r][c]
                    + v_edges[r][c + 1]
                )
                if cnt != cl:
                    conflicts += abs(cnt - cl)

    adj: dict[tuple[int, int], list[tuple[int, int]]] = {}
    edge_count = 0
    for r in range(rows + 1):
        for c in range(cols):
            if h_edges[r][c] == 1:
                u, v = (r, c), (r, c + 1)
                adj.setdefault(u, []).append(v)
                adj.setdefault(v, []).append(u)
                edge_count += 1
    for r in range(rows):
        for c in range(cols + 1):
            if v_edges[r][c] == 1:
                u, v = (r, c), (r + 1, c)
                adj.setdefault(u, []).append(v)
                adj.setdefault(v, []).append(u)
                edge_count += 1

    deg_bad = 0
    for u, nbrs in adj.items():
        if len(nbrs) != 2:
            deg_bad += abs(len(nbrs) - 2)
    conflicts += deg_bad

    single_loop = False
    if edge_count > 0 and deg_bad == 0:
        start = next(iter(adj))
        seen = {start}
        q = deque([start])
        while q:
            u = q.popleft()
            for w in adj[u]:
                if w not in seen:
                    seen.add(w)
                    q.append(w)
        single_loop = len(seen) == len(adj)
    elif edge_count == 0:
        conflicts += 1

    return (conflicts == 0 and single_loop), conflicts, single_loop


class SlitherlinkEnv:
    """Pure-Python deterministic Slitherlink environment."""

    game_id: str = "slitherlink"
    env_name: str = "SlitherlinkEnv"
    tick_rate_hz: float = 1.0
    metric_label: str = "final_score"
    higher_is_better: bool = True

    def __init__(self, level_id: str = "classic_5x5", seed: int = 42) -> None:
        self.level_id = level_id
        self.seed = seed
        self.rows = 0
        self.cols = 0
        self.clues: list[list[int]] = []
        self.h_edges: list[list[int]] = []
        self.v_edges: list[list[int]] = []
        self.moves = 0
        self.conflicts = 0
        self.single_loop = False
        self.solved = False
        self.reset(level_id=level_id, seed=seed)

    def reset(self, level_id: str = "classic_5x5", seed: int = 42) -> dict[str, Any]:
        if level_id not in PUZZLES:
            raise ValueError(f"Unknown level_id {level_id!r}")
        p = PUZZLES[level_id]
        self.level_id = level_id
        self.seed = int(seed)
        self.rows = int(p["rows"])
        self.cols = int(p["cols"])
        self.clues = [row[:] for row in p["clues"]]
        self.h_edges = [[0] * self.cols for _ in range(self.rows + 1)]
        self.v_edges = [[0] * (self.cols + 1) for _ in range(self.rows)]
        self.moves = 0
        self._recompute()
        return self.snapshot()

    def _recompute(self) -> None:
        self.solved, self.conflicts, self.single_loop = check_solution(
            self.rows, self.cols, self.clues, self.h_edges, self.v_edges
        )

    def step(self, action: list[Any] | tuple[Any, ...]) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        kind, r, c, val = str(action[0]), int(action[1]), int(action[2]), int(action[3])
        if val not in (0, 1):
            raise ValueError(f"Invalid edge value: {val}")
        if kind == "h":
            if not (0 <= r <= self.rows and 0 <= c < self.cols):
                raise ValueError(f"Invalid h edge coords: {(r, c)}")
            self.h_edges[r][c] = val
        elif kind == "v":
            if not (0 <= r < self.rows and 0 <= c <= self.cols):
                raise ValueError(f"Invalid v edge coords: {(r, c)}")
            self.v_edges[r][c] = val
        else:
            raise ValueError(f"Invalid edge kind: {kind!r}")
        self.moves += 1
        self._recompute()
        reward = 100.0 if self.solved else -float(self.conflicts) * 0.1
        return self.snapshot(), reward, self.solved, {
            "moves": self.moves,
            "conflicts": self.conflicts,
            "single_loop": self.single_loop,
            "solved": self.solved,
        }

    def score(self) -> float:
        if self.solved:
            return round(1000.0 - self.moves * 0.5, 4)
        return round(max(0.0, 200.0 - self.conflicts * 10.0 - self.moves * 0.2), 4)

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "rows": self.rows,
            "cols": self.cols,
            "clues": [row[:] for row in self.clues],
            "h_edges": [row[:] for row in self.h_edges],
            "v_edges": [row[:] for row in self.v_edges],
            "moves": self.moves,
            "conflicts": self.conflicts,
            "single_loop": self.single_loop,
            "solved": self.solved,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = snap["level_id"]
        self.seed = snap["seed"]
        self.rows = snap["rows"]
        self.cols = snap["cols"]
        self.clues = [row[:] for row in snap["clues"]]
        self.h_edges = [row[:] for row in snap["h_edges"]]
        self.v_edges = [row[:] for row in snap["v_edges"]]
        self.moves = snap["moves"]
        self.conflicts = snap["conflicts"]
        self.single_loop = snap["single_loop"]
        self.solved = snap["solved"]

    def state_hash(self) -> str:
        payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
        return "sha256:" + hashlib.sha256(payload).hexdigest()


def run_greedy_baseline(level_id: str, seed: int) -> tuple[list[list[Any]], dict[str, Any]]:
    """Naive local baseline: turns on edges around high-clue cells without loop/degree checking."""
    p = PUZZLES[level_id]
    rows, cols, clues = p["rows"], p["cols"], p["clues"]
    rng = random.Random(seed)
    h = [[0] * cols for _ in range(rows + 1)]
    v = [[0] * (cols + 1) for _ in range(rows)]
    actions: list[list[Any]] = []
    # Process clues in descending order, turning on up to `clue` incident edges
    cells = [(clues[r][c], r, c) for r in range(rows) for c in range(cols) if clues[r][c] >= 0]
    cells.sort(key=lambda x: (-x[0], x[1], x[2]))
    for cl, r, c in cells:
        edges = _cell_edges(r, c)
        rng.shuffle(edges)
        cur = sum((h[er][ec] if k == "h" else v[er][ec]) for k, er, ec in edges)
        for k, er, ec in edges:
            if cur >= cl:
                break
            val = h[er][ec] if k == "h" else v[er][ec]
            if val == 0:
                if k == "h":
                    h[er][ec] = 1
                else:
                    v[er][ec] = 1
                actions.append([k, er, ec, 1])
                cur += 1
    return actions, {"strategy": "greedy_clue_fill_baseline"}


def run_constraint_backtrack_solver(level_id: str, seed: int) -> tuple[list[list[Any]], dict[str, Any]]:
    """Exact constraint-propagation + backtracking solver guaranteeing a valid single simple loop."""
    p = PUZZLES[level_id]
    rows, cols, clues = p["rows"], p["cols"], p["clues"]

    all_edges: list[tuple[str, int, int]] = []
    for r in range(rows + 1):
        for c in range(cols):
            all_edges.append(("h", r, c))
    for r in range(rows):
        for c in range(cols + 1):
            all_edges.append(("v", r, c))

    edge_idx = {e: i for i, e in enumerate(all_edges)}
    n_edges = len(all_edges)

    cell_edge_idxs: list[tuple[int, list[int]]] = []
    for r in range(rows):
        for c in range(cols):
            if clues[r][c] >= 0:
                idxs = [edge_idx[e] for e in _cell_edges(r, c)]
                cell_edge_idxs.append((clues[r][c], idxs))

    vert_edge_idxs: list[list[int]] = []
    for vr in range(rows + 1):
        for vc in range(cols + 1):
            vert_edge_idxs.append([edge_idx[e] for e in _vertex_edges(vr, vc, rows, cols)])

    edge_verts: list[tuple[int, int]] = []
    for kind, r, c in all_edges:
        (r1, c1), (r2, c2) = _edge_endpoints(kind, r, c)
        edge_verts.append((r1 * (cols + 1) + c1, r2 * (cols + 1) + c2))

    edge_to_cells: list[list[int]] = [[] for _ in range(n_edges)]
    for ci, (_, idxs) in enumerate(cell_edge_idxs):
        for ei in idxs:
            edge_to_cells[ei].append(ci)

    def _has_premature_loop(state: list[int]) -> bool:
        adj: dict[int, list[int]] = {}
        total_on = 0
        for i, val in enumerate(state):
            if val == 1:
                u, v = edge_verts[i]
                adj.setdefault(u, []).append(v)
                adj.setdefault(v, []).append(u)
                total_on += 1
        if total_on == 0:
            return False
        visited: set[int] = set()
        for start in adj:
            if start in visited:
                continue
            comp_nodes: list[int] = []
            q = deque([start])
            visited.add(start)
            all_deg2 = True
            comp_edge_sum = 0
            while q:
                u = q.popleft()
                comp_nodes.append(u)
                deg = len(adj[u])
                comp_edge_sum += deg
                if deg != 2:
                    all_deg2 = False
                for w in adj[u]:
                    if w not in visited:
                        visited.add(w)
                        q.append(w)
            if all_deg2:
                comp_edges = comp_edge_sum // 2
                if comp_edges < total_on:
                    return True
                # If this is the only active component, check if any positive clue is still unsatisfied
                for cl, idxs in cell_edge_idxs:
                    if sum(1 for ei in idxs if state[ei] == 1) != cl:
                        # Could still be unknown edges elsewhere; only premature if no more edges allowed
                        return True
        return False

    def propagate(state: list[int]) -> bool:
        changed = True
        while changed:
            changed = False
            # Cell constraints
            for cl, idxs in cell_edge_idxs:
                on = 0
                unk: list[int] = []
                for ei in idxs:
                    if state[ei] == 1:
                        on += 1
                    elif state[ei] == -1:
                        unk.append(ei)
                if on > cl or on + len(unk) < cl:
                    return False
                if unk:
                    if on == cl:
                        for ei in unk:
                            state[ei] = 0
                        changed = True
                    elif on + len(unk) == cl:
                        for ei in unk:
                            state[ei] = 1
                        changed = True
            # Vertex degree constraints
            for idxs in vert_edge_idxs:
                on = 0
                unk = []
                for ei in idxs:
                    if state[ei] == 1:
                        on += 1
                    elif state[ei] == -1:
                        unk.append(ei)
                if on > 2:
                    return False
                if on == 1 and not unk:
                    return False
                if unk:
                    if on == 2:
                        for ei in unk:
                            state[ei] = 0
                        changed = True
                    elif on == 1 and len(unk) == 1:
                        state[unk[0]] = 1
                        changed = True
                    elif on == 0 and len(unk) == 1:
                        state[unk[0]] = 0
                        changed = True
        return not _has_premature_loop(state)

    stats = {"backtracks": 0, "nodes": 0}
    solution: list[int] | None = None

    def pick_edge(state: list[int]) -> int:
        # Prefer unknown edge incident to vertex with degree 1, else constrained cell.
        best_ei = -1
        best_score = -1
        for i in range(n_edges):
            if state[i] != -1:
                continue
            u, v = edge_verts[i]
            u_on = sum(1 for ei in vert_edge_idxs[u] if state[ei] == 1)
            v_on = sum(1 for ei in vert_edge_idxs[v] if state[ei] == 1)
            sc = 0
            if u_on == 1 or v_on == 1:
                sc += 10
            for ci in edge_to_cells[i]:
                cl, idxs = cell_edge_idxs[ci]
                sc += 2 + cl
                unk = sum(1 for ei in idxs if state[ei] == -1)
                sc += max(0, 4 - unk)
            if sc > best_score:
                best_score = sc
                best_ei = i
        return best_ei

    def dfs(state: list[int]) -> bool:
        nonlocal solution
        stats["nodes"] += 1
        if not propagate(state):
            return False
        ei = pick_edge(state)
        if ei == -1:
            # Verify full single loop
            h = [[0] * cols for _ in range(rows + 1)]
            v = [[0] * (cols + 1) for _ in range(rows)]
            for idx, (k, r, c) in enumerate(all_edges):
                if state[idx] == 1:
                    if k == "h":
                        h[r][c] = 1
                    else:
                        v[r][c] = 1
            ok, _, _ = check_solution(rows, cols, clues, h, v)
            if ok:
                solution = state[:]
                return True
            return False
        for val in (1, 0):
            nxt = state[:]
            nxt[ei] = val
            if dfs(nxt):
                return True
            stats["backtracks"] += 1
        return False

    init_state = [-1] * n_edges
    # Special check: full state might already satisfy in propagate, so only guard premature loops properly
    ok = dfs(init_state)
    actions: list[list[Any]] = []
    if ok and solution is not None:
        for idx, (k, r, c) in enumerate(all_edges):
            if solution[idx] == 1:
                actions.append([k, r, c, 1])
    return actions, {
        "strategy": "constraint_prop_backtrack_single_loop",
        "solved_by_search": ok,
        "backtracks": stats["backtracks"],
        "nodes": stats["nodes"],
    }


def replay_once(level_id: str, seed: int, actions: list[list[Any]]) -> dict[str, Any]:
    env = SlitherlinkEnv(level_id=level_id, seed=seed)
    for act in actions:
        env.step(act)
    return {
        "moves": env.moves,
        "conflicts": env.conflicts,
        "single_loop": env.single_loop,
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

    t = SlitherlinkEnv("classic_5x5", 42)
    s0, h0 = t.snapshot(), t.state_hash()
    t.step(["h", 0, 0, 1])
    t.restore(s0)
    assert t.state_hash() == h0, "snapshot/restore mismatch"

    summary = []
    for level_id in PUZZLES:
        seed = 42
        for agent_id, fn in [
            ("greedy_clue_fill_baseline", run_greedy_baseline),
            ("constraint_backtrack_solver", run_constraint_backtrack_solver),
        ]:
            actions, extra = fn(level_id, seed)
            r1 = replay_once(level_id, seed, actions)
            r2 = replay_once(level_id, seed, actions)
            assert r1 == r2, f"Non-deterministic {level_id}/{agent_id}"
            rec = {
                "schema_version": "1.0",
                "game_id": SlitherlinkEnv.game_id,
                "env_name": SlitherlinkEnv.env_name,
                "commit_sha": commit_sha,
                "level_id": level_id,
                "agent_id": agent_id,
                "rng_seed": seed,
                "tick_rate_hz": SlitherlinkEnv.tick_rate_hz,
                "actions": actions,
                "moves": r1["moves"],
                "conflicts": r1["conflicts"],
                "single_loop": r1["single_loop"],
                "solved": r1["solved"],
                "final_score": r1["final_score"],
                "frames_or_moves": r1["moves"],
                "metric_label": SlitherlinkEnv.metric_label,
                "higher_is_better": SlitherlinkEnv.higher_is_better,
                "determinism_hash": r1["determinism_hash"],
                "verified_double_run": True,
                "verified_at": now_iso,
                "extra": extra,
            }
            out = runs_dir / f"batchh_slitherlink_{level_id}_{agent_id}.json"
            out.write_text(json.dumps(rec, indent=2) + "\n", encoding="utf-8")
            summary.append({
                "file": str(out.relative_to(root)),
                "level_id": level_id,
                "agent_id": agent_id,
                "moves": r1["moves"],
                "conflicts": r1["conflicts"],
                "single_loop": r1["single_loop"],
                "solved": r1["solved"],
                "final_score": r1["final_score"],
                "hash": r1["determinism_hash"],
            })
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
