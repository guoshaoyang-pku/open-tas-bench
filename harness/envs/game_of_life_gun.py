"""Bounded Conway's Game of Life pattern synthesis / target-reach optimizer.

24x24 bounded-border grid over T=40 ticks:
  - Phase "place": place up to K=12 live cells inside the launch zone [1..8] x [1..8].
  - Phase "run": advance 40 generations using standard B3/S23 rules.
  - Target zone: bottom-right box [14..22] x [14..22].

Primary metric: target_cell_hits (cumulative live-cell ticks inside the target
zone over generations 1..40, higher is better).
Pure Python stdlib, bit-exact deterministic JSON-serializable snapshot/restore.
"""
from __future__ import annotations

import random
from typing import Any

from harness.runner import BaseEnv

GRID_SIZE = 24
SRC_MIN = 1
SRC_MAX = 8     # inclusive -> 8x8 launch box
TGT_MIN = 14
TGT_MAX = 22    # inclusive -> 9x9 target box
MAX_SEED_CELLS = 12
MAX_TICKS = 40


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
    return {p for p, cnt in counts.items() if cnt == 3 or (cnt == 2 and p in live)}


def _in_target(r: int, c: int) -> bool:
    return TGT_MIN <= r <= TGT_MAX and TGT_MIN <= c <= TGT_MAX


def _simulate_target(
    seed_cells: set[tuple[int, int]], ticks: int = MAX_TICKS
) -> tuple[int, int, int, int | None]:
    """Return (target_cell_hits, peak_target_live, cumulative_live_all, first_hit_tick)."""
    live = set(seed_cells)
    target_hits = 0
    peak_target = 0
    cum_all = 0
    first_hit: int | None = None
    for t in range(1, ticks + 1):
        live = _step_life(live)
        n_all = len(live)
        cum_all += n_all
        n_tgt = sum(1 for r, c in live if _in_target(r, c))
        if n_tgt > 0 and first_hit is None:
            first_hit = t
        if n_tgt > peak_target:
            peak_target = n_tgt
        target_hits += n_tgt
        if n_all == 0:
            break
    return target_hits, peak_target, cum_all, first_hit


class GameOfLifeGunEnv(BaseEnv):
    game_id = "game_of_life_gun"
    tick_rate_hz = 1.0
    metric_label = "target_cell_hits"
    higher_is_better = True

    def __init__(self) -> None:
        self.level_id = "target-glider-24x24"
        self.seed = 0
        self.live: set[tuple[int, int]] = set()
        self.placed_count = 0
        self.ticks = 0
        self.target_cell_hits = 0
        self.peak_target_live = 0
        self.cumulative_live_all = 0
        self.first_hit_tick: int | None = None
        self.phase = "place"
        self.done = False

    def reset(self, seed: int = 0, level_id: str = "target-glider-24x24") -> dict[str, Any]:
        self.seed = int(seed)
        self.level_id = str(level_id)
        self.live = set()
        self.placed_count = 0
        self.ticks = 0
        self.target_cell_hits = 0
        self.peak_target_live = 0
        self.cumulative_live_all = 0
        self.first_hit_tick = None
        self.phase = "place"
        self.done = False
        return self.snapshot()

    def _advance_one_tick(self) -> float:
        self.live = _step_life(self.live, GRID_SIZE)
        self.ticks += 1
        n_all = len(self.live)
        self.cumulative_live_all += n_all
        n_tgt = sum(1 for r, c in self.live if _in_target(r, c))
        if n_tgt > 0 and self.first_hit_tick is None:
            self.first_hit_tick = self.ticks
        if n_tgt > self.peak_target_live:
            self.peak_target_live = n_tgt
        self.target_cell_hits += n_tgt
        if self.ticks >= MAX_TICKS or n_all == 0:
            self.done = True
        return float(n_tgt)

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self.snapshot(), 0.0, True, self._info()

        cmd = str(action[0])
        reward = 0.0
        if cmd == "place" and self.phase == "place":
            r, c = int(action[1]), int(action[2])
            if (
                SRC_MIN <= r <= SRC_MAX
                and SRC_MIN <= c <= SRC_MAX
                and (r, c) not in self.live
                and self.placed_count < MAX_SEED_CELLS
            ):
                self.live.add((r, c))
                self.placed_count += 1
        elif cmd == "start" and self.phase == "place":
            self.phase = "run"
        elif cmd == "tick":
            if self.phase == "place":
                self.phase = "run"
            reward = self._advance_one_tick()

        return self.snapshot(), reward, self.done, self._info()

    def _info(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "phase": self.phase,
            "seed_cells_placed": self.placed_count,
            "ticks": self.ticks,
            "target_cell_hits": self.target_cell_hits,
            "peak_target_live": self.peak_target_live,
            "cumulative_live_all": self.cumulative_live_all,
            "first_hit_tick": self.first_hit_tick,
            "reached_target": self.target_cell_hits > 0,
            "final_live": len(self.live),
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "phase": self.phase,
            "placed_count": self.placed_count,
            "ticks": self.ticks,
            "target_cell_hits": self.target_cell_hits,
            "peak_target_live": self.peak_target_live,
            "cumulative_live_all": self.cumulative_live_all,
            "first_hit_tick": self.first_hit_tick,
            "done": self.done,
            "live": sorted([r, c] for r, c in self.live),
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = snap["level_id"]
        self.phase = snap["phase"]
        self.placed_count = snap["placed_count"]
        self.ticks = snap["ticks"]
        self.target_cell_hits = snap["target_cell_hits"]
        self.peak_target_live = snap["peak_target_live"]
        self.cumulative_live_all = snap["cumulative_live_all"]
        self.first_hit_tick = snap["first_hit_tick"]
        self.done = snap["done"]
        self.live = {(p[0], p[1]) for p in snap["live"]}

    def score(self) -> float:
        return float(self.target_cell_hits)


def _cells_to_actions(cells: list[tuple[int, int]]) -> list[list[Any]]:
    actions: list[list[Any]] = [["place", r, c] for r, c in sorted(cells)]
    actions.append(["start"])
    for _ in range(MAX_TICKS):
        actions.append(["tick"])
    return actions


def run_static_block_baseline(
    level_id: str = "target-glider-24x24", seed: int = 42
) -> tuple[list[list[Any]], dict[str, Any]]:
    """Baseline: place two compact 2x2 still-life blocks in the launch zone."""
    cells = [
        (2, 2), (2, 3), (3, 2), (3, 3),
        (5, 5), (5, 6), (6, 5), (6, 6),
    ]
    return _cells_to_actions(cells), {"policy": "static_blocks_baseline"}


def run_glider_synthesis_solver(
    level_id: str = "target-glider-24x24", seed: int = 42
) -> tuple[list[list[Any]], dict[str, Any]]:
    """Deterministic pattern-synthesis solver combining glider search + local hill-climb."""
    # Standard SE-moving glider relative offsets
    glider = ((0, 1), (1, 2), (2, 0), (2, 1), (2, 2))
    # Alternative SE-moving glider phase
    glider_alt = ((0, 0), (1, 1), (1, 2), (2, 0), (2, 1))

    best_cells: set[tuple[int, int]] = set()
    best_hits = -1

    # 1. Seeded structured search over twin non-overlapping gliders inside [1..8]x[1..8]
    single_gliders: list[frozenset[tuple[int, int]]] = []
    for shape in (glider, glider_alt):
        for r0 in range(SRC_MIN, SRC_MAX - 1):
            for c0 in range(SRC_MIN, SRC_MAX - 1):
                pts = frozenset((r0 + dr, c0 + dc) for dr, dc in shape)
                if all(SRC_MIN <= r <= SRC_MAX and SRC_MIN <= c <= SRC_MAX for r, c in pts):
                    single_gliders.append(pts)

    for g in single_gliders:
        hits, _, _, _ = _simulate_target(set(g))
        if hits > best_hits:
            best_hits = hits
            best_cells = set(g)

    # Evaluate well-separated twin gliders (10 cells <= K=12 budget)
    rng = random.Random(seed)
    sample_a = [g for g in single_gliders if max(r for r, _ in g) <= 5 or max(c for _, c in g) <= 5]
    sample_b = [g for g in single_gliders if min(r for r, _ in g) >= 4 or min(c for _, c in g) >= 4]
    for _ in range(180):
        ga = rng.choice(sample_a)
        gb = rng.choice(sample_b)
        merged = ga | gb
        if len(merged) <= MAX_SEED_CELLS:
            hits, _, _, _ = _simulate_target(set(merged))
            if hits > best_hits:
                best_hits = hits
                best_cells = set(merged)

    # 2. Local add/move hill-climb refinement within K=12 cells
    all_src = [(r, c) for r in range(SRC_MIN, SRC_MAX + 1) for c in range(SRC_MIN, SRC_MAX + 1)]
    for _ in range(250):
        cand = set(best_cells)
        op = rng.random()
        if len(cand) < MAX_SEED_CELLS and op < 0.5:
            cand.add(rng.choice(all_src))
        elif cand:
            rem = rng.choice(sorted(cand))
            cand.remove(rem)
            cand.add(rng.choice(all_src))
        if len(cand) > MAX_SEED_CELLS:
            continue
        hits, _, _, _ = _simulate_target(cand)
        if hits > best_hits:
            best_hits = hits
            best_cells = cand

    return _cells_to_actions(sorted(best_cells)), {
        "policy": "twin_glider_synthesis_hillclimb",
        "seed_cell_count": len(best_cells),
    }


__all__ = [
    "GameOfLifeGunEnv",
    "run_static_block_baseline",
    "run_glider_synthesis_solver",
]
