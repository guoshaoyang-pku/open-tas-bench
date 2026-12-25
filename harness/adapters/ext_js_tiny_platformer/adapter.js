'use strict';
/**
 * Headless deterministic Node.js VM adapter for jakesgordon/javascript-tiny-platformer (MIT).
 * Loads unmodified upstream platformer.js and level.json inside an isolated Node vm context.
 * No upstream files are modified on disk; no sprites or audio assets are copied.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const UPSTREAM_REPO = 'https://github.com/jakesgordon/javascript-tiny-platformer';
const UPSTREAM_COMMIT_SHA = '50cbd06c410efe768b7c76f4458387a194130339';
const UPSTREAM_LICENSE = 'MIT';
const GAME_ID = 'ext_js_tiny_platformer';
const TICK_RATE_HZ = 60;
const STEP_DT = 1 / TICK_RATE_HZ;
const TILE = 32;
const MAP_TW = 64;
const MAP_TH = 48;
const WORLD_W = MAP_TW * TILE;
const WORLD_H = MAP_TH * TILE;

const UPSTREAM_DIR = path.join(__dirname, 'upstream');
const PLATFORMER_JS_PATH = path.join(UPSTREAM_DIR, 'platformer.js');
const LEVEL_JSON_PATH = path.join(UPSTREAM_DIR, 'level.json');

const BASE_EPOCH_MS = 1700000000000;

const ACTION_TOKENS = ['N', 'L', 'R', 'J', 'LJ', 'RJ'];

function createSeededRng(seed) {
  let state = (Number(seed) >>> 0);
  if (state === 0) state = 1;
  let calls = 0;
  return {
    random() {
      calls++;
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    },
    getCalls() { return calls; },
    getState() { return state; },
  };
}

function sha256Hex(str) {
  return crypto.createHash('sha256').update(str).digest('hex');
}

function decodeAction(token) {
  const t = String(token || 'N').toUpperCase();
  return {
    left: t.includes('L'),
    right: t.includes('R'),
    jump: t.includes('J'),
  };
}

function createMockCtx() {
  return {
    clearRect() {},
    fillRect() {},
    fillStyle: '',
    globalAlpha: 1,
    save() {},
    restore() {},
  };
}

/**
 * Create a fresh isolated simulation instance for the given RNG seed.
 */
function createSession(seed = 42) {
  const sourceRaw = fs.readFileSync(PLATFORMER_JS_PATH, 'utf8');
  const levelRaw = fs.readFileSync(LEVEL_JSON_PATH, 'utf8');
  const levelData = JSON.parse(levelRaw);

  // Inject read-only inspection hooks into the in-memory copy ONLY (upstream file untouched).
  const hookSnippet = `
    window.__otb = {
      step: function() { update(step); },
      onkey: onkey,
      getState: function() {
        return {
          player: {
            x: player.x, y: player.y, dx: player.dx, dy: player.dy,
            ddx: player.ddx, ddy: player.ddy,
            falling: !!player.falling, jumping: !!player.jumping,
            left: !!player.left, right: !!player.right, jump: !!player.jump,
            collected: player.collected, killed: player.killed,
            start: { x: player.start.x, y: player.start.y },
          },
          treasure: treasure.map(function(t) { return { x: t.x, y: t.y, collected: !!t.collected }; }),
          monsters: monsters.map(function(m) { return { x: m.x, y: m.y, dx: m.dx, dead: !!m.dead, left: !!m.left, right: !!m.right }; }),
          deaths: window.__otbDeaths || 0,
        };
      },
      getPlayerRef: function() { return player; },
      getCells: function() { return cells; },
      getTreasureRef: function() { return treasure; },
      getMonstersRef: function() { return monsters; },
    };
  `;

  // Instrument killPlayer in memory only to accurately count exact deaths without altering physics.
  const instrumented = sourceRaw
    .replace(
      'function killPlayer(player) {',
      'function killPlayer(player) { window.__otbDeaths = (window.__otbDeaths || 0) + 1; if (window.__otbOnDeath) window.__otbOnDeath();'
    )
    .replace(
      'get("level.json", function(req) {',
      hookSnippet + '\n  get("level.json", function(req) {'
    );

  const rng = createSeededRng(seed);
  let virtualMs = BASE_EPOCH_MS;
  let tick = 0;
  let firstDeathTick = null;
  let minTreasureDist = Infinity;

  const listeners = {};
  const mockCanvas = {
    width: WORLD_W,
    height: WORLD_H,
    getContext() { return createMockCtx(); },
  };
  const mockDocument = {
    getElementById(id) { return id === 'canvas' ? mockCanvas : null; },
    addEventListener(type, fn) {
      if (!listeners[type]) listeners[type] = [];
      listeners[type].push(fn);
    },
    removeEventListener() {},
  };

  class MockXHR {
    constructor() {
      this.readyState = 0;
      this.status = 0;
      this.responseText = '';
      this.onreadystatechange = null;
    }
    open(_method, url) { this._url = url; }
    send() {
      if (this._url === 'level.json') {
        this.readyState = 4;
        this.status = 200;
        this.responseText = levelRaw;
        if (this.onreadystatechange) this.onreadystatechange();
      }
    }
  }

  class MockFPSMeter {
    tickStart() {}
    tick() {}
  }

  const windowObj = {
    __otbDeaths: 0,
    __otbOnDeath() {
      if (firstDeathTick === null) firstDeathTick = tick + 1;
    },
    performance: { now() { return virtualMs - BASE_EPOCH_MS; } },
    requestAnimationFrame() { return 0; },
    setTimeout() { return 0; },
    clearTimeout() {},
  };

  const sandbox = {
    window: windowObj,
    document: mockDocument,
    XMLHttpRequest: MockXHR,
    FPSMeter: MockFPSMeter,
    Math: Object.create(Math, {
      random: { value: () => rng.random(), enumerable: false, writable: false },
    }),
    Date: Object.assign(function() { return new Date(virtualMs); }, {
      now: () => virtualMs,
    }),
    JSON,
    console,
    setTimeout() { return 0; },
    clearTimeout() {},
    requestAnimationFrame() { return 0; },
  };

  vm.createContext(sandbox);
  vm.runInContext(instrumented, sandbox, { filename: 'platformer.js' });

  const otb = windowObj.__otb;
  if (!otb) throw new Error('Failed to initialize window.__otb hooks');

  const initState = otb.getState();
  const totalTreasures = initState.treasure.length;
  const totalMonsters = initState.monsters.length;

  function applyAction(token) {
    const a = decodeAction(token);
    const ev = { preventDefault() {} };
    otb.onkey(ev, 37, a.left);
    otb.onkey(ev, 39, a.right);
    otb.onkey(ev, 32, a.jump);
  }

  const stateTraceHasher = crypto.createHash('sha256');

  function feedTrace(state) {
    const line = [
      tick,
      state.player.x.toFixed(6),
      state.player.y.toFixed(6),
      state.player.dx.toFixed(6),
      state.player.dy.toFixed(6),
      state.player.collected,
      state.player.killed,
      state.deaths,
    ].join(',') + '\n';
    stateTraceHasher.update(line);
  }

  function step(token = 'N') {
    applyAction(token);
    virtualMs += 1000 / TICK_RATE_HZ;
    otb.step();
    tick++;
    const st = otb.getState();
    feedTrace(st);
    return st;
  }

  function getState() {
    return otb.getState();
  }

  function cloneSnapshot() {
    const p = otb.getPlayerRef();
    const tr = otb.getTreasureRef();
    const ms = otb.getMonstersRef();
    return {
      tick,
      deaths: windowObj.__otbDeaths || 0,
      firstDeathTick,
      player: {
        x: p.x, y: p.y, dx: p.dx, dy: p.dy, ddx: p.ddx, ddy: p.ddy,
        falling: !!p.falling, jumping: !!p.jumping,
        left: !!p.left, right: !!p.right, jump: !!p.jump,
        collected: p.collected, killed: p.killed,
      },
      treasure: tr.map(t => !!t.collected),
      monsters: ms.map(m => ({
        x: m.x, y: m.y, dx: m.dx, dy: m.dy, ddx: m.ddx, ddy: m.ddy,
        falling: !!m.falling, jumping: !!m.jumping,
        left: !!m.left, right: !!m.right, dead: !!m.dead,
      })),
    };
  }

  function restoreSnapshot(snap) {
    tick = snap.tick;
    windowObj.__otbDeaths = snap.deaths;
    firstDeathTick = snap.firstDeathTick;
    const p = otb.getPlayerRef();
    Object.assign(p, snap.player);
    const tr = otb.getTreasureRef();
    for (let i = 0; i < tr.length; i++) tr[i].collected = snap.treasure[i];
    const ms = otb.getMonstersRef();
    for (let i = 0; i < ms.length; i++) Object.assign(ms[i], snap.monsters[i]);
  }

  function getDeterminismHash(actions) {
    const st = otb.getState();
    const payload = JSON.stringify({
      game_id: GAME_ID,
      commit_sha: UPSTREAM_COMMIT_SHA,
      tick,
      rng_calls: rng.getCalls(),
      actions_sha256: sha256Hex(JSON.stringify(actions)),
      trace_sha256: stateTraceHasher.digest('hex'),
      final_state: st,
    });
    return 'sha256:' + sha256Hex(payload);
  }

  function getCells() {
    return otb.getCells();
  }

  return {
    seed,
    totalTreasures,
    totalMonsters,
    levelData,
    step,
    getState,
    getCells,
    getTick: () => tick,
    getRngCalls: () => rng.getCalls(),
    getFirstDeathTick: () => firstDeathTick,
    cloneSnapshot,
    restoreSnapshot,
    getDeterminismHash,
  };
}

function replayActions(actions, seed = 42) {
  const s = createSession(seed);
  const t0 = process.hrtime.bigint();
  let lastState = s.getState();
  for (let i = 0; i < actions.length; i++) {
    lastState = s.step(actions[i]);
  }
  const elapsedSec = Number(process.hrtime.bigint() - t0) / 1e9;
  const detHash = s.getDeterminismHash(actions);
  const actionsSha = 'sha256:' + sha256Hex(JSON.stringify(actions));
  return {
    seed,
    ticks: s.getTick(),
    rng_calls: s.getRngCalls(),
    final_state: lastState,
    first_death_tick: s.getFirstDeathTick(),
    total_treasures: s.totalTreasures,
    total_monsters: s.totalMonsters,
    actions_sha256: actionsSha,
    determinism_hash: detHash,
    elapsed_sec: Number(elapsedSec.toFixed(4)),
  };
}

module.exports = {
  UPSTREAM_REPO,
  UPSTREAM_COMMIT_SHA,
  UPSTREAM_LICENSE,
  GAME_ID,
  TICK_RATE_HZ,
  STEP_DT,
  TILE,
  MAP_TW,
  MAP_TH,
  WORLD_W,
  WORLD_H,
  ACTION_TOKENS,
  createSession,
  replayActions,
  sha256Hex,
};
