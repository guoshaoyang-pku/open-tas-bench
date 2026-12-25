#!/usr/bin/env node
/**
 * Rebuilds core/koala_core.mjs from upstream Shik3i/KoalaTower (commit 08d85d27)
 * using rolldown without modifying any game rules.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPSTREAM = process.env.KOALA_UPSTREAM || "/tmp/open-tas-ext-batch41/Shik3i__KoalaTower";
const OUT_FILE = path.join(__dirname, "core", "koala_core.mjs");
const ENTRY_FILE = path.join(__dirname, ".tmp_entry.ts");

const entrySrc = [
  `export { GameEngine } from "${UPSTREAM}/src/lib/game/engine/GameEngine.ts";`,
  `export { GAME_CONFIG } from "${UPSTREAM}/src/lib/game/engine/gameConfig.ts";`,
  `export { UpgradeId, BlueprintId, ChallengeId, EnemyType } from "${UPSTREAM}/src/lib/game/engine/gameTypes.ts";`,
  `export { BATTLE_UPGRADE_DEFS, getBattleUpgradeCost, getBattleUpgradeEffect, buildBattleUpgradeList } from "${UPSTREAM}/src/lib/game/balance/battleUpgrades.ts";`,
  `export { createRunRng, nextRunRandom } from "${UPSTREAM}/src/lib/game/engine/runRng.ts";`,
  "",
].join("\n");

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(ENTRY_FILE, entrySrc, "utf8");
try {
  const rolldown = path.join(UPSTREAM, "node_modules", ".bin", "rolldown");
  execFileSync(rolldown, [ENTRY_FILE, "--file", OUT_FILE, "--format", "esm", "--platform", "node"], {
    stdio: "inherit",
  });
} finally {
  fs.rmSync(ENTRY_FILE, { force: true });
}
