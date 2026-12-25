import fs from "node:fs";
import path from "node:path";
import {
  COMMIT_SHA,
  DEFAULT_TICK_HZ,
  GAME_ID,
  REPO_SLUG,
  buildBuiltinChart,
  buildNoisyBaselineReplay,
  replayToActions,
  runReplay,
  solvePerfectReplay,
} from "./adapter.mjs";

const outDir = process.env.OPUS5_OUT_DIR || "/tmp/open-tas-ext-batch27/runs_opus5";
const summaryPath =
  process.env.OPUS5_SUMMARY_PATH || "/tmp/open-tas-ext-batch27/adapter_opus5/summary.json";
fs.mkdirSync(outDir, { recursive: true });

const TARGET_CHARTS = [
  { trackIndex: 0, tier: "beginner", keyMode: 4, slug: "first_steps_beginner_4k", baselineSeed: 42 },
  { trackIndex: 2, tier: "normal", keyMode: 4, slug: "neon_pulse_normal_4k", baselineSeed: 42 },
  { trackIndex: 3, tier: "hard", keyMode: 6, slug: "midnight_drive_hard_6k", baselineSeed: 42 },
  { trackIndex: 5, tier: "extra", keyMode: 8, slug: "void_runner_extra_8k", baselineSeed: 42 },
];

const rows = [];

for (const cfg of TARGET_CHARTS) {
  const chart = buildBuiltinChart(cfg.trackIndex, cfg.tier, cfg.keyMode);
  const modes = [
    {
      mode: "baseline_s42",
      rngSeed: cfg.baselineSeed,
      replay: buildNoisyBaselineReplay(chart, cfg.baselineSeed, 28, 0.03),
      notes: `Noisy baseline (mulberry32 seed=${cfg.baselineSeed}, gaussian sigma=28ms, drop=3%) on ${chart.title} (${chart.difficulty}, ${chart.keyMode}K, OD ${chart.od}, ${chart.bpm} BPM).`,
    },
    {
      mode: "tas_ap_fc",
      rngSeed: 0,
      replay: solvePerfectReplay(chart),
      notes: `TRUE-TAS 100% All-Perfect / Full-Combo explicit replay on unmodified GameEngine at ${DEFAULT_TICK_HZ} Hz (${chart.title}, ${chart.difficulty}, ${chart.keyMode}K, OD ${chart.od}, ${chart.bpm} BPM).`,
    },
  ];

  for (const m of modes) {
    const run1 = runReplay(chart, m.replay, { tickHz: DEFAULT_TICK_HZ });
    const run2 = runReplay(chart, m.replay, { tickHz: DEFAULT_TICK_HZ });
    if (run1.sha256 !== run2.sha256) {
      throw new Error(
        `Determinism failure on ${cfg.slug} ${m.mode}: ${run1.sha256} !== ${run2.sha256}`
      );
    }

    const r = run1.result;
    const filename = `${GAME_ID}_${cfg.slug}_${m.mode}.json`;
    const submission = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: cfg.slug,
      rng_seed: m.rngSeed,
      tick_rate_hz: DEFAULT_TICK_HZ,
      final_score: r.score,
      frames_or_moves: run1.ticks,
      metric_label: "Score",
      higher_is_better: true,
      determinism_hash: `sha256:${run1.sha256}`,
      agent_id: m.mode === "tas_ap_fc" ? "opus5_rhythm_tas_ap_fc" : "opus5_rhythm_baseline_noisy_s42",
      verified_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
      actions: replayToActions(m.replay),
      notes: m.notes,
      extra: {
        repo: REPO_SLUG,
        license: "MIT",
        chart_id: chart.id,
        chart_title: chart.title,
        difficulty: chart.difficulty,
        level: chart.level,
        key_mode: chart.keyMode,
        bpm: chart.bpm,
        od: chart.od,
        chart_seed: chart.seed,
        duration_ms: chart.duration,
        total_notes: chart.notes.length,
        total_judgements: r.totalJudgements,
        score: r.score,
        accuracy_pct: Math.round(r.accuracy * 10000) / 100,
        rank: r.rank,
        max_combo: r.maxCombo,
        judgments: r.counts,
        ticks: run1.ticks,
        mean_abs_delta_ms: run1.meanAbsErrMs,
        max_abs_delta_ms: run1.maxAbsErrMs,
        timing: r.timing,
        windows_ms: run1.windows,
        sha256: run1.sha256,
        double_run_verified: true,
      },
    };
    fs.writeFileSync(path.join(outDir, filename), JSON.stringify(submission, null, 2) + "\n");

    rows.push({
      file: filename,
      level_id: cfg.slug,
      mode: m.mode,
      key_mode: chart.keyMode,
      bpm: chart.bpm,
      od: chart.od,
      notes: chart.notes.length,
      judgements: r.totalJudgements,
      score: r.score,
      accuracy_pct: Math.round(r.accuracy * 10000) / 100,
      rank: r.rank,
      max_combo: r.maxCombo,
      counts: r.counts,
      ticks: run1.ticks,
      mean_abs_delta_ms: run1.meanAbsErrMs,
      max_abs_delta_ms: run1.maxAbsErrMs,
      sha256: run1.sha256,
      verified: run1.sha256 === run2.sha256,
    });
  }
}

const summary = {
  game_id: GAME_ID,
  repo: REPO_SLUG,
  commit_sha: COMMIT_SHA,
  license: "MIT",
  tick_rate_hz: DEFAULT_TICK_HZ,
  node_version: process.version,
  runs: rows,
};
fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
