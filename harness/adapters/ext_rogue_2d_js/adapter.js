'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const UPSTREAM_DIR = process.env.ROGUE_2D_DIR || '/tmp/open-tas-ext-batch12/rogue-2d-game';
const UPSTREAM_ENTRY = path.join(UPSTREAM_DIR, 'index.js');
const COMMIT_SHA = '8f9ce2c2226d1569f53ae67c83dfd567da8ea0a1';

const ACTION_TO_KEY = Object.freeze({
  L: { code: 'KeyA', key: 'a' },
  R: { code: 'KeyD', key: 'd' },
  U: { code: 'KeyW', key: 'w' },
  D: { code: 'KeyS', key: 's' },
  A: { code: 'Space', key: ' ' },
});

/**
 * Seeded 32-bit Linear Congruential Generator (Numerical Recipes constants).
 * Deterministic across Node.js versions and platforms.
 */
function createSeededLCG(seed) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function makeMockElement(tag = 'div') {
  const el = {
    tagName: tag.toUpperCase(),
    className: '',
    style: {},
    children: [],
    parentElement: null,
    get firstChild() {
      return el.children.length > 0 ? el.children[0] : null;
    },
    appendChild(child) {
      child.parentElement = el;
      el.children.push(child);
      return child;
    },
    removeChild(child) {
      const idx = el.children.indexOf(child);
      if (idx !== -1) el.children.splice(idx, 1);
      return child;
    },
    getBoundingClientRect() {
      return { top: 0, left: 0, width: 1024, height: 640 };
    },
  };
  return el;
}

class Rogue2DAdapter {
  constructor(options = {}) {
    this.seed = options.seed ?? 42;
    this.maxTicks = options.maxTicks ?? 120;
    this.targetHp = options.targetHp ?? 100;
    this.sourceCode = options.sourceCode ?? fs.readFileSync(UPSTREAM_ENTRY, 'utf8');
    this.reset(this.seed);
  }

  reset(seed = this.seed) {
    this.seed = seed;
    this.tick = 0;
    this.dead = false;
    this.deathTick = null;
    this.alertMessages = [];
    this.actions = [];
    this.initialEnemies = 0;
    this.swordsPicked = 0;
    this.potionsPicked = 0;
    this.listeners = { document: {}, window: {} };

    const lcg = createSeededLCG(seed);
    const clonedMath = Object.create(Math);
    clonedMath.random = lcg;

    const fieldBox = makeMockElement('div');
    const fieldEl = makeMockElement('div');
    fieldEl.className = 'field';
    fieldBox.appendChild(fieldEl);

    const self = this;
    const mockDocument = {
      querySelector(sel) {
        if (sel === '.field') return fieldEl;
        return null;
      },
      createElement(tag) {
        return makeMockElement(tag);
      },
      addEventListener(type, fn) {
        if (!self.listeners.document[type]) self.listeners.document[type] = [];
        self.listeners.document[type].push(fn);
      },
    };

    const mockWindow = {
      innerWidth: 1024,
      innerHeight: 768,
      addEventListener(type, fn) {
        if (!self.listeners.window[type]) self.listeners.window[type] = [];
        self.listeners.window[type].push(fn);
      },
      alert(msg) {
        self.alertMessages.push(String(msg));
        if (!self.dead) {
          self.dead = true;
          self.deathTick = self.tick;
        }
      },
    };

    const sandbox = {
      Math: clonedMath,
      document: mockDocument,
      window: mockWindow,
      alert: mockWindow.alert,
      console: { log() {}, warn() {}, error() {} },
    };
    mockWindow.document = mockDocument;
    mockWindow.Math = clonedMath;

    this.context = vm.createContext(sandbox);
    vm.runInContext(this.sourceCode, this.context, { filename: 'index.js' });

    const GameCtor = this.context.window.Game;
    if (typeof GameCtor !== 'function') {
      throw new Error('Upstream index.js did not export window.Game');
    }

    this.game = new GameCtor();
    this.game.init();
    this.initialEnemies = this.game.entities.enemies.length;
    this.traceHashes = [];
    this.traceHashes.push(this.stateHash());
    return this.getState();
  }

  step(action) {
    if (this.dead || this.tick >= this.maxTicks) {
      return this.getState();
    }

    const prevAtk = this.game.entities.player.atk;
    const prevHp = this.game.entities.player.hp;
    const prevX = this.game.entities.player.x;
    const prevY = this.game.entities.player.y;
    const targetTile = (action === 'L' || action === 'R' || action === 'U' || action === 'D')
      ? this._peekTile(prevX, prevY, action)
      : null;

    this.tick += 1;
    this.actions.push(action);

    if (action !== 'N') {
      const ev = ACTION_TO_KEY[action];
      if (!ev) {
        throw new Error(`Unknown action: ${action}`);
      }
      const handlers = this.listeners.document.keydown || [];
      for (const fn of handlers) {
        fn({ code: ev.code, key: ev.key });
      }
    }

    // Track pickup statistics based on player tile transition
    const p = this.game.entities.player;
    if (p.x !== prevX || p.y !== prevY) {
      if (targetTile === 'SW' || p.atk > prevAtk) {
        this.swordsPicked += 1;
      } else if (targetTile === 'HP') {
        this.potionsPicked += 1;
      }
    }

    if (p.hp <= 0 && !this.dead) {
      this.dead = true;
      this.deathTick = this.tick;
    }

    this.traceHashes.push(this.stateHash());
    return this.getState();
  }

  _peekTile(x, y, action) {
    const dx = action === 'L' ? -1 : action === 'R' ? 1 : 0;
    const dy = action === 'U' ? -1 : action === 'D' ? 1 : 0;
    const nx = x + dx;
    const ny = y + dy;
    const g = this.game.grid;
    if (ny >= 0 && ny < g.length && nx >= 0 && nx < g[0].length) {
      return g[ny][nx];
    }
    return null;
  }

  getEnemiesSlain() {
    return this.initialEnemies - this.game.entities.enemies.length;
  }

  getScore() {
    const slain = this.getEnemiesSlain();
    const hpBonus = this.dead ? 0 : Math.max(0, this.game.entities.player.hp);
    return slain * 100 + this.swordsPicked * 50 + this.potionsPicked * 10 + hpBonus;
  }

  isSolved() {
    const p = this.game.entities.player;
    return (
      !this.dead &&
      p.hp >= this.targetHp &&
      this.game.entities.enemies.length === 0 &&
      this.tick <= this.maxTicks
    );
  }

  getEndReason() {
    if (this.dead) return 'death';
    if (this.game.entities.enemies.length === 0) {
      return this.isSolved() ? 'cleared_strict' : 'cleared_missed_target';
    }
    if (this.tick >= this.maxTicks) return 'max_ticks';
    return 'running';
  }

  getState() {
    const p = this.game.entities.player;
    return {
      tick: this.tick,
      floor: 1,
      player: { x: p.x, y: p.y, hp: p.hp, maxHp: p.maxHp, atk: p.atk },
      enemies: this.game.entities.enemies.map((e) => ({ id: e.id, x: e.x, y: e.y, hp: e.hp })),
      grid: this.game.grid.map((row) => row.slice()),
      enemiesSlain: this.getEnemiesSlain(),
      enemiesRemaining: this.game.entities.enemies.length,
      swordsPicked: this.swordsPicked,
      potionsPicked: this.potionsPicked,
      score: this.getScore(),
      dead: this.dead,
      deathTick: this.deathTick,
      solved: this.isSolved(),
      endReason: this.getEndReason(),
    };
  }

  stateHash() {
    const p = this.game.entities.player;
    const payload = JSON.stringify({
      t: this.tick,
      p: [p.x, p.y, p.hp, p.atk],
      e: this.game.entities.enemies.map((e) => [e.id, e.x, e.y, e.hp]),
      g: this.game.grid.map((r) => r.join('')).join('|'),
      d: this.dead,
    });
    return crypto.createHash('sha256').update(payload).digest('hex');
  }

  getDeterminismHash() {
    const h = crypto.createHash('sha256');
    h.update(this.stateHash());
    h.update('|');
    h.update(JSON.stringify(this.actions));
    return 'sha256:' + h.digest('hex');
  }

  getTraceSha256() {
    return 'sha256:' + crypto.createHash('sha256').update(this.traceHashes.join('\n')).digest('hex');
  }

  countRemainingTile(kind) {
    let count = 0;
    for (const row of this.game.grid) {
      for (const cell of row) {
        if (cell === kind) count += 1;
      }
    }
    return count;
  }
}

module.exports = {
  Rogue2DAdapter,
  createSeededLCG,
  COMMIT_SHA,
  UPSTREAM_DIR,
};
