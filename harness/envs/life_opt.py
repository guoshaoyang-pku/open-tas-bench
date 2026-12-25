#!/usr/bin/env python3
"""Isolated, pure-Python deterministic Conway's Game of Life optimizer for open-tas-bench.

20x20 bounded-border grid over 50 ticks; place up to K=8 live cells inside central 6x6 box [7..12].
Metric: cumulative live-cell ticks over generations 1..50 (higher is better).
Agents: random_seed_baseline vs hillclimb_methuselah_agent.
"""
from __future__ import annotations

import copy
import datetime as dt
import hashlib
import json
import random
import subprocess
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


GRID_SIZE = 20
BOX_MIN = 7
BOX_MAX = 12  # inclusive -> 6x6 box
MAX_SEED_CELLS = 8
MAX_TICKS = 50


def _step_life(live: set[tuple[int, int]], size: int = GRID_SIZE) -> set[tuple[int, int]]:
    counts: dict[tuple[int, int], int] = {}
    for r, c in live:
        for dr in (-1, 0, 1):
            nr = r + dr
            if not (0 <= nr < size):
                continue
            for dc in (-1, 0, 1):
                if dr == 0 and dc == 0:
                    continue
                nc = c + dc
                if 0 <= nc < size:
                    p = (nr, nc)
                    counts[p] = counts.get(p, 0) + 1
    nxt: set[tuple[int, int]] = set()
    for p, cnt in counts.items():
        if cnt == 3 or (cnt == 2 and p in live):
            nxt.add(p)
    return nxt


def _simulate_cumulative(seed_cells: set[tuple[int, int]], ticks: int = MAX_TICKS) -> tuple[int, int, int]:
    live = set(seed_cells)
    cumulative = 0
    peak = len(live)
    for _ in range(ticks):
        live = _step_life(live)
        n = len(live)
        cumulative += n
        if n > peak:
            peak = n
        if n == 0:
            break
    return cumulative, peak, len(live)


class LifeOptEnv(BaseEnv):
    game_id = "life_opt"
    tick_rate_hz = 1.0
    metric_label = "Cumulative Live-Cell Ticks"
    higher_is_better = True

    def __init__(self) -> None:
        self.level_id = "box6x6-k8-t50"
        self.seed = 0
        self.size = GRID_SIZE
        self.max_seed_cells = MAX_SEED_CELLS
        self.max_ticks = MAX_TICKS
        self.live: set[tuple[int, int]] = set()
        self.placed_count = 0
        self.ticks = 0
        self.cumulative_live = 0
        self.peak_live = 0
        self.phase = "place"  # "place" -> "run"
        self.done = False

    def reset(self, level_id: str | int = "box6x6-k8-t50", seed: int = 0) -> dict[str, Any]:
        if isinstance(level_id, int) and isinstance(seed, str):
            level_id, seed = seed, level_id
        self.level_id = str(level_id)
        self.seed = int(seed)
        self.live = set()
        self.placed_count = 0
        self.ticks = 0
        self.cumulative_live = 0
        self.peak_live = 0
        self.phase = "place"
        self.done = False
        return self.observation()

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self.observation(), 0.0, True, self.info()

        op = str(action[0]).lower()
        rew = 0.0
        if op == "place":
            if self.phase != "place":
                raise ValueError("Cannot place after simulation started")
            r, c = int(action[1]), int(action[2])
            if not (BOX_MIN <= r <= BOX_MAX and BOX_MIN <= c <= BOX_MAX):
                raise ValueError(f"Seed cell ({r}, {c}) outside placement box [{BOX_MIN}..{BOX_MAX}]")
            if (r, c) not in self.live:
                if self.placed_count >= self.max_seed_cells:
                    raise ValueError(f"Exceeded max_seed_cells={self.max_seed_cells}")
                self.live.add((r, c))
                self.placed_count += 1
                self.peak_live = max(self.peak_live, len(self.live))
        elif op in ("tick", "run"):
            self.phase = "run"
            self.live = _step_life(self.live, self.size)
            self.ticks += 1
            n = len(self.live)
            self.cumulative_live += n
            self.peak_live = max(self.peak_live, n)
            rew = float(n)
            if self.ticks >= self.max_ticks or n == 0:
                self.done = True
        else:
            raise ValueError(f"Unknown action: {action!r}")

        return self.observation(), rew, self.done, self.info()

    def observation(self) -> dict[str, Any]:
        return {
            "size": self.size,
            "live": sorted([list(p) for p in self.live]),
            "placed_count": self.placed_count,
            "ticks": self.ticks,
            "cumulative_live": self.cumulative_live,
            "peak_live": self.peak_live,
            "done": self.done,
        }

    def info(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "seed_cells_placed": self.placed_count,
            "ticks": self.ticks,
            "cumulative_live": self.cumulative_live,
            "peak_live": self.peak_live,
            "final_live": len(self.live),
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "game_id": self.game_id,
            "level_id": self.level_id,
            "seed": self.seed,
            "live": sorted([list(p) for p in self.live]),
            "placed_count": self.placed_count,
            "ticks": self.ticks,
            "cumulative_live": self.cumulative_live,
            "peak_live": self.peak_live,
            "phase": self.phase,
            "done": self.done,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = str(snap["level_id"])
        self.seed = int(snap["seed"])
        self.live = {(int(p[0]), int(p[1])) for p in snap["live"]}
        self.placed_count = int(snap["placed_count"])
        self.ticks = int(snap["ticks"])
        self.cumulative_live = int(snap["cumulative_live"])
        self.peak_live = int(snap["peak_live"])
        self.phase = str(snap["phase"])
        self.done = bool(snap["done"])

    def score(self) -> float:
        return float(self.cumulative_live)


def run_random_seed_baseline(level_id: str = "box6x6-k8-t50", seed: int = 19) -> tuple[list[list[Any]], dict[str, Any]]:
    box_cells = [(r, c) for r in range(BOX_MIN, BOX_MAX + 1) for c in range(BOX_MIN, BOX_MAX + 1)]
    rng = random.Random(seed * 509 + 23)
    chosen = sorted(rng.sample(box_cells, MAX_SEED_CELLS))
    actions: list[list[Any]] = [["place", r, c] for r, c in chosen] + [["tick"] for _ in range(MAX_TICKS)]
    return actions, {"agent_note": "Uniform random 8-cell seed placement in central 6x6 box."}


def run_hillclimb_methuselah_agent(level_id: str = "box6x6-k8-t50", seed: int = 19) -> tuple[list[list[Any]], dict[str, Any]]:
    box_cells = [(r, c) for r in range(BOX_MIN, BOX_MAX + 1) for c in range(BOX_MIN, BOX_MAX + 1)]
    box_set = set(box_cells)
    rng = random.Random(seed * 509 + 97)

    best_cells: set[tuple[int, int]] = set()
    best_score = -1

    # 3 deterministic restarts of local swap hill-climbing
    for _restart in range(3):
        curr = set(rng.sample(box_cells, MAX_SEED_CELLS))
        curr_score, _, _ = _simulate_cumulative(curr, MAX_TICKS)
        for _it in range(120):
            cand = set(curr)
            rem_cell = rng.choice(sorted(cand))
            # Bias toward adjacent/local mutation half the time
            if rng.random() < 0.6:
                local_pool = [
                    (rem_cell[0] + dr, rem_cell[1] + dc)
                    for dr in (-2, -1, 0, 1, 2)
                    for dc in (-2, -1, 0, 1, 2)
                    if (dr != 0 or dc != 0)
                    and (rem_cell[0] + dr, rem_cell[1] + dc) in box_set
                    and (rem_cell[0] + dr, rem_cell[1] + dc) not in cand
                ]
                add_cell = rng.choice(local_pool) if local_pool else rng.choice([p for p in box_cells if p not in cand])
            else:
                add_cell = rng.choice([p for p in box_cells if p not in cand])
            cand.remove(rem_cell)
            cand.add(add_cell)
            sc, _, _ = _simulate_cumulative(cand, MAX_TICKS)
            if sc >= curr_score:
                curr = cand
                curr_score = sc
        if curr_score > best_score:
            best_score = curr_score
            best_cells = set(curr)

    chosen = sorted(best_cells)
    actions: list[list[Any]] = [["place", r, c] for r, c in chosen] + [["tick"] for _ in range(MAX_TICKS)]
    return actions, {"agent_note": "3-restart deterministic hill-climbing methuselah optimizer (360 evals) in central 6x6 box."}


def _replay_once(level_id: str, seed: int, actions: list[list[Any]]) -> dict[str, Any]:
    env = LifeOptEnv()
    env.reset(level_id=level_id, seed=seed)
    done = False
    steps = 0
    last_info = env.info()
    for act in actions:
        if done:
            break
        _, _, done, last_info = env.step(act)
        steps += 1
    return {
        "final_score": env.score(),
        "frames_or_moves": steps,
        "determinism_hash": env.state_hash(),
        "info": last_info,
    }


def _get_commit_sha(root: Path) -> str:
    try:
        res = subprocess.run(["git", "rev-parse", "HEAD"], cwd=root, capture_output=True, text=True, timeout=5, check=False)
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

    e = LifeOptEnv()
    e.reset("box6x6-k8-t50", 19)
    h0 = e.state_hash()
    snap = e.snapshot()
    e.step(["place", 9, 9])
    assert e.state_hash() != h0
    e.restore(snap)
    assert e.state_hash() == h0

    level_id, seed = "box6x6-k8-t50", 19
    agents = [
        ("random_seed_baseline", "baseline", run_random_seed_baseline),
        ("hillclimb_methuselah_agent", "solver", run_hillclimb_methuselah_agent),
    ]
    out = []
    for agent_id, tier, fn in agents:
        actions, extra = fn(level_id=level_id, seed=seed)
        r1 = _replay_once(level_id, seed, actions)
        r2 = _replay_once(level_id, seed, actions)
        assert r1["determinism_hash"] == r2["determinism_hash"]
        assert r1["final_score"] == r2["final_score"]
        replay = {
            "schema_version": "1.0",
            "game_id": LifeOptEnv.game_id,
            "commit_sha": commit_sha,
            "level_id": level_id,
            "rng_seed": seed,
            "tick_rate_hz": LifeOptEnv.tick_rate_hz,
            "actions": actions,
            "final_score": r1["final_score"],
            "frames_or_moves": r1["frames_or_moves"],
            "metric_label": LifeOptEnv.metric_label,
            "higher_is_better": LifeOptEnv.higher_is_better,
            "determinism_hash": r1["determinism_hash"],
            "agent_id": agent_id,
            "agent_tier": tier,
            "verified_at": now_iso,
            "verified_double_run": True,
            "notes": extra.get("agent_note", ""),
            "extra": {**r1["info"], **extra},
        }
        name = f"life_opt_{level_id}_s{seed}_{agent_id}.json"
        (runs_dir / name).write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
        out.append({
            "file": f"submissions/runs/{name}",
            "agent_id": agent_id,
            "cumulative_live": r1["final_score"],
            "peak_live": r1["info"]["peak_live"],
            "final_live": r1["info"]["final_live"],
            "ticks": r1["info"]["ticks"],
            "hash": r1["determinism_hash"],
        })
    print(json.dumps(out, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
