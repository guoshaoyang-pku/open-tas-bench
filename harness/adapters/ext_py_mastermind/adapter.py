#!/usr/bin/env python3
"""open-tas-bench adapter for kweimann/mastermind (MIT, pure stdlib Python 3).

Uses unmodified upstream `upstream/mastermind.py` primitives:
  - MastermindGameUtils (code validation, configuration)
  - _auto_feedback (exact upstream positional feedback oracle: 'b', 'w', '.')
  - _is_guess_correct (exact upstream win predicate)

Compares two 100% deterministic policies across 8 curated secret-code scenarios:
  - baseline: `baseline_first_consistent` (lexicographically first consistent guess)
  - tas:      `tas_knuth_minimax` (Knuth minimax minimizing worst-case remaining bucket size)

Zero RNG, zero DOM, pure Python stdlib.
"""

from __future__ import annotations

import hashlib
import itertools
import json
import sys
import time
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Sequence, Tuple

ADAPTER_DIR = Path(__file__).resolve().parent
UPSTREAM_DIR = ADAPTER_DIR / "upstream"
REPO_ROOT = ADAPTER_DIR.parents[2]
RUNS_DIR = REPO_ROOT / "submissions" / "runs"

if str(UPSTREAM_DIR) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_DIR))

import mastermind as upstream  # noqa: E402

GAME_ID = "ext_py_mastermind"
UPSTREAM_REPO = "kweimann/mastermind"
UPSTREAM_URL = "https://github.com/kweimann/mastermind"
COMMIT_SHA = "c1d12035f8064dd5ef4438e5526e32577b7d4969"
LICENSE = "MIT"
METRIC_LABEL = "guesses_to_solve (minimize guesses; exact secret match = solved)"
MAX_GUESSES = 10

SCENARIOS: List[Dict[str, Any]] = [
    {
        "scenario_id": "classic_4p_6c_unique",
        "title": "Classic 4-peg / 6-color (No Duplicates)",
        "tier": "warmup",
        "n_positions": 4,
        "n_colors": 6,
        "duplicates_allowed": False,
        "secret_code": [5, 2, 6, 4],
    },
    {
        "scenario_id": "classic_4p_6c_dups_mixed",
        "title": "Classic 4-peg / 6-color (Duplicates, Mixed)",
        "tier": "standard",
        "n_positions": 4,
        "n_colors": 6,
        "duplicates_allowed": True,
        "secret_code": [6, 4, 2, 6],
    },
    {
        "scenario_id": "classic_4p_6c_dups_triple",
        "title": "Classic 4-peg / 6-color (Duplicates, Triple)",
        "tier": "standard",
        "n_positions": 4,
        "n_colors": 6,
        "duplicates_allowed": True,
        "secret_code": [5, 5, 3, 5],
    },
    {
        "scenario_id": "classic_4p_6c_dups_quad",
        "title": "Classic 4-peg / 6-color (Duplicates, All Same)",
        "tier": "standard",
        "n_positions": 4,
        "n_colors": 6,
        "duplicates_allowed": True,
        "secret_code": [6, 6, 6, 6],
    },
    {
        "scenario_id": "classic_4p_6c_dups_high",
        "title": "Classic 4-peg / 6-color (Duplicates, High Spread)",
        "tier": "standard",
        "n_positions": 4,
        "n_colors": 6,
        "duplicates_allowed": True,
        "secret_code": [3, 6, 3, 2],
    },
    {
        "scenario_id": "hard_4p_8c_unique",
        "title": "Hard 4-peg / 8-color (No Duplicates)",
        "tier": "hard",
        "n_positions": 4,
        "n_colors": 8,
        "duplicates_allowed": False,
        "secret_code": [8, 3, 7, 5],
    },
    {
        "scenario_id": "hard_5p_6c_unique",
        "title": "Hard 5-peg / 6-color (No Duplicates)",
        "tier": "hard",
        "n_positions": 5,
        "n_colors": 6,
        "duplicates_allowed": False,
        "secret_code": [6, 3, 5, 2, 4],
    },
    {
        "scenario_id": "hard_5p_6c_dups",
        "title": "Hard 5-peg / 6-color (Duplicates Allowed)",
        "tier": "challenge",
        "n_positions": 5,
        "n_colors": 6,
        "duplicates_allowed": True,
        "secret_code": [5, 2, 6, 5, 4],
    },
]


def sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def generate_code_space(
    n_positions: int, n_colors: int, duplicates_allowed: bool
) -> List[Tuple[int, ...]]:
    colors = range(1, n_colors + 1)
    if duplicates_allowed:
        return list(itertools.product(colors, repeat=n_positions))
    return list(itertools.permutations(colors, n_positions))


def restricted_growth_patterns(
    n_positions: int, n_colors: int, duplicates_allowed: bool
) -> List[Tuple[int, ...]]:
    """Exact color-symmetry representatives for turn-1 minimax."""
    if not duplicates_allowed:
        return [tuple(range(1, n_positions + 1))]
    patterns: List[Tuple[int, ...]] = []

    def dfs(pos: int, max_used: int, cur: List[int]) -> None:
        if pos == n_positions:
            patterns.append(tuple(cur))
            return
        upper = min(max_used + 1, n_colors)
        for c in range(1, upper + 1):
            cur.append(c)
            dfs(pos + 1, max(max_used, c), cur)
            cur.pop()

    dfs(0, 0, [])
    return patterns


def worst_bucket_size(
    guess: Sequence[int], remaining: Sequence[Tuple[int, ...]], cutoff: int
) -> int:
    """Compute max feedback-bucket size using unmodified upstream._auto_feedback."""
    counts: Counter[str] = Counter()
    best_so_far = 0
    for code in remaining:
        fb = upstream._auto_feedback(code, guess)
        c = counts[fb] + 1
        counts[fb] = c
        if c > best_so_far:
            best_so_far = c
            if best_so_far > cutoff:
                return best_so_far
    return best_so_far


def choose_knuth_guess(
    turn: int,
    remaining: List[Tuple[int, ...]],
    all_codes: List[Tuple[int, ...]],
    n_positions: int,
    n_colors: int,
    duplicates_allowed: bool,
) -> Tuple[Tuple[int, ...], int, int]:
    """Deterministic Knuth minimax minimizing worst-case remaining bucket size.

    Returns (guess, worst_bucket, candidates_evaluated).
    Tie-breaker: (worst_bucket asc, not_in_remaining asc, guess lex asc).
    """
    if len(remaining) == 1:
        return remaining[0], 1, 1

    if turn == 1:
        pool = restricted_growth_patterns(n_positions, n_colors, duplicates_allowed)
    elif len(all_codes) <= 2000 or len(remaining) <= 250:
        pool = all_codes
    else:
        pool = remaining

    remaining_set = set(remaining)
    best_key: Tuple[int, int, Tuple[int, ...]] | None = None
    best_guess: Tuple[int, ...] = remaining[0]
    best_worst = len(remaining) + 1
    evaluated = 0

    for g in pool:
        evaluated += 1
        not_rem = 0 if g in remaining_set else 1
        # Tight cutoff: can only beat current best_worst, or tie it if g is in remaining
        cutoff = best_worst if (best_key is not None and not_rem < best_key[1]) else best_worst - 1
        if best_key is None:
            cutoff = len(remaining)
        w = worst_bucket_size(g, remaining, cutoff)
        key = (w, not_rem, g)
        if best_key is None or key < best_key:
            best_key = key
            best_guess = g
            best_worst = w

    return best_guess, best_worst, evaluated


def run_episode(scenario: Dict[str, Any], policy: str) -> Dict[str, Any]:
    """Run one deterministic Mastermind episode verified against upstream mastermind.py."""
    n_pos = int(scenario["n_positions"])
    n_col = int(scenario["n_colors"])
    dups = bool(scenario["duplicates_allowed"])
    secret = tuple(scenario["secret_code"])

    utils = upstream.MastermindGameUtils(
        n_colors=n_col, n_positions=n_pos, duplicates_allowed=dups
    )
    utils.validate_code(secret)

    all_codes = generate_code_space(n_pos, n_col, dups)
    remaining = list(all_codes)

    actions: List[Dict[str, Any]] = []
    trace: List[Dict[str, Any]] = []
    total_evals = 0
    solved = False
    termination = "budget_exceeded"

    t0 = time.perf_counter()
    for turn in range(1, MAX_GUESSES + 1):
        rem_before = len(remaining)
        if policy == "baseline":
            guess = remaining[0]
            worst_b = None
            evals = 1
        elif policy == "tas":
            guess, worst_b, evals = choose_knuth_guess(
                turn, remaining, all_codes, n_pos, n_col, dups
            )
        else:
            raise ValueError(f"Unknown policy: {policy}")

        total_evals += evals
        # Validate guess legality using unmodified upstream MastermindGameUtils
        utils.validate_code(guess)
        # Obtain exact upstream feedback
        feedback = upstream._auto_feedback(secret, guess)
        utils.validate_feedback(feedback)

        action_entry: Dict[str, Any] = {
            "turn": turn,
            "guess": list(guess),
            "feedback": feedback,
        }
        actions.append(action_entry)

        if upstream._is_guess_correct(feedback):
            solved = True
            termination = "solved"
            trace.append(
                {
                    "turn": turn,
                    "guess": list(guess),
                    "feedback": feedback,
                    "remaining_before": rem_before,
                    "remaining_after": 1,
                    "worst_bucket": worst_b,
                }
            )
            break

        remaining = [c for c in remaining if upstream._auto_feedback(c, guess) == feedback]
        trace.append(
            {
                "turn": turn,
                "guess": list(guess),
                "feedback": feedback,
                "remaining_before": rem_before,
                "remaining_after": len(remaining),
                "worst_bucket": worst_b,
            }
        )
        if not remaining:
            termination = "inconsistent_space"
            break

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)
    guesses_used = len(actions)

    actions_sha = sha256_json(actions)
    state_sha = sha256_json(
        {
            "scenario_id": scenario["scenario_id"],
            "n_positions": n_pos,
            "n_colors": n_col,
            "duplicates_allowed": dups,
            "secret_code": list(secret),
            "code_space_size": len(all_codes),
            "policy": policy,
            "solved": solved,
            "termination": termination,
            "guesses_used": guesses_used,
            "trace": trace,
        }
    )
    det_sha = sha256_json(
        {
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "scenario_id": scenario["scenario_id"],
            "policy": policy,
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
        }
    )

    agent_id = "baseline_first_consistent" if policy == "baseline" else "tas_knuth_minimax"
    level_id = f"{scenario['scenario_id']}_{policy}"

    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": 0,
        "tick_rate_hz": 0,
        "actions": actions,
        "final_score": guesses_used,
        "frames_or_moves": guesses_used,
        "metric_label": METRIC_LABEL,
        "higher_is_better": False,
        "determinism_hash": det_sha,
        "agent_id": agent_id,
        "verified_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ"),
        "verified_double_run": False,
        "solved": solved,
        "is_cleared": solved,
        "notes": (
            f"{scenario['title']} ({scenario['tier']}) | "
            f"space={len(all_codes)} | policy={policy} | solved={solved} | "
            f"guesses={guesses_used}/{MAX_GUESSES} | evals={total_evals} | "
            f"term={termination} | verified against unmodified upstream mastermind.py."
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "license": LICENSE,
            "scenario_id": scenario["scenario_id"],
            "scenario_title": scenario["title"],
            "difficulty_tier": scenario["tier"],
            "n_positions": n_pos,
            "n_colors": n_col,
            "duplicates_allowed": dups,
            "code_space_size": len(all_codes),
            "secret_code": list(secret),
            "max_guesses": MAX_GUESSES,
            "policy": policy,
            "solved": solved,
            "is_cleared": solved,
            "guesses_used": guesses_used,
            "minimax_evals": total_evals,
            "termination": termination,
            "elapsed_ms": elapsed_ms,
            "trace": trace,
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
        },
    }


def main() -> int:
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    summary_rows: List[Dict[str, Any]] = []
    all_deterministic = True

    for scenario in SCENARIOS:
        for policy in ("baseline", "tas"):
            run1 = run_episode(scenario, policy)
            run2 = run_episode(scenario, policy)

            det_match = (
                run1["determinism_hash"] == run2["determinism_hash"]
                and run1["extra"]["actions_sha256"] == run2["extra"]["actions_sha256"]
                and run1["extra"]["state_sha256"] == run2["extra"]["state_sha256"]
            )
            if not det_match:
                all_deterministic = False
                raise RuntimeError(
                    f"Determinism mismatch on {scenario['scenario_id']} ({policy})!"
                )
            run1["verified_double_run"] = True

            out_name = f"{GAME_ID}_{scenario['scenario_id']}_{policy}.json"
            out_path = RUNS_DIR / out_name
            out_path.write_text(json.dumps(run1, indent=2) + "\n", encoding="utf-8")

            summary_rows.append(
                {
                    "filename": out_name,
                    "scenario_id": scenario["scenario_id"],
                    "title": scenario["title"],
                    "tier": scenario["tier"],
                    "config": f"{scenario['n_positions']}p/{scenario['n_colors']}c/"
                    + ("dups" if scenario["duplicates_allowed"] else "uniq"),
                    "code_space_size": run1["extra"]["code_space_size"],
                    "secret_code": scenario["secret_code"],
                    "policy": policy,
                    "agent_id": run1["agent_id"],
                    "solved": run1["solved"],
                    "termination": run1["extra"]["termination"],
                    "guesses_used": run1["final_score"],
                    "minimax_evals": run1["extra"]["minimax_evals"],
                    "elapsed_ms": run1["extra"]["elapsed_ms"],
                    "determinism_hash": run1["determinism_hash"],
                    "actions_sha256": run1["extra"]["actions_sha256"],
                    "state_sha256": run1["extra"]["state_sha256"],
                    "verified_double_run": run1["verified_double_run"],
                }
            )
            print(
                f"[OK] {out_name} | solved={run1['solved']} | "
                f"guesses={run1['final_score']} | evals={run1['extra']['minimax_evals']} | "
                f"det={run1['determinism_hash'][:18]}..."
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE,
        "metric_label": METRIC_LABEL,
        "higher_is_better": False,
        "max_guesses": MAX_GUESSES,
        "total_runs": len(summary_rows),
        "all_deterministic": all_deterministic,
        "baseline_solved": sum(1 for r in summary_rows if r["policy"] == "baseline" and r["solved"]),
        "tas_solved": sum(1 for r in summary_rows if r["policy"] == "tas" and r["solved"]),
        "runs": summary_rows,
    }
    (ADAPTER_DIR / "summary.json").write_text(
        json.dumps(summary, indent=2) + "\n", encoding="utf-8"
    )
    print(f"ALL_DETERMINISTIC={all_deterministic} TOTAL_RUNS={len(summary_rows)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
