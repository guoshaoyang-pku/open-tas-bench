'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  UPSTREAM_REPO,
  PINNED_SHA,
  GAME_ID,
  TICK_RATE_HZ,
  replayActions,
  computeDeterminismHash,
} = require('./adapter');
const {
  runBaselineNoop,
  runBaselineLookahead,
  runTasMpcTrajopt,
} = require('./solver');

const ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(ROOT, 'submissions', 'runs');
const SUMMARY_PATH = path.join(__dirname, 'summary.json');
const SEED = 42;
const VERIFIED_AT = new Date().toISOString();

function verifyAndSave({ trackId, agentId, actions, notes = '', extra = {} }) {
  const run1 = replayActions(trackId, SEED, actions);
  const run2 = replayActions(trackId, SEED, actions);

  const hash1 = computeDeterminismHash({
    gameId: GAME_ID,
    commitSha: PINNED_SHA,
    levelId: trackId,
    seed: SEED,
    actions,
    finalState: run1,
  });
  const hash2 = computeDeterminismHash({
    gameId: GAME_ID,
    commitSha: PINNED_SHA,
    levelId: trackId,
    seed: SEED,
    actions,
    finalState: run2,
  });

  if (hash1 !== hash2) {
    throw new Error(`Determinism mismatch for ${trackId} / ${agentId}: ${hash1} !== ${hash2}`);
  }

  const finalScore = run1.lapCompleted
    ? Number((run1.lapTick / TICK_RATE_HZ).toFixed(4))
    : Number((999.0 + Math.max(0, 1 - run1.cumulativeProgress / 5000)).toFixed(4));

  const record = {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: PINNED_SHA,
    level_id: trackId,
    rng_seed: SEED,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: finalScore,
    frames_or_moves: actions.length,
    metric_label: 'lap_time_s',
    higher_is_better: false,
    determinism_hash: hash1,
    agent_id: agentId,
    verified_at: VERIFIED_AT,
    verified_double_run: true,
    notes,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      preset_id: run1.presetId,
      lap_completed: run1.lapCompleted,
      lap_tick: run1.lapTick,
      lap_time_s: run1.lapTimeS !== null ? Number(run1.lapTimeS.toFixed(4)) : null,
      crashes: run1.crashes,
      wall_hits: run1.wallHits,
      tree_hits: run1.treeHits,
      barrier_hits: run1.barrierHits,
      cone_hits: run1.coneHits,
      off_track_ticks: run1.offTrackTicks,
      drift_ticks: run1.driftTicks,
      max_speed_px_s: Number(run1.maxSpeed.toFixed(2)),
      avg_speed_px_s: Number(run1.avgSpeed.toFixed(2)),
      max_slip_angle_deg: Number((run1.maxSlipAngle * 180 / Math.PI).toFixed(2)),
      distance_traveled_px: Number(run1.distanceTraveled.toFixed(2)),
      sector_reached: run1.sector,
      final_x: Number(run1.x.toFixed(3)),
      final_y: Number(run1.y.toFixed(3)),
      ...extra,
    },
  };

  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const filename = `${GAME_ID}_${trackId}_${agentId}_seed${SEED}.json`;
  const outPath = path.join(RUNS_DIR, filename);
  fs.writeFileSync(outPath, JSON.stringify(record, null, 2) + '\n');

  return {
    filename,
    trackId,
    agentId,
    lapCompleted: run1.lapCompleted,
    lapTick: run1.lapTick,
    lapTimeS: run1.lapTimeS,
    ticks: actions.length,
    crashes: run1.crashes,
    offTrackTicks: run1.offTrackTicks,
    driftTicks: run1.driftTicks,
    maxSpeed: Number(run1.maxSpeed.toFixed(2)),
    avgSpeed: Number(run1.avgSpeed.toFixed(2)),
    maxSlipAngleDeg: Number((run1.maxSlipAngle * 180 / Math.PI).toFixed(2)),
    determinismHash: hash1,
    verifiedDoubleRun: true,
    finalScore,
    extra,
  };
}

function main() {
  const tracks = ['demo_gp_circuit', 'arena_oval_circuit'];
  const results = [];

  for (const trackId of tracks) {
    console.log(`\n=== TRACK: ${trackId} ===`);
    const noop = runBaselineNoop(trackId, SEED);
    results.push(verifyAndSave({
      trackId,
      agentId: 'baseline_noop',
      actions: noop.actions,
      notes: 'Full throttle, zero steering baseline.',
    }));

    const lookahead = runBaselineLookahead(trackId, SEED);
    results.push(verifyAndSave({
      trackId,
      agentId: 'baseline_lookahead',
      actions: lookahead.actions,
      notes: 'Simple pure-pursuit centerline follower (full throttle, P-controller).',
    }));

    const tas = runTasMpcTrajopt(trackId, SEED);
    results.push(verifyAndSave({
      trackId,
      agentId: 'tas_mpc_trajopt',
      actions: tas.actions,
      notes: `Receding-horizon MPC (${tas.mpcSeedName}) + 4x800-iter multi-restart windowed trajectory optimization for fastest 0-crash clean lap.`,
      extra: {
        mpc_seed_name: tas.mpcSeedName,
        mpc_initial_lap_tick: tas.mpcState.lapTick,
        mpc_initial_lap_time_s: tas.mpcState.lapTimeS !== null ? Number(tas.mpcState.lapTimeS.toFixed(4)) : null,
      },
    }));
  }

  const summary = {
    game_id: GAME_ID,
    upstream_repo: UPSTREAM_REPO,
    commit_sha: PINNED_SHA,
    tick_rate_hz: TICK_RATE_HZ,
    seed: SEED,
    verified_at: VERIFIED_AT,
    results,
  };
  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + '\n');

  console.log('\n=== SUMMARY ===');
  for (const r of results) {
    console.log(`${r.trackId} | ${r.agentId} | lap=${r.lapCompleted} | ticks=${r.ticks} | time=${r.lapTimeS !== null ? r.lapTimeS.toFixed(4) + 's' : 'DNF'} | crashes=${r.crashes} | offTrack=${r.offTrackTicks} | driftTicks=${r.driftTicks} | maxSpd=${r.maxSpeed} | avgSpd=${r.avgSpeed} | hash=${r.determinismHash.slice(0, 22)}...`);
  }
}

main();
