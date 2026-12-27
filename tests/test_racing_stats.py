"""The race comparison uses the original metric and condition fields."""
from __future__ import annotations

import argparse
import copy
import hashlib
import json
from decimal import Decimal
from pathlib import Path
import unittest
from unittest.mock import patch

import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from scripts import racing_stats as stats


class RaceStatsTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.root = ROOT.resolve()
        cls.report = stats.build(cls.root)
        cls.cases = {c["game_id"]: c for c in cls.report["highlights"]}
        cls.entries = {e["run_file"]: e for e in
                       json.loads((cls.root / stats.BOARD).read_bytes())["entries"]}

    def record(self, game, role="pb"):
        return stats.load_run(self.root, self.entries[self.cases[game][role]["run_file"]])

    def test_byte_reproduction(self):
        self.assertEqual(stats.render(stats.build(self.root)), stats.render(self.report))

    def test_snapshot_accounting(self):
        r = self.report
        c = r["category"]["counts"]
        self.assertEqual((c["catalog_entries"], c["environments"], c["levels"], c["runs"],
                          c["nonempty_replays"], c["empty_replays"], c["cleared_runs"]),
                         (33, 24, 62, 166, 160, 6, 141))
        t = r["timing"]
        self.assertEqual((t["eligible_runs"], t["excluded_runs"], t["pb_groups"],
                          t["paired_groups"], t["paired_environments"]), (97, 69, 39, 30, 12))
        self.assertEqual(t["results"], {"improved": 29, "no_baseline": 9, "tied": 1})
        self.assertEqual(sum(p["eligible_runs"] for p in r["pbs"]), t["eligible_runs"])
        skipped = [p for v in r["exclusions"].values() for p in v["run_files"]]
        self.assertEqual(len(set(skipped)), t["excluded_runs"])
        self.assertEqual(len(skipped) + t["eligible_runs"], c["runs"])
        self.assertEqual(len(self.cases), len(r["highlights"]))
        self.assertEqual(len(self.cases), 10)

    def test_every_card_matches_sources_and_minimum(self):
        # Independent check on the featured scenarios. No trusted receipt-only values.
        for game, case in self.cases.items():
            with self.subTest(game=game):
                self.assertTrue(case["conditions_zh"] and case["summary_zh"] and case["title_zh"])
                self.assertEqual(case["result"], "improved")
                self.assertIn(case["unit"], ("s", "ms", "ticks", "frames"))
                for role, tier, idx in (("baseline", "baseline", 0), ("pb", "solver", 1)):
                    src = case[role]
                    path = src["run_file"]
                    data = (self.root / path).read_bytes()
                    raw = json.loads(data)
                    self.assertEqual(hashlib.sha256(data).hexdigest(), src["run_sha256"])
                    self.assertIs(raw["higher_is_better"], False)
                    self.assertIs(raw["verified_double_run"], True)
                    self.assertTrue(raw["actions"])
                    self.assertEqual(raw["final_score"], src["final_score"])
                    self.assertEqual(self.entries[path]["agent_tier"], tier)
                    for field in ("game_id", "level_id", "rng_seed", "commit_sha", "tick_rate_hz", "metric_label"):
                        self.assertEqual(raw[field], case[field])
                    for k, v in case["rules"].items():
                        self.assertEqual(raw["extra"][k], v)
                    for k, values in case["evidence"].items():
                        self.assertEqual(raw["extra"][k], values[idx])
                    self.assertEqual(src["final_score"], min(
                        e["final_score"] for e in self.entries.values() if e["game_id"] == game
                        and e["level_id"] == case["level_id"] and e["rng_seed"] == case["rng_seed"]
                        and e["agent_tier"] == tier and e["metric_label"] == case["metric_label"]))
                b, p = (Decimal(str(case[role]["final_score"])) for role in ("baseline", "pb"))
                self.assertLess(p, b)
                self.assertEqual(Decimal(str(case["saved"])), b - p)
                self.assertEqual(Decimal(str(case["reduction_pct"])), round((b - p) * 100 / b, 2))

    def test_no_cross_seed_or_unavailable_baseline(self):
        rows = self.report["pbs"]
        for p in rows:
            if p["baseline"]:
                self.assertEqual(self.entries[p["baseline"]["run_file"]]["rng_seed"], p["rng_seed"])
            else:
                self.assertEqual(p["result"], "no_baseline")
                self.assertNotIn("saved", p)
        scenoco = {p["rng_seed"]: (p["baseline"]["final_score"], p["pb"]["final_score"])
                   for p in rows if p["game_id"] == "ext_js_scenoco_three_race"}
        self.assertEqual(scenoco, {42: (3278, 2033), 99: (3276, 2032)})
        self.assertTrue(all(p["baseline"] is None for p in rows if p["game_id"] in (
            "drift_race_2d", "ext_js_night_rally", "ext_js_neuro_racer_lab", "javascript-racer")))
        self.assertNotIn("ext_js_racer_hard", {p["game_id"] for p in rows})
        for p in rows:
            if p["game_id"] == "ext_js_topdown_car":
                self.assertEqual(p["baseline"]["agent_id"], "baseline_lookahead")

    def test_ties_preserved(self):
        neon = {p["level_id"]: p for p in self.report["pbs"] if p["game_id"] == "ext_js_neon_roads"}
        self.assertEqual(neon["w1r1"]["result"], "tied")
        self.assertEqual(neon["w1r1"]["saved"], 0)
        self.assertEqual(len(neon["w10r3"]["equal_best_files"]), 2)
        self.assertEqual(neon["w10r3"]["saved"], 1)

    def test_actual_timer_and_units(self):
        ghost = self.cases["ext_py_ghostline_racer"]["pb"]
        self.assertEqual(ghost["final_score"], 4.227582)
        self.assertNotEqual(ghost["frames_or_moves"] / 60, ghost["final_score"])
        unicorn = self.cases["ext_js_unicorn_drift"]["pb"]
        self.assertEqual(unicorn["final_score"], 43.2)
        self.assertNotEqual(unicorn["frames_or_moves"] / 60, unicorn["final_score"])
        self.assertEqual(self.cases["ext_c_tmnf_c"]["saved"], 2810)
        self.assertEqual(self.cases["ext_js_slotcarsim"]["saved"], 94)
        self.assertEqual(self.cases["ext_js_neon_roads"]["saved"], 6)
        self.assertEqual(self.cases["ext_cpp_ai_racing_benchmark"]["pb"]["final_score"], 138.033341)

    def test_condition_changes_do_not_pair(self):
        e = self.record("ext_js_raceforge")
        key, reason = stats.assess(e)
        self.assertIsNone(reason)
        for name, change in (("rng_seed", 99), ("commit_sha", "ffffffff"), ("tick_rate_hz", 120),
                             ("level_id", "wrong"), ("game_id", "other"), ("metric_label", "ticks"),
                             ("track_id", "other"), ("track_seed", 0), ("laps", 3),
                             ("car_id", "sport"), ("obstacles", 9), ("ruleset", "casual"),
                             ("weather", "rain"), ("assist", True), ("mode", "custom")):
            with self.subTest(field=name):
                other = copy.deepcopy(e)
                (other if name in e else other["extra"])[name] = change
                self.assertNotEqual(stats.assess(other)[0], key)
        for game, name, change in (("ext_js_pocket_turbo_kingdom", "kart_id", "lumi"),
                                    ("ext_js_pocket_turbo_kingdom", "countdown_ticks", 218),
                                    ("ext_js_slotcarsim", "lane", 1),
                                    ("ext_js_slotcarsim", "stickiness", "arcade"),
                                    ("ext_js_neon_roads", "gravity", 999),
                                    ("ext_js_neon_roads", "jump_assist", True)):
            e = self.record(game)
            key = stats.assess(e)[0]
            e["extra"][name] = change
            self.assertNotEqual(stats.assess(e)[0], key)

    def test_ambiguous_completion_fails_closed(self):
        for game, field, value in (
            ("ext_js_pocket_turbo_kingdom", "lap_completed", 2),
            ("ext_js_scenoco_three_race", "finished", False),
            ("ext_js_scenoco_three_race", "solved", False),
            ("ext_js_raceforge", "lap_times_sec", [1, 2, 3]),
            ("ext_js_raceforge", "lap_times_sec", [1, 2, 3, 4]),
            ("ext_js_raceforge", "collisions", 1),
            ("ext_js_raceforge", "finished", False),
            ("ext_js_slotcarsim", "lap_ticks", [1, 2, 541]),
            ("ext_js_unicorn_drift", "crashes", 1),
            ("ext_js_velocity_rush", "respawns", 1),
            ("ext_js_neon_roads", "phase", "crashed"),
            ("ext_c_tmnf_c", "checkpoints", 2),
            ("ext_cpp_ai_racing_benchmark", "gates_passed", 40),
            ("ext_py_ghostline_racer", "finish_fraction", 0),
        ):
            with self.subTest(field=field, game=game):
                e = self.record(game)
                e["extra"][field] = value
                self.assertIsNone(stats.assess(e)[0])
        e = self.record("ext_js_raceforge")
        del e["extra"]["track_seed"]
        self.assertIsNone(stats.assess(e)[0])

    def test_invalid_metrics_or_unverified(self):
        e = self.record("ext_js_neon_roads")
        for key, value in (("metric_label", "progress_ratio"), ("metric_label", "score"),
                           ("higher_is_better", True), ("verified_double_run", False),
                           ("final_score", 1), ("final_score", 0), ("final_score", float("nan")),
                           ("action_count", 0), ("rng_seed", None), ("raw_failed", True)):
            with self.subTest(field=key, value=value):
                self.assertIsNone(stats.assess(dict(e, **{key: value}))[0])

    def test_binding_and_action_corruption(self):
        path = self.cases["ext_js_scenoco_three_race"]["pb"]["run_file"]
        e = self.entries[path]
        for field, val in (("rng_seed", 99), ("run_file", "../invalid.json"),
                           ("action_count", 0), ("final_score", 5), ("extra", {})):
            with self.assertRaises(ValueError):
                stats.load_run(self.root, dict(e, **{field: val}))
        run = json.loads((self.root / path).read_bytes())
        run["actions"][0]["s"] = 0.123456
        with patch.object(Path, "read_bytes", return_value=json.dumps(run).encode()):
            with self.assertRaisesRegex(ValueError, "动作摘要不一致"):
                stats.load_run(self.root, e)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument("--root", type=Path, default=ROOT)
    options, passthrough = parser.parse_known_args()
    ROOT = options.root
    unittest.main(argv=[__file__, *passthrough])
