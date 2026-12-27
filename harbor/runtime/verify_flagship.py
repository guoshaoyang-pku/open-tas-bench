#!/usr/bin/env python3
"""Harbor v1.0 shared verifier entrypoint for standalone Flagship Showcase tasks (`tasbench-flag-*`).

Additive companion to `harbor/runtime/verify.py` (exact same CLI, env var,
`report.json`, and `reward.txt` contract; ZERO system temp-dir or network
dependencies). Supports:
  - `js_flagship`   : double-run deterministic replay in two fresh Node.js
                      subprocesses via `harbor/runtime/flagship_replay.mjs`
                      using in-repo or shared vendored permissive engines in
                      `harbor/runtime/vendor/flagship/`.
  - `c_precompiled` : double-run deterministic replay via in-repo native C
                      headless binaries (`ext_ncurses_minesweeper*`).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import subprocess
import sys
from pathlib import Path
from typing import Any

_RUNTIME_DIR = Path(__file__).resolve().parent


class SolutionError(ValueError):
    """Raised when a candidate solution file or action tape is malformed or illegal."""


def load_solution(
    path: Path,
    expected_game_id: str | None = None,
    expected_level_id: str | None = None,
    expected_rng_seed: int | None = None,
) -> dict[str, Any]:
    if not path.exists():
        raise SolutionError(f"Solution file not found: {path}")
    try:
        raw = path.read_text(encoding="utf-8")
        data = json.loads(raw)
    except OSError as exc:
        raise SolutionError(f"Unable to read solution file: {exc}") from exc
    except json.JSONDecodeError as exc:
        raise SolutionError(f"Invalid JSON in solution file: {exc}") from exc

    if not isinstance(data, dict):
        raise SolutionError("Solution payload must be a JSON object")
    if "actions" not in data or not isinstance(data["actions"], list):
        raise SolutionError("Solution payload must contain an 'actions' JSON array")
    if expected_game_id is not None and "game_id" in data:
        if data["game_id"] != expected_game_id:
            raise SolutionError(
                f"game_id mismatch: solution has {data['game_id']!r}, expected {expected_game_id!r}"
            )
    if expected_level_id is not None and "level_id" in data:
        if data["level_id"] != expected_level_id:
            raise SolutionError(
                f"level_id mismatch: solution has {data['level_id']!r}, expected {expected_level_id!r}"
            )
    if expected_rng_seed is not None and "rng_seed" in data:
        if isinstance(data["rng_seed"], bool) or data["rng_seed"] != expected_rng_seed:
            raise SolutionError(
                f"rng_seed mismatch: solution has {data['rng_seed']!r}, expected {expected_rng_seed!r}"
            )
    return data


def _replay_js_flagship_once(
    task: dict[str, Any], actions: list[Any], repo_root: Path
) -> dict[str, Any]:
    driver = _RUNTIME_DIR / "flagship_replay.mjs"
    if not driver.exists():
        raise SolutionError(f"Missing flagship JS replay driver: {driver}")

    req = {
        "game_id": task["game_id"],
        "level_id": task["level_id"],
        "rng_seed": int(task["rng_seed"]),
        "actions": actions,
        "repo_root": str(repo_root.resolve()),
        "vendor_root": str((_RUNTIME_DIR / "vendor" / "flagship").resolve()),
        "engine_params": task.get("engine_params") or {},
    }

    node_cmd = ["node"]
    if task["game_id"] == "ext_retro_3d":
        node_cmd.extend(["--experimental-vm-modules", "--no-warnings"])
    node_cmd.append(str(driver))

    try:
        proc = subprocess.run(
            node_cmd,
            input=json.dumps(req, ensure_ascii=False),
            capture_output=True,
            text=True,
            timeout=120,
            check=False,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        raise SolutionError(f"Node.js flagship replay failed: {exc}") from exc

    stdout = proc.stdout.strip()
    try:
        payload = json.loads(stdout.splitlines()[-1]) if stdout else {}
    except json.JSONDecodeError as exc:
        raise SolutionError(
            f"Flagship JS replay non-JSON output (rc={proc.returncode}): "
            f"{stdout[:200]} | stderr={proc.stderr[:200]}"
        ) from exc

    if proc.returncode != 0 or not payload.get("ok"):
        raise SolutionError(
            payload.get("error")
            or proc.stderr.strip()
            or f"Flagship JS replay failed (rc={proc.returncode})"
        )

    return {
        "final_score": float(payload["final_score"]),
        "frames_or_moves": int(payload["frames_or_moves"]),
        "determinism_hash": str(payload["determinism_hash"]),
        "done": True,
        "solved": bool(payload.get("solved", False)),
        "info": payload.get("info", {}),
    }


def _replay_ncurses_minesweeper_once(
    task: dict[str, Any], actions: list[Any], repo_root: Path
) -> dict[str, Any]:
    if not actions:
        raise SolutionError("ncurses-minesweeper requires a non-empty list of action characters")
    valid_chars = {"U", "D", "L", "R", "F", "O"}
    for i, act in enumerate(actions):
        if not isinstance(act, str) or len(act) != 1 or act not in valid_chars:
            raise SolutionError(f"Illegal ncurses-minesweeper action at index {i}: {act!r}")

    params = task.get("engine_params") or {}
    bin_rel = params.get(
        "binary_rel",
        "harness/adapters/ext_ncurses_minesweeper/bin/minesweeper_headless",
    )
    bin_path = (repo_root / bin_rel).resolve()
    if not bin_path.is_file():
        raise SolutionError(f"Missing ncurses-minesweeper binary: {bin_path}")

    cmd = [
        str(bin_path),
        "--seed",
        str(int(task["rng_seed"])),
        "--mode",
        "replay",
        "--width",
        str(int(params["width"])),
        "--height",
        str(int(params["height"])),
        "--mines",
        str(int(params["mines"])),
    ]
    proc = subprocess.run(
        cmd,
        input="".join(actions),
        text=True,
        capture_output=True,
        timeout=60,
        check=False,
    )
    if proc.returncode != 0:
        raise SolutionError(
            f"minesweeper_headless exited with rc={proc.returncode}: {proc.stderr.strip()[:200]}"
        )
    try:
        res = json.loads(proc.stdout)
    except json.JSONDecodeError as exc:
        raise SolutionError(f"minesweeper_headless invalid JSON: {exc}") from exc

    payload = {
        "seed": res["seed"],
        "width": res["width"],
        "height": res["height"],
        "mines": res["mines"],
        "status": res["status"],
        "won": res["won"],
        "safe_cells_opened": res["safe_cells_opened"],
        "flags_placed": res["flags_placed"],
        "mines_left": res["mines_left"],
        "moves": res["moves"],
        "board_state": res["board_state"],
        "actions": res["actions"],
    }
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    det_hash = "sha256:" + hashlib.sha256(raw).hexdigest()

    return {
        "final_score": float(res["score"]),
        "frames_or_moves": int(res["moves"]),
        "determinism_hash": det_hash,
        "done": True,
        "solved": bool(res.get("won", False)),
        "info": {
            "status": res.get("status"),
            "safe_cells_opened": res.get("safe_cells_opened"),
            "flags_placed": res.get("flags_placed"),
            "mines_left": res.get("mines_left"),
        },
    }


def _replay_once(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    adapter_type = task.get("adapter_type")
    game_id = task.get("game_id")
    if adapter_type == "js_flagship":
        return _replay_js_flagship_once(task, actions, repo_root)
    if adapter_type == "c_precompiled" and game_id in (
        "ext_ncurses_minesweeper",
        "ext_ncurses_minesweeper_hard",
    ):
        return _replay_ncurses_minesweeper_once(task, actions, repo_root)
    raise SolutionError(
        f"Unsupported flagship adapter_type={adapter_type!r} / game_id={game_id!r}"
    )


def compute_reward(task: dict[str, Any], result: dict[str, Any]) -> tuple[float, float]:
    require_solved = bool(task.get("require_solved", False))
    solved = result.get("solved") is True
    if require_solved and not solved:
        return 0.0, 0.0

    score = float(result["final_score"])
    if not math.isfinite(score):
        return 0.0, 0.0

    baseline = float(task["baseline_score"])
    reference = float(task["reference_score"])
    higher_is_better = bool(task.get("higher_is_better", True))

    if abs(reference - baseline) < 1e-12:
        passed = (score >= reference - 1e-9) if higher_is_better else (score <= reference + 1e-9)
        return (1.0, 1.0) if passed else (0.0, 0.0)

    raw_progress = (
        (score - baseline) / (reference - baseline)
        if higher_is_better
        else (baseline - score) / (baseline - reference)
    )
    reward = max(0.0, min(1.0, raw_progress))
    return round(reward, 6), round(raw_progress, 6)


def evaluate_solution(task: dict[str, Any], solution_path: Path, repo_root: Path) -> dict[str, Any]:
    sol = load_solution(
        solution_path,
        expected_game_id=task.get("game_id"),
        expected_level_id=task.get("level_id"),
        expected_rng_seed=int(task["rng_seed"]) if "rng_seed" in task else None,
    )
    actions = sol["actions"]

    # Double-run replay in two fresh subprocesses guarantees zero cross-run state leakage.
    r1 = _replay_once(task, actions, repo_root)
    r2 = _replay_once(task, actions, repo_root)

    deterministic = (
        r1["determinism_hash"] == r2["determinism_hash"]
        and r1["final_score"] == r2["final_score"]
        and r1["frames_or_moves"] == r2["frames_or_moves"]
        and r1["solved"] == r2["solved"]
    )
    if not deterministic:
        return {
            "task_id": task["task_id"],
            "game_id": task["game_id"],
            "level_id": task["level_id"],
            "rng_seed": task["rng_seed"],
            "deterministic": False,
            "reward": 0.0,
            "raw_progress": 0.0,
            "final_score": r1["final_score"],
            "frames_or_moves": r1["frames_or_moves"],
            "determinism_hash": r1["determinism_hash"],
            "run2_hash": r2["determinism_hash"],
            "solved": r1["solved"],
            "error": (
                f"Double-run determinism failure: run1={r1['determinism_hash']} "
                f"vs run2={r2['determinism_hash']}"
            ),
        }

    reward, raw_progress = compute_reward(task, r1)
    return {
        "task_id": task["task_id"],
        "game_id": task["game_id"],
        "level_id": task["level_id"],
        "rng_seed": task["rng_seed"],
        "deterministic": True,
        "reward": reward,
        "raw_progress": raw_progress,
        "final_score": r1["final_score"],
        "frames_or_moves": r1["frames_or_moves"],
        "baseline_score": task["baseline_score"],
        "reference_score": task["reference_score"],
        "higher_is_better": task["higher_is_better"],
        "determinism_hash": r1["determinism_hash"],
        "solved": r1["solved"],
        "actions_count": len(actions),
        "info": r1.get("info", {}),
    }


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="TASBench Harbor v1.0 Flagship verifier.")
    parser.add_argument(
        "--task",
        default=os.environ.get("HARBOR_TASK_JSON", "/tests/task.json"),
        help="Path to verifier task.json (default: /tests/task.json).",
    )
    parser.add_argument(
        "--solution",
        default=os.environ.get("TAS_SOLUTION", "/app/solution.json"),
        help="Path to candidate solution.json (default: /app/solution.json).",
    )
    parser.add_argument(
        "--log-dir",
        default=os.environ.get("VERIFIER_LOG_DIR", "/logs/verifier"),
        help="Output directory for report.json and reward.txt (default: /logs/verifier).",
    )
    parser.add_argument(
        "--repo-root",
        default=os.environ.get("TASBENCH_ROOT") or os.environ.get("OPENTASBENCH_ROOT") or "/opt/tasbench",
        help="Root directory of TASBench harness/data/scripts (default: /opt/tasbench).",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    log_dir = Path(args.log_dir)
    log_dir.mkdir(parents=True, exist_ok=True)
    task_path = Path(args.task)
    solution_path = Path(args.solution)
    repo_root = Path(args.repo_root)

    try:
        task = json.loads(task_path.read_text(encoding="utf-8"))
        report = evaluate_solution(task, solution_path, repo_root)
        reward = float(report.get("reward", 0.0))
    except (OSError, json.JSONDecodeError, SolutionError, KeyError, ValueError) as exc:
        report = {
            "deterministic": False,
            "reward": 0.0,
            "error": str(exc),
        }
        reward = 0.0
    except Exception as exc:
        report = {
            "deterministic": False,
            "reward": 0.0,
            "error": f"verifier error: {type(exc).__name__}: {exc}",
        }
        reward = 0.0

    (log_dir / "report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (log_dir / "reward.txt").write_text(f"{reward:.6f}\n", encoding="utf-8")
    print(
        json.dumps(
            {
                "task_id": report.get("task_id"),
                "deterministic": report.get("deterministic"),
                "reward": reward,
                "final_score": report.get("final_score"),
                "frames_or_moves": report.get("frames_or_moves"),
                "determinism_hash": report.get("determinism_hash"),
                "error": report.get("error"),
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
