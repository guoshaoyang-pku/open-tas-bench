'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const DEFAULT_UPSTREAM_DIR = '/tmp/open-tas-ext-batch3/javascript-tetris';
const PINNED_SHA = 'e5c0c42f7dac0f3514a55eff656c6e22e95d68ed';
const TICK_RATE_HZ = 60;
const DT = 1 / TICK_RATE_HZ;
const EPOCH_MS = 1700000000000;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function loadUpstreamScripts(upstreamDir = DEFAULT_UPSTREAM_DIR) {
  const statsPath = path.join(upstreamDir, 'stats.js');
  const indexPath = path.join(upstreamDir, 'index.html');
  const statsCode = fs.readFileSync(statsPath, 'utf8');
  const html = fs.readFileSync(indexPath, 'utf8');

  const scripts = [...html.matchAll(/<script(?:\s+[^>]*)?>([\s\S]*?)<\/script>/gi)];
  const inlineScript = scripts
    .map((m) => m[1])
    .find((code) => code && code.includes('function randomPiece()'));

  if (!inlineScript) {
    throw new Error(`Could not locate inline game script in ${indexPath}`);
  }
  return { statsCode, inlineScript };
}

function makeStubCtx() {
  return {
    save() {},
    restore() {},
    translate() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    getImageData(x, y, w, h) {
      return { width: w || 1, height: h || 1, data: new Uint8ClampedArray((w || 1) * (h || 1) * 4) };
    },
    putImageData() {},
    lineWidth: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
  };
}

function makeStubElement(id) {
  const children = [];
  const el = {
    id: id || '',
    style: { visibility: null, cssText: '' },
    innerHTML: '',
    textContent: '',
    width: 200,
    height: 400,
    clientWidth: 200,
    clientHeight: 400,
    children,
    appendChild(child) {
      children.push(child);
      return child;
    },
    addEventListener() {},
    removeEventListener() {},
    getContext() {
      return makeStubCtx();
    },
  };
  return el;
}

function createTetrisEnv({ seed = 42, upstreamDir = DEFAULT_UPSTREAM_DIR, tickRateHz = TICK_RATE_HZ } = {}) {
  const { statsCode, inlineScript } = loadUpstreamScripts(upstreamDir);
  const dt = 1 / tickRateHz;
  let nowMs = EPOCH_MS;

  const elements = new Map();
  const getElement = (id) => {
    if (!elements.has(id)) {
      const el = makeStubElement(id);
      if (id === 'upcoming') {
        el.clientWidth = 100;
        el.clientHeight = 100;
      }
      elements.set(id, el);
    }
    return elements.get(id);
  };

  const documentStub = {
    getElementById: getElement,
    createElement(tag) {
      return makeStubElement(tag);
    },
    addEventListener() {},
    removeEventListener() {},
  };

  const windowStub = {
    requestAnimationFrame() {
      return 0;
    },
    setTimeout() {
      return 0;
    },
    addEventListener() {},
    removeEventListener() {},
  };

  const seededRandom = mulberry32(seed);
  const vmMath = Object.create(Math);
  vmMath.random = seededRandom;

  const RealDate = Date;
  function FakeDate(...args) {
    if (args.length === 0) return new RealDate(nowMs);
    return new RealDate(...args);
  }
  FakeDate.now = () => nowMs;
  FakeDate.prototype = RealDate.prototype;

  const sandbox = {
    document: documentStub,
    window: windowStub,
    Math: vmMath,
    Date: FakeDate,
    console,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    Array,
    Object,
    String,
    Number,
    Boolean,
    JSON,
    requestAnimationFrame: windowStub.requestAnimationFrame,
    setTimeout: windowStub.setTimeout,
  };
  windowStub.document = documentStub;
  windowStub.Date = FakeDate;
  windowStub.Math = vmMath;

  const context = vm.createContext(sandbox);
  vm.runInContext(statsCode, context, { filename: 'stats.js' });
  vm.runInContext(inlineScript, context, { filename: 'index.html#inline' });

  // Start a clean deterministic game (mirrors pressing Space on title screen).
  vm.runInContext('play();', context);

  let tick = 0;
  let piecesLocked = 0;
  const actionMap = {
    U: 0, // DIR.UP (rotate)
    R: 1, // DIR.RIGHT
    D: 2, // DIR.DOWN (soft drop)
    L: 3, // DIR.LEFT
  };

  function getRawState() {
    return vm.runInContext(
      `({
        playing,
        score,
        vscore,
        rows,
        step,
        dt,
        nx,
        ny,
        current: current ? { type: current.type.color, size: current.type.size, dir: current.dir, x: current.x, y: current.y, blocks: current.type.blocks } : null,
        next: next ? { type: next.type.color, size: next.type.size, dir: next.dir, x: next.x, y: next.y, blocks: next.type.blocks } : null,
        board: (() => {
          const out = [];
          for (let y = 0; y < ny; y++) {
            const row = [];
            for (let x = 0; x < nx; x++) {
              const b = getBlock(x, y);
              row.push(b ? b.color[0] : '.');
            }
            out.push(row.join(''));
          }
          return out;
        })()
      })`,
      context
    );
  }

  function step(actionToken = 'N') {
    const prevCurrent = vm.runInContext('current', context);
    const code = actionMap[actionToken];
    if (code !== undefined) {
      vm.runInContext(`actions.push(${code});`, context);
    }
    nowMs += Math.round(dt * 1000);
    vm.runInContext(`update(${dt});`, context);
    tick += 1;
    const nextCurrent = vm.runInContext('current', context);
    if (prevCurrent !== nextCurrent) {
      piecesLocked += 1;
    }
    return vm.runInContext('playing', context);
  }

  function getMetrics() {
    const st = getRawState();
    return {
      playing: st.playing,
      score: st.score,
      rows: st.rows,
      tick,
      pieces_locked: piecesLocked,
      current: st.current ? { type: st.current.type, dir: st.current.dir, x: st.current.x, y: st.current.y } : null,
      next: st.next ? { type: st.next.type, dir: st.next.dir, x: st.next.x, y: st.next.y } : null,
      board: st.board,
    };
  }

  function computeHash(actionList) {
    const metrics = getMetrics();
    const payload = {
      game_id: 'ext_js_tetris',
      commit_sha: PINNED_SHA,
      seed,
      tick_rate_hz: tickRateHz,
      score: metrics.score,
      rows: metrics.rows,
      tick: metrics.tick,
      pieces_locked: metrics.pieces_locked,
      playing: metrics.playing,
      current: metrics.current,
      next: metrics.next,
      board: metrics.board,
      actions: actionList,
    };
    return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  }

  return {
    step,
    getRawState,
    getMetrics,
    computeHash,
    getTick: () => tick,
    getPiecesLocked: () => piecesLocked,
    isPlaying: () => vm.runInContext('playing', context),
    getScore: () => vm.runInContext('score', context),
    getRows: () => vm.runInContext('rows', context),
  };
}

module.exports = {
  DEFAULT_UPSTREAM_DIR,
  PINNED_SHA,
  TICK_RATE_HZ,
  DT,
  mulberry32,
  createTetrisEnv,
};
