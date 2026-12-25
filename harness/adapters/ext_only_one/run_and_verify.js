'use strict';

const fs = require('fs');
const path = require('path');
const {
  createOnlyOneEnv,
  formatAction,
  PINNED_SHA,
  TICK_RATE_HZ,
  WIDTH,
  HEIGHT,
  TOTAL_LEVELS,
  TOTAL_ENEMIES_FULL_RUN,
} = require('./adapter');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');
const SEED = 42;
const LEVEL_ID = 'full_run_5_levels_1life';
const BASELINE_MAX_TICKS = 3600;
const AGENT_MAX_TICKS = 14400; // 4 minutes @ 60 Hz

function noopBaselinePolicy(state) {
  if (state.gameStop && state.level === 0 && state.hp > 0) {
    return 'SPACE';
  }
  return 'N';
}

function scriptedKiteSwingPolicy(state, tick) {
  if (state.gameStop) {
    if (state.hp > 0 && state.level < TOTAL_LEVELS) {
      return 'SPACE';
    }
    return 'N';
  }

  const p = state.player;
  let fx = 0;
  let fy = 0;

  // Find nearest enemy for aiming & spacing.
  let nearestEnemy = null;
  let nearestDist = Infinity;
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d < nearestDist) {
      nearestDist = d;
      nearestEnemy = e;
    }
    // Repulsion from enemies that get too close.
    const repelRange = e.isArcher ? 120 : 105;
    if (d > 0.001 && d < repelRange) {
      const w = ((repelRange - d) / repelRange) * (e.isArcher ? 1.0 : 1.6);
      fx -= (dx / d) * w;
      fy -= (dy / d) * w;
    }
  }

  // Sidestep incoming arrows perpendicular to arrow travel direction.
  for (let i = 0; i < state.arrows.length; i++) {
    const a = state.arrows[i];
    const dx = p.x - a.x;
    const dy = p.y - a.y;
    const d = Math.hypot(dx, dy);
    if (d > 140 || d < 0.001) continue;
    // Arrow travels along (-cos(rot), -sin(rot)).
    const vx = -Math.cos(a.rotation);
    const vy = -Math.sin(a.rotation);
    const along = (dx * vx + dy * vy) / d;
    if (along < 0.65) continue;
    const side = dx * vy - dy * vx >= 0 ? -1 : 1;
    const w = 2.4 * ((140 - d) / 140);
    fx += -vy * side * w;
    fy += vx * side * w;
  }

  // Stay away from arena corners/walls.
  const margin = 80;
  if (p.x < margin) fx += (margin - p.x) / margin;
  if (p.x > WIDTH - margin) fx -= (p.x - (WIDTH - margin)) / margin;
  if (p.y < margin) fy += (margin - p.y) / margin;
  if (p.y > HEIGHT - margin) fy -= (p.y - (HEIGHT - margin)) / margin;

  // Drift gently toward center if no immediate threat.
  if (!nearestEnemy) {
    fx += (WIDTH / 2 - p.x) * 0.005;
    fy += (HEIGHT / 2 - p.y) * 0.005;
  }

  const mx = nearestEnemy ? Math.max(20, Math.min(WIDTH - 20, nearestEnemy.x)) : WIDTH / 2;
  const my = nearestEnemy ? Math.max(20, Math.min(HEIGHT - 20, nearestEnemy.y)) : HEIGHT / 2;

  // Pulse ATK (down on even tick) when an enemy is within sword reach.
  const shouldAtk =
    nearestEnemy !== null &&
    nearestDist < 120 &&
    !state.sword.isSwinging &&
    tick % 2 === 0;

  return formatAction({
    w: fy < -0.18 ? 1 : 0,
    a: fx < -0.18 ? 1 : 0,
    s: fy > 0.18 ? 1 : 0,
    d: fx > 0.18 ? 1 : 0,
    atk: shouldAtk ? 1 : 0,
    mx,
    my,
  });
}

function executeEpisode(policyFn, maxTicks, replayActions = null) {
  const env = createOnlyOneEnv({ seed: SEED });
  const actions = [];
  const t0 = process.hrtime.bigint();
  let endReason = 'max_ticks';

  for (let i = 0; i < maxTicks; i++) {
    const action = replayActions ? replayActions[i] : policyFn(env.getState(), i);
    actions.push(action);
    const alive = env.step(action);
    if (!alive) {
      const m = env.getMetrics();
      if (m.solved) endReason = 'victory_all_5_levels';
      else if (m.hp <= 0) endReason = 'game_over_death';
      else endReason = 'terminated';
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
  if (
    run1.metrics.kills !== run2.metrics.kills ||
    run1.metrics.level !== run2.metrics.level ||
    run1.metrics.hp !== run2.metrics.hp ||
    run1.metrics.ticks !== run2.metrics.ticks
  ) {
    throw new Error(`Metric mismatch for ${name}`);
  }

  const payload = {
    schema_version: '1.0',
    game_id: 'ext_only_one',
    commit_sha: PINNED_SHA,
    level_id: LEVEL_ID,
    rng_seed: SEED,
    tick_rate_hz: TICK_RATE_HZ,
    actions: run1.actions,
    final_score: run1.metrics.kills,
    frames_or_moves: run1.metrics.ticks,
    metric_label: 'kills',
    higher_is_better: true,
    determinism_hash: `sha256:${run1.sha256}`,
    agent_id: agentId,
    agent_tier: agentTier,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes,
    extra: {
      solved: run1.metrics.solved,
      end_reason: run1.endReason,
      clear_condition: `clear_all_${TOTAL_LEVELS}_levels_single_${run1.metrics.max_hp}hp_life`,
      levels_cleared: run1.metrics.levels_cleared,
      final_level_reached: Math.min(run1.metrics.level + 1, TOTAL_LEVELS),
      total_levels: TOTAL_LEVELS,
      kills: run1.metrics.kills,
      total_enemies_full_run: TOTAL_ENEMIES_FULL_RUN,
      damage_taken: run1.metrics.damage_taken,
      final_hp: run1.metrics.hp,
      max_hp: run1.metrics.max_hp,
      enemies_remaining_in_level: run1.metrics.enemies_remaining_in_level,
      enemies_alive: run1.metrics.enemies_alive,
      arrows_alive: run1.metrics.arrows_alive,
      rng_calls: run1.metrics.rng_calls,
      policy: policyName,
      upstream_repo: 'https://github.com/js13kGames/only-one',
      upstream_license: 'MIT',
      rng_algo: 'mulberry32',
      elapsed_sec: Number(run1.elapsedSec.toFixed(4)),
      throughput_ticks_per_sec: Number(
        (run1.metrics.ticks / Math.max(run1.elapsedSec, 1e-6)).toFixed(2)
      ),
      verified_double_run_hashes: [run1.sha256, run2.sha256],
    },
  };

  const outPath = path.join(RUNS_DIR, outFile);
  fs.writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');

  return {
    outPath,
    relPath: path.relative(REPO_ROOT, outPath),
    solved: run1.metrics.solved,
    kills: run1.metrics.kills,
    levels_cleared: run1.metrics.levels_cleared,
    final_level_reached: Math.min(run1.metrics.level + 1, TOTAL_LEVELS),
    hp: run1.metrics.hp,
    damage_taken: run1.metrics.damage_taken,
    ticks: run1.metrics.ticks,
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
      outFile: 'ext_only_one_baseline_noop_seed42.json',
      agentId: 'noop_baseline',
      agentTier: 'baseline',
      policyName: 'start_then_noop',
      policyFn: noopBaselinePolicy,
      maxTicks: BASELINE_MAX_TICKS,
      notes: 'No-op baseline (presses Space once to start Level 1, then idles) on unmodified js13kGames/only-one game.min.js in Node vm (seed=42, mulberry32 RNG, virtualized 60 Hz rAF/clock, single 3-HP life clear condition).',
    }),
    runAndDoubleVerify({
      name: 'scripted_kite_swing',
      outFile: 'ext_only_one_scripted_kite_swing_seed42.json',
      agentId: 'scripted_kite_swing_agent',
      agentTier: 'scripted',
      policyName: 'kite_sidestep_aim_swing',
      policyFn: scriptedKiteSwingPolicy,
      maxTicks: AGENT_MAX_TICKS,
      notes: 'Reactive scripted agent (kites enemies, sidesteps arrows, aims cursor at nearest threat, pulses sword swing within reach) on unmodified js13kGames/only-one game.min.js in Node vm (seed=42, mulberry32 RNG, virtualized 60 Hz rAF/clock, single 3-HP life clear condition).',
    }),
  ];

  console.log(JSON.stringify(results, null, 2));
}

if (require.main === module) {
  main();
}
