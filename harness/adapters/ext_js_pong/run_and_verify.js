'use strict';

const fs = require('fs');
const path = require('path');
const { createPongEnv, PINNED_SHA, TICK_RATE_HZ } = require('./adapter');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');
const SEED = 42;
const LEVEL_ID = 'single-player';
const BASELINE_MAX_TICKS = 10800; // 3 minutes at 60 Hz
const SCRIPTED_MAX_TICKS = 36000; // 10 minutes at 60 Hz

function noopBaselinePolicy() {
  return 'N';
}

function predictBallYAtLeftPaddle(state) {
  const minY = state.wall_width + state.ball_radius;
  const maxY = state.height - state.wall_width - state.ball_radius;
  const targetX = state.left_paddle_right + state.ball_radius;

  if (state.ball_dx >= 0) {
    // Ball moving away from left paddle: gently return toward center.
    return state.height / 2;
  }

  const distX = state.ball_x - targetX;
  if (distX <= 0) {
    return state.ball_y;
  }

  const t = distX / Math.abs(state.ball_dx);
  let y = state.ball_y + state.ball_dy * t;

  // Reflect across top and bottom walls to match Pong bounce physics.
  const span = maxY - minY;
  if (span > 0) {
    let safety = 0;
    while ((y < minY || y > maxY) && safety++ < 64) {
      if (y < minY) y = minY + (minY - y);
      else if (y > maxY) y = maxY - (y - maxY);
    }
  }
  return y;
}

function scriptedBallTrackingPolicy(state) {
  const paddleCenter = state.left_paddle_y + state.left_paddle_h / 2;
  const targetY = predictBallYAtLeftPaddle(state);
  const deadzone = 2;
  if (targetY < paddleCenter - deadzone) return 'U';
  if (targetY > paddleCenter + deadzone) return 'D';
  return 'N';
}

function executeEpisode(policyFn, maxTicks, replayActions = null) {
  const env = createPongEnv({ seed: SEED, tickRateHz: TICK_RATE_HZ });
  const actions = [];
  const t0 = process.hrtime.bigint();
  let endReason = 'max_ticks';

  for (let i = 0; i < maxTicks; i++) {
    const action = replayActions ? replayActions[i] : policyFn(env.getState(), i);
    actions.push(action);
    const playing = env.step(action);
    if (!playing) {
      endReason = 'match_complete';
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
    throw new Error(`Determinism mismatch for ${name}: run1=${run1.sha256} vs run2=${run2.sha256}`);
  }
  if (
    run1.metrics.score_left !== run2.metrics.score_left ||
    run1.metrics.score_right !== run2.metrics.score_right ||
    run1.metrics.tick !== run2.metrics.tick
  ) {
    throw new Error(`Metric mismatch for ${name}`);
  }

  const payload = {
    schema_version: '1.0',
    game_id: 'ext_js_pong',
    commit_sha: PINNED_SHA,
    level_id: LEVEL_ID,
    rng_seed: SEED,
    tick_rate_hz: TICK_RATE_HZ,
    actions: run1.actions,
    final_score: run1.metrics.score_left,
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
      player1_score: run1.metrics.score_left,
      player2_score: run1.metrics.score_right,
      score_diff: run1.metrics.score_diff,
      winner: run1.metrics.winner,
      left_hits: run1.metrics.left_hits,
      right_hits: run1.metrics.right_hits,
      end_reason: run1.endReason,
      playing: run1.metrics.playing,
      policy: policyName,
      upstream_repo: 'https://github.com/jakesgordon/javascript-pong',
      upstream_license: 'MIT',
      rng_algo: 'lcg_1664525_1013904223',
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
    scoreLeft: run1.metrics.score_left,
    scoreRight: run1.metrics.score_right,
    winner: run1.metrics.winner,
    leftHits: run1.metrics.left_hits,
    rightHits: run1.metrics.right_hits,
    ticks: run1.metrics.tick,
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
      outFile: 'ext_js_pong_baseline_noop_seed42.json',
      agentId: 'noop_baseline',
      agentTier: 'baseline',
      policyName: 'noop_static_paddle',
      policyFn: noopBaselinePolicy,
      maxTicks: BASELINE_MAX_TICKS,
      notes: 'Static paddle baseline over unmodified jakesgordon/javascript-pong in Node vm (seed=42, LCG, 60 Hz).',
    }),
    runAndDoubleVerify({
      name: 'scripted_ball_tracking',
      outFile: 'ext_js_pong_scripted_ball_tracking_seed42.json',
      agentId: 'scripted_ball_tracking',
      agentTier: 'agent',
      policyName: 'ball_y_intercept_tracking_paddle',
      policyFn: scriptedBallTrackingPolicy,
      maxTicks: SCRIPTED_MAX_TICKS,
      notes: 'Scripted ball-tracking agent with wall-bounce intercept prediction over unmodified jakesgordon/javascript-pong in Node vm (seed=42, LCG, 60 Hz).',
    }),
  ];

  console.log(JSON.stringify(results, null, 2));
}

if (require.main === module) {
  main();
}
