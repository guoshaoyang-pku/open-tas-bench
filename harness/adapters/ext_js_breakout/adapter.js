'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const DEFAULT_UPSTREAM_DIR = '/tmp/open-tas-ext-batch4/javascript-breakout';
const PINNED_SHA = 'eed59e2affa9423b93d2ac8ff93061bb88b33284';
const TICK_RATE_HZ = 60;
const DT = 1 / TICK_RATE_HZ;
const EPOCH_MS = 1700000000000;
const DEFAULT_WIDTH = 640;
const DEFAULT_HEIGHT = 480;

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
  return {
    gameCode: fs.readFileSync(path.join(upstreamDir, 'game.js'), 'utf8'),
    breakoutCode: fs.readFileSync(path.join(upstreamDir, 'breakout.js'), 'utf8'),
    levelsCode: fs.readFileSync(path.join(upstreamDir, 'levels.js'), 'utf8'),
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
    createLinearGradient() {
      return { addColorStop() {} };
    },
    font: '12pt arial',
    textBaseline: 'middle',
    lineWidth: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
  };
}

function makeStubElement(id) {
  return {
    id: id || '',
    className: '',
    innerHTML: '',
    textContent: '',
    checked: false,
    style: { display: '', visibility: '', cssText: '' },
    width: DEFAULT_WIDTH,
    height: DEFAULT_HEIGHT,
    addEventListener() {},
    removeEventListener() {},
    appendChild(child) {
      return child;
    },
    getContext() {
      return makeStubCtx();
    },
  };
}

function createBreakoutEnv({
  seed = 42,
  level = 0,
  width = DEFAULT_WIDTH,
  height = DEFAULT_HEIGHT,
  tickRateHz = TICK_RATE_HZ,
  upstreamDir = DEFAULT_UPSTREAM_DIR,
} = {}) {
  const { gameCode, breakoutCode, levelsCode } = loadUpstreamScripts(upstreamDir);
  const dt = 1 / tickRateHz;
  let nowMs = EPOCH_MS;

  // Deterministic virtual timer queue so upstream setTimeout countdowns never touch wall clock.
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
  const soundManagerStub = {
    play() {},
    createSound() {
      return {};
    },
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
    navigator: navigatorStub,
    soundManager: soundManagerStub,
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
  windowStub.soundManager = soundManagerStub;
  windowStub.Math = vmMath;
  windowStub.Date = FakeDate;

  const context = vm.createContext(sandbox);
  vm.runInContext(gameCode, context, { filename: 'game.js' });
  vm.runInContext(breakoutCode, context, { filename: 'breakout.js' });
  vm.runInContext(levelsCode, context, { filename: 'levels.js' });

  const storage = {};
  const runnerStub = {
    width,
    height,
    canvas: makeStubElement('canvas'),
    front2d: makeStubCtx(),
    bounds: { left: 0, top: 0, right: width, bottom: height },
    storage() {
      return storage;
    },
    start() {},
    confirm() {
      return true;
    },
  };
  sandbox.__runnerStub = runnerStub;
  sandbox.__initialLevel = level;

  // Construct Breakout using upstream initialize + StateMachine, then enter game cleanly.
  vm.runInContext(
    `
    var __game = Object.construct(Breakout, __runnerStub, Breakout.Defaults);
    StateMachine.create({
      target: __game,
      initial: { state: 'menu', event: 'startup' },
      events: Breakout.Defaults.state.events
    });
    __game.setLevel(__initialLevel);
    __game.play();
    __game.ball.reset({ launch: false });
    __game.ball.launchNow();
    `,
    context,
    { filename: 'adapter_init.js' }
  );

  let tick = 0;

  function step(actionToken = 'N') {
    if (actionToken === 'L') {
      vm.runInContext('__game.paddle.moveLeft(); __game.paddle.stopMovingRight();', context);
    } else if (actionToken === 'R') {
      vm.runInContext('__game.paddle.moveRight(); __game.paddle.stopMovingLeft();', context);
    } else if (actionToken === 'S') {
      vm.runInContext('__game.paddle.stopMovingLeft(); __game.paddle.stopMovingRight(); __game.ball.launchNow();', context);
    } else {
      vm.runInContext('__game.paddle.stopMovingLeft(); __game.paddle.stopMovingRight();', context);
    }

    nowMs += dt * 1000;
    flushTimers();
    vm.runInContext(`__game.update(${dt});`, context);
    tick += 1;
    return vm.runInContext('__game.is("game")', context);
  }

  function getState() {
    return vm.runInContext(
      `({
        state: __game.current,
        playing: __game.is('game'),
        level: __game.level,
        score: __game.score.score,
        vscore: __game.score.vscore,
        lives: __game.score.lives,
        numbricks: __game.court.numbricks,
        numhits: __game.court.numhits,
        court_left: __game.court.left,
        court_right: __game.court.right,
        court_bottom: __game.court.bottom,
        paddle_x: __game.paddle.x,
        paddle_w: __game.paddle.w,
        ball_x: __game.ball.x,
        ball_y: __game.ball.y,
        ball_dx: __game.ball.dx,
        ball_dy: __game.ball.dy,
        ball_speed: __game.ball.speed,
        ball_moving: __game.ball.moving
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
      state: st.state,
      playing: st.playing,
      level: st.level,
      score: st.score,
      lives: st.lives,
      numbricks: st.numbricks,
      numhits: st.numhits,
      tick,
      paddle_x: round6(st.paddle_x),
      paddle_w: st.paddle_w,
      ball_x: round6(st.ball_x),
      ball_y: round6(st.ball_y),
      ball_dx: round6(st.ball_dx),
      ball_dy: round6(st.ball_dy),
      ball_moving: st.ball_moving,
    };
  }

  function computeHash(actionList) {
    const metrics = getMetrics();
    const payload = {
      game_id: 'ext_js_breakout',
      commit_sha: PINNED_SHA,
      seed,
      initial_level: level,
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
  createBreakoutEnv,
};
