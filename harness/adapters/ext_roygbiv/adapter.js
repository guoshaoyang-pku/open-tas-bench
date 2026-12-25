'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const UPSTREAM_DIR = '/tmp/open-tas-ext-batch13/roygbiv';
const UPSTREAM_HTML = path.join(UPSTREAM_DIR, 'src/index-80.html');
const PINNED_SHA = '21f7817c41045a93187375176d0a4f9f3050055b';
const TICK_RATE_HZ = 60;
const DT_MS = 1000 / TICK_RATE_HZ;
const VIEWPORT_W = 1280;
const VIEWPORT_H = 720;

const CLEAR_TARGET = {
  level_id: 'full_spectrum_boss_perfect_speed150',
  description:
    'Unlock all 7 bands, defeat the 7-phase boss (mode==="win"), achieve >=100 kills with 0 hits taken (UNTOUCHED_ARCH + PERFECT_PRISM) within 150 s (9000 ticks @ 60 Hz, SPEED_OF_LIGHT).',
  max_ticks: 9000,
  min_kills: 100,
  require_boss_defeated: true,
  require_zero_hits: true,
  require_full_lit: true,
};

function makeSeededRandom(seed) {
  let state = (seed >>> 0) || 1;
  return function seededRandom() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function loadUpstreamScript() {
  const html = fs.readFileSync(UPSTREAM_HTML, 'utf8');
  const match = html.match(/<script>([\s\S]*)<\/script>/);
  if (!match) {
    throw new Error(`Could not extract <script> from ${UPSTREAM_HTML}`);
  }
  return match[1];
}

let cachedScript = null;
function getUpstreamScript() {
  if (cachedScript === null) cachedScript = loadUpstreamScript();
  return cachedScript;
}

function makeCanvasStub(width, height) {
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
    get() {
      return this._f;
    },
    set(v) {
      // Match Safari normalization exercised by upstream test/harness.js
      this._f = String(v).replace(/^bold /, '700 ');
    },
  });
  const noopMethods = [
    'save', 'restore', 'translate', 'scale', 'rotate', 'beginPath', 'arc',
    'arcTo', 'moveTo', 'lineTo', 'closePath', 'fill', 'stroke', 'fillRect',
    'clearRect', 'drawImage', 'clip', 'ellipse', 'rect', 'quadraticCurveTo',
    'bezierCurveTo', 'setTransform', 'strokeRect', 'setLineDash', 'fillText',
    'strokeText',
  ];
  for (const m of noopMethods) {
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
      getContext() {
        return new CanvasContext2D();
      },
      addEventListener(type, fn) {
        if (!listeners[type]) listeners[type] = [];
        listeners[type].push(fn);
      },
      getBoundingClientRect() {
        return { width, height, left: 0, top: 0 };
      },
    };
  }

  return { makeElement };
}

function parseAction(token) {
  const t = String(token || 'N').trim().toUpperCase();
  const keys = new Set();
  if (t === '1' || t === '2' || t === '3') {
    keys.add(t);
    return keys;
  }
  if (t.includes('U')) keys.add('w');
  if (t.includes('D')) keys.add('s');
  if (t.includes('L')) keys.add('a');
  if (t.includes('R')) keys.add('d');
  if (t.includes('1')) keys.add('1');
  if (t.includes('2')) keys.add('2');
  if (t.includes('3')) keys.add('3');
  return keys;
}

const MOVE_KEYS = ['w', 's', 'a', 'd'];

function createRoygbivEnv(options = {}) {
  const seed = options.seed !== undefined ? options.seed : 42;
  const maxTicks = options.maxTicks !== undefined ? options.maxTicks : CLEAR_TARGET.max_ticks;

  const { makeElement } = makeCanvasStub(VIEWPORT_W, VIEWPORT_H);
  const windowListeners = {};
  const rafQueue = [];
  let nextRafId = 1;
  let virtualTimeMs = 0;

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
    setInterval() {
      return 0;
    },
    clearInterval() {},
    setTimeout() {
      return 0;
    },
    clearTimeout() {},
    AudioContext: function () {
      throw new Error('no audio');
    },
    webkitAudioContext: function () {
      throw new Error('no audio');
    },
    console,
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;

  const context = vm.createContext(sandbox);
  // Seed Math.random inside the VM realm before loading upstream script
  const seededRng = makeSeededRandom(seed);
  vm.runInContext(
    '(function(rng){ Math.random = rng; })',
    context
  )(seededRng);

  const exportTail = `
;globalThis.__ROYGBIV__ = {
  getState: function() {
    return {
      mode: mode,
      T: T,
      kills: kills,
      lvl: lvl,
      lit: lit,
      xp: xp,
      need: need,
      regenT: regenT,
      AW: AW,
      AH: AH,
      W: W,
      H: H,
      camX: camX,
      camY: camY,
      P: { x: P.x, y: P.y, r: P.r, vx: P.vx, vy: P.vy, ifr: P.ifr, fireCd: P.fireCd, ang: P.ang },
      S: { spd: S.spd, cd: S.cd, pel: S.pel, rng: S.rng, dmg: S.dmg, mag: S.mag },
      slot: slot.slice(),
      cards: cards.slice(),
      entsCount: ents.length,
      ents: ents.map(function(e){ return { t: e.t, x: e.x, y: e.y, hp: e.hp, r: e.r, st: e.st, sh: e.sh }; }),
      heartsCount: hearts.length,
      hearts: hearts.map(function(h){ return { x: h.x, y: h.y, vx: h.vx, vy: h.vy, l: h.l }; }),
      dropsCount: drops.length,
      drops: drops.map(function(d){ return { x: d.x, y: d.y, l: d.l }; }),
      shotsCount: shots.length,
      bossSpawnT: bossSpawnT,
      boss: boss ? { x: boss.x, y: boss.y, hp: boss.hp, mhp: boss.mhp, r: boss.r, phase: boss.phase, mode: boss.mode } : null,
      wdHit: wdHit,
      achievements: Object.keys(wdG),
      UP: UP.map(function(u){ return u[0]; }),
    };
  },
  startGame: function() { start(); },
  isUp: function() { return mode === 'up'; },
};`;

  vm.runInContext(getUpstreamScript() + exportTail, context, {
    filename: 'roygbiv/src/index-80.html',
  });

  const api = sandbox.__ROYGBIV__;
  if (!api) {
    throw new Error('Failed to expose __ROYGBIV__ API inside VM');
  }

  function emitKey(type, key) {
    const list = windowListeners[type] || [];
    const ev = { key, preventDefault() {} };
    for (const fn of list) fn(ev);
  }

  const heldKeys = new Set();
  function applyAction(token) {
    const wanted = parseAction(token);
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

  function flushRaf(timestampMs) {
    const batch = rafQueue.splice(0, rafQueue.length);
    for (const item of batch) {
      item.fn(timestampMs);
    }
  }

  // Transition directly from title -> play (tick 0 is live combat tick 0)
  api.startGame();
  let tick = 0;
  let prevLit = api.getState().lit;
  let prevLvl = api.getState().lvl;
  let prevMode = api.getState().mode;

  const stats = {
    hit_ticks: [],
    first_death_tick: null,
    band_unlock_ticks: { 1: 0 },
    max_enemies_on_screen: 0,
    max_hearts_on_screen: 0,
    max_lvl: 1,
    boss_spawn_tick: null,
    boss_max_phase: 0,
    boss_min_hp: null,
    boss_defeated: false,
    upgrades_picked: [],
  };

  function getState() {
    return api.getState();
  }

  function recordStats(st) {
    if (st.entsCount > stats.max_enemies_on_screen) {
      stats.max_enemies_on_screen = st.entsCount;
    }
    if (st.heartsCount > stats.max_hearts_on_screen) {
      stats.max_hearts_on_screen = st.heartsCount;
    }
    if (st.lvl > stats.max_lvl) {
      stats.max_lvl = st.lvl;
    }
    if (st.lvl > prevLvl) {
      stats.band_unlock_ticks[st.lvl] = tick;
      const pickedId = st.slot[st.lvl - 1];
      if (pickedId >= 0 && st.UP[pickedId]) {
        stats.upgrades_picked.push(st.UP[pickedId]);
      }
    }
    if (st.lit < prevLit) {
      stats.hit_ticks.push(tick);
    } else if (st.mode === 'dead' && prevMode !== 'dead') {
      stats.hit_ticks.push(tick);
      stats.first_death_tick = tick;
    }
    if (st.boss) {
      if (stats.boss_spawn_tick === null) stats.boss_spawn_tick = tick;
      if (st.boss.phase > stats.boss_max_phase) stats.boss_max_phase = st.boss.phase;
      if (stats.boss_min_hp === null || st.boss.hp < stats.boss_min_hp) {
        stats.boss_min_hp = st.boss.hp;
      }
    }
    if (st.mode === 'win') {
      stats.boss_defeated = true;
      stats.boss_min_hp = 0;
    }
    prevLit = st.lit;
    prevLvl = st.lvl;
    prevMode = st.mode;
  }

  function step(actionToken) {
    applyAction(actionToken);
    virtualTimeMs += DT_MS;
    flushRaf(virtualTimeMs);
    tick++;
    const st = api.getState();
    recordStats(st);
    return st;
  }

  function isDone() {
    const st = api.getState();
    return st.mode === 'dead' || st.mode === 'win' || tick >= maxTicks;
  }

  function isSolved(st) {
    return (
      st.mode === 'win' &&
      st.kills >= CLEAR_TARGET.min_kills &&
      stats.hit_ticks.length === 0 &&
      st.wdHit === 0 &&
      st.lit >= 7 &&
      tick <= CLEAR_TARGET.max_ticks
    );
  }

  function computeHash(actions, finalState) {
    const h = crypto.createHash('sha256');
    h.update(
      JSON.stringify({
        pin: PINNED_SHA,
        seed,
        tick_rate_hz: TICK_RATE_HZ,
        actions,
        ticks: tick,
        mode: finalState.mode,
        T: Number(finalState.T.toFixed(6)),
        kills: finalState.kills,
        lvl: finalState.lvl,
        lit: finalState.lit,
        px: Number(finalState.P.x.toFixed(3)),
        py: Number(finalState.P.y.toFixed(3)),
        slot: finalState.slot,
        hit_ticks: stats.hit_ticks,
        first_death_tick: stats.first_death_tick,
        boss_spawn_tick: stats.boss_spawn_tick,
        boss_max_phase: stats.boss_max_phase,
        boss_min_hp: stats.boss_min_hp === null ? null : Number(stats.boss_min_hp.toFixed(3)),
        achievements: finalState.achievements,
      })
    );
    return 'sha256:' + h.digest('hex');
  }

  function getSummary(actions) {
    const st = api.getState();
    const solved = isSolved(st);
    return {
      ticks: tick,
      mode: st.mode,
      time_s: Number(st.T.toFixed(3)),
      kills: st.kills,
      score: st.kills,
      lvl: st.lvl,
      max_lvl: stats.max_lvl,
      lit: st.lit,
      hits_taken: stats.hit_ticks.length,
      hit_ticks: stats.hit_ticks,
      first_death_tick: stats.first_death_tick,
      band_unlock_ticks: stats.band_unlock_ticks,
      upgrades_picked: stats.upgrades_picked,
      max_enemies_on_screen: stats.max_enemies_on_screen,
      max_hearts_on_screen: stats.max_hearts_on_screen,
      boss_spawn_tick: stats.boss_spawn_tick,
      boss_max_phase: stats.boss_max_phase,
      boss_min_hp: stats.boss_min_hp === null ? null : Number(stats.boss_min_hp.toFixed(2)),
      boss_defeated: stats.boss_defeated,
      achievements: st.achievements,
      solved,
      determinism_hash: computeHash(actions, st),
    };
  }

  return {
    getState,
    step,
    isDone,
    getSummary,
  };
}

module.exports = {
  createRoygbivEnv,
  CLEAR_TARGET,
  PINNED_SHA,
  TICK_RATE_HZ,
  UPSTREAM_HTML,
};
