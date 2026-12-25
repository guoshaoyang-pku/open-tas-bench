'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const adapter = require('./adapter');

const ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(ROOT, 'submissions/runs');
const SUMMARY_PATH = path.join(__dirname, 'summary.json');

const DIRS = [
  { name: 'UP', dx: 0, dy: -1 },
  { name: 'DOWN', dx: 0, dy: 1 },
  { name: 'LEFT', dx: -1, dy: 0 },
  { name: 'RIGHT', dx: 1, dy: 0 },
];

function sha256Json(obj) {
  return 'sha256:' + crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

function key(x, y) {
  return `${x},${y}`;
}

function isPassable(grid, w, h, x, y) {
  if (x < 0 || y < 0 || x >= w || y >= h) return false;
  return grid[y][x] !== '#';
}

function baselineNoopPolicy() {
  return 'NONE';
}

function computeGhostDistMap(state) {
  const { grid, gridWidth: w, gridHeight: h, ghosts, ghostsScared } = state;
  const dist = new Map();
  if (ghostsScared) return dist;
  const queue = [];
  for (const g of ghosts) {
    const k = key(g.gx, g.gy);
    if (!dist.has(k)) {
      dist.set(k, 0);
      queue.push([g.gx, g.gy, 0]);
    }
  }
  let head = 0;
  while (head < queue.length) {
    const [cx, cy, d] = queue[head++];
    for (const dir of DIRS) {
      const nx = cx + dir.dx;
      const ny = cy + dir.dy;
      if (!isPassable(grid, w, h, nx, ny)) continue;
      const nk = key(nx, ny);
      if (!dist.has(nk)) {
        dist.set(nk, d + 1);
        queue.push([nx, ny, d + 1]);
      }
    }
  }
  return dist;
}

function bfsFirstStep(state, targets, ghostDist, minGhostDist) {
  const { grid, gridWidth: w, gridHeight: h, pacman } = state;
  const startK = key(pacman.gx, pacman.gy);
  if (targets.has(startK)) return null;

  const visited = new Set([startK]);
  const queue = [];
  for (const dir of DIRS) {
    const nx = pacman.gx + dir.dx;
    const ny = pacman.gy + dir.dy;
    if (!isPassable(grid, w, h, nx, ny)) continue;
    const nk = key(nx, ny);
    const gd = ghostDist.has(nk) ? ghostDist.get(nk) : Infinity;
    if (gd < minGhostDist) continue;
    visited.add(nk);
    if (targets.has(nk)) return dir.name;
    queue.push([nx, ny, dir.name]);
  }

  let head = 0;
  while (head < queue.length) {
    const [cx, cy, firstDir] = queue[head++];
    for (const dir of DIRS) {
      const nx = cx + dir.dx;
      const ny = cy + dir.dy;
      if (!isPassable(grid, w, h, nx, ny)) continue;
      const nk = key(nx, ny);
      if (visited.has(nk)) continue;
      const gd = ghostDist.has(nk) ? ghostDist.get(nk) : Infinity;
      if (gd < minGhostDist) continue;
      visited.add(nk);
      if (targets.has(nk)) return firstDir;
      queue.push([nx, ny, firstDir]);
    }
  }
  return null;
}

function scriptedBfsAvoidPolicy(state) {
  const { grid, gridWidth: w, gridHeight: h, pacman, dots, pellets, ghostsScared, tileSize } = state;
  const ghostDist = computeGhostDistMap(state);

  const dotSet = new Set(dots.map((d) => key(d.gx, d.gy)));
  const powerSet = new Set(
    pellets.filter((p) => p.kind === 'PowerPellet').map((p) => key(p.gx, p.gy))
  );

  let chosen = null;

  // 1. Prefer safe BFS path to nearest dot avoiding ghosts (minDist >= 3)
  if (!ghostsScared) {
    const curGd = ghostDist.has(key(pacman.gx, pacman.gy))
      ? ghostDist.get(key(pacman.gx, pacman.gy))
      : Infinity;
    if (curGd <= 3 && powerSet.size > 0) {
      chosen = bfsFirstStep(state, powerSet, ghostDist, 1);
    }
    if (!chosen) chosen = bfsFirstStep(state, dotSet, ghostDist, 3);
    if (!chosen) chosen = bfsFirstStep(state, dotSet, ghostDist, 2);
  } else {
    chosen = bfsFirstStep(state, dotSet, ghostDist, 0);
  }

  // 2. Fallback: pick passable neighbor maximizing BFS distance from nearest ghost
  if (!chosen) {
    let bestDir = 'NONE';
    let bestScore = -Infinity;
    for (const dir of DIRS) {
      const nx = pacman.gx + dir.dx;
      const ny = pacman.gy + dir.dy;
      if (!isPassable(grid, w, h, nx, ny)) continue;
      const nk = key(nx, ny);
      const gd = ghostDist.has(nk) ? ghostDist.get(nk) : 999;
      const bonus = dotSet.has(nk) ? 0.5 : 0;
      if (gd + bonus > bestScore) {
        bestScore = gd + bonus;
        bestDir = dir.name;
      }
    }
    chosen = bestDir;
  }

  // Gentle tile-center alignment when turning to avoid clipping wall corners
  const cx = pacman.gx * tileSize + tileSize / 2;
  const cy = pacman.gy * tileSize + tileSize / 2;
  const tol = tileSize * 0.14;
  if (chosen === 'UP' || chosen === 'DOWN') {
    if (pacman.x < cx - tol) return 'RIGHT';
    if (pacman.x > cx + tol) return 'LEFT';
  } else if (chosen === 'LEFT' || chosen === 'RIGHT') {
    if (pacman.y < cy - tol) return 'DOWN';
    if (pacman.y > cy + tol) return 'UP';
  }

  return chosen;
}

function runEpisode(seed, policyFn, maxTicks = adapter.MAX_TICKS) {
  const t0 = Date.now();
  const env = adapter.createEnv(seed, { maxTicks });
  const actions = [];
  let state = env.getState();

  while (!state.dead && !state.won && state.tick < maxTicks) {
    const action = policyFn(state);
    actions.push(action);
    state = env.step(action);
  }

  const elapsedSec = Math.round(Date.now() - t0) / 1000;
  return {
    state,
    actions,
    actionsSha256: sha256Json(actions),
    determinismHash: env.hashState(),
    elapsedSec,
  };
}

function replayActions(seed, actions, maxTicks = adapter.MAX_TICKS) {
  const env = adapter.createEnv(seed, { maxTicks });
  let state = env.getState();
  for (let i = 0; i < actions.length; i++) {
    state = env.step(actions[i]);
  }
  return {
    state,
    determinismHash: env.hashState(),
  };
}

function buildReplayDoc({ agentId, seed, run, verifiedDoubleRun, notes }) {
  const s = run.state;
  return {
    schema_version: '1.0',
    game_id: adapter.GAME_ID,
    commit_sha: adapter.COMMIT_SHA,
    level_id: adapter.LEVEL_ID,
    rng_seed: seed,
    tick_rate_hz: adapter.TICK_RATE_HZ,
    actions: run.actions,
    final_score: s.score,
    frames_or_moves: s.tick,
    metric_label: `score (clear all ${s.dotsTotal} dots, 0 deaths, <= ${adapter.MAX_TICKS} ticks)`,
    higher_is_better: true,
    determinism_hash: run.determinismHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: verifiedDoubleRun,
    notes,
    extra: {
      solved: Boolean(s.won && !s.dead),
      end_reason: s.endReason,
      dead: s.dead,
      death_tick: s.deathTick,
      won: s.won,
      dots_total: s.dotsTotal,
      dots_eaten: s.dotsEaten,
      dots_remaining: s.dotsRemaining,
      pellets_eaten: s.pelletsEaten,
      ghosts_eaten: s.ghostsEaten,
      lives_remaining: s.pacman.lives,
      actions_sha256: run.actionsSha256,
      target_score: s.targetScore,
      max_ticks: adapter.MAX_TICKS,
    },
  };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  const configs = [
    {
      name: 'baseline_noop',
      agentId: 'baseline_noop',
      agentTier: 'baseline',
      seed: 42,
      policy: baselineNoopPolicy,
      file: 'ext_js_pacman_baseline_noop_seed42.json',
      notes: 'No-op baseline (zero movement inputs) on canonical seed=42.',
    },
    {
      name: 'scripted_bfs_avoid',
      agentId: 'scripted_bfs_avoid',
      agentTier: 'scripted',
      seed: 42,
      policy: scriptedBfsAvoidPolicy,
      file: 'ext_js_pacman_scripted_bfs_avoid_seed42.json',
      notes: 'Lightweight scripted BFS pellet-seeking and ghost-avoidance policy on canonical seed=42.',
    },
    {
      name: 'scripted_bfs_avoid_seed99',
      agentId: 'scripted_bfs_avoid',
      agentTier: 'scripted',
      seed: 99,
      policy: scriptedBfsAvoidPolicy,
      file: 'ext_js_pacman_scripted_bfs_avoid_seed99.json',
      notes: 'RNG divergence check on seed=99 with the same scripted BFS avoid policy.',
    },
  ];

  const summaryRuns = [];
  const hashesBySeed = {};

  for (const cfg of configs) {
    const run1 = runEpisode(cfg.seed, cfg.policy);
    const run2 = replayActions(cfg.seed, run1.actions);
    const verified =
      run1.determinismHash === run2.determinismHash &&
      run1.state.score === run2.state.score &&
      run1.state.tick === run2.state.tick &&
      run1.state.dotsRemaining === run2.state.dotsRemaining;

    if (!verified) {
      throw new Error(
        `Double-run determinism mismatch for ${cfg.name}: ${run1.determinismHash} vs ${run2.determinismHash}`
      );
    }

    const replayDoc = buildReplayDoc({
      agentId: cfg.agentId,
      seed: cfg.seed,
      run: run1,
      verifiedDoubleRun: verified,
      notes: cfg.notes,
    });
    const outPath = path.join(RUNS_DIR, cfg.file);
    fs.writeFileSync(outPath, JSON.stringify(replayDoc, null, 2) + '\n', 'utf8');

    const s = run1.state;
    hashesBySeed[cfg.name] = run1.determinismHash;
    summaryRuns.push({
      name: cfg.name,
      agent_id: cfg.agentId,
      agent_tier: cfg.agentTier,
      rng_seed: cfg.seed,
      replay_file: `submissions/runs/${cfg.file}`,
      solved: Boolean(s.won && !s.dead),
      end_reason: s.endReason,
      death_tick: s.deathTick,
      frames_or_moves: s.tick,
      final_score: s.score,
      dead: s.dead,
      won: s.won,
      dots_total: s.dotsTotal,
      dots_eaten: s.dotsEaten,
      dots_remaining: s.dotsRemaining,
      pellets_eaten: s.pelletsEaten,
      ghosts_eaten: s.ghostsEaten,
      lives_remaining: s.pacman.lives,
      actions_sha256: run1.actionsSha256,
      determinism_hash: run1.determinismHash,
      verified_double_run: verified,
      elapsed_sec: run1.elapsedSec,
    });
    console.log(
      `[${cfg.name}] seed=${cfg.seed} solved=${s.won && !s.dead} end=${s.endReason} tick=${s.tick} death_tick=${s.deathTick} score=${s.score} dots=${s.dotsEaten}/${s.dotsTotal} ghosts_eaten=${s.ghostsEaten} hash=${run1.determinismHash} verified=${verified}`
    );
  }

  const diverged = hashesBySeed.scripted_bfs_avoid !== hashesBySeed.scripted_bfs_avoid_seed99;
  console.log(`[divergence_check] seed42 != seed99: ${diverged}`);
  if (!diverged) {
    throw new Error('Expected RNG divergence between seed=42 and seed=99!');
  }

  const s0 = summaryRuns[0];
  const summary = {
    game_id: adapter.GAME_ID,
    upstream_repo: 'https://github.com/chatton/Pacman',
    commit_sha: adapter.COMMIT_SHA,
    upstream_license: 'MIT',
    local_checkout: adapter.UPSTREAM_DIR,
    level_file: adapter.LEVEL_FILE,
    level_id: adapter.LEVEL_ID,
    win_condition: {
      description: `Strict hard arcade clear: clear all ${s0.dots_total} maze dots (score >= ${s0.dots_total * 100}) on level3.txt (6 BFS ghosts, 3 power pellets, 2 path pellets) with 0 deaths within ${adapter.MAX_TICKS} ticks (28.0s @ ${adapter.TICK_RATE_HZ} Hz).`,
      dots_total: s0.dots_total,
      target_score: s0.dots_total * 100,
      zero_deaths: true,
      max_ticks_budget: adapter.MAX_TICKS,
    },
    tick_rate_hz: adapter.TICK_RATE_HZ,
    step_ms: adapter.STEP_MS,
    seed_divergence_verified: diverged,
    generated_at: new Date().toISOString(),
    runs: summaryRuns,
  };
  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(`Wrote summary to ${SUMMARY_PATH}`);
}

main();
