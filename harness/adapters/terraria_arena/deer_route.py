"""Classic Deerclops first kill. Pass the staged EoC opening, or read one from argv."""


def deer_route(opening):
    """Standalone campaign for the pinned pilot plus deer.patch. No shared mutable steps."""
    from copy import deepcopy

    prefix = opening["segments"]
    names = [s["name"] for s in prefix]
    if opening.get("spawns") is not True or names.count("equip") != 1:
        raise ValueError("Expected the normal campaign_eoc opening through equip")
    # The opening's optional platinum-only trip and bow are replaced by the
    # required tool and weapon crafts below. Retain any early stone step.
    route = [deepcopy(s) for s in prefix[:names.index("equip")+1]
             if s["name"] not in ("bars", "bow2")]
    for s in route:
        s.pop("checkpoint", None)
    if (not {"wood", "bench", "bow0", "iron", "anvil"} <= {s["name"] for s in route}
            or any(s["type"] not in {"chop", "craft", "chests", "equip", "home", "ore",
                                     "dig", "life_crystal", "use", "plants", "hunt"} for s in route)):
        raise ValueError("Unexpected EoC prefix")

    def add(name, kind, **kw):
        route.append(dict(name=name, type=kind, **kw))

    # Craft the stronger pick first. It also speeds up the second mining trip.
    # Budget 12 bars for the pick and eight for the bow.
    precious = ["platinum", "gold"]
    add("metal", "ore", ores=precious, count=48, total=True, max_seconds=1800, attempts=4)
    add("smith_home", "home", max_seconds=1200)
    add("tool_wood", "chop", count=45, skip_if={"Wood": 45}, max_seconds=600)
    add("pick", "craft", item="PlatinumPickaxe|GoldPickaxe", attempts=2)
    add("bow_metal", "ore", ores=precious[:], count=32, total=True, max_seconds=900,
        attempts=3, skip_any={"PlatinumBow": 1, "GoldBow": 1})
    add("bow_home", "home", max_seconds=1200, skip_any={"PlatinumBow": 1, "GoldBow": 1})
    add("ore_bow", "craft", item="PlatinumBow|GoldBow", attempts=2)
    add("evil_ore", "ore", ores=["demonite", "crimtane"], count=5, total=True,
        max_seconds=1500, attempts=4)
    add("lens_home", "home", max_seconds=1200)
    add("lens", "hunt", items={"Lens": 1}, at="night", until="day", max_seconds=1500,
        attempts=4, skip_if={"Lens": 1})

    # Normal combat and pickups. Each retry selects another open ice cave.
    add("hunt_wood", "chop", count=50, skip_any={"Wood": 50, "WoodenArrow": 700}, max_seconds=600)
    add("hunt_stone", "dig", item="StoneBlock", count=45,
        skip_any={"StoneBlock": 45, "WoodenArrow": 700}, max_seconds=600)
    add("hunt_arrows", "craft", item="WoodenArrow", count=900,
        skip_if={"WoodenArrow": 700}, attempts=1, on_fail="hunt_wood", max_visits=8)
    add("snow", "landmark", target="snow", max_seconds=1200, attempts=4)
    add("ice_cavern", "biome", target="snow_cavern", max_seconds=1200, attempts=5,
        on_death="hunt_wood", max_visits=16)
    add("fur", "hunt", items={"FlinxFur": 3}, max_seconds=600, attempts=1,
        on_death="hunt_wood", on_fail="ice_cavern", max_visits=12)
    add("altar_home", "home", max_seconds=1200)
    add("altar", "altar", max_seconds=1500, attempts=4, max_visits=8)
    add("deer_thing", "craft", item="DeerThing", count=1, carry=False,
        attempts=1, on_fail="altar", max_visits=4)

    # Restock at home before travelling. The bridge builder counts the actual
    # blocks and platforms, including its ladder. Resume its real plan on retry.
    add("stock_home", "home", max_seconds=1200, max_visits=8)
    add("stock_wood", "chop", count=180, skip_if={"Wood": 180}, max_seconds=1200)
    add("platforms", "craft", item="WoodPlatform", count=220, attempts=2)
    add("stock_dirt", "dig", item="DirtBlock", count=70,
        skip_any={"DirtBlock": 70, "StoneBlock": 140}, max_seconds=600, optional=True, attempts=1)
    add("stock_stone", "dig", item="StoneBlock", count=100,
        skip_if={"StoneBlock": 100}, max_seconds=900, attempts=3)
    add("stock_arrows", "craft", item="WoodenArrow", count=1300, attempts=1,
        on_fail="stock_home", max_visits=5)
    add("fire", "craft", item="FlamingArrow", count=250, partial=True, optional=True, attempts=1)
    deck = dict(target="snow", rise=18, half=60, offset=66)
    add("snow_bridge", "skybridge", **deck,
        attempts=3, max_seconds=1800, on_fail="stock_home", max_visits=10)
    add("check_ammo", "craft", item="WoodenArrow", count=750,
        skip_any={"WoodenArrow": 750, "FlamingArrow": 750}, attempts=1,
        on_fail="stock_home", max_visits=5)
    add("equip_final", "equip")
    add("buffs", "buffs", max_seconds=150, attempts=1, optional=True, on_death="snow_bridge")
    # Reboard if combat knocked us off while healing. This reuses the finished
    # row and verifies ZoneSnow and standing position just before the item use.
    add("reboard", "skybridge", **deck,
        attempts=2, max_seconds=1200, on_fail="snow_bridge", max_visits=5)
    add("summon", "summon", item="DeerThing", boss="deerclops", max_seconds=120, attempts=1)
    # SkyBridgeTask.Site is the deck. Deerclops.BridgeRow subtracts FlatRow
    # (24) from the non-natural site, irrespective of the actual pillar height.
    add("fight", "fight", boss="deerclops", arena="bridge", site_dy=24,
        max_seconds=900, attempts=1)

    labels = {s["name"] for s in route}
    if (len(labels) != len(route)
            or any(s.get("spawns", True) is not True or "grant" in s or "reload_to" in s for s in route)
            or any(s[k] not in labels for s in route for k in ("on_death", "on_fail") if k in s)):
        raise ValueError("Invalid Deerclops campaign")
    return dict(spawns=True, goal="deerclops", difficulty="classic", checkpoints="none",
                max_game_hours=24, max_deaths=40, segments=route)


def deer_evidence(state, rows):
    def need(ok, why):
        if not ok:
            raise ValueError(why)

    def passed(label, kind):
        matches = [i for i, r in enumerate(rows)
                   if (r["segment"], r["type"], r["result"]) == (label, kind, "success")]
        need(matches, "missing successful " + label)
        return matches[-1]

    downed = state["world"]["downed"]
    need(state["goal"] == "deerclops" and state["result"] == "complete" and state["boss_defeated"]
         and state["world"]["difficulty"] == "classic" and downed.get("deerclops")
         and sum(bool(v) for v in downed.values()) == 1, "not an isolated Classic Deerclops victory")
    need(all(r["spawns"] and not r["cheat_counters"] and not r["editor_grants"] for r in rows),
         "unclean segment")
    mine, snow, cave, fur, altar, craft, bridge, board, summon, fight = order = [
        passed(*x) for x in (("evil_ore", "ore"), ("snow", "landmark"), ("ice_cavern", "biome"),
                             ("fur", "hunt"), ("altar", "altar"), ("deer_thing", "craft"),
                             ("snow_bridge", "skybridge"), ("reboard", "skybridge"),
                             ("summon", "summon"), ("fight", "fight"))]
    need(order == sorted(order) and board + 1 == summon == fight - 1 == len(rows) - 2,
         "unexpected segment order")
    need([r["type"] for r in rows if r["type"] in ("summon", "fight")] == ["summon", "fight"],
         "additional summon or fight")
    need(rows[snow]["detail"]["target"] == "snow" and rows[cave]["detail"]["biome"] == "snow_cavern"
         and rows[fur]["detail"]["want"] == {"FlinxFur": 3}, "wrong hunt")
    fur_drops = [[r["segment"], r["items_gained"]["FlinxFur"]] for r in rows[:craft]
                 if r["items_gained"].get("FlinxFur")]
    need(sum(n for _, n in fur_drops) >= 3
         and any(name in ("snow", "ice_cavern", "fur") for name, _ in fur_drops),
         "less than three fur documented before DeerThing craft")
    need(rows[altar]["detail"]["at"] and rows[altar]["detail"]["smashed"] == 0, "no altar position")

    made, used = rows[craft]["items_gained"], rows[craft]["items_used"]
    ore = [t for t in ("DemoniteOre", "CrimtaneOre") if used.get(t) == 5]
    need(len(ore) == 1 and used.get("Lens") == 1 and used.get("FlinxFur") == 3,
         "wrong recipe consumption")
    for item in ("Lens", "FlinxFur", ore[0]):
        balance = sum(r["items_gained"].get(item, 0) - r["items_used"].get(item, 0)
                      for r in rows[:craft])
        need(balance >= used[item], "unexplained ingredient " + item)
    outputs = [(i, c["stack"], c["station"]) for i, r in enumerate(rows)
               for c in r["crafted"] if c["item"] == "DeerThing"]
    need(outputs == [(craft, 1, "DemonAltar")] and made.get("DeerThing") == 1,
         "no single altar craft with actual gain")
    need([(i, r["items_gained"].get("DeerThing")) for i, r in enumerate(rows)
          if r["items_gained"].get("DeerThing")] == [(craft, 1)]
         and [(i, r["items_used"].get("DeerThing")) for i, r in enumerate(rows)
              if r["items_used"].get("DeerThing")] == [(summon, 1)], "missing or ambiguous DeerThing use")
    deck = rows[board]["detail"]
    need(deck["note"].startswith("ZoneSnow=true on deck ") and deck["row_now"] >= 120
         and deck["span"][0] <= deck["center"] - 60 and deck["span"][1] >= deck["center"] + 60,
         "no verified snow deck")
    f = rows[fight]["detail"]
    need((f["boss"], f["plan"], f["outcome"]) == ("deerclops", "Deerclops", "victory"),
         "wrong controller or outcome")
    return dict(ore=ore[0], fur_drops=fur_drops, cave=rows[cave]["detail"]["spot"], altar=rows[altar]["detail"]["at"],
                deck=[deck["center"], deck["row"]], consumed=1, plan=f["plan"], outcome=f["outcome"])
