import { createHash } from "node:crypto";
import { register } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const GAME_ID = "ext_js_polished_arcade_shooter";
export const UPSTREAM_REPO = "https://github.com/phaethix/polished-arcade-shooter";
export const COMMIT_SHA = "b324b70292bc50c01892927b9c473ca4d2a301b5";
export const UPSTREAM_LICENSE = "MIT";
export const LOCAL_CHECKOUT =
  "/tmp/open-tas-ext-batch26/phaethix__polished-arcade-shooter/polished-arcade-shooter-main";
export const TICK_RATE_HZ = 60;
export const DT = 1 / 60;
export const CANVAS_WIDTH = 400;
export const CANVAS_HEIGHT = 700;
export const MAX_TICKS = 24000;

export const BIT_LEFT  = 1;
export const BIT_RIGHT = 2;
export const BIT_UP    = 4;
export const BIT_DOWN  = 8;
export const BIT_SHOOT = 16;
export const BIT_SKILL = 32;

// In-memory localStorage mock so upstream progress.ts has zero cross-run leakage.
let memStorage = new Map();
function resetMemStorage() {
  memStorage = new Map();
}
if (!globalThis.localStorage) {
  globalThis.localStorage = {
    getItem(k) { return memStorage.has(k) ? memStorage.get(k) : null; },
    setItem(k, v) { memStorage.set(String(k), String(v)); },
    removeItem(k) { memStorage.delete(k); },
    clear() { memStorage.clear(); },
  };
}

// Deterministic Math.random override used only for visual particles/stars/nebulae.
function makeMulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const origRandom = Math.random;
let activeVisualRng = makeMulberry32(1);
export function setVisualRngSeed(seed) {
  activeVisualRng = makeMulberry32(seed);
  Math.random = () => activeVisualRng();
}
export function restoreMathRandom() {
  Math.random = origRandom;
}

// Register Node v22 TypeScript stripping hook once.
let registered = false;
let engineMod = null;
let rngMod = null;
let hazardsMod = null;
let modesMod = null;

export async function loadUpstream(checkoutDir = LOCAL_CHECKOUT) {
  if (engineMod) return { engine: engineMod, rng: rngMod, hazards: hazardsMod, modes: modesMod };
  if (!registered) {
    register("./loader.mjs", pathToFileURL(path.join(path.dirname(new URL(import.meta.url).pathname), "loader.mjs")));
    registered = true;
  }
  const base = path.join(checkoutDir, "src/game");
  engineMod = await import(pathToFileURL(path.join(base, "engine.ts")).href);
  rngMod = await import(pathToFileURL(path.join(base, "core/rng.ts")).href);
  hazardsMod = await import(pathToFileURL(path.join(base, "hazards.ts")).href);
  modesMod = await import(pathToFileURL(path.join(base, "modes.ts")).href);
  return { engine: engineMod, rng: rngMod, hazards: hazardsMod, modes: modesMod };
}

export function maskToInput(mask, input) {
  input.left = !!(mask & BIT_LEFT);
  input.right = !!(mask & BIT_RIGHT);
  input.up = !!(mask & BIT_UP);
  input.down = !!(mask & BIT_DOWN);
  input.shoot = !!(mask & BIT_SHOOT);
  input.padLeft = false;
  input.padRight = false;
  input.padUp = false;
  input.padDown = false;
  input.padShoot = false;
  input.bomb = false; // Never exploit unlimited bombs.
  input.skill = !!(mask & BIT_SKILL);
  input.pause = false;
  input.touchX = null;
  input.touchY = null;
  input.touchActive = false;
  input.prevTouchX = null;
  input.prevTouchY = null;
  input.touchDx = 0;
  input.touchDy = 0;
  return input;
}

export async function createEnv({
  seed = 42,
  mode = "story",
  difficulty = "normal",
  aircraft = "falcon",
  weapon = "standard",
  autoFire = false,
  checkoutDir = LOCAL_CHECKOUT,
} = {}) {
  const { engine, rng, hazards, modes } = await loadUpstream(checkoutDir);
  resetMemStorage();
  setVisualRngSeed(seed ^ 0x9e3779b9);

  const g = engine.createGameData();
  g.selectedAircraft = aircraft;
  g.selectedWeapon = weapon;
  g.gameMode = mode;
  g.difficulty = difficulty;
  g.autoFire = autoFire;
  engine.resetGame(g);

  // Override gameplay RNG with exact seed (same pattern as upstream beginCoopRun).
  g.rng = rng.createRng(seed >>> 0);
  // Re-init chapter hazards so turret/teleporter seeds come purely from g.rng(seed).
  modes.syncChapterForMode(g);
  hazards.initChapterHazards(g);

  const input = engine.createInputState();
  const initialHp = g.player.hp;
  let lastHp = initialHp;
  let hitsTaken = 0;
  let deaths = 0;
  let maxBulletsOnScreen = 0;
  let maxWave = g.wave;
  let bossKills = 0;

  return {
    g,
    input,
    engine,
    rng,
    seed,
    mode,
    difficulty,
    initialHp,
    step(mask) {
      if (g.state !== "playing") return g.state;
      const prevWave = g.wave;
      
      const hadBoss = g.enemies.some((e) => e.type === "boss");
      const prevHp = g.player.hp;

      maskToInput(mask, input);
      engine.update(g, input, DT);

      if (g.player.hp < prevHp) hitsTaken += prevHp - g.player.hp;
      if (g.state === "gameover" && !g.modeVictory) deaths = 1;
      if (g.wave > maxWave) maxWave = g.wave;
      if (hadBoss && !g.enemies.some((e) => e.type === "boss") && g.enemiesKilled > 0) {
        bossKills++;
      }
      const enemyBullets = g.bullets.reduce((n, b) => n + (b.isPlayer ? 0 : 1), 0);
      if (enemyBullets > maxBulletsOnScreen) maxBulletsOnScreen = enemyBullets;
      lastHp = g.player.hp;
      return g.state;
    },
    getMetrics() {
      const stagesCleared = g.modeVictory ? g.wave : Math.max(0, g.wave - 1);
      return {
        score: g.score,
        wave: g.wave,
        max_wave: maxWave,
        stages_cleared: stagesCleared,
        state: g.state,
        victory: !!g.modeVictory,
        deaths,
        hits_taken: hitsTaken,
        hp_end: g.player.hp,
        max_hp_end: g.player.maxHp,
        ticks: g.frameCount,
        enemies_killed: g.enemiesKilled,
        shots_fired: g.shotsFired,
        shots_hit: g.shotsHit,
        damage_dealt: Math.round(g.damageDealt * 100) / 100,
        max_combo: g.maxCombo,
        graze: g.player.grazeCount,
        max_bullets_on_screen: maxBulletsOnScreen,
        boss_kills: bossKills,
        player_x_end: Math.round(g.player.x * 100) / 100,
        player_y_end: Math.round(g.player.y * 100) / 100,
      };
    },
    snapshotHash() {
      const q = (v) => Math.round((Number.isFinite(v) ? v : 0) * 10000);
      const payload = [
        g.frameCount,
        g.state,
        g.modeVictory ? 1 : 0,
        g.score,
        g.wave,
        g.player.hp,
        g.player.maxHp,
        q(g.player.x),
        q(g.player.y),
        q(g.player.tilt),
        g.enemiesKilled,
        g.shotsFired,
        g.shotsHit,
        q(g.damageDealt),
        g.maxCombo,
        g.player.grazeCount,
        g.player.powerLevel,
        g.player.shootInterval,
        g.player.weaponId,
        g.enemies.length,
        g.bullets.length,
        g.powerUps.length,
        g.hazards.length,
        hitsTaken,
        deaths,
      ].join("|");
      return "sha256:" + createHash("sha256").update(payload).digest("hex");
    },
  };
}

export function hashActions(actions) {
  return "sha256:" + createHash("sha256").update(JSON.stringify(actions)).digest("hex");
}

export async function replayActions(actions, opts = {}) {
  const env = await createEnv(opts);
  for (let i = 0; i < actions.length; i++) {
    if (env.g.state !== "playing") break;
    env.step(actions[i]);
  }
  return {
    metrics: env.getMetrics(),
    determinism_hash: env.snapshotHash(),
    actions_sha256: hashActions(actions),
  };
}
