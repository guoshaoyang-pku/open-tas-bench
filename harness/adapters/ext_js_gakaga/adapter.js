'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const UPSTREAM_DIR = process.env.GAKAGA_DIR || '/tmp/open-tas-ext-batch14/gakaga';
const PINNED_SHA = '3758225c7d6f31203f3baee3e5ed0c0cf3ca892d';
const TICK_RATE_HZ = 60;
const CANVAS_WIDTH = 424;
const CANVAS_HEIGHT = 240;

const CLEAR_TARGET = {
  level_id: 'save_earth_5000_nohit_10waves',
  description: 'Reach upstream goodending (score >= 5000), clear >= 10 waves (100+ kills), with zero hits/zero deaths (health === 90) within max_ticks = 9000 (150s @ 60 Hz).',
  require_good_ending: true,
  min_score: 5000,
  min_waves_cleared: 10,
  max_hits_taken: 0,
  require_zero_deaths: true,
  max_ticks: 9000,
};

const KEY_CODES = {
  F: 32,
  L: 37,
  U: 38,
  R: 39,
  D: 40,
};

function makeSeededRandom(seed) {
  let state = (seed >>> 0) || 1;
  return function seededRandom() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function makeCanvasStub(width, height) {
  const ctx = {
    canvas: null,
    fillStyle: 'rgb(0,0,0)',
    strokeStyle: 'rgb(0,0,0)',
    font: '12px Georgia',
    clearRect() {},
    drawImage() {},
    fillRect() {},
    strokeRect() {},
    fillText() {},
    beginPath() {},
    closePath() {},
    arc() {},
    fill() {},
    stroke() {},
    save() {},
    restore() {},
  };
  const canvas = {
    width,
    height,
    style: {},
    getContext() {
      return ctx;
    },
  };
  ctx.canvas = canvas;
  return canvas;
}

function parseActionToken(token) {
  const tok = (typeof token === 'string' ? token : 'N').toUpperCase();
  return {
    U: tok.includes('U'),
    D: tok.includes('D'),
    L: tok.includes('L'),
    R: tok.includes('R'),
    F: tok.includes('F'),
  };
}

function sha256Str(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex');
}

function createGakagaEnv({ seed = 42, tickRateHz = TICK_RATE_HZ } = {}) {
  const gakagaPath = path.join(UPSTREAM_DIR, 'gakaga.js');
  const source = fs.readFileSync(gakagaPath, 'utf8');

  const listeners = { keydown: [], keyup: [] };
  const rafQueue = [];

  const mainCanvas = makeCanvasStub(CANVAS_WIDTH, CANVAS_HEIGHT);
  const documentStub = {
    createElement(tag) {
      if (String(tag).toLowerCase() === 'canvas') {
        return makeCanvasStub(CANVAS_WIDTH, CANVAS_HEIGHT);
      }
      return { style: {}, appendChild() {}, getContext() { return null; } };
    },
    getElementById(id) {
      if (id === 'game') return mainCanvas;
      return null;
    },
    addEventListener(type, fn) {
      if (listeners[type]) listeners[type].push(fn);
    },
    removeEventListener(type, fn) {
      if (!listeners[type]) return;
      const idx = listeners[type].indexOf(fn);
      if (idx >= 0) listeners[type].splice(idx, 1);
    },
  };

  function ImageStub() {
    this.src = '';
    this.width = 0;
    this.height = 0;
    this.complete = true;
  }

  const windowStub = {
    event: undefined,
    document: documentStub,
    requestAnimationFrame(cb) {
      rafQueue.push(cb);
      return rafQueue.length;
    },
    cancelAnimationFrame() {},
  };

  const context = vm.createContext({
    console,
    document: documentStub,
    window: windowStub,
    Image: ImageStub,
    requestAnimationFrame: windowStub.requestAnimationFrame,
    cancelAnimationFrame: windowStub.cancelAnimationFrame,
  });

  // Replace Math.random strictly inside the VM realm with deterministic LCG.
  const lcg = makeSeededRandom(seed);
  context.__lcg = lcg;
  vm.runInContext('Math.random = __lcg; delete globalThis.__lcg;', context);

  vm.runInContext(source, context, { filename: 'gakaga.js' });

  const game = vm.runInContext('new Game();', context);
  game.initScreen(mainCanvas);

  let tick = 0;
  let prevKeys = { U: false, D: false, L: false, R: false, F: false };
  let waveCount = 0;
  let wavesCleared = 0;
  let prevEnemyCount = 0;
  let prevScore = 0;
  let prevHealth = game.playerSprite.health;
  let kills = 0;
  let escaped = 0;
  let hitsTaken = 0;
  let firstHitTick = null;
  let firstDeathTick = null;
  let maxBulletsSeen = 0;
  let maxEnemiesSeen = 0;

  function dispatchKey(type, code) {
    const evt = {
      which: code,
      keyCode: code,
      returnValue: true,
      preventDefault() { this.returnValue = false; },
    };
    const arr = listeners[type] || [];
    for (let i = 0; i < arr.length; i++) {
      arr[i](evt);
    }
  }

  function applyAction(token) {
    const next = parseActionToken(token);
    for (const k of ['U', 'D', 'L', 'R', 'F']) {
      if (next[k] && !prevKeys[k]) {
        dispatchKey('keydown', KEY_CODES[k]);
      } else if (!next[k] && prevKeys[k]) {
        dispatchKey('keyup', KEY_CODES[k]);
      } else if (k === 'F' && next.F && prevKeys.F) {
        // Upstream clears keyboard.f each updateFrame; re-dispatch keydown to fire again.
        dispatchKey('keydown', KEY_CODES.F);
      }
    }
    prevKeys = next;
  }

  function updateMetrics(stepTick, enemiesBeforeRender) {
    const curEnemies = game.enemies.length;
    if (prevEnemyCount === 0 && enemiesBeforeRender > 0) {
      waveCount += 1;
    }
    if (enemiesBeforeRender > 0 && curEnemies === 0) {
      wavesCleared += 1;
    }

    // Track kills vs escapes strictly from score delta and enemies removed during renderFrame
    const deltaScore = game.score - prevScore;
    const deltaEnemies = enemiesBeforeRender - curEnemies;
    if (deltaEnemies > 0) {
      // Each kill gives +50, each escape gives -10. Solve k + e = deltaEnemies, 50k - 10e = deltaScore.
      const k = Math.round((deltaScore + 10 * deltaEnemies) / 60);
      if (k >= 0 && k <= deltaEnemies && (50 * k - 10 * (deltaEnemies - k)) === deltaScore) {
        kills += k;
        escaped += (deltaEnemies - k);
      }
    }

    if (game.playerSprite.health < prevHealth) {
      const dmg = prevHealth - game.playerSprite.health;
      const hits = Math.max(1, Math.round(dmg / 25));
      hitsTaken += hits;
      if (firstHitTick === null) firstHitTick = stepTick;
    }
    if (game.playerSprite.health <= 0 && firstDeathTick === null) {
      firstDeathTick = stepTick;
    }

    if (game.bullets.length > maxBulletsSeen) maxBulletsSeen = game.bullets.length;
    if (curEnemies > maxEnemiesSeen) maxEnemiesSeen = curEnemies;

    prevEnemyCount = curEnemies;
    prevScore = game.score;
    prevHealth = game.playerSprite.health;
  }

  function isSolved() {
    return (
      game.goodending === true &&
      game.score >= CLEAR_TARGET.min_score &&
      kills >= CLEAR_TARGET.min_kills &&
      escaped <= CLEAR_TARGET.max_escaped &&
      hitsTaken <= CLEAR_TARGET.max_hits_taken &&
      firstDeathTick === null &&
      tick <= CLEAR_TARGET.max_ticks
    );
  }

  function getState() {
    return {
      tick,
      score: game.score,
      health: game.playerSprite.health,
      gamerunning: Boolean(game.gamerunning),
      gameOver: !game.gamerunning && !game.goodending,
      goodending: Boolean(game.goodending),
      solved: isSolved(),
      waveCount,
      wavesCleared,
      kills,
      escaped,
      hitsTaken,
      firstHitTick,
      firstDeathTick,
      maxBulletsSeen,
      maxEnemiesSeen,
      player: {
        x: game.playerSprite.x,
        y: game.playerSprite.y,
        health: game.playerSprite.health,
        facing: game.playerSprite.facing,
      },
      enemies: game.enemies.map((e) => ({
        x: e.x,
        y: e.y,
        health: e.health,
      })),
      bulletsCount: game.bullets.length,
      dims: { width: game.dims.width, height: game.dims.height },
      tickRateHz,
    };
  }

  function step(token) {
    if (!game.gamerunning) {
      return getState();
    }
    applyAction(token);
    tick += 1;
    game.updateFrame();
    const enemiesBeforeRender = game.enemies.length;
    game.renderFrame();
    updateMetrics(tick, enemiesBeforeRender);
    return getState();
  }

  function stateDigest() {
    const payload = JSON.stringify({
      tick,
      score: game.score,
      gamerunning: Boolean(game.gamerunning),
      goodending: Boolean(game.goodending),
      player: {
        x: game.playerSprite.x,
        y: game.playerSprite.y,
        health: game.playerSprite.health,
      },
      enemies: game.enemies.map((e) => [e.x, e.y, e.health]),
      bullets_len: game.bullets.length,
      waveCount,
      wavesCleared,
      kills,
      escaped,
      hitsTaken,
      firstHitTick,
      firstDeathTick,
    });
    return sha256Str(payload);
  }

  return {
    getState,
    step,
    stateDigest,
  };
}

module.exports = {
  createGakagaEnv,
  CLEAR_TARGET,
  PINNED_SHA,
  TICK_RATE_HZ,
  CANVAS_WIDTH,
  CANVAS_HEIGHT,
  UPSTREAM_DIR,
};
