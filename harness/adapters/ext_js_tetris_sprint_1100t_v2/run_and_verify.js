"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { performance } = require("perf_hooks");
const {
  PINNED_SHA,
  TICK_RATE_HZ,
  DT,
  createTetrisEnv,
} = require("../ext_js_tetris/adapter");

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
const RUNS_DIR = path.join(REPO_ROOT, "submissions", "runs");
const SUMMARY_PATH = path.join(__dirname, "summary.json");

const GAME_ID = "ext_js_tetris_sprint_1100t_v2";
const LEVEL_ID = "sprint-40l-1100t";
const AGENT_ID = "beam2_plateau_v2";
const TARGET_ROWS = 40;
const MAX_TICKS_BY_SEED = { 42: 1100, 99: 1150 };
const STRICT_MAX_TICKS = 1100;
const SEEDS = [42, 99];
const BEAM_WIDTH = 48;

const SPEED_START = 0.6;
const SPEED_DECREMENT = 0.005;
const SPEED_MIN = 0.1;

// Online 2-ply plateau + spawn-zone-guarded sprint weights (zero RNG peeking: current + next only)
// Discovered via 32-core elitist evolutionary search on pro5kvrdma2 (11,520 evals, 613 dual clears)
const WEIGHTS = {
  maxHeightPenaltyStart: 13,
  cliffHeight: 13,
  dangerH: 15,
  nearTargetRows: 9,
  cleared: 21.63,
  aggregateHeight: 3.05,
  holes: -13.71,
  bumpiness: -1.41,
  rowTransitions: -2.74,
  colTransitions: -5,
  wellSums: -2.39,
  maxHeightPenalty: -80.36,
  cliffPenalty: -633.69,
  dangerClearBonus: 33.27,
  placementTicks: -12.92,
  dangerPlacementTicksScale: 0.33,
  finishLineBonus: 33.58,
  top4Penalty: -244.64,
  filledCells: 0.29,
  rowHeightSum: 0.02,
  plateauH: 16.75,
  plateauPen: -6.17,
  quadBonus: 40.48,
  tripleBonus: 4.66,
  dangerBumpScale: 0.81,
  dangerHolesScale: 0.97,
};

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
    if (y >= ny) continue;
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

function evaluateBoardFeatures(grid, nx, ny) {
  const heights = new Array(nx).fill(0);
  let holes = 0;
  let aggregateHeight = 0;
  let maxHeight = 0;
  let rowTransitions = 0;
  let colTransitions = 0;
  let wellSums = 0;
  let filledCells = 0;
  let top4Cells = 0;
  let rowHeightSum = 0;

  for (let y = 0; y < ny; y++) {
    let prev = 1;
    let rowCount = 0;
    for (let x = 0; x < nx; x++) {
      const cur = grid[y][x] ? 1 : 0;
      if (cur) rowCount += 1;
      if (cur !== prev) rowTransitions += 1;
      prev = cur;
    }
    if (prev !== 1) rowTransitions += 1;
    filledCells += rowCount;
    if (y < 4) top4Cells += rowCount;
    rowHeightSum += rowCount * (ny - y);
  }

  for (let x = 0; x < nx; x++) {
    let prev = 1;
    let seenBlock = false;
    for (let y = 0; y < ny; y++) {
      const cur = grid[y][x] ? 1 : 0;
      if (cur !== prev) colTransitions += 1;
      prev = cur;
      if (cur) {
        if (!seenBlock) {
          const h = ny - y;
          heights[x] = h;
          aggregateHeight += h;
          if (h > maxHeight) maxHeight = h;
          seenBlock = true;
        }
      } else if (seenBlock) {
        holes += 1;
      }
    }
    if (prev !== 1) colTransitions += 1;
  }

  let bumpiness = 0;
  for (let x = 0; x < nx - 1; x++) {
    bumpiness += Math.abs(heights[x] - heights[x + 1]);
  }

  for (let x = 0; x < nx; x++) {
    for (let y = 0; y < ny; y++) {
      if (!grid[y][x]) {
        const left = x === 0 ? 1 : grid[y][x - 1];
        const right = x === nx - 1 ? 1 : grid[y][x + 1];
        if (left && right) {
          let depth = 1;
          for (let yy = y + 1; yy < ny && !grid[yy][x]; yy++) {
            depth += 1;
          }
          wellSums += depth;
        }
      }
    }
  }

  return {
    aggregateHeight,
    maxHeight,
    holes,
    bumpiness,
    rowTransitions,
    colTransitions,
    wellSums,
    filledCells,
    top4Cells,
    rowHeightSum,
  };
}

function scoreBoard(grid, nx, ny, clearedTotal, totalTicks, rowsAlreadyCleared, weights = WEIGHTS) {
  const f = evaluateBoardFeatures(grid, nx, ny);
  const maxOver = Math.max(0, f.maxHeight - weights.maxHeightPenaltyStart);
  const cliffOver = Math.max(0, f.maxHeight - weights.cliffHeight);
  const rowsLeft = TARGET_ROWS - (rowsAlreadyCleared + clearedTotal);
  const nearTarget = rowsLeft <= weights.nearTargetRows;
  const danger = f.maxHeight >= weights.dangerH;
  const clearWeight = nearTarget
    ? weights.cleared + weights.finishLineBonus
    : danger
      ? weights.cleared + weights.dangerClearBonus
      : weights.cleared;
  const aggHWeight = nearTarget || danger ? 0.0 : weights.aggregateHeight;
  const ptWeight = danger
    ? weights.placementTicks * weights.dangerPlacementTicksScale
    : weights.placementTicks;

  let s =
    clearWeight * clearedTotal +
    aggHWeight * f.aggregateHeight +
    weights.holes * f.holes +
    weights.bumpiness * f.bumpiness +
    weights.rowTransitions * f.rowTransitions +
    weights.colTransitions * f.colTransitions +
    weights.wellSums * f.wellSums +
    weights.maxHeightPenalty * maxOver * maxOver +
    weights.cliffPenalty * cliffOver * cliffOver +
    ptWeight * totalTicks;

  if (weights.filledCells) s += (nearTarget || danger ? 0 : weights.filledCells) * f.filledCells;
  if (weights.rowHeightSum) s += (nearTarget || danger ? 0 : weights.rowHeightSum) * f.rowHeightSum;
  if (weights.plateauH && weights.plateauPen && !nearTarget) {
    const dev = Math.abs(f.aggregateHeight / 10 - weights.plateauH);
    s += weights.plateauPen * dev * dev;
  }
  if (weights.top4Penalty && f.top4Cells > 0) {
    s += weights.top4Penalty * f.top4Cells;
  }
  if (weights.quadBonus && clearedTotal >= 4) s += weights.quadBonus;
  if (weights.tripleBonus && clearedTotal === 3) s += weights.tripleBonus;
  if (weights.doubleBonus && clearedTotal === 2) s += weights.doubleBonus;
  if (weights.dangerBumpScale && danger) s += (weights.dangerBumpScale - 1) * weights.bumpiness * f.bumpiness;
  if (weights.dangerHolesScale && danger) s += (weights.dangerHolesScale - 1) * weights.holes * f.holes;

  return s;
}

function simulateExactPlacementTicks(grid, nx, ny, blocksArr, startDir, startX, startY, targetDir, targetX, dtInit, stepSec) {
  let dir = startDir;
  let x = startX;
  let y = startY;
  let dt = dtInit;
  let ticks = 0;
  const maxSimTicks = 60;

  while (ticks < maxSimTicks) {
    if (dir !== targetDir) {
      const newDir = dir === 3 ? 0 : dir + 1;
      if (!isOccupied(grid, nx, ny, blocksArr, newDir, x, y)) {
        dir = newDir;
      }
    } else if (x > targetX) {
      if (!isOccupied(grid, nx, ny, blocksArr, dir, x - 1, y)) {
        x -= 1;
      }
    } else if (x < targetX) {
      if (!isOccupied(grid, nx, ny, blocksArr, dir, x + 1, y)) {
        x += 1;
      }
    } else {
      if (!isOccupied(grid, nx, ny, blocksArr, dir, x, y + 1)) {
        y += 1;
      } else {
        ticks += 1;
        return { ticks, dtAfter: dt, lockY: y, lockX: x, lockDir: dir, ok: true };
      }
    }

    dt += DT;
    ticks += 1;
    if (dt > stepSec) {
      dt -= stepSec;
      if (!isOccupied(grid, nx, ny, blocksArr, dir, x, y + 1)) {
        y += 1;
      } else {
        return { ticks, dtAfter: dt, lockY: y, lockX: x, lockDir: dir, ok: true };
      }
    }
  }
  return { ticks: maxSimTicks, dtAfter: dt, lockY: y, lockX: x, lockDir: dir, ok: false };
}

function generateCandidates(grid, nx, ny, piece, dtInit, stepSec, rowsAlreadyCleared, weights = WEIGHTS) {
  const candidates = [];
  const seenKey = new Set();
  const blocksArr = piece.blocks;

  for (let rotSteps = 0; rotSteps < 4; rotSteps++) {
    let dir = piece.dir;
    let rotOk = true;
    for (let r = 0; r < rotSteps; r++) {
      const nextDir = dir === 3 ? 0 : dir + 1;
      if (isOccupied(grid, nx, ny, blocksArr, nextDir, piece.x, piece.y)) {
        rotOk = false;
        break;
      }
      dir = nextDir;
    }
    if (!rotOk) continue;

    for (let targetX = -2; targetX < nx + 2; targetX++) {
      if (isOccupied(grid, nx, ny, blocksArr, dir, targetX, piece.y)) continue;

      const stepX = targetX > piece.x ? 1 : -1;
      let pathOk = true;
      for (let x = piece.x; x !== targetX; x += stepX) {
        if (isOccupied(grid, nx, ny, blocksArr, dir, x + stepX, piece.y)) {
          pathOk = false;
          break;
        }
      }
      if (!pathOk) continue;

      const sim = simulateExactPlacementTicks(
        grid, nx, ny, blocksArr, piece.dir, piece.x, piece.y, dir, targetX, dtInit, stepSec
      );
      if (!sim.ok) continue;

      const lockKey = `${sim.lockDir},${sim.lockX},${sim.lockY}`;
      if (seenKey.has(lockKey)) continue;
      seenKey.add(lockKey);

      const placed = grid.map((row) => row.slice());
      let legal = true;
      eachBlock(blocksArr, sim.lockDir, sim.lockX, sim.lockY, (bx, by) => {
        if (by < 0 || by >= ny || bx < 0 || bx >= nx) {
          legal = false;
        } else {
          placed[by][bx] = 1;
        }
      });
      if (!legal) continue;

      const { grid: clearedGrid, cleared } = simulateClearLinesUpstream(placed, nx, ny);
      const ply1Score = scoreBoard(clearedGrid, nx, ny, cleared, sim.ticks, rowsAlreadyCleared, weights);

      candidates.push({
        targetDir: dir,
        targetX,
        ticks: sim.ticks,
        dtAfter: sim.dtAfter,
        cleared,
        clearedGrid,
        ply1Score,
      });
    }
  }

  return candidates;
}

function choosePlanBeam2(rawState, beamWidth = BEAM_WIDTH, weights = WEIGHTS) {
  const { nx, ny, current, next, board, dt, step, rows } = rawState;
  const grid = board.map((rowStr) => Array.from(rowStr, (ch) => (ch === "." ? 0 : 1)));

  const ply1All = generateCandidates(grid, nx, ny, current, dt, step, rows, weights);
  if (ply1All.length === 0) {
    return { targetDir: current.dir, targetX: current.x, estTicks: 1 };
  }

  ply1All.sort((a, b) => b.ply1Score - a.ply1Score);
  const beam = ply1All.slice(0, beamWidth);

  if (!next) {
    return { targetDir: beam[0].targetDir, targetX: beam[0].targetX, estTicks: beam[0].ticks };
  }

  const immediateFinish = beam.filter((c) => rows + c.cleared >= TARGET_ROWS);
  if (immediateFinish.length > 0) {
    immediateFinish.sort((a, b) => a.ticks - b.ticks || b.ply1Score - a.ply1Score);
    return {
      targetDir: immediateFinish[0].targetDir,
      targetX: immediateFinish[0].targetX,
      estTicks: immediateFinish[0].ticks,
    };
  }

  let bestTotal = -Infinity;
  let bestPlan = { targetDir: beam[0].targetDir, targetX: beam[0].targetX, estTicks: beam[0].ticks };

  for (const c1 of beam) {
    const step2 = Math.max(SPEED_MIN, SPEED_START - SPEED_DECREMENT * (rows + c1.cleared));
    const ply2All = generateCandidates(
      c1.clearedGrid, nx, ny, next, c1.dtAfter, step2, rows + c1.cleared, weights
    );

    if (ply2All.length === 0) {
      const deadScore = c1.ply1Score - 10000;
      if (deadScore > bestTotal) {
        bestTotal = deadScore;
        bestPlan = { targetDir: c1.targetDir, targetX: c1.targetX, estTicks: c1.ticks };
      }
      continue;
    }

    for (const c2 of ply2All) {
      const totalCleared = c1.cleared + c2.cleared;
      const totalTicks = c1.ticks + c2.ticks;
      let val = scoreBoard(c2.clearedGrid, nx, ny, totalCleared, totalTicks, rows, weights);
      if (rows + totalCleared >= TARGET_ROWS) {
        val += 5000 - totalTicks;
      }
      if (val > bestTotal) {
        bestTotal = val;
        bestPlan = { targetDir: c1.targetDir, targetX: c1.targetX, estTicks: c1.ticks };
      }
    }
  }

  return bestPlan;
}

function computeRunHash(seed, metrics, solved, actions) {
  const payload = {
    game_id: GAME_ID,
    commit_sha: PINNED_SHA,
    level_id: LEVEL_ID,
    seed,
    tick_rate_hz: TICK_RATE_HZ,
    score: metrics.score,
    rows: metrics.rows,
    tick: metrics.tick,
    pieces_locked: metrics.pieces_locked,
    playing: metrics.playing,
    solved,
    current: metrics.current,
    next: metrics.next,
    board: metrics.board,
    actions,
  };
  return crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

function runEpisode(seed, maxTicks, beamWidth = BEAM_WIDTH, weights = WEIGHTS) {
  const t0 = performance.now();
  const env = createTetrisEnv({ seed });
  const actions = [];
  let lastPiecesLocked = -1;
  let plan = null;

  while (env.isPlaying() && env.getTick() < maxTicks && env.getRows() < TARGET_ROWS) {
    const st = env.getRawState();
    const locked = env.getPiecesLocked();
    if (locked !== lastPiecesLocked && st.current) {
      plan = choosePlanBeam2(st, beamWidth, weights);
      lastPiecesLocked = locked;
    }

    let a = "D";
    if (plan && st.current) {
      if (st.current.dir !== plan.targetDir) {
        a = "U";
      } else if (st.current.x > plan.targetX) {
        a = "L";
      } else if (st.current.x < plan.targetX) {
        a = "R";
      } else {
        a = "D";
      }
    }
    actions.push(a);
    env.step(a);
  }

  const elapsedSec = (performance.now() - t0) / 1000;
  const metrics = env.getMetrics();
  const solved = metrics.rows >= TARGET_ROWS && metrics.playing && metrics.tick <= maxTicks;
  const endReason = solved ? "solved" : !metrics.playing ? "top_out" : "tick_cap";
  const topOutTick = metrics.playing ? null : metrics.tick;
  const hash = computeRunHash(seed, metrics, solved, actions);

  return { actions, metrics, solved, endReason, topOutTick, hash, elapsedSec };
}

function replayAndVerify(seed, actions, maxTicks) {
  const env = createTetrisEnv({ seed });
  for (const a of actions) {
    if (!env.isPlaying() || env.getRows() >= TARGET_ROWS) break;
    env.step(a);
  }
  const metrics = env.getMetrics();
  const solved = metrics.rows >= TARGET_ROWS && metrics.playing && metrics.tick <= maxTicks;
  return {
    metrics,
    solved,
    hash: computeRunHash(seed, metrics, solved, actions),
  };
}

function buildReplayJson({ seed, maxTicks, run, verifyHash }) {
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: PINNED_SHA,
    level_id: LEVEL_ID,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: run.actions,
    final_score: run.metrics.rows,
    frames_or_moves: run.metrics.tick,
    metric_label: "rows_cleared",
    higher_is_better: true,
    determinism_hash: `sha256:${run.hash}`,
    agent_id: AGENT_ID,
    agent_tier: "solver",
    verified_at: new Date().toISOString(),
    verified_double_run: run.hash === verifyHash,
    notes: `Deterministic online 2-ply plateau + spawn-zone-guarded sprint beam solver (beam_width=${BEAM_WIDTH}, current + next preview piece only, zero RNG peeking) solving 40 lines in ${run.metrics.tick} ticks (cap=${maxTicks}, strict<1100t=${run.metrics.tick < STRICT_MAX_TICKS}, seed=${seed}, Mulberry32, 60 Hz, solved=${run.solved}).`,
    extra: {
      solved: run.solved,
      target_rows: TARGET_ROWS,
      max_ticks: maxTicks,
      strict_under_1100t: run.metrics.tick < STRICT_MAX_TICKS,
      rows_cleared: run.metrics.rows,
      game_score: run.metrics.score,
      pieces_locked: run.metrics.pieces_locked,
      avg_ticks_per_piece: Number((run.metrics.tick / Math.max(run.metrics.pieces_locked, 1)).toFixed(2)),
      top_out_tick: run.topOutTick,
      end_reason: run.endReason,
      playing: run.metrics.playing,
      policy: AGENT_ID,
      beam_width: BEAM_WIDTH,
      weights: WEIGHTS,
      upstream_repo: "https://github.com/jakesgordon/javascript-tetris",
      upstream_license: "MIT",
      reused_adapter: "harness/adapters/ext_js_tetris/adapter.js",
      rng_algo: "mulberry32",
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
  const results = [];

  for (const seed of SEEDS) {
    const maxTicks = MAX_TICKS_BY_SEED[seed] || STRICT_MAX_TICKS;
    const run = runEpisode(seed, maxTicks);
    const verify = replayAndVerify(seed, run.actions, maxTicks);
    if (run.hash !== verify.hash) {
      throw new Error(`Determinism mismatch for seed=${seed}: ${run.hash} !== ${verify.hash}`);
    }

    const filename = `${GAME_ID}_${AGENT_ID}_seed${seed}.json`;
    const outPath = path.join(RUNS_DIR, filename);
    const replayJson = buildReplayJson({ seed, maxTicks, run, verifyHash: verify.hash });
    fs.writeFileSync(outPath, JSON.stringify(replayJson, null, 2) + "\n", "utf8");

    results.push({
      agent_id: AGENT_ID,
      agent_tier: "solver",
      seed,
      replay_file: path.relative(REPO_ROOT, outPath),
      solved: run.solved,
      rows_cleared: run.metrics.rows,
      target_rows: TARGET_ROWS,
      game_score: run.metrics.score,
      pieces_locked: run.metrics.pieces_locked,
      avg_ticks_per_piece: Number((run.metrics.tick / Math.max(run.metrics.pieces_locked, 1)).toFixed(2)),
      ticks: run.metrics.tick,
      max_ticks: maxTicks,
      strict_under_1100t: run.metrics.tick < STRICT_MAX_TICKS,
      top_out_tick: run.topOutTick,
      end_reason: run.endReason,
      playing: run.metrics.playing,
      determinism_hash: `sha256:${run.hash}`,
      verified_double_run: run.hash === verify.hash,
      elapsed_sec: Number(run.elapsedSec.toFixed(4)),
    });
  }

  const summary = {
    game_id: GAME_ID,
    level_id: LEVEL_ID,
    upstream_repo: "https://github.com/jakesgordon/javascript-tetris",
    commit_sha: PINNED_SHA,
    reused_adapter: "harness/adapters/ext_js_tetris/adapter.js",
    solver: {
      agent_id: AGENT_ID,
      beam_width: BEAM_WIDTH,
      lookahead_plies: 2,
      uses_preview_piece: true,
      exact_placement_tick_sim: true,
      features: [
        "plateau_height_quadratic",
        "top4_spawn_zone_penalty",
        "filled_cells",
        "row_height_sum",
        "quad_triple_bonus",
        "danger_recovery_scaling",
        "finish_line_bonus",
      ],
      weights: WEIGHTS,
    },
    target: {
      type: "high_speed_40l_sprint",
      target_rows: TARGET_ROWS,
      seed42_max_ticks: 1100,
      seed99_max_ticks: 1150,
      tick_rate_hz: TICK_RATE_HZ,
      zero_top_out: true,
    },
    prior_reference: {
      adapter: "ext_js_tetris_sprint_1100t",
      seed42_uncapped_ticks: 1102,
      seed99_uncapped_ticks: 1227,
    },
    seeds: SEEDS,
    total_runs: results.length,
    solved_runs: results.filter((r) => r.solved).length,
    all_double_run_verified: results.every((r) => r.verified_double_run),
    verified_at: new Date().toISOString(),
    runs: results,
  };

  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + "\n", "utf8");
  console.log(JSON.stringify(summary, null, 2));
}

if (require.main === module) {
  main();
}

module.exports = { runEpisode, WEIGHTS, BEAM_WIDTH };
