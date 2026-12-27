"""离线运行 python3 -B -m unittest discover -s tests -p test_game_categories.py"""
import csv
import io
from collections import Counter, defaultdict
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from scripts import game_categories as gc  # noqa: E402


class Wave76ReportTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows = gc.load_wave76()
        cls.report = gc.build_report(cls.rows)
        cls.categories = cls.report["categories"]
        cls.envs = {e["game_id"]: e for e in cls.report["environments"]}
        cls.entries = gc.read_json(ROOT / "data/leaderboard.json")["entries"]

    def test_offline_rebuild_and_csv_import_agree(self):
        self.assertEqual(gc.OUTPUT.read_bytes(), gc.render(self.report).encode("utf-8"))
        stream = io.StringIO()
        csv.writer(stream).writerows([gc.HEADER, *self.rows])
        path = Mock()
        path.open.return_value = io.StringIO(stream.getvalue())
        self.assertEqual(gc.load_wave76(path), self.rows)
        path.open.return_value = io.StringIO(stream.getvalue().replace("ext_agduria", "other"))
        with self.assertRaisesRegex(ValueError, "快照"):
            gc.load_wave76(path)

    def test_each_environment_and_catalog_repo_exactly_once(self):
        self.assertEqual(len(self.categories), 13)
        self.assertEqual({c["name"] for c in self.categories}, {row[0] for row in self.rows})
        ids = [gid for c in self.categories for gid in c["game_ids"]]
        self.assertCountEqual(ids, {entry["game_id"] for entry in self.entries})
        self.assertCountEqual(ids, [env["game_id"] for env in self.report["environments"]])
        repos = [repo for c in self.categories for repo in c["catalog_repos"]]
        self.assertCountEqual(repos, [g["repo"] for g in gc.read_json(ROOT / "data/games.json")])
        for category in self.categories:
            self.assertTrue(category["description"])
            self.assertTrue(category["game_ids"])
            for gid in category["game_ids"]:
                self.assertEqual(self.envs[gid]["category_id"], category["id"])

    def test_counts_and_historical_boundaries(self):
        self.assertEqual(self.report["totals"], {
            "catalog_entries": 328, "environments": 644, "levels": 2933,
            "runs": 5097, "replays": 5097, "nonempty_replays": 4911, "empty_replays": 186,
            "cleared_runs": 2912, "cleared_levels": 2061, "cleared_environments": 456,
        })
        historical = self.report["wave76"]["totals"]
        self.assertEqual((historical["illustrations"], historical["redirects"],
                          historical["online_native_replays"]), (6, 23, 0))
        self.assertEqual(self.report["conflicts"]["wave76_counts"], [])
        self.assertEqual(self.report["conflicts"]["unlisted_replays"], [])
        self.assertEqual(len({e["level_id"] for e in self.entries}), 2727)
        self.assertEqual(len({(e["game_id"], e["level_id"]) for e in self.entries}), 2933)
        self.assertEqual(len({e["run_file"] for e in self.entries}), 5097)
        self.assertLess(len({e["determinism_hash"] for e in self.entries}), 5097)

    def test_each_category_recounted_from_board(self):
        sums = Counter()
        for category in self.categories:
            ids = set(category["game_ids"])
            runs = [e for e in self.entries if e["game_id"] in ids]
            clears = [e for e in runs if gc.is_cleared(e)]
            self.assertEqual(category["counts"], {
                "catalog_entries": len(category["catalog_repos"]),
                "environments": len(ids),
                "levels": len({(e["game_id"], e["level_id"]) for e in runs}),
                "runs": len(runs),
                "replays": len({e["run_file"] for e in runs}),
                "nonempty_replays": sum(e["action_count"] > 0 for e in runs),
                "empty_replays": sum(e["action_count"] == 0 for e in runs),
                "cleared_runs": len(clears),
                "cleared_levels": len({(e["game_id"], e["level_id"]) for e in clears}),
                "cleared_environments": len({e["game_id"] for e in clears}),
            })
            sums.update(category["counts"])
        self.assertEqual(sums, self.report["totals"])

    def test_revisions_and_collections(self):
        self.assertEqual(self.envs["ext_js_time_loan"]["category_id"], "shooter")
        self.assertEqual(self.envs["ext_js_asteroid_fleet"]["category_id"], "strategy")
        self.assertEqual(self.envs["ext_py_hakoiri"]["category_id"], "spatial")
        self.assertEqual(self.envs["ext_js_twang"]["category_id"], "rhythm")
        original = gc.index_wave(self.rows)
        revisions = self.report["conflicts"]["category_revisions"]
        self.assertEqual(len(revisions), 9)
        self.assertCountEqual([r["game_id"] for r in revisions],
                              [k for k, v in self.envs.items() if v["category_id"] != original[k][0]])
        for revision in revisions:
            self.assertTrue(revision["reason"])
            self.assertEqual(revision["from"], original[revision["game_id"]][0])
            self.assertEqual(revision["to"], self.envs[revision["game_id"]]["category_id"])
        suite = {e["category_id"] for e in self.envs.values() if e.get("catalog_repo") == "TMHSDigital/GH-Arcade"}
        self.assertEqual(suite, {"arcade", "physics", "shooter"})
        self.assertNotIn("catalog_repo", self.envs["2048"])
        self.assertEqual(self.envs["ext_2048"]["catalog_repo"], "gabrielecirulli/2048")
        self.assertNotIn("catalog_repo", self.envs["ext_js_asteroids"])
        self.assertEqual(self.envs["ext_asteroids"]["catalog_repo"], "dmcinnes/HTML5-Asteroids")
        self.assertEqual(self.report["catalog_links"], {
            "linked_environments": 268, "linked_repos": 129, "unlinked_environments": 376,
            "unlinked_repos": 199,
        })

    def test_replay_discrepancies_do_not_replace_site_flags(self):
        issues = self.report["conflicts"]
        self.assertEqual(len(issues["clear_flag"]), 45)
        self.assertEqual(len({x["run_file"] for x in issues["clear_flag"]}), 45)
        self.assertEqual(len(issues["clear_rule_on_raw_file"]), 26)
        self.assertEqual(len(issues["double_run_flag"]), 56)
        self.assertTrue(all(x["leaderboard"] is True and x["replay"] is None for x in issues["double_run_flag"]))
        self.assertEqual(len(issues["cleared_empty_actions"]), 6)
        self.assertTrue(all("ext_js_marble_race" in p for p in issues["cleared_empty_actions"]))


class ValidationTests(unittest.TestCase):
    def test_reject_duplicate_bad_category_and_counts(self):
        row = ["棋类对弈", "game", 1, 2, 1, 0, 0, 0]
        for rows in ([row, row], [["未知", *row[1:]]], [[*row[:4], 3, 0, 0, 0]], [row[:-1]]):
            with self.subTest(rows=rows), self.assertRaises(ValueError):
                gc.index_wave(rows)
        with self.assertRaisesRegex(ValueError, "new_game"):
            gc.require_same_ids("榜单", {"old_game"}, {"new_game"})

    def test_missing_duplicate_and_misbound_replays_are_rejected(self):
        entry = {"game_id": "g", "level_id": "a", "run_file": "one.json", "agent_id": "agent",
                 "rng_seed": 1, "action_count": 1, "determinism_hash": "hash", "final_score": 0}
        run = dict(entry, actions=["left"])
        for changed in ({"game_id": "h"}, {"level_id": "b"}, {"actions": []}):
            with patch.object(gc, "read_json", return_value={**run, **changed}), self.assertRaises(ValueError):
                gc.replay_stats([entry], {"one.json": None}, defaultdict(list))
        with patch.object(gc, "read_json", return_value=run), self.assertRaisesRegex(ValueError, "重复"):
            gc.replay_stats([entry, entry], {"one.json": None}, defaultdict(list))
        with self.assertRaisesRegex(ValueError, "不存在"):
            gc.replay_stats([entry], {}, defaultdict(list))


if __name__ == "__main__":
    unittest.main()
