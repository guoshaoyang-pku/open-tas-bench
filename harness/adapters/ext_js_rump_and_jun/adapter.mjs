// Headless deterministic 60 Hz adapter for mpmamaci/rump-and-jun
// Commit: d16250c6489511bda475c81ae230c880dd2462fb (MIT)
// Zero modifications to upstream source files.

import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import path from "node:path";

export const UPSTREAM_DIR =
  process.env.RUMP_AND_JUN_DIR ||
  "/tmp/open-tas-ext-batch27/src/mpmamaci__rump-and-jun";
export const COMMIT_SHA = "d16250c6489511bda475c81ae230c880dd2462fb";
export const TICK_RATE_HZ = 60;
export const GAME_ID = "ext_js_rump_and_jun";

// Minimal in-memory localStorage polyfill for headless Node ESM
if (typeof globalThis.localStorage === "undefined") {
  const _store = new Map();
  globalThis.localStorage = {
    getItem(k) {
      return _store.has(k) ? _store.get(k) : null;
    },
    setItem(k, v) {
      _store.set(k, String(v));
    },
    removeItem(k) {
      _store.delete(k);
    },
    clear() {
      _store.clear();
    },
  };
}

const u = (rel) => pathToFileURL(path.join(UPSTREAM_DIR, rel)).href;

const { Game } = await import(u("src/game.js"));
const { VIEW_WIDTH, VIEW_HEIGHT, STEP, TILE, GENERATE_AHEAD } = await import(
  u("src/config.js")
);
const { pressKey, releaseKey } = await import(u("src/input.js"));
const { createWorld, ensureGenerated } = await import(u("src/world/world.js"));

// Cloneable Mulberry32 PRNG — bit-for-bit identical to upstream src/core/random.js
export function createCloneableRng(seed) {
  let state = seed >>> 0;
  const fn = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  fn.getState = () => state;
  fn.setState = (s) => {
    state = s >>> 0;
  };
  return fn;
}

class MemoryStore {
  async load() {
    return [];
  }
  async submit() {
    return { entries: [], rank: -1 };
  }
}

// Discrete 60 Hz action palette
export const ACTIONS = ["IDLE", "R", "J", "RJ", "L", "LJ"];
export const ACTION_MASK = {
  IDLE: { left: false, right: false, jump: false },
  R: { left: false, right: true, jump: false },
  J: { left: false, right: false, jump: true },
  RJ: { left: false, right: true, jump: true },
  L: { left: true, right: false, jump: false },
  LJ: { left: true, right: false, jump: true },
};

function applyInput(game, act, prevJump) {
  const m = ACTION_MASK[act] || ACTION_MASK.IDLE;
  if (m.left) pressKey("ArrowLeft");
  else releaseKey("ArrowLeft");
  if (m.right) pressKey("ArrowRight");
  else releaseKey("ArrowRight");
  if (m.jump) {
    pressKey("Space");
    if (!prevJump) game.jump();
  } else {
    releaseKey("Space");
  }
  return m.jump;
}

function clearInputs() {
  for (const k of [
    "ArrowLeft",
    "ArrowRight",
    "Space",
    "KeyA",
    "KeyD",
    "KeyW",
    "ArrowUp",
  ]) {
    releaseKey(k);
  }
}

function withSeededMathRandom(rngFn, body) {
  const orig = Math.random;
  Math.random = rngFn;
  try {
    return body();
  } finally {
    Math.random = orig;
  }
}

// Clean verifier environment using unmodified upstream Game.restart() & update(STEP).
export function createVerifierEnv(seed) {
  const worldSeed = seed >>> 0;
  const mathRng = createCloneableRng((worldSeed ^ 0x9e3779b9) >>> 0);
  let firstCall = true;
  const patchedMathRandom = () => {
    if (firstCall) {
      firstCall = false;
      return worldSeed / 4294967296;
    }
    return mathRng();
  };

  let game;
  clearInputs();
  withSeededMathRandom(patchedMathRandom, () => {
    game = new Game(VIEW_WIDTH, VIEW_HEIGHT, new MemoryStore());
    firstCall = true;
    mathRng.setState((worldSeed ^ 0x9e3779b9) >>> 0);
    game.restart();
    game.tempoIndex = 0; // NORMAL tempo (1.0x speed, 1.0x score)
  });

  if ((game.seed >>> 0) !== worldSeed) {
    throw new Error(`Seed mismatch: expected ${worldSeed}, got ${game.seed}`);
  }

  let prevJump = false;
  let tick = 0;
  let deaths = 0;
  let foxTriggered = false;
  let done = false;

  const env = {
    game,
    seed: worldSeed,
    mathRng,
    get tick() {
      return tick;
    },
    get deaths() {
      return deaths;
    },
    get done() {
      return done;
    },
    get foxTriggered() {
      return foxTriggered;
    },
    get prevJump() {
      return prevJump;
    },
    _setState(t, d, dn, fx, pj) {
      tick = t;
      deaths = d;
      done = dn;
      foxTriggered = fx;
      prevJump = pj;
    },
    step(act) {
      if (done) return;
      withSeededMathRandom(mathRng, () => {
        prevJump = applyInput(game, act, prevJump);
        game.update(STEP);
      });
      tick++;
      if (game.state === "fox") {
        // Record fox challenge honestly as a death (no RNG Tic-Tac-Toe rescue)
        foxTriggered = true;
        deaths = 1;
        done = true;
      } else if (game.state === "dead") {
        deaths = 1;
        done = true;
      }
    },
    getMetrics() {
      const p = game.world.player;
      return {
        score: game.score,
        meters: game.meters,
        distance_px: Number(game.distance.toFixed(4)),
        coins: game.coins,
        stomp_points: game.stompPoints,
        best_combo: game.bestCombo,
        tier: game.tier,
        zone: game.zone,
        deaths,
        fox_triggered: foxTriggered,
        ticks: tick,
        player_x: Number(p.x.toFixed(4)),
        player_y: Number(p.y.toFixed(4)),
        cam_x: Number(game.camX.toFixed(4)),
        state: game.state,
      };
    },
  };
  return env;
}

// Fast snapshot/restore search environment with cloneable Mulberry32 matching upstream bit-for-bit
export function createSearchEnv(seed) {
  const worldSeed = seed >>> 0;
  const cloneableWorldRng = createCloneableRng(worldSeed);
  const env = createVerifierEnv(worldSeed);

  // Rebuild world cleanly with cloneableWorldRng & reset mathRng so initial rolls match verifier exactly
  env.mathRng.setState((worldSeed ^ 0x9e3779b9) >>> 0);
  withSeededMathRandom(env.mathRng, () => {
    const w = createWorld(worldSeed);
    w.rng = cloneableWorldRng;
    env.game.world = w;
    ensureGenerated(
      env.game.world,
      Math.ceil(VIEW_WIDTH / TILE) + GENERATE_AHEAD
    );
  });

  function cloneArrayOfObjs(arr) {
    const out = new Array(arr.length);
    for (let i = 0; i < arr.length; i++) out[i] = { ...arr[i] };
    return out;
  }

  function snapshot() {
    const g = env.game;
    const w = g.world;
    const cols = new Array(w.columns.length);
    for (let i = 0; i < w.columns.length; i++) cols[i] = w.columns[i].slice();
    return {
      tick: env.tick,
      deaths: env.deaths,
      done: env.done,
      foxTriggered: env.foxTriggered,
      prevJump: env.prevJump,
      mathRngState: env.mathRng.getState(),
      worldRngState: cloneableWorldRng.getState(),
      game: {
        state: g.state,
        time: g.time,
        camX: g.camX,
        scrollSpeed: g.scrollSpeed,
        distance: g.distance,
        coins: g.coins,
        stompPoints: g.stompPoints,
        combo: g.combo,
        bestCombo: g.bestCombo,
        lastZone: g.lastZone,
        wallHintShown: g.wallHintShown,
        deadTimer: g.deadTimer,
        effects: {
          doublejump: g.effects.doublejump,
          shield: g.effects.shield,
          slowmo: g.effects.slowmo,
          rocket: g.effects.rocket ? { ...g.effects.rocket } : null,
        },
      },
      world: {
        columns: cols,
        colOffset: w.colOffset,
        nextCol: w.nextCol,
        lastChunk: w.lastChunk,
        lastPowerupCol: w.lastPowerupCol,
        lastRocketCol: w.lastRocketCol,
        landingAt: w.landingAt,
        landingStart: w.landingStart,
        springs: new Map(w.springs),
        crumbling: new Map(w.crumbling),
        player: { ...w.player, riding: null },
        ridingIndex: w.player.riding ? w.platforms.indexOf(w.player.riding) : -1,
        enemies: cloneArrayOfObjs(w.enemies),
        platforms: cloneArrayOfObjs(w.platforms),
        coins: cloneArrayOfObjs(w.coins),
        powerups: cloneArrayOfObjs(w.powerups),
        particles: cloneArrayOfObjs(w.particles),
      },
    };
  }

  function restore(s) {
    const g = env.game;
    const w = g.world;
    env._setState(s.tick, s.deaths, s.done, s.foxTriggered, s.prevJump);
    env.mathRng.setState(s.mathRngState);
    cloneableWorldRng.setState(s.worldRngState);

    g.state = s.game.state;
    g.time = s.game.time;
    g.camX = s.game.camX;
    g.scrollSpeed = s.game.scrollSpeed;
    g.distance = s.game.distance;
    g.coins = s.game.coins;
    g.stompPoints = s.game.stompPoints;
    g.combo = s.game.combo;
    g.bestCombo = s.game.bestCombo;
    g.lastZone = s.game.lastZone;
    g.wallHintShown = s.game.wallHintShown;
    g.deadTimer = s.game.deadTimer;
    g.effects = {
      doublejump: s.game.effects.doublejump,
      shield: s.game.effects.shield,
      slowmo: s.game.effects.slowmo,
      rocket: s.game.effects.rocket ? { ...s.game.effects.rocket } : null,
    };
    g.popups = [];

    const cols = new Array(s.world.columns.length);
    for (let i = 0; i < s.world.columns.length; i++) cols[i] = s.world.columns[i].slice();
    w.columns = cols;
    w.colOffset = s.world.colOffset;
    w.nextCol = s.world.nextCol;
    w.lastChunk = s.world.lastChunk;
    w.lastPowerupCol = s.world.lastPowerupCol;
    w.lastRocketCol = s.world.lastRocketCol;
    w.landingAt = s.world.landingAt;
    w.landingStart = s.world.landingStart;
    w.springs = new Map(s.world.springs);
    w.crumbling = new Map(s.world.crumbling);
    w.enemies = cloneArrayOfObjs(s.world.enemies);
    w.platforms = cloneArrayOfObjs(s.world.platforms);
    w.coins = cloneArrayOfObjs(s.world.coins);
    w.powerups = cloneArrayOfObjs(s.world.powerups);
    w.particles = cloneArrayOfObjs(s.world.particles);
    w.player = { ...s.world.player };
    w.player.riding = s.world.ridingIndex >= 0 ? w.platforms[s.world.ridingIndex] : null;
    w.rng = cloneableWorldRng;
  }

  return { env, snapshot, restore };
}

export function replayAndHash(seed, actions, maxTicks = null) {
  const env = createVerifierEnv(seed);
  const hash = createHash("sha256");
  const limit = maxTicks === null ? actions.length : Math.min(actions.length, maxTicks);
  hash.update(`rump-and-jun|${COMMIT_SHA}|seed=${seed}|hz=${TICK_RATE_HZ}\n`);

  for (let i = 0; i < limit; i++) {
    const act = actions[i];
    env.step(act);
    const p = env.game.world.player;
    hash.update(
      `${i}:${act}|${p.x.toFixed(3)},${p.y.toFixed(3)},${p.vx.toFixed(3)},${p.vy.toFixed(3)}|${env.game.camX.toFixed(3)}|${env.game.score}|${env.game.coins}|${env.deaths}\n`
    );
    if (env.done) break;
  }

  return {
    determinism_hash: `sha256:${hash.digest("hex")}`,
    metrics: env.getMetrics(),
  };
}
