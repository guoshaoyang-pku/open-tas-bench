'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const adapter = require('./adapter');

const ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(ROOT, 'submissions/runs');
const SUMMARY_PATH = path.join(__dirname, 'summary.json');

function sha256Json(obj) {
  return 'sha256:' + crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

function baselineNoopPolicy(state) {
  return [Math.round(state.ship.x + 10), Math.round(state.ship.y), 0, 0];
}

function scriptedAimDodgePolicy(state) {
  const { ship, asteroids, width, height } = state;
  if (!asteroids.length) {
    return [Math.round(ship.x + 10), Math.round(ship.y), 0, 0];
  }

  let nearest = null;
  let nearestDist = Infinity;
  let evadeX = 0;
  let evadeY = 0;
  let dangerCount = 0;

  for (let i = 0; i < asteroids.length; i++) {
    const a = asteroids[i];
    const dx = a.x - ship.x;
    const dy = a.y - ship.y;
    const dist = Math.hypot(dx, dy);
    if (dist < nearestDist) {
      nearestDist = dist;
      nearest = a;
    }
    const dangerRad = a.size2 + 120;
    if (dist < dangerRad && dist > 0.001) {
      const weight = (dangerRad - dist) / dangerRad;
      evadeX -= (dx / dist) * weight;
      evadeY -= (dy / dist) * weight;
      dangerCount += 1;
    }
  }

  // Dodge when asteroid is close
  if (dangerCount > 0 && Math.hypot(evadeX, evadeY) > 0.05) {
    const mx = Math.round(ship.x + evadeX * 150);
    const my = Math.round(ship.y + evadeY * 150);
    return [mx, my, 0, 1];
  }

  // Otherwise aim at nearest asteroid with simple linear lead and fire
  let target = nearest;
  let bestTargetDist = nearestDist;
  for (let i = 0; i < asteroids.length; i++) {
    const a = asteroids[i];
    if (a.x >= 0 && a.x <= width && a.y >= 0 && a.y <= height) {
      const d = Math.hypot(a.x - ship.x, a.y - ship.y);
      if (d < bestTargetDist) {
        bestTargetDist = d;
        target = a;
      }
    }
  }

  const bulletSpeed = 20; // upstream: dx * 10 * friction(2)
  const leadTicks = Math.min(30, bestTargetDist / bulletSpeed);
  let mx = Math.round(target.x + target.dx * leadTicks);
  let my = Math.round(target.y + target.dy * leadTicks);
  if (mx === Math.round(ship.x) && my === Math.round(ship.y)) {
    mx += 10;
  }
  return [mx, my, 1, 0];
}

function runEpisode(seed, policyFn, maxTicks = adapter.MAX_TICKS) {
  const t0 = Date.now();
  const env = adapter.createEnv(seed);
  const actions = [];
  let state = env.getState();

  while (!state.dead && !state.won && state.tick < maxTicks) {
    const action = policyFn(state);
    actions.push(action);
    state = env.step(action);
  }

  const elapsedSec = Math.round((Date.now() - t0)) / 1000;
  return {
    state,
    actions,
    actionsSha256: sha256Json(actions),
    determinismHash: env.hashState(),
    elapsedSec,
  };
}

function replayActions(seed, actions) {
  const env = adapter.createEnv(seed);
  let state = env.getState();
  for (let i = 0; i < actions.length; i++) {
    state = env.step(actions[i]);
  }
  return {
    state,
    determinismHash: env.hashState(),
  };
}

function buildReplayDoc({ agentId, seed, run, verifiedDoubleRun, notes }) {
  const s = run.state;
  return {
    schema_version: '1.0',
    game_id: adapter.GAME_ID,
    commit_sha: adapter.COMMIT_SHA,
    level_id: adapter.LEVEL_ID,
    rng_seed: seed,
    tick_rate_hz: adapter.TICK_RATE_HZ,
    actions: run.actions,
    final_score: s.score,
    frames_or_moves: s.tick,
    metric_label: 'score (target >= 6000, waves >= 10, 0 deaths)',
    higher_is_better: true,
    determinism_hash: run.determinismHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: verifiedDoubleRun,
    notes,
    extra: {
      solved: Boolean(s.won && !s.dead),
      end_reason: s.endReason,
      dead: s.dead,
      death_tick: s.deathTick,
      won: s.won,
      kills: s.kills,
      large_kills: s.largeKills,
      small_kills: s.smallKills,
      waves_cleared: s.wavesCleared,
      shots_fired: s.shotsFired,
      objects_target_at_end: s.objectsTarget,
      actions_sha256: run.actionsSha256,
      target_score: adapter.TARGET_SCORE,
      target_waves: adapter.TARGET_WAVES,
      max_ticks: adapter.MAX_TICKS,
    },
  };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  const configs = [
    {
      name: 'baseline_noop',
      agentId: 'baseline_noop',
      agentTier: 'baseline',
      seed: 42,
      policy: baselineNoopPolicy,
      file: 'ext_js_asteroids_baseline_noop_seed42.json',
      notes: 'No-op baseline (zero thrust, zero fire) on canonical seed=42.',
    },
    {
      name: 'scripted_aim_dodge',
      agentId: 'scripted_aim_dodge',
      agentTier: 'scripted',
      seed: 42,
      policy: scriptedAimDodgePolicy,
      file: 'ext_js_asteroids_scripted_aim_dodge_seed42.json',
      notes: 'Lightweight scripted aim/lead/fire + proximity-dodge policy on canonical seed=42.',
    },
    {
      name: 'scripted_aim_dodge_seed99',
      agentId: 'scripted_aim_dodge',
      agentTier: 'scripted',
      seed: 99,
      policy: scriptedAimDodgePolicy,
      file: 'ext_js_asteroids_scripted_aim_dodge_seed99.json',
      notes: 'RNG divergence check on seed=99 with the same scripted aim/dodge policy.',
    },
  ];

  const summaryRuns = [];
  const hashesBySeed = {};

  for (const cfg of configs) {
    const run1 = runEpisode(cfg.seed, cfg.policy);
    const run2 = replayActions(cfg.seed, run1.actions);
    const verified = run1.determinismHash === run2.determinismHash && run1.state.score === run2.state.score && run1.state.tick === run2.state.tick;
    if (!verified) {
      throw new Error(`Double-run determinism mismatch for ${cfg.name}: ${run1.determinismHash} vs ${run2.determinismHash}`);
    }

    const replayDoc = buildReplayDoc({
      agentId: cfg.agentId,
      seed: cfg.seed,
      run: run1,
      verifiedDoubleRun: verified,
      notes: cfg.notes,
    });
    const outPath = path.join(RUNS_DIR, cfg.file);
    fs.writeFileSync(outPath, JSON.stringify(replayDoc, null, 2) + '\n', 'utf8');

    const s = run1.state;
    hashesBySeed[cfg.name] = run1.determinismHash;
    summaryRuns.push({
      name: cfg.name,
      agent_id: cfg.agentId,
      agent_tier: cfg.agentTier,
      rng_seed: cfg.seed,
      replay_file: `submissions/runs/${cfg.file}`,
      solved: Boolean(s.won && !s.dead),
      end_reason: s.endReason,
      death_tick: s.deathTick,
      frames_or_moves: s.tick,
      final_score: s.score,
      dead: s.dead,
      won: s.won,
      kills: s.kills,
      large_kills: s.largeKills,
      small_kills: s.smallKills,
      waves_cleared: s.wavesCleared,
      shots_fired: s.shotsFired,
      objects_target_at_end: s.objectsTarget,
      actions_sha256: run1.actionsSha256,
      determinism_hash: run1.determinismHash,
      verified_double_run: verified,
      elapsed_sec: run1.elapsedSec,
    });
    console.log(
      `[${cfg.name}] seed=${cfg.seed} solved=${s.won && !s.dead} end=${s.endReason} tick=${s.tick} score=${s.score} kills=${s.kills} waves=${s.wavesCleared} hash=${run1.determinismHash} verified=${verified}`
    );
  }

  const diverged = hashesBySeed.scripted_aim_dodge !== hashesBySeed.scripted_aim_dodge_seed99;
  console.log(`[divergence_check] seed42 != seed99: ${diverged}`);
  if (!diverged) {
    throw new Error('Expected RNG divergence between seed=42 and seed=99!');
  }

  const summary = {
    game_id: adapter.GAME_ID,
    upstream_repo: 'https://github.com/7affer/asteroids-html5',
    commit_sha: adapter.COMMIT_SHA,
    upstream_license: 'MIT',
    local_checkout: adapter.UPSTREAM_DIR,
    level_id: adapter.LEVEL_ID,
    win_condition: {
      description: 'Strict hard arcade survival/clear: reach score >= 6000 AND clear >= 10 waves (>= 100 asteroid kills) with 0 deaths within 1800 ticks (45.0s @ 40 Hz).',
      target_score: adapter.TARGET_SCORE,
      target_waves: adapter.TARGET_WAVES,
      kills_per_wave: adapter.KILLS_PER_WAVE,
      ship_radius: adapter.SHIP_RADIUS,
      max_ticks_budget: adapter.MAX_TICKS,
    },
    tick_rate_hz: adapter.TICK_RATE_HZ,
    step_ms: adapter.STEP_MS,
    seed_divergence_verified: diverged,
    generated_at: new Date().toISOString(),
    runs: summaryRuns,
  };
  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(`Wrote summary to ${SUMMARY_PATH}`);
}

main();
