'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const DEFAULT_UPSTREAM_DIR = '/tmp/open-tas-ext-batch11/javascript-delta';
const PINNED_SHA = 'ef19b22f9afe7f6054dae3fbf7dc8a4510725c88';
const TICK_RATE_HZ = 60;
const EPOCH_MS = 1700000000000;

const CLEAR_TARGET = {
  level_id: 'arcade_loop1_14waves_nodeath_10k',
  max_ticks: 9000,
  require_waves_cleared: 14,
  require_min_score: 10000,
  require_lives_remaining: 3,
  description: 'Complete full 14-wave arcade loop (162 aliens, rock hazards on waves 1/2/7/10/13) with score >= 10,000 (100+ kills) and 0 deaths (3 lives remaining) within 9,000 ticks @ 60 Hz.',
};

// Deterministic 32-bit LCG (Numerical Recipes parameters)
function makeLcg(seed) {
  let state = (seed >>> 0) || 1;
  return function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function makeStubCtx() {
  return {
    save() {},
    restore() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    stroke() {},
    fill() {},
    drawImage() {},
    fillStyle: '#000',
    strokeStyle: '#000',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
  };
}

function makeStubElement(tagOrId) {
  const listeners = new Map();
  const classes = new Set();
  const el = {
    id: String(tagOrId || ''),
    tagName: String(tagOrId || 'div').toUpperCase(),
    className: '',
    innerHTML: '',
    textContent: '',
    width: 1024,
    height: 768,
    style: { display: '', visibility: '', opacity: '1' },
    _src: '',
    hide() { this.style.display = 'none'; return this; },
    show() { this.style.display = ''; return this; },
    showIf(cond) { this.style.display = cond ? '' : 'none'; return this; },
    fadein() { this.style.display = ''; this.style.opacity = '1'; return this; },
    fadeout() { this.style.display = 'none'; this.style.opacity = '0'; return this; },
    update(val) { this.innerHTML = String(val); return this; },
    setClassName(cn) {
      classes.clear();
      String(cn || '').split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
      this.className = Array.from(classes).join(' ');
      return this;
    },
    addClassName(cn) {
      classes.add(cn);
      this.className = Array.from(classes).join(' ');
      return this;
    },
    removeClassName(cn) {
      classes.delete(cn);
      this.className = Array.from(classes).join(' ');
      return this;
    },
    toggleClassName(cn, cond) {
      if (cond) classes.add(cn);
      else classes.delete(cn);
      this.className = Array.from(classes).join(' ');
      return this;
    },
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, []);
      listeners.get(event).push(fn);
      return this;
    },
    emit(event, evObj) {
      const fns = listeners.get(event) || [];
      for (const fn of fns) fn(evObj || {});
    },
    addEventListener(event, fn) { return this.on(event, fn); },
    removeEventListener() {},
    appendChild(c) { return c; },
    getContext() { return makeStubCtx(); },
  };
  Object.defineProperty(el, 'src', {
    get() { return el._src; },
    set(v) {
      el._src = v;
      // Trigger image load synchronously via virtual micro-callback inside Resource loader
      const fns = listeners.get('load') || [];
      for (const fn of fns) fn({});
    },
  });
  return el;
}

function loadUpstreamCode(upstreamDir = DEFAULT_UPSTREAM_DIR) {
  return {
    stateMachine: fs.readFileSync(path.join(upstreamDir, 'js/vendor/state-machine.js'), 'utf8'),
    pubsub: fs.readFileSync(path.join(upstreamDir, 'js/vendor/pubsub.js'), 'utf8'),
    base: fs.readFileSync(path.join(upstreamDir, 'js/game/base.js'), 'utf8'),
    canvas: fs.readFileSync(path.join(upstreamDir, 'js/game/canvas.js'), 'utf8'),
    key: fs.readFileSync(path.join(upstreamDir, 'js/game/key.js'), 'utf8'),
    math: fs.readFileSync(path.join(upstreamDir, 'js/game/math.js'), 'utf8'),
    pool: fs.readFileSync(path.join(upstreamDir, 'js/game/pool.js'), 'utf8'),
    game: fs.readFileSync(path.join(upstreamDir, 'js/game/game.js'), 'utf8'),
    delta: fs.readFileSync(path.join(upstreamDir, 'js/delta.js'), 'utf8'),
  };
}

function parseActionToken(token) {
  const t = String(token || 'N').toUpperCase();
  return {
    up: t.includes('U'),
    down: t.includes('D'),
    left: t.includes('L'),
    right: t.includes('R'),
    fire: t.includes('F'),
  };
}

function createDeltaEnv({
  seed = 42,
  tickRateHz = TICK_RATE_HZ,
  upstreamDir = DEFAULT_UPSTREAM_DIR,
} = {}) {
  const code = loadUpstreamCode(upstreamDir);
  const dtSec = 1 / tickRateHz;
  const dtMs = 1000 / tickRateHz;
  let nowMs = EPOCH_MS;

  // Virtual timer & rAF queues (zero wall-clock dependency)
  let nextTimerId = 1;
  const timers = new Map();
  function virtualSetTimeout(fn, delayMs) {
    const id = nextTimerId++;
    timers.set(id, { id, dueMs: nowMs + Math.max(0, Number(delayMs) || 0), fn });
    return id;
  }
  function virtualClearTimeout(id) {
    timers.delete(id);
  }
  function flushTimers() {
    const due = [];
    for (const t of timers.values()) {
      if (t.dueMs <= nowMs) due.push(t);
    }
    due.sort((a, b) => a.dueMs - b.dueMs || a.id - b.id);
    for (const t of due) {
      if (timers.has(t.id)) {
        timers.delete(t.id);
        t.fn();
      }
    }
  }

  let rafCallback = null;
  function virtualRaf(cb) {
    rafCallback = cb;
    return 1;
  }
  function virtualCancelRaf() {
    rafCallback = null;
  }

  const elements = new Map();
  function getEl(idOrObj) {
    if (typeof idOrObj === 'object' && idOrObj !== null) {
      return makeStubElement(idOrObj.tag || 'div');
    }
    const key = String(idOrObj);
    if (!elements.has(key)) elements.set(key, makeStubElement(key));
    return elements.get(key);
  }

  const docListeners = new Map();
  const documentStub = {
    body: getEl('body'),
    getElementById: (id) => getEl(id),
    createElement: (tag) => makeStubElement(tag),
    addEventListener(ev, fn) {
      if (!docListeners.has(ev)) docListeners.set(ev, []);
      docListeners.get(ev).push(fn);
    },
    removeEventListener() {},
  };

  function StubAudioFX(name, opts, onload) {
    if (typeof onload === 'function') onload();
    return { play() {}, stop() {} };
  }
  StubAudioFX.mute = true;

  class StubFPSMeter {
    tickStart() {}
    tick() {}
  }

  const sandbox = {
    console: { log() {}, warn() {}, error() {} },
    navigator: { userAgent: 'Mozilla/5.0 headless node-vm' },
    HTMLElement: function HTMLElement() {},
    Event: function Event() {},
    XMLHttpRequest: function XMLHttpRequest() {},
    localStorage: { mute: true },
    document: documentStub,
    AudioFX: StubAudioFX,
    FPSMeter: StubFPSMeter,
    $: getEl,
    $$: (sel) => [getEl(sel)],
    setTimeout: virtualSetTimeout,
    clearTimeout: virtualClearTimeout,
    requestAnimationFrame: virtualRaf,
    cancelAnimationFrame: virtualCancelRaf,
    performance: { now: () => nowMs - EPOCH_MS },
  };
  sandbox.window = sandbox;

  const ctx = vm.createContext(sandbox);

  // Replace Math.random & Date strictly inside the VM realm so native prototypes stay intact
  sandbox.__lcg = makeLcg(seed);
  sandbox.__getNow = () => nowMs;
  vm.runInContext(`
    Math.random = __lcg;
    const __OrigDate = Date;
    function VirtualDate(...args) {
      if (!(this instanceof VirtualDate)) return new VirtualDate(...args).toString();
      if (args.length === 0) return new __OrigDate(__getNow());
      return new __OrigDate(...args);
    }
    VirtualDate.now = () => __getNow();
    VirtualDate.UTC = __OrigDate.UTC;
    VirtualDate.parse = __OrigDate.parse;
    VirtualDate.prototype = __OrigDate.prototype;
    Date = VirtualDate;
  `, ctx);

  // Load unmodified upstream files in exact browser order
  vm.runInContext(code.stateMachine, ctx, { filename: 'js/vendor/state-machine.js' });
  vm.runInContext(code.pubsub, ctx, { filename: 'js/vendor/pubsub.js' });
  vm.runInContext(code.base, ctx, { filename: 'js/game/base.js' });
  vm.runInContext(code.game, ctx, { filename: 'js/game/game.js' });
  vm.runInContext(code.canvas, ctx, { filename: 'js/game/canvas.js' });
  vm.runInContext(code.key, ctx, { filename: 'js/game/key.js' });
  vm.runInContext(code.math, ctx, { filename: 'js/game/math.js' });
  vm.runInContext(code.pool, ctx, { filename: 'js/game/pool.js' });
  vm.runInContext(code.delta, ctx, { filename: 'js/delta.js' });

  // Override Game.run loop driver after loading? No—we already called Delta() which called Game.run!
  // Let's initialize Delta() and advance deterministically via virtual time + engine.update(dtSec).
  vm.runInContext('Delta();', ctx);

  // Advance booting -> title (images & sounds loaded synchronously in stubs)
  // Trigger start (SPACE up in title state) and flush 2000ms preparing phase deterministically
  if (sandbox.engine.isTitle()) {
    sandbox.engine.start();
  }
  const prepTicks = Math.ceil(2000 / dtMs);
  for (let i = 0; i < prepTicks; i++) {
    nowMs += dtMs;
    flushTimers();
    if (sandbox.engine.isPreparing()) {
      sandbox.engine.update(dtSec);
    }
  }
  if (!sandbox.engine.isPlaying()) {
    throw new Error(`Expected engine state 'playing' after prepare, got '${sandbox.engine.current}'`);
  }

  let tick = 0;
  let prevWave = sandbox.aliens.index;
  let waveLoops = 0;
  let maxWaveReached = sandbox.aliens.index;
  let totalWavesCleared = 0;
  let prevLives = sandbox.player.lives;
  let firstDeathTick = null;
  const deathTicks = [];
  let maxBulletsEnemySeen = 0;
  let maxAliensSeen = 0;

  function applyAction(token) {
    const a = parseActionToken(token);
    const p = sandbox.player;
    p.movingUp = a.up;
    p.movingDown = a.down;
    p.movingLeft = a.left;
    p.movingRight = a.right;
    p.firing = a.fire;
  }

  function step(actionToken = 'N') {
    applyAction(actionToken);
    nowMs += dtMs;
    flushTimers();
    if (sandbox.engine.isPlaying()) {
      sandbox.engine.update(dtSec);
    }
    tick++;

    // Track wave progression & loops
    const curWave = sandbox.aliens.index;
    const numWaves = sandbox.cfg.aliens.length;
    if (curWave !== prevWave) {
      if (curWave === 0 && prevWave === numWaves - 1) {
        waveLoops++;
        totalWavesCleared++;
      } else if (curWave > prevWave) {
        totalWavesCleared += (curWave - prevWave);
      }
      if (curWave > maxWaveReached) maxWaveReached = curWave;
      prevWave = curWave;
    }

    // Track deaths
    const curLives = sandbox.player.lives;
    if (curLives < prevLives) {
      if (firstDeathTick === null) firstDeathTick = tick;
      deathTicks.push(tick);
      prevLives = curLives;
    }

    // Track bullet/alien density metrics
    const bPool = sandbox.bullets.pool;
    const allocated = bPool ? bPool.allocated() : 0;
    let enemyBullets = 0;
    for (let i = 0; i < allocated; i++) {
      if (!bPool.store[i].player) enemyBullets++;
    }
    if (enemyBullets > maxBulletsEnemySeen) maxBulletsEnemySeen = enemyBullets;

    let liveAliens = 0;
    for (let i = 0; i < sandbox.aliens.aliens.length; i++) {
      const al = sandbox.aliens.aliens[i];
      if (!al.dead && !al.escaped && !al.pending) liveAliens++;
    }
    if (liveAliens > maxAliensSeen) maxAliensSeen = liveAliens;

    return getState();
  }

  function getBullets() {
    const out = [];
    const bPool = sandbox.bullets.pool;
    if (!bPool) return out;
    const n = bPool.allocated();
    for (let i = 0; i < n; i++) {
      const b = bPool.store[i];
      out.push({
        player: !!b.player,
        x: b.x,
        y: b.y,
        size: b.size,
        speed: b.speed,
      });
    }
    return out;
  }

  function getAliens() {
    const out = [];
    for (let i = 0; i < sandbox.aliens.aliens.length; i++) {
      const a = sandbox.aliens.aliens[i];
      if (!a.dead && !a.escaped && !a.pending) {
        out.push({ x: a.x, y: a.y, w: a.w, h: a.h, dx: a.dx, dy: a.dy });
      }
    }
    return out;
  }

  function getRocks() {
    const out = [];
    for (let i = 0; i < sandbox.rocks.rocks.length; i++) {
      const r = sandbox.rocks.rocks[i];
      if (r.enabled && r.x + r.w >= 0 && r.x <= 1024) {
        out.push({
          top: !!r.top,
          x: r.x,
          y: r.y,
          w: r.w,
          h: r.h,
          dx: r.dx,
          hx: r.hitbox ? r.hitbox.x : 16,
          hy: r.hitbox ? r.hitbox.y : 32,
        });
      }
    }
    return out;
  }

  function getState() {
    const p = sandbox.player;
    const wave = sandbox.cfg.aliens[sandbox.aliens.index];
    const solved = (
      waveLoops >= 1 &&
      p.score >= CLEAR_TARGET.require_min_score &&
      p.lives === CLEAR_TARGET.require_lives_remaining &&
      firstDeathTick === null
    );
    const gameOver = sandbox.engine.isTitle() || (p.lives === 0 && p.dead);
    return {
      tick,
      engineState: sandbox.engine.current,
      score: p.score,
      kills: Math.floor(p.score / 100),
      lives: p.lives,
      dead: !!p.dead,
      gameOver,
      solved,
      waveIndex: sandbox.aliens.index,
      waveLoops,
      totalWavesCleared,
      maxWaveReached,
      rocksEnabled: !!wave.rocks,
      firstDeathTick,
      deathTicks: deathTicks.slice(),
      maxBulletsEnemySeen,
      maxAliensSeen,
      player: {
        x: p.x,
        y: p.y,
        w: p.w,
        h: p.h,
        dx: p.dx,
        dy: p.dy,
        minx: p.minx,
        maxx: p.maxx,
        miny: p.miny,
        maxy: p.maxy,
        cooldown: p.cooldown || 0,
      },
      bullets: getBullets(),
      aliens: getAliens(),
      rocks: getRocks(),
    };
  }

  function stateDigest() {
    const s = getState();
    const payload = JSON.stringify({
      tick: s.tick,
      engineState: s.engineState,
      score: s.score,
      lives: s.lives,
      dead: s.dead,
      waveIndex: s.waveIndex,
      waveLoops: s.waveLoops,
      totalWavesCleared: s.totalWavesCleared,
      firstDeathTick: s.firstDeathTick,
      px: Math.round(s.player.x * 1e6),
      py: Math.round(s.player.y * 1e6),
      numBullets: s.bullets.length,
      numAliens: s.aliens.length,
      numRocks: s.rocks.length,
    });
    return 'sha256:' + crypto.createHash('sha256').update(payload).digest('hex');
  }

  return {
    step,
    getState,
    stateDigest,
    sandbox,
    CLEAR_TARGET,
    PINNED_SHA,
  };
}

module.exports = {
  createDeltaEnv,
  parseActionToken,
  CLEAR_TARGET,
  DEFAULT_UPSTREAM_DIR,
  PINNED_SHA,
  TICK_RATE_HZ,
};
