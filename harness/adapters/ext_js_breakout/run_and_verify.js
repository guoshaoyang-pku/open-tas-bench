'use strict';

const fs = require('fs');
const path = require('path');
const { createBreakoutEnv, PINNED_SHA, TICK_RATE_HZ } = require('./adapter');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');
const SEED = 42;
const INITIAL_LEVEL = 0;
const LEVEL_ID = 'level-1';
const BASELINE_MAX_TICKS = 6000;
const SOLVER_MAX_TICKS = 10800; // 3 minutes at 60 Hz

function noopBaselinePolicy() {
  return 'N';
}

function ballTrackingPolicy(state) {
  if (!state.ball_moving) {
    return 'S';
  }
  const paddleCenter = state.paddle_x + state.paddle_w / 2;
  const deadzone = 2;
  if (state.ball_x < paddleCenter - deadzone) {
    return 'L';
  }
  if (state.ball_x > paddleCenter + deadzone) {
    return 'R';
  }
  return 'N';
}

function executeEpisode(policyFn, maxTicks, replayActions = null) {
  const env = createBreakoutEnv({ seed: SEED, level: INITIAL_LEVEL, tickRateHz: TICK_RATE_HZ });
  const actions = [];
  const t0 = process.hrtime.bigint();
  let endReason = 'max_ticks';

  for (let i = 0; i < maxTicks; i++) {
    const action = replayActions ? replayActions[i] : policyFn(env.getState(), i);
    actions.push(action);
    const playing = env.step(action);
    if (!playing) {
      endReason = 'game_over';
      break;
    }
    if (replayActions && i + 1 >= replayActions.length) {
      break;
    }
  }

  const elapsedSec = Number(process.hrtime.bigint() - t0) / 1e9;
  const metrics = env.getMetrics();
  const sha256 = env.computeHash(actions);

  return {
    actions,
    metrics,
    sha256,
    endReason,
    elapsedSec,
  };
}

function runAndDoubleVerify({
  name,
  outFile,
  agentId,
  agentTier,
  policyName,
  policyFn,
  maxTicks,
  notes,
}) {
  const run1 = executeEpisode(policyFn, maxTicks, null);
  const run2 = executeEpisode(null, run1.actions.length, run1.actions);

  if (run1.sha256 !== run2.sha256) {
    throw new Error(
      `Determinism mismatch for ${name}: run1=${run1.sha256} vs run2=${run2.sha256}`
    );
  }
  if (run1.metrics.score !== run2.metrics.score || run1.metrics.tick !== run2.metrics.tick) {
    throw new Error(`Metric mismatch for ${name}`);
  }

  const payload = {
    schema_version: '1.0',
    game_id: 'ext_js_breakout',
    commit_sha: PINNED_SHA,
    level_id: LEVEL_ID,
    rng_seed: SEED,
    tick_rate_hz: TICK_RATE_HZ,
    actions: run1.actions,
    final_score: run1.metrics.score,
    frames_or_moves: run1.metrics.tick,
    metric_label: 'score',
    higher_is_better: true,
    determinism_hash: `sha256:${run1.sha256}`,
    agent_id: agentId,
    agent_tier: agentTier,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes,
    extra: {
      final_level: run1.metrics.level + 1,
      bricks_hit_final_level: run1.metrics.numhits,
      total_bricks_final_level: run1.metrics.numbricks,
      lives_remaining: run1.metrics.lives,
      paddle_x: run1.metrics.paddle_x,
      ball_x: run1.metrics.ball_x,
      ball_y: run1.metrics.ball_y,
      end_reason: run1.endReason,
      playing: run1.metrics.playing,
      policy: policyName,
      upstream_repo: 'https://github.com/jakesgordon/javascript-breakout',
      upstream_license: 'MIT',
      rng_algo: 'mulberry32',
      elapsed_sec: Number(run1.elapsedSec.toFixed(4)),
      throughput_ticks_per_sec: Number((run1.metrics.tick / Math.max(run1.elapsedSec, 1e-6)).toFixed(2)),
      verified_double_run_hashes: [run1.sha256, run2.sha256],
    },
  };

  const outPath = path.join(RUNS_DIR, outFile);
  fs.writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');

  return {
    outPath,
    relPath: path.relative(REPO_ROOT, outPath),
    score: run1.metrics.score,
    ticks: run1.metrics.tick,
    finalLevel: run1.metrics.level + 1,
    bricksHit: run1.metrics.numhits,
    totalBricks: run1.metrics.numbricks,
    lives: run1.metrics.lives,
    endReason: run1.endReason,
    sha256: run1.sha256,
    elapsedSec: Number(run1.elapsedSec.toFixed(4)),
  };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  const results = [
    runAndDoubleVerify({
      name: 'baseline_noop',
      outFile: 'ext_js_breakout_baseline_noop_seed42.json',
      agentId: 'noop_baseline',
      agentTier: 'baseline',
      policyName: 'noop_stationary_paddle',
      policyFn: noopBaselinePolicy,
      maxTicks: BASELINE_MAX_TICKS,
      notes: 'No-input baseline over unmodified jakesgordon/javascript-breakout in Node vm (seed=42, Mulberry32, 60 Hz).',
    }),
    runAndDoubleVerify({
      name: 'ball_tracking_solver',
      outFile: 'ext_js_breakout_ball_tracking_solver_seed42.json',
      agentId: 'ball_tracking_solver',
      agentTier: 'agent',
      policyName: 'ball_x_tracking_paddle',
      policyFn: ballTrackingPolicy,
      maxTicks: SOLVER_MAX_TICKS,
      notes: 'Ball-tracking paddle solver over unmodified jakesgordon/javascript-breakout in Node vm (seed=42, Mulberry32, 60 Hz).',
    }),
  ];

  console.log(JSON.stringify(results, null, 2));
}

if (require.main === module) {
  main();
}
