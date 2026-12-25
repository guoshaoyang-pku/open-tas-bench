import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GAME_ID,
  UPSTREAM_REPO,
  COMMIT_SHA,
  UPSTREAM_LICENSE,
  LOCAL_CHECKOUT,
  STAGE_ID,
  BOSS_ID,
  CHARACTER_ID,
  DIFFICULTY,
  LEVEL_ID,
  TICK_RATE_HZ,
  MAX_TICKS,
  runEpisode,
} from '../ext_js_danmaku/adapter.mjs';
import { createTasPolicy } from './solver.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');
mkdirSync(RUNS_DIR, { recursive: true });

const TAS_CONFIG = {
  horizon: 22,
  beamWidth: 20,
  safetyPad: 1.5,
  alignWeightX: 0.25,
  alignWeightY: 0.028,
  bossY: 400,
  stageY: 450,
  focusAlignX: 50,
  potWeight: 1.0,
  wallMarginX: 38,
  wallMarginTop: 160,
  wallMarginBot: 28,
  allowBomb: false,
  bombThresholdTicks: 2,
};

function buildReplayDoc(agentId, res, verifiedDoubleRun, notes) {
  return {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: res.seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: res.actions,
    final_score: res.final_score,
    frames_or_moves: res.frames_or_moves,
    metric_label: 'score',
    higher_is_better: true,
    determinism_hash: res.determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: verifiedDoubleRun,
    notes,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_license: UPSTREAM_LICENSE,
      adapter_variant: 'ext_js_danmaku_tas',
      solver_config: TAS_CONFIG,
      stage: res.stage,
      boss_target: BOSS_ID,
      character: res.character,
      difficulty: res.difficulty,
      content_fingerprint: res.content_fingerprint,
      solved: res.solved,
      cleared: res.cleared,
      outcome: res.outcome,
      end_reason: res.end_reason,
      deaths: res.deaths,
      first_death_tick: res.first_death_tick,
      lives_remaining: res.lives_remaining,
      bombs_remaining: res.bombs_remaining,
      graze: res.graze,
      power: res.power,
      boss_reached: res.boss_reached,
      boss_name: res.boss_name,
      max_boss_phase_reached: res.max_boss_phase_reached,
      boss_hp_at_end: res.boss_hp_at_end,
      max_bullets_on_screen: res.max_bullets_on_screen,
      shots_held_ticks: res.shots_held_ticks,
      actions_sha256: res.actions_sha256,
    },
  };
}

async function runAndDoubleVerify(spec) {
  const r1 = await runEpisode(createTasPolicy(TAS_CONFIG), { seed: spec.seed });
  const r2 = await runEpisode(null, { seed: spec.seed, replayActions: r1.actions });

  const verified =
    r1.determinism_hash === r2.determinism_hash &&
    r1.actions_sha256 === r2.actions_sha256 &&
    r1.final_score === r2.final_score &&
    r1.frames_or_moves === r2.frames_or_moves &&
    r1.deaths === r2.deaths &&
    r1.outcome === r2.outcome &&
    r1.graze === r2.graze &&
    r1.bombs_remaining === r2.bombs_remaining;

  if (!verified) {
    throw new Error(
      `Determinism check FAILED for ${spec.name}: r1=${r1.determinism_hash} vs r2=${r2.determinism_hash}`,
    );
  }

  const relReplayPath = `submissions/runs/${spec.filename}`;
  const fullReplayPath = path.join(REPO_ROOT, relReplayPath);
  const doc = buildReplayDoc(spec.agentId, r1, verified, spec.notes);
  writeFileSync(fullReplayPath, JSON.stringify(doc, null, 2) + '\n', 'utf8');

  return {
    name: spec.name,
    agent_id: spec.agentId,
    agent_tier: spec.agentTier,
    rng_seed: r1.seed,
    replay_file: relReplayPath,
    solved: r1.solved,
    cleared: r1.cleared,
    outcome: r1.outcome,
    end_reason: r1.end_reason,
    deaths: r1.deaths,
    first_death_tick: r1.first_death_tick,
    lives_remaining: r1.lives_remaining,
    bombs_remaining: r1.bombs_remaining,
    frames_or_moves: r1.frames_or_moves,
    final_score: r1.final_score,
    graze: r1.graze,
    power: r1.power,
    boss_reached: r1.boss_reached,
    boss_name: r1.boss_name,
    max_boss_phase_reached: r1.max_boss_phase_reached,
    boss_hp_at_end: r1.boss_hp_at_end,
    max_bullets_on_screen: r1.max_bullets_on_screen,
    shots_held_ticks: r1.shots_held_ticks,
    actions_sha256: r1.actions_sha256,
    determinism_hash: r1.determinism_hash,
    verified_double_run: verified,
    elapsed_sec: r1.elapsed_sec,
  };
}

const SPECS = [
  {
    name: 'safe_corridor_tas_seed42',
    agentId: 'safe_corridor_tas',
    agentTier: 'tas',
    seed: 42,
    filename: 'ext_js_danmaku_tas_safe_corridor_seed42.json',
    notes:
      'Shared-beam 22-tick bullet-prediction + repulsive potential field + boss-tracking TAS solver (0 bombs) on stage-1 (sentinel) seed=42, scout, normal.',
  },
  {
    name: 'safe_corridor_tas_seed99',
    agentId: 'safe_corridor_tas',
    agentTier: 'tas',
    seed: 99,
    filename: 'ext_js_danmaku_tas_safe_corridor_seed99.json',
    notes:
      'RNG divergence check on stage-1 (sentinel) seed=99 with shared-beam 22-tick bullet-prediction TAS solver (0 bombs), scout, normal.',
  },
];

const results = [];
for (const spec of SPECS) {
  const res = await runAndDoubleVerify(spec);
  results.push(res);
  console.log(
    `[${res.name}] seed=${res.rng_seed} solved=${res.solved} outcome=${res.outcome} ` +
      `ticks=${res.frames_or_moves} score=${res.final_score} deaths=${res.deaths} ` +
      `first_death=${res.first_death_tick} bombs_left=${res.bombs_remaining} graze=${res.graze} ` +
      `boss=${res.boss_reached} phase=${res.max_boss_phase_reached} hp=${res.boss_hp_at_end} ` +
      `max_bullets=${res.max_bullets_on_screen} verified=${res.verified_double_run} ` +
      `hash=${res.determinism_hash.slice(0, 18)}...`,
  );
}

const s42 = results.find((r) => r.rng_seed === 42);
const s99 = results.find((r) => r.rng_seed === 99);
const seedDivergence = s42.determinism_hash !== s99.determinism_hash;
console.log(`seed_divergence_verified (42 vs 99): ${seedDivergence}`);

const summary = {
  adapter_id: 'ext_js_danmaku_tas',
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  upstream_license: UPSTREAM_LICENSE,
  local_checkout: LOCAL_CHECKOUT,
  stage: STAGE_ID,
  boss_target: BOSS_ID,
  character: CHARACTER_ID,
  difficulty: DIFFICULTY,
  level_id: LEVEL_ID,
  prior_scripted_baseline: {
    agent_id: 'scripted_dodge_fire',
    seed: 42,
    frames_or_moves: 868,
    final_score: 1380,
    deaths: 3,
    first_death_tick: 415,
    solved: false,
  },
  solver_config: TAS_CONFIG,
  tick_rate_hz: TICK_RATE_HZ,
  max_ticks_budget: MAX_TICKS,
  seed_divergence_verified: seedDivergence,
  generated_at: new Date().toISOString(),
  runs: results,
};

writeFileSync(path.join(HERE, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
console.log('Wrote harness/adapters/ext_js_danmaku_tas/summary.json');
