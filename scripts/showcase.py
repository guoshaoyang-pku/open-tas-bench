"""Build a local collection of real captures and separately labelled timing studies."""
from __future__ import annotations

import json
from pathlib import Path
import sys
import re
import shutil

if __package__:
    from . import physics_candidates
    from .dual_stars_chapters import chapters
    from .iwanna_deep import timeline as deep_timeline
    from .native_replays import NAME, asset, video_info
else:
    import physics_candidates
    from dual_stars_chapters import chapters
    from iwanna_deep import timeline as deep_timeline
    from native_replays import NAME, asset, video_info

ROOT = Path(__file__).resolve().parents[1]


def emit(folder, page, data):
    template = (ROOT / f"site/{page}.template.html").read_text(encoding="utf-8")
    if template.count("/*COLLECTION*/null") != 1:
        raise ValueError(f"Missing data slot for {page}")
    encoded = json.dumps(data, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
    (folder / f"{page}.html").write_text(template.replace("/*COLLECTION*/null", encoded.replace("<", r"\u003c")),
                                         encoding="utf-8")


def independent(folder, items, existing):
    """Independent media never receives a score link or a leaderboard verification badge."""
    seen, result = set(existing), []
    for item in items:
        slug = item["id"]
        if not NAME.fullmatch(slug) or slug in seen or any(k in item for k in ("run_file", "verified", "game_id")):
            raise ValueError(f"Ambiguous independent media {slug}")
        seen.add(slug)
        if not all(isinstance(item.get(k), str) and item[k].strip()
                   for k in ("title", "scope", "description", "track")):
            raise ValueError("Missing capture context")
        if item["track"] not in {"iwanna", "racing", "pvz", "other", "physics"}:
            raise ValueError("Unexpected track")
        frames = item["frames"]
        if not frames or type(item["poster"]) is not int or not 0 <= item["poster"] < len(frames):
            raise ValueError("Invalid independent poster")
        for frame in frames:
            with asset(folder, frame, ".png").open("rb") as f:
                if f.read(8) != b"\x89PNG\r\n\x1a\n" or not frame.get("text"):
                    raise ValueError("Missing frame or caption")
        evidence = json.loads(asset(folder, item["evidence"], ".json").read_text(encoding="utf-8"))
        if not isinstance(evidence, dict) or not evidence:
            raise ValueError("Missing recording origin")
        movie = item.get("movie")
        if movie:
            measured = video_info(asset(folder, movie, ".mp4"))
            if measured["frames"] != movie["frames"]:
                raise ValueError("Movie duration differs from capture")
            movie = {**movie, **measured}
        record = {**item, "movie": movie}
        record.pop("chapters", None)  # Only derive seek targets from bound local media.
        record.pop("controls", None)
        record.pop("comparison", None)
        if slug in ("aiwana-deep-clear", "aiwana-deep-812", "aiwana-deep-794"):
            if not movie:
                raise ValueError("Expected the complete Deep candidate recording")
            record["controls"] = deep_timeline(folder, item, evidence, movie)
        if slug == "dual-stars" and movie:
            record["chapters"] = chapters(folder, item, evidence, movie)
        result.append(record)
    by_id = {item["id"]: item for item in result}
    for key, prior in physics_candidates.PREVIOUS.items():
        if key in by_id and prior in by_id:
            comparison = physics_candidates.compare(folder, by_id[key], by_id[prior])
            by_id[key]["comparison"] = by_id[prior]["comparison"] = comparison
    return result


def pool_case(entries, root=ROOT):
    """Use original input timestamps. A shot issued and an impact are separate events."""
    pair = {}
    for e in entries:
        if e["game_id"] != "pvz_rhythm_micro" or e["level_id"] != "pe_p6_cycle" or e["rng_seed"] != 42:
            continue
        role = e["agent_id"]
        if role not in {"baseline_reactive", "timing_search"}:
            continue
        ref = e["run_file"]
        if role in pair or not re.fullmatch(r"submissions/runs/[A-Za-z0-9_.-]+\.json", ref):
            raise ValueError("Ambiguous pool input")
        run = json.loads((root / ref).read_text(encoding="utf-8"))
        if run["tick_rate_hz"] != 100 or any(run[k] != e[k] for k in (
                "determinism_hash", "game_id", "level_id", "rng_seed", "agent_id", "frames_or_moves", "final_score")):
            raise ValueError("Pool replay identity changed")
        stats = run["extra"]
        shots = [a["tick_cs"] for a in run["actions"] if a["action"] == "cob"]
        if len(shots) != stats["cob_shots"] or not shots or any(t < 0 or t >= stats["tick_cs"] for t in shots):
            raise ValueError("Pool firing times disagree with run")
        pair[role] = {k: stats[k] for k in ("kills", "total_spawned", "plants_lost", "cob_shots", "tick_cs",
                                            "zero_loss", "window_hits", "won")}
        pair[role].update(shots=shots, run=ref)
    if len(pair) != 2:
        return None
    return [pair["timing_search"], pair["baseline_reactive"]]


def trial_data(folder):
    file = folder / "manifest.json"
    if not file.is_file() or not (folder / "arena.html").is_file():
        return None
    trial = json.loads(file.read_text(encoding="utf-8"))
    selected = []
    seen = set()
    for clip in trial["clips"]:
        key = clip["key"]
        if not re.fullmatch(r"[a-z0-9_-]+", key) or key in seen:
            raise ValueError("Invalid or ambiguous trial key")
        seen.add(key)
        image = f"fights/{key}.png"
        asset(folder, dict(path=image, sha256="sha256:" + clip["sha256"][key + ".png"]), ".png")
        r = clip["result"]
        if not (folder / "fights" / (key + ".mp4")).is_file():
            raise ValueError(f"Missing trial movie for {key}")
        selected.append(dict(key=key, image=image, title=clip["title"], seconds=r["seconds"],
                             hits=r["hits"], result=r["result"], custom=r["arena"]["group"] == "custom",
                             boss=r["boss"], scenario=clip["job"]["name"]))
    totals = dict(recordings=len(seen), bosses=len({r["boss"] for r in selected}),
                  scenarios=len({r["scenario"] for r in selected}), custom=sum(r["custom"] for r in selected),
                  victories=sum(r["result"] == "victory" for r in selected))
    if not selected or any(trial["totals"][k] != v for k, v in totals.items()):
        raise ValueError("Miscounted arena recordings")
    return dict(totals=totals, clips=selected)


def race_pair(folder, slug, cards, entries):
    """Match screenshots by crossing station, not by the two players' input indices."""
    card, = [c for c in cards if c["id"] == slug]
    receipt = asset(folder, card["evidence"], ".json")
    race = json.loads(receipt.read_text(encoding="utf-8"))
    sources = {e["run_file"]: e for e in entries}
    runs = race["runs"]
    if runs["best"]["run_file"] != card["run_file"]:
        raise ValueError("Mismatched best lap")
    for role in ("baseline", "best"):
        r = runs[role]
        board = sources[r["run_file"]]
        if (not r["hash_match"] or not r["completed"] or not r["valid"]
                or r["observed_hash"] != r["determinism_hash"]
                or r["observed_hash"] != board["determinism_hash"]
                or r["lap_time_s"] != board["final_score"] or board["game_id"] != card["game_id"]
                or board["rng_seed"] != race["seed"] or board["level_id"] != race["level_id"]):
            raise ValueError("Comparison requires two verified finishes of the same course")
    pairs = []
    shots = race["screenshots"]
    for row in zip(shots["baseline"], shots["best"], shots["ghost"], strict=True):
        a, b, ghost = row
        if (len({c["station"] for c in row}) != 1 or len({c["course_pct"] for c in row}) != 1
                or (pairs and a["station"] <= pairs[-1]["station"])
                or ghost["n"] != b["n"]):
            raise ValueError("Mismatched or unordered comparison stations")
        item = dict(station=a["station"], percent=a["course_pct"])
        for k, x in zip(("baseline", "best", "ghost"), row):
            role = "best" if k == "ghost" else k
            if x["run_file"] != runs[role]["run_file"] or x["lap_time_s"] > runs[role]["lap_time_s"] + 1e-6:
                raise ValueError("Frame attribution mismatch")
            path = (receipt.parent / Path(x["path"]).name).relative_to(folder).as_posix()
            asset(folder, {"path": path, "sha256": "sha256:" + x["sha256"]}, ".png")
            item[k] = dict(path=path, seconds=x["lap_time_s"], n=x["n"])
        pairs.append(item)
    sections = race["sections"]
    if not sections or not all(any(t["station"] == s["example_station"] for t in pairs) for s in sections):
        raise ValueError("Missing sector views")
    for role in ("baseline", "best"):
        if abs(sum(s[role]["official_duration_s"] for s in sections) - runs[role]["lap_time_s"]) > 1e-5:
            raise ValueError("Split times do not add up to the finish time")
    return dict(pairs=pairs, sections=sections, runs=runs, evidence=card["evidence"]["path"])


def build_racing(folder, config, entries, cards, gallery, root):
    if __package__:
        from .racing_stats import build, render
        from .race_candidates import load
    else:
        from racing_stats import build, render
        from race_candidates import load
    if str(root) not in sys.path:
        sys.path.insert(0, str(root))
    stats = build(root)
    shots = [c for c in gallery if c["discipline"] == "racing"]
    lookup = {c["run_file"]: c["id"] for c in cards}
    duel = race_pair(folder, config["ghost"], cards, entries) if config.get("ghost") else None
    (folder / "race-stats.json").write_text(render(stats), encoding="utf-8")
    data = {k: stats[k] for k in ("highlights", "timing", "pbs", "environments", "exclusions")}
    evidence = folder / "experiments/night-rally/duel"
    data.update(counts=stats["category"]["counts"], gallery=shots, links=lookup, rally=evidence.is_dir(),
                duel=duel, candidates=load(folder, entries, root), splits=(folder / "splits.html").is_file())
    data["sub60"] = (evidence.parent / "sub60-duel").is_dir() and data["rally"]
    emit(folder, "racing", data)
    if data["rally"]:
        if __package__:
            from .rally_compare import publish
        else:
            from rally_compare import publish
        publish(evidence, folder)
    return len(data["candidates"])


def build_collection(folder, entries, cards, groups, root=ROOT):
    folder = Path(folder)
    config = json.loads((folder / "collection.json").read_text(encoding="utf-8"))
    separate = independent(folder, config.get("independent", []), (c["id"] for c in cards))
    lookup = {gid: g for g in groups for gid in g["games"]}
    gallery = []
    for c in cards:
        group = lookup.get(c["game_id"], {})
        gallery.append(dict(id=c["id"], title=c["title"], game=c["game_id"], discipline=group.get("id"),
                            genre=c["genre"], image=c["frames"][c["poster"]]["path"], description=c["description"],
                            result=c["result"], verified=c["verified"], coverage=c.get("coverage", "game"),
                            basis=c.get("evidence_scope", {}).get("basis", "replay"),
                            count=len(c["frames"]), film=bool(c["movie"]),
                            frames=[f["path"] for f in c["frames"]],
                            movie=c["movie"]["path"] if c.get("movie") else None))
    cases = pool_case(entries, root)
    if cases and config.get("enable_pvz"):
        # Running scripts/build_site.py by its path puts scripts, not the package root, on sys.path.
        if str(ROOT) not in sys.path:
            sys.path.insert(0, str(ROOT))
        from scripts.pvz_timing import publish as publish_timing
        publish_timing(folder, entries, challenge=True)
    # Keep the offline collection optional for a standalone leaderboard or a partial export.
    if separate:
        emit(folder, "independent", separate)
    if (ROOT / "site/splits.html").is_file() and config.get("enable_splits"):
        splits = (ROOT / "site/splits.html").read_text(encoding="utf-8")
        links = '<a href="showcase.html">精选赛道</a>'
        if config.get("enable_racing"):
            links += '　<a href="racing.html">竞速专题</a>'
        (folder / "splits.html").write_text(splits.replace("<!--COLLECTION_LINK-->", links), encoding="utf-8")
    candidates = 0
    if config.get("enable_racing"):
        candidates = build_racing(folder, config, entries, cards, gallery, root)
    races = [e for e in entries if lookup.get(e["game_id"], {}).get("id") == "racing"]
    race_games = {}
    for e in races:
        race_games.setdefault(e["game_id"], set()).add(e["level_id"])
    race = dict(envs=len(race_games), levels=sum(len(v) for v in race_games.values()), runs=len(races),
                candidates=candidates)
    race["rally"] = bool(config.get("enable_racing") and (folder / "experiments/night-rally/duel").is_dir())
    race["sub60"] = race["rally"] and (folder / "experiments/night-rally/sub60-duel").is_dir()
    summary = dict(gallery=gallery, pool=cases, race=race, trials=trial_data(folder),
                   total=len(entries), environments=len({e["game_id"] for e in entries}),
                   independent=[{k: x[k] for k in ("id", "title", "description", "scope", "track")} |
                                dict(image=x["frames"][x["poster"]]["path"], count=len(x["frames"]),
                                     film=bool(x["movie"]),
                                     frames=[f["path"] for f in x["frames"]],
                                     movie=x["movie"]["path"] if x.get("movie") else None) for x in separate],
                   pages=[p for p in ("arena", "compare", "editor", "progression", "research", "categories",
                                         "pvz", "racing", "splits", "archive", "harbor", "report") if (folder / f"{p}.html").is_file()])
    emit(folder, "showcase", summary)
    if config.get("use_as_home") is True:
        home = folder / "index.html"
        temp = folder / "index.tmp.html"
        shutil.copyfile(folder / "showcase.html", temp)
        temp.replace(home)
    return summary
