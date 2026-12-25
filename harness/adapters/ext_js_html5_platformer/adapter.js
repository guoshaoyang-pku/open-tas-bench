'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const UPSTREAM_DIR = process.env.HTML5_PLATFORMER_DIR || '/tmp/open-tas-ext-batch15/HTML5_Platformer';
const UPSTREAM_MAIN_JS = path.join(UPSTREAM_DIR, 'main.js');
const PINNED_SHA = '4053301fe54fdf77f274f55140eb6ae000ab9037';
const TICK_RATE_HZ = 60;
const BASE_EPOCH_MS = 1700000000000;
const SCREEN_WIDTH = 816;
const SCREEN_HEIGHT = 480;
const TILE_SIZE = 32;

// Strict hard clear target: finish level 0 with BOTH Wings (+800) and Golden Cross (+10000)
// and zero deaths within a tight 20-second (1200-tick) cap.
const CLEAR_TARGET = {
  level_id: 'platform_pillage_l0_all_items_clear_fast',
  require_demo_complete: true,
  require_wings: true,
  require_cross: true,
  min_score: 10800,
  require_no_death: true,
  max_ticks: 1200,
};

// Action token -> keyCode array held for that 60 Hz tick.
// Upstream bindings (main.js):
//   13=Enter, 27=ESC, 65=A (left), 68=D (right), 87=W (jump/hover), 83=S (crouch), 75=K (attack)
const ACTION_KEYS = {
  N: [],
  L: [65],
  R: [68],
  J: [87],
  D: [83],
  K: [75],
  LJ: [65, 87],
  RJ: [68, 87],
  LK: [65, 75],
  RK: [68, 75],
  LD: [65, 83],
  RD: [68, 83],
  ENTER: [13],
  ESC: [27],
};

function makeSeededRng(seed) {
  let state = (seed >>> 0) || 1;
  let calls = 0;
  return {
    next() {
      calls += 1;
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 0x100000000;
    },
    getCalls() {
      return calls;
    },
    getState() {
      return state >>> 0;
    },
  };
}

function makeHeadlessContext2D() {
  const noop = () => {};
  return {
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    textAlign: 'left',
    textBaseline: 'alphabetic',
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    fillText: noop,
    strokeText: noop,
    measureText: (t) => ({ width: String(t || '').length * 8 }),
    drawImage: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    fill: noop,
    stroke: noop,
    save: noop,
    restore: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    setTransform: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray((w || 1) * (h || 1) * 4) }),
    putImageData: noop,
  };
}

function makeHeadlessDom() {
  const ctx2d = makeHeadlessContext2D();
  const canvas = {
    id: 'main_screen',
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
    getContext: () => ctx2d,
    addEventListener: () => {},
    removeEventListener: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: SCREEN_WIDTH, height: SCREEN_HEIGHT }),
    style: {},
  };
  const audio = {
    id: 'theAudio',
    volume: 1,
    currentTime: 0,
    paused: true,
    load: () => {},
    play: function () { this.paused = false; return Promise.resolve(); },
    pause: function () { this.paused = true; },
  };
  const listeners = new Map();
  const doc = {
    getElementById(id) {
      if (id === 'main_screen') return canvas;
      if (id === 'theAudio') return audio;
      return { id, width: 320, height: 180, src: '', complete: true, style: {} };
    },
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
    dispatch(type, evt) {
      const arr = (listeners.get(type) || []).slice();
      for (const fn of arr) fn(evt);
    },
  };
  return { doc, canvas, audio };
}

function createPlatformerEnv(options = {}) {
  const seed = Number.isInteger(options.seed) ? options.seed : 42;
  const tickRateHz = options.tickRateHz || TICK_RATE_HZ;
  const dtMs = 1000 / tickRateHz;
  const autoStart = options.autoStart !== false;

  if (!fs.existsSync(UPSTREAM_MAIN_JS)) {
    throw new Error(`Upstream main.js not found at ${UPSTREAM_MAIN_JS}`);
  }
  const upstreamSource = fs.readFileSync(UPSTREAM_MAIN_JS, 'utf8');

  const rng = makeSeededRng(seed);
  const { doc } = makeHeadlessDom();
  let virtualNowMs = BASE_EPOCH_MS;
  let nextTimerId = 1;
  const intervals = new Map();
  const timeouts = new Map();

  const virtualMath = Object.create(Math);
  virtualMath.random = () => rng.next();

  function VirtualDate(...args) {
    if (!(this instanceof VirtualDate)) {
      return new Date(virtualNowMs).toString();
    }
    if (args.length === 0) return new Date(virtualNowMs);
    return new Date(...args);
  }
  VirtualDate.now = () => Math.floor(virtualNowMs);
  VirtualDate.parse = Date.parse;
  VirtualDate.UTC = Date.UTC;

  const sandbox = {
    console,
    Math: virtualMath,
    Date: VirtualDate,
    performance: { now: () => virtualNowMs - BASE_EPOCH_MS },
    document: doc,
    window: null,
    globalThis: null,
    Promise,
    JSON,
    String,
    Number,
    Boolean,
    Array,
    Object,
    setInterval(fn, delay) {
      const id = nextTimerId++;
      intervals.set(id, { fn, delay: Number(delay) || dtMs });
      return id;
    },
    clearInterval(id) {
      intervals.delete(id);
    },
    setTimeout(fn, delay) {
      const id = nextTimerId++;
      timeouts.set(id, { fn, runAt: virtualNowMs + (Number(delay) || 0) });
      return id;
    },
    clearTimeout(id) {
      timeouts.delete(id);
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  const ctx = vm.createContext(sandbox);
  vm.runInContext(upstreamSource, ctx, { filename: 'main.js' });

  vm.runInContext(`
    globalThis.__tas_getState = function() {
      return {
        gameStarted: gameStarted,
        gameOver: gameOver,
        demoComplete: demoComplete,
        points: points,
        hoverjump: hoverjump,
        scrollX: scrollX,
        distanceFromFloor: distanceFromFloor,
        nearestFloorHeight: nearestFloorHeight,
        heroDirection: heroDirection,
        heroJumping: heroJumping,
        heroPeakJumping: heroPeakJumping,
        heroAnimationIndex: heroAnimationIndex,
        hero: {
          spriteWidth: hero.spriteWidth,
          spriteHeight: hero.spriteHeight,
          levelX: hero.levelX,
          levelY: hero.levelY,
          renderX: hero.renderX,
          renderY: hero.renderY,
          velocityY: hero.velocityY
        },
        wingsCollected: currentLevel[13][82] === 0,
        crossCollected: currentLevel[2][102] === 0,
        levelCols: currentLevel[0].length,
        levelRows: currentLevel.length,
        levelGrid: currentLevel.map(function(row) { return row.slice(); })
      };
    };
  `, ctx);

  let tick = 0;
  let heldKeys = new Set();
  let maxX = 140;
  let firstDeathTick = null;
  let wingsTick = null;
  let crossTick = null;

  function applyKeys(targetKeyCodes) {
    const nextSet = new Set(targetKeyCodes);
    for (const code of heldKeys) {
      if (!nextSet.has(code)) {
        sandbox.onkeyup({ keyCode: code });
      }
    }
    for (const code of nextSet) {
      if (!heldKeys.has(code)) {
        sandbox.onkeydown({ keyCode: code });
      }
    }
    heldKeys = nextSet;
  }

  function flushFrame() {
    virtualNowMs += dtMs;
    for (const [id, t] of Array.from(timeouts.entries())) {
      if (virtualNowMs >= t.runAt) {
        timeouts.delete(id);
        t.fn();
      }
    }
    for (const entry of intervals.values()) {
      entry.fn();
    }
  }

  function isSolved(raw) {
    return (
      raw.demoComplete === true &&
      raw.wingsCollected === true &&
      raw.crossCollected === true &&
      raw.points >= CLEAR_TARGET.min_score &&
      raw.gameOver === false &&
      firstDeathTick === null &&
      tick <= CLEAR_TARGET.max_ticks
    );
  }

  function snapshot() {
    const raw = vm.runInContext('globalThis.__tas_getState()', ctx);
    const goalX = raw.levelCols * TILE_SIZE - raw.hero.spriteWidth / 2;
    const progressPct = Math.max(0, Math.min(100, ((maxX - 140) / (goalX - 140)) * 100));
    return {
      tick,
      seed,
      gameStarted: raw.gameStarted,
      gameOver: raw.gameOver,
      demoComplete: raw.demoComplete,
      points: raw.points,
      hoverjump: raw.hoverjump,
      wingsCollected: raw.wingsCollected,
      crossCollected: raw.crossCollected,
      wingsTick,
      crossTick,
      firstDeathTick,
      alive: !raw.gameOver,
      scrollX: raw.scrollX,
      distanceFromFloor: raw.distanceFromFloor,
      nearestFloorHeight: raw.nearestFloorHeight,
      heroDirection: raw.heroDirection,
      heroJumping: raw.heroJumping,
      heroPeakJumping: raw.heroPeakJumping,
      heroAnimationIndex: raw.heroAnimationIndex,
      hero: raw.hero,
      maxX,
      goalX,
      progressPct: Number(progressPct.toFixed(2)),
      levelCols: raw.levelCols,
      levelRows: raw.levelRows,
      levelGrid: raw.levelGrid,
      rngCalls: rng.getCalls(),
      rngState: rng.getState(),
      solved: isSolved(raw),
      done: raw.gameOver || raw.demoComplete,
    };
  }

  // Advance past title screen cleanly using upstream Enter handling
  if (autoStart) {
    doc.dispatch('keypress', { key: 'Enter', keyCode: 13 });
    applyKeys([13]);
    flushFrame();
    applyKeys([]);
  }

  function step(actionToken = 'N') {
    const keys = ACTION_KEYS[actionToken];
    if (!keys) {
      throw new Error(`Unknown action token: ${actionToken}`);
    }
    applyKeys(keys);
    flushFrame();
    tick += 1;

    const raw = vm.runInContext('globalThis.__tas_getState()', ctx);
    if (raw.hero.levelX > maxX) maxX = raw.hero.levelX;
    if (raw.wingsCollected && wingsTick === null) wingsTick = tick;
    if (raw.crossCollected && crossTick === null) crossTick = tick;
    if (raw.gameOver && firstDeathTick === null) firstDeathTick = tick;

    return snapshot();
  }

  function stateDigest() {
    const s = snapshot();
    const payload = {
      tick: s.tick,
      gameStarted: s.gameStarted,
      gameOver: s.gameOver,
      demoComplete: s.demoComplete,
      points: s.points,
      hoverjump: s.hoverjump,
      wingsCollected: s.wingsCollected,
      crossCollected: s.crossCollected,
      maxX: Number(s.maxX.toFixed(6)),
      hero: {
        levelX: Number(s.hero.levelX.toFixed(6)),
        levelY: Number(s.hero.levelY.toFixed(6)),
        velocityY: Number(s.hero.velocityY.toFixed(6)),
        renderX: Number(s.hero.renderX.toFixed(6)),
        renderY: Number(s.hero.renderY.toFixed(6)),
      },
      scrollX: Number(s.scrollX.toFixed(6)),
      distanceFromFloor: Number(s.distanceFromFloor.toFixed(6)),
      solved: s.solved,
      rngCalls: s.rngCalls,
    };
    return 'sha256:' + crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  }

  return {
    step,
    getState: snapshot,
    stateDigest,
    upstreamMainPath: UPSTREAM_MAIN_JS,
    upstreamCommitSha: PINNED_SHA,
    upstreamUsesMathRandom: false,
  };
}

module.exports = {
  createPlatformerEnv,
  CLEAR_TARGET,
  ACTION_KEYS,
  PINNED_SHA,
  TICK_RATE_HZ,
  SCREEN_WIDTH,
  SCREEN_HEIGHT,
  TILE_SIZE,
  UPSTREAM_DIR,
};
