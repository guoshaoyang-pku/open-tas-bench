'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const GAME_ROOT = path.resolve(process.env.FROGGER_REPO || '/tmp/otb_frogger/kaios-frogger');
const MAIN_JS_PATH = path.join(GAME_ROOT, 'scripts', 'main.js');
const MAIN_JS_CODE = fs.readFileSync(MAIN_JS_PATH, 'utf8');

const TICK_HZ = 30;
// Game loop checks (currentTime - _lastTimeGameLoopRan) >= 33.333.
// Step by 33.334 ms so every tick strictly fires one logic update at ~30 Hz.
const TICK_DT_MS = 34;
const COMMIT_SHA = 'b8bce62cbeea05727a754d8daa22e21342079fbc';

const ACTIONS = new Set(['N', 'U', 'D', 'L', 'R']);
const ACTION_TO_KEYCODE = {
  L: 37,
  U: 38,
  R: 39,
  D: 40,
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sha256Hex(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex');
}

function makeNoopCtx() {
  return {
    imageSmoothingEnabled: false,
    mozImageSmoothingEnabled: false,
    imageSmoothingQuality: 'low',
    font: '',
    fillStyle: '',
    textAlign: '',
    textBaseline: '',
    clearRect() {},
    fillRect() {},
    drawImage() {},
    fillText() {},
    save() {},
    restore() {},
  };
}

function createFroggerEnv(options = {}) {
  const seed = Number.isFinite(options.seed) ? (options.seed >>> 0) : 42;
  const rng = mulberry32(seed);
  let rngCalls = 0;

  let virtualMs = 1700000000000; // fixed deterministic epoch
  let nextTimerId = 1;
  const timers = new Map(); // id -> { fn, time, interval, cancelled }
  const rafQueue = [];

  const listeners = {
    window: Object.create(null),
    document: Object.create(null),
  };

  function addListener(target, type, fn) {
    if (!listeners[target][type]) listeners[target][type] = [];
    listeners[target][type].push(fn);
  }

  function dispatch(target, type, eventObj) {
    const arr = listeners[target][type];
    if (!arr) return;
    for (const fn of arr) {
      fn(eventObj);
    }
  }

  const canvasObj = {
    width: 960,
    height: 1280,
    getContext() {
      return makeNoopCtx();
    },
  };

  const bgCanvasObj = {
    width: 960,
    height: 1280,
    getContext() {
      return makeNoopCtx();
    },
  };

  const dummyElement = {
    hidden: true,
    setAttribute() {},
    getAttribute() { return ''; },
    hasAttribute(a) { return a === 'hidden'; },
    removeAttribute() {},
    addEventListener() {},
    classList: { add() {}, remove() {}, contains() { return false; } },
    style: {},
    focus() {},
    querySelectorAll() { return []; },
    querySelector() { return dummyElement; },
  };

  const documentObj = {
    getElementById(id) {
      if (id === 'canvas') return canvasObj;
      if (id === 'background-canvas') return bgCanvasObj;
      if (id === 'app-interstitial') return dummyElement;
      return dummyElement;
    },
    querySelector() { return dummyElement; },
    querySelectorAll() { return []; },
    addEventListener(type, fn) { addListener('document', type, fn); },
    createElement() { return new FakeImage(); },
    hidden: false,
    body: dummyElement,
  };

  const storageData = Object.create(null);
  const localStorageObj = {
    getItem(k) { return Object.prototype.hasOwnProperty.call(storageData, k) ? storageData[k] : null; },
    setItem(k, v) { storageData[k] = String(v); },
    removeItem(k) { delete storageData[k]; },
  };

  function FakeDate(...args) {
    if (!(this instanceof FakeDate)) {
      return new Date(virtualMs).toString();
    }
    if (args.length === 0) {
      return new Date(virtualMs);
    }
    return new Date(...args);
  }
  FakeDate.now = () => virtualMs;
  FakeDate.UTC = Date.UTC;
  FakeDate.parse = Date.parse;

  function setTimeoutFn(fn, delay) {
    const id = nextTimerId++;
    const d = Math.max(0, Number(delay) || 0);
    timers.set(id, { id, fn, time: virtualMs + d, interval: null, cancelled: false });
    return id;
  }

  function clearTimeoutFn(id) {
    const t = timers.get(id);
    if (t) {
      t.cancelled = true;
      timers.delete(id);
    }
  }

  function setIntervalFn(fn, delay) {
    const id = nextTimerId++;
    const d = Math.max(1, Number(delay) || 1);
    timers.set(id, { id, fn, time: virtualMs + d, interval: d, cancelled: false });
    return id;
  }

  function clearIntervalFn(id) {
    clearTimeoutFn(id);
  }

  function rafFn(fn) {
    rafQueue.push(fn);
    return rafQueue.length;
  }

  class FakeImage {
    constructor() {
      this._src = '';
      this._listeners = [];
    }
    addEventListener(type, fn) {
      if (type === 'load') this._listeners.push(fn);
    }
    set src(val) {
      this._src = val;
    }
    get src() {
      return this._src;
    }
  }

  const fakeMath = Object.create(Math);
  fakeMath.random = function () {
    rngCalls++;
    return rng();
  };

  const windowObj = {
    requestAnimationFrame: rafFn,
    setTimeout: setTimeoutFn,
    clearTimeout: clearTimeoutFn,
    setInterval: setIntervalFn,
    clearInterval: clearIntervalFn,
    addEventListener(type, fn) { addListener('window', type, fn); },
    innerWidth: 960,
    innerHeight: 1280,
    navigator: {},
    location: { reload() {} },
    localStorage: localStorageObj,
    document: documentObj,
  };

  const sandbox = {
    window: windowObj,
    document: documentObj,
    localStorage: localStorageObj,
    navigator: windowObj.navigator,
    location: windowObj.location,
    Image: FakeImage,
    Date: FakeDate,
    Math: fakeMath,
    setTimeout: setTimeoutFn,
    clearTimeout: clearTimeoutFn,
    setInterval: setIntervalFn,
    clearInterval: clearIntervalFn,
    requestAnimationFrame: rafFn,
    console: { log() {}, warn() {}, error() {}, info() {} },
    getKaiAd: undefined,
  };
  windowObj.window = windowObj;
  sandbox.self = windowObj;
  sandbox.globalThis = sandbox;

  const ctx = vm.createContext(sandbox);
  vm.runInContext(MAIN_JS_CODE, ctx, { filename: 'kaios-frogger/scripts/main.js' });

  // Instrument state via Frogger.observer hooks
  const state = {
    tick: 0,
    score: 0,
    highScore: 0,
    lives: 5,
    deaths: 0,
    goalsReached: 0,
    won: false,
    gameOver: false,
    frozen: false,
    paused: false,
    firstDeathTick: null,
    goalTicks: [],
    resetTicks: [],
    timeRemainingPct: 1,
    endReason: null,
  };

  const Frogger = vm.runInContext('Frogger', ctx);
  Frogger.observer.subscribe('score-change', (s) => { state.score = s; });
  Frogger.observer.subscribe('high-score-change', (s) => { state.highScore = s; });
  Frogger.observer.subscribe('player-lost-life', () => {
    state.lives--;
    state.deaths++;
    if (state.firstDeathTick === null) state.firstDeathTick = state.tick;
  });
  Frogger.observer.subscribe('player-at-goal', () => {
    state.goalsReached++;
    state.goalTicks.push(state.tick);
  });
  Frogger.observer.subscribe('game-won', () => {
    state.won = true;
    state.endReason = 'all_homes_cleared';
  });
  Frogger.observer.subscribe('game-over', () => {
    state.gameOver = true;
    state.endReason = 'game_over';
  });
  Frogger.observer.subscribe('player-freeze', () => { state.frozen = true; });
  Frogger.observer.subscribe('player-unfreeze', () => { state.frozen = false; });
  Frogger.observer.subscribe('game-paused', () => { state.paused = true; });
  Frogger.observer.subscribe('game-unpaused', () => { state.paused = false; });
  Frogger.observer.subscribe('reset', () => { state.resetTicks.push(state.tick); });
  Frogger.observer.subscribe('time-remaining-change', (pct) => { state.timeRemainingPct = pct; });

  // Fire due timers up to targetMs deterministically (sorted by time, then id)
  function flushTimers(targetMs) {
    while (true) {
      let earliest = null;
      for (const t of timers.values()) {
        if (t.cancelled) continue;
        if (t.time <= targetMs) {
          if (!earliest || t.time < earliest.time || (t.time === earliest.time && t.id < earliest.id)) {
            earliest = t;
          }
        }
      }
      if (!earliest) break;
      // Ignore KaiOS ad preload intervals (45s) or ad render timeouts cleanly
      if (earliest.interval !== null) {
        if (earliest.interval >= 40000) {
          earliest.time += earliest.interval;
          continue;
        }
        earliest.time += earliest.interval;
      } else {
        timers.delete(earliest.id);
      }
      try {
        earliest.fn();
      } catch (_err) {
        // Ignore non-gameplay KaiOS API calls (e.g. wake lock)
      }
    }
  }

  // Trigger one initial reset if needed? Wait: Frogger.observer.publish("game-load")
  // already ran at bottom of main.js! Check initial rAF queue.
  // Note: At bottom of main.js, gameLoop() ran once immediately and queued next rAF.
  // And line 2558 has a setTimeout(preloadAds). We flush t=0 only before stepping.
  function step(action) {
    if (!ACTIONS.has(action)) {
      throw new Error(`Invalid action: ${action}`);
    }
    if (state.won || state.gameOver) {
      return getSnapshot();
    }

    virtualMs += TICK_DT_MS;
    flushTimers(virtualMs);

    if (action !== 'N') {
      dispatch('window', 'keydown', {
        keyCode: ACTION_TO_KEYCODE[action],
        key: '',
        preventDefault() {},
      });
    }

    // Drain current tick's rAF callback(s)
    const count = rafQueue.length;
    for (let i = 0; i < count; i++) {
      const cb = rafQueue.shift();
      cb();
    }

    state.tick++;
    return getSnapshot();
  }

  function getSnapshot() {
    const pos = Frogger.Character.getPosition();
    const top = Frogger.Character.getTop();
    return {
      tick: state.tick,
      score: state.score,
      highScore: state.highScore,
      lives: state.lives,
      deaths: state.deaths,
      goalsReached: state.goalsReached,
      won: state.won,
      gameOver: state.gameOver,
      frozen: state.frozen,
      paused: state.paused,
      firstDeathTick: state.firstDeathTick,
      goalTicks: state.goalTicks.slice(),
      resetTicks: state.resetTicks.slice(),
      x: pos.left,
      y: top,
      row: Math.round(top / 80),
      rngCalls,
      endReason: state.endReason,
    };
  }

  function replay(actions) {
    for (let i = 0; i < actions.length; i++) {
      step(actions[i]);
      if (state.won || state.gameOver) break;
    }
    const snap = getSnapshot();
    const actionsHash = sha256Hex(JSON.stringify(actions));
    const stateSummary = JSON.stringify({
      tick: snap.tick,
      score: snap.score,
      lives: snap.lives,
      deaths: snap.deaths,
      goalsReached: snap.goalsReached,
      won: snap.won,
      gameOver: snap.gameOver,
      x: snap.x,
      y: snap.y,
      firstDeathTick: snap.firstDeathTick,
      goalTicks: snap.goalTicks,
      resetTicks: snap.resetTicks,
      rngCalls: snap.rngCalls,
    });
    const detHash = sha256Hex(actionsHash + '|' + stateSummary);
    return {
      snapshot: snap,
      actions_sha256: actionsHash,
      determinism_hash: detHash,
    };
  }

  return { step, getSnapshot, replay, Frogger };
}

module.exports = {
  TICK_HZ,
  TICK_DT_MS,
  COMMIT_SHA,
  createFroggerEnv,
  sha256Hex,
};
