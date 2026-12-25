"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const UPSTREAM_REPO = "aymanbagabas/jsminesweeper";
const UPSTREAM_URL = "https://github.com/aymanbagabas/jsminesweeper";
const UPSTREAM_LICENSE = "MIT";
const COMMIT_SHA = "27eb1d09cf6ca06f8a0a160b596a916056f13d44";
const DEFAULT_UPSTREAM_DIR =
  process.env.JSMINESWEEPER_DIR || "/tmp/open-tas-ext-batch8/jsminesweeper";

let cachedSource = null;
let cachedSourceDir = null;

function loadUpstreamSource(upstreamDir = DEFAULT_UPSTREAM_DIR) {
  if (cachedSource && cachedSourceDir === upstreamDir) {
    return cachedSource;
  }
  const sourcePath = path.join(upstreamDir, "jsminesweeper.js");
  const code = fs.readFileSync(sourcePath, "utf8");
  cachedSource = code;
  cachedSourceDir = upstreamDir;
  return code;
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

function createNoopCtx2d() {
  return {
    fillStyle: "",
    font: "",
    textAlign: "",
    beginPath() {},
    closePath() {},
    rect() {},
    fill() {},
    clearRect() {},
    fillText() {},
  };
}

function parseAction(action) {
  if (typeof action !== "string") {
    throw new Error(`Action must be a string, got ${typeof action}`);
  }
  const match = /^([RF]):(\d+):(\d+)$/.exec(action);
  if (!match) {
    throw new Error(
      `Invalid action token "${action}"; expected "R:<row>:<col>" or "F:<row>:<col>"`,
    );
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
  const width = config.width ?? config.columns ?? 30;
  const height = config.height ?? config.rows ?? 16;
  const minesCount = config.mines ?? 99;
  const seed = config.seed ?? 42;
  const upstreamDir = config.upstreamDir || DEFAULT_UPSTREAM_DIR;

  const source = loadUpstreamSource(upstreamDir);
  const rng = mulberry32(seed);
  const sandboxedMath = Object.create(Math);
  sandboxedMath.random = rng;

  const listeners = new Map();
  const alerts = [];
  let intervalIdCounter = 1;
  const intervals = new Map();

  const canvas = {
    width: 30 * width + 20,
    height: 30 * height + 80,
    addEventListener(name, fn) {
      listeners.set(name, fn);
    },
    getBoundingClientRect() {
      return { left: 0, top: 0 };
    },
    getContext() {
      return createNoopCtx2d();
    },
  };

  const sandbox = {
    Math: sandboxedMath,
    document: {
      getElementById(id) {
        if (id === "jsminesweeper") return canvas;
        return null;
      },
    },
    console: {
      log() {},
      warn() {},
      error() {},
    },
    alert(msg) {
      alerts.push(String(msg));
    },
    setInterval(fn) {
      const id = intervalIdCounter++;
      intervals.set(id, fn);
      return id;
    },
    clearInterval(id) {
      intervals.delete(id);
    },
  };

  const context = vm.createContext(sandbox);
  vm.runInContext(source, context, { filename: "jsminesweeper.js" });
  vm.runInContext(`init(); jsminesweeper(${width}, ${height}, ${minesCount});`, context);

  return {
    context,
    listeners,
    alerts,
    intervals,
    config: { width, height, mines: minesCount, seed, upstreamDir },
    actions: [],
    explodedCell: null,
    preEndRevealedCount: 0,
    preEndSafeRevealedCount: 0,
    preEndFlaggedCount: 0,
  };
}

function getGameVars(env) {
  const ctx = env.context;
  return {
    c: ctx.c,
    xo: ctx.xo,
    yo: ctx.yo,
    size: ctx.size,
    numberofmines: ctx.numberofmines,
    timer: ctx.timer,
    end: Boolean(ctx.end),
    win: Boolean(ctx.win),
    mines: ctx.mines,
  };
}

function countPreEndStats(mines, width, height) {
  let revealed = 0;
  let safeRevealed = 0;
  let flagged = 0;
  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < height; y += 1) {
      const m = mines[x][y];
      if (m.isDown) {
        revealed += 1;
        if (!m.isMine) safeRevealed += 1;
      }
      if (m.isFlagged) flagged += 1;
    }
  }
  return { revealed, safeRevealed, flagged };
}

function stepAction(env, action) {
  const { type, row, col } = parseAction(action);
  const g = getGameVars(env);
  if (row < 0 || row >= g.size.h || col < 0 || col >= g.size.w) {
    throw new RangeError(
      `Action out of bounds: ${action} for ${g.size.w}x${g.size.h}`,
    );
  }
  if (g.end) {
    env.actions.push(action);
    return { ended: true, win: g.win, ignored: true };
  }

  const mousedown = env.listeners.get("mousedown");
  if (!mousedown) {
    throw new Error("Upstream mousedown listener was not registered");
  }

  const preStats = countPreEndStats(g.mines, g.size.w, g.size.h);
  const targetWasMine = Boolean(g.mines[col][row].isMine);
  const targetWasFlagged = Boolean(g.mines[col][row].isFlagged);

  const clientX = g.xo + col * g.c + g.c / 2;
  const clientY = g.yo + row * g.c + g.c / 2;
  mousedown({
    clientX,
    clientY,
    button: type === "R" ? 0 : 2,
  });

  env.actions.push(action);

  const after = getGameVars(env);
  if (!after.end && env.context.checkGame()) {
    // Trigger upstream's exact setInterval win callback deterministically
    for (const fn of Array.from(env.intervals.values())) {
      fn();
    }
  }

  const finalVars = getGameVars(env);
  if (finalVars.end) {
    if (!finalVars.win && type === "R" && targetWasMine && !targetWasFlagged) {
      env.explodedCell = { row, col };
      env.preEndRevealedCount = preStats.revealed + 1;
      env.preEndSafeRevealedCount = preStats.safeRevealed;
      env.preEndFlaggedCount = preStats.flagged;
    } else if (finalVars.win) {
      env.preEndRevealedCount = finalVars.size.w * finalVars.size.h - finalVars.size.m;
      env.preEndSafeRevealedCount = env.preEndRevealedCount;
      env.preEndFlaggedCount = preStats.flagged;
    }
  } else {
    const curStats = countPreEndStats(finalVars.mines, finalVars.size.w, finalVars.size.h);
    env.preEndRevealedCount = curStats.revealed;
    env.preEndSafeRevealedCount = curStats.safeRevealed;
    env.preEndFlaggedCount = curStats.flagged;
  }

  return {
    ended: finalVars.end,
    win: finalVars.win,
    ignored: false,
  };
}

function getPublicState(env) {
  const g = getGameVars(env);
  const cells = [];
  for (let row = 0; row < g.size.h; row += 1) {
    for (let col = 0; col < g.size.w; col += 1) {
      const m = g.mines[col][row];
      const isRevealed = !g.end && Boolean(m.isDown);
      cells.push({
        index: row * g.size.w + col,
        row,
        col,
        isRevealed,
        isFlagged: Boolean(m.isFlagged),
        weight: isRevealed ? m.weight : null,
      });
    }
  }
  return {
    width: g.size.w,
    height: g.size.h,
    rows: g.size.h,
    columns: g.size.w,
    mines: g.size.m,
    numberofmines: g.numberofmines,
    end: g.end,
    win: g.win,
    status: !g.end ? "playing" : g.win ? "won" : "lost",
    cells,
  };
}

function getCanonicalState(env) {
  const g = getGameVars(env);
  const status = !g.end ? "playing" : g.win ? "won" : "lost";
  const cells = [];
  for (let x = 0; x < g.size.w; x += 1) {
    for (let y = 0; y < g.size.h; y += 1) {
      const m = g.mines[x][y];
      cells.push([
        x,
        y,
        m.isMine ? 1 : 0,
        m.isDown ? 1 : 0,
        m.isFlagged ? 1 : 0,
        m.weight,
      ]);
    }
  }
  return {
    width: g.size.w,
    height: g.size.h,
    mines: g.size.m,
    status,
    end: g.end,
    win: g.win,
    numberofmines: g.numberofmines,
    moves: env.actions.length,
    revealedCount: env.preEndRevealedCount,
    safeRevealedCount: env.preEndSafeRevealedCount,
    flaggedCount: env.preEndFlaggedCount,
    explodedCell: env.explodedCell,
    alerts: env.alerts.slice(),
    cells,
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
  loadUpstreamSource,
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
