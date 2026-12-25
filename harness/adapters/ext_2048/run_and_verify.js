"use strict";

const fs = require("fs");
const path = require("path");
const { performance } = require("perf_hooks");
const {
  UPSTREAM_REPO,
  PINNED_SHA,
  CODE_TO_DIR,
  makeMulberry32,
  loadUpstreamScripts,
  createEnv,
  replayTape,
} = require("./adapter");

const REPO_ROOT = path.resolve(__dirname, "../../..");
const RUNS_DIR = path.join(REPO_ROOT, "submissions", "runs");
const SEED = 42;
const MAX_MOVES = 20000;

// --- Fast flat 4x4 board helpers for Expectimax lookahead (0=U, 1=R, 2=D, 3=L) ---

const SNAKE_WEIGHTS = [
  65536, 32768, 16384, 8192,
  512,   1024,  2048,  4096,
  256,   128,   64,    32,
  2,     4,     8,     16,
];

function boardToFlat(board) {
  const flat = new Int32Array(16);
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      flat[y * 4 + x] = board[y][x];
    }
  }
  return flat;
}

function slideLine(a, b, c, d) {
  let out0 = 0, out1 = 0, out2 = 0, out3 = 0;
  let score = 0;
  const vals = [];
  if (a) vals.push(a);
  if (b) vals.push(b);
  if (c) vals.push(c);
  if (d) vals.push(d);

  const merged = [];
  for (let i = 0; i < vals.length; i++) {
    if (i + 1 < vals.length && vals[i] === vals[i + 1]) {
      const nv = vals[i] * 2;
      merged.push(nv);
      score += nv;
      i++;
    } else {
      merged.push(vals[i]);
    }
  }
  out0 = merged[0] || 0;
  out1 = merged[1] || 0;
  out2 = merged[2] || 0;
  out3 = merged[3] || 0;
  const moved = out0 !== a || out1 !== b || out2 !== c || out3 !== d;
  return [out0, out1, out2, out3, moved, score];
}

function simulateMove(board, dirCode) {
  const next = new Int32Array(16);
  let moved = false;
  let scoreGain = 0;

  if (dirCode === 3) {
    // Left
    for (let y = 0; y < 4; y++) {
      const o = y * 4;
      const [r0, r1, r2, r3, m, s] = slideLine(board[o], board[o + 1], board[o + 2], board[o + 3]);
      next[o] = r0; next[o + 1] = r1; next[o + 2] = r2; next[o + 3] = r3;
      if (m) moved = true;
      scoreGain += s;
    }
  } else if (dirCode === 1) {
    // Right
    for (let y = 0; y < 4; y++) {
      const o = y * 4;
      const [r0, r1, r2, r3, m, s] = slideLine(board[o + 3], board[o + 2], board[o + 1], board[o]);
      next[o + 3] = r0; next[o + 2] = r1; next[o + 1] = r2; next[o] = r3;
      if (m) moved = true;
      scoreGain += s;
    }
  } else if (dirCode === 0) {
    // Up
    for (let x = 0; x < 4; x++) {
      const [r0, r1, r2, r3, m, s] = slideLine(board[x], board[x + 4], board[x + 8], board[x + 12]);
      next[x] = r0; next[x + 4] = r1; next[x + 8] = r2; next[x + 12] = r3;
      if (m) moved = true;
      scoreGain += s;
    }
  } else {
    // Down
    for (let x = 0; x < 4; x++) {
      const [r0, r1, r2, r3, m, s] = slideLine(board[x + 12], board[x + 8], board[x + 4], board[x]);
      next[x + 12] = r0; next[x + 8] = r1; next[x + 4] = r2; next[x] = r3;
      if (m) moved = true;
      scoreGain += s;
    }
  }

  return moved ? { board: next, scoreGain } : null;
}

function evaluateBoard(board) {
  let snake = 0;
  let empty = 0;
  let smoothness = 0;
  let maxVal = 0;
  let maxIdx = 0;

  for (let i = 0; i < 16; i++) {
    const v = board[i];
    if (v === 0) {
      empty++;
      continue;
    }
    snake += v * SNAKE_WEIGHTS[i];
    if (v > maxVal) {
      maxVal = v;
      maxIdx = i;
    }
    const x = i & 3;
    const y = i >> 2;
    if (x < 3) {
      const r = board[i + 1];
      if (r > 0) smoothness -= Math.abs(Math.log2(v) - Math.log2(r));
    }
    if (y < 3) {
      const d = board[i + 4];
      if (d > 0) smoothness -= Math.abs(Math.log2(v) - Math.log2(d));
    }
  }

  const cornerBonus = maxIdx === 0 ? maxVal * 65536 : 0;
  return snake + cornerBonus + empty * 80000 + smoothness * 2500;
}

function expectimaxChance(board, depth) {
  const empties = [];
  for (let i = 0; i < 16; i++) {
    if (board[i] === 0) empties.push(i);
  }
  if (empties.length === 0) {
    return evaluateBoard(board);
  }

  let total = 0;
  const weight = 1 / empties.length;
  for (let k = 0; k < empties.length; k++) {
    const idx = empties[k];
    board[idx] = 2;
    const v2 = expectimaxMax(board, depth - 1);
    board[idx] = 4;
    const v4 = expectimaxMax(board, depth - 1);
    board[idx] = 0;
    total += weight * (0.9 * v2 + 0.1 * v4);
  }
  return total;
}

function expectimaxMax(board, depth) {
  if (depth <= 0) {
    return evaluateBoard(board);
  }
  let best = -Infinity;
  let anyMove = false;
  for (let dir = 0; dir < 4; dir++) {
    const res = simulateMove(board, dir);
    if (!res) continue;
    anyMove = true;
    const val = expectimaxChance(res.board, depth);
    if (val > best) best = val;
  }
  if (!anyMove) return -1e15;
  return best;
}

function chooseExpectimaxMove(env, depth = 2) {
  const flat = boardToFlat(env.getBoard());
  let bestDir = null;
  let bestVal = -Infinity;

  for (let dirCode = 0; dirCode < 4; dirCode++) {
    const res = simulateMove(flat, dirCode);
    if (!res) continue;
    const val = expectimaxChance(res.board, depth);
    if (val > bestVal) {
      bestVal = val;
      bestDir = CODE_TO_DIR[dirCode];
    }
  }
  return bestDir;
}

function runPolicy({ agentId, agentTier, policyName, notes, chooseMove, scripts }) {
  const t0 = performance.now();
  const env = createEnv({ seed: SEED, keepPlayingAfterWin: true, scripts });
  const actions = [];

  for (let step = 0; step < MAX_MOVES && !env.isTerminated(); step++) {
    const dir = chooseMove(env);
    if (!dir) break;
    const res = env.step(dir);
    if (!res.moved) break;
    actions.push(dir);
  }
  const t1 = performance.now();
  const elapsedSec = Math.max((t1 - t0) / 1000, 1e-6);

  // Double-run verification from scratch on two independent fresh vm contexts
  const v1 = replayTape(SEED, actions, { keepPlayingAfterWin: true, scripts });
  const v2 = replayTape(SEED, actions, { keepPlayingAfterWin: true, scripts });

  const match =
    v1.hash === v2.hash &&
    v1.score === v2.score &&
    v1.max_tile === v2.max_tile &&
    v1.over === v2.over &&
    v1.won === v2.won &&
    v1.score === env.getScore();

  if (!match) {
    throw new Error(`Double-run determinism check FAILED for ${agentId}: v1=${v1.hash}, v2=${v2.hash}`);
  }

  const verifiedAt = new Date().toISOString();
  const movesPerSec = Number((actions.length / elapsedSec).toFixed(2));

  const record = {
    schema_version: "1.0",
    game_id: "ext_2048",
    commit_sha: PINNED_SHA,
    level_id: "standard-4x4",
    rng_seed: SEED,
    tick_rate_hz: 0.0,
    actions,
    final_score: Number(v1.score),
    frames_or_moves: actions.length,
    metric_label: "score",
    higher_is_better: true,
    determinism_hash: `sha256:${v1.hash}`,
    agent_id: agentId,
    agent_tier: agentTier,
    verified_at: verifiedAt,
    verified_double_run: true,
    notes,
    extra: {
      max_tile: v1.max_tile,
      moves: actions.length,
      empty_cells: v1.empty_cells,
      over: v1.over,
      won_2048: v1.won,
      policy: policyName,
      upstream_repo: UPSTREAM_REPO,
      upstream_license: "MIT",
      rng_algo: "mulberry32",
      elapsed_sec: Number(elapsedSec.toFixed(4)),
      throughput_moves_per_sec: movesPerSec,
      verified_double_run_hashes: [v1.hash, v2.hash],
    },
  };

  const outPath = path.join(RUNS_DIR, `ext_2048_${agentId}_seed${SEED}.json`);
  fs.writeFileSync(outPath, JSON.stringify(record, null, 2) + "\n", "utf8");

  return { outPath, record };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const scripts = loadUpstreamScripts();

  // Separate seeded PRNG for baseline action choices
  const baselineRng = makeMulberry32(SEED ^ 0x9e3779b9);

  const baselineResult = runPolicy({
    agentId: "random_baseline",
    agentTier: "baseline",
    policyName: "uniform_random_legal",
    notes: "Uniform random legal moves over unmodified gabrielecirulli/2048 in Node vm (seed=42, Mulberry32).",
    scripts,
    chooseMove: (env) => {
      const legal = env.getLegalDirs();
      if (legal.length === 0) return null;
      return legal[Math.floor(baselineRng() * legal.length)];
    },
  });

  const solverResult = runPolicy({
    agentId: "expectimax_snake_d2",
    agentTier: "solver",
    policyName: "expectimax_snake_d2",
    notes: "Depth-2 Expectimax with snake-weight corner + empty-cell + smoothness heuristic over unmodified gabrielecirulli/2048 in Node vm (seed=42, Mulberry32).",
    scripts,
    chooseMove: (env) => chooseExpectimaxMove(env, 2),
  });

  // Also benchmark pure adapter replay throughput across 20 replays of baseline tape
  const benchN = 50;
  const bt0 = performance.now();
  for (let i = 0; i < benchN; i++) {
    replayTape(SEED, baselineResult.record.actions, { keepPlayingAfterWin: true, scripts });
  }
  const bt1 = performance.now();
  const replayMovesPerSec = Number(
    ((benchN * baselineResult.record.actions.length) / Math.max((bt1 - bt0) / 1000, 1e-6)).toFixed(2)
  );

  console.log(
    JSON.stringify(
      {
        upstream_sha: PINNED_SHA,
        seed: SEED,
        baseline: {
          path: baselineResult.outPath,
          score: baselineResult.record.final_score,
          max_tile: baselineResult.record.extra.max_tile,
          moves: baselineResult.record.frames_or_moves,
          won_2048: baselineResult.record.extra.won_2048,
          over: baselineResult.record.extra.over,
          elapsed_sec: baselineResult.record.extra.elapsed_sec,
          throughput_moves_per_sec: baselineResult.record.extra.throughput_moves_per_sec,
          determinism_hash: baselineResult.record.determinism_hash,
          verified_double_run: baselineResult.record.verified_double_run,
        },
        solver: {
          path: solverResult.outPath,
          score: solverResult.record.final_score,
          max_tile: solverResult.record.extra.max_tile,
          moves: solverResult.record.frames_or_moves,
          won_2048: solverResult.record.extra.won_2048,
          over: solverResult.record.extra.over,
          elapsed_sec: solverResult.record.extra.elapsed_sec,
          throughput_moves_per_sec: solverResult.record.extra.throughput_moves_per_sec,
          determinism_hash: solverResult.record.determinism_hash,
          verified_double_run: solverResult.record.verified_double_run,
        },
        adapter_replay_benchmark: {
          replays: benchN,
          moves_per_sec: replayMovesPerSec,
        },
      },
      null,
      2
    )
  );
}

main();
