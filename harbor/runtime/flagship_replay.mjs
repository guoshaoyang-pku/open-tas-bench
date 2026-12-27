#!/usr/bin/env node
/**
 * Shared headless deterministic replay driver for TASBench Harbor v1.0
 * Flagship Showcase tasks (`tasbench-flag-*`, adapter_type == "js_flagship").
 *
 * Reads a single JSON request on stdin:
 *   {
 *     "game_id": "...",
 *     "level_id": "...",
 *     "rng_seed": 42,
 *     "actions": [...],
 *     "repo_root": "/abs/path/to/repo",
 *     "vendor_root": "/abs/path/to/harbor/runtime/vendor/flagship",
 *     "engine_params": {...}
 *   }
 *
 * Emits a single-line JSON response on stdout:
 *   {
 *     "ok": true,
 *     "final_score": <number>,
 *     "frames_or_moves": <int>,
 *     "determinism_hash": "sha256:...",
 *     "solved": <bool>,
 *     "info": {...}
 *   }
 *
 * ZERO temp-dir writes, ZERO network access, ZERO browser/GUI dependencies.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_VENDOR_ROOT = path.join(__dirname, 'vendor', 'flagship');

function readStdin() {
  return new Promise((resolve, reject) => {
    const chunks = [];
    process.stdin.on('data', (c) => chunks.push(c));
    process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    process.stdin.on('error', reject);
  });
}

function sha256Hex(data) {
  const raw = typeof data === 'string' ? data : JSON.stringify(data);
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function mulberry32(seed) {
  let a = (Number(seed) >>> 0);
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// 1. ext-tiny-platformer (in-repo MIT jakesgordon/javascript-tiny-platformer)
// ---------------------------------------------------------------------------
async function replayTinyPlatformer(req) {
  const actions = req.actions;
  if (!Array.isArray(actions) || actions.length === 0) {
    throw new Error('ext-tiny-platformer requires a non-empty array of integer bitmasks (0..7)');
  }
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (!Number.isInteger(a) || a < 0 || a > 7) {
      throw new Error(`Illegal ext-tiny-platformer action at index ${i}: ${JSON.stringify(a)}`);
    }
  }
  const modUrl = pathToFileURL(
    path.join(req.repo_root, 'harness', 'adapters', 'ext_web', 'tiny_platformer_adapter.mjs')
  ).href;
  const { runTape } = await import(modUrl);
  const res = runTape(actions);
  return {
    final_score: res.score,
    frames_or_moves: res.frames,
    determinism_hash: res.finalStateHash,
    solved: res.score > 0,
    info: {
      collected: res.collected,
      killed: res.killed,
      max_right_x: Number(res.maxRightX.toFixed(3)),
    },
  };
}

// ---------------------------------------------------------------------------
// 2. ext_asteroids (vendored MIT dmcinnes/HTML5-Asteroids)
// ---------------------------------------------------------------------------
const ASTEROIDS_ACT_RE = /^(none|(left|right|up|space)(\+(left|right|up|space))*)$/;

function isPlainObject(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  const proto = Object.getPrototypeOf(obj);
  return proto === Object.prototype || proto === null;
}

function jqueryExtend(...args) {
  let deep = false;
  let i = 0;
  if (typeof args[0] === 'boolean') {
    deep = args[0];
    i = 1;
  }
  let target = args[i] || {};
  i += 1;
  if (typeof target !== 'object' && typeof target !== 'function') target = {};
  for (; i < args.length; i++) {
    const src = args[i];
    if (src == null) continue;
    for (const key in src) {
      const copy = src[key];
      if (target === copy) continue;
      if (deep && copy && (isPlainObject(copy) || Array.isArray(copy))) {
        const current = target[key];
        const clone = Array.isArray(copy)
          ? (Array.isArray(current) ? current : [])
          : (isPlainObject(current) ? current : {});
        target[key] = jqueryExtend(true, clone, copy);
      } else if (copy !== undefined) {
        target[key] = copy;
      }
    }
  }
  return target;
}

function replayAsteroids(req) {
  const actions = req.actions;
  if (!Array.isArray(actions) || actions.length === 0) {
    throw new Error('ext_asteroids requires a non-empty array of action strings');
  }
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== 'string' || !ASTEROIDS_ACT_RE.test(actions[i])) {
      throw new Error(`Illegal ext_asteroids action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }

  const vendorDir = path.join(req.vendor_root, 'html5-asteroids');
  const fontCode = fs.readFileSync(path.join(vendorDir, 'vector_battle_regular.typeface.js'), 'utf8');
  const gameCode = fs.readFileSync(path.join(vendorDir, 'game.js'), 'utf8');
  const seed = Number(req.rng_seed ?? 42);
  const maxTicks = Number(req.engine_params?.max_ticks ?? 3600);
  const CANVAS_WIDTH = 780;
  const CANVAS_HEIGHT = 540;
  const DT_MS = 1000 / 60;

  let virtualNow = 1000000;
  let rafCallback = null;
  const readyCallbacks = [];
  const noop = () => {};
  const ctx2d = {
    lineWidth: 1,
    strokeStyle: '#000000',
    fillStyle: '#000000',
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    clearRect: noop,
    strokeRect: noop,
    fillRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    stroke: noop,
    fill: noop,
    isPointInPath: () => false,
  };
  const canvasEl = {
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT,
    getContext: (type) => (type === '2d' ? ctx2d : null),
  };

  const patchedMath = Object.create(Math);
  patchedMath.random = mulberry32(seed);

  const patchedDate = function Date(...args) {
    if (args.length === 0) return new globalThis.Date(virtualNow);
    return new globalThis.Date(...args);
  };
  patchedDate.now = () => virtualNow;
  patchedDate.parse = globalThis.Date.parse;
  patchedDate.UTC = globalThis.Date.UTC;
  patchedDate.prototype = globalThis.Date.prototype;

  class AudioStub {
    constructor(src) {
      this.src = src;
      this.muted = true;
      this.duration = 1;
      this.currentTime = 0;
    }
    play() {}
    load() {}
  }

  let sandbox;
  function makeJQuery(arg) {
    if (typeof arg === 'function') {
      readyCallbacks.push(arg);
      return;
    }
    if (arg === '#canvas') {
      const arr = [canvasEl];
      arr.width = () => CANVAS_WIDTH;
      arr.height = () => CANVAS_HEIGHT;
      return arr;
    }
    if (arg === sandbox || arg === sandbox.window || (arg && arg.window === arg)) {
      const wrapper = {
        keydown() { return wrapper; },
        keyup() { return wrapper; },
      };
      return wrapper;
    }
    return { width: () => 0, height: () => 0 };
  }
  makeJQuery.isFunction = (v) => typeof v === 'function';
  makeJQuery.extend = jqueryExtend;
  makeJQuery.browser = { mozilla: true };

  sandbox = {
    ipad: false,
    gameStart: false,
    requestAnimationFrame(cb) {
      rafCallback = cb;
      return 1;
    },
    setTimeout(cb) {
      rafCallback = cb;
      return 1;
    },
    clearTimeout: noop,
    setInterval: () => 1,
    clearInterval: noop,
    document: { getElementById: (id) => (id === 'canvas' ? canvasEl : null) },
    navigator: { userAgent: 'Mozilla/5.0 headless-node' },
    $: makeJQuery,
    jQuery: makeJQuery,
    Audio: AudioStub,
    Math: patchedMath,
    Date: patchedDate,
    console: { log: noop, warn: noop, error: noop },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;

  const context = vm.createContext(sandbox);
  vm.runInContext(fontCode, context, { filename: 'vector_battle_regular.typeface.js' });
  vm.runInContext(gameCode, context, { filename: 'game.js' });
  for (const fn of readyCallbacks) fn();

  let ticks = 0;
  const limit = Math.min(maxTicks, actions.length);
  while (ticks < limit) {
    const str = actions[ticks];
    const keys = { left: false, right: false, up: false, space: false };
    if (str !== 'none') {
      for (const part of str.split('+')) keys[part] = true;
    }
    const ks = sandbox.KEY_STATUS;
    ks.left = keys.left;
    ks.right = keys.right;
    ks.up = keys.up;
    ks.space = keys.space;
    ks.keyDown = ks.left || ks.right || ks.up || ks.space;

    if (typeof rafCallback !== 'function') {
      throw new Error('No requestAnimationFrame callback queued');
    }
    virtualNow += DT_MS;
    const cb = rafCallback;
    rafCallback = null;
    cb();
    ticks++;
    if (sandbox.Game.FSM.state === 'end_game') break;
  }

  const G = sandbox.Game;
  const ship = G.ship;
  let asteroids = 0;
  let alienBullets = 0;
  let shipBullets = 0;
  for (const s of G.sprites) {
    if (!s.visible) continue;
    if (s.name === 'asteroid') asteroids++;
    else if (s.name === 'alienbullet') alienBullets++;
    else if (s.name === 'bullet') shipBullets++;
  }
  const fmt = (n) => Number(n.toFixed(6));
  const snapshot = {
    ticks,
    fsm_state: G.FSM.state,
    score: Math.round(G.score),
    lives: G.lives,
    total_asteroids_cfg: G.totalAsteroids,
    ship: {
      visible: ship.visible,
      x: fmt(ship.x),
      y: fmt(ship.y),
      rot: fmt(ship.rot),
      vx: fmt(ship.vel.x),
      vy: fmt(ship.vel.y),
    },
    big_alien_visible: Boolean(G.bigAlien && G.bigAlien.visible),
    visible_asteroids: asteroids,
    visible_ship_bullets: shipBullets,
    visible_alien_bullets: alienBullets,
    sprite_count: G.sprites.length,
  };

  const payload = JSON.stringify({ ...snapshot, action_count: ticks });
  const detHash = 'sha256:' + sha256Hex(payload);
  return {
    final_score: snapshot.score,
    frames_or_moves: snapshot.ticks,
    determinism_hash: detHash,
    solved: snapshot.fsm_state !== 'end_game',
    info: { lives: snapshot.lives, fsm_state: snapshot.fsm_state },
  };
}

// ---------------------------------------------------------------------------
// 3. ext_mini_rts & ext_mini_rts_rush (vendored MIT multiplayeragent/mini-rts)
// ---------------------------------------------------------------------------
async function replayMiniRts(req) {
  const actions = req.actions;
  if (!Array.isArray(actions)) {
    throw new Error('ext_mini_rts actions must be an array of [tick, command] tuples');
  }
  const byTick = new Map();
  for (let i = 0; i < actions.length; i++) {
    const entry = actions[i];
    if (
      !Array.isArray(entry) ||
      entry.length !== 2 ||
      !Number.isInteger(entry[0]) ||
      entry[0] < 0 ||
      !entry[1] ||
      typeof entry[1] !== 'object' ||
      Array.isArray(entry[1]) ||
      typeof entry[1].k !== 'string' ||
      entry[1].k.includes('__CORRUPTED')
    ) {
      throw new Error(`Illegal ext_mini_rts action tuple at index ${i}`);
    }
    const [tk, cmd] = entry;
    if (!byTick.has(tk)) byTick.set(tk, []);
    byTick.get(tk).push(cmd);
  }

  const reqCjs = createRequire(import.meta.url);
  const adapterPath = path.join(req.repo_root, 'harness', 'adapters', 'ext_mini_rts', 'adapter.js');
  const { createEnv, DEFAULT_MAX_TICKS } = reqCjs(adapterPath);
  const seed = Number(req.rng_seed ?? 42);
  const maxTicks = Number(req.engine_params?.max_ticks ?? DEFAULT_MAX_TICKS);
  const vendorDir = path.join(req.vendor_root, 'mini-rts');

  const env = await createEnv({ seed, maxTicks, repoPath: vendorDir });
  let state = env.getSnapshot();
  while (!env.isDone()) {
    const cmds = byTick.get(state.tick) || null;
    state = env.step(cmds);
  }
  return {
    final_score: state.score,
    frames_or_moves: state.tick,
    determinism_hash: env.getDeterminismHash(),
    solved: Boolean(state.solved),
    info: {
      end_reason: state.end_reason,
      kills: state.kills,
      enemy_hall_damage: state.enemy_hall_damage,
      enemy_bases_left: state.enemy_bases_left,
    },
  };
}

// ---------------------------------------------------------------------------
// 4. ext_only_one & ext_only_one_hard (vendored MIT js13kGames/only-one)
// ---------------------------------------------------------------------------
const ONLY_ONE_ACT_RE =
  /^(N|SPACE|((W|A|S|D|SPACE|ATK)(,(W|A|S|D|SPACE|ATK))*)(@-?\d+,-?\d+)?)$/;

function replayOnlyOne(req, isHard) {
  const actions = req.actions;
  if (!Array.isArray(actions) || actions.length === 0) {
    throw new Error(`${req.game_id} requires a non-empty array of action strings`);
  }
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== 'string' || !ONLY_ONE_ACT_RE.test(actions[i])) {
      throw new Error(`Illegal ${req.game_id} action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }

  const vendorDir = path.join(req.vendor_root, 'only-one');
  process.env.ONLY_ONE_DIR = vendorDir;
  const reqCjs = createRequire(import.meta.url);
  const adapterPath = path.join(req.repo_root, 'harness', 'adapters', 'ext_only_one', 'adapter.js');
  const { createOnlyOneEnv, PINNED_SHA, TOTAL_LEVELS, TOTAL_ENEMIES_FULL_RUN } = reqCjs(adapterPath);

  const seed = Number(req.rng_seed ?? 42);
  const maxTicks = Number(req.engine_params?.max_ticks ?? 10800);
  const env = createOnlyOneEnv({ seed });

  const executed = [];
  let prevDamage = 0;
  let firstHitTick = null;
  let deathTick = null;
  const limit = Math.min(maxTicks, actions.length);

  for (let i = 0; i < limit; i++) {
    const action = actions[i];
    executed.push(action);
    const alive = env.step(action);
    const m = env.getMetrics();
    if (firstHitTick === null && m.damage_taken > prevDamage) {
      firstHitTick = m.ticks;
    }
    prevDamage = m.damage_taken;
    if (!alive) {
      if (m.hp <= 0) deathTick = m.ticks;
      break;
    }
  }

  const metrics = env.getMetrics();
  let detHash;
  let solved;
  if (isHard) {
    const strictSolved =
      metrics.levels_cleared >= TOTAL_LEVELS &&
      metrics.kills >= TOTAL_ENEMIES_FULL_RUN &&
      metrics.damage_taken === 0 &&
      metrics.hp > 0;
    solved = strictSolved;
    detHash =
      'sha256:' +
      sha256Hex({
        game_id: 'ext_only_one_hard',
        commit_sha: PINNED_SHA,
        level_id: req.level_id,
        seed,
        actions: executed,
        metrics: {
          level: metrics.level,
          levels_cleared: metrics.levels_cleared,
          hp: metrics.hp,
          max_hp: metrics.max_hp,
          kills: metrics.kills,
          damage_taken: metrics.damage_taken,
          ticks: metrics.ticks,
          rng_calls: metrics.rng_calls,
          first_hit_tick: firstHitTick,
          death_tick: deathTick,
          solved: strictSolved,
        },
      });
  } else {
    solved = Boolean(metrics.solved);
    detHash = 'sha256:' + env.computeHash(executed);
  }

  return {
    final_score: metrics.kills,
    frames_or_moves: metrics.ticks,
    determinism_hash: detHash,
    solved,
    info: {
      levels_cleared: metrics.levels_cleared,
      hp: metrics.hp,
      damage_taken: metrics.damage_taken,
    },
  };
}

// ---------------------------------------------------------------------------
// 5. ext_out_of_office & ext_out_of_office_hard (vendored Apache-2.0)
// ---------------------------------------------------------------------------
const OOO_ACT_RE =
  /^(N|P:\d+|((W|A|S|D|F|B)(,(W|A|S|D|F|B))*)(@-?\d+,-?\d+)?)$/;

function replayOutOfOffice(req, isHard) {
  const actions = req.actions;
  if (!Array.isArray(actions) || actions.length === 0) {
    throw new Error(`${req.game_id} requires a non-empty array of action strings`);
  }
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== 'string' || !OOO_ACT_RE.test(actions[i])) {
      throw new Error(`Illegal ${req.game_id} action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }

  const vendorDir = path.join(req.vendor_root, 'out-of-office');
  process.env.OUT_OF_OFFICE_DIR = vendorDir;
  const reqCjs = createRequire(import.meta.url);
  const adapterPath = path.join(
    req.repo_root,
    'harness',
    'adapters',
    'ext_out_of_office',
    'adapter.js'
  );
  const { createOutOfOfficeEnv, PINNED_SHA } = reqCjs(adapterPath);

  const seed = Number(req.rng_seed ?? 42);
  const dif = Number(req.engine_params?.dif ?? (isHard ? 2 : 1));
  const maxTicks = Number(req.engine_params?.max_ticks ?? 80000);
  const env = createOutOfOfficeEnv({ seed, dif });

  const executed = [];
  let photocopierSeen = false;
  let photocopierDefeated = false;
  let solved = false;
  const limit = Math.min(maxTicks, actions.length);

  for (let i = 0; i < limit; i++) {
    const action = actions[i];
    executed.push(action);
    const alive = env.step(action);
    const stAfter = env.getState();
    if (isHard) {
      if (stAfter.wave >= 40 && stAfter.en.some((e) => e.k === 12)) {
        photocopierSeen = true;
      }
      if (
        photocopierSeen &&
        alive &&
        stAfter.st !== 'over' &&
        !stAfter.en.some((e) => e.k === 12)
      ) {
        photocopierDefeated = true;
        solved = true;
        break;
      }
    }
    if (!alive) break;
  }

  const metrics = env.getMetrics();
  let detHash;
  if (isHard) {
    detHash =
      'sha256:' +
      sha256Hex({
        game_id: 'ext_out_of_office_hard',
        commit_sha: PINNED_SHA,
        level_id: req.level_id,
        seed,
        dif,
        actions: executed,
        metrics,
      });
  } else {
    detHash = 'sha256:' + env.computeHash(executed);
  }

  return {
    final_score: metrics.kills,
    frames_or_moves: metrics.t,
    determinism_hash: detHash,
    solved: isHard ? solved : false,
    info: {
      wave: metrics.wave,
      lvl: metrics.lvl,
      bosses: metrics.bosses,
      photocopier_defeated: photocopierDefeated,
    },
  };
}

// ---------------------------------------------------------------------------
// 6. ext_rainbowball_2 (vendored Apache-2.0 js13kGames/rainbowball-2)
// ---------------------------------------------------------------------------
const RAINBOW_ACT_RE = /^(N|[LRUDAB]+)$/;

function replayRainbowball2(req) {
  const actions = req.actions;
  if (!Array.isArray(actions) || actions.length === 0) {
    throw new Error('ext_rainbowball_2 requires a non-empty array of action strings');
  }
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== 'string' || !RAINBOW_ACT_RE.test(actions[i])) {
      throw new Error(`Illegal ext_rainbowball_2 action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }

  const reqCjs = createRequire(import.meta.url);
  const adapterPath = path.join(
    req.repo_root,
    'harness',
    'adapters',
    'ext_rainbowball_2',
    'adapter.js'
  );
  const { createRainbowballEnv } = reqCjs(adapterPath);
  const seed = Number(req.rng_seed ?? 42);
  const vendorDir = path.join(req.vendor_root, 'rainbowball-2');

  const env = createRainbowballEnv({ seed, upstreamDir: vendorDir });
  const executed = [];
  for (let i = 0; i < actions.length; i++) {
    if (env.isDone()) break;
    env.step(actions[i]);
    executed.push(actions[i]);
  }
  const st = env.getState();
  return {
    final_score: st.sc[0],
    frames_or_moves: executed.length,
    determinism_hash: env.hashState(executed),
    solved: st.held === 1 || st.held === true,
    info: {
      opponent_score: st.sc[1],
      goals_scored: st.gls,
      final_state_tag: st.st,
    },
  };
}

// ---------------------------------------------------------------------------
// 7. ext_retro_3d (vendored MIT Sourdface/example-retro-3d via vm.SourceTextModule)
// ---------------------------------------------------------------------------
const RETRO3D_ACT_RE = /^(N|[LRUDAB]+)$/;

async function replayRetro3D(req) {
  const actions = req.actions;
  if (!Array.isArray(actions) || actions.length === 0) {
    throw new Error('ext_retro_3d requires a non-empty array of action strings');
  }
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== 'string' || !RETRO3D_ACT_RE.test(actions[i])) {
      throw new Error(`Illegal ext_retro_3d action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  if (typeof vm.SourceTextModule !== 'function') {
    throw new Error('ext_retro_3d requires Node.js --experimental-vm-modules');
  }

  const seed = Number(req.rng_seed ?? 42);
  const TICK_RATE_HZ = 60;
  const MAX_TICKS = 900;
  const TARGET_COINS = 10;
  const GOAL_ZONE = { xMin: 24, xMax: 28, zMin: 8, zMax: 16, yTop: 14 };
  const upstreamSrc = path.join(req.vendor_root, 'retro-3d-example', 'src');

  const rng = mulberry32(seed);
  let virtualTimeMs = 1700000000000;
  const listeners = new Map();
  const makeCanvasStub = () => {
    const ctx = {
      fillStyle: '#000000',
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      imageSmoothingEnabled: false,
      imageSmoothingQuality: 'low',
      fillRect() {},
      clearRect() {},
      drawImage() {},
      beginPath() {},
      arc() {},
      fill() {},
      stroke() {},
      strokeRect() {},
      save() {},
      restore() {},
      translate() {},
      scale() {},
      moveTo() {},
      lineTo() {},
      closePath() {},
      fillText() {},
      measureText() { return { width: 0 }; },
    };
    return {
      width: 128,
      height: 72,
      getContext() { return ctx; },
      addEventListener() {},
      removeEventListener() {},
      getBoundingClientRect() { return { left: 0, top: 0, width: 128, height: 72 }; },
    };
  };
  const canvasStub = makeCanvasStub();
  const windowStub = {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const arr = listeners.get(type);
      if (!arr) return;
      const idx = arr.indexOf(fn);
      if (idx >= 0) arr.splice(idx, 1);
    },
    requestAnimationFrame() { return 0; },
    cancelAnimationFrame() {},
    innerWidth: 640,
    innerHeight: 360,
    devicePixelRatio: 1,
    onload: null,
  };
  const documentStub = {
    createElement(tag) {
      if (tag === 'canvas') return makeCanvasStub();
      return { style: {}, addEventListener() {}, removeEventListener() {}, appendChild() {}, setAttribute() {} };
    },
    getElementById(id) {
      if (id === 'canvas') return canvasStub;
      return { style: {}, addEventListener() {}, removeEventListener() {}, appendChild() {}, innerHTML: '', textContent: '' };
    },
    addEventListener() {},
    removeEventListener() {},
    body: { appendChild() {} },
  };

  const sandbox = {
    window: windowStub,
    document: documentStub,
    navigator: { getGamepads: () => [] },
    console: { log() {}, warn() {}, error() {} },
    performance: { now: () => virtualTimeMs - 1700000000000 },
    setTimeout: () => 0,
    clearTimeout: () => {},
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
    Float32Array,
    Int32Array,
    Uint8Array,
    Math: Object.create(Math, {
      random: { value: rng, writable: false, configurable: false },
    }),
    Date: Object.assign(
      function FakeDate(...args) {
        if (args.length === 0) return new Date(virtualTimeMs);
        return new Date(...args);
      },
      { now: () => virtualTimeMs }
    ),
  };

  const context = vm.createContext(sandbox);
  const moduleCache = new Map();
  async function loadModule(filePath) {
    const absPath = path.resolve(filePath);
    if (moduleCache.has(absPath)) return moduleCache.get(absPath);
    const code = fs.readFileSync(absPath, 'utf8');
    const mod = new vm.SourceTextModule(code, {
      identifier: absPath,
      context,
      initializeImportMeta(meta) { meta.url = `file://${absPath}`; },
    });
    moduleCache.set(absPath, mod);
    await mod.link(async (specifier, referencingModule) => {
      const refDir = path.dirname(referencingModule.identifier);
      return loadModule(path.resolve(refDir, specifier));
    });
    return mod;
  }

  const draw2dMod = await loadModule(path.join(upstreamSrc, 'draw2d.js'));
  const draw3dMod = await loadModule(path.join(upstreamSrc, 'draw3d.js'));
  const inputMod = await loadModule(path.join(upstreamSrc, 'input.js'));
  const wallMod = await loadModule(path.join(upstreamSrc, 'wall.js'));
  const playerMod = await loadModule(path.join(upstreamSrc, 'player.js'));
  const coinMod = await loadModule(path.join(upstreamSrc, 'coin.js'));
  const levelMod = await loadModule(path.join(upstreamSrc, 'level.js'));
  for (const m of [draw2dMod, draw3dMod, inputMod, wallMod, playerMod, coinMod, levelMod]) {
    await m.evaluate();
  }

  const Draw2D = draw2dMod.namespace;
  const Draw3D = draw3dMod.namespace;
  const Input = inputMod.namespace;
  const Wall = wallMod.namespace;
  const Player = playerMod.namespace;
  const Coin = coinMod.namespace;
  const Level = levelMod.namespace;

  Draw2D.setup();
  Draw3D.setup();
  Input.setup();
  Wall.setup();
  Player.setup();
  Coin.setup();
  Level.setup();

  const spawnX = 2.0 + Math.floor(rng() * 16) * 0.25;
  const spawnZ = 0.0 + Math.floor(rng() * 12) * 0.25;
  Player.player.x = spawnX;
  Player.player.y = 14;
  Player.player.z = spawnZ;
  Player.player.vy = 0;

  const extraCoinSpecs = [
    { xMin: 8.5, xMax: 11.0, yBase: 4.0, zMin: 0.25, zMax: 2.0 },
    { xMin: 14.5, xMax: 17.0, yBase: 7.0, zMin: 0.25, zMax: 2.0 },
    { xMin: 10.5, xMax: 13.0, yBase: 11.0, zMin: 2.0, zMax: 6.5 },
    { xMin: 24.5, xMax: 27.0, yBase: 11.5, zMin: 8.5, zMax: 14.5 },
    { xMin: 19.0, xMax: 22.5, yBase: 9.0, zMin: 4.0, zMax: 10.0 },
  ];
  for (const spec of extraCoinSpecs) {
    const idx = Coin.next();
    if (idx >= 0) {
      const cx = spec.xMin + (Math.floor(rng() * 100) / 100) * (spec.xMax - spec.xMin);
      const cy = spec.yBase + Math.floor(rng() * 5) * 0.25;
      const cz = spec.zMin + (Math.floor(rng() * 100) / 100) * (spec.zMax - spec.zMin);
      Coin.set(idx, Math.round(cx * 4) / 4, Math.round(cy * 4) / 4, Math.round(cz * 4) / 4);
    }
  }

  let tick = 0;
  let reachedGoal = false;
  let fellOutOfBounds = false;
  const traceLines = [];

  function recordTrace() {
    const p = Player.player;
    traceLines.push(
      [
        tick,
        p.x.toFixed(4),
        p.y.toFixed(4),
        p.z.toFixed(4),
        p.vy.toFixed(4),
        Coin.collectCount,
        reachedGoal ? 1 : 0,
      ].join(',')
    );
  }

  function isPlayerOnGoal() {
    const p = Player.player;
    const cx = p.x + p.w * 0.5;
    const cz = p.z + p.d * 0.5;
    const bottom = p.y + p.h;
    return (
      cx >= GOAL_ZONE.xMin &&
      cx <= GOAL_ZONE.xMax &&
      cz >= GOAL_ZONE.zMin &&
      cz <= GOAL_ZONE.zMax &&
      Math.abs(bottom - GOAL_ZONE.yTop) <= 0.15 &&
      Math.abs(p.vy) <= 0.05
    );
  }

  function checkOOB() {
    const p = Player.player;
    return p.x < -0.5 || p.x > 32.5 || p.y < -0.5 || p.y > 18.5 || p.z < -1.5 || p.z > 17.5;
  }

  recordTrace();
  const limit = Math.min(MAX_TICKS, actions.length);
  for (let i = 0; i < limit; i++) {
    const tok = actions[i].toUpperCase();
    Input.state.left.pressed = tok.includes('L');
    Input.state.right.pressed = tok.includes('R');
    Input.state.up.pressed = tok.includes('U');
    Input.state.down.pressed = tok.includes('D');
    Input.state.a.pressed = tok.includes('A');
    Input.state.b.pressed = tok.includes('B');

    virtualTimeMs += 1000 / TICK_RATE_HZ;
    tick += 1;
    Input.preUpdate();
    Wall.update();
    Player.update();
    Coin.update();
    Input.update();
    Draw3D.update();
    Draw2D.update();

    if (!reachedGoal && isPlayerOnGoal()) reachedGoal = true;
    if (checkOOB()) fellOutOfBounds = true;
    recordTrace();

    const solvedNow = reachedGoal && Coin.collectCount >= TARGET_COINS && !fellOutOfBounds && tick <= MAX_TICKS;
    if (solvedNow || fellOutOfBounds) break;
  }

  const solved = reachedGoal && Coin.collectCount >= TARGET_COINS && !fellOutOfBounds && tick <= MAX_TICKS;
  const finalScore = Coin.collectCount * 100 + (reachedGoal ? 500 : 0);
  const detHash = 'sha256:' + sha256Hex(traceLines.join('\n'));
  return {
    final_score: finalScore,
    frames_or_moves: tick,
    determinism_hash: detHash,
    solved,
    info: {
      coins_collected: Coin.collectCount,
      reached_goal: reachedGoal,
      fell_out_of_bounds: fellOutOfBounds,
    },
  };
}

// ---------------------------------------------------------------------------
// 8. ext_roygbiv (vendored MIT js13kGames/roygbiv)
// ---------------------------------------------------------------------------
const ROYGBIV_ACT_RE = /^(N|[UDLR123]+)$/;

function replayRoygbiv(req) {
  const actions = req.actions;
  if (!Array.isArray(actions) || actions.length === 0) {
    throw new Error('ext_roygbiv requires a non-empty array of action strings');
  }
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== 'string' || !ROYGBIV_ACT_RE.test(actions[i])) {
      throw new Error(`Illegal ext_roygbiv action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }

  const PINNED_SHA = '21f7817c41045a93187375176d0a4f9f3050055b';
  const TICK_RATE_HZ = 60;
  const DT_MS = 1000 / TICK_RATE_HZ;
  const VIEWPORT_W = 1280;
  const VIEWPORT_H = 720;
  const MAX_TICKS = 9000;
  const seed = Number(req.rng_seed ?? 42);

  const htmlPath = path.join(req.vendor_root, 'roygbiv', 'src', 'index-80.html');
  const html = fs.readFileSync(htmlPath, 'utf8');
  const match = html.match(/<script>([\s\S]*)<\/script>/);
  if (!match) throw new Error('Could not extract <script> from roygbiv/src/index-80.html');
  const upstreamScript = match[1];

  function CanvasContext2D() {
    this._f = '12px monospace';
    this.fillStyle = '#fff';
    this.strokeStyle = '#fff';
    this.globalAlpha = 1;
    this.globalCompositeOperation = 'source-over';
    this.shadowBlur = 0;
    this.textAlign = 'left';
    this.lineWidth = 1;
    this.lineCap = 'butt';
    this.lineJoin = 'miter';
    this.imageSmoothingEnabled = true;
  }
  Object.defineProperty(CanvasContext2D.prototype, 'font', {
    get() { return this._f; },
    set(v) { this._f = String(v).replace(/^bold /, '700 '); },
  });
  for (const m of [
    'save', 'restore', 'translate', 'scale', 'rotate', 'beginPath', 'arc',
    'arcTo', 'moveTo', 'lineTo', 'closePath', 'fill', 'stroke', 'fillRect',
    'clearRect', 'drawImage', 'clip', 'ellipse', 'rect', 'quadraticCurveTo',
    'bezierCurveTo', 'setTransform', 'strokeRect', 'setLineDash', 'fillText',
    'strokeText',
  ]) {
    CanvasContext2D.prototype[m] = function () {};
  }
  CanvasContext2D.prototype.createRadialGradient =
    CanvasContext2D.prototype.createLinearGradient = function () {
      return { addColorStop() {} };
    };
  CanvasContext2D.prototype.measureText = function (t) {
    const px = parseFloat((this._f.match(/([\d.]+)px/) || [0, 12])[1]);
    return { width: String(t).length * px * 0.62 };
  };

  function makeElement() {
    const listeners = {};
    return {
      width: 300,
      height: 150,
      style: {},
      getContext() { return new CanvasContext2D(); },
      addEventListener(type, fn) {
        if (!listeners[type]) listeners[type] = [];
        listeners[type].push(fn);
      },
      getBoundingClientRect() { return { width: VIEWPORT_W, height: VIEWPORT_H, left: 0, top: 0 }; },
    };
  }

  const windowListeners = {};
  const rafQueue = [];
  let nextRafId = 1;
  let virtualTimeMs = 0;
  const noop = () => {};

  const sandbox = {
    document: {
      createElement: () => makeElement(),
      getElementById: () => makeElement(),
      addEventListener() {},
      body: makeElement(),
    },
    innerWidth: VIEWPORT_W,
    innerHeight: VIEWPORT_H,
    devicePixelRatio: 1,
    addEventListener(type, fn) {
      if (!windowListeners[type]) windowListeners[type] = [];
      windowListeners[type].push(fn);
    },
    removeEventListener() {},
    requestAnimationFrame(fn) {
      const id = nextRafId++;
      rafQueue.push({ id, fn });
      return id;
    },
    cancelAnimationFrame(id) {
      const idx = rafQueue.findIndex((item) => item.id === id);
      if (idx >= 0) rafQueue.splice(idx, 1);
    },
    setInterval: () => 0,
    clearInterval: noop,
    setTimeout: () => 0,
    clearTimeout: noop,
    AudioContext: function () { throw new Error('no audio'); },
    webkitAudioContext: function () { throw new Error('no audio'); },
    console: { log: noop, warn: noop, error: noop },
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;

  const context = vm.createContext(sandbox);
  let lcgState = (seed >>> 0) || 1;
  const seededRng = () => {
    lcgState = (Math.imul(lcgState, 1664525) + 1013904223) >>> 0;
    return lcgState / 4294967296;
  };
  vm.runInContext('(function(rng){ Math.random = rng; })', context)(seededRng);

  const exportTail = `
;globalThis.__ROYGBIV__ = {
  getState: function() {
    return {
      mode: mode,
      T: T,
      kills: kills,
      lvl: lvl,
      lit: lit,
      P: { x: P.x, y: P.y },
      slot: slot.slice(),
      boss: boss ? { hp: boss.hp, phase: boss.phase } : null,
      wdHit: wdHit,
      achievements: Object.keys(wdG),
    };
  },
  startGame: function() { start(); },
};`;
  vm.runInContext(upstreamScript + exportTail, context, { filename: 'roygbiv/src/index-80.html' });

  const api = sandbox.__ROYGBIV__;
  function emitKey(type, key) {
    const list = windowListeners[type] || [];
    const ev = { key, preventDefault() {} };
    for (const fn of list) fn(ev);
  }
  const MOVE_KEYS = ['w', 's', 'a', 'd'];
  const heldKeys = new Set();

  function applyAction(token) {
    const t = String(token || 'N').trim().toUpperCase();
    const wanted = new Set();
    if (t === '1' || t === '2' || t === '3') {
      wanted.add(t);
    } else {
      if (t.includes('U')) wanted.add('w');
      if (t.includes('D')) wanted.add('s');
      if (t.includes('L')) wanted.add('a');
      if (t.includes('R')) wanted.add('d');
      if (t.includes('1')) wanted.add('1');
      if (t.includes('2')) wanted.add('2');
      if (t.includes('3')) wanted.add('3');
    }
    for (const k of MOVE_KEYS) {
      if (heldKeys.has(k) && !wanted.has(k)) {
        heldKeys.delete(k);
        emitKey('keyup', k);
      } else if (!heldKeys.has(k) && wanted.has(k)) {
        heldKeys.add(k);
        emitKey('keydown', k);
      }
    }
    for (const cardKey of ['1', '2', '3']) {
      if (wanted.has(cardKey)) {
        emitKey('keydown', cardKey);
        emitKey('keyup', cardKey);
      }
    }
  }

  api.startGame();
  let tick = 0;
  let prevLit = api.getState().lit;
  let prevMode = api.getState().mode;
  const hitTicks = [];
  let firstDeathTick = null;
  let bossSpawnTick = null;
  let bossMaxPhase = 0;
  let bossMinHp = null;

  const executed = [];
  const limit = Math.min(MAX_TICKS, actions.length);
  for (let i = 0; i < limit; i++) {
    const stCheck = api.getState();
    if (stCheck.mode === 'dead' || stCheck.mode === 'win') break;
    const tok = actions[i];
    executed.push(tok);
    applyAction(tok);
    virtualTimeMs += DT_MS;
    const batch = rafQueue.splice(0, rafQueue.length);
    for (const item of batch) item.fn(virtualTimeMs);
    tick++;

    const st = api.getState();
    if (st.lit < prevLit) {
      hitTicks.push(tick);
    } else if (st.mode === 'dead' && prevMode !== 'dead') {
      hitTicks.push(tick);
      firstDeathTick = tick;
    }
    if (st.boss) {
      if (bossSpawnTick === null) bossSpawnTick = tick;
      if (st.boss.phase > bossMaxPhase) bossMaxPhase = st.boss.phase;
      if (bossMinHp === null || st.boss.hp < bossMinHp) bossMinHp = st.boss.hp;
    }
    if (st.mode === 'win') bossMinHp = 0;
    prevLit = st.lit;
    prevMode = st.mode;
  }

  const finalState = api.getState();
  const solved =
    finalState.mode === 'win' &&
    finalState.kills >= 100 &&
    hitTicks.length === 0 &&
    finalState.wdHit === 0 &&
    finalState.lit >= 7 &&
    tick <= MAX_TICKS;

  const detHash =
    'sha256:' +
    sha256Hex({
      pin: PINNED_SHA,
      seed,
      tick_rate_hz: TICK_RATE_HZ,
      actions: executed,
      ticks: tick,
      mode: finalState.mode,
      T: Number(finalState.T.toFixed(6)),
      kills: finalState.kills,
      lvl: finalState.lvl,
      lit: finalState.lit,
      px: Number(finalState.P.x.toFixed(3)),
      py: Number(finalState.P.y.toFixed(3)),
      slot: finalState.slot,
      hit_ticks: hitTicks,
      first_death_tick: firstDeathTick,
      boss_spawn_tick: bossSpawnTick,
      boss_max_phase: bossMaxPhase,
      boss_min_hp: bossMinHp === null ? null : Number(bossMinHp.toFixed(3)),
      achievements: finalState.achievements,
    });

  return {
    final_score: finalState.kills,
    frames_or_moves: tick,
    determinism_hash: detHash,
    solved,
    info: { mode: finalState.mode, lvl: finalState.lvl, lit: finalState.lit, hits_taken: hitTicks.length },
  };
}

// ---------------------------------------------------------------------------
// 9. ext_vampire_survivors (vendored MIT ricardo-foundry/canvas-vampire-survivors)
// ---------------------------------------------------------------------------
const VS_ACT_RE = /^(N|[LRUD012]+)$/;

async function replayVampireSurvivors(req) {
  const actions = req.actions;
  if (!Array.isArray(actions) || actions.length === 0) {
    throw new Error('ext_vampire_survivors requires a non-empty array of action strings');
  }
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== 'string' || !VS_ACT_RE.test(actions[i])) {
      throw new Error(`Illegal ext_vampire_survivors action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }

  const vendorDir = path.join(req.vendor_root, 'canvas-vampire-survivors');
  const u = (rel) => pathToFileURL(path.join(vendorDir, rel)).href;
  const { CONFIG, Difficulty, GameState } = await import(u('src/config.js'));
  const { ENEMIES, PASSIVES, WAVES, WEAPONS } = await import(u('src/data.js'));
  const { Enemy, ExpOrb, Player, findEnemyDef, registerWeaponClass } = await import(u('src/entities.js'));
  const { Weapon } = await import(u('src/weapons.js'));
  const { SpatialHash } = await import(u('src/spatial-hash.js'));
  const { getBossesFor, getStageModifiers, getWavesFor, pickWeighted } = await import(u('src/stages.js'));
  registerWeaponClass(Weapon);

  const seed = Number(req.rng_seed ?? 42);
  const stageId = req.engine_params?.stage_id ?? 'crypt';
  const difficulty = req.engine_params?.difficulty ?? 'nightmare';
  const maxTicks = Number(req.engine_params?.max_ticks ?? 15600);
  const DT = 1 / 60;

  let lcgState = (seed >>> 0) || 1;
  const rng = {
    nextFloat() {
      lcgState = (Math.imul(lcgState, 1664525) + 1013904223) >>> 0;
      return lcgState / 0x100000000;
    },
    getState() { return lcgState >>> 0; },
  };
  const round = (v, d = 3) => {
    const m = 10 ** d;
    return Math.round(v * m) / m;
  };

  function rollUpgradeChoices(player) {
    const pool = [];
    const hasRoom = player.weapons.length < CONFIG.MAX_WEAPONS;
    for (const w of Object.values(WEAPONS)) {
      if (w.id === 'retro_blaster') continue;
      const existing = player.weapons.find((pw) => pw.id === w.id);
      if (existing) {
        if (existing.level < CONFIG.WEAPON_MAX_LEVEL) pool.push({ type: 'weapon', data: w });
      } else if (hasRoom) {
        pool.push({ type: 'weapon', data: w });
      }
    }
    const passiveIds = Object.keys(player.passives);
    for (const p of Object.values(PASSIVES)) {
      const existing = player.passives[p.id];
      if (existing) {
        if (existing.count < CONFIG.PASSIVE_MAX_STACK) pool.push({ type: 'passive', data: p });
      } else if (passiveIds.length < CONFIG.MAX_PASSIVES) {
        pool.push({ type: 'passive', data: p });
      }
    }
    const picked = [];
    while (picked.length < 3 && pool.length > 0) {
      const idx = Math.floor(rng.nextFloat() * pool.length);
      picked.push(pool.splice(idx, 1)[0]);
    }
    return picked;
  }

  const diffObj = Difficulty[String(difficulty).toUpperCase()] || Difficulty.NORMAL;
  const stageMods = getStageModifiers(stageId);
  const stageWaves = getWavesFor(stageId);
  const stageBosses = getBossesFor(stageId);

  const player = new Player(
    (CONFIG.ARENA_WIDTH ?? CONFIG.CANVAS_WIDTH) / 2,
    (CONFIG.ARENA_HEIGHT ?? CONFIG.CANVAS_HEIGHT) / 2
  );
  player.weapons.push(new Weapon(WEAPONS.WHIP));

  let moveVec = { x: 0, y: 0 };
  let frame = 0;
  let deathTick = null;
  let pendingLevelUps = 0;
  let pendingChoices = null;
  let spawnAccumulator = 0;
  let coldTickAccum = 0;
  let currentWave = stageWaves[0] || WAVES[0];
  const bossesSpawned = new Set();
  const bossesDefeated = {};
  const bossesSpawnedList = [];

  const game = {
    state: GameState.PLAYING,
    gameTime: 0,
    kills: 0,
    enemies: [],
    projectiles: [],
    enemyProjectiles: [],
    expOrbs: [],
    particles: [],
    floatingTexts: [],
    mines: [],
    player,
    spatial: new SpatialHash(CONFIG.SPATIAL_CELL_SIZE),
    stageId,
    stageMods,
    stageWaves,
    stageBosses,
    enemyDmgMult: diffObj.dmgMult,
    save: { settings: { difficulty, reducedMotion: true, criticalFlash: false, screenShake: false } },
    run: { tookAnyDamage: false, longestUnhit: 0, orbsCollected: 0, passivesPicked: 0, bossesDefeated, maxedWeaponCount: 0 },
    input: { getMoveVector: () => moveVec },
    audio: new Proxy({}, { get: () => () => {} }),
    effects: new Proxy({}, { get: () => () => {} }),
    haptics: new Proxy({}, { get: () => () => {} }),
    createFloatingText() {},
    createParticles() {},
    shake() {},
    onPlayerHurt() {},
    dropExp(x, y, val) { game.expOrbs.push(new ExpOrb(x, y, val)); },
    onLevelUp() { pendingLevelUps += 1; },
  };

  function withSeededRandom(fn) {
    const orig = Math.random;
    Math.random = () => rng.nextFloat();
    try { return fn(); } finally { Math.random = orig; }
  }

  function applyUpgrade(choice) {
    if (!choice) return;
    if (choice.type === 'weapon') {
      const existing = player.weapons.find((w) => w.id === choice.data.id);
      if (existing) {
        const prevLvl = existing.level;
        existing.levelUp();
        if (existing.level >= CONFIG.WEAPON_MAX_LEVEL && prevLvl < CONFIG.WEAPON_MAX_LEVEL) {
          game.run.maxedWeaponCount += 1;
        }
      } else {
        player.weapons.push(new Weapon(choice.data));
      }
    } else {
      player.passives[choice.data.id] ??= { def: choice.data, count: 0 };
      if (player.passives[choice.data.id].count < CONFIG.PASSIVE_MAX_STACK) {
        player.passives[choice.data.id].count += 1;
        player.recalculateStats();
        game.run.passivesPicked += 1;
      }
    }
  }

  function onEnemyKilled(e, hpMult, dmgMult) {
    game.kills += 1;
    game.dropExp(e.x, e.y, e.expValue);
    if (e.boss) bossesDefeated[e.id] = true;
    if (e.splitter && e.type?.splitInto) {
      const childDef = findEnemyDef(e.type.splitInto);
      if (childDef) {
        const n = e.type.splitCount || 2;
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2;
          game.enemies.push(new Enemy(e.x + Math.cos(a) * 14, e.y + Math.sin(a) * 14, childDef, hpMult, dmgMult));
        }
      }
    }
  }

  const limit = Math.min(maxTicks, actions.length);
  for (let idx = 0; idx < limit; idx++) {
    if (player.dead || frame >= maxTicks) break;
    const raw = actions[idx].trim().toUpperCase();
    let mx = 0;
    let my = 0;
    if (raw.includes('L')) mx -= 1;
    if (raw.includes('R')) mx += 1;
    if (raw.includes('U')) my -= 1;
    if (raw.includes('D')) my += 1;
    if (mx !== 0 && my !== 0) {
      const inv = 1 / Math.SQRT2;
      mx *= inv;
      my *= inv;
    }
    let choiceIdx = 0;
    if (raw.includes('1')) choiceIdx = 1;
    else if (raw.includes('2')) choiceIdx = 2;
    moveVec = { x: mx, y: my };

    withSeededRandom(() => {
      if (pendingLevelUps > 0) {
        if (!pendingChoices) pendingChoices = rollUpgradeChoices(player);
        const ci = Math.min(choiceIdx, Math.max(0, pendingChoices.length - 1));
        if (pendingChoices[ci]) applyUpgrade(pendingChoices[ci]);
        pendingChoices = null;
        pendingLevelUps -= 1;
      }

      frame += 1;
      game.gameTime = frame * DT;
      const timeDiff = 1 + Math.floor(game.gameTime / 60) * 0.3;
      const stageHpMult = stageMods?.enemyHpMult ?? 1;
      const hpMult = diffObj.hpMult * timeDiff * stageHpMult;
      const dmgMult = diffObj.dmgMult * timeDiff;
      const spawnMult = diffObj.spawnMult;
      game.enemyDmgMult = dmgMult;

      let matchWave = stageWaves[stageWaves.length - 1] || WAVES[WAVES.length - 1];
      for (const w of stageWaves) {
        if (game.gameTime >= w.from && game.gameTime < w.to) {
          matchWave = w;
          break;
        }
      }
      currentWave = matchWave;

      player.update(DT, game);
      if (player.dead) {
        if (deathTick === null) deathTick = frame;
        game.state = GameState.GAMEOVER;
        return;
      }

      if (stageMods?.coldTickInterval && !player.dead) {
        coldTickAccum += DT;
        while (coldTickAccum >= stageMods.coldTickInterval) {
          coldTickAccum -= stageMods.coldTickInterval;
          player.hp = Math.max(1, player.hp - (stageMods.coldTickDamage || 1));
        }
      }

      game.spatial.insertAll(game.enemies);

      for (let i = game.enemies.length - 1; i >= 0; i--) {
        const e = game.enemies[i];
        e.update(DT, game);
        const d = Math.hypot(e.x - player.x, e.y - player.y);
        if (d < e.size + player.size && !player.invincible) {
          player.takeDamage(e.damage, game);
        }
        if (e.hp <= 0) {
          onEnemyKilled(e, hpMult, dmgMult);
          game.enemies.splice(i, 1);
          continue;
        }
        if (d > CONFIG.DESPAWN_RADIUS && !e.boss) game.enemies.splice(i, 1);
      }

      for (let i = game.projectiles.length - 1; i >= 0; i--) {
        const p = game.projectiles[i];
        p.update(DT, game);
        if (p.shouldRemove) {
          game.projectiles.splice(i, 1);
          continue;
        }
        const range = p.size + 32;
        for (const enemy of game.spatial.queryRect(p.x, p.y, range)) {
          if (p.hitEnemies.has(enemy)) continue;
          const d = Math.hypot(p.x - enemy.x, p.y - enemy.y);
          if (d < enemy.size + p.size) {
            let dmg = p.damage;
            const chance = player.getCritChance();
            if (chance > 0 && rng.nextFloat() < chance) dmg *= 2;
            enemy.takeDamage(dmg);
            p.hitEnemies.add(enemy);
            if (!p.piercing) {
              p._onEnd?.(game);
              p.shouldRemove = true;
              break;
            }
          }
        }
      }

      for (let i = game.enemyProjectiles.length - 1; i >= 0; i--) {
        const ep = game.enemyProjectiles[i];
        ep.update(DT, game);
        if (ep.shouldRemove) game.enemyProjectiles.splice(i, 1);
      }
      for (let i = game.mines.length - 1; i >= 0; i--) {
        const m = game.mines[i];
        m.update(DT, game);
        if (m.shouldRemove) game.mines.splice(i, 1);
      }
      for (let i = game.expOrbs.length - 1; i >= 0; i--) {
        const o = game.expOrbs[i];
        const lvlBefore = player.level;
        o.update(DT, game);
        if (player.level > lvlBefore) pendingLevelUps += player.level - lvlBefore;
        if (o.shouldRemove) game.expOrbs.splice(i, 1);
      }

      const waveMult = currentWave.spawnMult || 1;
      const maxEnemies = Math.min(CONFIG.MAX_ENEMIES, 20 + Math.floor(game.gameTime / 10));
      const interval = Math.max(0.2, 1.2 - game.gameTime / 200) / (spawnMult * waveMult);
      spawnAccumulator += DT;
      while (spawnAccumulator >= interval && game.enemies.length < maxEnemies) {
        spawnAccumulator -= interval;
        const frnd = () => rng.nextFloat();
        const pick = pickWeighted(currentWave.pool, stageId, frnd) || currentWave.pool[Math.floor(frnd() * currentWave.pool.length)];
        const type = findEnemyDef(pick) || ENEMIES.BAT;
        const angle = frnd() * Math.PI * 2;
        const dist = CONFIG.SPAWN_RADIUS + frnd() * 120;
        game.enemies.push(new Enemy(player.x + Math.cos(angle) * dist, player.y + Math.sin(angle) * dist, type, hpMult, dmgMult));
      }

      for (const boss of stageBosses) {
        if (game.gameTime >= boss.spawnAt && !bossesSpawned.has(boss.id)) {
          bossesSpawned.add(boss.id);
          const angle = rng.nextFloat() * Math.PI * 2;
          const d = CONFIG.SPAWN_RADIUS * 0.8;
          game.enemies.push(new Enemy(player.x + Math.cos(angle) * d, player.y + Math.sin(angle) * d, boss, hpMult, dmgMult));
          bossesSpawnedList.push({ id: boss.id, tick: frame, time: round(game.gameTime, 2) });
        }
      }

      if (player.dead && deathTick === null) {
        deathTick = frame;
        game.state = GameState.GAMEOVER;
      }
    });
  }

  const snap = {
    frame,
    time: round(game.gameTime, 4),
    rngState: rng.getState(),
    player: {
      x: round(player.x, 3),
      y: round(player.y, 3),
      hp: round(player.hp, 3),
      maxHp: round(player.maxHp, 3),
      level: player.level,
      exp: round(player.exp, 3),
      dead: Boolean(player.dead),
    },
    kills: game.kills,
    enemiesCount: game.enemies.length,
    enemyProjCount: game.enemyProjectiles.length,
    orbsCount: game.expOrbs.length,
    weapons: player.weapons.map((w) => [w.id, w.level]),
    passives: Object.entries(player.passives)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => [k, v.count]),
    bossesSpawned: bossesSpawnedList.map((b) => [b.id, b.tick]),
    bossesDefeated: Object.keys(bossesDefeated).sort(),
    deathTick,
    enemiesSample: game.enemies
      .slice(0, 12)
      .map((e) => [e.id, round(e.x, 2), round(e.y, 2), round(e.hp, 2)]),
  };

  const score = Math.round(game.kills * 10 + game.gameTime * 5 + player.level * 25);
  return {
    final_score: score,
    frames_or_moves: frame,
    determinism_hash: 'sha256:' + sha256Hex(snap),
    solved: !player.dead && frame >= maxTicks,
    info: { kills: game.kills, level: player.level, dead: Boolean(player.dead) },
  };
}

// ---------------------------------------------------------------------------
// 10. javascript-racer (vendored MIT jakesgordon/javascript-racer)
// ---------------------------------------------------------------------------
const RACER_ACT_RE = /^(N|[UDLR]+)$/;

function replayJavascriptRacer(req) {
  const actions = req.actions;
  if (!Array.isArray(actions) || actions.length === 0) {
    throw new Error('javascript-racer requires a non-empty array of action strings');
  }
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== 'string' || !RACER_ACT_RE.test(actions[i])) {
      throw new Error(`Illegal javascript-racer action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }

  const reqCjs = createRequire(import.meta.url);
  const adapterPath = path.join(req.repo_root, 'harness', 'adapters', 'ext_racer', 'adapter.js');
  const { createRacerEnv, TICK_RATE_HZ } = reqCjs(adapterPath);
  const seed = Number(req.rng_seed ?? 42);
  const vendorDir = path.join(req.vendor_root, 'javascript-racer');

  const env = createRacerEnv({ repoDir: vendorDir, seed, verifySha: false });
  let state = env.getState();
  for (let i = 0; i < actions.length; i++) {
    state = env.step(actions[i]);
    if (state.lastLapTime !== null) break;
  }
  const completedLap = state.lastLapTime !== null;
  const lapTime = completedLap
    ? Number(state.lastLapTime.toFixed(6))
    : Number((state.frame / TICK_RATE_HZ).toFixed(6));

  return {
    final_score: lapTime,
    frames_or_moves: state.frame,
    determinism_hash: env.getDeterminismHash(),
    solved: completedLap,
    info: {
      completed_lap: completedLap,
      lap_count: state.lapCount,
      off_road_frames: state.offRoadFrames,
    },
  };
}

// ---------------------------------------------------------------------------
// Main dispatcher
// ---------------------------------------------------------------------------
async function main() {
  const raw = await readStdin();
  const req = JSON.parse(raw);
  req.vendor_root = req.vendor_root || DEFAULT_VENDOR_ROOT;

  let res;
  switch (req.game_id) {
    case 'ext-tiny-platformer':
      res = await replayTinyPlatformer(req);
      break;
    case 'ext_asteroids':
      res = replayAsteroids(req);
      break;
    case 'ext_mini_rts':
    case 'ext_mini_rts_rush':
      res = await replayMiniRts(req);
      break;
    case 'ext_only_one':
      res = replayOnlyOne(req, false);
      break;
    case 'ext_only_one_hard':
      res = replayOnlyOne(req, true);
      break;
    case 'ext_out_of_office':
      res = replayOutOfOffice(req, false);
      break;
    case 'ext_out_of_office_hard':
      res = replayOutOfOffice(req, true);
      break;
    case 'ext_rainbowball_2':
      res = replayRainbowball2(req);
      break;
    case 'ext_retro_3d':
      res = await replayRetro3D(req);
      break;
    case 'ext_roygbiv':
      res = replayRoygbiv(req);
      break;
    case 'ext_vampire_survivors':
      res = await replayVampireSurvivors(req);
      break;
    case 'javascript-racer':
      res = replayJavascriptRacer(req);
      break;
    default:
      throw new Error(`Unsupported flagship JS game_id: ${req.game_id}`);
  }

  process.stdout.write(JSON.stringify({ ok: true, ...res }) + '\n');
}

main().catch((err) => {
  process.stdout.write(
    JSON.stringify({ ok: false, error: err && err.message ? err.message : String(err) }) + '\n'
  );
  process.exit(1);
});
