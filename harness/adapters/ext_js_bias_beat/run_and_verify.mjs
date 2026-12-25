import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  REPO,
  COMMIT_SHA,
  LICENSE,
  DEFAULT_TICK_RATE_HZ,
  CHART_DEFS,
  loadChart,
  buildBaselinePlan,
  buildTasPlan,
  simulateReplay,
} from "./adapter.mjs";

const OUT_DIR = "/tmp/open-tas-bench/submissions/runs";
const ADAPTER_DIR = "/tmp/open-tas-bench/harness/adapters/ext_js_bias_beat";
fs.mkdirSync(OUT_DIR, { recursive: true });

const verifiedAt = new Date().toISOString();
const results = [];
let allDeterministic = true;

for (const def of CHART_DEFS) {
  const { map, difficulty } = loadChart(def.id);
  const runs = [
    {
      agent_id: "baseline_noisy_fixed",
      label: "baseline",
      actions: buildBaselinePlan(map, {
        tickRateHz: DEFAULT_TICK_RATE_HZ,
        seed: def.seed || 1337,
        maxJitterMs: 115,
      }),
    },
    {
      agent_id: "tas_marvelous_120hz",
      label: "tas",
      actions: buildTasPlan(map, { tickRateHz: DEFAULT_TICK_RATE_HZ }),
    },
  ];

  for (const r of runs) {
    const run1 = simulateReplay(map, r.actions, {
      tickRateHz: DEFAULT_TICK_RATE_HZ,
      noFail: true,
    });
    const run2 = simulateReplay(map, r.actions, {
      tickRateHz: DEFAULT_TICK_RATE_HZ,
      noFail: true,
    });
    const match = run1.determinism_hash === run2.determinism_hash;
    if (!match) allDeterministic = false;

    const replay = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: map.id,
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
      notes: `${REPO} (${LICENSE}) ${map.keys}K ${map.bpm}BPM ${map.id}: ${run1.accuracy}% (${run1.grade}), score=${run1.score}, max_combo=${run1.max_combo}, counts=${JSON.stringify(run1.counts)}`,
      extra: {
        repo: REPO,
        license: LICENSE,
        title: map.title,
        keys: map.keys,
        bpm: map.bpm,
        difficulty: difficulty,
        total_notes: run1.total_notes,
        total_holds: run1.total_holds,
        accuracy: run1.accuracy,
        grade: run1.grade,
        combo: run1.combo,
        max_combo: run1.max_combo,
        counts: run1.counts,
        hold_stats: run1.hold_stats,
        timing: run1.timing,
        final_health: run1.final_health,
        final_pos_ms: run1.final_pos_ms,
        all_perfect: run1.counts.Marvelous === run1.total_notes && run1.hold_stats.broken === 0 && run1.hold_stats.missed === 0,
        full_combo: run1.counts.Miss === 0 && run1.counts.Bad === 0 && run1.hold_stats.broken === 0 && run1.hold_stats.missed === 0,
      },
    };

    const fileName = `${GAME_ID}_${map.id.replace(/[^a-z0-9_]/gi, "_")}_${r.label}_s${def.seed}.json`;
    const filePath = path.join(OUT_DIR, fileName);
    fs.writeFileSync(filePath, JSON.stringify(replay, null, 2) + "\n");

    results.push({
      file: fileName,
      level_id: map.id,
      keys: map.keys,
      bpm: map.bpm,
      seed: def.seed,
      agent_id: r.agent_id,
      total_notes: run1.total_notes,
      total_holds: run1.total_holds,
      score: run1.score,
      accuracy: run1.accuracy,
      grade: run1.grade,
      max_combo: run1.max_combo,
      counts: run1.counts,
      hold_stats: run1.hold_stats,
      timing: run1.timing,
      ticks: run1.ticks,
      actions_count: r.actions.length,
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
  tick_rate_hz: DEFAULT_TICK_RATE_HZ,
  verified_at: verifiedAt,
  all_deterministic: allDeterministic,
  runs: results,
};

fs.writeFileSync(
  path.join(ADAPTER_DIR, "summary.json"),
  JSON.stringify(summary, null, 2) + "\n"
);

console.log(JSON.stringify(summary, null, 2));
if (!allDeterministic) process.exit(1);
