// Deterministic Node.js vm.SourceTextModule ESM adapter for Sourdface/example-retro-3d
// Pinned upstream commit: 42542436a6e7a135725e159adb4c6e6032dce976 (MIT)
// Run with: node --experimental-vm-modules ...

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';

export const UPSTREAM_REPO = 'https://github.com/Sourdface/example-retro-3d';
export const PINNED_SHA = '42542436a6e7a135725e159adb4c6e6032dce976';
export const UPSTREAM_DIR = '/tmp/open-tas-ext-batch13/example-retro-3d';
export const UPSTREAM_SRC = path.join(UPSTREAM_DIR, 'src');

export const GAME_ID = 'ext_retro_3d';
export const LEVEL_ID = 'retro3d_tower_full_clear_10coins_no_fall';
export const TICK_RATE_HZ = 60;
export const MAX_TICKS = 900; // 15s @ 60 Hz
export const TARGET_COINS = 10;
export const TOTAL_COINS = 12;
export const GOAL_ZONE = { xMin: 24, xMax: 28, zMin: 8, zMax: 16, yTop: 14 };

function createMulberry32(seed) {
  let a = (Number(seed) >>> 0);
  return function nextRand() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvasStub() {
  const ctx = {
    fillStyle: '#000000',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    imageSmoothingEnabled: false,
    imageSmoothingQuality: 'low',
    fillRect() {},
    clearRect() {},
    drawImage() {},
    beginPath() {},
    arc() {},
    fill() {},
    stroke() {},
    strokeRect() {},
    save() {},
    restore() {},
    translate() {},
    scale() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    fillText() {},
    measureText() { return { width: 0 }; },
  };
  return {
    width: 128,
    height: 72,
    getContext() { return ctx; },
    addEventListener() {},
    removeEventListener() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 128, height: 72 }; },
  };
}

function parseActionToken(token) {
  const t = typeof token === 'string' ? token.toUpperCase() : 'N';
  return {
    left: t.includes('L'),
    right: t.includes('R'),
    up: t.includes('U'),
    down: t.includes('D'),
    a: t.includes('A'),
    b: t.includes('B'),
  };
}

export async function createRetro3DEnv(seed = 42) {
  const rng = createMulberry32(seed);
  let virtualTimeMs = 1700000000000;
  const listeners = new Map();
  const canvasStub = makeCanvasStub();

  const windowStub = {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const arr = listeners.get(type);
      if (!arr) return;
      const idx = arr.indexOf(fn);
      if (idx >= 0) arr.splice(idx, 1);
    },
    requestAnimationFrame() { return 0; },
    cancelAnimationFrame() {},
    innerWidth: 640,
    innerHeight: 360,
    devicePixelRatio: 1,
    onload: null,
  };

  const documentStub = {
    createElement(tag) {
      if (tag === 'canvas') return makeCanvasStub();
      return {
        style: {},
        addEventListener() {},
        removeEventListener() {},
        appendChild() {},
        setAttribute() {},
      };
    },
    getElementById(id) {
      if (id === 'canvas') return canvasStub;
      return {
        style: {},
        addEventListener() {},
        removeEventListener() {},
        appendChild() {},
        innerHTML: '',
        textContent: '',
      };
    },
    addEventListener() {},
    removeEventListener() {},
    body: { appendChild() {} },
  };

  const sandbox = {
    window: windowStub,
    document: documentStub,
    navigator: { getGamepads: () => [] },
    console: { log() {}, warn() {}, error() {} },
    performance: { now: () => virtualTimeMs - 1700000000000 },
    setTimeout: () => 0,
    clearTimeout: () => {},
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
    Float32Array,
    Int32Array,
    Uint8Array,
    Math: Object.create(Math, {
      random: { value: rng, writable: false, configurable: false },
    }),
    Date: Object.assign(function FakeDate(...args) {
      if (args.length === 0) return new Date(virtualTimeMs);
      return new Date(...args);
    }, { now: () => virtualTimeMs }),
  };

  const context = vm.createContext(sandbox);
  const moduleCache = new Map();

  async function loadModule(filePath) {
    const absPath = path.resolve(filePath);
    if (moduleCache.has(absPath)) return moduleCache.get(absPath);
    const code = fs.readFileSync(absPath, 'utf8');
    const mod = new vm.SourceTextModule(code, {
      identifier: absPath,
      context,
      initializeImportMeta(meta) { meta.url = `file://${absPath}`; },
    });
    moduleCache.set(absPath, mod);
    await mod.link(async (specifier, referencingModule) => {
      const refDir = path.dirname(referencingModule.identifier);
      const targetPath = path.resolve(refDir, specifier);
      return loadModule(targetPath);
    });
    return mod;
  }

  // Load unmodified upstream ES modules
  const draw2dMod = await loadModule(path.join(UPSTREAM_SRC, 'draw2d.js'));
  const draw3dMod = await loadModule(path.join(UPSTREAM_SRC, 'draw3d.js'));
  const inputMod = await loadModule(path.join(UPSTREAM_SRC, 'input.js'));
  const wallMod = await loadModule(path.join(UPSTREAM_SRC, 'wall.js'));
  const playerMod = await loadModule(path.join(UPSTREAM_SRC, 'player.js'));
  const coinMod = await loadModule(path.join(UPSTREAM_SRC, 'coin.js'));
  const levelMod = await loadModule(path.join(UPSTREAM_SRC, 'level.js'));

  for (const m of [draw2dMod, draw3dMod, inputMod, wallMod, playerMod, coinMod, levelMod]) {
    await m.evaluate();
  }

  const Draw2D = draw2dMod.namespace;
  const Draw3D = draw3dMod.namespace;
  const Input = inputMod.namespace;
  const Wall = wallMod.namespace;
  const Player = playerMod.namespace;
  const Coin = coinMod.namespace;
  const Level = levelMod.namespace;

  // Initialize exact upstream subsystems (excluding Editor DOM UI)
  Draw2D.setup();
  Draw3D.setup();
  Input.setup();
  Wall.setup();
  Player.setup();
  Coin.setup();
  Level.setup();

  // Seeded perturbation for genuine seed=42 vs seed=99 divergence:
  // 1) Shift player spawn slightly within safe starting corridor
  const spawnX = 2.0 + Math.floor(rng() * 16) * 0.25;
  const spawnZ = 0.0 + Math.floor(rng() * 12) * 0.25;
  Player.player.x = spawnX;
  Player.player.y = 14; // start just above floor y=17 (h=3 -> bottom at 17)
  Player.player.z = spawnZ;
  Player.player.vy = 0;

  // 2) Add 5 seeded high-altitude/platforming challenge coins (7 upstream + 5 = 12 total)
  const extraCoinSpecs = [
    { xMin: 8.5, xMax: 11.0, yBase: 4.0, zMin: 0.25, zMax: 2.0 },   // above platform 1
    { xMin: 14.5, xMax: 17.0, yBase: 7.0, zMin: 0.25, zMax: 2.0 },  // above platform 2
    { xMin: 10.5, xMax: 13.0, yBase: 11.0, zMin: 2.0, zMax: 6.5 },  // back platform 3
    { xMin: 24.5, xMax: 27.0, yBase: 11.5, zMin: 8.5, zMax: 14.5 }, // tower goal deck
    { xMin: 19.0, xMax: 22.5, yBase: 9.0, zMin: 4.0, zMax: 10.0 },  // mid-air gap jump
  ];
  for (const spec of extraCoinSpecs) {
    const idx = Coin.next();
    if (idx >= 0) {
      const cx = spec.xMin + Math.floor(rng() * 100) / 100 * (spec.xMax - spec.xMin);
      const cy = spec.yBase + Math.floor(rng() * 5) * 0.25;
      const cz = spec.zMin + Math.floor(rng() * 100) / 100 * (spec.zMax - spec.zMin);
      Coin.set(idx, Math.round(cx * 4) / 4, Math.round(cy * 4) / 4, Math.round(cz * 4) / 4);
    }
  }

  let tick = 0;
  let reachedGoal = false;
  let firstGoalTick = null;
  let fellOutOfBounds = false;
  let maxAltitude = Player.player.y; // lower Y is higher
  let groundedTicks = 0;
  const traceLines = [];

  function recordTrace() {
    const p = Player.player;
    const line = [
      tick,
      p.x.toFixed(4),
      p.y.toFixed(4),
      p.z.toFixed(4),
      p.vy.toFixed(4),
      Coin.collectCount,
      reachedGoal ? 1 : 0,
    ].join(',');
    traceLines.push(line);
  }

  function isPlayerOnGoal() {
    const p = Player.player;
    const cx = p.x + p.w * 0.5;
    const cz = p.z + p.d * 0.5;
    const bottom = p.y + p.h;
    return (
      cx >= GOAL_ZONE.xMin &&
      cx <= GOAL_ZONE.xMax &&
      cz >= GOAL_ZONE.zMin &&
      cz <= GOAL_ZONE.zMax &&
      Math.abs(bottom - GOAL_ZONE.yTop) <= 0.15 &&
      Math.abs(p.vy) <= 0.05
    );
  }

  function checkOOB() {
    const p = Player.player;
    return p.x < -0.5 || p.x > 32.5 || p.y < -0.5 || p.y > 18.5 || p.z < -1.5 || p.z > 17.5;
  }

  function getState() {
    const p = Player.player;
    const activeCoins = [];
    for (let i = 0; i < Coin.coins.length; i++) {
      const c = Coin.coins[i];
      if (c.enabled) {
        activeCoins.push({ index: i, x: c.x, y: c.y, z: c.z });
      }
    }
    const goalCenterX = (GOAL_ZONE.xMin + GOAL_ZONE.xMax) * 0.5;
    const goalCenterZ = (GOAL_ZONE.zMin + GOAL_ZONE.zMax) * 0.5;
    const distToGoal = Math.hypot(
      (p.x + p.w * 0.5) - goalCenterX,
      (p.z + p.d * 0.5) - goalCenterZ,
    );
    return {
      tick,
      x: p.x,
      y: p.y,
      z: p.z,
      vy: p.vy,
      w: p.w,
      h: p.h,
      d: p.d,
      coinsCollected: Coin.collectCount,
      totalCoins: TOTAL_COINS,
      activeCoins,
      reachedGoal,
      firstGoalTick,
      fellOutOfBounds,
      maxAltitudeY: maxAltitude,
      distToGoal,
      grounded: Math.abs(p.vy) === 0,
      solved: reachedGoal && Coin.collectCount >= TARGET_COINS && !fellOutOfBounds && tick <= MAX_TICKS,
    };
  }

  // Record initial tick-0 state
  recordTrace();

  function step(actionToken = 'N') {
    const act = parseActionToken(actionToken);
    Input.state.left.pressed = act.left;
    Input.state.right.pressed = act.right;
    Input.state.up.pressed = act.up;
    Input.state.down.pressed = act.down;
    Input.state.a.pressed = act.a;
    Input.state.b.pressed = act.b;

    virtualTimeMs += 1000 / TICK_RATE_HZ;
    tick += 1;

    // Exact update order from src/main.js
    Input.preUpdate();
    Wall.update();
    Player.update();
    Coin.update();
    Input.update();
    Draw3D.update();
    Draw2D.update();

    if (Player.player.y < maxAltitude) maxAltitude = Player.player.y;
    if (Player.player.vy === 0) groundedTicks += 1;
    if (!reachedGoal && isPlayerOnGoal()) {
      reachedGoal = true;
      firstGoalTick = tick;
    }
    if (checkOOB()) {
      fellOutOfBounds = true;
    }

    recordTrace();
    return getState();
  }

  function getTraceHash() {
    const hash = crypto.createHash('sha256');
    hash.update(traceLines.join('\n'));
    return `sha256:${hash.digest('hex')}`;
  }

  return {
    seed,
    spawn: { x: spawnX, y: 14, z: spawnZ },
    step,
    getState,
    getTraceHash,
    getGroundedTicks: () => groundedTicks,
  };
}
