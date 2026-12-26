#!/usr/bin/env python3
"""Double-run deterministic verification harness for ext_cpp_skyb0rg_wordle."""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

GAME_ID = "ext_cpp_skyb0rg_wordle"
UPSTREAM_REPO = "https://github.com/Skyb0rg007/wordle"
COMMIT_SHA_FULL = "3510d42a85bcd8b697b4a332e25c438f8cc68b12"
COMMIT_SHA_SHORT = "3510d42a85bc"

TARGETS: list[tuple[str, str]] = [
    ("crane", "common consonants + vowels (standard)"),
    ("slate", "high-frequency opener letters (standard)"),
    ("vivid", "double V and double I (duplicate trap)"),
    ("eerie", "triple E (strict multiplicity stress test)"),
    ("jazzy", "rare J, double Z, Y (low-frequency hard)"),
    ("crypt", "no AEIOU vowels, Y-only (vowel-free)"),
    ("queer", "Q + double E + R (rare prefix + duplicate)"),
    ("match", "_ATCH rhyming family (enumeration trap)"),
]

POLICIES: list[tuple[str, str, str]] = [
    ("baseline", "baseline", "baseline_first_consistent_cpp20"),
    ("tas_opt", "tas_opt", "tas_shannon_entropy_cpp20"),
]


def sha256_prefixed(payload: Any) -> str:
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(canonical).hexdigest()


def run_once(binary: Path, words_path: Path, target: str, policy: str) -> tuple[dict[str, Any], float]:
    t0 = time.perf_counter()
    proc = subprocess.run(
        [str(binary), str(words_path), target.upper(), policy],
        check=True,
        capture_output=True,
        text=True,
    )
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return json.loads(proc.stdout), elapsed_ms


def build_hashes(result: dict[str, Any], level_id: str, policy: str) -> dict[str, str]:
    actions = [st["guess"] for st in result["steps"]]
    state_trace = [
        {
            "turn": st["turn"],
            "guess": st["guess"],
            "response": st["response"],
            "cand_after": st["cand_after"],
            "state_hex": st["state_hex"],
        }
        for st in result["steps"]
    ]
    actions_sha = sha256_prefixed(actions)
    state_sha = sha256_prefixed(state_trace)
    det_payload = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA_FULL,
        "level_id": level_id,
        "policy": policy,
        "dict_size": result["dict_size"],
        "max_guesses": result["max_guesses"],
        "actions": actions,
        "responses": [st["response"] for st in result["steps"]],
        "solved": result["solved"],
        "guesses_used": result["guesses_used"],
        "final_state_hex": result["final_state_hex"],
    }
    det_sha = sha256_prefixed(det_payload)
    return {
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "determinism_hash": det_sha,
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--binary", required=True, type=Path)
    ap.add_argument("--words", required=True, type=Path)
    ap.add_argument("--out-runs", required=True, type=Path)
    ap.add_argument("--out-summary", required=True, type=Path)
    args = ap.parse_args()

    args.out_runs.mkdir(parents=True, exist_ok=True)
    args.out_summary.parent.mkdir(parents=True, exist_ok=True)

    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows: list[dict[str, Any]] = []
    all_matched = True

    for target, difficulty_note in TARGETS:
        level_id = f"word_{target}"
        for policy_key, file_suffix, agent_id in POLICIES:
            r1, ms1 = run_once(args.binary, args.words, target, policy_key)
            r2, ms2 = run_once(args.binary, args.words, target, policy_key)

            h1 = build_hashes(r1, level_id, policy_key)
            h2 = build_hashes(r2, level_id, policy_key)

            match_det = h1["determinism_hash"] == h2["determinism_hash"]
            match_act = h1["actions_sha256"] == h2["actions_sha256"]
            match_state = h1["state_sha256"] == h2["state_sha256"]
            double_ok = match_det and match_act and match_state
            if not double_ok:
                all_matched = False
                raise RuntimeError(
                    f"Double-run hash mismatch for {level_id}/{policy_key}: {h1} vs {h2}"
                )

            solved = bool(r1["solved"])
            guesses_used = int(r1["guesses_used"])
            # Penalty score 7 on miss (>6 max guesses) so lower_is_better remains honest & monotonic.
            final_score = guesses_used if solved else 7
            actions = [st["guess"] for st in r1["steps"]]
            run_filename = f"{GAME_ID}_{level_id}_{file_suffix}.json"
            run_path = args.out_runs / run_filename

            replay_doc = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA_FULL,
                "level_id": level_id,
                "rng_seed": 0,
                "tick_rate_hz": 1,
                "actions": actions,
                "final_score": final_score,
                "frames_or_moves": guesses_used,
                "metric_label": "guesses_to_solve",
                "higher_is_better": False,
                "solved": solved,
                "determinism_hash": h1["determinism_hash"],
                "actions_sha256": h1["actions_sha256"],
                "state_sha256": h1["state_sha256"],
                "agent_id": agent_id,
                "verified_at": verified_at,
                "verified_double_run": True,
                "notes": (
                    f"Skyb0rg007/wordle ({COMMIT_SHA_SHORT}, MIT); "
                    f"target={target.upper()} ({difficulty_note}), policy={policy_key}, "
                    f"solved={solved}, guesses={guesses_used}/{r1['max_guesses']}."
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_commit": COMMIT_SHA_FULL,
                    "target_word": target.upper(),
                    "difficulty_category": difficulty_note,
                    "dict_size": r1["dict_size"],
                    "max_guesses": r1["max_guesses"],
                    "policy": policy_key,
                    "solved": solved,
                    "guesses_used": guesses_used,
                    "miss_penalty_applied": not solved,
                    "final_candidates_remaining": r1["final_candidates_remaining"],
                    "responses": [st["response"] for st in r1["steps"]],
                    "candidates_trace": [
                        {"turn": st["turn"], "before": st["cand_before"], "after": st["cand_after"]}
                        for st in r1["steps"]
                    ],
                    "entropy_bits_trace": [st["entropy_bits"] for st in r1["steps"]],
                    "final_state_hex": r1["final_state_hex"],
                    "solve_ms_run1": round(ms1, 3),
                    "solve_ms_run2": round(ms2, 3),
                    "double_run_hash_match": double_ok,
                    "double_run_actions_match": match_act,
                    "double_run_state_match": match_state,
                    "action_encoding": "5-letter uppercase Wordle guesses",
                },
            }
            run_path.write_text(json.dumps(replay_doc, indent=2) + "\n", encoding="utf-8")

            rows.append(
                {
                    "run_file": run_filename,
                    "level_id": level_id,
                    "target": target.upper(),
                    "difficulty": difficulty_note,
                    "policy": policy_key,
                    "agent_id": agent_id,
                    "solved": solved,
                    "guesses_used": guesses_used,
                    "final_score": final_score,
                    "actions": actions,
                    "responses": [st["response"] for st in r1["steps"]],
                    "determinism_hash": h1["determinism_hash"],
                    "actions_sha256": h1["actions_sha256"],
                    "state_sha256": h1["state_sha256"],
                    "double_run_match": double_ok,
                    "solve_ms_run1": round(ms1, 3),
                    "solve_ms_run2": round(ms2, 3),
                }
            )

    baseline_rows = [r for r in rows if r["policy"] == "baseline"]
    tas_rows = [r for r in rows if r["policy"] == "tas_opt"]
    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_commit": COMMIT_SHA_FULL,
        "upstream_license": "MIT",
        "verified_at": verified_at,
        "total_runs": len(rows),
        "all_double_run_match": all_matched,
        "baseline_solved": sum(1 for r in baseline_rows if r["solved"]),
        "baseline_total": len(baseline_rows),
        "baseline_avg_score": round(sum(r["final_score"] for r in baseline_rows) / len(baseline_rows), 3),
        "tas_solved": sum(1 for r in tas_rows if r["solved"]),
        "tas_total": len(tas_rows),
        "tas_avg_score": round(sum(r["final_score"] for r in tas_rows) / len(tas_rows), 3),
        "runs": rows,
    }
    args.out_summary.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
