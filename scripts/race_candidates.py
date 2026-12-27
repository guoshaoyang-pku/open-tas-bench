"""Compare local, unranked time trials to their exact ranked inputs."""
from __future__ import annotations

import json
from pathlib import Path

if __package__:
    from .native_replays import asset, digest
else:
    from native_replays import asset, digest

CASES = {"drift_race_2d": ("Drift Race 2D", 60), "ext_js_drift_duel": ("Drift Duel", 120)}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def read_case(folder, item, index, root):
    gid = item["game_id"]
    title, hz = CASES[gid]
    files = {key: asset(folder, item[key], ".json") for key in ("original", "candidate", "replay")}
    old, new, proof = (json.loads(files[key].read_bytes()) for key in ("original", "candidate", "replay"))
    ref = proof["source"]
    require(ref in index and proof["game_id"] == gid and index[ref]["game_id"] == gid, "Unknown race")
    require(files["original"].read_bytes() == (root / ref).read_bytes(), "Changed ranked input")
    for k in ("level_id", "game_id", "rng_seed", "metric_label", "higher_is_better", "tick_rate_hz"):
        require(old[k] == new[k] == index[ref][k], f"Changed race conditions: {k}")
    require(old["determinism_hash"] == index[ref]["determinism_hash"] and
            proof["seed"] == old["rng_seed"] and old["tick_rate_hz"] == hz and
            old["higher_is_better"] is False and old["final_score"] > new["final_score"] > 0,
            "Incomparable results")
    for tag, r, key in (("original", old, "before"), ("candidate", new, "after")):
        require(digest(files[tag]) == "sha256:" + proof[tag+"_sha256"] and
                r["determinism_hash"] == proof[tag]["determinism_hash"] and
                r["verified_double_run"] is True and len(r["actions"]) == r["frames_or_moves"] ==
                r["final_score"] == proof[key], "Mismatched replay identity")
    before, after = old["actions"], new["actions"]
    result = dict(game=gid, title=title, hz=hz, run_file=ref, before=len(before), after=len(after),
                  links={k: item[k]["path"] for k in files})
    if gid == "drift_race_2d":
        from harness.envs.drift_race_2d import DriftRace2DEnv, CHECKPOINTS, OUTER_X, OUTER_Y, INNER_X, INNER_Y
        require(digest(root / "harness/envs/drift_race_2d.py") == "sha256:" + proof["rules_sha256"] and
                digest(root / "harness/runner.py") == "sha256:" + proof["runner_sha256"], "Lap rules changed")
        result.update(targets=CHECKPOINTS, bounds=[OUTER_X, OUTER_Y, INNER_X, INNER_Y])
        for tag, r in (("original", old), ("candidate", new)):
            env = DriftRace2DEnv()
            env.reset(r["rng_seed"], r["level_id"])
            splits, drag, line = [], [], [[env.x, env.y]]
            for n, a in enumerate(r["actions"], 1):
                require(not env.done and len(a) == 3 and all(type(x) is int for x in a)
                        and a[0] in (-1, 0, 1) and a[1] in (-1, 0, 1) and a[2] in (0, 1), "Invalid lap input")
                if not env._on_track():
                    drag.append(n)
                env.step(a)
                line.append([env.x, env.y])
                if env.cp_idx > len(splits):
                    splits.append(n)
            require(env.finished and not env.wall_hits and env.state_hash() == r["determinism_hash"] and
                    splits == proof[tag]["checkpoint_frames"] and drag == proof[tag]["drag_penalty_frames"],
                    "Lap checkpoint or finish discrepancy")
            result[tag] = dict(line=line, splits=splits, drag=drag, drift=env.drift_frames)
    else:
        require(old["commit_sha"] == new["commit_sha"] == proof["commit_sha"] and proof["verified"] is True
                and proof["original"]["player_slot"] == proof["candidate"]["player_slot"] and
                proof["original"]["rival_finish_ticks"] == proof["candidate"]["rival_finish_ticks"],
                "Mismatched Duel conditions")
        for tag, r in (("original", old), ("candidate", new)):
            runs = proof[tag]
            require(runs["win"] and runs["wall_hits"] == runs["respawns"] == runs["crashes"] == 0 and
                    len(runs["lap_times_s"]) == 2 and runs["finish_ticks"] == len(r["actions"]) and
                    abs(sum(runs["lap_times_s"])*hz-runs["finish_ticks"]) < .13, "Unverified Duel finish")
            result[tag] = dict(laps=runs["lap_times_s"])
        changed = [i for i, (a, b) in enumerate(zip(before, after)) if a != b]
        require(changed and all(before[i][1:] == after[i][1:] for i in changed), "Expected steering changes only")
        start = max(0, min(changed) - 24)
        result.update(first=start+1, changed=len(changed), steering=[
            [round(a[0], 6) for a in tape[start:len(after)]] for tape in (before, after)])
    return result


def load(folder: Path, entries, root: Path):
    source = folder / "experiments/racing/index.json"
    if not source.is_file():
        return []
    index = {e["run_file"]: e for e in entries}
    items = json.loads(source.read_bytes())
    names = [item["game_id"] for item in items]
    require(len(names) == len(set(names)) and set(names) <= CASES.keys(), "Unknown or duplicate local race")
    return [read_case(folder, item, index, root) for item in items]
