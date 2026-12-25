"""Multi-seed (5 fixed seeds) Tetris 40-line sprint generalization harness.

Runs a single deterministic action tape sequentially across 5 fixed seeds
[7, 42, 101, 2025, 9999], reusing the pure-Python 10x20 7-bag SRS engine
from harness.envs.tetris. When one seed finishes (40 lines cleared, top-out,
or piece/step cap), the env automatically advances to the next seed.

Primary metric: mean_lines_cleared across the 5 seeds (higher is better, max 40.0).
Pure Python stdlib, bit-exact deterministic JSON-serializable snapshot/restore.
"""
from __future__ import annotations

import copy
import random
from typing import Any

from harness.runner import BaseEnv
from harness.envs.tetris import (
    TetrisEnv,
    _enumerate_placements,
    _pd_score_placement,
)

FIXED_SEEDS: list[int] = [7, 42, 101, 2025, 9999]


class TetrisMultiSeedEnv(BaseEnv):
    game_id = "tetris_multi_seed"
    tick_rate_hz = 60.0
    metric_label = "mean_lines_cleared"
    higher_is_better = True

    TARGET_LINES = 40
    MAX_PIECES_PER_SEED = 160
    MAX_STEPS_PER_SEED = 1200

    def __init__(self) -> None:
        self.level_id = "suite-5seeds-40l"
        self.suite_seed = 0
        self.seeds: list[int] = list(FIXED_SEEDS)
        self.seed_idx = 0
        self.per_seed_lines: list[int] = []
        self.per_seed_pieces: list[int] = []
        self.per_seed_steps: list[int] = []
        self.per_seed_cleared40: list[bool] = []
        self.per_seed_score: list[int] = []
        self.seed_steps = 0
        self.total_steps = 0
        self.done = False
        self.inner = TetrisEnv()

    def _load_seed(self, idx: int) -> None:
        self.inner = TetrisEnv()
        self.inner.reset(seed=self.seeds[idx], level_id="sprint-40")
        self.seed_steps = 0

    def reset(self, seed: int = 0, level_id: str = "suite-5seeds-40l") -> dict[str, Any]:
        self.suite_seed = int(seed)
        self.level_id = str(level_id)
        self.seeds = list(FIXED_SEEDS)
        self.seed_idx = 0
        self.per_seed_lines = []
        self.per_seed_pieces = []
        self.per_seed_steps = []
        self.per_seed_cleared40 = []
        self.per_seed_score = []
        self.seed_steps = 0
        self.total_steps = 0
        self.done = False
        self._load_seed(0)
        return self.snapshot()

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self.snapshot(), 0.0, True, self._info()

        prev_lines = self.inner.lines_cleared
        self.inner.step(str(action))
        self.seed_steps += 1
        self.total_steps += 1
        reward = float(self.inner.lines_cleared - prev_lines)

        finished_seed = (
            self.inner.done
            or self.inner.lines_cleared >= self.TARGET_LINES
            or self.inner.pieces_placed >= self.MAX_PIECES_PER_SEED
            or self.seed_steps >= self.MAX_STEPS_PER_SEED
        )
        if finished_seed:
            lines = min(self.inner.lines_cleared, self.TARGET_LINES)
            self.per_seed_lines.append(lines)
            self.per_seed_pieces.append(self.inner.pieces_placed)
            self.per_seed_steps.append(self.seed_steps)
            self.per_seed_cleared40.append(self.inner.lines_cleared >= self.TARGET_LINES)
            self.per_seed_score.append(self.inner.total_score)
            self.seed_idx += 1
            if self.seed_idx >= len(self.seeds):
                self.done = True
            else:
                self._load_seed(self.seed_idx)

        return self.snapshot(), reward, self.done, self._info()

    def _mean_lines(self) -> float:
        if not self.per_seed_lines:
            return float(min(self.inner.lines_cleared, self.TARGET_LINES))
        if not self.done and len(self.per_seed_lines) < len(self.seeds):
            vals = self.per_seed_lines + [min(self.inner.lines_cleared, self.TARGET_LINES)]
            return round(sum(vals) / len(vals), 4)
        return round(sum(self.per_seed_lines) / len(self.per_seed_lines), 4)

    def _info(self) -> dict[str, Any]:
        cleared_list = list(self.per_seed_cleared40)
        pieces_40 = [
            p for p, ok in zip(self.per_seed_pieces, cleared_list) if ok
        ]
        return {
            "level_id": self.level_id,
            "seeds": list(self.seeds),
            "seeds_completed": len(self.per_seed_lines),
            "per_seed_lines": list(self.per_seed_lines),
            "per_seed_pieces": list(self.per_seed_pieces),
            "per_seed_steps": list(self.per_seed_steps),
            "per_seed_cleared40": cleared_list,
            "per_seed_score": list(self.per_seed_score),
            "mean_lines_cleared": self._mean_lines(),
            "mean_pieces_to_40": (
                round(sum(pieces_40) / len(pieces_40), 2) if pieces_40 else None
            ),
            "clear_rate_40": (
                round(sum(1 for ok in cleared_list if ok) / len(self.seeds), 4)
                if cleared_list
                else 0.0
            ),
            "total_steps": self.total_steps,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "suite_seed": self.suite_seed,
            "seed_idx": self.seed_idx,
            "per_seed_lines": list(self.per_seed_lines),
            "per_seed_pieces": list(self.per_seed_pieces),
            "per_seed_steps": list(self.per_seed_steps),
            "per_seed_cleared40": list(self.per_seed_cleared40),
            "per_seed_score": list(self.per_seed_score),
            "seed_steps": self.seed_steps,
            "total_steps": self.total_steps,
            "done": self.done,
            "inner": self.inner.snapshot(),
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = snap["level_id"]
        self.suite_seed = snap["suite_seed"]
        self.seed_idx = snap["seed_idx"]
        self.per_seed_lines = list(snap["per_seed_lines"])
        self.per_seed_pieces = list(snap["per_seed_pieces"])
        self.per_seed_steps = list(snap["per_seed_steps"])
        self.per_seed_cleared40 = list(snap["per_seed_cleared40"])
        self.per_seed_score = list(snap["per_seed_score"])
        self.seed_steps = snap["seed_steps"]
        self.total_steps = snap["total_steps"]
        self.done = snap["done"]
        self.inner = TetrisEnv()
        self.inner.restore(copy.deepcopy(snap["inner"]))

    def score(self) -> float:
        return self._mean_lines()


def run_random_placement_baseline(
    level_id: str = "suite-5seeds-40l", seed: int = 0
) -> tuple[list[str], dict[str, Any]]:
    """Baseline: uniform random valid placement per piece across all 5 seeds."""
    env = TetrisMultiSeedEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []
    policy_rng = random.Random(seed + 2026)

    while not env.done:
        cur_idx = env.seed_idx
        placements = _enumerate_placements(env.inner)
        if not placements:
            actions.append("hard_drop")
            env.step("hard_drop")
            continue
        chosen_actions, _, _, _, _ = policy_rng.choice(placements)
        for act in chosen_actions:
            if env.done or env.seed_idx != cur_idx:
                break
            actions.append(act)
            env.step(act)

    return actions, {"policy": "random_valid_placement_5seeds"}


def run_pd_heuristic_solver(
    level_id: str = "suite-5seeds-40l", seed: int = 0
) -> tuple[list[str], dict[str, Any]]:
    """Pierre Dellacherie weighted placement-search solver across all 5 fixed seeds."""
    env = TetrisMultiSeedEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []

    while not env.done:
        cur_idx = env.seed_idx
        placements = _enumerate_placements(env.inner)
        if not placements:
            actions.append("hard_drop")
            env.step("hard_drop")
            continue
        best_score = -1e18
        best_actions: list[str] = placements[0][0]
        for cand_actions, rot, x, _, ly in placements:
            val = _pd_score_placement(
                env.inner.board,
                env.inner.width,
                env.inner.height,
                env.inner.active_piece,
                rot,
                x,
                ly,
            )
            if val > best_score:
                best_score = val
                best_actions = cand_actions
        for act in best_actions:
            if env.done or env.seed_idx != cur_idx:
                break
            actions.append(act)
            env.step(act)

    return actions, {"policy": "pierre_dellacherie_heuristic_5seeds"}


__all__ = [
    "TetrisMultiSeedEnv",
    "FIXED_SEEDS",
    "run_random_placement_baseline",
    "run_pd_heuristic_solver",
]
