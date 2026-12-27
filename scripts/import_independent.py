"""Append a local, unranked capture package without touching the leaderboard or its gallery."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import shutil
import tempfile

if __package__:
    from . import native_replays, showcase
else:
    import native_replays
    import showcase


def merge(output: Path, package: Path):
    target = output / "collection.json"
    contents = target.read_bytes()
    config = json.loads(contents)
    ranked = {c["id"] for c in json.loads((output/"native-catalog.json").read_bytes())}
    existing = {item["id"]: item for item in config["independent"]}
    new = json.loads((package / "collection.json").read_bytes())["independent"]
    showcase.independent(package, new, ranked)
    added = []
    with tempfile.TemporaryDirectory(dir=output) as tmp:
        stage = Path(tmp)
        for item in new:
            key = item["id"]
            if key in existing:
                if item != existing[key]:
                    raise ValueError(f"Different existing independent record {key}")
                continue
            src = package / "gallery" / key
            if (not src.is_dir() or src.is_symlink() or not src.resolve().is_relative_to(package.resolve())
                    or any(f.is_symlink() or not (f.is_dir() or f.is_file()) for f in src.rglob("*"))):
                raise ValueError(f"Expected a self-contained media directory for {key}")
            if not all(f["path"].startswith(f"gallery/{key}/")
                       for f in (*item["frames"], item["evidence"], item.get("movie")) if f):
                raise ValueError(f"Independent assets for {key} must share the entry directory")
            dest = output / "gallery" / key
            if dest.exists() or dest.is_symlink() or not dest.resolve().is_relative_to(output.resolve()):
                raise ValueError(f"Refusing to replace media for {key}")
            shutil.copytree(src, stage/"gallery"/key)
            if key in showcase.physics_candidates.PREVIOUS:
                prior = showcase.physics_candidates.PREVIOUS[key]
                if prior not in existing:
                    raise ValueError(f"Missing prior route {prior}")
                ref = existing[prior]["evidence"]
                old = native_replays.asset(output, ref, ".json")
                (stage/ref["path"]).parent.mkdir(exist_ok=True, parents=True)
                shutil.copyfile(old, stage/ref["path"])
                showcase.physics_candidates.compare(stage, item, existing[prior])
            added.append(item)
        showcase.independent(stage, added, ranked)
        config["independent"].extend(added)
        (output/"gallery").mkdir(exist_ok=True)
        moved = []
        try:
            for row in added:
                name = row["id"]
                path = output/"gallery"/name
                (stage/"gallery"/name).rename(path)
                moved.append(path)
            showcase.independent(output, config["independent"], ranked)
            if added:
                result = stage / target.name
                result.write_text(json.dumps(config, indent=2, ensure_ascii=False) + "\n", encoding="utf8")
                if target.read_bytes() != contents:
                    raise ValueError("Collection changed during import")
                os.replace(result, target)
        except Exception:
            for directory in moved:
                directory.rename(stage/"gallery"/directory.name)
            raise
    return [row["id"] for row in added]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("package", type=Path)
    args = parser.parse_args()
    print("Added", merge(args.output, args.package))
