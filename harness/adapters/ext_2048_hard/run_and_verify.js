"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { performance } = require("perf_hooks");
const {
  UPSTREAM_REPO,
  PINNED_SHA,
  CODE_TO_DIR,
  loadUpstreamScripts,
  createEnv,
  replayTape,
} = require("../ext_2048/adapter");

const REPO_ROOT = path.resolve(__dirname, "../../..");
const RUNS_DIR = path.join(REPO_ROOT, "submissions", "runs");
const SUMMARY_PATH = path.join(__dirname, "summary.json");

const GAME_ID = "ext_2048_hard";
const LEVEL_ID = "standard-4x4-target-4096";
const TARGET_TILE = 4096;
const SEEDS = [42, 99];
const MAX_MOVES = 20000;

// --- Fast flat 4x4 board helpers for Expectimax-1 lookahead (0=U, 1=R, 2=D, 3=L) ---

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
  const vals = [];
  if (a) vals.push(a);
  if (b) vals.push(b);
  if (c) vals.push(c);
  if (d) vals.push(d);

  const merged = [];
  let score = 0;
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
  const out0 = merged[0] || 0;
  const out1 = merged[1] || 0;
  const out2 = merged[2] || 0;
  const out3 = merged[3] || 0;
  const moved = out0 !== a || out1 !== b || out2 !== c || out3 !== d;
  return [out0, out1, out2, out3, moved, score];
}

function simulateMove(board, dirCode) {
  const next = new Int32Array(16);
  let moved = false;
  let scoreGain = 0;

  if (dirCode === 3) {
    for (let y = 0; y < 4; y++) {
      const o = y * 4;
      const [r0, r1, r2, r3, m, s] = slideLine(board[o], board[o + 1], board[o + 2], board[o + 3]);
      next[o] = r0; next[o + 1] = r1; next[o + 2] = r2; next[o + 3] = r3;
      if (m) moved = true;
      scoreGain += s;
    }
  } else if (dirCode === 1) {
    for (let y = 0; y < 4; y++) {
      const o = y * 4;
      const [r0, r1, r2, r3, m, s] = slideLine(board[o + 3], board[o + 2], board[o + 1], board[o]);
      next[o + 3] = r0; next[o + 2] = r1; next[o + 1] = r2; next[o] = r3;
      if (m) moved = true;
      scoreGain += s;
    }
  } else if (dirCode === 0) {
    for (let x = 0; x < 4; x++) {
      const [r0, r1, r2, r3, m, s] = slideLine(board[x], board[x + 4], board[x + 8], board[x + 12]);
      next[x] = r0; next[x + 4] = r1; next[x + 8] = r2; next[x + 12] = r3;
      if (m) moved = true;
      scoreGain += s;
    }
  } else {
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

/**
 * Depth-1 Expectimax:
 * Evaluate every legal move by exact expectation over all random tile spawns
 * (p(2) = 0.9, p(4) = 0.1 uniformly across empty cells) using evaluateBoard().
 */
function chooseExpectimaxD1Move(env) {
  const flat = boardToFlat(env.getBoard());
  let bestDir = null;
  let bestVal = -Infinity;

  for (let dirCode = 0; dirCode < 4; dirCode++) {
    const res = simulateMove(flat, dirCode);
    if (!res) continue;
    const b = res.board;
    const empties = [];
    for (let i = 0; i < 16; i++) {
      if (b[i] === 0) empties.push(i);
    }

    let expected;
    if (empties.length === 0) {
      expected = evaluateBoard(b);
    } else {
      let total = 0;
      for (let k = 0; k < empties.length; k++) {
        const idx = empties[k];
        b[idx] = 2;
        const v2 = evaluateBoard(b);
        b[idx] = 4;
        const v4 = evaluateBoard(b);
        b[idx] = 0;
        total += 0.9 * v2 + 0.1 * v4;
      }
      expected = total / empties.length;
    }

    if (expected > bestVal) {
      bestVal = expected;
      bestDir = CODE_TO_DIR[dirCode];
    }
  }
  return bestDir;
}

function sha256Hex(str) {
  return crypto.createHash("sha256").update(str).digest("hex");
}

function runPolicy({ seed, agentId, agentTier, policyName, notes, chooseMove, scripts }) {
  const t0 = performance.now();
  const env = createEnv({ seed, keepPlayingAfterWin: true, scripts });
  const actions = [];
  let endReason = "no_legal_moves";
  let solveMove = null;

  for (let step = 0; step < MAX_MOVES; step++) {
    if (env.getMaxTile() >= TARGET_TILE) {
      endReason = "reached_target_4096";
      solveMove = actions.length;
      break;
    }
    if (env.isTerminated()) {
      endReason = "game_over";
      break;
    }
    const dir = chooseMove(env, step);
    if (!dir) {
      endReason = "no_legal_moves";
      break;
    }
    const res = env.step(dir);
    if (!res.moved) {
      endReason = "illegal_noop";
      break;
    }
    actions.push(dir);
    if (env.getMaxTile() >= TARGET_TILE) {
      endReason = "reached_target_4096";
      solveMove = actions.length;
      break;
    }
    if (res.terminated) {
      endReason = "game_over";
      break;
    }
  }

  if (actions.length === MAX_MOVES && solveMove === null && !env.isTerminated()) {
    endReason = "max_moves";
  }

  const t1 = performance.now();
  const elapsedSec = Math.max((t1 - t0) / 1000, 1e-6);

  // Double-run verification on two independent fresh Node vm contexts
  const v1 = replayTape(seed, actions, { keepPlayingAfterWin: true, scripts });
  const v2 = replayTape(seed, actions, { keepPlayingAfterWin: true, scripts });

  const solved = v1.max_tile >= TARGET_TILE;
  const match =
    v1.hash === v2.hash &&
    v1.score === v2.score &&
    v1.max_tile === v2.max_tile &&
    v1.over === v2.over &&
    v1.won === v2.won &&
    v1.score === env.getScore() &&
    v1.max_tile === env.getMaxTile();

  if (!match) {
    throw new Error(
      `Double-run determinism check FAILED for ${agentId} (seed=${seed}): v1=${v1.hash}, v2=${v2.hash}`
    );
  }

  const actionsHash = sha256Hex(JSON.stringify(actions));
  const verifiedAt = new Date().toISOString();
  const movesPerSec = Number((actions.length / elapsedSec).toFixed(2));
  const fileName = `${GAME_ID}_${agentId}_seed${seed}.json`;
  const outPath = path.join(RUNS_DIR, fileName);

  const record = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: PINNED_SHA,
    level_id: LEVEL_ID,
    rng_seed: seed,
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
      target_tile: TARGET_TILE,
      solved,
      end_reason: endReason,
      solve_move: solveMove,
      max_tile: v1.max_tile,
      moves: actions.length,
      empty_cells: v1.empty_cells,
      over: v1.over,
      won_2048: v1.won,
      policy: policyName,
      reused_adapter: "harness/adapters/ext_2048/adapter.js",
      upstream_repo: UPSTREAM_REPO,
      upstream_license: "MIT",
      rng_algo: "mulberry32",
      actions_sha256: `sha256:${actionsHash}`,
      elapsed_sec: Number(elapsedSec.toFixed(4)),
      throughput_moves_per_sec: movesPerSec,
      verified_double_run_hashes: [v1.hash, v2.hash],
    },
  };

  fs.writeFileSync(outPath, JSON.stringify(record, null, 2) + "\n", "utf8");
  return { fileName, outPath, record };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const scripts = loadUpstreamScripts();
  const runs = [];

  for (const seed of SEEDS) {
    // 1. Baseline: deterministic cyclic fixed-order move schedule D -> R -> L -> U
    const cycleOrder = ["D", "R", "L", "U"];
    let cursor = 0;
    const baseRes = runPolicy({
      seed,
      agentId: "baseline_cyclic",
      agentTier: "baseline",
      policyName: "cyclic_DRLU",
      notes: `Deterministic cyclic fixed-order moves (D,R,L,U) targeting tile ${TARGET_TILE} over unmodified gabrielecirulli/2048 in Node vm (seed=${seed}, Mulberry32).`,
      scripts,
      chooseMove: (env) => {
        for (let i = 0; i < cycleOrder.length; i++) {
          const idx = (cursor + i) % cycleOrder.length;
          const dir = cycleOrder[idx];
          if (env.canMoveDir(dir)) {
            cursor = (idx + 1) % cycleOrder.length;
            return dir;
          }
        }
        return null;
      },
    });
    runs.push(baseRes);

    // 2. Solver: lightweight depth-1 Expectimax with snake-weight heuristic
    const solverRes = runPolicy({
      seed,
      agentId: "expectimax_snake_d1",
      agentTier: "solver",
      policyName: "expectimax_snake_d1",
      notes: `Depth-1 Expectimax (1-ply max + exact chance expectation) with snake-weight corner + empty-cell + smoothness heuristic targeting tile ${TARGET_TILE} over unmodified gabrielecirulli/2048 in Node vm (seed=${seed}, Mulberry32).`,
      scripts,
      chooseMove: (env) => chooseExpectimaxD1Move(env),
    });
    runs.push(solverRes);
  }

  const summary = {
    game_id: GAME_ID,
    upstream_repo: UPSTREAM_REPO,
    commit_sha: PINNED_SHA,
    upstream_license: "MIT",
    reused_adapter: "harness/adapters/ext_2048/adapter.js (read-only)",
    level_id: LEVEL_ID,
    win_condition: {
      description: "Strict hard clear target: reach the 4096 tile on standard 4x4 2048 (keepPlayingAfterWin=true, max_moves=20000). Honest solved=false whenever 4096 is not reached.",
      target_tile: TARGET_TILE,
      keep_playing_after_win: true,
      max_moves_budget: MAX_MOVES,
    },
    seeds: SEEDS,
    tick_rate_hz: 0.0,
    generated_at: new Date().toISOString(),
    runs: runs.map(({ fileName, record }) => ({
      name: `${record.agent_id}_seed${record.rng_seed}`,
      agent_id: record.agent_id,
      agent_tier: record.agent_tier,
      policy: record.extra.policy,
      seed: record.rng_seed,
      replay_file: `submissions/runs/${fileName}`,
      solved: record.extra.solved,
      end_reason: record.extra.end_reason,
      solve_move: record.extra.solve_move,
      won_2048: record.extra.won_2048,
      over: record.extra.over,
      max_tile: record.extra.max_tile,
      final_score: record.final_score,
      frames_or_moves: record.frames_or_moves,
      empty_cells: record.extra.empty_cells,
      actions_sha256: record.extra.actions_sha256,
      determinism_hash: record.determinism_hash,
      verified_double_run: record.verified_double_run,
      elapsed_sec: record.extra.elapsed_sec,
      throughput_moves_per_sec: record.extra.throughput_moves_per_sec,
    })),
  };

  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + "\n", "utf8");
  console.log(JSON.stringify(summary, null, 2));
}

main();
