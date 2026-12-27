"""Build an offline Night Rally seed 42 comparison from independent replay evidence.

python3 -B scripts/rally_compare.py --evidence DIR --site OUT

DIR contains ranked.json and candidate.json (the two unmodified submissions),
plus ranked-trace.json and candidate-trace.json (the corresponding raw compact
ten-column JSON.stringify projections, one row per tick, starting at tick 1).
No game, Node, web server or installed packages are needed to build or view.
Stage the optional silent movies under OUT before building. Only the HTML is written.
"""
from __future__ import annotations

import argparse
from bisect import bisect_left
from hashlib import sha256
import json
from math import hypot, isfinite, isclose
from pathlib import Path

TEMPLATE = Path(__file__).resolve().parents[1] / "site/rally-compare.template.html"
MARKER = "/*RALLY_DATA*/null"
START, FINISH, ZERO, HZ, FPS = 20, 1960, 197, 120, 30
# Pin both the inputs and the entire replay projection. A terminal digest alone
# would not establish any intermediate speed, distance or braking decision.
RUNS = {
    "ranked": {
        "finish": 8439,
        "run": "249c7d9143794bc3c118e3c8df2d0d5fe9ec5f9e1532b15ffb614b6234e735b8",
        "hash": "4df22ac7964ff90270534ef748807d8027c415b4c52ee0a35a9fb277e6ff5c52",
        "trace": "408d7f667106dfc3b13ea03b7eb09559b399fea888f03bff0f4078d878f3b29f",
        "movie": "gallery/night-rally-exact/night-rally.mp4",
        "fallback": "gallery/night-rally/night-rally.mp4",
        "films": {
            "92a99f842358805c3a7ed6b159869dc54dda6980da4bf32ae900782555568c8c": "exact",
            "075b4fb476814a15f39dfcf1859b5b0ac1a676cbae06f377a9e170cdfeeeaf13": "legacy",
        },
    },
    "candidate": {
        "finish": 7441,
        "run": "00ee94128e1b0f7f63ab12a554c59bb271a8002d7597403024ff2289f5413c83",
        "hash": "8d351cc6cf060f45e00ba66cb620ec46098dabe0a8777f55cb3a672daafc0366",
        "trace": "8caa09f3ecae3a2c4331fac687d1ed65effae147ae03ffdca35ae83a8fe3eed3",
        "movie": "experiments/night-rally/candidate.mp4",
        "films": {
            "7b7f8dbb32cfff210cff9128f52e51e4bdf83f2d2cb40d28f555236ab49d589c": "exact",
        },
    },
}


SUB60 = {
    "finish": 7396,
    "run": "664fc84f81a5e5fc2c0c97d699967b63e9bd170dded6262a6c7066f86f29a0d6",
    "trace": "0a975df806a4f21e3fbed304d2ac4c5ff07d4e8b1f6d7ea0e0ccd88ecb05eedf",
    "hash": "4e7da0501e06b34c75c4f208a476f6bca3facb85646416974ce59ebd10bc0afb",
    "movie": "experiments/night-rally/sub60-film/night-rally.mp4",
    "films": {"ee80d80b4c267bab817c7c8e7be1dd0ea112e1842e399057dd8d6a3ef6203659": "exact"},
}
GAP_SHA = "27a37a78722dc17e3c6749ca3463e053b632cbad779ac2431748478b9bf39913"


def checked_json(path, digest):
    raw = path.read_bytes()
    if sha256(raw).hexdigest() != digest:
        raise ValueError(f"SHA-256 mismatch for {path.name}")
    return json.loads(raw)


def movie_info(site, spec):
    source = spec["movie"]
    if not (site / source).exists() and spec.get("fallback"):
        source = spec["fallback"]
    path = site / source
    if not path.is_file():
        return None
    digest = sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    kind = spec["films"].get(digest.hexdigest())
    if not kind:
        raise ValueError(f"Unrecognized movie for {source}. Check the replay and frame timestamps.")
    return {"src": source, "kind": kind, "sha256": digest.hexdigest()}


def rows_for(run, trace, spec):
    finish = spec["finish"]
    if (run["game_id"] != "ext_js_night_rally" or run["level_id"] != "stage_seed_42"
            or run["rng_seed"] != 42 or run["tick_rate_hz"] != HZ
            or run["extra"]["preset"] != "Grippy" or run["extra"]["start_step"] != ZERO
            or run["frames_or_moves"] != run["extra"]["finish_step"] or len(trace) != finish
            or run["frames_or_moves"] != finish or run["determinism_hash"] != "sha256:" + spec["hash"]
            or run["final_score"] != round((finish - ZERO) / HZ, 6)):
        raise ValueError("Unexpected Night Rally run, timing or digest")
    rows = []
    last = -1
    for count, gas, brake, steer, hand in run["actions"]:
        if (any(type(v) is not int for v in (count, gas, brake, steer, hand))
                or not 0 < count <= finish - len(rows) or not 0 <= gas <= 127
                or not 0 <= brake <= 127 or abs(steer) > 127 or hand not in (0, 1)):
            raise ValueError("Invalid RLE input")
        for _ in range(count):
            # s, lateral, speed, x, y, z, qx, qy, qz, qw
            sample = trace[len(rows)]
            if (not isinstance(sample, list) or len(sample) != 10
                    or any(type(x) not in (float, int) or not isfinite(x) for x in sample)):
                raise ValueError("Expected a ten-column replay sample")
            s, speed = sample[0], sample[2]
            if not isfinite(s) or s <= last or not isfinite(speed) or speed < 0:
                raise ValueError("Invalid replay sample or non-increasing stage distance")
            last = s
            # Do not round s before the first-crossing lookup.
            rows.append([s, round(speed * 36), gas, brake, hand])
    if len(rows) != finish:
        raise ValueError("Incorrect input count")
    distances = [r[0] for r in rows]
    if bisect_left(distances, START) + 1 != ZERO or bisect_left(distances, FINISH) + 1 != finish:
        raise ValueError("Unexpected timing gates")
    return rows


def clearance(trace, report):
    """Recompute clearance at the reported tick from the two actual car poses."""
    best, = [c for c in report["checks"] if c["finish"] == SUB60["finish"]]
    nearest = best["nearest"]
    tick, obstacle = nearest["steps"], nearest["obstacle"]
    if (not 2 <= tick <= len(trace) or best["corrections"] or not report["bestNoPositionalContact"]
            or nearest["lz"] not in (1.05, -1.05)):
        raise ValueError("Unexpected collision report")
    # Upstream collisions use the previous orientation and the current position.
    qx, qy, qz, qw = trace[tick-2][6:]
    fx, fz = -2 * (qx * qz + qw * qy), 2 * (qx * qx + qy * qy) - 1
    x, _, z = trace[tick-1][3:6]
    gap = hypot(x - fx * nearest["lz"] - obstacle["x"], z - fz * nearest["lz"] - obstacle["z"])
    gap -= .92 + obstacle["radius"]
    if (trace[tick-1][0] != nearest["s"] or gap <= 0
            or not isclose(gap, nearest["gap_m"], rel_tol=0, abs_tol=1e-10)):
        raise ValueError("Clearance does not match the replay")
    return dict(step=tick, meters=nearest["s"], cm=round(100 * gap, 2),
                edge_cm=round(100 * best["edge"], 2))


def sub60_data(site):
    base = site / "experiments/night-rally"
    evidence = base / "sub60-duel"
    if not evidence.is_dir():
        return None
    run = checked_json(evidence / "candidate.json", SUB60["run"])
    trace = checked_json(evidence / "candidate-trace.json", SUB60["trace"])
    rows = rows_for(run, trace, SUB60)
    gap = clearance(trace, checked_json(base / "sub60/clearance.json", GAP_SHA))
    return dict(rows=rows, hash=run["determinism_hash"], score=run["final_score"],
                video=movie_info(site, SUB60), gap=gap)


def build_data(evidence, site):
    runs = []
    for label, spec in RUNS.items():
        run = checked_json(evidence / f"{label}.json", spec["run"])
        trace = checked_json(evidence / f"{label}-trace.json", spec["trace"])
        rows = rows_for(run, trace, spec)
        runs.append(dict(rows=rows, hash=run["determinism_hash"], score=run["final_score"],
                         video=movie_info(site, spec)))
    return dict(start=START, finish=FINISH, zero=ZERO, hz=HZ, fps=FPS, runs=runs,
                sub60=sub60_data(site))


def publish(evidence, site):
    evidence, site = Path(evidence), Path(site)
    data = build_data(evidence, site)
    template = TEMPLATE.read_text(encoding="utf-8")
    if template.count(MARKER) != 1:
        raise ValueError("Expected exactly one rally data marker")
    encoded = json.dumps(data, separators=(",", ":"), allow_nan=False).replace("<", r"\u003c")
    site.mkdir(parents=True, exist_ok=True)
    output = site / "rally-compare.html"
    if output.is_symlink():
        raise ValueError("Refusing to overwrite a symlink")
    home = '<a class="brand" href="racing.html#games">← 竞速专题</a>' if (site / "racing.html").is_file() else ""
    page = template.replace("<!--RALLY_HOME-->", home).replace(MARKER, encoded)
    output.write_text(page, encoding="utf-8")
    return {name: {"ticks": len(run["rows"]), "video": run["video"], "score": run["score"]}
            for name, run in zip(RUNS, data["runs"])}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--evidence", type=Path, required=True)
    parser.add_argument("--site", type=Path, required=True)
    args = parser.parse_args()
    print(json.dumps(publish(args.evidence, args.site), indent=2))
