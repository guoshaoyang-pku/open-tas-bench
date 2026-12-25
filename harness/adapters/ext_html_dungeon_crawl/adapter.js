'use strict';

const fs = require('fs');
const vm = require('vm');
const crypto = require('crypto');

const UPSTREAM_HTML_PATH = '/tmp/open-tas-ext-batch9/html-dungeon-crawl/html_dungeon_crawl.html';
const PINNED_SHA = 'aa58f6dcbc8c50b2e306b03db708486cf6e1d101';
const PINNED_SHA_SHORT = 'aa58f6dcbc8c';
const TICK_RATE_HZ = 1; // turn-based: 1 turn per step

function extractFirstScript(html) {
  const m = html.match(/<script>([\s\S]*?)<\/script>/i);
  if (!m) {
    throw new Error(`Could not find <script> block in ${UPSTREAM_HTML_PATH}`);
  }
  return m[1];
}

function makeSeededRandom(seed) {
  let a = (Number(seed) >>> 0) || 1;
  return function mulberry32() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createNoopCtx() {
  const noop = () => {};
  const grad = { addColorStop: noop };
  return {
    imageSmoothingEnabled: false,
    fillStyle: '#000',
    fillRect: noop,
    createRadialGradient: () => grad,
  };
}

function createMockElement(tag, id) {
  const listeners = new Map();
  const classes = new Set();
  const attrs = new Map();
  const children = [];
  return {
    tagName: tag.toUpperCase(),
    id: id || '',
    width: 1280,
    height: 720,
    textContent: '',
    style: {},
    className: '',
    children,
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
    },
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => attrs.get(k),
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent: (type, ev) => {
      const fns = listeners.get(type) || [];
      for (const fn of fns) fn(ev || { preventDefault: () => {} });
    },
    click: function () {
      this.dispatchEvent('click', { preventDefault: () => {} });
    },
    appendChild: (el) => {
      children.push(el);
      return el;
    },
    remove: () => {},
    querySelector: (sel) => {
      if (sel === '.potionCount') return children[0] || createMockElement('div');
      return null;
    },
    getContext: () => createNoopCtx(),
  };
}

function createDungeonCrawlEnv(seed = 42, options = {}) {
  const htmlPath = options.htmlPath || UPSTREAM_HTML_PATH;
  const html = fs.readFileSync(htmlPath, 'utf8');
  const scriptCode = extractFirstScript(html);

  const elements = new Map();
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, createMockElement('div', id));
    return elements.get(id);
  };
  for (const id of [
    'startScreen', 'startBtn', 'hud', 'levelDisp', 'hpDisp', 'atkDisp',
    'coinDisp', 'enemyDisp', 'msgBrief', 'gameCanvas', 'minimap', 'floatingMessages',
  ]) {
    getEl(id);
  }
  getEl('gameCanvas').width = 1280;
  getEl('gameCanvas').height = 655;
  getEl('minimap').width = 160;
  getEl('minimap').height = 110;

  const potionSlots = [0, 1, 2].map(() => {
    const slot = createMockElement('div');
    const countDiv = createMockElement('div');
    countDiv.textContent = '0';
    slot.children.push(countDiv);
    return slot;
  });

  const body = createMockElement('body');
  const windowListeners = new Map();
  let lastRaf = null;
  let alertCount = 0;
  let lastAlert = null;
  const messages = [];

  const seededRandom = makeSeededRandom(seed);
  const seededMath = Object.create(Math);
  seededMath.random = seededRandom;

  const documentMock = {
    body,
    getElementById: (id) => getEl(id),
    createElement: (tag) => createMockElement(tag),
    querySelectorAll: (sel) => {
      if (sel === '#potionInv .potionSlot') return potionSlots;
      return [];
    },
  };

  const windowMock = {
    innerWidth: 1280,
    innerHeight: 720,
    addEventListener: (type, fn) => {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(fn);
    },
    dispatchEvent: (type, ev) => {
      const fns = windowListeners.get(type) || [];
      for (const fn of fns) fn(ev);
    },
  };

  const context = {
    console,
    Math: seededMath,
    document: documentMock,
    window: windowMock,
    setTimeout: () => 0,
    clearTimeout: () => {},
    requestAnimationFrame: (fn) => {
      lastRaf = fn;
      return 1;
    },
    alert: (msg) => {
      alertCount += 1;
      lastAlert = String(msg || '');
    },
    Set,
    Array,
    Object,
    Number,
    String,
    Boolean,
    JSON,
    Infinity,
    NaN,
    isNaN,
    parseInt,
    parseFloat,
  };
  context.globalThis = context;

  vm.createContext(context);
  vm.runInContext(scriptCode, context, { filename: 'html_dungeon_crawl.js' });

  // Also capture pushed messages without scheduling real timers
  const origPushMessage = vm.runInContext('pushMessage', context);
  if (typeof origPushMessage === 'function') {
    context.pushMessage = (text) => {
      messages.push(String(text));
    };
  }

  // Trigger start button to initialize level 1 with seeded PRNG
  getEl('startBtn').click();

  let tick = 0;
  let deathTick = null;
  let maxLevel = 1;
  let maxCoins = 0;
  let totalEnemiesSlain = 0;
  let totalChestsOpened = 0;
  let totalPotionsUsed = 0;
  let prevLevel = 1;
  let prevEnemyCount = vm.runInContext('state.enemies.length', context);
  let prevOpenedChests = 0;
  let prevPotions = 0;
  const traceHasher = crypto.createHash('sha256');

  const KEY_MAP = {
    U: 'ArrowUp',
    D: 'ArrowDown',
    L: 'ArrowLeft',
    R: 'ArrowRight',
    P: 'p',
  };

  function readRawState() {
    return vm.runInContext(`({
      running: state.running,
      level: state.level,
      seed: state.seed,
      player: { x: state.player.x, y: state.player.y, hp: state.player.hp, atk: state.player.atk },
      stairs: { x: state.stairs.x, y: state.stairs.y },
      enemies: state.enemies.map(e => ({ x: e.x, y: e.y, type: e.type, hp: e.hp })),
      chests: state.chests.map(c => ({ x: c.x, y: c.y, opened: c.opened })),
      potionsOnMap: state.potionsOnMap.map(p => ({ x: p.x, y: p.y })),
      potionsInv: state.inventory.potions,
      coins: state.coins,
      dungeonName: state.dungeonName,
      map: state.map,
      fog: state.fog,
    })`, context);
  }

  function recordTrace(action, st) {
    const line = `${tick}|${action}|${st.running ? 1 : 0}|L${st.level}|${st.player.x},${st.player.y}|hp${st.player.hp}|atk${st.player.atk}|c${st.coins}|p${st.potionsInv}|e${st.enemies.length}\n`;
    traceHasher.update(line);
  }

  // Record initial state (tick 0)
  recordTrace('INIT', readRawState());

  function step(action) {
    const stBefore = readRawState();
    if (!stBefore.running) {
      return getState();
    }
    tick += 1;
    const tok = String(action || 'N').toUpperCase();
    const key = KEY_MAP[tok];
    if (key) {
      windowMock.dispatchEvent('keydown', { key, preventDefault: () => {} });
    }
    const st = readRawState();
    if (st.level > maxLevel) maxLevel = st.level;
    if (st.coins > maxCoins) maxCoins = st.coins;

    if (st.level === prevLevel) {
      if (st.enemies.length < prevEnemyCount) {
        totalEnemiesSlain += (prevEnemyCount - st.enemies.length);
      }
      const openedNow = st.chests.filter((c) => c.opened).length;
      if (openedNow > prevOpenedChests) {
        totalChestsOpened += (openedNow - prevOpenedChests);
      }
      if (tok === 'P' && st.potionsInv < prevPotions) {
        totalPotionsUsed += (prevPotions - st.potionsInv);
      }
    } else {
      prevLevel = st.level;
    }
    prevEnemyCount = st.enemies.length;
    prevOpenedChests = st.chests.filter((c) => c.opened).length;
    prevPotions = st.potionsInv;

    if ((!st.running || st.player.hp <= 0) && deathTick === null) {
      deathTick = tick;
    }

    recordTrace(tok, st);
    return getState();
  }

  function getState() {
    const st = readRawState();
    const dead = (!st.running || st.player.hp <= 0);
    return {
      running: st.running,
      dead,
      alertCount,
      lastAlert,
      tick,
      deathTick,
      level: st.level,
      maxLevel,
      seed: st.seed,
      player: st.player,
      stairs: st.stairs,
      enemyCount: st.enemies.length,
      enemies: st.enemies,
      chests: st.chests,
      potionsOnMap: st.potionsOnMap,
      potionsInv: st.potionsInv,
      coins: st.coins,
      maxCoins,
      dungeonName: st.dungeonName,
      totalEnemiesSlain,
      totalChestsOpened,
      totalPotionsUsed,
      progressScore: (maxLevel - 1) * 100 + maxCoins,
      mapWidth: st.map[0].length,
      mapHeight: st.map.length,
      hasLastRaf: typeof lastRaf === 'function',
    };
  }

  // Strictly fog-of-war-respecting observation for agents (no peeking at hidden tiles!)
  function getVisibleState() {
    const st = readRawState();
    const h = st.map.length;
    const w = st.map[0].length;
    const visMap = Array.from({ length: h }, (_, y) =>
      Array.from({ length: w }, (_, x) => (st.fog[y][x] ? -1 : st.map[y][x]))
    );
    const isVis = (x, y) => y >= 0 && y < h && x >= 0 && x < w && st.fog[y][x] === 0;
    return {
      level: st.level,
      player: { ...st.player },
      potionsInv: st.potionsInv,
      coins: st.coins,
      mapWidth: w,
      mapHeight: h,
      visMap, // -1 fogged, 0 floor, 1 wall
      stairs: isVis(st.stairs.x, st.stairs.y) ? { ...st.stairs } : null,
      enemies: st.enemies.filter((e) => isVis(e.x, e.y)),
      chests: st.chests.filter((c) => !c.opened && isVis(c.x, c.y)),
      potionsOnMap: st.potionsOnMap.filter((p) => isVis(p.x, p.y)),
    };
  }

  function getTraceDigest() {
    return traceHasher.copy().digest('hex');
  }

  function getDeterminismHash(actions) {
    const h = crypto.createHash('sha256');
    h.update(`ext_html_dungeon_crawl|${PINNED_SHA}|seed=${seed}|`);
    h.update(JSON.stringify(actions));
    h.update(`|trace=${getTraceDigest()}`);
    return `sha256:${h.digest('hex')}`;
  }

  return {
    step,
    getState,
    getVisibleState,
    getDeterminismHash,
    getTraceDigest,
    getMessages: () => messages.slice(-20),
  };
}

module.exports = {
  createDungeonCrawlEnv,
  UPSTREAM_HTML_PATH,
  PINNED_SHA,
  PINNED_SHA_SHORT,
  TICK_RATE_HZ,
};
