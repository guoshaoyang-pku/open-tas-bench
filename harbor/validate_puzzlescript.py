#!/usr/bin/env python3
"""Offline end-to-end validator for the additive PuzzleScript Harbor v1.0 suite.

Runs WITHOUT a Docker daemon and WITHOUT system temp-dir dependencies:
creates a workspace-local scratch directory (cleaned up in `finally`), verifies
the shared vendored MIT PuzzleScript engine integrity, and executes every task's
real `solution/solve.sh` and `tests/test.sh` (invoking `verify_puzzlescript.py`).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

try:
    import tomllib  # Python 3.11+
except ModuleNotFoundError:  # pragma: no cover - Python 3.10 fallback
    try:
        import tomli as tomllib  # type: ignore[no-redef]
    except ModuleNotFoundError:
        tomllib = None  # type: ignore[assignment]


CANARY_RE = re.compile(
    r"^# harbor-canary GUID [0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
    re.MULTILINE,
)
SHA256_RE = re.compile(r"^sha256:[0-9a-f]{64}$")
TMP_PATH_RE = re.compile(r"(?:/private)?/tmp\b")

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

FORBIDDEN_EXTS = {
    ".py", ".js", ".mjs", ".cjs", ".ts", ".c", ".cpp", ".h",
    ".wasm", ".html", ".css", ".o", ".so", ".dylib",
}
MAX_TASK_BYTES = 15 * 1024


def _load_toml(text: str) -> dict[str, Any]:
    if tomllib is not None:
        return tomllib.loads(text)
    root: dict[str, Any] = {}
    cur = root
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("[") and line.endswith("]"):
            sec = line[1:-1].strip()
            cur = root
            for part in sec.split("."):
                cur = cur.setdefault(part.strip(), {})
            continue
        if "=" in line:
            k, v = line.split("=", 1)
            cur[k.strip()] = json.loads(v.strip())
    return root


def _sha256_file(path: Path) -> str:
    return "sha256:" + hashlib.sha256(path.read_bytes()).hexdigest()


def _verify_vendor_dir(vendor_dir: Path) -> tuple[list[str], dict[str, Any]]:
    errors: list[str] = []
    meta: dict[str, Any] = {"vendor_dir": str(vendor_dir)}
    if not vendor_dir.is_dir():
        return [f"missing vendored PuzzleScript directory: {vendor_dir}"], meta

    lic = vendor_dir / "LICENSE"
    prov_path = vendor_dir / "UPSTREAM_PROVENANCE.json"
    if not lic.is_file():
        errors.append(f"missing vendored MIT LICENSE: {lic}")
    if not prov_path.is_file():
        errors.append(f"missing UPSTREAM_PROVENANCE.json: {prov_path}")
        return errors, meta

    prov = json.loads(prov_path.read_text(encoding="utf-8"))
    files_map = prov.get("files", {})
    for rel, info in files_map.items():
        fpath = vendor_dir / rel
        if not fpath.is_file():
            errors.append(f"missing vendored file: {rel}")
            continue
        actual_hash = _sha256_file(fpath)
        if actual_hash != info.get("sha256"):
            errors.append(f"vendored file SHA-256 mismatch for {rel}: {actual_hash} != {info.get('sha256')}")
        text_body = fpath.read_text(encoding="utf-8", errors="ignore")
        if TMP_PATH_RE.search(text_body):
            errors.append(f"forbidden temp-dir reference in vendored file: {rel}")

    total_bytes = sum(p.stat().st_size for p in vendor_dir.rglob("*") if p.is_file())
    meta.update(
        {
            "pinned_commit_sha": prov.get("pinned_commit_sha"),
            "license": prov.get("license"),
            "engine_file_count": prov.get("engine_file_count"),
            "demo_file_count": prov.get("demo_file_count"),
            "engine_bytes": prov.get("engine_bytes"),
            "demo_bytes": prov.get("demo_bytes"),
            "total_vendor_bytes": total_bytes,
            "total_vendor_kb": round(total_bytes / 1024.0, 2),
        }
    )
    return errors, meta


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
    env["PYTHON_BIN"] = sys.executable
    env["PYTHONDONTWRITEBYTECODE"] = "1"

    proc = subprocess.run(
        ["bash", str((task_dir / "tests" / "test.sh").resolve())],
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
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
    env["PYTHON_BIN"] = sys.executable
    env["PYTHONDONTWRITEBYTECODE"] = "1"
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
    manifest_path: Path,
    json_out: Path | None = None,
    work_dir_override: Path | None = None,
) -> int:
    tasks_dir = harbor_dir / "tasks"
    verify_py = harbor_dir / "runtime" / "verify_puzzlescript.py"
    vendor_dir = harbor_dir / "runtime" / "vendor" / "puzzlescript"

    if not manifest_path.exists():
        print(f"ERROR: manifest not found: {manifest_path}", file=sys.stderr)
        return 1
    if not verify_py.exists():
        print(f"ERROR: verify_puzzlescript.py not found: {verify_py}", file=sys.stderr)
        return 1

    runtime_errors, vendor_meta = _verify_vendor_dir(vendor_dir)
    for rname in ("verify_puzzlescript.py", "puzzlescript_replay.mjs"):
        rpath = harbor_dir / "runtime" / rname
        if not rpath.exists():
            runtime_errors.append(f"missing runtime file: {rpath}")
            continue
        rtext = rpath.read_text(encoding="utf-8", errors="ignore")
        if TMP_PATH_RE.search(rtext):
            runtime_errors.append(f"forbidden temp-dir reference in {rname}")

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    manifest_task_ids = [t["task_id"] for t in manifest["tasks"]]

    lb_path = repo_root / "data" / "leaderboard.json"
    lb_data = json.loads(lb_path.read_text(encoding="utf-8"))
    lb_by_run_file = {e["run_file"]: e for e in lb_data.get("entries", [])}

    work_root = (
        work_dir_override.resolve()
        if work_dir_override is not None
        else (harbor_dir / f".validate_puzzlescript_work_{os.getpid()}").resolve()
    )
    work_root.mkdir(parents=True, exist_ok=True)

    results: list[dict[str, Any]] = []
    failures: list[str] = list(runtime_errors)

    try:
        for task_id in manifest_task_ids:
            tdir = tasks_dir / task_id
            task_errors: list[str] = []
            if not task_id.startswith("tasbench-ps-"):
                task_errors.append(f"task_id missing tasbench-ps- prefix: {task_id}")
            if not tdir.is_dir():
                failures.append(f"{task_id}: missing task directory {tdir}")
                results.append({"task_id": task_id, "status": "FAIL", "errors": ["missing task dir"]})
                continue

            # 1. File inventory, < 15 KB cap, zero kernel duplication, zero temp-dir refs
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
                text_body = (tdir / rf).read_text(encoding="utf-8", errors="ignore")
                if TMP_PATH_RE.search(text_body):
                    task_errors.append(f"forbidden temp-dir reference in {rf}")

            total_bytes = sum(p.stat().st_size for p in tdir.rglob("*") if p.is_file())
            size_kb = round(total_bytes / 1024.0, 2)
            if total_bytes >= MAX_TASK_BYTES:
                task_errors.append(f"task folder too large: {total_bytes} bytes (>= {MAX_TASK_BYTES})")

            # 2. task.toml validation via tomllib + canary GUID
            toml_text = (tdir / "task.toml").read_text(encoding="utf-8")
            if not CANARY_RE.search(toml_text):
                task_errors.append("task.toml missing valid harbor-canary GUID")
            try:
                tdata = _load_toml(toml_text)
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

            # 3. 3-line environment/Dockerfile check
            df_lines = [
                ln.strip()
                for ln in (tdir / "environment" / "Dockerfile").read_text(encoding="utf-8").splitlines()
                if ln.strip()
            ]
            if len(df_lines) != 3 or df_lines[0] != "FROM tasbench-base:latest":
                task_errors.append(
                    f"environment/Dockerfile must be 3 lines starting with 'FROM tasbench-base:latest', got {df_lines!r}"
                )

            vtask = json.loads((tdir / "tests" / "task.json").read_text(encoding="utf-8"))
            ref_run_rel = vtask["reference_run_file"]
            ref_run = json.loads((repo_root / ref_run_rel).read_text(encoding="utf-8"))
            expected_run_hash = ref_run["determinism_hash"]
            lb_entry = lb_by_run_file.get(ref_run_rel)
            expected_lb_hash = lb_entry["determinism_hash"] if lb_entry else None

            # 4. Oracle + negative tests inside isolated task scratch subdir
            task_work = work_root / task_id
            task_work.mkdir(parents=True, exist_ok=True)
            oracle_reward = 0.0
            oracle_report: dict[str, Any] = {}
            neg_rewards: dict[str, float] = {}

            try:
                # 4a. Oracle
                sol_oracle = task_work / "oracle_solution.json"
                log_oracle = task_work / "logs_oracle"
                try:
                    _run_oracle(tdir, sol_oracle, repo_root)
                    oracle_reward, oracle_report = _run_verifier(
                        tdir, sol_oracle, log_oracle, repo_root, verify_py
                    )
                except Exception as exc:
                    task_errors.append(f"oracle run error: {exc}")

                if abs(oracle_reward - 1.0) > 1e-6:
                    task_errors.append(
                        f"oracle reward {oracle_reward:.6f} != 1.000000 (error={oracle_report.get('error')})"
                    )
                if oracle_report.get("deterministic") is not True:
                    task_errors.append("oracle double-run determinism flag is not True")
                if oracle_report.get("solved") is not True:
                    task_errors.append("oracle solved flag is not True")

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
                    tdir, task_work / "does_not_exist.json", task_work / "logs_missing",
                    repo_root, verify_py,
                )
                neg_rewards["missing_file"] = r_miss
                if r_miss != 0.0:
                    task_errors.append(f"negative(missing_file) reward={r_miss} != 0.0")

                # 4c. Negative test 2: syntactically bad JSON
                sol_bad = task_work / "bad_json.json"
                sol_bad.write_text("{bad json!!!", encoding="utf-8")
                r_bad, _ = _run_verifier(
                    tdir, sol_bad, task_work / "logs_bad_json",
                    repo_root, verify_py,
                )
                neg_rewards["bad_json"] = r_bad
                if r_bad != 0.0:
                    task_errors.append(f"negative(bad_json) reward={r_bad} != 0.0")

                # 4d. Negative test 3: corrupted action payload
                sol_corrupt = task_work / "corrupted_action.json"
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
                    tdir, sol_corrupt, task_work / "logs_corrupt",
                    repo_root, verify_py,
                )
                neg_rewards["corrupted_action"] = r_corrupt
                if r_corrupt != 0.0:
                    task_errors.append(f"negative(corrupted_action) reward={r_corrupt} != 0.0")

                # 4e. Negative test 4: empty action array (no free-pass on empty tape)
                sol_empty = task_work / "empty_actions.json"
                sol_empty.write_text(
                    json.dumps(
                        {
                            "schema_version": "1.0",
                            "game_id": vtask["game_id"],
                            "level_id": vtask["level_id"],
                            "rng_seed": vtask["rng_seed"],
                            "actions": [],
                        }
                    ),
                    encoding="utf-8",
                )
                r_empty, _ = _run_verifier(
                    tdir, sol_empty, task_work / "logs_empty",
                    repo_root, verify_py,
                )
                neg_rewards["empty_actions"] = r_empty
                if r_empty != 0.0:
                    task_errors.append(f"negative(empty_actions) reward={r_empty} != 0.0")
            finally:
                shutil.rmtree(task_work, ignore_errors=True)

            max_neg = max(neg_rewards.values()) if neg_rewards else 0.0
            status = "PASS" if not task_errors else "FAIL"
            if task_errors:
                failures.extend(f"{task_id}: {err}" for err in task_errors)

            row = {
                "task_id": task_id,
                "family": vtask.get("family"),
                "game_id": vtask["game_id"],
                "level_id": vtask["level_id"],
                "demo_file": vtask.get("demo_file"),
                "level_index": vtask.get("level_index"),
                "adapter_type": vtask["adapter_type"],
                "size_bytes": total_bytes,
                "size_kb": size_kb,
                "oracle_score": oracle_report.get("final_score"),
                "oracle_moves": oracle_report.get("frames_or_moves"),
                "baseline_score": vtask["baseline_score"],
                "reference_score": vtask["reference_score"],
                "oracle_reward": oracle_reward,
                "negative_rewards": neg_rewards,
                "negative_max_reward": max_neg,
                "deterministic": oracle_report.get("deterministic") is True,
                "solved": oracle_report.get("solved") is True,
                "hash_match_run": hash_matches_run,
                "hash_match_leaderboard": hash_matches_lb,
                "determinism_hash": oracle_report.get("determinism_hash"),
                "status": status,
                "errors": task_errors,
            }
            results.append(row)
            print(
                f"[{status}] {task_id:42s} | {size_kb:5.2f} KB | "
                f"oracle={oracle_reward:.6f} | neg_max={max_neg:.6f} | "
                f"hash_ok={hash_matches_run and hash_matches_lb} | moves={oracle_report.get('frames_or_moves')}",
                flush=True,
            )
    finally:
        shutil.rmtree(work_root, ignore_errors=True)

    total_bytes_all = sum(r.get("size_bytes", 0) for r in results)
    max_kb_all = max((r.get("size_kb", 0.0) for r in results), default=0.0)
    min_kb_all = min((r.get("size_kb", 0.0) for r in results), default=0.0)
    unique_games = sorted({r["game_id"] for r in results if "game_id" in r})
    summary = {
        "suite": "harbor-puzzlescript-v1",
        "vendor": vendor_meta,
        "total_tasks": len(results),
        "unique_game_ids": len(unique_games),
        "passed_tasks": sum(1 for r in results if r["status"] == "PASS"),
        "failed_tasks": sum(1 for r in results if r["status"] != "PASS"),
        "runtime_errors": runtime_errors,
        "total_bytes": total_bytes_all,
        "total_kb": round(total_bytes_all / 1024.0, 2),
        "min_task_kb": min_kb_all,
        "max_task_kb": max_kb_all,
        "all_under_15kb": all(r.get("size_bytes", MAX_TASK_BYTES) < MAX_TASK_BYTES for r in results),
        "all_oracle_exact_one": all(abs(r.get("oracle_reward", 0.0) - 1.0) <= 1e-6 for r in results),
        "all_negative_zero": all(r.get("negative_max_reward", 1.0) == 0.0 for r in results),
        "all_deterministic": all(r.get("deterministic") is True for r in results),
        "all_hash_match": all(r.get("hash_match_run") and r.get("hash_match_leaderboard") for r in results),
        "tasks": results,
    }

    if json_out is not None:
        json_out.parent.mkdir(parents=True, exist_ok=True)
        json_out.write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(
        f"\nSUMMARY: {summary['passed_tasks']}/{summary['total_tasks']} PASS "
        f"({summary['unique_game_ids']} unique game_ids) | "
        f"vendor={vendor_meta.get('total_vendor_kb', 0.0):.2f} KB | "
        f"tasks_total={summary['total_kb']:.2f} KB | min={min_kb_all:.2f} KB | max={max_kb_all:.2f} KB | "
        f"all_under_15kb={summary['all_under_15kb']} | all_oracle_1.0={summary['all_oracle_exact_one']} | "
        f"all_neg_0.0={summary['all_negative_zero']} | all_hash_match={summary['all_hash_match']}"
    )
    if failures:
        print(f"FAILED ({len(failures)} error(s)):", file=sys.stderr)
        for msg in failures:
            print(f"  - {msg}", file=sys.stderr)
        return 1
    return 0


def main(argv: list[str] | None = None) -> int:
    here = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(
        description="Offline end-to-end validator for vendored PuzzleScript Harbor tasks."
    )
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
        "--manifest",
        default=str(here / "manifest_puzzlescript.json"),
        help="Path to harbor/manifest_puzzlescript.json.",
    )
    parser.add_argument(
        "--json-out",
        default=None,
        help="Optional output path for JSON validation report.",
    )
    parser.add_argument(
        "--work-dir",
        default=None,
        help="Optional local scratch work directory (cleaned up automatically).",
    )
    args = parser.parse_args(argv)
    return validate_suite(
        harbor_dir=Path(args.harbor_dir),
        repo_root=Path(args.repo_root),
        manifest_path=Path(args.manifest),
        json_out=Path(args.json_out) if args.json_out else None,
        work_dir_override=Path(args.work_dir) if args.work_dir else None,
    )


if __name__ == "__main__":
    raise SystemExit(main())
