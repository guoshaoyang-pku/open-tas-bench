'use strict';

/**
 * ext_js_pacman_tas — Multi-step BFS/rollout pellet-clearing & BFS-ghost-prediction TAS solver.
 * Reuses harness/adapters/ext_js_pacman/adapter.js read-only.
 *
 * Key upgrades over scripted_bfs_avoid:
 *  1. Exact tile-center precision (±4.0 px corridor clearance for radius=20 in 50 px tiles).
 *  2. Multi-step BFS ghost-prediction (tracks ghost position, 1.25-tile pixel guard, and
 *     velocity-vector forward projection for approaching ghosts).
 *  3. Exact upstream PowerPellet timer modeling (setTimeout does not cancel earlier timers,
 *     so we track the earliest expiring 500-tick scared timer and trigger PowerPellet lures
 *     when !ghostsScared or expiring soon and a ghost is within BFS distance <= 9).
 *  4. Momentum-preserving BFS target routing (prefers continuing along the current corridor
 *     to avoid ping-pong oscillation and dead-end thrashing).
 *  5. Double-run SHA-256 verification on canonical seed=42 and divergence seed=99.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const adapter = require('../ext_js_pacman/adapter');

const ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(ROOT, 'submissions/runs');
const SUMMARY_PATH = path.join(__dirname, 'summary.json');

const DIRS = [
  { name: 'UP', dx: 0, dy: -1 },
  { name: 'DOWN', dx: 0, dy: 1 },
  { name: 'LEFT', dx: -1, dy: 0 },
  { name: 'RIGHT', dx: 1, dy: 0 },
];
const OPP = { UP: 'DOWN', DOWN: 'UP', LEFT: 'RIGHT', RIGHT: 'LEFT', NONE: 'NONE' };

const SCARED_TICKS = 500; // 10,000 ms / 20 ms per tick
const DEFAULT_CFG = {
  blockPx: 1.25,     // pixel proximity guard (1.25 * tileSize = 62.5 px)
  predSteps: 1,      // BFS-ghost velocity lookahead steps
  ppTrig: 9,         // PowerPellet lure trigger radius (BFS distance to nearest ghost)
  scaredBuffer: 75,  // ticks before earliest scared timer expires to resume evasion
  eps: 4.0,          // exact wall-clearance turn window (50 - 40)/2 - 1 = 4 px
};

function sha256Json(obj) {
  return 'sha256:' + crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

function key(x, y) {
  return `${x},${y}`;
}

function isPassable(grid, w, h, x, y) {
  return x >= 0 && y >= 0 && x < w && y < h && grid[y][x] !== '#';
}

function bfsDistMap(grid, w, h, sources) {
  const dist = new Map();
  const q = [];
  for (const [x, y] of sources) {
    const k = key(x, y);
    if (!dist.has(k)) {
      dist.set(k, 0);
      q.push([x, y, 0]);
    }
  }
  let head = 0;
  while (head < q.length) {
    const [cx, cy, d] = q[head++];
    for (const dir of DIRS) {
      const nx = cx + dir.dx;
      const ny = cy + dir.dy;
      if (!isPassable(grid, w, h, nx, ny)) continue;
      const nk = key(nx, ny);
      if (!dist.has(nk)) {
        dist.set(nk, d + 1);
        q.push([nx, ny, d + 1]);
      }
    }
  }
  return dist;
}

function bfsFirstStep(grid, w, h, sx, sy, targets, blocked, prefDir) {
  if (targets.size === 0) return { dir: null, dist: Infinity };
  const startK = key(sx, sy);
  if (targets.has(startK)) return { dir: null, dist: 0 };

  const visited = new Set([startK]);
  const q = [];
  const ordered = prefDir
    ? [DIRS.find((d) => d.name === prefDir), ...DIRS.filter((d) => d.name !== prefDir)].filter(Boolean)
    : DIRS;

  for (const d of ordered) {
    const nx = sx + d.dx;
    const ny = sy + d.dy;
    if (!isPassable(grid, w, h, nx, ny)) continue;
    const nk = key(nx, ny);
    if (blocked.has(nk)) continue;
    visited.add(nk);
    if (targets.has(nk)) return { dir: d.name, dist: 1 };
    q.push([nx, ny, d.name, 1]);
  }
  let head = 0;
  while (head < q.length) {
    const [cx, cy, firstDir, dist] = q[head++];
    for (const d of ordered) {
      const nx = cx + d.dx;
      const ny = cy + d.dy;
      if (!isPassable(grid, w, h, nx, ny)) continue;
      const nk = key(nx, ny);
      if (visited.has(nk) || blocked.has(nk)) continue;
      visited.add(nk);
      if (targets.has(nk)) return { dir: firstDir, dist: dist + 1 };
      q.push([nx, ny, firstDir, dist + 1]);
    }
  }
  return { dir: null, dist: Infinity };
}

function createTasPolicy(cfg = DEFAULT_CFG) {
  let lastAction = 'NONE';
  let scaredTimers = [];
  let prevPowerSize = null;
  const visitCount = new Map();

  return function policy(state) {
    const {
      tick, grid, gridWidth: w, gridHeight: h, pacman, dots, pellets, ghosts, ghostsScared, tileSize,
    } = state;

    // Track exact upstream PowerPellet setTimeout timers (earliest expiry clears ghostsScared)
    const curPowerSet = new Set(
      pellets.filter((p) => p.kind === 'PowerPellet').map((p) => key(p.gx, p.gy))
    );
    if (prevPowerSize !== null && curPowerSet.size < prevPowerSize) {
      scaredTimers.push(tick + SCARED_TICKS);
    }
    scaredTimers = scaredTimers.filter((exp) => exp > tick);
    prevPowerSize = curPowerSet.size;
    const nextExpire = scaredTimers.length > 0 ? scaredTimers[0] : 0;
    const scaredLeft = ghostsScared ? Math.max(0, nextExpire - tick) : 0;

    const pk = key(pacman.gx, pacman.gy);
    visitCount.set(pk, (visitCount.get(pk) || 0) + 1);
    const dotSet = new Set(dots.map((d) => key(d.gx, d.gy)));

    // Build predictive ghost hazard block set
    const blocked = new Set();
    const safeMode = ghostsScared && scaredLeft > cfg.scaredBuffer;
    const ghostDist = safeMode ? new Map() : bfsDistMap(grid, w, h, ghosts.map((g) => [g.gx, g.gy]));

    if (!safeMode) {
      for (const g of ghosts) {
        blocked.add(key(g.gx, g.gy));
        for (const d of DIRS) {
          const nx = g.gx + d.dx;
          const ny = g.gy + d.dy;
          if (!isPassable(grid, w, h, nx, ny)) continue;
          const pdist = Math.hypot(g.x - (nx * tileSize + tileSize / 2), g.y - (ny * tileSize + tileSize / 2));
          if (pdist < tileSize * cfg.blockPx) blocked.add(key(nx, ny));
        }
        if (cfg.predSteps > 0 && (g.dx !== 0 || g.dy !== 0)) {
          const vx = g.dx > 0 ? 1 : g.dx < 0 ? -1 : 0;
          const vy = g.dy > 0 ? 1 : g.dy < 0 ? -1 : 0;
          for (let st = 1; st <= cfg.predSteps; st++) {
            const px = g.gx + vx * st;
            const py = g.gy + vy * st;
            if (!isPassable(grid, w, h, px, py)) break;
            blocked.add(key(px, py));
          }
        }
      }
    }

    const curGd = ghostDist.has(pk) ? ghostDist.get(pk) : 99;
    let chosen = null;

    // 1. PowerPellet lure timing
    if ((!ghostsScared || scaredLeft <= cfg.scaredBuffer + 30) && curPowerSet.size > 0 && curGd <= cfg.ppTrig) {
      const pp = bfsFirstStep(grid, w, h, pacman.gx, pacman.gy, curPowerSet, blocked, lastAction);
      if (pp.dir) chosen = pp.dir;
    }

    // 2. Momentum-preserving safe BFS to nearest dot
    if (!chosen) {
      const res = bfsFirstStep(grid, w, h, pacman.gx, pacman.gy, dotSet, blocked, lastAction);
      if (res.dir) chosen = res.dir;
    }

    // 3. Relaxed BFS fallback (avoid only direct ghost tiles)
    if (!chosen) {
      const soft = new Set();
      if (!safeMode) {
        for (const g of ghosts) soft.add(key(g.gx, g.gy));
      }
      if (!ghostsScared && curPowerSet.size > 0) {
        const pp = bfsFirstStep(grid, w, h, pacman.gx, pacman.gy, curPowerSet, soft, lastAction);
        if (pp.dir) chosen = pp.dir;
      }
      if (!chosen) {
        const res = bfsFirstStep(grid, w, h, pacman.gx, pacman.gy, dotSet, soft, lastAction);
        if (res.dir) chosen = res.dir;
      }
    }

    // 4. Multi-criteria escape fallback (maximize ghost distance + pellet/dot bonus - oscillation)
    if (!chosen) {
      let bestSc = -Infinity;
      let bestDir = lastAction !== 'NONE' ? lastAction : 'LEFT';
      for (const d of DIRS) {
        const nx = pacman.gx + d.dx;
        const ny = pacman.gy + d.dy;
        if (!isPassable(grid, w, h, nx, ny)) continue;
        const nk = key(nx, ny);
        const gd = ghostDist.has(nk) ? ghostDist.get(nk) : 20;
        const sc =
          gd * 20 +
          (dotSet.has(nk) ? 10 : 0) +
          (curPowerSet.has(nk) && !ghostsScared ? 80 : 0) -
          (visitCount.get(nk) || 0) * 0.5 -
          (d.name === OPP[lastAction] ? 5 : 0);
        if (sc > bestSc) {
          bestSc = sc;
          bestDir = d.name;
        }
      }
      chosen = bestDir;
    }

    // Tile-center precision alignment (±4.0 px clearance window)
    const cx = pacman.gx * tileSize + tileSize / 2;
    const cy = pacman.gy * tileSize + tileSize / 2;
    let action = chosen;
    if (chosen === 'UP' || chosen === 'DOWN') {
      if (pacman.x < cx - cfg.eps) action = 'RIGHT';
      else if (pacman.x > cx + cfg.eps) action = 'LEFT';
    } else if (chosen === 'LEFT' || chosen === 'RIGHT') {
      if (pacman.y < cy - cfg.eps) action = 'DOWN';
      else if (pacman.y > cy + cfg.eps) action = 'UP';
    }
    lastAction = action;
    return action;
  };
}

function runEpisode(seed, policyFactory, maxTicks = adapter.MAX_TICKS) {
  const t0 = Date.now();
  const env = adapter.createEnv(seed, { maxTicks });
  const policy = policyFactory();
  const actions = [];
  let state = env.getState();

  while (!state.dead && !state.won && state.tick < maxTicks) {
    const action = policy(state);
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
      name: 'bfs_rollout_tas_seed42',
      agentId: 'bfs_rollout_tas',
      seed: 42,
      file: 'ext_js_pacman_tas_bfs_rollout_tas_seed42.json',
      notes: 'Multi-step BFS pellet-clearing & BFS ghost-prediction TAS solver (blockPx=1.25, predSteps=1, ppTrig=9, scaredBuffer=75, eps=4.0) on canonical seed=42.',
    },
    {
      name: 'bfs_rollout_tas_seed99',
      agentId: 'bfs_rollout_tas',
      seed: 99,
      file: 'ext_js_pacman_tas_bfs_rollout_tas_seed99.json',
      notes: 'RNG generalization & determinism check on seed=99 with the same BFS rollout TAS solver.',
    },
  ];

  const summaryRuns = [];
  const hashes = {};

  for (const cfg of configs) {
    const run1 = runEpisode(cfg.seed, () => createTasPolicy(DEFAULT_CFG));
    const run2 = replayActions(cfg.seed, run1.actions);
    const verified =
      run1.determinismHash === run2.determinismHash &&
      run1.state.score === run2.state.score &&
      run1.state.tick === run2.state.tick &&
      run1.state.dotsRemaining === run2.state.dotsRemaining;

    if (!verified) {
      throw new Error(`Double-run determinism mismatch for ${cfg.name}`);
    }

    const doc = buildReplayDoc({
      agentId: cfg.agentId,
      seed: cfg.seed,
      run: run1,
      verifiedDoubleRun: verified,
      notes: cfg.notes,
    });
    fs.writeFileSync(path.join(RUNS_DIR, cfg.file), JSON.stringify(doc, null, 2) + '\n', 'utf8');

    const s = run1.state;
    hashes[cfg.seed] = run1.determinismHash;
    summaryRuns.push({
      name: cfg.name,
      agent_id: cfg.agentId,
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
      `[${cfg.name}] seed=${cfg.seed} solved=${s.won && !s.dead} end=${s.endReason} tick=${s.tick} death_tick=${s.deathTick} score=${s.score} dots=${s.dotsEaten}/${s.dotsTotal} pellets=${s.pelletsEaten} ghosts_eaten=${s.ghostsEaten} hash=${run1.determinismHash} verified=${verified}`
    );
  }

  const diverged = hashes[42] !== hashes[99];
  console.log(`[divergence_check] seed42 != seed99: ${diverged}`);

  const summary = {
    game_id: adapter.GAME_ID,
    adapter_variant: 'ext_js_pacman_tas',
    level_file: adapter.LEVEL_FILE,
    level_id: adapter.LEVEL_ID,
    solver_config: DEFAULT_CFG,
    seed_divergence_verified: diverged,
    baseline_comparison: {
      prior_agent: 'scripted_bfs_avoid',
      seed42: { dots_eaten: 14, dots_total: 69, death_tick: 1003, score: 3200 },
      seed99: { dots_eaten: 6, dots_total: 69, death_tick: 438, score: 600 },
    },
    generated_at: new Date().toISOString(),
    runs: summaryRuns,
  };
  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(`Wrote ${SUMMARY_PATH}`);
}

main();
