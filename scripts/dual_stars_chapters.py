"""Derive Dual Stars chapter marks from the complete capture. No media is rewritten."""
from bisect import bisect_left, bisect_right
import json
from pathlib import Path

if __package__:
    from .native_replays import asset
else:
    from native_replays import asset


def chapters(folder, item, evidence, movie):
    if not all(key in evidence for key in ("capture", "original")):
        raise ValueError("Missing Dual Stars full capture receipt")
    capture, original = evidence["capture"], evidence["original"]
    levels, route = capture["levels"], original["route"]
    if (capture["inputs"] != original["zip_sha256"] or not capture["movie"]["decoded"]
            or movie["sha256"] != "sha256:" + capture["movie"]["sha256"]
            or not movie["fps"] == capture["fps"] == 60 or capture["rate"] != 120
            or not movie["frames"] == capture["samples"] == 24818 or capture["ticks"] != 49635
            or not len(route) == len(levels) == 14 or levels[-1]["state"]["status"] != "complete"):
        raise ValueError("Expected the complete 49,635-tick Dual Stars recording")

    marks, starts, ends = [], [], []
    for i, (level, ref) in enumerate(zip(levels, route)):
        start, end = level["first_tick"], level["end_tick"]
        if (not level["index"] == ref["index"] == i or level["name"] != ref["name"]
                or type(start) is not int or type(end) is not int or end <= start
                or start != (ends[-1] if ends else 0) or start != ref["start_tick"]
                or not end == ref["clear_tick"] == level["state"]["tick"] or level["state"]["deaths"]):
            raise ValueError(f"Inconsistent Dual Stars transition L{i:02}")
        starts.append(start)
        ends.append(end)
        marks.append(dict(name=level["name"], first_tick=start))
    if ends[-1] != capture["ticks"]:
        raise ValueError("Incomplete route")

    # Even clear ticks already display the next level. Odd ones appear one tick later.
    path = Path(item["evidence"]["path"]).with_name("frames.jsonl").as_posix()
    log = asset(folder, dict(path=path, sha256="sha256:" + capture["frame_log"]), ".jsonl")
    count = 0
    with log.open(encoding="utf-8") as stream:
        for count, line in enumerate(stream, 1):
            n = count - 1
            tick, source, shown, _, _, status, _ = json.loads(line)
            if (n >= movie["frames"] or tick != min(2 * count, capture["ticks"])
                    or source != bisect_left(ends, tick) or shown != bisect_right(starts, tick) - 1
                    or status != ("complete" if tick == capture["ticks"] else "playing")):
                raise ValueError(f"Bad Dual Stars sample at frame {n}")
            if "video_frame" not in marks[shown]:
                marks[shown].update(video_frame=n, video_tick=tick)
    if count != movie["frames"]:
        raise ValueError("Truncated Dual Stars frame log")

    # A transition PNG can belong to L03's inputs but already show L04.
    manifest = log.with_name("stills.json")
    if not manifest.resolve().is_relative_to(folder.resolve()):
        raise ValueError("Nonlocal Dual Stars stills")
    stills = json.loads(manifest.read_text(encoding="utf-8"))["frames"]
    previous = 0
    for i, (picture, still) in enumerate(zip(item["frames"], stills, strict=True)):
        state = still["state"]
        tick, shown = state["tick"], state["i"]
        if (picture["sha256"] != "sha256:" + still["sha256"]
                or Path(picture["path"]).name != Path(still["file"]).name
                or type(tick) is not int or not previous < tick <= ends[-1]
                or shown != bisect_right(starts, tick) - 1 or state["name"] != marks[shown]["name"]):
            raise ValueError("Misordered or mislabeled native PNG")
        previous = tick
        mark = marks[shown]
        if "photo" not in mark:
            mark.update(photo=i, photo_tick=tick)
    if any("photo" not in mark or "video_frame" not in mark for mark in marks):
        raise ValueError("Missing Dual Stars chapter media")
    return marks


if __name__ == "__main__":
    import argparse
    if __package__:
        from .showcase import independent
    else:
        from showcase import independent

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="offline export containing collection.json")
    folder = parser.parse_args().folder
    data = json.loads((folder / "collection.json").read_text(encoding="utf-8"))
    item, = [x for x in data["independent"] if x["id"] == "dual-stars"]
    if not item.get("movie"):
        parser.error("No complete recording in this export")
    record, = independent(folder, [item], [])
    print(json.dumps(record["chapters"], ensure_ascii=False, indent=2))
