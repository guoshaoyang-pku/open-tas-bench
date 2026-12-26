import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import path from 'node:path';

export const GAME_ID = 'ext_js_holmberd_invaders';
export const COMMIT_SHA = '5e3928a32583';
export const FULL_COMMIT_SHA = '5e3928a3258383165f0557058d71c98cde1631f1';
export const TICK_RATE_HZ = 30;
export const TICK_MS = 1000 / TICK_RATE_HZ;
export const INITIAL_INVADERS = 60;
export const INITIAL_LIVES = 3;
export const INITIAL_BLOCKS = 24;
export const CANVAS_WIDTH = 360;
export const CANVAS_HEIGHT = 450;
export const BOTTOM_OFFSET = 25;
export const PLAYER_WIDTH = 45;
export const PLAYER_HEIGHT = 15;
export const PLAYER_VELOCITY = 3;
export const INVADER_WIDTH = 18;
export const INVADER_HEIGHT = 18;
export const BLOCK_WIDTH = 15;
export const BLOCK_HEIGHT = 15;
export const BULLET_WIDTH = 3;
export const BULLET_HEIGHT = 8;
export const BULLET_SPEED = 6;
export const PLAYER_FIRE_COOLDOWN_MS = 500;
export const LEVEL_ID = 'wave1_clear';
export const METRIC_LABEL = 'Invaders cleared (0-60; target 60/60 wave clear)';

export const KEY_LEFT = 37;
export const KEY_RIGHT = 39;
export const KEY_SPACE = 32;
export const KEY_ENTER = 13;

export const ACTION_SET = ['.', 'L', 'R', 'F', 'LF', 'RF'];

const DEFAULT_BUNDLE_PATH = process.env.HOLMBERD_GAME_DIR
  ? path.join(process.env.HOLMBERD_GAME_DIR, 'game.bundle.js')
  : '/dev/shm/holmberd_invaders/game.bundle.js';

let cachedBundleSource = null;
let cachedBundlePath = null;

function loadBundleSource(bundlePath = DEFAULT_BUNDLE_PATH) {
  if (cachedBundleSource && cachedBundlePath === bundlePath) {
    return cachedBundleSource;
  }
  const src = fs.readFileSync(bundlePath, 'utf8');
  cachedBundleSource = src;
  cachedBundlePath = bundlePath;
  return src;
}

function makeMulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeNoopCtx() {
  return {
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    drawImage() {},
    fillText() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    closePath() {},
    save() {},
    restore() {},
  };
}

export function createEnv(seed, options = {}) {
  const bundlePath = options.bundlePath || DEFAULT_BUNDLE_PATH;
  const bundleSource = loadBundleSource(bundlePath);
  const rng = makeMulberry32(seed);
  const listeners = { keydown: [], keyup: [] };
  const activeKeys = new Set();
  let simTimeMs = 0;
  let rafId = 0;
  let pendingRaf = null;

  const container = {
    children: [],
    appendChild(el) {
      this.children.push(el);
      return el;
    },
  };

  const doc = {
    querySelector(sel) {
      if (sel === '#container') return container;
      return null;
    },
    createElement(tag) {
      if (tag === 'canvas') {
        const ctx = makeNoopCtx();
        return {
          id: '',
          width: 0,
          height: 0,
          getContext() {
            return ctx;
          },
        };
      }
      return {};
    },
  };

  const win = {
    performance: {
      now() {
        return simTimeMs;
      },
    },
    addEventListener(type, fn) {
      if (listeners[type]) listeners[type].push(fn);
    },
    removeEventListener(type, fn) {
      if (!listeners[type]) return;
      listeners[type] = listeners[type].filter((x) => x !== fn);
    },
    requestAnimationFrame(fn) {
      pendingRaf = fn;
      rafId += 1;
      return rafId;
    },
    cancelAnimationFrame() {
      pendingRaf = null;
    },
  };

  function FakeImage() {
    this._src = '';
    this.width = 0;
    this.height = 0;
  }
  Object.defineProperty(FakeImage.prototype, 'src', {
    get() {
      return this._src;
    },
    set(val) {
      this._src = val;
    },
  });

  // Patch Math object inside vm context so Math.random is strictly seeded
  const seededMath = Object.create(Math);
  seededMath.random = rng;

  const sandbox = {
    window: win,
    document: doc,
    Image: FakeImage,
    Math: seededMath,
    console: { log() {}, warn() {}, error() {} },
    setTimeout,
    clearTimeout,
    globalThis: null,
    game: null,
  };
  sandbox.globalThis = sandbox;
  win.document = doc;
  win.window = win;

  const context = vm.createContext(sandbox);
  vm.runInContext(bundleSource, context, { filename: 'game.bundle.js' });

  const game = win.game;
  sandbox.game = game;

  function dispatchKey(type, keyCode) {
    const evt = { keyCode, preventDefault() {} };
    for (const fn of listeners[type]) fn(evt);
  }

  function setKeys(desiredSet) {
    for (const k of Array.from(activeKeys)) {
      if (!desiredSet.has(k)) {
        dispatchKey('keyup', k);
        activeKeys.delete(k);
      }
    }
    for (const k of desiredSet) {
      if (!activeKeys.has(k)) {
        dispatchKey('keydown', k);
        activeKeys.add(k);
      }
    }
  }

  function actionToKeySet(action) {
    const s = new Set();
    if (action.includes('L')) s.add(KEY_LEFT);
    if (action.includes('R')) s.add(KEY_RIGHT);
    if (action.includes('F')) s.add(KEY_SPACE);
    return s;
  }

  // Press ENTER once to start the game cleanly from menu
  dispatchKey('keydown', KEY_ENTER);
  game.update(0);
  game.collision();
  dispatchKey('keyup', KEY_ENTER);
  // Step one warm-up tick? No, tick 0 is the exact started board (60 invaders, 24 blocks, player at x=158,y=405).

  const state = {
    tick: 0,
    timeMs: 0,
    done: false,
    win: false,
    lost: false,
    shotsFired: 0,
    deaths: 0,
    prevLives: INITIAL_LIVES,
    prevPlayerBulletIds: new Set(),
    lastShotTick: -100,
    fireReadyResetPending: false,
    rollingHash: crypto.createHash('sha256'),
  };

  function getSnapshot() {
    const entities = game.state.entities || {};
    const invaders = [];
    const blocks = [];
    const bullets = [];
    let invadersWrapper = null;
    let player = null;

    for (const k of Object.keys(entities)) {
      const e = entities[k];
      if (!e) continue;
      if (e.group === 'invader') {
        invaders.push({
          id: e.id,
          x: e.state.position.x,
          y: e.state.position.y,
          w: e.sprite.width,
          h: e.sprite.height,
        });
      } else if (e.group === 'invaders') {
        invadersWrapper = e;
      } else if (e.group === 'block') {
        blocks.push({
          id: e.id,
          x: e.state.position.x,
          y: e.state.position.y,
          w: e.sprite.width,
          h: e.sprite.height,
        });
      } else if (e.group === 'bullet') {
        bullets.push({
          id: e.id,
          x: e.state.position.x,
          y: e.state.position.y,
          w: e.sprite.width,
          h: e.sprite.height,
          v: e.state.velocity,
          pc: Boolean(e.pc),
        });
      } else if (e.group === 'player') {
        player = {
          x: e.state.position.x,
          y: e.state.position.y,
          w: e.sprite.width,
          h: e.sprite.height,
          v: e.state.velocity,
          lives: e.state.lives,
          died: Boolean(e.state.died),
        };
      }
    }

    const invadersRemaining = invaders.length;
    const kills = INITIAL_INVADERS - invadersRemaining;
    const invaderVelocity = invadersWrapper ? invadersWrapper.state.velocity : 0;
    const invaderVelocityStep = invadersWrapper ? invadersWrapper.velocityStep : 0.02;

    return {
      tick: state.tick,
      timeMs: state.timeMs,
      done: state.done,
      win: state.win,
      lost: state.lost,
      start: Boolean(game.state.start),
      invaders,
      invadersRemaining,
      kills,
      blocks,
      blocksRemaining: blocks.length,
      bullets,
      player,
      lives: player ? player.lives : 0,
      deaths: state.deaths,
      shotsFired: state.shotsFired,
      invaderVelocity,
      invaderVelocityStep,
      lastShotTick: state.lastShotTick,
      pendingRaf: Boolean(pendingRaf),
    };
  }

  function hashSnapshot(snap) {
    const invCoords = snap.invaders
      .map((a) => `${a.id}:${a.x.toFixed(2)},${a.y.toFixed(2)}`)
      .sort()
      .join('|');
    const bulCoords = snap.bullets
      .map((b) => `${b.id}:${b.pc ? 1 : 0}:${b.x.toFixed(2)},${b.y.toFixed(2)}`)
      .sort()
      .join('|');
    const p = snap.player ? `${snap.player.x.toFixed(2)},${snap.player.y.toFixed(2)},${snap.player.lives},${snap.player.died ? 1 : 0}` : 'none';
    return `${snap.tick}|${snap.win ? 1 : 0}|${snap.lost ? 1 : 0}|${snap.kills}|${snap.blocksRemaining}|${snap.shotsFired}|${p}|${snap.invaderVelocity.toFixed(4)}|${invCoords}|${bulCoords}`;
  }

  function step(action) {
    if (state.done) return getSnapshot();
    const desired = actionToKeySet(action);
    setKeys(desired);

    state.tick += 1;
    state.timeMs = state.tick * TICK_MS;
    simTimeMs = state.timeMs;

    game.update(state.timeMs);
    game.collision();

    const snap = getSnapshot();

    // Track shots fired & deaths
    const currPlayerBullets = new Set();
    for (const b of snap.bullets) {
      if (!b.pc) {
        currPlayerBullets.add(b.id);
        if (!state.prevPlayerBulletIds.has(b.id)) {
          state.shotsFired += 1;
          state.lastShotTick = state.tick;
        }
      }
    }
    state.prevPlayerBulletIds = currPlayerBullets;

    if (snap.player && snap.player.lives < state.prevLives) {
      state.deaths += state.prevLives - snap.player.lives;
      state.prevLives = snap.player.lives;
    }

    if (game.state.win || game.state.lost) {
      state.done = true;
      state.win = Boolean(game.state.win);
      state.lost = Boolean(game.state.lost);
      snap.done = true;
      snap.win = state.win;
      snap.lost = state.lost;
    }

    if (state.tick % 10 === 0 || state.done) {
      state.rollingHash.update(hashSnapshot(snap));
    }

    return snap;
  }

  function getDeterminismHash() {
    const snap = getSnapshot();
    const finalHasher = crypto.createHash('sha256');
    finalHasher.update(state.rollingHash.copy().digest('hex'));
    finalHasher.update('|FINAL|');
    finalHasher.update(hashSnapshot(snap));
    return `sha256:${finalHasher.digest('hex')}`;
  }

  return {
    seed,
    step,
    getSnapshot,
    getDeterminismHash,
    getState() {
      return { ...state };
    },
  };
}

export function replayActions(seed, actions, options = {}) {
  const env = createEnv(seed, options);
  let snap = env.getSnapshot();
  for (let i = 0; i < actions.length; i++) {
    snap = env.step(actions[i]);
    if (snap.done) {
      return {
        snap,
        framesUsed: i + 1,
        determinismHash: env.getDeterminismHash(),
      };
    }
  }
  return {
    snap,
    framesUsed: actions.length,
    determinismHash: env.getDeterminismHash(),
  };
}
