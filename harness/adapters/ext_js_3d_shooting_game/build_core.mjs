import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const UPSTREAM_DIR = "/tmp/open-tas-ext-batch31/3d-shooting-game";
const OUT_DIR = "/tmp/open-tas-bench/harness/adapters/ext_js_3d_shooting_game";
const require = createRequire(path.join(UPSTREAM_DIR, "package.json"));
const esbuild = require("esbuild");

const entryCode = `
import { Vector3 } from "three";
import { Enemy, EnemyManager } from "./src/core/Enemy.ts";
import { Boss } from "./src/core/Boss.ts";
import { Bullet, BulletPool } from "./src/core/Bullet.ts";
import { BossBullet, BossBulletPool } from "./src/core/BossBullet.ts";
import {
  checkBulletEnemyCollisions,
  checkPlayerEnemyCollision,
  checkBulletBossCollisions,
  checkBossBulletPlayerCollision
} from "./src/core/Collision.ts";
import { PartsManager } from "./src/core/PartsManager.ts";
import { PARTS_DATA } from "./src/data/partsData.ts";

let __rngState = 0x12345678 >>> 0;
export function mulberry32Step() {
  let t = (__rngState += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export function setRngSeed(seed) {
  __rngState = (Number(seed) >>> 0) || 1;
}
export function getRngState() {
  return __rngState >>> 0;
}
globalThis.__tas3dShootingRandom = mulberry32Step;

export {
  Vector3,
  Enemy,
  EnemyManager,
  Boss,
  Bullet,
  BulletPool,
  BossBullet,
  BossBulletPool,
  checkBulletEnemyCollisions,
  checkPlayerEnemyCollision,
  checkBulletBossCollisions,
  checkBossBulletPlayerCollision,
  PartsManager,
  PARTS_DATA
};
`;

let replacedCount = 0;
const patchEnemyRngPlugin = {
  name: "patch-enemy-mulberry32",
  setup(build) {
    build.onLoad({ filter: /src\/core\/Enemy\.ts$/ }, async (args) => {
      const src = await fs.promises.readFile(args.path, "utf8");
      const matches = src.match(/Math\.random\(\)/g) || [];
      replacedCount = matches.length;
      if (replacedCount !== 3) {
        throw new Error(`Expected exactly 3 Math.random() calls in Enemy.ts, found ${replacedCount}`);
      }
      const patched = src.replace(/Math\.random\(\)/g, "globalThis.__tas3dShootingRandom()");
      return { contents: patched, loader: "ts" };
    });
  }
};

await esbuild.build({
  stdin: {
    contents: entryCode,
    resolveDir: UPSTREAM_DIR,
    loader: "ts",
    sourcefile: "virtual-entry.ts"
  },
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node22",
  minify: true,
  outfile: path.join(OUT_DIR, "core_bundle.mjs"),
  plugins: [patchEnemyRngPlugin]
});

const stat = fs.statSync(path.join(OUT_DIR, "core_bundle.mjs"));
console.log(JSON.stringify({ ok: true, replaced_math_random: replacedCount, bundle_bytes: stat.size }));
