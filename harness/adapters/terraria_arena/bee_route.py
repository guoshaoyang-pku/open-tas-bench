"""Route builder and additional receipt checks for BossPilot 2cdf8bc2."""

BEE_PATCH = ("CampaignRunner.cs", "Gather.cs", "../Explore/NavGrid.cs", "../Explore/Navigator.cs")


def bee_route(opening):
    """Take the staged EoC opening through equip, then seek the first Queen Bee."""
    from copy import deepcopy

    if opening.get("spawns") is not True or any(opening.get(k) for k in ("include", "luck", "reload", "resume")):
        raise ValueError("Expected a fresh, unassisted opening")
    names = [s["name"] for s in opening["segments"]]
    if names.count("equip") != 1:
        raise ValueError("Expected one equip boundary")
    steps = []
    for step in deepcopy(opening["segments"][:names.index("equip") + 1]):
        if (step["type"] not in {"chop", "craft", "chests", "equip", "home", "ore", "dig",
                                 "life_crystal", "use", "hunt", "plants"}
                or step["type"] == "use" and step["item"] != "LifeCrystal"
                or step.get("spawns", True) is not True
                or {"grant", "grant_why", "reload_to", "on_fail", "on_death", "boss"} & step.keys()):
            raise ValueError("Unexpected opening action")
        step.pop("checkpoint", None)
        if step["type"] == "home":
            # GotoTask's default destination is spawn. Stay on foot even with a mirror.
            step["type"] = "goto"
        if step["name"] == "anvil":
            # Smelting for the anvil also needs a furnace. Chests need not supply torches.
            steps.extend([
                dict(name="bee_rock", type="dig", item="StoneBlock", count=24,
                     skip_any={"Furnace": 1, "StoneBlock": 24}, attempts=1, optional=True, max_seconds=240),
                dict(name="bee_gel", type="hunt", items={"Gel": 2},
                     skip_any={"Furnace": 1, "Torch": 4, "Gel": 2}, attempts=1, optional=True, max_seconds=240),
            ])
        if step["name"] == "bars":
            step.update(ores=["platinum", "gold"], count=32, total=True)
        if step["type"] == "life_crystal":
            # GatherTask measures net inventory gain. UseLifeCrystal consumes during travel.
            for i in range(max(15, step["count"])):
                steps.append(dict(step, name=f"bee_life_{i+1}", count=1, attempts=1, max_seconds=300))
            continue
        steps.append(step)

    def add(name, kind, **fields):
        steps.append(dict(name="bee_" + name, type=kind, attempts=1, **fields))

    def walk_home(name):
        # A mine may have no two-tile surface for a workbench. Repeating
        # a craft at the same spot cannot fix it. Walk to spawn before smithing.
        steps.append(dict(name="bee_" + name, type="goto", attempts=3, max_seconds=1200))

    # Keep the best bow separate from the already-held iron/lead bow. CraftTask
    # returns early if ANY of its alternatives is already owned.
    add("metal", "ore", ores=["platinum", "gold"], count=32, total=True,
        skip_any={"PlatinumBow": 1, "GoldBow": 1}, max_seconds=900, optional=True)
    walk_home("smith")
    add("bow", "craft", item="PlatinumBow|GoldBow", optional=True)
    add("armor_ore", "ore", ores=["iron", "lead"], count=240, total=True, max_seconds=1500, optional=True)
    # Mining consumes stone while moving. Crafting may also have to
    # replace a furnace left at an earlier stop. Gather after the ore leg.
    add("fuel", "chop", count=80, skip_if={"Wood": 80}, max_seconds=450, optional=True)
    add("light", "hunt", items={"Gel": 8}, skip_any={"Gel": 8, "Torch": 24},
        optional=True, max_seconds=240)
    add("masonry", "dig", item="StoneBlock", count=60,
        skip_if={"StoneBlock": 60}, max_seconds=400, optional=True)
    walk_home("forge")
    add("torches", "craft", item="Torch", count=24, partial=True, optional=True)
    add("furnace", "craft", item="Furnace", optional=True)
    add("anvil", "craft", item="IronAnvil|LeadAnvil", optional=True)
    add("helmet", "craft", item="LeadHelmet|IronHelmet", optional=True)
    add("legs", "craft", item="LeadGreaves|IronGreaves", optional=True)
    add("mail", "craft", item="LeadChainmail|IronChainmail", optional=True)
    add("equip", "equip")
    supply = {"WoodenArrow": 650, "FlamingArrow": 500, "JestersArrow": 350}
    add("wood", "chop", count=48, skip_any={**supply, "Wood": 48}, optional=True, max_seconds=450)
    add("stone", "dig", item="StoneBlock", count=52, skip_any={**supply, "StoneBlock": 52},
        optional=True, max_seconds=300)
    walk_home("workbench")
    add("stock", "craft", item="WoodenArrow", count=750, skip_any=supply, partial=True, optional=True)
    add("jester", "craft", item="JestersArrow", count=300, partial=True, optional=True)
    add("fire", "craft", item="FlamingArrow", count=350, partial=True, optional=True)
    add("check", "craft", item="WoodenArrow", count=300,
        skip_any={"FlamingArrow": 300, "JestersArrow": 250}, on_fail="bee_wood", max_visits=6)
    # BeeTask uses the ordinary BuffTask at the actual larva. No arena was built.
    steps.append(dict(name="bee_larva", type="bee_site", target="larva", max_seconds=3000,
                      attempts=3, on_fail="bee_desert", max_visits=10))
    add("fight", "fight", boss="queen_bee", arena="natural", max_seconds=600,
        on_fail="bee_wood", max_visits=3)
    add("done", "end")

    # Only reached when the larva leg has failed. Obtain glass on the surface
    # if needed. Honey blocks must actually exist and be mined in this world.
    glass = {"Bottle": 1, "Glass": 1, "SandBlock": 2, "BottledHoney": 1}
    add("desert", "landmark", target="desert", skip_any=glass, max_seconds=1500, optional=True)
    add("sand", "dig", item="SandBlock", count=2, skip_any=glass, max_seconds=300)
    add("glass_rock", "dig", item="StoneBlock", count=36,
        skip_any={"Bottle": 1, "BottledHoney": 1, "Furnace": 1, "StoneBlock": 36},
        max_seconds=340, optional=True)
    add("glass_wood", "chop", count=30, skip_any={"Bottle": 1, "Wood": 30},
        max_seconds=350, optional=True)
    walk_home("glass_home")
    add("bottle", "craft", item="Bottle", skip_if={"BottledHoney": 1})
    for target, item in (("block", "HoneyBlock"), ("hive", "Hive")):
        add(target, "bee_site", target=target, item=item, count=5, max_seconds=2400,
            on_death="bee_" + target, max_visits=4)
    add("pool", "bee_site", target="honey", max_seconds=1800, on_death="bee_pool", max_visits=5)
    add("sting", "hunt", items={"Stinger": 1}, skip_if={"Stinger": 1},
        max_seconds=900, on_death="bee_pool")
    add("buffs", "buffs", max_seconds=150, optional=True, on_death="bee_pool")
    add("shore", "bee_site", target="honey", max_seconds=1200, on_death="bee_pool", max_visits=5)
    add("honey", "craft", item="BottledHoney", on_fail="bee_shore")
    add("make", "craft", item="Abeemination", on_death="bee_pool")
    add("summon", "summon", item="Abeemination", boss="queen_bee", max_seconds=90)
    add("adopt", "jump", target="bee_fight")
    labels = {s["name"] for s in steps}
    if len(labels) != len(steps) or any(s[k] not in labels for s in steps
                                      for k in ("on_fail", "on_death", "target")
                                      if k in s and (k != "target" or s["type"] == "jump")):
        raise ValueError("Broken bee route")
    return dict(spawns=True, goal="queen_bee", max_game_hours=22, max_deaths=40,
                checkpoints="none", flags={"bee_walk_only": True}, segments=steps)


def bee_evidence(summary, rows):
    """Require progression.report's audit and prove the winning spawn from segments.jsonl."""
    downed = summary["downed"]
    if (summary["goal"] != "queen_bee" or summary["result"] != "complete"
            or summary["observed_clean_counters_and_no_resume"] is not True
            or summary["boss_defeated"] is not True or summary["rescues"] != 0
            or downed.get("queen_bee") is not True or any(v for k, v in downed.items() if k != "queen_bee")
            or len(rows) < 2 or any(r["type"] in {"home", "recall"} or r["items_used"].get("RecallPotion")
                                   or r["type"] == "fight" and (r["detail"] or {}).get("boss") != "queen_bee"
                                   for r in rows)):
        raise ValueError("Missing clean, walk-only Queen Bee first kill")
    spawn, fight = rows[-2:]
    detail = fight["detail"] or {}
    if (fight["type"] != "fight" or fight["segment"] != "bee_fight" or fight["result"] != "success"
            or detail.get("outcome") != "victory" or detail.get("plan") != "QueenBee"
            or detail.get("boss_hp_frac") != 0 or spawn["result"] != "success"):
        raise ValueError("Missing victory after a successful trigger")
    if spawn["type"] == "bee_site" and spawn["segment"] == "bee_larva":
        d = spawn["detail"]
        if (d["target"] != "larva" or d["preexisting"] is not False or d["jungle"] is not True
                or d["tile"] <= 0 or d["tile_name"] != "Larva"
                or len(d["cell"]) != 2 or min(d["cell"]) < 1 or not 0 < d["gone_tick"] <= d["queen_tick"]
                or d["queen_tick"] - d["gone_tick"] > 120):
            raise ValueError("Missing larva-to-queen transition")
        aimed = d["presses"] > 0 and 0 < d["pick_tick"] <= d["gone_tick"]
        return dict(method="larva", pick_input=aimed, detail=d)
    if spawn["type"] == "summon" and spawn["segment"] == "bee_summon" and len(rows) >= 3:
        craft = rows[-3]
        item = "Abeemination"
        ingredients = {"Hive": 5, "HoneyBlock": 5, "Stinger": 1, "BottledHoney": 1}
        if (craft["segment"] == "bee_make" and craft["type"] == "craft" and craft["result"] == "success"
                and any(c["item"] == item and c["stack"] > 0 for c in craft["crafted"])
                and craft["items_gained"].get(item) == 1 and spawn["items_used"].get(item) == 1
                and all(craft["items_used"].get(k, 0) >= v for k, v in ingredients.items())):
            return dict(method=item, crafted=craft["crafted"], consumed=spawn["items_used"][item])
    raise ValueError("Missing Queen Bee summon provenance")
