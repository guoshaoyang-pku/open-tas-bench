"use strict";

const crypto = require("crypto");
const path = require("path");

const UPSTREAM_REPO = "kereszteszsolt/clear-field";
const UPSTREAM_URL = "https://github.com/kereszteszsolt/clear-field";
const UPSTREAM_LICENSE = "MIT";
const COMMIT_SHA = "edd9b1a4d2144e4f626f76995b7e27ad8b761635";
const DEFAULT_UPSTREAM_DIR = process.env.CLEAR_FIELD_DIR || "/tmp/open-tas-ext-batch7/clear-field";

function loadUpstream(upstreamDir = DEFAULT_UPSTREAM_DIR) {
  const gameModulePath = path.join(upstreamDir, "js", "game.js");
  const mod = require(gameModulePath);
  if (!mod || typeof mod.Game !== "function" || !mod.STATUS) {
    throw new Error(`Invalid clear-field export at ${gameModulePath}`);
  }
  return mod;
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function parseAction(action) {
  if (typeof action !== "string") {
    throw new Error(`Action must be a string, got ${typeof action}`);
  }
  const match = /^([RF]):(\d+):(\d+)$/.exec(action);
  if (!match) {
    throw new Error(`Invalid action token "${action}"; expected "R:<row>:<col>" or "F:<row>:<col>"`);
  }
  return {
    type: match[1],
    row: Number(match[2]),
    col: Number(match[3]),
  };
}

function formatAction(type, row, col) {
  return `${type}:${row}:${col}`;
}

function createEnv(config = {}) {
  const rows = config.rows ?? 9;
  const columns = config.columns ?? 9;
  const mines = config.mines ?? 10;
  const seed = config.seed ?? 42;
  const upstreamDir = config.upstreamDir || DEFAULT_UPSTREAM_DIR;

  const { Game, STATUS } = loadUpstream(upstreamDir);
  const rng = mulberry32(seed);
  const game = new Game({ rows, columns, mines, random: rng });

  return {
    game,
    STATUS,
    config: { rows, columns, mines, seed, upstreamDir },
    actions: [],
  };
}

function stepAction(env, action) {
  const { type, row, col } = parseAction(action);
  const { game } = env;
  if (row < 0 || row >= game.rows || col < 0 || col >= game.columns) {
    throw new RangeError(`Action out of bounds: ${action} for ${game.rows}x${game.columns}`);
  }
  const index = row * game.columns + col;
  const result = type === "R" ? game.reveal(index) : game.toggleFlag(index);
  env.actions.push(action);
  return result;
}

function getPublicState(env) {
  const { game } = env;
  return {
    rows: game.rows,
    columns: game.columns,
    mines: game.mines,
    status: game.status,
    isOver: game.isOver,
    minesPlaced: game.minesPlaced,
    flaggedCount: game.flaggedCount,
    minesRemaining: game.minesRemaining,
    cells: game.cells.map((cell) => ({
      index: cell.index,
      row: cell.row,
      column: cell.column,
      isRevealed: cell.isRevealed,
      isFlagged: cell.isFlagged,
      adjacentMines: cell.isRevealed ? cell.adjacentMines : null,
    })),
  };
}

function getCanonicalState(env) {
  const { game } = env;
  const revealedCount = game.cells.reduce((acc, c) => acc + Number(c.isRevealed), 0);
  const safeRevealedCount = game.cells.reduce(
    (acc, c) => acc + Number(c.isRevealed && !c.isMine),
    0,
  );
  return {
    rows: game.rows,
    columns: game.columns,
    mines: game.mines,
    status: game.status,
    minesPlaced: game.minesPlaced,
    revealedCount,
    safeRevealedCount,
    flaggedCount: game.flaggedCount,
    moves: env.actions.length,
    cells: game.cells.map((c) => [
      c.index,
      c.isMine ? 1 : 0,
      c.isRevealed ? 1 : 0,
      c.isFlagged ? 1 : 0,
      c.isExploded ? 1 : 0,
      c.isWrongFlag ? 1 : 0,
      c.adjacentMines,
    ]),
  };
}

function hashState(env) {
  const payload = JSON.stringify(getCanonicalState(env));
  return crypto.createHash("sha256").update(payload).digest("hex");
}

function replayActions(config, actions) {
  const env = createEnv(config);
  for (const action of actions) {
    stepAction(env, action);
  }
  const canonical = getCanonicalState(env);
  const sha256 = hashState(env);
  return { env, canonical, sha256 };
}

module.exports = {
  UPSTREAM_REPO,
  UPSTREAM_URL,
  UPSTREAM_LICENSE,
  COMMIT_SHA,
  DEFAULT_UPSTREAM_DIR,
  loadUpstream,
  mulberry32,
  parseAction,
  formatAction,
  createEnv,
  stepAction,
  getPublicState,
  getCanonicalState,
  hashState,
  replayActions,
};
