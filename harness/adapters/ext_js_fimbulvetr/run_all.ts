import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  GAME_ID,
  TICK_RATE_HZ,
  UPSTREAM_COMMIT,
  UPSTREAM_REPO,
  replayActions,
  type RunResult,
} from './adapter';
import { SCENARIOS } from './scenarios';
import { BASELINE_PARAMS, getTasCandidates, runWithParams } from './solvers';

const REPO_ROOT = process.env.FIMBULVETR_ROOT || '/tmp/open-tas-ext-batch37/ErikHellman__Fimbulvetr';
const OUT_DIR = process.env.OUT_DIR || '/tmp/open-tas-ext-batch37-work/runs';
const SUMMARY_PATH = process.env.SUMMARY_PATH || '/tmp/open-tas-ext-batch37-work/ext_js_fimbulvetr/summary.json';

function scoreRun(r: RunResult): number {
  if (r.cleared && r.deaths === 0) return 1_000_000 - r.ticks * 10 + r.hpEnd;
  if (r.cleared) return 500_000 - r.deaths * 100_000 - r.ticks * 10;
  return (r.bossMaxHp - r.bossHpEnd) * 1000 - r.deaths * 5000 - r.ticks * 0.01;
}

const verifiedAt = new Date().toISOString();
const rows: any[] = [];

for (const sc of SCENARIOS) {
  console.log(`\n=== ${sc.id}: ${sc.name} (${sc.region} / ${sc.dungeonName}) ===`);

  // 1) Baseline
  const baseRun = runWithParams(REPO_ROOT, sc, BASELINE_PARAMS[sc.id]);
  const baseRe1 = replayActions(REPO_ROOT, sc, baseRun.actions);
  const baseRe2 = replayActions(REPO_ROOT, sc, baseRun.actions);
  const baseVerified =
    baseRe1.determinismHash === baseRe2.determinismHash &&
    baseRe1.actionsSha256 === baseRe2.actionsSha256 &&
    baseRe1.ticks === baseRe2.ticks &&
    baseRe1.cleared === baseRe2.cleared;
  if (!baseVerified) throw new Error(`Double-run mismatch on ${sc.id} baseline!`);

  console.log(
    `  baseline: cleared=${baseRe1.cleared} deaths=${baseRe1.deaths} ticks=${baseRe1.ticks} (${baseRe1.simSeconds}s) hp=${baseRe1.hpEnd}/${baseRe1.maxHp} bossHp=${baseRe1.bossHpEnd}/${baseRe1.bossMaxHp} hash=${baseRe1.simHashHex} det=${baseRe1.determinismHash.slice(0, 18)}...`,
  );

  const baseFile = `${OUT_DIR}/${GAME_ID}_${sc.id}_baseline_reactive.json`;
  writeFileSync(
    baseFile,
    JSON.stringify(
      {
        schema_version: '1.0',
        game_id: GAME_ID,
        commit_sha: UPSTREAM_COMMIT,
        level_id: sc.id,
        rng_seed: sc.seed,
        tick_rate_hz: TICK_RATE_HZ,
        actions: baseRe1.actions,
        final_score: baseRe1.cleared ? baseRe1.ticks : 99999,
        frames_or_moves: baseRe1.ticks,
        metric_label: 'ticks_to_clear',
        higher_is_better: false,
        determinism_hash: baseRe1.determinismHash,
        agent_id: 'fimbulvetr_baseline_reactive_v1',
        verified_at: verifiedAt,
        verified_double_run: baseVerified,
        notes: sc.notes,
        extra: {
          upstream_repo: UPSTREAM_REPO,
          license: 'MIT',
          region: sc.region,
          dungeon: sc.dungeon,
          dungeon_name: sc.dungeonName,
          screen: sc.screen,
          boss_id: sc.bossId,
          base_save_fixture: sc.saveFile,
          solver: 'baseline_reactive',
          cleared: baseRe1.cleared,
          deaths: baseRe1.deaths,
          sim_seconds: baseRe1.simSeconds,
          hp_start: baseRe1.hpStart,
          hp_end: baseRe1.hpEnd,
          max_hp: baseRe1.maxHp,
          boss_hp_end: baseRe1.bossHpEnd,
          boss_max_hp: baseRe1.bossMaxHp,
          damage_taken: baseRe1.damageTaken,
          sim_hash_hex: baseRe1.simHashHex,
          actions_sha256: baseRe1.actionsSha256,
          rle_segments: baseRe1.actions.length,
        },
      },
      null,
      2,
    ),
  );

  // 2) TAS search
  const cands = getTasCandidates(sc.id);
  const t0 = Date.now();
  let best = { label: cands[0].label, run: runWithParams(REPO_ROOT, sc, cands[0].params), score: -Infinity };
  best.score = scoreRun(best.run);
  for (let i = 1; i < cands.length; i++) {
    const r = runWithParams(REPO_ROOT, sc, cands[i].params);
    const s = scoreRun(r);
    if (s > best.score) best = { label: cands[i].label, run: r, score: s };
  }
  const searchMs = Date.now() - t0;

  // Double-run verify TAS replay
  const tasRe1 = replayActions(REPO_ROOT, sc, best.run.actions);
  const tasRe2 = replayActions(REPO_ROOT, sc, best.run.actions);
  const tasVerified =
    tasRe1.determinismHash === tasRe2.determinismHash &&
    tasRe1.actionsSha256 === tasRe2.actionsSha256 &&
    tasRe1.ticks === tasRe2.ticks &&
    tasRe1.cleared === tasRe2.cleared;
  if (!tasVerified) throw new Error(`Double-run mismatch on ${sc.id} tas!`);

  console.log(
    `  tas_best (${best.label}, ${cands.length} evals in ${searchMs}ms): cleared=${tasRe1.cleared} deaths=${tasRe1.deaths} ticks=${tasRe1.ticks} (${tasRe1.simSeconds}s) hp=${tasRe1.hpEnd}/${tasRe1.maxHp} bossHp=${tasRe1.bossHpEnd}/${tasRe1.bossMaxHp} hash=${tasRe1.simHashHex} det=${tasRe1.determinismHash.slice(0, 18)}...`,
  );

  const tasFile = `${OUT_DIR}/${GAME_ID}_${sc.id}_tas_optimal.json`;
  writeFileSync(
    tasFile,
    JSON.stringify(
      {
        schema_version: '1.0',
        game_id: GAME_ID,
        commit_sha: UPSTREAM_COMMIT,
        level_id: sc.id,
        rng_seed: sc.seed,
        tick_rate_hz: TICK_RATE_HZ,
        actions: tasRe1.actions,
        final_score: tasRe1.cleared ? tasRe1.ticks : 99999,
        frames_or_moves: tasRe1.ticks,
        metric_label: 'ticks_to_clear',
        higher_is_better: false,
        determinism_hash: tasRe1.determinismHash,
        agent_id: 'fimbulvetr_tas_optimal_v1',
        verified_at: verifiedAt,
        verified_double_run: tasVerified,
        notes: sc.notes,
        extra: {
          upstream_repo: UPSTREAM_REPO,
          license: 'MIT',
          region: sc.region,
          dungeon: sc.dungeon,
          dungeon_name: sc.dungeonName,
          screen: sc.screen,
          boss_id: sc.bossId,
          base_save_fixture: sc.saveFile,
          solver: 'tas_optimal',
          best_config: best.label,
          search_evals: cands.length,
          search_ms: searchMs,
          cleared: tasRe1.cleared,
          deaths: tasRe1.deaths,
          sim_seconds: tasRe1.simSeconds,
          hp_start: tasRe1.hpStart,
          hp_end: tasRe1.hpEnd,
          max_hp: tasRe1.maxHp,
          boss_hp_end: tasRe1.bossHpEnd,
          boss_max_hp: tasRe1.bossMaxHp,
          damage_taken: tasRe1.damageTaken,
          sim_hash_hex: tasRe1.simHashHex,
          actions_sha256: tasRe1.actionsSha256,
          rle_segments: tasRe1.actions.length,
        },
      },
      null,
      2,
    ),
  );

  rows.push({
    scenario: sc.id,
    region: sc.region,
    dungeon: sc.dungeonName,
    boss: sc.bossId,
    baseline: {
      cleared: baseRe1.cleared,
      deaths: baseRe1.deaths,
      ticks: baseRe1.ticks,
      seconds: baseRe1.simSeconds,
      hp: `${baseRe1.hpEnd}/${baseRe1.maxHp}`,
      boss_hp: `${baseRe1.bossHpEnd}/${baseRe1.bossMaxHp}`,
      determinism_hash: baseRe1.determinismHash,
      actions_sha256: baseRe1.actionsSha256,
      verified_double_run: baseVerified,
      file: baseFile,
    },
    tas: {
      cleared: tasRe1.cleared,
      deaths: tasRe1.deaths,
      ticks: tasRe1.ticks,
      seconds: tasRe1.simSeconds,
      hp: `${tasRe1.hpEnd}/${tasRe1.maxHp}`,
      boss_hp: `${tasRe1.bossHpEnd}/${tasRe1.bossMaxHp}`,
      best_config: best.label,
      search_evals: cands.length,
      search_ms: searchMs,
      determinism_hash: tasRe1.determinismHash,
      actions_sha256: tasRe1.actionsSha256,
      verified_double_run: tasVerified,
      file: tasFile,
    },
    delta_ticks: tasRe1.cleared && baseRe1.cleared ? tasRe1.ticks - baseRe1.ticks : null,
  });
}

writeFileSync(SUMMARY_PATH, JSON.stringify({ game_id: GAME_ID, commit: UPSTREAM_COMMIT, verified_at: verifiedAt, rows }, null, 2));
console.log(`\nSaved summary to ${resolve(SUMMARY_PATH)}`);
