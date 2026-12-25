'use strict';

const fs = require('fs');
const path = require('path');
const { performance } = require('perf_hooks');
const {
  PINNED_SHA,
  TICK_RATE_HZ,
  createTetrisEnv,
} = require('./adapter');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');
const SEED = 42;
const MAX_TICKS = 36000; // 10 minutes @ 60 Hz

function eachBlock(blocksArr, dir, x, y, fn) {
  const mask = blocksArr[dir];
  let row = 0;
  let col = 0;
  for (let bit = 0x8000; bit > 0; bit >>= 1) {
    if (mask & bit) fn(x + col, y + row);
    if (++col === 4) {
      col = 0;
      row += 1;
    }
  }
}

function isOccupied(grid, nx, ny, blocksArr, dir, x, y) {
  let occ = false;
  eachBlock(blocksArr, dir, x, y, (bx, by) => {
    if (bx < 0 || bx >= nx || by < 0 || by >= ny || grid[by][bx]) {
      occ = true;
    }
  });
  return occ;
}

function simulateClearLinesUpstream(grid, nx, ny) {
  // Mirrors upstream removeLines() verbatim: for (y = ny; y > 0; --y)
  let cleared = 0;
  const g = grid.map((row) => row.slice());
  for (let y = ny; y > 0; --y) {
    if (y >= ny) continue; // upstream getBlock(x, ny) is undefined -> never complete
    let complete = true;
    for (let x = 0; x < nx; x++) {
      if (!g[y][x]) {
        complete = false;
        break;
      }
    }
    if (complete) {
      for (let yy = y; yy >= 0; --yy) {
        for (let x = 0; x < nx; x++) {
          g[yy][x] = yy === 0 ? 0 : g[yy - 1][x];
        }
      }
      y += 1;
      cleared += 1;
    }
  }
  return { grid: g, cleared };
}

function evaluateBoard(grid, nx, ny, cleared) {
  const heights = new Array(nx).fill(0);
  let holes = 0;
  let aggregateHeight = 0;

  for (let x = 0; x < nx; x++) {
    let seenBlock = false;
    for (let y = 0; y < ny; y++) {
      if (grid[y][x]) {
        if (!seenBlock) {
          heights[x] = ny - y;
          aggregateHeight += heights[x];
          seenBlock = true;
        }
      } else if (seenBlock) {
        holes += 1;
      }
    }
  }

  let bumpiness = 0;
  for (let x = 0; x < nx - 1; x++) {
    bumpiness += Math.abs(heights[x] - heights[x + 1]);
  }

  // Standard height/hole/bumpiness/line-clear heuristic weights
  return (
    0.760666 * cleared -
    0.510066 * aggregateHeight -
    0.35663 * holes -
    0.184483 * bumpiness
  );
}

function chooseBestPlan(rawState) {
  const { nx, ny, current, board } = rawState;
  const grid = board.map((rowStr) => Array.from(rowStr, (ch) => (ch === '.' ? 0 : 1)));
  const blocksArr = current.blocks;

  let bestScore = -Infinity;
  let bestPlan = { targetDir: current.dir, targetX: current.x };

  for (let rotSteps = 0; rotSteps < 4; rotSteps++) {
    // Check rotation sequence at spawn (x, y) is legal
    let dir = current.dir;
    let rotOk = true;
    for (let r = 0; r < rotSteps; r++) {
      const nextDir = dir === 3 ? 0 : dir + 1;
      if (isOccupied(grid, nx, ny, blocksArr, nextDir, current.x, current.y)) {
        rotOk = false;
        break;
      }
      dir = nextDir;
    }
    if (!rotOk) continue;

    // Try every horizontally reachable x from current.x at current.y
    for (let targetX = -2; targetX < nx + 2; targetX++) {
      if (isOccupied(grid, nx, ny, blocksArr, dir, targetX, current.y)) continue;

      // Verify straight horizontal path at current.y
      const stepX = targetX > current.x ? 1 : -1;
      let pathOk = true;
      for (let x = current.x; x !== targetX; x += stepX) {
        if (isOccupied(grid, nx, ny, blocksArr, dir, x + stepX, current.y)) {
          pathOk = false;
          break;
        }
      }
      if (!pathOk) continue;

      // Hard-drop to landing y
      let dropY = current.y;
      while (!isOccupied(grid, nx, ny, blocksArr, dir, targetX, dropY + 1)) {
        dropY += 1;
      }

      // Place piece on cloned grid
      const placed = grid.map((row) => row.slice());
      eachBlock(blocksArr, dir, targetX, dropY, (bx, by) => {
        if (by >= 0 && by < ny && bx >= 0 && bx < nx) {
          placed[by][bx] = 1;
        }
      });

      const { grid: clearedGrid, cleared } = simulateClearLinesUpstream(placed, nx, ny);
      const val = evaluateBoard(clearedGrid, nx, ny, cleared);
      if (val > bestScore) {
        bestScore = val;
        bestPlan = { targetDir: dir, targetX };
      }
    }
  }

  return bestPlan;
}

function runBaseline(seed, maxTicks = MAX_TICKS) {
  const t0 = performance.now();
  const env = createTetrisEnv({ seed });
  const actions = [];
  while (env.isPlaying() && env.getTick() < maxTicks) {
    const a = 'N';
    actions.push(a);
    env.step(a);
  }
  const elapsedSec = (performance.now() - t0) / 1000;
  const metrics = env.getMetrics();
  const hash = env.computeHash(actions);
  return { actions, metrics, hash, elapsedSec };
}

function runSolver(seed, maxTicks = MAX_TICKS) {
  const t0 = performance.now();
  const env = createTetrisEnv({ seed });
  const actions = [];
  let lastPiecesLocked = -1;
  let plan = null;

  while (env.isPlaying() && env.getTick() < maxTicks) {
    const st = env.getRawState();
    const locked = env.getPiecesLocked();
    if (locked !== lastPiecesLocked && st.current) {
      plan = chooseBestPlan(st);
      lastPiecesLocked = locked;
    }

    let a = 'D';
    if (plan && st.current) {
      if (st.current.dir !== plan.targetDir) {
        a = 'U';
      } else if (st.current.x > plan.targetX) {
        a = 'L';
      } else if (st.current.x < plan.targetX) {
        a = 'R';
      } else {
        a = 'D';
      }
    }
    actions.push(a);
    env.step(a);
  }

  const elapsedSec = (performance.now() - t0) / 1000;
  const metrics = env.getMetrics();
  const hash = env.computeHash(actions);
  return { actions, metrics, hash, elapsedSec };
}

function replayAndVerify(seed, actions) {
  const env = createTetrisEnv({ seed });
  for (const a of actions) {
    if (!env.isPlaying()) break;
    env.step(a);
  }
  return {
    metrics: env.getMetrics(),
    hash: env.computeHash(actions),
  };
}

function buildReplayJson({ agentId, agentTier, notes, policy, run, verifyHash, endReason }) {
  return {
    schema_version: '1.0',
    game_id: 'ext_js_tetris',
    commit_sha: PINNED_SHA,
    level_id: 'standard-10x20',
    rng_seed: SEED,
    tick_rate_hz: TICK_RATE_HZ,
    actions: run.actions,
    final_score: run.metrics.score,
    frames_or_moves: run.metrics.tick,
    metric_label: 'score',
    higher_is_better: true,
    determinism_hash: `sha256:${run.hash}`,
    agent_id: agentId,
    agent_tier: agentTier,
    verified_at: new Date().toISOString(),
    verified_double_run: run.hash === verifyHash,
    notes,
    extra: {
      rows_cleared: run.metrics.rows,
      pieces_locked: run.metrics.pieces_locked,
      end_reason: endReason,
      playing: run.metrics.playing,
      policy,
      upstream_repo: 'https://github.com/jakesgordon/javascript-tetris',
      upstream_license: 'MIT',
      rng_algo: 'mulberry32',
      elapsed_sec: Number(run.elapsedSec.toFixed(4)),
      throughput_ticks_per_sec: Number((run.metrics.tick / Math.max(run.elapsedSec, 1e-6)).toFixed(2)),
      verified_double_run_hashes: [run.hash, verifyHash],
      final_current: run.metrics.current,
      final_next: run.metrics.next,
    },
  };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  // 1. Baseline (no-op) + double-run verify
  const baseRun = runBaseline(SEED);
  const baseVerify = replayAndVerify(SEED, baseRun.actions);
  if (baseRun.hash !== baseVerify.hash) {
    throw new Error(`Baseline determinism mismatch: ${baseRun.hash} !== ${baseVerify.hash}`);
  }
  const baseOutPath = path.join(RUNS_DIR, 'ext_js_tetris_baseline_noop_seed42.json');
  const baseJson = buildReplayJson({
    agentId: 'noop_baseline',
    agentTier: 'baseline',
    notes: 'No-input baseline over unmodified jakesgordon/javascript-tetris in Node vm (seed=42, Mulberry32, 60 Hz).',
    policy: 'noop_gravity_only',
    run: baseRun,
    verifyHash: baseVerify.hash,
    endReason: baseRun.metrics.playing ? 'tick_cap' : 'game_over',
  });
  fs.writeFileSync(baseOutPath, JSON.stringify(baseJson, null, 2) + '\n', 'utf8');

  // 2. Height/hole-minimizing placement solver + double-run verify
  const solverRun = runSolver(SEED);
  const solverVerify = replayAndVerify(SEED, solverRun.actions);
  if (solverRun.hash !== solverVerify.hash) {
    throw new Error(`Solver determinism mismatch: ${solverRun.hash} !== ${solverVerify.hash}`);
  }
  const solverOutPath = path.join(RUNS_DIR, 'ext_js_tetris_height_hole_solver_seed42.json');
  const solverJson = buildReplayJson({
    agentId: 'height_hole_solver',
    agentTier: 'solver',
    notes: '1-piece greedy height/hole/bumpiness/line-clear placement solver over unmodified jakesgordon/javascript-tetris in Node vm (seed=42, Mulberry32, 60 Hz).',
    policy: 'greedy_height_hole_bumpiness_lines',
    run: solverRun,
    verifyHash: solverVerify.hash,
    endReason: solverRun.metrics.playing ? 'tick_cap' : 'game_over',
  });
  fs.writeFileSync(solverOutPath, JSON.stringify(solverJson, null, 2) + '\n', 'utf8');

  // 3. Seed sensitivity sanity check (seed=99)
  const seed99Base = runBaseline(99, baseRun.actions.length);

  console.log(JSON.stringify({
    baseline: {
      path: baseOutPath,
      score: baseRun.metrics.score,
      rows: baseRun.metrics.rows,
      pieces_locked: baseRun.metrics.pieces_locked,
      ticks: baseRun.metrics.tick,
      playing: baseRun.metrics.playing,
      elapsed_sec: Number(baseRun.elapsedSec.toFixed(4)),
      hash: `sha256:${baseRun.hash}`,
      double_run_match: baseRun.hash === baseVerify.hash,
    },
    solver: {
      path: solverOutPath,
      score: solverRun.metrics.score,
      rows: solverRun.metrics.rows,
      pieces_locked: solverRun.metrics.pieces_locked,
      ticks: solverRun.metrics.tick,
      playing: solverRun.metrics.playing,
      elapsed_sec: Number(solverRun.elapsedSec.toFixed(4)),
      hash: `sha256:${solverRun.hash}`,
      double_run_match: solverRun.hash === solverVerify.hash,
    },
    seed99_baseline_hash: `sha256:${seed99Base.hash}`,
    seed_sensitive: seed99Base.hash !== baseRun.hash,
  }, null, 2));
}

main();
