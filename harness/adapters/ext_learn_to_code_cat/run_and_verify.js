'use strict';

const fs = require('fs');
const path = require('path');
const {
  GAME_ID,
  TICK_RATE_HZ,
  createEnv,
} = require('./adapter');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');
const SEED = 42;
const LEVEL_ID = 'l1';
const MAX_SIM_STEPS = 500;

// Upstream direction encoding: 0=up, 1=right, 2=down, 3=left
const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];

function buildStaticGrid(snap) {
  const w = snap.worldWidth;
  const h = snap.worldHeight;
  const grid = new Uint8Array(w * h); // 1 = static building/smokestack/platform
  for (const b of snap.solidBlocks) {
    if (b.isUser) continue;
    for (let y = Math.max(0, b.y); y < Math.min(h, b.y + b.h); y++) {
      for (let x = Math.max(0, b.x); x < Math.min(w, b.x + b.w); x++) {
        grid[y * w + x] = 1;
      }
    }
  }
  return { w, h, grid };
}

function manhattan(x1, y1, x2, y2) {
  return Math.abs(x1 - x2) + Math.abs(y1 - y2);
}

/**
 * Compute exact BFS distance-to-goal map over walkable cells (ignoring dynamic user blocks).
 */
function computeBfsDist(snap) {
  const { w, h, grid } = buildStaticGrid(snap);
  const INF = 1e9;
  const dist = new Int32Array(w * h).fill(INF);
  const qx = [];
  const qy = [];
  let head = 0;

  dist[snap.goalY * w + snap.goalX] = 0;
  qx.push(snap.goalX);
  qy.push(snap.goalY);

  while (head < qx.length) {
    const cx = qx[head];
    const cy = qy[head];
    head += 1;
    const cd = dist[cy * w + cx];
    for (let d = 0; d < 4; d++) {
      const nx = cx + DX[d];
      const ny = cy + DY[d];
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const idx = ny * w + nx;
      if (grid[idx] === 1 || dist[idx] <= cd + 1) continue;
      dist[idx] = cd + 1;
      qx.push(nx);
      qy.push(ny);
    }
  }
  return { w, h, grid, dist, INF };
}

function doubleRunVerify(seed, actions) {
  const r1 = createEnv({ seed }).replayActions(actions);
  const r2 = createEnv({ seed }).replayActions(actions);
  if (r1.determinism_hash !== r2.determinism_hash) {
    throw new Error(
      `DOUBLE-RUN MISMATCH for seed=${seed}: ${r1.determinism_hash} !== ${r2.determinism_hash}`
    );
  }
  return r1;
}

function computeProgress(trajectory, goalX, goalY) {
  if (!trajectory.length) return { startDist: 0, minDist: 0, finalDist: 0 };
  const startDist = manhattan(trajectory[0][0], trajectory[0][1], goalX, goalY);
  let minDist = startDist;
  for (const [x, y] of trajectory) {
    const d = manhattan(x, y, goalX, goalY);
    if (d < minDist) minDist = d;
  }
  const last = trajectory[trajectory.length - 1];
  const finalDist = manhattan(last[0], last[1], goalX, goalY);
  return { startDist, minDist, finalDist };
}

function runBaseline(seed) {
  const probe = createEnv({ seed });
  const initSnap = probe.applyAction('START_GAME');
  probe.applyAction('START_CAT');

  const actions = ['START_GAME', 'START_CAT'];
  let steps = 0;
  while (steps < MAX_SIM_STEPS) {
    const s = probe.applyAction('STEP');
    actions.push('STEP');
    steps += 1;
    if (s.gameOver || s.levelComplete) break;
  }

  const verified = doubleRunVerify(seed, actions);
  const prog = computeProgress(verified.trajectory, initSnap.goalX, initSnap.goalY);
  const solved = verified.snapshot.levelComplete;
  const finalScore = solved
    ? 1000 - verified.userBlocksPlaced * 10 - verified.stepsExecuted
    : Math.max(0, prog.startDist - prog.minDist);

  return {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: verified.commitSha,
    level_id: LEVEL_ID,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: finalScore,
    frames_or_moves: verified.stepsExecuted,
    metric_label: 'puzzle_score',
    higher_is_better: true,
    determinism_hash: verified.determinism_hash,
    agent_id: 'baseline_noop',
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: solved
      ? 'Baseline unexpectedly solved the level.'
      : `Baseline places 0 blocks; cat starts at (${initSnap.catX},${initSnap.catY}) dir=${initSnap.catDir} and fails (${verified.snapshot.gameOver ? verified.snapshot.gameOverReason : 'max steps reached'}).`,
    extra: {
      solved,
      game_over: verified.snapshot.gameOver,
      game_over_reason: verified.snapshot.gameOverReason,
      cat_start: [initSnap.catX, initSnap.catY, initSnap.catDir],
      cat_end: [verified.snapshot.catX, verified.snapshot.catY, verified.snapshot.catDir],
      goal: [initSnap.goalX, initSnap.goalY],
      user_blocks_placed: verified.userBlocksPlaced,
      steps_executed: verified.stepsExecuted,
      min_manhattan_dist_to_goal: prog.minDist,
      final_manhattan_dist_to_goal: prog.finalDist,
      math_random_calls: verified.rngCalls,
    },
  };
}

/**
 * Closed-loop BFS-guided reactive block-placement agent:
 * Because upstream Cat.update() also runs random background AI movement/curiosity
 * turns on top of CatScript (moveDelay=1-3s, curiosity/laziness), static pre-planned
 * block layouts diverge mid-run. This solver reacts to the live cat pose before each
 * STEP and places 1x1 user blocks to trigger upstream turnRight() (= 90° CCW) when
 * steering down the static BFS gradient toward (goalX, goalY).
 */
function runReactiveSolver(seed) {
  const probe = createEnv({ seed });
  const initSnap = probe.applyAction('START_GAME');
  const { w, h, grid, dist, INF } = computeBfsDist(initSnap);
  const placedSet = new Set();
  const placedCoords = [];

  const inBounds = (x, y) => x >= 0 && x < w && y >= 0 && y < h;
  const isBlocked = (x, y) => !inBounds(x, y) || grid[y * w + x] === 1 || placedSet.has(`${x},${y}`);
  const cellDist = (x, y) => (isBlocked(x, y) ? INF : dist[y * w + x]);

  const actions = ['START_GAME', 'START_CAT'];
  let snap = probe.applyAction('START_CAT');

  let steps = 0;
  while (steps < MAX_SIM_STEPS && !snap.levelComplete && !snap.gameOver) {
    const cx = snap.catX;
    const cy = snap.catY;
    const cd = snap.catDir;
    const curD = dist[cy * w + cx];

    const nx = cx + DX[cd];
    const ny = cy + DY[cd];
    const dStraight = cellDist(nx, ny);

    // Candidate direction after hitting a user block at (nx, ny): CCW 90 deg
    const turnDir = (cd + 3) % 4;
    const dTurn = cellDist(cx + DX[turnDir], cy + DY[turnDir]);

    // Check if placing a block at (nx, ny) is legal and strictly helps steer toward goal
    const canPlaceAhead =
      inBounds(nx, ny) &&
      grid[ny * w + nx] === 0 &&
      !placedSet.has(`${nx},${ny}`) &&
      !(nx === snap.goalX && ny === snap.goalY) &&
      !(nx === cx && ny === cy);

    if (canPlaceAhead) {
      const straightIsBad = dStraight >= curD || dStraight >= INF;
      const straightOvershoots = !inBounds(nx, ny);
      const turnImproves = dTurn < curD || (straightIsBad && dTurn < dStraight);
      if (straightOvershoots || (straightIsBad && turnImproves)) {
        const act = `PLACE:${nx},${ny}`;
        probe.applyAction(act);
        actions.push(act);
        placedSet.add(`${nx},${ny}`);
        placedCoords.push([nx, ny]);
      }
    }

    snap = probe.applyAction('STEP');
    actions.push('STEP');
    steps += 1;
  }

  const verified = doubleRunVerify(seed, actions);
  const prog = computeProgress(verified.trajectory, initSnap.goalX, initSnap.goalY);
  const solved = verified.snapshot.levelComplete;
  const finalScore = solved
    ? 1000 - verified.userBlocksPlaced * 10 - verified.stepsExecuted
    : Math.max(0, prog.startDist - prog.minDist);

  return {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: verified.commitSha,
    level_id: LEVEL_ID,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: finalScore,
    frames_or_moves: verified.stepsExecuted,
    metric_label: 'puzzle_score',
    higher_is_better: true,
    determinism_hash: verified.determinism_hash,
    agent_id: 'reactive_bfs_block_solver',
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `Closed-loop BFS-guided solver places ${verified.userBlocksPlaced} user blocks to steer the cat to (${initSnap.goalX},${initSnap.goalY}) in ${verified.stepsExecuted} steps under unmodified upstream physics (including background Cat.update() wandering & turnRight()=CCW 90°).`,
    extra: {
      solved,
      game_over: verified.snapshot.gameOver,
      game_over_reason: verified.snapshot.gameOverReason,
      cat_start: [initSnap.catX, initSnap.catY, initSnap.catDir],
      cat_end: [verified.snapshot.catX, verified.snapshot.catY, verified.snapshot.catDir],
      goal: [initSnap.goalX, initSnap.goalY],
      user_blocks_placed: verified.userBlocksPlaced,
      placed_block_coords: placedCoords,
      steps_executed: verified.stepsExecuted,
      min_manhattan_dist_to_goal: prog.minDist,
      final_manhattan_dist_to_goal: prog.finalDist,
      math_random_calls: verified.rngCalls,
    },
  };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  const baseline = runBaseline(SEED);
  const solver = runReactiveSolver(SEED);

  // Check seed sensitivity (seed=99 vs seed=42)
  const altEnv = createEnv({ seed: 99 });
  const altSnap = altEnv.applyAction('START_GAME');
  const altRun = createEnv({ seed: 99 }).replayActions(['START_GAME', 'START_CAT', 'STEP', 'STEP', 'STEP']);
  const baseShort = createEnv({ seed: SEED }).replayActions(['START_GAME', 'START_CAT', 'STEP', 'STEP', 'STEP']);

  const baselinePath = path.join(RUNS_DIR, `${GAME_ID}_${LEVEL_ID}_baseline_noop_seed${SEED}.json`);
  const solverPath = path.join(RUNS_DIR, `${GAME_ID}_${LEVEL_ID}_reactive_bfs_block_solver_seed${SEED}.json`);

  fs.writeFileSync(baselinePath, JSON.stringify(baseline, null, 2) + '\n', 'utf8');
  fs.writeFileSync(solverPath, JSON.stringify(solver, null, 2) + '\n', 'utf8');

  console.log(JSON.stringify({
    seed: SEED,
    seed_sensitive: altRun.determinism_hash !== baseShort.determinism_hash,
    seed42_start: baseShort.trajectory[0],
    seed99_start: [altSnap.catX, altSnap.catY, altSnap.catDir],
    baseline: {
      file: path.relative(REPO_ROOT, baselinePath),
      solved: baseline.extra.solved,
      game_over: baseline.extra.game_over,
      game_over_reason: baseline.extra.game_over_reason,
      user_blocks_placed: baseline.extra.user_blocks_placed,
      steps: baseline.frames_or_moves,
      final_score: baseline.final_score,
      cat_end: baseline.extra.cat_end,
      hash: baseline.determinism_hash,
    },
    solver: {
      file: path.relative(REPO_ROOT, solverPath),
      solved: solver.extra.solved,
      game_over: solver.extra.game_over,
      game_over_reason: solver.extra.game_over_reason,
      user_blocks_placed: solver.extra.user_blocks_placed,
      steps: solver.frames_or_moves,
      final_score: solver.final_score,
      cat_end: solver.extra.cat_end,
      min_dist: solver.extra.min_manhattan_dist_to_goal,
      hash: solver.determinism_hash,
    },
  }, null, 2));
}

main();
