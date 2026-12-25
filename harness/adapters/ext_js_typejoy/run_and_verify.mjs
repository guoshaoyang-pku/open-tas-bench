import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  REPO,
  COMMIT_SHA,
  LICENSE,
  DEFAULT_TICK_RATE_HZ,
  CHART_DEFS,
  loadUpstreamCore,
  buildChart,
  buildBaselinePlan,
  buildTasPlan,
  simulateReplay,
} from "./adapter.mjs";

const OUT_DIR = "/tmp/open-tas-bench/submissions/runs";
const ADAPTER_DIR = "/tmp/open-tas-bench/harness/adapters/ext_js_typejoy";
fs.mkdirSync(OUT_DIR, { recursive: true });

const core = await loadUpstreamCore();
const verifiedAt = new Date().toISOString();
const results = [];
let allDeterministic = true;
let allTasPerfect = true;

for (const def of CHART_DEFS) {
  const { beatMap, windows } = buildChart(core, def);
  const runs = [
    {
      agent_id: "baseline_noisy_fixed",
      label: "baseline",
      actions: buildBaselinePlan(beatMap, windows, {
        tickRateHz: DEFAULT_TICK_RATE_HZ,
        seed: def.seed,
      }),
    },
    {
      agent_id: "tas_all_perfect_120hz",
      label: "tas",
      actions: buildTasPlan(beatMap, { tickRateHz: DEFAULT_TICK_RATE_HZ }),
    },
  ];

  for (const r of runs) {
    const run1 = simulateReplay(core, def, beatMap, r.actions, {
      tickRateHz: DEFAULT_TICK_RATE_HZ,
    });
    const run2 = simulateReplay(core, def, beatMap, r.actions, {
      tickRateHz: DEFAULT_TICK_RATE_HZ,
    });
    const match = run1.determinism_hash === run2.determinism_hash;
    if (!match) allDeterministic = false;
    if (r.label === "tas" && !(run1.all_perfect && run1.full_combo)) {
      allTasPerfect = false;
    }

    const replay = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: def.id,
      rng_seed: def.seed,
      tick_rate_hz: DEFAULT_TICK_RATE_HZ,
      actions: r.actions,
      final_score: run1.score,
      frames_or_moves: run1.ticks,
      metric_label: "accuracy_pct_and_score",
      higher_is_better: true,
      determinism_hash: run1.determinism_hash,
      agent_id: r.agent_id,
      verified_at: verifiedAt,
      verified_double_run: match,
      notes: `${REPO} (${LICENSE}) ${def.difficulty} ${def.bpm}BPM ${def.id}: ${run1.accuracy_pct}% (rank ${run1.ranking}), score=${run1.score}, max_combo=${run1.max_combo}/${run1.total_notes}, judgments=${JSON.stringify(run1.judgments)}, wrong_keys=${run1.wrong_key_count}`,
      extra: {
        repo: REPO,
        license: LICENSE,
        title: def.title,
        content_length: def.content.length,
        bpm: def.bpm,
        difficulty: def.difficulty,
        timing_windows_ms: windows,
        stripped_module_hashes: core.strippedHashes,
        total_notes: run1.total_notes,
        accuracy_pct: run1.accuracy_pct,
        accuracy_ratio: run1.accuracy_ratio,
        ranking: run1.ranking,
        passed: run1.passed,
        combo: run1.combo,
        max_combo: run1.max_combo,
        judgments: run1.judgments,
        wrong_key_count: run1.wrong_key_count,
        stale_count: run1.stale_count,
        combo_breaks: run1.combo_breaks,
        streak_thresholds: run1.streak_thresholds,
        timing: run1.timing,
        final_pos_ms: run1.final_pos_ms,
        all_perfect: run1.all_perfect,
        full_combo: run1.full_combo,
      },
    };

    const fileName = `${GAME_ID}_${def.id}_${r.label}_s${def.seed}.json`;
    const filePath = path.join(OUT_DIR, fileName);
    fs.writeFileSync(filePath, JSON.stringify(replay, null, 2) + "\n");

    results.push({
      file: fileName,
      level_id: def.id,
      difficulty: def.difficulty,
      bpm: def.bpm,
      seed: def.seed,
      agent_id: r.agent_id,
      total_notes: run1.total_notes,
      ticks: run1.ticks,
      score: run1.score,
      accuracy_pct: run1.accuracy_pct,
      ranking: run1.ranking,
      combo: run1.combo,
      max_combo: run1.max_combo,
      judgments: run1.judgments,
      wrong_key_count: run1.wrong_key_count,
      timing: run1.timing,
      all_perfect: run1.all_perfect,
      full_combo: run1.full_combo,
      verified_double_run: match,
      determinism_hash: run1.determinism_hash,
    });
  }
}

const summary = {
  game_id: GAME_ID,
  repo: REPO,
  commit_sha: COMMIT_SHA,
  license: LICENSE,
  node_version: process.version,
  tick_rate_hz: DEFAULT_TICK_RATE_HZ,
  stripped_module_hashes: core.strippedHashes,
  verified_at: verifiedAt,
  all_deterministic: allDeterministic,
  all_tas_perfect: allTasPerfect,
  total_runs: results.length,
  results,
};

fs.writeFileSync(path.join(ADAPTER_DIR, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));

if (!allDeterministic || !allTasPerfect) {
  process.exit(1);
}
