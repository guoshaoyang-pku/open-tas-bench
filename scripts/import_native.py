"""Validate self-contained local capture packages and append them without replacing media."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import shutil
import tempfile

if __package__:
    from . import native_replays as native
else:
    import native_replays as native


def reserve(output, folder, files, media):
    path = media["path"]
    target = output/path
    if not path.startswith("gallery/") or not target.resolve().is_relative_to(output.resolve()):
        raise ValueError(f"Expected gallery asset {path}")
    if path in files and files[path][1] != media["sha256"]:
        raise ValueError(f"Content conflict between packages for {path}")
    if target.exists() and native.digest(target) != media["sha256"]:
        raise ValueError(f"Existing media conflict for {path}")
    files[path] = (folder/path, media["sha256"])


def merge(output: Path, packages, entries, root=native.ROOT):
    index = {e["run_file"]: e for e in entries}
    if len(index) != len(entries):
        raise ValueError("Duplicate leaderboard input")
    catalog = output / "native-catalog.json"
    original = catalog.read_bytes() if catalog.exists() else None
    cards = json.loads(original) if original is not None else []
    ids, runs, changed, files = {}, set(), {}, {}
    videos = []
    for folder in [output, *packages]:
        if folder == output:
            batch = cards
        else:
            stills, films = folder / catalog.name, folder / "native-videos.json"
            if films.is_file():
                videos.append((folder, json.loads(films.read_bytes())))
            batch = json.loads(stills.read_bytes()) if stills.is_file() or not films.is_file() else []
        for item in batch:
            key, run = item["id"], item["run_file"]
            if not native.NAME.fullmatch(key) or run not in index:
                raise ValueError(f"Unknown recording {key}")
            native.verify_card(item, index[run], folder, root)
            if folder != output and key in ids:
                current = ids[key]
                # Keep subsequent local annotations and video when re-importing
                # an older stills-only package. Never replace a conflicting value.
                enriched = {**item, **{k: current[k] for k in ("coverage", "movie", "timeline")
                                      if k in current and k not in item}}
                if current == enriched:
                    continue
            if key in ids or run in runs:
                raise ValueError(f"Conflicting recording {key} ({run})")
            ids[key] = item
            runs.add(run)
            if folder == output:
                continue
            changed[key] = item
            movie = item.get("movie")
            for media in [item["evidence"], *item["frames"], movie, movie and movie.get("proof"), item.get("timeline")]:
                if media:
                    reserve(output, folder, files, media)
    # Apply supplemental recordings after all stills, independent of package order.
    for folder, batch in videos:
        for row in batch:
            key, movie = row["id"], row["movie"]
            current = ids.get(key)
            if (not current or current.get("coverage", "game") != "game" or not movie.get("proof")
                    or not current.get("observed_hash") or
                    any(row[field] != current[field] for field in ("run_file", "run_sha256", "observed_hash", "source"))):
                raise ValueError(f"Recording does not match the replay for {key}")
            revised = {**current, "movie": movie}
            native.verify_movie(folder, revised, {})
            if current.get("movie"):
                if current["movie"] != movie:
                    raise ValueError(f"Refusing to replace the existing recording for {key}")
                continue
            reserve(output, folder, files, movie)
            reserve(output, folder, files, movie["proof"])
            ids[key] = changed[key] = revised
    if not changed:
        return []
    # Verify the entire batch before copying. Publish the catalog last, even on interruption.
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output) as tmp:
        for path, (src, expected) in files.items():
            dst = output/path
            if dst.exists():
                continue
            dst.parent.mkdir(exist_ok=True, parents=True)
            staged = Path(tmp)/"asset"
            shutil.copyfile(src, staged)
            if native.digest(staged) != expected:
                raise ValueError(f"Media changed while copying {path}")
            os.link(staged, dst)
            staged.unlink()
        for entry in changed.values():
            native.verify_card(entry, index[entry["run_file"]], output, root)
        staged = Path(tmp)/catalog.name
        staged.write_text(json.dumps(list(ids.values()), indent=2, ensure_ascii=False)+"\n", encoding="utf-8")
        if (catalog.read_bytes() if catalog.exists() else None) != original:
            raise ValueError("Local catalog changed during import")
        staged.replace(catalog)
    return list(changed)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("packages", type=Path, nargs="+")
    args = parser.parse_args()
    entries = json.loads((native.ROOT / "data/leaderboard.json").read_bytes())["entries"]
    print("Imported", merge(args.output, args.packages, entries))
