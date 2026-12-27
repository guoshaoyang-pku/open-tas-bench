"""Verify an exported gallery offline, without launching the game."""
import argparse
import json
from pathlib import Path

import arena
import replay
import silent


def verify_clip(folder, record, decode=False):
    job, row = record["job"], record["result"]
    name = job["name"]
    audit = row["arena"]
    custom = audit["group"] == "custom"
    spec = arena.layout(name, {"rows": audit["rows"]} if custom else None)
    key = name
    if custom:
        key += "-offset" if spec["rows"] == replay.OFFSET else "-" + spec["layout_id"]
    ticks = audit["FightTicks"]
    if (record["key"] != key or spec != job["trial_arena"]
            or audit["OutsideZoneTicks"] or audit["BelowFloorTicks"]
            or not 0 <= record["poster_frame"] < ticks
            or not record["offscreen_backend_confirmed"]
            or record["exit_codes"] != {"client": 0, "audit": 0}
            or record["audio"] != dict(VolumeSound=0, VolumeMusic=0, VolumeAmbient=0)
            or record["capture"]["video"] != key + ".mp4" or row["state"] != key + ".jsonl"):
        raise ValueError(f"Inconsistent metadata for {name}")
    silent.check_window(record["window"])
    arena.check_result(row, spec)
    arena.check_capture(row, job, record["capture"])
    if json.loads((folder/(key+".json")).read_text()) != record:
        raise ValueError(f"Receipt differs from manifest for {key}")
    expected = {key+ext: replay.digest(folder/(key+ext)) for ext in (".jsonl", ".mp4", ".png", ".js")}
    if expected != record["sha256"]:
        raise ValueError(f"File digest mismatch for {key}")
    trace = folder/(key+".jsonl")
    arena.check_trace(trace, ticks)
    frames = replay.frame_data(trace)
    script = f"loadFrames({replay.script_data(key)},{replay.script_data(frames)});\n"
    if (record["state_format"] != dict(frame_index="zero-based", ticks_per_frame=1, rate=60,
                                        control_bits=list(replay.BUTTONS), trace_rows=ticks)
            or script != (folder/(key+".js")).read_text()):
        raise ValueError(f"Playback data differs from raw trace for {key}")
    expected_stream = dict(codec_type="video", width=1920, height=1080, r_frame_rate="60/1",
                           nb_frames=str(ticks), decoded_frames=ticks)
    if record["stream"] != expected_stream:
        raise ValueError(f"Invalid stream receipt for {key}")
    if decode and replay.verify_decode(folder/(key+".mp4"), ticks) != expected_stream:
        raise ValueError(f"Video differs from receipt for {key}")


def verify(root, decode=False):
    manifest = json.loads((root/"manifest.json").read_text())
    clips = manifest["clips"]
    if not clips or len({x["key"] for x in clips}) != len(clips):
        raise ValueError("Empty or duplicate clip list")
    if (manifest != replay.manifest_for(clips)
            or "const db=" + replay.script_data(manifest) + ";" not in (root/"arena.html").read_text()):
        raise ValueError("Manifest totals or embedded records differ")
    if (root/"compare.html").is_file():
        pairs = replay.comparison_data(clips)
        if not pairs or "const pairs=" + replay.script_data(pairs) + ";" not in (root/"compare.html").read_text():
            raise ValueError("Comparison and video manifests differ")
    if (root/"routes/index.json").is_file() or (root/"progression.html").is_file():
        import campaign_export
        campaign_export.verify(root)
    for record in clips:
        verify_clip(root/"fights", record, decode)
    return manifest["totals"]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("gallery", type=Path)
    parser.add_argument("--decode", action="store_true", help="Decode every frame again using ffprobe")
    args = parser.parse_args()
    print(json.dumps(verify(args.gallery, args.decode), indent=2))
