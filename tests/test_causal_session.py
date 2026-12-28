#!/usr/bin/env python3
"""Unit and verifier-parity tests for `harbor/runtime/causal_session.py`.

Covers:
  1. `BaseEnvCausalAdapter` and `load_causal_session_from_task` across all 86
     `python_base_env` Harbor tasks plus `pvz_rhythm_micro`.
  2. Strict causal isolation: anti-leakage guard rejecting verifier `tests/task.json`,
     detached history snapshots, locked RNG seed enforcement, retry limits.
  3. Multi-window pause-and-plan equivalence, sparse `default_action` filling,
     atomic `action_schema` validation, and `higher_is_better=False` retry ranking.
  4. End-to-end double-run SHA-256 parity with `harbor/runtime/evaluator.py`.

All scratch files live inside a repo-local directory cleaned up on exit (zero `/tmp`).
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import unittest
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
HARBOR_DIR = REPO_ROOT / "harbor"
TASKS_DIR = HARBOR_DIR / "tasks"

if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from harbor.runtime.causal_session import (  # noqa: E402
    BaseEnvCausalAdapter,
    CausalPausePlanSession,
    load_causal_session_from_task,
)
from harbor.runtime.evaluator import evaluate_solution  # noqa: E402


def _discover_base_env_task_ids() -> list[str]:
    ids: list[str] = []
    for mp in sorted(HARBOR_DIR.glob("manifest*.json")):
        data = json.loads(mp.read_text(encoding="utf-8"))
        for entry in data.get("tasks", []):
            if entry.get("adapter_type") == "python_base_env":
                ids.append(str(entry["task_id"]))
    return ids


class TestBaseEnvCausalAdapter(unittest.TestCase):
    """Verify causal pause-and-plan contract across all `python_base_env` Harbor tasks."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.base_env_tasks = _discover_base_env_task_ids()
        assert len(cls.base_env_tasks) >= 80, f"Expected >=80 python_base_env tasks, got {len(cls.base_env_tasks)}"
        cls.work_root = REPO_ROOT / f".causal_session_test_{os.getpid()}"
        cls.work_root.mkdir(parents=True, exist_ok=True)

    @classmethod
    def tearDownClass(cls) -> None:
        shutil.rmtree(cls.work_root, ignore_errors=True)

    def test_all_python_base_env_harbor_tasks_load_causally(self) -> None:
        for tid in self.base_env_tasks:
            env_task_json = TASKS_DIR / tid / "environment" / "task.json"
            sess = load_causal_session_from_task(env_task_json, repo_root=REPO_ROOT)
            self.assertIsInstance(sess.adapter, BaseEnvCausalAdapter)
            self.assertEqual(sess.current_tick(), 0)
            history = sess.get_history()
            self.assertEqual(len(history), 1)
            self.assertEqual(history[0]["tick"], 0)
            self.assertTrue(sess.adapter.state_hash().startswith("sha256:"))
            with self.assertRaises(PermissionError):
                sess.set_seed(sess.adapter.rng_seed + 1)

    def test_pvz_micro_loads_via_task_factory(self) -> None:
        env_task_json = TASKS_DIR / "tasbench-pvz-rhythm-pe-p6" / "environment" / "task.json"
        sess = load_causal_session_from_task(env_task_json, repo_root=REPO_ROOT)
        obs = sess.execute_timed_actions([], pause_at_tick=200)
        self.assertEqual(obs["tick"], 200)
        self.assertEqual(obs["observed_waves"], [])

    def test_anti_leakage_rejects_verifier_task_json(self) -> None:
        verifier_task_json = TASKS_DIR / "tasbench-2048-standard" / "tests" / "task.json"
        with self.assertRaisesRegex(ValueError, "Anti-leakage violation"):
            load_causal_session_from_task(verifier_task_json, repo_root=REPO_ROOT)

    def test_unsupported_adapter_type_rejected(self) -> None:
        js_task_json = TASKS_DIR / "tasbench-js-2048-standard" / "environment" / "task.json"
        if js_task_json.is_file():
            with self.assertRaisesRegex(ValueError, "Unsupported causal adapter_type"):
                load_causal_session_from_task(js_task_json, repo_root=REPO_ROOT)

    def test_pause_and_plan_multi_window_equivalence_and_detached_history(self) -> None:
        task_path = TASKS_DIR / "tasbench-2048-standard" / "environment" / "task.json"
        sess_split = load_causal_session_from_task(task_path, repo_root=REPO_ROOT)
        sess_single = load_causal_session_from_task(task_path, repo_root=REPO_ROOT)

        moves = ["L", "D", "R", "U", "L", "D", "L", "D", "R", "D"]
        macro = [{"tick": i, "action": act} for i, act in enumerate(moves)]

        # Run split across 3 pause windows vs 1 single window.
        sess_split.execute_timed_actions(macro[:3], pause_at_tick=3)
        self.assertEqual(sess_split.current_tick(), 3)
        # Mutating returned history must not affect internal history.
        h = sess_split.get_history()
        h[0]["obs"] = "tampered"
        self.assertNotEqual(sess_split.get_history()[0]["obs"], "tampered")

        sess_split.execute_timed_actions(macro[3:7], pause_at_tick=7)
        obs_split = sess_split.execute_timed_actions(macro[7:], pause_at_tick=10)
        obs_single = sess_single.execute_timed_actions(macro, pause_at_tick=10)

        self.assertEqual(obs_split, obs_single)
        self.assertEqual(sess_split.adapter.state_hash(), sess_single.adapter.state_hash())
        self.assertEqual(sess_split.export_receipt()["actions"], moves)

    def test_validation_guards_are_atomic(self) -> None:
        task_path = TASKS_DIR / "tasbench-2048-standard" / "environment" / "task.json"
        sess = load_causal_session_from_task(task_path, repo_root=REPO_ROOT, max_retries=1)
        initial_hash = sess.adapter.state_hash()

        # Invalid action violating action_schema must fail atomically before stepping.
        with self.assertRaises(ValueError):
            sess.execute_timed_actions(
                [{"tick": 0, "action": "L"}, {"tick": 1, "action": "INVALID"}],
                pause_at_tick=2,
            )
        self.assertEqual(sess.current_tick(), 0)
        self.assertEqual(sess.adapter.state_hash(), initial_hash)

        # Duplicate tick rejected atomically.
        with self.assertRaisesRegex(ValueError, "Duplicate action"):
            sess.execute_timed_actions(
                [{"tick": 0, "action": "L"}, {"tick": 0, "action": "R"}],
                pause_at_tick=1,
            )
        self.assertEqual(sess.current_tick(), 0)

        # Missing tick rejected when default_action is None.
        with self.assertRaisesRegex(ValueError, "Missing action"):
            sess.execute_timed_actions([{"tick": 0, "action": "L"}], pause_at_tick=2)
        self.assertEqual(sess.current_tick(), 0)

        # Retry budget enforcement.
        sess.retry()
        with self.assertRaisesRegex(RuntimeError, "Retry budget exhausted"):
            sess.retry()

    def test_default_action_sparse_macro_on_realtime_env(self) -> None:
        task_path = TASKS_DIR / "tasbench-flappy-60hz" / "environment" / "task.json"
        sess = load_causal_session_from_task(
            task_path, repo_root=REPO_ROOT, default_action=0
        )
        sparse = [{"tick": 5, "action": 1}, {"tick": 25, "action": 1}]
        obs = sess.execute_timed_actions(sparse, pause_at_tick=40)
        self.assertEqual(obs["tick"], 40)
        receipt = sess.export_receipt()
        self.assertEqual(len(receipt["actions"]), 40)
        self.assertEqual(receipt["actions"][5], 1)
        self.assertEqual(receipt["actions"][25], 1)
        self.assertEqual(sum(receipt["actions"]), 2)

    def test_higher_is_better_false_selects_lower_score_attempt(self) -> None:
        from harness.envs.env_sokoban import run_bfs_solver

        task_path = TASKS_DIR / "tasbench-sokoban-microban-01" / "environment" / "task.json"
        sess = load_causal_session_from_task(task_path, repo_root=REPO_ROOT)
        self.assertFalse(sess.adapter.higher_is_better)

        optimal_moves, _ = run_bfs_solver(level_id="microban-01", seed=0)
        # Attempt 0: solve optimally (low score = len(optimal_moves)).
        sess.execute_timed_actions(
            [{"tick": i, "action": a} for i, a in enumerate(optimal_moves)],
            pause_at_tick=len(optimal_moves),
        )
        opt_score = sess.adapter.score()
        opt_hash = sess.adapter.state_hash()

        # Attempt 1: retry and submit a short unsolved trajectory (score >= 10000).
        sess.retry()
        sess.execute_timed_actions(
            [{"tick": 0, "action": "U"}, {"tick": 1, "action": "D"}],
            pause_at_tick=2,
        )
        self.assertGreater(sess.adapter.score(), opt_score)

        receipt = sess.export_receipt()
        self.assertEqual(receipt["verifier_receipt"]["final_score"], opt_score)
        self.assertEqual(receipt["verifier_receipt"]["determinism_hash"], opt_hash)
        self.assertEqual(receipt["actions"], optimal_moves)
        self.assertEqual(receipt["causal_protocol"]["retry_count"], 1)

    def test_end_to_end_harbor_double_run_verifier_parity(self) -> None:
        from harness.envs.env_sokoban import run_bfs_solver

        opt_sokoban, _ = run_bfs_solver(level_id="microban-01", seed=0)
        cases: list[tuple[str, list[Any], Any]] = [
            ("tasbench-2048-standard", ["L", "D", "R", "U", "L", "D", "L", "D"], None),
            ("tasbench-sokoban-microban-01", opt_sokoban, None),
            ("tasbench-flappy-60hz", [0, 0, 1, 0, 0, 0, 0, 1, 0, 0], 0),
        ]

        for tid, actions, default_action in cases:
            with self.subTest(task_id=tid):
                env_task_path = TASKS_DIR / tid / "environment" / "task.json"
                verifier_task = json.loads(
                    (TASKS_DIR / tid / "tests" / "task.json").read_text(encoding="utf-8")
                )
                sess = load_causal_session_from_task(
                    env_task_path, repo_root=REPO_ROOT, default_action=default_action
                )
                mid = max(1, len(actions) // 2)
                sess.execute_timed_actions(
                    [{"tick": i, "action": a} for i, a in enumerate(actions[:mid])],
                    pause_at_tick=mid,
                )
                sess.execute_timed_actions(
                    [{"tick": i, "action": a} for i, a in enumerate(actions[mid:], start=mid)],
                    pause_at_tick=len(actions),
                )
                receipt = sess.export_receipt()
                sol_path = self.work_root / f"{tid}_solution.json"
                sol_path.write_text(json.dumps(receipt, ensure_ascii=False), encoding="utf-8")

                report = evaluate_solution(verifier_task, sol_path, REPO_ROOT)
                self.assertTrue(report["deterministic"], report)
                self.assertIsNone(report.get("error"), report)
                self.assertEqual(
                    report["determinism_hash"],
                    receipt["verifier_receipt"]["determinism_hash"],
                )
                self.assertAlmostEqual(
                    float(report["final_score"]),
                    float(receipt["verifier_receipt"]["final_score"]),
                    places=6,
                )
                if tid == "tasbench-sokoban-microban-01":
                    self.assertAlmostEqual(float(report["reward"]), 1.0, places=6)

    def test_cli_inspect_task_json(self) -> None:
        task_path = TASKS_DIR / "tasbench-2048-standard" / "environment" / "task.json"
        proc = subprocess.run(
            [
                sys.executable,
                "-B",
                str(HARBOR_DIR / "runtime" / "causal_session.py"),
                "--task-json",
                str(task_path),
            ],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        payload = json.loads(proc.stdout)
        self.assertEqual(payload["game_id"], "2048")
        self.assertEqual(payload["level_id"], "standard-4x4")
        self.assertEqual(payload["tick"], 0)
        self.assertTrue(payload["higher_is_better"])
        self.assertTrue(payload["seed_locked"])


if __name__ == "__main__":
    unittest.main()
