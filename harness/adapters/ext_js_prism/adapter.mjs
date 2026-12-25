/*
 * Headless deterministic pure TRUE-TAS adapter for js13kGames/prism
 * Commit SHA: 7285c3961c6ebd11781c47b0a921641e5edc870e (MIT)
 * Executes upstream src/sim.js + src/levels.js directly at fixed DT = 1/60 s (60 Hz).
 * 0 Math.random, 0 Date.now, 0 performance.now, 0 rAF, 0 DOM.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";

export const COMMIT_SHA = "7285c3961c6ebd11781c47b0a921641e5edc870e";
export const GAME_ID = "ext_js_prism";
export const TICK_HZ = 60;
export const COLOR_NAMES = ["red", "orange", "yellow", "green", "blue", "indigo", "violet"];

const DEFAULT_SRC_DIR = process.env.PRISM_SRC || "/tmp/open-tas-ext-batch27/src/js13kGames__prism";

export async function loadPrism(srcDir = DEFAULT_SRC_DIR) {
  const sim = await import(pathToFileURL(path.join(srcDir, "src/sim.js")).href);
  const levels = await import(pathToFileURL(path.join(srcDir, "src/levels.js")).href);
  const solutions = await import(pathToFileURL(path.join(srcDir, "test/solutions.js")).href);
  return { sim, LEVELS: levels.LEVELS, SOLUTIONS: solutions.SOLUTIONS };
}

export function drawable(sim, L, sol) {
  for (const [c, p] of sol) {
    if (c === 5) continue;
    for (let i = 2; i < p.length; i += 2) {
      const segLen = sim.strokeLen(p.slice(i - 2, i + 2));
      const n = Math.ceil(segLen / 0.15) || 1;
      for (let k = 0; k <= n; k++) {
        const x = p[i - 2] + ((p[i] - p[i - 2]) * k) / n;
        const y = p[i - 1] + ((p[i + 1] - p[i - 1]) * k) / n;
        if (sim.inSolid(L, x, y)) return false;
      }
    }
  }
  return true;
}

export function validateLegal(sim, L, sol) {
  if (!Array.isArray(sol)) return { ok: false, reason: "sol not array" };
  const used = [0, 0, 0, 0, 0, 0, 0];
  for (const stroke of sol) {
    if (!Array.isArray(stroke) || stroke.length !== 2) {
      return { ok: false, reason: "invalid stroke tuple" };
    }
    const [c, p] = stroke;
    if (!Number.isInteger(c) || c < 0 || c > 6) {
      return { ok: false, reason: `invalid color ${c}` };
    }
    if (!Array.isArray(p) || p.length < 4 || p.length % 2 !== 0) {
      return { ok: false, reason: "invalid points array" };
    }
    for (let i = 0; i < p.length; i += 2) {
      const x = p[i];
      const y = p[i + 1];
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        return { ok: false, reason: "non-finite coord" };
      }
      if (x < 0 || x > sim.W || y < 0 || y > sim.H) {
        return { ok: false, reason: `coord out of bounds (${x}, ${y})` };
      }
    }
    used[c] += sim.strokeLen(p);
  }
  for (let c = 0; c < 7; c++) {
    if (used[c] > 0 && L._ink[c] <= 0) {
      return { ok: false, reason: `${COLOR_NAMES[c]} used but locked` };
    }
    if (used[c] > L._ink[c] + 1e-9) {
      return { ok: false, reason: `${COLOR_NAMES[c]} ink ${used[c].toFixed(4)} > budget ${L._ink[c]}` };
    }
  }
  if (!drawable(sim, L, sol)) {
    return { ok: false, reason: "non-indigo stroke passes through solid geometry" };
  }
  return { ok: true, used };
}

export function roundSol(sol, digits = 3) {
  const scale = 10 ** digits;
  return sol.map(([c, p]) => [c, p.map((v) => Math.round(v * scale) / scale)]);
}

export function playLevel(sim, L, sol, recordTrace = false) {
  const strokes = sol.map(([c, p]) => sim.mkStroke(c, p));
  const run = sim.createRun(L, strokes);
  const maxSteps = Math.ceil(sim.TIMEOUT / sim.DT) + 5;
  let ticks = 0;
  let trace = recordTrace ? [] : null;
  while (ticks < maxSteps) {
    if (recordTrace) {
      const u = run._u;
      trace.push({ x: u._x, y: u._y, vx: u._vx, vy: u._vy, dir: u._dir, g: u._g, gr: u._gr, surf: u._surf, climb: !!u._climb, fe: u._fe, ph: u._ph });
    }
    const st = sim.step(run);
    ticks++;
    if (st !== 0) break;
  }
  const cleared = run._state === 1;
  return {
    cleared,
    state: run._state,
    ticks,
    seconds: Number((ticks * sim.DT).toFixed(4)),
    deaths: cleared ? 0 : 1,
    final_hash: sim.hashState(run),
    final_x: Number(run._u._x.toFixed(4)),
    final_y: Number(run._u._y.toFixed(4)),
    mask: run._u._mask,
    trace,
  };
}

export function runCampaign(sim, LEVELS, actions) {
  if (!Array.isArray(actions) || actions.length !== LEVELS.length) {
    throw new Error(`Expected ${LEVELS.length} level entries, got ${actions?.length}`);
  }
  const perLevel = [];
  let levelsCleared = 0;
  let totalTicks = 0;
  let totalDeaths = 0;
  let totalInkUsed = 0;
  let totalInkBudget = 0;
  let stars = 0;

  for (let i = 0; i < LEVELS.length; i++) {
    const L = sim.parseLevel(LEVELS[i]);
    const sol = actions[i];
    const legal = validateLegal(sim, L, sol);
    if (!legal.ok) {
      throw new Error(`L${String(i + 1).padStart(2, "0")} ${L._name} illegal: ${legal.reason}`);
    }
    const res = playLevel(sim, L, sol, false);
    const inkUsed = legal.used.reduce((a, b) => a + b, 0);
    const inkBudget = L._ink.reduce((a, b) => a + b, 0);
    const star = res.cleared && inkUsed <= inkBudget * 0.6;
    if (res.cleared) levelsCleared++;
    totalTicks += res.ticks;
    totalDeaths += res.deaths;
    totalInkUsed += inkUsed;
    totalInkBudget += inkBudget;
    if (star) stars++;
    perLevel.push({
      level_idx: i,
      level_num: i + 1,
      name: L._name,
      cleared: res.cleared,
      ticks: res.ticks,
      seconds: res.seconds,
      deaths: res.deaths,
      ink_used: Number(inkUsed.toFixed(3)),
      ink_budget: inkBudget,
      star,
      mask: res.mask,
      final_hash: res.final_hash,
    });
  }

  const finalScore = 100000 * levelsCleared - 5000 * totalDeaths - totalTicks;
  const canonicalPayload = JSON.stringify({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    tick_rate_hz: TICK_HZ,
    levels_cleared: levelsCleared,
    total_ticks: totalTicks,
    total_deaths: totalDeaths,
    final_score: finalScore,
    per_level: perLevel.map((l) => [l.level_idx, l.cleared, l.ticks, l.deaths, l.final_hash]),
    actions,
  });
  const determinismHash = "sha256:" + crypto.createHash("sha256").update(canonicalPayload).digest("hex");

  return {
    levels_cleared: levelsCleared,
    total_levels: LEVELS.length,
    total_ticks: totalTicks,
    total_seconds: Number((totalTicks * sim.DT).toFixed(4)),
    total_deaths: totalDeaths,
    total_ink_used: Number(totalInkUsed.toFixed(3)),
    total_ink_budget: totalInkBudget,
    stars,
    final_score: finalScore,
    determinism_hash: determinismHash,
    per_level: perLevel,
  };
}

// CLI verification mode
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const verifyIdx = process.argv.indexOf("--verify");
  if (verifyIdx !== -1 && process.argv[verifyIdx + 1]) {
    const fp = process.argv[verifyIdx + 1];
    const data = JSON.parse(fs.readFileSync(fp, "utf8"));
    const { sim, LEVELS } = await loadPrism();
    const r1 = runCampaign(sim, LEVELS, data.actions);
    const r2 = runCampaign(sim, LEVELS, data.actions);
    if (r1.determinism_hash !== r2.determinism_hash) {
      console.error(`DETERMINISM MISMATCH between runs: ${r1.determinism_hash} vs ${r2.determinism_hash}`);
      process.exit(1);
    }
    if (r1.determinism_hash !== data.determinism_hash) {
      console.error(`HASH MISMATCH vs file: computed=${r1.determinism_hash} file=${data.determinism_hash}`);
      process.exit(1);
    }
    if (r1.final_score !== data.final_score || r1.total_ticks !== data.frames_or_moves) {
      console.error(`METRIC MISMATCH: score=${r1.final_score}/${data.final_score} ticks=${r1.total_ticks}/${data.frames_or_moves}`);
      process.exit(1);
    }
    console.log(
      `VERIFIED OK ${path.basename(fp)}: ${r1.levels_cleared}/${r1.total_levels} cleared, ` +
      `${r1.total_ticks} ticks (${r1.total_seconds.toFixed(2)}s), ${r1.total_deaths} deaths, ` +
      `${r1.stars} stars, hash=${r1.determinism_hash}`
    );
  } else {
    console.log("Usage: node adapter.mjs --verify <submission.json>");
  }
}
