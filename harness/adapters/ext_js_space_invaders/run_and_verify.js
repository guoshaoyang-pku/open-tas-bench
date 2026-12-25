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

function baselineNoopPolicy() {
  return [0, 0, 0];
}

function scriptedDodgeFirePolicy(state) {
  const { player, invaders, invaderProjectiles, shieldActive } = state;
  const pxCenter = player.x + player.w / 2;
  const pyTop = player.y;

  // 1. Check for incoming invader projectiles if shield is not active
  if (!shieldActive && invaderProjectiles.length > 0) {
    let worstThreat = null;
    let worstTime = Infinity;
    for (let i = 0; i < invaderProjectiles.length; i++) {
      const b = invaderProjectiles[i];
      if (b.y > pyTop + player.h) continue;
      const distY = pyTop - (b.y + b.h);
      const tHit = b.vy > 0 ? Math.max(0, distY) / b.vy : Infinity;
      const hitLeft = player.x - 14;
      const hitRight = player.x + player.w + 14;
      if (b.x + b.w >= hitLeft && b.x <= hitRight && tHit < 36 && tHit < worstTime) {
        worstTime = tHit;
        worstThreat = b;
      }
    }

    if (worstThreat) {
      const bxCenter = worstThreat.x + worstThreat.w / 2;
      // Move away from bullet, respecting screen edges
      let moveLeft = bxCenter >= pxCenter ? 1 : 0;
      let moveRight = bxCenter < pxCenter ? 1 : 0;
      if (moveLeft && player.x < 40) {
        moveLeft = 0;
        moveRight = 1;
      } else if (moveRight && player.x + player.w > state.width - 40) {
        moveRight = 0;
        moveLeft = 1;
      }
      return [moveLeft, moveRight, 1];
    }
  }

  // 2. Otherwise track the lowest/closest invader column and fire continuously
  if (invaders.length > 0) {
    let target = invaders[0];
    let bestScore = -Infinity;
    for (let i = 0; i < invaders.length; i++) {
      const inv = invaders[i];
      const invCenter = inv.x + inv.w / 2;
      const priority = inv.y * 1.2 - Math.abs(invCenter - pxCenter) * 0.35;
      if (priority > bestScore) {
        bestScore = priority;
        target = inv;
      }
    }
    const tx = target.x + target.w / 2 + target.vx * 6;
    const dx = tx - pxCenter;
    if (dx < -8) return [1, 0, 1];
    if (dx > 8) return [0, 1, 1];
    return [0, 0, 1];
  }

  return [0, 0, 0];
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

  const elapsedSec = Math.round(Date.now() - t0) / 1000;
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

function buildReplayDoc({ agentId, agentTier, seed, run, verifiedDoubleRun, notes }) {
  const s = run.state;
  const endReason = s.won ? 'win' : s.dead ? 'death' : 'tick_budget_exceeded';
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
    metric_label: 'score (higher_is_better; clear target level>=6 & score>=15000 & 0 deaths)',
    higher_is_better: true,
    determinism_hash: run.determinismHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: verifiedDoubleRun,
    notes,
    extra: {
      agent_tier: agentTier,
      upstream_repo: adapter.UPSTREAM_REPO,
      upstream_license: adapter.UPSTREAM_LICENSE,
      solved: s.won,
      end_reason: endReason,
      dead: s.dead,
      won: s.won,
      death_tick: s.deathTick,
      level_reached: s.maxLevel,
      levels_cleared: s.levelsCleared,
      kills_est: s.killsEst,
      shots_fired: s.shotsFired,
      power_ups_collected: s.powerUpsCollected,
      max_ticks_budget: adapter.MAX_TICKS,
      target_level: adapter.TARGET_LEVEL,
      target_score: adapter.TARGET_SCORE,
      actions_sha256: run.actionsSha256,
      elapsed_sec: run.elapsedSec,
    },
  };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  const specs = [
    {
      name: 'baseline_noop',
      agentId: 'baseline_noop',
      agentTier: 'baseline',
      seed: 42,
      policy: baselineNoopPolicy,
      fileName: 'ext_js_space_invaders_baseline_noop_seed42.json',
      notes: 'Baseline no-op agent ([0,0,0] every tick) on canonical seed=42.',
    },
    {
      name: 'scripted_dodge_fire',
      agentId: 'scripted_dodge_fire',
      agentTier: 'scripted',
      seed: 42,
      policy: scriptedDodgeFirePolicy,
      fileName: 'ext_js_space_invaders_scripted_dodge_fire_seed42.json',
      notes: 'Lightweight reactive dodge/fire policy on canonical seed=42.',
    },
    {
      name: 'scripted_dodge_fire_seed99',
      agentId: 'scripted_dodge_fire',
      agentTier: 'scripted',
      seed: 99,
      policy: scriptedDodgeFirePolicy,
      fileName: 'ext_js_space_invaders_scripted_dodge_fire_seed99.json',
      notes: 'RNG seed divergence verification run (seed=99).',
    },
  ];

  const summaryRuns = [];
  for (const spec of specs) {
    const run = runEpisode(spec.seed, spec.policy);
    const replay = replayActions(spec.seed, run.actions);
    const verified = replay.determinismHash === run.determinismHash;
    if (!verified) {
      throw new Error(
        `Double-run SHA-256 mismatch for ${spec.name}: ${run.determinismHash} !== ${replay.determinismHash}`
      );
    }

    const doc = buildReplayDoc({
      agentId: spec.agentId,
      agentTier: spec.agentTier,
      seed: spec.seed,
      run,
      verifiedDoubleRun: verified,
      notes: spec.notes,
    });

    const relPath = `submissions/runs/${spec.fileName}`;
    fs.writeFileSync(path.join(ROOT, relPath), JSON.stringify(doc) + '\n', 'utf8');

    const s = run.state;
    const endReason = s.won ? 'win' : s.dead ? 'death' : 'tick_budget_exceeded';
    summaryRuns.push({
      name: spec.name,
      agent_id: spec.agentId,
      agent_tier: spec.agentTier,
      rng_seed: spec.seed,
      replay_file: relPath,
      solved: s.won,
      end_reason: endReason,
      death_tick: s.deathTick,
      frames_or_moves: s.tick,
      final_score: s.score,
      dead: s.dead,
      won: s.won,
      level_reached: s.maxLevel,
      levels_cleared: s.levelsCleared,
      kills_est: s.killsEst,
      shots_fired: s.shotsFired,
      power_ups_collected: s.powerUpsCollected,
      invaders_remaining_at_end: s.invaders.length,
      grids_at_end: s.gridsCount,
      actions_sha256: run.actionsSha256,
      determinism_hash: run.determinismHash,
      verified_double_run: verified,
      elapsed_sec: run.elapsedSec,
    });
  }

  const s42 = summaryRuns.find((r) => r.name === 'scripted_dodge_fire');
  const s99 = summaryRuns.find((r) => r.name === 'scripted_dodge_fire_seed99');
  const seedDivergenceVerified =
    s42.determinism_hash !== s99.determinism_hash || s42.actions_sha256 !== s99.actions_sha256;

  if (!seedDivergenceVerified) {
    throw new Error('Seed divergence check failed: seed=42 and seed=99 produced identical hashes!');
  }

  const summary = {
    game_id: adapter.GAME_ID,
    upstream_repo: adapter.UPSTREAM_REPO,
    commit_sha: adapter.COMMIT_SHA,
    upstream_license: adapter.UPSTREAM_LICENSE,
    local_checkout: adapter.LOCAL_CHECKOUT,
    level_id: adapter.LEVEL_ID,
    win_condition: {
      description:
        'Strict hard arcade clear: complete Levels 1-5 (level >= 6) AND reach score >= 15000 with 0 deaths within 3000 ticks (60.0s @ 50 Hz).',
      target_level: adapter.TARGET_LEVEL,
      target_score: adapter.TARGET_SCORE,
      max_ticks_budget: adapter.MAX_TICKS,
    },
    tick_rate_hz: adapter.TICK_RATE_HZ,
    step_ms: adapter.STEP_MS,
    seed_divergence_verified: seedDivergenceVerified,
    generated_at: new Date().toISOString(),
    runs: summaryRuns,
  };

  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(summary, null, 2));
}

main();
