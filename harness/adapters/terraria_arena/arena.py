"""Run the user's local BossPilot client against an isolated trial world."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys

import silent

HERE = Path(__file__).resolve().parent
SCENES = json.loads((HERE / "scenes.json").read_text())


def read_custom(path):
    def unique_rows(pairs):
        if len(pairs) != 1 or pairs[0][0] != "rows":
            raise ValueError("Expected one rows property")
        return dict(pairs)

    custom = json.loads(path.read_text(), object_pairs_hook=unique_rows)
    if not isinstance(custom, dict):
        raise ValueError("A custom layout must contain rows")
    return custom


def layout(name, custom=None):
    scene = SCENES[name]
    width = scene["width"]
    if custom is None:
        rows = scene["rows"]
    else:
        if not scene.get("editable", True):
            raise ValueError(f"{name} needs a fixed standing row")
        if not isinstance(custom, dict) or set(custom) != {"rows"}:
            raise ValueError("Pass only rows in the custom file")
        rows = custom["rows"]
    if type(rows) is not list or len(rows) > 6:
        raise ValueError("Expected 0 to 6 rows")
    prev = 0
    for r in rows:
        if type(r) is not list or len(r) != 3 or any(type(x) is not int for x in r):
            raise ValueError("Expected integer [elevation, length, offset] triples")
        h, n, dx = r
        if not prev + 5 <= h <= scene.get("maxHeight", 60) or n < 12 or n % 2 or n + 2 * abs(dx) > width:
            raise ValueError(f"Invalid row {r} for width {width}")
        prev = h
    group = "official-v2" if custom is None else "custom"
    spec = dict(group=group, width=width, rows=rows, world="air-v2", scene=name)
    if "terrain" in scene:
        spec["terrain"] = scene["terrain"]
    token = hashlib.sha256(json.dumps(spec, sort_keys=True).encode()).hexdigest()
    return dict(spec, layout_id=f"{group}-{token[:16]}")


def replace_once(path, old, new):
    text = path.read_text()
    if text.count(old) != 1:
        raise ValueError(f"Expected record-video source version 1830d8b in {path.name}")
    path.write_text(text.replace(old, new))


def classic_gear(bosses):
    """Stage candidates for Classic progression. No acquisition or speedrun claim."""
    replace_once(bosses/"EyeOfCthulhu.cs", "ItemID.MeteorShot, 999), (ItemID.LesserHealingPotion",
                 "ItemID.MusketBall, 999), (ItemID.LesserHealingPotion")
    replace_once(bosses/"EaterOfWorlds.cs", "Kit.Ammo(p, ItemID.MeteorShot);",
                 "Kit.Ammo(p, ItemID.MusketBall);")
    # Farmable after Golem, before any of the four endgame trials. As in
    # the shaft-fsm planner, the actual mount and player determine movement
    # limits and collision size. No changes to the engine's physics.
    kit = bosses/"Endgame/Kit.cs"
    replace_once(kit, "ItemID.WitchBroom", "ItemID.CosmicCarKey")
    replace_once(kit, "MountID.WitchBroom", "MountID.UFO")
    planner = bosses/"Endgame/Planner.cs"
    replace_once(planner, "MaxX = 9f, ", "")
    replace_once(planner, "public static readonly Vector2 Half = new(10f, 21f);",
                 """public static float MaxX => Main.LocalPlayer.mount.RunSpeed;
    public static Vector2 Half => new(Main.LocalPlayer.width / 2f, Main.LocalPlayer.height / 2f);""")
    replace_once(planner, "BroomModel.Half, 20, 42", "BroomModel.Half, Main.LocalPlayer.width, Main.LocalPlayer.height")
    replace_once(bosses/"MoonLord.cs", "GiveHealing(p, super: true);", "GiveHealing(p, super: false);")


def standing_row(spec):
    """Return the nearest real platform to the controller's usual start, or the floor."""
    goal = SCENES[spec["scene"]]["standHeight"]
    return min(spec["rows"], key=lambda row: abs(row[0] - goal), default=[0, spec["width"], 0])


def custom_starts(bosses, specs):
    """Use the same start, platform span and elevation in placement and movement planning."""
    for name, spec in specs.items():
        if spec["group"] != "custom" or "standHeight" not in SCENES[name]:
            continue
        rise, width, dx = standing_row(spec)
        half = width // 2
        if name == "eow_surface_flat":
            cs = bosses/"EaterOfWorlds.cs"
            replace_once(cs, "const int BridgeRise = 40;", f"const int BridgeRise = {rise};")
            replace_once(cs, "p.position.Y -= BridgeRise * 16;",
                         f"p.position.X += {dx} * 16;\n        p.position.Y -= BridgeRise * 16;")
            replace_once(cs, "homeX = attendX = ctx.Site.X * 16 + 8;",
                         f"homeX = attendX = (ctx.Site.X + {dx}) * 16 + 8;")
            limit = min(34, half - 3)
            replace_once(cs, "-34 * 16, 34 * 16", f"-{limit} * 16, {limit} * 16")
        elif name == "dc_snow_flat_night":
            cs = bosses/"Deerclops.cs"
            replace_once(cs, "const int FlatRow = 24;", f"const int FlatRow = {rise};")
            replace_once(cs, "p.position.Y = BridgeRow(site, s) * 16 - p.height;",
                         f"p.position.X += {dx} * 16;\n        p.position.Y = BridgeRow(site, s) * 16 - p.height;")
            replace_once(cs, "homeX = ctx.Site.X * 16 + 8;", f"homeX = (ctx.Site.X + {dx}) * 16 + 8;")
            replace_once(cs, '(ctx.Scenario.Arena == "natural" ? NaturalHalf : 60) * 16 - 48',
                         f"{half} * 16 - 48")
            replace_once(cs, 'half = ctx.Scenario.Arena == "natural" ? NaturalHalf : 60;',
                         f'half = {half};')
            replace_once(cs, "ctx.Site.X - half; x <= ctx.Site.X + half;",
                         f"ctx.Site.X + {dx} - half; x < ctx.Site.X + {dx} + half;")
            if dx + 28 > spec["width"] // 2 - 5:
                replace_once(cs, "(int)(p.Center.X / 16f) + 28;", "(int)(p.Center.X / 16f) - 28;")
        elif name == "dst_flat_night":
            cs = bosses/"Destroyer.cs"
            replace_once(cs, "const int BridgeHeight = 80;", f"const int BridgeHeight = {rise};")
            replace_once(cs, 'int half = s.Arena == "enclosed" ? 48 : 75;',
                         f"int half = {half};\n        site.X += {dx};")


def stage(source, output, selected, custom, loadout="classic_candidate"):
    """Copy only build inputs. Never run in, or modify, the source project."""
    if output == source or source in output.parents:
        raise ValueError("Use a fresh run directory outside the source tree")
    if len(set(selected)) != len(selected):
        raise ValueError("Duplicate scenario")
    matrix = json.loads((source/"configs/boss_matrix.json").read_text())
    specs = {n: layout(n, custom) for n in selected}
    jobs = {}
    for boss, entry in matrix["bosses"].items():
        cases = [s for s in entry["scenarios"] if s["name"] in specs]
        if not cases:
            continue
        for s in cases:
            # Do not silently supply post-target presets for day Empress or
            # Moon Lord. Both remain isolated practice, never campaign proof.
            s["profile"] = loadout
            if loadout == "classic_candidate":
                s["loadout"] = ("min_preboss" if s["name"] in
                                ("gl_temple_enclosed", "df_ocean_night", "ml_flat_night") else "stage_default")
                if s["name"] in ("qb_jungle_flat", "wof_bridge"):
                    s["buffs"] = "none"
            elif loadout != "practice":
                s["loadout"] = loadout
            elif s["name"] in ("eol_daytime", "ml_flat_night"):
                s["loadout"] = "stage_default" if s["name"] == "eol_daytime" else "min_preboss"
            s["trial_arena"] = specs[s["name"]]
        jobs[boss] = {**entry, "scenarios": cases}
    if sum(len(e["scenarios"]) for e in jobs.values()) != len(selected):
        raise ValueError("Missing or duplicated scenario")
    matrix["bosses"] = jobs
    output.mkdir(parents=True, exist_ok=False)
    (output/"configs").mkdir()
    (output/"configs/boss_matrix.json").write_text(json.dumps(matrix, indent=2))
    (output/"scripts").mkdir()
    for f in ("record_fights.py", "run_trials.py"):
        shutil.copyfile(source/"scripts"/f, output/"scripts"/f)
    shutil.copytree(source/"mod/BossPilot", output/"mod/BossPilot",
                    ignore=shutil.ignore_patterns("bin","obj",".DS_Store"))
    replace_once(output/"scripts/run_trials.py", '"-server", "-nosteam",',
                 '"-server", "-nosteam", "-noupnp", "-ip", "127.0.0.1",')
    replace_once(output/"scripts/run_trials.py", 'DOTNET_CLI_TELEMETRY_OPTOUT="1"',
                 'DOTNET_CLI_TELEMETRY_OPTOUT="1", DOTNET_GENERATE_ASPNET_CERTIFICATE="false", DOTNET_NOLOGO="1"')
    replace_once(output/"scripts/run_trials.py", "env=env(BOSSPILOT_JOB=job, BOSSPILOT_OUT=WORLD",
                 "env=env(OPENTAS_ARENA_GEN=1, BOSSPILOT_JOB=job, BOSSPILOT_OUT=WORLD")
    # One freshly generated world copy per fight, including when parallel < jobs.
    replace_once(output/"scripts/record_fights.py", "n = min(a.parallel, len(scenarios))", "n = len(scenarios)")
    shutil.copyfile(HERE/"silent.py", output/"scripts/silent.py")
    runner = output/"scripts/record_fights.py"
    replace_once(runner, "import run_trials as rt", "import run_trials as rt\nimport silent")
    replace_once(runner, """    p = subprocess.Popen([str(rt.DOTNET), str(client_dll()), "-tmlsavedirectory", str(d)],
                         cwd=rt.TML, env=rt.env(**extra),
                         stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT)""",
                 """    p = silent.client(rt.RUNS / "_offscreen", rt, client_dll(), d, extra, log)""")
    replace_once(runner, "            running.remove(c)", """            running.remove(c)
            (d / "exit.json").write_text(json.dumps({"client": p.returncode, "audit": p.audit.returncode}))
            try:
                silent.check_log(d)
            except Exception:
                for other, _, _, _ in running:
                    other.kill()
                raise""")
    common = output/"mod/BossPilot/Common"
    replace_once(common/"Recording/ClientJob.cs", "        log = Mod.Logger;", """        log = Mod.Logger;
        var flags = (SDL2.SDL.SDL_WindowFlags)SDL2.SDL.SDL_GetWindowFlags(Main.instance.Window.Handle);
        bool hidden = flags.HasFlag(SDL2.SDL.SDL_WindowFlags.SDL_WINDOW_HIDDEN);
        log.Info($"[OpenTAS] offscreen={hidden} backend={typeof(Game).Assembly.Location}");
        if (!hidden) throw new InvalidOperationException("Expected a hidden SDL window at startup");""")
    shutil.copyfile(HERE/"TrialWorld.cs", common/"TrialWorld.cs")
    shutil.copyfile(HERE/"TrialArena.cs", common/"TrialArena.cs")
    replace_once(common/"ScenarioConfig.cs", "public sealed class ScenarioConfig\n{",
                 'public sealed class ScenarioConfig\n{\n    [JsonPropertyName("trial_arena")] public TrialArena Layout { get; init; }'
                 '\n    [JsonPropertyName("profile")] public string Profile { get; init; }')
    replace_once(common/"TrialRunner.cs", """            site = Plan.ArenaSite(Scenario);
            ArenaBuilder.Build(Scenario.Arena, Scenario.Biome, site.ToWorldCoordinates());
            Plan.DecorateArena(site, Scenario);""", """            site = Scenario.Layout.Build(Scenario);
            if (Scenario.Boss is "plantera" or "golem" or "duke_fishron")
                Plan.DecorateArena(site, Scenario);
            Mod.Logger.Info(Scenario.Layout.Inspect(Scenario));""")
    replace_once(common/"TrialRunner.cs", "if (Plan != null) Plan.SpawnBoss(p, Scenario);",
                 """Mod.Logger.Info(Scenario.Layout.Inspect(Scenario, p));
        if (Plan != null) Plan.SpawnBoss(p, Scenario);""")
    replace_once(common/"TrialRunner.cs", "        Context.Tick++;",
                 """        Context.Tick++;
        Scenario.Layout.Sample(Scenario, Main.LocalPlayer);
        StateExport.Instance.FightSample(Context.Tick);""")
    # Export where the recorder's clock increments, before Finish closes
    # the writer. The old 6 Hz sampler could not identify the last frame.
    export = common/"StateExport.cs"
    replace_once(export, "public override void PostUpdateEverything()", "public void FightSample(int fightTick)")
    replace_once(export, "if (++TicksSinceOpen % 10 != 0) return; // 6 Hz snapshots",
                 "TicksSinceOpen = fightTick;")
    replace_once(export, "tick = (int)Main.GameUpdateCount,", """tick = (int)Main.GameUpdateCount,
            frame = fightTick - 1,
            controls = new {
                left = p.controlLeft, right = p.controlRight, up = p.controlUp,
                down = p.controlDown, jump = p.controlJump, fire = p.controlUseItem,
                heal = p.controlQuickHeal, slot = p.selectedItem
            },""")
    init_planner(common.parent/"Bosses")
    custom_starts(common.parent/"Bosses", specs)
    if loadout == "classic_candidate":
        classic_gear(common.parent/"Bosses")
    # Upstream fix 9bb68a5. Slot zero breaks multipart links (notably
    # Destroyer can lose its entire body in an empty template world).
    files = [common/"BossPlan.cs"] + [common.parent/"Bosses"/(n+".cs") for n in (
        "Deerclops", "Destroyer", "DukeFishron", "EaterOfWorlds", "Golem",
        "MoonLord", "Plantera", "QueenBee", "Twins")]
    for f in files:
        line, = [line for line in f.read_text().splitlines()
                 if "NPC.NewNPC(new Terraria.DataStructures.EntitySource_BossSpawn(p)" in line]
        if not line.endswith(");") or "Start:" in line:
            raise ValueError("Unexpected NPC spawn signature")
        replace_once(f, line, line[:-2] + ", Start: 1);")
    replace_once(common/"Headless/JobRunner.cs", "scenario = s.Name,", "scenario = s.Name, arena = s.Layout, profile = s.Profile,")
    return specs


def init_planner(bosses):
    """Only replace geometry setup. Retain the planner, AI, loadouts and damage code."""
    for boss, height, extra in [
        ("Plantera", 60, ""),
        ("Golem", 44, """
        Arena.ScanGround();
        golemSpawn = new Point((site.X + 40) * 16 + 8, site.Y * 16);"""),
        ("DukeFishron", 70, """
        waterTop = (site.Y + 10) * 16f;
        groundL = Arena.Left; groundR = Arena.Right;
        standOff = 440f; fleeDiv = 110f;"""),
    ]:
        f = bosses / (boss + ".cs")
        text = f.read_text()
        start = text.index("    public override void DecorateArena(Point site, ScenarioConfig s)")
        end = text.index("    public override void SpawnBoss(", start)
        replace_once(f, text[start:end], f"""    public override void DecorateArena(Point site, ScenarioConfig s)
    {{
        int left = site.X - s.Layout.Width / 2;
        Arena = ArenaInfo.FromTiles(left, left + s.Layout.Width - 1, site.Y - {height}, site.Y);
        foreach (var row in s.Layout.Rows) Arena.Platforms.Add((site.Y - row[0]) * 16f);{extra}
    }}

""")


def stage_camera(out):
    """Reframe only the client's drawing pass. Keep aiming in player coordinates."""
    recorder = out/"mod/BossPilot/Common/Recording/FightRecorder.cs"
    replace_once(recorder, "    public override void Load()", """
    private static Vector2 normalCamera, framing;
    private static bool shifted;
    private static int framedDraws;

    public override void ModifyScreenPosition()
    {
        if (!Recording || framing == Vector2.Zero || shifted) return;
        normalCamera = Main.screenPosition;
        Main.screenPosition += framing;
        shifted = true;
    }

    public override void Load()""")
    replace_once(recorder, "        scenario = name;", """        scenario = name;
        framedDraws = 0;
        framing = name switch
        {
            "wof_bridge" => new Vector2(38f, -22f) * 16f,
            "eow_surface_flat" or "dst_flat_night" => new Vector2(0f, 22f) * 16f,
            _ => Vector2.Zero,
        };""")
    replace_once(recorder, "        orig(self, gameTime);", """        bool framed;
        try { orig(self, gameTime); }
        finally
        {
            framed = shifted;
            if (shifted) Main.screenPosition = normalCamera;
            shifted = false;
        }""")
    replace_once(recorder, "        draws++;", """        draws++;
        if (framed) framedDraws++;""")
    replace_once(recorder, "            drawn_frames = draws,", """            drawn_frames = draws,
            camera_pixels = new[] { (int)framing.X, (int)framing.Y },
            framed_draws = framedDraws,""")


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--source", required=True, type=Path)
    ap.add_argument("--out", required=True, type=Path, help="A new, empty run location")
    ap.add_argument("--scenario", nargs="+", choices=sorted(SCENES), required=True)
    ap.add_argument("--custom", type=Path, help='JSON with rows [[height, length, offset], ...]')
    ap.add_argument("--parallel", type=int, choices=range(1,5), default=2)
    ap.add_argument("--loadout", choices=("classic_candidate", "practice", "min_preboss", "stage_default", "stage_plus"),
                    default="classic_candidate", help="Classic gear candidate by default. All kits are supplied for practice.")
    ap.add_argument("--light", type=float, default=0.38, help="Client lighting floor, 0 = vanilla")
    ap.add_argument("--camera", choices=("encounter", "player"), default="encounter",
                    help="In recordings, include more of distant bosses or stay centered on the player")
    ap.add_argument("--mode", choices=("build", "record", "headless"), default="headless")
    a = ap.parse_args()
    out = a.out.resolve()
    if any(c.isspace() for c in str(out)):
        ap.error("The upstream tML build expects a working path without spaces")
    try:
        cfg = read_custom(a.custom) if a.custom else None
    except ValueError as exc:
        ap.error(str(exc))
    if not 0 <= a.light <= 1:
        ap.error("--light must be in [0,1]")
    if a.mode == "record":
        silent.require_recording_host()
    specs = stage(a.source.resolve(), out, a.scenario, cfg, a.loadout)
    print(json.dumps(specs), flush=True)
    if a.mode == "build":
        subprocess.run([sys.executable, "-B", "-c", "import run_trials as rt; print(rt.build_mod())"],
                       cwd=out/"scripts", check=True)
        return
    record = a.mode == "record"
    if record:
        if a.camera == "encounter":
            stage_camera(out)
        silent.prepare(out)
    runner = "record_fights.py" if record else "run_trials.py"
    batch_size = len(a.scenario) if record else a.parallel
    for k in range(0, len(a.scenario), batch_size):
        names = a.scenario[k:k + batch_size]
        label = "arena" if not k else f"arena-{k}"
        cmd = [sys.executable, "-B", "scripts/"+runner, "--scenario", *names, "--run", label,
           "--parallel", str(a.parallel), "--attempts", "1", "--timeout", "1200"]
        if k:
            cmd.append("--no-build")
        if record:
            cmd += ["--width","1920","--height","1080","--codec","videotoolbox","--stills","5",
                    "--light", str(a.light)]
        subprocess.run(cmd, cwd=out, check=True)
        check_results(out/".runs"/label, {name: specs[name] for name in names}, record)
    if record:
        import replay
        # Keep off-zone runs in the raw results for diagnosis, but do not
        # present them as validated arena replays.
        clients = []
        for directory in sorted((out/".runs/arena").glob("c[0-9]*")):
            row = json.loads((directory/"out/results.jsonl").read_text())
            if row["arena"]["OutsideZoneTicks"] or row["arena"]["BelowFloorTicks"]:
                print(f'{row["scenario"]}: out-of-bounds trial retained in {directory}')
            else:
                clients.append(directory)
        if clients:
            replay.build(clients, out/"replay", a.source.resolve(), {})
            print(f'Local replay: {out / "replay/arena.html"}')


def check_trace(path, count):
    """Check the link between video frame 0 and the very first fight update."""
    previous = None
    seen = 0
    with path.open() as stream:
        for line in stream:
            sample = json.loads(line)
            if (sample["frame"] != seen or previous is not None and sample["tick"] != previous + 1
                    or not sample["player"] or not sample["controls"]):
                raise RuntimeError(f"Invalid state at frame {seen} in {path.name}")
            previous = sample["tick"]
            seen += 1
    if seen != count:
        raise RuntimeError(f"State trace has {seen} rows for {count} ticks")


def check_results(runs, specs, record):
    logged = [(f, json.loads(line)) for f in runs.glob("*/out/results.jsonl")
              for line in f.read_text().splitlines() if line.strip()]
    if len(logged) != len(specs) or {r["scenario"] for _, r in logged} != set(specs):
        raise RuntimeError("Missing trial results")
    for f, r in logged:
        check_trial(f, r, specs[r["scenario"]], record)


def check_candidate(name, audit):
    """Detect specific regressions. Trial code supplies inventory and buffs."""
    gear = set(audit["Gear"])
    inventory = {item.split(" × ")[0] for item in audit["Weapons"]}
    late_game = name in ("eol_hallow_night", "eol_daytime", "lc_dungeon_day", "ml_flat_night")
    if (audit["GameMode"] != 0 or audit["BaseHealth"] > 500 or "WitchBroom" in gear
            or late_game and ("CosmicCarKey" not in gear or "UFOMount" not in audit["Buffs"])
            or name in ("gl_temple_enclosed", "df_ocean_night") and
            ({"SniperScope", "DestroyerEmblem", "BeetleWings"} & gear or "Megashark" not in inventory)
            or name in ("eoc_flat_night", "eow_surface_flat") and "MeteorShot" in inventory
            or name in ("qb_jungle_flat", "wof_bridge") and "Lifeforce" in audit["Buffs"]
            or name == "ml_flat_night" and ("VortexHelmet" in gear or
                                             {"SDMG", "MoonlordBullet", "SuperHealingPotion"} & inventory)):
        raise RuntimeError(f"Unexpected Classic candidate gear for {name}")


def check_camera(name, info, ticks):
    if "camera_pixels" not in info and "framed_draws" not in info:
        return  # Unmodified player-centered recorder.
    offset = {"wof_bridge": [608, -352], "eow_surface_flat": [0, 352],
              "dst_flat_night": [0, 352]}.get(name, [0, 0])
    if info.get("camera_pixels") != offset or info.get("framed_draws") != (ticks if any(offset) else 0):
        raise RuntimeError(f"Incomplete camera framing for {name}")


def check_result(r, spec):
    n = r["scenario"]
    audit = r.get("arena") or {}
    ticks = audit.get("FightTicks", 0)
    parts = {"dst_flat_night": 82, "eow_surface_flat": 67}.get(n, 0)
    if (any(audit.get(k) != v for k, v in spec.items()) or audit.get("Checks") != 2
            or audit.get("SetupSpawns") != 0 or audit.get("MaxItems") != 0 or audit.get("MaxWood") != 0 or audit.get("MaxAcorns") != 0
            or audit.get("InZoneAtSpawn") is not True or audit.get("MaxWormParts", 0) < parts
            or ticks <= 0 or not abs(ticks - r["seconds"] * 60) <= 0.31
            or r["result"] not in {"victory", "death", "timeout", "despawn"}):
        raise RuntimeError(f"Invalid result for {n}")
    if r["profile"] == "classic_candidate":
        check_candidate(n, audit)


def check_capture(r, job, info):
    n = r["scenario"]
    ticks = r["arena"]["FightTicks"]
    if (job["name"] != n or job["boss"] != r["boss"] or job["profile"] != r["profile"]
            or job["loadout"] != r["loadout"]):
        raise RuntimeError(f"Unexpected job metadata for {n}")
    check_camera(n, info, ticks)
    if (info["scenario"] != n or info["result"] != r["result"]
            or info["result_row"] != 0 or info["fight_seconds"] != r["seconds"]
            or any(info[k] != ticks for k in ("fight_ticks", "frames", "drawn_frames",
                                               "hidden_ticks", "unfocused_ticks"))
            or len(info["hurts"]) != r["hits"]
            or info["repeated_frames"] or info["failed_reads"] or info["ffmpeg_exit"]):
        raise RuntimeError(f"Capture incomplete for {n}")


def check_trial(f, r, spec, record):
    runs = f.parents[2]
    n = r["scenario"]
    check_result(r, spec)
    ticks = r["arena"]["FightTicks"]
    trace = Path(r["state"])
    if trace.parent != f.parent or trace.suffix != ".jsonl":
        raise RuntimeError(f"Unexpected trace path for {n}")
    check_trace(trace, ticks)
    if record:
        job, = json.loads((f.parents[1]/"job.json").read_text())["scenarios"]
        if job["trial_arena"] != spec:
            raise RuntimeError(f"Unexpected job metadata for {n}")
        info = json.loads((runs/"videos"/(n+".json")).read_text())
        check_capture(r, job, info)
        movie = runs/"videos"/(n+".mp4")
        client_dir = f.parents[1]
        silent.check_log(client_dir)
        if (json.loads((client_dir/"exit.json").read_text()) != {"client": 0, "audit": 0}
                or not (client_dir/"out/client_done").is_file()
                or Path(info["results_file"]) != f or Path(info["video"]) != movie):
            raise RuntimeError(f"Capture incomplete for {n}")
        silent.probe_movie(movie, ticks)


if __name__ == "__main__":
    main()
