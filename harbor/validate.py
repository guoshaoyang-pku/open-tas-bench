#!/usr/bin/env python3
"""Offline end-to-end validator for the TASBench Harbor v1.0 benchmark suite.

Runs WITHOUT a Docker daemon by invoking each task's real `solution/solve.sh`
and `tests/test.sh` (which executes `harbor/runtime/verify.py`) inside isolated
temporary directories while mapping `/opt/tasbench` -> `--repo-root`.

Checks performed per task:
  1. Static Harbor v1.0 schema: `task.toml` parsed via stdlib `tomllib`, canary GUID,
     `schema_version = "1.0"`, `environment_mode = "separate"`, `network_mode = "no-network"`,
     `artifacts = ["/app/solution.json"]`.
  2. Shared-kernel hygiene: `environment/Dockerfile` starts with `FROM tasbench-base:latest`,
     exact expected file whitelist (ZERO duplicated game kernel/engine/adapter files),
     and task folder size strictly `< 15 KB`.
  3. Oracle end-to-end replay: executes `solution/solve.sh` -> `tests/test.sh` ->
     verifies `reward >= 0.99`, double-run `deterministic == True`, and exact
     `determinism_hash` match against both `submissions/runs/*.json` and `data/leaderboard.json`.
  4. Negative/tampered suite (all 3 cases per task):
     - missing `/app/solution.json` -> `reward == 0.0`
     - syntactically invalid JSON   -> `reward == 0.0`
     - corrupted action payload     -> `reward == 0.0`
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
import tomllib
from pathlib import Path
from typing import Any


CANARY_RE = re.compile(
    r"^# harbor-canary GUID [0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
    re.MULTILINE,
)
SHA256_RE = re.compile(r"^sha256:[0-9a-f]{64}$")

EXPECTED_TASK_FILES = {
    "task.toml",
    "instruction.md",
    "environment/Dockerfile",
    "environment/task.json",
    "environment/baseline.json",
    "tests/test.sh",
    "tests/task.json",
    "solution/solve.sh",
}

FORBIDDEN_EXTS = {".py", ".js", ".mjs", ".cjs", ".ts", ".c", ".cpp", ".h", ".wasm", ".html", ".css"}
MAX_TASK_BYTES = 15 * 1024


def _run_verifier(
    task_dir: Path,
    solution_path: Path,
    log_dir: Path,
    repo_root: Path,
    verify_py: Path,
) -> tuple[float, dict[str, Any]]:
    env = dict(os.environ)
    env["TASBENCH_ROOT"] = str(repo_root.resolve())
    env["HARBOR_VERIFY_PY"] = str(verify_py.resolve())
    env["HARBOR_TASK_JSON"] = str((task_dir / "tests" / "task.json").resolve())
    env["TAS_SOLUTION"] = str(solution_path.resolve())
    env["VERIFIER_LOG_DIR"] = str(log_dir.resolve())

    proc = subprocess.run(
        ["bash", str((task_dir / "tests" / "test.sh").resolve())],
        env=env,
        capture_output=True,
        text=True,
        timeout=90,
        check=False,
    )
    reward_file = log_dir / "reward.txt"
    report_file = log_dir / "report.json"
    if not reward_file.exists() or not report_file.exists():
        raise RuntimeError(
            f"Verifier did not produce reward.txt/report.json (rc={proc.returncode}): "
            f"stdout={proc.stdout[:300]} stderr={proc.stderr[:300]}"
        )
    reward = float(reward_file.read_text(encoding="utf-8").strip())
    report = json.loads(report_file.read_text(encoding="utf-8"))
    return reward, report


def _run_oracle(task_dir: Path, solution_path: Path, repo_root: Path) -> None:
    env = dict(os.environ)
    env["TASBENCH_ROOT"] = str(repo_root.resolve())
    env["TAS_SOLUTION"] = str(solution_path.resolve())
    proc = subprocess.run(
        ["bash", str((task_dir / "solution" / "solve.sh").resolve())],
        env=env,
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )
    if proc.returncode != 0 or not solution_path.exists():
        raise RuntimeError(
            f"Oracle solve.sh failed (rc={proc.returncode}): {proc.stderr.strip() or proc.stdout.strip()}"
        )


def validate_suite(
    harbor_dir: Path,
    repo_root: Path,
    json_out: Path | None = None,
) -> int:
    tasks_dir = harbor_dir / "tasks"
    verify_py = harbor_dir / "runtime" / "verify.py"
    if not tasks_dir.exists():
        print(f"ERROR: tasks directory not found: {tasks_dir}", file=sys.stderr)
        return 1
    if not verify_py.exists():
        print(f"ERROR: verify.py not found: {verify_py}", file=sys.stderr)
        return 1

    # Load leaderboard index for exact hash cross-check
    lb_path = repo_root / "data" / "leaderboard.json"
    lb_data = json.loads(lb_path.read_text(encoding="utf-8"))
    lb_by_run_file = {e["run_file"]: e for e in lb_data.get("entries", [])}

    task_dirs = sorted(p for p in tasks_dir.iterdir() if p.is_dir())
    if not task_dirs:
        print(f"ERROR: no task directories found under {tasks_dir}", file=sys.stderr)
        return 1

    results: list[dict[str, Any]] = []
    failures: list[str] = []

    for tdir in task_dirs:
        task_id = tdir.name
        task_errors: list[str] = []

        # 1. File inventory & zero kernel duplication check
        rel_files = {str(p.relative_to(tdir)) for p in tdir.rglob("*") if p.is_file()}
        extra_files = sorted(rel_files - EXPECTED_TASK_FILES)
        missing_files = sorted(EXPECTED_TASK_FILES - rel_files)
        if missing_files:
            task_errors.append(f"missing expected files: {missing_files}")
        if extra_files:
            task_errors.append(f"unexpected extra files: {extra_files}")
        for rf in rel_files:
            if Path(rf).suffix.lower() in FORBIDDEN_EXTS:
                task_errors.append(f"forbidden kernel/code file inside task dir: {rf}")

        total_bytes = sum(p.stat().st_size for p in tdir.rglob("*") if p.is_file())
        size_kb = round(total_bytes / 1024.0, 2)
        if total_bytes >= MAX_TASK_BYTES:
            task_errors.append(f"task folder too large: {total_bytes} bytes (>= {MAX_TASK_BYTES})")

        # 2. task.toml validation via tomllib + canary GUID
        toml_path = tdir / "task.toml"
        toml_text = toml_path.read_text(encoding="utf-8")
        if not CANARY_RE.search(toml_text):
            task_errors.append("task.toml missing valid harbor-canary GUID")
        try:
            tdata = tomllib.loads(toml_text)
        except Exception as exc:
            task_errors.append(f"task.toml parse error: {exc}")
            tdata = {}
        if tdata.get("schema_version") != "1.0":
            task_errors.append(f"schema_version != '1.0': {tdata.get('schema_version')!r}")
        if "/app/solution.json" not in (tdata.get("artifacts") or []):
            task_errors.append("artifacts missing '/app/solution.json'")
        if tdata.get("verifier", {}).get("environment_mode") != "separate":
            task_errors.append("verifier.environment_mode != 'separate'")
        if tdata.get("verifier", {}).get("environment", {}).get("network_mode") != "no-network":
            task_errors.append("verifier.environment.network_mode != 'no-network'")
        if tdata.get("environment", {}).get("network_mode") != "no-network":
            task_errors.append("environment.network_mode != 'no-network'")

        # 3. environment/Dockerfile check
        df_text = (tdir / "environment" / "Dockerfile").read_text(encoding="utf-8")
        first_line = df_text.strip().splitlines()[0].strip() if df_text.strip() else ""
        if first_line != "FROM tasbench-base:latest":
            task_errors.append(f"environment/Dockerfile must start with 'FROM tasbench-base:latest', got {first_line!r}")

        # Load tests/task.json & cross-check run file + leaderboard
        vtask = json.loads((tdir / "tests" / "task.json").read_text(encoding="utf-8"))
        ref_run_rel = vtask["reference_run_file"]
        ref_run_path = repo_root / ref_run_rel
        ref_run = json.loads(ref_run_path.read_text(encoding="utf-8"))
        expected_run_hash = ref_run["determinism_hash"]
        lb_entry = lb_by_run_file.get(ref_run_rel)
        expected_lb_hash = lb_entry["determinism_hash"] if lb_entry else None

        # 4. Oracle end-to-end execution + negative tests in isolated temp dir
        oracle_reward = 0.0
        oracle_report: dict[str, Any] = {}
        neg_rewards: dict[str, float] = {}

        with tempfile.TemporaryDirectory(prefix=f"otb_harbor_{task_id}_") as tmp:
            tmp_path = Path(tmp)

            # 4a. Oracle
            sol_oracle = tmp_path / "oracle_solution.json"
            log_oracle = tmp_path / "logs_oracle"
            try:
                _run_oracle(tdir, sol_oracle, repo_root)
                oracle_reward, oracle_report = _run_verifier(
                    tdir, sol_oracle, log_oracle, repo_root, verify_py
                )
            except Exception as exc:
                task_errors.append(f"oracle run error: {exc}")

            if oracle_reward < 0.99:
                task_errors.append(f"oracle reward {oracle_reward} < 0.99 (error={oracle_report.get('error')})")
            if oracle_report.get("deterministic") is not True:
                task_errors.append("oracle double-run determinism flag is not True")

            got_hash = oracle_report.get("determinism_hash", "")
            hash_matches_run = got_hash == expected_run_hash
            hash_matches_lb = (expected_lb_hash is not None) and (got_hash == expected_lb_hash)
            if not SHA256_RE.match(str(got_hash)):
                task_errors.append(f"invalid determinism_hash format: {got_hash!r}")
            if not hash_matches_run:
                task_errors.append(f"hash mismatch vs run JSON: got={got_hash} expected={expected_run_hash}")
            if not hash_matches_lb:
                task_errors.append(f"hash mismatch vs leaderboard.json: got={got_hash} expected={expected_lb_hash}")

            # 4b. Negative test 1: missing solution file
            r_miss, _ = _run_verifier(
                tdir, tmp_path / "does_not_exist.json", tmp_path / "logs_missing", repo_root, verify_py
            )
            neg_rewards["missing_file"] = r_miss
            if r_miss != 0.0:
                task_errors.append(f"negative(missing_file) reward={r_miss} != 0.0")

            # 4c. Negative test 2: syntactically bad JSON
            sol_bad = tmp_path / "bad_json.json"
            sol_bad.write_text("{bad json!!!", encoding="utf-8")
            r_bad, _ = _run_verifier(
                tdir, sol_bad, tmp_path / "logs_bad_json", repo_root, verify_py
            )
            neg_rewards["bad_json"] = r_bad
            if r_bad != 0.0:
                task_errors.append(f"negative(bad_json) reward={r_bad} != 0.0")

            # 4d. Negative test 3: corrupted action payload
            sol_corrupt = tmp_path / "corrupted_action.json"
            sol_corrupt.write_text(
                json.dumps(
                    {
                        "schema_version": "1.0",
                        "game_id": vtask["game_id"],
                        "level_id": vtask["level_id"],
                        "rng_seed": vtask["rng_seed"],
                        "actions": ["__CORRUPTED_INVALID_ACTION__"],
                    }
                ),
                encoding="utf-8",
            )
            r_corrupt, _ = _run_verifier(
                tdir, sol_corrupt, tmp_path / "logs_corrupt", repo_root, verify_py
            )
            neg_rewards["corrupted_action"] = r_corrupt
            if r_corrupt != 0.0:
                task_errors.append(f"negative(corrupted_action) reward={r_corrupt} != 0.0")

        max_neg = max(neg_rewards.values()) if neg_rewards else 0.0
        status = "PASS" if not task_errors else "FAIL"
        if task_errors:
            failures.extend(f"{task_id}: {err}" for err in task_errors)

        row = {
            "task_id": task_id,
            "game_id": vtask["game_id"],
            "level_id": vtask["level_id"],
            "adapter_type": vtask["adapter_type"],
            "size_bytes": total_bytes,
            "size_kb": size_kb,
            "oracle_score": oracle_report.get("final_score"),
            "baseline_score": vtask["baseline_score"],
            "reference_score": vtask["reference_score"],
            "oracle_reward": oracle_reward,
            "negative_rewards": neg_rewards,
            "negative_max_reward": max_neg,
            "deterministic": oracle_report.get("deterministic") is True,
            "hash_match_run": hash_matches_run,
            "hash_match_leaderboard": hash_matches_lb,
            "determinism_hash": oracle_report.get("determinism_hash"),
            "status": status,
            "errors": task_errors,
        }
        results.append(row)
        print(
            f"[{status}] {task_id:28s} | {vtask['adapter_type']:15s} | "
            f"{size_kb:5.2f} KB | oracle={oracle_reward:.4f} | neg_max={max_neg:.4f} | "
            f"hash_ok={hash_matches_run and hash_matches_lb} | score={oracle_report.get('final_score')}"
        )

    total_bytes_all = sum(r["size_bytes"] for r in results)
    max_kb_all = max(r["size_kb"] for r in results)
    summary = {
        "total_tasks": len(results),
        "passed_tasks": sum(1 for r in results if r["status"] == "PASS"),
        "failed_tasks": sum(1 for r in results if r["status"] != "PASS"),
        "total_bytes": total_bytes_all,
        "total_kb": round(total_bytes_all / 1024.0, 2),
        "max_task_kb": max_kb_all,
        "all_under_15kb": all(r["size_bytes"] < MAX_TASK_BYTES for r in results),
        "all_oracle_pass": all(r["oracle_reward"] >= 0.99 for r in results),
        "all_negative_zero": all(r["negative_max_reward"] == 0.0 for r in results),
        "all_hash_match": all(r["hash_match_run"] and r["hash_match_leaderboard"] for r in results),
        "tasks": results,
    }

    if json_out is not None:
        json_out.parent.mkdir(parents=True, exist_ok=True)
        json_out.write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(
        f"\nSUMMARY: {summary['passed_tasks']}/{summary['total_tasks']} PASS | "
        f"total={summary['total_kb']:.2f} KB | max_task={summary['max_task_kb']:.2f} KB | "
        f"all_under_15kb={summary['all_under_15kb']} | all_hash_match={summary['all_hash_match']}"
    )
    if failures:
        print(f"FAILED ({len(failures)} error(s)):", file=sys.stderr)
        for msg in failures:
            print(f"  - {msg}", file=sys.stderr)
        return 1
    return 0


def main(argv: list[str] | None = None) -> int:
    here = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(description="Offline end-to-end validator for TASBench Harbor tasks.")
    parser.add_argument(
        "--harbor-dir",
        default=str(here),
        help="Path to harbor/ directory containing runtime/ and tasks/.",
    )
    parser.add_argument(
        "--repo-root",
        default=os.environ.get("TASBENCH_ROOT") or os.environ.get("OPENTASBENCH_ROOT") or str(here.parent),
        help="Path to TASBench repository root.",
    )
    parser.add_argument(
        "--json-out",
        default=None,
        help="Optional output path for JSON validation report.",
    )
    args = parser.parse_args(argv)
    return validate_suite(
        harbor_dir=Path(args.harbor_dir),
        repo_root=Path(args.repo_root),
        json_out=Path(args.json_out) if args.json_out else None,
    )


if __name__ == "__main__":
    raise SystemExit(main())
