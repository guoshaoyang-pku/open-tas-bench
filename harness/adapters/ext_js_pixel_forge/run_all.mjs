import fs from "node:fs";
import path from "node:path";
import { COMMIT_SHA, GAME_ID, TICK_RATE_HZ, LEVELS, runLevel } from "./adapter.mjs";
import { solveBaseline, solveTasBeam } from "./solver.mjs";

const OUT_DIR = process.argv[2] || "/tmp/open-tas-ext-batch35/pixel-forge-adapter/runs";
fs.mkdirSync(OUT_DIR, { recursive: true });

function verifyDoubleRun(levelId, actions) {
  const r1 = runLevel(levelId, actions, { stopOnClear: true, stopOnDeath: false });
  const r2 = runLevel(levelId, actions, { stopOnClear: true, stopOnDeath: false });
  if (r1.determinism_hash !== r2.determinism_hash || r1.actions_sha256 !== r2.actions_sha256) {
    throw new Error(`DETERMINISM FAILURE on ${levelId}: ${r1.determinism_hash} vs ${r2.determinism_hash}`);
  }
  return r1;
}

const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
const summary = [];

for (const levelId of Object.keys(LEVELS)) {
  const meta = LEVELS[levelId];
  console.log(`\n=== ${levelId} ===`);

  // 1. Baseline
  const baseActionsRaw = solveBaseline(levelId, 1800);
  const baseRes = verifyDoubleRun(levelId, baseActionsRaw);
  const baseActions = baseActionsRaw.slice(0, baseRes.ticks);
  const baseFile = `${GAME_ID}_${levelId}_baseline_run_jump.json`;
  const basePayload = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: 1,
    tick_rate_hz: TICK_RATE_HZ,
    actions: baseActions,
    final_score: baseRes.ticks,
    frames_or_moves: baseRes.ticks,
    metric_label: "ticks_to_clear",
    higher_is_better: false,
    determinism_hash: baseRes.determinism_hash,
    agent_id: "baseline_run_jump",
    verified_at: nowIso,
    verified_double_run: true,
    notes: `Deterministic periodic run-right + jump baseline on ${levelId} (60 Hz integer 1/4096 px fixed-point, 0 RNG/clock).`,
    extra: {
      upstream_repo: "https://github.com/BadCodesGG/pixel-forge",
      upstream_license: "MIT",
      upstream_source: meta.upstream_source,
      cleared: baseRes.cleared,
      deaths: baseRes.deaths,
      coins: baseRes.coins,
      score: baseRes.score,
      lives: baseRes.lives,
      rng_calls: baseRes.rng_calls,
      actions_sha256: baseRes.actions_sha256,
      elapsed_sec: baseRes.elapsed_sec,
      final_state: baseRes.final_state,
    },
  };
  fs.writeFileSync(path.join(OUT_DIR, baseFile), JSON.stringify(basePayload, null, 2));
  console.log(`  baseline: cleared=${baseRes.cleared} ticks=${baseRes.ticks} deaths=${baseRes.deaths} coins=${baseRes.coins} x_px=${baseRes.final_state.x_px} hash=${baseRes.determinism_hash.slice(0, 19)}...`);

  // 2. TAS Beam + tightening
  const beamOpts = {
    beamWidth: 260,
    macroLen: 6,
    maxSteps: 190,
  };
  const tas = solveTasBeam(levelId, beamOpts);
  const tasRes = verifyDoubleRun(levelId, tas.actions);
  const tasActions = tas.actions.slice(0, tasRes.ticks);
  const tasFile = `${GAME_ID}_${levelId}_tas_beam_lookahead.json`;
  const tickDelta = (baseRes.cleared && tasRes.cleared) ? (tasRes.ticks - baseRes.ticks) : null;
  const tasPayload = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: 1,
    tick_rate_hz: TICK_RATE_HZ,
    actions: tasActions,
    final_score: tasRes.ticks,
    frames_or_moves: tasRes.ticks,
    metric_label: "ticks_to_clear",
    higher_is_better: false,
    determinism_hash: tasRes.determinism_hash,
    agent_id: "tas_beam_lookahead",
    verified_at: nowIso,
    verified_double_run: true,
    notes: `Exact-physics beam/lookahead TAS + tick-deletion polish on ${levelId} (60 Hz integer 1/4096 px fixed-point, 0 deaths, 0 RNG/clock).`,
    extra: {
      upstream_repo: "https://github.com/BadCodesGG/pixel-forge",
      upstream_license: "MIT",
      upstream_source: meta.upstream_source,
      cleared: tasRes.cleared,
      deaths: tasRes.deaths,
      coins: tasRes.coins,
      score: tasRes.score,
      lives: tasRes.lives,
      rng_calls: tasRes.rng_calls,
      actions_sha256: tasRes.actions_sha256,
      elapsed_sec: tasRes.elapsed_sec,
      raw_beam_ticks: tas.raw_beam_ticks,
      tighten_saved_ticks: tas.tighten_saved_ticks,
      baseline_ticks: baseRes.ticks,
      baseline_cleared: baseRes.cleared,
      baseline_deaths: baseRes.deaths,
      tick_delta_vs_baseline: tickDelta,
      search_evals: tas.search_evals,
      search_elapsed_sec: tas.search_elapsed_sec,
      beam_width: beamOpts.beamWidth,
      macro_len: beamOpts.macroLen,
      final_state: tasRes.final_state,
    },
  };
  fs.writeFileSync(path.join(OUT_DIR, tasFile), JSON.stringify(tasPayload, null, 2));
  console.log(`  tas:      cleared=${tasRes.cleared} ticks=${tasRes.ticks} (raw=${tas.raw_beam_ticks}, saved=${tas.tighten_saved_ticks}) deaths=${tasRes.deaths} coins=${tasRes.coins} score=${tasRes.score} evals=${tas.search_evals} time=${tas.search_elapsed_sec}s hash=${tasRes.determinism_hash.slice(0, 19)}...`);

  summary.push({
    level_id: levelId,
    baseline_file: baseFile,
    tas_file: tasFile,
    baseline: { cleared: baseRes.cleared, ticks: baseRes.ticks, deaths: baseRes.deaths, hash: baseRes.determinism_hash },
    tas: { cleared: tasRes.cleared, ticks: tasRes.ticks, raw_beam_ticks: tas.raw_beam_ticks, deaths: tasRes.deaths, coins: tasRes.coins, score: tasRes.score, evals: tas.search_evals, search_sec: tas.search_elapsed_sec, hash: tasRes.determinism_hash },
  });
}

fs.writeFileSync(path.join(OUT_DIR, "summary.json"), JSON.stringify(summary, null, 2));
console.log("\nALL DONE ->", OUT_DIR);
