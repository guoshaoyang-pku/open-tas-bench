"""Run with python3 -B tests/test_native_replays.py. No game, network, or browser."""
import json
from pathlib import Path
import struct
import sys
import tempfile
import unittest
from unittest.mock import patch
import zlib

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/"scripts"))
import native_replays as native
import import_native
import showcase


def png():
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind+data))
    header = struct.pack(">IIBBBBB", 128, 72, 8, 0, 0, 0, 0)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header)
            + chunk(b"IDAT", zlib.compress(bytes(129 * 72))) + chunk(b"IEND", b""))


class NativeTests(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.root = Path(work.name)
        self.folder = self.root/"media"
        self.folder.mkdir()
        self.entry = dict(run_file="submissions/runs/source.json", game_id="example", agent_id="test",
                          level_id="01", rng_seed=42, frames_or_moves=60, final_score=100,
                          determinism_hash="sha256:"+"f"*64)
        self.run = self.root/self.entry["run_file"]
        self.run.parent.mkdir(parents=True)
        self.run.write_text(json.dumps(dict(self.entry, commit_sha="1"*40)))
        image = self.folder/"frame.png"
        image.write_bytes(png())
        receipt = self.folder/"evidence.json"
        receipt.write_text(json.dumps({**self.entry, "run_sha256":native.digest(self.run),
                                       "images":[native.digest(image)]}))
        self.card = dict(self.entry, id="test", title="TAS </script>", genre="test", result="goal",
                         description="1 second", source="1"*40, run_sha256=native.digest(self.run),
                         observed_hash=self.entry["determinism_hash"], poster=0,
                         evidence=dict(path=receipt.name, sha256=native.digest(receipt)),
                         frames=[dict(n=1, path=image.name, sha256=native.digest(image), text="Start")])

    def publish(self, cards=None):
        (self.folder/"native-catalog.json").write_text(json.dumps(cards or [self.card]))
        return native.publish(self.folder, [self.entry], self.root)

    def test_binding_and_fallback(self):
        self.assertTrue(self.publish()[0]["verified"])
        self.assertNotIn("TAS </script>", (self.folder/"native.html").read_text())
        self.card["observed_hash"] = None
        with self.assertRaises(ValueError):
            self.publish()
        self.card["limitations"] = "Only the score was reproduced"
        self.assertFalse(self.publish()[0]["verified"])

    def test_wrong_run_commit_game_and_duplicates(self):
        for changes in (dict(run_file="other"), dict(game_id="wrong"), dict(source="2"*40),
                        dict(determinism_hash="sha256:"+"0"*64), dict(id="../archive"), dict(poster=2)):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                self.publish([{**self.card, **changes}])
        with self.assertRaises(ValueError):
            self.publish([self.card, dict(self.card, id="different")])
        self.run.write_text(self.run.read_text()+"\n")
        with self.assertRaises(ValueError):
            self.publish()

    def test_frame_integrity_and_timeline(self):
        with self.assertRaises(ValueError):
            self.publish([dict(self.card, frames=2*self.card["frames"])])
        (self.folder/"frame.png").write_bytes(b"replaced")
        with self.assertRaises(ValueError):
            self.publish()
        for filename in ("../frame.png", "/frame.png", "https://example.org/a.png", "a#b.png"):
            with self.subTest(filename=filename), self.assertRaises(ValueError):
                native.asset(self.folder, dict(path=filename), ".png")

    def test_only_single_silent_video(self):
        good = dict(codec_type="video", codec_name="h264", nb_frames="90", avg_frame_rate="30/1",
                    duration="3.0", width=1280, height=720)
        with patch.object(native.subprocess, "check_output") as probe:
            probe.return_value = json.dumps({"streams": [good]})
            self.assertEqual(native.video_info(Path("film.mp4"))["fps"], 30)
            for tracks in ([good, {"codec_type": "audio"}], [], [dict(good, duration="2.0")],
                           [dict(good, avg_frame_rate="0/0")]):
                with self.subTest(tracks=tracks), self.assertRaises(ValueError):
                    probe.return_value = json.dumps({"streams": tracks})
                    native.video_info(Path("film.mp4"))

    def test_receipt_must_contain_the_actual_image_and_run(self):
        evidence = self.folder / "evidence.json"
        base = json.loads(evidence.read_bytes())
        for field in ("images", "run_file", "determinism_hash", "run_sha256"):
            evidence.write_text(json.dumps({**base, field: "unrelated"}))
            self.card["evidence"]["sha256"] = native.digest(evidence)
            with self.subTest(field=field), self.assertRaisesRegex(ValueError, "reference"):
                self.publish()

    def test_scope_counters_distinguish_images_from_upstream_plots(self):
        cards = [dict(game_id=g, coverage=c, movie=m, verified=True, frames=[1, 2])
                 for g, c, m in (("A", "game", True), ("A", "game", False),
                                 ("B", "prefix", False), ("C", "diagram", False))]
        entries = [{"game_id": g} for g in "AABCD"]
        report = native.coverage_report(entries, cards, [dict(name="one", games=["A", "C"])])
        totals = report["totals"]
        self.assertEqual((totals["environments"], totals["runs"]), (4, 5))
        self.assertEqual(totals["game"], dict(environments=1, runs=2, movies=1, stills=4))
        self.assertEqual(totals["including_prefix"]["environments"], 2)
        self.assertEqual(report["categories"][0]["all_media"]["environments"], 2)
        for coverage in ("prefix", "diagram", "made-up"):
            with self.subTest(coverage=coverage), self.assertRaises(ValueError):
                self.publish([dict(self.card, coverage=coverage)])
        result = self.publish([dict(self.card, coverage="diagram", limitations="Physics plot")])
        self.assertEqual(result[0]["coverage"], "diagram")

    def package(self):
        (self.folder / "gallery").mkdir()
        for asset in [self.card["evidence"], *self.card["frames"]]:
            path = self.folder / asset["path"]
            asset["path"] = "gallery/" + path.name
            path.rename(self.folder / asset["path"])
        catalog = self.folder / "native-catalog.json"
        catalog.write_text(json.dumps([self.card]))
        return catalog

    def merge(self, *packages):
        return import_native.merge(self.root/"out", packages, [self.entry], self.root)

    def test_atomic_import_rejects_a_late_conflict_and_bad_asset(self):
        catalog = self.package()
        catalog.write_text(json.dumps([self.card, dict(self.card, title="changed")]))
        with self.assertRaisesRegex(ValueError, "Conflicting"):
            self.merge(self.folder)
        self.assertFalse((self.root/"out").exists())
        catalog.write_text(json.dumps([self.card]))
        (self.folder/"gallery/frame.png").write_bytes(b"altered")
        with self.assertRaisesRegex(ValueError, "Content differs"):
            self.merge(self.folder)
        self.assertFalse((self.root/"out").exists())

    def test_import_preserves_local_scope_and_rejects_changes(self):
        self.card["limitations"] = "Only the opening"
        catalog = self.package()
        self.assertEqual(self.merge(self.folder), ["test"])
        output = self.root/"out/native-catalog.json"
        before = json.dumps([dict(self.card, coverage="prefix")])
        output.write_text(before)
        self.assertEqual(self.merge(self.folder), [])
        catalog.write_text(json.dumps([dict(self.card, coverage="game")]))
        with self.assertRaisesRegex(ValueError, "Conflicting"):
            self.merge(self.folder)
        self.assertEqual(output.read_text(), before)

    def test_movie_can_only_be_attached_to_the_correct_input(self):
        self.package()
        films = self.root/"movies"
        (films/"gallery").mkdir(parents=True)
        raw = films/"gallery/film.mp4"
        raw.write_bytes(b"mocked probe")
        proof = films/"gallery/film.json"
        proof.write_text(json.dumps({**self.entry, "source":self.card["run_sha256"], "film":native.digest(raw)}))
        row = {k: self.card[k] for k in ("id", "run_file", "run_sha256", "observed_hash", "source")}
        row["movie"] = dict(frames=12, path="gallery/film.mp4", sha256=native.digest(raw), text="Full run",
                            proof=dict(path="gallery/film.json", sha256=native.digest(proof)))
        extra = films/"native-videos.json"
        extra.write_text(json.dumps([dict(row, run_sha256="0"*64)]))
        with self.assertRaisesRegex(ValueError, "does not match"):
            self.merge(films, self.folder)
        self.assertFalse((self.root/"out").exists())
        with patch.object(native, "video_info", return_value=dict(frames=12, fps=60)):
            extra.write_text(json.dumps([row]))
            self.assertEqual(self.merge(films, self.folder), ["test"])
            self.assertEqual(self.merge(films, self.folder), [])
            self.assertEqual(json.loads((self.root/"out/native-catalog.json").read_bytes())[0]["movie"],row["movie"])
            row["movie"]["text"] = "Changed later"
            extra.write_text(json.dumps([row]))
            with self.assertRaisesRegex(ValueError, "replace"):
                self.merge(films)

    def test_import_rejects_destination_symlink_and_non_gallery_paths(self):
        (self.folder/"native-catalog.json").write_text(json.dumps([self.card]))
        with self.assertRaisesRegex(ValueError, "gallery asset"):
            self.merge(self.folder)
        self.package()
        output = self.root/"out"
        output.mkdir()
        (output/"gallery").symlink_to(self.root, target_is_directory=True)
        with self.assertRaisesRegex(ValueError, "gallery asset"):
            self.merge(self.folder)

    def test_independent_capture_cannot_claim_board_identity(self):
        item = {k: self.card[k] for k in ("id", "title", "frames", "description", "poster", "evidence")}
        item.update(track="iwanna", scope="local")
        self.assertEqual(len(showcase.independent(self.folder,[item],[])),1)
        for field in ("verified", "run_file", "game_id"):
            with self.subTest(field=field), self.assertRaisesRegex(ValueError, "Ambiguous"):
                showcase.independent(self.folder, [{**item, field: self.entry.get(field, True)}], [])
        with self.assertRaisesRegex(ValueError, "Ambiguous"):
            showcase.independent(self.folder,[item],["test"])


if __name__ == "__main__":
    unittest.main()
