'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const UPSTREAM_DIR = process.env.ONLY_ONE_DIR || '/tmp/open-tas-ext-batch8/only-one';
const BUNDLE_PATH = path.join(UPSTREAM_DIR, 'game.min.js');
const PINNED_SHA = '93fa08f5f725388f57a27f762704d524fc017969';
const TICK_RATE_HZ = 60;
const DELTA_MS = 1000 / TICK_RATE_HZ;
const WIDTH = 640;
const HEIGHT = 640;
const TOTAL_LEVELS = 5;
const TOTAL_ENEMIES_FULL_RUN = 48; // 3 + 5 + 5 + 15 + 20

let cachedSource = null;

function loadInstrumentedSource() {
  if (cachedSource !== null) return cachedSource;
  const raw = fs.readFileSync(BUNDLE_PATH, 'utf8');
  const marker = 've.start();';
  if (!raw.includes(marker)) {
    throw new Error('Could not locate Kontra gameLoop start marker in game.min.js');
  }

  // Inject a read-only telemetry bridge right before ve.start() without modifying any gameplay math.
  const bridge = `
;let __oo_kills = 0, __oo_damage_taken = 0, __oo_orig_wt = wt;
wt = function(e, t) {
  if (e === "hit") __oo_kills += 1;
  else if (e === "damage") __oo_damage_taken += 1;
  return __oo_orig_wt(e, t);
};
globalThis.__oo = {
  getState() {
    return {
      gameStop: T,
      level: v,
      hp: Y,
      maxHp: Ut,
      enemyCount: B,
      enemySpawnTime: Bt,
      archerChance: Ft,
      spawnTimer: st,
      kills: __oo_kills,
      damageTaken: __oo_damage_taken,
      player: { x: u.x, y: u.y, radius: u.radius, dx: u.dx || 0, dy: u.dy || 0 },
      sword: {
        x: U.x,
        y: U.y,
        rotation: U.rotation,
        isSwinging: U.isSwinging,
        time: U.time,
      },
      enemies: M.map((e) => ({
        x: e.x,
        y: e.y,
        width: e.width,
        height: e.height,
        speed: e.speed,
        isArcher: typeof e.throwArrow === "function",
        arrowTimer: typeof e.time === "number" ? e.time : 0,
      })),
      arrows: D.map((a) => ({
        x: a.x,
        y: a.y,
        rotation: a.rotation,
        width: a.width,
        height: a.height,
      })),
      pointer: { x: F.x, y: F.y },
    };
  },
  getMetrics() {
    return {
      level: v,
      levels_cleared: Math.min(v, ${TOTAL_LEVELS}),
      hp: Y,
      max_hp: Ut,
      enemies_remaining_in_level: B,
      enemies_alive: M.length,
      arrows_alive: D.length,
      kills: __oo_kills,
      damage_taken: __oo_damage_taken,
      game_stop: T,
      player_x: Math.round(u.x * 100) / 100,
      player_y: Math.round(u.y * 100) / 100,
    };
  },
};
`;

  cachedSource = raw.replace(marker, `${bridge}${marker}`);
  return cachedSource;
}

function makeMulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeEventTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx !== -1) list.splice(idx, 1);
    },
    dispatchEvent(evt) {
      const list = listeners.get(evt.type);
      if (!list) return;
      for (const fn of list.slice()) {
        fn(evt);
      }
    },
  };
}

function makeNoopCtx() {
  const noop = () => {};
  return {
    font: 'bold 20px monospace',
    textAlign: 'center',
    textBaseline: 'middle',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    shadowColor: '',
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    fillRect: noop,
    clearRect: noop,
    strokeRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    roundRect: noop,
    fill: noop,
    stroke: noop,
    fillText: noop,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    measureText: (txt) => ({
      width: String(txt || '').length * 10,
      fontBoundingBoxAscent: 16,
    }),
  };
}

function makeAudioContextStub() {
  return class AudioContext {
    constructor() {
      this.destination = {};
    }
    createBuffer(_ch, len) {
      const data = new Float32Array(len);
      return { getChannelData: () => data };
    }
    createBufferSource() {
      return { buffer: null, connect: () => {}, start: () => {} };
    }
  };
}

function formatAction({ w = 0, a = 0, s = 0, d = 0, space = 0, atk = 0, mx = 320, my = 320 }) {
  const keys = [];
  if (w) keys.push('W');
  if (a) keys.push('A');
  if (s) keys.push('S');
  if (d) keys.push('D');
  if (space) keys.push('SPACE');
  if (atk) keys.push('ATK');
  if (keys.length === 0) return 'N';
  if (keys.length === 1 && keys[0] === 'SPACE') return 'SPACE';
  return `${keys.join(',')}@${Math.round(mx)},${Math.round(my)}`;
}

function createOnlyOneEnv({ seed = 42 } = {}) {
  const rng = makeMulberry32(seed);
  const vmMath = Object.create(Math);
  vmMath.random = rng;

  let virtualNowMs = 0;
  let rafId = 1;
  const rafQueue = new Map();

  const winTarget = makeEventTarget();
  const docTarget = makeEventTarget();
  const canvasTarget = makeEventTarget();
  const noopCtx = makeNoopCtx();

  const canvas = {
    width: WIDTH,
    height: HEIGHT,
    style: {},
    parentNode: null,
    getContext: () => noopCtx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDTH, height: HEIGHT }),
    setAttribute: () => {},
    addEventListener: (t, fn) => canvasTarget.addEventListener(t, fn),
    removeEventListener: (t, fn) => canvasTarget.removeEventListener(t, fn),
    dispatchEvent: (e) => canvasTarget.dispatchEvent(e),
  };
  noopCtx.canvas = canvas;

  const sandbox = {
    console,
    Math: vmMath,
    Date: { now: () => virtualNowMs },
    performance: { now: () => virtualNowMs },
    Float32Array,
    Uint8Array,
    Int32Array,
    Array,
    Object,
    Number,
    String,
    Boolean,
    RegExp,
    Map,
    Set,
    Path2D: class Path2D {
      constructor() {}
    },
    AudioContext: makeAudioContextStub(),
    webkitAudioContext: makeAudioContextStub(),
    getComputedStyle: () => ({
      transform: 'none',
      borderLeftWidth: '0',
      borderTopWidth: '0',
      paddingLeft: '0',
      paddingTop: '0',
      getPropertyValue: () => '0',
    }),
    document: {
      body: { appendChild: () => {} },
      querySelector: (sel) => (sel === 'canvas' ? canvas : null),
      querySelectorAll: () => [canvas],
      getElementById: () => canvas,
      createElement: () => ({
        width: 0,
        height: 0,
        style: {},
        getContext: () => noopCtx,
        setAttribute: () => {},
        appendChild: () => {},
        remove: () => {},
        focus: () => {},
      }),
      addEventListener: (t, fn) => docTarget.addEventListener(t, fn),
      removeEventListener: (t, fn) => docTarget.removeEventListener(t, fn),
      dispatchEvent: (e) => docTarget.dispatchEvent(e),
    },
    addEventListener: (t, fn) => winTarget.addEventListener(t, fn),
    removeEventListener: (t, fn) => winTarget.removeEventListener(t, fn),
    dispatchEvent: (e) => winTarget.dispatchEvent(e),
    requestAnimationFrame(cb) {
      const id = rafId++;
      rafQueue.set(id, cb);
      return id;
    },
    cancelAnimationFrame(id) {
      rafQueue.delete(id);
    },
    innerWidth: WIDTH,
    innerHeight: HEIGHT,
    devicePixelRatio: 1,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;

  const ctx = vm.createContext(sandbox);
  const script = new vm.Script(loadInstrumentedSource(), { filename: 'only-one-game.min.js' });
  script.runInContext(ctx);

  // Sync Kontra GameLoop's initial last timestamp (tick 0).
  const g = sandbox.__oo;
  const heldKeys = new Set();
  let pointerDown = false;
  let lastMx = WIDTH / 2;
  let lastMy = HEIGHT / 2;
  let ticks = 0;
  let rngCalls = 0;

  // Wrap rng to track exact PRNG call count for auditability.
  vmMath.random = () => {
    rngCalls += 1;
    return rng();
  };

  const KEY_CODE_MAP = {
    W: 'KeyW',
    A: 'KeyA',
    S: 'KeyS',
    D: 'KeyD',
    SPACE: 'Space',
  };

  function emitKey(name, down) {
    const code = KEY_CODE_MAP[name];
    if (!code) return;
    if (down && heldKeys.has(name)) return;
    if (!down && !heldKeys.has(name)) return;
    if (down) heldKeys.add(name);
    else heldKeys.delete(name);
    const evt = {
      type: down ? 'keydown' : 'keyup',
      code,
      key: name === 'SPACE' ? ' ' : name.toLowerCase(),
      preventDefault: () => {},
      target: canvas,
    };
    winTarget.dispatchEvent(evt);
    docTarget.dispatchEvent(evt);
  }

  function emitPointer(mx, my, down) {
    const cx = Math.max(0, Math.min(WIDTH, mx));
    const cy = Math.max(0, Math.min(HEIGHT, my));
    if (cx !== lastMx || cy !== lastMy) {
      lastMx = cx;
      lastMy = cy;
      canvasTarget.dispatchEvent({
        type: 'mousemove',
        clientX: cx,
        clientY: cy,
        pageX: cx,
        pageY: cy,
        target: canvas,
        preventDefault: () => {},
      });
    }
    if (down && !pointerDown) {
      pointerDown = true;
      canvasTarget.dispatchEvent({
        type: 'mousedown',
        button: 0,
        clientX: cx,
        clientY: cy,
        pageX: cx,
        pageY: cy,
        target: canvas,
        preventDefault: () => {},
      });
    } else if (!down && pointerDown) {
      pointerDown = false;
      winTarget.dispatchEvent({
        type: 'mouseup',
        button: 0,
        clientX: cx,
        clientY: cy,
        pageX: cx,
        pageY: cy,
        target: canvas,
        preventDefault: () => {},
      });
      canvasTarget.dispatchEvent({
        type: 'mouseup',
        button: 0,
        clientX: cx,
        clientY: cy,
        pageX: cx,
        pageY: cy,
        target: canvas,
        preventDefault: () => {},
      });
    }
  }

  function applyAction(action) {
    if (!action || action === 'N') {
      for (const k of Array.from(heldKeys)) emitKey(k, false);
      emitPointer(lastMx, lastMy, false);
      return;
    }
    const [keyPart, aimPart] = action.split('@');
    const desired = new Set(keyPart ? keyPart.split(',') : []);
    for (const k of Object.keys(KEY_CODE_MAP)) {
      emitKey(k, desired.has(k));
    }
    let mx = lastMx;
    let my = lastMy;
    if (aimPart) {
      const [mxStr, myStr] = aimPart.split(',');
      const px = parseInt(mxStr, 10);
      const py = parseInt(myStr, 10);
      if (Number.isFinite(px) && Number.isFinite(py)) {
        mx = px;
        my = py;
      }
    }
    emitPointer(mx, my, desired.has('ATK'));
  }

  function step(action) {
    const before = g.getState();
    if (before.hp <= 0 || before.level >= TOTAL_LEVELS) {
      return false;
    }

    applyAction(action);
    ticks += 1;
    virtualNowMs += DELTA_MS;

    // Drain exactly one frame's worth of rAF callbacks.
    const callbacks = Array.from(rafQueue.values());
    rafQueue.clear();
    for (const cb of callbacks) {
      cb(virtualNowMs);
    }

    const after = g.getState();
    return after.hp > 0 && after.level < TOTAL_LEVELS;
  }

  function computeHash(actions) {
    const m = g.getMetrics();
    const h = crypto.createHash('sha256');
    h.update(
      JSON.stringify({
        game_id: 'ext_only_one',
        commit_sha: PINNED_SHA,
        seed,
        actions,
        metrics: { ...m, ticks, rng_calls: rngCalls },
      })
    );
    return h.digest('hex');
  }

  return {
    step,
    getState: () => g.getState(),
    getMetrics: () => ({
      ...g.getMetrics(),
      ticks,
      rng_calls: rngCalls,
      solved: g.getState().level >= TOTAL_LEVELS && g.getState().hp > 0,
    }),
    computeHash,
  };
}

module.exports = {
  createOnlyOneEnv,
  formatAction,
  PINNED_SHA,
  TICK_RATE_HZ,
  WIDTH,
  HEIGHT,
  TOTAL_LEVELS,
  TOTAL_ENEMIES_FULL_RUN,
};
