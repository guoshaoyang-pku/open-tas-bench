import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Prevent Enemy.takeDamage setTimeout color-reset from keeping event loop open or leaking handles.
globalThis.setTimeout = () => 0;
globalThis.clearTimeout = () => {};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CORE_PATH = fs.existsSync(path.join(__dirname, "core/voxel_dungeon_core.mjs"))
  ? path.join(__dirname, "core/voxel_dungeon_core.mjs")
  : path.join(__dirname, "out/voxel_dungeon_core.mjs");

const core = await import(CORE_PATH);
export const {
  THREE,
  World,
  Tile,
  TILE,
  cellToWorld,
  worldToCell,
  findPath,
  hasLineOfSight,
  ATTACK_RANGE,
} = core;

export const TICK_RATE_HZ = 60;
export const DT = 1 / TICK_RATE_HZ;
export const DEFAULT_MAX_TICKS = 7200; // 120 seconds at 60 Hz
export const COMMIT_SHA = "33e26589518b22b8c681613a2fc79ae7cbf47f73";
export const GAME_ID = "ext_js_voxel_dungeon";

const KEY_MAP = [
  ["W", "KeyW"],
  ["S", "KeyS"],
  ["A", "KeyA"],
  ["D", "KeyD"],
  ["L", "ArrowLeft"],
  ["R", "ArrowRight"],
  ["U", "ArrowUp"],
  ["N", "ArrowDown"],
  ["F", "KeyF"],
  ["X", "Space"],
];

export class HeadlessInput {
  isLocked = true;
  mouseDown = false;
  keys = new Set();
  pressed = new Set();

  setAction(actionStr) {
    const next = new Set();
    if (typeof actionStr === "string") {
      for (const [ch, code] of KEY_MAP) {
        if (actionStr.includes(ch)) next.add(code);
      }
    }
    for (const code of next) {
      if (!this.keys.has(code)) this.pressed.add(code);
    }
    for (const code of this.keys) {
      if (!next.has(code)) this.pressed.delete(code);
    }
    this.keys = next;
  }

  key(code) {
    return this.keys.has(code);
  }

  consumePress(code) {
    if (!this.pressed.has(code)) return false;
    this.pressed.delete(code);
    return true;
  }
}

class NoopAudio {
  dash() {}
  swing() {}
  hit() {}
  enemyDeath() {}
  playerHurt() {}
  pickup() {}
  descend() {}
  levelUp() {}
}

export function createHeadlessWorld(seed) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(75, 16 / 9, 0.1, 100);
  camera.rotation.order = "YXZ";
  const input = new HeadlessInput();
  const audio = new NoopAudio();
  const world = new World({ scene, camera }, input, audio);
  world.newRun(seed);
  return { world, camera, input, scene };
}

export function computeScore(world) {
  const p = world.player;
  return world.floor * 1000 + p.kills * 100 + p.gold;
}

function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function round4(n) {
  return Math.round(n * 10000) / 10000;
}

export function runActions(seed, actions, maxTicks = DEFAULT_MAX_TICKS) {
  const { world, input } = createHeadlessWorld(seed);
  const hash = crypto.createHash("sha256");
  hash.update(`seed=${seed};ticks=${maxTicks};`);

  let damageTaken = 0;
  let prevHp = world.player.hp;
  let maxFloor = world.floor;
  let dashes = 0;
  let ticks = 0;

  const limit = Math.min(actions.length, maxTicks);
  for (let i = 0; i < limit; i++) {
    if (!world.player.alive) break;
    const act = actions[i] ?? "";
    input.setAction(act);
    const wasDashing = world.player.isDashing;
    world.update(DT);
    if (!wasDashing && world.player.isDashing) dashes += 1;
    if (world.player.hp < prevHp) damageTaken += prevHp - world.player.hp;
    prevHp = world.player.hp;
    if (world.floor > maxFloor) maxFloor = world.floor;
    ticks = i + 1;

    if (i % 10 === 0 || !world.player.alive || i === limit - 1) {
      const p = world.player;
      hash.update(
        `${i}|${world.floor}|${round4(p.position.x)}|${round4(p.position.z)}|${round4(p.hp)}|${p.kills}|${p.gold}|${p.stats.level}|${p.stats.xp}|${world.enemies.length}|${world.projectiles.length}|${world.pickups.length}\n`
      );
    }
  }

  const p = world.player;
  const finalScore = computeScore(world);
  const actionsSha = sha256Hex(JSON.stringify(actions.slice(0, ticks)));
  const finalState = {
    seed,
    floor: world.floor,
    max_floor: maxFloor,
    kills: p.kills,
    gold: p.gold,
    hp: round4(p.hp),
    max_hp: p.stats.maxHp,
    attack: p.stats.attack,
    armor: p.stats.armor,
    level: p.stats.level,
    xp: p.stats.xp,
    alive: p.alive,
    game_over: !p.alive,
    budget_exceeded: p.alive && ticks >= maxTicks,
    ticks_elapsed: ticks,
    duration_sec: round4(ticks / TICK_RATE_HZ),
    damage_taken: round4(damageTaken),
    dashes,
    enemies_remaining: world.enemies.length,
    final_score: finalScore,
    actions_sha256: actionsSha,
  };
  hash.update(JSON.stringify(finalState));
  const determinismHash = "sha256:" + hash.digest("hex");

  return {
    ...finalState,
    determinism_hash: determinismHash,
  };
}

// CLI mode: node adapter.mjs --replay <path>
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const idx = process.argv.indexOf("--replay");
  if (idx !== -1 && process.argv[idx + 1]) {
    const replayPath = process.argv[idx + 1];
    const data = JSON.parse(fs.readFileSync(replayPath, "utf8"));
    const maxTicks = data.extra?.max_ticks ?? DEFAULT_MAX_TICKS;
    const res = runActions(Number(data.rng_seed), data.actions, maxTicks);
    console.log(JSON.stringify(res));
  } else {
    console.error("Usage: node adapter.mjs --replay <replay.json>");
    process.exit(1);
  }
}
