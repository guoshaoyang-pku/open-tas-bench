'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const UPSTREAM_DIR = '/tmp/open-tas-ext-batch17/Pacman';
const COMMIT_SHA = '127d13545f0b171d74d15f0f39e48b6c3e62ba8a';
const GAME_ID = 'ext_js_pacman';
const LEVEL_FILE = 'res/levels/level3.txt';
const LEVEL_ID = 'level3_6ghosts_full_clear_0death';
const TICK_RATE_HZ = 50;
const STEP_MS = 20; // exact integer ms per tick (1000 / 50 = 20 ms)
const MAX_TICKS = 1400; // 28.0s @ 50 Hz tight arcade clear cap
const INITIAL_LIVES = 2; // upstream pacman.lives = 2 (3 total lives; strict 0-death terminates on first loss)

const ACTION_TO_KEYCODE = {
  NONE: 0,
  LEFT: 37,
  UP: 38,
  RIGHT: 39,
  DOWN: 40,
};

function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function makeNoopCtx() {
  const noop = () => {};
  return {
    clearRect: noop, save: noop, restore: noop, beginPath: noop, closePath: noop,
    moveTo: noop, lineTo: noop, stroke: noop, fill: noop, translate: noop,
    rotate: noop, scale: noop, arc: noop, fillRect: noop, strokeRect: noop,
    fillText: noop, strokeText: noop, drawImage: noop, transform: noop,
    setTransform: noop, measureText: () => ({ width: 0 }),
    lineWidth: 1, strokeStyle: '#000', fillStyle: '#000', font: '12px sans-serif',
  };
}

function createEnv(seed = 42, options = {}) {
  const levelFile = options.levelFile || LEVEL_FILE;
  const maxTicks = options.maxTicks || MAX_TICKS;
  const rng = makeRng(seed);

  let virtualTime = 0;
  let nextTimerId = 1;
  const timers = [];

  function fakeSetTimeout(fn, delay) {
    const id = nextTimerId++;
    const ms = Number.isFinite(delay) ? delay : 0;
    timers.push({ id, at: virtualTime + ms, fn, active: true });
    return id;
  }

  function fakeClearTimeout(id) {
    for (let i = 0; i < timers.length; i++) {
      if (timers[i].id === id) {
        timers[i].active = false;
        break;
      }
    }
  }

  function flushTimers() {
    while (true) {
      let bestIdx = -1;
      for (let i = 0; i < timers.length; i++) {
        const t = timers[i];
        if (!t.active || t.at > virtualTime) continue;
        if (
          bestIdx === -1 ||
          t.at < timers[bestIdx].at ||
          (t.at === timers[bestIdx].at && t.id < timers[bestIdx].id)
        ) {
          bestIdx = i;
        }
      }
      if (bestIdx === -1) break;
      const due = timers.splice(bestIdx, 1)[0];
      if (typeof due.fn === 'function') due.fn();
    }
  }

  const ctx2d = makeNoopCtx();
  const canvasStub = {
    width: 650,
    height: 650,
    getContext: () => ctx2d,
  };

  let fileChangeListener = null;
  const fileInputStub = {
    addEventListener: (ev, fn) => {
      if (ev === 'change') fileChangeListener = fn;
    },
  };

  let keyDownListener = null;
  const documentStub = {
    getElementById: (id) => {
      if (id === 'canvas') return canvasStub;
      if (id === 'fileinput') return fileInputStub;
      return null;
    },
    addEventListener: (ev, fn) => {
      if (ev === 'keydown') keyDownListener = fn;
    },
  };

  let rafCb = null;
  const windowStub = {
    requestAnimationFrame: (cb) => { rafCb = cb; return 1; },
  };

  const audioEvents = [];
  function MockAudio(src) {
    this.src = src || '';
    this.play = () => {
      audioEvents.push(this.src);
    };
  }

  function MockImage() {
    this.src = '';
  }

  function MockFileReader() {
    this.onload = null;
    this.readAsText = (content) => {
      if (typeof this.onload === 'function') {
        this.onload({ target: { result: content } });
      }
    };
  }

  const sandbox = {
    window: windowStub,
    document: documentStub,
    Audio: MockAudio,
    Image: MockImage,
    FileReader: MockFileReader,
    Math: Object.create(Math, { random: { value: rng, writable: true, configurable: true } }),
    setTimeout: fakeSetTimeout,
    clearTimeout: fakeClearTimeout,
    console,
  };
  sandbox.self = sandbox;

  const context = vm.createContext(sandbox);
  const scriptPath = path.join(UPSTREAM_DIR, 'js/script.js');
  const scriptCode = fs.readFileSync(scriptPath, 'utf8');
  vm.runInContext(scriptCode, context, { filename: 'js/script.js' });

  // Load unmodified upstream level file via upstream fileinput change listener
  const levelText = fs.readFileSync(path.join(UPSTREAM_DIR, levelFile), 'utf8');
  if (typeof fileChangeListener !== 'function') {
    throw new Error('Upstream fileinput change listener was not registered');
  }
  fileChangeListener({ target: { files: [levelText] } });

  // Read-only handles to upstream top-level lexical const arrays
  const refs = vm.runInContext('({ dots, walls, ghosts, pellets, pacman, level })', context);
  const dotsTotal = refs.dots.length;
  const targetScore = dotsTotal * 100;
  const rows = levelText.split('\n');
  const gridHeight = rows.length;
  const gridWidth = rows[0].length;
  const grid = rows.map((r) => r.split(''));

  let tick = 0;
  let dead = false;
  let deathTick = null;
  let won = false;
  let endReason = 'running';
  let ghostsEaten = 0;
  let pelletsEatenInitial = refs.pellets.length;
  let prevLives = refs.pacman.lives;
  let prevAudioLen = audioEvents.length;

  function getState() {
    const tileSize = sandbox.tileSize;
    const pac = refs.pacman;
    const px = Math.floor(pac.x / tileSize);
    const py = Math.floor(pac.y / tileSize);
    return {
      tick,
      gridWidth,
      gridHeight,
      grid,
      tileSize,
      pacman: {
        x: pac.x,
        y: pac.y,
        gx: px,
        gy: py,
        radius: pac.radius,
        lives: pac.lives,
        dx: pac.speed.dx,
        dy: pac.speed.dy,
        dir: pac.direction.name,
      },
      ghosts: refs.ghosts.map((g) => ({
        x: g.x,
        y: g.y,
        gx: Math.floor(g.x / tileSize),
        gy: Math.floor(g.y / tileSize),
        dx: g.speed.dx,
        dy: g.speed.dy,
        dir: g.currentDirection || 'NONE',
      })),
      dots: refs.dots.map((d) => ({
        x: d.x,
        y: d.y,
        gx: Math.floor(d.x / tileSize),
        gy: Math.floor(d.y / tileSize),
      })),
      pellets: refs.pellets.map((p) => ({
        x: p.x,
        y: p.y,
        gx: Math.floor(p.x / tileSize),
        gy: Math.floor(p.y / tileSize),
        kind: p.constructor ? p.constructor.name : 'Pellet',
      })),
      ghostsScared: Boolean(sandbox.ghostsScared),
      showPath: Boolean(sandbox.showPath),
      dotsTotal,
      dotsRemaining: refs.dots.length,
      dotsEaten: dotsTotal - refs.dots.length,
      pelletsEaten: pelletsEatenInitial - refs.pellets.length,
      ghostsEaten,
      score: sandbox.playerScore,
      targetScore,
      dead,
      deathTick,
      won,
      endReason,
      upstreamGameOver: Boolean(sandbox.gameOver),
    };
  }

  function step(action = 'NONE') {
    if (dead || won) return getState();

    const keyCode = ACTION_TO_KEYCODE[action] || 0;
    if (keyCode !== 0 && typeof keyDownListener === 'function') {
      keyDownListener({ keyCode });
    }

    virtualTime += STEP_MS;
    tick += 1;

    flushTimers();

    const cb = rafCb;
    rafCb = null;
    if (typeof cb === 'function') cb();

    // Track ghost eats via audio event emitted by upstream Ghost.die()
    for (let i = prevAudioLen; i < audioEvents.length; i++) {
      if (audioEvents[i].includes('pacman_eatghost')) ghostsEaten += 1;
    }
    prevAudioLen = audioEvents.length;

    // Strict zero-death arcade rule: terminate on FIRST life lost
    if (refs.pacman.lives < prevLives) {
      dead = true;
      deathTick = tick;
      endReason = 'death';
    } else if (sandbox.gameOver && refs.dots.length > 0) {
      dead = true;
      deathTick = tick;
      endReason = 'death';
    } else if (refs.dots.length === 0 && sandbox.playerScore >= targetScore) {
      won = true;
      endReason = 'maze_cleared';
    } else if (tick >= maxTicks) {
      endReason = 'tick_cap';
    }
    prevLives = refs.pacman.lives;

    return getState();
  }

  function hashState() {
    const pac = refs.pacman;
    const snap = {
      tick,
      score: sandbox.playerScore,
      dotsRemaining: refs.dots.length,
      pelletsRemaining: refs.pellets.length,
      ghostsEaten,
      ghostsScared: Boolean(sandbox.ghostsScared),
      showPath: Boolean(sandbox.showPath),
      lives: pac.lives,
      dead,
      deathTick,
      won,
      endReason,
      pac: [
        Math.round(pac.x * 1000) / 1000,
        Math.round(pac.y * 1000) / 1000,
        pac.direction.name,
      ],
      ghosts: refs.ghosts.map((g) => [
        Math.round(g.x * 1000) / 1000,
        Math.round(g.y * 1000) / 1000,
      ]),
    };
    return 'sha256:' + crypto.createHash('sha256').update(JSON.stringify(snap)).digest('hex');
  }

  return { getState, step, hashState };
}

module.exports = {
  UPSTREAM_DIR,
  COMMIT_SHA,
  GAME_ID,
  LEVEL_FILE,
  LEVEL_ID,
  TICK_RATE_HZ,
  STEP_MS,
  MAX_TICKS,
  INITIAL_LIVES,
  ACTION_TO_KEYCODE,
  createEnv,
};
