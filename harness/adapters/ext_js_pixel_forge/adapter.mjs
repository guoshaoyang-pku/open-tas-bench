import crypto from "node:crypto";
import { Sim } from "./core/engine/sim.mjs";
import { TICK_HZ } from "./core/engine/core/constants.mjs";
import { Button, makeInput } from "./core/engine/core/input.mjs";
import { compileLevel } from "./core/engine/level/compile.mjs";
import { World } from "./core/engine/core/world.mjs";
import { getLevelDoc, LEVELS } from "./levels.mjs";

export const COMMIT_SHA = "c657f9c5";
export const GAME_ID = "ext_js_pixel_forge";
export const TICK_RATE_HZ = TICK_HZ; // 60 Hz integer fixed-point (1/4096 px)

const BUTTON_MAP = {
  L: Button.LEFT,
  R: Button.RIGHT,
  U: Button.UP,
  D: Button.DOWN,
  A: Button.A,
  B: Button.B,
};

const BUTTON_ENTRIES = Object.entries(BUTTON_MAP);

export function codeToMask(code) {
  let mask = 0;
  for (let i = 0; i < code.length; i++) {
    const b = BUTTON_MAP[code[i]];
    if (b !== undefined) mask |= 1 << b;
  }
  return mask;
}

export function decodeAction(code, prevMask = 0) {
  const held = [];
  const pressed = [];
  let curMask = 0;
  for (let i = 0; i < BUTTON_ENTRIES.length; i++) {
    const [ch, btn] = BUTTON_ENTRIES[i];
    if (code.includes(ch)) {
      const bit = 1 << btn;
      curMask |= bit;
      held.push(btn);
      if ((prevMask & bit) === 0) pressed.push(btn);
    }
  }
  return { input: makeInput(held, pressed), mask: curMask };
}

export function createSim(levelId) {
  const doc = getLevelDoc(levelId);
  const area = compileLevel(doc);
  const sim = new Sim(area);
  sim.setTimeLimit(doc.timeLimit);
  return { sim, area, doc };
}

let CACHED_STORE_KEYS = null;

export function cloneSim(src) {
  const sim = Object.create(Sim.prototype);
  sim.area = src.area;
  sim.map = src.map;
  sim.tick = src.tick;
  sim.deaths = src.deaths;
  sim.coins = src.coins;
  sim.score = src.score;
  sim.cleared = src.cleared;
  sim.lives = src.lives;
  sim.pendingPipe = src.pendingPipe;
  sim.timeLeft = src.timeLeft;
  sim.timeLimit = src.timeLimit;
  sim.warnedOnTime = src.warnedOnTime;
  sim.clockTicks = src.clockTicks;
  sim.cameraX = src.cameraX;
  sim.cameraY = src.cameraY;
  sim.hitstop = src.hitstop;
  sim.shakeFrames = src.shakeFrames;
  sim.shakeMagnitude = src.shakeMagnitude;
  sim.stompChain = src.stompChain;
  sim.consumed = src.area.spawns.length > 0 ? new Uint8Array(src.consumed) : src.consumed;
  sim.lastResult = src.lastResult ? { ...src.lastResult } : null;
  sim.events = [];
  sim.player = { ...src.player };

  if (src.area.spawns.length === 0) {
    // No streamable entities in this level — share immutable empty World.
    sim.world = src.world;
    return sim;
  }

  const w = Object.create(World.prototype);
  w.tick = src.world.tick;
  w.freeSlots = new Int32Array(src.world.freeSlots);
  w.freeCount = src.world.freeCount;
  w.doomed = new Int32Array(src.world.doomed);
  w.doomedCount = src.world.doomedCount;

  const rng = Object.create(Object.getPrototypeOf(src.world.rng));
  Object.assign(rng, src.world.rng);
  w.rng = rng;

  const sSrc = src.world.store;
  if (!CACHED_STORE_KEYS) {
    CACHED_STORE_KEYS = Object.keys(sSrc).map((k) => [k, ArrayBuffer.isView(sSrc[k])]);
  }
  const sDst = Object.create(Object.getPrototypeOf(sSrc));
  for (let i = 0; i < CACHED_STORE_KEYS.length; i++) {
    const [key, isView] = CACHED_STORE_KEYS[i];
    const val = sSrc[key];
    sDst[key] = isView ? new val.constructor(val) : val;
  }
  w.store = sDst;
  sim.world = w;
  return sim;
}

export function stateLine(sim, totalTicks = sim.tick) {
  const p = sim.player;
  return [
    totalTicks,
    sim.tick,
    p.x,
    p.y,
    p.vx,
    p.vy,
    p.grounded ? 1 : 0,
    p.airborneFrames,
    p.jumpBufferFrames,
    p.runGraceFrames,
    p.jumpRising ? 1 : 0,
    p.powerTier,
    p.iFrames,
    p.pipeFrames,
    sim.hitstop,
    sim.deaths,
    sim.coins,
    sim.score,
    sim.lives,
    sim.cleared ? 1 : 0,
    sim.world.countActive(),
  ].join(",");
}

export function snapshot(sim, totalTicks = sim.tick) {
  const p = sim.player;
  return {
    total_ticks: totalTicks,
    sim_tick: sim.tick,
    x: p.x,
    y: p.y,
    x_px: +(p.x / 4096).toFixed(4),
    y_px: +(p.y / 4096).toFixed(4),
    vx: p.vx,
    vy: p.vy,
    grounded: p.grounded,
    powerTier: p.powerTier,
    iFrames: p.iFrames,
    pipeFrames: p.pipeFrames,
    hitstop: sim.hitstop,
    deaths: sim.deaths,
    coins: sim.coins,
    score: sim.score,
    lives: sim.lives,
    cleared: sim.cleared,
    active_entities: sim.world.countActive(),
  };
}

export function sha256Actions(actions) {
  const h = crypto.createHash("sha256");
  h.update(JSON.stringify(actions));
  return "sha256:" + h.digest("hex");
}

export function runLevel(levelId, actions, opts = {}) {
  const stopOnClear = opts.stopOnClear !== false;
  const stopOnDeath = opts.stopOnDeath === true;
  const { sim } = createSim(levelId);
  const hasher = crypto.createHash("sha256");
  const t0 = performance.now();
  let prevMask = 0;
  let clearedTick = -1;
  let totalTicks = 0;

  for (let i = 0; i < actions.length; i++) {
    const { input, mask } = decodeAction(actions[i], prevMask);
    prevMask = mask;
    sim.step(input);
    totalTicks = i + 1;
    hasher.update(stateLine(sim, totalTicks) + "\n");

    if (stopOnDeath && sim.deaths > 0) {
      break;
    }
    if (sim.cleared) {
      clearedTick = totalTicks;
      if (stopOnClear) break;
    }
  }

  const elapsedSec = +((performance.now() - t0) / 1000).toFixed(6);
  return {
    level_id: levelId,
    cleared: sim.cleared,
    deaths: sim.deaths,
    ticks: totalTicks,
    cleared_tick: clearedTick,
    score: sim.score,
    coins: sim.coins,
    lives: sim.lives,
    rng_calls: 0,
    elapsed_sec: elapsedSec,
    final_state: snapshot(sim, totalTicks),
    determinism_hash: "sha256:" + hasher.digest("hex"),
    actions_sha256: sha256Actions(actions.slice(0, totalTicks)),
  };
}

export { LEVELS };
