'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const DEFAULT_UPSTREAM_DIR = '/tmp/open-tas-ext-batch5/Canvas-Bird';
const PINNED_SHA = '9337781a4d4f9da7aa9d6c652bd559f5df907a68';
const TICK_RATE_HZ = 60;
const EPOCH_MS = 1700000000000;
const CANVAS_WIDTH = 640;
const CANVAS_HEIGHT = 480;

// Deterministic 32-bit LCG (Numerical Recipes constants).
function createLcg(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function loadUpstreamApp(upstreamDir = DEFAULT_UPSTREAM_DIR) {
  return fs.readFileSync(path.join(upstreamDir, 'app.js'), 'utf8');
}

function round6(v) {
  return Math.round(v * 1e6) / 1e6;
}

function createCanvasBirdEnv({
  seed = 42,
  tickRateHz = TICK_RATE_HZ,
  upstreamDir = DEFAULT_UPSTREAM_DIR,
} = {}) {
  const appCode = loadUpstreamApp(upstreamDir);
  let nowMs = EPOCH_MS;
  let tick = 0;

  // Manual requestAnimationFrame queue.
  let nextRafId = 1;
  let rafQueue = [];
  function virtualRaf(cb) {
    const id = nextRafId++;
    rafQueue.push({ id, cb });
    return id;
  }
  function virtualCancelRaf(id) {
    rafQueue = rafQueue.filter((item) => item.id !== id);
  }
  function flushRaf() {
    const pending = rafQueue;
    rafQueue = [];
    for (let i = 0; i < pending.length; i++) {
      pending[i].cb(nowMs - EPOCH_MS);
    }
  }

  // Per-frame observation buffers populated purely by stubbed Canvas/Audio calls.
  let framePipesUp = [];
  let framePipesDown = [];
  let lastScore = 0;
  let splashVisible = false;
  let collided = false;
  let pointsPlayed = 0;

  const ctxStub = {
    font: '48px Raleway',
    strokeStyle: '#000',
    fillStyle: '#000',
    clearRect() {
      framePipesUp = [];
      framePipesDown = [];
      splashVisible = false;
    },
    drawImage(img, ...args) {
      if (!img || args.length !== 2) return;
      const [x, y] = args;
      if (img.src === 'assets/enemy_up.png') {
        framePipesUp.push({ x, y, w: img.width || 64, h: img.height || 316 });
      } else if (img.src === 'assets/enemy_down.png') {
        framePipesDown.push({ x, y, w: img.width || 64, h: img.height || 316 });
      }
    },
    strokeText() {},
    fillText(text) {
      if (text === 'Click to start game') {
        splashVisible = true;
      } else if (typeof text === 'number' && Number.isFinite(text)) {
        lastScore = text;
      }
    },
  };

  const listeners = new Map();
  const canvasStub = {
    id: 'canvas',
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT,
    getContext() {
      return ctxStub;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      if (!listeners.has(type)) return;
      listeners.set(type, listeners.get(type).filter((h) => h !== fn));
    },
    click() {
      const handlers = listeners.get('click') || [];
      for (const h of handlers) h();
    },
  };

  class FakeImage {
    constructor(width = 0, height = 0) {
      this.width = width;
      this.height = height;
      this.src = '';
    }
  }

  class FakeAudio {
    constructor(src = '') {
      this.src = src;
    }
    play() {
      if (this.src === 'assets/lose.mp3') {
        collided = true;
      } else if (this.src === 'assets/point.mp3') {
        pointsPlayed += 1;
      }
    }
  }

  const documentStub = {
    getElementById(id) {
      return id === 'canvas' ? canvasStub : null;
    },
  };

  const seededRandom = createLcg(seed);
  const vmMath = Object.create(Math);
  vmMath.random = seededRandom;

  const RealDate = Date;
  function FakeDate(...args) {
    if (args.length === 0) return new RealDate(nowMs);
    return new RealDate(...args);
  }
  FakeDate.now = () => nowMs;
  FakeDate.prototype = RealDate.prototype;

  const windowStub = {
    onload: null,
    requestAnimationFrame: virtualRaf,
    cancelAnimationFrame: virtualCancelRaf,
    document: documentStub,
    Math: vmMath,
    Date: FakeDate,
  };

  const sandbox = {
    window: windowStub,
    document: documentStub,
    Image: FakeImage,
    Audio: FakeAudio,
    Math: vmMath,
    Date: FakeDate,
    requestAnimationFrame: virtualRaf,
    cancelAnimationFrame: virtualCancelRaf,
    console,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    JSON,
  };

  const context = vm.createContext(sandbox);
  vm.runInContext(appCode, context, { filename: 'app.js' });

  if (typeof windowStub.onload === 'function') {
    windowStub.onload();
  }

  // Click once to start the game cleanly (calls resetGame() and sets GAME_PLAYING/PLAYER_CONTROLS_ON).
  canvasStub.click();
  // Run one initial frame so pipe coordinates are populated in ctx.drawImage buffer before tick 1 decision.
  flushRaf();

  function getPipes() {
    const pipes = [];
    const count = Math.min(framePipesUp.length, framePipesDown.length);
    for (let i = 0; i < count; i++) {
      const up = framePipesUp[i];
      const down = framePipesDown[i];
      const gapTop = down.y + down.h;
      const gapBottom = up.y;
      pipes.push({
        x: down.x,
        width: down.w,
        gap_top: gapTop,
        gap_bottom: gapBottom,
        gap_center: (gapTop + gapBottom) / 2,
      });
    }
    pipes.sort((a, b) => a.x - b.x);
    return pipes;
  }

  function getState() {
    const p = vm.runInContext(
      '({ x: player.x, y: player.y, velocity: player.velocity, width: player.width, height: player.height, force: player.force })',
      context
    );
    const pipes = getPipes();
    const birdRight = p.x + p.width;
    const nextPipe = pipes.find((pipe) => pipe.x + pipe.width >= birdRight) || pipes[0] || null;
    return {
      score: lastScore,
      points_played: pointsPlayed,
      collided,
      splash_visible: splashVisible,
      playing: !collided && !splashVisible,
      player_x: p.x,
      player_y: p.y,
      player_velocity: p.velocity,
      player_width: p.width,
      player_height: p.height,
      player_force: p.force,
      pipes,
      next_pipe: nextPipe,
    };
  }

  function step(actionToken = 'N') {
    if (actionToken === 'F' && !collided && !splashVisible) {
      canvasStub.click();
    }
    tick += 1;
    nowMs = EPOCH_MS + tick * (1000 / tickRateHz);
    flushRaf();
    return !collided && !splashVisible;
  }

  function getMetrics() {
    const st = getState();
    return {
      score: st.score,
      tick,
      collided: st.collided,
      splash_visible: st.splash_visible,
      playing: st.playing,
      player_x: st.player_x,
      player_y: round6(st.player_y),
      player_velocity: round6(st.player_velocity),
      points_played: st.points_played,
    };
  }

  function computeHash(actionList) {
    const payload = {
      game_id: 'ext_canvas_bird',
      commit_sha: PINNED_SHA,
      seed,
      tick_rate_hz: tickRateHz,
      rng_algo: 'lcg_nr_32',
      metrics: getMetrics(),
      actions: actionList,
    };
    return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  }

  return {
    step,
    getState,
    getMetrics,
    computeHash,
    getTick: () => tick,
    pinnedSha: PINNED_SHA,
    tickRateHz,
  };
}

module.exports = {
  DEFAULT_UPSTREAM_DIR,
  PINNED_SHA,
  TICK_RATE_HZ,
  createLcg,
  createCanvasBirdEnv,
};
