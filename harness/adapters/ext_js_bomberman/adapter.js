'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const UPSTREAM_DIR = '/tmp/open-tas-ext-batch14/bomberman';
const PINNED_SHA = 'c0718cc7aaefb34ec62a83a93d2de2f258a2034c';
const TICK_RATE_HZ = 60;
const DT_MS = 1000 / TICK_RATE_HZ;
const TILE_SIZE = 70;
const CANVAS_W = 1190; // 17 * 70
const CANVAS_H = 630;  // 9 * 70
const BASE_EPOCH_MS = 1700000000000;

const CLEAR_TARGET = {
  level_id: 'default_maze_clear60_ko_p2_nodeath',
  min_blocks_destroyed: 60,
  min_enemy_ko: 1,
  require_no_death: true,
  max_ticks: 3600, // 60 s @ 60 Hz
};

// Action tokens for Player One (per 60 Hz tick):
//   N = neutral, U/D/L/R = arrow keys, B = plant bomb (ALT, keyCode 18)
//   Combined movement+bomb e.g. 'RB', 'LB', 'UB', 'DB' is accepted as well,
//   though upstream PlayerOne.keyPressCheck() prioritizes directions before ALT.
const VALID_ACTIONS = new Set(['N', 'U', 'D', 'L', 'R', 'B', 'UB', 'DB', 'LB', 'RB']);

function makeLcg(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function makeDomElement(id) {
  const classes = new Set();
  const el = {
    id,
    width: id === 'game' ? CANVAS_W : 0,
    height: id === 'game' ? CANVAS_H : 0,
    innerText: '',
    innerHTML: '',
    style: {},
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
    },
    addEventListener: () => {},
    removeEventListener: () => {},
    getContext: () => ({
      drawImage: () => {},
      clearRect: () => {},
      fillRect: () => {},
      fillText: () => {},
      beginPath: () => {},
      closePath: () => {},
      fill: () => {},
      stroke: () => {},
      save: () => {},
      restore: () => {},
      font: '',
      fillStyle: '',
    }),
  };
  return el;
}

function createBombermanEnv({ seed = 42, tickRateHz = TICK_RATE_HZ, enableHazardMaze = true } = {}) {
  if (!fs.existsSync(UPSTREAM_DIR)) {
    throw new Error(`Upstream checkout missing at ${UPSTREAM_DIR}`);
  }

  const dtMs = 1000 / tickRateHz;
  const rng = makeLcg(seed);

  let virtualTimeMs = 0;
  let tick = 0;
  let nextTimerId = 1;
  const timers = new Map(); // id -> { fireAt, interval, fn }
  const activeHazards = []; // tracked bombs { x, y, tileX, tileY, fireAtTick, source }

  const domElements = new Map();
  const getEl = (id) => {
    if (!domElements.has(id)) domElements.set(id, makeDomElement(id));
    return domElements.get(id);
  };
  // Pre-seed known IDs used by upstream Game / Timer / Score
  ['game', 'game-timer', 'player-one-score', 'player-two-score', 'highest-score',
   'next-game', 'quit-text', 'game-over'].forEach(getEl);

  const storage = new Map();
  const localStorageStub = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: (k) => storage.delete(k),
    clear: () => storage.clear(),
  };

  function FakeDate(...args) {
    if (!(this instanceof FakeDate)) return new Date(BASE_EPOCH_MS + virtualTimeMs).toString();
    return args.length === 0 ? new Date(BASE_EPOCH_MS + virtualTimeMs) : new Date(...args);
  }
  FakeDate.now = () => Math.floor(BASE_EPOCH_MS + virtualTimeMs);
  FakeDate.UTC = Date.UTC;
  FakeDate.parse = Date.parse;

  const scheduleTimer = (fn, delayMs, intervalMs = null) => {
    if (typeof fn !== 'function') return 0;
    const id = nextTimerId++;
    const fireAt = virtualTimeMs + Math.max(0, Number(delayMs) || 0);
    timers.set(id, { id, fireAt, interval: intervalMs, fn });
    return id;
  };
  const clearTimer = (id) => {
    timers.delete(id);
  };

  class FakeImage {
    constructor() {
      this.src = '';
      this.width = 0;
      this.height = 0;
    }
  }

  let explosionCount = 0;
  let lastHazardDropTick = 0;
  let p1BombsPlanted = 0;
  let p2BombsPlanted = 0;
  let hazardBombsPlanted = 0;
  let p1FirstDeathTick = null;
  let p2DeathTick = null;
  let p1LastBombTick = -999;
  let p2LastBombTick = -999;
  let p2Dir = 'L';
  let p2DirChangeTick = 0;

  const sandbox = {
    console,
    Math: Object.create(Math),
    Date: FakeDate,
    performance: { now: () => virtualTimeMs },
    setTimeout: (fn, ms) => scheduleTimer(fn, ms, null),
    clearTimeout: clearTimer,
    setInterval: (fn, ms) => scheduleTimer(fn, ms, Math.max(1, Number(ms) || 1)),
    clearInterval: clearTimer,
    requestAnimationFrame: (fn) => scheduleTimer(fn, dtMs, null),
    cancelAnimationFrame: clearTimer,
    Image: FakeImage,
    localStorage: localStorageStub,
    document: {
      getElementById: getEl,
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    window: null,
  };
  sandbox.Math.random = rng;
  sandbox.window = sandbox;

  const context = vm.createContext(sandbox);

  // CommonJS loader inside the isolated Node VM realm (no modifications to upstream files)
  const moduleCache = new Map();
  function loadUpstream(relOrAbsPath) {
    let resolved = relOrAbsPath;
    if (!path.isAbsolute(resolved)) {
      resolved = path.resolve(UPSTREAM_DIR, resolved);
    }
    if (!resolved.endsWith('.js') && fs.existsSync(resolved + '.js')) {
      resolved += '.js';
    }
    if (moduleCache.has(resolved)) {
      return moduleCache.get(resolved).exports;
    }
    const code = fs.readFileSync(resolved, 'utf8');
    const mod = { exports: {} };
    moduleCache.set(resolved, mod);
    const localRequire = (reqPath) => {
      if (reqPath.startsWith('.')) {
        return loadUpstream(path.resolve(path.dirname(resolved), reqPath));
      }
      throw new Error(`Unexpected external require '${reqPath}' from ${resolved}`);
    };
    const wrapped = `(function(exports, require, module, __filename, __dirname) {\n${code}\n})`;
    const fn = vm.runInContext(wrapped, context, { filename: resolved });
    fn(mod.exports, localRequire, mod, resolved, path.dirname(resolved));
    return mod.exports;
  }

  // Load unmodified upstream simulation modules
  const Game = loadUpstream('lib/game.js');
  const Bomb = loadUpstream('lib/bomb.js');
  const Explosion = loadUpstream('lib/explosion.js');
  const CollisionEngine = loadUpstream('lib/helpers/collisionEngine.js');
  const DefaultMap = loadUpstream('lib/defaultMap.js');
  const Player = loadUpstream('lib/player.js');

  // Verify upstream class wiring
  const canvasEl = getEl('game');
  const ctx2d = canvasEl.getContext('2d');
  const game = new Game(canvasEl, ctx2d, 'DefaultMap');
  game.map.loadBlocks();
  game.map.loadBreakables();
  game.configPlayers();
  // Upstream PlayerTwo constructor has typo `this.alive === true` instead of `= true`.
  // Set it on the live instance without patching upstream source.
  game.secondPlayer.alive = true;
  game.timer.setTimer();

  const initialBreakableCount = game.map.breakableBlocks.length;

  function flushTimers() {
    let guard = 0;
    while (guard++ < 500) {
      let earliest = null;
      for (const t of timers.values()) {
        if (t.fireAt <= virtualTimeMs + 1e-6) {
          if (!earliest || t.fireAt < earliest.fireAt || (t.fireAt === earliest.fireAt && t.id < earliest.id)) {
            earliest = t;
          }
        }
      }
      if (!earliest) break;
      if (earliest.interval != null) {
        earliest.fireAt += earliest.interval;
      } else {
        timers.delete(earliest.id);
      }
      earliest.fn();
    }
  }

  function recordBomb(bomb, source) {
    const bx = bomb.centerX;
    const by = bomb.centerY;
    const tx = Math.floor(bx / TILE_SIZE) * TILE_SIZE;
    const ty = Math.floor(by / TILE_SIZE) * TILE_SIZE;
    activeHazards.push({
      x: Math.round(bomb.x),
      y: Math.round(bomb.y),
      tileX: tx,
      tileY: ty,
      fireAtTick: tick + Math.round(bomb.fuseTime / dtMs),
      source,
    });
  }

  function trackExplosionDelta(prevBombCount) {
    if (game.map.bombs.length < prevBombCount) {
      explosionCount += (prevBombCount - game.map.bombs.length);
    }
    // Prune hazards whose fuse passed
    for (let i = activeHazards.length - 1; i >= 0; i--) {
      if (activeHazards[i].fireAtTick <= tick) {
        activeHazards.splice(i, 1);
      }
    }
  }

  function isSolidTile(tx, ty) {
    for (const b of game.map.blocks) {
      if (b.x === tx && b.y === ty) return true;
    }
    for (const b of game.map.breakableBlocks) {
      if (b.x === tx && b.y === ty) return true;
    }
    return false;
  }

  function dropHazardBomb() {
    // Pick an open non-solid tile (preferring near-mid/corridor tiles and occasionally near player)
    const candidates = [];
    for (let ty = 0; ty < CANVAS_H; ty += TILE_SIZE) {
      for (let tx = 0; tx < CANVAS_W; tx += TILE_SIZE) {
        if (isSolidTile(tx, ty)) continue;
        // Skip tiles already holding a hazard bomb
        if (activeHazards.some(h => h.tileX === tx && h.tileY === ty)) continue;
        const p1 = game.firstPlayer;
        const dist = Math.abs(tx + 35 - p1.centerX) + Math.abs(ty + 35 - p1.centerY);
        if (dist <= 420) candidates.push({ tx, ty, w: 3 });
        else candidates.push({ tx, ty, w: 1 });
      }
    }
    if (candidates.length === 0) return;
    let totalW = 0;
    for (const c of candidates) totalW += c.w;
    let pick = rng() * totalW;
    let chosen = candidates[0];
    for (const c of candidates) {
      pick -= c.w;
      if (pick <= 0) {
        chosen = c;
        break;
      }
    }
    const bomb = new Bomb(chosen.tx + 22, chosen.ty + 22, game);
    game.map.bombs.push(bomb);
    bomb.draw();
    hazardBombsPlanted++;
    recordBomb(bomb, 'hazard');
  }

  function p2RectBlocked(nx, ny, w, h) {
    if (nx < 3 || ny < 3 || nx + w > CANVAS_W - 2 || ny + h > CANVAS_H - 2) return true;
    for (const b of game.map.blocks) {
      if (nx < b.x + TILE_SIZE && nx + w > b.x && ny < b.y + TILE_SIZE && ny + h > b.y) return true;
    }
    for (const b of game.map.breakableBlocks) {
      if (nx < b.x + TILE_SIZE && nx + w > b.x && ny < b.y + TILE_SIZE && ny + h > b.y) return true;
    }
    return false;
  }

  function p2DangerAt(cx, cy) {
    let d = 0;
    for (const h of activeHazards) {
      const bx = h.tileX + 35;
      const by = h.tileY + 35;
      const dx = Math.abs(cx - bx);
      const dy = Math.abs(cy - by);
      const urgency = 1 / Math.max(8, h.fireAtTick - tick);
      if (dx < 48 && dy < 120) d += (120 - dy) * 20 * urgency + 500 * urgency;
      if (dy < 48 && dx < 120) d += (120 - dx) * 20 * urgency + 500 * urgency;
    }
    return d;
  }

  function stepRivalAI() {
    const p2 = game.secondPlayer;
    if (!p2.alive || !game.play) return;
    const p1 = game.firstPlayer;

    // Clear P2 keys (W=87, A=65, S=83, D=68, CTRL=17)
    game.keys[87] = false;
    game.keys[65] = false;
    game.keys[83] = false;
    game.keys[68] = false;
    game.keys[17] = false;

    const dirs = [
      { tok: 'U', dx: 0, dy: -p2.speed, key: 87 },
      { tok: 'D', dx: 0, dy: p2.speed, key: 83 },
      { tok: 'L', dx: -p2.speed, dy: 0, key: 65 },
      { tok: 'R', dx: p2.speed, dy: 0, key: 68 },
    ];

    const curDanger = p2DangerAt(p2.centerX, p2.centerY);
    if (curDanger > 0.25) {
      let bestDir = null;
      let bestScore = -Infinity;
      for (const c of dirs) {
        const nx = p2.x + c.dx;
        const ny = p2.y + c.dy;
        if (p2RectBlocked(nx, ny, p2.width, p2.height)) continue;
        const d = p2DangerAt(nx + p2.width / 2, ny + p2.height / 2);
        const s = -d;
        if (s > bestScore) {
          bestScore = s;
          bestDir = c;
        }
      }
      if (bestDir) {
        game.keys[bestDir.key] = true;
        p2Dir = bestDir.tok;
      }
      p2.keyPressCheck();
      return;
    }

    // Periodically steer roughly toward Player One or pick a random open lane
    if (tick - p2DirChangeTick >= 35) {
      p2DirChangeTick = tick;
      const dx = p1.centerX - p2.centerX;
      const dy = p1.centerY - p2.centerY;
      if (rng() < 0.65) {
        p2Dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : (dy > 0 ? 'D' : 'U');
      } else {
        const dirNames = ['U', 'D', 'L', 'R'];
        p2Dir = dirNames[Math.floor(rng() * 4)];
      }
    }

    // Drop a bomb periodically to carve blocks and threaten P1 (never before tick 120)
    const distToP1 = Math.abs(p1.centerX - p2.centerX) + Math.abs(p1.centerY - p2.centerY);
    const p2OwnBombs = activeHazards.filter(h => h.source === 'p2').length;
    const shouldBomb =
      tick >= 120 &&
      (tick - p2LastBombTick >= 240) &&
      p2OwnBombs === 0 &&
      (distToP1 < 280 || rng() < 0.015);
    if (shouldBomb) {
      game.keys[17] = true;
      p2LastBombTick = tick;
      const prevLen = game.map.bombs.length;
      p2.keyPressCheck();
      if (game.map.bombs.length > prevLen) {
        p2BombsPlanted++;
        recordBomb(game.map.bombs[game.map.bombs.length - 1], 'p2');
      }
      return;
    }

    if (p2Dir === 'R') game.keys[68] = true;
    else if (p2Dir === 'L') game.keys[65] = true;
    else if (p2Dir === 'U') game.keys[87] = true;
    else if (p2Dir === 'D') game.keys[83] = true;
    p2.keyPressCheck();
  }

  function applyP1Action(token) {
    // Clear P1 keys (R=39, L=37, U=38, D=40, ALT=18)
    game.keys[39] = false;
    game.keys[37] = false;
    game.keys[38] = false;
    game.keys[40] = false;
    game.keys[18] = false;

    if (!token || token === 'N') return;
    if (token.includes('R')) game.keys[39] = true;
    if (token.includes('L')) game.keys[37] = true;
    if (token.includes('U')) game.keys[38] = true;
    if (token.includes('D')) game.keys[40] = true;
    if (token.includes('B') && (tick - p1LastBombTick >= 20)) {
      game.keys[18] = true;
    }
  }

  function computeState() {
    const p1 = game.firstPlayer;
    const p2 = game.secondPlayer;
    const blocksRemaining = game.map.breakableBlocks.length;
    const blocksDestroyed = initialBreakableCount - blocksRemaining;
    const enemyKo = p2.alive ? 0 : 1;
    const score = blocksDestroyed * 100 + enemyKo * 2000 + Math.floor(tick / 10);
    const solved =
      blocksDestroyed >= CLEAR_TARGET.min_blocks_destroyed &&
      enemyKo >= CLEAR_TARGET.min_enemy_ko &&
      p1FirstDeathTick === null &&
      p1.alive === true &&
      tick <= CLEAR_TARGET.max_ticks;

    return {
      tick,
      virtualTimeMs: Math.round(virtualTimeMs),
      play: game.play,
      timeLeft: game.timer.timeLeft,
      score,
      solved,
      blocksTotal: initialBreakableCount,
      blocksRemaining,
      blocksDestroyed,
      enemyKo,
      explosionsTriggered: explosionCount,
      p1BombsPlanted,
      p2BombsPlanted,
      hazardBombsPlanted,
      firstDeathTick: p1FirstDeathTick,
      p2DeathTick,
      playerOneScoreUpstream: game.score.firstPlayer,
      playerTwoScoreUpstream: game.score.secondPlayer,
      playerOne: {
        x: p1.x,
        y: p1.y,
        cx: p1.centerX,
        cy: p1.centerY,
        width: p1.width,
        height: p1.height,
        speed: p1.speed,
        alive: p1.alive,
      },
      playerTwo: {
        x: p2.x,
        y: p2.y,
        cx: p2.centerX,
        cy: p2.centerY,
        width: p2.width,
        height: p2.height,
        alive: p2.alive,
      },
      activeBombs: activeHazards.map(h => ({
        x: h.x,
        y: h.y,
        tileX: h.tileX,
        tileY: h.tileY,
        ticksLeft: Math.max(0, h.fireAtTick - tick),
        source: h.source,
      })),
      breakableSample: game.map.breakableBlocks.map(b => ({ x: b.x, y: b.y })),
      blocks: game.map.blocks.map(b => ({ x: b.x, y: b.y })),
    };
  }

  function step(actionToken = 'N') {
    if (!game.play || tick >= CLEAR_TARGET.max_ticks) {
      return computeState();
    }
    if (!VALID_ACTIONS.has(actionToken)) {
      throw new Error(`Invalid action token '${actionToken}'`);
    }

    const prevBreakableCount = game.map.breakableBlocks.length;
    const prevBombCount = game.map.bombs.length;

    // 1. Advance virtual clock & flush timers (including bomb fuses & 1s game timer)
    virtualTimeMs += dtMs;
    tick += 1;
    flushTimers();

    // 2. Check death immediately after explosions
    if (!game.firstPlayer.alive && p1FirstDeathTick === null) {
      p1FirstDeathTick = tick;
    }
    if (!game.secondPlayer.alive && p2DeathTick === null) {
      p2DeathTick = tick;
    }
    trackExplosionDelta(prevBombCount);

    if (!game.play) {
      return computeState();
    }

    // 3. Clear P2 keys before calling upstream game.update() so only P1 input fires inside game.update()
    game.keys[87] = false;
    game.keys[65] = false;
    game.keys[83] = false;
    game.keys[68] = false;
    game.keys[17] = false;
    applyP1Action(actionToken);
    const p1PreBombs = game.map.bombs.length;
    game.update(prevBreakableCount);
    if (game.map.bombs.length > p1PreBombs) {
      p1BombsPlanted++;
      p1LastBombTick = tick;
      recordBomb(game.map.bombs[game.map.bombs.length - 1], 'p1');
    }

    // 4. Deterministic rival AI (Player Two)
    stepRivalAI();

    // 5. Dense blast-maze ambient bomb drops (escalating density)
    if (enableHazardMaze) {
      const interval = tick < 900 ? 180 : tick < 1800 ? 120 : 90;
      if (tick >= 180 && (tick - lastHazardDropTick) >= interval) {
        lastHazardDropTick = tick;
        dropHazardBomb();
      }
    }

    if (!game.firstPlayer.alive && p1FirstDeathTick === null) {
      p1FirstDeathTick = tick;
    }
    if (!game.secondPlayer.alive && p2DeathTick === null) {
      p2DeathTick = tick;
    }

    return computeState();
  }

  function stateDigest() {
    const s = computeState();
    const canonical = {
      tick: s.tick,
      play: s.play,
      timeLeft: s.timeLeft,
      score: s.score,
      solved: s.solved,
      blocksDestroyed: s.blocksDestroyed,
      blocksRemaining: s.blocksRemaining,
      enemyKo: s.enemyKo,
      explosionsTriggered: s.explosionsTriggered,
      p1BombsPlanted: s.p1BombsPlanted,
      p2BombsPlanted: s.p2BombsPlanted,
      hazardBombsPlanted: s.hazardBombsPlanted,
      firstDeathTick: s.firstDeathTick,
      p2DeathTick: s.p2DeathTick,
      p1: [s.playerOne.x, s.playerOne.y, s.playerOne.alive],
      p2: [s.playerTwo.x, s.playerTwo.y, s.playerTwo.alive],
      activeBombs: s.activeBombs,
    };
    return 'sha256:' + crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
  }

  return {
    getState: computeState,
    step,
    stateDigest,
    upstreamClasses: {
      defaultMap: game.map instanceof DefaultMap,
      playerOne: game.firstPlayer instanceof Player,
      playerTwo: game.secondPlayer instanceof Player,
      collisionEngine: game.firstPlayer.collisions instanceof CollisionEngine,
      explosionLoaded: typeof Explosion === 'function',
    },
  };
}

module.exports = {
  createBombermanEnv,
  UPSTREAM_DIR,
  PINNED_SHA,
  TICK_RATE_HZ,
  TILE_SIZE,
  CANVAS_W,
  CANVAS_H,
  CLEAR_TARGET,
  VALID_ACTIONS,
};
