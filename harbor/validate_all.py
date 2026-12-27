#!/usr/bin/env python3
"""Unified structural, cross-manifest, and multi-runner validator for TASBench Harbor v1.0.

Dynamically discovers all `harbor/manifest*.json` files and verifies:
  1. Cross-manifest `task_id` uniqueness (zero duplicates within or across manifests)
     and exact 1:1 parity with subdirectories under `harbor/tasks/`.
  2. Strict task directory hygiene:
     - Exact 8 standard Harbor v1.0 files per task directory
     - Strict `< 15 KB` size limit per task directory (default 15,360 bytes)
     - Zero copied game kernels, adapters, binaries, media, or action tapes
     - 3-line `environment/Dockerfile` starting with `FROM tasbench-base:latest`
     - Valid `task.toml` (schema_version="1.0", unique canary GUID, separate verifier,
       no-network mode, `/app/solution.json` artifact)
     - Valid `environment/task.json`, `environment/baseline.json`, `tests/task.json`
       with existing `reference_run_file` under `--repo-root`
  3. Optional `--run-validators`: dynamically discovers and executes every
     `harbor/validate*.py` runner (excluding `validate_all.py`), emitting a unified
     JSON summary without touching `/tmp` or `/private/tmp`.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time
from collections import Counter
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
    r"^# harbor-canary GUID ([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$",
    re.MULTILINE,
)
SHA256_RE = re.compile(r"^sha256:[0-9a-f]{64}$")

EXPECTED_TASK_FILES = frozenset(
    {
        "task.toml",
        "instruction.md",
        "environment/Dockerfile",
        "environment/task.json",
        "environment/baseline.json",
        "tests/test.sh",
        "tests/task.json",
        "solution/solve.sh",
    }
)

FORBIDDEN_EXTS = frozenset(
    {
        ".py",
        ".js",
        ".mjs",
        ".cjs",
        ".ts",
        ".c",
        ".cpp",
        ".cc",
        ".h",
        ".hpp",
        ".wasm",
        ".html",
        ".css",
        ".o",
        ".so",
        ".dylib",
        ".a",
        ".exe",
        ".bin",
        ".mp4",
        ".webm",
        ".png",
        ".jpg",
        ".jpeg",
        ".zip",
        ".tar",
        ".gz",
    }
)

BINARY_MAGICS = (
    b"\x7fELF",
    b"\xcf\xfa\xed\xfe",
    b"\xfe\xed\xfa\xcf",
    b"\xce\xfa\xed\xfe",
    b"\xfe\xed\xfa\xce",
    b"\xca\xfe\xba\xbe",
)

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


def _has_binary_magic(path: Path) -> bool:
    try:
        with path.open("rb") as fh:
            head = fh.read(4)
        return any(head.startswith(magic) for magic in BINARY_MAGICS)
    except OSError:
        return False


def discover_manifests(harbor_dir: Path) -> list[Path]:
    return sorted(p for p in harbor_dir.glob("manifest*.json") if p.is_file())


def discover_validators(harbor_dir: Path) -> list[Path]:
    return sorted(
        p
        for p in harbor_dir.glob("validate*.py")
        if p.is_file() and p.name != "validate_all.py"
    )


def validate_all(
    harbor_dir: Path,
    repo_root: Path,
    max_task_bytes: int = MAX_TASK_BYTES,
    run_validators: bool = False,
    json_out: Path | None = None,
    work_dir_override: Path | None = None,
) -> int:
    harbor_dir = harbor_dir.resolve()
    repo_root = repo_root.resolve()
    tasks_dir = harbor_dir / "tasks"

    if not harbor_dir.is_dir():
        print(f"ERROR: harbor directory not found: {harbor_dir}", file=sys.stderr)
        return 1
    if not tasks_dir.is_dir():
        print(f"ERROR: tasks directory not found: {tasks_dir}", file=sys.stderr)
        return 1

    manifest_paths = discover_manifests(harbor_dir)
    if not manifest_paths:
        print(f"ERROR: no manifest*.json files found under {harbor_dir}", file=sys.stderr)
        return 1

    manifests_meta: list[dict[str, Any]] = []
    manifest_entries: list[tuple[str, dict[str, Any]]] = []
    seen_task_ids: dict[str, list[str]] = {}
    duplicates: list[dict[str, Any]] = []

    for mpath in manifest_paths:
        mdata = json.loads(mpath.read_text(encoding="utf-8"))
        mtasks = mdata.get("tasks", [])
        manifests_meta.append(
            {
                "file": mpath.name,
                "schema_version": mdata.get("schema_version"),
                "suite_name": mdata.get("suite_name") or mdata.get("suite") or mpath.stem,
                "base_image": mdata.get("base_image"),
                "verifier_entrypoint": mdata.get("verifier_entrypoint", "harbor/runtime/verify.py"),
                "task_count": len(mtasks),
            }
        )
        for entry in mtasks:
            tid = str(entry.get("task_id", "")).strip()
            seen_task_ids.setdefault(tid, []).append(mpath.name)
            manifest_entries.append((mpath.name, entry))

    for tid, sources in sorted(seen_task_ids.items()):
        if not tid or len(sources) > 1:
            duplicates.append({"task_id": tid, "manifests": sources})

    manifest_id_set = {tid for tid in seen_task_ids if tid}
    disk_dirs = {p.name: p for p in sorted(tasks_dir.iterdir()) if p.is_dir()}
    disk_id_set = set(disk_dirs.keys())

    missing_dirs = sorted(manifest_id_set - disk_id_set)
    orphan_dirs = sorted(disk_id_set - manifest_id_set)

    task_rows: list[dict[str, Any]] = []
    failures: list[str] = []
    canary_owners: dict[str, list[str]] = {}

    by_manifest: Counter[str] = Counter()
    by_adapter: Counter[str] = Counter()
    by_portability: Counter[str] = Counter()
    by_family: Counter[str] = Counter()
    unique_games: set[str] = set()

    all_8_files = True
    all_df_ok = True
    all_under_limit = True
    zero_copied_kernels = True
    all_toml_valid = True

    for dup in duplicates:
        failures.append(f"duplicate task_id {dup['task_id']!r} across {dup['manifests']}")
    for oid in orphan_dirs:
        failures.append(f"orphan task directory not listed in any manifest*.json: {oid}")

    processed_tids: set[str] = set()
    for mname, entry in manifest_entries:
        tid = str(entry.get("task_id", "")).strip()
        if tid in processed_tids:
            continue
        processed_tids.add(tid)

        tdir = disk_dirs.get(tid)
        task_errors: list[str] = []
        by_manifest[mname] += 1

        if tdir is None:
            task_errors.append(f"missing task directory under {tasks_dir}")
            failures.append(f"{tid}: missing task directory")
            task_rows.append(
                {
                    "task_id": tid,
                    "manifest": mname,
                    "game_id": None,
                    "level_id": None,
                    "adapter_type": entry.get("adapter_type"),
                    "portability": entry.get("portability") or "portable_cross_platform",
                    "size_bytes": 0,
                    "size_kb": 0.0,
                    "file_count": 0,
                    "status": "FAIL",
                    "errors": task_errors,
                }
            )
            all_8_files = False
            all_df_ok = False
            all_toml_valid = False
            continue

        files = sorted(p for p in tdir.rglob("*") if p.is_file())
        rel_files = {p.relative_to(tdir).as_posix() for p in files}
        missing_files = sorted(EXPECTED_TASK_FILES - rel_files)
        extra_files = sorted(rel_files - EXPECTED_TASK_FILES)
        if missing_files or extra_files or len(files) != len(EXPECTED_TASK_FILES):
            all_8_files = False
            if missing_files:
                task_errors.append(f"missing files: {missing_files}")
            if extra_files:
                task_errors.append(f"unexpected extra files: {extra_files}")

        for fpath in files:
            rel = fpath.relative_to(tdir).as_posix()
            if fpath.suffix.lower() in FORBIDDEN_EXTS:
                zero_copied_kernels = False
                task_errors.append(f"forbidden kernel/media file inside task dir: {rel}")
            if _has_binary_magic(fpath):
                zero_copied_kernels = False
                task_errors.append(f"compiled binary detected inside task dir: {rel}")

        total_bytes = sum(p.stat().st_size for p in files)
        size_kb = round(total_bytes / 1024.0, 2)
        if total_bytes >= max_task_bytes:
            all_under_limit = False
            task_errors.append(f"task dir size {total_bytes} B >= {max_task_bytes} B limit")

        df_path = tdir / "environment" / "Dockerfile"
        if df_path.is_file():
            df_lines = [
                ln.strip()
                for ln in df_path.read_text(encoding="utf-8", errors="replace").splitlines()
                if ln.strip()
            ]
            if len(df_lines) != 3 or df_lines[0] != "FROM tasbench-base:latest":
                all_df_ok = False
                task_errors.append(
                    f"environment/Dockerfile must be 3 non-empty lines starting with "
                    f"'FROM tasbench-base:latest', got {df_lines!r}"
                )
        else:
            all_df_ok = False

        toml_path = tdir / "task.toml"
        if toml_path.is_file():
            toml_text = toml_path.read_text(encoding="utf-8", errors="replace")
            cmatch = CANARY_RE.search(toml_text)
            if cmatch:
                canary_owners.setdefault(cmatch.group(1), []).append(tid)
            else:
                all_toml_valid = False
                task_errors.append("task.toml missing valid harbor-canary GUID")
            try:
                tdata = _load_toml(toml_text)
            except Exception as exc:
                all_toml_valid = False
                task_errors.append(f"task.toml parse error: {exc}")
                tdata = {}
            if tdata.get("schema_version") != "1.0":
                all_toml_valid = False
                task_errors.append(f"task.toml schema_version != '1.0': {tdata.get('schema_version')!r}")
            if "/app/solution.json" not in (tdata.get("artifacts") or []):
                all_toml_valid = False
                task_errors.append("task.toml artifacts missing '/app/solution.json'")
            if tdata.get("verifier", {}).get("environment_mode") != "separate":
                all_toml_valid = False
                task_errors.append("task.toml verifier.environment_mode != 'separate'")
            if tdata.get("environment", {}).get("network_mode") != "no-network":
                all_toml_valid = False
                task_errors.append("task.toml environment.network_mode != 'no-network'")
            if tdata.get("verifier", {}).get("environment", {}).get("network_mode") != "no-network":
                all_toml_valid = False
                task_errors.append("task.toml verifier.environment.network_mode != 'no-network'")
        else:
            all_toml_valid = False

        vtask: dict[str, Any] = {}
        for jrel in ("environment/task.json", "environment/baseline.json", "tests/task.json"):
            jpath = tdir / jrel
            if not jpath.is_file():
                continue
            try:
                jobj = json.loads(jpath.read_text(encoding="utf-8"))
            except Exception as exc:
                task_errors.append(f"{jrel} invalid JSON: {exc}")
                continue
            if isinstance(jobj, dict) and "actions" in jobj:
                zero_copied_kernels = False
                task_errors.append(f"embedded action tape ('actions' key) found in {jrel}")
            if jrel == "tests/task.json" and isinstance(jobj, dict):
                vtask = jobj

        if vtask:
            if vtask.get("task_id") != tid:
                task_errors.append(f"tests/task.json task_id mismatch: {vtask.get('task_id')!r} != {tid!r}")
            ref_rel = vtask.get("reference_run_file")
            if not ref_rel or not (repo_root / ref_rel).is_file():
                task_errors.append(f"missing reference_run_file under repo_root: {ref_rel!r}")
            ref_hash = vtask.get("reference_determinism_hash")
            if ref_hash is not None and not SHA256_RE.match(str(ref_hash)):
                task_errors.append(f"invalid reference_determinism_hash format: {ref_hash!r}")

        test_sh = tdir / "tests" / "test.sh"
        if test_sh.is_file():
            sh_text = test_sh.read_text(encoding="utf-8", errors="replace")
            if "harbor/runtime/" not in sh_text:
                task_errors.append("tests/test.sh does not reference shared harbor/runtime/ verifier")

        game_id = vtask.get("game_id") or entry.get("game_id")
        level_id = vtask.get("level_id") or entry.get("level_id")
        adapter_type = vtask.get("adapter_type") or entry.get("adapter_type") or "unknown"
        portability = (
            vtask.get("portability")
            or entry.get("portability")
            or "portable_cross_platform"
        )
        family = vtask.get("family") or entry.get("family") or adapter_type

        if game_id:
            unique_games.add(str(game_id))
        by_adapter[str(adapter_type)] += 1
        by_portability[str(portability)] += 1
        by_family[str(family)] += 1

        status = "PASS" if not task_errors else "FAIL"
        if task_errors:
            failures.extend(f"{tid}: {err}" for err in task_errors)

        task_rows.append(
            {
                "task_id": tid,
                "manifest": mname,
                "game_id": game_id,
                "level_id": level_id,
                "adapter_type": adapter_type,
                "portability": portability,
                "family": family,
                "size_bytes": total_bytes,
                "size_kb": size_kb,
                "file_count": len(files),
                "status": status,
                "errors": task_errors,
            }
        )

    duplicate_canaries = {
        guid: owners for guid, owners in sorted(canary_owners.items()) if len(owners) > 1
    }
    for guid, owners in duplicate_canaries.items():
        failures.append(f"duplicate harbor-canary GUID {guid} shared by {owners}")

    discovered_validators = discover_validators(harbor_dir)
    validator_results: list[dict[str, Any]] = []
    validators_all_pass = True

    if run_validators:
        if work_dir_override is not None:
            work_root = work_dir_override.resolve()
        elif json_out is not None:
            work_root = (json_out.resolve().parent / f".validate_all_work_{os.getpid()}").resolve()
        else:
            work_root = (harbor_dir / f".validate_all_work_{os.getpid()}").resolve()
        work_root.mkdir(parents=True, exist_ok=True)
        try:
            for vscript in discovered_validators:
                out_file = work_root / f"{vscript.stem}.json"
                cmd = [
                    sys.executable,
                    str(vscript),
                    "--harbor-dir",
                    str(harbor_dir),
                    "--repo-root",
                    str(repo_root),
                    "--json-out",
                    str(out_file),
                ]
                script_text = vscript.read_text(encoding="utf-8", errors="ignore")
                if "--work-dir" in script_text:
                    cmd.extend(["--work-dir", str(work_root / f"{vscript.stem}_work")])
                env = dict(os.environ)
                env["PYTHONDONTWRITEBYTECODE"] = "1"
                t0 = time.monotonic()
                proc = subprocess.run(
                    cmd,
                    env=env,
                    capture_output=True,
                    text=True,
                    check=False,
                )
                elapsed = round(time.monotonic() - t0, 2)
                parsed_summary: dict[str, Any] | None = None
                if out_file.is_file():
                    try:
                        raw = json.loads(out_file.read_text(encoding="utf-8"))
                        parsed_summary = {k: v for k, v in raw.items() if k != "tasks"}
                    except Exception:
                        parsed_summary = None
                passed = proc.returncode == 0
                if not passed:
                    validators_all_pass = False
                    failures.append(f"validator {vscript.name} exited with rc={proc.returncode}")
                validator_results.append(
                    {
                        "script": vscript.name,
                        "returncode": proc.returncode,
                        "passed": passed,
                        "elapsed_s": elapsed,
                        "summary": parsed_summary,
                        "stderr_tail": proc.stderr.strip().splitlines()[-5:] if proc.stderr.strip() else [],
                    }
                )
        finally:
            shutil.rmtree(work_root, ignore_errors=True)

    sizes = [r["size_bytes"] for r in task_rows if r["size_bytes"] > 0]
    total_bytes_all = sum(sizes)
    min_bytes = min(sizes) if sizes else 0
    max_bytes = max(sizes) if sizes else 0
    avg_kb = round((total_bytes_all / len(sizes)) / 1024.0, 2) if sizes else 0.0

    checks = {
        "cross_manifest_unique": len(duplicates) == 0,
        "disk_parity_ok": len(missing_dirs) == 0 and len(orphan_dirs) == 0,
        "all_8_files": all_8_files,
        "all_dockerfile_3line_base": all_df_ok,
        "all_under_15kb": all_under_limit,
        "zero_copied_kernels_or_tapes": zero_copied_kernels,
        "all_toml_valid": all_toml_valid,
        "unique_canaries": len(duplicate_canaries) == 0,
        "validators_passed": validators_all_pass if run_validators else None,
    }

    overall_pass = (
        all(v is True for k, v in checks.items() if k != "validators_passed")
        and (not run_validators or validators_all_pass)
        and len(failures) == 0
    )

    summary = {
        "schema_version": "1.0",
        "status": "PASS" if overall_pass else "FAIL",
        "harbor_dir": str(harbor_dir),
        "repo_root": str(repo_root),
        "max_task_bytes": max_task_bytes,
        "manifests": manifests_meta,
        "totals": {
            "manifests": len(manifests_meta),
            "total_tasks": len(task_rows),
            "unique_task_ids": len(manifest_id_set),
            "unique_game_ids": len(unique_games),
            "disk_task_dirs": len(disk_id_set),
            "passed_tasks": sum(1 for r in task_rows if r["status"] == "PASS"),
            "failed_tasks": sum(1 for r in task_rows if r["status"] != "PASS"),
            "duplicate_task_ids": len(duplicates),
            "orphan_task_dirs": len(orphan_dirs),
            "missing_task_dirs": len(missing_dirs),
            "total_bytes": total_bytes_all,
            "total_kb": round(total_bytes_all / 1024.0, 2),
            "min_task_bytes": min_bytes,
            "min_task_kb": round(min_bytes / 1024.0, 2),
            "max_task_bytes": max_bytes,
            "max_task_kb": round(max_bytes / 1024.0, 2),
            "avg_task_kb": avg_kb,
        },
        "checks": checks,
        "breakdowns": {
            "by_manifest": dict(by_manifest),
            "by_adapter_type": dict(by_adapter.most_common()),
            "by_portability": dict(by_portability.most_common()),
            "by_family": dict(by_family.most_common()),
        },
        "duplicates": duplicates,
        "orphan_dirs": orphan_dirs,
        "missing_dirs": missing_dirs,
        "duplicate_canaries": duplicate_canaries,
        "validators": {
            "executed": run_validators,
            "discovered": [p.name for p in discovered_validators],
            "results": validator_results,
        },
        "failures": failures,
        "tasks": task_rows,
    }

    if json_out is not None:
        json_out.parent.mkdir(parents=True, exist_ok=True)
        json_out.write_text(
            json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )

    print(
        f"[{summary['status']}] Harbor validate_all: "
        f"{summary['totals']['passed_tasks']}/{summary['totals']['total_tasks']} tasks across "
        f"{summary['totals']['manifests']} manifests ({summary['totals']['unique_game_ids']} unique games) | "
        f"size={summary['totals']['total_kb']:.2f} KB "
        f"(min={summary['totals']['min_task_kb']:.2f} KB, max={summary['totals']['max_task_kb']:.2f} KB) | "
        f"unique_ids={checks['cross_manifest_unique']} | parity={checks['disk_parity_ok']} | "
        f"all_8_files={checks['all_8_files']} | under_15kb={checks['all_under_15kb']} | "
        f"zero_kernels={checks['zero_copied_kernels_or_tapes']}"
    )
    for m in manifests_meta:
        print(f"  - {m['file']}: {m['task_count']} tasks ({m['suite_name']})")
    if run_validators:
        for vr in validator_results:
            print(
                f"  - runner {vr['script']}: rc={vr['returncode']} "
                f"passed={vr['passed']} ({vr['elapsed_s']}s)"
            )
    if failures:
        print(f"FAILED ({len(failures)} error(s)):", file=sys.stderr)
        for msg in failures[:40]:
            print(f"  - {msg}", file=sys.stderr)
        if len(failures) > 40:
            print(f"  ... and {len(failures) - 40} more", file=sys.stderr)
        return 1
    return 0


def main(argv: list[str] | None = None) -> int:
    here = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(
        description="Unified structural, cross-manifest, and multi-runner validator for TASBench Harbor."
    )
    parser.add_argument(
        "--harbor-dir",
        default=str(here),
        help="Path to harbor/ directory containing manifest*.json, runtime/, and tasks/.",
    )
    parser.add_argument(
        "--repo-root",
        default=os.environ.get("TASBENCH_ROOT") or os.environ.get("OPENTASBENCH_ROOT") or str(here.parent),
        help="Path to TASBench repository root.",
    )
    parser.add_argument(
        "--max-task-bytes",
        type=int,
        default=MAX_TASK_BYTES,
        help="Strict upper bound in bytes per task directory (default: 15360).",
    )
    parser.add_argument(
        "--run-validators",
        action="store_true",
        help="Also execute all discovered harbor/validate*.py runners (excluding validate_all.py).",
    )
    parser.add_argument(
        "--json-out",
        default=None,
        help="Optional output path for the unified JSON validation summary.",
    )
    parser.add_argument(
        "--work-dir",
        default=None,
        help="Optional non-/tmp scratch directory for --run-validators runner outputs.",
    )
    args = parser.parse_args(argv)
    return validate_all(
        harbor_dir=Path(args.harbor_dir),
        repo_root=Path(args.repo_root),
        max_task_bytes=args.max_task_bytes,
        run_validators=args.run_validators,
        json_out=Path(args.json_out) if args.json_out else None,
        work_dir_override=Path(args.work_dir) if args.work_dir else None,
    )


if __name__ == "__main__":
    raise SystemExit(main())
