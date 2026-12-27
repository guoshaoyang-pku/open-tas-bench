"""Run with python3 -B -m unittest discover -s tests -p test_replay_identity.py."""
from __future__ import annotations

import copy
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import audit_replay_identity as identity

REF = "submissions/runs/one.json"
OTHER = "submissions/runs/two.json"


def sha(data):
    return "sha256:" + hashlib.sha256(data).hexdigest()


class IdentityTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        (self.root / "data").mkdir()
        (self.root / "submissions/runs").mkdir(parents=True)
        self.run_data = dict(schema_version="1.0", commit_sha="1234567", game_id="demo",
                             level_id="01", agent_id="bot", rng_seed="42", tick_rate_hz=0,
                             actions=["R", "L"], final_score=1, frames_or_moves=8,
                             metric_label="moves", higher_is_better=False,
                             verified_at="2026-12-26T00:00:00Z", determinism_hash=sha(b"state"),
                             verified_double_run=True)
        self.entry = {k: v for k, v in self.run_data.items() if k not in ("schema_version", "commit_sha", "actions")}
        self.entry.update(run_file=REF, action_count=2, agent_tier="tas", extra={}, notes="")
        self.board = dict(schema_version="1.0", total_runs=1, skipped_runs=0, entries=[self.entry])

    def write(self, name, obj):
        (self.root / name).write_text(json.dumps(obj), encoding="utf-8")

    def check(self, *expected):
        self.write(identity.BOARD, self.board)
        self.write(REF, self.run_data)
        result = identity.audit(self.root)
        self.assertCountEqual([item["code"] for item in result["issues"]], expected, result["issues"])
        self.assertEqual(result["ok"], not expected)
        return result

    def test_double_run_source(self):
        self.assertIsNone(identity.double_run_field({}))
        for key in ("double_run_hash_match", "double_run_verified"):
            self.assertEqual(identity.double_run_field({"extra": {key: True}}), "extra." + key)
            for bad in (1, None, "true", False):
                self.assertIsNone(identity.double_run_field({"extra": {key: bad}}))
                self.assertIsNone(identity.double_run_field({"verified_double_run": bad, "extra": {key: True}}))

    def test_integrated_defaults_and_numeric_score(self):
        del self.run_data["verified_double_run"]
        self.entry["final_score"] = 1.0
        result = self.check()
        self.assertEqual(result["summary"]["defaulted_double_run"], 1)
        self.assertEqual(result["files"][REF]["file_sha256"], sha((self.root / REF).read_bytes()))
        self.assertEqual(result["files"][REF]["action_check"], "not_recorded")
        self.assertNotEqual(result["files"][REF]["file_sha256"], self.entry["determinism_hash"])

    def test_runner_projection_and_commit(self):
        del self.entry["action_count"]
        del self.board["skipped_runs"]
        self.board["commit_sha"] = self.run_data["commit_sha"]
        self.check()
        self.board["commit_sha"] = "abcdef0"
        self.assertEqual(self.check("field_mismatch")["issues"][0]["field"], "commit_sha")

    def test_binding_not_hash_or_game_level_agent_seed(self):
        other = dict(self.entry, run_file=OTHER, agent_id="other")
        self.board.update(entries=[self.entry, other], total_runs=2)
        self.write(OTHER, dict(self.run_data, agent_id="other"))
        self.check()  # distinct agents can reach the same state
        other.update(agent_id="bot", determinism_hash=sha(b"state2"))
        self.write(OTHER, dict(self.run_data, determinism_hash=other["determinism_hash"]))
        self.check()  # same agent can produce different tapes on one level

    def test_duplicate_rows_checked_independently_and_orphan(self):
        self.board.update(entries=[self.entry, dict(self.entry, agent_id="wrong")], total_runs=2)
        self.write(OTHER, dict(self.run_data, agent_id="other"))
        result = self.check("duplicate_binding", "field_mismatch", "orphan")
        self.assertEqual(result["files"][REF]["indices"], [0, 1])
        self.assertEqual(result["summary"]["orphan_files"], 1)
        mismatch, = (i for i in result["issues"] if i["code"] == "field_mismatch")
        self.assertEqual((mismatch["index"], mismatch["field"]), (1, "agent_id"))

    def test_missing_file_and_stale_total(self):
        self.entry["run_file"] = OTHER
        self.board["total_runs"] = 2
        result = self.check("missing_file", "orphan", "total_runs_mismatch")
        self.assertEqual(result["summary"]["missing_files"], 1)

    def test_each_projected_field_and_boolean_numeric_aliases(self):
        for key, value in dict(game_id="game", level_id="1", agent_id="agent", rng_seed=42,
                               tick_rate_hz=False, final_score=True, frames_or_moves=2,
                               higher_is_better=0, verified_at="2026-12-25", metric_label="score").items():
            with self.subTest(key=key):
                self.entry[key] = value
                self.assertEqual(self.check("field_mismatch")["issues"][0]["field"], key)
                self.entry[key] = self.run_data[key]
        del self.entry["game_id"]
        self.check("missing_field")

    def test_explicit_tier_verification_and_action_count(self):
        self.run_data.update(agent_tier="baseline", verified_double_run=False)
        self.entry["action_count"] = 8
        self.check("field_mismatch", "invalid_source_field", "action_count_mismatch")
        self.run_data.update(agent_tier="tas", verified_double_run=True)
        self.entry["verified_double_run"] = 1
        del self.entry["action_count"]
        self.check("invalid_verification", "action_count_mismatch")

    def test_mismatched_and_malformed_hashes(self):
        self.entry.update(determinism_hash=sha(b"other"), run_sha256=sha(b"other"))
        self.check("hash_mismatch", "hash_mismatch")
        del self.entry["run_sha256"]
        self.run_data["determinism_hash"] = self.entry["determinism_hash"] = "sha256:short"
        self.check("invalid_source_field")

    def test_extra_promotions_bare_hex_and_conflicts(self):
        action_hash = sha(b'["R","L"]')
        self.run_data.update(solved=True, actions_sha256=action_hash, state_sha256=sha(b"snapshot"))
        self.entry["extra"].update(solved=True, actions_sha256=action_hash[7:], state_sha256=sha(b"snapshot"))
        self.check()
        self.run_data["extra"] = {"actions_sha256": action_hash[7:]}
        self.check()
        self.entry["extra"]["state_sha256"] = sha(b"another")
        self.check("hash_mismatch")
        self.run_data["extra"]["actions_sha256"] = sha(b"other")
        self.check("conflicting_source_hash", "hash_mismatch", "hash_mismatch")

    def test_same_length_tape_change_and_lost_nested_hash(self):
        self.run_data["extra"] = {"actions_sha256": sha(b'["R","L"]')}
        self.entry["extra"] = self.run_data["extra"].copy()
        self.check()
        self.run_data["actions"].reverse()
        self.check("action_hash_mismatch")
        del self.entry["extra"]["actions_sha256"]
        self.check("action_hash_mismatch", "missing_field")

    def test_action_encodings(self):
        for game, tape, payload, meta, kind in (
            ("demo", [{"z": 0, "a": 1}], b'[{"z":0,"a":1}]', {}, "json_insertion_order"),
            ("ext_ts_take6", ["a", "b"], b"a\nb", {}, "joined"),
            ("ext_js_bullethell", [7, 0], b"7,0,", {}, "trailing_comma"),
            ("ext_js_ecsia", [[7, 7], [4, 1]], bytes([7] * 7 + [4]), {}, "rle_bytes"),
            ("ext_js_apex_ascent", [4, 7], b"[[4],[7]]", {"stage_actions": [[4], [7]]}, "stages"),
            ("ext_js_drift_duel", [[1, 0]], b"full tape", {"total_sim_ticks": 3}, "partial_tape"),
        ):
            with self.subTest(game=game):
                self.run_data.update(game_id=game, actions=tape, actions_sha256=sha(payload), extra=meta)
                self.entry.update(game_id=game, action_count=len(tape), extra=copy.deepcopy(meta))
                self.assertEqual(self.check()["files"][REF]["action_check"], kind)

    def test_extended_metadata_hashes_are_independent(self):
        self.run_data["extra"] = {"map_sha256": sha(b"map"), "final_state_hash": "0x1"}
        self.entry["extra"] = self.run_data["extra"].copy()
        self.check()
        self.entry["extra"]["final_state_hash"] = "0x2"
        self.assertEqual(self.check("hash_mismatch")["issues"][0]["field"], "extra.final_state_hash")

    def test_invalid_source_types_are_not_accepted_when_values_compare_equal(self):
        self.run_data.update(final_score=True, higher_is_better=0, actions=None, extra="not an object")
        self.entry.update(final_score=True, higher_is_better=0)
        result = self.check(*(["invalid_source_field"] * 4))
        self.assertEqual({i["field"] for i in result["issues"]},
                         {"final_score", "higher_is_better", "actions", "extra"})

    def test_rle_counts_are_not_bytes_and_must_cover_the_recorded_ticks(self):
        self.run_data.update(game_id="ext_js_ecsia", actions=[[4, 300]], frames_or_moves=300,
                             actions_sha256=sha(bytes([4]) * 300))
        self.entry.update(game_id="ext_js_ecsia", action_count=1, frames_or_moves=300)
        self.check()
        for tape in ([[4, 299]], [[300, 1]], [[4, -1]], [[4, 10 ** 30]], [[4]], [True]):
            with self.subTest(tape=tape):
                self.run_data["actions"] = tape
                self.check("action_hash_mismatch")

    def test_unsupported_and_community_do_not_emit_spurious_field_mismatches(self):
        self.run_data = {"schema_version": "2.0", "payload": {"actions": []}}
        self.write(OTHER, dict(game="DDNet", commit_sha="1234567", scenario="intro", rng_seed="N/A",
                               metric="5 ticks", replay_ref=sha(b"demo"), verifier_command="never run"))
        result = self.check("unsupported_schema", "orphan")
        self.assertEqual(result["summary"]["schemas"], {"unsupported": 1, "community": 1})

    def test_invalid_paths_do_not_read_outside_inventory(self):
        for ref in ("../bad.json", "/tmp/bad.json", "submissions/runs/../bad.json",
                    "submissions/runs/./one.json", "submissions/runs/one.json\x00.json", [], None):
            with self.subTest(ref=ref):
                self.entry["run_file"] = ref
                self.check("invalid_run_file", "orphan")
        self.entry["run_file"] = OTHER
        (self.root / OTHER).symlink_to(self.root / REF)
        self.check("unsafe_file", "orphan")

    def test_bad_json_does_not_abort_remaining_files(self):
        self.board.update(entries=[self.entry, dict(self.entry, run_file=OTHER)], total_runs=2)
        for raw in (b"{", b'{"a":1,"a":2}', b'{"a":NaN}', b'{"score":1e999}', b"\xff"):
            with self.subTest(raw=raw):
                (self.root / OTHER).write_bytes(raw)
                self.assertEqual(self.check("invalid_json")["issues"][0]["run_file"], OTHER)

    def test_cli_deterministic_read_only_and_exit_codes(self):
        self.check()
        out = self.root / "report.json"
        command = [sys.executable, "-B", str(ROOT / "scripts/audit_replay_identity.py"), "--root", str(self.root)]

        def cli(*args):
            return subprocess.run([*command, *args], cwd=self.root, capture_output=True, text=True)

        before = {name: (self.root / name).read_bytes() for name in (identity.BOARD, REF)}
        result = cli()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(cli("--output", out).returncode, 0)
        self.assertEqual(result.stdout, out.read_text(encoding="utf-8"))
        for name, data in before.items():
            self.assertEqual(cli("-o", self.root / name).returncode, 2)
            self.assertEqual(data, (self.root / name).read_bytes())
        (self.root / REF).unlink()
        self.assertEqual(cli().returncode, 1)
        self.write(identity.BOARD, {"entries": "bad"})
        self.assertEqual(cli().returncode, 2)


if __name__ == "__main__":
    unittest.main()
