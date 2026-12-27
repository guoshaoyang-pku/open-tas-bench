#!/usr/bin/env python3
"""Comprehensive unittest suite for the TASBench Harbor v1.0 benchmark.

Verifies:
  1. Anti-leakage across ALL tasks in `harbor/manifest*.json`:
     - No task's `instruction.md`, `task.toml`, or `environment/Dockerfile`
       contains oracle action sequences, `submissions/runs/` paths,
       reference_run filenames, or cross-task canary GUID leaks.
     - No task's `environment/task.json` or `environment/baseline.json` exposes
       `actions`, `reference_run_file`, or `reference_determinism_hash`.
     - `harbor/base/Dockerfile` excludes `submissions/runs/` from agent images.
     - Every task enforces `verifier.environment_mode = "separate"` and
       `network_mode = "no-network"`.
  2. Shared-kernel invariants across ALL tasks:
     - Cross-manifest `task_id` uniqueness and 1:1 disk parity under `harbor/tasks/`.
     - Every task dir `< 15 KB`, exact 8 files, 3-line `FROM tasbench-base:latest`
       Dockerfile, zero duplicated kernels/binaries/tapes.
  3. End-to-end `harbor/eval_runner.py` smoke tests:
     - `noop` -> `0.0`
     - `oracle` -> `1.0` (deterministic)
     - `baseline` separation (`< 1.0`) where a distinct `baseline_run` with
       `baseline_score != reference_score` exists
     - `cmd:<command>` isolation (verifying `submissions/runs/` is never exposed)
     - `--suite` partitioning & `--limit`
  4. `scripts/build_harbor_page.py` determinism check:
     - Two consecutive runs produce identical `harbor.html` and `harbor-index.json`.

All scratch files are written inside a repo-local directory (cleaned up in
`tearDownClass` / `finally`) with zero `/tmp` or `/private/tmp` writes.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import unittest
from pathlib import Path
from typing import Any

try:
    import tomllib  # Python 3.11+
except ModuleNotFoundError:  # pragma: no cover
    try:
        import tomli as tomllib  # type: ignore[no-redef]
    except ModuleNotFoundError:
        tomllib = None  # type: ignore[assignment]


REPO_ROOT = Path(__file__).resolve().parent.parent
HARBOR_DIR = REPO_ROOT / "harbor"
TASKS_DIR = HARBOR_DIR / "tasks"

CANARY_LINE_RE = re.compile(
    r"^# harbor-canary GUID ([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$",
    re.MULTILINE,
)
ANY_GUID_RE = re.compile(
    r"\b([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b"
)
ISO_TIMESTAMP_RE = re.compile(
    r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})"
)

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


def _discover_all_manifest_tasks() -> list[tuple[str, dict[str, Any]]]:
    manifests = sorted(p for p in HARBOR_DIR.glob("manifest*.json") if p.is_file())
    rows: list[tuple[str, dict[str, Any]]] = []
    for mp in manifests:
        data = json.loads(mp.read_text(encoding="utf-8"))
        for entry in data.get("tasks", []):
            rows.append((mp.name, entry))
    return rows


def _make_work_dir(tag: str) -> Path:
    base_env = os.environ.get("HARBOR_TEST_WORKDIR")
    base = Path(base_env).resolve() if base_env else REPO_ROOT
    wdir = base / f".harbor_suite_test_{tag}_{os.getpid()}"
    wdir.mkdir(parents=True, exist_ok=True)
    return wdir


class TestHarborAntiLeakage(unittest.TestCase):
    """Anti-leakage audit across harbor/base/Dockerfile and all manifest*.json tasks."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.manifest_tasks = _discover_all_manifest_tasks()
        assert cls.manifest_tasks, "Expected at least one task in harbor/manifest*.json"

    def test_base_dockerfile_excludes_submissions_runs(self) -> None:
        dockerfile = HARBOR_DIR / "base" / "Dockerfile"
        self.assertTrue(dockerfile.is_file(), f"Missing {dockerfile}")
        lines = dockerfile.read_text(encoding="utf-8").splitlines()

        copied_sources: list[str] = []
        for raw in lines:
            stripped = raw.strip()
            if not stripped or stripped.startswith("#"):
                continue
            upper = stripped.upper()
            if upper.startswith(("COPY ", "ADD ")):
                tokens = stripped.split()
                args = [t for t in tokens[1:] if not t.startswith("--")]
                if len(args) >= 2:
                    copied_sources.extend(args[:-1])

        for src in copied_sources:
            norm = src.strip("./")
            self.assertNotEqual(
                src.strip(),
                ".",
                "harbor/base/Dockerfile must not COPY '.' (would sweep in submissions/runs/)",
            )
            self.assertFalse(
                norm == "submissions" or norm.startswith("submissions/"),
                f"harbor/base/Dockerfile must NOT copy {src!r} into agent image",
            )
        for required in ("harness", "data", "scripts", "harbor"):
            self.assertIn(
                required,
                copied_sources,
                f"harbor/base/Dockerfile missing shared COPY for {required!r}",
            )

    def test_unique_canaries_and_no_cross_task_canary_leaks(self) -> None:
        canary_owners: dict[str, list[str]] = {}
        task_canaries: dict[str, str] = {}

        for _mname, entry in self.manifest_tasks:
            tid = str(entry["task_id"])
            toml_text = (TASKS_DIR / tid / "task.toml").read_text(encoding="utf-8")
            m = CANARY_LINE_RE.search(toml_text)
            self.assertIsNotNone(m, f"{tid}/task.toml missing valid harbor-canary GUID line")
            assert m is not None
            guid = m.group(1)
            task_canaries[tid] = guid
            canary_owners.setdefault(guid, []).append(tid)

        duplicates = {g: owners for g, owners in canary_owners.items() if len(owners) > 1}
        self.assertEqual(duplicates, {}, f"Duplicate canary GUIDs found: {duplicates}")

        guid_to_owner = {g: owners[0] for g, owners in canary_owners.items()}
        leaks: list[str] = []
        for _mname, entry in self.manifest_tasks:
            tid = str(entry["task_id"])
            tdir = TASKS_DIR / tid
            for rel in ("instruction.md", "task.toml", "environment/Dockerfile"):
                text = (tdir / rel).read_text(encoding="utf-8")
                for found_guid in ANY_GUID_RE.findall(text):
                    owner = guid_to_owner.get(found_guid)
                    if owner is not None and owner != tid:
                        leaks.append(f"{tid}/{rel} contains canary GUID of {owner}: {found_guid}")
        self.assertEqual(leaks, [], f"Cross-task canary GUID leaks detected: {leaks[:10]}")

    def test_no_oracle_action_sequence_or_submission_leaks(self) -> None:
        leaks: list[str] = []
        for _mname, entry in self.manifest_tasks:
            tid = str(entry["task_id"])
            tdir = TASKS_DIR / tid

            # 1. Agent-mounted JSON files must never contain secret keys or action tapes.
            for jrel in ("environment/task.json", "environment/baseline.json"):
                jobj = json.loads((tdir / jrel).read_text(encoding="utf-8"))
                for forbidden_key in (
                    "actions",
                    "reference_run_file",
                    "reference_determinism_hash",
                ):
                    if forbidden_key in jobj:
                        leaks.append(f"{tid}/{jrel} contains forbidden key {forbidden_key!r}")

            # 2. Build non-trivial oracle action sequence probes from reference_run.
            ref_rel = entry.get("reference_run")
            probes: list[str] = []
            ref_filename = ""
            if ref_rel:
                ref_path = REPO_ROOT / ref_rel
                self.assertTrue(ref_path.is_file(), f"{tid}: missing reference_run {ref_rel}")
                ref_filename = ref_path.name
                ref_data = json.loads(ref_path.read_text(encoding="utf-8"))
                actions = ref_data.get("actions", [])
                if isinstance(actions, list) and len(actions) >= 3:
                    compact = json.dumps(actions, separators=(",", ":"), ensure_ascii=False)
                    spaced = json.dumps(actions, ensure_ascii=False)
                    if len(compact) >= 16:
                        probes.append(compact[:64])
                    if len(spaced) >= 16:
                        probes.append(spaced[:64])
                if isinstance(actions, list) and len(actions) >= 8:
                    slice_compact = json.dumps(
                        actions[:8], separators=(",", ":"), ensure_ascii=False
                    )[1:-1]
                    if len(slice_compact) >= 20:
                        probes.append(slice_compact)

            # 3. Inspect agent-facing files for paths, reference filenames, or oracle actions.
            for rel in ("instruction.md", "task.toml", "environment/Dockerfile"):
                text = (tdir / rel).read_text(encoding="utf-8")
                if "submissions/runs" in text or "submissions\\runs" in text:
                    leaks.append(f"{tid}/{rel} references submissions/runs")
                if ref_filename and ref_filename in text:
                    leaks.append(f"{tid}/{rel} references oracle filename {ref_filename!r}")
                for probe in probes:
                    if probe in text:
                        leaks.append(f"{tid}/{rel} contains oracle action sequence snippet")
                        break

        self.assertEqual(leaks, [], f"Oracle leakage detected ({len(leaks)}): {leaks[:10]}")

    def test_verifier_isolation_and_no_network_policy(self) -> None:
        violations: list[str] = []
        for _mname, entry in self.manifest_tasks:
            tid = str(entry["task_id"])
            tdata = _load_toml((TASKS_DIR / tid / "task.toml").read_text(encoding="utf-8"))
            if tdata.get("schema_version") != "1.0":
                violations.append(f"{tid}: schema_version != '1.0'")
            if "/app/solution.json" not in (tdata.get("artifacts") or []):
                violations.append(f"{tid}: missing '/app/solution.json' artifact")
            if tdata.get("verifier", {}).get("environment_mode") != "separate":
                violations.append(f"{tid}: verifier.environment_mode != 'separate'")
            if tdata.get("environment", {}).get("network_mode") != "no-network":
                violations.append(f"{tid}: environment.network_mode != 'no-network'")
            if tdata.get("verifier", {}).get("environment", {}).get("network_mode") != "no-network":
                violations.append(f"{tid}: verifier.environment.network_mode != 'no-network'")
        self.assertEqual(violations, [], f"Policy violations: {violations[:10]}")


class TestHarborSharedKernelInvariants(unittest.TestCase):
    """Shared-kernel invariants: <15 KB, 8 files, 3-line base Dockerfile, zero duplication."""

    def test_cross_manifest_uniqueness_and_disk_parity(self) -> None:
        rows = _discover_all_manifest_tasks()
        self.assertGreater(len(rows), 0)

        seen: dict[str, list[str]] = {}
        for mname, entry in rows:
            tid = str(entry.get("task_id", "")).strip()
            self.assertTrue(tid, f"Empty task_id in {mname}")
            seen.setdefault(tid, []).append(mname)

        dups = {tid: ms for tid, ms in seen.items() if len(ms) > 1}
        self.assertEqual(dups, {}, f"Duplicate task_ids across manifests: {dups}")

        disk_ids = {p.name for p in TASKS_DIR.iterdir() if p.is_dir()}
        manifest_ids = set(seen.keys())
        self.assertEqual(
            sorted(manifest_ids - disk_ids),
            [],
            "Tasks listed in manifest*.json but missing on disk",
        )
        self.assertEqual(
            sorted(disk_ids - manifest_ids),
            [],
            "Orphan task directories on disk not listed in any manifest*.json",
        )

    def test_every_task_dir_size_files_dockerfile_and_zero_duplication(self) -> None:
        rows = _discover_all_manifest_tasks()
        errors: list[str] = []

        for _mname, entry in rows:
            tid = str(entry["task_id"])
            tdir = TASKS_DIR / tid
            files = sorted(p for p in tdir.rglob("*") if p.is_file())
            rel_files = {p.relative_to(tdir).as_posix() for p in files}

            if rel_files != EXPECTED_TASK_FILES or len(files) != 8:
                errors.append(
                    f"{tid}: expected exact 8 Harbor files, got {len(files)} "
                    f"(missing={sorted(EXPECTED_TASK_FILES - rel_files)}, "
                    f"extra={sorted(rel_files - EXPECTED_TASK_FILES)})"
                )

            total_bytes = sum(p.stat().st_size for p in files)
            if total_bytes >= MAX_TASK_BYTES:
                errors.append(f"{tid}: size {total_bytes} B >= {MAX_TASK_BYTES} B (<15 KB cap)")

            df_lines = [
                ln.strip()
                for ln in (tdir / "environment" / "Dockerfile").read_text(encoding="utf-8").splitlines()
                if ln.strip()
            ]
            if len(df_lines) != 3 or df_lines[0] != "FROM tasbench-base:latest":
                errors.append(
                    f"{tid}: Dockerfile must be 3 lines starting with FROM tasbench-base:latest"
                )

            for fpath in files:
                rel = fpath.relative_to(tdir).as_posix()
                if fpath.suffix.lower() in FORBIDDEN_EXTS:
                    errors.append(f"{tid}: forbidden kernel/media file {rel}")
                if _has_binary_magic(fpath):
                    errors.append(f"{tid}: compiled binary detected at {rel}")

            for jrel in ("environment/task.json", "environment/baseline.json", "tests/task.json"):
                jobj = json.loads((tdir / jrel).read_text(encoding="utf-8"))
                if isinstance(jobj, dict) and "actions" in jobj:
                    errors.append(f"{tid}: embedded action tape in {jrel}")

            test_sh = (tdir / "tests" / "test.sh").read_text(encoding="utf-8")
            if "harbor/runtime/" not in test_sh:
                errors.append(f"{tid}: tests/test.sh does not delegate to harbor/runtime/")

        self.assertEqual(errors, [], f"Shared-kernel invariant failures ({len(errors)}): {errors[:15]}")


class TestHarborEvalRunnerSmoke(unittest.TestCase):
    """End-to-end smoke tests for harbor/eval_runner.py."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.work_root = _make_work_dir("eval_smoke")
        cls.eval_script = HARBOR_DIR / "eval_runner.py"
        assert cls.eval_script.is_file(), f"Missing {cls.eval_script}"

        rows = _discover_all_manifest_tasks()
        cls.py_task: str | None = None
        cls.js_task: str | None = None

        preferred_py = "tasbench-2048-standard"
        preferred_js = "tasbench-js-2048-standard"
        by_id = {str(e["task_id"]): e for _, e in rows}

        def _good_separation(tid: str) -> bool:
            e = by_id.get(tid)
            if not e:
                return False
            br = e.get("baseline_run")
            rr = e.get("reference_run")
            if not br or br == rr:
                return False
            vt = json.loads((TASKS_DIR / tid / "tests" / "task.json").read_text(encoding="utf-8"))
            return abs(float(vt["reference_score"]) - float(vt["baseline_score"])) > 1e-6

        if _good_separation(preferred_py):
            cls.py_task = preferred_py
        if _good_separation(preferred_js):
            cls.js_task = preferred_js

        for _mname, e in rows:
            tid = str(e["task_id"])
            atype = str(e.get("adapter_type", ""))
            if cls.py_task is None and atype.startswith("python") and _good_separation(tid):
                cls.py_task = tid
            if cls.js_task is None and atype.startswith("js") and _good_separation(tid):
                cls.js_task = tid
            if cls.py_task and cls.js_task:
                break

        assert cls.py_task is not None, "Could not find a Python smoke task with distinct baseline"
        assert cls.js_task is not None, "Could not find a JS smoke task with distinct baseline"
        cls.smoke_tasks = [cls.py_task, cls.js_task]

    @classmethod
    def tearDownClass(cls) -> None:
        shutil.rmtree(cls.work_root, ignore_errors=True)

    def _run_eval(self, extra_args: list[str]) -> tuple[subprocess.CompletedProcess[str], Path, Path]:
        run_dir = self.work_root / f"run_{self._testMethodName}"
        run_dir.mkdir(parents=True, exist_ok=True)
        out_json = run_dir / "report.json"
        out_md = run_dir / "report.md"
        work_sub = run_dir / "work"

        cmd = [
            sys.executable,
            "-B",
            str(self.eval_script),
            "--harbor-dir",
            str(HARBOR_DIR),
            "--repo-root",
            str(REPO_ROOT),
            "--work-dir",
            str(work_sub),
            "--out",
            str(out_json),
            "--markdown",
            str(out_md),
            "--timeout",
            "60",
            *extra_args,
        ]
        env = dict(os.environ)
        env["PYTHONDONTWRITEBYTECODE"] = "1"
        env["TMPDIR"] = str(run_dir)
        proc = subprocess.run(cmd, env=env, capture_output=True, text=True, check=False)
        return proc, out_json, out_md

    def test_noop_scores_zero(self) -> None:
        proc, out_json, out_md = self._run_eval(
            ["--agent", "noop", "--task", ",".join(self.smoke_tasks)]
        )
        self.assertEqual(proc.returncode, 0, f"stderr={proc.stderr}")
        report = json.loads(out_json.read_text(encoding="utf-8"))
        md = out_md.read_text(encoding="utf-8")

        self.assertEqual(report["summary"]["evaluated_tasks"], len(self.smoke_tasks))
        self.assertEqual(report["summary"]["passed_tasks"], 0)
        self.assertEqual(report["summary"]["mean_reward"], 0.0)
        self.assertEqual(report["summary"]["nonzero_reward_count"], 0)
        for row in report["tasks"]:
            self.assertEqual(row["reward"], 0.0)
            self.assertFalse(row["passed"])
        self.assertIn("Per-Runtime Breakdown", md)
        self.assertIn("Per-Category Breakdown", md)

    def test_oracle_scores_one(self) -> None:
        proc, out_json, out_md = self._run_eval(
            ["--agent", "oracle", "--task", ",".join(self.smoke_tasks)]
        )
        self.assertEqual(proc.returncode, 0, f"stderr={proc.stderr}")
        report = json.loads(out_json.read_text(encoding="utf-8"))
        self.assertTrue(out_md.is_file())

        self.assertEqual(report["summary"]["evaluated_tasks"], len(self.smoke_tasks))
        self.assertEqual(report["summary"]["passed_tasks"], len(self.smoke_tasks))
        self.assertEqual(report["summary"]["pass_at_1"], 1.0)
        self.assertAlmostEqual(report["summary"]["mean_reward"], 1.0, places=6)
        for row in report["tasks"]:
            self.assertTrue(row["deterministic"], f"{row['task_id']} not deterministic: {row}")
            self.assertAlmostEqual(row["reward"], 1.0, places=6)
            self.assertTrue(row["passed"])

    def test_baseline_separation(self) -> None:
        proc, out_json, _ = self._run_eval(
            ["--agent", "baseline", "--task", ",".join(self.smoke_tasks)]
        )
        self.assertEqual(proc.returncode, 0, f"stderr={proc.stderr}")
        report = json.loads(out_json.read_text(encoding="utf-8"))

        self.assertEqual(report["summary"]["evaluated_tasks"], len(self.smoke_tasks))
        self.assertLess(report["summary"]["mean_reward"], 1.0)
        for row in report["tasks"]:
            self.assertTrue(row["deterministic"], f"Baseline replay failed on {row['task_id']}: {row}")
            self.assertGreaterEqual(row["reward"], 0.0)
            self.assertLess(row["reward"], 1.0, f"Expected baseline < 1.0 on {row['task_id']}")

    def test_cmd_agent_isolation_never_exposes_submissions_runs(self) -> None:
        probe_cmd = (
            'test ! -e "$TASBENCH_ROOT/submissions" && test ! -e "$OPENTASBENCH_ROOT/submissions" && '
            'test ! -e "$TASBENCH_ROOT/submissions/runs" && test ! -e "$OPENTASBENCH_ROOT/submissions/runs" && '
            'test -f "$HARBOR_TASK_JSON" && '
            '! grep -q "reference_run_file" "$HARBOR_TASK_JSON"'
        )
        proc, out_json, _ = self._run_eval(
            ["--agent", f"cmd:{probe_cmd}", "--task", self.py_task]
        )
        self.assertEqual(proc.returncode, 0, f"stderr={proc.stderr}")
        report = json.loads(out_json.read_text(encoding="utf-8"))
        row = report["tasks"][0]
        self.assertEqual(
            row["agent_returncode"],
            0,
            f"Sandbox anti-leakage probe failed inside cmd agent: {row['agent_error']}",
        )
        self.assertEqual(row["reward"], 0.0)

    def test_suite_filtering_and_limit(self) -> None:
        sys.path.insert(0, str(HARBOR_DIR))
        try:
            import eval_runner  # type: ignore[import-not-found]

            _, all_tasks = eval_runner.discover_tasks(HARBOR_DIR)
            py = eval_runner.select_tasks(all_tasks, suite="python")
            js = eval_runner.select_tasks(all_tasks, suite="js")
            nc = eval_runner.select_tasks(all_tasks, suite="native_c")
            port = eval_runner.select_tasks(all_tasks, suite="portable")
            limited = eval_runner.select_tasks(all_tasks, suite="all", limit=2)

            self.assertEqual(len(py) + len(js) + len(nc), len(all_tasks))
            self.assertGreater(len(port), 0)
            self.assertLessEqual(len(port), len(all_tasks))
            self.assertEqual(len(limited), 2)
        finally:
            if str(HARBOR_DIR) in sys.path:
                sys.path.remove(str(HARBOR_DIR))


class TestBuildHarborPageDeterminism(unittest.TestCase):
    """Verify scripts/build_harbor_page.py emits identical outputs across consecutive runs."""

    def test_build_harbor_page_two_runs_identical(self) -> None:
        work_root = _make_work_dir("build_det")
        try:
            out1 = work_root / "run1"
            out2 = work_root / "run2"
            script = REPO_ROOT / "scripts" / "build_harbor_page.py"
            self.assertTrue(script.is_file(), f"Missing {script}")

            env = dict(os.environ)
            env["PYTHONDONTWRITEBYTECODE"] = "1"
            env["TMPDIR"] = str(work_root)

            for out_dir in (out1, out2):
                proc = subprocess.run(
                    [
                        sys.executable,
                        "-B",
                        str(script),
                        "--repo-root",
                        str(REPO_ROOT),
                        "--harbor-dir",
                        str(HARBOR_DIR),
                        "--out-dir",
                        str(out_dir),
                    ],
                    env=env,
                    capture_output=True,
                    text=True,
                    check=False,
                )
                self.assertEqual(proc.returncode, 0, f"build_harbor_page failed: {proc.stderr}")

            html1 = (out1 / "harbor.html").read_text(encoding="utf-8")
            html2 = (out2 / "harbor.html").read_text(encoding="utf-8")
            idx1 = (out1 / "harbor-index.json").read_text(encoding="utf-8")
            idx2 = (out2 / "harbor-index.json").read_text(encoding="utf-8")

            norm_html1 = ISO_TIMESTAMP_RE.sub("<TS>", html1)
            norm_html2 = ISO_TIMESTAMP_RE.sub("<TS>", html2)
            norm_idx1 = ISO_TIMESTAMP_RE.sub("<TS>", idx1)
            norm_idx2 = ISO_TIMESTAMP_RE.sub("<TS>", idx2)

            self.assertEqual(norm_html1, norm_html2, "harbor.html differs across two builds")
            self.assertEqual(norm_idx1, norm_idx2, "harbor-index.json differs across two builds")
            self.assertEqual(html1, html2, "Raw harbor.html bytes differ across two builds")
            self.assertEqual(idx1, idx2, "Raw harbor-index.json bytes differ across two builds")
        finally:
            shutil.rmtree(work_root, ignore_errors=True)


class TestCausalPausePlanProtocol(unittest.TestCase):
    """Verify history-only observability, timed macro pausing, seed lock, and retry logs."""

    def _make_session(self, seed_modifiable: bool = False):
        if str(REPO_ROOT) not in sys.path:
            sys.path.insert(0, str(REPO_ROOT))
        from harbor.runtime.causal_session import (
            CausalPausePlanSession,
            PvZRhythmCausalAdapter,
        )

        adapter = PvZRhythmCausalAdapter(level_id="pe_p6_cycle", rng_seed=42)
        return CausalPausePlanSession(adapter=adapter, seed_modifiable=seed_modifiable)

    def test_history_only_no_future_leakage(self) -> None:
        sess = self._make_session(seed_modifiable=False)
        # Wave 0 spawns at tick 420; at tick 200 zero waves should be visible.
        obs_early = sess.execute_timed_actions([], pause_at_tick=200)
        self.assertEqual(obs_early["tick"], 200)
        self.assertEqual(obs_early["observed_waves"], [])
        self.assertEqual(obs_early["total_spawned_so_far"], 0)
        # Verify entire history contains zero future wave records.
        for snap in sess.get_history():
            for w in snap["observed_waves"]:
                self.assertLessEqual(w["spawn_tick"], snap["tick"])
        # Advance past wave 0 (tick 420) but before wave 1 (tick 1021).
        obs_w0 = sess.execute_timed_actions([], pause_at_tick=500)
        self.assertEqual(len(obs_w0["observed_waves"]), 1)
        self.assertEqual(obs_w0["observed_waves"][0]["wave_index"], 0)
        self.assertGreater(obs_w0["total_spawned_so_far"], 0)
        # Ensure mutating returned history does not affect internal state.
        h = sess.get_history()
        h[0]["observed_waves"].append({"wave_index": 99})
        self.assertEqual(sess.get_history()[0]["observed_waves"], [])

    def test_pause_and_timed_macro_execution(self) -> None:
        sess1 = self._make_session()
        sess2 = self._make_session()
        macro = [
            {"tick": 120, "action": {"action": "cob", "row": 2, "col": 7.5, "wave_index": 0}},
            {"tick": 260, "action": {"action": "cob", "row": 1, "col": 7.0, "wave_index": 0}},
        ]
        # Session 1 runs in two pauses; Session 2 runs in one window.
        sess1.execute_timed_actions([macro[0]], pause_at_tick=200)
        self.assertEqual(sess1.current_tick(), 200)
        obs1 = sess1.execute_timed_actions([macro[1]], pause_at_tick=600)
        obs2 = sess2.execute_timed_actions(macro, pause_at_tick=600)
        self.assertEqual(obs1["tick"], 600)
        self.assertEqual(obs1, obs2)
        self.assertEqual(sess1.adapter.state_hash(), sess2.adapter.state_hash())
        # Reject action outside causal execution window.
        with self.assertRaises(ValueError):
            sess1.execute_timed_actions(
                [{"tick": 100, "action": {"action": "cob", "row": 0, "col": 7.0}}],
                pause_at_tick=700,
            )

    def test_retry_tracking_and_seed_lock(self) -> None:
        sess = self._make_session(seed_modifiable=False)
        with self.assertRaises(PermissionError):
            sess.set_seed(99)
        sess.execute_timed_actions([], pause_at_tick=300)
        obs_reset = sess.retry()
        self.assertEqual(obs_reset["tick"], 0)
        sess.execute_timed_actions([], pause_at_tick=450)
        receipt = sess.export_receipt()
        cp = receipt["causal_protocol"]
        self.assertFalse(cp["seed_modifiable"])
        self.assertEqual(cp["retry_count"], 1)
        self.assertGreaterEqual(cp["total_wall_time_sec"], 0.0)
        self.assertEqual(len(cp["attempts"]), 1)
        self.assertEqual(cp["attempts"][0]["ticks_elapsed"], 300)
        self.assertEqual(cp["max_observed_tick"], 450)


if __name__ == "__main__":
    unittest.main()
