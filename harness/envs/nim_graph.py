#!/usr/bin/env python3
"""Deterministic multi-heap Nim environment (nim_graph) vs deterministic opponent.

Starting states (level_id):
    "state-a": [3, 5, 7]      (nim-sum = 1)
    "state-b": [1, 4, 5, 8]   (nim-sum = 8)
    "state-c": [2, 6, 7, 10]  (nim-sum = 9)

Opponent policy (deterministic):
    Always removes 1 token from the largest non-empty heap (tie-break: lowest index).

Action space:
    [heap_idx, take_count]

Metric: win rate / binary win (1.0 = win, 0.0 = loss; higher is better), plus
        optimal_nim_sum_rate in extra (fraction of player moves leaving nim-sum == 0).
"""
from __future__ import annotations

import datetime as dt
import functools
import json
import operator
import random
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from harness.runner import BaseEnv, get_commit_sha, verify_replay_double_run

START_STATES: dict[str, list[int]] = {
    "default": [3, 5, 7],
    "state-a": [3, 5, 7],
    "state-b": [1, 4, 5, 8],
    "state-c": [2, 6, 7, 10],
}


def nim_sum(heaps: list[int] | tuple[int, ...]) -> int:
    return functools.reduce(operator.xor, heaps, 0)


def _opponent_move(heaps: list[int]) -> tuple[int, int] | None:
    """Deterministic opponent: remove 1 from largest non-empty heap."""
    if all(h == 0 for h in heaps):
        return None
    max_val = max(heaps)
    idx = heaps.index(max_val)
    return idx, 1


class EnvNimGraph(BaseEnv):
    """Deterministic multi-heap Nim environment."""

    game_id = "nim_graph"
    tick_rate_hz = 1.0
    metric_label = "Win (1=win, 0=loss; higher is better)"
    higher_is_better = True

    def __init__(self) -> None:
        self.heaps: list[int] = [3, 5, 7]
        self.player_moves: int = 0
        self.optimal_moves: int = 0
        self.winner: str | None = None
        self.done: bool = False
        self.level_id: str = "state-a"
        self.seed: int = 0

    def reset(self, seed: int = 0, level_id: str = "state-a") -> dict[str, Any]:
        self.seed = int(seed)
        self.level_id = level_id
        if level_id not in START_STATES:
            raise ValueError(f"Unknown level_id {level_id!r}; expected one of {list(START_STATES)}")
        self.heaps = list(START_STATES[level_id])
        self.player_moves = 0
        self.optimal_moves = 0
        self.winner = None
        self.done = False
        return self._obs()

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self._obs(), 0.0, True, self._info()
        idx, take = int(action[0]), int(action[1])
        if not (0 <= idx < len(self.heaps)):
            raise ValueError(f"Invalid heap index {idx}")
        if not (1 <= take <= self.heaps[idx]):
            raise ValueError(f"Invalid take {take} from heap {idx} (size {self.heaps[idx]})")

        self.heaps[idx] -= take
        self.player_moves += 1
        if nim_sum(self.heaps) == 0:
            self.optimal_moves += 1

        if all(h == 0 for h in self.heaps):
            self.winner = "player"
            self.done = True
            return self._obs(), 1.0, True, self._info()

        opp = _opponent_move(self.heaps)
        if opp is not None:
            oi, ot = opp
            self.heaps[oi] -= ot
            if all(h == 0 for h in self.heaps):
                self.winner = "opponent"
                self.done = True
                return self._obs(), -1.0, True, self._info()

        return self._obs(), 0.0, False, self._info()

    def snapshot(self) -> dict[str, Any]:
        return {
            "heaps": list(self.heaps),
            "player_moves": self.player_moves,
            "optimal_moves": self.optimal_moves,
            "winner": self.winner,
            "done": self.done,
            "level_id": self.level_id,
            "seed": self.seed,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.heaps = list(snap["heaps"])
        self.player_moves = int(snap["player_moves"])
        self.optimal_moves = int(snap["optimal_moves"])
        self.winner = snap["winner"]
        self.done = bool(snap["done"])
        self.level_id = str(snap["level_id"])
        self.seed = int(snap["seed"])

    def score(self) -> float:
        return 1.0 if self.winner == "player" else 0.0

    def _obs(self) -> dict[str, Any]:
        return {"heaps": tuple(self.heaps), "nim_sum": nim_sum(self.heaps)}

    def _info(self) -> dict[str, Any]:
        rate = round(self.optimal_moves / self.player_moves, 4) if self.player_moves else 0.0
        return {
            "winner": self.winner,
            "won": self.winner == "player",
            "player_moves": self.player_moves,
            "optimal_nim_sum_moves": self.optimal_moves,
            "optimal_nim_sum_rate": rate,
            "final_heaps": list(self.heaps),
        }


def run_random_legal_baseline(
    level_id: str = "state-a", seed: int = 42
) -> tuple[list[list[int]], dict[str, Any]]:
    env = EnvNimGraph()
    env.reset(seed=seed, level_id=level_id)
    rng = random.Random(seed)
    actions: list[list[int]] = []
    while not env.done:
        legal = [i for i, h in enumerate(env.heaps) if h > 0]
        i = rng.choice(legal)
        take = rng.randint(1, env.heaps[i])
        actions.append([i, take])
        env.step([i, take])
    return actions, {
        "solver": "random_legal_baseline",
        "initial_heaps": list(START_STATES[level_id]),
        "initial_nim_sum": nim_sum(START_STATES[level_id]),
    }


def run_sprague_grundy_optimal(
    level_id: str = "state-a", seed: int = 42
) -> tuple[list[list[int]], dict[str, Any]]:
    env = EnvNimGraph()
    env.reset(seed=seed, level_id=level_id)
    actions: list[list[int]] = []
    while not env.done:
        ns = nim_sum(env.heaps)
        chosen: list[int] | None = None
        if ns != 0:
            for i, h in enumerate(env.heaps):
                target = h ^ ns
                if target < h:
                    chosen = [i, h - target]
                    break
        if chosen is None:
            # Losing position fallback: remove 1 from first non-empty heap
            for i, h in enumerate(env.heaps):
                if h > 0:
                    chosen = [i, 1]
                    break
        assert chosen is not None
        actions.append(chosen)
        env.step(chosen)
    return actions, {
        "solver": "sprague_grundy_optimal",
        "initial_heaps": list(START_STATES[level_id]),
        "initial_nim_sum": nim_sum(START_STATES[level_id]),
    }


def _save_verified_runs() -> int:
    runs_dir = ROOT / "submissions" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    commit_sha = get_commit_sha()
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    for level_id in ("state-a", "state-b", "state-c"):
        for agent_id, tier, fn, notes in (
            ("random_legal_baseline", "baseline", run_random_legal_baseline, "Seeded uniform random legal Nim moves."),
            ("sprague_grundy_optimal", "solver", run_sprague_grundy_optimal, "Exact Sprague-Grundy XOR nim-sum optimal policy."),
        ):
            seed = 42
            actions, extra = fn(level_id=level_id, seed=seed)
            env = EnvNimGraph()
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
                "game_id": EnvNimGraph.game_id,
                "commit_sha": commit_sha,
                "level_id": level_id,
                "rng_seed": seed,
                "tick_rate_hz": EnvNimGraph.tick_rate_hz,
                "actions": actions,
                "final_score": env.score(),
                "frames_or_moves": steps,
                "metric_label": EnvNimGraph.metric_label,
                "higher_is_better": EnvNimGraph.higher_is_better,
                "determinism_hash": env.state_hash(),
                "agent_id": agent_id,
                "agent_tier": tier,
                "verified_at": now_iso,
                "verified_double_run": False,
                "notes": notes,
                "extra": {**last_info, **extra},
            }
            ok, msg = verify_replay_double_run(EnvNimGraph, replay)
            if not ok:
                print(f"[FAIL] nim_graph / {level_id} / {agent_id}: {msg}", file=sys.stderr)
                return 1
            replay["verified_double_run"] = True

            out_path = runs_dir / f"nim_graph__{level_id}__{agent_id}.json"
            out_path.write_text(json.dumps(replay, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            print(f"[VERIFIED] {out_path} -> {msg} | opt_rate={replay['extra'].get('optimal_nim_sum_rate')}")
    return 0


if __name__ == "__main__":
    raise SystemExit(_save_verified_runs())
