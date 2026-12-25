'use strict';

const fs = require('fs');
const path = require('path');
const { performance } = require('perf_hooks');
const {
  PINNED_SHA,
  TICK_RATE_HZ,
  DIR_DELTAS,
  NUM_TO_DIR,
  createSnakeEnv,
} = require('./adapter');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');
const SEED = 42;
const BOARD_W = 400;
const BOARD_H = 400;
const MAX_MOVES = 2000;

function isValidMove(dirNum, currentDir, length) {
  if (length > 1 && Math.abs(dirNum - currentDir) === 2) return false;
  return true;
}

function isPassable(grid, r, c) {
  if (r < 0 || r >= grid.length || c < 0 || c >= grid[0].length) return false;
  return grid[r][c] <= 0; // 0 = empty, -1 = food
}

function bfsFirstStep(grid, start, goal, currentDir, length) {
  const rows = grid.length;
  const cols = grid[0].length;
  const visited = Array.from({ length: rows }, () => new Uint8Array(cols));
  const queue = [];

  visited[start.row][start.col] = 1;
  for (let d = 0; d < 4; d++) {
    if (!isValidMove(d, currentDir, length)) continue;
    const [dr, dc] = DIR_DELTAS[d];
    const nr = start.row + dr;
    const nc = start.col + dc;
    if (!isPassable(grid, nr, nc)) continue;
    if (nr === goal.row && nc === goal.col) return d;
    visited[nr][nc] = 1;
    queue.push({ row: nr, col: nc, firstDir: d });
  }

  let qi = 0;
  while (qi < queue.length) {
    const cur = queue[qi++];
    for (let d = 0; d < 4; d++) {
      const [dr, dc] = DIR_DELTAS[d];
      const nr = cur.row + dr;
      const nc = cur.col + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      if (visited[nr][nc] || !isPassable(grid, nr, nc)) continue;
      if (nr === goal.row && nc === goal.col) return cur.firstDir;
      visited[nr][nc] = 1;
      queue.push({ row: nr, col: nc, firstDir: cur.firstDir });
    }
  }
  return null;
}

function floodFillCount(grid, startR, startC, maxVisit = 256) {
  const rows = grid.length;
  const cols = grid[0].length;
  const visited = Array.from({ length: rows }, () => new Uint8Array(cols));
  const stack = [[startR, startC]];
  visited[startR][startC] = 1;
  let count = 0;

  while (stack.length > 0 && count < maxVisit) {
    const [r, c] = stack.pop();
    count += 1;
    for (let d = 0; d < 4; d++) {
      const [dr, dc] = DIR_DELTAS[d];
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      if (visited[nr][nc] || !isPassable(grid, nr, nc)) continue;
      visited[nr][nc] = 1;
      stack.push([nr, nc]);
    }
  }
  return count;
}

function chooseSolverAction(state) {
  const { grid, snakeHead, food, currentDirection, length } = state;
  if (!snakeHead) return 'R';

  // 1. Prefer shortest safe BFS path to the apple
  if (food) {
    const pathDir = bfsFirstStep(grid, snakeHead, food, currentDirection, length);
    if (pathDir !== null) {
      const [dr, dc] = DIR_DELTAS[pathDir];
      const space = floodFillCount(grid, snakeHead.row + dr, snakeHead.col + dc, 400);
      // Avoid diving straight into a tiny dead-end smaller than snake length
      if (space >= Math.min(length + 2, 120)) {
        return NUM_TO_DIR[pathDir];
      }
    }
  }

  // 2. Fallback: pick valid safe neighbor maximizing reachable free space (tie-break: Manhattan to food)
  let bestDir = null;
  let bestKey = -Infinity;
  for (let d = 0; d < 4; d++) {
    if (!isValidMove(d, currentDirection, length)) continue;
    const [dr, dc] = DIR_DELTAS[d];
    const nr = snakeHead.row + dr;
    const nc = snakeHead.col + dc;
    if (!isPassable(grid, nr, nc)) continue;
    const space = floodFillCount(grid, nr, nc, 400);
    const dist = food ? Math.abs(nr - food.row) + Math.abs(nc - food.col) : 0;
    const key = space * 1000 - dist;
    if (key > bestKey) {
      bestKey = key;
      bestDir = d;
    }
  }

  if (bestDir !== null) return NUM_TO_DIR[bestDir];
  // No safe move left; continue current direction
  return NUM_TO_DIR[currentDirection] || 'R';
}

function runBaseline(seed, maxMoves = MAX_MOVES) {
  const t0 = performance.now();
  const env = createSnakeEnv({ seed, width: BOARD_W, height: BOARD_H });
  const actions = ['R']; // initial move executed by startAIGame()
  while (env.isAlive() && !env.isWon() && env.getMoves() < maxMoves) {
    const a = 'R';
    const prev = env.getMoves();
    env.step(a);
    if (env.getMoves() > prev) actions.push(a);
  }
  const elapsedSec = (performance.now() - t0) / 1000;
  return {
    actions,
    state: env.getState(),
    hash: env.computeHash(actions),
    elapsedSec,
  };
}

function runSolver(seed, maxMoves = MAX_MOVES) {
  const t0 = performance.now();
  const env = createSnakeEnv({ seed, width: BOARD_W, height: BOARD_H });
  const actions = ['R']; // initial move executed by startAIGame()
  while (env.isAlive() && !env.isWon() && env.getMoves() < maxMoves) {
    const st = env.getState();
    const a = chooseSolverAction(st);
    const prev = env.getMoves();
    env.step(a);
    if (env.getMoves() > prev) actions.push(a);
  }
  const elapsedSec = (performance.now() - t0) / 1000;
  return {
    actions,
    state: env.getState(),
    hash: env.computeHash(actions),
    elapsedSec,
  };
}

function replayAndVerify(seed, actions) {
  const env = createSnakeEnv({ seed, width: BOARD_W, height: BOARD_H });
  for (let i = 1; i < actions.length; i++) {
    if (!env.isAlive() || env.isWon()) break;
    env.step(actions[i]);
  }
  return {
    state: env.getState(),
    hash: env.computeHash(actions),
  };
}

function buildReplayJson({ agentId, agentTier, policy, notes, run, verifyHash, endReason }) {
  return {
    schema_version: '1.0',
    game_id: 'ext_js_snake',
    commit_sha: PINNED_SHA,
    level_id: `board-${run.state.rows - 2}x${run.state.cols - 2}`,
    rng_seed: SEED,
    tick_rate_hz: TICK_RATE_HZ,
    actions: run.actions,
    final_score: run.state.length,
    frames_or_moves: run.state.moves,
    metric_label: 'snake_length',
    higher_is_better: true,
    determinism_hash: `sha256:${run.hash}`,
    agent_id: agentId,
    agent_tier: agentTier,
    verified_at: new Date().toISOString(),
    verified_double_run: run.hash === verifyHash,
    notes,
    extra: {
      apples_eaten: Math.max(0, run.state.length - 1),
      alive: run.state.alive,
      won: run.state.won,
      end_reason: endReason,
      board_rows_total: run.state.rows,
      board_cols_total: run.state.cols,
      policy,
      upstream_repo: 'https://github.com/patorjk/JavaScript-Snake',
      upstream_license: 'MIT',
      rng_algo: 'mulberry32',
      elapsed_sec: Number(run.elapsedSec.toFixed(4)),
      throughput_moves_per_sec: Number((run.state.moves / Math.max(run.elapsedSec, 1e-6)).toFixed(2)),
      verified_double_run_hashes: [run.hash, verifyHash],
      final_snake_head: run.state.snakeHead,
      final_food: run.state.food,
    },
  };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  // 1. Baseline (straight right) + double-run verify
  const baseRun = runBaseline(SEED);
  const baseVerify = replayAndVerify(SEED, baseRun.actions);
  if (baseRun.hash !== baseVerify.hash) {
    throw new Error(`Baseline determinism mismatch: ${baseRun.hash} !== ${baseVerify.hash}`);
  }
  const baseEnd = baseRun.state.won ? 'win' : (baseRun.state.alive ? 'move_cap' : 'death');
  const basePath = path.join(RUNS_DIR, 'ext_js_snake_baseline_straight_seed42.json');
  fs.writeFileSync(
    basePath,
    JSON.stringify(
      buildReplayJson({
        agentId: 'straight_right_baseline',
        agentTier: 'baseline',
        policy: 'constant_right',
        notes: 'Constant-right baseline over unmodified patorjk/JavaScript-Snake in Node vm (seed=42, Mulberry32).',
        run: baseRun,
        verifyHash: baseVerify.hash,
        endReason: baseEnd,
      }),
      null,
      2,
    ) + '\n',
    'utf8',
  );

  // 2. BFS safe-path / apple-chase solver + double-run verify
  const solverRun = runSolver(SEED);
  const solverVerify = replayAndVerify(SEED, solverRun.actions);
  if (solverRun.hash !== solverVerify.hash) {
    throw new Error(`Solver determinism mismatch: ${solverRun.hash} !== ${solverVerify.hash}`);
  }
  const solverEnd = solverRun.state.won ? 'win' : (solverRun.state.alive ? 'move_cap' : 'death');
  const solverPath = path.join(RUNS_DIR, 'ext_js_snake_apple_chase_solver_seed42.json');
  fs.writeFileSync(
    solverPath,
    JSON.stringify(
      buildReplayJson({
        agentId: 'bfs_apple_chase_solver',
        agentTier: 'solver',
        policy: 'bfs_shortest_path_with_flood_fill_fallback',
        notes: 'BFS shortest safe path + flood-fill fallback solver over unmodified patorjk/JavaScript-Snake in Node vm (seed=42, Mulberry32).',
        run: solverRun,
        verifyHash: solverVerify.hash,
        endReason: solverEnd,
      }),
      null,
      2,
    ) + '\n',
    'utf8',
  );

  // 3. Seed sensitivity check (seed=99)
  const seed99Base = runBaseline(99, MAX_MOVES);

  console.log(JSON.stringify({
    baseline: {
      path: basePath,
      final_score_length: baseRun.state.length,
      apples_eaten: Math.max(0, baseRun.state.length - 1),
      moves: baseRun.state.moves,
      end_reason: baseEnd,
      elapsed_sec: Number(baseRun.elapsedSec.toFixed(4)),
      hash: `sha256:${baseRun.hash}`,
      double_run_match: baseRun.hash === baseVerify.hash,
    },
    solver: {
      path: solverPath,
      final_score_length: solverRun.state.length,
      apples_eaten: Math.max(0, solverRun.state.length - 1),
      moves: solverRun.state.moves,
      end_reason: solverEnd,
      elapsed_sec: Number(solverRun.elapsedSec.toFixed(4)),
      hash: `sha256:${solverRun.hash}`,
      double_run_match: solverRun.hash === solverVerify.hash,
    },
    seed99_baseline_hash: `sha256:${seed99Base.hash}`,
    seed_sensitive: seed99Base.hash !== baseRun.hash,
  }, null, 2));
}

main();
