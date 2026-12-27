"""Build an offline native media gallery, bound to the exact local leaderboard inputs."""
from __future__ import annotations

from hashlib import sha256
import json
from pathlib import Path
import re
import struct
import subprocess

ROOT = Path(__file__).resolve().parents[1]
NAME = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
HASH = re.compile(r"sha256:[a-f0-9]{64}")
COMPONENT = re.compile(r"[a-zA-Z0-9_.-]+")
FIELDS = ("game_id", "agent_id", "level_id", "determinism_hash", "rng_seed", "frames_or_moves", "final_score")


def digest(file):
    h = sha256()
    with file.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(chunk)
    return "sha256:" + h.hexdigest()


def asset(folder: Path, item: dict, suffix: str) -> Path:
    ref = item["path"]
    parts = ref.split("/")
    if not ref.endswith(suffix) or any(not COMPONENT.fullmatch(p) or p in (".", "..") for p in parts):
        raise ValueError(f"Invalid asset path {ref}")
    path = folder / ref
    if not path.resolve().is_relative_to(folder.resolve()) or not path.is_file():
        raise ValueError(f"Missing local media {ref}")
    if digest(path) != item["sha256"]:
        raise ValueError(f"Content differs from the supplied receipt for {ref}")
    return path


def receipt_strings(data):
    """Shared receipts can contain several different runs, including nested capture logs."""
    if isinstance(data, str):
        yield data.removeprefix("sha256:")
    elif isinstance(data, list):
        for value in data:
            yield from receipt_strings(value)
    elif isinstance(data, dict):
        for value in data.values():
            yield from receipt_strings(value)


def check_references(receipt, card, media):
    """Check that replay identifiers and media digests actually occur in the capture record."""
    values = set(receipt_strings(receipt))
    expected = [card["run_file"], card["run_sha256"], card["game_id"], *[x["sha256"] for x in media]]
    if card.get("observed_hash"):
        expected.append(card["observed_hash"])
    if any(value.removeprefix("sha256:") not in values for value in expected):
        raise ValueError(f"Missing input, state or image reference in the receipt for {card['id']}")


def verify_movie(folder, item, receipt):
    movie = item["movie"]
    if "proof" in movie:
        receipt = json.loads(asset(folder, movie["proof"], ".json").read_bytes())
        if not isinstance(movie.get("text"), str) or not movie["text"].strip():
            raise ValueError("Describe the recording and its timing")
    check_references(receipt, item, [movie])
    measured = video_info(asset(folder, movie, ".mp4"))
    if measured["frames"] != movie.get("frames"):
        raise ValueError("Video length differs from capture receipt")
    return {**movie, **measured}


def video_info(path: Path):
    data = subprocess.check_output(["ffprobe", "-v", "error", "-of", "json", "-show_entries",
                                    "stream=codec_type,codec_name,width,height,avg_frame_rate,nb_frames,duration",
                                    str(path)])
    streams = json.loads(data)["streams"]
    if len(streams) != 1 or streams[0]["codec_type"] != "video" or streams[0]["codec_name"] != "h264":
        raise ValueError(f"Expected exactly one silent H.264 stream for {path.name}")
    stream, = streams
    n, d = map(int, stream["avg_frame_rate"].split("/"))
    frames = int(stream["nb_frames"])
    if n <= 0 or d <= 0 or frames <= 0 or abs(float(stream["duration"]) * n / d - frames) > 1.05:
        raise ValueError(f"Invalid media duration for {path.name}")
    return dict(frames=frames, fps=n / d, width=stream["width"], height=stream["height"])


def bind(item, entry, root=ROOT):
    """A file identity match is distinct from reproducing its trajectory on a new host."""
    run_file = entry["run_file"]
    if not re.fullmatch(r"submissions/runs/[A-Za-z0-9_.-]+\.json", run_file):
        raise ValueError("Unexpected source path")
    file = root/run_file
    if not file.resolve().is_relative_to(root.resolve()) or digest(file) != item["run_sha256"]:
        raise ValueError(f"Changed input {run_file}")
    run = json.loads(file.read_text(encoding="utf-8"))
    if (item["run_file"] != run_file or item["game_id"] != entry["game_id"]
            or not HASH.fullmatch(item["determinism_hash"])
            or item["determinism_hash"] != entry["determinism_hash"]
            or any(run.get(field) != entry.get(field) for field in FIELDS)
            or not item["source"] or run.get("commit_sha") != item["source"]):
        raise ValueError(f"Leaderboard, source or input mismatch for {run_file}")
    observed = item.get("observed_hash")
    if observed is not None and not HASH.fullmatch(observed):
        raise ValueError(f"Bad observed hash for {run_file}")
    exact = observed == entry["determinism_hash"]
    if not exact and not item.get("limitations", "").strip():
        raise ValueError(f"Describe the reproduction gap for {run_file}")
    return exact


def rally_timeline(folder, card, receipt, movie, root):
    """Bind each HUD sample to actual RLE input and the decoded video timebase."""
    ref = card["timeline"]
    data = json.loads(asset(folder, ref, ".json").read_bytes())
    source = json.loads((root/card["run_file"]).read_bytes())
    if (not movie or card["game_id"] != "ext_js_night_rally" or
            not data["run_file"] == receipt["run_file"] == card["run_file"] or
            not movie["sha256"] == receipt["video_sha256"] or ref["sha256"] != receipt["files"]["timeline.json"]
            or not receipt["renderer_determinism_hash"] == receipt["stills_determinism_hash"] ==
            card["observed_hash"] == source["determinism_hash"] or
            not data["tick_rate_hz"] == source["tick_rate_hz"] == 120 or
            not data["fps"] == movie["fps"] == 30 or
            not len(data["frames"]) == data["frame_count"] == movie["frames"] or
            not data["steps"] == source["frames_or_moves"] == data["finish_step"]):
        raise ValueError("Incompatible rally recording")
    controls = []
    for count, *control in source["actions"]:
        if type(count) is not int or not 0 < count <= data["steps"] - len(controls) or len(control) != 4:
            raise ValueError("Invalid rally input segment")
        controls.extend([control] * count)
    if len(controls) != data["steps"] or (len(controls)+3)//4 != movie["frames"]:
        raise ValueError("Wrong number of rally inputs")
    frames = []
    for i, sample in enumerate(data["frames"]):
        step = min(4*i+4, len(controls))
        if (sample["frame"] != i or sample["step_from"] != 4*i+1 or sample["step"] != step or
                sample["input"] != controls[step-1] or abs(sample["pts_s"] - i/30) > .00001):
            raise ValueError("Misaligned rally frame")
        frames.append([step, sample["time"], sample["speed_kmh"], sample["surface"], *sample["input"]])
    events = []
    for ev in data["events"]:
        n = ev["frame"]
        if (type(n) is not int or not 0 <= n < len(frames) or events and n <= events[-1][0]
                or not 4*n < ev["step"] <= ev["sample_step"] == frames[n][0]
                or [ev["time"], ev["speed_kmh"], ev["surface"]] != frames[n][1:4]):
            raise ValueError("Invalid rally event")
        events.append([n, ev["label"]])
    if not events or events[0][0] != 0 or events[-1][0] != movie["frames"] - 1:
        raise ValueError("Incomplete rally timeline")
    return dict(events=events, frames=frames, path=ref["path"], sha256=ref["sha256"])


def evidence_scope(entry, receipt):
    """Describe what the leaderboard digest actually covers, independently of the renderer."""
    game = entry["game_id"]
    if game.startswith("tatham-") and entry["agent_id"].startswith("tatham_native_c_solver:"):
        return dict(basis="solution", note="按解答顺序展示棋盘。榜单摘要核对求解器输出，图中没有搜索过程。")
    if game == "ext_js_drift_duel":
        extra = receipt.get("verification", {}).get("post_finish_ticks")
        if type(extra) is int and extra > 0:
            return dict(basis="continued", note=f"玩家冲线后，原策略又模拟了 {extra:,} 步，直至对手完赛。完整摘要包含这段续算。")
    if game == "ext_js_dungeonscoundrel" and receipt.get("source_equals_git_head") is False:
        source = receipt.get("upstream_commit", "")
        if not re.fullmatch(r"[0-9a-f]{40}", source):
            raise ValueError("Missing actual client revision for adapter-assisted play")
        return dict(basis="assisted", actual_source=source,
                    note="第 6、18 步的回避按钮不可用，适配器执行了这两步。复跑源码版本与提交所填版本不同。")
    return dict(basis="replay", note="")


def verify_card(item, entry, folder, root=ROOT):
    exact = bind(item, entry, root)
    receipt = json.loads(asset(folder, item["evidence"], ".json").read_text(encoding="utf-8"))
    if not isinstance(receipt, dict) or not receipt:
        raise ValueError("A nonempty source receipt is required")
    frames = item["frames"]
    if (not frames or type(item["poster"]) is not int or not 0 <= item["poster"] < len(frames)
            or not all(item.get(k) for k in ("title", "genre", "description", "result"))):
        raise ValueError(f"Incomplete gallery entry for {item['id']}")
    last = -1
    for frame in frames:
        f = asset(folder, frame, ".png")
        with f.open("rb") as stream:
            head = stream.read(24)
        if (len(head) != 24 or head[:8] != b"\x89PNG\r\n\x1a\n" or head[12:16] != b"IHDR"
                or min(struct.unpack(">II", head[16:24])) < 64
                or type(frame["n"]) is not int or frame["n"] <= last):
            raise ValueError(f"Unordered timeline or invalid PNG for {f.name}")
        last = frame["n"]
    check_references(receipt, item, frames)
    movie = verify_movie(folder, item, receipt) if item.get("movie") else None
    timeline = rally_timeline(folder, item, receipt, movie, root) if item.get("timeline") else None
    coverage = item.get("coverage", "game")
    if coverage not in ("game", "prefix", "diagram") or coverage != "game" and not item.get("limitations", "").strip():
        raise ValueError("Missing or invalid rendering scope")
    return {**item, "evidence_scope": evidence_scope(entry, receipt),
            "timeline": timeline, "coverage": coverage, "movie": movie, "verified": exact, "agent_id": entry["agent_id"],
            "level_id": entry["level_id"], "steps": entry["frames_or_moves"], "score": entry["final_score"]}


def category_data(groups, entries, cards):
    """Count game_id, (game_id, level_id) and leaderboard rows independently."""
    by_env = {}
    for e in entries:
        by_env.setdefault(e["game_id"], []).append(e)
    seen = set()
    results = []
    for group in groups:
        games = []
        for gid in group["games"]:
            if gid not in by_env or gid in seen:
                raise ValueError(f"Unknown or duplicate environment {gid}")
            seen.add(gid)
            rows = by_env[gid]
            captures = [dict(id=c["id"], title=c["title"], verified=c["verified"],
                             coverage=c.get("coverage", "game"), video=bool(c["movie"]), image=c["frames"][c["poster"]]["path"])
                        for c in cards if c["game_id"] == gid]
            games.append(dict(id=gid, runs=len(rows), levels=len({r.get("level_id") for r in rows}),
                              clears=sum(bool(r["prestige"]["cleared"]) for r in rows),
                              metrics=sorted({r.get("metric_label") or "score" for r in rows}),
                              media=captures))
        if not games:
            raise ValueError("Empty game category")
        results.append(dict(name=group["name"], description=group["description"], example=group["example"],
                            games=games))
    if seen != set(by_env):
        raise ValueError("Some environments are missing from the category map")
    return results


def coverage_report(entries, cards, groups=()):
    """Count only leaderboard-bound captures. Multiple runs can share one environment."""
    def counts(rows, media):
        def tally(matching):
            return dict(environments=len({c["game_id"] for c in matching}), runs=len(matching),
                        stills=sum(len(c["frames"]) for c in matching),
                        movies=sum(bool(c.get("movie")) for c in matching))

        game = [c for c in media if c["coverage"] == "game"]
        actual = [c for c in media if c["coverage"] != "diagram"]
        matched = [c for c in game if c["verified"]]
        def by_basis(kind):
            return tally([c for c in matched if c.get("evidence_scope", {}).get("basis", "replay") == kind])
        return dict(environments=len({e["game_id"] for e in rows}), runs=len(rows),
                    levels=len({(e["game_id"], e.get("level_id")) for e in rows}),
                    all_media=tally(media), game=tally(game), including_prefix=tally(actual),
                    prefix=tally([c for c in media if c["coverage"] == "prefix"]),
                    diagram=tally([c for c in media if c["coverage"] == "diagram"]),
                    matching_digest=tally(matched),
                    digest_by_basis={kind: by_basis(kind) for kind in ("replay", "solution", "continued", "assisted")},
                    with_video=tally([c for c in game if c.get("movie")]))

    categories = []
    for group in groups:
        games = set(group["games"])
        categories.append(dict(name=group["name"], **counts(
            [e for e in entries if e["game_id"] in games],
            [c for c in cards if c["game_id"] in games])))
    return dict(scope="leaderboard", totals=counts(entries, cards), categories=categories)


def attach_moments(folder: Path, cards: list[dict]) -> None:
    """Attach optional key moments only when id, run digest, and video digest all match."""
    path = folder / "evidence" / "moments.json"
    if not path.is_file():
        return
    rows = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(rows, list):
        raise ValueError("Expected moments.json to be a list")
    by_id = {}
    for row in rows:
        if not isinstance(row, dict) or "id" not in row or row["id"] in by_id:
            raise ValueError("Invalid or duplicate entry in moments.json")
        by_id[row["id"]] = row
    for card in cards:
        item = by_id.get(card["id"])
        movie = card.get("movie")
        if (not item or not movie or item.get("run_sha256") != card["run_sha256"]
                or item.get("video_sha256") != movie["sha256"]):
            continue
        moments = item.get("moments")
        if not isinstance(moments, list) or not moments:
            raise ValueError(f"Invalid moments list for {card['id']}")
        for m in moments:
            if (not isinstance(m, dict)
                    or type(m.get("frame")) is not int or not 0 <= m["frame"] < movie["frames"]
                    or type(m.get("tick")) is not int or m["tick"] < 1
                    or not isinstance(m.get("label"), str) or not m["label"].strip()
                    or not isinstance(m.get("note"), str) or not m["note"].strip()
                    or not isinstance(m.get("keys"), list)
                    or any(not isinstance(k, str) for k in m["keys"])):
                raise ValueError(f"Invalid moment entry for {card['id']}")
        card["moments"] = moments


def attach_source_grades(folder: Path, cards: list[dict]) -> None:
    """Attach optional source provenance grades bound to id, game_id, and run digest."""
    path = folder / "evidence" / "sourcegrade.json"
    if not path.is_file():
        return
    grades = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(grades, dict):
        raise ValueError("Expected sourcegrade.json to be an object")
    for card in cards:
        row = grades.get(card["id"])
        if (not isinstance(row, dict)
                or row.get("game_id") != card["game_id"]
                or row.get("run_sha256") != card["run_sha256"]):
            continue
        card["source_grade"] = {
            "grade": row["grade"],
            "label": row["label"],
            "reason": row["reason"],
            "client_full": bool(row["client_full"]),
            "native_visual": bool(row["native_visual"]),
            "known_divergence": bool(row["known_divergence"]),
        }


def publish(folder: Path, entries, root=ROOT):
    catalog = json.loads((folder/"native-catalog.json").read_text(encoding="utf-8"))
    cards = []
    by_file = {entry["run_file"]: entry for entry in entries}
    ids, files = set(), set()
    if len(by_file) != len(entries) or not catalog:
        raise ValueError("Expected unique leaderboard entries and at least one capture")
    for item in catalog:
        key, run = item["id"], item["run_file"]
        if not NAME.fullmatch(key) or key in ids or run in files or run not in by_file:
            raise ValueError(f"Missing or ambiguous media for {key}")
        ids.add(key)
        files.add(run)
        cards.append(verify_card(item, by_file[run], folder, root))
    attach_moments(folder, cards)
    attach_source_grades(folder, cards)
    categories = []
    if (folder/"category-map.json").is_file():
        categories = json.loads((folder/"category-map.json").read_text(encoding="utf-8"))
        counts = category_data(categories, entries, cards)
        template = (ROOT/"site/categories.template.html").read_text(encoding="utf-8")
        if (folder / "collection.json").is_file():
            template = template.replace("<!--COLLECTION_LINK-->", '<a href="showcase.html">精选赛道</a>')
        embedded = json.dumps(counts, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
        (folder/"categories.html").write_text(template.replace("/*CATEGORIES*/[]", embedded), encoding="utf-8")
    report = coverage_report(entries, cards, categories)
    (folder / "coverage.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    collection = (folder/"collection.json").is_file()
    if collection:
        if __package__:
            from .showcase import build_collection
        else:
            from showcase import build_collection
        build_collection(folder, entries, cards, categories, root)
    payload = {"cards": cards, "total": len(entries), "collection": collection,
               "links": [name for name in ("arena", "progression", "compare", "editor", "research", "categories")
                         if (folder / (name + ".html")).is_file()]}
    data = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).replace("<", r"\u003c")
    template = (ROOT/"site/native.template.html").read_text(encoding="utf-8")
    if template.count("/*NATIVE_MEDIA*/null") != 1:
        raise ValueError("Missing gallery marker")
    if collection and 'href="showcase.html"' not in template:
        slot = '<nav id="nav" aria-label="站点导航">'
        template = template.replace(slot, slot + '<a href="showcase.html">精选赛道</a>', 1)
    (folder/"native.html").write_text(template.replace("/*NATIVE_MEDIA*/null", data), encoding="utf-8")
    return [dict(id=c["id"], run_file=c["run_file"], game_id=c["game_id"], determinism_hash=c["determinism_hash"],
                 coverage=c["coverage"], verified=c["verified"], video=bool(c["movie"])) for c in cards]
