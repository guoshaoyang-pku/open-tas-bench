'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const DEFAULT_UPSTREAM_DIR = '/tmp/open-tas-ext-batch5/radius-raid';
const PINNED_SHA = '556f01b1fe8162d435729640e5e6c9e1d9363dc1';
const TICK_RATE_HZ = 60;
const EPOCH_MS = 1700000000000;

const UPSTREAM_SCRIPTS = [
  'js/util.js',
  'js/storage.js',
  'js/definitions.js',
  'js/audio.js',
  'js/text.js',
  'js/hero.js',
  'js/enemy.js',
  'js/bullet.js',
  'js/explosion.js',
  'js/powerup.js',
  'js/particle.js',
  'js/particleemitter.js',
  'js/textpop.js',
  'js/levelpop.js',
  'js/button.js',
  'js/game.js',
];

function createLcg(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function round6(v) {
  return Math.round(v * 1e6) / 1e6;
}

function createGradientStub() {
  return {
    addColorStop() {},
  };
}

function createCtxStub() {
  return {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    globalAlpha: 1,
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    rect() {},
    arc() {},
    fill() {},
    stroke() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    createRadialGradient: createGradientStub,
    createLinearGradient: createGradientStub,
    getImageData(_x, _y, w, h) {
      return { data: [], width: w, height: h };
    },
    putImageData() {},
  };
}

function createElementStub(id = '') {
  const ctx = createCtxStub();
  return {
    id,
    width: 800,
    height: 600,
    href: '',
    className: '',
    style: {},
    getContext() {
      return ctx;
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, width: this.width, height: this.height };
    },
    toDataURL() {
      return '';
    },
  };
}

function parseAction(token) {
  if (!token || token === 'N') {
    return { up: 0, down: 0, left: 0, right: 0, shoot: 0, mx: null, my: null };
  }
  const [keysPart, aimPart] = String(token).split('@');
  const flags = new Set((keysPart || '').split(',').filter(Boolean));
  let mx = null;
  let my = null;
  if (aimPart) {
    const [xs, ys] = aimPart.split(',');
    const px = Number(xs);
    const py = Number(ys);
    if (Number.isFinite(px) && Number.isFinite(py)) {
      mx = px;
      my = py;
    }
  }
  return {
    up: flags.has('U') ? 1 : 0,
    down: flags.has('D') ? 1 : 0,
    left: flags.has('L') ? 1 : 0,
    right: flags.has('R') ? 1 : 0,
    shoot: flags.has('S') ? 1 : 0,
    mx,
    my,
  };
}

function formatAction({ up = 0, down = 0, left = 0, right = 0, shoot = 0, mx = null, my = null }) {
  const flags = [];
  if (up) flags.push('U');
  if (down) flags.push('D');
  if (left) flags.push('L');
  if (right) flags.push('R');
  if (shoot) flags.push('S');
  if (flags.length === 0 && mx === null && my === null) return 'N';
  const k = flags.length ? flags.join(',') : 'N';
  if (mx !== null && my !== null) {
    return `${k}@${Math.round(mx)},${Math.round(my)}`;
  }
  return k;
}

function createRadiusRaidEnv({
  seed = 42,
  tickRateHz = TICK_RATE_HZ,
  upstreamDir = DEFAULT_UPSTREAM_DIR,
} = {}) {
  let nowMs = EPOCH_MS;
  let tick = 0;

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

  const elements = new Map();
  const documentStub = {
    documentElement: { className: '' },
    getElementById(id) {
      if (!elements.has(id)) {
        elements.set(id, createElementStub(id));
      }
      return elements.get(id);
    },
    createElement() {
      return createElementStub('');
    },
  };

  class FakeStorage {
    constructor() {
      this._store = new Map();
    }
    getItem(key) {
      return this._store.has(key) ? this._store.get(key) : null;
    }
    setItem(key, val) {
      this._store.set(String(key), String(val));
    }
    removeItem(key) {
      this._store.delete(key);
    }
  }

  class FakeAudio {
    constructor() {
      this.src = '';
      this.volume = 1;
    }
    play() {}
  }

  const winListeners = new Map();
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
    innerWidth: 800,
    innerHeight: 600,
    requestAnimationFrame: virtualRaf,
    requestAnimFrame: virtualRaf,
    cancelAnimationFrame: virtualCancelRaf,
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      if (!winListeners.has(type)) return;
      winListeners.set(type, winListeners.get(type).filter((h) => h !== fn));
    },
    confirm() {
      return false;
    },
    document: documentStub,
    Math: vmMath,
    Date: FakeDate,
  };

  const sandbox = {
    $: {},
    window: windowStub,
    document: documentStub,
    location: { href: '' },
    Storage: FakeStorage,
    localStorage: new FakeStorage(),
    Audio: FakeAudio,
    jsfxr: () => '',
    Math: vmMath,
    Date: FakeDate,
    requestAnimationFrame: virtualRaf,
    requestAnimFrame: virtualRaf,
    cancelAnimationFrame: virtualCancelRaf,
    setTimeout: () => 0,
    clearTimeout: () => {},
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
  for (const rel of UPSTREAM_SCRIPTS) {
    const code = fs.readFileSync(path.join(upstreamDir, rel), 'utf8');
    vm.runInContext(code, context, { filename: rel });
  }

  // Trigger window 'load' handlers to run $.init().
  const loadHandlers = winListeners.get('load') || [];
  for (const h of loadHandlers) h();

  // Start playing cleanly without menu button clicks, and anchor $.lt so $.dt === 1.
  const $ = sandbox.$;
  $.reset();
  $.setState('play');
  $.lt = nowMs;

  function applyAction(actionToken) {
    const act = typeof actionToken === 'string' ? parseAction(actionToken) : actionToken;
    $.keys.state.up = act.up ? 1 : 0;
    $.keys.state.down = act.down ? 1 : 0;
    $.keys.state.left = act.left ? 1 : 0;
    $.keys.state.right = act.right ? 1 : 0;
    $.mouse.down = act.shoot ? 1 : 0;
    if (act.mx !== null && act.my !== null) {
      $.mouse.ax = act.mx + $.screen.x + $.cOffset.left;
      $.mouse.ay = act.my + $.screen.y + $.cOffset.top;
      $.mousescreen();
    }
  }

  function step(actionToken = 'N') {
    applyAction(actionToken);
    tick += 1;
    nowMs = EPOCH_MS + tick * (1000 / tickRateHz);
    flushRaf();
    return $.state === 'play' && $.hero.life > 0;
  }

  function getState() {
    return {
      state: $.state,
      tick,
      score: $.score,
      kills: $.kills,
      level: $.level.current + 1,
      bullets_fired: $.bulletsFired,
      powerups_collected: $.powerupsCollected,
      hero: {
        x: $.hero.x,
        y: $.hero.y,
        vx: $.hero.vx,
        vy: $.hero.vy,
        life: $.hero.life,
        radius: $.hero.radius,
      },
      world: { width: $.ww, height: $.wh },
      enemies: $.enemies.map((e) => ({
        x: e.x,
        y: e.y,
        vx: e.vx || 0,
        vy: e.vy || 0,
        radius: e.radius,
        life: e.life,
        inView: Boolean(e.inView),
      })),
      powerups: $.powerups.map((p) => ({
        x: p.x,
        y: p.y,
        type: p.type,
      })),
    };
  }

  function getMetrics() {
    return {
      score: $.score,
      kills: $.kills,
      level: $.level.current + 1,
      bullets_fired: $.bulletsFired,
      powerups_collected: $.powerupsCollected,
      tick,
      game_state: $.state,
      hero_life: round6($.hero.life),
      hero_x: round6($.hero.x),
      hero_y: round6($.hero.y),
      enemies_alive: $.enemies.length,
    };
  }

  function computeHash(actionList) {
    const payload = {
      game_id: 'ext_radius_raid',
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
  parseAction,
  formatAction,
  createRadiusRaidEnv,
};
