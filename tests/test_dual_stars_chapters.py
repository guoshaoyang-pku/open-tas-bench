"""python3 -B tests/test_dual_stars_chapters.py — synthetic capture, no local game needed."""
from bisect import bisect_left, bisect_right
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from native_replays import digest
from showcase import independent

TICKS = [0, 692, 1990, 2715, 4009, 6589, 8120, 9938, 11033, 17022, 17914, 19050, 19954, 28993, 49635]


class Chapters(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)

        def save(name, data):
            p = self.root / name
            p.write_bytes(data)
            return dict(path=name, sha256=digest(p))

        route, levels, frames, self.stills = [], [], [], []
        for i, (start, end) in enumerate(zip(TICKS, TICKS[1:])):
            key = dict(index=i, name=f"level {i}")
            route.append(dict(**key, start_tick=start, clear_tick=end))
            state = dict(tick=end, deaths=0, status="complete" if i == 13 else "playing")
            levels.append(dict(**key, first_tick=start, end_tick=end, state=state))
            tick = start if i >= 4 else start + 110
            name = f"L{i - (i >= 4):02}-t{tick:05}-test.png"
            frames.append(dict(**save(name, b"\x89PNG\r\n\x1a\n"), text=key["name"]))
            self.stills.append(dict(file="png/" + name, sha256=frames[-1]["sha256"][7:],
                                    state=dict(i=i, name=key["name"], tick=tick)))
        self.log = self.root / "frames.jsonl"
        with self.log.open("w") as stream:
            for tick in [*range(2, 49635, 2), 49635]:
                src, shown = bisect_left(TICKS, tick) - 1, bisect_right(TICKS[:-1], tick) - 1
                status = "complete" if tick == 49635 else "playing"
                stream.write(f'[{tick},{src},{shown},0,0,"{status}","hash"]\n')
        movie = dict(**save("full.mp4", b"movie"), frames=24818)
        self.capture = dict(inputs="zip", movie=dict(decoded=True, sha256=movie["sha256"][7:]),
                            levels=levels, fps=60, rate=120, ticks=49635, samples=24818,
                            frame_log=digest(self.log)[7:])
        self.proof = dict(capture=self.capture, original=dict(zip_sha256="zip", route=route))
        self.item = dict(id="dual-stars", movie=movie, frames=frames, poster=0, title="test",
                         scope="local", description="test", track="iwanna", chapters=["untrusted"])

    def build(self, fps=60):
        (self.root / "stills.json").write_text(json.dumps(dict(frames=self.stills)))
        path = self.root / "full.json"
        path.write_text(json.dumps(self.proof))
        self.item["evidence"] = dict(path=path.name, sha256=digest(path))
        with patch("showcase.video_info", return_value=dict(frames=24818, fps=fps)):
            return independent(self.root, [self.item], [])[0]

    def test_displayed_level_and_zero_based_pts(self):
        marks = self.build()["chapters"]
        self.assertEqual([m["video_frame"] for m in marks],
                         [0, 345, 994, 1357, 2004, 3294, 4059, 4968, 5516, 8510, 8956, 9524, 9976, 14496])
        self.assertEqual([marks[i]["video_tick"] for i in (0, 1, 3, 13)], [2, 692, 2716, 28994])
        self.assertEqual([m["photo"] for m in marks], list(range(14)))
        self.assertEqual([marks[i]["photo_tick"] for i in (0, 4, 13)], [110, 4009, 28993])

    def test_reject_wrong_rate_recording_and_log(self):
        with self.assertRaises(ValueError):
            self.build(30)
        self.log.write_text(self.log.read_text().replace("[692,0,1,", "[692,0,0,"))
        with self.assertRaisesRegex(ValueError, "receipt"):
            self.build()
        self.capture["frame_log"] = digest(self.log)[7:]
        with self.assertRaisesRegex(ValueError, "frame 345"):
            self.build()
        self.capture["movie"]["sha256"] = "other"
        with self.assertRaisesRegex(ValueError, "recording"):
            self.build()

    def test_missing_still_and_legacy_items(self):
        self.stills[4]["state"]["i"] = 3
        with self.assertRaisesRegex(ValueError, "PNG"):
            self.build()
        self.stills[4]["state"]["i"] = 4
        self.item["frames"].pop()
        self.stills.pop()
        with self.assertRaisesRegex(ValueError, "chapter media"):
            self.build()
        self.item["id"] = "dual-stars-11"
        self.assertNotIn("chapters", self.build(30))
        self.item.update(id="dual-stars", movie=None)
        self.assertNotIn("chapters", self.build())


if __name__ == "__main__":
    unittest.main()
