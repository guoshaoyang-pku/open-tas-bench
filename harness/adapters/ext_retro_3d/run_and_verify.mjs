// Run & verify deterministic replays for Sourdface/example-retro-3d
// Execute with: node --experimental-vm-modules harness/adapters/ext_retro_3d/run_and_verify.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createRetro3DEnv,
  GAME_ID,
  LEVEL_ID,
  PINNED_SHA,
  TICK_RATE_HZ,
  MAX_TICKS,
  TARGET_COINS,
  TOTAL_COINS,
  GOAL_ZONE,
} from './adapter.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions/runs');
const SUMMARY_PATH = path.join(__dirname, 'summary.json');

function makeBaselineNoopPolicy() {
  return () => 'N';
}

function makeScriptedJumpRunPolicy() {
  // Hold jump button A for the full ascent (Input.update() computes justPressed
  // one tick AFTER Player.update(), so we must keep A pressed through tick t+1
  // and throughout the upward arc to avoid vyAirbrake).
  let jumpHoldTicks = 0;
  let releaseCooldown = 0;
  let lastX = null;
  let lastZ = null;
  let stuckTicks = 0;
  let targetIndex = -1;
  let targetAge = 0;

  return (state) => {
    const px = state.x + state.w * 0.5;
    const pz = state.z + state.d * 0.5;

    if (lastX !== null && Math.hypot(px - lastX, pz - lastZ) < 0.01 && state.grounded) {
      stuckTicks += 1;
    } else {
      stuckTicks = 0;
    }
    lastX = px;
    lastZ = pz;

    let targetX = (GOAL_ZONE.xMin + GOAL_ZONE.xMax) * 0.5;
    let targetZ = (GOAL_ZONE.zMin + GOAL_ZONE.zMax) * 0.5;

    // Pick a reachable coin first (prefer coins within jump reach of floor or current y)
    const active = state.activeCoins;
    if (active.length > 0) {
      const stillExists = active.find((c) => c.index === targetIndex);
      if (!stillExists || targetAge > 180) {
        let best = null;
        let bestCost = Infinity;
        for (const c of active) {
          const horiz = Math.hypot((c.x + 0.5) - px, (c.z + 0.5) - pz);
          // Favor coins whose y is closer to or below the player's current jump ceiling
          const dyAbove = Math.max(0, state.y - c.y);
          const cost = horiz + dyAbove * 2.2;
          if (cost < bestCost) {
            bestCost = cost;
            best = c;
          }
        }
        targetIndex = best ? best.index : -1;
        targetAge = 0;
      }
      const chosen = active.find((c) => c.index === targetIndex);
      if (chosen) {
        targetX = chosen.x + 0.5;
        targetZ = chosen.z + 0.5;
        targetAge += 1;
      }
    }

    const dx = targetX - px;
    const dz = targetZ - pz;

    let token = '';
    if (dx > 0.15) token += 'R';
    else if (dx < -0.15) token += 'L';
    if (dz > 0.15) token += 'U';
    else if (dz < -0.15) token += 'D';

    // Handle jump button state machine respecting upstream 1-tick justPressed lag
    let holdA = false;
    if (jumpHoldTicks > 0) {
      holdA = true;
      jumpHoldTicks -= 1;
      if (jumpHoldTicks === 0) releaseCooldown = 2;
    } else if (releaseCooldown > 0) {
      holdA = false;
      releaseCooldown -= 1;
    } else if (state.grounded) {
      // Jump on arrival near target, when stuck against a platform, or on a steady hop cadence
      const dist = Math.hypot(dx, dz);
      if (dist < 4.5 || stuckTicks >= 3 || (state.tick % 24 === 0)) {
        holdA = true;
        jumpHoldTicks = 22; // hold through justPressed tick + full ascent
      }
    }

    if (holdA) token += 'A';
    return token || 'N';
  };
}

async function runEpisode(seed, makePolicy) {
  const env = await createRetro3DEnv(seed);
  const policy = makePolicy();
  const actions = [];
  let state = env.getState();

  for (let t = 0; t < MAX_TICKS; t++) {
    const action = policy(state);
    actions.push(action);
    state = env.step(action);
    if (state.solved || state.fellOutOfBounds) {
      break;
    }
  }

  return {
    seed,
    spawn: env.spawn,
    actions,
    finalState: state,
    determinismHash: env.getTraceHash(),
    groundedTicks: env.getGroundedTicks(),
  };
}

function buildReplay({ agentId, run, verifiedDoubleRun, notes }) {
  const s = run.finalState;
  const finalScore = s.coinsCollected * 100 + (s.reachedGoal ? 500 : 0);
  return {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: PINNED_SHA,
    level_id: LEVEL_ID,
    rng_seed: run.seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: run.actions,
    final_score: finalScore,
    frames_or_moves: s.tick,
    metric_label: 'score (100/coin + 500 goal)',
    higher_is_better: true,
    determinism_hash: run.determinismHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: verifiedDoubleRun,
    notes,
    extra: {
      solved: s.solved,
      target_rule: `reached_goal && coins >= ${TARGET_COINS}/${TOTAL_COINS} && !oob && ticks <= ${MAX_TICKS}`,
      coins_collected: s.coinsCollected,
      total_coins: TOTAL_COINS,
      target_coins: TARGET_COINS,
      reached_goal: s.reachedGoal,
      first_goal_tick: s.firstGoalTick,
      fell_out_of_bounds: s.fellOutOfBounds,
      max_altitude_y: Number(s.maxAltitudeY.toFixed(4)),
      final_pos: {
        x: Number(s.x.toFixed(4)),
        y: Number(s.y.toFixed(4)),
        z: Number(s.z.toFixed(4)),
      },
      spawn_pos: run.spawn,
      dist_to_goal: Number(s.distToGoal.toFixed(4)),
      grounded_ticks: run.groundedTicks,
      goal_zone: GOAL_ZONE,
    },
  };
}

async function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  // 1) baseline_noop on seed=42 (double-run verified)
  const noopRun1 = await runEpisode(42, makeBaselineNoopPolicy);
  const noopRun2 = await runEpisode(42, makeBaselineNoopPolicy);
  if (noopRun1.determinismHash !== noopRun2.determinismHash) {
    throw new Error(`baseline_noop determinism mismatch: ${noopRun1.determinismHash} !== ${noopRun2.determinismHash}`);
  }

  // 2) scripted_jump_run on seed=42 (double-run verified)
  const agentRun1 = await runEpisode(42, makeScriptedJumpRunPolicy);
  const agentRun2 = await runEpisode(42, makeScriptedJumpRunPolicy);
  if (agentRun1.determinismHash !== agentRun2.determinismHash) {
    throw new Error(`scripted_jump_run determinism mismatch: ${agentRun1.determinismHash} !== ${agentRun2.determinismHash}`);
  }

  // 3) seed=99 divergence check
  const agentSeed99 = await runEpisode(99, makeScriptedJumpRunPolicy);
  const seedDiverged = agentRun1.determinismHash !== agentSeed99.determinismHash;

  const noopReplay = buildReplay({
    agentId: 'baseline_noop',
    run: noopRun1,
    verifiedDoubleRun: true,
    notes: 'Idle baseline on seed=42 (double-run SHA-256 verified).',
  });
  const agentReplay = buildReplay({
    agentId: 'scripted_jump_run',
    run: agentRun1,
    verifiedDoubleRun: true,
    notes: 'Lightweight greedy coin-chasing jump/run agent respecting 1-tick Input.update justPressed lag on seed=42 (double-run SHA-256 verified).',
  });

  const noopPath = path.join(RUNS_DIR, 'ext_retro_3d_baseline_noop_seed42.json');
  const agentPath = path.join(RUNS_DIR, 'ext_retro_3d_scripted_jump_run_seed42.json');
  fs.writeFileSync(noopPath, JSON.stringify(noopReplay, null, 2) + '\n', 'utf8');
  fs.writeFileSync(agentPath, JSON.stringify(agentReplay, null, 2) + '\n', 'utf8');

  const summary = {
    game_id: GAME_ID,
    commit_sha: PINNED_SHA,
    level_id: LEVEL_ID,
    tick_rate_hz: TICK_RATE_HZ,
    max_ticks: MAX_TICKS,
    target_coins: TARGET_COINS,
    total_coins: TOTAL_COINS,
    seed_divergence_check: {
      seed_a: 42,
      seed_b: 99,
      hash_a: agentRun1.determinismHash,
      hash_b: agentSeed99.determinismHash,
      spawn_a: agentRun1.spawn,
      spawn_b: agentSeed99.spawn,
      coins_a: agentRun1.finalState.coinsCollected,
      coins_b: agentSeed99.finalState.coinsCollected,
      diverged: seedDiverged,
    },
    runs: {
      baseline_noop_seed42: {
        file: 'submissions/runs/ext_retro_3d_baseline_noop_seed42.json',
        solved: noopRun1.finalState.solved,
        final_score: noopReplay.final_score,
        coins_collected: noopRun1.finalState.coinsCollected,
        reached_goal: noopRun1.finalState.reachedGoal,
        ticks: noopRun1.finalState.tick,
        determinism_hash: noopRun1.determinismHash,
        double_run_verified: true,
      },
      scripted_jump_run_seed42: {
        file: 'submissions/runs/ext_retro_3d_scripted_jump_run_seed42.json',
        solved: agentRun1.finalState.solved,
        final_score: agentReplay.final_score,
        coins_collected: agentRun1.finalState.coinsCollected,
        reached_goal: agentRun1.finalState.reachedGoal,
        first_goal_tick: agentRun1.finalState.firstGoalTick,
        max_altitude_y: Number(agentRun1.finalState.maxAltitudeY.toFixed(4)),
        ticks: agentRun1.finalState.tick,
        determinism_hash: agentRun1.determinismHash,
        double_run_verified: true,
      },
    },
  };
  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + '\n', 'utf8');

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
