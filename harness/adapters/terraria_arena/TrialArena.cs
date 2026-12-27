using System;
using System.Text.Json.Serialization;
using Microsoft.Xna.Framework;
using Terraria;
using Terraria.DataStructures;
using Terraria.ID;
using Terraria.ModLoader;

namespace BossPilot.Common;

// Observe world items during setup. Never suppress, collect or delete drops.
public sealed class SetupDrops : GlobalItem
{
    internal static TrialArena Building;
    public override void OnSpawn(Item item, IEntitySource source) => Building?.NoteSpawn();
    public override void Unload() => Building = null;
}

public sealed class TrialArena
{
    [JsonPropertyName("group")] public string Group { get; init; }
    [JsonPropertyName("rows")] public int[][] Rows { get; init; }
    [JsonPropertyName("width")] public int Width { get; init; }
    [JsonPropertyName("world")] public string World { get; init; }
    [JsonPropertyName("terrain")] public string Terrain { get; init; }
    [JsonPropertyName("scene")] public string Scene { get; init; }
    [JsonPropertyName("layout_id")] public string LayoutId { get; init; }

    public int SiteX { get; private set; }
    public int SiteY { get; private set; }
    public int Checks { get; private set; }
    public int MaxItems { get; private set; }
    public int MaxWood { get; private set; }
    public int MaxAcorns { get; private set; }
    public string[] Gear { get; private set; }
    public string[] Weapons { get; private set; }
    public string[] Buffs { get; private set; }
    public int BaseHealth { get; private set; }
    public int MaxHealth { get; private set; }
    public int GameMode { get; private set; }
    public int Mount { get; private set; }
    public int StartingHealth { get; private set; }
    public int SetupSpawns { get; private set; }
    public int MaxWormParts { get; private set; }
    public int FightTicks { get; private set; }
    public int BelowFloorTicks { get; private set; }
    public bool InZoneAtSpawn { get; private set; }
    public int OutsideZoneTicks { get; private set; }

    internal void NoteSpawn() => SetupSpawns++;

    private void Validate(ScenarioConfig s)
    {
        if (World != "air-v2" || Width is < 120 or > 840 || Width % 2 != 0 || Rows == null || Rows.Length > 6)
            throw new ArgumentException("Invalid arena bounds");
        int top = 0;
        int maxHeight = s.Boss switch {
            "golem" => 39, "plantera" => 55, "destroyer" => 80,
            "deerclops" => 40, "eater_of_worlds" => 48, _ => 60
        };
        foreach (var row in Rows)
        {
            if (row == null || row.Length != 3 || row[0] < top + 5 || row[0] > maxHeight ||
                row[1] < 12 || row[1] > Width || row[1] % 2 != 0 ||
                row[2] < -(Width - row[1])/2 || row[2] > (Width - row[1])/2)
                throw new ArgumentException("Invalid platform row");
            top = row[0];
        }
    }

    // All coordinates refer to a brand-new trial world. Bail out on any
    // overlap, including walls and liquid. There is no terrain removal path.
    private static void RequireAir(int left, int right, int top, int bottom)
    {
        for (int x = left; x < right; x++)
        for (int y = top; y <= bottom; y++)
        {
            if (!WorldGen.InWorld(x, y, 42)) throw new InvalidOperationException("Out of bounds");
            Tile t = Main.tile[x, y];
            if (t.HasTile || t.WallType != 0 || t.LiquidAmount != 0)
                throw new InvalidOperationException($"Expected an empty trial world at {x},{y}");
        }
    }

    public Point Build(ScenarioConfig s)
    {
        Validate(s);
        SetupDrops.Building = this;
        bool ocean = s.Boss == "duke_fishron", temple = s.Boss == "golem", jungle = s.Boss == "plantera";
        bool dungeon = s.Boss == "skeletron", hell = s.Boss == "wall_of_flesh";
        bool worm = s.Boss is "eater_of_worlds" or "destroyer";
        SiteX = ocean ? 219 : s.Biome == "dungeon" ? Main.dungeonX : worm ? 1600 : Main.spawnTileX;
        SiteY = hell ? Main.maxTilesY - 100 : temple || jungle ? 700 : 232;
        int left = SiteX - Width / 2, right = SiteX + Width / 2, floor = SiteY;
        int ceiling = temple ? 44 : jungle ? 60 : ocean ? 120 : 68;
        int margin = ocean ? 4 : worm ? 140 : Terrain == "hallow-canopy" ? 50 : 6;
        RequireAir(left - margin, right + margin, floor - 125, floor + (ocean ? 40 : worm ? 160 : 26));

        ushort material = s.Biome switch
        {
            "snow" => TileID.SnowBlock, "hallow" => TileID.Pearlstone,
            "crimson" => TileID.Crimstone, "corruption" => TileID.Ebonstone,
            "jungle" or "underground_jungle" => temple ? TileID.LihzahrdBrick : TileID.JungleGrass,
            "dungeon" => TileID.BlueDungeonBrick, "underworld" => TileID.Ash,
            _ => TileID.StoneSlab
        };
        int baseDepth = s.Biome switch { "snow" => 21, "crimson" or "corruption" => 9, _ => 6 };
        ushort rim = temple || dungeon ? material : hell ? TileID.ObsidianBrick : TileID.GrayBrick;
        bool ends = ocean || temple || jungle || dungeon || hell || s.Boss is "king_slime" or "queen_slime" or
            "eye_of_cthulhu" or "twins" or "skeletron_prime" or "queen_bee" or "brain_of_cthulhu";
        for (int x = left; x < right; x++)
        {
            int bay = (x - left) % 20;
            int layers = baseDepth + Math.Max(0, 5 - Math.Min(bay, 20 - bay));
            if (ocean) layers = Math.Min(layers, 5);
            for (int k = 0; k < layers; k++)
                Main.tile[x, floor + k].ResetToType(k == 0 || k == layers-1 ? rim : material);
            // The Queen's second phase can carry the player above the
            // floor's biome scan. A pearlstone vault keeps the whole arena
            // in the Hallow, including the highest editable platform.
            if (jungle || temple || Terrain == "hallow-vault")
                for (int k = 1; k <= 5; k++) Main.tile[x,floor-ceiling-k].ResetToType(k == 1 ? rim : material);
            if (temple || dungeon)
                for (int y = floor - ceiling; y <= floor; y++)
                    Main.tile[x,y].WallType = temple ? WallID.LihzahrdBrickUnsafe : WallID.BlueDungeonUnsafe;
        }
        // The flying controller can exceed the floor's scan radius.
        // Keep the second Hallow source well above its flight path, with
        // lateral overhang for dodge drift past the platform edges.
        if (Terrain == "hallow-canopy")
            for (int x = left - 48; x < right + 48; x++)
            for (int k = 104; k <= 108; k++)
                Main.tile[x, floor - k].ResetToType(TileID.Pearlstone);
        // Burrowing bosses steer in solid terrain. Give them a continuous
        // substrate below the deck and room to turn outside its edges.
        if (worm)
            for (int x = left - 140; x < right + 140; x++)
            for (int y = floor; y <= floor + 160; y++)
                if (!Main.tile[x,y].HasTile)
                    Main.tile[x,y].ResetToType(s.Boss == "destroyer" ? TileID.Stone : TileID.Ebonstone);
        if (ends)
            foreach (int x in new[] { left-1, left-2, right, right+1 })
                for (int y = floor - ceiling - 1; y <= floor + 3; y++)
                    Main.tile[x,y].ResetToType(rim);
        if (ocean) BuildSea(left, right, floor);
        if (dungeon) NPC.downedBoss3 = false;
        foreach (var row in Rows)
        {
            int start = SiteX + row[2] - row[1] / 2;
            for (int x = start; x < start + row[1]; x++)
                WorldGen.PlaceTile(x, floor - row[0], TileID.Platforms, mute: true, forced: true);
        }
        int framePad = Terrain == "hallow-canopy" ? 48 : 3;
        for (int x = left - framePad; x <= right + framePad - 1; x++)
        for (int y = floor - Math.Max(Terrain == "hallow-canopy" ? 108 : 82, ceiling + 1); y <= floor + (ocean ? 40 : 26); y++)
        {
            if (Main.tile[x,y].HasTile) WorldGen.TileFrame(x, y, resetFrame: true);
            if (Main.tile[x,y].WallType != 0) WorldGen.SquareWallFrame(x, y);
        }
        if (temple) WorldGen.PlaceTile(SiteX + 40, floor - 1, TileID.LihzahrdAltar, mute: true, forced: true);
        for (int x = left + 6; x < right-2; x += 16)
            if (!temple || Math.Abs(x - SiteX - 40) > 3)
                WorldGen.PlaceTile(x, floor - 1, TileID.Torches, mute: true, forced: true);
        // A few small native lights make row ends legible on long jumps.
        foreach (var row in Rows)
        {
            int l = SiteX + row[2] - row[1] / 2;
            for (int x = l + 3; x < l + row[1] - 2; x += 24)
                WorldGen.PlaceTile(x, floor-row[0]-1, TileID.Torches, mute: true, forced: true);
        }
        return new Point(SiteX, SiteY);
    }

    private static void BuildSea(int left, int right, int floor)
    {
        for (int x = left - 1; x <= right; x++)
        for (int y = floor + 9; y <= floor + 40; y++)
        {
            Tile t = Main.tile[x,y];
            if (x < left || x == right || y == floor+40) t.ResetToType(TileID.Stone);
            else if (y >= floor + 10) t.LiquidAmount = 255;
        }
    }

    private static bool InZone(ScenarioConfig s, Player p)
    {
        float y = p.Center.Y / 16f;
        return s.Boss switch
        {
            "plantera" => p.ZoneJungle && y > Main.worldSurface && y < Main.UnderworldLayer,
            "golem" => p.ZoneLihzhardTemple && y > Main.worldSurface,
            "duke_fishron" => p.Center.X < 400 * 16 && y < Main.worldSurface,
            "wall_of_flesh" => y >= Main.UnderworldLayer,
            // Pre-kill Skeletron is fought at the entrance. Entering the
            // underground dungeon first would summon Dungeon Guardians.
            "skeletron" => !Main.dayTime && y < Main.worldSurface && Math.Abs(p.Center.X / 16f - Main.dungeonX) <= 64,
            "eater_of_worlds" => p.ZoneCorrupt, "brain_of_cthulhu" => p.ZoneCrimson,
            "queen_bee" => p.ZoneJungle, "deerclops" => p.ZoneSnow,
            "empress_of_light" or "queen_slime" => p.ZoneHallow,
            _ => y < Main.worldSurface
        };
    }

    public void Sample(ScenarioConfig s, Player p)
    {
        FightTicks++;
        if (s.Boss == "destroyer" || s.Boss == "eater_of_worlds")
        {
            int first = s.Boss == "destroyer" ? NPCID.TheDestroyer : NPCID.EaterofWorldsHead;
            int count = 0;
            foreach (NPC n in Main.npc)
                if (n.active && n.type >= first && n.type <= first + 2) count++;
            MaxWormParts = Math.Max(MaxWormParts, count);
        }
        if (!InZone(s, p)) OutsideZoneTicks++;
        if (p.Top.Y > SiteY * 16f) BelowFloorTicks++;
    }

    public string Inspect(ScenarioConfig s, Player player = null)
    {
        if (player != null)
        {
            var gear = new System.Collections.Generic.List<string>();
            var held = new System.Collections.Generic.List<string>();
            foreach (var slot in player.armor)
                if (!slot.IsAir) gear.Add(ItemID.Search.GetName(slot.type));
            foreach (var slot in player.miscEquips)
                if (!slot.IsAir) gear.Add(ItemID.Search.GetName(slot.type));
            for (int i = 0; i < 58; i++)
                if (!player.inventory[i].IsAir)
                    held.Add(ItemID.Search.GetName(player.inventory[i].type) + " × " + player.inventory[i].stack);
            Gear = gear.ToArray();
            Weapons = held.ToArray();
            var buffs = new System.Collections.Generic.List<string>();
            foreach (int buff in player.buffType)
                if (buff > 0) buffs.Add(BuffID.Search.GetName(buff));
            Buffs = buffs.ToArray();
            BaseHealth = player.statLifeMax;
            MaxHealth = player.statLifeMax2;
            GameMode = Main.GameMode;
            Mount = player.mount.Active ? player.mount.Type : -1;
            StartingHealth = player.statLife;
            player.ForceUpdateBiomes();
            InZoneAtSpawn = InZone(s, player);
            SetupDrops.Building = null;
        }
        int wood = 0, acorns = 0, items = 0, platforms = 0;
        foreach (var item in Main.item)
        {
            if (!item.active) continue;
            items++;
            if (item.type == ItemID.Wood) wood += item.stack;
            if (item.type == ItemID.Acorn) acorns += item.stack;
        }
        foreach (var row in Rows)
        {
            int start = SiteX + row[2] - row[1]/2;
            for (int x = start; x < start + row[1]; x++)
            {
                Tile t = Main.tile[x,SiteY-row[0]];
                if (!t.HasTile || t.TileType != TileID.Platforms)
                    throw new InvalidOperationException("Platform verification failed");
                platforms++;
            }
        }
        Checks++;
        MaxItems = Math.Max(MaxItems, items);
        MaxWood = Math.Max(MaxWood, wood);
        MaxAcorns = Math.Max(MaxAcorns, acorns);
        return $"[OpenTAS] {LayoutId} site={SiteX},{SiteY} platforms={platforms} items={items} wood={wood} acorns={acorns} spawns={SetupSpawns} zone={InZoneAtSpawn}";
    }
}
