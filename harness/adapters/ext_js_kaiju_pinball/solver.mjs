#!/usr/bin/env node
/**
 * Baseline + Two-Stage TAS Optimizer for ext_js_kaiju_pinball.
 * Runs entirely headlessly on CPU (no DOM/WebGL/GPU).
 */

import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  ACTION_LEFT_FLIP,
  ACTION_LEFT_STEER,
  ACTION_RIGHT_FLIP,
  ACTION_RIGHT_STEER,
  GAME_ID,
  KaijuPinballSim,
  LEVEL_ID,
  TICK_RATE_HZ,
  UPSTREAM_COMMIT,
  UPSTREAM_REPO,
  makeRng,
  replayActions,
} from './adapter.mjs';

function runBaseline(seed) {
  const sim = new KaijuPinballSim(seed);
  const actions = [];
  while (sim.state === 'playing' && actions.length < 10800) {
    let mask = 0;
    const b = sim.ball;
    if (b.active && b.z > 10.6 && b.vz > -1) {
      if (b.x <= 0.1 && b.x > -4.2) mask |= ACTION_LEFT_FLIP;
      if (b.x >= -0.1 && b.x < 4.2) mask |= ACTION_RIGHT_FLIP;
    }
    sim.step(mask);
    actions.push(mask);
  }
  return { actions, summary: sim.getSummary() };
}

function chooseTarget(sim, params) {
  const b = sim.ball;
  let bestX = params.defaultTargetX;
  let bestScore = -1e9;

  // Prefer active boost pads when ball is in lower half or descending
  if (params.padWeight > 0 && b.z > 0.5) {
    for (let i = 0; i < sim.pads.length; i++) {
      const p = sim.pads[i];
      if (p.cooldown > 0.15) continue;
      const dx = p.x - b.x;
      const dz = p.z - b.z;
      const dist = Math.hypot(dx, dz) + 0.5;
      const val = params.padWeight / dist + (dz > 0 ? 1.5 : 0);
      if (val > bestScore) {
        bestScore = val;
        bestX = p.x;
      }
    }
  }

  // Hunt active bumpers for high base score + bounce height
  if (params.bumperWeight > 0) {
    for (let i = 0; i < sim.blocks.length; i++) {
      const blk = sim.blocks[i];
      if (!blk.active) continue;
      const isBumper = blk.kind === 'bumper';
      if (!isBumper && params.blockWeight <= 0) continue;
      const dx = blk.cx - b.x;
      const dz = blk.cz - b.z;
      if (params.onlyAhead && dz * (b.vz >= 0 ? 1 : -1) < -2.0) continue;
      const dist = Math.hypot(dx, dz) + 0.8;
      let w = isBumper ? params.bumperWeight : params.blockWeight;
      if (blk.kind === 'fragile') w *= params.fragileMult;
      if (isBumper && blk.bumperCooldown > 0.08) w *= 0.25;
      const val = w / dist;
      if (val > bestScore) {
        bestScore = val;
        bestX = blk.cx;
      }
    }
  }

  return bestX;
}

function runParamPolicy(seed, params) {
  const sim = new KaijuPinballSim(seed);
  const actions = [];
  let leftPeriod = 0;
  let rightPeriod = 0;

  while (sim.state === 'playing' && actions.length < 10800) {
    let mask = 0;
    const b = sim.ball;
    const t = sim.ticks;
    leftPeriod = Math.max(0, leftPeriod - 1);
    rightPeriod = Math.max(0, rightPeriod - 1);

    if (b.active && sim.respawnTimer <= 0) {
      // Flipper defense & proactive launch
      const flipZ = params.flipZ;
      if (b.z > flipZ && b.vz > params.flipMinVz) {
        if (b.x <= params.flipMidOverlap && b.x > -4.6 && leftPeriod === 0) {
          mask |= ACTION_LEFT_FLIP;
          leftPeriod = params.flipCooldown;
        }
        if (b.x >= -params.flipMidOverlap && b.x < 4.6 && rightPeriod === 0) {
          mask |= ACTION_RIGHT_FLIP;
          rightPeriod = params.flipCooldown;
        }
      }

      // Drain-save steer override when ball is near bottom
      if (b.z > params.saveZ && b.vz > 0) {
        const target = b.x < 0 ? params.saveTargetX : -params.saveTargetX;
        const predX = b.x + b.vx * params.leadT;
        if (predX < target - params.deadzone) mask |= ACTION_RIGHT_STEER;
        else if (predX > target + params.deadzone) mask |= ACTION_LEFT_STEER;
      } else {
        let targetX = chooseTarget(sim, params);
        // Optional oscillation to keep hitting bumpers/walls
        if (params.oscAmp > 0) {
          targetX += Math.sin(t * params.oscFreq) * params.oscAmp;
        }
        // Lead steering toward targetX
        const predX = b.x + b.vx * params.leadT;
        if (predX < targetX - params.deadzone) mask |= ACTION_RIGHT_STEER;
        else if (predX > targetX + params.deadzone) mask |= ACTION_LEFT_STEER;
      }
    }

    sim.step(mask);
    actions.push(mask);
  }
  return { actions, summary: sim.getSummary() };
}

function randomParams(rng) {
  return {
    flipZ: 8.5 + rng() * 4.5,
    flipMinVz: -6 + rng() * 10,
    flipMidOverlap: 0.2 + rng() * 1.6,
    flipCooldown: 4 + Math.floor(rng() * 18),
    saveZ: 7.5 + rng() * 5.0,
    saveTargetX: (rng() - 0.5) * 6.0,
    leadT: 0.05 + rng() * 0.45,
    deadzone: 0.1 + rng() * 0.8,
    padWeight: rng() * 18,
    bumperWeight: 4 + rng() * 26,
    blockWeight: rng() * 8,
    fragileMult: 0.6 + rng() * 1.8,
    onlyAhead: rng() > 0.4,
    defaultTargetX: (rng() - 0.5) * 10,
    oscAmp: rng() < 0.35 ? rng() * 4.0 : 0,
    oscFreq: 0.01 + rng() * 0.08,
  };
}

function mutateParams(base, rng, scale) {
  const j = (v, s, lo, hi) => Math.max(lo, Math.min(hi, v + (rng() - 0.5) * 2 * s * scale));
  return {
    flipZ: j(base.flipZ, 1.5, 6.0, 13.5),
    flipMinVz: j(base.flipMinVz, 3.0, -10, 12),
    flipMidOverlap: j(base.flipMidOverlap, 0.5, 0.0, 2.5),
    flipCooldown: Math.max(2, Math.min(30, Math.round(base.flipCooldown + (rng() - 0.5) * 6 * scale))),
    saveZ: j(base.saveZ, 1.8, 5.0, 13.5),
    saveTargetX: j(base.saveTargetX, 2.0, -6, 6),
    leadT: j(base.leadT, 0.12, 0.0, 0.7),
    deadzone: j(base.deadzone, 0.25, 0.02, 1.5),
    padWeight: j(base.padWeight, 6.0, 0, 35),
    bumperWeight: j(base.bumperWeight, 8.0, 0, 50),
    blockWeight: j(base.blockWeight, 3.0, 0, 20),
    fragileMult: j(base.fragileMult, 0.5, 0.1, 4.0),
    onlyAhead: rng() < 0.12 ? !base.onlyAhead : base.onlyAhead,
    defaultTargetX: j(base.defaultTargetX, 3.0, -10, 10),
    oscAmp: rng() < 0.15 ? (rng() < 0.5 ? 0 : rng() * 4) : j(base.oscAmp, 1.2, 0, 6),
    oscFreq: j(base.oscFreq, 0.02, 0.005, 0.15),
  };
}

function optimizeTas(seed, budgetRandom = 500, budgetRefine = 500, chunkIters = 180) {
  const rng = makeRng(`search:${seed}`);
  let evals = 0;

  let best = null;
  let bestParams = null;
  const elites = [];

  function consider(res, params) {
    evals += 1;
    if (!best || res.summary.score > best.summary.score) {
      best = res;
      bestParams = params;
    }
    elites.push({ score: res.summary.score, params });
    elites.sort((a, b) => b.score - a.score);
    if (elites.length > 16) elites.length = 16;
  }

  // Stage 1a: random exploration
  for (let i = 0; i < budgetRandom; i++) {
    const p = randomParams(rng);
    consider(runParamPolicy(seed, p), p);
  }

  // Stage 1b: elitist mutation refinement
  for (let i = 0; i < budgetRefine; i++) {
    const parent = elites[Math.floor(rng() * Math.min(6, elites.length))].params;
    const scale = Math.max(0.15, 1.0 - i / budgetRefine);
    const p = mutateParams(parent, rng, scale);
    consider(runParamPolicy(seed, p), p);
  }

  // Stage 2: direct action-stream chunk perturbation on the best trajectory
  let bestActions = best.actions.slice();
  let bestScore = best.summary.score;
  for (let i = 0; i < chunkIters; i++) {
    const cand = bestActions.slice();
    const len = cand.length;
    if (len < 120) break;
    const start = Math.floor(rng() * Math.max(1, len - 240));
    const width = 12 + Math.floor(rng() * 140);
    const mode = rng();
    const steerBit = rng() < 0.5 ? ACTION_LEFT_STEER : ACTION_RIGHT_STEER;
    for (let k = start; k < Math.min(len, start + width); k++) {
      if (mode < 0.45) {
        // Override steer
        cand[k] = (cand[k] & (ACTION_LEFT_FLIP | ACTION_RIGHT_FLIP)) | steerBit;
      } else if (mode < 0.75) {
        // Clear steer
        cand[k] = cand[k] & (ACTION_LEFT_FLIP | ACTION_RIGHT_FLIP);
      } else {
        // Flip steer
        const s = cand[k] & (ACTION_LEFT_STEER | ACTION_RIGHT_STEER);
        const ns = s === ACTION_LEFT_STEER ? ACTION_RIGHT_STEER : s === ACTION_RIGHT_STEER ? ACTION_LEFT_STEER : steerBit;
        cand[k] = (cand[k] & (ACTION_LEFT_FLIP | ACTION_RIGHT_FLIP)) | ns;
      }
    }
    const r = replayActions(seed, cand);
    evals += 1;
    if (r.summary.score > bestScore) {
      bestScore = r.summary.score;
      bestActions = cand;
      best = { actions: cand, summary: r.summary };
    }
  }

  return { actions: bestActions, summary: best.summary, bestParams, evals };
}

function buildReplay(seed, policy, agentId, actions, extra = {}) {
  const r1 = replayActions(seed, actions);
  const r2 = replayActions(seed, actions);
  if (r1.determinism_hash !== r2.determinism_hash) {
    throw new Error(`Determinism mismatch for seed=${seed} policy=${policy}`);
  }
  return {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: UPSTREAM_COMMIT,
    level_id: LEVEL_ID,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: r1.summary.score,
    frames_or_moves: r1.summary.ticks,
    metric_label: 'score',
    higher_is_better: true,
    determinism_hash: r1.determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    verified_double_run: true,
    extra: {
      policy,
      upstream_repo: UPSTREAM_REPO,
      ...r1.summary,
      actions_sha256: r1.actions_sha256,
      ...extra,
    },
  };
}

const outDir = process.argv[2] || '.';
mkdirSync(outDir, { recursive: true });

const seeds = [42, 99];
const summaryRuns = [];

for (const seed of seeds) {
  const t0 = performance.now();
  const base = runBaseline(seed);
  const baseReplay = buildReplay(seed, 'baseline', 'baseline_reactive_flippers_v1', base.actions);
  const baseFile = `ext_js_kaiju_pinball_${LEVEL_ID}_s${seed}_baseline.json`;
  writeFileSync(join(outDir, baseFile), JSON.stringify(baseReplay));

  const tas = optimizeTas(seed, 500, 500, 180);
  const tasReplay = buildReplay(seed, 'tas', 'tas_bumper_hunt_chunk_opt_v1', tas.actions, {
    baseline_score: baseReplay.final_score,
    delta_score_vs_baseline: tas.summary.score - baseReplay.final_score,
    score_ratio_vs_baseline: Number((tas.summary.score / Math.max(1, baseReplay.final_score)).toFixed(2)),
    search_evals: tas.evals,
    best_params: tas.bestParams,
  });
  const tasFile = `ext_js_kaiju_pinball_${LEVEL_ID}_s${seed}_tas.json`;
  writeFileSync(join(outDir, tasFile), JSON.stringify(tasReplay));

  const elapsed = ((performance.now() - t0) / 1000).toFixed(2);
  console.log(
    `seed=${seed} (${elapsed}s): baseline=${baseReplay.final_score} (${baseReplay.extra.blocks_destroyed}/${baseReplay.extra.total_blocks} blocks, ${baseReplay.extra.ticks}t, ${baseReplay.extra.balls_lost} lost) -> TAS=${tasReplay.final_score} (${tasReplay.extra.blocks_destroyed}/${tasReplay.extra.total_blocks} blocks, ${tasReplay.extra.ticks}t, ${tasReplay.extra.balls_lost} lost, ${tasReplay.extra.bumper_hits} bumper, ${tasReplay.extra.pad_hits} pad, maxMult=${tasReplay.extra.best_multiplier}x, evals=${tas.evals})`
  );

  summaryRuns.push({
    file: `submissions/runs/${baseFile}`,
    policy: 'baseline',
    seed,
    score: baseReplay.final_score,
    ticks: baseReplay.extra.ticks,
    time_s: baseReplay.extra.time_s,
    blocks_destroyed: `${baseReplay.extra.blocks_destroyed}/${baseReplay.extra.total_blocks}`,
    bumper_hits: baseReplay.extra.bumper_hits,
    pad_hits: baseReplay.extra.pad_hits,
    flipper_hits: baseReplay.extra.flipper_hits,
    max_combo: baseReplay.extra.max_combo,
    best_multiplier: baseReplay.extra.best_multiplier,
    best_chain: baseReplay.extra.best_chain,
    balls_saved: baseReplay.extra.balls_saved,
    balls_lost: baseReplay.extra.balls_lost,
    verified_double_run: true,
    determinism_hash: baseReplay.determinism_hash,
    actions_sha256: baseReplay.extra.actions_sha256,
  });
  summaryRuns.push({
    file: `submissions/runs/${tasFile}`,
    policy: 'tas',
    seed,
    score: tasReplay.final_score,
    delta_score_vs_baseline: tasReplay.final_score - baseReplay.final_score,
    score_ratio_vs_baseline: Number((tasReplay.final_score / Math.max(1, baseReplay.final_score)).toFixed(2)),
    ticks: tasReplay.extra.ticks,
    time_s: tasReplay.extra.time_s,
    blocks_destroyed: `${tasReplay.extra.blocks_destroyed}/${tasReplay.extra.total_blocks}`,
    bumper_hits: tasReplay.extra.bumper_hits,
    pad_hits: tasReplay.extra.pad_hits,
    flipper_hits: tasReplay.extra.flipper_hits,
    max_combo: tasReplay.extra.max_combo,
    best_multiplier: tasReplay.extra.best_multiplier,
    best_chain: tasReplay.extra.best_chain,
    balls_saved: tasReplay.extra.balls_saved,
    balls_lost: tasReplay.extra.balls_lost,
    search_evals: tas.evals,
    verified_double_run: true,
    determinism_hash: tasReplay.determinism_hash,
    actions_sha256: tasReplay.extra.actions_sha256,
  });
}

const summaryObj = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: UPSTREAM_COMMIT,
  license: 'MIT',
  level_id: LEVEL_ID,
  tick_rate_hz: TICK_RATE_HZ,
  metric_label: 'score',
  higher_is_better: true,
  rng_notes: 'All gameplay Math.random() calls in game.ts (launchBall, collideWithBlock, scheduleChain) and city.ts are routed through deterministic makeRng() (FNV-1a + mulberry32). Visual/audio-only Math.random() calls in effects.ts, city.ts facade textures, audio.ts, and camera shake are omitted in the headless 120 Hz core.',
  runs: summaryRuns,
};
writeFileSync(join(outDir, 'summary.json'), JSON.stringify(summaryObj, null, 2) + '\n');
console.log('DONE: wrote 4 replay files and summary.json to', outDir);
