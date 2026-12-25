'use strict';

const crypto = require('crypto');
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
} = require('../ext_only_one/adapter');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');
const SUMMARY_PATH = path.join(__dirname, 'summary.json');

const GAME_ID = 'ext_only_one_hard';
const LEVEL_ID = 'full_run_5_levels_no_hit_48_kills';
const CLEAR_CONDITION = 'clear_all_5_levels_48_kills_no_hit_within_10800_ticks';
const PRIMARY_SEED = 42;
const DISTINCTNESS_SEED = 99;
const BASELINE_MAX_TICKS = 3600;
const HARD_TICK_BUDGET = 10800; // 180 seconds @ 60 Hz

function noopBaselinePolicy(state) {
  if (state.gameStop && state.level === 0 && state.hp > 0) {
    return 'SPACE';
  }
  return 'N';
}

/**
 * Lightweight scripted combat/evasion agent:
 * - Presses Space on level wait screens while alive.
 * - Computes weighted threat repulsion from swordsmen (stronger) and archers.
 * - Performs perpendicular sidestepping against incoming arrows with short lead distance.
 * - Applies soft wall/corner avoidance and center recovery when clear.
 * - Aims cursor at nearest high-priority threat and swings when within sword reach.
 */
function scriptedCombatEvasionPolicy(state, tick) {
  if (state.gameStop) {
    if (state.hp > 0 && state.level < TOTAL_LEVELS) {
      return 'SPACE';
    }
    return 'N';
  }

  const p = state.player;
  let fx = 0;
  let fy = 0;

  let targetEnemy = null;
  let targetDist = Infinity;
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

    // Prioritize nearby threats; slight preference for closing archers at medium range.
    const score = e.isArcher ? d * 0.92 : d;
    if (score < targetDist) {
      targetDist = score;
      targetEnemy = e;
    }

    const repelRange = e.isArcher ? 110 : 125;
    if (d > 0.001 && d < repelRange) {
      const w = ((repelRange - d) / repelRange) * (e.isArcher ? 1.1 : 2.1);
      fx -= (dx / d) * w;
      fy -= (dy / d) * w;
    }
  }

  // Aggressive perpendicular dodge for arrows approaching the player.
  for (let i = 0; i < state.arrows.length; i++) {
    const a = state.arrows[i];
    const dx = p.x - a.x;
    const dy = p.y - a.y;
    const d = Math.hypot(dx, dy);
    if (d > 190 || d < 0.001) continue;

    // Arrow travels along (-cos(rot), -sin(rot)).
    const vx = -Math.cos(a.rotation);
    const vy = -Math.sin(a.rotation);
    const along = (dx * vx + dy * vy) / d;
    if (along < 0.55) continue;

    const side = dx * vy - dy * vx >= 0 ? -1 : 1;
    const w = 3.2 * ((190 - d) / 190);
    fx += -vy * side * w;
    fy += vx * side * w;
  }

  // Stronger wall/corner margin to avoid getting pinned during deep waves.
  const margin = 105;
  if (p.x < margin) fx += 1.4 * ((margin - p.x) / margin);
  if (p.x > WIDTH - margin) fx -= 1.4 * ((p.x - (WIDTH - margin)) / margin);
  if (p.y < margin) fy += 1.4 * ((margin - p.y) / margin);
  if (p.y > HEIGHT - margin) fy -= 1.4 * ((p.y - (HEIGHT - margin)) / margin);

  // Move gently toward arena center when safe, or engage far single archer.
  if (!nearestEnemy) {
    fx += (WIDTH / 2 - p.x) * 0.008;
    fy += (HEIGHT / 2 - p.y) * 0.008;
  } else if (nearestDist > 165 && state.arrows.length === 0) {
    const dx = targetEnemy.x - p.x;
    const dy = targetEnemy.y - p.y;
    fx += (dx / Math.max(nearestDist, 1)) * 0.7;
    fy += (dy / Math.max(nearestDist, 1)) * 0.7;
  }

  const aimEnemy = nearestDist < 140 ? nearestEnemy : targetEnemy;
  const mx = aimEnemy ? Math.max(16, Math.min(WIDTH - 16, aimEnemy.x)) : WIDTH / 2;
  const my = aimEnemy ? Math.max(16, Math.min(HEIGHT - 16, aimEnemy.y)) : HEIGHT / 2;

  const shouldAtk =
    aimEnemy !== null &&
    nearestDist < 125 &&
    !state.sword.isSwinging &&
    tick % 2 === 0;

  return formatAction({
    w: fy < -0.15 ? 1 : 0,
    a: fx < -0.15 ? 1 : 0,
    s: fy > 0.15 ? 1 : 0,
    d: fx > 0.15 ? 1 : 0,
    atk: shouldAtk ? 1 : 0,
    mx,
    my,
  });
}

function sha256Hex(obj) {
  return crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

function isStrictSolved(metrics) {
  return (
    metrics.level >= TOTAL_LEVELS &&
    metrics.kills >= TOTAL_ENEMIES_FULL_RUN &&
    metrics.damage_taken === 0 &&
    metrics.hp === metrics.max_hp &&
    metrics.ticks <= HARD_TICK_BUDGET
  );
}

function executeEpisode(seed, policyFn, maxTicks, replayActions = null) {
  const env = createOnlyOneEnv({ seed });
  const actions = [];
  const t0 = process.hrtime.bigint();
  let endReason = 'max_ticks_budget';
  let firstHitTick = null;
  let deathTick = null;
  let prevDamage = 0;

  for (let i = 0; i < maxTicks; i++) {
    const action = replayActions ? replayActions[i] : policyFn(env.getState(), i);
    actions.push(action);
    const alive = env.step(action);
    const m = env.getMetrics();

    if (firstHitTick === null && m.damage_taken > prevDamage) {
      firstHitTick = m.ticks;
    }
    prevDamage = m.damage_taken;

    if (!alive) {
      if (m.hp <= 0) {
        deathTick = m.ticks;
        endReason = 'game_over_death';
      } else if (isStrictSolved(m)) {
        endReason = 'victory_flawless_no_hit_5_levels';
      } else if (m.level >= TOTAL_LEVELS) {
        endReason = 'cleared_with_damage_or_incomplete';
      } else {
        endReason = 'terminated';
      }
      break;
    }

    if (replayActions && i + 1 >= replayActions.length) {
      break;
    }
  }

  const elapsedSec = Number(process.hrtime.bigint() - t0) / 1e9;
  const metrics = env.getMetrics();
  const strictSolved = isStrictSolved(metrics);
  const baseSolved = metrics.solved;
  const actionsSha256 = sha256Hex(actions);
  const determinismSha256 = sha256Hex({
    game_id: GAME_ID,
    commit_sha: PINNED_SHA,
    level_id: LEVEL_ID,
    seed,
    actions,
    metrics: {
      level: metrics.level,
      levels_cleared: metrics.levels_cleared,
      hp: metrics.hp,
      max_hp: metrics.max_hp,
      kills: metrics.kills,
      damage_taken: metrics.damage_taken,
      ticks: metrics.ticks,
      rng_calls: metrics.rng_calls,
      first_hit_tick: firstHitTick,
      death_tick: deathTick,
      solved: strictSolved,
    },
  });

  return {
    actions,
    metrics,
    strictSolved,
    baseSolved,
    firstHitTick,
    deathTick,
    endReason,
    elapsedSec,
    actionsSha256,
    determinismSha256,
  };
}

function runAndDoubleVerify({
  name,
  outFile,
  seed,
  agentId,
  agentTier,
  policyName,
  policyFn,
  maxTicks,
  notes,
  writeFile = true,
}) {
  const run1 = executeEpisode(seed, policyFn, maxTicks, null);
  const run2 = executeEpisode(seed, null, run1.actions.length, run1.actions);

  if (run1.determinismSha256 !== run2.determinismSha256) {
    throw new Error(
      `Determinism mismatch for ${name} (seed=${seed}): run1=${run1.determinismSha256} vs run2=${run2.determinismSha256}`
    );
  }
  if (
    run1.metrics.kills !== run2.metrics.kills ||
    run1.metrics.level !== run2.metrics.level ||
    run1.metrics.hp !== run2.metrics.hp ||
    run1.metrics.ticks !== run2.metrics.ticks ||
    run1.firstHitTick !== run2.firstHitTick ||
    run1.deathTick !== run2.deathTick
  ) {
    throw new Error(`Metric mismatch for ${name} (seed=${seed})`);
  }

  const finalLevelReached = Math.min(run1.metrics.level + 1, TOTAL_LEVELS);
  const payload = {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: PINNED_SHA,
    level_id: LEVEL_ID,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: run1.actions,
    final_score: run1.metrics.kills,
    frames_or_moves: run1.metrics.ticks,
    metric_label: 'kills',
    higher_is_better: true,
    determinism_hash: `sha256:${run1.determinismSha256}`,
    agent_id: agentId,
    agent_tier: agentTier,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes,
    extra: {
      solved: run1.strictSolved,
      base_campaign_cleared: run1.baseSolved,
      end_reason: run1.endReason,
      clear_condition: CLEAR_CONDITION,
      hard_tick_budget: HARD_TICK_BUDGET,
      levels_cleared: run1.metrics.levels_cleared,
      final_level_reached: finalLevelReached,
      total_levels: TOTAL_LEVELS,
      kills: run1.metrics.kills,
      total_enemies_full_run: TOTAL_ENEMIES_FULL_RUN,
      damage_taken: run1.metrics.damage_taken,
      first_hit_tick: run1.firstHitTick,
      death_tick: run1.deathTick,
      final_hp: run1.metrics.hp,
      max_hp: run1.metrics.max_hp,
      enemies_remaining_in_level: run1.metrics.enemies_remaining_in_level,
      enemies_alive: run1.metrics.enemies_alive,
      arrows_alive: run1.metrics.arrows_alive,
      rng_calls: run1.metrics.rng_calls,
      policy: policyName,
      reused_adapter: 'harness/adapters/ext_only_one/adapter.js (read-only)',
      upstream_repo: 'https://github.com/js13kGames/only-one',
      upstream_license: 'MIT',
      rng_algo: 'mulberry32',
      elapsed_sec: Number(run1.elapsedSec.toFixed(4)),
      throughput_ticks_per_sec: Number(
        (run1.metrics.ticks / Math.max(run1.elapsedSec, 1e-6)).toFixed(2)
      ),
      actions_sha256: `sha256:${run1.actionsSha256}`,
      verified_double_run_hashes: [run1.determinismSha256, run2.determinismSha256],
    },
  };

  let relPath = null;
  if (writeFile && outFile) {
    const outPath = path.join(RUNS_DIR, outFile);
    fs.writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    relPath = path.relative(REPO_ROOT, outPath);
  }

  return {
    name,
    seed,
    agent_id: agentId,
    agent_tier: agentTier,
    replay_file: relPath,
    solved: run1.strictSolved,
    base_campaign_cleared: run1.baseSolved,
    end_reason: run1.endReason,
    kills: run1.metrics.kills,
    total_enemies_full_run: TOTAL_ENEMIES_FULL_RUN,
    levels_cleared: run1.metrics.levels_cleared,
    final_level_reached: finalLevelReached,
    final_hp: run1.metrics.hp,
    damage_taken: run1.metrics.damage_taken,
    first_hit_tick: run1.firstHitTick,
    death_tick: run1.deathTick,
    frames_or_moves: run1.metrics.ticks,
    rng_calls: run1.metrics.rng_calls,
    actions_sha256: `sha256:${run1.actionsSha256}`,
    determinism_hash: `sha256:${run1.determinismSha256}`,
    verified_double_run: true,
    elapsed_sec: Number(run1.elapsedSec.toFixed(4)),
  };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  const baseline42 = runAndDoubleVerify({
    name: 'baseline_noop',
    outFile: 'ext_only_one_hard_baseline_noop_seed42.json',
    seed: PRIMARY_SEED,
    agentId: 'baseline_noop',
    agentTier: 'baseline',
    policyName: 'start_then_noop',
    policyFn: noopBaselinePolicy,
    maxTicks: BASELINE_MAX_TICKS,
    notes: 'Strict no-hit full-run stress test (js13kGames/only-one, seed=42): no-op baseline presses Space once to start Level 1 then idles.',
  });

  const agent42 = runAndDoubleVerify({
    name: 'scripted_combat_evasion',
    outFile: 'ext_only_one_hard_scripted_combat_evasion_seed42.json',
    seed: PRIMARY_SEED,
    agentId: 'scripted_combat_evasion',
    agentTier: 'scripted',
    policyName: 'archer_priority_arrow_dodge_swing',
    policyFn: scriptedCombatEvasionPolicy,
    maxTicks: HARD_TICK_BUDGET,
    notes: 'Strict no-hit full-run stress test (js13kGames/only-one, seed=42): scripted combat/evasion agent with threat repulsion, perpendicular arrow sidestep, corner avoidance, and sword-reach swinging.',
  });

  const baseline99 = runAndDoubleVerify({
    name: 'baseline_noop_seed99',
    outFile: null,
    seed: DISTINCTNESS_SEED,
    agentId: 'baseline_noop',
    agentTier: 'baseline',
    policyName: 'start_then_noop',
    policyFn: noopBaselinePolicy,
    maxTicks: BASELINE_MAX_TICKS,
    notes: 'Seed 99 distinctness check.',
    writeFile: false,
  });

  const agent99 = runAndDoubleVerify({
    name: 'scripted_combat_evasion_seed99',
    outFile: 'ext_only_one_hard_scripted_combat_evasion_seed99.json',
    seed: DISTINCTNESS_SEED,
    agentId: 'scripted_combat_evasion',
    agentTier: 'scripted',
    policyName: 'archer_priority_arrow_dodge_swing',
    policyFn: scriptedCombatEvasionPolicy,
    maxTicks: HARD_TICK_BUDGET,
    notes: 'Seed 99 distinctness check for strict no-hit full-run stress test (js13kGames/only-one).',
  });

  const distinctnessCheck = {
    primary_seed: PRIMARY_SEED,
    distinctness_seed: DISTINCTNESS_SEED,
    baseline_hash_differs: baseline42.determinism_hash !== baseline99.determinism_hash,
    agent_hash_differs: agent42.determinism_hash !== agent99.determinism_hash,
    agent_actions_hash_differs: agent42.actions_sha256 !== agent99.actions_sha256,
    baseline_seed42_vs_seed99: {
      seed42_death_tick: baseline42.death_tick,
      seed99_death_tick: baseline99.death_tick,
      seed42_hash: baseline42.determinism_hash,
      seed99_hash: baseline99.determinism_hash,
    },
    agent_seed42_vs_seed99: {
      seed42_kills: agent42.kills,
      seed99_kills: agent99.kills,
      seed42_level: agent42.final_level_reached,
      seed99_level: agent99.final_level_reached,
      seed42_first_hit_tick: agent42.first_hit_tick,
      seed99_first_hit_tick: agent99.first_hit_tick,
      seed42_death_tick: agent42.death_tick,
      seed99_death_tick: agent99.death_tick,
      seed42_hash: agent42.determinism_hash,
      seed99_hash: agent99.determinism_hash,
    },
  };

  if (!distinctnessCheck.baseline_hash_differs || !distinctnessCheck.agent_hash_differs) {
    throw new Error('Seed 99 distinctness check failed!');
  }

  const summary = {
    game_id: GAME_ID,
    upstream_repo: 'https://github.com/js13kGames/only-one',
    commit_sha: PINNED_SHA,
    upstream_license: 'MIT',
    reused_adapter: 'harness/adapters/ext_only_one/adapter.js (read-only)',
    level_id: LEVEL_ID,
    clear_condition: {
      description: 'Strict flawless full-run: clear all 5 levels (48 total enemies) with 0 damage taken (3/3 HP remaining) within 10,800 ticks (180s @ 60 Hz).',
      levels_required: TOTAL_LEVELS,
      kills_required: TOTAL_ENEMIES_FULL_RUN,
      max_damage_allowed: 0,
      max_ticks_budget: HARD_TICK_BUDGET,
    },
    rng_seed: PRIMARY_SEED,
    distinctness_seed: DISTINCTNESS_SEED,
    tick_rate_hz: TICK_RATE_HZ,
    generated_at: new Date().toISOString(),
    runs: [baseline42, agent42, agent99],
    seed_distinctness_check: distinctnessCheck,
  };

  fs.writeFileSync(SUMMARY_PATH, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify(summary, null, 2));
}

if (require.main === module) {
  main();
}
