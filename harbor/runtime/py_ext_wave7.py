#!/usr/bin/env python3
"""Shared in-process Python replay bridge for Wave 7 external Python adapters.

Covers newly added zero-temp-dir in-repo pure-Python adapters:
  - `ext_py_corpnewt_mastermind` (unmodified upstream Mastermind.check_guess)
  - `ext_py_mastermind`          (unmodified upstream MastermindGameUtils + _auto_feedback)

Zero system temp-dir dependencies; zero duplicated game kernels.
"""
from __future__ import annotations

import importlib.util
import itertools
import sys
from collections import Counter
from pathlib import Path
from typing import Any


_MOD_CACHE: dict[str, Any] = {}


def _load_adapter_module(cache_key: str, file_path: Path) -> Any:
    if cache_key in _MOD_CACHE:
        return _MOD_CACHE[cache_key]
    if not file_path.is_file():
        raise ValueError(f"Missing Wave 7 Python adapter file: {file_path}")
    spec = importlib.util.spec_from_file_location(cache_key, str(file_path))
    if spec is None or spec.loader is None:
        raise ValueError(f"Unable to load Python module spec from {file_path}")
    mod = importlib.util.module_from_spec(spec)
    sys.modules[cache_key] = mod
    spec.loader.exec_module(mod)
    _MOD_CACHE[cache_key] = mod
    return mod


def _is_int(v: Any) -> bool:
    return isinstance(v, int) and not isinstance(v, bool)


def _replay_corpnewt_mastermind(
    task: dict[str, Any], actions: list[Any], repo_root: Path
) -> dict[str, Any]:
    mod = _load_adapter_module(
        "_tasbench_w7_ext_py_corpnewt_mastermind",
        repo_root / "harness" / "adapters" / "ext_py_corpnewt_mastermind" / "adapter.py",
    )
    rp = task.get("replay_params") or {}
    scenario_id = str(rp.get("scenario_id") or "")
    policy = str(rp.get("policy") or "tas_solver")
    if not scenario_id:
        lvl = str(task["level_id"])
        for suf in ("_tas_solver", "_baseline"):
            if lvl.endswith(suf):
                scenario_id = lvl[: -len(suf)]
                policy = suf.lstrip("_")
                break

    sc_by_id = {s["scenario_id"]: s for s in mod.SCENARIOS}
    if scenario_id not in sc_by_id:
        raise ValueError(f"Unknown ext_py_corpnewt_mastermind scenario_id: {scenario_id!r}")
    scenario = sc_by_id[scenario_id]
    secret = tuple(scenario["secret_code"])

    if not isinstance(actions, list) or len(actions) == 0:
        raise ValueError("ext_py_corpnewt_mastermind requires a non-empty action list")
    if len(actions) > mod.MAX_GUESSES:
        raise ValueError(f"Too many guesses: {len(actions)} > {mod.MAX_GUESSES}")

    mm = mod.make_game()
    all_codes = list(itertools.product(range(1, mod.NUM_COLORS + 1), repeat=mod.NUM_PEGS))
    remaining = list(all_codes)

    canonical_actions: list[dict[str, Any]] = []
    trace: list[dict[str, Any]] = []
    solved = False
    termination = "budget_exceeded"

    for turn, raw in enumerate(actions, 1):
        if isinstance(raw, dict):
            guess_raw = raw.get("guess")
        elif isinstance(raw, list):
            guess_raw = raw
        else:
            raise ValueError(f"Invalid action at index {turn - 1}: {raw!r}")

        if not isinstance(guess_raw, list) or len(guess_raw) != mod.NUM_PEGS:
            raise ValueError(f"Invalid guess at turn {turn}: {guess_raw!r}")
        if not all(_is_int(x) and 1 <= x <= mod.NUM_COLORS for x in guess_raw):
            raise ValueError(f"Out-of-range guess peg at turn {turn}: {guess_raw!r}")

        guess = tuple(int(x) for x in guess_raw)
        rem_before = len(remaining)
        if rem_before == 0:
            raise ValueError(f"No consistent codes left before turn {turn}")

        if rem_before == 1:
            worst_b = 1
            ent_bits = 0.0
        else:
            counts = Counter(mod.fast_feedback(guess, s) for s in remaining)
            worst_b = max(counts.values())
            ent_bits = round(mod.shannon_entropy(counts, rem_before), 6)

        black, white = mod.upstream_feedback(mm, guess, secret)
        fb_str = mod.format_fb(black, white)

        if isinstance(raw, dict):
            if "turn" in raw and raw["turn"] != turn:
                raise ValueError(f"Turn mismatch at step {turn}: got {raw['turn']!r}")
            if "black" in raw and raw["black"] != black:
                raise ValueError(f"Black peg mismatch at turn {turn}: got {raw['black']!r}, expected {black}")
            if "white" in raw and raw["white"] != white:
                raise ValueError(f"White peg mismatch at turn {turn}: got {raw['white']!r}, expected {white}")
            if "feedback" in raw and raw["feedback"] != fb_str:
                raise ValueError(f"Feedback mismatch at turn {turn}: got {raw['feedback']!r}, expected {fb_str!r}")

        canonical_actions.append(
            {
                "turn": turn,
                "guess": list(guess),
                "black": black,
                "white": white,
                "feedback": fb_str,
            }
        )

        if black == mod.NUM_PEGS:
            solved = True
            termination = "solved"
            trace.append(
                {
                    "turn": turn,
                    "guess": list(guess),
                    "feedback": fb_str,
                    "remaining_before": rem_before,
                    "remaining_after": 1,
                    "worst_bucket": worst_b,
                    "entropy_bits": ent_bits,
                }
            )
            break

        target_packed = black * 5 + white
        remaining = [c for c in remaining if mod.fast_feedback(guess, c) == target_packed]
        trace.append(
            {
                "turn": turn,
                "guess": list(guess),
                "feedback": fb_str,
                "remaining_before": rem_before,
                "remaining_after": len(remaining),
                "worst_bucket": worst_b,
                "entropy_bits": ent_bits,
            }
        )
        if not remaining:
            termination = "inconsistent_space"
            break

    guesses_used = len(canonical_actions)
    final_score = guesses_used if solved else (mod.MAX_GUESSES + 1)

    actions_sha = mod.sha256_json(canonical_actions)
    state_sha = mod.sha256_json(
        {
            "scenario_id": scenario["scenario_id"],
            "num_pegs": mod.NUM_PEGS,
            "num_colors": mod.NUM_COLORS,
            "max_guesses": mod.MAX_GUESSES,
            "secret_code": list(secret),
            "code_space_size": len(all_codes),
            "policy": policy,
            "solved": solved,
            "termination": termination,
            "guesses_used": guesses_used,
            "trace": trace,
        }
    )
    det_sha = mod.sha256_json(
        {
            "game_id": mod.GAME_ID,
            "commit_sha": mod.COMMIT_SHA,
            "scenario_id": scenario["scenario_id"],
            "policy": policy,
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
        }
    )

    return {
        "final_score": float(final_score),
        "frames_or_moves": int(guesses_used),
        "determinism_hash": det_sha,
        "done": True,
        "solved": bool(solved),
        "info": {
            "termination": termination,
            "guesses_used": guesses_used,
            "solved": solved,
        },
    }


def _replay_mastermind(
    task: dict[str, Any], actions: list[Any], repo_root: Path
) -> dict[str, Any]:
    mod = _load_adapter_module(
        "_tasbench_w7_ext_py_mastermind",
        repo_root / "harness" / "adapters" / "ext_py_mastermind" / "adapter.py",
    )
    rp = task.get("replay_params") or {}
    scenario_id = str(rp.get("scenario_id") or "")
    policy = str(rp.get("policy") or "tas")
    if not scenario_id:
        lvl = str(task["level_id"])
        for suf in ("_tas", "_baseline"):
            if lvl.endswith(suf):
                scenario_id = lvl[: -len(suf)]
                policy = suf.lstrip("_")
                break

    sc_by_id = {s["scenario_id"]: s for s in mod.SCENARIOS}
    if scenario_id not in sc_by_id:
        raise ValueError(f"Unknown ext_py_mastermind scenario_id: {scenario_id!r}")
    scenario = sc_by_id[scenario_id]

    n_pos = int(scenario["n_positions"])
    n_col = int(scenario["n_colors"])
    dups = bool(scenario["duplicates_allowed"])
    secret = tuple(scenario["secret_code"])

    if not isinstance(actions, list) or len(actions) == 0:
        raise ValueError("ext_py_mastermind requires a non-empty action list")
    if len(actions) > mod.MAX_GUESSES:
        raise ValueError(f"Too many guesses: {len(actions)} > {mod.MAX_GUESSES}")

    utils = mod.upstream.MastermindGameUtils(
        n_colors=n_col, n_positions=n_pos, duplicates_allowed=dups
    )
    all_codes = mod.generate_code_space(n_pos, n_col, dups)
    remaining = list(all_codes)

    canonical_actions: list[dict[str, Any]] = []
    trace: list[dict[str, Any]] = []
    solved = False
    termination = "budget_exceeded"

    for turn, raw in enumerate(actions, 1):
        if isinstance(raw, dict):
            guess_raw = raw.get("guess")
        elif isinstance(raw, list):
            guess_raw = raw
        else:
            raise ValueError(f"Invalid action at index {turn - 1}: {raw!r}")

        if not isinstance(guess_raw, list) or len(guess_raw) != n_pos:
            raise ValueError(f"Invalid guess at turn {turn}: {guess_raw!r}")
        if not all(_is_int(x) for x in guess_raw):
            raise ValueError(f"Non-integer guess element at turn {turn}: {guess_raw!r}")

        guess = tuple(int(x) for x in guess_raw)
        utils.validate_code(guess)

        rem_before = len(remaining)
        if rem_before == 0:
            raise ValueError(f"No consistent codes left before turn {turn}")
        worst_b = 1 if rem_before == 1 else mod.worst_bucket_size(guess, remaining, rem_before)

        feedback = mod.upstream._auto_feedback(secret, guess)
        utils.validate_feedback(feedback)

        if isinstance(raw, dict):
            if "turn" in raw and raw["turn"] != turn:
                raise ValueError(f"Turn mismatch at step {turn}: got {raw['turn']!r}")
            if "feedback" in raw and raw["feedback"] != feedback:
                raise ValueError(
                    f"Feedback mismatch at turn {turn}: got {raw['feedback']!r}, expected {feedback!r}"
                )

        canonical_actions.append({"turn": turn, "guess": list(guess), "feedback": feedback})

        if mod.upstream._is_guess_correct(feedback):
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

        remaining = [c for c in remaining if mod.upstream._auto_feedback(c, guess) == feedback]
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

    guesses_used = len(canonical_actions)
    actions_sha = mod.sha256_json(canonical_actions)
    state_sha = mod.sha256_json(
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
    det_sha = mod.sha256_json(
        {
            "game_id": mod.GAME_ID,
            "commit_sha": mod.COMMIT_SHA,
            "scenario_id": scenario["scenario_id"],
            "policy": policy,
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
        }
    )

    return {
        "final_score": float(guesses_used),
        "frames_or_moves": int(guesses_used),
        "determinism_hash": det_sha,
        "done": True,
        "solved": bool(solved),
        "info": {
            "termination": termination,
            "guesses_used": guesses_used,
            "solved": solved,
        },
    }


def replay_python_ext_wave7(
    task: dict[str, Any], actions: list[Any], repo_root: Path
) -> dict[str, Any]:
    adapter = str(task.get("py_adapter") or "")
    if adapter == "ext_py_corpnewt_mastermind":
        return _replay_corpnewt_mastermind(task, actions, repo_root)
    if adapter == "ext_py_mastermind":
        return _replay_mastermind(task, actions, repo_root)
    raise ValueError(f"Unsupported Wave 7 Python adapter: {adapter!r}")
