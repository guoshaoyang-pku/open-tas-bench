// Headless deterministic fixed-dt (60 Hz) adapter for vihithr/JSIdleShmup (MIT, SHA 8b13939444)
// Loads vendored bitECS and pure ECS core (core.js, ecs-world.js, enemies.js, stages.js,
// systems.js, collision.js, entities.js, game.js) inside an isolated Node vm context.
// Excludes @tensorflow/tfjs, brain.js, and policy*.js.

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";

export const GAME_ID = "ext_js_jsidleshmup";
export const UPSTREAM_REPO = "https://github.com/vihithr/JSIdleShmup";
export const UPSTREAM_LICENSE = "MIT";
export const UPSTREAM_COMMIT_SHA = "8b13939444";
export const TICK_RATE_HZ = 60;
export const DT = 1 / TICK_RATE_HZ;
export const DEFAULT_SRC_DIR = "/tmp/open-tas-ext-batch27/src/vihithr__JSIdleShmup";

// Action bitmask encoding (6-bit integer: 0..63):
// bit 0 (1):  Left
// bit 1 (2):  Right
// bit 2 (4):  Up
// bit 3 (8):  Down
// bit 4 (16): Focus (Shift)
// bit 5 (32): Dash (Space)
export const ACT_LEFT = 1;
export const ACT_RIGHT = 2;
export const ACT_UP = 4;
export const ACT_DOWN = 8;
export const ACT_FOCUS = 16;
export const ACT_DASH = 32;

const CORE_FILES = [
  "js/vendor/bitecs.js",
  "js/core.js",
  "js/ecs-world.js",
  "js/enemies.js",
  "js/stages.js",
  "js/systems.js",
  "js/collision.js",
  "js/entities.js",
  "js/game.js",
];

function mulberry32(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeFakeCanvas() {
  const noop = () => {};
  const ctx = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === "measureText") return () => ({ width: 0 });
        if (prop === "createLinearGradient" || prop === "createRadialGradient")
          return () => ({ addColorStop: noop });
        return noop;
      },
      set() {
        return true;
      },
    }
  );
  return {
    width: 800,
    height: 600,
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    addEventListener: noop,
    removeEventListener: noop,
    setPointerCapture: noop,
  };
}

function makeSandbox(seed) {
  const prng = mulberry32(seed);
  const mathObj = Object.create(Math);
  mathObj.random = prng;

  const noop = () => {};
  const windowObj = {
    SH: {
      HEADLESS: true,
      CURRICULUM: 1,
      Background: class Background {
        constructor() {
          this.index = 0;
        }
        setStage(i) {
          this.index = i;
        }
        next() {
          this.index = (this.index + 1) % 5;
        }
        update() {}
        draw() {}
      },
      Brain: class Brain {
        features() {
          return [];
        }
        forward() {
          return [0, 0];
        }
      },
    },
    addEventListener: noop,
    removeEventListener: noop,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: noop,
    performance: { now: () => 0 },
  };

  const sandbox = {
    window: windowObj,
    self: windowObj,
    globalThis: null,
    Math: mathObj,
    Float32Array,
    Uint8Array,
    Uint32Array,
    Int32Array,
    Array,
    Object,
    Map,
    Set,
    Number,
    String,
    Boolean,
    console,
    addEventListener: noop,
    removeEventListener: noop,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: noop,
    performance: { now: () => 0 },
    document: {
      getElementById: () => null,
      createElement: () => makeFakeCanvas(),
    },
  };
  sandbox.globalThis = sandbox;
  return sandbox;
}

const sourceCache = new Map();
function getCoreScripts(srcDir) {
  if (sourceCache.has(srcDir)) return sourceCache.get(srcDir);
  const scripts = CORE_FILES.map((rel) => {
    const full = path.join(srcDir, rel);
    return {
      rel,
      script: new vm.Script(fs.readFileSync(full, "utf8"), { filename: rel }),
    };
  });
  sourceCache.set(srcDir, scripts);
  return scripts;
}

export function createEnv({ seed = 42, srcDir = DEFAULT_SRC_DIR, targetStages = 1 } = {}) {
  const sandbox = makeSandbox(seed);
  const ctx = vm.createContext(sandbox);
  for (const { script, rel } of getCoreScripts(srcDir)) {
    script.runInContext(ctx);
    if (rel === "js/vendor/bitecs.js") sandbox.bitECS = sandbox.window.bitECS;
  }

  const SH = sandbox.window.SH;
  const bitECS = sandbox.bitECS;
  SH.HEADLESS = true;

  // Headless manual input stub matching SH.Input interface
  let curAction = 0;
  SH.Input = class HeadlessInput {
    constructor() {
      this.pointer = { x: SH.W / 2, y: SH.H - 60, down: false, active: false };
    }
    down(code) {
      if (code === "Space") return (curAction & ACT_DASH) !== 0;
      if (code === "ShiftLeft" || code === "ShiftRight") return (curAction & ACT_FOCUS) !== 0;
      return false;
    }
    get focus() {
      return (curAction & ACT_FOCUS) !== 0;
    }
    get axis() {
      let x = 0, y = 0;
      if (curAction & ACT_LEFT) x--;
      if (curAction & ACT_RIGHT) x++;
      if (curAction & ACT_UP) y--;
      if (curAction & ACT_DOWN) y++;
      const m = Math.hypot(x, y);
      return m ? { x: x / m, y: y / m } : { x: 0, y: 0 };
    }
  };

  const game = new SH.Game(makeFakeCanvas());
  game.assist = false;
  // Disable built-in idle autopilot: zero input means hold position.
  game.autopilot = function () {
    return { x: this.player.x, y: this.player.y };
  };

  let ticks = 0;
  let stagesCleared = 0;
  let maxEnemyBullets = 0;
  let maxPower = game.player.power;
  let done = false;

  const origOnStageClear = game.onStageClear.bind(game);
  game.onStageClear = function () {
    stagesCleared++;
    origOnStageClear();
    if (targetStages > 0 && stagesCleared >= targetStages) {
      done = true;
    }
  };

  function getEnemyBullets() {
    const C = game.world.components, P = C.Position, V = C.Velocity, B = C.Bullet, CI = C.Circle;
    const out = [];
    for (const id of game.bulletIds) {
      if (B.dead[id] || B.friendly[id]) continue;
      out.push({ id, x: P.x[id], y: P.y[id], vx: V.x[id], vy: V.y[id], r: CI.r[id] });
    }
    return out;
  }

  function getEnemies() {
    const C = game.world.components, P = C.Position, E = C.Enemy, CI = C.Circle;
    const out = [];
    for (const id of game.enemyIds) {
      if (E.dead[id]) continue;
      out.push({
        id,
        type: E.type[id],
        x: P.x[id],
        y: P.y[id],
        hp: E.hp[id],
        maxHp: E.maxHp[id],
        r: CI.r[id],
        boss: E.boss[id] === 1,
        score: E.score[id],
      });
    }
    return out;
  }

  function getItems() {
    const C = game.world.components, P = C.Position;
    const out = [];
    for (const id of game.itemIds) {
      out.push({ id, x: P.x[id], y: P.y[id] });
    }
    return out;
  }

  function step(action = 0) {
    if (done) return getState();
    curAction = action & 63;
    game.update(DT);
    ticks++;
    if (game.player.power > maxPower) maxPower = game.player.power;
    // Count enemy bullets on screen
    const B = game.world.components.Bullet;
    let eb = 0;
    for (const id of game.bulletIds) {
      if (!B.dead[id] && !B.friendly[id]) eb++;
    }
    if (eb > maxEnemyBullets) maxEnemyBullets = eb;
    return null;
  }

  function getState() {
    const p = game.player;
    const enemies = getEnemies();
    const boss = enemies.find((e) => e.boss) || null;
    const bullets = getEnemyBullets();
    const items = getItems();
    return {
      ticks,
      elapsed: game.elapsed,
      score: Math.round(game.score),
      scoreRaw: game.score,
      stage: game.director.stage,
      stagesCleared,
      deaths: game.hits,
      hits: game.hits,
      shield: p.shield,
      power: p.power,
      maxPower,
      combo: p.combo,
      graze: p.graze,
      bottomTime: game.bottomTime,
      done,
      victory: stagesCleared >= targetStages && targetStages > 0,
      bossSpawned: game.director.bossSpawned,
      bossHp: boss ? boss.hp : 0,
      bossMaxHp: boss ? boss.maxHp : 0,
      maxEnemyBullets,
      player: {
        x: p.x,
        y: p.y,
        vx: p.vx,
        vy: p.vy,
        r: p.r,
        grazeR: p.grazeR,
        invuln: p.invuln,
        dash: p.dash,
        dashCd: p.dashCd,
        fireTimer: p.fireTimer,
      },
      enemies,
      bullets,
      items,
    };
  }

  function getStateHash() {
    const p = game.player;
    const C = game.world.components, P = C.Position, V = C.Velocity, E = C.Enemy, B = C.Bullet, CI = C.Circle;
    const parts = [
      `t=${ticks}`,
      `sc=${game.score.toFixed(6)}`,
      `st=${game.director.stage}`,
      `clr=${stagesCleared}`,
      `h=${game.hits}`,
      `px=${p.x.toFixed(4)}`,
      `py=${p.y.toFixed(4)}`,
      `sh=${p.shield}`,
      `pw=${p.power}`,
      `cb=${p.combo}`,
      `gr=${p.graze}`,
      `inv=${p.invuln.toFixed(4)}`,
      `dsh=${p.dash.toFixed(4)}`,
      `dcd=${p.dashCd.toFixed(4)}`,
    ];
    const es = [];
    for (const id of game.enemyIds) {
      if (E.dead[id]) continue;
      es.push(`${E.type[id]}:${P.x[id].toFixed(2)},${P.y[id].toFixed(2)},${E.hp[id].toFixed(2)}`);
    }
    es.sort();
    parts.push(`E[${es.length}]=${es.join(";")}`);

    const bs = [];
    for (const id of game.bulletIds) {
      if (B.dead[id]) continue;
      bs.push(`${B.friendly[id]}:${P.x[id].toFixed(2)},${P.y[id].toFixed(2)},${V.x[id].toFixed(1)},${V.y[id].toFixed(1)}`);
    }
    bs.sort();
    parts.push(`B[${bs.length}]=${bs.join(";")}`);

    const its = [];
    for (const id of game.itemIds) {
      its.push(`${P.x[id].toFixed(2)},${P.y[id].toFixed(2)}`);
    }
    its.sort();
    parts.push(`I[${its.length}]=${its.join(";")}`);

    return "sha256:" + crypto.createHash("sha256").update(parts.join("|")).digest("hex");
  }

  return {
    SH,
    bitECS,
    game,
    step,
    getState,
    getStateHash,
    isDone: () => done,
  };
}

export function replayActions(actions, { seed = 42, srcDir = DEFAULT_SRC_DIR, targetStages = 1 } = {}) {
  const env = createEnv({ seed, srcDir, targetStages });
  for (let i = 0; i < actions.length; i++) {
    env.step(actions[i]);
    if (env.isDone()) break;
  }
  const state = env.getState();
  const detHash = env.getStateHash();
  const actionsHash =
    "sha256:" + crypto.createHash("sha256").update(JSON.stringify(actions)).digest("hex");
  return {
    state,
    determinism_hash: detHash,
    actions_sha256: actionsHash,
  };
}
