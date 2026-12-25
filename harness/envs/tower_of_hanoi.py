#!/usr/bin/env python3
"""Deterministic Tower of Hanoi (3-peg 5-disk, 3-peg 7-disk, 4-peg Frame-Stewart).

Usage:
    python3 harness/envs/tower_of_hanoi.py --run-all
    python3 harness/envs/tower_of_hanoi.py --verify-all
"""
from __future__ import annotations

import argparse
import datetime as dt
import functools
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
    "hanoi-3p-5d": {"pegs": 3, "disks": 5, "target_peg": 2, "optimal_moves": 31},
    "hanoi-3p-7d": {"pegs": 3, "disks": 7, "target_peg": 2, "optimal_moves": 127},
    "hanoi-4p-7d": {"pegs": 4, "disks": 7, "target_peg": 3, "optimal_moves": 25},
}


def _legal_moves(pegs: list[list[int]]) -> list[list[int]]:
    moves: list[list[int]] = []
    n = len(pegs)
    for i in range(n):
        if not pegs[i]:
            continue
        top = pegs[i][-1]
        for j in range(n):
            if i == j:
                continue
            if not pegs[j] or pegs[j][-1] > top:
                moves.append([i, j])
    return moves


class TowerOfHanoiEnv(BaseEnv):
    game_id = "tower_of_hanoi"
    tick_rate_hz = 1.0
    metric_label = "moves"
    higher_is_better = False

    def __init__(self, max_moves: int = 500) -> None:
        self.max_moves = max_moves
        self.level_id = "hanoi-3p-5d"
        self.seed = 0
        self.num_pegs = 3
        self.num_disks = 5
        self.target_peg = 2
        self.pegs: list[list[int]] = []
        self.moves = 0
        self.solved = False
        self.reset(level_id="hanoi-3p-5d", seed=0)

    def reset(self, level_id: str = "hanoi-3p-5d", seed: int = 0) -> dict[str, Any]:
        if level_id not in LEVELS:
            raise ValueError(f"Unknown level_id={level_id!r}. Available: {sorted(LEVELS)}")
        lvl = LEVELS[level_id]
        self.level_id = level_id
        self.seed = int(seed)
        self.num_pegs = int(lvl["pegs"])
        self.num_disks = int(lvl["disks"])
        self.target_peg = int(lvl["target_peg"])
        self.pegs = [list(range(self.num_disks, 0, -1))] + [[] for _ in range(self.num_pegs - 1)]
        self.moves = 0
        self.solved = False
        return self._obs()

    def _obs(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "pegs": [list(p) for p in self.pegs],
            "target_peg": self.target_peg,
            "moves": self.moves,
            "solved": self.solved,
        }

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.solved or self.moves >= self.max_moves:
            return self._obs(), 0.0, True, {"solved": self.solved, "moved": False, "moves": self.moves}
        src, dst = int(action[0]), int(action[1])
        legal = (
            0 <= src < self.num_pegs
            and 0 <= dst < self.num_pegs
            and src != dst
            and len(self.pegs[src]) > 0
            and (not self.pegs[dst] or self.pegs[dst][-1] > self.pegs[src][-1])
        )
        if legal:
            disk = self.pegs[src].pop()
            self.pegs[dst].append(disk)
            moved = True
        else:
            moved = False
        self.moves += 1
        goal = list(range(self.num_disks, 0, -1))
        self.solved = self.pegs[self.target_peg] == goal
        reward = 99.0 if self.solved else (-1.0 if moved else -2.0)
        done = self.solved or self.moves >= self.max_moves
        return self._obs(), reward, done, {"solved": self.solved, "moved": moved, "from": src, "to": dst, "moves": self.moves}

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "pegs": [list(p) for p in self.pegs],
            "target_peg": self.target_peg,
            "moves": self.moves,
            "solved": self.solved,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = str(snap["level_id"])
        self.seed = int(snap["seed"])
        lvl = LEVELS[self.level_id]
        self.num_pegs = int(lvl["pegs"])
        self.num_disks = int(lvl["disks"])
        self.target_peg = int(snap["target_peg"])
        self.pegs = [list(p) for p in snap["pegs"]]
        self.moves = int(snap["moves"])
        self.solved = bool(snap["solved"])

    def score(self) -> float:
        return float(self.moves) if self.solved else float(self.moves + 1000)

    def state_hash(self) -> str:
        payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
        return "sha256:" + hashlib.sha256(payload).hexdigest()


@functools.lru_cache(maxsize=None)
def _fs_min_moves(n: int, r: int) -> tuple[int, int]:
    """Return (min_moves, best_k) for Frame-Stewart recurrence with n disks and r pegs."""
    if n == 0:
        return (0, 0)
    if n == 1:
        return (1, 1)
    if r == 3:
        return ((1 << n) - 1, n - 1)
    best = (10**9, 1)
    for k in range(1, n):
        m = 2 * _fs_min_moves(k, r)[0] + _fs_min_moves(n - k, r - 1)[0]
        if m < best[0]:
            best = (m, k)
    return best


def _solve_frame_stewart(n: int, src: int, dst: int, aux: tuple[int, ...], out: list[list[int]]) -> None:
    if n == 0:
        return
    if n == 1:
        out.append([src, dst])
        return
    r = len(aux) + 2
    if r == 3:
        a = aux[0]
        _solve_frame_stewart(n - 1, src, a, (dst,), out)
        out.append([src, dst])
        _solve_frame_stewart(n - 1, a, dst, (src,), out)
        return
    _, k = _fs_min_moves(n, r)
    park = aux[0]
    rest_aux = aux[1:]
    _solve_frame_stewart(k, src, park, (dst, *rest_aux), out)
    _solve_frame_stewart(n - k, src, dst, rest_aux, out)
    _solve_frame_stewart(k, park, dst, (src, *rest_aux), out)


def optimal_solver(level_id: str = "hanoi-3p-5d", seed: int = 0) -> tuple[list[list[int]], dict[str, Any]]:
    t0 = time.perf_counter()
    lvl = LEVELS[level_id]
    n_pegs = int(lvl["pegs"])
    n_disks = int(lvl["disks"])
    dst = int(lvl["target_peg"])
    aux = tuple(i for i in range(1, n_pegs) if i != dst)
    actions: list[list[int]] = []
    _solve_frame_stewart(n_disks, 0, dst, aux, actions)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return actions, {
        "solved": True,
        "algorithm": "classic_3peg" if n_pegs == 3 else "frame_stewart_4peg",
        "optimal_moves": len(actions),
        "theoretical_min": lvl["optimal_moves"],
        "elapsed_ms": round(elapsed_ms, 2),
    }


def recursive_legal_random(level_id: str = "hanoi-3p-5d", seed: int = 0, max_moves: int = 300) -> tuple[list[list[int]], dict[str, Any]]:
    """Deterministic legal-random walk avoiding immediate undo (baseline)."""
    t0 = time.perf_counter()
    rng = random.Random(seed)
    env = TowerOfHanoiEnv(max_moves=max_moves)
    env.reset(level_id=level_id, seed=seed)
    actions: list[list[int]] = []
    last_undo: list[int] | None = None
    for _ in range(max_moves):
        if env.solved:
            break
        legal = _legal_moves(env.pegs)
        if last_undo is not None:
            filtered = [m for m in legal if m != last_undo]
            if filtered:
                legal = filtered
        mv = rng.choice(legal)
        last_undo = [mv[1], mv[0]]
        actions.append(mv)
        env.step(mv)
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


def _replay_once(level_id: str, seed: int, actions: list[list[int]]) -> dict[str, Any]:
    env = TowerOfHanoiEnv(max_moves=max(500, len(actions) + 1))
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
        opt_actions, opt_extra = optimal_solver(level_id, seed)
        opt_moves = len(opt_actions)
        for agent_id, tier, (actions, extra), notes in [
            ("recursive_legal_random", "baseline", recursive_legal_random(level_id, seed), "Deterministic non-undoing random legal move baseline (300 move cap)."),
            ("optimal_solver", "solver", (opt_actions, opt_extra), "Exact recursive solver (classic 3-peg / Frame-Stewart 4-peg optimal)."),
        ]:
            res = _replay_once(level_id, seed, actions)
            gap = (res["frames_or_moves"] - opt_moves) if res["solved"] else None
            record = {
                "schema_version": "1.0",
                "game_id": TowerOfHanoiEnv.game_id,
                "commit_sha": commit_sha,
                "level_id": level_id,
                "rng_seed": seed,
                "tick_rate_hz": TowerOfHanoiEnv.tick_rate_hz,
                "actions": actions,
                "final_score": res["final_score"],
                "frames_or_moves": res["frames_or_moves"],
                "metric_label": TowerOfHanoiEnv.metric_label,
                "higher_is_better": TowerOfHanoiEnv.higher_is_better,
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
            out = RUNS_DIR / f"tower_of_hanoi_{level_id}_{agent_id}.json"
            out.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
            print(f"{level_id:<14} {agent_id:<24} solved={str(res['solved']):<5} moves={res['frames_or_moves']:<4} opt={str(opt_moves):<4} gap={str(gap):<4} {res['determinism_hash'][:22]}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--run-all", action="store_true")
    parser.add_argument("--verify-all", action="store_true")
    args = parser.parse_args()
    if args.verify_all:
        for p in sorted(RUNS_DIR.glob("tower_of_hanoi_*.json")):
            ok, msg = verify_double_run(json.loads(p.read_text()))
            print(f"[{'PASS' if ok else 'FAIL'}] {p.name}: {msg}")
            if not ok:
                return 1
        return 0
    return run_all()


if __name__ == "__main__":
    raise SystemExit(main())
