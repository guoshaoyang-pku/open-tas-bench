#!/usr/bin/env python3
"""Deterministic Klotski / Huarong Dao (4x5 classic sliding block puzzle).

Classic layout (Heng Dao Li Ma):
    V0 C  C  V1
    V0 C  C  V1
    V2 H  H  V3
    V2 P0 P1 V3
    P2 .  .  P3

Goal: move the 2x2 block C (Cao Cao) to top-left (3, 1) (bottom-center exit).
One move slides one block by 1 cell in {U, D, L, R}.

Usage:
    python3 harness/envs/klotski.py --run-all
    python3 harness/envs/klotski.py --verify-all
"""
from __future__ import annotations

import argparse
import collections
import datetime as dt
import hashlib
import json
import random
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

try:
    from harness.runner import BaseEnv
except Exception:  # pragma: no cover
    class BaseEnv:  # type: ignore[no-redef]
        game_id: str
        tick_rate_hz: float
        metric_label: str
        higher_is_better: bool = False

        def state_hash(self) -> str:
            payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
            return "sha256:" + hashlib.sha256(payload).hexdigest()

RUNS_DIR = ROOT / "submissions" / "runs"

ROWS, COLS = 5, 4
DIRS: dict[str, tuple[int, int]] = {"U": (-1, 0), "D": (1, 0), "L": (0, -1), "R": (0, 1)}
DIR_ORDER = ("U", "D", "L", "R")

# Pieces: (id, height, width, start_r, start_c, type_code)
# Order fixed so snapshot & actions are canonical.
PIECES_INIT: tuple[tuple[str, int, int, int, int, int], ...] = (
    ("C", 2, 2, 0, 1, 1),   # Cao Cao (2x2) -> goal (3, 1)
    ("H", 1, 2, 2, 1, 2),   # Horizontal (1x2)
    ("V0", 2, 1, 0, 0, 3),  # Vertical (2x1)
    ("V1", 2, 1, 0, 3, 3),
    ("V2", 2, 1, 2, 0, 3),
    ("V3", 2, 1, 2, 3, 3),
    ("P0", 1, 1, 3, 1, 4),  # Pawn (1x1)
    ("P1", 1, 1, 3, 2, 4),
    ("P2", 1, 1, 4, 0, 4),
    ("P3", 1, 1, 4, 3, 4),
)
PIECE_SHAPES = tuple((h, w, t) for _, h, w, _, _, t in PIECES_INIT)
PIECE_NAMES = tuple(name for name, *_ in PIECES_INIT)
LEVELS: dict[str, tuple[tuple[int, int], ...]] = {
    "heng-dao-li-ma": tuple((r, c) for _, _, _, r, c, _ in PIECES_INIT),
}
GOAL_C_POS = (3, 1)


def _board_key(positions: tuple[tuple[int, int], ...]) -> bytes:
    """Canonical board signature modulo interchangeable same-shape pieces & L/R mirror."""
    g1 = [0] * 20
    g2 = [0] * 20
    for i, (r, c) in enumerate(positions):
        h, w, t = PIECE_SHAPES[i]
        for dr in range(h):
            for dc in range(w):
                rr, cc = r + dr, c + dc
                g1[rr * 4 + cc] = t
                g2[rr * 4 + (3 - cc)] = t
    b1 = bytes(g1)
    b2 = bytes(g2)
    return b1 if b1 <= b2 else b2


def _build_grid(positions: tuple[tuple[int, int], ...]) -> list[int]:
    grid = [-1] * 20
    for i, (r, c) in enumerate(positions):
        h, w, _ = PIECE_SHAPES[i]
        for dr in range(h):
            for dc in range(w):
                grid[(r + dr) * 4 + (c + dc)] = i
    return grid


def _legal_moves(positions: tuple[tuple[int, int], ...]) -> list[tuple[int, str]]:
    grid = _build_grid(positions)
    moves: list[tuple[int, str]] = []
    for i, (r, c) in enumerate(positions):
        h, w, _ = PIECE_SHAPES[i]
        for d in DIR_ORDER:
            dr, dc = DIRS[d]
            nr, nc = r + dr, c + dc
            if nr < 0 or nc < 0 or nr + h > ROWS or nc + w > COLS:
                continue
            ok = True
            for rr in range(nr, nr + h):
                for cc in range(nc, nc + w):
                    occ = grid[rr * 4 + cc]
                    if occ != -1 and occ != i:
                        ok = False
                        break
                if not ok:
                    break
            if ok:
                moves.append((i, d))
    return moves


def _apply_move(positions: tuple[tuple[int, int], ...], piece_idx: int, direction: str) -> tuple[tuple[int, int], ...]:
    dr, dc = DIRS[direction]
    r, c = positions[piece_idx]
    lst = list(positions)
    lst[piece_idx] = (r + dr, c + dc)
    return tuple(lst)


class KlotskiEnv(BaseEnv):
    game_id = "klotski"
    tick_rate_hz = 1.0
    metric_label = "moves"
    higher_is_better = False

    def __init__(self, max_moves: int = 300) -> None:
        self.max_moves = max_moves
        self.level_id = "heng-dao-li-ma"
        self.seed = 0
        self.positions: tuple[tuple[int, int], ...] = LEVELS[self.level_id]
        self.moves = 0
        self.solved = False
        self.reset(level_id="heng-dao-li-ma", seed=0)

    def reset(self, level_id: str = "heng-dao-li-ma", seed: int = 0) -> dict[str, Any]:
        if level_id not in LEVELS:
            raise ValueError(f"Unknown level_id={level_id!r}. Available: {sorted(LEVELS)}")
        self.level_id = level_id
        self.seed = int(seed)
        self.positions = LEVELS[level_id]
        self.moves = 0
        self.solved = self.positions[0] == GOAL_C_POS
        return self._obs()

    def _obs(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "positions": [list(p) for p in self.positions],
            "moves": self.moves,
            "solved": self.solved,
        }

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.solved or self.moves >= self.max_moves:
            return self._obs(), 0.0, True, {"solved": self.solved, "moved": False, "moves": self.moves}
        pi, d = int(action[0]), str(action[1]).upper()
        legal = _legal_moves(self.positions)
        if (pi, d) in legal:
            self.positions = _apply_move(self.positions, pi, d)
            moved = True
        else:
            moved = False
        self.moves += 1
        self.solved = self.positions[0] == GOAL_C_POS
        reward = 99.0 if self.solved else (-1.0 if moved else -2.0)
        done = self.solved or self.moves >= self.max_moves
        return self._obs(), reward, done, {"solved": self.solved, "moved": moved, "piece": PIECE_NAMES[pi], "dir": d, "moves": self.moves}

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "positions": [list(p) for p in self.positions],
            "moves": self.moves,
            "solved": self.solved,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = str(snap["level_id"])
        self.seed = int(snap["seed"])
        self.positions = tuple((int(p[0]), int(p[1])) for p in snap["positions"])
        self.moves = int(snap["moves"])
        self.solved = bool(snap["solved"])

    def score(self) -> float:
        return float(self.moves) if self.solved else float(self.moves + 1000)

    def state_hash(self) -> str:
        payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
        return "sha256:" + hashlib.sha256(payload).hexdigest()


def bfs_optimal_solver(level_id: str = "heng-dao-li-ma", seed: int = 0) -> tuple[list[list[Any]], dict[str, Any]]:
    t0 = time.perf_counter()
    start = LEVELS[level_id]
    if start[0] == GOAL_C_POS:
        return [], {"solved": True, "nodes_expanded": 0, "optimal_moves": 0, "elapsed_ms": 0.0}

    visited: set[bytes] = {_board_key(start)}
    nodes: list[tuple[tuple[tuple[int, int], ...], int, tuple[int, str] | None]] = [(start, -1, None)]
    q: collections.deque[int] = collections.deque([0])
    expanded = 0
    found = -1

    while q:
        idx = q.popleft()
        pos = nodes[idx][0]
        expanded += 1
        for pi, d in _legal_moves(pos):
            nxt = _apply_move(pos, pi, d)
            if nxt[0] == GOAL_C_POS:
                nodes.append((nxt, idx, (pi, d)))
                found = len(nodes) - 1
                break
            k = _board_key(nxt)
            if k not in visited:
                visited.add(k)
                nodes.append((nxt, idx, (pi, d)))
                q.append(len(nodes) - 1)
        if found != -1:
            break

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    if found == -1:
        return [], {"solved": False, "nodes_expanded": expanded, "visited_states": len(visited), "elapsed_ms": round(elapsed_ms, 2)}

    actions: list[list[Any]] = []
    cur = found
    while nodes[cur][1] != -1:
        act = nodes[cur][2]
        assert act is not None
        actions.append([act[0], act[1]])
        cur = nodes[cur][1]
    actions.reverse()
    return actions, {"solved": True, "nodes_expanded": expanded, "visited_states": len(visited), "optimal_moves": len(actions), "elapsed_ms": round(elapsed_ms, 2)}


def random_baseline(level_id: str = "heng-dao-li-ma", seed: int = 0, max_moves: int = 250) -> tuple[list[list[Any]], dict[str, Any]]:
    t0 = time.perf_counter()
    rng = random.Random(seed)
    env = KlotskiEnv(max_moves=max_moves)
    env.reset(level_id=level_id, seed=seed)
    actions: list[list[Any]] = []
    prev_pos: tuple[tuple[int, int], ...] | None = None
    for _ in range(max_moves):
        if env.solved:
            break
        legal = _legal_moves(env.positions)
        if prev_pos is not None:
            non_back = [m for m in legal if _apply_move(env.positions, m[0], m[1]) != prev_pos]
            if non_back:
                legal = non_back
        pi, d = rng.choice(legal)
        prev_pos = env.positions
        actions.append([pi, d])
        env.step((pi, d))
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return actions, {"solved": env.solved, "moves_taken": len(actions), "elapsed_ms": round(elapsed_ms, 2)}


def _get_commit_sha() -> str:
    try:
        res = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True, timeout=5, check=False)
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip()
    except Exception:
        pass
    return "0000000000000000000000000000000000000000"


def _replay_once(level_id: str, seed: int, actions: list[list[Any]]) -> dict[str, Any]:
    env = KlotskiEnv(max_moves=max(300, len(actions) + 1))
    env.reset(level_id=level_id, seed=seed)
    done = False
    steps = 0
    info: dict[str, Any] = {}
    for a in actions:
        if done:
            break
        _, _, done, info = env.step(a)
        steps += 1
    return {"solved": env.solved, "final_score": env.score(), "frames_or_moves": steps, "determinism_hash": env.state_hash(), "info": info}


def verify_double_run(record: dict[str, Any]) -> tuple[bool, str]:
    r1 = _replay_once(record["level_id"], int(record["rng_seed"]), record["actions"])
    r2 = _replay_once(record["level_id"], int(record["rng_seed"]), record["actions"])
    if r1["determinism_hash"] != r2["determinism_hash"] or r1["final_score"] != r2["final_score"]:
        return False, "non-deterministic replay"
    if r1["determinism_hash"] != record["determinism_hash"] or r1["final_score"] != record["final_score"]:
        return False, "mismatch vs recorded"
    return True, f"OK solved={r1['solved']} moves={r1['frames_or_moves']} {r1['determinism_hash'][:19]}..."


def run_all() -> int:
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    commit_sha = _get_commit_sha()
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()
    seed = 0

    for level_id in sorted(LEVELS):
        opt_actions, opt_extra = bfs_optimal_solver(level_id, seed)
        opt_moves = len(opt_actions) if opt_extra.get("solved") else None
        for agent_id, tier, (actions, extra), notes in [
            ("random_baseline", "baseline", random_baseline(level_id, seed), "Deterministic non-backtracking random legal move baseline (250 move cap)."),
            ("bfs_optimal_solver", "solver", (opt_actions, opt_extra), "Exact BFS over symmetry-reduced 4x5 Klotski state space (minimum single-cell moves)."),
        ]:
            res = _replay_once(level_id, seed, actions)
            gap = (res["frames_or_moves"] - opt_moves) if (res["solved"] and opt_moves is not None) else None
            record = {
                "schema_version": "1.0",
                "game_id": KlotskiEnv.game_id,
                "commit_sha": commit_sha,
                "level_id": level_id,
                "rng_seed": seed,
                "tick_rate_hz": KlotskiEnv.tick_rate_hz,
                "actions": actions,
                "final_score": res["final_score"],
                "frames_or_moves": res["frames_or_moves"],
                "metric_label": KlotskiEnv.metric_label,
                "higher_is_better": KlotskiEnv.higher_is_better,
                "determinism_hash": res["determinism_hash"],
                "agent_id": agent_id,
                "agent_tier": tier,
                "verified_at": now_iso,
                "verified_double_run": False,
                "notes": notes,
                "extra": {**res["info"], **extra, "optimal_moves": opt_moves, "optimal_gap": gap},
            }
            ok, msg = verify_double_run(record)
            if not ok:
                print(f"[FAIL] {level_id}/{agent_id}: {msg}", file=sys.stderr)
                return 1
            record["verified_double_run"] = True
            out = RUNS_DIR / f"klotski_{level_id}_{agent_id}.json"
            out.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
            print(f"{level_id:<16} {agent_id:<20} solved={str(res['solved']):<5} moves={res['frames_or_moves']:<4} opt={str(opt_moves):<4} gap={str(gap):<4} {res['determinism_hash'][:22]}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--run-all", action="store_true")
    parser.add_argument("--verify-all", action="store_true")
    args = parser.parse_args()
    if args.verify_all:
        for p in sorted(RUNS_DIR.glob("klotski_*.json")):
            ok, msg = verify_double_run(json.loads(p.read_text()))
            print(f"[{'PASS' if ok else 'FAIL'}] {p.name}: {msg}")
            if not ok:
                return 1
        return 0
    return run_all()


if __name__ == "__main__":
    raise SystemExit(main())
