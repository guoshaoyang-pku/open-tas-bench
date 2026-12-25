'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const UPSTREAM_DIR = '/tmp/open-tas-ext-batch13/js13kGames-Entry';
const PINNED_SHA = 'efdc2aff1faec568ed4d9df57b2507803d839f84';
const PINNED_SHA_SHORT = 'efdc2aff1fae';
const TICK_RATE_HZ = 1; // turn-based: 1 turn per step

const SCRIPT_ORDER = [
  'util.js',
  'messages.js',
  'terminal.js',
  'entities.js',
  'BSP.js',
  'items.js',
  'dungeon.js',
  'scenes.js',
  'main.js',
];

const KEY_CODES = {
  L: 37,
  U: 38,
  R: 39,
  D: 40,
};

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
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    fillRect: noop,
    strokeRect: noop,
    fillText: noop,
    beginPath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    fill: noop,
    stroke: noop,
    createLinearGradient: () => grad,
  };
}

function createMockElement(tag, id) {
  const listeners = new Map();
  return {
    tagName: tag.toUpperCase(),
    id: id || '',
    width: 600,
    height: 640,
    value: '',
    scrollTop: 0,
    scrollHeight: 0,
    style: {},
    focus: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 600, height: 640 }),
    getContext: () => createNoopCtx(),
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent: (type, ev) => {
      const fns = listeners.get(type) || [];
      for (const fn of fns) {
        fn(ev || { type, preventDefault: () => {} });
      }
    },
  };
}

function createBspRoguelikeEnv(seed = 42, options = {}) {
  const upstreamDir = options.upstreamDir || UPSTREAM_DIR;

  const canvas = createMockElement('canvas', 'screen');
  canvas.width = 600;
  canvas.height = 640;
  const terminalWindow = createMockElement('textarea', 'terminal-window');
  const terminalInput = createMockElement('input', 'terminal-input');
  const docListeners = new Map();

  const documentMock = {
    getElementById: (id) => {
      if (id === 'screen') return canvas;
      if (id === 'terminal-window') return terminalWindow;
      if (id === 'terminal-input') return terminalInput;
      return createMockElement('div', id);
    },
    addEventListener: (type, fn) => {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    dispatchEvent: (type, ev) => {
      const fns = docListeners.get(type) || [];
      for (const fn of fns) {
        fn(ev || { type, preventDefault: () => {} });
      }
    },
  };

  const seededMath = Object.create(Math);
  seededMath.random = makeSeededRandom(seed);

  const context = {
    console,
    Math: seededMath,
    document: documentMock,
    setInterval: () => 1,
    clearInterval: () => {},
    setTimeout: () => 1,
    clearTimeout: () => {},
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
    Math_orig: Math,
  };
  context.globalThis = context;
  vm.createContext(context);

  for (const fname of SCRIPT_ORDER) {
    const code = fs.readFileSync(path.join(upstreamDir, fname), 'utf8');
    vm.runInContext(code, context, { filename: fname });
  }

  // Enter dungeon cleanly via the upstream MenuScene NEW GAME button
  vm.runInContext('gameLoop()', context);
  const btnRect = vm.runInContext(
    '({x: control.cur_scene.buttons[0].centerx, y: control.cur_scene.buttons[0].centery})',
    context
  );
  canvas.dispatchEvent('click', {
    type: 'click',
    clientX: btnRect.x,
    clientY: btnRect.y,
    preventDefault: () => {},
  });
  vm.runInContext('gameLoop()', context);

  let tick = 0;
  let deathTick = null;
  let maxLevel = 1;
  let enemiesSlain = 0;
  let totalTurns = 0;
  let prevDungeon = vm.runInContext('control.cur_scene.dungeon', context);
  let prevEnemyCount = countLiveEnemies(prevDungeon);
  let prevLevel = 1;
  let prevProgramsLen = 0;
  let prevScriptsLen = 0;
  let itemsCollected = 0;
  let maxVersion = 1;
  let peakLatency = 80;
  const traceHash = crypto.createHash('sha256');

  function countLiveEnemies(dungeon) {
    if (!dungeon || !dungeon.entities) return 0;
    let c = 0;
    for (let i = 0; i < dungeon.entities.length; i++) {
      const e = dungeon.entities[i];
      if (e && e.type === 'enemy' && !e.destroy && e.hp > 0) c++;
    }
    return c;
  }

  function readRawState() {
    const data = context.DATA;
    const gameOver = Boolean(context.GAME_OVER);
    const dungeon = context.control && context.control.cur_scene
      ? context.control.cur_scene.dungeon
      : null;
    const pAt = dungeon && dungeon.player_at ? { x: dungeon.player_at.x, y: dungeon.player_at.y } : null;
    const pStatus = dungeon && dungeon.player && dungeon.player.status
      ? { stun: dungeon.player.status.stun, poison: dungeon.player.status.poison }
      : { stun: 0, poison: 0 };
    const enemiesRemaining = countLiveEnemies(dungeon);

    return {
      tick,
      dead: gameOver,
      deathTick,
      level: data.level,
      maxLevel,
      latency: data.latency,
      peakLatency,
      version: data.version,
      maxVersion,
      bits: data.bits,
      memory: data.memory,
      passwords: data.passwords,
      programs: data.programs.slice(),
      installed: data.installed.slice(),
      scripts: data.scripts.slice(),
      enemiesSlain,
      enemiesRemaining,
      itemsCollected,
      player: pAt,
      status: pStatus,
      dungeonSize: dungeon ? dungeon.size : 40,
      progressScore: 100 * (maxLevel - 1) + 10 * enemiesSlain,
    };
  }

  function getVisibleState() {
    const dungeon = context.control.cur_scene.dungeon;
    const size = dungeon.size;
    const data = context.DATA;
    const pAt = dungeon.player_at ? { x: dungeon.player_at.x, y: dungeon.player_at.y } : null;

    const visGrid = [];
    const enemies = [];
    const items = [];
    const traps = [];
    const firewalls = [];
    let goal = null;

    for (let y = 0; y < size; y++) {
      const row = [];
      for (let x = 0; x < size; x++) {
        const t = dungeon.grid[y][x];
        if (t.fow === -1) {
          row.push(-1); // unexplored fog
        } else if (t.isWall) {
          row.push(1); // wall
        } else {
          row.push(0); // walkable floor/hall
          if (t.entity && t.entity.type === 'goal') {
            goal = { x, y };
          }
          if (t.fow === 1) {
            if (t.entity && t.entity.type === 'enemy' && !t.entity.destroy) {
              enemies.push({
                x,
                y,
                _class: t.entity._class,
                hp: t.entity.hp,
                ac: t.entity.ac,
                explosion: t.entity.status ? t.entity.status.explosion : 3,
              });
            } else if (t.entity && t.entity.type === 'firewall' && !t.entity.destroy) {
              firewalls.push({ x, y });
            }
            if (t.item) {
              items.push({ x, y, name: t.item });
            }
            if (t.trap && t.trap !== 'exit') {
              traps.push({ x, y, name: t.trap });
            }
          }
        }
      }
      visGrid.push(row);
    }

    return {
      tick,
      dead: Boolean(context.GAME_OVER),
      level: data.level,
      latency: data.latency,
      version: data.version,
      bits: data.bits,
      memory: data.memory,
      passwords: data.passwords,
      programs: data.programs.slice(),
      installed: data.installed.slice(),
      scripts: data.scripts.slice(),
      player: pAt,
      status: dungeon.player ? { stun: dungeon.player.status.stun, poison: dungeon.player.status.poison } : { stun: 0, poison: 0 },
      size,
      visGrid,
      enemies,
      items,
      traps,
      firewalls,
      goal,
    };
  }

  function recordStepDigest(action, st) {
    const line = [
      tick,
      action,
      st.level,
      st.latency,
      st.version,
      st.bits,
      st.passwords,
      st.enemiesSlain,
      st.dead ? 1 : 0,
      st.player ? `${st.player.x},${st.player.y}` : 'none',
    ].join('|');
    traceHash.update(line + '\n');
  }

  function step(action) {
    if (context.GAME_OVER) {
      return readRawState();
    }

    const tok = String(action || 'N');

    if (tok.startsWith('CMD:')) {
      const cmd = tok.slice(4);
      terminalInput.value = cmd;
      documentMock.dispatchEvent('keydown', {
        type: 'keydown',
        key: 'Enter',
        keyCode: 13,
        preventDefault: () => {},
      });
      vm.runInContext('gameLoop()', context);
    } else if (KEY_CODES[tok]) {
      const kc = KEY_CODES[tok];
      documentMock.dispatchEvent('keydown', {
        type: 'keydown',
        keyCode: kc,
        preventDefault: () => {},
      });
      vm.runInContext('gameLoop()', context);
      documentMock.dispatchEvent('keyup', {
        type: 'keyup',
        keyCode: kc,
        preventDefault: () => {},
      });
    } else {
      // 'N' or unknown: run a noop gameLoop tick
      vm.runInContext('gameLoop()', context);
    }

    tick += 1;
    totalTurns += 1;

    const curDungeon = context.control.cur_scene.dungeon;
    const curLevel = context.DATA.level;
    if (curLevel > maxLevel) maxLevel = curLevel;
    if (context.DATA.version > maxVersion) maxVersion = context.DATA.version;
    if (context.DATA.latency > peakLatency) peakLatency = context.DATA.latency;

    // Count items collected
    const curProgramsLen = context.DATA.programs.length + context.DATA.installed.length;
    const curScriptsLen = context.DATA.scripts.length;
    if (curProgramsLen > prevProgramsLen) {
      itemsCollected += (curProgramsLen - prevProgramsLen);
    }
    if (curScriptsLen > prevScriptsLen) {
      itemsCollected += (curScriptsLen - prevScriptsLen);
    }
    prevProgramsLen = curProgramsLen;
    prevScriptsLen = curScriptsLen;

    // Count enemies slain strictly on the same floor
    if (curDungeon === prevDungeon && curLevel === prevLevel) {
      const curEnemyCount = countLiveEnemies(curDungeon);
      if (curEnemyCount < prevEnemyCount) {
        enemiesSlain += (prevEnemyCount - curEnemyCount);
      }
      prevEnemyCount = curEnemyCount;
    } else {
      // Floor transitioned
      prevDungeon = curDungeon;
      prevLevel = curLevel;
      prevEnemyCount = countLiveEnemies(curDungeon);
    }

    if (context.GAME_OVER && deathTick === null) {
      deathTick = tick;
    }

    const st = readRawState();
    recordStepDigest(tok, st);
    return st;
  }

  function getTraceDigest() {
    return traceHash.copy().digest('hex');
  }

  function getDeterminismHash(actions) {
    const st = readRawState();
    const h = crypto.createHash('sha256');
    h.update(JSON.stringify({
      pinned_sha: PINNED_SHA,
      seed,
      actions_len: actions.length,
      actions_sha: crypto.createHash('sha256').update(actions.join(',')).digest('hex'),
      trace_sha: getTraceDigest(),
      progressScore: st.progressScore,
      tick: st.tick,
      level: st.level,
      maxLevel: st.maxLevel,
      latency: st.latency,
      version: st.version,
      bits: st.bits,
      enemiesSlain: st.enemiesSlain,
      deathTick: st.deathTick,
    }));
    return 'sha256:' + h.digest('hex');
  }

  return {
    step,
    getState: readRawState,
    getVisibleState,
    getTraceDigest,
    getDeterminismHash,
  };
}

module.exports = {
  UPSTREAM_DIR,
  PINNED_SHA,
  PINNED_SHA_SHORT,
  TICK_RATE_HZ,
  createBspRoguelikeEnv,
};
