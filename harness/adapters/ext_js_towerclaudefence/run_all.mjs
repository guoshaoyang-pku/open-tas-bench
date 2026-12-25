import fs from "node:fs";
import path from "node:path";
import { buildReplayJson, verifyDoubleRun } from "./adapter.mjs";
import { LEVELS } from "./levels.mjs";
import { runBaseline, runTasSearch } from "./solver.mjs";

const OUT_DIR = process.argv[2] || "/tmp/open-tas-ext-batch36/towerclaudefence-adapter/out";
fs.mkdirSync(OUT_DIR, { recursive: true });

const summary = [];

for (const level of LEVELS) {
  console.log(`\n=== ${level.level_id} ===`);

  const t0 = Date.now();
  const baseRun = runBaseline(level);
  const baseVer = verifyDoubleRun(level, baseRun.actions);
  const baseMs = Date.now() - t0;
  const baseFile = `ext_js_towerclaudefence_${level.level_id}_baseline_greedy.json`;
  const baseJson = buildReplayJson({
    level,
    agent_id: "baseline_greedy",
    actions: baseRun.actions,
    verified: baseVer,
    notes: "Baseline greedy fixed-order build cycle on highest path coverage; no powers, no early wave calls.",
    extra: {
      solver: "baseline_greedy",
      search_evals: 1,
      search_ms: baseMs,
    },
  });
  fs.writeFileSync(path.join(OUT_DIR, baseFile), JSON.stringify(baseJson, null, 2));
  console.log(
    `baseline: cleared=${baseVer.cleared} wave=${baseVer.canonicalState.waveIndex + 1}/${baseVer.canonicalState.waveCount} lives=${baseVer.canonicalState.lives}/${baseVer.canonicalState.startLives} leaks=${baseVer.canonicalState.leaks} ticks=${baseVer.ticks} score=${baseVer.score} hash=${baseVer.determinism_hash.slice(0, 20)}...`
  );

  const t1 = Date.now();
  const { best, evals } = runTasSearch(level);
  const tasVer = verifyDoubleRun(level, best.actions);
  const tasMs = Date.now() - t1;
  const tasFile = `ext_js_towerclaudefence_${level.level_id}_tas_threat_earlycall.json`;
  const tasJson = buildReplayJson({
    level,
    agent_id: "tas_threat_earlycall",
    actions: best.actions,
    verified: tasVer,
    notes: `TAS-optimized threat-model tower placement/upgrade/targeting/power/early-call search (${best.cfg.label}, ${evals} evals).`,
    extra: {
      solver: "tas_threat_earlycall",
      best_config: best.cfg,
      search_evals: evals,
      search_ms: tasMs,
    },
  });
  fs.writeFileSync(path.join(OUT_DIR, tasFile), JSON.stringify(tasJson, null, 2));
  console.log(
    `tas:      cleared=${tasVer.cleared} wave=${tasVer.canonicalState.waveIndex + 1}/${tasVer.canonicalState.waveCount} lives=${tasVer.canonicalState.lives}/${tasVer.canonicalState.startLives} leaks=${tasVer.canonicalState.leaks} ticks=${tasVer.ticks} cash=${tasVer.canonicalState.cash} earlyBonus=${tasVer.canonicalState.earlyBonusTotal} score=${tasVer.score} cfg=${best.cfg.label} evals=${evals} ms=${tasMs} hash=${tasVer.determinism_hash.slice(0, 20)}...`
  );

  summary.push({
    level_id: level.level_id,
    map_id: level.mapId,
    difficulty_id: level.difficultyId,
    baseline_file: baseFile,
    tas_file: tasFile,
    baseline: {
      cleared: baseVer.cleared,
      wave_reached: baseVer.canonicalState.waveIndex + 1,
      wave_count: baseVer.canonicalState.waveCount,
      lives: baseVer.canonicalState.lives,
      start_lives: baseVer.canonicalState.startLives,
      leaks: baseVer.canonicalState.leaks,
      cash: baseVer.canonicalState.cash,
      ticks: baseVer.ticks,
      sim_seconds: baseVer.canonicalState.time,
      early_bonus: baseVer.canonicalState.earlyBonusTotal,
      score: baseVer.score,
      actions: baseRun.actions.length,
      verified_double_run: baseVer.verified_double_run,
      determinism_hash: baseVer.determinism_hash,
      actions_sha256: baseVer.actions_sha256,
    },
    tas: {
      cleared: tasVer.cleared,
      wave_reached: tasVer.canonicalState.waveIndex + 1,
      wave_count: tasVer.canonicalState.waveCount,
      lives: tasVer.canonicalState.lives,
      start_lives: tasVer.canonicalState.startLives,
      leaks: tasVer.canonicalState.leaks,
      cash: tasVer.canonicalState.cash,
      ticks: tasVer.ticks,
      sim_seconds: tasVer.canonicalState.time,
      early_bonus: tasVer.canonicalState.earlyBonusTotal,
      score: tasVer.score,
      actions: best.actions.length,
      best_label: best.cfg.label,
      search_evals: evals,
      search_sec: Number((tasMs / 1000).toFixed(3)),
      verified_double_run: tasVer.verified_double_run,
      determinism_hash: tasVer.determinism_hash,
      actions_sha256: tasVer.actions_sha256,
    },
  });
}

fs.writeFileSync(
  path.join("/tmp/open-tas-ext-batch36/towerclaudefence-adapter", "summary.json"),
  JSON.stringify(summary, null, 2)
);
console.log("\nALL DONE.");
