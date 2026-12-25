'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  PINNED_SHA,
  TICK_RATE_HZ,
  encodeAction,
  createRacerEnv,
} = require('./adapter');

const ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(ROOT, 'submissions', 'runs');
const LEVEL_ID = 'v4_final_lap1';
const SEED = 42;
const MAX_FRAMES = 18000; // 300s safety cap at 60 Hz

function baselinePolicy() {
  return 'U';
}

function makeApexSteerPolicy(env) {
  const ctx = env.context;
  const playerW = ctx.SPRITES.PLAYER_STRAIGHT.w * ctx.SPRITES.SCALE;

  return function policy() {
    const state = env.getState();
    const segs = ctx.segments;
    const nSegs = segs.length;
    const playerSegIdx = state.segmentIndex;
    const speedPercent = state.speed / state.maxSpeed;
    const dx = env.fixedDt * 2 * speedPercent;
    const centrifugalDrift = -(dx * speedPercent * state.curve * ctx.centrifugal);

    // Look ahead for cars that are slower or nearly overlapping ahead
    const lookaheadSegs = Math.max(12, Math.min(55, Math.ceil(18 + speedPercent * 35)));
    const blockedRanges = [];

    for (let k = 0; k < lookaheadSegs; k += 1) {
      const seg = segs[(playerSegIdx + k) % nSegs];
      if (!seg.cars || seg.cars.length === 0) continue;
      for (const car of seg.cars) {
        if (car.speed >= state.speed * 1.05 && k > 6) continue;
        const carW = car.sprite.w * ctx.SPRITES.SCALE;
        const halfClear = (playerW + carW) * 0.48 + 0.08;
        const weight = 1 / Math.max(1, k);
        blockedRanges.push({
          min: car.offset - halfClear,
          max: car.offset + halfClear,
          center: car.offset,
          k,
          weight,
        });
      }
    }

    // Small apex bias toward the inside of upcoming curves when clear
    let apexCurve = 0;
    for (let k = 0; k < 12; k += 1) {
      apexCurve += segs[(playerSegIdx + k) % nSegs].curve;
    }
    apexCurve /= 12;
    const apexTarget = Math.max(-0.55, Math.min(0.55, apexCurve * 0.1));

    // Score candidate lanes inside safe on-road margin [-0.82, 0.82]
    const candidates = [-0.82, -0.6, -0.35, -0.1, 0.1, 0.35, 0.6, 0.82];
    let bestX = apexTarget;
    let bestCost = Infinity;

    for (const cand of candidates) {
      let cost = Math.abs(cand - apexTarget) * 0.25 + Math.abs(cand - state.playerX) * 0.3;
      // Avoid hugging the outer edge against centrifugal drift
      if (state.curve > 0 && cand < -0.65) cost += 0.35;
      if (state.curve < 0 && cand > 0.65) cost += 0.35;

      for (const b of blockedRanges) {
        if (cand >= b.min && cand <= b.max) {
          cost += 50 * b.weight + (b.k <= 12 ? 120 : 10);
        } else {
          const dist = Math.min(Math.abs(cand - b.min), Math.abs(cand - b.max));
          if (dist < 0.2) {
            cost += (0.2 - dist) * 15 * b.weight;
          }
        }
      }

      if (cost < bestCost) {
        bestCost = cost;
        bestX = cand;
      }
    }

    // Predict next X with no steer and pick L/R to track bestX
    const predictedX = state.playerX + centrifugalDrift;
    const err = bestX - predictedX;
    const deadband = Math.max(0.015, dx * 0.45);

    let action = 'U';
    if (err < -deadband) {
      action = 'UL';
    } else if (err > deadband) {
      action = 'UR';
    }
    return action;
  };
}

function runAgent({ agentId, makePolicy, seed = SEED, maxFrames = MAX_FRAMES }) {
  const env = createRacerEnv({ seed });
  const policy = makePolicy(env);
  const actions = [];
  let state = env.getState();

  while (state.frame < maxFrames) {
    const rawAction = policy(state, env);
    const code = encodeAction(rawAction);
    actions.push(code);
    state = env.step(code);
    if (state.lastLapTime !== null) {
      break;
    }
  }

  const hash = env.getDeterminismHash();
  return {
    agentId,
    actions,
    state,
    hash,
    completedLap: state.lastLapTime !== null,
  };
}

function verifyReplay({ actions, seed = SEED }) {
  const env = createRacerEnv({ seed });
  let state = env.getState();
  for (const code of actions) {
    state = env.step(code);
  }
  const hash = env.getDeterminismHash();
  return { state, hash };
}

function buildCanonicalRecord({
  agentId,
  runResult,
  verifyResult,
  notes,
  filename,
}) {
  const s = runResult.state;
  const lapTime = s.lastLapTime !== null ? Number(s.lastLapTime.toFixed(6)) : Number((s.frame / TICK_RATE_HZ).toFixed(6));
  const avgSpeed = s.frame > 0 ? Number((s.cumulativeDistance / (s.frame / TICK_RATE_HZ)).toFixed(3)) : 0;

  return {
    schema_version: '1.0',
    game_id: 'javascript-racer',
    commit_sha: PINNED_SHA,
    level_id: LEVEL_ID,
    rng_seed: SEED,
    tick_rate_hz: TICK_RATE_HZ,
    actions: runResult.actions,
    final_score: lapTime,
    frames_or_moves: s.frame,
    metric_label: 'lap_time_s',
    higher_is_better: false,
    determinism_hash: runResult.hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: runResult.hash === verifyResult.hash,
    notes,
    extra: {
      repo_url: 'https://github.com/jakesgordon/javascript-racer',
      license: 'MIT',
      variant: 'v4.final.html',
      dt_s: 1 / TICK_RATE_HZ,
      completed_lap: runResult.completedLap,
      lap_time_s: lapTime,
      final_position: Number(s.position.toFixed(6)),
      final_player_x: Number(s.playerX.toFixed(6)),
      final_speed: Number(s.speed.toFixed(6)),
      track_length: s.trackLength,
      segment_count: s.segmentCount,
      cumulative_distance: Number(s.cumulativeDistance.toFixed(3)),
      avg_speed: avgSpeed,
      off_road_frames: s.offRoadFrames,
      off_road_pct: Number(((s.offRoadFrames / Math.max(1, s.frame)) * 100).toFixed(2)),
      car_collision_frames: s.carCollisionFrames,
      sprite_collision_frames: s.spriteCollisionFrames,
      double_run_hash_run1: runResult.hash,
      double_run_hash_run2: verifyResult.hash,
      run_file: `submissions/runs/${filename}`,
    },
  };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  const specs = [
    {
      agentId: 'hold_up_baseline',
      filename: 'ext_racer_v4_lap1_baseline_hold_up_seed42.json',
      makePolicy: () => baselinePolicy,
      notes: 'Headless Node.js vm baseline holding accelerate (keyFaster=true) with no steering over v4.final.html lap 1 at fixed dt=1/60s.',
    },
    {
      agentId: 'apex_steer_solver',
      filename: 'ext_racer_v4_lap1_apex_steer_solver_seed42.json',
      makePolicy: (env) => makeApexSteerPolicy(env),
      notes: 'Headless Node.js vm steering/apex + traffic-avoidance lookahead solver over v4.final.html lap 1 at fixed dt=1/60s.',
    },
  ];

  const summary = [];
  for (const spec of specs) {
    const run1 = runAgent({
      agentId: spec.agentId,
      makePolicy: spec.makePolicy,
      seed: SEED,
    });
    const run2 = verifyReplay({ actions: run1.actions, seed: SEED });

    if (run1.hash !== run2.hash) {
      throw new Error(`Non-deterministic replay detected for ${spec.agentId}: ${run1.hash} !== ${run2.hash}`);
    }

    const record = buildCanonicalRecord({
      agentId: spec.agentId,
      runResult: run1,
      verifyResult: run2,
      notes: spec.notes,
      filename: spec.filename,
    });

    const outPath = path.join(RUNS_DIR, spec.filename);
    fs.writeFileSync(outPath, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
    summary.push({
      agent_id: record.agent_id,
      file: outPath,
      completed_lap: record.extra.completed_lap,
      frames: record.frames_or_moves,
      lap_time_s: record.final_score,
      off_road_pct: record.extra.off_road_pct,
      car_collision_frames: record.extra.car_collision_frames,
      sprite_collision_frames: record.extra.sprite_collision_frames,
      avg_speed: record.extra.avg_speed,
      determinism_hash: record.determinism_hash,
      verified_double_run: record.verified_double_run,
    });
  }

  console.log(JSON.stringify(summary, null, 2));
}

main();
