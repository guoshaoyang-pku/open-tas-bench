"""Offline contract tests. These never start Steam, tModLoader, or the macOS UI."""
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[1] / "harness/adapters/terraria_arena"
sys.path.insert(0, str(ROOT))
import arena
import campaign_export
import progression
import verify
import replay
import silent


class LayoutTests(unittest.TestCase):
    def test_catalog(self):
        self.assertEqual(len(arena.SCENES), 19)
        defaults = [arena.layout(s) for s in arena.SCENES]
        self.assertEqual(len({s["layout_id"] for s in defaults}), len(defaults))
        self.assertEqual(sum(x.get("editable", True) for x in arena.SCENES.values()), 19)
        for s in defaults:
            name = s["scene"]
            if arena.SCENES[name].get("editable", True):
                same = arena.layout(name, {"rows": s["rows"]})
                self.assertNotEqual(s["layout_id"], same["layout_id"])
                self.assertEqual(arena.layout(name, {"rows": []})["rows"], [])
                arena.layout(name, {"rows": replay.OFFSET})
            else:
                with self.assertRaises(ValueError):
                    arena.layout(name, {"rows": s["rows"]})

    def test_custom_starts(self):
        for scene, height in (("eow_surface_flat", 40), ("dst_flat_night", 80), ("dc_snow_flat_night", 24)):
            self.assertEqual(arena.standing_row(arena.layout(scene))[0], height)
            layout = arena.layout(scene, {"rows": []})
            self.assertEqual(arena.standing_row(layout), [0, layout["width"], 0])
            self.assertEqual(arena.standing_row(arena.layout(scene, {"rows": replay.OFFSET})),
                             [21, 84, 12] if height == 24 else [34, 64, 0])
        both = arena.layout("dc_snow_flat_night", {"rows": [[20, 12, -15], [28, 24, 1]]})
        self.assertEqual(arena.standing_row(both), [20, 12, -15])

    def test_strict_geometry(self):
        for rows in (None, "3", [None], [[5, 20]], [[True, 12, 0]], [[5, 12, False]],
                     [[5.0, 12, 0]], [[5, 12, 1.5]], [[5, 10, 0]], [[5, 13, 0]],
                     [[5, 120, 1]], [[5, 12, -55]], [[61, 80, 0]], [[0, 12, 0]],
                     [[5, 12, 0], [9, 12, 0]], [[5 * i, 12, 0] for i in range(1, 8)]):
            with self.subTest(rows=rows), self.assertRaises(ValueError):
                arena.layout("sp_flat_night", {"rows": rows})
        for bad in ([], {}, {"rows": [], "boss": "other"}):
            with self.assertRaises(ValueError):
                arena.layout("sp_flat_night", bad)
        arena.layout("sp_flat_night", {"rows": [[5, 12, -54], [60, 12, 54]]})
        with self.assertRaises(ValueError):
            arena.layout("gl_temple_enclosed", {"rows": [[40, 12, 0]]})

    def test_source_never_becomes_run_directory(self):
        for out in (ROOT, ROOT / "run"):
            with self.assertRaises(ValueError):
                arena.stage(ROOT, out, ["eoc_flat_night"], None)
        with self.assertRaises(ValueError):
            arena.stage(ROOT, ROOT.parent / "unused", ["ks_flat_day"] * 2, None)

    def test_no_world_destruction(self):
        code = (ROOT / "TrialArena.cs").read_text()
        for forbidden in ("KillTile(", "KillWall(", "TurnToAir(", "ClearTile("):
            self.assertNotIn(forbidden, code)
        self.assertIn("RequireAir(left - margin", code)
        self.assertIn("SetupDrops : GlobalItem", code)

    def test_eol_hallow_canopy_coverage(self):
        for name in ("eol_daytime", "eol_hallow_night"):
            self.assertEqual(arena.layout(name)["terrain"], "hallow-canopy")
            self.assertEqual(arena.layout(name, {"rows": replay.OFFSET})["terrain"], "hallow-canopy")
        code = (ROOT / "TrialArena.cs").read_text()
        self.assertIn('Terrain == "hallow-canopy" ? 50 : 6', code)
        self.assertIn("for (int x = left - 48; x < right + 48; x++)", code)

    def test_pillar_standrow_patch_registered(self):
        self.assertEqual(progression.BRIDGE_FIXES["pillar_standrow"], ("HellBridge.cs",))
        patch = (ROOT / "patches/pillar_standrow.patch").read_text()
        self.assertIn("if (standRow <= 0) return true;", patch)
        self.assertIn("WorldGen.InWorld(cell.X, cell.Y, 1)", patch)

    def test_classic_gear_checks(self):
        a = dict(GameMode=0, BaseHealth=500, Gear=["CosmicCarKey"], Weapons=["Megashark × 1"],
                 Buffs=["UFOMount"])
        for name in arena.SCENES:
            arena.check_candidate(name, a)
        for n, change in (("eol_daytime", {"Gear": ["WitchBroom"]}),
                          ("eol_hallow_night", {"Buffs": []}),
                          ("gl_temple_enclosed", {"Gear": ["SniperScope"]}),
                          ("df_ocean_night", {"Gear": ["BeetleWings"]}),
                          ("eoc_flat_night", {"Weapons": ["MeteorShot × 999"]}),
                          ("qb_jungle_flat", {"Buffs": ["Lifeforce"]}),
                          ("wof_bridge", {"Buffs": ["Lifeforce"]}),
                          ("ml_flat_night", {"Weapons": ["SuperHealingPotion × 30"]}),
                          ("ks_flat_day", {"GameMode": 1})):
            with self.subTest(name=n), self.assertRaises(RuntimeError):
                arena.check_candidate(n, {**a, **change})


class RecordingTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.client = Path(temp.name)/".runs/arena/c0"
        self.client.mkdir(parents=True)
        self.volume = dict(VolumeSound=0, VolumeMusic=0, VolumeAmbient=0)
        self.report = dict(samples=40, visible=0, frontmost=0, activations=0, failures=0, regularPolicy=0)
        self.write("config.json", self.volume)
        self.write("window.json", self.report)
        path = self.client.parents[1]/"_offscreen/probes/FNA/1.0.0/FNA.dll"
        (self.client/"client.log").write_text("[OpenTAS] offscreen=True backend=" + str(path) + "\n")

    def write(self, name, obj):
        (self.client/name).write_text(json.dumps(obj))

    def test_offscreen_required(self):
        silent.check_log(self.client)
        for k in self.report:
            self.write("window.json", {**self.report, k: 0 if k == "samples" else 1})
            with self.subTest(k=k), self.assertRaises(RuntimeError):
                silent.check_log(self.client)
        self.write("window.json", self.report)
        (self.client/"client.log").write_text("offscreen=False")
        with self.assertRaises(RuntimeError):
            silent.check_log(self.client)

    def test_missing_steam_does_not_launch_a_client(self):
        with patch.object(silent.sys, "platform", "darwin"), \
                patch.object(silent.subprocess, "run", return_value=Mock(returncode=1)), \
                patch.object(silent.subprocess, "Popen") as launch:
            with self.assertRaises(RuntimeError):
                silent.client(self.client, None, None, self.client, {}, None)
            launch.assert_not_called()

    def test_missing_or_nonzero_volume(self):
        for key in self.volume:
            for obj in ({**self.volume, key: 0.1}, {k: v for k, v in self.volume.items() if k != key}):
                self.write("config.json", obj)
                with self.assertRaises(RuntimeError):
                    silent.require_mute(self.client)

    def test_monitor_failure_stops_the_owned_process(self):
        game, audit = Mock(), Mock()
        game.poll.return_value = None
        audit.poll.return_value = 1
        silent.GuardedClient(game, audit).poll()
        game.kill.assert_called_once()

    def test_video_rejects_audio_and_dropped_frames(self):
        movie = self.client/"video.mp4"
        v = dict(codec_type="video", width=1920, height=1080, r_frame_rate="60/1", nb_frames="100")
        with patch.object(silent.subprocess, "check_output") as probe:
            probe.return_value = json.dumps({"streams": [v]})
            self.assertEqual(silent.probe_movie(movie, 100), v)
            for tracks in ([v, {"codec_type": "audio"}], [dict(v, nb_frames="99")], [dict(v, r_frame_rate="30/1")], []):
                probe.return_value = json.dumps({"streams": tracks})
                with self.assertRaises(RuntimeError):
                    silent.probe_movie(movie, 100)

    def test_off_center_camera(self):
        arena.check_camera("wof_bridge", {}, 6)
        arena.check_camera("wof_bridge", dict(camera_pixels=[608, -352], framed_draws=6), 6)
        arena.check_camera("dst_flat_night", dict(camera_pixels=[0, 352], framed_draws=6), 6)
        for name, data in (("wof_bridge", dict(camera_pixels=[608, -352], framed_draws=5)),
                           ("dst_flat_night", dict(camera_pixels=[0, 352])),
                           ("eoc_flat_night", dict(camera_pixels=[0, 352], framed_draws=6))):
            with self.assertRaises(RuntimeError):
                arena.check_camera(name, data, 6)

    def test_trace_checks_first_last_and_interior(self):
        trace = self.client/"trial.jsonl"
        for points in ([(0, 46), (1, 47)], [(0, 46), (2, 47)], [(0, 46), (1, 48)],
                       [(0, 46)], [(1, 46), (2, 47)], [(0, 46), (1, 47), (2, 48)]):
            trace.write_text("".join(json.dumps(dict(frame=f, tick=t, player={"hp": 200},
                                                        controls={"left": True})) + "\n" for f, t in points))
            if points == [(0, 46), (1, 47)]:
                arena.check_trace(trace, 2)
            else:
                with self.assertRaises(RuntimeError):
                    arena.check_trace(trace, 2)

    def test_duplicate_rows_are_rejected(self):
        path = self.client/"custom.json"
        path.write_text('{"rows": [[1,2,3]], "rows":[]}')
        with self.assertRaises(ValueError):
            arena.read_custom(path)
        path.write_text('{"rows": []}')
        self.assertEqual(arena.read_custom(path), {"rows": []})

    def test_inline_data_and_quoted_cli(self):
        source = Path("/path with spaces/it's a </script>")
        replay.write_editor(self.client, source, ROOT/"arena.py")
        html = (self.client/"editor.html").read_text()
        self.assertNotIn(str(source), html)
        self.assertIn("window.ARENA_LOCAL=", html)
        self.assertNotIn("</script>", replay.script_data({"a": "</script>"}))


class CampaignTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.worker = self.root/"w0"
        self.output = self.worker/"out"
        self.output.mkdir(parents=True)
        self.audit = dict(installed=True, instrumented_methods=158, call_sites=222,
                          entry_counters={"grant": 0}, total=0)
        self.start = dict(life_max=100, mana_max=20, difficulty=0,
                          items=["Copper Shortsword", "Copper Pickaxe", "Copper Axe (Zealous)"])
        self.state = dict(cheat_audit=self.audit, weapon_grants=0, editor_grants={"total": {}, "by_step": {}},
                          resumed_from_segment=None, rescues=0, luck=0, result="complete", goal="eye_of_cthulhu",
                          game_seconds=1.3, deaths=0, boss_defeated=True, starting_items=self.start, segments_total=2,
                          world=dict(difficulty="classic", evil="crimson", seed="1", downed={"eye_of_cthulhu": True}),
                          reloads=dict(deaths_avoided=0, ticks_lost=0, fallbacks=0, log=[], per_segment={}))
        self.job = dict(spawns=True, segments=[dict(name="summon"), dict(name="fight")])
        replay.write_json(self.worker/"job.json", self.job)
        fields = dict(result="success", cheat_counters=0, editor_grants=[], spawns=True)
        self.steps = [
            dict(type="summon", start_s=0, items_used={"SuspiciousLookingEye": 1}, **fields),
            dict(type="fight", start_s=1.2, items_used={"FlamingArrow": 1},
                 detail=dict(boss="eye_of_cthulhu", outcome="victory", seconds=0.2, hits=0, killed_by="FireArrow"),
                 **fields),
        ]
        self.trace = self.output/"campaign_eye_of_cthulhu-20261201-120000-1.jsonl"
        self.traces = [dict(tick=t, player={"hp": 100, "hp_max": 100, "item": 99},
                            boss={"id": 4, "hp": hp}) for t, hp in [(70, 90), (80, 10)]]
        self.save()

    def save(self):
        replay.write_json(self.output/"campaign.json", self.state)
        for path, rows in ((self.output/"segments.jsonl", self.steps), (self.trace, self.traces)):
            path.write_text("".join(json.dumps(x) + "\n" for x in rows))

    def test_routes_use_inventory_and_do_not_modify_input(self):
        labels = "crystals arrows0 restock_arrows day_crystals night buffs summon fight".split()
        base = {"segments": [dict(name=k) for k in labels]}
        self.assertEqual(progression.route(base, "standard", False), base)
        for mode, skipped in (("direct", ["crystals", "day_crystals"]), ("daylight", ["crystals"])):
            steps = progression.route(base, mode, True)["segments"]
            names = [s["name"] for s in steps]
            self.assertEqual(names[names.index("buffs")-1], "check_ammo")
            self.assertEqual(names[names.index("arrows0")-1], "stone_arrows0")
            self.assertTrue(all(s.get("type") in (None, "chop", "dig", "craft", "goto_arena") for s in steps))
            self.assertEqual([n for n in labels if n not in names], skipped)
        self.assertEqual([s["name"] for s in base["segments"]], labels)
        for bad in ("on_fail", "on_death"):
            with self.assertRaises(ValueError):
                progression.route({"segments": [{"name": "fight", bad: "crystals"}]}, "direct", False)
        with self.assertRaises(ValueError):
            progression.route({"segments": [{"name": "fight"}]}, "direct", True)

    def test_evil_boss_crafting(self):
        base = dict(segments=[dict(name="skybridge"), dict(name="e_buffs")])
        for k, item in (("fire", "FlamingArrow"), ("jester", "JestersArrow")):
            step = progression.evil_route(base, k)["segments"][1]
            self.assertEqual((step["type"], step["item"]), ("craft", item))
            self.assertTrue(step["partial"])
        self.assertEqual(len(base["segments"]), 2)
        with self.assertRaises(ValueError):
            progression.evil_route({"segments": []}, "jester")

    def test_no_assists_or_reset_on_sprint_and_first_visits(self):
        early = {"segments": [{"name": "equip", "type": "equip"}, {"name": "fight", "type": "fight"}]}
        sprint = dict(goal="wall_of_flesh", spawns=True, luck=1, reload={"avoid": True}, resume="save",
                      segments=[dict(name="k_bow_ore", type="ore", grant={"Wood": 20}, reload_to="here"),
                                dict(name="k_kit", type="require"), dict(name="k_grenades", type="buy"),
                                dict(name="k_summon", type="old_man"),
                                dict(name="k_fight", type="fight", boss="skeletron", on_fail="k_regroup"),
                                dict(name="k_loot", type="loot"), dict(name="k_regroup", type="home")])
        safe = progression.unassisted_route(sprint)
        self.assertEqual(set(safe), {"goal", "spawns", "segments"})
        self.assertEqual(set(safe["segments"][0]), {"name", "type"})
        self.assertIn("grant", sprint["segments"][0])
        dungeon = progression.dungeon_route(early, safe)
        self.assertEqual([r["name"] for r in dungeon["segments"]],
                         ["equip", "k_bow_ore", "k_summon", "k_fight", "k_loot", "finish", "k_regroup"])
        slime = progression.slime_route(early)
        self.assertEqual([s["boss"] for s in slime["segments"] if s["type"] == "fight"], ["king_slime"])
        self.assertEqual([s["item"] for s in slime["segments"] if s["type"] == "summon"], ["SlimeCrown"])
        self.assertTrue(all("grant" not in s and s.get("spawns", True) for s in slime["segments"]))
        for bad in [dict(sprint, spawns=False), dict(sprint, include="unknown"),
                    dict(sprint, segments=[{"spawns": False}])]:
            with self.assertRaises(ValueError):
                progression.unassisted_route(bad)
        with self.assertRaises(ValueError):
            progression.dungeon_route(early, sprint)
        for bad in [("unknown",), ("shaft_depth", "shaft_depth")]:
            with self.assertRaises(ValueError):
                progression.patch_bridges(self.root, bad)

    def test_old_man_needs_night_attempt_and_corresponding_head(self):
        self.trace.unlink()
        self.trace = self.output/"campaign_skeletron-20261201-120000-1.jsonl"
        self.steps[0].update(type="old_man", start_time="night", items_used={}, segment="k_summon",
                             detail={"oldMan": 0, "tries": 1})
        self.steps[1].update(start_time="night")
        self.steps[1]["detail"]["boss"] = "skeletron"
        self.state["world"]["downed"] = {"skeletron": True}
        self.state["goal"] = "skeletron"
        for t in self.traces:
            t["boss"].update(id=35, hp_max=4400)
        self.save()
        data = campaign_export.summarize(self.worker)
        self.assertEqual(data["observed_first_kills"], ["skeletron"])
        self.assertEqual(data["fights"][0]["boss_max"], 4400)
        self.assertEqual(data["fights"][0]["curse"]["npc"], 0)
        for obj, key, value in [(self.steps[0], "start_time", "day"), (self.steps[1], "start_time", "day"),
                                (self.steps[0]["detail"], "oldMan", -1), (self.steps[0]["detail"], "tries", 0),
                                (self.steps[0], "result", "failed"), (self.state, "resumed_from_segment", 2)]:
            with self.subTest(key=key):
                prev = obj[key]
                obj[key] = value
                self.save()
                self.assertEqual(campaign_export.summarize(self.worker)["observed_first_kills"], [])
                obj[key] = prev
        for t in self.traces:
            t["boss"]["id"] = 36  # hand, not head
        self.save()
        data = campaign_export.summarize(self.worker)
        self.assertEqual(data["observed_first_kills"], [])
        self.assertIsNone(data["fights"][0]["boss_max"])
        self.assertEqual(data["fights"][0]["samples"], [[0, 100, None], [10, 100, None]])

    def test_worm_does_not_use_a_single_segments_hp(self):
        for t in self.traces:
            t["boss"].update(id=13, hp_max=150)
        self.save()
        trace = campaign_export.read_trace(self.trace, "eater_of_worlds")
        self.assertIsNone(trace["boss_max"])
        self.assertEqual(trace["samples"], [[0, 100, None], [10, 100, None]])
        for t, hp in zip(self.traces, (2800, 2801)):
            t["boss"].update(id=4, hp_max=hp)
        self.save()
        with self.assertRaisesRegex(ValueError, "maximum HP"):
            campaign_export.read_trace(self.trace, "eye_of_cthulhu")

    def test_no_credit_on_resume_reload_grants_or_incomplete_audit(self):
        self.assertEqual(campaign_export.summarize(self.worker)["observed_first_kills"], ["eye_of_cthulhu"])
        for target, key, value in [
                (self.audit, "installed", False), (self.audit, "call_sites", 0), (self.audit, "total", 1),
                (self.audit, "entry_counters", {"grant": 1}), (self.state, "resumed_from_segment", 0),
                (self.state["reloads"], "ticks_lost", 3), (self.state, "weapon_grants", 1),
                (self.state["editor_grants"], "total", {"StoneBlock": 1}), (self.state, "rescues", 1),
                (self.start, "life_max", 400), (self.start, "items", self.start["items"]+["Megashark"]),
                (self.steps[0], "spawns", False), (self.steps[0], "cheat_counters", 1),
                (self.steps[0], "items_used", {}), (self.steps[0], "start_s", 6),
                (self.state["world"]["downed"], "eye_of_cthulhu", False)]:
            with self.subTest(key=key):
                old = target[key]
                target[key] = value
                self.save()
                self.assertFalse(campaign_export.summarize(self.worker)["observed_first_kills"])
                target[key] = old
        self.save()
        (self.worker/"resume_state.json").write_text("{}")
        self.assertFalse(campaign_export.summarize(self.worker)["clean"])

    def test_non_contiguous_trace_and_unfinished_run_fail(self):
        self.traces[-1]["tick"] += 1
        self.save()
        with self.assertRaises(ValueError):
            campaign_export.summarize(self.worker)
        self.traces[-1]["tick"] -= 1
        self.state["result"] = "running"
        self.save()
        with self.assertRaises(ValueError):
            campaign_export.summarize(self.worker)

    def test_evidence_round_trip(self):
        out = self.root/"export"
        record = campaign_export.export(self.worker, out/"routes", "pilot1", "A </script>")
        campaign_export.render(out, [record])
        self.assertEqual(record["fights"][0]["after"], 1.3)
        self.assertEqual(campaign_export.verify(out), 1)
        self.assertNotIn("A </script>", (out/"progression.html").read_text())
        with self.assertRaises(ValueError):
            campaign_export.export(self.worker, out/"routes", "../evil", "escape")
        (out/"routes/pilot1/out/events.jsonl").write_text("{}")
        with self.assertRaises(ValueError):
            campaign_export.verify(out)

    def test_empty_or_mismatched_gallery(self):
        for clips in ([], [{"key": "dup"}, {"key": "dup"}]):
            replay.write_json(self.root/"manifest.json", {"clips": clips})
            with self.assertRaises(ValueError):
                verify.verify(self.root)


if __name__ == "__main__":
    unittest.main()
