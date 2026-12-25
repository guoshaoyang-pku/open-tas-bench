"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const UPSTREAM_REPO = "gamelabz/html5-game-tower-defense";
const UPSTREAM_URL = "https://github.com/gamelabz/html5-game-tower-defense";
const UPSTREAM_LICENSE = "MIT";
const COMMIT_SHA = "8caa9483da02a1c729ae1bf54f38e7fa158c5783";
const DEFAULT_UPSTREAM_DIR =
  process.env.TOWER_DEFENSE_DIR ||
  "/tmp/open-tas-ext-batch9/html5-game-tower-defense";

const GRID_SIZE = 13;
const CANVAS_W = 520;
const CANVAS_H = 520;
const TILE = CANVAS_W / GRID_SIZE; // 40
const TOWER_COST = 30;
const TOWER_RANGE = TILE * 2.4; // 96
const TICK_RATE_HZ = 60;

// Exact upstream PATH coordinates [col, row] from game.js
const PATH = [
  [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1],
  [5, 2], [5, 3], [5, 4], [5, 5],
  [4, 5], [3, 5], [2, 5], [1, 5],
  [1, 6], [1, 7], [1, 8], [1, 9], [1, 10], [1, 11],
  [2, 11], [3, 11], [4, 11], [5, 11], [6, 11], [7, 11],
  [8, 11], [9, 11], [10, 11], [11, 11],
];

const PATH_SET = new Set(PATH.map(([c, r]) => `${c},${r}`));

let cachedSource = null;
let cachedSourceDir = null;

function loadUpstreamSource(upstreamDir = DEFAULT_UPSTREAM_DIR) {
  if (cachedSource && cachedSourceDir === upstreamDir) {
    return cachedSource;
  }
  const sourcePath = path.join(upstreamDir, "game.js");
  const code = fs.readFileSync(sourcePath, "utf8");
  cachedSource = code;
  cachedSourceDir = upstreamDir;
  return code;
}

function createSpyCtx2d() {
  let lastColor = "";
  let pendingArc = null;
  let frameCircles = [];

  const ctx = {
    fillStyle: "",
    shadowBlur: 0,
    shadowColor: "",
    beginPath() {
      pendingArc = null;
    },
    closePath() {},
    createLinearGradient() {
      return {
        addColorStop() {},
      };
    },
    fillRect(x, y, w, h) {
      if (x === 0 && y === 0 && w === CANVAS_W && h === CANVAS_H) {
        // Start of draw() pass: reset snapshot
        frameCircles = [];
      }
    },
    rect() {},
    arc(x, y, r) {
      pendingArc = { x, y, r };
    },
    fill() {
      if (pendingArc) {
        lastColor = typeof this.fillStyle === "string" ? this.fillStyle : "";
        frameCircles.push({
          c: lastColor,
          x: pendingArc.x,
          y: pendingArc.y,
          r: pendingArc.r,
        });
        pendingArc = null;
      }
    },
    save() {},
    restore() {},
    _getFrameCircles() {
      return frameCircles;
    },
  };
  return ctx;
}

function createElement(id, listenersMap) {
  return {
    id,
    textContent: "",
    addEventListener(name, fn) {
      listenersMap.set(`${id}:${name}`, fn);
    },
  };
}

function createEnv(config = {}) {
  const upstreamDir = config.upstreamDir || DEFAULT_UPSTREAM_DIR;
  const source = loadUpstreamSource(upstreamDir);

  const listeners = new Map();
  const ctx2d = createSpyCtx2d();

  const canvas = {
    id: "game",
    width: CANVAS_W,
    height: CANVAS_H,
    addEventListener(name, fn) {
      listeners.set(`game:${name}`, fn);
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, width: CANVAS_W, height: CANVAS_H };
    },
    getContext() {
      return ctx2d;
    },
  };

  const elements = {
    game: canvas,
    money: createElement("money", listeners),
    lives: createElement("lives", listeners),
    wave: createElement("wave", listeners),
    message: createElement("message", listeners),
    start: createElement("start", listeners),
    restart: createElement("restart", listeners),
  };

  let pendingRaf = null;
  let rafTimestamp = 0;

  const sandbox = {
    Math,
    document: {
      getElementById(id) {
        return elements[id] || null;
      },
    },
    requestAnimationFrame(cb) {
      pendingRaf = cb;
      return 1;
    },
    console: {
      log() {},
      warn() {},
      error() {},
    },
  };

  const context = vm.createContext(sandbox);
  vm.runInContext(source, context, { filename: "game.js" });

  return {
    context,
    elements,
    listeners,
    ctx2d,
    getPendingRaf() {
      return pendingRaf;
    },
    clearPendingRaf() {
      pendingRaf = null;
    },
    nextTimestamp() {
      rafTimestamp += 1000 / TICK_RATE_HZ;
      return rafTimestamp;
    },
    config: { upstreamDir },
    frames: 0,
    actions: [],
    placedTowers: [],
    wavesCleared: 0,
    maxWaveReached: 0,
  };
}

function getHud(env) {
  const money = Number(env.elements.money.textContent);
  const lives = Number(env.elements.lives.textContent);
  const wave = Number(env.elements.wave.textContent);
  const message = String(env.elements.message.textContent || "");
  const isOver = message === "Base destroyed!" || lives <= 0;
  const isWaveCleared = message.includes("cleared!");
  const isWaveActive = message.includes("incoming!");
  return { money, lives, wave, message, isOver, isWaveCleared, isWaveActive };
}

function clickCanvasTile(env, col, row) {
  const fn = env.listeners.get("game:click");
  if (!fn) throw new Error("Upstream canvas click listener missing");
  const prevMoney = Number(env.elements.money.textContent);
  fn({
    clientX: col * TILE + TILE / 2,
    clientY: row * TILE + TILE / 2,
  });
  const nextMoney = Number(env.elements.money.textContent);
  const built = nextMoney === prevMoney - TOWER_COST;
  if (built) {
    env.placedTowers.push([col, row]);
  }
  env.actions.push(`BUILD:${col}:${row}`);
  return built;
}

function clickStart(env) {
  const fn = env.listeners.get("start:click");
  if (!fn) throw new Error("Upstream start click listener missing");
  fn({});
  const hud = getHud(env);
  if (hud.wave > env.maxWaveReached) {
    env.maxWaveReached = hud.wave;
  }
  env.actions.push("START");
}

function stepFrames(env, count) {
  const n = Math.max(0, count | 0);
  if (n === 0) return;
  for (let i = 0; i < n; i += 1) {
    const cb = env.getPendingRaf();
    if (!cb) throw new Error("Upstream requestAnimationFrame callback missing");
    env.clearPendingRaf();
    const prevMsg = String(env.elements.message.textContent || "");
    cb(env.nextTimestamp());
    env.frames += 1;
    const nextMsg = String(env.elements.message.textContent || "");
    if (!prevMsg.includes("cleared!") && nextMsg.includes("cleared!")) {
      env.wavesCleared += 1;
    }
  }
  env.actions.push(`WAIT:${n}`);
}

function replayActions(actions, config = {}) {
  const env = createEnv(config);
  for (const token of actions) {
    if (token === "START") {
      clickStart(env);
    } else if (token.startsWith("BUILD:")) {
      const parts = token.split(":");
      clickCanvasTile(env, Number(parts[1]), Number(parts[2]));
    } else if (token.startsWith("WAIT:")) {
      const frames = Number(token.slice(5));
      stepFrames(env, frames);
    } else {
      throw new Error(`Unknown action token: ${token}`);
    }
  }
  return env;
}

function getCanonicalState(env, targetWave = 25) {
  const hud = getHud(env);
  const circles = env.ctx2d._getFrameCircles();
  const enemyCircles = circles.filter((c) => c.c === "#ff5e7e");
  const towerCircles = circles.filter((c) => c.c === "#4cc9f0");
  const bulletCircles = circles.filter((c) => c.c === "#ffe66d");
  const solved = !hud.isOver && env.wavesCleared >= targetWave && hud.lives > 0;

  return {
    game_id: "ext_tower_defense",
    commit_sha: COMMIT_SHA,
    target_wave: targetWave,
    solved,
    wave_reached: hud.wave,
    waves_cleared: env.wavesCleared,
    lives: hud.lives,
    money: hud.money,
    towers_built: env.placedTowers.length,
    towers_placed: env.placedTowers,
    active_enemies: enemyCircles.length,
    active_bullets: bulletCircles.length,
    rendered_towers: towerCircles.length,
    frames: env.frames,
    over: hud.isOver,
    message: hud.message,
    snapshot_circles: circles.map((c) => [
      c.c,
      Math.round(c.x * 1e4) / 1e4,
      Math.round(c.y * 1e4) / 1e4,
      c.r,
    ]),
  };
}

function computeDeterminismHash(state) {
  const payload = JSON.stringify(state);
  return "sha256:" + crypto.createHash("sha256").update(payload).digest("hex");
}

function getBuildableTilesByCoverage() {
  const candidates = [];
  for (let r = 0; r < GRID_SIZE; r += 1) {
    for (let c = 0; c < GRID_SIZE; c += 1) {
      if (PATH_SET.has(`${c},${r}`)) continue;
      const tx = c * TILE + TILE / 2;
      const ty = r * TILE + TILE / 2;
      let coverage = 0;
      let minDist = Infinity;
      for (const [pc, pr] of PATH) {
        const px = pc * TILE + TILE / 2;
        const py = pr * TILE + TILE / 2;
        const d = Math.hypot(tx - px, ty - py);
        if (d < TOWER_RANGE) coverage += 1;
        if (d < minDist) minDist = d;
      }
      if (coverage > 0) {
        candidates.push({ c, r, coverage, minDist });
      }
    }
  }
  candidates.sort((a, b) => {
    if (b.coverage !== a.coverage) return b.coverage - a.coverage;
    if (a.minDist !== b.minDist) return a.minDist - b.minDist;
    if (a.r !== b.r) return a.r - b.r;
    return a.c - b.c;
  });
  return candidates;
}

module.exports = {
  UPSTREAM_REPO,
  UPSTREAM_URL,
  UPSTREAM_LICENSE,
  COMMIT_SHA,
  DEFAULT_UPSTREAM_DIR,
  GRID_SIZE,
  CANVAS_W,
  CANVAS_H,
  TILE,
  TOWER_COST,
  TOWER_RANGE,
  TICK_RATE_HZ,
  PATH,
  createEnv,
  getHud,
  clickCanvasTile,
  clickStart,
  stepFrames,
  replayActions,
  getCanonicalState,
  computeDeterminismHash,
  getBuildableTilesByCoverage,
};
