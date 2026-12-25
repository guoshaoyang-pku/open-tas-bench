'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const UPSTREAM_DIR = '/tmp/open-tas-ext-batch16/asteroids-html5';
const COMMIT_SHA = 'ae7ac445c8a48292313e09a22f6def15c8a3d57e';
const GAME_ID = 'ext_js_asteroids';
const LEVEL_ID = 'arcade_survival_wave10_6000pts_0death';
const TICK_RATE_HZ = 40;
const STEP_MS = 25; // 1000 / 25 = 40 fps (<= 50 so upstream draw() steps every tick)
const BASE_EPOCH = 1700000000000;
const SHIP_RADIUS = 12;
const KILLS_PER_WAVE = 10;
const TARGET_SCORE = 6000;
const TARGET_WAVES = 10;
const MAX_TICKS = 1800;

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
    fillText: noop, strokeText: noop, measureText: () => ({ width: 0 }),
    setTransform: noop, lineWidth: 1, strokeStyle: '#FFF', fillStyle: '#000',
  };
}

function createEnv(seed = 42) {
  const rng = makeRng(seed);
  let virtualTime = BASE_EPOCH;

  function MockDate(...args) {
    if (args.length === 0) return new RealDate(virtualTime);
    return new RealDate(...args);
  }
  const RealDate = Date;
  MockDate.now = () => virtualTime;
  MockDate.parse = RealDate.parse;
  MockDate.UTC = RealDate.UTC;
  MockDate.prototype = RealDate.prototype;

  const ctx2d = makeNoopCtx();
  const canvasStub = {
    width: 1028,
    height: 768,
    offsetLeft: 0,
    offsetTop: 0,
    getContext: () => ctx2d,
    onmouseup: null,
    onmousemove: null,
    onmousedown: null,
    onkeydown: null,
    onkeyup: null,
  };
  const audioElStub = { firstChild: { src: '' }, duration: 0 };

  function MockAudio() {
    this.src = '';
    this.load = () => {};
    this.play = () => {};
  }

  let rafCb = null;
  const windowStub = {
    requestAnimationFrame: (cb) => { rafCb = cb; return 1; },
    setTimeout: () => 0,
    clearTimeout: () => {},
  };
  const documentStub = {
    getElementById: (id) => (id === 'canvas' ? canvasStub : audioElStub),
  };

  const sandbox = {
    window: windowStub,
    document: documentStub,
    Audio: MockAudio,
    Date: MockDate,
    Math: Object.create(Math, { random: { value: rng, writable: true, configurable: true } }),
    console,
    setTimeout: () => 0,
    clearTimeout: () => {},
    requestAnimFrame: (cb) => { rafCb = cb; return 1; },
  };
  sandbox.self = sandbox;

  const context = vm.createContext(sandbox);
  for (const rel of ['scripts/underscore.js', 'scripts/sounds.js', 'scripts/script.js']) {
    const code = fs.readFileSync(path.join(UPSTREAM_DIR, rel), 'utf8');
    vm.runInContext(code, context, { filename: rel });
  }

  // Track bullet-caused asteroid kills via Sounds.explosion() hook
  let score = 0;
  let kills = 0;
  let largeKills = 0;
  let smallKills = 0;
  let wavesCleared = 0;
  let shotsFired = 0;
  const counted = new WeakSet();

  const origExplosion = sandbox.Sounds.explosion;
  sandbox.Sounds.explosion = function () {
    const list = sandbox.Level.asteroids;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a.active && !counted.has(a)) {
        counted.add(a);
        kills += 1;
        if (a.size > 30) {
          score += 20;
          largeKills += 1;
        } else {
          score += 100;
          smallKills += 1;
        }
      }
    }
    const newWaves = Math.floor(kills / KILLS_PER_WAVE);
    if (newWaves > wavesCleared) {
      wavesCleared = newWaves;
      sandbox.OBJECTS = Math.min(12, 3 + wavesCleared);
    }
    return origExplosion.call(sandbox.Sounds);
  };

  const origPopp = sandbox.Sounds.popp;
  sandbox.Sounds.popp = function () {
    shotsFired += 1;
    return origPopp.call(sandbox.Sounds);
  };

  // Initialize unmodified upstream game
  sandbox.init();

  let tick = 0;
  let dead = false;
  let deathTick = null;
  let won = false;
  let endReason = 'running';

  function getState() {
    const ship = sandbox.Ship;
    const asteroids = sandbox.Level.asteroids.map((a) => ({
      x: a.x, y: a.y, dx: a.dx, dy: a.dy, size: a.size, size2: a.size2,
    }));
    return {
      tick,
      width: sandbox.WIDTH,
      height: sandbox.HEIGHT,
      ship: { x: ship.x, y: ship.y, dx: ship.dx, dy: ship.dy, alpha: ship.alpha, lastShot: ship.lastShot },
      asteroids,
      bullets: sandbox.Level.bullets.length,
      objectsTarget: sandbox.OBJECTS,
      score,
      kills,
      largeKills,
      smallKills,
      wavesCleared,
      shotsFired,
      dead,
      deathTick,
      won,
      endReason,
    };
  }

  function step(action) {
    if (dead || won) return getState();
    const [mouseX, mouseY, fire, thrust] = action;

    // Route inputs directly through unmodified upstream event handlers
    const mx = Number.isFinite(mouseX) ? Math.round(mouseX) : Math.round(sandbox.Ship.x + 1);
    const my = Number.isFinite(mouseY) ? Math.round(mouseY) : Math.round(sandbox.Ship.y);
    canvasStub.onmousemove({ clientX: mx, clientY: my });
    if (fire) {
      canvasStub.onmousedown({});
    } else {
      canvasStub.onmouseup();
    }
    if (thrust) {
      canvasStub.onkeydown({ keyCode: 87 }); // 'W'
    } else {
      canvasStub.onkeyup({});
    }

    virtualTime += STEP_MS;
    tick += 1;

    // Advance unmodified upstream frame loop
    const cb = rafCb;
    rafCb = null;
    if (typeof cb === 'function') cb();

    // Outer harness zero-death ship-asteroid collision check
    const ship = sandbox.Ship;
    const asteroids = sandbox.Level.asteroids;
    for (let i = 0; i < asteroids.length; i++) {
      const a = asteroids[i];
      if (!a.active) continue;
      const dist = Math.hypot(a.x - ship.x, a.y - ship.y);
      if (dist < a.size2 + SHIP_RADIUS) {
        dead = true;
        deathTick = tick;
        endReason = 'death';
        break;
      }
    }

    if (!dead && score >= TARGET_SCORE && wavesCleared >= TARGET_WAVES) {
      won = true;
      endReason = 'target_cleared';
    } else if (!dead && tick >= MAX_TICKS) {
      endReason = 'tick_cap';
    }

    return getState();
  }

  function hashState() {
    const ship = sandbox.Ship;
    const snap = {
      tick,
      score,
      kills,
      largeKills,
      smallKills,
      wavesCleared,
      shotsFired,
      dead,
      deathTick,
      won,
      endReason,
      ship: [
        Math.round(ship.x * 1000) / 1000,
        Math.round(ship.y * 1000) / 1000,
        Math.round(ship.dx * 1000) / 1000,
        Math.round(ship.dy * 1000) / 1000,
      ],
      asteroids: sandbox.Level.asteroids.map((a) => [
        Math.round(a.x * 100) / 100,
        Math.round(a.y * 100) / 100,
        Math.round(a.size * 100) / 100,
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
  LEVEL_ID,
  TICK_RATE_HZ,
  STEP_MS,
  SHIP_RADIUS,
  KILLS_PER_WAVE,
  TARGET_SCORE,
  TARGET_WAVES,
  MAX_TICKS,
  createEnv,
};
