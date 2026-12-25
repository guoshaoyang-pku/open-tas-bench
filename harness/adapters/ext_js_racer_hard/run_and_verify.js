'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {
  PINNED_SHA,
  TICK_RATE_HZ,
  FIXED_DT,
  encodeAction,
  createRacerEnv,
} = require('../ext_racer/adapter');

const ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(ROOT, 'submissions', 'runs');
const SUMMARY_PATH = path.join(__dirname, 'summary.json');

const GAME_ID = 'ext_js_racer_hard';
const LEVEL_ID = 'v4_final_lap1_flawless_116s';
const SEED = 42;
const MAX_FRAMES = 9000; // 150.0s hard budget at 60 Hz

// Strict hard clear criteria (theoretical instant-max-speed floor is 1,341,000 / 12,000 = 111.75s)
const TARGET_LAP_TIME_S = 116.0;
const TARGET_AVG_SPEED = 11500;
const MAX_OFF_ROAD_FRAMES = 0;
const MAX_CAR_COLLISION_FRAMES = 0;
const MAX_SPRITE_COLLISION_FRAMES = 0;

function sha256OfActions(actions) {
  return `sha256:${crypto.createHash('sha256').update(JSON.stringify(actions)).digest('hex')}`;
}

function baselineNoopPolicy() {
  // Throttle only, zero steering
  return 'U';
}

function makeScriptedLookaheadPolicy(env) {
  const ctx = env.context;
  const playerW = ctx.SPRITES.PLAYER_STRAIGHT.w * ctx.SPRITES.SCALE;

  return function policy(state) {
    const segs = ctx.segments;
    const nSegs = segs.length;
    const playerSegIdx = state.segmentIndex;
    const speedPercent = state.speed / state.maxSpeed;
    const dx = env.fixedDt * 2 * speedPercent;
    const centrifugalDrift = -(dx * speedPercent * state.curve * ctx.centrifugal);

    // Look ahead for slower or overlapping traffic cars
    const lookaheadSegs = Math.max(14, Math.min(60, Math.ceil(20 + speedPercent * 36)));
    const blockedRanges = [];
    for (let k = 0; k < lookaheadSegs; k += 1) {
      const seg = segs[(playerSegIdx + k) % nSegs];
      if (!seg.cars || seg.cars.length === 0) continue;
      for (const car of seg.cars) {
        if (car.speed >= state.speed * 1.05 && k > 8) continue;
        const carW = car.sprite.w * ctx.SPRITES.SCALE;
        const halfClear = (playerW + carW) * 0.5 + 0.09;
        blockedRanges.push({
          min: car.offset - halfClear,
          max: car.offset + halfClear,
          k,
          weight: 1 / Math.max(1, k),
        });
      }
    }

    // Light inside-apex bias for upcoming curves
    let apexCurve = 0;
    for (let k = 0; k < 14; k += 1) {
      apexCurve += segs[(playerSegIdx + k) % nSegs].curve;
    }
    apexCurve /= 14;
    const apexTarget = Math.max(-0.5, Math.min(0.5, apexCurve * 0.09));

    // Score candidate lanes safely inside road boundaries [-0.85, 0.85]
    const candidates = [-0.85, -0.62, -0.38, -0.14, 0.14, 0.38, 0.62, 0.85];
    let bestX = apexTarget;
    let bestCost = Infinity;

    for (const cand of candidates) {
      let cost = Math.abs(cand - apexTarget) * 0.25 + Math.abs(cand - state.playerX) * 0.28;
      if (state.curve > 0 && cand < -0.65) cost += 0.45;
      if (state.curve < 0 && cand > 0.65) cost += 0.45;

      for (const b of blockedRanges) {
        if (cand >= b.min && cand <= b.max) {
          cost += 60 * b.weight + (b.k <= 14 ? 140 : 12);
        } else {
          const dist = Math.min(Math.abs(cand - b.min), Math.abs(cand - b.max));
          if (dist < 0.22) {
            cost += (0.22 - dist) * 18 * b.weight;
          }
        }
      }

      if (cost < bestCost) {
        bestCost = cost;
        bestX = cand;
      }
    }

    const predictedX = state.playerX + centrifugalDrift;
    const err = bestX - predictedX;
    const deadband = Math.max(0.014, dx * 0.42);

    if (err < -deadband) return 'UL';
    if (err > deadband) return 'UR';
    return 'U';
  };
}

function evaluateCriteria(state, completedLap) {
  const timeS = completedLap && state.lastLapTime !== null
    ? state.lastLapTime
    : state.frame / TICK_RATE_HZ;
  const avgSpeed = state.frame > 0 ? state.cumulativeDistance / (state.frame / TICK_RATE_HZ) : 0;

  const failedCriteria = [];
  if (!completedLap) failedCriteria.push('lap_not_completed');
  if (!completedLap || timeS > TARGET_LAP_TIME_S) {
    failedCriteria.push(`lap_time_gt_${TARGET_LAP_TIME_S.toFixed(1)}s`);
  }
  if (avgSpeed < TARGET_AVG_SPEED) {
    failedCriteria.push(`avg_speed_lt_${TARGET_AVG_SPEED}`);
  }
  if (state.offRoadFrames > MAX_OFF_ROAD_FRAMES) {
    failedCriteria.push(`off_road_frames_${state.offRoadFrames}_gt_${MAX_OFF_ROAD_FRAMES}`);
  }
  if (state.carCollisionFrames > MAX_CAR_COLLISION_FRAMES) {
    failedCriteria.push(`car_collision_frames_${state.carCollisionFrames}_gt_${MAX_CAR_COLLISION_FRAMES}`);
  }
  if (state.spriteCollisionFrames > MAX_SPRITE_COLLISION_FRAMES) {
    failedCriteria.push(`sprite_collision_frames_${state.spriteCollisionFrames}_gt_${MAX_SPRITE_COLLISION_FRAMES}`);
  }

  return {
    solved: failedCriteria.length === 0,
    failedCriteria,
    lapTimeS: Number(timeS.toFixed(6)),
    avgSpeed: Number(avgSpeed.toFixed(3)),
  };
}

function runAgent({ agentId, makePolicy, seed = SEED, maxFrames = MAX_FRAMES }) {
  const t0 = Date.now();
  const env = createRacerEnv({ seed });
  const policy = makePolicy(env);
  const actions = [];
  let state = env.getState();

  while (state.frame < maxFrames) {
    const code = encodeAction(policy(state, env));
    actions.push(code);
    state = env.step(code);
    if (state.lastLapTime !== null) break;
  }

  const completedLap = state.lastLapTime !== null;
  const evaluation = evaluateCriteria(state, completedLap);
  const hash = env.getDeterminismHash();
  const actionsSha = sha256OfActions(actions);
  const elapsedSec = Number(((Date.now() - t0) / 1000).toFixed(4));

  return {
    agentId,
    actions,
    actionsSha,
    state,
    completedLap,
    evaluation,
    hash,
    elapsedSec,
  };
}

function verifyReplay({ actions, seed = SEED }) {
  const env = createRacerEnv({ seed });
  let state = env.getState();
  for (const code of actions) {
    state = env.step(code);
  }
  return {
    state,
    hash: env.getDeterminismHash(),
  };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  const specs = [
    {
      agentId: 'baseline_noop',
      agentTier: 'baseline',
      filename: 'ext_js_racer_hard_baseline_noop_seed42.json',
      makePolicy: () => baselineNoopPolicy,
      notes: 'Throttle-only baseline (no steering) on v4.final.html under strict <=116.0s zero-off-road zero-crash time-trial threshold.',
    },
    {
      agentId: 'scripted_lookahead_driver',
      agentTier: 'scripted',
      filename: 'ext_js_racer_hard_scripted_lookahead_driver_seed42.json',
      makePolicy: (env) => makeScriptedLookaheadPolicy(env),
      notes: 'Lightweight scripted steering/lookahead driver (centrifugal compensation + apex bias + traffic avoidance) on v4.final.html under strict <=116.0s zero-off-road zero-crash threshold.',
    },
  ];

  const runSummaries = [];

  for (const spec of specs) {
    const run1 = runAgent({
      agentId: spec.agentId,
      makePolicy: spec.makePolicy,
      seed: SEED,
      maxFrames: MAX_FRAMES,
    });
    const run2 = verifyReplay({ actions: run1.actions, seed: SEED });

    if (run1.hash !== run2.hash) {
      throw new Error(`Non-deterministic replay for ${spec.agentId}: ${run1.hash} !== ${run2.hash}`);
    }

    const s = run1.state;
    const ev = run1.evaluation;
    const progressPct = Number(((s.cumulativeDistance / s.trackLength) * 100).toFixed(2));
    const endReason = run1.completedLap ? 'lap_completed' : 'max_ticks';

    const record = {
      schema_version: '1.0',
      game_id: GAME_ID,
      commit_sha: PINNED_SHA,
      level_id: LEVEL_ID,
      rng_seed: SEED,
      tick_rate_hz: TICK_RATE_HZ,
      actions: run1.actions,
      final_score: ev.lapTimeS,
      frames_or_moves: s.frame,
      metric_label: 'lap_time_s',
      higher_is_better: false,
      determinism_hash: run1.hash,
      agent_id: spec.agentId,
      verified_at: new Date().toISOString(),
      verified_double_run: run1.hash === run2.hash,
      notes: spec.notes,
      extra: {
        repo_url: 'https://github.com/jakesgordon/javascript-racer',
        license: 'MIT',
        reused_adapter: 'harness/adapters/ext_racer/adapter.js',
        variant: 'v4.final.html',
        agent_tier: spec.agentTier,
        dt_s: FIXED_DT,
        max_frames_budget: MAX_FRAMES,
        solved: ev.solved,
        end_reason: endReason,
        failed_criteria: ev.failedCriteria,
        completed_lap: run1.completedLap,
        lap_time_s: ev.lapTimeS,
        target_lap_time_s: TARGET_LAP_TIME_S,
        target_avg_speed: TARGET_AVG_SPEED,
        avg_speed: ev.avgSpeed,
        track_length: s.trackLength,
        segment_count: s.segmentCount,
        cumulative_distance: Number(s.cumulativeDistance.toFixed(3)),
        track_progress_pct: progressPct,
        final_position: Number(s.position.toFixed(6)),
        final_player_x: Number(s.playerX.toFixed(6)),
        final_speed: Number(s.speed.toFixed(6)),
        off_road_frames: s.offRoadFrames,
        off_road_pct: Number(((s.offRoadFrames / Math.max(1, s.frame)) * 100).toFixed(2)),
        car_collision_frames: s.carCollisionFrames,
        sprite_collision_frames: s.spriteCollisionFrames,
        actions_sha256: run1.actionsSha,
        double_run_hash_run1: run1.hash,
        double_run_hash_run2: run2.hash,
        run_file: `submissions/runs/${spec.filename}`,
      },
    };

    const outPath = path.join(RUNS_DIR, spec.filename);
    fs.writeFileSync(outPath, `${JSON.stringify(record, null, 2)}\n`, 'utf8');

    runSummaries.push({
      name: spec.agentId,
      agent_id: spec.agentId,
      agent_tier: spec.agentTier,
      replay_file: `submissions/runs/${spec.filename}`,
      solved: ev.solved,
      end_reason: endReason,
      failed_criteria: ev.failedCriteria,
      completed_lap: run1.completedLap,
      frames_or_moves: s.frame,
      final_score: ev.lapTimeS,
      lap_time_s: ev.lapTimeS,
      avg_speed: ev.avgSpeed,
      cumulative_distance: Number(s.cumulativeDistance.toFixed(3)),
      track_progress_pct: progressPct,
      off_road_frames: s.offRoadFrames,
      off_road_pct: record.extra.off_road_pct,
      car_collision_frames: s.carCollisionFrames,
      sprite_collision_frames: s.spriteCollisionFrames,
      actions_sha256: run1.actionsSha,
      determinism_hash: run1.hash,
      verified_double_run: true,
      elapsed_sec: run1.elapsedSec,
    });
  }

  const summary = {
    game_id: GAME_ID,
    upstream_repo: 'https://github.com/jakesgordon/javascript-racer',
    commit_sha: PINNED_SHA,
    upstream_license: 'MIT',
    reused_adapter: 'harness/adapters/ext_racer/adapter.js (read-only)',
    variant: 'v4.final.html',
    level_id: LEVEL_ID,
    win_condition: {
      description: 'Strict full-track time-trial threshold on v4.final.html (curves, hills, bumps, sprites, 200 traffic cars): complete full lap (1,341,000 units) in <= 116.0s with avg_speed >= 11,500, zero off-road frames, zero car collisions, and zero sprite collisions within 9,000 ticks (150.0s @ 60 Hz).',
      theoretical_min_lap_time_s: 111.75,
      target_lap_time_s: TARGET_LAP_TIME_S,
      target_avg_speed: TARGET_AVG_SPEED,
      max_off_road_frames: MAX_OFF_ROAD_FRAMES,
      max_car_collision_frames: MAX_CAR_COLLISION_FRAMES,
      max_sprite_collision_frames: MAX_SPRITE_COLLISION_FRAMES,
      max_frames_budget: MAX_FRAMES,
    },
    rng_seed: SEED,
    tick_rate_hz: TICK_RATE_HZ,
    generated_at: new Date().toISOString(),
    runs: runSummaries,
  };

  fs.writeFileSync(SUMMARY_PATH, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify(summary, null, 2));
}

main();
