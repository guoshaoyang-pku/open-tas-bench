import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { SCENARIOS } from "./scenarios.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GAME_ID = "ext_js_kaboom_pwmarcz";
const UPSTREAM_REPO = "pwmarcz/kaboom";
const UPSTREAM_URL = "https://github.com/pwmarcz/kaboom";
const COMMIT_SHA = "2c5cc170ae7a2ac6faf4da348e13b50c5c3dddb4";
const DEFAULT_SEED = 20261226;
const OUT_DIR = process.env.OUT_DIR || path.resolve(__dirname, "../../../submissions/runs");

const MINISAT_SRC = fs.readFileSync(path.join(__dirname, "lib/minisat.js"), "utf8");
const SAT_SRC = fs.readFileSync(path.join(__dirname, "sat.js"), "utf8");
const INDEX_SRC = fs.readFileSync(path.join(__dirname, "index.js"), "utf8");

function sha256Hex(obj) {
  const s = typeof obj === "string" ? obj : JSON.stringify(obj);
  return "sha256:" + crypto.createHash("sha256").update(s, "utf8").digest("hex");
}

function hashSeed(str) {
  const h = crypto.createHash("sha256").update(str, "utf8").digest();
  return h.readUInt32LE(0);
}

// Deterministic Mulberry32 PRNG
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeStubElement() {
  const el = {
    value: "0",
    checked: false,
    disabled: false,
    textContent: "",
    innerText: "",
    innerHTML: "",
    className: "",
    scrollWidth: 0,
    offsetWidth: 0,
    scrollHeight: 0,
    style: {},
    classList: { add() {}, remove() {} },
    appendChild() {},
    setAttribute() {},
    addEventListener() {},
    click() {},
  };
  return el;
}

// Create a clean headless VM context loading verbatim upstream minisat.js, sat.js, index.js
function createKaboomEnv(rng) {
  let fakeNow = 1700000000000;
  class FakeDate {
    constructor() {
      this._t = fakeNow++;
    }
    valueOf() {
      return this._t;
    }
    static now() {
      return fakeNow++;
    }
  }

  const elements = new Map();
  const getEl = (id) => {
    if (!elements.has(id)) {
      const e = makeStubElement();
      if (id === "width") e.value = "5";
      if (id === "height") e.value = "5";
      if (id === "numMines") e.value = "4";
      elements.set(id, e);
    }
    return elements.get(id);
  };

  const sandbox = {
    console,
    Math: Object.create(Math, {
      random: { value: rng, writable: false, enumerable: false },
    }),
    Date: FakeDate,
    setTimeout: () => 0,
    clearTimeout: () => {},
    parseInt,
    isNaN,
    Array,
    Object,
    Number,
    String,
    Boolean,
    Error,
    RegExp,
    JSON,
    Int8Array,
    Uint8Array,
    Uint16Array,
    Int16Array,
    Int32Array,
    Uint32Array,
    Float32Array,
    Float64Array,
    ArrayBuffer,
    DataView,
    navigator: { MaxTouchPoints: 0, msMaxTouchPoints: 0 },
    document: {
      getElementById: getEl,
      createElement: () => makeStubElement(),
    },
    window: {
      addEventListener() {},
    },
    print: () => {},
    printErr: () => {},
  };
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);

  vm.runInContext(MINISAT_SRC, ctx, { filename: "lib/minisat.js" });
  vm.runInContext(SAT_SRC, ctx, { filename: "sat.js" });
  vm.runInContext(INDEX_SRC, ctx, { filename: "index.js" });

  // Export classes/constants cleanly (top-level const/class live in lexical scope of ctx)
  return vm.runInContext("({ Game, State, Hint, neighbors })", ctx);
}

function getNeighbors(x, y, w, h) {
  const out = [];
  for (let y0 = Math.max(y - 1, 0); y0 < Math.min(y + 2, h); y0++) {
    for (let x0 = Math.max(x - 1, 0); x0 < Math.min(x + 2, w); x0++) {
      if (x0 !== x || y0 !== y) out.push([x0, y0]);
    }
  }
  return out;
}

// Baseline policy: basic deterministic single-cell rule only (no SAT / no subsets).
// When stuck, falls back to first unflagged unknown cell in row-major order.
function chooseBaselineSingleCell(game, knownFlags) {
  const w = game.width;
  const h = game.height;
  const labels = game.map.labels;

  // Propagate local single-cell mine flags until fixed point
  let changed = true;
  while (changed) {
    changed = false;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const L = labels[y][x];
        if (L === null || L === 0) continue;
        const unknowns = [];
        for (const [nx, ny] of getNeighbors(x, y, w, h)) {
          if (labels[ny][nx] === null) unknowns.push([nx, ny]);
        }
        if (unknowns.length === L) {
          for (const [nx, ny] of unknowns) {
            if (!knownFlags[ny][nx]) {
              knownFlags[ny][nx] = true;
              changed = true;
            }
          }
        }
      }
    }
  }

  // Pick first safe cell proven by single-cell rule (row-major)
  const safeSet = new Set();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const L = labels[y][x];
      if (L === null) continue;
      let flags = 0;
      const unflagged = [];
      for (const [nx, ny] of getNeighbors(x, y, w, h)) {
        if (labels[ny][nx] === null) {
          if (knownFlags[ny][nx]) flags++;
          else unflagged.push([nx, ny]);
        }
      }
      if (flags === L && unflagged.length > 0) {
        for (const [nx, ny] of unflagged) safeSet.add(`${nx},${ny}`);
      }
    }
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (safeSet.has(`${x},${y}`)) {
        return { x, y, reason: "single_cell_safe" };
      }
    }
  }

  // Deterministic fallback guess: first unflagged unknown cell (row-major)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (labels[y][x] === null && !knownFlags[y][x]) {
        return { x, y, reason: "fallback_guess" };
      }
    }
  }
  return null;
}

// Stronger policy: uses Kaboom's upstream MiniSAT Solver hints (Hint.SAFE / outsideIsSafe)
function chooseUpstreamSat(game, Hint) {
  const w = game.width;
  const h = game.height;
  const labels = game.map.labels;
  const hints = game.hints;

  // 1. Provably safe boundary cell via upstream MiniSAT solver
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (labels[y][x] === null && hints[y][x] === Hint.SAFE) {
        return { x, y, reason: "sat_safe_boundary" };
      }
    }
  }

  // 2. Provably safe outside cell (all remaining mines are on boundary)
  if (game.map.numOutside > 0 && game.solver.outsideIsSafe()) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (labels[y][x] === null && game.map.boundaryGrid[y][x] === null) {
          return { x, y, reason: "sat_safe_outside" };
        }
      }
    }
  }

  // 3. Forced guess: pick first non-deadly boundary cell, then safe-possible outside cell
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (labels[y][x] === null && hints[y][x] === Hint.UNKNOWN) {
        return { x, y, reason: "sat_nondedly_boundary_guess" };
      }
    }
  }

  if (game.map.numOutside > 0 && game.solver.outsideCanBeSafe()) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (labels[y][x] === null && game.map.boundaryGrid[y][x] === null) {
          return { x, y, reason: "sat_outside_guess" };
        }
      }
    }
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (labels[y][x] === null) {
        return { x, y, reason: "sat_fallback_guess" };
      }
    }
  }
  return null;
}

const POLICIES = [
  { id: "baseline_single_cell", tier: "baseline" },
  { id: "tas_upstream_sat", tier: "tas" },
];

function playBoard(scenario, policy) {
  const rng = mulberry32(hashSeed(`${DEFAULT_SEED}:${scenario.id}:${policy.id}`));
  const { Game, State, Hint } = createKaboomEnv(rng);
  const game = new Game(scenario.width, scenario.height, scenario.numMines);
  game.allowOutside = scenario.allowOutside;
  game.refresh = () => {};

  const knownFlags = Array.from({ length: scenario.height }, () =>
    new Array(scenario.width).fill(false)
  );
  const actions = [];
  let guesses = 0;
  let safeDeductions = 0;
  const maxMoves = scenario.width * scenario.height + 5;

  // Opening move
  actions.push(`R(${scenario.startX},${scenario.startY})`);
  game.reveal(scenario.startX, scenario.startY);

  while (game.state === State.PLAYING && actions.length < maxMoves) {
    const move =
      policy.id === "baseline_single_cell"
        ? chooseBaselineSingleCell(game, knownFlags)
        : chooseUpstreamSat(game, Hint);
    if (!move) break;
    if (move.reason.includes("guess")) guesses++;
    else safeDeductions++;
    actions.push(`R(${move.x},${move.y})`);
    game.reveal(move.x, move.y);
  }

  const totalSafe = scenario.width * scenario.height - scenario.numMines;
  const solved = game.state === State.WIN;
  return {
    actions,
    moves: actions.length,
    revealed: game.numRevealed,
    totalSafe,
    guesses,
    safeDeductions,
    state: game.state,
    solved,
    death: game.state === State.DEAD ? [game.deathX, game.deathY] : null,
    finalLabels: game.map.labels,
  };
}

function runOne(scenario, policy) {
  const t0 = performance.now();
  const res = playBoard(scenario, policy);
  const elapsedMs = Number((performance.now() - t0).toFixed(2));
  const actionsSha = sha256Hex(res.actions);
  const stateObj = {
    level_id: scenario.id,
    state: res.state,
    solved: res.solved,
    moves: res.moves,
    revealed: res.revealed,
    totalSafe: res.totalSafe,
    guesses: res.guesses,
    safeDeductions: res.safeDeductions,
    death: res.death,
    finalLabels: res.finalLabels,
  };
  const stateSha = sha256Hex(stateObj);
  const detHash = sha256Hex({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: scenario.id,
    agent_id: policy.id,
    rng_seed: DEFAULT_SEED,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
  });
  return { res, elapsedMs, actionsSha, stateSha, detHash };
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const rows = [];
let allVerified = true;

for (const scenario of SCENARIOS) {
  for (const policy of POLICIES) {
    const r1 = runOne(scenario, policy);
    const r2 = runOne(scenario, policy);
    const ok =
      r1.detHash === r2.detHash &&
      r1.actionsSha === r2.actionsSha &&
      r1.stateSha === r2.stateSha;
    if (!ok) allVerified = false;

    const fname = `${GAME_ID}_${scenario.id}_${policy.id}.json`;
    const replay = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: scenario.id,
      rng_seed: DEFAULT_SEED,
      tick_rate_hz: 0,
      actions: r1.res.actions,
      final_score: r1.res.revealed,
      frames_or_moves: r1.res.moves,
      metric_label: "Safe cells revealed before win or mine hit",
      higher_is_better: true,
      solved: r1.res.solved,
      determinism_hash: r1.detHash,
      agent_id: policy.id,
      verified_at: new Date().toISOString(),
      verified_double_run: ok,
      notes: `Upstream ${UPSTREAM_URL} (MIT, commit ${COMMIT_SHA.slice(0, 12)}). scenario=${scenario.id} (${scenario.width}x${scenario.height}, ${scenario.numMines} mines), agent=${policy.id}, state=${r1.res.state}, revealed=${r1.res.revealed}/${r1.res.totalSafe}, moves=${r1.res.moves}, safe_deductions=${r1.res.safeDeductions}, guesses=${r1.res.guesses}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        upstream_url: UPSTREAM_URL,
        license: "MIT",
        category: scenario.category,
        scenario_name: scenario.name,
        width: scenario.width,
        height: scenario.height,
        num_mines: scenario.numMines,
        agent_tier: policy.tier,
        state: r1.res.state,
        solved: r1.res.solved,
        revealed_safe_cells: r1.res.revealed,
        total_safe_cells: r1.res.totalSafe,
        moves: r1.res.moves,
        safe_deductions: r1.res.safeDeductions,
        guesses: r1.res.guesses,
        death_coord: r1.res.death,
        elapsed_ms: r1.elapsedMs,
        actions_sha256: r1.actionsSha,
        state_sha256: r1.stateSha,
        replay_verified: ok,
      },
    };

    fs.writeFileSync(path.join(OUT_DIR, fname), JSON.stringify(replay, null, 2) + "\n", "utf8");
    rows.push({
      file: fname,
      scenario: scenario.id,
      size: `${scenario.width}x${scenario.height}`,
      mines: scenario.numMines,
      agent: policy.id,
      state: r1.res.state,
      solved: r1.res.solved,
      revealed: r1.res.revealed,
      totalSafe: r1.res.totalSafe,
      moves: r1.res.moves,
      safeDeductions: r1.res.safeDeductions,
      guesses: r1.res.guesses,
      ms: r1.elapsedMs,
      det: r1.detHash,
      actionsSha: r1.actionsSha,
      stateSha: r1.stateSha,
      ok,
    });
    console.log(
      `[${ok ? "OK" : "MISMATCH"}] ${scenario.id} | ${policy.id} | ${r1.res.state} | ${r1.res.revealed}/${r1.res.totalSafe} | moves=${r1.res.moves} | ded=${r1.res.safeDeductions} | guess=${r1.res.guesses} | ${r1.elapsedMs}ms`
    );
  }
}

console.log(`\nSUMMARY: ${rows.length} replays, allVerified=${allVerified}`);
console.log("JSON_ROWS:" + JSON.stringify(rows));
if (!allVerified) process.exit(1);
