#!/usr/bin/env python3
"""Self-contained deterministic Hashiwokakero (Bridges) puzzle environment."""
from __future__ import annotations

from collections import deque
import datetime as dt
import hashlib
import json
import subprocess
from pathlib import Path
from typing import Any


def _build_puzzle(islands: list[tuple[int, int, int]]) -> dict[str, Any]:
    nodes = [{"id": i, "r": r, "c": c, "deg": d} for i, (r, c, d) in enumerate(islands)]
    pos = {(n["r"], n["c"]): n["id"] for n in nodes}
    edges: list[dict[str, Any]] = []
    # Find all orthogonal visible neighbor pairs with no island strictly between.
    n = len(nodes)
    for i in range(n):
        r1, c1 = nodes[i]["r"], nodes[i]["c"]
        for j in range(i + 1, n):
            r2, c2 = nodes[j]["r"], nodes[j]["c"]
            if r1 == r2:
                lo, hi = min(c1, c2), max(c1, c2)
                if any((r1, cc) in pos for cc in range(lo + 1, hi)):
                    continue
                edges.append({"u": i, "v": j, "orient": "h", "r": r1, "c1": lo, "c2": hi})
            elif c1 == c2:
                lo, hi = min(r1, r2), max(r1, r2)
                if any((rr, c1) in pos for rr in range(lo + 1, hi)):
                    continue
                edges.append({"u": i, "v": j, "orient": "v", "c": c1, "r1": lo, "r2": hi})

    crossings: list[list[int]] = [[] for _ in range(len(edges))]
    for i in range(len(edges)):
        e1 = edges[i]
        for j in range(i + 1, len(edges)):
            e2 = edges[j]
            if e1["orient"] == e2["orient"]:
                continue
            h_e, v_e = (e1, e2) if e1["orient"] == "h" else (e2, e1)
            if v_e["r1"] < h_e["r"] < v_e["r2"] and h_e["c1"] < v_e["c"] < h_e["c2"]:
                crossings[i].append(j)
                crossings[j].append(i)

    return {"nodes": nodes, "edges": edges, "crossings": crossings}


def _make_from_solution(coords: list[tuple[int, int]], bridge_counts: list[tuple[int, int, int]]) -> dict[str, Any]:
    deg = [0] * len(coords)
    for u, v, k in bridge_counts:
        deg[u] += k
        deg[v] += k
    islands = [(coords[i][0], coords[i][1], deg[i]) for i in range(len(coords))]
    return _build_puzzle(islands)


PUZZLES: dict[str, dict[str, Any]] = {
    "classic_6x6": _make_from_solution(
        coords=[
            (0, 0), (0, 2), (0, 5),
            (2, 0), (2, 2), (2, 5),
            (4, 0), (4, 3), (4, 5),
            (5, 3),
        ],
        bridge_counts=[
            (0, 1, 2), (1, 2, 1),
            (0, 3, 1), (1, 4, 1), (2, 5, 2),
            (3, 4, 1), (4, 5, 2),
            (3, 6, 2), (5, 8, 1),
            (6, 7, 1), (7, 8, 1), (7, 9, 2),
        ],
    ),
    "classic_7x7": _make_from_solution(
        coords=[
            (0, 0), (0, 3), (0, 6),
            (2, 0), (2, 2), (2, 4), (2, 6),
            (4, 0), (4, 3), (4, 6),
            (6, 0), (6, 2), (6, 4), (6, 6),
        ],
        bridge_counts=[
            (0, 1, 1), (1, 2, 2),
            (0, 3, 2), (2, 6, 1),
            (3, 4, 1), (4, 5, 2), (5, 6, 1),
            (3, 7, 1), (6, 9, 2),
            (7, 8, 2), (8, 9, 1),
            (7, 10, 1), (9, 13, 1),
            (10, 11, 2), (11, 12, 1), (12, 13, 2),
        ],
    ),
}


def _evaluate(p: dict[str, Any], counts: list[int]) -> tuple[bool, int, bool]:
    nodes = p["nodes"]
    edges = p["edges"]
    crossings = p["crossings"]

    deg = [0] * len(nodes)
    adj: list[list[int]] = [[] for _ in range(len(nodes))]
    crossing_bad = 0

    for ei, k in enumerate(counts):
        if k > 0:
            u, v = edges[ei]["u"], edges[ei]["v"]
            deg[u] += k
            deg[v] += k
            adj[u].append(v)
            adj[v].append(u)
            for ej in crossings[ei]:
                if ej > ei and counts[ej] > 0:
                    crossing_bad += 1

    deg_bad = sum(abs(deg[i] - nodes[i]["deg"]) for i in range(len(nodes)))
    conflicts = deg_bad + crossing_bad

    connected = False
    if nodes:
        seen = {0}
        q = deque([0])
        while q:
            u = q.popleft()
            for w in adj[u]:
                if w not in seen:
                    seen.add(w)
                    q.append(w)
        connected = len(seen) == len(nodes)
    if not connected:
        conflicts += 1

    return (deg_bad == 0 and crossing_bad == 0 and connected), conflicts, connected


class HashiBridgesEnv:
    """Pure-Python deterministic Hashiwokakero (Bridges) environment."""

    game_id: str = "hashi_bridges"
    env_name: str = "HashiBridgesEnv"
    tick_rate_hz: float = 1.0
    metric_label: str = "final_score"
    higher_is_better: bool = True

    def __init__(self, level_id: str = "classic_6x6", seed: int = 42) -> None:
        self.level_id = level_id
        self.seed = seed
        self.counts: list[int] = []
        self.moves = 0
        self.conflicts = 0
        self.connected = False
        self.solved = False
        self.reset(level_id=level_id, seed=seed)

    def reset(self, level_id: str = "classic_6x6", seed: int = 42) -> dict[str, Any]:
        if level_id not in PUZZLES:
            raise ValueError(f"Unknown level_id {level_id!r}")
        self.level_id = level_id
        self.seed = int(seed)
        self.counts = [0] * len(PUZZLES[level_id]["edges"])
        self.moves = 0
        self._recompute()
        return self.snapshot()

    def _recompute(self) -> None:
        self.solved, self.conflicts, self.connected = _evaluate(PUZZLES[self.level_id], self.counts)

    def step(self, action: list[int] | tuple[int, int]) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        ei, k = int(action[0]), int(action[1])
        if not (0 <= ei < len(self.counts)):
            raise ValueError(f"Invalid edge index {ei}")
        if k not in (0, 1, 2):
            raise ValueError(f"Invalid bridge count {k}")
        self.counts[ei] = k
        self.moves += 1
        self._recompute()
        reward = 100.0 if self.solved else -float(self.conflicts) * 0.1
        return self.snapshot(), reward, self.solved, {
            "moves": self.moves,
            "conflicts": self.conflicts,
            "connected": self.connected,
            "solved": self.solved,
        }

    def score(self) -> float:
        if self.solved:
            return round(1000.0 - self.moves * 0.5, 4)
        return round(max(0.0, 200.0 - self.conflicts * 15.0 - self.moves * 0.2), 4)

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "counts": self.counts[:],
            "moves": self.moves,
            "conflicts": self.conflicts,
            "connected": self.connected,
            "solved": self.solved,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = snap["level_id"]
        self.seed = snap["seed"]
        self.counts = snap["counts"][:]
        self.moves = snap["moves"]
        self.conflicts = snap["conflicts"]
        self.connected = snap["connected"]
        self.solved = snap["solved"]

    def state_hash(self) -> str:
        payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
        return "sha256:" + hashlib.sha256(payload).hexdigest()


def run_greedy_baseline(level_id: str, seed: int) -> tuple[list[list[int]], dict[str, Any]]:
    """Naive greedy baseline: connects each island in order without crossing/connectivity checks."""
    p = PUZZLES[level_id]
    nodes, edges = p["nodes"], p["edges"]
    counts = [0] * len(edges)
    deg = [0] * len(nodes)
    actions: list[list[int]] = []
    for ei, e in enumerate(edges):
        u, v = e["u"], e["v"]
        rem = min(nodes[u]["deg"] - deg[u], nodes[v]["deg"] - deg[v], 2)
        if rem > 0:
            counts[ei] = rem
            deg[u] += rem
            deg[v] += rem
            actions.append([ei, rem])
    return actions, {"strategy": "greedy_edge_order_baseline"}


def run_constraint_backtrack_solver(level_id: str, seed: int) -> tuple[list[list[int]], dict[str, Any]]:
    """Exact constraint-propagation + backtracking solver checking degrees, crossings, and connectivity."""
    p = PUZZLES[level_id]
    nodes, edges, crossings = p["nodes"], p["edges"], p["crossings"]
    n_nodes = len(nodes)
    n_edges = len(edges)

    inc: list[list[int]] = [[] for _ in range(n_nodes)]
    for ei, e in enumerate(edges):
        inc[e["u"]].append(ei)
        inc[e["v"]].append(ei)

    stats = {"backtracks": 0, "nodes": 0}
    solution: list[int] | None = None

    def propagate(state: list[int]) -> bool:
        changed = True
        while changed:
            changed = False
            # Crossing exclusion: if edge has >= 1 bridge, all crossing edges must be 0
            for ei in range(n_edges):
                if state[ei] > 0:
                    for ej in crossings[ei]:
                        if state[ej] > 0:
                            return False
                        if state[ej] == -1:
                            state[ej] = 0
                            changed = True

            # Degree bounds per island
            for i in range(n_nodes):
                target = nodes[i]["deg"]
                assigned = 0
                unk: list[int] = []
                for ei in inc[i]:
                    if state[ei] >= 0:
                        assigned += state[ei]
                    else:
                        unk.append(ei)
                rem = target - assigned
                if rem < 0 or rem > 2 * len(unk):
                    return False
                if rem == 0 and unk:
                    for ei in unk:
                        state[ei] = 0
                    changed = True
                elif rem == 2 * len(unk) and unk:
                    for ei in unk:
                        state[ei] = 2
                    changed = True
                elif len(unk) == 1:
                    if rem in (0, 1, 2):
                        state[unk[0]] = rem
                        changed = True
                    else:
                        return False
                elif rem == 1 and len(unk) == 1:
                    state[unk[0]] = 1
                    changed = True
        return True

    def is_potentially_connected(state: list[int]) -> bool:
        adj: list[list[int]] = [[] for _ in range(n_nodes)]
        for ei, val in enumerate(state):
            if val != 0:
                u, v = edges[ei]["u"], edges[ei]["v"]
                adj[u].append(v)
                adj[v].append(u)
        seen = {0}
        q = deque([0])
        while q:
            u = q.popleft()
            for w in adj[u]:
                if w not in seen:
                    seen.add(w)
                    q.append(w)
        return len(seen) == n_nodes

    def pick_edge(state: list[int]) -> int:
        best_ei = -1
        best_score = -1
        for ei in range(n_edges):
            if state[ei] != -1:
                continue
            u, v = edges[ei]["u"], edges[ei]["v"]
            u_unk = sum(1 for x in inc[u] if state[x] == -1)
            v_unk = sum(1 for x in inc[v] if state[x] == -1)
            sc = 20 - min(u_unk, v_unk) * 2 + len(crossings[ei])
            if sc > best_score:
                best_score = sc
                best_ei = ei
        return best_ei

    def dfs(state: list[int]) -> bool:
        nonlocal solution
        stats["nodes"] += 1
        if not propagate(state):
            return False
        if not is_potentially_connected(state):
            return False
        ei = pick_edge(state)
        if ei == -1:
            ok, _, _ = _evaluate(p, state)
            if ok:
                solution = state[:]
                return True
            return False
        for val in (2, 1, 0):
            nxt = state[:]
            nxt[ei] = val
            if dfs(nxt):
                return True
            stats["backtracks"] += 1
        return False

    init_state = [-1] * n_edges
    ok = dfs(init_state)
    actions: list[list[int]] = []
    if ok and solution is not None:
        for ei, val in enumerate(solution):
            if val > 0:
                actions.append([ei, val])
    return actions, {
        "strategy": "constraint_prop_crossing_connectivity_dfs",
        "solved_by_search": ok,
        "backtracks": stats["backtracks"],
        "nodes": stats["nodes"],
    }


def replay_once(level_id: str, seed: int, actions: list[list[int]]) -> dict[str, Any]:
    env = HashiBridgesEnv(level_id=level_id, seed=seed)
    for act in actions:
        env.step(act)
    return {
        "moves": env.moves,
        "conflicts": env.conflicts,
        "connected": env.connected,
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

    t = HashiBridgesEnv("classic_6x6", 42)
    s0, h0 = t.snapshot(), t.state_hash()
    t.step([0, 1])
    t.restore(s0)
    assert t.state_hash() == h0, "snapshot/restore mismatch"

    summary = []
    for level_id in PUZZLES:
        seed = 42
        for agent_id, fn in [
            ("greedy_edge_order_baseline", run_greedy_baseline),
            ("constraint_backtrack_solver", run_constraint_backtrack_solver),
        ]:
            actions, extra = fn(level_id, seed)
            r1 = replay_once(level_id, seed, actions)
            r2 = replay_once(level_id, seed, actions)
            assert r1 == r2, f"Non-deterministic {level_id}/{agent_id}"
            rec = {
                "schema_version": "1.0",
                "game_id": HashiBridgesEnv.game_id,
                "env_name": HashiBridgesEnv.env_name,
                "commit_sha": commit_sha,
                "level_id": level_id,
                "agent_id": agent_id,
                "rng_seed": seed,
                "tick_rate_hz": HashiBridgesEnv.tick_rate_hz,
                "actions": actions,
                "moves": r1["moves"],
                "conflicts": r1["conflicts"],
                "connected": r1["connected"],
                "solved": r1["solved"],
                "final_score": r1["final_score"],
                "frames_or_moves": r1["moves"],
                "metric_label": HashiBridgesEnv.metric_label,
                "higher_is_better": HashiBridgesEnv.higher_is_better,
                "determinism_hash": r1["determinism_hash"],
                "verified_double_run": True,
                "verified_at": now_iso,
                "extra": extra,
            }
            out = runs_dir / f"batchh_hashi_bridges_{level_id}_{agent_id}.json"
            out.write_text(json.dumps(rec, indent=2) + "\n", encoding="utf-8")
            summary.append({
                "file": str(out.relative_to(root)),
                "level_id": level_id,
                "agent_id": agent_id,
                "moves": r1["moves"],
                "conflicts": r1["conflicts"],
                "connected": r1["connected"],
                "solved": r1["solved"],
                "final_score": r1["final_score"],
                "hash": r1["determinism_hash"],
            })
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
