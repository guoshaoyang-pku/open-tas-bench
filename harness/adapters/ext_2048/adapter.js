"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const UPSTREAM_REPO = "https://github.com/gabrielecirulli/2048";
const PINNED_SHA = "478b6ec346e3787f589e4af751378d06ded4cbbc";
const DEFAULT_UPSTREAM_DIR = "/tmp/open-tas-ext-batch2/2048";

const DIR_TO_CODE = { U: 0, R: 1, D: 2, L: 3 };
const CODE_TO_DIR = ["U", "R", "D", "L"];

/**
 * Seeded Mulberry32 PRNG returning floats in [0, 1).
 */
function makeMulberry32(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function loadUpstreamScripts(upstreamDir = DEFAULT_UPSTREAM_DIR) {
  const files = ["js/tile.js", "js/grid.js", "js/game_manager.js"];
  return files.map((rel) => {
    const fullPath = path.join(upstreamDir, rel);
    return {
      filename: fullPath,
      script: new vm.Script(fs.readFileSync(fullPath, "utf8"), { filename: fullPath }),
    };
  });
}

/**
 * Create a headless deterministic 2048 environment wrapping unmodified upstream
 * Tile, Grid, and GameManager inside an isolated Node vm context.
 */
function createEnv(options = {}) {
  const seed = options.seed ?? 42;
  const size = options.size ?? 4;
  const keepPlayingAfterWin = options.keepPlayingAfterWin ?? true;
  const upstreamDir = options.upstreamDir ?? DEFAULT_UPSTREAM_DIR;
  const scripts = options.scripts ?? loadUpstreamScripts(upstreamDir);

  const rng = makeMulberry32(seed);
  const sandboxMath = Object.create(Math);
  sandboxMath.random = rng;

  function StubInputManager() {
    this.events = {};
  }
  StubInputManager.prototype.on = function (event, cb) {
    if (!this.events[event]) this.events[event] = [];
    this.events[event].push(cb);
  };
  StubInputManager.prototype.emit = function (event, data) {
    const list = this.events[event];
    if (list) list.forEach((cb) => cb(data));
  };

  function StubActuator() {}
  StubActuator.prototype.actuate = function () {};
  StubActuator.prototype.continueGame = function () {};
  StubActuator.prototype.clearMessage = function () {};

  function StubStorageManager() {
    this.bestScore = 0;
    this.gameState = null;
  }
  StubStorageManager.prototype.getBestScore = function () {
    return this.bestScore;
  };
  StubStorageManager.prototype.setBestScore = function (s) {
    this.bestScore = s;
  };
  StubStorageManager.prototype.getGameState = function () {
    return this.gameState;
  };
  StubStorageManager.prototype.setGameState = function (state) {
    this.gameState = state;
  };
  StubStorageManager.prototype.clearGameState = function () {
    this.gameState = null;
  };

  const sandbox = {
    Math: sandboxMath,
    StubInputManager,
    StubActuator,
    StubStorageManager,
    __size: size,
  };
  const context = vm.createContext(sandbox);
  for (const s of scripts) {
    s.script.runInContext(context);
  }
  vm.runInContext(
    "globalThis.__gm = new GameManager(__size, StubInputManager, StubActuator, StubStorageManager);",
    context
  );
  const gm = sandbox.__gm;

  function getBoard() {
    // Convert upstream cells[x][y] to row-major board[y][x]
    const board = [];
    for (let y = 0; y < size; y++) {
      const row = [];
      for (let x = 0; x < size; x++) {
        const tile = gm.grid.cells[x][y];
        row.push(tile ? tile.value : 0);
      }
      board.push(row);
    }
    return board;
  }

  function getMaxTile() {
    let maxVal = 0;
    for (let x = 0; x < size; x++) {
      for (let y = 0; y < size; y++) {
        const tile = gm.grid.cells[x][y];
        if (tile && tile.value > maxVal) maxVal = tile.value;
      }
    }
    return maxVal;
  }

  function getEmptyCount() {
    return gm.grid.availableCells().length;
  }

  function canMoveDir(dir) {
    const code = typeof dir === "string" ? DIR_TO_CODE[dir] : dir;
    if (code === undefined) throw new Error(`Invalid direction: ${dir}`);
    const vec = gm.getVector(code);
    for (let x = 0; x < size; x++) {
      for (let y = 0; y < size; y++) {
        const tile = gm.grid.cells[x][y];
        if (!tile) continue;
        const nx = x + vec.x;
        const ny = y + vec.y;
        if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue;
        const neighbor = gm.grid.cells[nx][ny];
        if (!neighbor || neighbor.value === tile.value) return true;
      }
    }
    return false;
  }

  function getLegalDirs() {
    const legal = [];
    for (let code = 0; code < 4; code++) {
      if (canMoveDir(code)) legal.push(CODE_TO_DIR[code]);
    }
    return legal;
  }

  function step(dir) {
    const code = typeof dir === "string" ? DIR_TO_CODE[dir] : dir;
    if (code === undefined) throw new Error(`Invalid direction: ${dir}`);
    const prevState = JSON.stringify(getBoard());
    if (keepPlayingAfterWin && gm.won && !gm.keepPlaying) {
      gm.keepPlaying = true;
    }
    gm.move(code);
    if (keepPlayingAfterWin && gm.won && !gm.keepPlaying) {
      gm.keepPlaying = true;
    }
    const moved = JSON.stringify(getBoard()) !== prevState;
    return {
      moved,
      score: gm.score,
      over: gm.over,
      won: gm.won,
      terminated: keepPlayingAfterWin ? gm.over : gm.isGameTerminated(),
    };
  }

  function serialize() {
    return {
      board: getBoard(),
      score: gm.score,
      max_tile: getMaxTile(),
      empty_cells: getEmptyCount(),
      over: gm.over,
      won: gm.won,
    };
  }

  function stateHash(actions = null) {
    const payload = {
      commit_sha: PINNED_SHA,
      seed,
      size,
      keep_playing_after_win: keepPlayingAfterWin,
      state: serialize(),
    };
    if (actions !== null) {
      payload.actions = actions;
    }
    return crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex");
  }

  return {
    seed,
    size,
    getBoard,
    getScore: () => gm.score,
    getMaxTile,
    getEmptyCount,
    isOver: () => gm.over,
    isWon: () => gm.won,
    isTerminated: () => (keepPlayingAfterWin ? gm.over : gm.isGameTerminated()),
    canMoveDir,
    getLegalDirs,
    step,
    serialize,
    stateHash,
  };
}

function replayTape(seed, actions, options = {}) {
  const env = createEnv({ ...options, seed });
  let validMoves = 0;
  for (const dir of actions) {
    const res = env.step(dir);
    if (res.moved) validMoves++;
    if (res.terminated) break;
  }
  return {
    ...env.serialize(),
    valid_moves: validMoves,
    total_actions: actions.length,
    hash: env.stateHash(actions),
  };
}

module.exports = {
  UPSTREAM_REPO,
  PINNED_SHA,
  DEFAULT_UPSTREAM_DIR,
  DIR_TO_CODE,
  CODE_TO_DIR,
  makeMulberry32,
  loadUpstreamScripts,
  createEnv,
  replayTape,
};
