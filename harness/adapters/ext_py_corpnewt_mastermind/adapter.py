#!/usr/bin/env python3
"""open-tas-bench adapter for corpnewt/Mastermind (MIT, pure stdlib Python 3.10+).

Uses unmodified upstream `Mastermind.py`:
  - `Mastermind` class (6 colors, 4 pegs, max 10 guesses = Medium mode)
  - `Mastermind.check_guess(guess, sequence)` exact peg feedback oracle

Compares two 100% deterministic policies across 8 curated secret-code scenarios:
  - baseline:   `baseline_first_consistent` (lexicographically first consistent guess)
  - tas_solver: `tas_knuth_minimax` (Knuth minimax minimizing worst-case bucket size
                with Shannon entropy tie-breaking)

Zero RNG, zero DOM, zero GPU, pure Python stdlib.
"""

from __future__ import annotations

import argparse
import hashlib
import itertools
import json
import math
import os
import socket
import sys
import time
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ADAPTER_DIR = Path(__file__).resolve().parent
UPSTREAM_DIR = Path(os.environ.get("CORPNEWT_MM_UPSTREAM_DIR", ADAPTER_DIR / "upstream"))
REPO_ROOT = ADAPTER_DIR.parents[2] if len(ADAPTER_DIR.parents) >= 3 else ADAPTER_DIR
DEFAULT_RUNS_DIR = REPO_ROOT / "submissions" / "runs"

if str(UPSTREAM_DIR) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_DIR))

from Mastermind import Mastermind as UpstreamMastermind  # noqa: E402

GAME_ID = "ext_py_corpnewt_mastermind"
UPSTREAM_REPO = "corpnewt/Mastermind"
UPSTREAM_URL = "https://github.com/corpnewt/Mastermind"
COMMIT_SHA = "dfcebb239febc948819e5540ca64e1a4fd57eea3"
LICENSE = "MIT"
NUM_PEGS = 4
NUM_COLORS = 6
MAX_GUESSES = 10
METRIC_LABEL = "guesses_to_solve (lower is better; 1..10=solved, 11=failed)"

SCENARIOS: list[dict[str, Any]] = [
    {
        "scenario_id": "mm_4p6c_unique_5264",
        "title": "4-peg / 6-color Unique (5264)",
        "tier": "warmup",
        "secret_code": [5, 2, 6, 4],
    },
    {
        "scenario_id": "mm_4p6c_dups_6426",
        "title": "4-peg / 6-color Mixed Dups (6426)",
        "tier": "standard",
        "secret_code": [6, 4, 2, 6],
    },
    {
        "scenario_id": "mm_4p6c_dups_5535",
        "title": "4-peg / 6-color Triple (5535)",
        "tier": "standard",
        "secret_code": [5, 5, 3, 5],
    },
    {
        "scenario_id": "mm_4p6c_dups_6666",
        "title": "4-peg / 6-color Quad All-Same (6666)",
        "tier": "standard",
        "secret_code": [6, 6, 6, 6],
    },
    {
        "scenario_id": "mm_4p6c_dups_3632",
        "title": "4-peg / 6-color High Spread (3632)",
        "tier": "standard",
        "secret_code": [3, 6, 3, 2],
    },
    {
        "scenario_id": "mm_4p6c_dups_1656",
        "title": "4-peg / 6-color Low-High Split (1656)",
        "tier": "standard",
        "secret_code": [1, 6, 5, 6],
    },
    {
        "scenario_id": "mm_4p6c_hard_4165",
        "title": "4-peg / 6-color Late Unique (4165)",
        "tier": "hard",
        "secret_code": [4, 1, 6, 5],
    },
    {
        "scenario_id": "mm_4p6c_hard_6543",
        "title": "4-peg / 6-color Descending High (6543)",
        "tier": "challenge",
        "secret_code": [6, 5, 4, 3],
    },
]


def sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def make_game() -> UpstreamMastermind:
    mm = UpstreamMastermind()
    mm.num_pegs = NUM_PEGS
    mm.max_guesses = MAX_GUESSES
    mm.show_answer = False
    assert len(mm.colors) == NUM_COLORS, f"Expected {NUM_COLORS} colors, got {len(mm.colors)}"
    return mm


def upstream_feedback(mm: UpstreamMastermind, guess: tuple[int, ...], secret: tuple[int, ...]) -> tuple[int, int]:
    """Call unmodified upstream Mastermind.check_guess(guess, sequence).

    Upstream returns (right_wrong, right_right) index lists.
    We return (black, white) = (len(right_right), len(right_wrong)).
    """
    right_wrong, right_right = mm.check_guess(list(guess), list(secret))
    return len(right_right), len(right_wrong)


def fast_feedback(guess: tuple[int, ...], secret: tuple[int, ...]) -> int:
    """Exact packed (black * 5 + white) feedback matching Mastermind.check_guess."""
    g0, g1, g2, g3 = guess
    s0, s1, s2, s3 = secret
    black = (g0 == s0) + (g1 == s1) + (g2 == s2) + (g3 == s3)
    # Count color frequencies (colors are 1..6)
    gc = [0, 0, 0, 0, 0, 0, 0]
    sc = [0, 0, 0, 0, 0, 0, 0]
    gc[g0] += 1; gc[g1] += 1; gc[g2] += 1; gc[g3] += 1
    sc[s0] += 1; sc[s1] += 1; sc[s2] += 1; sc[s3] += 1
    total_matches = (
        (gc[1] if gc[1] < sc[1] else sc[1])
        + (gc[2] if gc[2] < sc[2] else sc[2])
        + (gc[3] if gc[3] < sc[3] else sc[3])
        + (gc[4] if gc[4] < sc[4] else sc[4])
        + (gc[5] if gc[5] < sc[5] else sc[5])
        + (gc[6] if gc[6] < sc[6] else sc[6])
    )
    return black * 5 + (total_matches - black)


def format_fb(black: int, white: int) -> str:
    return f"{black}B{white}W"


def verify_oracle_equivalence(mm: UpstreamMastermind, all_codes: list[tuple[int, ...]]) -> None:
    """Verify fast_feedback matches unmodified upstream check_guess on deterministic sample."""
    step = 17
    for i in range(0, len(all_codes), step):
        g = all_codes[i]
        for j in range(0, len(all_codes), step):
            s = all_codes[j]
            b, w = upstream_feedback(mm, g, s)
            assert fast_feedback(g, s) == b * 5 + w, f"Mismatch for {g} vs {s}"


def shannon_entropy(counts: Counter[int], total: int) -> float:
    ent = 0.0
    for c in counts.values():
        p = c / total
        ent -= p * math.log2(p)
    return ent


def choose_knuth_minimax_guess(
    turn: int,
    remaining: list[tuple[int, ...]],
    all_codes: list[tuple[int, ...]],
) -> tuple[tuple[int, ...], int, float, int]:
    """Deterministic Knuth minimax minimizing worst-case remaining bucket size.

    Tie-break: (worst_bucket asc, -entropy asc, not_in_remaining asc, guess lex asc).
    Returns (guess, worst_bucket, entropy_bits, candidates_evaluated).
    """
    n_rem = len(remaining)
    if n_rem == 1:
        return remaining[0], 1, 0.0, 1

    # Classic optimal Knuth opener (1,1,2,2) achieves worst-case bucket 256 on 4p/6c.
    if turn == 1:
        opener = (1, 1, 2, 2)
        counts: Counter[int] = Counter(fast_feedback(opener, s) for s in remaining)
        worst = max(counts.values())
        ent = round(shannon_entropy(counts, n_rem), 6)
        return opener, worst, ent, 1

    rem_set = set(remaining)
    best_key: tuple[int, float, int, tuple[int, ...]] | None = None
    best_guess = remaining[0]
    best_worst = n_rem + 1
    best_ent = -1.0

    for g in all_codes:
        counts = Counter()
        worst = 0
        for s in remaining:
            fb = fast_feedback(g, s)
            c = counts[fb] + 1
            counts[fb] = c
            if c > worst:
                worst = c
                if worst > best_worst:
                    break
        if worst > best_worst:
            continue
        ent = shannon_entropy(counts, n_rem)
        not_rem = 0 if g in rem_set else 1
        key = (worst, -round(ent, 9), not_rem, g)
        if best_key is None or key < best_key:
            best_key = key
            best_guess = g
            best_worst = worst
            best_ent = round(ent, 6)

    return best_guess, best_worst, best_ent, len(all_codes)


def run_episode(
    mm: UpstreamMastermind,
    all_codes: list[tuple[int, ...]],
    scenario: dict[str, Any],
    policy: str,
) -> dict[str, Any]:
    """Run one deterministic Mastermind episode via unmodified upstream check_guess."""
    secret = tuple(scenario["secret_code"])
    assert len(secret) == NUM_PEGS and all(1 <= x <= NUM_COLORS for x in secret)

    remaining = list(all_codes)
    actions: list[dict[str, Any]] = []
    trace: list[dict[str, Any]] = []
    total_evals = 0
    solved = False
    termination = "budget_exceeded"

    t0 = time.perf_counter()
    for turn in range(1, MAX_GUESSES + 1):
        rem_before = len(remaining)
        if policy == "baseline":
            guess = remaining[0]
            worst_b: int | None = None
            ent_bits: float | None = None
            evals = 1
        elif policy == "tas_solver":
            guess, worst_b, ent_bits, evals = choose_knuth_minimax_guess(turn, remaining, all_codes)
        else:
            raise ValueError(f"Unknown policy: {policy}")

        total_evals += evals
        black, white = upstream_feedback(mm, guess, secret)
        fb_str = format_fb(black, white)
        actions.append({
            "turn": turn,
            "guess": list(guess),
            "black": black,
            "white": white,
            "feedback": fb_str,
        })

        if black == NUM_PEGS:
            solved = True
            termination = "solved"
            trace.append({
                "turn": turn,
                "guess": list(guess),
                "feedback": fb_str,
                "remaining_before": rem_before,
                "remaining_after": 1,
                "worst_bucket": worst_b,
                "entropy_bits": ent_bits,
            })
            break

        target_packed = black * 5 + white
        remaining = [c for c in remaining if fast_feedback(guess, c) == target_packed]
        trace.append({
            "turn": turn,
            "guess": list(guess),
            "feedback": fb_str,
            "remaining_before": rem_before,
            "remaining_after": len(remaining),
            "worst_bucket": worst_b,
            "entropy_bits": ent_bits,
        })
        if not remaining:
            termination = "inconsistent_space"
            break

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)
    guesses_used = len(actions)
    final_score = guesses_used if solved else (MAX_GUESSES + 1)

    actions_sha = sha256_json(actions)
    state_sha = sha256_json({
        "scenario_id": scenario["scenario_id"],
        "num_pegs": NUM_PEGS,
        "num_colors": NUM_COLORS,
        "max_guesses": MAX_GUESSES,
        "secret_code": list(secret),
        "code_space_size": len(all_codes),
        "policy": policy,
        "solved": solved,
        "termination": termination,
        "guesses_used": guesses_used,
        "trace": trace,
    })
    det_sha = sha256_json({
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "scenario_id": scenario["scenario_id"],
        "policy": policy,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
    })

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
        "final_score": final_score,
        "frames_or_moves": guesses_used,
        "metric_label": METRIC_LABEL,
        "higher_is_better": False,
        "determinism_hash": det_sha,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "agent_id": agent_id,
        "verified_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ"),
        "verified_double_run": False,
        "solved": solved,
        "is_cleared": solved,
        "notes": (
            f"{scenario['title']} ({scenario['tier']}) | "
            f"space={len(all_codes)} | policy={policy} | solved={solved} | "
            f"guesses={guesses_used}/{MAX_GUESSES} | evals={total_evals} | "
            f"term={termination} | verified against unmodified upstream Mastermind.py "
            f"on {socket.gethostname()}."
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "license": LICENSE,
            "scenario_id": scenario["scenario_id"],
            "scenario_title": scenario["title"],
            "difficulty_tier": scenario["tier"],
            "num_pegs": NUM_PEGS,
            "num_colors": NUM_COLORS,
            "max_guesses": MAX_GUESSES,
            "code_space_size": len(all_codes),
            "secret_code": list(secret),
            "policy": policy,
            "solved": solved,
            "is_cleared": solved,
            "guesses_used": guesses_used,
            "candidates_evaluated": total_evals,
            "termination": termination,
            "elapsed_ms": elapsed_ms,
            "host": socket.gethostname(),
            "python_version": sys.version.split()[0],
            "trace": trace,
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Run ext_py_corpnewt_mastermind adapter.")
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_RUNS_DIR)
    parser.add_argument("--summary", type=Path, default=ADAPTER_DIR / "summary.json")
    args = parser.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    args.summary.parent.mkdir(parents=True, exist_ok=True)

    mm = make_game()
    all_codes = list(itertools.product(range(1, NUM_COLORS + 1), repeat=NUM_PEGS))
    verify_oracle_equivalence(mm, all_codes)

    summary_rows: list[dict[str, Any]] = []
    all_deterministic = True

    for scenario in SCENARIOS:
        for policy in ("baseline", "tas_solver"):
            run1 = run_episode(mm, all_codes, scenario, policy)
            run2 = run_episode(mm, all_codes, scenario, policy)

            det_match = (
                run1["determinism_hash"] == run2["determinism_hash"]
                and run1["actions_sha256"] == run2["actions_sha256"]
                and run1["state_sha256"] == run2["state_sha256"]
                and run1["actions"] == run2["actions"]
            )
            if not det_match:
                all_deterministic = False
                raise RuntimeError(f"Determinism mismatch on {scenario['scenario_id']} ({policy})!")

            run1["verified_double_run"] = True
            assert run1["extra"]["solved"] == run1["solved"]
            assert run1["metric_label"]
            for hkey in ("determinism_hash", "actions_sha256", "state_sha256"):
                assert run1[hkey].startswith("sha256:")

            out_name = f"{GAME_ID}_{scenario['scenario_id']}_{policy}.json"
            out_path = args.out_dir / out_name
            out_path.write_text(json.dumps(run1, indent=2) + "\n", encoding="utf-8")

            summary_rows.append({
                "filename": out_name,
                "scenario_id": scenario["scenario_id"],
                "title": scenario["title"],
                "tier": scenario["tier"],
                "secret_code": scenario["secret_code"],
                "policy": policy,
                "agent_id": run1["agent_id"],
                "solved": run1["solved"],
                "termination": run1["extra"]["termination"],
                "guesses_used": run1["extra"]["guesses_used"],
                "final_score": run1["final_score"],
                "candidates_evaluated": run1["extra"]["candidates_evaluated"],
                "elapsed_ms": run1["extra"]["elapsed_ms"],
                "determinism_hash": run1["determinism_hash"],
                "actions_sha256": run1["actions_sha256"],
                "state_sha256": run1["state_sha256"],
                "verified_double_run": run1["verified_double_run"],
            })
            print(
                f"[OK] {out_name} | solved={run1['solved']} | "
                f"guesses={run1['extra']['guesses_used']} | "
                f"evals={run1['extra']['candidates_evaluated']} | "
                f"ms={run1['extra']['elapsed_ms']:.2f} | "
                f"det={run1['determinism_hash'][:18]}..."
            )

    base_rows = [r for r in summary_rows if r["policy"] == "baseline"]
    tas_rows = [r for r in summary_rows if r["policy"] == "tas_solver"]
    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE,
        "metric_label": METRIC_LABEL,
        "higher_is_better": False,
        "num_pegs": NUM_PEGS,
        "num_colors": NUM_COLORS,
        "max_guesses": MAX_GUESSES,
        "code_space_size": len(all_codes),
        "total_runs": len(summary_rows),
        "all_deterministic": all_deterministic,
        "host": socket.gethostname(),
        "python_version": sys.version.split()[0],
        "baseline_solved": sum(1 for r in base_rows if r["solved"]),
        "tas_solved": sum(1 for r in tas_rows if r["solved"]),
        "baseline_mean_guesses": round(sum(r["guesses_used"] for r in base_rows) / len(base_rows), 3),
        "tas_mean_guesses": round(sum(r["guesses_used"] for r in tas_rows) / len(tas_rows), 3),
        "runs": summary_rows,
    }
    args.summary.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(
        f"ALL_DETERMINISTIC={all_deterministic} TOTAL_RUNS={len(summary_rows)} "
        f"BASELINE_SOLVED={summary['baseline_solved']}/8 (mean={summary['baseline_mean_guesses']}) "
        f"TAS_SOLVED={summary['tas_solved']}/8 (mean={summary['tas_mean_guesses']})"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
