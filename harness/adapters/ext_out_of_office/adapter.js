'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const UPSTREAM_DIR = process.env.OUT_OF_OFFICE_DIR || '/tmp/open-tas-ext-batch7/out-of-office';
const SRC_DIR = path.join(UPSTREAM_DIR, 'src');
const PINNED_SHA = '85075a690e4096dbb7cdd37fc8fbe76ad53d6835';
const TICK_RATE_HZ = 60;
const SCREEN_W = 320;
const SCREEN_H = 180;
const WORLD_W = 2560;
const WORLD_H = 1440;

let cachedSource = null;

function loadConcatenatedSource() {
  if (cachedSource !== null) return cachedSource;
  const files = fs
    .readdirSync(SRC_DIR)
    .filter((f) => f.endsWith('.js'))
    .sort();
  const body = files
    .map((f) => fs.readFileSync(path.join(SRC_DIR, f), 'utf8'))
    .join('\n');

  // Expose internal handles via a single global object (mirrors tools/build.js --test).
  const bridge = `
;globalThis.__ooo = {
  tick,
  newGame,
  blink,
  take,
  setFire(v) { fire = v ? 1 : 0; },
  setMouse(x, y) { mx = x; my = y; },
  setKey(k, v) { K[k] = v ? 1 : 0; },
  clearKeys() { K.w = 0; K.a = 0; K.s = 0; K.d = 0; K.arrowup = 0; K.arrowdown = 0; K.arrowleft = 0; K.arrowright = 0; },
  setSeed(v) { seed = v; },
  getSeed() { return seed; },
  setDif(v) { dif = v; },
  setSel(v) { sel = v; },
  getState() {
    return {
      st,
      t,
      tm,
      dead,
      wave,
      waveT,
      kills,
      xp,
      nxt,
      lvl,
      bossK,
      combo,
      bestC,
      gry,
      bc,
      bl,
      wep,
      ammo,
      shards,
      mech,
      camX,
      camY,
      P: {
        x: P.x,
        y: P.y,
        hp: P.hp,
        mhp: P.mhp,
        an: P.an,
        inv: P.inv,
        spd: P.spd,
      },
      en: en.map((e) => ({ x: e.x, y: e.y, r: e.r, k: e.k, hp: e.hp })),
      eb: eb.map((b) => ({ x: b.x, y: b.y, vx: b.vx, vy: b.vy })),
      pu: pu.map((u) => ({ x: u.x, y: u.y, k: u.k })),
      we: we.map((w) => ({ x: w.x, y: w.y, hp: w.hp })),
      opts: opts.map((o) => o[0]),
    };
  },
  getMetrics() {
    return {
      st,
      t,
      tm,
      dead,
      wave,
      kills,
      lvl,
      xp: Math.round(xp),
      bosses: bossK,
      best_combo: bestC,
      enemies_alive: en.length,
      wells_alive: we.length,
      ash_pct: Math.round(gry * 100),
      player_hp: Math.round(P.hp * 100) / 100,
      player_mhp: P.mhp,
      player_x: Math.round(P.x * 100) / 100,
      player_y: Math.round(P.y * 100) / 100,
      prng_state: seed,
    };
  },
};
`;

  cachedSource = body + bridge;
  return cachedSource;
}

function makeNoopCtx() {
  const noop = () => {};
  return {
    fillStyle: '',
    strokeStyle: '',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    lineWidth: 1,
    imageSmoothingEnabled: false,
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    drawImage: noop,
    save: noop,
    restore: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    fill: noop,
    stroke: noop,
    setTransform: noop,
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    putImageData: noop,
  };
}

function makeCanvas(w = SCREEN_W, h = SCREEN_H) {
  const ctx = makeNoopCtx();
  return {
    width: w,
    height: h,
    style: {},
    getContext: () => ctx,
    addEventListener: () => {},
    setPointerCapture: () => {},
    requestFullscreen: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: SCREEN_W, height: SCREEN_H }),
    oncontextmenu: null,
  };
}

function formatAction({ w = 0, a = 0, s = 0, d = 0, fire = 0, blink = 0, mx = 160, my = 90 }) {
  const keys = [];
  if (w) keys.push('W');
  if (a) keys.push('A');
  if (s) keys.push('S');
  if (d) keys.push('D');
  if (fire) keys.push('F');
  if (blink) keys.push('B');
  if (keys.length === 0) return 'N';
  return `${keys.join(',')}@${Math.round(mx)},${Math.round(my)}`;
}

function createOutOfOfficeEnv({ seed = 42, dif = 1 } = {}) {
  const cv = makeCanvas(SCREEN_W, SCREEN_H);
  const sandbox = {
    console,
    Math,
    Uint8Array,
    Float32Array,
    Int32Array,
    Uint8ClampedArray,
    Array,
    Object,
    Number,
    String,
    Boolean,
    document: {
      getElementById: () => cv,
      createElement: () => makeCanvas(16, 16),
    },
    window: {},
    addEventListener: () => {},
    requestAnimationFrame: () => {},
    innerWidth: 1280,
    innerHeight: 720,
    localStorage: {},
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;

  const ctx = vm.createContext(sandbox);
  const script = new vm.Script(loadConcatenatedSource(), {
    filename: 'out-of-office-concat.js',
  });
  script.runInContext(ctx);

  const g = sandbox.__ooo;
  g.setSeed(seed);
  g.setDif(dif);
  g.newGame();

  let actionCount = 0;

  function applyAction(action) {
    if (action === 'N' || !action) {
      g.clearKeys();
      g.setFire(0);
      return;
    }
    if (action.startsWith('P:')) {
      const idx = parseInt(action.slice(2), 10) || 0;
      g.clearKeys();
      g.setFire(0);
      if (g.getState().st === 'perk') {
        g.setSel(idx);
        g.take();
      }
      return;
    }
    const [keyPart, aimPart] = action.split('@');
    const keys = new Set(keyPart ? keyPart.split(',') : []);
    g.clearKeys();
    g.setKey('w', keys.has('W'));
    g.setKey('a', keys.has('A'));
    g.setKey('s', keys.has('S'));
    g.setKey('d', keys.has('D'));
    g.setFire(keys.has('F'));
    if (aimPart) {
      const [mxStr, myStr] = aimPart.split(',');
      const mx = parseInt(mxStr, 10);
      const my = parseInt(myStr, 10);
      if (Number.isFinite(mx) && Number.isFinite(my)) {
        g.setMouse(mx, my);
      }
    }
    if (keys.has('B')) {
      g.blink();
    }
  }

  function step(action) {
    actionCount++;
    const stBefore = g.getState().st;
    if (stBefore === 'over') return false;

    if (action && action.startsWith('P:')) {
      applyAction(action);
      return g.getState().st !== 'over';
    }

    if (stBefore === 'perk') {
      // If a non-perk action is passed on a perk screen, advance tick() without changing selection.
      g.tick();
      return g.getState().st !== 'over';
    }

    applyAction(action);
    g.tick();
    return g.getState().st !== 'over';
  }

  function computeHash(actions) {
    const m = g.getMetrics();
    const h = crypto.createHash('sha256');
    h.update(
      JSON.stringify({
        game_id: 'ext_out_of_office',
        commit_sha: PINNED_SHA,
        seed,
        dif,
        actions,
        metrics: m,
      })
    );
    return h.digest('hex');
  }

  return {
    step,
    getState: () => g.getState(),
    getMetrics: () => ({ ...g.getMetrics(), actions_taken: actionCount }),
    computeHash,
  };
}

module.exports = {
  createOutOfOfficeEnv,
  formatAction,
  PINNED_SHA,
  TICK_RATE_HZ,
  SCREEN_W,
  SCREEN_H,
  WORLD_W,
  WORLD_H,
};
