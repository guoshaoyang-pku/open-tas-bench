'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const GAME_ID = 'ext_learn_to_code_cat';
const PINNED_COMMIT_PREFIX = 'ce49bf0b2c72';
const DEFAULT_UPSTREAM_DIR = '/tmp/open-tas-ext-batch8/learn-to-code-cat';
const TICK_RATE_HZ = 2; // matches CatScript.commandDelay = 0.5s exactly
const STEP_DT = 0.5;
const UPSTREAM_SCRIPTS = [
  'grid.js',
  'blockade.js',
  'cat.js',
  'levels.js',
  'ui.js',
  'game.js',
];

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getUpstreamCommit(upstreamDir) {
  const sha = execFileSync('git', ['-C', upstreamDir, 'rev-parse', 'HEAD'], {
    encoding: 'utf8',
  }).trim();
  if (!sha.startsWith(PINNED_COMMIT_PREFIX)) {
    throw new Error(
      `Upstream commit mismatch: expected prefix ${PINNED_COMMIT_PREFIX}, got ${sha}`
    );
  }
  return sha;
}

function makeNoopCtx() {
  const gradient = { addColorStop() {} };
  const target = {
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    ellipse() {},
    rect() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    fill() {},
    stroke() {},
    fillRect() {},
    strokeRect() {},
    clearRect() {},
    fillText() {},
    strokeText() {},
    drawImage() {},
    translate() {},
    rotate() {},
    scale() {},
    clip() {},
    setLineDash() {},
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    measureText: (t) => ({ width: String(t || '').length * 8 }),
  };
  return new Proxy(target, {
    get(obj, prop) {
      if (prop in obj) return obj[prop];
      return () => {};
    },
    set(obj, prop, val) {
      obj[prop] = val;
      return true;
    },
  });
}

function createEnv(options = {}) {
  const upstreamDir = options.upstreamDir || DEFAULT_UPSTREAM_DIR;
  const seed = Number.isInteger(options.seed) ? options.seed : 42;
  const commitSha = getUpstreamCommit(upstreamDir);

  let rngCalls = 0;
  const seededRandom = mulberry32(seed);
  const trackedRandom = () => {
    rngCalls += 1;
    return seededRandom();
  };

  let fakeNowMs = 1700000000000;
  const canvasCtx = makeNoopCtx();
  const canvasEl = {
    id: 'gameCanvas',
    width: 1200,
    height: 600,
    style: {},
    addEventListener() {},
    getContext() {
      return canvasCtx;
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 1200, height: 600 };
    },
  };

  const sandbox = {
    console: { log() {}, warn() {}, error() {}, info() {} },
    Math: Object.create(Math, {
      random: { value: trackedRandom, enumerable: false },
    }),
    Date: class FakeDate extends Date {
      static now() {
        return fakeNowMs;
      }
    },
    performance: { now: () => fakeNowMs - 1700000000000 },
    requestAnimationFrame() {
      // Controlled manually by adapter; never auto-loop in headless mode.
      return 0;
    },
    cancelAnimationFrame() {},
    setTimeout: () => 0,
    clearTimeout() {},
    setInterval: () => 0,
    clearInterval() {},
    Image: class FakeImage {
      constructor() {
        this.width = 0;
        this.height = 0;
        this.complete = false;
        this.onload = null;
        this.onerror = null;
      }
      set src(_v) {
        this._src = _v;
      }
      get src() {
        return this._src || '';
      }
    },
    document: {
      getElementById(id) {
        return id === 'gameCanvas' ? canvasEl : null;
      },
      addEventListener() {},
      removeEventListener() {},
    },
    window: null,
  };
  sandbox.window = sandbox;

  const context = vm.createContext(sandbox);
  for (const rel of UPSTREAM_SCRIPTS) {
    const abs = path.join(upstreamDir, rel);
    const code = fs.readFileSync(abs, 'utf8');
    vm.runInContext(code, context, { filename: rel });
  }

  // Boot upstream init() cleanly
  vm.runInContext('window.onload();', context);

  // Spawn cat deterministically by entering playing mode and advancing 1 idle frame
  // so initial cat state (spawn position & RNG-chosen direction) is immediately observable.
  let stepsExecuted = 0;
  let scriptStarted = false;
  let userBlocksPlaced = 0;
  const placedCoords = [];
  const trajectory = [];

  function getSnapshot() {
    const snap = vm.runInContext(
      `(() => {
        const cat = catManager.cats.length > 0 ? catManager.cats[0] : null;
        return {
          uiState: uiManager.gameState,
          levelComplete: Boolean(gameState.levelComplete),
          gameOver: Boolean(gameState.gameOver),
          gameOverReason: gameState.gameOverReason || '',
          goalX: goalPosition.gridX,
          goalY: goalPosition.gridY,
          goalReached: Boolean(goalPosition.reached),
          catSpawned: Boolean(cat),
          catX: cat ? cat.gridX : null,
          catY: cat ? cat.gridY : null,
          catDir: cat ? cat.direction : null,
          scriptRunning: Boolean(catManager.script.isRunning),
          blocksPlaced: uiManager.blocksPlaced,
          userBlocks: uiManager.userPlacedBlocks.map(b => ({
            id: b.id,
            x: b.gridX,
            y: b.gridY,
          })),
          worldWidth: gridSystem.worldWidth,
          worldHeight: gridSystem.worldHeight,
          solidBlocks: blockades
            .filter(b => b.type === 'building' || b.type === 'smokestack' || b.type === 'platform')
            .map(b => ({
              x: b.gridX,
              y: b.gridY,
              w: b.gridWidth,
              h: b.gridHeight,
              isUser: Boolean(b.id && b.id.startsWith('user_')),
            })),
        };
      })()`,
      context
    );
    snap.stepsExecuted = stepsExecuted;
    snap.rngCalls = rngCalls;
    snap.fakeNowMs = fakeNowMs;
    return snap;
  }

  function applyAction(action) {
    if (action === 'START_GAME') {
      vm.runInContext(
        `uiManager.gameState = 'playing'; update(0);`,
        context
      );
      fakeNowMs += 1;
      const s = getSnapshot();
      if (s.catSpawned) {
        trajectory.push([s.catX, s.catY, s.catDir]);
      }
      return s;
    }

    if (typeof action === 'string' && action.startsWith('PLACE:')) {
      const coords = action.slice('PLACE:'.length).split(',');
      const gx = Number(coords[0]);
      const gy = Number(coords[1]);
      if (!Number.isInteger(gx) || !Number.isInteger(gy)) {
        throw new Error(`Invalid PLACE action: ${action}`);
      }
      const ok = vm.runInContext(
        `uiManager.placeBlockOnMap(uiManager.simpleBlockType, ${gx}, ${gy});`,
        context
      );
      fakeNowMs += 1;
      if (ok) {
        userBlocksPlaced += 1;
        placedCoords.push([gx, gy]);
      }
      return getSnapshot();
    }

    if (action === 'START_CAT') {
      vm.runInContext(`catManager.startEducationalLevel();`, context);
      scriptStarted = true;
      fakeNowMs += 1;
      const s = getSnapshot();
      if (s.catSpawned) {
        trajectory.push([s.catX, s.catY, s.catDir]);
      }
      return s;
    }

    if (action === 'STEP') {
      vm.runInContext(`update(${STEP_DT});`, context);
      fakeNowMs += STEP_DT * 1000;
      stepsExecuted += 1;
      const s = getSnapshot();
      if (s.catSpawned) {
        trajectory.push([s.catX, s.catY, s.catDir]);
      }
      return s;
    }

    throw new Error(`Unknown action: ${action}`);
  }

  function replayActions(actions) {
    const hash = crypto.createHash('sha256');
    let lastSnap = getSnapshot();
    for (let i = 0; i < actions.length; i++) {
      const act = actions[i];
      lastSnap = applyAction(act);
      hash.update(
        JSON.stringify({
          i,
          a: act,
          ui: lastSnap.uiState,
          x: lastSnap.catX,
          y: lastSnap.catY,
          d: lastSnap.catDir,
          lc: lastSnap.levelComplete,
          go: lastSnap.gameOver,
          bp: lastSnap.blocksPlaced,
          ub: lastSnap.userBlocks.map((b) => [b.id, b.x, b.y]),
        }) + '\n'
      );
    }
    return {
      snapshot: lastSnap,
      determinism_hash: 'sha256:' + hash.digest('hex'),
      trajectory,
      userBlocksPlaced,
      placedCoords,
      scriptStarted,
      stepsExecuted,
      rngCalls,
      commitSha,
    };
  }

  return {
    commitSha,
    seed,
    tickRateHz: TICK_RATE_HZ,
    getSnapshot,
    applyAction,
    replayActions,
  };
}

module.exports = {
  GAME_ID,
  PINNED_COMMIT_PREFIX,
  DEFAULT_UPSTREAM_DIR,
  TICK_RATE_HZ,
  STEP_DT,
  UPSTREAM_SCRIPTS,
  getUpstreamCommit,
  createEnv,
};
