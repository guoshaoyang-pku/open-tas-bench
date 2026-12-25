// Runs baseline + deterministic seeded search solver for jakesgordon/javascript-tiny-platformer,
// double-run SHA-256 verifies both tapes on fresh node:vm instances, and emits canonical
// open-tas-bench replay JSONs under submissions/runs/.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  UPSTREAM_REPO,
  UPSTREAM_COMMIT,
  GAME_ID,
  LEVEL_ID,
  TICK_RATE_HZ,
  ACT_NONE,
  ACT_LEFT,
  ACT_RIGHT,
  ACT_JUMP,
  createInstance,
  runTape
} from './tiny_platformer_adapter.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');
const HORIZON = 1800; // 30s at 60 Hz
const SEED = 42;

// Deterministic PRNG (Mulberry32)
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ACTION_PALETTE = [
  ACT_NONE,
  ACT_LEFT,
  ACT_RIGHT,
  ACT_JUMP,
  ACT_LEFT | ACT_JUMP,
  ACT_RIGHT | ACT_JUMP
];

function evaluateForSearch(actions) {
  const inst = createInstance();
  const visited = new Set();
  let state = inst.state();
  let bestScore = 0;
  let scoreTick = 0;
  let minTreasureDist = Infinity;

  for (let i = 0; i < actions.length; i++) {
    state = inst.step(actions[i]);
    const tx = Math.floor(state.player.x / 32);
    const ty = Math.floor(state.player.y / 32);
    visited.add((tx << 8) | ty);

    const s = state.player.collected * 100 + state.player.killed * 250;
    if (s > bestScore) {
      bestScore = s;
      scoreTick = i + 1;
    }

    for (let j = 0; j < state.treasure.length; j++) {
      const tr = state.treasure[j];
      if (!tr.collected) {
        const dx = state.player.x - tr.x;
        const dy = state.player.y - tr.y;
        const d = Math.hypot(dx, dy);
        if (d < minTreasureDist) minTreasureDist = d;
      }
    }
  }

  const finalScore = state.player.collected * 100 + state.player.killed * 250;
  // Fitness: primary = final game score; secondary = tie-break earlier score + explored tiles
  const fitness =
    finalScore * 10000 +
    visited.size * 10 +
    (scoreTick > 0 ? Math.max(0, HORIZON - scoreTick) * 0.1 : 0) +
    (Number.isFinite(minTreasureDist) ? Math.max(0, 500 - minTreasureDist) * 0.01 : 0);

  return {
    fitness,
    score: finalScore,
    collected: state.player.collected,
    killed: state.player.killed,
    visitedTiles: visited.size
  };
}

function makeBaselineTape(horizon) {
  return Array.from({ length: horizon }, () => ACT_RIGHT);
}

function makeSeededRandomMacroTape(rng, horizon, blockMin = 8, blockMax = 28) {
  const tape = new Array(horizon);
  let i = 0;
  while (i < horizon) {
    // Slightly bias toward right/left + jump exploration
    const r = rng();
    let act;
    if (r < 0.28) act = ACT_RIGHT;
    else if (r < 0.52) act = ACT_RIGHT | ACT_JUMP;
    else if (r < 0.72) act = ACT_LEFT;
    else if (r < 0.90) act = ACT_LEFT | ACT_JUMP;
    else if (r < 0.96) act = ACT_JUMP;
    else act = ACT_NONE;

    const len = blockMin + Math.floor(rng() * (blockMax - blockMin + 1));
    for (let k = 0; k < len && i < horizon; k++, i++) {
      tape[i] = act;
    }
  }
  return tape;
}

function mutateTape(rng, parent, mutations = 3) {
  const child = parent.slice();
  for (let m = 0; m < mutations; m++) {
    const start = Math.floor(rng() * child.length);
    const len = 6 + Math.floor(rng() * 48);
    const act = ACTION_PALETTE[Math.floor(rng() * ACTION_PALETTE.length)];
    for (let i = start; i < Math.min(child.length, start + len); i++) {
      child[i] = act;
    }
  }
  return child;
}

function runSearchSolver(horizon, seed, initPop = 60, generations = 120) {
  const rng = mulberry32(seed);
  let bestTape = null;
  let bestEval = { fitness: -Infinity, score: -1, collected: 0, killed: 0, visitedTiles: 0 };

  // Seed 0: periodic right-jump heuristic
  const heuristic = Array.from({ length: horizon }, (_, i) => (i % 45 < 10 ? ACT_RIGHT | ACT_JUMP : ACT_RIGHT));
  const candidates = [heuristic];
  for (let p = 1; p < initPop; p++) {
    candidates.push(makeSeededRandomMacroTape(rng, horizon));
  }

  for (const cand of candidates) {
    const ev = evaluateForSearch(cand);
    if (ev.fitness > bestEval.fitness) {
      bestEval = ev;
      bestTape = cand;
    }
  }

  for (let g = 0; g < generations; g++) {
    const child = mutateTape(rng, bestTape, g < 60 ? 5 : 2);
    const ev = evaluateForSearch(child);
    if (ev.fitness >= bestEval.fitness) {
      bestEval = ev;
      bestTape = child;
    }
  }

  return { tape: bestTape, eval: bestEval, totalRollouts: initPop + generations };
}

function doubleRunVerify(tape) {
  const t0 = performance.now();
  const r1 = runTape(tape);
  const run1Ms = performance.now() - t0;
  const r2 = runTape(tape);
  const ok =
    r1.finalStateHash === r2.finalStateHash &&
    r1.trajectoryHash === r2.trajectoryHash &&
    r1.score === r2.score &&
    r1.collected === r2.collected &&
    r1.killed === r2.killed;
  if (!ok) {
    throw new Error(
      `Determinism mismatch! r1=${r1.finalStateHash} r2=${r2.finalStateHash}`
    );
  }
  return {
    verified: true,
    run1Ms: Number(run1Ms.toFixed(2)),
    stepsPerSec: Math.round(tape.length / (run1Ms / 1000)),
    ...r1
  };
}

function buildReplayJson({ agentId, tape, verified, notes, extra }) {
  return {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: UPSTREAM_COMMIT,
    level_id: LEVEL_ID,
    rng_seed: SEED,
    tick_rate_hz: TICK_RATE_HZ,
    actions: tape,
    final_score: verified.score,
    frames_or_moves: verified.frames,
    metric_label: 'score',
    higher_is_better: true,
    determinism_hash: verified.finalStateHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: verified.verified,
    notes,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_license: 'MIT',
      action_encoding: 'bitmask (1=left, 2=right, 4=jump)',
      score_formula: 'collected * 100 + killed * 250',
      collected_treasure: verified.collected,
      killed_monsters: verified.killed,
      max_right_x: Number(verified.maxRightX.toFixed(3)),
      final_player_x: Number(verified.state.player.x.toFixed(3)),
      final_player_y: Number(verified.state.player.y.toFixed(3)),
      trajectory_hash: verified.trajectoryHash,
      run1_ms: verified.run1Ms,
      steps_per_sec: verified.stepsPerSec,
      ...extra
    }
  };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  // 1. Baseline: hold RIGHT
  const baselineTape = makeBaselineTape(HORIZON);
  const baselineVerified = doubleRunVerify(baselineTape);
  const baselinePath = path.join(RUNS_DIR, 'ext_tiny_platformer_baseline.json');
  const baselineReplay = buildReplayJson({
    agentId: 'baseline-hold-right',
    tape: baselineTape,
    verified: baselineVerified,
    notes: 'Naive baseline holding RIGHT (bitmask 2) for 1800 ticks at 60 Hz on unmodified upstream platformer.js.',
    extra: { policy: 'hold_right' }
  });
  fs.writeFileSync(baselinePath, JSON.stringify(baselineReplay, null, 2) + '\n');

  // 2. Seeded evolutionary macro-block search solver
  const searchT0 = performance.now();
  const search = runSearchSolver(HORIZON, SEED, 80, 220);
  const searchWallMs = Number((performance.now() - searchT0).toFixed(2));
  const searchVerified = doubleRunVerify(search.tape);
  const searchPath = path.join(RUNS_DIR, 'ext_tiny_platformer_search_v1.json');
  const searchReplay = buildReplayJson({
    agentId: 'ext-tp-macro-search-v1',
    tape: search.tape,
    verified: searchVerified,
    notes: 'Deterministic seeded macro-block evolutionary search (seed=42, 300 rollouts) on unmodified upstream platformer.js.',
    extra: {
      policy: 'seeded_macro_block_es',
      search_rollouts: search.totalRollouts,
      search_wall_ms: searchWallMs,
      visited_tiles: search.eval.visitedTiles
    }
  });
  fs.writeFileSync(searchPath, JSON.stringify(searchReplay, null, 2) + '\n');

  console.log(JSON.stringify({
    baseline: {
      file: baselinePath,
      frames: baselineVerified.frames,
      score: baselineVerified.score,
      collected: baselineVerified.collected,
      killed: baselineVerified.killed,
      max_right_x: Number(baselineVerified.maxRightX.toFixed(2)),
      run1_ms: baselineVerified.run1Ms,
      steps_per_sec: baselineVerified.stepsPerSec,
      verified_double_run: baselineVerified.verified,
      determinism_hash: baselineVerified.finalStateHash,
      trajectory_hash: baselineVerified.trajectoryHash
    },
    search_v1: {
      file: searchPath,
      frames: searchVerified.frames,
      score: searchVerified.score,
      collected: searchVerified.collected,
      killed: searchVerified.killed,
      visited_tiles: search.eval.visitedTiles,
      search_rollouts: search.totalRollouts,
      search_wall_ms: searchWallMs,
      max_right_x: Number(searchVerified.maxRightX.toFixed(2)),
      run1_ms: searchVerified.run1Ms,
      steps_per_sec: searchVerified.stepsPerSec,
      verified_double_run: searchVerified.verified,
      determinism_hash: searchVerified.finalStateHash,
      trajectory_hash: searchVerified.trajectoryHash
    }
  }, null, 2));
}

main();
