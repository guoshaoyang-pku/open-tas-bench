#!/usr/bin/env python3
"""Deterministic 14-city Euclidean TSP grid environment (tsp_grid) for open-tas-bench.

Action space:
    Integer city index 0..13 (must visit all 14 cities once; return leg back to start
    city is added automatically on the 14th step).

Solvers:
    - run_nearest_neighbor_baseline: Greedy nearest-neighbor tour from city 0.
    - run_two_opt_sa_solver: Deterministic multi-start 2-opt + simulated annealing
      with final 2-opt polish.
"""
from __future__ import annotations

import datetime as dt
import json
import math
import random
import sys
import time
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from harness.runner import BaseEnv, get_commit_sha, verify_replay_double_run

N_CITIES = 14
GRID_MAX = 100


def generate_cities(seed: int = 42, n_cities: int = N_CITIES) -> list[list[int]]:
    rng = random.Random(seed)
    seen: set[tuple[int, int]] = set()
    cities: list[list[int]] = []
    while len(cities) < n_cities:
        pt = (rng.randint(0, GRID_MAX), rng.randint(0, GRID_MAX))
        if pt not in seen:
            seen.add(pt)
            cities.append([pt[0], pt[1]])
    return cities


def dist_matrix(cities: list[list[int]]) -> list[list[float]]:
    n = len(cities)
    dm = [[0.0] * n for _ in range(n)]
    for i in range(n):
        xi, yi = cities[i]
        for j in range(i + 1, n):
            xj, yj = cities[j]
            d = math.hypot(xi - xj, yi - yj)
            dm[i][j] = d
            dm[j][i] = d
    return dm


def tour_length(tour: list[int], dm: list[list[float]]) -> float:
    n = len(tour)
    total = 0.0
    for i in range(n):
        total += dm[tour[i]][tour[(i + 1) % n]]
    return total


class EnvTSPGrid(BaseEnv):
    """Deterministic 14-city Euclidean TSP environment."""

    game_id = "tsp_grid"
    tick_rate_hz = 1.0
    metric_label = "Tour length (lower is better)"
    higher_is_better = False

    def __init__(self) -> None:
        self.cities: list[list[int]] = []
        self.dm: list[list[float]] = []
        self.visited: list[int] = []
        self.length: float = 0.0
        self.done: bool = False
        self.level_id: str = "grid-14"
        self.seed: int = 42

    def reset(self, seed: int = 42, level_id: str = "grid-14") -> dict[str, Any]:
        self.seed = int(seed)
        self.level_id = level_id
        self.cities = generate_cities(self.seed, N_CITIES)
        self.dm = dist_matrix(self.cities)
        self.visited = []
        self.length = 0.0
        self.done = False
        return self._obs()

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self._obs(), 0.0, True, self._info()
        city = int(action)
        if not (0 <= city < len(self.cities)):
            raise ValueError(f"Invalid city index {action!r}")
        if city in self.visited:
            raise ValueError(f"City {city} already visited")

        delta = 0.0
        if self.visited:
            delta = self.dm[self.visited[-1]][city]
        self.visited.append(city)
        self.length += delta

        if len(self.visited) == len(self.cities):
            ret = self.dm[self.visited[-1]][self.visited[0]]
            self.length += ret
            delta += ret
            self.done = True

        return self._obs(), -delta, self.done, self._info()

    def snapshot(self) -> dict[str, Any]:
        return {
            "cities": [list(c) for c in self.cities],
            "visited": list(self.visited),
            "length": round(self.length, 4),
            "done": self.done,
            "level_id": self.level_id,
            "seed": self.seed,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.cities = [list(c) for c in snap["cities"]]
        self.dm = dist_matrix(self.cities)
        self.visited = list(snap["visited"])
        self.length = float(snap["length"])
        self.done = bool(snap["done"])
        self.level_id = str(snap["level_id"])
        self.seed = int(snap["seed"])

    def score(self) -> float:
        return round(self.length, 4)

    def _obs(self) -> dict[str, Any]:
        return {"visited": tuple(self.visited), "length": round(self.length, 4)}

    def _info(self) -> dict[str, Any]:
        return {
            "cities_visited": len(self.visited),
            "total_cities": len(self.cities),
            "tour_complete": self.done,
            "tour_length": round(self.length, 4),
        }


def _nearest_neighbor(dm: list[list[float]], start: int = 0) -> list[int]:
    n = len(dm)
    unvisited = set(range(n))
    unvisited.remove(start)
    tour = [start]
    while unvisited:
        cur = tour[-1]
        nxt = min(unvisited, key=lambda c: (dm[cur][c], c))
        tour.append(nxt)
        unvisited.remove(nxt)
    return tour


def _two_opt_polish(tour: list[int], dm: list[list[float]]) -> tuple[list[int], int]:
    n = len(tour)
    best = list(tour)
    swaps = 0
    improved = True
    while improved:
        improved = False
        for i in range(1, n - 1):
            a, b = best[i - 1], best[i]
            for j in range(i + 1, n):
                c, d = best[j], best[(j + 1) % n]
                old_len = dm[a][b] + dm[c][d]
                new_len = dm[a][c] + dm[b][d]
                if new_len + 1e-9 < old_len:
                    best[i : j + 1] = reversed(best[i : j + 1])
                    swaps += 1
                    improved = True
                    break
            if improved:
                break
    return best, swaps


def run_nearest_neighbor_baseline(
    level_id: str = "grid-14", seed: int = 42
) -> tuple[list[int], dict[str, Any]]:
    cities = generate_cities(seed, N_CITIES)
    dm = dist_matrix(cities)
    tour = _nearest_neighbor(dm, start=0)
    return tour, {
        "solver": "nearest_neighbor_baseline",
        "start_city": 0,
        "tour_length": round(tour_length(tour, dm), 4),
    }


def run_two_opt_sa_solver(
    level_id: str = "grid-14", seed: int = 42
) -> tuple[list[int], dict[str, Any]]:
    t0 = time.perf_counter()
    cities = generate_cities(seed, N_CITIES)
    dm = dist_matrix(cities)
    n = len(cities)
    rng = random.Random(seed + 10_000)

    best_tour, total_swaps = _two_opt_polish(_nearest_neighbor(dm, 0), dm)
    best_len = tour_length(best_tour, dm)

    # Deterministic multi-start SA + 2-opt polish
    for start in range(n):
        cur = _nearest_neighbor(dm, start) if start < 4 else rng.sample(range(n), n)
        cur_len = tour_length(cur, dm)
        temp = 80.0
        cooling = 0.992
        for _ in range(1500):
            i = rng.randint(1, n - 2)
            j = rng.randint(i + 1, n - 1)
            a, b = cur[i - 1], cur[i]
            c, d = cur[j], cur[(j + 1) % n]
            delta = (dm[a][c] + dm[b][d]) - (dm[a][b] + dm[c][d])
            if delta < 0 or rng.random() < math.exp(-delta / max(temp, 1e-6)):
                cur[i : j + 1] = reversed(cur[i : j + 1])
                cur_len += delta
            temp *= cooling
        cur, sw = _two_opt_polish(cur, dm)
        total_swaps += sw
        cl = tour_length(cur, dm)
        if cl < best_len - 1e-9:
            best_len = cl
            best_tour = cur

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)
    return best_tour, {
        "solver": "two_opt_sa_solver",
        "restarts": n,
        "two_opt_swaps": total_swaps,
        "tour_length": round(best_len, 4),
        "elapsed_ms": elapsed_ms,
    }


def _save_verified_runs(seed: int = 42, level_id: str = "grid-14") -> int:
    runs_dir = ROOT / "submissions" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    commit_sha = get_commit_sha()
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    suites = [
        (
            "nearest_neighbor_baseline",
            "baseline",
            run_nearest_neighbor_baseline,
            "Greedy nearest-neighbor tour starting at city 0.",
        ),
        (
            "two_opt_sa_solver",
            "solver",
            run_two_opt_sa_solver,
            "Deterministic multi-start Simulated Annealing with 2-opt local search polish.",
        ),
    ]

    for agent_id, tier, fn, notes in suites:
        actions, extra = fn(level_id=level_id, seed=seed)
        env = EnvTSPGrid()
        env.reset(seed=seed, level_id=level_id)
        last_info: dict[str, Any] = {}
        steps = 0
        for act in actions:
            if env.done:
                break
            _, _, _, last_info = env.step(act)
            steps += 1

        replay = {
            "schema_version": "1.0",
            "game_id": EnvTSPGrid.game_id,
            "commit_sha": commit_sha,
            "level_id": level_id,
            "rng_seed": seed,
            "tick_rate_hz": EnvTSPGrid.tick_rate_hz,
            "actions": actions,
            "final_score": env.score(),
            "frames_or_moves": steps,
            "metric_label": EnvTSPGrid.metric_label,
            "higher_is_better": EnvTSPGrid.higher_is_better,
            "determinism_hash": env.state_hash(),
            "agent_id": agent_id,
            "agent_tier": tier,
            "verified_at": now_iso,
            "verified_double_run": False,
            "notes": notes,
            "extra": {**last_info, **extra},
        }
        ok, msg = verify_replay_double_run(EnvTSPGrid, replay)
        if not ok:
            print(f"[FAIL] tsp_grid / {agent_id}: {msg}", file=sys.stderr)
            return 1
        replay["verified_double_run"] = True

        out_path = runs_dir / f"tsp_grid__{level_id}__{agent_id}.json"
        out_path.write_text(json.dumps(replay, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"[VERIFIED] {out_path} -> {msg}")
    return 0


if __name__ == "__main__":
    raise SystemExit(_save_verified_runs())
