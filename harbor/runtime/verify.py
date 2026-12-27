#!/usr/bin/env python3
"""Harbor v1.0 shared verifier entrypoint for TASBench tasks.

Reads `/tests/task.json` and candidate `/app/solution.json` (both overridable via
CLI flags or environment variables for offline non-Docker validation), performs
double-run deterministic replay via `evaluator.py`, and writes:
  - `/logs/verifier/report.json`
  - `/logs/verifier/reward.txt` (`f"{reward:.6f}\\n"`)
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

# Ensure sibling runtime module is importable regardless of cwd.
_RUNTIME_DIR = Path(__file__).resolve().parent
if str(_RUNTIME_DIR) not in sys.path:
    sys.path.insert(0, str(_RUNTIME_DIR))

from evaluator import SolutionError, evaluate_solution  # noqa: E402


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="TASBench Harbor v1.0 verifier.")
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
