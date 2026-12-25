'use strict';

const fs = require('fs');
const path = require('path');
const { createSnakesEnv, PINNED_SHA, TICK_RATE_HZ } = require('./adapter');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');
const SEED = 42;
const LEVEL_ID = 'court-48x36-normal';
const MAX_TICKS = 3600; // 60 seconds at 60 Hz (identical horizon for baseline & scripted)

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
  // Keep head excluded from target checks only as start; keep body blocked.
  // Exclude tail only when not currently growing.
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

function countReachable(state, blocked, startX, startY, cap = 200) {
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

function scriptedFoodSeekerPolicy(state) {
  // Only enqueue a turn when no move is already pending for the current step.
  if (state.moves.length > 0) {
    return 'N';
  }

  const blocked = buildBlockedSet(state);
  const targets = buildFruitTargetSet(state);
  let chosenDir = bfsFirstDir(state, blocked, targets);

  // Fallback: pick any safe non-opposite move maximizing local free space.
  if (chosenDir === null) {
    let bestScore = -1;
    for (const d of DIRS) {
      if (d.dir === OPPOSITE[state.dir]) continue;
      const nx = (state.head.x + d.dx + state.w) % state.w;
      const ny = (state.head.y + d.dy + state.h) % state.h;
      const nk = keyOf(nx, ny);
      if (blocked.has(nk)) continue;
      const space = countReachable(state, blocked, nx, ny, 200);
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

function executeEpisode(policyFn, maxTicks, replayActions = null) {
  const env = createSnakesEnv({ seed: SEED, tickRateHz: TICK_RATE_HZ });
  const actions = [];
  const t0 = process.hrtime.bigint();
  let endReason = 'max_ticks';

  for (let i = 0; i < maxTicks; i++) {
    const action = replayActions ? replayActions[i] : policyFn(env.getState(), i);
    actions.push(action);
    const alive = env.step(action);
    if (!alive) {
      endReason = 'game_over';
      break;
    }
    if (replayActions && i + 1 >= replayActions.length) {
      break;
    }
  }

  const elapsedSec = Number(process.hrtime.bigint() - t0) / 1e9;
  const metrics = env.getMetrics();
  const sha256 = env.computeHash(actions);

  return {
    actions,
    metrics,
    sha256,
    endReason,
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
    run1.metrics.fruits_eaten !== run2.metrics.fruits_eaten ||
    run1.metrics.tick !== run2.metrics.tick
  ) {
    throw new Error(`Metric mismatch for ${name}`);
  }

  const payload = {
    schema_version: '1.0',
    game_id: 'ext_js_snakes',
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
      snake_length: run1.metrics.snake_length,
      max_length: run1.metrics.max_length,
      fruits_eaten: run1.metrics.fruits_eaten,
      alive: run1.metrics.alive,
      end_state: run1.metrics.state,
      end_reason: run1.endReason,
      policy: policyName,
      upstream_repo: 'https://github.com/jakesgordon/javascript-snakes',
      upstream_license: 'MIT (code only; restricted media assets excluded)',
      rng_algo: 'lcg_1664525_1013904223',
      elapsed_sec: Number(run1.elapsedSec.toFixed(4)),
      throughput_ticks_per_sec: Number((run1.metrics.tick / Math.max(run1.elapsedSec, 1e-6)).toFixed(2)),
      verified_double_run_hashes: [run1.sha256, run2.sha256],
      final_head: { x: run1.metrics.head_x, y: run1.metrics.head_y },
      final_fruit: { x: run1.metrics.fruit_x, y: run1.metrics.fruit_y },
    },
  };

  const outPath = path.join(RUNS_DIR, outFile);
  fs.writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');

  return {
    outPath,
    relPath: path.relative(REPO_ROOT, outPath),
    score: run1.metrics.score,
    snakeLength: run1.metrics.snake_length,
    maxLength: run1.metrics.max_length,
    fruitsEaten: run1.metrics.fruits_eaten,
    ticks: run1.metrics.tick,
    endReason: run1.endReason,
    alive: run1.metrics.alive,
    sha256: run1.sha256,
    elapsedSec: Number(run1.elapsedSec.toFixed(4)),
  };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  const results = [
    runAndDoubleVerify({
      name: 'baseline_noop',
      outFile: 'ext_js_snakes_baseline_noop_seed42.json',
      agentId: 'noop_baseline',
      agentTier: 'baseline',
      policyName: 'noop_straight',
      policyFn: noopBaselinePolicy,
      maxTicks: MAX_TICKS,
      notes: 'No-op straight-moving baseline over unmodified pure-JS jakesgordon/javascript-snakes simulation in Node vm (seed=42, LCG, 60 Hz; no restricted media assets loaded).',
    }),
    runAndDoubleVerify({
      name: 'scripted_food_seeker',
      outFile: 'ext_js_snakes_scripted_food_seeker_seed42.json',
      agentId: 'scripted_food_seeker',
      agentTier: 'agent',
      policyName: 'toroidal_bfs_food_seeker',
      policyFn: scriptedFoodSeekerPolicy,
      maxTicks: MAX_TICKS,
      notes: 'Toroidal BFS food-seeking agent with flood-fill safety fallback over unmodified pure-JS jakesgordon/javascript-snakes simulation in Node vm (seed=42, LCG, 60 Hz; no restricted media assets loaded).',
    }),
  ];

  console.log(JSON.stringify(results, null, 2));
}

if (require.main === module) {
  main();
}
