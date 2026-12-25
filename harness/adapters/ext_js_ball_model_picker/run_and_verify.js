'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const adapter = require('./adapter.js');

const ADAPTER_DIR = __dirname;
const REPO_ROOT = path.resolve(ADAPTER_DIR, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');
const SUMMARY_PATH = path.join(ADAPTER_DIR, 'summary.json');

function sha256(obj) {
  const text = typeof obj === 'string' ? obj : JSON.stringify(obj);
  return 'sha256:' + crypto.createHash('sha256').update(text).digest('hex');
}

function buildDeterminismPayload(result) {
  return {
    game_id: result.game_id,
    commit_sha: result.commit_sha,
    level_id: result.level_id,
    rng_seed: result.rng_seed,
    tick_rate_hz: result.tick_rate_hz,
    policy: result.policy,
    actions: result.actions,
    frames_or_moves: result.frames_or_moves,
    final_score: result.final_score,
    target_pocket: result.target_pocket,
    final_x: result.final_x,
    final_y: result.final_y,
    peg_impacts: result.peg_impacts,
    unique_pegs_hit: result.unique_pegs_hit,
    floor_impacts: result.floor_impacts,
    nudges_used: result.nudges_used,
    trajectory_fnv1a: result.trajectory_fnv1a,
  };
}

async function runVerified({ name, policyName, agentTier, seed }) {
  const t0 = Date.now();
  const r1 = await adapter.runEpisode({ seed, policyName });
  const r2 = await adapter.runEpisode({ seed, policyName });
  const elapsedSec = Number(((Date.now() - t0) / 1000).toFixed(4));

  const h1 = sha256(buildDeterminismPayload(r1));
  const h2 = sha256(buildDeterminismPayload(r2));
  if (h1 !== h2) {
    throw new Error(`NON-DETERMINISM for ${name} (seed=${seed}): ${h1} !== ${h2}`);
  }

  const actionsHash = sha256(r1.actions);
  const replayFileName = `ext_js_ball_model_picker_${policyName}_seed${seed}.json`;
  const replayRelPath = `submissions/runs/${replayFileName}`;
  const replayAbsPath = path.join(RUNS_DIR, replayFileName);
  const verifiedAt = new Date().toISOString();

  const replayDoc = {
    schema_version: '1.0',
    game_id: r1.game_id,
    commit_sha: r1.commit_sha,
    level_id: r1.level_id,
    rng_seed: r1.rng_seed,
    tick_rate_hz: r1.tick_rate_hz,
    actions: r1.actions,
    final_score: r1.final_score,
    frames_or_moves: r1.frames_or_moves,
    metric_label: 'virtual_score',
    higher_is_better: true,
    determinism_hash: h1,
    agent_id: policyName,
    verified_at: verifiedAt,
    verified_double_run: true,
    notes:
      'Upstream zanwei/ball-model-picker (MIT, 0ed121fa1a18) is a 240Hz Plinko/pinball reasoning-effort picker Web Component with NO native flippers and NO native score counter. Adapter adds bounded virtual horizontal nudge ([-1,0,1], dvx=12 px/s, cooldown=20 ticks, max=12 nudges) and virtual score (10/peg impact + 25/unique peg + pocket bonus [10,20,40,80,150,300]).',
    extra: {
      agent_tier: agentTier,
      upstream_repo: 'https://github.com/zanwei/ball-model-picker',
      upstream_license: 'MIT',
      upstream_has_native_flippers: false,
      upstream_has_native_score_counter: false,
      landed: r1.landed,
      end_reason: r1.end_reason,
      target_pocket: r1.target_pocket,
      target_label: r1.target_label,
      final_x: r1.final_x,
      final_y: r1.final_y,
      elapsed_sim_sec: r1.elapsed_sim_sec,
      capture_elapsed_sec: r1.capture_elapsed_sec,
      peg_impacts: r1.peg_impacts,
      unique_pegs_hit: r1.unique_pegs_hit,
      floor_impacts: r1.floor_impacts,
      nudges_used: r1.nudges_used,
      pocket_bonus: r1.pocket_bonus,
      trajectory_fnv1a: r1.trajectory_fnv1a,
      actions_sha256: actionsHash,
      sample_impacts: r1.sample_impacts,
      board: r1.board,
      adapter_virtual_extensions: r1.virtual_extensions,
    },
  };

  fs.mkdirSync(RUNS_DIR, { recursive: true });
  fs.writeFileSync(replayAbsPath, JSON.stringify(replayDoc, null, 2) + '\n', 'utf8');

  return {
    name,
    agent_id: policyName,
    agent_tier: agentTier,
    rng_seed: seed,
    replay_file: replayRelPath,
    landed: r1.landed,
    end_reason: r1.end_reason,
    frames_or_moves: r1.frames_or_moves,
    final_score: r1.final_score,
    target_pocket: r1.target_pocket,
    target_label: r1.target_label,
    final_x: r1.final_x,
    final_y: r1.final_y,
    elapsed_sim_sec: r1.elapsed_sim_sec,
    peg_impacts: r1.peg_impacts,
    unique_pegs_hit: r1.unique_pegs_hit,
    floor_impacts: r1.floor_impacts,
    nudges_used: r1.nudges_used,
    pocket_bonus: r1.pocket_bonus,
    trajectory_fnv1a: r1.trajectory_fnv1a,
    actions_sha256: actionsHash,
    determinism_hash: h1,
    verified_double_run: true,
    elapsed_sec: elapsedSec,
  };
}

async function main() {
  const specs = [
    { name: 'baseline_noop_seed1337', policyName: 'baseline_noop', agentTier: 'baseline', seed: 1337 },
    { name: 'scripted_timing_nudge_seed1337', policyName: 'scripted_timing_nudge', agentTier: 'scripted', seed: 1337 },
    { name: 'baseline_noop_seed42', policyName: 'baseline_noop', agentTier: 'baseline', seed: 42 },
    { name: 'scripted_timing_nudge_seed42', policyName: 'scripted_timing_nudge', agentTier: 'scripted', seed: 42 },
  ];

  const runs = [];
  for (const spec of specs) {
    const res = await runVerified(spec);
    runs.push(res);
    console.log(
      `[OK] ${res.name}: ticks=${res.frames_or_moves}, pocket=${res.target_pocket}(${res.target_label}), ` +
      `score=${res.final_score}, impacts=${res.peg_impacts}, unique=${res.unique_pegs_hit}, ` +
      `nudges=${res.nudges_used}, fnv=${res.trajectory_fnv1a}, hash=${res.determinism_hash.slice(0, 20)}...`
    );
  }

  const base1337 = runs.find((r) => r.name === 'baseline_noop_seed1337');
  const base42 = runs.find((r) => r.name === 'baseline_noop_seed42');
  const scr1337 = runs.find((r) => r.name === 'scripted_timing_nudge_seed1337');
  const scr42 = runs.find((r) => r.name === 'scripted_timing_nudge_seed42');

  const baselineSeedDiverged = base1337.trajectory_fnv1a !== base42.trajectory_fnv1a && base1337.determinism_hash !== base42.determinism_hash;
  const scriptedSeedDiverged = scr1337.trajectory_fnv1a !== scr42.trajectory_fnv1a && scr1337.determinism_hash !== scr42.determinism_hash;
  const policyDiverged1337 = base1337.trajectory_fnv1a !== scr1337.trajectory_fnv1a && base1337.actions_sha256 !== scr1337.actions_sha256;

  const summary = {
    game_id: 'ext_js_ball_model_picker',
    upstream_repo: 'https://github.com/zanwei/ball-model-picker',
    commit_sha: adapter.COMMIT_SHA,
    upstream_license: 'MIT',
    local_checkout: adapter.UPSTREAM_CHECKOUT,
    level_id: 'plinko_240hz_6pocket_ultra_virtual_score',
    tick_rate_hz: adapter.TICK_RATE_HZ,
    fixed_step_sec: 1 / adapter.TICK_RATE_HZ,
    upstream_limitations_disclosed: {
      has_native_flippers: false,
      has_native_score_counter: false,
      adapter_extensions:
        'Adds bounded virtual horizontal nudge ([-1,0,1], dvx=12 px/s, cooldown=20 ticks, max=12 nudges while mode==="play") and deterministic virtual score (10/peg impact + 25/unique peg + pocket bonus [10,20,40,80,150,300]).',
    },
    seed_divergence_verified: baselineSeedDiverged && scriptedSeedDiverged,
    divergence_checks: {
      baseline_seed1337_vs_seed42_diverged: baselineSeedDiverged,
      scripted_seed1337_vs_seed42_diverged: scriptedSeedDiverged,
      seed1337_policy_vs_baseline_diverged: policyDiverged1337,
    },
    generated_at: new Date().toISOString(),
    runs,
  };

  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(`\nWrote summary to ${SUMMARY_PATH}`);
  console.log('Divergence checks:', JSON.stringify(summary.divergence_checks));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
