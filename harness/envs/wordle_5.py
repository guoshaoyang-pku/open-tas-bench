#!/usr/bin/env python3
"""Pure-Python deterministic 5-letter Wordle suite environment, agents, and replay runner."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import math
import random
import subprocess
from collections import Counter
from pathlib import Path
from typing import Any

MAX_GUESSES = 6
MISS_PENALTY = 7

# Fixed public 60-word dictionary of common 5-letter English words (sorted, unique).
PUBLIC_WORDS: tuple[str, ...] = (
    "about", "alert", "arise", "audio", "beach", "blame", "brain", "brave", "bread", "brick",
    "chair", "charm", "chest", "claim", "clean", "clear", "climb", "clock", "cloud", "coast",
    "crane", "crate", "crown", "dance", "dream", "earth", "faith", "flame", "float", "frame",
    "ghost", "giant", "glass", "grace", "grain", "grape", "great", "green", "guide", "heart",
    "house", "index", "light", "magic", "metal", "model", "night", "ocean", "paint", "plant",
    "plate", "point", "power", "pride", "prime", "print", "prize", "proud", "queen", "quest",
    "quick", "quiet", "radio", "raise", "reach", "river", "round", "royal", "scale", "score",
    "sense", "shape", "share", "sharp", "sheet", "shelf", "shell", "shine", "shirt", "shock",
    "short", "sight", "skill", "slate", "sleep", "slide", "smart", "smile", "smoke", "solid",
    "sound", "space", "spare", "spark", "speak", "speed", "spice", "spine", "sport", "stage",
    "stair", "stamp", "stand", "stare", "start", "state", "steam", "steel", "stone", "store",
    "storm", "story", "study", "style", "sugar", "suite", "sweet", "table", "taste", "teach",
    "theme", "think", "throw", "title", "toast", "today", "topic", "touch", "tower", "trace",
    "track", "trade", "trail", "train", "trend", "trial", "tribe", "trick", "trust", "truth",
    "union", "unity", "urban", "usage", "value", "video", "voice", "watch", "water", "wheel",
    "world", "worth", "write", "youth",
)

# Deterministic 12-word target suite drawn from PUBLIC_WORDS.
TARGET_SUITE: tuple[str, ...] = (
    "crane", "ghost", "metal", "quiet", "shore" if False else "shell",
    "spice", "toast", "urban", "vivid" if False else "voice", "wheel",
    "grape", "prism" if False else "prime",
)


def feedback_pattern(guess: str, target: str) -> tuple[int, int, int, int, int]:
    """Exact Wordle feedback: 2=green, 1=yellow, 0=gray (handles duplicates)."""
    res = [0, 0, 0, 0, 0]
    remaining: Counter[str] = Counter()
    for i in range(5):
        if guess[i] == target[i]:
            res[i] = 2
        else:
            remaining[target[i]] += 1
    for i in range(5):
        if res[i] == 0 and remaining[guess[i]] > 0:
            res[i] = 1
            remaining[guess[i]] -= 1
    return (res[0], res[1], res[2], res[3], res[4])


def _is_consistent(word: str, guess: str, pat: tuple[int, int, int, int, int]) -> bool:
    return feedback_pattern(guess, word) == pat


class Wordle5Env:
    """Pure-Python deterministic 5-letter Wordle suite env (min total guesses)."""

    game_id: str = "wordle_5"
    env_name: str = "Wordle5Env"
    tick_rate_hz: float = 1.0
    metric_label: str = "total_guesses"
    higher_is_better: bool = False

    def __init__(self, level_id: str = "public_suite_12", seed: int = 42) -> None:
        self.level_id = level_id
        self.seed = int(seed)
        self.word_idx = 0
        self.guesses_this_word = 0
        self.total_guesses = 0
        self.total_actions = 0
        self.solved_count = 0
        self.history_this_word: list[list[Any]] = []
        self.done = False
        self.reset(level_id=level_id, seed=seed)

    def reset(self, level_id: str = "public_suite_12", seed: int = 42) -> dict[str, Any]:
        if level_id != "public_suite_12":
            raise ValueError(f"Unknown level_id {level_id!r}")
        self.level_id = level_id
        self.seed = int(seed)
        self.word_idx = 0
        self.guesses_this_word = 0
        self.total_guesses = 0
        self.total_actions = 0
        self.solved_count = 0
        self.history_this_word = []
        self.done = False
        return self.snapshot()

    def legal_actions(self) -> list[str]:
        return [] if self.done else list(PUBLIC_WORDS)

    def step(self, action: str) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        guess = str(action).lower()
        if guess not in PUBLIC_WORDS:
            raise ValueError(f"Invalid guess {guess!r}")
        if self.done:
            return self.snapshot(), 0.0, True, self._info()

        target = TARGET_SUITE[self.word_idx]
        pat = feedback_pattern(guess, target)
        self.guesses_this_word += 1
        self.total_actions += 1
        self.history_this_word.append([guess, list(pat)])

        reward = -1.0
        if guess == target:
            self.total_guesses += self.guesses_this_word
            self.solved_count += 1
            self.word_idx += 1
            self.guesses_this_word = 0
            self.history_this_word = []
        elif self.guesses_this_word >= MAX_GUESSES:
            self.total_guesses += MISS_PENALTY
            reward = -2.0
            self.word_idx += 1
            self.guesses_this_word = 0
            self.history_this_word = []

        if self.word_idx >= len(TARGET_SUITE):
            self.done = True

        return self.snapshot(), reward, self.done, self._info(last_pattern=list(pat))

    def _info(self, last_pattern: list[int] | None = None) -> dict[str, Any]:
        return {
            "word_idx": self.word_idx,
            "total_words": len(TARGET_SUITE),
            "solved_count": self.solved_count,
            "total_guesses": self.total_guesses,
            "total_actions": self.total_actions,
            "solved": self.done and self.solved_count == len(TARGET_SUITE),
            "done": self.done,
            "last_pattern": last_pattern,
        }

    def score(self) -> float:
        return float(self.total_guesses)

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "word_idx": self.word_idx,
            "guesses_this_word": self.guesses_this_word,
            "total_guesses": self.total_guesses,
            "total_actions": self.total_actions,
            "solved_count": self.solved_count,
            "history_this_word": [list(h) for h in self.history_this_word],
            "done": self.done,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = snap["level_id"]
        self.seed = int(snap["seed"])
        self.word_idx = int(snap["word_idx"])
        self.guesses_this_word = int(snap["guesses_this_word"])
        self.total_guesses = int(snap["total_guesses"])
        self.total_actions = int(snap["total_actions"])
        self.solved_count = int(snap["solved_count"])
        self.history_this_word = [list(h) for h in snap["history_this_word"]]
        self.done = bool(snap["done"])

    def state_hash(self) -> str:
        payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
        return "sha256:" + hashlib.sha256(payload).hexdigest()


def run_random_baseline(level_id: str = "public_suite_12", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    """Baseline: seeded random guess from remaining consistent candidates."""
    env = Wordle5Env(level_id=level_id, seed=seed)
    rng = random.Random(seed)
    actions: list[str] = []
    candidates = list(PUBLIC_WORDS)
    last_idx = env.word_idx
    while not env.done:
        guess = rng.choice(candidates)
        actions.append(guess)
        _snap, _r, _done, info = env.step(guess)
        if info["word_idx"] != last_idx:
            candidates = list(PUBLIC_WORDS)
            last_idx = info["word_idx"]
        else:
            pat = tuple(info["last_pattern"])
            candidates = [w for w in candidates if _is_consistent(w, guess, pat)]
    return actions, {"strategy": "seeded_random_consistent_candidate"}


def _entropy_best_guess(candidates: list[str]) -> str:
    """Pick word from PUBLIC_WORDS maximizing Shannon entropy over feedback patterns."""
    n = len(candidates)
    if n <= 2:
        return candidates[0]
    cand_set = set(candidates)
    best_key: tuple[float, int, str] | None = None
    best_word = candidates[0]
    for g in PUBLIC_WORDS:
        counts: Counter[tuple[int, int, int, int, int]] = Counter()
        for t in candidates:
            counts[feedback_pattern(g, t)] += 1
        ent = 0.0
        for c in counts.values():
            p = c / n
            ent -= p * math.log2(p)
        in_cand = 1 if g in cand_set else 0
        key = (ent, in_cand, "")  # handle tie-break lexicographically below
        if (
            best_key is None
            or ent > best_key[0] + 1e-12
            or (abs(ent - best_key[0]) <= 1e-12 and in_cand > best_key[1])
            or (abs(ent - best_key[0]) <= 1e-12 and in_cand == best_key[1] and g < best_word)
        ):
            best_key = key
            best_word = g
    return best_word


def run_entropy_solver(level_id: str = "public_suite_12", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    """Optimal-information solver: max Shannon entropy over feedback partitions."""
    env = Wordle5Env(level_id=level_id, seed=seed)
    actions: list[str] = []
    candidates = list(PUBLIC_WORDS)
    last_idx = env.word_idx
    first_guess = _entropy_best_guess(list(PUBLIC_WORDS))
    while not env.done:
        if len(candidates) == len(PUBLIC_WORDS):
            guess = first_guess
        else:
            guess = _entropy_best_guess(candidates)
        actions.append(guess)
        _snap, _r, _done, info = env.step(guess)
        if info["word_idx"] != last_idx:
            candidates = list(PUBLIC_WORDS)
            last_idx = info["word_idx"]
        else:
            pat = tuple(info["last_pattern"])
            candidates = [w for w in candidates if _is_consistent(w, guess, pat)]
    return actions, {"strategy": "shannon_entropy_partition", "opener": first_guess}


def replay_once(level_id: str, seed: int, actions: list[str]) -> dict[str, Any]:
    env = Wordle5Env(level_id=level_id, seed=seed)
    for act in actions:
        if env.done:
            break
        env.step(act)
    return {
        "total_guesses": env.total_guesses,
        "total_actions": env.total_actions,
        "solved_count": env.solved_count,
        "total_words": len(TARGET_SUITE),
        "solved": env.done and env.solved_count == len(TARGET_SUITE),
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

    t = Wordle5Env("public_suite_12", 42)
    s0, h0 = t.snapshot(), t.state_hash()
    t.step(PUBLIC_WORDS[0])
    t.restore(s0)
    assert t.state_hash() == h0, "snapshot/restore mismatch"

    summary = []
    for agent_id, fn in [
        ("random_baseline", run_random_baseline),
        ("entropy_solver", run_entropy_solver),
    ]:
        level_id, seed = "public_suite_12", 42
        actions, extra = fn(level_id, seed)
        r1 = replay_once(level_id, seed, actions)
        r2 = replay_once(level_id, seed, actions)
        assert r1 == r2, f"Non-deterministic {level_id}/{agent_id}"
        rec = {
            "schema_version": "1.0",
            "game_id": Wordle5Env.game_id,
            "env_name": Wordle5Env.env_name,
            "commit_sha": commit_sha,
            "level_id": level_id,
            "agent_id": agent_id,
            "rng_seed": seed,
            "tick_rate_hz": Wordle5Env.tick_rate_hz,
            "actions": actions,
            "solved": r1["solved"],
            "final_score": r1["final_score"],
            "frames_or_moves": r1["total_guesses"],
            "metric_label": Wordle5Env.metric_label,
            "higher_is_better": Wordle5Env.higher_is_better,
            "determinism_hash": r1["determinism_hash"],
            "double_run_verified": True,
            "verified_double_run": True,
            "verified_at": now_iso,
            "extra": {
                **extra,
                "vocab_size": len(PUBLIC_WORDS),
                "target_count": len(TARGET_SUITE),
                "solved_count": r1["solved_count"],
                "avg_guesses": round(r1["total_guesses"] / len(TARGET_SUITE), 4),
            },
        }
        out = runs_dir / f"batchi_wordle_5_{agent_id}.json"
        out.write_text(json.dumps(rec, indent=2) + "\n", encoding="utf-8")
        summary.append({"file": str(out.relative_to(root)), **r1, "agent_id": agent_id})
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
