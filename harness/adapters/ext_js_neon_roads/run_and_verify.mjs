import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  UPSTREAM_REPO,
  COMMIT_SHA,
  TICK_RATE_HZ,
  buildReplayJson,
} from "./adapter.mjs";
import { runBaseline, runTasSpeedBeam, runTasThrottlePolish } from "./solver.mjs";

const outDir = process.argv[2] || "/tmp/open-tas-build-neon-roads/runs";
fs.mkdirSync(outDir, { recursive: true });

const LEVELS = ["w1r1", "w4r2", "w10r3"];
const summaryResults = [];
const tStart = Date.now();

function saveRun(levelId, res) {
  const replay = buildReplayJson({
    levelId,
    agentId: res.agentId,
    rngSeed: 0,
    run: res.run,
    notes: res.notes,
    solverMeta: res.solverMeta,
  });
  const filename = `${GAME_ID}_${levelId}_${res.agentId}_seed0.json`;
  const fullPath = path.join(outDir, filename);
  fs.writeFileSync(fullPath, JSON.stringify(replay, null, 2) + "\n", "utf8");
  const e = replay.extra;
  summaryResults.push({
    filename,
    level_id: levelId,
    level_name: e.level_name,
    agent_id: res.agentId,
    cleared: e.cleared,
    deaths: e.deaths,
    ticks: e.ticks,
    time_s: e.time_s,
    par_time_s: e.par_time_s,
    delta_vs_par_s: e.delta_vs_par_s,
    avg_speed_ups: e.avg_speed_ups,
    max_speed_ups: e.max_speed_ups,
    boost_ticks: e.boost_ticks,
    sticky_ticks: e.sticky_ticks,
    oxygen_left: e.oxygen_left,
    fuel_left: e.fuel_left,
    jump_count: e.jump_count,
    determinism_hash: replay.determinism_hash,
    actions_sha256: e.actions_sha256,
    tape_roundtrip_ok: e.tape_roundtrip_ok,
    verified_double_run: replay.verified_double_run,
    elapsed_ms: res.solverMeta.total_elapsed_ms ?? res.solverMeta.elapsed_ms,
  });
  console.log(
    `[OK] ${levelId} (${e.level_name}) / ${res.agentId}: cleared=${e.cleared} deaths=${e.deaths} ticks=${e.ticks} time=${e.time_s.toFixed(4)}s (par=${e.par_time_s}s) avgV=${e.avg_speed_ups} maxV=${e.max_speed_ups} boost=${e.boost_ticks}t sticky=${e.sticky_ticks}t jumps=${e.jump_count} det=${replay.verified_double_run} tape=${e.tape_roundtrip_ok} [${res.solverMeta.total_elapsed_ms ?? res.solverMeta.elapsed_ms}ms]`
  );
  return replay;
}

const TAS_CANDIDATES = {
  w1r1: [
    { beam: 240, stepsPerDecision: 12, rich: false, boostHintWeight: 0, stickyPenalty: 0 },
    { beam: 300, stepsPerDecision: 8, rich: false, boostHintWeight: 0, stickyPenalty: 0 },
  ],
  w4r2: [
    { beam: 450, stepsPerDecision: 12, rich: true, boostHintWeight: 1.4, stickyPenalty: 0.4 },
    { beam: 500, stepsPerDecision: 12, rich: true, boostHintWeight: 2.2, stickyPenalty: 0.6 },
    { beam: 500, stepsPerDecision: 8, rich: true, boostHintWeight: 1.8, stickyPenalty: 0.5 },
  ],
  w10r3: [
    { beam: 400, stepsPerDecision: 12, rich: true, boostHintWeight: 1.2, stickyPenalty: 0.4 },
    { beam: 500, stepsPerDecision: 8, rich: true, boostHintWeight: 1.6, stickyPenalty: 0.5 },
  ],
};

for (const levelId of LEVELS) {
  const baseRes = runBaseline(levelId);
  const baseReplay = saveRun(levelId, baseRes);

  let bestTas = runTasThrottlePolish(levelId, baseRes, {
    agentId: "tas_speed_beam_v1",
  });
  for (const cfg of TAS_CANDIDATES[levelId]) {
    const cand = runTasSpeedBeam(levelId, {
      ...cfg,
      agentId: "tas_speed_beam_v1",
      maxSeconds: 60,
    });
    if (!cand) {
      console.log(`  (skip ${levelId} K=${cfg.stepsPerDecision} beam=${cfg.beam}: unsolved)`);
      continue;
    }
    const pol = runTasThrottlePolish(levelId, cand, {
      agentId: "tas_speed_beam_v1",
    });
    console.log(
      `  (cand ${levelId} K=${cfg.stepsPerDecision} beam=${cfg.beam} bw=${cfg.boostHintWeight}: ticks=${pol.run.state.steps} time=${pol.run.state.time.toFixed(4)}s bst=${pol.run.state.boostTicks}t)`
    );
    if (pol.run.state.steps < bestTas.run.state.steps) {
      bestTas = pol;
    }
  }
  const tasReplay = saveRun(levelId, bestTas);
  const dTicks = tasReplay.frames_or_moves - baseReplay.frames_or_moves;
  const dSec = tasReplay.extra.time_s - baseReplay.extra.time_s;
  console.log(
    `  -> DELTA ${levelId}: ${dTicks} ticks (${dSec >= 0 ? "+" : ""}${dSec.toFixed(4)}s) vs baseline`
  );
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  tick_rate_hz: TICK_RATE_HZ,
  total_elapsed_ms: Date.now() - tStart,
  verified_at: new Date().toISOString(),
  results: summaryResults,
};
fs.writeFileSync(
  path.join(path.dirname(outDir), "adapter/summary.json"),
  JSON.stringify(summary, null, 2) + "\n",
  "utf8"
);
console.log(`ALL DONE in ${summary.total_elapsed_ms}ms`);
