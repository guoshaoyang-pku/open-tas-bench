#!/usr/bin/env python3
"""Harbor v1.0 shared verifier entrypoint for Wave 7 tasks (`tasbench-w7-*`).

Additive companion to `harbor/runtime/verify.py` (exact same CLI, env var,
`report.json`, and `reward.txt` contract; ZERO temp-directory dependencies).
"""
from __future__ import annotations

import argparse
import json
import math
import os
import subprocess
import sys
from pathlib import Path
from typing import Any

_RUNTIME_DIR = Path(__file__).resolve().parent
if str(_RUNTIME_DIR) not in sys.path:
    sys.path.insert(0, str(_RUNTIME_DIR))


class SolutionError(ValueError):
    """Raised when a candidate solution file or action tape is malformed or illegal."""


def load_solution(path: Path, expected_game_id: str | None = None) -> dict[str, Any]:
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
    return data


def _replay_js_node_wave7(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    bridge = _RUNTIME_DIR / "js_replay_wave7.mjs"
    if not bridge.exists():
        raise SolutionError(f"Missing JS Wave 7 bridge: {bridge}")

    req = {
        "repo_root": str(repo_root.resolve()),
        "adapter": task["js_adapter"],
        "game_id": task["game_id"],
        "level_id": task["level_id"],
        "rng_seed": task["rng_seed"],
        "actions": actions,
        "replay_params": task.get("replay_params", {}),
    }
    try:
        proc = subprocess.run(
            ["node", str(bridge)],
            input=json.dumps(req, ensure_ascii=False),
            capture_output=True,
            text=True,
            timeout=90,
            check=False,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        raise SolutionError(f"Node.js Wave 7 bridge execution failed: {exc}") from exc

    stdout = proc.stdout.strip()
    try:
        payload = json.loads(stdout.splitlines()[-1]) if stdout else {}
    except json.JSONDecodeError as exc:
        raise SolutionError(
            f"JS Wave 7 bridge non-JSON output (rc={proc.returncode}): {stdout[:200]} | stderr={proc.stderr[:200]}"
        ) from exc

    if proc.returncode != 0 or not payload.get("ok"):
        raise SolutionError(
            payload.get("error") or proc.stderr.strip() or f"JS Wave 7 replay failed (rc={proc.returncode})"
        )

    return {
        "final_score": float(payload["final_score"]),
        "frames_or_moves": int(payload["frames_or_moves"]),
        "determinism_hash": str(payload["determinism_hash"]),
        "done": True,
        "solved": payload.get("solved"),
        "info": payload.get("info", {}),
    }


def _replay_python_ext_wave7(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    root_str = str(repo_root.resolve())
    if root_str not in sys.path:
        sys.path.insert(0, root_str)
    from py_ext_wave7 import replay_python_ext_wave7

    try:
        return replay_python_ext_wave7(task, actions, repo_root)
    except (ValueError, KeyError, TypeError, AssertionError) as exc:
        raise SolutionError(str(exc)) from exc


def replay_once(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    adapter_type = task["adapter_type"]
    if adapter_type == "python_ext_wave7":
        return _replay_python_ext_wave7(task, actions, repo_root)
    if adapter_type == "js_node_wave7":
        return _replay_js_node_wave7(task, actions, repo_root)
    if adapter_type in ("python_base_env", "python_micro", "python_ext", "js_node"):
        import evaluator as base_eval

        try:
            return base_eval.replay_once(task, actions, repo_root)
        except base_eval.SolutionError as exc:
            raise SolutionError(str(exc)) from exc
    if adapter_type in ("python_ext_wave5", "js_node_wave5"):
        import verify_wave5 as w5_eval

        try:
            return w5_eval.replay_once(task, actions, repo_root)
        except w5_eval.SolutionError as exc:
            raise SolutionError(str(exc)) from exc
    if adapter_type in ("python_ext_wave6", "js_node_wave6"):
        import verify_wave6 as w6_eval

        try:
            return w6_eval.replay_once(task, actions, repo_root)
        except w6_eval.SolutionError as exc:
            raise SolutionError(str(exc)) from exc
    raise SolutionError(f"Unsupported Wave 7 adapter_type: {adapter_type!r}")


def compute_reward(task: dict[str, Any], result: dict[str, Any]) -> tuple[float, float]:
    require_solved = bool(task.get("require_solved", False))
    if require_solved and result.get("solved") is not True:
        return 0.0, 0.0

    score = float(result["final_score"])
    if not math.isfinite(score):
        return 0.0, 0.0

    baseline = float(task["baseline_score"])
    reference = float(task["reference_score"])
    higher_is_better = bool(task["higher_is_better"])

    if abs(reference - baseline) < 1e-12:
        passed = (score >= reference - 1e-9) if higher_is_better else (score <= reference + 1e-9)
        return (1.0, 1.0) if passed else (0.0, 0.0)

    if higher_is_better:
        raw_progress = (score - baseline) / (reference - baseline)
    else:
        raw_progress = (baseline - score) / (baseline - reference)

    reward = max(0.0, min(1.0, raw_progress))
    return round(reward, 6), round(raw_progress, 6)


def evaluate_solution(task: dict[str, Any], solution_path: Path, repo_root: Path) -> dict[str, Any]:
    sol = load_solution(solution_path, expected_game_id=task.get("game_id"))
    actions = sol["actions"]

    r1 = replay_once(task, actions, repo_root)
    r2 = replay_once(task, actions, repo_root)

    deterministic = (
        r1["determinism_hash"] == r2["determinism_hash"]
        and r1["final_score"] == r2["final_score"]
        and r1["frames_or_moves"] == r2["frames_or_moves"]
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
            "solved": r1.get("solved"),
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
        "solved": r1.get("solved"),
        "actions_count": len(actions),
        "info": r1.get("info", {}),
    }


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="TASBench Harbor v1.0 Wave 7 verifier.")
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
                "determinism_hash": report.get("determinism_hash"),
                "error": report.get("error"),
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
