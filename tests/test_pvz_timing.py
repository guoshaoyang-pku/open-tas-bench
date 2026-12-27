"""Offline tests: python3 -B tests/test_pvz_timing.py"""
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from harness.envs.pvz_rhythm_micro import PvZRhythmMicroEnv
from scripts import pvz_timing


class TimingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        work = tempfile.TemporaryDirectory()
        cls.addClassCleanup(work.cleanup)
        cls.folder = Path(work.name)
        entries = json.loads((ROOT / "data/leaderboard.json").read_text(encoding="utf-8"))["entries"]
        cls.rows = [e for e in entries if e["game_id"] == "pvz_rhythm_micro"]
        cls.summary = pvz_timing.publish(cls.folder, entries)
        cls.page = (cls.folder / "pvz.html").read_text(encoding="utf-8")
        cls.data = json.loads((cls.folder / "pvz-timing.json").read_text(encoding="utf-8"))

    def test_uninstrumented_replay(self):
        # Independently feed the raw logs to the unchanged environment.
        self.assertEqual(self.summary, dict(game_id="pvz_rhythm_micro", levels=2, runs=4, verified=4,
                                            actions=42, window_hits=20, plants_lost=16))
        self.assertEqual(self.data["summary"], self.summary)
        self.assertEqual(self.data["tick_rate_hz"], 100)
        rows = {e["run_file"]: e for e in self.rows}
        for level in self.data["levels"]:
            self.assertEqual([r["agent_id"] for r in level["runs"]], ["timing_search", "baseline_reactive"])
            for trace in level["runs"]:
                entry = rows.pop(trace["run_file"])
                source = (ROOT / trace["run_file"]).read_bytes()
                self.assertEqual(trace["run_sha256"], "sha256:" + sha256(source).hexdigest())
                run = json.loads(source)
                env = PvZRhythmMicroEnv(run["level_id"], seed=run["rng_seed"])
                self.assertEqual(level["waves"], [
                    dict(spawn_cs=w.spawn_tick, start_cs=w.window_start, end_cs=w.window_end)
                    for w in env.scenario.waves])
                schedule = defaultdict(list)
                for action in run["actions"]:
                    schedule[action["tick_cs"]].append(action)
                hits, losses = [], []
                while not env.done:
                    t, prev_hits, prev_lost = env.tick, env.window_hits, env.plants_lost
                    env.step(schedule.get(t))
                    hits.extend([t] * (env.window_hits - prev_hits))
                    losses.extend([t] * (env.plants_lost - prev_lost))
                self.assertEqual(trace["summary"], env.summary())
                self.assertEqual(trace["observed_hash"], "sha256:" + env.state_digest())
                self.assertEqual(trace["observed_hash"], entry["determinism_hash"])
                self.assertEqual(trace["determinism_hash"], run["determinism_hash"])
                self.assertEqual(losses, [l["tick_cs"] for l in trace["losses"]])
                self.assertEqual(hits, sorted(a["impact_cs"] for a in trace["actions"] if a["window_hit"]))
                self.assertEqual(len(trace["actions"]), len(run["actions"]))
                for a, original in zip(trace["actions"], run["actions"]):
                    self.assertEqual({k: a[k] for k in original}, original)
                    w = level["waves"][a["wave_index"]]
                    self.assertEqual(a["in_window"], w["start_cs"] <= a["impact_cs"] <= w["end_cs"])
                    self.assertEqual(a["window_hit"], a["in_window"] and a["affected"] > 0)
        self.assertFalse(rows)

    def test_simultaneous_and_out_of_order_events(self):
        p6, ch6 = self.data["levels"]
        search, base = p6["runs"]
        self.assertEqual([(a["tick_cs"], a["impact_cs"], a["row"]) for a in search["actions"][:2]],
                         [(147, 520, 1), (147, 520, 4)])
        self.assertEqual([a["affected"] for a in base["actions"][:6]], [1, 0, 0, 0, 0, 0])
        self.assertFalse(base["actions"][0]["window_hit"])
        search, base = ch6["runs"]
        self.assertEqual([l["row"] for l in search["losses"] if l["tick_cs"] == 8550], [1, 3, 5])
        self.assertEqual([a["impact_cs"] for a in base["actions"][:3]], [1837, 1789, 1889])
        self.assertTrue(search["summary"]["won"])
        self.assertFalse(search["summary"]["zero_loss"])

    def test_offline_page(self):
        self.assertEqual({p.name for p in self.folder.iterdir()}, {"pvz.html", "pvz-timing.json"})
        self.assertNotRegex(self.page, r"(?i)https?://|\bsrc\s*=|\bfetch\(|<audio|<video|<iframe")
        for link in ("showcase.html", "leaderboard.html#env=pvz_rhythm_micro", "pvz-timing.json"):
            self.assertIn(f'href="{link}"', self.page)
        embedded = re.search(r"const data = (.+);", self.page)
        self.assertEqual(json.loads(embedded.group(1)), self.data)

    @unittest.skipUnless(shutil.which("node"), "Optional Node.js script check")
    def test_inline_script(self):
        script = self.page.split("<script>")[1].split("</script>")[0]
        subprocess.run(["node", "--check"], input=script, text=True, check=True)

    def test_reject_incomplete_or_changed_leaderboard(self):
        first, *others = self.rows
        bad_rows = [others, self.rows + [first]]
        for changes in (dict(determinism_hash="sha256:"+"0"*64), dict(run_file="../example.json"),
                        dict(final_score=0), dict(action_count=0), dict(extra=dict(first["extra"], kills=0))):
            bad_rows.append([{**first, **changes}, *others])
        for rows in bad_rows:
            with tempfile.TemporaryDirectory() as folder:
                with self.assertRaises(ValueError):
                    pvz_timing.publish(Path(folder), rows)
                self.assertFalse(list(Path(folder).iterdir()))

    def test_reject_input_and_environment_drift(self):
        entry = self.rows[0]
        raw = (ROOT / entry["run_file"]).read_bytes()
        with patch.object(Path, "read_bytes", return_value=raw + b"\n"), self.assertRaisesRegex(ValueError, "Input SHA"):
            pvz_timing._replay(entry)
        with patch.object(PvZRhythmMicroEnv, "state_digest", return_value="0"*64), self.assertRaisesRegex(ValueError, "Terminal SHA"):
            pvz_timing._replay(entry)
        real_summary = PvZRhythmMicroEnv.summary
        with patch.object(PvZRhythmMicroEnv, "summary", lambda env: dict(real_summary(env), total_spawned=0)):
            with self.assertRaisesRegex(ValueError, "summary mismatch"):
                pvz_timing._replay(entry)


if __name__ == "__main__":
    unittest.main()
