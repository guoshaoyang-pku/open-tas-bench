'use strict';

/**
 * Generates and double-run SHA-256 verifies headless replays for ext_xx142_b2exe.
 *
 * Outputs (strictly under submissions/runs/):
 *   - submissions/runs/ext_xx142_b2exe_l0_baseline_noop_seed0.json
 *   - submissions/runs/ext_xx142_b2exe_l0_ghost_solver_seed0.json
 */

const fs = require('node:fs');
const path = require('node:path');
const { createAdapter, replayActions } = require('./adapter');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');

function assertDoubleRun(name, actions, options) {
  const r1 = replayActions(actions, options);
  const r2 = replayActions(actions, options);
  if (r1.hash !== r2.hash) {
    throw new Error(`Determinism mismatch for ${name}: run1=${r1.hash} vs run2=${r2.hash}`);
  }
  return r1;
}

function buildBaselineNoopActions() {
  // 261 ticks = settings_timeToDie (13s) * settings_tps (20 Hz) + 1 death trigger tick.
  // Player stands idle at start until the antivirus kills them at currentTick === 260.
  return Array(261).fill('N');
}

function buildL0GhostSolverActions() {
  const adapter = createAdapter({ levelIndex: 0, autoStart: true });
  const actions = [];

  const pushStep = (token) => {
    actions.push(token);
    return adapter.step(token);
  };

  // Loop 1: Walk straight UP from start (448, 736) to switch 0 (448, 480).
  // Speed is 5 px/tick -> 256 / 5 = 51.2 -> 52 ticks lands at (448, 476).
  while (adapter.getRawSnapshot().player.y > 480) {
    pushStep('U');
  }

  // Stand on momentary switch 0 so the recorded Ghost 0 holds door1 open long
  // enough for Loop 2 to sprint past y=480 -> door1 (y=288) -> end (y=224).
  for (let i = 0; i < 65; i++) {
    pushStep('N');
  }

  // Trigger kill -9 ('back') to rewind and push Loop 1 history into ghosts[]!
  pushStep('B');

  // Step through STATE_DEAD rewind until STATE_FADEIN
  while (adapter.getRawSnapshot().state === 3) {
    pushStep('N');
  }

  // Step through STATE_FADEIN until fadeTimer <= 0, then press any key ('S') to play
  while (adapter.getRawSnapshot().state === 1 && adapter.getRawSnapshot().fadeTimer > 0) {
    pushStep('N');
  }
  pushStep('S');

  // Loop 2: Ghost 0 replays Loop 1 history in lockstep.
  // Sprint UP all the way through switch 0 -> open door1 -> end (448, 224).
  const safetyLimit = 300;
  let steps = 0;
  while (
    !adapter.getRawSnapshot().levelCompleted &&
    adapter.getRawSnapshot().state === 2 &&
    steps < safetyLimit
  ) {
    pushStep('U');
    steps += 1;
  }

  const finalSnap = adapter.getSnapshot();
  if (!finalSnap.level_completed || finalSnap.levels_completed < 1) {
    throw new Error(
      `Expected Level 0 completion in ghost solver, got snapshot: ${JSON.stringify(finalSnap)}`
    );
  }
  if (finalSnap.max_ghosts_active < 1) {
    throw new Error('Expected at least 1 active Ghost spawned during solver run');
  }

  return actions;
}

function writeSubmission(filename, payload) {
  const outPath = path.join(RUNS_DIR, filename);
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  return outPath;
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const verifiedAt = new Date().toISOString();

  // 1) Baseline noop (260 ticks, full 13s loop, 0 levels completed)
  const baselineActions = buildBaselineNoopActions();
  const baselineRes = assertDoubleRun('baseline_noop', baselineActions, {
    levelIndex: 0,
    autoStart: true,
  });

  const baselineFile = 'ext_xx142_b2exe_l0_baseline_noop_seed0.json';
  const baselinePayload = {
    schema_version: '1.0',
    game_id: 'ext_xx142_b2exe',
    commit_sha: baselineRes.commitSha,
    level_id: 'l0',
    rng_seed: 0,
    tick_rate_hz: baselineRes.tickRateHz,
    actions: baselineActions,
    final_score: baselineRes.snapshot.levels_completed,
    frames_or_moves: baselineActions.length,
    metric_label: 'levels_completed',
    higher_is_better: true,
    determinism_hash: baselineRes.hash,
    agent_id: 'baseline_noop',
    verified_at: verifiedAt,
    verified_double_run: true,
    notes:
      'No-op baseline on js13kGames/xx142-b2exe Level 0 at settings_tps=20 Hz for 261 ticks (full 13s antivirus timer plus death trigger tick). RNG-free.',
    extra: {
      state_name: baselineRes.snapshot.state_name,
      player_pos: [baselineRes.snapshot.player.x, baselineRes.snapshot.player.y],
      rewinds_triggered: baselineRes.snapshot.rewinds_triggered,
      max_ghosts_active: baselineRes.snapshot.max_ghosts_active,
      ghost_history_log: baselineRes.ghostHistoryLog,
      doors: baselineRes.snapshot.doors,
      switches: baselineRes.snapshot.switches,
      sound_events: baselineRes.snapshot.sound_events,
      math_random_calls: baselineRes.snapshot.math_random_calls,
      seed_sensitive: false,
    },
  };
  writeSubmission(baselineFile, baselinePayload);

  // 2) Scripted Ghost solver (uses built-in Ghost replay history to clear Level 0)
  const solverActions = buildL0GhostSolverActions();
  const solverRes = assertDoubleRun('ghost_solver_l0', solverActions, {
    levelIndex: 0,
    autoStart: true,
  });

  const solverFile = 'ext_xx142_b2exe_l0_ghost_solver_seed0.json';
  const solverPayload = {
    schema_version: '1.0',
    game_id: 'ext_xx142_b2exe',
    commit_sha: solverRes.commitSha,
    level_id: 'l0',
    rng_seed: 0,
    tick_rate_hz: solverRes.tickRateHz,
    actions: solverActions,
    final_score: solverRes.snapshot.levels_completed,
    frames_or_moves: solverActions.length,
    metric_label: 'levels_completed',
    higher_is_better: true,
    determinism_hash: solverRes.hash,
    agent_id: 'scripted_ghost_solver',
    verified_at: verifiedAt,
    verified_double_run: true,
    notes:
      'Scripted 2-loop Ghost-assisted solver clearing js13kGames/xx142-b2exe Level 0 at settings_tps=20 Hz. Loop 1 holds momentary switch 0 and kills itself (B) to record Ghost 0; Loop 2 runs straight through open door1 to the exit.',
    extra: {
      state_name: solverRes.snapshot.state_name,
      level_completed: solverRes.snapshot.level_completed,
      player_pos: [solverRes.snapshot.player.x, solverRes.snapshot.player.y],
      rewinds_triggered: solverRes.snapshot.rewinds_triggered,
      max_ghosts_active: solverRes.snapshot.max_ghosts_active,
      ghosts_at_end: solverRes.snapshot.ghosts,
      ghost_history_log: solverRes.ghostHistoryLog,
      doors: solverRes.snapshot.doors,
      switches: solverRes.snapshot.switches,
      sound_events: solverRes.snapshot.sound_events,
      math_random_calls: solverRes.snapshot.math_random_calls,
      seed_sensitive: false,
    },
  };
  writeSubmission(solverFile, solverPayload);

  console.log('Double-run SHA-256 verification PASSED:');
  console.log(
    `  1) ${baselineFile}: ticks=${baselineActions.length}, score=${baselinePayload.final_score}, state=${baselineRes.snapshot.state_name}, rewinds=${baselineRes.snapshot.rewinds_triggered}, hash=${baselineRes.hash}`
  );
  console.log(
    `  2) ${solverFile}: ticks=${solverActions.length}, score=${solverPayload.final_score}, state=${solverRes.snapshot.state_name}, rewinds=${solverRes.snapshot.rewinds_triggered}, maxGhosts=${solverRes.snapshot.max_ghosts_active}, hash=${solverRes.hash}`
  );
}

if (require.main === module) {
  main();
}
