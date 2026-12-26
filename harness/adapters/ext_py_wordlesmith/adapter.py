#!/usr/bin/env python3
"""open-tas-bench adapter for adityakmehrotra/wordlesmith (MIT, pure stdlib Python 3.10+).

Uses unmodified upstream `upstream/wordlesmith/` primitives:
  - wordlesmith.words.load_curated_answers (2,315-word curated Wordle solution set)
  - wordlesmith.game.GameState, MAX_TURNS, FAILED
  - wordlesmith.feedback.feedback, pattern_to_string, ALL_GREEN
  - wordlesmith.strategies.base.Strategy, pattern_counts
  - wordlesmith.strategies.entropy.EntropyStrategy
  - wordlesmith.strategies.minimax.MinimaxStrategy

Compares two 100% deterministic policies across 8 diverse target words:
  - baseline:   `baseline_first_consistent` (alphabetically first consistent candidate)
  - tas_solver: `tas_entropy_minimax` (minimax worst-case bucket with Shannon entropy tie-break)

Zero RNG, zero DOM, zero GPU, pure Python stdlib.
"""

from __future__ import annotations

import hashlib
import json
import os
import socket
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ADAPTER_DIR = Path(__file__).resolve().parent
UPSTREAM_DIR = ADAPTER_DIR / "upstream"
REPO_ROOT = ADAPTER_DIR.parents[2]
RUNS_DIR = REPO_ROOT / "submissions" / "runs"

if str(UPSTREAM_DIR) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_DIR))

from wordlesmith.feedback import ALL_GREEN, feedback, pattern_to_string  # noqa: E402
from wordlesmith.game import FAILED, MAX_TURNS, GameState  # noqa: E402
from wordlesmith.strategies.base import Strategy, pattern_counts  # noqa: E402
from wordlesmith.strategies.entropy import EntropyStrategy  # noqa: E402
from wordlesmith.strategies.minimax import MinimaxStrategy  # noqa: E402
from wordlesmith.words import load_curated_answers  # noqa: E402

GAME_ID = "ext_py_wordlesmith"
UPSTREAM_REPO = "adityakmehrotra/wordlesmith"
UPSTREAM_URL = "https://github.com/adityakmehrotra/wordlesmith"
COMMIT_SHA = "09f86eb9182b59a20d3ac1f2506bd253fabfd35d"
LICENSE = "MIT"
METRIC_LABEL = "guesses_to_solve (lower is better; 1..6=solved, 7=failed)"

SCENARIOS: list[dict[str, Any]] = [
    {
        "scenario_id": "word_about",
        "title": "Common Vowel-Rich (ABOUT)",
        "tier": "warmup",
        "target_word": "about",
    },
    {
        "scenario_id": "word_crane",
        "title": "Classic Balanced Opener (CRANE)",
        "tier": "standard",
        "target_word": "crane",
    },
    {
        "scenario_id": "word_cater",
        "title": "Common -ER Pattern (CATER)",
        "tier": "standard",
        "target_word": "cater",
    },
    {
        "scenario_id": "word_hound",
        "title": "-OUND Rhyme Family (HOUND)",
        "tier": "standard",
        "target_word": "hound",
    },
    {
        "scenario_id": "word_glyph",
        "title": "Rare No-AEIOU Consonants (GLYPH)",
        "tier": "hard",
        "target_word": "glyph",
    },
    {
        "scenario_id": "word_vivid",
        "title": "Repeated Letters V/I (VIVID)",
        "tier": "hard",
        "target_word": "vivid",
    },
    {
        "scenario_id": "word_jazzy",
        "title": "Double-Z Rare Letters (JAZZY)",
        "tier": "challenge",
        "target_word": "jazzy",
    },
    {
        "scenario_id": "word_wight",
        "title": "-IGHT Trap Family (WIGHT)",
        "tier": "challenge",
        "target_word": "wight",
    },
]


def sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


class FirstConsistentStrategy(Strategy):
    """Deterministic baseline: always guess the alphabetically first remaining candidate."""

    name = "first_consistent"

    def choose(self, state: GameState) -> str:
        return state.candidates[0]


class EntropyMinimaxStrategy(Strategy):
    """Deterministic TAS solver: minimize worst-case bucket, break ties by Shannon entropy."""

    name = "entropy_minimax"

    def __init__(self, guess_pool: str = "answers") -> None:
        self._minimax = MinimaxStrategy(guess_pool=guess_pool)
        self._entropy = EntropyStrategy(guess_pool=guess_pool)
        self.guess_pool = guess_pool

    def choose(self, state: GameState) -> str:
        candidates = state.candidates
        if len(candidates) <= 2:
            return candidates[0]
        if not state.history:
            return self._minimax.choose(state)

        candidate_set = set(candidates)
        best_guess: str | None = None
        best_key: tuple[float, float, int, str] | None = None
        for guess in candidates:
            counts = pattern_counts(guess, candidates)
            worst_bucket = self._minimax.score(counts)
            ent = self._entropy.score(counts)
            key = (worst_bucket, -ent, 0 if guess in candidate_set else 1, guess)
            if best_key is None or key < best_key:
                best_key = key
                best_guess = guess
        assert best_guess is not None
        return best_guess


def run_episode(
    target: str,
    strategy: Strategy,
    answers: tuple[str, ...],
) -> dict[str, Any]:
    state = GameState.new(answers=answers, allowed_guesses=answers)
    actions: list[dict[str, Any]] = []
    states: list[dict[str, Any]] = []
    solved = False
    turns_taken = FAILED

    t0 = time.perf_counter()
    for turn in range(1, MAX_TURNS + 1):
        candidates_before = len(state.candidates)
        guess = strategy.choose(state)
        pattern_code = feedback(guess, target)
        pattern_str = pattern_to_string(pattern_code)
        state.record(guess, pattern_code)
        candidates_after = len(state.candidates)

        actions.append(
            {
                "turn": turn,
                "guess": guess,
                "feedback": pattern_str,
                "pattern_code": pattern_code,
                "candidates_before": candidates_before,
                "candidates_after": candidates_after,
            }
        )
        states.append(
            {
                "turn": turn,
                "guess": guess,
                "pattern_code": pattern_code,
                "candidates_after": candidates_after,
                "solved": pattern_code == ALL_GREEN,
            }
        )
        if pattern_code == ALL_GREEN:
            solved = True
            turns_taken = turn
            break

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)
    actions_sha256 = sha256_json(actions)
    state_sha256 = sha256_json(states)
    determinism_hash = sha256_json(
        {
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "target": target,
            "strategy": strategy.name,
            "solved": solved,
            "turns_taken": turns_taken,
            "actions_sha256": actions_sha256,
            "state_sha256": state_sha256,
        }
    )
    return {
        "actions": actions,
        "solved": solved,
        "turns_taken": turns_taken,
        "moves": len(actions),
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
        "determinism_hash": determinism_hash,
        "elapsed_ms": elapsed_ms,
    }


def main() -> None:
    out_dir = Path(os.environ.get("WORDLESMITH_OUT_DIR", str(RUNS_DIR)))
    summary_path = Path(
        os.environ.get("WORDLESMITH_SUMMARY_PATH", str(ADAPTER_DIR / "summary.json"))
    )
    out_dir.mkdir(parents=True, exist_ok=True)
    summary_path.parent.mkdir(parents=True, exist_ok=True)

    answers = load_curated_answers()
    answer_set = set(answers)
    host = socket.gethostname()
    verified_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

    policies = [
        ("baseline", "baseline_first_consistent", lambda: FirstConsistentStrategy()),
        ("tas_solver", "tas_entropy_minimax", lambda: EntropyMinimaxStrategy(guess_pool="answers")),
    ]

    summary_rows: list[dict[str, Any]] = []
    files_written: list[str] = []

    for sc in SCENARIOS:
        target = sc["target_word"]
        if target not in answer_set:
            raise ValueError(f"target word {target!r} not in curated_answers.txt")

        for policy_key, agent_id, factory in policies:
            r1 = run_episode(target, factory(), answers)
            r2 = run_episode(target, factory(), answers)

            actions_match = r1["actions_sha256"] == r2["actions_sha256"]
            state_match = r1["state_sha256"] == r2["state_sha256"]
            det_match = r1["determinism_hash"] == r2["determinism_hash"]
            outcome_match = (r1["solved"] == r2["solved"]) and (
                r1["turns_taken"] == r2["turns_taken"]
            )
            verified = bool(actions_match and state_match and det_match and outcome_match)
            if not verified:
                raise RuntimeError(f"Double-run mismatch for {sc['scenario_id']}_{policy_key}")

            level_id = f"{sc['scenario_id']}_{policy_key}"
            filename = f"{GAME_ID}_{level_id}.json"
            record = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": level_id,
                "rng_seed": 0,
                "tick_rate_hz": 0,
                "actions": r1["actions"],
                "final_score": r1["turns_taken"],
                "frames_or_moves": r1["moves"],
                "metric_label": METRIC_LABEL,
                "higher_is_better": False,
                "determinism_hash": r1["determinism_hash"],
                "agent_id": agent_id,
                "verified_at": verified_at,
                "verified_double_run": verified,
                "solved": r1["solved"],
                "is_cleared": r1["solved"],
                "notes": (
                    f"{sc['title']} ({sc['tier']}) | policy={policy_key} | "
                    f"solved={r1['solved']} | turns={r1['turns_taken']}/{MAX_TURNS} | "
                    f"pool=curated({len(answers)}) | double-run verified on {host}."
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_commit": COMMIT_SHA,
                    "license": LICENSE,
                    "scenario_id": sc["scenario_id"],
                    "target_word": target,
                    "difficulty_tier": sc["tier"],
                    "policy": policy_key,
                    "pool_name": "curated",
                    "pool_size": len(answers),
                    "max_turns": MAX_TURNS,
                    "failed_score": FAILED,
                    "solved": r1["solved"],
                    "turns_taken": r1["turns_taken"],
                    "actions_sha256": r1["actions_sha256"],
                    "state_sha256": r1["state_sha256"],
                    "determinism_hash_match": det_match,
                    "actions_sha256_match": actions_match,
                    "state_sha256_match": state_match,
                    "run1_elapsed_ms": r1["elapsed_ms"],
                    "run2_elapsed_ms": r2["elapsed_ms"],
                    "double_run_elapsed_ms": round(r1["elapsed_ms"] + r2["elapsed_ms"], 3),
                    "host": host,
                },
            }

            (out_dir / filename).write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
            files_written.append(filename)
            summary_rows.append(
                {
                    "scenario_id": sc["scenario_id"],
                    "target_word": target,
                    "tier": sc["tier"],
                    "policy": policy_key,
                    "agent_id": agent_id,
                    "solved": r1["solved"],
                    "turns_taken": r1["turns_taken"],
                    "determinism_hash": r1["determinism_hash"],
                    "verified_double_run": verified,
                    "double_run_elapsed_ms": round(r1["elapsed_ms"] + r2["elapsed_ms"], 3),
                    "file": filename,
                }
            )
            print(
                f"{filename:48s} solved={str(r1['solved']):5s} "
                f"turns={r1['turns_taken']} verified={verified}"
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE,
        "metric_label": METRIC_LABEL,
        "higher_is_better": False,
        "host": host,
        "verified_at": verified_at,
        "total_runs": len(summary_rows),
        "verified_double_run_count": sum(1 for r in summary_rows if r["verified_double_run"]),
        "baseline_solved": sum(1 for r in summary_rows if r["policy"] == "baseline" and r["solved"]),
        "tas_solved": sum(1 for r in summary_rows if r["policy"] == "tas_solver" and r["solved"]),
        "baseline_avg_turns": round(
            sum(r["turns_taken"] for r in summary_rows if r["policy"] == "baseline")
            / len(SCENARIOS),
            3,
        ),
        "tas_avg_turns": round(
            sum(r["turns_taken"] for r in summary_rows if r["policy"] == "tas_solver")
            / len(SCENARIOS),
            3,
        ),
        "runs": summary_rows,
    }
    summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(
        f"\nSUMMARY: {summary['verified_double_run_count']}/{summary['total_runs']} verified | "
        f"baseline solved {summary['baseline_solved']}/8 (avg {summary['baseline_avg_turns']}) | "
        f"tas_solver solved {summary['tas_solved']}/8 (avg {summary['tas_avg_turns']})"
    )


if __name__ == "__main__":
    main()
