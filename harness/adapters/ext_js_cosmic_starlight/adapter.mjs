/**
 * adapter.mjs — Headless deterministic Node VM adapter for
 * 12D229D/cosmic-starlight-shmup (commit cc4c39e201a4, MIT).
 *
 * Shims Math.random (Mulberry32 seeded PRNG), setTimeout/clearTimeout/setInterval,
 * Date.now/performance.now, requestAnimationFrame, localStorage, minimal DOM,
 * and Canvas 2D context. Runs the exact upstream JS modules in a fresh vm context.
 *
 * Note: Upstream app.js defines handleEnemyShots() (line 773) but omits calling it
 * inside gameLoop(). The adapter injects `handleEnemyShots();` in-memory right after
 * `EnemySystem.updateBoss(...)` so all enemy and boss danmaku patterns fire normally
 * (without modifying upstream source files on disk).
 */

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";

export const UPSTREAM_REPO = "12D229D/cosmic-starlight-shmup";
export const UPSTREAM_COMMIT_SHA = "cc4c39e201a4c310bebc3ddf67949b8257e2776c";
export const UPSTREAM_LICENSE = "MIT";
export const UPSTREAM_DIR =
  process.env.UPSTREAM_DIR ||
  "/tmp/open-tas-ext-batch23/src/12D229D__cosmic-starlight-shmup";
export const CANVAS_W = 480;
export const CANVAS_H = 640;
export const TICK_RATE_HZ = 60;
export const TICK_MS = 1000 / TICK_RATE_HZ;

// Action bitmask
export const ACT_LEFT  = 1;
export const ACT_RIGHT = 2;
export const ACT_UP    = 4;
export const ACT_DOWN  = 8;
export const ACT_SHOOT = 16;
export const ACT_FOCUS = 32;
export const ACT_BOMB  = 64;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeNoopCtx() {
  const grad = { addColorStop() {} };
  return {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    globalAlpha: 1,
    shadowColor: "",
    shadowBlur: 0,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    arcTo() {},
    roundRect() {},
    clip() {},
    measureText() { return { width: 0 }; },
    ellipse() {},
    rect() {},
    fillRect() {},
    strokeRect() {},
    clearRect() {},
    fill() {},
    stroke() {},
    fillText() {},
    strokeText() {},
    setLineDash() {},
    createLinearGradient() { return grad; },
    createRadialGradient() { return grad; },
    drawImage() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
  };
}

function makeFakeElement(id) {
  const listeners = new Map();
  const classes = new Set();
  const isCanvas = id === "canvas-main" || id === "canvas-menu";
  const ctx = isCanvas ? makeNoopCtx() : null;
  return {
    id,
    width: isCanvas ? CANVAS_W : 0,
    height: isCanvas ? CANVAS_H : 0,
    textContent: "",
    innerHTML: "",
    style: {},
    classList: {
      add(...cs) { for (const c of cs) classes.add(c); },
      remove(...cs) { for (const c of cs) classes.delete(c); },
      toggle(c, force) {
        if (force === undefined) {
          if (classes.has(c)) classes.delete(c); else classes.add(c);
        } else if (force) classes.add(c);
        else classes.delete(c);
      },
      contains(c) { return classes.has(c); },
    },
    getContext() { return ctx; },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(type, ev = {}) {
      const list = listeners.get(type) || [];
      for (const fn of list) fn(ev);
    },
    click() { this.dispatchEvent("click", { preventDefault() {} }); },
    appendChild() {},
    setAttribute() {},
  };
}

export function loadUpstreamSources(upstreamDir = UPSTREAM_DIR) {
  const files = [
    "js/audio.js",
    "js/bullets.js",
    "js/powerups.js",
    "js/player.js",
    "js/enemies.js",
    "js/app.js",
  ];
  const sources = {};
  for (const rel of files) {
    sources[rel] = fs.readFileSync(path.join(upstreamDir, rel), "utf8");
  }
  return sources;
}

export function createAdapter(seed = 42, sources = null, opts = {}) {
  const src = sources || loadUpstreamSources();
  const enableEnemyShots = opts.enableEnemyShots !== false;
  const rng = mulberry32(seed);

  let virtualMs = 0;
  let tick = 0;
  let nextTimerId = 1;
  const timers = new Map();
  let rafCallback = null;

  const elements = new Map();
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeFakeElement(id));
    return elements.get(id);
  };

  const winListeners = new Map();
  const storage = new Map();

  const fakeMath = Object.create(Math);
  fakeMath.random = () => rng();

  const fakeDocument = {
    readyState: "complete",
    getElementById: getEl,
    querySelectorAll() { return []; },
    querySelector() { return null; },
    createElement(tag) { return makeFakeElement(tag); },
    addEventListener() {},
  };

  const fakeWindow = {
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    removeEventListener() {},
    AudioContext: undefined,
    webkitAudioContext: undefined,
  };

  const sandbox = {
    Math: fakeMath,
    Date: Object.assign(function FakeDate() { return { toLocaleDateString: () => "2026-01-01", getTime: () => virtualMs }; }, { now: () => virtualMs }),
    performance: { now: () => virtualMs },
    document: fakeDocument,
    window: fakeWindow,
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => { storage.set(k, String(v)); },
      removeItem: (k) => { storage.delete(k); },
    },
    requestAnimationFrame: (fn) => {
      rafCallback = fn;
      return 1;
    },
    cancelAnimationFrame: () => {},
    setTimeout: (fn, delay = 0) => {
      const id = nextTimerId++;
      timers.set(id, { id, fn, dueMs: virtualMs + Math.max(0, delay) });
      return id;
    },
    clearTimeout: (id) => { timers.delete(id); },
    setInterval: () => nextTimerId++,
    clearInterval: () => {},
    console: { log() {}, warn() {}, error() {} },
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    JSON,
    Infinity,
    NaN,
    isNaN,
    parseInt,
    parseFloat,
  };
  sandbox.globalThis = sandbox;

  const ctx = vm.createContext(sandbox);

  for (const rel of ["js/audio.js", "js/bullets.js", "js/powerups.js", "js/player.js", "js/enemies.js"]) {
    vm.runInContext(src[rel], ctx, { filename: rel });
  }

  let appCode = src["js/app.js"];

  if (enableEnemyShots) {
    const marker = "EnemySystem.updateBoss(Player.getX(), Player.getY(), CW);";
    if (!appCode.includes(marker)) {
      throw new Error("Could not find updateBoss marker in upstream app.js");
    }
    appCode = appCode.replace(marker, `${marker}\n    handleEnemyShots();`);
  }

  // Expose a read-only state hook inside the app IIFE without changing game logic.
  const hookMarker = "if (document.readyState === 'loading')";
  const hookCode = `
  globalThis.__TAS_STATE__ = () => ({
    gameState,
    sector,
    wave,
    totalEnemyKills,
    totalBossKills,
    grazeTotal,
    player: Player.getState(),
    enemies: EnemySystem.getEnemies(),
    boss: EnemySystem.getBoss(),
    bullets: BulletSystem.getPool(),
    powerups: PowerupSystem.getItems(),
    activeBulletCount: BulletSystem.getActiveCount(),
  });
  `;
  appCode = appCode.replace(hookMarker, `${hookCode}\n  ${hookMarker}`);

  vm.runInContext(appCode, ctx, { filename: "js/app.js" });

  // Start the game via the exact UI Start button click handler
  getEl("btn-start").click();

  let prevMask = 0;
  let deaths = 0;
  let hitsTaken = 0;
  let shieldsBroken = 0;
  let bombsUsed = 0;
  let prevLives = sandbox.__TAS_STATE__().player.lives;
  let prevShield = sandbox.__TAS_STATE__().player.shield;
  let prevBombs = sandbox.__TAS_STATE__().player.bombs;
  let maxBulletsOnScreen = 0;
  let firstHitTick = null;
  let firstDeathTick = null;
  let wavesVisited = new Set(["1-0"]);
  let maxSector = 1;
  let maxWaveKey = "1-0";

  const dispatchKey = (type, key) => {
    const list = winListeners.get(type) || [];
    const ev = { key, preventDefault() {} };
    for (const fn of list) fn(ev);
  };

  function applyActionMask(mask) {
    const keyMap = [
      [ACT_LEFT,  "ArrowLeft"],
      [ACT_RIGHT, "ArrowRight"],
      [ACT_UP,    "ArrowUp"],
      [ACT_DOWN,  "ArrowDown"],
      [ACT_SHOOT, "z"],
      [ACT_FOCUS, "Shift"],
    ];
    for (const [bit, key] of keyMap) {
      const was = (prevMask & bit) !== 0;
      const now = (mask & bit) !== 0;
      if (now && !was) dispatchKey("keydown", key);
      else if (!now && was) dispatchKey("keyup", key);
    }
    if ((mask & ACT_BOMB) !== 0 && (prevMask & ACT_BOMB) === 0) {
      dispatchKey("keydown", "x");
    }
    if ((mask & ACT_BOMB) === 0 && (prevMask & ACT_BOMB) !== 0) {
      dispatchKey("keyup", "x");
    }
    prevMask = mask;
  }

  function drainTimers() {
    let safety = 0;
    while (safety++ < 64) {
      let earliest = null;
      for (const t of timers.values()) {
        if (t.dueMs <= virtualMs) {
          if (!earliest || t.dueMs < earliest.dueMs || (t.dueMs === earliest.dueMs && t.id < earliest.id)) {
            earliest = t;
          }
        }
      }
      if (!earliest) break;
      timers.delete(earliest.id);
      earliest.fn();
    }
  }

  function getRawState() {
    return sandbox.__TAS_STATE__();
  }

  function step(actionMask = 0) {
    tick++;
    virtualMs = tick * TICK_MS;
    drainTimers();
    applyActionMask(actionMask);
    if (rafCallback) {
      const cb = rafCallback;
      rafCallback = null;
      cb(virtualMs);
    }
    drainTimers();

    const s = getRawState();
    const waveKey = `${s.sector}-${s.wave}`;
    if (s.sector <= 3) {
      wavesVisited.add(waveKey);
      if (s.sector > maxSector || (s.sector === maxSector && waveKey > maxWaveKey)) {
        maxSector = s.sector;
        maxWaveKey = waveKey;
      }
    }

    if (s.player.lives < prevLives) {
      const lost = prevLives - s.player.lives;
      hitsTaken += lost;
      if (firstHitTick === null) firstHitTick = tick;
      if (s.player.lives <= 0) {
        deaths += 1;
        if (firstDeathTick === null) firstDeathTick = tick;
      }
    }
    if (s.player.shield < prevShield) {
      shieldsBroken += prevShield - s.player.shield;
      hitsTaken += prevShield - s.player.shield;
      if (firstHitTick === null) firstHitTick = tick;
    }
    if (s.player.bombs < prevBombs) {
      bombsUsed += prevBombs - s.player.bombs;
    }
    prevLives = s.player.lives;
    prevShield = s.player.shield;
    prevBombs = s.player.bombs;

    let enemyBullets = 0;
    for (const b of s.bullets) {
      if (b.active && b.owner === "enemy") enemyBullets++;
    }
    if (enemyBullets > maxBulletsOnScreen) maxBulletsOnScreen = enemyBullets;

    return s;
  }

  function isDone() {
    const gs = getRawState().gameState;
    return gs === "victory" || gs === "game_over";
  }

  function summary() {
    const s = getRawState();
    const ps = s.player;
    const payload = {
      seed,
      tick,
      gameState: s.gameState,
      sector: Math.min(s.sector, 3),
      wave: s.wave,
      maxWaveKey,
      wavesVisitedCount: wavesVisited.size,
      score: ps.score,
      lives: ps.lives,
      bombs: ps.bombs,
      shield: ps.shield,
      powerLevel: ps.powerLevel,
      weapon: ps.weapon,
      x: Math.round(ps.x * 1e6) / 1e6,
      y: Math.round(ps.y * 1e6) / 1e6,
      enemiesKilled: s.totalEnemyKills,
      bossesKilled: s.totalBossKills,
      grazeTotal: s.grazeTotal,
      deaths,
      hitsTaken,
      shieldsBroken,
      bombsUsed,
      firstHitTick,
      firstDeathTick,
      maxBulletsOnScreen,
      cleared: s.gameState === "victory",
    };
    const determinismHash =
      "sha256:" +
      crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex");
    return { state: payload, determinismHash };
  }

  return {
    seed,
    getTick: () => tick,
    getRawState,
    step,
    isDone,
    summary,
  };
}
