"""Attach a verified, off-board Aiwana Deep capture to its real 50 Hz keyboard log."""
from hashlib import sha256
import json
import math

if __package__:
    from .native_replays import asset
else:
    from native_replays import asset

SECTORS = {
    "S1_top_corridor": "上方走廊",
    "S2_top_right_plat1": "右上移动平台",
    "S3_right_zigzag_shaft": "右侧尖刺竖井",
    "S4_mid_pit_plat2": "中间移动平台",
    "S5_bottom_corridor": "贴地横穿",
    "S6_center_climb_shaft": "中央反向攀升",
    "S7_left_descent": "左侧下落",
    "S8_warp_clear": "触碰终点",
}
KEYS = {"L": "ArrowLeft", "R": "ArrowRight", "J": "Shift"}


def timeline(folder, item, evidence, movie):
    """Bind one unranked candidate, both independent replays, the trace and the recording."""
    manifest = evidence["files"]
    run = json.loads(asset(folder, manifest["run"], ".json").read_bytes())
    report = json.loads(asset(folder, manifest["proof"], ".json").read_bytes())
    trace = asset(folder, manifest["trace"], ".jsonl")
    n = len(run["actions"])
    if (not n or run["game_id"] != "ext_iwanna_deep" or run["level_id"] != "level-1-full-gauntlet"
            or not n == run["frames_or_moves"] == movie["frames"] == report["ticks"]
            or not run["tick_rate_hz"] == movie["fps"] == 50 or movie["sha256"] != evidence["video_sha256"]
            or (movie["width"], movie["height"]) != (800, 608)
            or run["extra"]["deaths"] != 0 or not run["extra"]["cleared"]
            or not run["final_score"] == report["score"] == 10000 or not run["verified_double_run"]
            or not report["mirror_matches_every_tick"] or not 0 < run["extra"]["search_ticks_used"]
            <= run["extra"]["search_budget_ticks"] == 50000):
        raise ValueError("Expected a complete 50 Hz Aiwana Deep clear within the search budget")
    moves = json.dumps(run["actions"], separators=(",", ":")).encode()
    if sha256(moves).hexdigest() != report["actions_sha256"]:
        raise ValueError("Different Deep actions")
    pair = evidence["independent"]
    if (len(pair) != 2 or pair[0]["pid"] == pair[1]["pid"] or pair[0]["replay"] != pair[1]["replay"]
            or len(report["rounds"]) != 2 or report["rounds"][0] != report["rounds"][1]):
        raise ValueError("Need two matching independent replays")
    result, replay = report["rounds"][0], pair[0]["replay"]
    if (not run["determinism_hash"] == result["hash"] == replay["determinism_hash"]
            or "sha256:" + replay["sha256"] != manifest["run"]["sha256"]
            or not replay["clear"] or replay["deaths"] or replay["ticks"] != n
            or not replay["alerts"] == result["state"]["alerts"] == ["clear"]
            or not replay["trace_sha256"] == report["trace_sha256"] == evidence["trace_sha256"]):
        raise ValueError("Unexpected Deep replay outcome")
    inputs, pictures = [], []
    with trace.open(encoding="utf-8") as stream:
        for i, (line, action) in enumerate(zip(stream, run["actions"], strict=True)):
            row = json.loads(line)
            if (row["action"] != action or action not in ("", "L", "R", "J", "LJ", "RJ")
                    or row["tick"] != i+1 or row["action_index"] != i
                    or row["start_ms"] != 20*i or row["end_ms"] != 20*(i+1)
                    or row["finished"] != (i == n-1)
                    or set(row["held_keys"]) != {KEYS[k] for k in action}
                    or not set(row["effective_keys"]).issubset(KEYS.values())
                    or not all(math.isfinite(row[k]) for k in ("x", "y"))):
                raise ValueError(f"Bad Deep input or state at step {i+1}")
            active = "".join(k for k, key in KEYS.items() if key in row["effective_keys"])
            inputs.append([action, active, round(row["x"], 2), round(row["y"], 2)])
            if "png_sha256" in row:
                pictures.append((row["tick"], "sha256:" + row["png_sha256"]))
    if pictures != [(f["tick"], f["sha256"]) for f in item["frames"]]:
        raise ValueError("Stills do not follow the Deep input trace")
    marks = {}
    for row in report["sector_transitions"]:
        tick, sector = row["tick"], row["sector"]
        if (sector not in SECTORS or not 1 <= tick <= n
                or inputs[tick-1][2:] != [round(row["x"], 2), round(row["y"], 2)]):
            raise ValueError("Invalid sector transition")
        marks.setdefault(sector, tick)
    if list(marks) != list(SECTORS) or marks["S1_top_corridor"] != 1 or marks["S8_warp_clear"] != n:
        raise ValueError("Incomplete Deep route")
    return dict(inputs=inputs, marks=[[tick, SECTORS[k]] for k, tick in marks.items()],
                run=manifest["run"]["path"], trace=manifest["trace"]["path"],
                steps=run["extra"]["search_ticks_used"], total=n)
