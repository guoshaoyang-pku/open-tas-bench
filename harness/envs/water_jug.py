#!/usr/bin/env python3
"""Deterministic Water Jug exact measure puzzles (2-jug and 3-jug variants).

Usage:
    python3 harness/envs/water_jug.py --run-all
    python3 harness/envs/water_jug.py --verify-all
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

LEVELS: dict[str, dict[str, Any]] = {
    "jug-2-5-3-4": {
        "capacities": (5, 3),
        "start": (0, 0),
        "target": 4,
        "allow_tap": True,
        "description": "Classic 2-jug (5L, 3L) measure 4L with tap fill/empty/pour.",
    },
    "jug-3-8-5-3-4": {
        "capacities": (8, 5, 3),
        "start": (8, 0, 0),
        "target": 4,
        "allow_tap": False,
        "description": "Classic 3-jug (8L, 5L, 3L) closed pour-only puzzle to measure 4L.",
    },
    "jug-3-12-8-5-6": {
        "capacities": (12, 8, 5),
        "start": (12, 0, 0),
        "target": 6,
        "allow_tap": False,
        "description": "Classic 3-jug (12L, 8L, 5L) closed pour-only puzzle to measure 6L.",
    },
}


def _legal_actions(state: tuple[int, ...], caps: tuple[int, ...], allow_tap: bool) -> list[list[Any]]:
    n = len(caps)
    acts: list[list[Any]] = []
    if allow_tap:
        for i in range(n):
            if state[i] < caps[i]:
                acts.append(["fill", i])
            if state[i] > 0:
                acts.append(["empty", i])
    for i in range(n):
        if state[i] == 0:
            continue
        for j in range(n):
            if i != j and state[j] < caps[j]:
                acts.append(["pour", i, j])
    return acts


def _apply_action(state: tuple[int, ...], action: list[Any], caps: tuple[int, ...], allow_tap: bool) -> tuple[int, ...]:
    op = action[0]
    lst = list(state)
    if op == "fill" and allow_tap:
        i = int(action[1])
        lst[i] = caps[i]
    elif op == "empty" and allow_tap:
        i = int(action[1])
        lst[i] = 0
    elif op == "pour":
        i, j = int(action[1]), int(action[2])
        amt = min(lst[i], caps[j] - lst[j])
        lst[i] -= amt
        lst[j] += amt
    else:
        raise ValueError(f"Illegal action {action!r} (allow_tap={allow_tap})")
    return tuple(lst)


class WaterJugEnv(BaseEnv):
    game_id = "water_jug"
    tick_rate_hz = 1.0
    metric_label = "pours"
    higher_is_better = False

    def __init__(self, max_moves: int = 80) -> None:
        self.max_moves = max_moves
        self.level_id = "jug-2-5-3-4"
        self.seed = 0
        self.caps: tuple[int, ...] = (5, 3)
        self.allow_tap = True
        self.target = 4
        self.state: tuple[int, ...] = (0, 0)
        self.moves = 0
        self.solved = False
        self.reset(level_id="jug-2-5-3-4", seed=0)

    def reset(self, level_id: str = "jug-2-5-3-4", seed: int = 0) -> dict[str, Any]:
        if level_id not in LEVELS:
            raise ValueError(f"Unknown level_id={level_id!r}. Available: {sorted(LEVELS)}")
        lvl = LEVELS[level_id]
        self.level_id = level_id
        self.seed = int(seed)
        self.caps = tuple(lvl["capacities"])
        self.allow_tap = bool(lvl["allow_tap"])
        self.target = int(lvl["target"])
        self.state = tuple(lvl["start"])
        self.moves = 0
        self.solved = self.target in self.state
        return self._obs()

    def _obs(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "state": list(self.state),
            "capacities": list(self.caps),
            "target": self.target,
            "moves": self.moves,
            "solved": self.solved,
        }

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.solved or self.moves >= self.max_moves:
            return self._obs(), 0.0, True, {"solved": self.solved, "moved": False, "moves": self.moves}
        old = self.state
        self.state = _apply_action(self.state, list(action), self.caps, self.allow_tap)
        moved = self.state != old
        self.moves += 1
        self.solved = self.target in self.state
        reward = 99.0 if self.solved else (-1.0 if moved else -1.5)
        done = self.solved or self.moves >= self.max_moves
        return self._obs(), reward, done, {"solved": self.solved, "moved": moved, "state": list(self.state), "moves": self.moves}

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "state": list(self.state),
            "target": self.target,
            "moves": self.moves,
            "solved": self.solved,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = str(snap["level_id"])
        self.seed = int(snap["seed"])
        lvl = LEVELS[self.level_id]
        self.caps = tuple(lvl["capacities"])
        self.allow_tap = bool(lvl["allow_tap"])
        self.target = int(snap["target"])
        self.state = tuple(int(x) for x in snap["state"])
        self.moves = int(snap["moves"])
        self.solved = bool(snap["solved"])

    def score(self) -> float:
        return float(self.moves) if self.solved else float(self.moves + 1000)

    def state_hash(self) -> str:
        payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
        return "sha256:" + hashlib.sha256(payload).hexdigest()


def bfs_optimal_solver(level_id: str = "jug-2-5-3-4", seed: int = 0) -> tuple[list[list[Any]], dict[str, Any]]:
    t0 = time.perf_counter()
    lvl = LEVELS[level_id]
    caps = tuple(lvl["capacities"])
    allow_tap = bool(lvl["allow_tap"])
    start = tuple(lvl["start"])
    target = int(lvl["target"])
    if target in start:
        return [], {"solved": True, "nodes_expanded": 0, "optimal_pours": 0, "elapsed_ms": 0.0}
    parent: dict[tuple[int, ...], tuple[tuple[int, ...] | None, list[Any] | None]] = {start: (None, None)}
    q: collections.deque[tuple[int, ...]] = collections.deque([start])
    expanded = 0
    goal_state: tuple[int, ...] | None = None
    while q:
        cur = q.popleft()
        expanded += 1
        for act in _legal_actions(cur, caps, allow_tap):
            nxt = _apply_action(cur, act, caps, allow_tap)
            if nxt in parent:
                continue
            parent[nxt] = (cur, act)
            if target in nxt:
                goal_state = nxt
                break
            q.append(nxt)
        if goal_state is not None:
            break
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    if goal_state is None:
        return [], {"solved": False, "nodes_expanded": expanded, "visited_states": len(parent), "elapsed_ms": round(elapsed_ms, 2)}
    actions: list[list[Any]] = []
    cur_s: tuple[int, ...] | None = goal_state
    while cur_s is not None and parent[cur_s][0] is not None:
        prev_s, act = parent[cur_s]
        assert act is not None
        actions.append(act)
        cur_s = prev_s
    actions.reverse()
    return actions, {"solved": True, "nodes_expanded": expanded, "visited_states": len(parent), "optimal_pours": len(actions), "elapsed_ms": round(elapsed_ms, 2)}


def random_baseline(level_id: str = "jug-2-5-3-4", seed: int = 0, max_moves: int = 60) -> tuple[list[list[Any]], dict[str, Any]]:
    t0 = time.perf_counter()
    rng = random.Random(seed)
    env = WaterJugEnv(max_moves=max_moves)
    env.reset(level_id=level_id, seed=seed)
    actions: list[list[Any]] = []
    prev_state: tuple[int, ...] | None = None
    for _ in range(max_moves):
        if env.solved:
            break
        legal = _legal_actions(env.state, env.caps, env.allow_tap)
        if prev_state is not None:
            nb = [a for a in legal if _apply_action(env.state, a, env.caps, env.allow_tap) != prev_state]
            if nb:
                legal = nb
        act = rng.choice(legal)
        prev_state = env.state
        actions.append(act)
        env.step(act)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return actions, {"solved": env.solved, "pours_taken": len(actions), "elapsed_ms": round(elapsed_ms, 2)}


def _get_commit_sha() -> str:
    try:
        res = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True, timeout=5, check=False)
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip()
    except Exception:
        pass
    return "0000000000000000000000000000000000000000"


def _replay_once(level_id: str, seed: int, actions: list[list[Any]]) -> dict[str, Any]:
    env = WaterJugEnv(max_moves=max(80, len(actions) + 1))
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
    return True, f"OK solved={r1['solved']} pours={r1['frames_or_moves']} {r1['determinism_hash'][:19]}..."


def run_all() -> int:
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    commit_sha = _get_commit_sha()
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()
    seed = 0

    for level_id in sorted(LEVELS):
        opt_actions, opt_extra = bfs_optimal_solver(level_id, seed)
        opt_pours = len(opt_actions) if opt_extra.get("solved") else None
        for agent_id, tier, (actions, extra), notes in [
            ("random_baseline", "baseline", random_baseline(level_id, seed), "Deterministic non-backtracking random legal pour baseline (60 pour cap)."),
            ("bfs_optimal_solver", "solver", (opt_actions, opt_extra), "Exact BFS over water-jug volume state space (minimum pours)."),
        ]:
            res = _replay_once(level_id, seed, actions)
            gap = (res["frames_or_moves"] - opt_pours) if (res["solved"] and opt_pours is not None) else None
            record = {
                "schema_version": "1.0",
                "game_id": WaterJugEnv.game_id,
                "commit_sha": commit_sha,
                "level_id": level_id,
                "rng_seed": seed,
                "tick_rate_hz": WaterJugEnv.tick_rate_hz,
                "actions": actions,
                "final_score": res["final_score"],
                "frames_or_moves": res["frames_or_moves"],
                "metric_label": WaterJugEnv.metric_label,
                "higher_is_better": WaterJugEnv.higher_is_better,
                "determinism_hash": res["determinism_hash"],
                "agent_id": agent_id,
                "agent_tier": tier,
                "verified_at": now_iso,
                "verified_double_run": False,
                "notes": notes,
                "extra": {**res["info"], **extra, "optimal_pours": opt_pours, "optimal_gap": gap},
            }
            ok, msg = verify_double_run(record)
            if not ok:
                print(f"[FAIL] {level_id}/{agent_id}: {msg}", file=sys.stderr)
                return 1
            record["verified_double_run"] = True
            out = RUNS_DIR / f"water_jug_{level_id}_{agent_id}.json"
            out.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
            print(f"{level_id:<16} {agent_id:<20} solved={str(res['solved']):<5} pours={res['frames_or_moves']:<3} opt={str(opt_pours):<4} gap={str(gap):<4} {res['determinism_hash'][:22]}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--run-all", action="store_true")
    parser.add_argument("--verify-all", action="store_true")
    args = parser.parse_args()
    if args.verify_all:
        for p in sorted(RUNS_DIR.glob("water_jug_*.json")):
            ok, msg = verify_double_run(json.loads(p.read_text()))
            print(f"[{'PASS' if ok else 'FAIL'}] {p.name}: {msg}")
            if not ok:
                return 1
        return 0
    return run_all()


if __name__ == "__main__":
    raise SystemExit(main())
