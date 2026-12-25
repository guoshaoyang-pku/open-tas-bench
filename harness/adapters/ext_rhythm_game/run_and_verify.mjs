/**
 * Double-run SHA-256 verification driver for ext_rhythm_game.
 * Produces:
 *   - submissions/runs/ext_rhythm_game_cherry_byte_normal_baseline.json
 *   - submissions/runs/ext_rhythm_game_cherry_byte_hard_perfect_autoplay.json
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  UPSTREAM_COMMIT,
  UPSTREAM_LICENSE,
  UPSTREAM_REPO,
  TICK_RATE_HZ,
  loadSongChart,
  evaluateReplay,
  planBaselineActions,
  planPerfectAutoPlayActions,
} from './adapter.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const OUT_DIR = path.join(REPO_ROOT, 'submissions', 'runs');

function digestRun(levelId, rngSeed, actions, result) {
  const payload = JSON.stringify({
    game_id: 'ext_rhythm_game',
    commit_sha: UPSTREAM_COMMIT,
    level_id: levelId,
    rng_seed: rngSeed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    score: result.score,
    accuracy: result.accuracy,
    grade: result.grade,
    counts: result.counts,
    maxCombo: result.maxCombo,
    holdBreaks: result.holdBreaks,
    holdsCompleted: result.holdsCompleted,
    how: result.how,
    life: result.life,
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

async function runVerifiedCase(spec) {
  const t0 = process.hrtime.bigint();
  const { song, rendered, chart } = await loadSongChart(spec.songId, spec.difficulty);
  const actions1 = spec.planner(chart);
  const res1 = await evaluateReplay(song, chart, actions1, { noFail: false });
  const hash1 = digestRun(spec.levelId, spec.rngSeed, actions1, res1);

  const { song: song2, chart: chart2 } = await loadSongChart(spec.songId, spec.difficulty);
  const actions2 = spec.planner(chart2);
  const res2 = await evaluateReplay(song2, chart2, actions2, { noFail: false });
  const hash2 = digestRun(spec.levelId, spec.rngSeed, actions2, res2);
  const elapsedSec = Number(process.hrtime.bigint() - t0) / 1e9;

  if (hash1 !== hash2) {
    throw new Error(`Determinism mismatch for ${spec.outFile}: ${hash1} !== ${hash2}`);
  }

  const record = {
    schema_version: '1.0',
    game_id: 'ext_rhythm_game',
    commit_sha: UPSTREAM_COMMIT,
    level_id: spec.levelId,
    rng_seed: spec.rngSeed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: actions1,
    final_score: res1.score,
    frames_or_moves: actions1.length,
    metric_label: 'score',
    higher_is_better: true,
    determinism_hash: `sha256:${hash1}`,
    agent_id: spec.agentId,
    agent_tier: spec.agentTier,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: spec.notes,
    extra: {
      song_id: song.id,
      song_title: song.title,
      difficulty: chart.difficulty,
      bpm: chart.bpm,
      duration_sec: res1.durationSec,
      rendered_events: rendered.events.length,
      total_notes: res1.totalNotes,
      judged_notes: res1.judgedNotes,
      total_holds: res1.totalHolds,
      holds_completed: res1.holdsCompleted,
      hold_breaks: res1.holdBreaks,
      accuracy_percent: res1.accuracy,
      grade: res1.grade,
      counts: res1.counts,
      max_combo: res1.maxCombo,
      mean_error_ms: res1.meanErrorMs,
      life: res1.life,
      how: res1.how,
      full_combo: res1.fullCombo,
      all_perfect: res1.allPerfect,
      raw_score: res1.rawScore,
      max_raw_score: res1.maxRawScore,
      upstream_repo: UPSTREAM_REPO,
      upstream_license: UPSTREAM_LICENSE,
      rng_algo: spec.rngAlgo,
      elapsed_sec: Number(elapsedSec.toFixed(4)),
      verified_double_run_hashes: [hash1, hash2],
    },
  };

  const outPath = path.join(OUT_DIR, spec.outFile);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
  return { outFile: spec.outFile, hash: hash1, result: res1, actionCount: actions1.length, elapsedSec };
}

async function main() {
  const cases = [
    {
      songId: 'cherry-byte',
      difficulty: 'normal',
      levelId: 'cherry-byte:normal',
      rngSeed: 42,
      rngAlgo: 'mulberry32',
      agentId: 'jittered_timing_baseline',
      agentTier: 'baseline',
      outFile: 'ext_rhythm_game_cherry_byte_normal_baseline.json',
      planner: (chart) => planBaselineActions(chart, 42, TICK_RATE_HZ),
      notes: 'Deterministic jittered-timing baseline (Mulberry32 seed=42) over unmodified ctbot000/rhythm-game renderSong + buildChart (cherry-byte normal).',
    },
    {
      songId: 'cherry-byte',
      difficulty: 'hard',
      levelId: 'cherry-byte:hard',
      rngSeed: 42,
      rngAlgo: 'deterministic_exact',
      agentId: 'exact_tick_autoplay_solver',
      agentTier: 'solver',
      outFile: 'ext_rhythm_game_cherry_byte_hard_perfect_autoplay.json',
      planner: (chart) => planPerfectAutoPlayActions(chart, TICK_RATE_HZ),
      notes: 'Exact-tick perfect/auto-play replay over unmodified ctbot000/rhythm-game renderSong + buildChart (cherry-byte hard).',
    },
  ];

  const summary = [];
  for (const c of cases) {
    summary.push(await runVerifiedCase(c));
  }
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
