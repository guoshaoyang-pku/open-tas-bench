"""Export and recheck evidence from dedicated-server campaigns without launching a game."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
import shutil

import bee_route
import deer_route
import progression
import replay

TRACE = re.compile(r"campaign_(.+)-(\d{8}-\d{6})-(\d+)\.jsonl")
SAFE = re.compile(r"[A-Za-z0-9_-]+")
SUMMON = {"king_slime": "SlimeCrown", "eye_of_cthulhu": "SuspiciousLookingEye", "brain_of_cthulhu": "BloodySpine",
          "queen_bee": "Abeemination", "deerclops": "DeerThing",
          "eater_of_worlds": "WormFood", "wall_of_flesh": "GuideVoodooDoll"}
# Only track a named, persistent NPC. Individual Eater segments do not
# represent the worm's health and can split into multiple independent worms.
BOSS_NPC = {"king_slime": 50, "eye_of_cthulhu": 4, "skeletron": 35,
            "queen_bee": 222, "deerclops": 668,
            "brain_of_cthulhu": 266, "wall_of_flesh": 113}


def load(path):
    return json.loads(path.read_text())


def rows(path):
    with path.open() as stream:
        for line in stream:
            if line.strip():
                yield json.loads(line)


def read_trace(path, boss):
    samples = []
    held = set()
    max_hp = None
    start = prev = None
    life = None
    for s in rows(path):
        tick = s["tick"]
        if start is None:
            start = tick
            life = [s["player"]["hp"], s["player"]["hp_max"]]
        if prev is not None and tick != prev + 10:
            raise ValueError(f"Non-contiguous samples in {path}")
        held.add(s["player"]["item"])
        prev = tick
        npc = s.get("boss")
        hp = None
        if npc and boss in BOSS_NPC and npc["id"] == BOSS_NPC[boss]:
            limit = npc.get("hp_max")
            if limit is not None:
                if not isinstance(limit, int) or limit <= 0 or max_hp not in (None, limit):
                    raise ValueError(f"Invalid or changing NPC maximum HP in {path}")
                max_hp = limit
            hp = npc["hp"]
        samples.append([tick - start, s["player"]["hp"], hp])
    if not life:
        raise ValueError(f"Empty campaign trace {path}")
    return dict(trace=path.name, start_tick=start, end_tick=prev, life=life,
                held=sorted(held), samples=samples, boss_max=max_hp)


def old_man_curse(previous, fight, trace):
    """The server must have made a nearby night-time curse attempt.

    OldManTask can also return success if the NPC is already active.
    A bare success marker or an earlier attempt is insufficient.
    """
    if (not previous or previous.get("type") != "old_man" or previous["result"] != "success"
            or previous.get("start_time") != "night" or fight.get("start_time") != "night"
            or fight["detail"]["boss"] != "skeletron" or not trace["boss_max"]):
        return None
    detail = previous.get("detail") or {}
    npc, tries = detail.get("oldMan"), detail.get("tries")
    if (type(npc) is int and npc >= 0 and type(tries) is int and 1 <= tries <= 10
            and any(hp is not None and hp > 0 for _, _, hp in trace["samples"])):
        return {"method": "old_man", "npc": npc, "attempts": tries, "segment": previous["segment"]}
    return None


def slime_trigger(segments):
    """Require both crown recipes, their material deltas, and the immediately preceding use."""
    if not segments:
        return None
    summon = segments[-1]
    if (summon["type"] != "summon" or summon["result"] != "success"
            or summon["items_used"].get("SlimeCrown") != 1):
        return None

    def made(step, item, station):
        return (step["type"] == "craft" and step["result"] == "success"
                and step["items_gained"].get(item) == 1
                and any(t["item"] == item and t["station"] == station and t["stack"] == 1
                        for t in step.get("crafted", ())))

    for i, row in enumerate(segments[:-1]):
        if not made(row, "SlimeCrown", "DemonAltar") or row["items_used"].get("Gel") != 20:
            continue
        for metal in ("Platinum", "Gold"):
            item = metal + "Crown"
            if row["items_used"].get(item) != 1:
                continue
            for step in segments[:i]:
                if (made(step, item, "Anvils") and step["items_used"].get("Ruby") == 1
                        and (step["items_used"].get(metal + "Bar", 0)
                             + sum(t["stack"] for t in step["crafted"] if t["item"] == metal + "Bar"
                                   and t["station"] == "Furnaces")) >= 5):
                    return dict(method="SlimeCrown", crown=item, gel=20, ruby=1)
    return None


def campaign_trigger(boss, state, summary, segments, index):
    """Only accept species-specific evidence. A failed attempt remains viewable."""
    if boss == "king_slime":
        return slime_trigger(segments[:index])
    if index != len(segments)-1 or not summary["observed_clean_counters_and_no_resume"]:
        return None
    try:
        if boss == "deerclops":
            return dict(method="DeerThing", **deer_route.deer_evidence(state, segments))
        if boss == "queen_bee":
            return bee_route.bee_evidence(summary, segments)
    except (ValueError, KeyError, TypeError):
        # Incomplete runs may end mid-fight or before a receipt is available.
        return None
    return None


def summarize(worker):
    output = worker/"out"
    state = load(output/"campaign.json")
    job = load(worker/"job.json")
    summary = progression.report(output)
    if (worker/"pilot.json").is_file():
        pilot = load(worker/"pilot.json")
        if (pilot["source"] != progression.REVISION or not re.fullmatch("[0-9a-f]{64}", pilot["mod_sha256"])
                or any(k not in progression.PILOT_PATCHES or patch["sha256"] != replay.digest(
                    Path(__file__).resolve().parent / "patches" / (k + ".patch"))
                       for k, patch in pilot["patches"].items())):
            raise ValueError("Campaign pilot version mismatch")
        mod = worker/"Mods"/"BossPilot.tmod"
        if mod.exists() and replay.digest(mod) != pilot["mod_sha256"]:
            raise ValueError("Compiled pilot mismatch")
        summary["pilot"] = pilot
    if summary["result"] in ("running", "reload"):
        raise ValueError(f"Unfinished campaign {worker}")
    names = {s["name"] for s in job["segments"]}
    traces = []
    for f in output.glob("campaign_*.jsonl"):
        m = TRACE.fullmatch(f.name)
        if not m:
            raise ValueError(f"Unknown campaign trace {f}")
        traces.append((m[2], int(m[3]), m[1], f))
    traces.sort()
    fights = []
    summons = {}
    crafting = []
    segments = list(rows(output/"segments.jsonl"))
    for index, row in enumerate(segments):
        if row["type"] in ("summon", "doll", "old_man"):
            summons = row["items_used"] if row["type"] != "old_man" and row["result"] == "success" else {}
        if row.get("crafted"):
            crafting.append(dict(at=row["start_s"], segment=row["segment"], gained=row["items_gained"],
                                 used=row["items_used"]))
        if row["type"] != "fight":
            continue
        detail = row["detail"]
        boss = detail["boss"]
        if len(fights) >= len(traces) or traces[len(fights)][2] != boss:
            raise ValueError(f"Missing or misordered trace for {boss} in {worker}")
        path = traces[len(fights)][3]
        trace = read_trace(path, boss)
        if abs((trace["end_tick"] - trace["start_tick"]) / 60 - detail["seconds"]) > .55:
            raise ValueError(f"Battle trace does not match combat duration in {path}")
        # Each segment duration is rounded independently. Read the engine's
        # cumulative clock at the transition instead of summing rounded values.
        after = segments[index+1]["start_s"] if index+1 < len(segments) else state["game_seconds"]
        curse = old_man_curse(segments[index-1] if index else None, row, trace)
        trigger = campaign_trigger(boss, state, summary, segments, index)
        fights.append(dict(**detail, **trace, start=row["start_s"], after=after, summons=summons, curse=curse,
                           trigger=trigger,
                           used={k: v for k, v in row["items_used"].items() if "Arrow" in k}))
        summons = {}
    if len(fights) != len(traces):
        raise ValueError(f"Unmatched traces in {worker}")
    clean = (summary.pop("observed_clean_counters_and_no_resume") and job.get("spawns") is True
             and not job.get("resume"))
    world = state["world"]
    seen = set()
    kills = []
    for fight in fights:
        boss = fight["boss"]
        flag = "evil_boss" if boss in ("brain_of_cthulhu", "eater_of_worlds") else boss
        if fight["outcome"] == "victory" and flag not in seen:
            seen.add(flag)
            if (clean and world["difficulty"] == "classic" and summary["downed"].get(flag)
                    and (boss != "wall_of_flesh" or world.get("hardMode"))
                    and (boss not in ("king_slime", "deerclops", "queen_bee") or
                         (fight["boss_max"] and fight["trigger"]))
                    and (fight["trigger"] or fight["curse"] or fight["summons"].get(SUMMON.get(boss), 0) > 0)):
                kills.append(boss)
    exceptions = load(output/"exception_counts.json") if (output/"exception_counts.json").exists() else None
    summary.update(fights=fights, crafting=crafting, clean=clean, observed_first_kills=kills,
                   seed=world["seed"], evil=world["evil"], difficulty=world["difficulty"],
                   starting_items=state["starting_items"], resume=state["resumed_from_segment"],
                   exceptions=exceptions, weapon_grants=state["weapon_grants"],
                   editor_grants=sum(state["editor_grants"]["total"].values()), audit_total=state["cheat_audit"]["total"],
                   stock="check_ammo" in names, segments=state["segments_total"])
    return summary


def evidence_files(worker):
    yield worker/"job.json"
    if (worker/"pilot.json").is_file():
        yield worker/"pilot.json"
    if (worker/"resume_state.json").exists():
        yield worker/"resume_state.json"
    for path in sorted((worker/"out").iterdir()):
        if path.is_file() and (path.name in ("campaign.json", "segments.jsonl", "exception_counts.json",
                                             "events.jsonl") or TRACE.fullmatch(path.name)
                               or re.fullmatch(r"trace-[\w-]+\.jsonl", path.name)):
            yield path


def receipts(worker):
    return {str(p.relative_to(worker)): replay.digest(p) for p in evidence_files(worker)}


def export(worker, dest, key, label):
    if not SAFE.fullmatch(key):
        raise ValueError("Use a simple directory name")
    item = summarize(worker)
    folder = dest/key
    folder.mkdir(parents=True, exist_ok=False)
    (folder/"out").mkdir()
    for p in evidence_files(worker):
        shutil.copyfile(p, folder/p.relative_to(worker))
    files = receipts(worker)
    if receipts(folder) != files or summarize(folder) != item:
        raise ValueError(f"Incomplete export for {key}")
    replay.write_json(folder/"receipt.json", dict(sha256=files, **{k: v for k, v in item.items() if k != "sha256"}))
    return dict(key=key, label=label, receipt=replay.digest(folder/"receipt.json"), **item)


def verify(root):
    db = load(root/"routes/index.json")
    keys = set()
    for record in db:
        key = record["key"]
        if key in keys or not SAFE.fullmatch(key):
            raise ValueError("Duplicate or invalid campaign ID")
        keys.add(key)
        folder = root/"routes"/key
        receipt = folder/"receipt.json"
        data = summarize(folder)
        if (record != dict(key=key, label=record["label"], receipt=replay.digest(receipt), **data)
                or load(receipt) != {**data, "sha256": receipts(folder)}):
            raise ValueError(f"Campaign data differs from evidence for {key}")
    if not db or "const runs=" + replay.script_data(db) + ";" not in (root/"progression.html").read_text():
        raise ValueError("Missing campaign report or embedded data mismatch")
    return len(keys)


def render(root, records, links=""):
    replay.write_json(root/"routes/index.json", records)
    page = (replay.HERE/"progression.html").read_text()
    (root/"progression.html").write_text(page.replace("/*RUNS*/[]", replay.script_data(records))
                                        .replace("<!-- LINKS -->", links))
    verify(root)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--run", nargs=3, action="append", required=True, metavar=("ID", "LABEL", "WORKER"))
    a = parser.parse_args()
    (a.out/"routes").mkdir(parents=True, exist_ok=False)
    render(a.out, [export(Path(worker), a.out/"routes", key, label) for key, label, worker in a.run])
