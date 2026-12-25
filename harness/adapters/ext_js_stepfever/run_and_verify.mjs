import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  REPO,
  COMMIT_SHA,
  LICENSE,
  DEFAULT_TICK_RATE_HZ,
  loadDifficulty,
  buildPlan,
  simulateReplay,
} from "./adapter.mjs";

const SM_PATH = "/tmp/open-tas-ext-batch24/stepfever/tests/fixtures/ssc-samples/nekonabe.sm";
const OUT_DIR = "/tmp/open-tas-ext-batch24/work_stepfever/out";
fs.mkdirSync(OUT_DIR, { recursive: true });

const CHARTS = [
  { levelId: "nekonabe_medium_6", difficulty: "Medium" },
  { levelId: "nekonabe_hard_9", difficulty: "Hard" },
];

const MODES = [
  { id: "baseline_offset100ms", agentId: "baseline_offset100ms_60hz", offsetMs: 100 },
  { id: "tas_marvelous_fc_60hz", agentId: "tas_frame_exact_60hz", offsetMs: 0 },
];

const verifiedAt = new Date().toISOString();
const summary = {
  game_id: GAME_ID,
  repo: REPO,
  commit_sha: COMMIT_SHA,
  license: LICENSE,
  tick_rate_hz: DEFAULT_TICK_RATE_HZ,
  verified_at: verifiedAt,
  runs: [],
};

for (const c of CHARTS) {
  const { chart, diff } = loadDifficulty(SM_PATH, c.difficulty);
  for (const m of MODES) {
    const plan = buildPlan(chart, diff, { tickRateHz: DEFAULT_TICK_RATE_HZ, offsetMs: m.offsetMs });
    const run1 = simulateReplay(chart, diff, plan);
    const run2 = simulateReplay(chart, diff, plan);
    const doubleMatch = run1.determinism_hash === run2.determinism_hash;
    if (!doubleMatch) {
      throw new Error(`Determinism mismatch for ${c.levelId} ${m.id}: ${run1.determinism_hash} vs ${run2.determinism_hash}`);
    }

    const fileName = `${GAME_ID}_${c.levelId}_${m.id}.json`;
    const replay = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: c.levelId,
      rng_seed: 0,
      tick_rate_hz: DEFAULT_TICK_RATE_HZ,
      actions: plan.actions,
      final_score: run1.canonical.accuracy,
      frames_or_moves: run1.canonical.total_frames,
      metric_label: "accuracy_pct",
      higher_is_better: true,
      determinism_hash: run1.determinism_hash,
      agent_id: m.agentId,
      verified_at: verifiedAt,
      verified_double_run: doubleMatch,
      notes: `StepFever unmodified packages/core (JudgmentEngine, TimingEngine, ScoringEngine, Conductor) driven via VirtualTimeProvider at 60 Hz on nekonabe.sm (${c.difficulty}, meter ${diff.meter}). offsetMs=${m.offsetMs}.`,
      extra: {
        repo: REPO,
        license: LICENSE,
        chart_title: chart.metadata.titleTranslit || chart.metadata.title,
        difficulty: c.difficulty,
        meter: diff.meter,
        bpm: chart.bpmChanges[0]?.bpm,
        offset_s: chart.offset,
        applied_offset_ms: m.offsetMs,
        total_notes: run1.canonical.total_notes,
        judgments: run1.canonical.judgments,
        combo: run1.canonical.combo,
        max_combo: run1.canonical.max_combo,
        accuracy_pct: run1.canonical.accuracy,
        grade: run1.canonical.grade,
        weighted_points: run1.canonical.weighted_points,
        max_weighted_points: run1.canonical.max_weighted_points,
        stray_inputs: run1.canonical.stray_inputs,
        mean_abs_delta_ms: run1.canonical.mean_abs_delta_ms,
        max_abs_delta_ms: run1.canonical.max_abs_delta_ms,
      },
    };

    fs.writeFileSync(path.join(OUT_DIR, fileName), JSON.stringify(replay, null, 2) + "\n");
    summary.runs.push({
      file: fileName,
      level_id: c.levelId,
      agent_id: m.agentId,
      applied_offset_ms: m.offsetMs,
      double_run_match: doubleMatch,
      determinism_hash: run1.determinism_hash,
      ...run1.canonical,
    });
  }
}

fs.writeFileSync(path.join(OUT_DIR, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
