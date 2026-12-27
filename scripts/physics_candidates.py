"""Verify local physics records and link each to its exact prior attempt."""
from __future__ import annotations

import json
import math

if __package__:
    from .native_replays import asset
else:
    from native_replays import asset


PREVIOUS = {
    "slingshot-reversal-stills": "slingshot",
    "garage-w77-automatic-stills": "garage-automatic",
    "garage-w77-throw-stills": "garage-throw",
    "garage-w77-drag-stills": "garage-drag",
}


def clear_tick(rows):
    """First step after the last overlap of any rotated crate with the pillar."""
    if len(rows) != 180:
        raise ValueError("Need the complete 180-step stability interval")
    last = 0
    for tick, row in enumerate(rows, 1):
        if row["t"] != tick or len(row["boxes"]) != 4:
            raise ValueError("Missing step or crate")
        for x, _, angle, *_ in row["boxes"]:
            extent = 42 * (abs(math.sin(angle)) + abs(math.cos(angle)))
            if not math.isfinite(x + extent):
                raise ValueError("Invalid crate coordinates")
            if x - extent <= 492 and x + extent >= 408:
                last = tick
    if not 0 < last < len(rows):
        raise ValueError("The crates never left the pillar")
    return last + 1


def arrival_tick(rows):
    """The game checks the previous physics step before it shows the win screen."""
    first = None
    for i, row in enumerate(rows):
        if (row[0] != i or row[1] != ("won" if i == len(rows)-1 else "run")
                or abs(row[2] - i/60) > 1e-8 or row[7]):
            raise ValueError("Invalid vehicle trace")
        if first is None and math.dist(row[4][:2], (3194, 326)) <= 48:
            first = i + 1
    if first is None or first != len(rows) - 1:
        raise ValueError("Win frame is inconsistent with cargo entry")
    return first


def compare(folder, item, old):
    """Derive the pair from the actual recordings, trace and previous receipt."""
    evidence = json.loads(asset(folder, item["evidence"], ".json").read_bytes())
    origin = json.loads(asset(folder, old["evidence"], ".json").read_bytes())
    prev, raw, proof = evidence["wave76"], evidence["observed"], evidence["repeated"]
    if (PREVIOUS[item["id"]] != old["id"] or prev["id"] != old["id"] or item["track"] != "physics"
            or old["track"] != "physics" or old["evidence"]["sha256"] != "sha256:" + prev["receipt_sha256"]
            or evidence["id"] != item["id"] or raw["id"] != item["id"] or evidence["Hz"] != 60
            or evidence["leaderboard"] is not False or evidence["status"] != "independent_unranked"):
        raise ValueError("Wrong prior run or physics track")
    files = evidence["files"]
    for key, ref in files.items():
        if ref["path"] != f'gallery/{item["id"]}/{key}':
            raise ValueError("Unexpected physics evidence path")
        asset(folder, ref, "." + key.rpartition(".")[2])
    trace, actions = files["trace.jsonl"], files["actions.json"]
    pngs = [frame["sha256"].removeprefix("sha256:") for frame in item["frames"]]
    if (raw["input_sha256"] != actions["sha256"].removeprefix("sha256:")
            or raw["trace_sha256"] != trace["sha256"].removeprefix("sha256:")
            or [{k: f[k] for k in ("path", "sha256", "text")} for f in evidence["frames"]] != item["frames"]
            or not proof["byte_identical"] or proof["fresh_processes"] != 2
            or [r["pass_id"] for r in proof["runs"]] != ["A", "B"]
            or any(r["png_sha256"] != pngs or r["observation_sha256"] != raw["trace_sha256"]
                   or "sha256:" + r["capture_sha256"] != files["capture.json"]["sha256"]
                   for r in proof["runs"])):
        raise ValueError("Physics recording mismatch")
    rows = [json.loads(line) for line in (folder / trace["path"]).read_bytes().splitlines()]
    if old["id"] == "slingshot":
        previous = origin["result"]["stableAt"]
        now = clear_tick(rows)
        if prev["result"] != origin["result"] or raw["result"]["stableAt"] != now:
            raise ValueError("Wrong pillar clearance")
        goal = "四箱离柱"
    else:
        previous = origin["runs"][old["id"].removeprefix("garage-")]["ticks"]
        now = arrival_tick(rows)
        if prev["ticks"] != previous or raw["decision"]["tick"] != now or raw["phase"] != "won":
            raise ValueError("Wrong cargo entry")
        goal = "货球入圈"
    if not previous > now > 0:
        raise ValueError("Expected a strictly earlier finish")
    return dict(old=old["id"], new=item["id"], previous=previous, ticks=now, hz=60,
                event=goal, actions=actions["path"], trace=trace["path"], controls=evidence["input"])
