'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const UPSTREAM_DIR = process.env.JS_SNAKE_DIR || '/tmp/open-tas-ext-batch4/JavaScript-Snake';
const SNAKE_JS_PATH = path.join(UPSTREAM_DIR, 'src', 'js', 'snake.js');
const PINNED_SHA = '3243086c0badb4b4c6bedfe6d95d5a52a7caaa88';
const TICK_RATE_HZ = 10; // Discrete move rate (upstream default snakeSpeed=100ms in AI/Normal mode)

const DIR_TO_NUM = { U: 0, R: 1, D: 2, L: 3 };
const NUM_TO_DIR = { 0: 'U', 1: 'R', 2: 'D', 3: 'L' };
const DIR_DELTAS = {
  0: [-1, 0], // up: row - 1
  1: [0, 1],  // right: col + 1
  2: [1, 0],  // down: row + 1
  3: [0, -1], // left: col - 1
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeFakeStyle() {
  const store = Object.create(null);
  return new Proxy(store, {
    get(target, prop) {
      if (prop === 'setProperty') return (k, v) => { target[k] = String(v); };
      if (prop === 'getPropertyValue') return (k) => target[k] ?? '';
      return target[prop] ?? '';
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
  });
}

function makeFakeElement(tagName, id = '') {
  const el = {
    tagName: String(tagName || 'div').toUpperCase(),
    id,
    className: '',
    innerHTML: '',
    textContent: '',
    value: '100',
    style: makeFakeStyle(),
    children: [],
    parentNode: null,
    offsetWidth: 400,
    offsetHeight: 400,
    clientWidth: 400,
    clientHeight: 400,
    offsetLeft: 0,
    offsetTop: 0,
    attributes: Object.create(null),
    appendChild(child) {
      if (child) {
        child.parentNode = el;
        el.children.push(child);
      }
      return child;
    },
    removeChild(child) {
      const idx = el.children.indexOf(child);
      if (idx !== -1) el.children.splice(idx, 1);
      if (child) child.parentNode = null;
      return child;
    },
    insertBefore(newNode, refNode) {
      if (newNode) newNode.parentNode = el;
      const idx = el.children.indexOf(refNode);
      if (idx === -1) el.children.push(newNode);
      else el.children.splice(idx, 0, newNode);
      return newNode;
    },
    cloneNode() {
      const copy = makeFakeElement(el.tagName, el.id);
      copy.className = el.className;
      return copy;
    },
    setAttribute(k, v) { el.attributes[k] = String(v); },
    getAttribute(k) { return el.attributes[k] ?? null; },
    addEventListener() {},
    removeEventListener() {},
    focus() {},
    blur() {},
    getBoundingClientRect() {
      return { left: 0, top: 0, right: el.offsetWidth, bottom: el.offsetHeight, width: el.offsetWidth, height: el.offsetHeight };
    },
  };
  return el;
}

function makeFakeLocalStorage() {
  const data = Object.create(null);
  return new Proxy(data, {
    get(target, prop) {
      if (prop === 'getItem') return (k) => (k in target ? target[k] : null);
      if (prop === 'setItem') return (k, v) => { target[k] = String(v); };
      if (prop === 'removeItem') return (k) => { delete target[k]; };
      if (prop === 'clear') return () => { for (const k of Object.keys(target)) delete target[k]; };
      return target[prop];
    },
    set(target, prop, value) {
      target[prop] = String(value);
      return true;
    },
  });
}

let cachedSource = null;
function loadUpstreamSource() {
  if (cachedSource === null) {
    if (!fs.existsSync(SNAKE_JS_PATH)) {
      throw new Error(`Upstream snake.js not found at ${SNAKE_JS_PATH}`);
    }
    cachedSource = fs.readFileSync(SNAKE_JS_PATH, 'utf8');
  }
  return cachedSource;
}

function createSnakeEnv({ seed = 42, width = 400, height = 400 } = {}) {
  const rng = mulberry32(seed);
  const elementsById = Object.create(null);

  const gameArea = makeFakeElement('div', 'game-area');
  gameArea.offsetWidth = width + 40;
  gameArea.offsetHeight = height + 40;
  gameArea.clientWidth = width + 40;
  gameArea.clientHeight = height + 40;
  elementsById['game-area'] = gameArea;

  const selectMode = makeFakeElement('select', 'selectMode');
  selectMode.value = '100';
  selectMode.selectedIndex = 0;
  selectMode.options = [{ value: '100', text: 'Normal' }];
  elementsById['selectMode'] = selectMode;

  const body = makeFakeElement('body');
  body.appendChild(gameArea);
  const docEl = makeFakeElement('html');
  docEl.clientWidth = width + 40;
  docEl.clientHeight = height + 40;

  let nextTimerId = 1;
  let pendingTimers = [];
  let pendingAction = null;

  function fakeSetTimeout(fn) {
    const id = nextTimerId++;
    pendingTimers.push({ id, fn });
    return id;
  }

  function fakeClearTimeout(id) {
    pendingTimers = pendingTimers.filter((t) => t.id !== id);
  }

  const fakeMath = Object.create(Math);
  fakeMath.random = rng;

  const fakeDocument = {
    body,
    documentElement: docEl,
    visibilityState: 'visible',
    createElement: (tag) => makeFakeElement(tag),
    createTextNode: (text) => ({ nodeType: 3, textContent: String(text) }),
    getElementById: (id) => elementsById[id] || null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    removeEventListener: () => {},
    defaultView: {
      getComputedStyle: () => ({
        getPropertyValue: (p) => (p === 'z-index' ? '0' : ''),
        zIndex: '0',
      }),
    },
  };

  const sandbox = {
    document: fakeDocument,
    innerWidth: width + 80,
    innerHeight: height + 80,
    event: null,
    matchMedia: () => ({ matches: false }),
    addEventListener: () => {},
    removeEventListener: () => {},
    getComputedStyle: fakeDocument.defaultView.getComputedStyle,
    localStorage: makeFakeLocalStorage(),
    setTimeout: fakeSetTimeout,
    clearTimeout: fakeClearTimeout,
    Math: fakeMath,
    console: { log: () => {}, warn: () => {}, error: () => {} },
    parseInt,
    parseFloat,
    isNaN,
    Number,
    String,
    Boolean,
    Array,
    Object,
    JSON,
    RegExp,
    Error,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  const ctx = vm.createContext(sandbox);
  vm.runInContext(loadUpstreamSource(), ctx, { filename: 'snake.js' });

  // Headless auto-dismiss for end-of-game high-score alert modal so onDeath/onWin fire immediately.
  ctx.SNAKE.showAlert = (_msg, onDone) => {
    if (typeof onDone === 'function') onDone();
  };

  let latestObs = null;
  let length = 1;
  let moves = 0;
  let alive = true;
  let won = false;
  let startAIGameFn = null;
  let initialized = false;

  const board = new ctx.SNAKE.Board({
    boardContainer: 'game-area',
    fullScreen: false,
    width,
    height,
    premoveOnPause: false,
    moveSnakeWithAI: (obs) => {
      latestObs = obs;
      if (pendingAction !== null) {
        const dirNum = typeof pendingAction === 'string' ? DIR_TO_NUM[pendingAction] : pendingAction;
        if (dirNum !== undefined) {
          obs.setDirection(dirNum);
        }
      }
    },
    onLengthUpdate: (len) => {
      length = len;
    },
    onInit: (params) => {
      startAIGameFn = params.startAIGame;
    },
    onWin: () => {
      won = true;
      alive = false;
    },
    onDeath: () => {
      alive = false;
    },
  });

  // Start the AI game and run the initial go() call synchronously to prime latestObs.
  // Because startAIGame calls mySnake.go() directly, moveSnakeWithAI runs once.
  // We do NOT count that initial priming callback until step() is called.
  function start() {
    if (initialized) return;
    initialized = true;
    // Start in initial state without consuming a real player move?
    // Upstream startAIGame() immediately executes the first mySnake.go(), which moves the snake 1 step.
    pendingTimers = [];
    pendingAction = 'R';
    startAIGameFn();
    // Note: moves reflects executed go() calls after start().
    // Record move #1 as part of the game only via step() by keeping start() internal or counting it.
    moves = 1;
  }

  function findFood(grid) {
    for (let r = 0; r < grid.length; r++) {
      for (let c = 0; c < grid[r].length; c++) {
        if (grid[r][c] < 0) return { row: r, col: c };
      }
    }
    return null;
  }

  function cloneGrid(grid) {
    return grid.map((row) => row.slice());
  }

  function getState() {
    const grid = cloneGrid(board.grid);
    const head = latestObs
      ? { row: latestObs.snakeHead.row, col: latestObs.snakeHead.col }
      : null;
    return {
      grid,
      rows: grid.length,
      cols: grid[0].length,
      snakeHead: head,
      currentDirection: latestObs ? latestObs.currentDirection : 1,
      food: findFood(grid),
      length,
      moves,
      alive,
      won,
      pendingTimersCount: pendingTimers.length,
    };
  }

  function step(action) {
    if (!initialized) start();
    if (!alive || won) return getState();
    const timer = pendingTimers.shift();
    if (!timer) {
      alive = false;
      return getState();
    }
    pendingAction = action;
    timer.fn();
    moves += 1;
    return getState();
  }

  function computeHash(actions) {
    const st = getState();
    const payload = JSON.stringify({
      game_id: 'ext_js_snake',
      commit_sha: PINNED_SHA,
      seed,
      width,
      height,
      length: st.length,
      moves: st.moves,
      alive: st.alive,
      won: st.won,
      snakeHead: st.snakeHead,
      food: st.food,
      grid: st.grid,
      actions,
    });
    return crypto.createHash('sha256').update(payload).digest('hex');
  }

  start();

  return {
    step,
    getState,
    computeHash,
    isAlive: () => alive,
    isWon: () => won,
    getLength: () => length,
    getMoves: () => moves,
  };
}

module.exports = {
  PINNED_SHA,
  TICK_RATE_HZ,
  UPSTREAM_DIR,
  DIR_TO_NUM,
  NUM_TO_DIR,
  DIR_DELTAS,
  createSnakeEnv,
};
