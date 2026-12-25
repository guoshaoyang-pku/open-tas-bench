'use strict';

const fs = require('fs');
const vm = require('vm');
const crypto = require('crypto');

const GAME_ID = 'ext_js_space_invaders';
const UPSTREAM_REPO = 'https://github.com/manursutil/space-invaders';
const COMMIT_SHA = 'b9fecd6daa626a0f02c7f22ae399676d26d74daa';
const UPSTREAM_LICENSE = 'MIT';
const LOCAL_CHECKOUT = '/tmp/open-tas-ext-batch17/space-invaders';
const INDEX_JS_PATH = LOCAL_CHECKOUT + '/index.js';

const GAME_WIDTH = 1024;
const GAME_HEIGHT = 576;
const TICK_RATE_HZ = 50;
const STEP_MS = 20; // exact integer ms: 100ms=5t, 1000ms=50t, 2000ms=100t, 5000ms=250t
const FIXED_EPOCH_MS = 1700000000000;

const LEVEL_ID = 'arcade_clear_level5_15000pts_0death';
const TARGET_LEVEL = 6; // clear levels 1..5 -> reach level >= 6
const TARGET_SCORE = 15000;
const MAX_TICKS = 3000; // 60.0s virtual time @ 50 Hz

const UPSTREAM_SOURCE = fs.readFileSync(INDEX_JS_PATH, 'utf8');
const READ_ONLY_ACCESSOR = `
globalThis.__otas_getState = () => ({
  player: {
    x: player.position.x,
    y: player.position.y,
    w: player.width,
    h: player.height,
    vx: player.velocity.x,
    opacity: player.opacity,
  },
  score,
  level,
  frames,
  randomInterval,
  gameOver: game.over,
  gameActive: game.active,
  levelHasSpawned,
  nextLevelPending: nextLevelTimer !== null,
  shieldActive,
  bonusActive,
  canShoot,
  gridsCount: grids.length,
  invaders: grids.flatMap((g) =>
    g.invaders.map((inv) => ({
      x: inv.position.x,
      y: inv.position.y,
      w: inv.width,
      h: inv.height,
      vx: g.velocity.x,
    }))
  ),
  invaderProjectiles: invaderProjectiles.map((p) => ({
    x: p.position.x,
    y: p.position.y,
    w: p.width,
    h: p.height,
    vx: p.velocity.x,
    vy: p.velocity.y,
  })),
  projectiles: projectiles.map((p) => ({
    x: p.position.x,
    y: p.position.y,
    r: p.radius,
    vy: p.velocity.y,
  })),
  powerUps: powerUps.map((p) => ({
    x: p.position.x,
    y: p.position.y,
    w: p.width,
    h: p.height,
    type: p.type,
    vy: p.velocity.y,
  })),
});
`;
const COMPILED_SCRIPT = new vm.Script(UPSTREAM_SOURCE + '\n' + READ_ONLY_ACCESSOR, {
  filename: 'space-invaders/index.js',
});

function createSeededRng(seed) {
  let state = seed >>> 0;
  return function seededRandom() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function makeNoopCtx() {
  return {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    globalAlpha: 1,
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    setTransform() {},
    fillRect() {},
    beginPath() {},
    closePath() {},
    arc() {},
    fill() {},
    stroke() {},
    drawImage() {},
  };
}

function makeElement(id) {
  const listeners = new Map();
  const el = {
    id,
    value: '',
    textContent: '',
    innerHTML: '',
    style: { display: '' },
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    currentTime: 0,
    volume: 1,
    focus() {},
    play() { return Promise.resolve(); },
    appendChild() {},
    getContext() { return makeNoopCtx(); },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    click() {
      const list = listeners.get('click') || [];
      for (const fn of list) fn({ target: el });
    },
    dispatch(type, evt) {
      const list = listeners.get(type) || [];
      for (const fn of list) fn(evt);
    },
  };
  return el;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function createEnv(seed = 42) {
  const rng = createSeededRng(seed);
  let nowMs = FIXED_EPOCH_MS;
  let tick = 0;
  let maxLevel = 1;
  let shotsFired = 0;
  let prevScore = 0;
  let killsEst = 0;
  let powerUpsCollected = 0;
  let prevShield = false;
  let prevBonus = false;
  let deathTick = null;
  let rafCallback = null;

  // Deterministic virtual-clock timer queue
  let nextTimerId = 1;
  const timers = []; // { id, due, fn, seq }
  let seqCounter = 0;

  function setTimeoutStub(fn, delay = 0) {
    if (typeof fn !== 'function') return 0;
    const d = Math.max(0, Number(delay) || 0);
    const id = nextTimerId++;
    timers.push({ id, due: nowMs + d, fn, seq: seqCounter++ });
    return id;
  }

  function clearTimeoutStub(id) {
    const idx = timers.findIndex((t) => t.id === id);
    if (idx >= 0) timers.splice(idx, 1);
  }

  function flushDueTimers() {
    // Keep draining timers scheduled for <= nowMs (capped for safety)
    let guard = 0;
    while (guard++ < 10000) {
      let bestIdx = -1;
      for (let i = 0; i < timers.length; i++) {
        const t = timers[i];
        if (t.due <= nowMs) {
          if (
            bestIdx === -1 ||
            t.due < timers[bestIdx].due ||
            (t.due === timers[bestIdx].due && t.seq < timers[bestIdx].seq)
          ) {
            bestIdx = i;
          }
        }
      }
      if (bestIdx === -1) break;
      const [item] = timers.splice(bestIdx, 1);
      item.fn();
    }
  }

  // Minimal DOM stubs
  const elements = new Map();
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  };
  const canvasEl = getEl('gameCanvas');
  const doc = {
    querySelector(sel) {
      if (sel === 'canvas') return canvasEl;
      if (sel.startsWith('#')) return getEl(sel.slice(1));
      return getEl(sel);
    },
    getElementById(id) {
      return getEl(id);
    },
    createElement(tag) {
      return makeElement(tag);
    },
  };

  const storage = new Map();
  const localStorageStub = {
    getItem(k) { return storage.has(k) ? storage.get(k) : null; },
    setItem(k, v) { storage.set(k, String(v)); },
    removeItem(k) { storage.delete(k); },
  };

  const windowListeners = new Map();
  function addEventListenerStub(type, fn) {
    if (!windowListeners.has(type)) windowListeners.set(type, []);
    windowListeners.get(type).push(fn);
  }
  function dispatchWindowEvent(type, evt) {
    const list = windowListeners.get(type) || [];
    for (const fn of list) fn(evt);
  }

  class ImageStub {
    constructor() {
      this._src = '';
      this._onload = null;
      this.width = 0;
      this.height = 0;
    }
    set src(v) {
      this._src = String(v);
      if (this._src.includes('spaceship')) {
        this.width = 450;
        this.height = 225;
      } else if (this._src.includes('invader')) {
        this.width = 31;
        this.height = 39;
      }
      if (this._onload) this._onload();
    }
    get src() { return this._src; }
    set onload(fn) {
      this._onload = fn;
      if (this._src && fn) fn();
    }
    get onload() { return this._onload; }
  }

  const OrigDate = Date;
  function FakeDate(...args) {
    if (args.length === 0) return new OrigDate(nowMs);
    return new OrigDate(...args);
  }
  FakeDate.now = () => nowMs;
  FakeDate.UTC = OrigDate.UTC;
  FakeDate.parse = OrigDate.parse;
  FakeDate.prototype = OrigDate.prototype;

  const sandboxMath = Object.create(Math);
  sandboxMath.random = rng;

  const sandbox = {
    console: { log() {}, warn() {}, error() {} },
    Math: sandboxMath,
    Date: FakeDate,
    document: doc,
    localStorage: localStorageStub,
    Image: ImageStub,
    innerWidth: GAME_WIDTH,
    innerHeight: GAME_HEIGHT,
    addEventListener: addEventListenerStub,
    removeEventListener() {},
    requestAnimationFrame(cb) {
      rafCallback = cb;
      return 1;
    },
    cancelAnimationFrame() {},
    setTimeout: setTimeoutStub,
    clearTimeout: clearTimeoutStub,
    setInterval: () => 0,
    clearInterval() {},
    Uint8Array,
    Array,
    Object,
    JSON,
    Number,
    String,
    Boolean,
    Promise,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  const context = vm.createContext(sandbox);
  COMPILED_SCRIPT.runInContext(context);

  // Start the game via upstream start button handler
  getEl('start').click();
  flushDueTimers();

  let prevKeys = [0, 0, 0];

  function applyAction(action) {
    const left = action[0] ? 1 : 0;
    const right = action[1] ? 1 : 0;
    const fire = action[2] ? 1 : 0;

    if (left !== prevKeys[0]) {
      dispatchWindowEvent(left ? 'keydown' : 'keyup', { key: 'ArrowLeft' });
    }
    if (right !== prevKeys[1]) {
      dispatchWindowEvent(right ? 'keydown' : 'keyup', { key: 'ArrowRight' });
    }
    if (fire && !prevKeys[2]) {
      const beforeProj = sandbox.__otas_getState().projectiles.length;
      dispatchWindowEvent('keydown', { key: ' ' });
      const afterProj = sandbox.__otas_getState().projectiles.length;
      if (afterProj > beforeProj) shotsFired += 1;
    } else if (!fire && prevKeys[2]) {
      dispatchWindowEvent('keyup', { key: ' ' });
    } else if (fire && prevKeys[2]) {
      // Allow held fire button to re-trigger once canShoot resets
      const beforeProj = sandbox.__otas_getState().projectiles.length;
      dispatchWindowEvent('keydown', { key: ' ' });
      const afterProj = sandbox.__otas_getState().projectiles.length;
      if (afterProj > beforeProj) shotsFired += 1;
    }
    prevKeys = [left, right, fire];
  }

  function buildState() {
    const raw = sandbox.__otas_getState();
    const dead = Boolean(raw.gameOver);
    if (dead && deathTick === null) deathTick = tick;
    if (raw.level > maxLevel) maxLevel = raw.level;

    const won = !dead && raw.level >= TARGET_LEVEL && raw.score >= TARGET_SCORE;
    return {
      tick,
      nowMs,
      width: GAME_WIDTH,
      height: GAME_HEIGHT,
      score: raw.score,
      level: raw.level,
      maxLevel,
      levelsCleared: Math.max(0, maxLevel - 1),
      dead,
      won,
      deathTick,
      shotsFired,
      killsEst,
      powerUpsCollected,
      shieldActive: raw.shieldActive,
      bonusActive: raw.bonusActive,
      canShoot: raw.canShoot,
      nextLevelPending: raw.nextLevelPending,
      gridsCount: raw.gridsCount,
      player: raw.player,
      invaders: raw.invaders,
      invaderProjectiles: raw.invaderProjectiles,
      projectiles: raw.projectiles,
      powerUps: raw.powerUps,
      frames: raw.frames,
      randomInterval: raw.randomInterval,
    };
  }

  function step(action = [0, 0, 0]) {
    const sBefore = sandbox.__otas_getState();
    if (sBefore.gameOver) return buildState();

    tick += 1;
    nowMs += STEP_MS;

    // 1. Fire timers due at start of tick (canShoot, nextLevel, shield/bonus expiry)
    flushDueTimers();

    // 2. Dispatch player inputs
    applyAction(action);

    // 3. Run one upstream animation frame
    if (rafCallback) {
      const cb = rafCallback;
      rafCallback = null;
      cb(nowMs);
    }

    // 4. Flush zero-delay timers queued during animate() (splices, game.over)
    flushDueTimers();

    const sAfter = sandbox.__otas_getState();
    const scoreDelta = sAfter.score - prevScore;
    if (scoreDelta > 0) {
      // Exclude level-clear bonus (500 * prevLevel) when estimating kills
      if (sAfter.level === sBefore.level) {
        killsEst += sAfter.bonusActive ? Math.round(scoreDelta / 200) : Math.round(scoreDelta / 100);
      }
      prevScore = sAfter.score;
    }
    if ((sAfter.shieldActive && !prevShield) || (sAfter.bonusActive && !prevBonus)) {
      powerUpsCollected += 1;
    }
    prevShield = sAfter.shieldActive;
    prevBonus = sAfter.bonusActive;

    return buildState();
  }

  function hashState() {
    const s = buildState();
    const canonical = {
      tick: s.tick,
      score: s.score,
      level: s.level,
      maxLevel: s.maxLevel,
      dead: s.dead,
      won: s.won,
      deathTick: s.deathTick,
      shotsFired: s.shotsFired,
      killsEst: s.killsEst,
      powerUpsCollected: s.powerUpsCollected,
      shieldActive: s.shieldActive,
      bonusActive: s.bonusActive,
      playerX: round2(s.player.x),
      playerY: round2(s.player.y),
      gridsCount: s.gridsCount,
      invadersCount: s.invaders.length,
      invaderProjectilesCount: s.invaderProjectiles.length,
      projectilesCount: s.projectiles.length,
      powerUpsCount: s.powerUps.length,
      frames: s.frames,
      randomInterval: s.randomInterval,
    };
    return 'sha256:' + crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
  }

  return {
    getState: buildState,
    step,
    hashState,
  };
}

module.exports = {
  GAME_ID,
  UPSTREAM_REPO,
  COMMIT_SHA,
  UPSTREAM_LICENSE,
  LOCAL_CHECKOUT,
  GAME_WIDTH,
  GAME_HEIGHT,
  TICK_RATE_HZ,
  STEP_MS,
  LEVEL_ID,
  TARGET_LEVEL,
  TARGET_SCORE,
  MAX_TICKS,
  createEnv,
};
