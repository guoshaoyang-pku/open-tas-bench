import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { Simulation, FIXED_DT } from "./lib/sim.ts";
import { createCourse, COURSE } from "./lib/course.ts";
import { mulberry32 } from "./lib/rng.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPSTREAM_REPO = "thorvg/thorvg.demo.marblerace";
const UPSTREAM_COMMIT = "6597230afdd9bd9dcbf5cc9bdfbe4a62480c82ed";
const LICENSE = "MIT";
const GAME_ID = "ext_js_marble_race";
const TICK_RATE_HZ = 240;
const METRIC_LABEL = "finish_time_s (lower_is_better)";
const FIXED_NOW_MS = 1766678400000; // 2025-12-25T16:00:00Z

const NAMES_POOL = [
  "Alpha", "Bravo", "Charlie", "Delta", "Echo",
  "Foxtrot", "Golf", "Hotel", "India", "Juliet",
];

const CURATED_COURSES = [
  { id: "seed42_m6_4m", seed: 42, modules: 6, marbles: 4, maxSeconds: 90, label: "smoke_6m" },
  { id: "seed101_m9_short_6m", seed: 101, modules: 9, marbles: 6, maxSeconds: 120, label: "short_9m" },
  { id: "seed777_m9_short_8m", seed: 777, modules: 9, marbles: 8, maxSeconds: 120, label: "short_9m_dense" },
  { id: "seed2026_m16_std_6m", seed: 2026, modules: 16, marbles: 6, maxSeconds: 180, label: "standard_16m" },
  { id: "seed31415_m16_std_10m", seed: 31415, modules: 16, marbles: 10, maxSeconds: 180, label: "standard_16m_dense" },
  { id: "seed9999_m26_epic_8m", seed: 9999, modules: 26, marbles: 8, maxSeconds: 240, label: "epic_26m" },
];

function sha256Hex(str) {
  return crypto.createHash("sha256").update(str).digest("hex");
}

function sha256Tag(obj) {
  const s = typeof obj === "string" ? obj : JSON.stringify(obj);
  return `sha256:${sha256Hex(s)}`;
}

function round6(x) {
  return Math.round(x * 1e6) / 1e6;
}

function buildCourseDeterministic(seed, modules) {
  const origRandom = Math.random;
  const origNow = Date.now;
  const rng = mulberry32((seed ^ 0x9e3779b9) >>> 0);
  Math.random = rng;
  Date.now = () => FIXED_NOW_MS;
  try {
    return createCourse(seed, modules);
  } finally {
    Math.random = origRandom;
    Date.now = origNow;
  }
}

function runSimulation(cfg, plan = null) {
  const course = buildCourseDeterministic(cfg.seed, cfg.modules);
  const names = NAMES_POOL.slice(0, cfg.marbles);
  const sim = new Simulation(course, names, cfg.seed);
  const maxTicks = Math.round(cfg.maxSeconds * TICK_RATE_HZ);
  const slotWidth = (COURSE.right - COURSE.left) / Math.max(cfg.marbles, 1);

  const originalSlots = sim.marbles.map((m) =>
    Math.round((m.x - COURSE.left) / slotWidth - 0.5),
  );

  const targetMarble = sim.marbles[0];
  let chosenSlot = originalSlots[0];
  let releaseTick = 0;
  const actions = [];

  if (plan !== null) {
    releaseTick = plan.releaseTick;
    chosenSlot = plan.releaseSlot;
    if (chosenSlot !== originalSlots[0]) {
      // Legal slot swap with whichever marble originally occupies chosenSlot
      const occupant = sim.marbles.find((m, idx) => idx !== 0 && originalSlots[idx] === chosenSlot);
      const oldX = targetMarble.x;
      const newX = COURSE.left + (chosenSlot + 0.5) * slotWidth;
      targetMarble.x = newX;
      if (occupant) occupant.x = oldX;
      actions.push({
        tick: 0,
        type: "select_release_slot",
        marble: targetMarble.name,
        from_slot: originalSlots[0],
        to_slot: chosenSlot,
        x: round6(newX),
      });
    }
    if (releaseTick > 0) {
      actions.push({
        tick: releaseTick,
        type: "release_marble",
        marble: targetMarble.name,
        slot: chosenSlot,
        delay_s: round6(releaseTick * FIXED_DT),
      });
    }
  }

  const holdX = targetMarble.x;
  const holdY = COURSE.releaseY;
  const holdVx = targetMarble.vx;
  const holdVy = targetMarble.vy;
  const holdSpin = targetMarble.spin;

  if (releaseTick > 0) {
    targetMarble.vx = 0;
    targetMarble.vy = 0;
  }

  let ticks = 0;
  for (let t = 0; t < maxTicks; t++) {
    if (t < releaseTick) {
      targetMarble.x = holdX;
      targetMarble.y = holdY;
      targetMarble.vx = 0;
      targetMarble.vy = 0;
      targetMarble.stall = 0;
      targetMarble.assist = 0;
      targetMarble.best = holdY;
    } else if (t === releaseTick && releaseTick > 0) {
      targetMarble.x = holdX;
      targetMarble.y = holdY;
      targetMarble.vx = holdVx;
      targetMarble.vy = holdVy;
      targetMarble.spin = holdSpin;
      targetMarble.stall = 0;
      targetMarble.assist = 0;
    }

    sim.step();
    ticks = t + 1;

    if (t < releaseTick) {
      // Keep held at gate until release tick completes
      targetMarble.x = holdX;
      targetMarble.y = holdY;
      targetMarble.vx = 0;
      targetMarble.vy = 0;
      targetMarble.stall = 0;
      targetMarble.assist = 0;
      targetMarble.best = holdY;
    }

    if (targetMarble.finished) {
      // Let simulation settle standings on finish tick
      sim.updateStandings();
      break;
    }
  }
  sim.updateStandings();

  const solved = Boolean(targetMarble.finished);
  const finishTime = solved ? round6(targetMarble.finishTime) : cfg.maxSeconds;
  const rank = targetMarble.rank + 1; // 1-indexed standing
  const winner = sim.winner ? { name: sim.winner.name, index: sim.winner.index, time_s: round6(sim.winTime) } : null;

  const finalState = {
    course_seed: cfg.seed,
    modules: cfg.modules,
    course_height: round6(course.height),
    finish_y: round6(course.finishY),
    marble_count: cfg.marbles,
    ticks,
    solved,
    target_name: targetMarble.name,
    target_slot_original: originalSlots[0],
    target_slot_used: chosenSlot,
    release_tick: releaseTick,
    target_finish_time_s: solved ? round6(targetMarble.finishTime) : null,
    target_drop_to_finish_s: solved ? round6(targetMarble.finishTime - releaseTick * FIXED_DT) : null,
    target_rank: rank,
    target_best_y: round6(targetMarble.best),
    target_x: round6(targetMarble.x),
    target_y: round6(targetMarble.y),
    target_vx: round6(targetMarble.vx),
    target_vy: round6(targetMarble.vy),
    finished_count: sim.finishedCount,
    winner,
    marbles: sim.marbles.map((m) => ({
      index: m.index,
      name: m.name,
      x: round6(m.x),
      y: round6(m.y),
      best: round6(m.best),
      rank: m.rank + 1,
      finished: m.finished,
      finishTime: m.finished ? round6(m.finishTime) : null,
    })),
  };

  const actionsHash = sha256Tag(actions);
  const stateHash = sha256Tag(finalState);
  const detHash = sha256Tag({
    game_id: GAME_ID,
    commit_sha: UPSTREAM_COMMIT,
    seed: cfg.seed,
    modules: cfg.modules,
    marbles: cfg.marbles,
    actions_sha256: actionsHash,
    state_sha256: stateHash,
  });

  return {
    cfg,
    actions,
    finalState,
    solved,
    finalScore: finishTime,
    ticks,
    rank,
    originalSlot: originalSlots[0],
    chosenSlot,
    releaseTick,
    actionsHash,
    stateHash,
    detHash,
  };
}

function compareRes(a, b) {
  if (a.solved !== b.solved) return a.solved ? -1 : 1;
  if (a.solved && b.solved) {
    if (a.finalScore !== b.finalScore) return a.finalScore - b.finalScore;
    if (a.rank !== b.rank) return a.rank - b.rank;
    return a.releaseTick - b.releaseTick;
  }
  return b.finalState.target_best_y - a.finalState.target_best_y;
}

function searchTasPlan(cfg, baselineRes) {
  let evals = 0;
  const coarseTicks = [];
  for (let t = 0; t <= 240; t += 12) coarseTicks.push(t);

  const candidates = [];
  for (let slot = 0; slot < cfg.marbles; slot++) {
    for (const rt of coarseTicks) {
      const res = runSimulation(cfg, { releaseSlot: slot, releaseTick: rt });
      evals++;
      candidates.push({ slot, rt, res });
    }
  }

  candidates.sort((a, b) => compareRes(a.res, b.res));
  const topSeeds = candidates.slice(0, 3);
  let best = candidates[0];

  // Ensure baseline (original slot, tick 0) is considered
  if (compareRes(baselineRes, best.res) < 0) {
    best = { slot: baselineRes.originalSlot, rt: 0, res: baselineRes };
  }

  const seen = new Set();
  for (const s of topSeeds) {
    const startT = Math.max(0, s.rt - 12);
    const endT = Math.min(240, s.rt + 12);
    for (let rt = startT; rt <= endT; rt++) {
      const key = `${s.slot}:${rt}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const res = runSimulation(cfg, { releaseSlot: s.slot, releaseTick: rt });
      evals++;
      if (compareRes(res, best.res) < 0) {
        best = { slot: s.slot, rt, res };
      }
    }
  }

  return { bestPlan: { releaseSlot: best.slot, releaseTick: best.rt }, bestRes: best.res, evals };
}

function makeReplayRecord(cfg, policyName, agentId, res, doubleRunOk, extraMeta) {
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: UPSTREAM_COMMIT,
    level_id: `${cfg.id}_${policyName}`,
    rng_seed: cfg.seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: res.actions,
    final_score: res.finalScore,
    frames_or_moves: res.ticks,
    metric_label: METRIC_LABEL,
    higher_is_better: false,
    solved: res.solved,
    determinism_hash: res.detHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: doubleRunOk,
    notes: `${UPSTREAM_REPO} headless TS seed=${cfg.seed} modules=${cfg.modules} marbles=${cfg.marbles} policy=${policyName} 240Hz (finish_time_s=${res.finalScore}, rank=${res.rank}/${cfg.marbles}, solved=${res.solved}, slot=${res.chosenSlot}, release_tick=${res.releaseTick}). Double-run verified on pro5kvrdma2.`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      license: LICENSE,
      policy: policyName,
      course_id: cfg.id,
      course_label: cfg.label,
      seed: cfg.seed,
      modules: cfg.modules,
      marble_count: cfg.marbles,
      max_seconds: cfg.maxSeconds,
      solved: res.solved,
      rank: res.rank,
      target_marble: "Alpha",
      original_slot: res.originalSlot,
      chosen_slot: res.chosenSlot,
      release_tick: res.releaseTick,
      action_events: res.actions.length,
      actions_sha256: res.actionsHash,
      state_sha256: res.stateHash,
      ...extraMeta,
      final_state: res.finalState,
    },
  };
}

function main() {
  const outDir = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, "out");
  const runsDir = path.join(outDir, "runs");
  fs.mkdirSync(runsDir, { recursive: true });

  const summaryRows = [];
  const t0All = Date.now();

  for (const cfg of CURATED_COURSES) {
    const t0 = Date.now();
    // Baseline double-run
    const base1 = runSimulation(cfg, null);
    const base2 = runSimulation(cfg, null);
    const baseOk =
      base1.detHash === base2.detHash &&
      base1.actionsHash === base2.actionsHash &&
      base1.stateHash === base2.stateHash;
    if (!baseOk) {
      throw new Error(`Determinism FAILED on baseline ${cfg.id}: ${base1.detHash} vs ${base2.detHash}`);
    }

    // TAS search + double-run verification
    const { bestPlan, bestRes: tas1, evals } = searchTasPlan(cfg, base1);
    const tas2 = runSimulation(cfg, bestPlan);
    const tasOk =
      tas1.detHash === tas2.detHash &&
      tas1.actionsHash === tas2.actionsHash &&
      tas1.stateHash === tas2.stateHash;
    if (!tasOk) {
      throw new Error(`Determinism FAILED on tas ${cfg.id}: ${tas1.detHash} vs ${tas2.detHash}`);
    }

    const baseFile = `${GAME_ID}_${cfg.id}_baseline.json`;
    const tasFile = `${GAME_ID}_${cfg.id}_tas.json`;
    const elapsedMs = Date.now() - t0;

    const baseRec = makeReplayRecord(cfg, "baseline", "upstream_default_drop", base1, baseOk, {
      search_evals: 0,
      elapsed_ms: elapsedMs,
    });
    const tasRec = makeReplayRecord(cfg, "tas", "tas_release_search", tas1, tasOk, {
      search_evals: evals,
      baseline_finish_time_s: base1.finalScore,
      baseline_rank: base1.rank,
      speedup_s: round6(base1.finalScore - tas1.finalScore),
      elapsed_ms: elapsedMs,
    });

    fs.writeFileSync(path.join(runsDir, baseFile), JSON.stringify(baseRec, null, 2) + "\n");
    fs.writeFileSync(path.join(runsDir, tasFile), JSON.stringify(tasRec, null, 2) + "\n");

    const row = {
      course_id: cfg.id,
      seed: cfg.seed,
      modules: cfg.modules,
      marbles: cfg.marbles,
      max_seconds: cfg.maxSeconds,
      baseline_file: baseFile,
      baseline_finish_s: base1.finalScore,
      baseline_rank: base1.rank,
      baseline_solved: base1.solved,
      baseline_hash: base1.detHash,
      baseline_actions_sha256: base1.actionsHash,
      baseline_state_sha256: base1.stateHash,
      baseline_double_run: baseOk,
      tas_file: tasFile,
      tas_finish_s: tas1.finalScore,
      tas_rank: tas1.rank,
      tas_solved: tas1.solved,
      tas_slot: tas1.chosenSlot,
      tas_release_tick: tas1.releaseTick,
      tas_search_evals: evals,
      tas_hash: tas1.detHash,
      tas_actions_sha256: tas1.actionsHash,
      tas_state_sha256: tas1.stateHash,
      tas_double_run: tasOk,
      speedup_s: round6(base1.finalScore - tas1.finalScore),
      speedup_pct: base1.finalScore > 0 ? round6(((base1.finalScore - tas1.finalScore) / base1.finalScore) * 100) : 0,
      elapsed_ms: elapsedMs,
    };
    summaryRows.push(row);
    console.log(
      `[${cfg.id}] base=${base1.finalScore.toFixed(4)}s (r${base1.rank}, solved=${base1.solved}) -> tas=${tas1.finalScore.toFixed(4)}s (r${tas1.rank}, slot=${tas1.chosenSlot}, tick=${tas1.releaseTick}, evals=${evals}) delta=-${row.speedup_s.toFixed(4)}s (${row.speedup_pct.toFixed(2)}%) doubleRun=OK ${elapsedMs}ms`,
    );
  }

  const summary = {
    game_id: GAME_ID,
    upstream_repo: UPSTREAM_REPO,
    commit_sha: UPSTREAM_COMMIT,
    license: LICENSE,
    tick_rate_hz: TICK_RATE_HZ,
    metric_label: METRIC_LABEL,
    higher_is_better: false,
    generated_at: new Date().toISOString(),
    total_elapsed_ms: Date.now() - t0All,
    total_courses: summaryRows.length,
    total_replays: summaryRows.length * 2,
    all_double_run_ok: summaryRows.every((r) => r.baseline_double_run && r.tas_double_run),
    courses: summaryRows,
  };
  fs.writeFileSync(path.join(outDir, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
  console.log(`DONE: ${summary.total_replays} replays in ${summary.total_elapsed_ms}ms`);
}

main();
