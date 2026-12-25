#!/usr/bin/env python3
"""Deterministic 4-peg, 6-color Mastermind environment and Knuth Five-Guess solver.

Action space:
    List of 4 integers in 0..5.

Solvers:
    - run_random_guess_baseline: Seeded random unique guess baseline (capped at 50 guesses).
    - run_knuth_minimax_solver: Exact Donald Knuth (1977) minimax solver
      (mathematically guaranteed <= 5 guesses on all 1,296 codes).
"""
from __future__ import annotations

import datetime as dt
import itertools
import json
import random
import sys
import time
from collections import Counter
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from harness.runner import BaseEnv, get_commit_sha, verify_replay_double_run

PEGS = 4
COLORS = 6
ALL_CODES: list[tuple[int, int, int, int]] = list(itertools.product(range(COLORS), repeat=PEGS))


def score_guess(guess: tuple[int, ...], secret: tuple[int, ...]) -> tuple[int, int]:
    """Return (black_pegs, white_pegs) feedback."""
    blacks = sum(1 for g, s in zip(guess, secret) if g == s)
    gc = Counter(g for g, s in zip(guess, secret) if g != s)
    sc = Counter(s for g, s in zip(guess, secret) if g != s)
    whites = sum(min(gc[c], sc[c]) for c in gc)
    return blacks, whites


def secret_for_seed(seed: int) -> tuple[int, int, int, int]:
    rng = random.Random(seed)
    return (rng.randrange(COLORS), rng.randrange(COLORS), rng.randrange(COLORS), rng.randrange(COLORS))


class EnvMastermind(BaseEnv):
    """Deterministic 4-peg 6-color Mastermind environment."""

    game_id = "mastermind"
    tick_rate_hz = 1.0
    metric_label = "Guesses to crack (lower is better; Knuth max <= 5)"
    higher_is_better = False

    def __init__(self) -> None:
        self.secret: tuple[int, int, int, int] = (0, 0, 0, 0)
        self.guesses: int = 0
        self.last_feedback: list[int] = [0, 0]
        self.history: list[list[Any]] = []
        self.done: bool = False
        self.level_id: str = "code-4x6"
        self.seed: int = 0

    def reset(self, seed: int = 0, level_id: str = "code-4x6") -> dict[str, Any]:
        self.seed = int(seed)
        self.level_id = level_id
        self.secret = secret_for_seed(self.seed)
        self.guesses = 0
        self.last_feedback = [0, 0]
        self.history = []
        self.done = False
        return self._obs()

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self._obs(), 0.0, True, self._info()
        guess = tuple(int(x) for x in action)
        if len(guess) != PEGS or any(not (0 <= x < COLORS) for x in guess):
            raise ValueError(f"Invalid guess {action!r}")
        b, w = score_guess(guess, self.secret)
        self.guesses += 1
        self.last_feedback = [b, w]
        self.history.append([list(guess), [b, w]])
        self.done = (b == PEGS)
        reward = 100.0 if self.done else -1.0
        return self._obs(), reward, self.done, self._info()

    def snapshot(self) -> dict[str, Any]:
        return {
            "secret": list(self.secret),
            "guesses": self.guesses,
            "last_feedback": list(self.last_feedback),
            "history": [[list(g), list(fb)] for g, fb in self.history],
            "done": self.done,
            "level_id": self.level_id,
            "seed": self.seed,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.secret = tuple(int(x) for x in snap["secret"])  # type: ignore[assignment]
        self.guesses = int(snap["guesses"])
        self.last_feedback = list(snap["last_feedback"])
        self.history = [list(h) for h in snap["history"]]
        self.done = bool(snap["done"])
        self.level_id = str(snap["level_id"])
        self.seed = int(snap["seed"])

    def score(self) -> float:
        return float(self.guesses)

    def _obs(self) -> dict[str, Any]:
        return {"guesses": self.guesses, "last_feedback": tuple(self.last_feedback)}

    def _info(self) -> dict[str, Any]:
        return {
            "solved": self.done,
            "guesses": self.guesses,
            "last_feedback": list(self.last_feedback),
            "secret": list(self.secret) if self.done else None,
        }


def run_random_guess_baseline(
    level_id: str = "code-4x6", seed: int = 0, max_guesses: int = 50
) -> tuple[list[list[int]], dict[str, Any]]:
    env = EnvMastermind()
    env.reset(seed=seed, level_id=level_id)
    rng = random.Random(seed + 999)
    pool = list(ALL_CODES)
    rng.shuffle(pool)

    actions: list[list[int]] = []
    for guess in pool[:max_guesses]:
        if env.done:
            break
        actions.append(list(guess))
        env.step(guess)

    return actions, {
        "solver": "random_guess_baseline",
        "solved": env.done,
        "guesses": env.guesses,
        "max_guesses_cap": max_guesses,
    }


def run_knuth_minimax_solver(
    level_id: str = "code-4x6", seed: int = 0
) -> tuple[list[list[int]], dict[str, Any]]:
    t0 = time.perf_counter()
    env = EnvMastermind()
    env.reset(seed=seed, level_id=level_id)

    consistent = list(ALL_CODES)
    possible_set = set(consistent)
    actions: list[list[int]] = []
    guess: tuple[int, int, int, int] = (0, 0, 1, 1)

    while not env.done:
        actions.append(list(guess))
        _, _, done, info = env.step(guess)
        if done:
            break
        fb = tuple(info["last_feedback"])
        consistent = [c for c in consistent if score_guess(guess, c) == fb]
        possible_set = set(consistent)

        if len(consistent) == 1:
            guess = consistent[0]
            continue

        # Exact Knuth minimax: minimize worst-case bucket size over all 1,296 codes
        best_guess = consistent[0]
        best_key = (10**9, 1, best_guess)
        for cand in ALL_CODES:
            buckets: dict[tuple[int, int], int] = {}
            worst = 0
            for s in consistent:
                sfb = score_guess(cand, s)
                cnt = buckets.get(sfb, 0) + 1
                buckets[sfb] = cnt
                if cnt > worst:
                    worst = cnt
                    if worst > best_key[0]:
                        break
            else:
                in_s = 0 if cand in possible_set else 1
                key = (worst, in_s, cand)
                if key < best_key:
                    best_key = key
                    best_guess = cand
        guess = best_guess

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)
    return actions, {
        "solver": "knuth_minimax_solver",
        "solved": env.done,
        "guesses": env.guesses,
        "within_knuth_bound_5": env.guesses <= 5,
        "elapsed_ms": elapsed_ms,
    }


def _save_verified_runs() -> int:
    runs_dir = ROOT / "submissions" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    commit_sha = get_commit_sha()
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    for seed in range(5):
        level_id = f"seed-{seed}"
        for agent_id, tier, fn, notes in (
            ("random_guess_baseline", "baseline", run_random_guess_baseline, "Seeded random unique guess baseline (cap 50)."),
            ("knuth_minimax_solver", "solver", run_knuth_minimax_solver, "Exact Donald Knuth (1977) minimax solver (max <= 5 guesses)."),
        ):
            actions, extra = fn(level_id=level_id, seed=seed)
            env = EnvMastermind()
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
                "game_id": EnvMastermind.game_id,
                "commit_sha": commit_sha,
                "level_id": level_id,
                "rng_seed": seed,
                "tick_rate_hz": EnvMastermind.tick_rate_hz,
                "actions": actions,
                "final_score": env.score(),
                "frames_or_moves": steps,
                "metric_label": EnvMastermind.metric_label,
                "higher_is_better": EnvMastermind.higher_is_better,
                "determinism_hash": env.state_hash(),
                "agent_id": agent_id,
                "agent_tier": tier,
                "verified_at": now_iso,
                "verified_double_run": False,
                "notes": notes,
                "extra": {**last_info, **extra},
            }
            ok, msg = verify_replay_double_run(EnvMastermind, replay)
            if not ok:
                print(f"[FAIL] mastermind / {level_id} / {agent_id}: {msg}", file=sys.stderr)
                return 1
            replay["verified_double_run"] = True

            out_path = runs_dir / f"mastermind__{level_id}__{agent_id}.json"
            out_path.write_text(json.dumps(replay, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            print(f"[VERIFIED] {out_path} -> {msg} | solved={replay['extra'].get('solved')}")
    return 0


if __name__ == "__main__":
    raise SystemExit(_save_verified_runs())
