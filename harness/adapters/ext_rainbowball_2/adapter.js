'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const DEFAULT_UPSTREAM_DIR = '/tmp/open-tas-ext-batch7/rainbowball-2';
const PINNED_SHA = 'c206d73c1282f97bd2804a4bee883038c26e8595';
const TICK_RATE_HZ = 60;
const MAX_MATCH_TICKS = 16000;
const VIRTUAL_WIDTH = 200;
const VIRTUAL_HEIGHT = 300;

function loadUpstreamBundle(upstreamDir = DEFAULT_UPSTREAM_DIR) {
  const srcDir = path.join(upstreamDir, 'src');
  const files = fs
    .readdirSync(srcDir)
    .filter((f) => f.endsWith('.js'))
    .sort();
  if (files.length === 0) {
    throw new Error(`No JS source files found in ${srcDir}`);
  }
  const parts = files.map((f) => `// --- ${f} ---\n` + fs.readFileSync(path.join(srcDir, f), 'utf8'));
  parts.push(`
globalThis.__rb = {
  setSeed(v) { seed = v | 0; },
  getSeed() { return seed; },
  startMatch() {
    lit = 1;
    mute = 1;
    tutSeen = 1;
    tipI = -1;
    menu();
    tutSeen = 1;
    tipI = -1;
  },
  setKeys(l, r, u, d, a, b) {
    K.arrowleft = l ? 1 : 0;
    K.arrowright = r ? 1 : 0;
    K.arrowup = u ? 1 : 0;
    K.arrowdown = d ? 1 : 0;
    K[' '] = a ? 1 : 0;
    K.r = b ? 1 : 0;
    act = a ? 1 : 0;
    bowBtn = b ? 1 : 0;
  },
  tick() { tick(); },
  getState() {
    return {
      st,
      t,
      phase,
      clock,
      seed,
      sc: [sc[0], sc[1]],
      gls,
      money,
      wins,
      held,
      div,
      mIn,
      sd,
      meter,
      hstop,
      specT,
      specTeam,
      hurt: hurt ? { x: hurt.x, y: hurt.y, ph: hurt.ph, pTeam: hurt.p ? hurt.p.t : -1 } : null,
      arena: { n: AR.n, len: AR.len, gw: AR.gw, zap: !!AR.zap, move: !!AR.move, ice: !!AR.ice, sky: !!AR.sky },
      bounds: { FL, FR, FT, FB, CX, GX0, GX1 },
      bank: bank.slice(),
      bows: bows.length,
      ghs: ghs.length,
      ball: {
        x: ball.x, y: ball.y, vx: ball.vx, vy: ball.vy, z: ball.z, vz: ball.vz,
        cd: ball.cd, last: ball.last, ride: ball.ride,
        ownTeam: ball.own ? ball.own.t : -1,
        ownIdx: ball.own ? pl.indexOf(ball.own) : -1,
      },
      hero: hero ? {
        idx: pl.indexOf(hero),
        x: hero.x, y: hero.y, vx: hero.vx, vy: hero.vy,
        ang: hero.ang, cool: hero.cool, bcd: hero.bcd, down: hero.down, dash: hero.dash, hp: hero.hp,
      } : null,
      players: pl.map((p) => ({
        t: p.t, k: p.k, x: p.x, y: p.y, vx: p.vx, vy: p.vy,
        ang: p.ang, down: p.down, dash: p.dash, cool: p.cool, bcd: p.bcd, hp: p.hp, slide: p.slide,
      })),
    };
  },
};
`);
  return parts.join('\n');
}

function makeStubCtx() {
  return {
    save() {},
    restore() {},
    setTransform() {},
    translate() {},
    scale() {},
    rotate() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    rect() {},
    clip() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    ellipse() {},
    fill() {},
    stroke() {},
    drawImage() {},
    fillText() {},
    strokeText() {},
    measureText(text) {
      return { width: String(text || '').length * 6 };
    },
    createRadialGradient() {
      return { addColorStop() {} };
    },
    createLinearGradient() {
      return { addColorStop() {} };
    },
    imageSmoothingEnabled: false,
    globalCompositeOperation: 'source-over',
    lineWidth: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
    font: '8px monospace',
  };
}

function makeStubCanvas(w = VIRTUAL_WIDTH, h = VIRTUAL_HEIGHT) {
  return {
    width: w,
    height: h,
    style: { width: `${w}px`, height: `${h}px` },
    addEventListener() {},
    removeEventListener() {},
    setPointerCapture() {},
    getBoundingClientRect() {
      return { left: 0, top: 0, width: w, height: h };
    },
    getContext() {
      return makeStubCtx();
    },
  };
}

function parseAction(token) {
  const s = typeof token === 'string' ? token : '';
  return {
    l: s.includes('L') ? 1 : 0,
    r: s.includes('R') ? 1 : 0,
    u: s.includes('U') ? 1 : 0,
    d: s.includes('D') ? 1 : 0,
    a: s.includes('A') ? 1 : 0,
    b: s.includes('B') ? 1 : 0,
  };
}

function canonicalState(state) {
  const r = (v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v);
  return {
    st: state.st,
    t: state.t,
    phase: state.phase,
    clock: r(state.clock),
    seed: state.seed,
    sc: state.sc,
    gls: state.gls,
    money: state.money,
    wins: state.wins,
    held: state.held,
    meter: r(state.meter),
    hstop: state.hstop,
    specT: state.specT,
    specTeam: state.specTeam,
    bank: state.bank,
    bows: state.bows,
    ghs: state.ghs,
    ball: {
      x: r(state.ball.x),
      y: r(state.ball.y),
      vx: r(state.ball.vx),
      vy: r(state.ball.vy),
      z: r(state.ball.z),
      vz: r(state.ball.vz),
      cd: state.ball.cd,
      last: state.ball.last,
      ownTeam: state.ball.ownTeam,
      ownIdx: state.ball.ownIdx,
    },
    players: state.players.map((p) => ({
      t: p.t,
      k: p.k,
      x: r(p.x),
      y: r(p.y),
      vx: r(p.vx),
      vy: r(p.vy),
      down: p.down,
      dash: p.dash,
      cool: p.cool,
      hp: r(p.hp),
      slide: r(p.slide),
    })),
  };
}

function createRainbowballEnv({ seed = 42, upstreamDir = DEFAULT_UPSTREAM_DIR } = {}) {
  const code = loadUpstreamBundle(upstreamDir);
  const mainCanvas = makeStubCanvas(VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
  const sandbox = {
    console,
    Math,
    Array,
    Object,
    Number,
    String,
    Boolean,
    document: {
      getElementById: () => mainCanvas,
      querySelector: () => mainCanvas,
      createElement: () => makeStubCanvas(24, 24),
    },
    window: {
      innerWidth: VIRTUAL_WIDTH,
      innerHeight: VIRTUAL_HEIGHT,
    },
    addEventListener() {},
    removeEventListener() {},
    requestAnimationFrame() {
      return 0;
    },
    performance: { now: () => 0 },
    localStorage: {
      getItem() { return null; },
      setItem() {},
    },
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'rainbowball2_bundle.js' });

  const api = sandbox.__rb;
  api.setSeed(seed);
  api.startMatch();

  function step(actionToken = 'N') {
    const k = parseAction(actionToken);
    api.setKeys(k.l, k.r, k.u, k.d, k.a, k.b);
    api.tick();
  }

  function getState() {
    return api.getState();
  }

  function isDone() {
    const st = api.getState().st;
    return st === 'over' || st === 'done';
  }

  function hashState(actions) {
    const payload = JSON.stringify({
      game_id: 'ext_rainbowball_2',
      commit_sha: PINNED_SHA,
      seed,
      actions_len: actions.length,
      state: canonicalState(api.getState()),
    });
    return 'sha256:' + crypto.createHash('sha256').update(payload).digest('hex');
  }

  return {
    step,
    getState,
    isDone,
    hashState,
  };
}

module.exports = {
  DEFAULT_UPSTREAM_DIR,
  PINNED_SHA,
  TICK_RATE_HZ,
  MAX_MATCH_TICKS,
  parseAction,
  canonicalState,
  createRainbowballEnv,
};
