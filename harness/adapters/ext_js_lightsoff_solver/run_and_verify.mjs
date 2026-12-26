import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { SCENARIOS, applyPress, buildBoard } from "./scenarios.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GAME_ID = "ext_js_lightsoff_solver";
const UPSTREAM_REPO = "ssp5zone/lightsoff-solver";
const UPSTREAM_URL = "https://github.com/ssp5zone/lightsoff-solver";
const COMMIT_SHA = "e1a66e2c56225ab11e56f98b83ddd85e2e168f29";
const DEFAULT_SEED = 20261226;
const OUT_DIR =
  process.env.OUT_DIR || path.resolve(__dirname, "../../../submissions/runs");

const APP_SRC = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");

function sha256Hex(obj) {
  const s = typeof obj === "string" ? obj : JSON.stringify(obj);
  return "sha256:" + crypto.createHash("sha256").update(s, "utf8").digest("hex");
}

function makeJQueryShim() {
  const store = new Map();
  const getEntry = (sel) => {
    if (!store.has(sel)) {
      store.set(sel, {
        cssProps: {},
        attrs: {},
        classes: new Set(),
        handlers: {},
        htmlContent: "",
        valContent: "",
        widthVal: 300,
        heightVal: 300,
      });
    }
    return store.get(sel);
  };

  function wrap(selector) {
    const entry = getEntry(String(selector));
    const api = {
      appendTo() {
        return api;
      },
      css(arg1, arg2) {
        if (typeof arg1 === "object" && arg1 !== null) {
          Object.assign(entry.cssProps, arg1);
        } else if (arg2 !== undefined) {
          entry.cssProps[arg1] = arg2;
        }
        return api;
      },
      html(content) {
        if (content !== undefined) {
          entry.htmlContent = String(content);
          return api;
        }
        return entry.htmlContent;
      },
      height(v) {
        if (v !== undefined) {
          const parsed = Number.parseFloat(String(v));
          if (!Number.isNaN(parsed)) entry.heightVal = parsed;
          return api;
        }
        return entry.heightVal;
      },
      width(v) {
        if (v !== undefined) {
          const parsed = Number.parseFloat(String(v));
          if (!Number.isNaN(parsed)) entry.widthVal = parsed;
          return api;
        }
        return entry.widthVal;
      },
      append(chunk) {
        entry.htmlContent += String(chunk);
        return api;
      },
      attr(k, v) {
        if (v !== undefined) {
          entry.attrs[k] = String(v);
          return api;
        }
        return entry.attrs[k];
      },
      val(v) {
        if (v !== undefined) {
          entry.valContent = String(v);
          return api;
        }
        return entry.valContent;
      },
      change(fn) {
        if (typeof fn === "function") entry.handlers.change = fn;
        return api;
      },
      click(fn) {
        if (typeof fn === "function") entry.handlers.click = fn;
        return api;
      },
      trigger(evt) {
        const h = entry.handlers[evt];
        if (typeof h === "function") h.call(api);
        return api;
      },
      toggleClass(cls, state) {
        if (state) entry.classes.add(cls);
        else entry.classes.delete(cls);
        return api;
      },
      removeClass(cls) {
        entry.classes.delete(cls);
        return api;
      },
    };
    return api;
  }

  return wrap;
}

function createUpstreamEnv() {
  const sandbox = {
    console,
    Math,
    Array,
    Object,
    Number,
    String,
    Boolean,
    Error,
    RegExp,
    JSON,
    $: makeJQueryShim(),
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(APP_SRC, sandbox, { filename: "app.js" });
  return sandbox;
}

function countLightsOn(board) {
  let on = 0;
  for (let i = 0; i < board.length; i++) on += board[i] & 1;
  return on;
}

function solveBaselineChaseLights(scenario) {
  const n = scenario.size;
  const board = buildBoard(n, scenario.generatorPresses);
  const initialOn = countLightsOn(board);
  const actions = [];

  // Single deterministic pass: chase lights downward rows 0..n-2
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n; c++) {
      if (board[r * n + c] === 1) {
        applyPress(board, n, r + 1, c);
        actions.push(`P(${r + 1},${c})`);
      }
    }
  }

  const remainingOn = countLightsOn(board);
  const totalCells = n * n;
  const lightsOff = totalCells - remainingOn;
  return {
    actions,
    moves: actions.length,
    initialOn,
    remainingOn,
    lightsOff,
    totalCells,
    solved: remainingOn === 0,
    finalBoard: board,
  };
}

function solveUpstreamGF2(scenario) {
  const n = scenario.size;
  const initialBoard = buildBoard(n, scenario.generatorPresses);
  const initialOn = countLightsOn(initialBoard);

  // Load verbatim upstream solver and invoke its GF(2) Gauss-Jordan inverse
  const env = createUpstreamEnv();
  env.newGrid(n);
  env.gameArray = initialBoard.map((v) => [v]);
  const solution = env.binaryMultiplyMatrix(env.solverMatrix, env.gameArray);

  // Replay every indicated toggle on a clean Lights Out board
  const board = initialBoard.slice();
  const actions = [];
  for (let i = 0; i < solution.length; i++) {
    if (solution[i][0] === 1) {
      const r = Math.trunc(i / n);
      const c = i - n * r;
      applyPress(board, n, r, c);
      actions.push(`P(${r},${c})`);
    }
  }

  const remainingOn = countLightsOn(board);
  const totalCells = n * n;
  const lightsOff = totalCells - remainingOn;
  return {
    actions,
    moves: actions.length,
    initialOn,
    remainingOn,
    lightsOff,
    totalCells,
    solved: remainingOn === 0,
    finalBoard: board,
  };
}

const POLICIES = [
  {
    id: "baseline_chase_lights",
    tier: "baseline",
    fn: solveBaselineChaseLights,
  },
  {
    id: "tas_upstream_gf2_gauss",
    tier: "tas",
    fn: solveUpstreamGF2,
  },
];

function runOne(scenario, policy) {
  const t0 = performance.now();
  const res = policy.fn(scenario);
  const elapsedMs = Number((performance.now() - t0).toFixed(2));
  const actionsSha = sha256Hex(res.actions);
  const stateObj = {
    level_id: scenario.id,
    size: scenario.size,
    solved: res.solved,
    moves: res.moves,
    initial_lights_on: res.initialOn,
    remaining_lights_on: res.remainingOn,
    lights_off: res.lightsOff,
    final_board: res.finalBoard,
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
      final_score: r1.res.lightsOff,
      frames_or_moves: r1.res.moves,
      metric_label: "Lights turned off",
      higher_is_better: true,
      solved: r1.res.solved,
      determinism_hash: r1.detHash,
      agent_id: policy.id,
      verified_at: new Date().toISOString(),
      verified_double_run: ok,
      notes: `Upstream ${UPSTREAM_URL} (MIT, commit ${COMMIT_SHA.slice(0, 12)}). puzzle=${scenario.id} (${scenario.size}x${scenario.size}, gf2_full_rank=${scenario.gf2_full_rank}), agent=${policy.id}, solved=${r1.res.solved}, lights_off=${r1.res.lightsOff}/${r1.res.totalCells}, remaining_on=${r1.res.remainingOn}, moves=${r1.res.moves}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        upstream_url: UPSTREAM_URL,
        license: "MIT",
        category: scenario.category,
        scenario_name: scenario.name,
        grid_size: scenario.size,
        gf2_full_rank: scenario.gf2_full_rank,
        agent_tier: policy.tier,
        solved: r1.res.solved,
        initial_lights_on: r1.res.initialOn,
        remaining_lights_on: r1.res.remainingOn,
        lights_off: r1.res.lightsOff,
        total_cells: r1.res.totalCells,
        moves: r1.res.moves,
        elapsed_ms: r1.elapsedMs,
        actions_sha256: r1.actionsSha,
        state_sha256: r1.stateSha,
        replay_verified: ok,
      },
    };

    fs.writeFileSync(
      path.join(OUT_DIR, fname),
      JSON.stringify(replay, null, 2) + "\n",
      "utf8"
    );
    rows.push({
      file: fname,
      scenario: scenario.id,
      size: `${scenario.size}x${scenario.size}`,
      fullRank: scenario.gf2_full_rank,
      agent: policy.id,
      solved: r1.res.solved,
      initialOn: r1.res.initialOn,
      remainingOn: r1.res.remainingOn,
      lightsOff: r1.res.lightsOff,
      totalCells: r1.res.totalCells,
      moves: r1.res.moves,
      ms: r1.elapsedMs,
      det: r1.detHash,
      actionsSha: r1.actionsSha,
      stateSha: r1.stateSha,
      ok,
    });
    console.log(
      `[${ok ? "OK" : "MISMATCH"}] ${scenario.id} | ${policy.id} | solved=${r1.res.solved} | off=${r1.res.lightsOff}/${r1.res.totalCells} | rem=${r1.res.remainingOn} | moves=${r1.res.moves} | ${r1.elapsedMs}ms`
    );
  }
}

console.log(`\nSUMMARY: ${rows.length} replays, allVerified=${allVerified}`);
console.log("JSON_ROWS:" + JSON.stringify(rows));
if (!allVerified) process.exit(1);
