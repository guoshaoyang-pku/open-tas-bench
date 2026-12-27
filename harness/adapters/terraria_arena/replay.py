"""Build a portable, offline player from local per-frame recordings."""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
from pathlib import Path
import re
import shlex
import shutil
import subprocess

import arena
import silent

HERE = Path(__file__).resolve().parent
BUTTONS = ("left", "right", "up", "down", "jump", "fire", "heal")
OFFSET = json.loads((HERE / "offset.json").read_text())["rows"]


def digest(path):
    checksum = sha256()
    with path.open("rb") as src:
        for chunk in iter(lambda: src.read(1 << 20), b""):
            checksum.update(chunk)
    return checksum.hexdigest()


def script_data(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")


def write_json(target, data):
    target.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")


def verify_decode(movie, ticks):
    """Read every frame, including the last. A container's declared length alone is insufficient."""
    stream = silent.probe_movie(movie, ticks)
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-threads", "2", "-count_frames",
         "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", str(movie)],
        capture_output=True, text=True, check=True)
    if probe.stderr or probe.stdout.strip() != str(ticks):
        raise RuntimeError(f"Decode failed for {movie.name}: {probe.stderr}")
    return {**stream, "decoded_frames": ticks}


def frame_data(path):
    data = []
    with path.open() as source:
        for line in source:
            row = json.loads(line)
            p, c = row["player"], row["controls"]
            mask = sum(1 << i for i, name in enumerate(BUTTONS) if c[name])
            data.append([p["hp"], p["hp_max"], row["projectiles"], row["friendly"],
                         round(p["x"], 1), round(p["y"], 1), mask, c["slot"]])
    return data


def make_poster(movie, png, frame):
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-ss", f"{frame / 60:.9f}",
                    "-i", str(movie), "-frames:v", "1", str(png)], check=True)
    if not png.is_file() or not png.stat().st_size:
        raise RuntimeError(f"Missing frame {frame} of {movie.name}")


def describe(client):
    f = client / "out/results.jsonl"
    row, = (json.loads(line) for line in f.read_text().splitlines() if line.strip())
    name = row["scenario"]
    spec = row["arena"]
    custom = spec["group"] == "custom"
    expected = arena.layout(name, {"rows": spec["rows"]} if custom else None)
    arena.check_trial(f, row, expected, True)
    if spec["OutsideZoneTicks"] or spec["BelowFloorTicks"]:
        raise ValueError(f"{name}: trial left its biome or fell below the floor. Keep it as research data.")
    key = name
    if custom:
        key += "-offset" if spec["rows"] == OFFSET else "-" + spec["layout_id"]
    return key, row


def export_clip(client, key, row, destination, posters):
    name = row["scenario"]
    movie = client.parent / "videos" / (name + ".mp4")
    trace = Path(row["state"])
    ticks = row["arena"]["FightTicks"]
    probe = verify_decode(movie, ticks)
    metadata = json.loads(movie.with_suffix(".json").read_text())
    del metadata["results_file"]
    metadata["video"] = key + ".mp4"
    result = dict(row, state=key + ".jsonl")
    dest = destination / key
    job, = json.loads((client / "job.json").read_text())["scenarios"]
    config = json.loads((client / "config.json").read_text())
    window = json.loads((client / "window.json").read_text())
    trace_data = frame_data(trace)
    frame = int(posters.get(key, min(range(ticks), key=lambda i: (-trace_data[i][2], abs(i - ticks // 2)))))
    if not 0 <= frame < ticks:
        raise ValueError(f"Invalid poster frame for {key}")
    for source, ext in ((movie, ".mp4"), (trace, ".jsonl")):
        target = dest.with_suffix(ext)
        shutil.copyfile(source, target)
        if digest(source) != digest(target):
            raise RuntimeError(f"Copy mismatch on {target}")
    make_poster(movie, dest.with_suffix(".png"), frame)
    dest.with_suffix(".js").write_text(f"loadFrames({script_data(key)},{script_data(trace_data)});\n")
    hashes = {key + ext: digest(dest.with_suffix(ext)) for ext in (".mp4", ".png", ".jsonl", ".js")}
    illumination = re.search(r"recorder: light floor ([0-9.]+)", (client / "client.log").read_text(errors="replace"))
    data = {
        "key": key, "title": arena.SCENES[name]["title"], "job": job, "result": result,
        "scope": "Isolated preset combat, not a route, acquisition record or leaderboard entry",
        "window": window, "offscreen_backend_confirmed": True,
        "exit_codes": json.loads((client / "exit.json").read_text()),
        "audio": {k: config[k] for k in ("VolumeMusic", "VolumeAmbient", "VolumeSound")},
        "light_floor": float(illumination[1]) if illumination else 0,
        "capture": metadata, "stream": probe, "poster_frame": frame,
        "state_format": {"frame_index": "zero-based", "ticks_per_frame": 1, "rate": 60,
                         "control_bits": list(BUTTONS), "trace_rows": len(trace_data)},
        "sha256": hashes,
    }
    write_json(dest.with_suffix(".json"), data)
    print(f"Verified {key}: {ticks} frames, {window['samples']} window samples", flush=True)
    return data


def write_editor(out, source, runner):
    local = {"runner": shlex.quote(str(runner)), "source": shlex.quote(str(source))}
    editor = (HERE / "editor.html").read_text().replace(
        "<!-- ARENA_SCENES -->", "<script>window.ARENA_LOCAL=" + script_data(local) + ";</script>")
    editor = editor.replace("<!-- ARENA_BACK -->", '<a href="arena.html" style="color:inherit">返回战斗回放 ↗</a>')
    (out / "editor.html").write_text(editor)


def manifest_for(records):
    order = list(arena.SCENES)
    records = sorted(records, key=lambda x: (order.index(x["job"]["name"]), x["key"]))
    totals = {
        "bosses": len({x["result"]["boss"] for x in records}),
        "scenarios": len({x["job"]["name"] for x in records}),
        "recordings": len(records),
        "custom": sum(x["result"]["arena"]["group"] == "custom" for x in records),
        "victories": sum(x["result"]["result"] == "victory" for x in records),
        "frames": sum(x["stream"]["decoded_frames"] for x in records),
        "samples": sum(x["window"]["samples"] for x in records),
        "visible": sum(x["window"]["visible"] for x in records),
        "frontmost": sum(x["window"]["frontmost"] for x in records),
        "activations": sum(x["window"]["activations"] for x in records),
        "setup_spawns": sum(x["result"]["arena"]["SetupSpawns"] for x in records),
    }
    return {"totals": totals, "clips": records}


def inventory_note(name, differences, official, custom):
    """Summarize only the two known inventory differences, without assuming a cause."""
    if differences != ["Weapons"]:
        return ""
    first, second = official["Weapons"], custom["Weapons"]
    if (name == "dc_snow_flat_night" and first == ["MoltenFury × 1", "HellfireArrow × 998"]
            and second == ["MoltenFury × 1", "HellfireArrow × 999"]):
        return "召唤前，官方场地剩 998 支狱炎箭，自定义场地剩 999 支。"
    common = ["Megashark × 1", "GreaterHealingPotion × 10"]
    if (name == "pl_jungle_enclosed" and first == common + ["ChlorophyteBullet × 9999"] * 2
            and second == common + ["ChlorophyteBullet × 9998", "ChlorophyteBullet × 9999"]):
        return "召唤前，官方场地有 19,998 发叶绿弹，自定义场地有 19,997 发。差在第一组，第二组都是 9,999 发。"
    return ""


def comparison_data(clips):
    """Pair by scene, with the exact recorded kit differences beside each pair."""
    result = []
    official = {c["job"]["name"]: c for c in clips if c["result"]["arena"]["group"] != "custom"}
    fields = ("GameMode", "StartingHealth", "BaseHealth", "MaxHealth", "Gear", "Weapons", "Buffs", "Mount")
    for c in clips:
        name = c["job"]["name"]
        if name not in official or c["result"]["arena"]["group"] != "custom":
            continue
        a, b = official[name]["result"]["arena"], c["result"]["arena"]
        diff = [k for k in fields if a[k] != b[k]]
        result.append(dict(name=name, title=c["title"], differences=diff,
                           note=inventory_note(name, diff, a, b),
                           clips=[dict(key=v["key"], frames=v["stream"]["decoded_frames"],
                                       layout=v["result"]["arena"]["layout_id"],
                                       rows=v["result"]["arena"]["rows"], hits=v["result"]["hits"],
                                       result=v["result"]["result"], hurts=v["capture"]["hurts"],
                                       kit={k: v["result"]["arena"][k] for k in diff})
                                  for v in (official[name], c)]))
    return result


def write_page(out, records, extra_links=""):
    manifest = manifest_for(records)
    write_json(out / "manifest.json", manifest)
    page = (HERE / "viewer.html").read_text().replace("/*RECORDS*/null", script_data(manifest))
    pairs = comparison_data(manifest["clips"])
    if pairs:
        side = (HERE/"side_by_side.html").read_text().replace("/*PAIRS*/[]", script_data(pairs))
        (out/"compare.html").write_text(side)
        extra_links = '<a id="compareLink" href="compare.html">双屏对比</a>' + extra_links
    (out / "arena.html").write_text(page.replace("<!-- EXTRA_LINKS -->", extra_links))
    print(manifest["totals"])


def build(clients, out, source, posters, runner=HERE / "arena.py", workers=2):
    if not clients:
        raise ValueError("No captured clients")
    inputs = [(c, *describe(c)) for c in clients]
    if len({k for _, k, _ in inputs}) != len(inputs):
        raise ValueError("Select one capture per layout and scenario")
    out.mkdir(parents=True, exist_ok=False)
    dest = out / "fights"
    dest.mkdir()
    with ThreadPoolExecutor(max_workers=workers) as pool:
        records = list(pool.map(lambda args: export_clip(*args, dest, posters), inputs))
    write_editor(out, source, runner)
    write_page(out, records)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--source", type=Path, required=True, help="Local record-video worktree")
    ap.add_argument("--out", type=Path, required=True, help="New directory for the portable gallery")
    ap.add_argument("--client", required=True, type=Path, nargs="+", help="Selected .runs/arena/c* directories")
    ap.add_argument("--posters", type=Path, help="Optional JSON mapping clip keys to zero-based frame indices")
    args = ap.parse_args()
    build([p.resolve() for p in args.client], args.out.resolve(), args.source.resolve(),
          json.loads(args.posters.read_text()) if args.posters else {})
