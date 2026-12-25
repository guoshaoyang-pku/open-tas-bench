'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const DEFAULT_UPSTREAM_DIR = '/tmp/open-tas-ext-batch6/javascript-pong';
const PINNED_SHA = 'ca3240536e4f79ab7144388e56ed19de715b6662';
const TICK_RATE_HZ = 60;
const DT = 1 / TICK_RATE_HZ;
const EPOCH_MS = 1700000000000;
const DEFAULT_WIDTH = 640;
const DEFAULT_HEIGHT = 480;

function makeSeededLcg(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function loadUpstreamScripts(upstreamDir = DEFAULT_UPSTREAM_DIR) {
  return {
    gameCode: fs.readFileSync(path.join(upstreamDir, 'game.js'), 'utf8'),
    pongCode: fs.readFileSync(path.join(upstreamDir, 'pong.js'), 'utf8'),
  };
}

function makeStubCtx() {
  return {
    save() {},
    restore() {},
    translate() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    arcTo() {},
    fill() {},
    stroke() {},
    drawImage() {},
    fillText() {},
    strokeText() {},
    measureText(text) {
      return { width: String(text || '').length * 8 };
    },
    font: '12pt arial',
    textBaseline: 'middle',
    lineWidth: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
  };
}

function makeStubElement(id) {
  const listeners = new Map();
  let srcVal = '';
  const el = {
    id: id || '',
    className: '',
    innerHTML: '',
    textContent: '',
    checked: false,
    style: { display: '', visibility: '', cursor: '', cssText: '' },
    width: DEFAULT_WIDTH,
    height: DEFAULT_HEIGHT,
    offsetWidth: DEFAULT_WIDTH,
    offsetHeight: DEFAULT_HEIGHT,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      if (!listeners.has(type)) return;
      listeners.set(type, listeners.get(type).filter((h) => h !== fn));
    },
    appendChild(child) {
      return child;
    },
    getContext() {
      return makeStubCtx();
    },
  };
  Object.defineProperty(el, 'src', {
    get() {
      return srcVal;
    },
    set(v) {
      srcVal = String(v || '');
      const loadHandlers = listeners.get('load') || [];
      for (const fn of loadHandlers) {
        fn({ target: el });
      }
    },
    enumerable: true,
    configurable: true,
  });
  return el;
}

function createPongEnv({
  seed = 42,
  width = DEFAULT_WIDTH,
  height = DEFAULT_HEIGHT,
  tickRateHz = TICK_RATE_HZ,
  upstreamDir = DEFAULT_UPSTREAM_DIR,
} = {}) {
  const { gameCode, pongCode } = loadUpstreamScripts(upstreamDir);
  const dt = 1 / tickRateHz;
  let nowMs = EPOCH_MS;

  // Deterministic virtual timer queue so no wall-clock timers ever run.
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
    let safety = 0;
    while (safety++ < 64) {
      let earliest = null;
      for (const entry of timers.values()) {
        if (entry.dueMs <= nowMs) {
          if (!earliest || entry.dueMs < earliest.dueMs || (entry.dueMs === earliest.dueMs && entry.id < earliest.id)) {
            earliest = entry;
          }
        }
      }
      if (!earliest) break;
      timers.delete(earliest.id);
      if (typeof earliest.fn === 'function') {
        earliest.fn();
      }
    }
  }

  const elements = new Map();
  const getElement = (id) => {
    if (!elements.has(id)) {
      elements.set(id, makeStubElement(id));
    }
    return elements.get(id);
  };

  const documentStub = {
    body: makeStubElement('body'),
    documentElement: { offsetWidth: width, offsetHeight: height },
    getElementById: getElement,
    getElementsByTagName() {
      return [makeStubElement('head')];
    },
    createElement(tag) {
      return makeStubElement(tag);
    },
    addEventListener() {},
    removeEventListener() {},
  };

  const windowStub = {
    innerWidth: width,
    innerHeight: height,
    addEventListener() {},
    removeEventListener() {},
    setTimeout: virtualSetTimeout,
    clearTimeout: virtualClearTimeout,
    requestAnimationFrame() {
      return 0;
    },
  };

  const navigatorStub = { userAgent: 'Mozilla/5.0 (Headless; open-tas-bench)' };

  const seededRandom = makeSeededLcg(seed);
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
    navigator: navigatorStub,
    Math: vmMath,
    Date: FakeDate,
    setTimeout: virtualSetTimeout,
    clearTimeout: virtualClearTimeout,
    requestAnimationFrame: windowStub.requestAnimationFrame,
    console,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    Infinity,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    JSON,
  };
  windowStub.document = documentStub;
  windowStub.navigator = navigatorStub;
  windowStub.Math = vmMath;
  windowStub.Date = FakeDate;

  const context = vm.createContext(sandbox);
  vm.runInContext(gameCode, context, { filename: 'game.js' });
  vm.runInContext(pongCode, context, { filename: 'pong.js' });

  const runnerStub = {
    width,
    height,
    canvas: makeStubElement('canvas'),
    front2d: makeStubCtx(),
    start() {},
    stop() {},
    hideCursor() {},
    showCursor() {},
    alert() {},
    confirm() {
      return true;
    },
  };
  sandbox.__runnerStub = runnerStub;

  vm.runInContext(
    `
    var __cfg = Object.extend({}, Pong.Defaults);
    __cfg.sound = false;
    __cfg.stats = false;
    __cfg.footprints = false;
    __cfg.predictions = false;
    var __game = Object.construct(Pong, __runnerStub, __cfg);
    __game.startSinglePlayer();
    `,
    context,
    { filename: 'adapter_init.js' }
  );

  let tick = 0;
  let leftHits = 0;
  let rightHits = 0;

  function step(actionToken = 'N') {
    if (actionToken === 'U') {
      vm.runInContext('__game.leftPaddle.moveUp(); __game.leftPaddle.stopMovingDown();', context);
    } else if (actionToken === 'D') {
      vm.runInContext('__game.leftPaddle.moveDown(); __game.leftPaddle.stopMovingUp();', context);
    } else {
      vm.runInContext('__game.leftPaddle.stopMovingUp(); __game.leftPaddle.stopMovingDown();', context);
    }

    const prevDx = vm.runInContext('__game.ball.dx', context);
    nowMs += dt * 1000;
    flushTimers();
    vm.runInContext(`__game.update(${dt});`, context);
    const nextDx = vm.runInContext('__game.ball.dx', context);
    if (prevDx < 0 && nextDx > 0) leftHits += 1;
    else if (prevDx > 0 && nextDx < 0) rightHits += 1;

    tick += 1;
    return vm.runInContext('__game.playing', context);
  }

  function getState() {
    return vm.runInContext(
      `({
        playing: __game.playing,
        score_left: __game.scores[0],
        score_right: __game.scores[1],
        winner: __game.menu.winner === undefined ? null : __game.menu.winner,
        width: __game.width,
        height: __game.height,
        wall_width: __game.cfg.wallWidth,
        left_paddle_y: __game.leftPaddle.y,
        left_paddle_h: __game.leftPaddle.height,
        left_paddle_right: __game.leftPaddle.right,
        right_paddle_y: __game.rightPaddle.y,
        right_paddle_h: __game.rightPaddle.height,
        right_paddle_left: __game.rightPaddle.left,
        ball_x: __game.ball.x,
        ball_y: __game.ball.y,
        ball_dx: __game.ball.dx,
        ball_dy: __game.ball.dy,
        ball_radius: __game.ball.radius
      })`,
      context
    );
  }

  function round6(v) {
    return Math.round(v * 1e6) / 1e6;
  }

  function getMetrics() {
    const st = getState();
    return {
      playing: st.playing,
      score_left: st.score_left,
      score_right: st.score_right,
      score_diff: st.score_left - st.score_right,
      winner: st.winner,
      tick,
      left_hits: leftHits,
      right_hits: rightHits,
      left_paddle_y: round6(st.left_paddle_y),
      right_paddle_y: round6(st.right_paddle_y),
      ball_x: round6(st.ball_x),
      ball_y: round6(st.ball_y),
      ball_dx: round6(st.ball_dx),
      ball_dy: round6(st.ball_dy),
    };
  }

  function computeHash(actionList) {
    const metrics = getMetrics();
    const payload = {
      game_id: 'ext_js_pong',
      commit_sha: PINNED_SHA,
      seed,
      tick_rate_hz: tickRateHz,
      metrics,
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
  DT,
  makeSeededLcg,
  createPongEnv,
};
