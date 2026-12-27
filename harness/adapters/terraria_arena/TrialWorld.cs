using System;
using System.Collections.Generic;
using Terraria;
using Terraria.ID;
using Terraria.ModLoader;
using Terraria.WorldBuilding;
using Terraria.GameContent.Generation;

namespace BossPilot.Common;

// Generate a *new* small world in the runner's private save directory.
// Never load a player's save or remove terrain, trees or drops at runtime.
public sealed class TrialWorld : ModSystem
{
    public override void ModifyWorldGenTasks(List<GenPass> tasks, ref double totalWeight)
    {
        if (!Main.dedServ || Environment.GetEnvironmentVariable("OPENTAS_ARENA_GEN") != "1") return;
        GenPass reset = tasks.Find(t => t.Name == "Reset")
            ?? throw new InvalidOperationException("Vanilla world initialization unavailable");
        tasks.Clear();
        tasks.Add(reset);
        tasks.Add(new PassLegacy("OpenTAS blank trial world", (progress, config) =>
        {
            Main.worldSurface = 320;
            Main.rockLayer = 520;
            Main.spawnTileX = Main.maxTilesX / 2;
            Main.spawnTileY = 319;
            Main.dungeonX = 800;
            Main.dungeonY = 320;
            // A harmless landing pad, out of sight below the arena.
            for (int x = Main.spawnTileX - 12; x <= Main.spawnTileX + 12; x++)
                Main.tile[x, Main.spawnTileY].ResetToType(TileID.GrayBrick);
            Mod.Logger.Info("[OpenTAS] Generated isolated trial world");
            progress.Set(1);
        }));
        totalWeight = tasks[0].Weight + tasks[1].Weight;
    }
}
