#!/usr/bin/env python3
"""Turnkey Harbor v1.0 agent evaluation harness for TASBench.

Dynamically discovers all `harbor/manifest*.json` files, runs each task's agent
inside a clean isolated working directory (NEVER exposing `submissions/runs/`
to non-oracle agents), invokes the task's real `tests/test.sh` verifier, and
emits JSON + Markdown benchmark summary tables (`pass@1`, mean reward,
determinism, latency, and per-category / per-runtime breakdowns).

Zero `/tmp` or `/private/tmp` writes: all scratch directories and child-process
`TMPDIR` paths are rooted inside `--work-dir` (or a workspace/output-local
directory that is cleaned up automatically on exit).
"""
from __future__ import annotations

import argparse
import json
import math
import os
import shutil
import statistics
import subprocess
import sys
import time
from collections import defaultdict
from pathlib import Path
from typing import Any


VALID_SUITES = ("all", "portable", "python", "js", "native_c")
DEFAULT_PASS_THRESHOLD = 1.0 - 1e-6

RUNTIME_GROUP_ORDER = ("python", "nodejs", "c_portable", "native_c_arm64", "other")
RUNTIME_GROUP_LABELS = {
    "python": "Python",
    "nodejs": "Node.js",
    "c_portable": "Portable C (source-compiled)",
    "native_c_arm64": "Native C/C++ (arm64 precompiled)",
    "other": "Other",
}

SANDBOX_SAFE_DIRS = ("harness", "data", "scripts", "harbor")


def classify_runtime_group(adapter_type: str, portability: str) -> str:
    """Classify a task into its runtime bucket (matches scripts/build_harbor_page.py)."""
    if portability == "portable_c_source_compiled" or adapter_type == "c_source_compiled":
        return "c_portable"
    if "precompiled" in portability or "arm64" in portability:
        return "native_c_arm64"
    if adapter_type.startswith("python"):
        return "python"
    if adapter_type.startswith("js"):
        return "nodejs"
    if adapter_type.startswith(("crisp_", "tatham_", "c_", "cpp_")):
        return "native_c_arm64"
    return "other"


def matches_suite(task_meta: dict[str, Any], suite: str) -> bool:
    """Return True if a task belongs to the requested `--suite` filter."""
    if suite == "all":
        return True
    portability = str(task_meta.get("portability") or "portable_cross_platform")
    runtime_group = str(task_meta.get("runtime_group") or "other")
    if suite == "portable":
        return portability != "precompiled_arm64_binary"
    if suite == "python":
        return runtime_group == "python"
    if suite == "js":
        return runtime_group == "nodejs"
    if suite == "native_c":
        return runtime_group in ("c_portable", "native_c_arm64")
    raise ValueError(f"Unsupported suite: {suite!r}")


def discover_manifests(harbor_dir: Path) -> list[Path]:
    """Dynamically discover all `harbor/manifest*.json` files in sorted order."""
    return sorted(p for p in harbor_dir.glob("manifest*.json") if p.is_file())


def discover_tasks(harbor_dir: Path) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Load all tasks across all discovered `harbor/manifest*.json` files."""
    manifest_paths = discover_manifests(harbor_dir)
    if not manifest_paths:
        raise FileNotFoundError(f"No manifest*.json files found under {harbor_dir}")

    manifests_meta: list[dict[str, Any]] = []
    tasks: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    tasks_root = harbor_dir / "tasks"

    for mpath in manifest_paths:
        mdata = json.loads(mpath.read_text(encoding="utf-8"))
        mtasks = mdata.get("tasks", [])
        suite_name = str(mdata.get("suite_name") or mdata.get("suite") or mpath.stem)
        manifests_meta.append(
            {
                "file": mpath.name,
                "suite_name": suite_name,
                "schema_version": mdata.get("schema_version", "1.0"),
                "task_count": len(mtasks),
            }
        )
        for entry in mtasks:
            task_id = str(entry.get("task_id", "")).strip()
            if not task_id:
                raise ValueError(f"Empty task_id in {mpath.name}")
            if task_id in seen_ids:
                raise ValueError(f"Duplicate task_id across manifests: {task_id}")
            seen_ids.add(task_id)

            tdir = tasks_root / task_id
            vtask_path = tdir / "tests" / "task.json"
            vtask: dict[str, Any] = (
                json.loads(vtask_path.read_text(encoding="utf-8"))
                if vtask_path.is_file()
                else {}
            )

            adapter_type = str(
                vtask.get("adapter_type") or entry.get("adapter_type") or "unknown"
            )
            portability = str(
                vtask.get("portability")
                or entry.get("portability")
                or "portable_cross_platform"
            )
            runtime_group = classify_runtime_group(adapter_type, portability)
            category = str(entry.get("category") or vtask.get("category") or "uncategorized")
            family = str(vtask.get("family") or entry.get("family") or adapter_type)
            reference_run = entry.get("reference_run") or vtask.get("reference_run_file")
            baseline_run = entry.get("baseline_run")
            has_distinct_baseline = bool(
                baseline_run and str(baseline_run) != str(reference_run or "")
            )

            tasks.append(
                {
                    "task_id": task_id,
                    "title": str(entry.get("title") or task_id),
                    "manifest": mpath.name,
                    "suite_name": suite_name,
                    "task_dir": str(tdir),
                    "game_id": str(vtask.get("game_id") or entry.get("game_id") or ""),
                    "level_id": str(vtask.get("level_id") or entry.get("level_id") or ""),
                    "rng_seed": vtask.get("rng_seed"),
                    "category": category,
                    "family": family,
                    "adapter_type": adapter_type,
                    "portability": portability,
                    "runtime_group": runtime_group,
                    "baseline_score": vtask.get("baseline_score"),
                    "reference_score": vtask.get("reference_score"),
                    "higher_is_better": bool(vtask.get("higher_is_better", True)),
                    "require_solved": bool(
                        vtask.get("require_solved", entry.get("require_solved", False))
                    ),
                    "baseline_run": str(baseline_run) if baseline_run else None,
                    "reference_run": str(reference_run) if reference_run else None,
                    "has_distinct_baseline": has_distinct_baseline,
                }
            )

    return manifests_meta, tasks


def select_tasks(
    all_tasks: list[dict[str, Any]],
    suite: str = "all",
    task_ids: list[str] | None = None,
    limit: int | None = None,
) -> list[dict[str, Any]]:
    """Filter discovered tasks by `--task`, `--suite`, and `--limit`."""
    if task_ids:
        requested: list[str] = []
        for raw in task_ids:
            for item in raw.split(","):
                tok = item.strip()
                if tok:
                    requested.append(tok)
        by_id = {t["task_id"]: t for t in all_tasks}
        missing = [tid for tid in requested if tid not in by_id]
        if missing:
            raise ValueError(f"Unknown task_id(s): {', '.join(missing)}")
        selected = [by_id[tid] for tid in dict.fromkeys(requested)]
        if suite != "all":
            selected = [t for t in selected if matches_suite(t, suite)]
    else:
        selected = [t for t in all_tasks if matches_suite(t, suite)]

    if limit is not None:
        if limit < 0:
            raise ValueError(f"--limit must be >= 0, got {limit}")
        selected = selected[:limit]
    return selected


def _validate_agent_spec(agent: str) -> tuple[str, str | None]:
    if agent in ("oracle", "noop", "baseline"):
        return agent, None
    if agent.startswith("cmd:"):
        cmd_str = agent[4:].strip()
        if not cmd_str:
            raise ValueError("--agent cmd:<command> requires a non-empty command")
        return "cmd", cmd_str
    raise ValueError(
        f"Invalid --agent {agent!r}: expected 'oracle', 'noop', 'baseline', or 'cmd:<command>'"
    )


def _create_isolated_sandbox_root(repo_root: Path, work_root: Path) -> Path:
    """Create a read-only view of the repo excluding `submissions/` (anti-leakage)."""
    sandbox_root = work_root / "_agent_sandbox_root"
    sandbox_root.mkdir(parents=True, exist_ok=True)
    for name in SANDBOX_SAFE_DIRS:
        src = (repo_root / name).resolve()
        dst = sandbox_root / name
        if src.exists() and not dst.exists():
            os.symlink(src, dst, target_is_directory=src.is_dir())
    # Explicitly guarantee `submissions` is NEVER exposed inside the agent sandbox.
    sub_path = sandbox_root / "submissions"
    if sub_path.exists() or sub_path.is_symlink():
        raise RuntimeError(f"Anti-leakage violation: {sub_path} must not exist in agent sandbox")
    return sandbox_root


def _resolve_work_root(
    work_dir: Path | None,
    out_path: Path | None,
    md_path: Path | None,
) -> tuple[Path, bool]:
    """Choose a non-/tmp scratch root; return (path, should_cleanup)."""
    pid_tag = f".harbor_eval_work_{os.getpid()}_{int(time.time() * 1000) % 100000}"
    if work_dir is not None:
        base = work_dir.resolve()
        base.mkdir(parents=True, exist_ok=True)
        run_root = base / pid_tag
        run_root.mkdir(parents=True, exist_ok=True)
        return run_root, True
    if out_path is not None:
        parent = out_path.resolve().parent
        parent.mkdir(parents=True, exist_ok=True)
        run_root = parent / pid_tag
        run_root.mkdir(parents=True, exist_ok=True)
        return run_root, True
    if md_path is not None:
        parent = md_path.resolve().parent
        parent.mkdir(parents=True, exist_ok=True)
        run_root = parent / pid_tag
        run_root.mkdir(parents=True, exist_ok=True)
        return run_root, True
    run_root = Path.cwd().resolve() / pid_tag
    run_root.mkdir(parents=True, exist_ok=True)
    return run_root, True


def _base_clean_env(tmp_dir: Path) -> dict[str, str]:
    env = dict(os.environ)
    env.pop("HARBOR_VERIFY_PY", None)
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    env["PYTHON_BIN"] = sys.executable
    env["TMPDIR"] = str(tmp_dir)
    env["TEMP"] = str(tmp_dir)
    env["TMP"] = str(tmp_dir)
    return env


def _run_agent_stage(
    agent_kind: str,
    agent_cmd: str | None,
    task: dict[str, Any],
    task_dir: Path,
    app_dir: Path,
    instruction_copy: Path,
    tmp_dir: Path,
    repo_root: Path,
    sandbox_root: Path,
    timeout: float,
) -> dict[str, Any]:
    """Execute the configured agent inside isolated `app_dir` and return timing/status."""
    solution_path = app_dir / "solution.json"
    t0 = time.monotonic()

    if agent_kind == "noop":
        # Standard Harbor no-op agent: leave isolated /app untouched without solution.json.
        return {
            "agent_returncode": 0,
            "agent_timed_out": False,
            "agent_latency_s": round(time.monotonic() - t0, 4),
            "agent_error": None,
        }

    if agent_kind == "oracle":
        env = _base_clean_env(tmp_dir)
        env["TASBENCH_ROOT"] = str(repo_root)
        env["OPENTASBENCH_ROOT"] = str(repo_root)
        env["TAS_SOLUTION"] = str(solution_path)
        try:
            proc = subprocess.run(
                ["bash", str((task_dir / "solution" / "solve.sh").resolve())],
                cwd=str(app_dir),
                env=env,
                capture_output=True,
                text=True,
                timeout=timeout,
                check=False,
            )
            elapsed = round(time.monotonic() - t0, 4)
            err = None
            if proc.returncode != 0:
                err = (
                    proc.stderr.strip() or proc.stdout.strip() or f"solve.sh rc={proc.returncode}"
                )[:400]
            return {
                "agent_returncode": proc.returncode,
                "agent_timed_out": False,
                "agent_latency_s": elapsed,
                "agent_error": err,
            }
        except subprocess.TimeoutExpired:
            return {
                "agent_returncode": -1,
                "agent_timed_out": True,
                "agent_latency_s": round(time.monotonic() - t0, 4),
                "agent_error": f"oracle agent timed out after {timeout}s",
            }

    if agent_kind == "baseline":
        # Harness-side extraction of the declared baseline action tape into isolated app_dir.
        # Non-oracle agent workspaces never receive access to `submissions/runs/`.
        br_rel = task.get("baseline_run")
        if not br_rel:
            return {
                "agent_returncode": 1,
                "agent_timed_out": False,
                "agent_latency_s": round(time.monotonic() - t0, 4),
                "agent_error": "no baseline_run declared",
            }
        br_path = repo_root / br_rel
        if not br_path.is_file():
            return {
                "agent_returncode": 1,
                "agent_timed_out": False,
                "agent_latency_s": round(time.monotonic() - t0, 4),
                "agent_error": f"baseline_run file not found: {br_rel}",
            }
        bdata = json.loads(br_path.read_text(encoding="utf-8"))
        env_task = json.loads((app_dir / "task.json").read_text(encoding="utf-8"))
        payload = {
            "schema_version": "1.0",
            "game_id": env_task["game_id"],
            "level_id": env_task["level_id"],
            "rng_seed": env_task["rng_seed"],
            "actions": bdata.get("actions", []),
        }
        solution_path.write_text(
            json.dumps(payload, separators=(",", ":"), ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        return {
            "agent_returncode": 0,
            "agent_timed_out": False,
            "agent_latency_s": round(time.monotonic() - t0, 4),
            "agent_error": None,
        }

    if agent_kind == "cmd":
        assert agent_cmd is not None
        env = _base_clean_env(tmp_dir)
        env["TASBENCH_ROOT"] = str(sandbox_root)
        env["OPENTASBENCH_ROOT"] = str(sandbox_root)
        env["PYTHONPATH"] = str(sandbox_root)
        env["HARBOR_TASK_ID"] = task["task_id"]
        env["HARBOR_APP_DIR"] = str(app_dir)
        env["HARBOR_TASK_JSON"] = str(app_dir / "task.json")
        env["HARBOR_BASELINE_JSON"] = str(app_dir / "baseline.json")
        env["HARBOR_INSTRUCTION_MD"] = str(instruction_copy)
        env["TAS_SOLUTION"] = str(solution_path)
        try:
            proc = subprocess.run(
                ["bash", "-c", agent_cmd],
                cwd=str(app_dir),
                env=env,
                capture_output=True,
                text=True,
                timeout=timeout,
                check=False,
            )
            elapsed = round(time.monotonic() - t0, 4)
            err = None
            if proc.returncode != 0:
                err = (
                    proc.stderr.strip() or proc.stdout.strip() or f"agent cmd rc={proc.returncode}"
                )[:400]
            return {
                "agent_returncode": proc.returncode,
                "agent_timed_out": False,
                "agent_latency_s": elapsed,
                "agent_error": err,
            }
        except subprocess.TimeoutExpired:
            return {
                "agent_returncode": -1,
                "agent_timed_out": True,
                "agent_latency_s": round(time.monotonic() - t0, 4),
                "agent_error": f"cmd agent timed out after {timeout}s",
            }

    raise ValueError(f"Unknown agent_kind: {agent_kind!r}")


def _run_verifier_stage(
    task_dir: Path,
    solution_path: Path,
    log_dir: Path,
    tmp_dir: Path,
    repo_root: Path,
    native_cache_dir: Path,
    timeout: float,
) -> dict[str, Any]:
    """Invoke the task's real `tests/test.sh` verifier in separate-verifier mode."""
    env = _base_clean_env(tmp_dir)
    env["TASBENCH_ROOT"] = str(repo_root)
    env["OPENTASBENCH_ROOT"] = str(repo_root)
    env["HARBOR_TASK_JSON"] = str((task_dir / "tests" / "task.json").resolve())
    env["TAS_SOLUTION"] = str(solution_path.resolve())
    env["VERIFIER_LOG_DIR"] = str(log_dir.resolve())
    env["HARBOR_NATIVE_CACHE_DIR"] = str(native_cache_dir.resolve())

    t0 = time.monotonic()
    try:
        proc = subprocess.run(
            ["bash", str((task_dir / "tests" / "test.sh").resolve())],
            cwd=str(log_dir),
            env=env,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
    except subprocess.TimeoutExpired:
        return {
            "verifier_returncode": -1,
            "verifier_timed_out": True,
            "verifier_latency_s": round(time.monotonic() - t0, 4),
            "reward": 0.0,
            "deterministic": False,
            "determinism_hash": None,
            "final_score": None,
            "solved": None,
            "error": f"verifier timed out after {timeout}s",
        }

    elapsed = round(time.monotonic() - t0, 4)
    reward_file = log_dir / "reward.txt"
    report_file = log_dir / "report.json"

    if not reward_file.is_file() or not report_file.is_file():
        diag = (proc.stderr.strip() or proc.stdout.strip() or "missing reward.txt/report.json")[:400]
        return {
            "verifier_returncode": proc.returncode,
            "verifier_timed_out": False,
            "verifier_latency_s": elapsed,
            "reward": 0.0,
            "deterministic": False,
            "determinism_hash": None,
            "final_score": None,
            "solved": None,
            "error": f"verifier failed to write outputs (rc={proc.returncode}): {diag}",
        }

    try:
        reward = float(reward_file.read_text(encoding="utf-8").strip())
        if not math.isfinite(reward):
            reward = 0.0
    except ValueError:
        reward = 0.0

    try:
        report = json.loads(report_file.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        report = {"deterministic": False, "error": f"invalid report.json: {exc}"}

    return {
        "verifier_returncode": proc.returncode,
        "verifier_timed_out": False,
        "verifier_latency_s": elapsed,
        "reward": round(reward, 6),
        "deterministic": report.get("deterministic") is True,
        "determinism_hash": report.get("determinism_hash"),
        "final_score": report.get("final_score"),
        "solved": report.get("solved"),
        "raw_progress": report.get("raw_progress"),
        "actions_count": report.get("actions_count"),
        "error": report.get("error"),
    }


def _aggregate_group(rows: list[dict[str, Any]]) -> dict[str, Any]:
    n = len(rows)
    if n == 0:
        return {
            "evaluated": 0,
            "passed": 0,
            "pass_at_1": 0.0,
            "mean_reward": 0.0,
            "mean_latency_s": 0.0,
        }
    passed = sum(1 for r in rows if r["passed"])
    mean_reward = sum(float(r["reward"]) for r in rows) / n
    mean_latency = sum(float(r["total_latency_s"]) for r in rows) / n
    return {
        "evaluated": n,
        "passed": passed,
        "pass_at_1": round(passed / n, 6),
        "mean_reward": round(mean_reward, 6),
        "mean_latency_s": round(mean_latency, 4),
    }


def _build_breakdowns(rows: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    by_cat_buckets: dict[str, list[dict[str, Any]]] = defaultdict(list)
    by_rt_buckets: dict[str, list[dict[str, Any]]] = defaultdict(list)
    by_adapter_buckets: dict[str, list[dict[str, Any]]] = defaultdict(list)
    by_manifest_buckets: dict[str, list[dict[str, Any]]] = defaultdict(list)
    by_port_buckets: dict[str, list[dict[str, Any]]] = defaultdict(list)

    for r in rows:
        by_cat_buckets[r["category"]].append(r)
        by_rt_buckets[r["runtime_group"]].append(r)
        by_adapter_buckets[r["adapter_type"]].append(r)
        by_manifest_buckets[r["manifest"]].append(r)
        by_port_buckets[r["portability"]].append(r)

    by_category = {
        k: _aggregate_group(v)
        for k, v in sorted(by_cat_buckets.items(), key=lambda kv: (-len(kv[1]), kv[0]))
    }
    by_runtime = {
        k: _aggregate_group(by_rt_buckets[k])
        for k in RUNTIME_GROUP_ORDER
        if k in by_rt_buckets
    }
    for k in sorted(by_rt_buckets):
        if k not in by_runtime:
            by_runtime[k] = _aggregate_group(by_rt_buckets[k])
    by_adapter_type = {
        k: _aggregate_group(v)
        for k, v in sorted(by_adapter_buckets.items(), key=lambda kv: (-len(kv[1]), kv[0]))
    }
    by_manifest = {
        k: _aggregate_group(v)
        for k, v in sorted(by_manifest_buckets.items(), key=lambda kv: kv[0])
    }
    by_portability = {
        k: _aggregate_group(v)
        for k, v in sorted(by_port_buckets.items(), key=lambda kv: (-len(kv[1]), kv[0]))
    }

    return {
        "by_category": by_category,
        "by_runtime": by_runtime,
        "by_adapter_type": by_adapter_type,
        "by_manifest": by_manifest,
        "by_portability": by_portability,
    }


def render_markdown(report: dict[str, Any]) -> str:
    """Render crisp Markdown benchmark summary tables from an evaluation report."""
    s = report["summary"]
    lines: list[str] = [
        f"# TASBench Harbor Evaluation Report (`{s['agent']}` / suite=`{s['suite']}`)",
        "",
        "## Overall Summary",
        "",
        "| Metric | Value |",
        "| --- | --- |",
        f"| Agent | `{s['agent']}` |",
        f"| Suite | `{s['suite']}` |",
        f"| Discovered Manifests | {s['discovered_manifests']} ({s['discovered_tasks']} total tasks) |",
        f"| Evaluated / Selected Tasks | {s['evaluated_tasks']} / {s['selected_tasks']} (skipped: {s['skipped_tasks']}) |",
        f"| Passed (`reward >= {s['pass_threshold']:.6f}` & deterministic) | {s['passed_tasks']} / {s['evaluated_tasks']} |",
        f"| `pass@1` | {s['pass_at_1'] * 100:.2f}% (`{s['pass_at_1']:.6f}`) |",
        f"| Mean Reward | `{s['mean_reward']:.6f}` (median `{s['median_reward']:.6f}`, range `[{s['min_reward']:.6f}, {s['max_reward']:.6f}]`) |",
        f"| Deterministic Rate | {s['deterministic_count']} / {s['evaluated_tasks']} ({s['determinism_rate'] * 100:.2f}%) |",
        f"| Mean Latency (s) | `{s['mean_latency_s']:.4f}` (p95 `{s['p95_latency_s']:.4f}`, total `{s['total_elapsed_s']:.2f}s`) |",
        "",
        "## Per-Runtime Breakdown",
        "",
        "| Runtime | Evaluated | Passed | `pass@1` | Mean Reward | Mean Latency (s) |",
        "| --- | ---: | ---: | ---: | ---: | ---: |",
    ]
    for rt, stats in report["by_runtime"].items():
        label = RUNTIME_GROUP_LABELS.get(rt, rt)
        lines.append(
            f"| {label} (`{rt}`) | {stats['evaluated']} | {stats['passed']} | "
            f"{stats['pass_at_1'] * 100:.2f}% | {stats['mean_reward']:.6f} | {stats['mean_latency_s']:.4f} |"
        )

    lines.extend(
        [
            "",
            "## Per-Manifest Breakdown",
            "",
            "| Manifest | Evaluated | Passed | `pass@1` | Mean Reward | Mean Latency (s) |",
            "| --- | ---: | ---: | ---: | ---: | ---: |",
        ]
    )
    for mname, stats in report["by_manifest"].items():
        lines.append(
            f"| `{mname}` | {stats['evaluated']} | {stats['passed']} | "
            f"{stats['pass_at_1'] * 100:.2f}% | {stats['mean_reward']:.6f} | {stats['mean_latency_s']:.4f} |"
        )

    lines.extend(
        [
            "",
            "## Per-Category Breakdown",
            "",
            "| Category | Evaluated | Passed | `pass@1` | Mean Reward | Mean Latency (s) |",
            "| --- | ---: | ---: | ---: | ---: | ---: |",
        ]
    )
    for cat, stats in report["by_category"].items():
        lines.append(
            f"| `{cat}` | {stats['evaluated']} | {stats['passed']} | "
            f"{stats['pass_at_1'] * 100:.2f}% | {stats['mean_reward']:.6f} | {stats['mean_latency_s']:.4f} |"
        )

    if s["agent"] == "noop" and s["nonzero_reward_count"] > 0:
        lines.extend(
            [
                "",
                f"## Non-Zero `noop` Edge Cases ({s['nonzero_reward_count']})",
                "",
                "| Task ID | Reward | Final Score | Baseline | Reference |",
                "| --- | ---: | ---: | ---: | ---: |",
            ]
        )
        for item in s["nonzero_reward_tasks"]:
            lines.append(
                f"| `{item['task_id']}` | {item['reward']:.6f} | {item['final_score']} | "
                f"{item['baseline_score']} | {item['reference_score']} |"
            )

    if s["agent"] == "baseline" and s["perfect_reward_count"] > 0:
        lines.extend(
            [
                "",
                f"## Baseline Tasks Hitting 1.0 ({s['perfect_reward_count']})",
                "",
                "| Task ID | Reward | Final Score | Baseline | Reference |",
                "| --- | ---: | ---: | ---: | ---: |",
            ]
        )
        for item in s["perfect_reward_tasks"]:
            lines.append(
                f"| `{item['task_id']}` | {item['reward']:.6f} | {item['final_score']} | "
                f"{item['baseline_score']} | {item['reference_score']} |"
            )

    lines.append("")
    return "\n".join(lines)


def evaluate_suite(
    harbor_dir: Path,
    repo_root: Path,
    suite: str = "all",
    agent: str = "noop",
    limit: int | None = None,
    task_ids: list[str] | None = None,
    timeout: float = 120.0,
    pass_threshold: float = DEFAULT_PASS_THRESHOLD,
    out_path: Path | None = None,
    markdown_path: Path | None = None,
    work_dir: Path | None = None,
    quiet: bool = False,
) -> dict[str, Any]:
    """Run the Harbor evaluation harness and return the full structured JSON report."""
    harbor_dir = harbor_dir.resolve()
    repo_root = repo_root.resolve()
    agent_kind, agent_cmd = _validate_agent_spec(agent)
    if suite not in VALID_SUITES:
        raise ValueError(f"Unsupported --suite {suite!r}; choose from {VALID_SUITES}")
    if timeout <= 0:
        raise ValueError(f"--timeout must be > 0, got {timeout}")

    manifests_meta, all_tasks = discover_tasks(harbor_dir)
    selected = select_tasks(all_tasks, suite=suite, task_ids=task_ids, limit=limit)

    work_root, should_cleanup = _resolve_work_root(work_dir, out_path, markdown_path)
    sandbox_root = _create_isolated_sandbox_root(repo_root, work_root)
    native_cache_dir = work_root / "_native_cache"
    native_cache_dir.mkdir(parents=True, exist_ok=True)

    evaluated_rows: list[dict[str, Any]] = []
    skipped_rows: list[dict[str, Any]] = []
    t_suite_start = time.monotonic()

    try:
        for idx, task in enumerate(selected):
            task_id = task["task_id"]
            task_dir = Path(task["task_dir"])

            if agent_kind == "baseline" and not task["has_distinct_baseline"]:
                skipped_rows.append(
                    {
                        "task_id": task_id,
                        "manifest": task["manifest"],
                        "category": task["category"],
                        "runtime_group": task["runtime_group"],
                        "adapter_type": task["adapter_type"],
                        "status": "skipped",
                        "reason": "no_distinct_baseline_run",
                    }
                )
                continue

            task_work = work_root / f"t{idx:04d}_{task_id}"
            app_dir = task_work / "app"
            log_dir = task_work / "verifier_logs"
            tmp_dir = task_work / "tmp"
            app_dir.mkdir(parents=True, exist_ok=True)
            log_dir.mkdir(parents=True, exist_ok=True)
            tmp_dir.mkdir(parents=True, exist_ok=True)

            try:
                shutil.copy2(task_dir / "environment" / "task.json", app_dir / "task.json")
                shutil.copy2(task_dir / "environment" / "baseline.json", app_dir / "baseline.json")
                instruction_copy = task_work / "instruction.md"
                shutil.copy2(task_dir / "instruction.md", instruction_copy)

                agent_res = _run_agent_stage(
                    agent_kind=agent_kind,
                    agent_cmd=agent_cmd,
                    task=task,
                    task_dir=task_dir,
                    app_dir=app_dir,
                    instruction_copy=instruction_copy,
                    tmp_dir=tmp_dir,
                    repo_root=repo_root,
                    sandbox_root=sandbox_root,
                    timeout=timeout,
                )

                if agent_res["agent_timed_out"]:
                    ver_res = {
                        "verifier_returncode": -1,
                        "verifier_timed_out": False,
                        "verifier_latency_s": 0.0,
                        "reward": 0.0,
                        "deterministic": False,
                        "determinism_hash": None,
                        "final_score": None,
                        "solved": None,
                        "raw_progress": None,
                        "actions_count": None,
                        "error": agent_res["agent_error"],
                    }
                else:
                    ver_res = _run_verifier_stage(
                        task_dir=task_dir,
                        solution_path=app_dir / "solution.json",
                        log_dir=log_dir,
                        tmp_dir=tmp_dir,
                        repo_root=repo_root,
                        native_cache_dir=native_cache_dir,
                        timeout=timeout,
                    )
            finally:
                shutil.rmtree(task_work, ignore_errors=True)

            reward = float(ver_res["reward"])
            deterministic = bool(ver_res["deterministic"])
            passed = deterministic and (reward >= pass_threshold)
            total_latency = round(
                float(agent_res["agent_latency_s"]) + float(ver_res["verifier_latency_s"]), 4
            )

            row = {
                "task_id": task_id,
                "manifest": task["manifest"],
                "game_id": task["game_id"],
                "level_id": task["level_id"],
                "category": task["category"],
                "family": task["family"],
                "adapter_type": task["adapter_type"],
                "portability": task["portability"],
                "runtime_group": task["runtime_group"],
                "baseline_run": task["baseline_run"],
                "baseline_score": task["baseline_score"],
                "reference_score": task["reference_score"],
                "higher_is_better": task["higher_is_better"],
                "require_solved": task["require_solved"],
                "reward": reward,
                "passed": passed,
                "deterministic": deterministic,
                "determinism_hash": ver_res["determinism_hash"],
                "final_score": ver_res["final_score"],
                "solved": ver_res["solved"],
                "raw_progress": ver_res.get("raw_progress"),
                "actions_count": ver_res.get("actions_count"),
                "agent_returncode": agent_res["agent_returncode"],
                "agent_timed_out": agent_res["agent_timed_out"],
                "agent_latency_s": agent_res["agent_latency_s"],
                "agent_error": agent_res["agent_error"],
                "verifier_returncode": ver_res["verifier_returncode"],
                "verifier_timed_out": ver_res["verifier_timed_out"],
                "verifier_latency_s": ver_res["verifier_latency_s"],
                "total_latency_s": total_latency,
                "error": ver_res["error"],
            }
            evaluated_rows.append(row)
    finally:
        if should_cleanup:
            shutil.rmtree(work_root, ignore_errors=True)

    total_elapsed = round(time.monotonic() - t_suite_start, 3)
    n_eval = len(evaluated_rows)
    rewards = [r["reward"] for r in evaluated_rows]
    latencies = [r["total_latency_s"] for r in evaluated_rows]
    agent_lats = [r["agent_latency_s"] for r in evaluated_rows]
    ver_lats = [r["verifier_latency_s"] for r in evaluated_rows]

    passed_count = sum(1 for r in evaluated_rows if r["passed"])
    det_count = sum(1 for r in evaluated_rows if r["deterministic"])
    errored_count = sum(1 for r in evaluated_rows if r["error"] is not None)

    nonzero_tasks = [
        {
            "task_id": r["task_id"],
            "manifest": r["manifest"],
            "adapter_type": r["adapter_type"],
            "reward": r["reward"],
            "final_score": r["final_score"],
            "baseline_score": r["baseline_score"],
            "reference_score": r["reference_score"],
            "deterministic": r["deterministic"],
        }
        for r in evaluated_rows
        if r["reward"] > 0.0
    ]
    perfect_tasks = [
        {
            "task_id": r["task_id"],
            "manifest": r["manifest"],
            "adapter_type": r["adapter_type"],
            "reward": r["reward"],
            "final_score": r["final_score"],
            "baseline_score": r["baseline_score"],
            "reference_score": r["reference_score"],
            "deterministic": r["deterministic"],
            "require_solved": r["require_solved"],
            "solved": r["solved"],
        }
        for r in evaluated_rows
        if r["reward"] >= pass_threshold
    ]

    if latencies:
        sorted_lats = sorted(latencies)
        p95_idx = min(len(sorted_lats) - 1, int(math.ceil(0.95 * len(sorted_lats))) - 1)
        p95_lat = round(sorted_lats[p95_idx], 4)
    else:
        p95_lat = 0.0

    breakdowns = _build_breakdowns(evaluated_rows)
    summary = {
        "agent": agent,
        "agent_kind": agent_kind,
        "suite": suite,
        "pass_threshold": pass_threshold,
        "discovered_manifests": len(manifests_meta),
        "discovered_tasks": len(all_tasks),
        "selected_tasks": len(selected),
        "evaluated_tasks": n_eval,
        "skipped_tasks": len(skipped_rows),
        "passed_tasks": passed_count,
        "pass_at_1": round(passed_count / n_eval, 6) if n_eval else 0.0,
        "mean_reward": round(sum(rewards) / n_eval, 6) if n_eval else 0.0,
        "median_reward": round(statistics.median(rewards), 6) if rewards else 0.0,
        "min_reward": round(min(rewards), 6) if rewards else 0.0,
        "max_reward": round(max(rewards), 6) if rewards else 0.0,
        "nonzero_reward_count": len(nonzero_tasks),
        "nonzero_reward_tasks": nonzero_tasks,
        "perfect_reward_count": len(perfect_tasks),
        "perfect_reward_tasks": perfect_tasks,
        "deterministic_count": det_count,
        "determinism_rate": round(det_count / n_eval, 6) if n_eval else 0.0,
        "errored_tasks": errored_count,
        "total_elapsed_s": total_elapsed,
        "mean_latency_s": round(sum(latencies) / n_eval, 4) if n_eval else 0.0,
        "mean_agent_latency_s": round(sum(agent_lats) / n_eval, 4) if n_eval else 0.0,
        "mean_verifier_latency_s": round(sum(ver_lats) / n_eval, 4) if n_eval else 0.0,
        "p95_latency_s": p95_lat,
    }

    report: dict[str, Any] = {
        "schema_version": "1.0",
        "harbor_dir": str(harbor_dir),
        "repo_root": str(repo_root),
        "manifests": manifests_meta,
        "summary": summary,
        "by_runtime": breakdowns["by_runtime"],
        "by_category": breakdowns["by_category"],
        "by_adapter_type": breakdowns["by_adapter_type"],
        "by_manifest": breakdowns["by_manifest"],
        "by_portability": breakdowns["by_portability"],
        "tasks": evaluated_rows,
        "skipped": skipped_rows,
    }

    if out_path is not None:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(
            json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )

    if markdown_path is not None:
        markdown_path.parent.mkdir(parents=True, exist_ok=True)
        markdown_path.write_text(render_markdown(report), encoding="utf-8")

    if not quiet:
        print(
            f"[HARBOR EVAL] agent={agent} | suite={suite} | "
            f"evaluated={n_eval}/{len(selected)} (skipped={len(skipped_rows)}) | "
            f"passed={passed_count}/{n_eval} (pass@1={summary['pass_at_1'] * 100:.2f}%) | "
            f"mean_reward={summary['mean_reward']:.6f} | "
            f"det={det_count}/{n_eval} | elapsed={total_elapsed:.2f}s"
        )
    return report


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    here = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(
        description="Turnkey Harbor v1.0 agent evaluation harness for TASBench."
    )
    parser.add_argument(
        "--suite",
        choices=VALID_SUITES,
        default="all",
        help="Task suite filter (default: all).",
    )
    parser.add_argument(
        "--agent",
        default="noop",
        help="Agent mode: oracle | noop | baseline | cmd:<command> (default: noop).",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=None,
        help="Optional cap on the number of selected tasks to evaluate.",
    )
    parser.add_argument(
        "--task",
        action="append",
        default=None,
        help="Specific task_id(s) to evaluate (repeatable or comma-separated).",
    )
    parser.add_argument(
        "--timeout",
        type=float,
        default=120.0,
        help="Per-stage timeout in seconds for agent and verifier runs (default: 120.0).",
    )
    parser.add_argument(
        "--out",
        default=None,
        help="Optional output path for the structured JSON evaluation report.",
    )
    parser.add_argument(
        "--markdown",
        default=None,
        help="Optional output path for the Markdown benchmark summary tables.",
    )
    parser.add_argument(
        "--harbor-dir",
        default=str(here),
        help="Path to harbor/ directory containing manifest*.json and tasks/.",
    )
    parser.add_argument(
        "--repo-root",
        default=os.environ.get("TASBENCH_ROOT") or os.environ.get("OPENTASBENCH_ROOT") or str(here.parent),
        help="Path to TASBench repository root.",
    )
    parser.add_argument(
        "--work-dir",
        default=None,
        help="Optional non-/tmp scratch root directory for isolated task execution.",
    )
    parser.add_argument(
        "--pass-threshold",
        type=float,
        default=DEFAULT_PASS_THRESHOLD,
        help="Minimum reward (with deterministic=True) counted as pass@1 (default: 0.999999).",
    )
    parser.add_argument(
        "--quiet",
        action="store_true",
        help="Suppress concise stdout summary line.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    try:
        evaluate_suite(
            harbor_dir=Path(args.harbor_dir),
            repo_root=Path(args.repo_root),
            suite=args.suite,
            agent=args.agent,
            limit=args.limit,
            task_ids=args.task,
            timeout=args.timeout,
            pass_threshold=args.pass_threshold,
            out_path=Path(args.out) if args.out else None,
            markdown_path=Path(args.markdown) if args.markdown else None,
            work_dir=Path(args.work_dir) if args.work_dir else None,
            quiet=args.quiet,
        )
    except (ValueError, FileNotFoundError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
