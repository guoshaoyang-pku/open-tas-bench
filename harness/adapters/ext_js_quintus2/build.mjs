import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";

const Q2 = "/tmp/open-tas-ext-batch36/quintus2";
const require = createRequire(import.meta.url);
const esbuild = require(path.join(Q2, "node_modules/.pnpm/node_modules/esbuild"));
const AD = path.dirname(new URL(import.meta.url).pathname);

// Entry shims re-exporting unmodified upstream quintus2 modules + @quintus/headless
const entryDir = path.join(Q2, "examples/.opentas_entries");
fs.mkdirSync(entryDir, { recursive: true });

fs.writeFileSync(
  path.join(entryDir, "artillery_entry.ts"),
  `
export { HeadlessGame } from "@quintus/headless";
export { _resetNodeIdCounter } from "@quintus/core";
export { InputPlugin } from "@quintus/input";
export { AudioPlugin } from "@quintus/audio";
export { PhysicsPlugin } from "@quintus/physics";
export { Vec2 } from "@quintus/math";
export { GameScene } from "${Q2}/examples/artillery/scenes/game-scene.tsx";
export { ResultsScene } from "${Q2}/examples/artillery/scenes/results-scene.tsx";
export { gameState } from "${Q2}/examples/artillery/state.ts";
export * as config from "${Q2}/examples/artillery/config.ts";
export { Cannon } from "${Q2}/examples/artillery/entities/cannon.tsx";
export { Projectile } from "${Q2}/examples/artillery/entities/projectile.tsx";
export { Target } from "${Q2}/examples/artillery/entities/target.tsx";
`
);

fs.writeFileSync(
  path.join(entryDir, "breakout_entry.ts"),
  `
export { HeadlessGame } from "@quintus/headless";
export { _resetNodeIdCounter } from "@quintus/core";
export { InputPlugin } from "@quintus/input";
export { AudioPlugin } from "@quintus/audio";
export { PhysicsPlugin } from "@quintus/physics";
export { TweenPlugin } from "@quintus/tween";
export { Vec2 } from "@quintus/math";
export { Level1 } from "${Q2}/examples/breakout/scenes/level1.tsx";
export { Level2 } from "${Q2}/examples/breakout/scenes/level2.tsx";
export { Level3 } from "${Q2}/examples/breakout/scenes/level3.tsx";
export { GameOverScene } from "${Q2}/examples/breakout/scenes/game-over-scene.tsx";
export { VictoryScene } from "${Q2}/examples/breakout/scenes/victory-scene.tsx";
export { loadAtlases } from "${Q2}/examples/breakout/sprites.ts";
export { gameState } from "${Q2}/examples/breakout/state.ts";
export * as config from "${Q2}/examples/breakout/config.ts";
export { Paddle } from "${Q2}/examples/breakout/entities/paddle.tsx";
export { Ball } from "${Q2}/examples/breakout/entities/ball.tsx";
export { Brick } from "${Q2}/examples/breakout/entities/brick.tsx";
export { PowerUp } from "${Q2}/examples/breakout/entities/power-up.tsx";
`
);

fs.writeFileSync(
  path.join(entryDir, "space_shooter_entry.ts"),
  `
export { HeadlessGame } from "@quintus/headless";
export { _resetNodeIdCounter } from "@quintus/core";
export { InputPlugin } from "@quintus/input";
export { AudioPlugin } from "@quintus/audio";
export { PhysicsPlugin } from "@quintus/physics";
export { TweenPlugin } from "@quintus/tween";
export { Vec2 } from "@quintus/math";
export { ShooterLevel } from "${Q2}/examples/space-shooter/scenes/shooter-level.tsx";
export { GameOverScene } from "${Q2}/examples/space-shooter/scenes/game-over-scene.tsx";
export { loadAtlas } from "${Q2}/examples/space-shooter/sprites.ts";
export { gameState } from "${Q2}/examples/space-shooter/state.ts";
export * as config from "${Q2}/examples/space-shooter/config.ts";
export { Player } from "${Q2}/examples/space-shooter/entities/player.tsx";
export { EnemyBullet } from "${Q2}/examples/space-shooter/entities/enemy-bullet.tsx";
export { PowerUp } from "${Q2}/examples/space-shooter/entities/power-up.tsx";
`
);

const common = {
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node22",
  jsx: "automatic",
  jsxImportSource: "@quintus/jsx",
  absWorkingDir: Q2,
  logLevel: "info",
  banner: {
    js: "// Bundled verbatim from cykod/quintus2 (MIT, commit 0334c785) with zero rule modifications.",
  },
};

await esbuild.build({ ...common, entryPoints: [path.join(entryDir, "artillery_entry.ts")], outfile: path.join(AD, "core/artillery.mjs") });
await esbuild.build({ ...common, entryPoints: [path.join(entryDir, "breakout_entry.ts")], outfile: path.join(AD, "core/breakout.mjs") });
await esbuild.build({ ...common, entryPoints: [path.join(entryDir, "space_shooter_entry.ts")], outfile: path.join(AD, "core/space-shooter.mjs") });

fs.rmSync(entryDir, { recursive: true, force: true });
console.log("Built all 3 quintus2 headless bundles successfully.");
