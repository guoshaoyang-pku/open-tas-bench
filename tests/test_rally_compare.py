"""python3 -B tests/test_rally_compare.py

Set RALLY_EVIDENCE to the four-file replay directory for the integration tests.
No browser, network, video decoder or third-party packages are required.
"""
from bisect import bisect_left
import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import rally_compare as rally


def fixture():
    # Exact first crossings, with a non-integral location next to a gate.
    trace = [[(i + 1) * 19.99999999 / 196, 0, 12.5] + [0] * 7 for i in range(196)]
    trace.extend([[s, 0, 25] + [0] * 7 for s in (20, 965, 1959.99999999, 1960)])
    run = dict(game_id="ext_js_night_rally", level_id="stage_seed_42", rng_seed=42,
               tick_rate_hz=120, frames_or_moves=200, final_score=0.025,
               extra=dict(preset="Grippy", start_step=197, finish_step=200),
               determinism_hash="sha256:test", actions=[[197, 127, 0, 0, 0], [3, 0, 95, -1, 1]])
    return run, trace, dict(hash="test", finish=200)


class ComparisonTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)

    def test_projection_preserves_gate_precision_and_controls(self):
        rows = rally.rows_for(*fixture())
        self.assertEqual(rows[196], [20, 900, 127, 0, 0])
        self.assertEqual(rows[197], [965, 900, 0, 95, 1])
        self.assertLess(rows[198][0], 1960)
        self.assertEqual(rows[199][0], 1960)

    def test_invalid_action(self):
        for bad in ([0, 127, 0, 0, 0], [197, 128, 0, 0, 0], [197, 0, -1, 0, 0],
                    [197, 0, 0, -128, 0], [197, 127, 0, 0, 2], [196, 0, 0, 0, 0]):
            run, trace, spec = fixture()
            run["actions"][0] = bad
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                rally.rows_for(run, trace, spec)

    def test_invalid_timing_or_geometry(self):
        for index, s in [(195, 20), (196, 19.999999995), (197, 20), (198, 1960), (199, float("nan"))]:
            run, trace, spec = fixture()
            trace[index][0] = s
            with self.subTest(index=index), self.assertRaises(ValueError):
                rally.rows_for(run, trace, spec)
        run, trace, spec = fixture()
        run["extra"]["start_step"] = 196
        with self.assertRaises(ValueError):
            rally.rows_for(run, trace, spec)

    def test_tampered_evidence_never_overwrites_page(self):
        page = self.folder / "rally-compare.html"
        page.write_text("previous")
        (self.folder / "ranked.json").write_text("{}")
        with self.assertRaisesRegex(ValueError, "SHA-256"):
            rally.publish(self.folder, self.folder)
        self.assertEqual(page.read_text(), "previous")

    def test_missing_and_wrong_movie(self):
        for spec in rally.RUNS.values():
            self.assertIsNone(rally.movie_info(self.folder, spec))
            path = self.folder / spec["movie"]
            path.parent.mkdir(parents=True)
            path.write_bytes(b"other run")
            with self.assertRaisesRegex(ValueError, "Unrecognized"):
                rally.movie_info(self.folder, spec)
        self.assertFalse(set(rally.RUNS["ranked"]["films"]) & set(rally.RUNS["candidate"]["films"]))

    def test_single_offline_page(self):
        run, trace, spec = fixture()
        runs = {}
        for name, actual in rally.RUNS.items():
            entry = dict(spec, movie=actual["movie"])
            for key, value, suffix in (("run", run, ".json"), ("trace", trace, "-trace.json")):
                raw = json.dumps(value).encode()
                (self.folder / (name + suffix)).write_bytes(raw)
                entry[key] = hashlib.sha256(raw).hexdigest()
            runs[name] = entry
        site = self.folder / "site"
        with patch.object(rally, "RUNS", runs):
            rally.publish(self.folder, site)
        self.assertEqual([f.name for f in site.iterdir()], ["rally-compare.html"])
        html = (site / "rally-compare.html").read_text(encoding="utf-8")
        self.assertNotIn(rally.MARKER, html)
        self.assertNotIn("fetch(", html)
        self.assertNotIn("https://", html)
        self.assertNotIn(str(self.folder), html)
        self.assertEqual(html.count('"video":null'), 2)


@unittest.skipUnless(os.environ.get("RALLY_EVIDENCE"), "set RALLY_EVIDENCE to verify the pinned replays")
class ReplayTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(temp.cleanup)
        site = Path(temp.name)
        cls.evidence = Path(os.environ["RALLY_EVIDENCE"])
        rally.publish(cls.evidence, site)
        html = (site / "rally-compare.html").read_text(encoding="utf-8")
        data, _ = json.JSONDecoder().raw_decode(html.split("const data=", 1)[1])
        cls.runs = data["runs"]

    def test_all_inputs_and_distances(self):
        for name, run in zip(("ranked", "candidate"), self.runs):
            source = json.loads((self.evidence / (name + ".json")).read_bytes())
            trace = json.loads((self.evidence / (name + "-trace.json")).read_bytes())
            inputs = [[gas, brake, hand] for n, gas, brake, _, hand in source["actions"] for _ in range(n)]
            self.assertEqual([row[2:] for row in run["rows"]], inputs)
            self.assertEqual([r[0] for r in run["rows"]], [sample[0] for sample in trace])

    def test_first_crossings_and_frames(self):
        for m, a, b in [(20, 197, 197), (220, 963, 955), (954, 3795, 3414), (965, 3857, 3484),
                        (1149, 4794, 4331), (1320, 5626, 5021), (1700, 7500, 6655), (1960, 8439, 7441)]:
            self.assertEqual([1 + bisect_left([r[0] for r in run["rows"]], m) for run in self.runs], [a, b])
        self.assertEqual([(len(r["rows"]) - 1) // 4 for r in self.runs], [2109, 1860])
        self.assertEqual([len(r["rows"]) - 197 for r in self.runs], [8242, 7244])

    def test_timed_input_totals_and_story(self):
        for run, counts in zip(self.runs, [(4612, 2510, 0), (5027, 1316, 105)]):
            rows = run["rows"][197:]
            self.assertEqual((sum(r[2] == 127 for r in rows), sum(r[3] > 0 for r in rows),
                              sum(r[4] for r in rows)), counts)
        old, new = [r["rows"] for r in self.runs]
        self.assertEqual(old[3856][2:], [0, 59, 0])
        self.assertEqual(new[3483][2:], [127, 0, 1])
        self.assertEqual([row[4] for row in new[5019:5049]], [0] + [1] * 28 + [0])


if __name__ == "__main__":
    unittest.main()
