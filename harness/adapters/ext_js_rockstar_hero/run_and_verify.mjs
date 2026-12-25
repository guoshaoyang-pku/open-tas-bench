import fs from "node:fs";
import path from "node:path";
import {
  COMMIT_SHA,
  DEFAULT_TICK_RATE_HZ,
  GAME_ID,
  getChart,
  replayChartSync,
} from "./adapter.mjs";
import {
  solveBaselineNoSurge,
  solveGreedySurge,
  solveTasOptimalSurge,
} from "./solver.mjs";

const OUT_DIR = process.env.OUT_DIR || "/tmp/open-tas-build-rockstar-hero/runs";
fs.mkdirSync(OUT_DIR, { recursive: true });

const TARGET_CHARTS = [
  { songId: "neon-backroads", difficulty: "hard" },
  { songId: "voltage-parade", difficulty: "hard" },
  { songId: "dragon-freeway", difficulty: "hard" },
];

const TICK_RATE_HZ = DEFAULT_TICK_RATE_HZ;
const VERIFIED_AT = new Date().toISOString();

function doubleVerify(chart, mods, actions, label) {
  const r1 = replayChartSync(chart, mods, actions, TICK_RATE_HZ);
  const r2 = replayChartSync(chart, mods, actions, TICK_RATE_HZ);
  const match =
    r1.determinismHash === r2.determinismHash &&
    r1.actionsSha256 === r2.actionsSha256 &&
    r1.finalScore === r2.finalScore &&
    r1.maxCombo === r2.maxCombo;
  if (!match) {
    throw new Error(`DOUBLE-RUN MISMATCH for ${label}: ${JSON.stringify({ r1, r2 })}`);
  }
  return { result: r1, verifiedDoubleRun: true };
}

function makeReplayJson(chart, levelId, agentId, actions, result, notes, extra) {
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: 0,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: result.finalScore,
    frames_or_moves: result.totalTicks,
    metric_label: "score",
    higher_is_better: true,
    determinism_hash: result.determinismHash,
    agent_id: agentId,
    verified_at: VERIFIED_AT,
    verified_double_run: true,
    notes,
    extra: {
      song_id: chart.songId,
      difficulty: chart.difficulty,
      actions_sha256: result.actionsSha256,
      actions_count: result.actionsCount,
      total_notes: result.totalNotes,
      perfect: result.counts.perfect,
      great: result.counts.great,
      good: result.counts.good,
      miss: result.counts.miss,
      strays: result.strays,
      holds_completed: result.holdsCompleted,
      holds_dropped: result.holdsDropped,
      max_combo: result.maxCombo,
      accuracy_pct: result.accuracyPct,
      perfect_pct: result.perfectPct,
      stars: result.stars,
      cleared: result.cleared,
      failed: result.failed,
      full_combo: result.fullCombo,
      all_perfect: result.allPerfect,
      star_points: result.starPoints,
      max_star_points: result.maxStarPoints,
      surge_activations: result.surgeActivations,
      surge_ticks_active: result.surgeTicksActive,
      phrase_completions: result.phraseCompletions,
      wasted_surge_events: result.wastedSurgeEvents,
      max_abs_offset_ms: result.maxAbsOffsetMs,
      mean_abs_offset_ms: result.meanAbsOffsetMs,
      crowd_final: result.crowdFinal,
      ...extra,
    },
  };
}

const summary = {
  game_id: GAME_ID,
  repo: "stevederico/rockstar-hero",
  commit_sha: COMMIT_SHA,
  license: "MIT",
  tick_rate_hz: TICK_RATE_HZ,
  verified_at: VERIFIED_AT,
  charts: [],
};

for (const { songId, difficulty } of TARGET_CHARTS) {
  const { song, chart, mods } = await getChart(songId, difficulty);
  const levelId = `${songId}_${difficulty}`;
  const slug = songId.replace(/-/g, "_");

  const t0 = Date.now();
  const baseSol = solveBaselineNoSurge(chart, mods, TICK_RATE_HZ);
  const greedySol = solveGreedySurge(chart, mods, TICK_RATE_HZ);
  const tasSol = solveTasOptimalSurge(chart, mods, TICK_RATE_HZ);
  const elapsedMs = Date.now() - t0;

  const baseVer = doubleVerify(chart, mods, baseSol.actions, `${levelId}_baseline`);
  const greedyVer = doubleVerify(chart, mods, greedySol.actions, `${levelId}_greedy_surge`);
  const tasVer = doubleVerify(chart, mods, tasSol.actions, `${levelId}_tas`);

  const baseFile = `${GAME_ID}_${slug}_${difficulty}_baseline.json`;
  const greedyFile = `${GAME_ID}_${slug}_${difficulty}_greedy.json`;
  const tasFile = `${GAME_ID}_${slug}_${difficulty}_tas.json`;

  const baseJson = makeReplayJson(
    chart,
    levelId,
    "baseline_no_surge_120hz",
    baseSol.actions,
    baseVer.result,
    `Deterministic 120Hz frame-exact baseline (no Surge activations) on ${song.title} (${difficulty}).`,
    { strategy: baseSol.strategy }
  );
  const greedyJson = makeReplayJson(
    chart,
    levelId,
    "greedy_surge_bot_120hz",
    greedySol.actions,
    greedyVer.result,
    `Deterministic 120Hz greedy Surge baseline (matches upstream bot.ts immediate activation) on ${song.title} (${difficulty}).`,
    { strategy: greedySol.strategy, surge_ticks: greedySol.surgeTicks }
  );
  const tasJson = makeReplayJson(
    chart,
    levelId,
    "tas_dp_surge_opt_120hz",
    tasSol.actions,
    tasVer.result,
    `Deterministic 120Hz TAS DP + single-tick refined optimal Surge schedule on ${song.title} (${difficulty}).`,
    {
      strategy: tasSol.strategy,
      surge_ticks: tasSol.surgeTicks,
      dp_extra_score_estimate: tasSol.dpExtraScoreEstimate,
      delta_vs_baseline: Number((tasVer.result.finalScore - baseVer.result.finalScore).toFixed(4)),
      delta_vs_greedy: Number((tasVer.result.finalScore - greedyVer.result.finalScore).toFixed(4)),
    }
  );

  fs.writeFileSync(path.join(OUT_DIR, baseFile), JSON.stringify(baseJson, null, 2));
  fs.writeFileSync(path.join(OUT_DIR, greedyFile), JSON.stringify(greedyJson, null, 2));
  fs.writeFileSync(path.join(OUT_DIR, tasFile), JSON.stringify(tasJson, null, 2));

  summary.charts.push({
    song_id: songId,
    title: song.title,
    bpm: song.bpm,
    difficulty,
    level_id: levelId,
    duration_s: Number(chart.duration.toFixed(3)),
    total_notes: chart.notes.length,
    phrases: chart.phraseSizes.length,
    solve_ms: elapsedMs,
    baseline: {
      file: baseFile,
      score: baseVer.result.finalScore,
      accuracy_pct: baseVer.result.accuracyPct,
      perfect_pct: baseVer.result.perfectPct,
      max_combo: baseVer.result.maxCombo,
      counts: baseVer.result.counts,
      strays: baseVer.result.strays,
      cleared: baseVer.result.cleared,
      full_combo: baseVer.result.fullCombo,
      all_perfect: baseVer.result.allPerfect,
      surge_activations: baseVer.result.surgeActivations,
      determinism_hash: baseVer.result.determinismHash,
      actions_sha256: baseVer.result.actionsSha256,
      verified_double_run: baseVer.verifiedDoubleRun,
    },
    greedy: {
      file: greedyFile,
      score: greedyVer.result.finalScore,
      accuracy_pct: greedyVer.result.accuracyPct,
      perfect_pct: greedyVer.result.perfectPct,
      max_combo: greedyVer.result.maxCombo,
      counts: greedyVer.result.counts,
      strays: greedyVer.result.strays,
      cleared: greedyVer.result.cleared,
      full_combo: greedyVer.result.fullCombo,
      all_perfect: greedyVer.result.allPerfect,
      surge_activations: greedyVer.result.surgeActivations,
      surge_ticks: greedySol.surgeTicks,
      determinism_hash: greedyVer.result.determinismHash,
      actions_sha256: greedyVer.result.actionsSha256,
      verified_double_run: greedyVer.verifiedDoubleRun,
    },
    tas: {
      file: tasFile,
      score: tasVer.result.finalScore,
      accuracy_pct: tasVer.result.accuracyPct,
      perfect_pct: tasVer.result.perfectPct,
      max_combo: tasVer.result.maxCombo,
      counts: tasVer.result.counts,
      strays: tasVer.result.strays,
      cleared: tasVer.result.cleared,
      full_combo: tasVer.result.fullCombo,
      all_perfect: tasVer.result.allPerfect,
      stars: tasVer.result.stars,
      surge_activations: tasVer.result.surgeActivations,
      surge_ticks_active: tasVer.result.surgeTicksActive,
      surge_ticks: tasSol.surgeTicks,
      wasted_surge_events: tasVer.result.wastedSurgeEvents,
      max_abs_offset_ms: tasVer.result.maxAbsOffsetMs,
      mean_abs_offset_ms: tasVer.result.meanAbsOffsetMs,
      determinism_hash: tasVer.result.determinismHash,
      actions_sha256: tasVer.result.actionsSha256,
      verified_double_run: tasVer.verifiedDoubleRun,
    },
    delta_tas_vs_baseline: Number((tasVer.result.finalScore - baseVer.result.finalScore).toFixed(4)),
    delta_tas_vs_greedy: Number((tasVer.result.finalScore - greedyVer.result.finalScore).toFixed(4)),
  });

  console.log(
    `[${levelId}] base=${baseVer.result.finalScore} | greedy=${greedyVer.result.finalScore} | tas=${tasVer.result.finalScore} ` +
      `(+${(tasVer.result.finalScore - baseVer.result.finalScore).toFixed(2)} vs base, ` +
      `+${(tasVer.result.finalScore - greedyVer.result.finalScore).toFixed(2)} vs greedy) ` +
      `| P=${tasVer.result.counts.perfect}/${tasVer.result.totalNotes} FC=${tasVer.result.fullCombo} AP=${tasVer.result.allPerfect} ` +
      `| maxOff=${tasVer.result.maxAbsOffsetMs}ms | ${elapsedMs}ms | double=OK`
  );
}

fs.writeFileSync(
  path.join("/tmp/open-tas-build-rockstar-hero", "summary.json"),
  JSON.stringify(summary, null, 2)
);
console.log("Wrote summary.json");
