'use strict';

const fs = require('fs');
const path = require('path');
const {
  createRadiusRaidEnv,
  formatAction,
  PINNED_SHA,
  TICK_RATE_HZ,
} = require('./adapter');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');
const SEED = 42;
const LEVEL_ID = 'arcade_endless';
const BASELINE_MAX_TICKS = 3600;
const AGENT_MAX_TICKS = 3600;

function noopBaselinePolicy() {
  return 'N';
}

function scriptedAimShootDodgePolicy(state) {
  const { hero, enemies, world } = state;

  // Choose the closest enemy (preferring enemies inside the viewport).
  let target = null;
  let bestDist = Infinity;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    const dx = e.x - hero.x;
    const dy = e.y - hero.y;
    const dist = Math.hypot(dx, dy);
    const weighted = e.inView ? dist : dist + 400;
    if (weighted < bestDist) {
      bestDist = weighted;
      target = e;
    }
  }

  // Compute aim + shoot.
  let mx = hero.x + 100;
  let my = hero.y;
  let shoot = 0;
  if (target) {
    // Light lead on target velocity.
    mx = target.x + target.vx * 3;
    my = target.y + target.vy * 3;
    shoot = 1;
  }

  // Repulsive dodge vector from nearby enemies + gentle pull toward arena center.
  let fx = (world.width / 2 - hero.x) * 0.002;
  let fy = (world.height / 2 - hero.y) * 0.002;

  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    const dx = hero.x - e.x;
    const dy = hero.y - e.y;
    const dist = Math.hypot(dx, dy);
    const safeRange = e.radius + hero.radius + 170;
    if (dist > 0.001 && dist < safeRange) {
      const strength = ((safeRange - dist) / safeRange) ** 2 * 4.5;
      fx += (dx / dist) * strength;
      fy += (dy / dist) * strength;
    }
  }

  const thresh = 0.2;
  return formatAction({
    up: fy < -thresh ? 1 : 0,
    down: fy > thresh ? 1 : 0,
    left: fx < -thresh ? 1 : 0,
    right: fx > thresh ? 1 : 0,
    shoot,
    mx,
    my,
  });
}

function executeEpisode(policyFn, maxTicks, replayActions = null) {
  const env = createRadiusRaidEnv({ seed: SEED, tickRateHz: TICK_RATE_HZ });
  const actions = [];
  const t0 = process.hrtime.bigint();
  let endReason = 'max_ticks';

  for (let i = 0; i < maxTicks; i++) {
    const action = replayActions ? replayActions[i] : policyFn(env.getState(), i);
    actions.push(action);
    const alive = env.step(action);
    if (!alive) {
      endReason = 'death';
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
    run1.metrics.score !== run2.metrics.score ||
    run1.metrics.kills !== run2.metrics.kills ||
    run1.metrics.tick !== run2.metrics.tick
  ) {
    throw new Error(`Metric mismatch for ${name}`);
  }

  const payload = {
    schema_version: '1.0',
    game_id: 'ext_radius_raid',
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
      kills: run1.metrics.kills,
      level: run1.metrics.level,
      bullets_fired: run1.metrics.bullets_fired,
      powerups_collected: run1.metrics.powerups_collected,
      final_hero_life: run1.metrics.hero_life,
      final_hero_x: run1.metrics.hero_x,
      final_hero_y: run1.metrics.hero_y,
      enemies_alive: run1.metrics.enemies_alive,
      policy: policyName,
      upstream_repo: 'https://github.com/js13kGames/radius-raid',
      upstream_license: 'MIT',
      rng_algo: 'lcg_nr_32',
      elapsed_sec: Number(run1.elapsedSec.toFixed(4)),
      throughput_ticks_per_sec: Number(
        (run1.metrics.tick / Math.max(run1.elapsedSec, 1e-6)).toFixed(2)
      ),
      verified_double_run_hashes: [run1.sha256, run2.sha256],
    },
  };

  const outPath = path.join(RUNS_DIR, outFile);
  fs.writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');

  return {
    outPath,
    relPath: path.relative(REPO_ROOT, outPath),
    score: run1.metrics.score,
    kills: run1.metrics.kills,
    level: run1.metrics.level,
    bullets_fired: run1.metrics.bullets_fired,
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
      outFile: 'ext_radius_raid_baseline_noop_seed42.json',
      agentId: 'noop_baseline',
      agentTier: 'baseline',
      policyName: 'noop',
      policyFn: noopBaselinePolicy,
      maxTicks: BASELINE_MAX_TICKS,
      notes: 'No-op baseline over unmodified js13kGames/radius-raid in Node vm (seed=42, 32-bit LCG, virtual Date.now, manual rAF at 60 Hz).',
    }),
    runAndDoubleVerify({
      name: 'scripted_aim_dodge',
      outFile: 'ext_radius_raid_scripted_aim_dodge_seed42.json',
      agentId: 'scripted_aim_dodge_agent',
      agentTier: 'scripted',
      policyName: 'nearest_enemy_lead_aim_repulsive_dodge',
      policyFn: scriptedAimShootDodgePolicy,
      maxTicks: AGENT_MAX_TICKS,
      notes: 'Scripted aim/shoot/dodge agent over unmodified js13kGames/radius-raid in Node vm (seed=42, 32-bit LCG, virtual Date.now, manual rAF at 60 Hz).',
    }),
  ];

  console.log(JSON.stringify(results, null, 2));
}

if (require.main === module) {
  main();
}
