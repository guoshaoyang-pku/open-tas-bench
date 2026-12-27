"""Run a Classic campaign in a fresh, isolated world on the dedicated server."""
from __future__ import annotations

import argparse
from io import BytesIO
import json
import os
from pathlib import Path
import subprocess
import sys
import tarfile

import arena
import bee_route
import deer_route
import replay

REVISION = "2cdf8bc2a43eb5d7458fc8f6041e367a42e57e8f"
INPUTS = ("mod/BossPilot", "configs/boss_matrix.json", "scripts/run_trials.py",
          "scripts/run_explore.py", "scripts/stall_report.py", "scripts/run_campaign.py",
          "scripts/campaign_eoc.json", "scripts/campaign_evil.json", "scripts/campaign_wof.json",
          "scripts/campaign_wr.json", "scripts/campaign_wr_box.json")
STRATEGIES = {
    "standard": set(),
    "daylight": {"crystals", "crystal_use0", "bars", "bow2", "bow3", "bow4"},
    "direct": {"crystals", "crystal_use0", "bars", "bow2", "bow3", "bow4",
               "day_platinum", "day_crystals", "day_home"},
}
EVIL_ARROWS = {"jester": ("JestersArrow", 240), "fire": ("FlamingArrow", 260)}


def route(base, strategy, ammo):
    """Only route actions. The simulator remains responsible for all gathering and crafting."""
    skip = dict(FlamingArrow=500, WoodenArrow=500)
    steps = []
    for segment in base["segments"]:
        name = segment["name"]
        if name in STRATEGIES[strategy]:
            continue
        if ammo and name in ("arrows0", "restock_arrows"):
            steps.append(dict(name="stone_"+name, type="dig", item="StoneBlock", count=45,
                              skip_any=dict(StoneBlock=45, FlamingArrow=250, WoodenArrow=300),
                              max_seconds=300, attempts=1, optional=True))
        if ammo and name == "night":
            steps.extend([
                dict(name="arrow_wood", type="chop", count=40, skip_any={**skip, "Wood": 40},
                     max_seconds=450, attempts=2, optional=True),
                dict(name="arrow_rock", type="dig", item="StoneBlock", count=32,
                     skip_any={**skip, "StoneBlock": 32}, max_seconds=420, attempts=2, optional=True),
                dict(name="arrow_stock", type="craft", item="WoodenArrow", count=625, skip_any=skip,
                     attempts=1, on_fail="arrow_wood", max_visits=5),
                dict(name="arrow_fire", type="craft", item="FlamingArrow", count=550, partial=True,
                     skip_if={"FlamingArrow": 500}, optional=True, attempts=1),
                dict(name="arrow_back", type="goto_arena", max_seconds=450, attempts=2,
                     on_fail="arrow_wood", max_visits=5),
            ])
        if ammo and name == "buffs":
            # 'require' only checks that at least one unit exists. CraftTask
            # instead checks the quantity actually held, including after waiting.
            steps.append(dict(name="check_ammo", type="craft", item="WoodenArrow", count=350,
                              skip_any=dict(WoodenArrow=350, FlamingArrow=350), attempts=1,
                              on_fail="arrow_wood", max_visits=5))
        steps.append(segment)
    labels = {s["name"] for s in steps}
    if (len(labels) != len(steps) or "fight" not in labels
            or any(s[k] not in labels for s in steps for k in ("on_fail", "on_death") if k in s)
            or ammo and "check_ammo" not in labels):
        raise ValueError("Broken campaign route")
    return {**base, "segments": steps}


def evil_route(base, arrow, stock=False):
    """Use only resources the character acquired before the summon."""
    if arrow == "default":
        return base
    item, count = EVIL_ARROWS[arrow]
    steps = list(base["segments"])
    names = [s["name"] for s in steps]
    if names.count("e_buffs") != 1 or "make_ammo" in names:
        raise ValueError("Broken evil-boss campaign route")
    # Partial crafting can make fewer arrows. The segment receipt gives the
    # actual count, and the fight receipt records which arrows were fired.
    make = dict(name="make_ammo", type="craft", item=item, count=count, partial=True,
                attempts=1, max_seconds=150)
    steps.insert(names.index("e_buffs"), make)
    if stock:
        names = [s["name"] for s in steps]
        deck, end = names.index("skybridge"), names.index("e_end")
        if (names[deck-1:deck+3] != ["e_restock", "skybridge", "make_ammo", "e_buffs"]
                or steps[deck]["type"] != "skybridge" or end <= deck+2 or steps[end]["type"] != "end"):
            raise ValueError("Unexpected evil bridge route")
        # Recovery only, after e_end (a jump to w_home in WoF). Gather near
        # spawn, retry the original 600-arrow craft, then reboard physically.
        steps[end+1:end+1] = [
            dict(name="e_ammo_home", type="home", max_seconds=900, attempts=1,
                 max_visits=2, optional=True),
            dict(name="e_ammo_wood", type="chop", count=40, skip_if=dict(Wood=40),
                 max_seconds=600, attempts=1, optional=True),
            dict(name="e_ammo_rock", type="dig", item="StoneBlock", count=32,
                 skip_if=dict(StoneBlock=32), max_seconds=420, attempts=2, optional=True),
            dict(name="e_ammo_back", type="jump", target="e_restock"),
        ]
        # Check real holdings even after a short craft. The approach can
        # consume both stone and arrows. Fire alone cannot supply shafts.
        check = dict(type="craft", item="WoodenArrow", attempts=1, on_fail="e_ammo_home")
        make["on_death"] = "e_load"
        steps[deck:deck+1] = [
            dict(name="e_load", **check, count=350, skip_any=dict(WoodenArrow=350, FlamingArrow=350)),
            steps[deck],
            dict(name="e_deck", **check, count=count, skip_any={"WoodenArrow": count, item: count},
                 skip_if=dict(Wood=24, StoneBlock=14, FlamingArrow=350)),
        ]
        if len({s["name"] for s in steps}) != len(steps):
            raise ValueError("Duplicate evil route label")
    return {**base, "segments": steps}


BRIDGE_FIXES = {"avoid_houses": ("HellBridge.cs", "House.cs"), "clear_first": ("SkyBridge.cs",),
                "shaft_depth": ("HellBridge.cs",), "reset_detour": ("CampaignRunner.cs",),
                "bridge_supply": ("HellBridge.cs",), "descent": ("HellBridge.cs",),
                "heart_cap": ("../Explore/Tasks.cs",), "beecombat": ("../Bosses/QueenBee.cs",),
                "stay_high": ("../Bosses/Deerclops.cs",), "pillar_standrow": ("HellBridge.cs",)}
PILOT_PATCHES = {**BRIDGE_FIXES, "bee": bee_route.BEE_PATCH, "deer": ("Hardmode.cs", "SkyBridge.cs"),
                 "ruby": ("../Explore/Resources.cs",),
                 "sky_steps": ("../Bosses/SlimesEye/Planner.cs", "../Bosses/KingSlime.cs")}


def unassisted_route(base):
    """Retain the physical route, including its material checks, without experimental aids."""
    if (base.get("goal") != "wall_of_flesh" or base.get("spawns") is not True or "include" in base
            or any(s.get("spawns", True) is not True for s in base["segments"])):
        raise ValueError("Expected a standalone Wall route with normal enemy spawning")
    job = {k: v for k, v in base.items() if k not in ("luck", "reload", "resume", "_doc")}
    job["segments"] = [{k: v for k, v in step.items() if k not in ("grant", "grant_why", "reload_to")}
                       for step in base["segments"]]
    return job


def dungeon_route(opening, sprint):
    """A first dungeon visit using the character's mined ore, arrows and healing items."""
    early = opening["segments"]
    steps = sprint["segments"]
    names = [s["name"] for s in steps]
    start = [s["name"] for s in early].index("equip")
    gear = steps[names.index("k_bow_ore"):names.index("k_loot")+1]
    # No hellevator or town yet. Do not require a lava bucket or try to buy explosives.
    gear = [s for s in gear if s["name"] not in ("k_kit", "k_grenades")]
    route = early[:start+1] + gear + [dict(name="finish", type="end")] + steps[names.index("k_regroup"):]
    labels = {s["name"] for s in route}
    if (len(labels) != len(route) or any("grant" in s or s.get("spawns") is False for s in route)
            or any(s[k] not in labels for s in route for k in ("on_fail", "on_death") if k in s)
            or [s.get("boss") for s in route if s["type"] == "fight"] != ["skeletron"]):
        raise ValueError("Invalid first-visit dungeon route")
    return dict(spawns=True, goal="skeletron", max_game_hours=22, max_deaths=40, segments=route)


def slime_route(opening, high=False):
    """Mine a crown, hunt slimes and craft at an altar before an outdoor fight."""
    steps = opening["segments"]
    end = [s["name"] for s in steps].index("equip")
    route = steps[:end+1] + [
        dict(name="ruby", type="ore", ores=["ruby"], count=1, total=True, max_seconds=900, attempts=3),
        dict(name="metal", type="ore", ores=["platinum", "gold"], count=48, total=True,
             max_seconds=1200, attempts=3, skip_any=dict(PlatinumBar=12, GoldBar=12)),
        dict(name="return", type="home", max_seconds=1200, attempts=3),
        dict(name="bench_spare", type="craft", item="WorkBench", attempts=1, optional=True),
        dict(name="crown", type="craft", item="PlatinumCrown|GoldCrown", attempts=2),
        dict(name="metal_bow", type="craft", item="PlatinumBow|GoldBow", attempts=2, optional=True),
        dict(name="gel_supply", type="hunt", items=dict(Gel=20), skip_if=dict(Gel=20),
             max_seconds=1800, attempts=3),
        dict(name="altar", type="altar", max_seconds=1500, attempts=3),
        dict(name="slime_crown", type="craft", item="SlimeCrown", carry=False, attempts=2),
        dict(name="surface", type="home", max_seconds=1200, attempts=3),
        dict(name="wood_stock", type="chop", count=240 if high else 50, skip_if=dict(Wood=240 if high else 50),
             max_seconds=1000, attempts=2, optional=True),
        dict(name="platforms", type="craft", item="WoodPlatform", count=380 if high else 30),
        dict(name="campfire", type="craft", item="Campfire", attempts=1, optional=True),
        dict(name="arrow_stock", type="craft", item="WoodenArrow", count=500, partial=True,
             attempts=1, optional=True),
        dict(name="piercing", type="craft", item="JestersArrow", count=240, partial=True, optional=True, attempts=1),
        (dict(name="arena", type="skybridge", target="any", rise=75, half=104, offset=110,
              max_seconds=1800, attempts=3) if high else
         dict(name="arena", type="arena", width=24, height=6, attempts=2)),
        dict(name="equip_final", type="equip"),
        dict(name="buffs", type="buffs", max_seconds=30, optional=True, attempts=1),
        dict(name="summon", type="summon", item="SlimeCrown", boss="king_slime", max_seconds=120),
        dict(name="fight", type="fight", boss="king_slime", max_seconds=600, attempts=1,
             arena="sky_runway" if high else "natural"),
    ]
    names = {s["name"] for s in route}
    if (len(names) != len(route) or any("grant" in s or s.get("spawns") is False for s in route)
            or any(s[k] not in names for s in route for k in ("on_fail", "on_death") if k in s)):
        raise ValueError("Invalid King Slime route")
    return dict(spawns=True, goal="king_slime", max_game_hours=20, max_deaths=40, segments=route)


def patch_bridges(out, fixes):
    """Apply selected navigation changes only to the pinned, disposable pilot."""
    if len(fixes) != len(set(fixes)) or set(fixes) - PILOT_PATCHES.keys():
        raise ValueError("Unknown or duplicate bridge fix")
    campaign = out / "mod/BossPilot/Campaign"
    patches = {}
    for key in fixes:
        patch = Path(__file__).resolve().parent / "patches" / (key + ".patch")
        names = PILOT_PATCHES[key]
        before = {n: replay.digest(campaign/n) for n in names}
        subprocess.run(["git", "apply", "--no-index", "--whitespace=error", str(patch)], cwd=out, check=True)
        after = {n: replay.digest(campaign/n) for n in names}
        if any(before[n] == after[n] for n in names):
            raise ValueError("Bridge patch made no change")
        patches[key] = dict(sha256=replay.digest(patch), before=before, after=after)
    return patches


def stage(source, out, strategy, ammo, evil_arrow="default", fixes=()):
    source, out = source.resolve(), out.resolve()
    if source == out or source in out.parents or any(c.isspace() for c in str(out)):
        raise ValueError("Use a new path without spaces outside the source")
    data = subprocess.check_output(["git", "-C", str(source), "archive", REVISION, *INPUTS])
    out.mkdir(parents=True, exist_ok=False)
    with tarfile.open(fileobj=BytesIO(data)) as archive:
        for member in archive:
            dst = out / member.name
            if member.isdir():
                continue
            if not member.isfile() or not dst.resolve().is_relative_to(out):
                raise ValueError("Unexpected file in the pinned campaign source")
            dst.parent.mkdir(parents=True, exist_ok=True)
            dst.write_bytes(archive.extractfile(member).read())
    scripts = out / "scripts"
    arena.replace_once(scripts/"run_trials.py", '"-server", "-nosteam",',
                       '"-server", "-nosteam", "-noupnp", "-ip", "127.0.0.1",')
    path = scripts / "campaign_eoc.json"
    opening = route(json.loads(path.read_text()), strategy, ammo)
    replay.write_json(path, opening)
    for key, builder in (("bee", bee_route.bee_route), ("deer", deer_route.deer_route)):
        if key in fixes:
            replay.write_json(scripts / f"campaign_{key}.json", builder(opening))
    if "ruby" in fixes:
        replay.write_json(scripts / "campaign_slime.json", slime_route(opening))
        replay.write_json(scripts / "campaign_slime_sky.json", slime_route(opening, high=True))
    path = scripts / "campaign_evil.json"
    replay.write_json(path, evil_route(json.loads(path.read_text()), evil_arrow, stock=ammo))
    for name in ("wr", "wr_box"):
        path = scripts / f"campaign_{name}.json"
        sprint = unassisted_route(json.loads(path.read_text()))
        replay.write_json(path, sprint)
        if name == "wr":
            replay.write_json(scripts / "campaign_dungeon.json", dungeon_route(opening, sprint))
    return patch_bridges(out, fixes)


def recall_receipts(rows):
    """Count a stuck route's return only when a previously obtained potion was consumed."""
    inventory = 0
    confirmed = []
    for row in rows:
        used = row.get("items_used", {}).get("RecallPotion", 0)
        if row.get("result") == "fail: stuck (rescued)" and 0 < used <= inventory:
            confirmed.append(dict(segment=row["segment"], start=row["start_s"], count=used))
        inventory += row.get("items_gained", {}).get("RecallPotion", 0) - used
    return confirmed


def report(directory):
    state = json.loads((directory/"campaign.json").read_text())
    audit = state["cheat_audit"]
    reloads = state.get("reloads") or {}
    rows = [json.loads(x) for x in (directory/"segments.jsonl").read_text().splitlines() if x]
    fights = [dict(start=r["start_s"], **(r.get("detail") or {})) for r in rows if r["type"] == "fight"]
    start = state["starting_items"]
    tools = [s.partition(" (")[0] for s in start["items"]]
    recalls = recall_receipts(rows)
    clean = bool(audit["installed"] and audit["instrumented_methods"] and audit["call_sites"]
                 and audit["entry_counters"] and not audit["total"]
                 and not any(audit["entry_counters"].values()) and not state["weapon_grants"]
                 and not state["editor_grants"]["total"] and not state["editor_grants"]["by_step"]
                 and state["resumed_from_segment"] is None and state["rescues"] == len(recalls) and not state["luck"]
                 and (start["life_max"], start["mana_max"], start["difficulty"]) == (100, 20, 0)
                 and tools == ["Copper Shortsword", "Copper Pickaxe", "Copper Axe"]
                 and not (directory.parent/"resume_state.json").exists()
                 and not any(reloads[k] for k in ("deaths_avoided", "ticks_lost", "fallbacks", "log", "per_segment"))
                 and rows and rows[0]["start_s"] == 0
                 and all(r["spawns"] and not r["cheat_counters"] and not r["editor_grants"] for r in rows))
    return dict(source=REVISION, result=state["result"], goal=state["goal"], downed=state["world"]["downed"],
                boss_defeated=state["boss_defeated"], game_seconds=state["game_seconds"], deaths=state["deaths"],
                observed_clean_counters_and_no_resume=clean, fights=fights, rescues=state["rescues"],
                recall_receipts=recalls,
                sha256={k: replay.digest(directory/k) for k in ("campaign.json", "segments.jsonl")})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True, help="Local Terraria_Agent Git repository")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--strategy", choices=STRATEGIES, default="standard")
    parser.add_argument("--seed", type=int, default=20261028)
    parser.add_argument("--evil", choices=("crimson", "corruption"), default="crimson")
    parser.add_argument("--target", choices=("eoc", "evil", "wof", "wr", "wr_box", "dungeon", "slime", "slime_sky", "bee", "deer"), default="eoc",
                        help="wr and wr_box use a separate Skeletron and dynamite route without grants or reloads")
    parser.add_argument("--stock-arrows", action="store_true", help="Mine stone and check arrow supplies")
    parser.add_argument("--evil-arrow", choices=("default", *EVIL_ARROWS), default="default",
                        help="Craft special arrows on the bridge before fighting the Brain or Eater")
    parser.add_argument("--bridge-fix", action="append", default=[], choices=BRIDGE_FIXES,
                        help="Apply a pilot navigation adjustment in a new staging tree. Repeat for multiple fixes.")
    parser.add_argument("--timeout", type=int, default=2100, help="Maximum wall seconds after world generation")
    a = parser.parse_args()
    out = a.out.resolve()
    if a.timeout < 1:
        parser.error("Timeout must be positive")
    if "stay_high" in a.bridge_fix and a.target != "deer":
        parser.error("The raised snow runway requires a deer campaign")
    if "beecombat" in a.bridge_fix and a.target != "bee":
        parser.error("The hive controller requires a bee campaign")
    if a.target in ("slime", "slime_sky"):
        a.bridge_fix.append("ruby")
    if a.target == "slime_sky":
        a.bridge_fix.append("sky_steps")
    if a.target in ("bee", "deer"):
        a.bridge_fix.append(a.target)
    if a.target in ("eoc", "dungeon", "slime", "slime_sky", "bee", "deer") and a.evil_arrow != "default":
        parser.error("--evil-arrow needs --target evil or wof")
    if a.target.startswith("wr") and (a.stock_arrows or a.strategy != "standard" or a.evil_arrow != "default"):
        parser.error("The independent sprint has its own material and ammunition route")
    patches = stage(a.source, out, a.strategy, a.stock_arrows, a.evil_arrow, a.bridge_fix)
    revision = dict(source=REVISION, patches=patches)
    replay.write_json(out/"pilot.json", revision)
    env = {k: v for k, v in os.environ.items() if not k.startswith("BOSSPILOT_")}
    env.update(DOTNET_NOLOGO="1", DOTNET_GENERATE_ASPNET_CERTIFICATE="false")
    cmd = [sys.executable, "-Bu", "scripts/run_campaign.py", "--route", f"scripts/campaign_{a.target}.json",
           "--seed", str(a.seed), "--evil", a.evil, "--difficulty", "classic",
           "--timeout", str(a.timeout), "--run", "route"]
    ret = subprocess.run(cmd, cwd=out, env=env)
    directory = out/".runs/route/w0/out"
    if not (directory/"campaign.json").is_file():
        raise SystemExit(ret.returncode or 1)
    mod = directory.parent/"Mods"/"BossPilot.tmod"
    revision["mod_sha256"] = replay.digest(mod)
    replay.write_json(directory.parent/"pilot.json", revision)
    summary = report(directory)
    summary["pilot"] = revision
    replay.write_json(out/"report.json", dict(**summary, strategy=a.strategy, stock_arrows=a.stock_arrows,
                                               evil_arrow=a.evil_arrow, seed=a.seed, evil=a.evil))
    print(f"Campaign report: {out/'report.json'}")
    if (ret.returncode or summary["result"] != "complete" or not summary["observed_clean_counters_and_no_resume"]
            or not summary["boss_defeated"] or not summary["downed"].get(summary["goal"])):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
