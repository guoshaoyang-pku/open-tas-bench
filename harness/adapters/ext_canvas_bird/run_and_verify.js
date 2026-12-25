'use strict';

const fs = require('fs');
const path = require('path');
const { createCanvasBirdEnv, PINNED_SHA, TICK_RATE_HZ } = require('./adapter');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');
const SEED = 42;
const LEVEL_ID = 'endless';
const BASELINE_MAX_TICKS = 1000;
const AGENT_MAX_TICKS = 3600; // 60 seconds at 60 Hz

function noFlapBaselinePolicy() {
  return 'N';
}

function predictTrajectory(startY, startV, force, startFlap, steps, pipes, birdRight) {
  let y = startY;
  let v = startFlap ? -6 : startV;
  const speed = 3;
  const birdH = 64;
  for (let t = 1; t <= steps; t++) {
    if (v < 8) v += force;
    y += v;
    if (y + birdH < 0 || y > 480) {
      return { ok: false, reason: 'bounds', t, y };
    }
    const shift = t * speed;
    for (let i = 0; i < pipes.length; i++) {
      const pipe = pipes[i];
      const ex = pipe.x - shift + 40;
      if (birdRight > ex && birdRight < ex + pipe.width - 40) {
        if (y < pipe.gap_top || y + birdH > pipe.gap_bottom) {
          return { ok: false, reason: 'pipe', t, y };
        }
      }
    }
  }
  return { ok: true, y, v };
}

function lookaheadFlapPolicy(state) {
  const { player_y: y, player_velocity: v, player_force: force, pipes, next_pipe: nextPipe } = state;
  const birdRight = state.player_x + state.player_width;
  const birdH = state.player_height;
  const horizon = 45;

  // Pick a target y near the safe center of the next pipe gap, slightly lower than exact center
  // to leave headroom for the strong -6 flap impulse.
  let targetY = 200;
  if (nextPipe) {
    const gapH = nextPipe.gap_bottom - nextPipe.gap_top;
    targetY = Math.min(nextPipe.gap_bottom - birdH - 12, nextPipe.gap_top + (gapH - birdH) * 0.58);
  }

  const coastOk = predictTrajectory(y, v, force, false, horizon, pipes, birdRight).ok;
  const flapOk = predictTrajectory(y, v, force, true, horizon, pipes, birdRight).ok;

  if (!coastOk && flapOk) {
    return 'F';
  }
  if (!flapOk) {
    return 'N';
  }
  // If both are safe over the horizon, flap gently when falling below targetY.
  if (y > targetY && v > 0) {
    return 'F';
  }
  return 'N';
}

function executeEpisode(policyFn, maxTicks, replayActions = null) {
  const env = createCanvasBirdEnv({ seed: SEED, tickRateHz: TICK_RATE_HZ });
  const actions = [];
  const t0 = process.hrtime.bigint();
  let endReason = 'max_ticks';

  for (let i = 0; i < maxTicks; i++) {
    const action = replayActions ? replayActions[i] : policyFn(env.getState(), i);
    actions.push(action);
    const playing = env.step(action);
    if (!playing) {
      endReason = 'collision';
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
    game_id: 'ext_canvas_bird',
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
      end_reason: run1.endReason,
      collided: run1.metrics.collided,
      points_played: run1.metrics.points_played,
      final_player_y: run1.metrics.player_y,
      final_player_velocity: run1.metrics.player_velocity,
      flap_count: run1.actions.filter((a) => a === 'F').length,
      policy: policyName,
      upstream_repo: 'https://github.com/giotiskl/Canvas-Bird',
      upstream_license: 'MIT',
      rng_algo: 'lcg_nr_32',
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
    flaps: payload.extra.flap_count,
    endReason: run1.endReason,
    sha256: run1.sha256,
    elapsedSec: Number(run1.elapsedSec.toFixed(4)),
  };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  const results = [
    runAndDoubleVerify({
      name: 'baseline_no_flap',
      outFile: 'ext_canvas_bird_baseline_no_flap_seed42.json',
      agentId: 'no_flap_baseline',
      agentTier: 'baseline',
      policyName: 'no_flap_free_fall',
      policyFn: noFlapBaselinePolicy,
      maxTicks: BASELINE_MAX_TICKS,
      notes: 'No-flap baseline over unmodified giotiskl/Canvas-Bird in Node vm (seed=42, 32-bit LCG, virtual Date.now, manual rAF at 60 Hz).',
    }),
    runAndDoubleVerify({
      name: 'lookahead_flap_agent',
      outFile: 'ext_canvas_bird_lookahead_agent_seed42.json',
      agentId: 'lookahead_flap_agent',
      agentTier: 'agent',
      policyName: 'lookahead_gap_tracker',
      policyFn: lookaheadFlapPolicy,
      maxTicks: AGENT_MAX_TICKS,
      notes: 'Lookahead flap agent over unmodified giotiskl/Canvas-Bird in Node vm (seed=42, 32-bit LCG, virtual Date.now, manual rAF at 60 Hz).',
    }),
  ];

  console.log(JSON.stringify(results, null, 2));
}

if (require.main === module) {
  main();
}
