'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createSnakesEnv, PINNED_SHA, TICK_RATE_HZ } = require('../ext_js_snakes/adapter');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');
const SUMMARY_PATH = path.join(__dirname, 'summary.json');

const GAME_ID = 'ext_js_snakes_hard';
const SEED = 42;
const DIFFICULTY_INDEX = 3; // Insane (dstep=0.03, dscore=1.50)
const DIFFICULTY_LABEL = 'Insane';
const LEVEL_ID = 'court-48x36-insane-fill50';
const MAX_TICKS = 18000; // 300 seconds at 60 Hz (~10,000 snake steps at dstep=0.03)
const COURT_W = 48;
const COURT_H = 36;
const TARGET_FILL_RATIO = 0.5;

const DIR_UP = 0;
const DIR_DOWN = 1;
const DIR_LEFT = 2;
const DIR_RIGHT = 3;
const OPPOSITE = [DIR_DOWN, DIR_UP, DIR_RIGHT, DIR_LEFT];
const DIR_TOKENS = ['U', 'D', 'L', 'R'];
const DIRS = [
  { dir: DIR_UP, dx: 0, dy: -1 },
  { dir: DIR_DOWN, dx: 0, dy: 1 },
  { dir: DIR_LEFT, dx: -1, dy: 0 },
  { dir: DIR_RIGHT, dx: 1, dy: 0 },
];

function noopBaselinePolicy() {
  return 'N';
}

function keyOf(x, y) {
  return y * 100 + x;
}

function buildBlockedSet(state) {
  const blocked = new Set();
  for (const w of state.walls) {
    blocked.add(keyOf(w.x, w.y));
  }
  const limit = state.growth > 0 ? state.segments.length : state.segments.length - 1;
  for (let i = 1; i < limit; i++) {
    const s = state.segments[i];
    blocked.add(keyOf(s.x, s.y));
  }
  return blocked;
}

function buildFruitTargetSet(state) {
  const targets = new Set();
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = (state.fruit.x + dx + state.w) % state.w;
      const y = (state.fruit.y + dy + state.h) % state.h;
      targets.add(keyOf(x, y));
    }
  }
  return targets;
}

function bfsFirstDir(state, blocked, targets) {
  const w = state.w;
  const h = state.h;
  const sx = state.head.x;
  const sy = state.head.y;
  const visited = new Set([keyOf(sx, sy)]);
  const queue = [];

  for (const d of DIRS) {
    if (d.dir === OPPOSITE[state.dir]) continue;
    const nx = (sx + d.dx + w) % w;
    const ny = (sy + d.dy + h) % h;
    const nk = keyOf(nx, ny);
    if (blocked.has(nk) || visited.has(nk)) continue;
    if (targets.has(nk)) return d.dir;
    visited.add(nk);
    queue.push({ x: nx, y: ny, firstDir: d.dir });
  }

  let headIdx = 0;
  while (headIdx < queue.length) {
    const cur = queue[headIdx++];
    for (const d of DIRS) {
      const nx = (cur.x + d.dx + w) % w;
      const ny = (cur.y + d.dy + h) % h;
      const nk = keyOf(nx, ny);
      if (blocked.has(nk) || visited.has(nk)) continue;
      if (targets.has(nk)) return cur.firstDir;
      visited.add(nk);
      queue.push({ x: nx, y: ny, firstDir: cur.firstDir });
    }
  }
  return null;
}

function countReachable(state, blocked, startX, startY, cap = 250) {
  const w = state.w;
  const h = state.h;
  const sk = keyOf(startX, startY);
  const visited = new Set([sk]);
  const queue = [{ x: startX, y: startY }];
  let idx = 0;
  while (idx < queue.length && visited.size < cap) {
    const cur = queue[idx++];
    for (const d of DIRS) {
      const nx = (cur.x + d.dx + w) % w;
      const ny = (cur.y + d.dy + h) % h;
      const nk = keyOf(nx, ny);
      if (blocked.has(nk) || visited.has(nk)) continue;
      visited.add(nk);
      queue.push({ x: nx, y: ny });
    }
  }
  return visited.size;
}

function scriptedGreedyFoodSeekerPolicy(state) {
  if (state.moves.length > 0) {
    return 'N';
  }

  const blocked = buildBlockedSet(state);
  const targets = buildFruitTargetSet(state);
  let chosenDir = bfsFirstDir(state, blocked, targets);

  if (chosenDir === null) {
    let bestScore = -1;
    for (const d of DIRS) {
      if (d.dir === OPPOSITE[state.dir]) continue;
      const nx = (state.head.x + d.dx + state.w) % state.w;
      const ny = (state.head.y + d.dy + state.h) % state.h;
      const nk = keyOf(nx, ny);
      if (blocked.has(nk)) continue;
      const space = countReachable(state, blocked, nx, ny, 250);
      if (space > bestScore) {
        bestScore = space;
        chosenDir = d.dir;
      }
    }
  }

  if (chosenDir === null || chosenDir === state.dir) {
    return 'N';
  }
  return DIR_TOKENS[chosenDir];
}

function sha256Hex(str) {
  return crypto.createHash('sha256').update(str).digest('hex');
}

function computeDeterminismHash({
  seed,
  tickRateHz,
  difficultyIndex,
  levelId,
  metrics,
  solved,
  deathTick,
  actions,
}) {
  const payload = {
    game_id: GAME_ID,
    commit_sha: PINNED_SHA,
    level_id: levelId,
    difficulty_index: difficultyIndex,
    seed,
    tick_rate_hz: tickRateHz,
    solved,
    death_tick: deathTick,
    metrics,
    actions,
  };
  return sha256Hex(JSON.stringify(payload));
}

function executeEpisode(policyFn, maxTicks, replayActions = null) {
  const env = createSnakesEnv({
    seed: SEED,
    difficultyIndex: DIFFICULTY_INDEX,
    tickRateHz: TICK_RATE_HZ,
  });

  const initState = env.getState();
  const totalCells = initState.w * initState.h;
  const wallCells = initState.walls.length;
  const playableCells = totalCells - wallCells;
  const targetLength = Math.ceil(playableCells * TARGET_FILL_RATIO);

  const actions = [];
  const t0 = process.hrtime.bigint();
  let endReason = 'max_ticks';
  let deathTick = null;
  let solved = false;
  let solveTick = null;

  for (let i = 0; i < maxTicks; i++) {
    const action = replayActions ? replayActions[i] : policyFn(env.getState(), i);
    actions.push(action);
    const alive = env.step(action);
    const curMetrics = env.getMetrics();
    if (!alive) {
      endReason = 'death';
      deathTick = curMetrics.tick;
      break;
    }
    if (curMetrics.snake_length >= targetLength) {
      solved = true;
      solveTick = curMetrics.tick;
      endReason = 'target_fill_reached';
      break;
    }
    if (replayActions && i + 1 >= replayActions.length) {
      break;
    }
  }

  const elapsedSec = Number(process.hrtime.bigint() - t0) / 1e9;
  const metrics = env.getMetrics();
  const boardFillRatio = Number((metrics.snake_length / playableCells).toFixed(6));
  const maxBoardFillRatio = Number((metrics.max_length / playableCells).toFixed(6));
  const sha256 = computeDeterminismHash({
    seed: SEED,
    tickRateHz: TICK_RATE_HZ,
    difficultyIndex: DIFFICULTY_INDEX,
    levelId: LEVEL_ID,
    metrics,
    solved,
    deathTick,
    actions,
  });
  const actionsSha256 = sha256Hex(JSON.stringify(actions));

  return {
    actions,
    metrics,
    solved,
    solveTick,
    deathTick,
    endReason,
    totalCells,
    wallCells,
    playableCells,
    targetLength,
    boardFillRatio,
    maxBoardFillRatio,
    sha256,
    actionsSha256,
    elapsedSec,
  };
}

function runAndDoubleVerify({
  name,
  outFile,
  agentId,
  agentTier,
  policyName,
  policyFn,
  maxTicks,
  notes,
}) {
  const run1 = executeEpisode(policyFn, maxTicks, null);
  const run2 = executeEpisode(null, run1.actions.length, run1.actions);

  if (run1.sha256 !== run2.sha256) {
    throw new Error(`Determinism mismatch for ${name}: run1=${run1.sha256} vs run2=${run2.sha256}`);
  }
  if (
    run1.metrics.score !== run2.metrics.score ||
    run1.metrics.snake_length !== run2.metrics.snake_length ||
    run1.metrics.max_length !== run2.metrics.max_length ||
    run1.metrics.fruits_eaten !== run2.metrics.fruits_eaten ||
    run1.metrics.tick !== run2.metrics.tick ||
    run1.solved !== run2.solved ||
    run1.deathTick !== run2.deathTick
  ) {
    throw new Error(`Metric mismatch for ${name}`);
  }

  const payload = {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: PINNED_SHA,
    level_id: LEVEL_ID,
    rng_seed: SEED,
    tick_rate_hz: TICK_RATE_HZ,
    actions: run1.actions,
    final_score: run1.metrics.score,
    frames_or_moves: run1.metrics.tick,
    metric_label: 'score',
    higher_is_better: true,
    determinism_hash: `sha256:${run1.sha256}`,
    agent_id: agentId,
    agent_tier: agentTier,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes,
    extra: {
      solved: run1.solved,
      solve_tick: run1.solveTick,
      death_tick: run1.deathTick,
      end_reason: run1.endReason,
      alive: run1.metrics.alive,
      end_state: run1.metrics.state,
      difficulty_index: DIFFICULTY_INDEX,
      difficulty_label: DIFFICULTY_LABEL,
      dstep: 0.03,
      dscore: 1.5,
      snake_length: run1.metrics.snake_length,
      max_length: run1.metrics.max_length,
      fruits_eaten: run1.metrics.fruits_eaten,
      total_cells: run1.totalCells,
      wall_cells: run1.wallCells,
      playable_cells: run1.playableCells,
      target_fill_ratio: TARGET_FILL_RATIO,
      target_length: run1.targetLength,
      board_fill_ratio: run1.boardFillRatio,
      max_board_fill_ratio: run1.maxBoardFillRatio,
      policy: policyName,
      upstream_repo: 'https://github.com/jakesgordon/javascript-snakes',
      upstream_license: 'MIT (code only; restricted media assets excluded)',
      reused_adapter: 'harness/adapters/ext_js_snakes/adapter.js (read-only)',
      rng_algo: 'lcg_1664525_1013904223',
      max_ticks_budget: maxTicks,
      elapsed_sec: Number(run1.elapsedSec.toFixed(4)),
      throughput_ticks_per_sec: Number((run1.metrics.tick / Math.max(run1.elapsedSec, 1e-6)).toFixed(2)),
      actions_sha256: `sha256:${run1.actionsSha256}`,
      verified_double_run_hashes: [run1.sha256, run2.sha256],
      final_head: { x: run1.metrics.head_x, y: run1.metrics.head_y },
      final_fruit: { x: run1.metrics.fruit_x, y: run1.metrics.fruit_y },
    },
  };

  const outPath = path.join(RUNS_DIR, outFile);
  fs.writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');

  return {
    name,
    agent_id: agentId,
    agent_tier: agentTier,
    replay_file: path.relative(REPO_ROOT, outPath),
    solved: run1.solved,
    end_reason: run1.endReason,
    death_tick: run1.deathTick,
    solve_tick: run1.solveTick,
    frames_or_moves: run1.metrics.tick,
    final_score: run1.metrics.score,
    snake_length: run1.metrics.snake_length,
    max_length: run1.metrics.max_length,
    fruits_eaten: run1.metrics.fruits_eaten,
    playable_cells: run1.playableCells,
    target_length: run1.targetLength,
    board_fill_ratio: run1.boardFillRatio,
    max_board_fill_ratio: run1.maxBoardFillRatio,
    alive: run1.metrics.alive,
    actions_sha256: `sha256:${run1.actionsSha256}`,
    determinism_hash: `sha256:${run1.sha256}`,
    verified_double_run: true,
    elapsed_sec: Number(run1.elapsedSec.toFixed(4)),
  };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  const runs = [
    runAndDoubleVerify({
      name: 'baseline_noop',
      outFile: 'ext_js_snakes_hard_baseline_noop_seed42.json',
      agentId: 'baseline_noop',
      agentTier: 'baseline',
      policyName: 'noop_straight',
      policyFn: noopBaselinePolicy,
      maxTicks: MAX_TICKS,
      notes: 'Insane difficulty (dstep=0.03, dscore=1.50) strict 50% board-fill stress run — no-op straight baseline (seed=42, LCG, 60 Hz; reuses ext_js_snakes adapter read-only).',
    }),
    runAndDoubleVerify({
      name: 'scripted_greedy_food_seeker',
      outFile: 'ext_js_snakes_hard_scripted_greedy_food_seeker_seed42.json',
      agentId: 'scripted_greedy_food_seeker',
      agentTier: 'scripted',
      policyName: 'toroidal_bfs_greedy_food_seeker',
      policyFn: scriptedGreedyFoodSeekerPolicy,
      maxTicks: MAX_TICKS,
      notes: 'Insane difficulty (dstep=0.03, dscore=1.50) strict 50% board-fill stress run — toroidal BFS greedy food-seeker with flood-fill fallback (seed=42, LCG, 60 Hz; reuses ext_js_snakes adapter read-only).',
    }),
  ];

  const summary = {
    game_id: GAME_ID,
    upstream_repo: 'https://github.com/jakesgordon/javascript-snakes',
    commit_sha: PINNED_SHA,
    upstream_license: 'MIT (code only; restricted media assets excluded)',
    reused_adapter: 'harness/adapters/ext_js_snakes/adapter.js (read-only)',
    level_id: LEVEL_ID,
    difficulty_index: DIFFICULTY_INDEX,
    difficulty_label: DIFFICULTY_LABEL,
    dstep: 0.03,
    dscore: 1.5,
    court: { w: COURT_W, h: COURT_H, total_cells: COURT_W * COURT_H, wall_cells: 44, playable_cells: 1684 },
    win_condition: {
      description: 'Strict high-fill stress target: reach >= 50% playable board fill (snake_length >= 842 / 1,684 cells, requiring >= 167 fruits from initial length 10 at growth=5) while alive within 18,000 ticks (300s @ 60 Hz) at Insane difficulty (dstep=0.03, dscore=1.50).',
      target_fill_ratio: TARGET_FILL_RATIO,
      target_length: 842,
      min_fruits_required: 167,
      scoring_note: 'Upstream adds floor(random(1,9)) + floor(10 * snake.length * dscore) per fruit.',
      require_alive: true,
      max_ticks_budget: MAX_TICKS,
    },
    rng_seed: SEED,
    tick_rate_hz: TICK_RATE_HZ,
    generated_at: new Date().toISOString(),
    runs,
  };

  fs.writeFileSync(SUMMARY_PATH, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify(summary, null, 2));
}

if (require.main === module) {
  main();
}
