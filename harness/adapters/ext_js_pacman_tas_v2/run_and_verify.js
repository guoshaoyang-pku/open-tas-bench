'use strict';

/**
 * ext_js_pacman_tas_v2 — Sub-tile exact-pickup-radius (23.75 px) stub-reversal tour planner
 * + rolling ghost-avoidance beam search layer.
 * Reuses harness/adapters/ext_js_pacman/adapter.js strictly read-only.
 *
 * Key upgrades over ext_js_pacman_tas (55/69 s42, 56/69 s99, tick_cap @ 1400):
 *  1. Exact 3-px lattice sub-tile stub-reversal tour (12 -> 1 -> 7 -> 1):
 *     reverses at x=196 (col 3), x=454 (col 9), x=604 (col 12), and drops at x=271
 *     (exact wall edge + 1 px clearance) inside the open 5x3 rooms — theoretical pure-geometry
 *     tour length ~1,349 ticks vs 1,400-tick cap.
 *  2. Exact upstream PowerPellet setTimeout timer tracking (500 ticks each, earliest expiry
 *     clears ghostsScared); routing passes through PowerPellet@(1,5) around tick 426.
 *  3. Rolling ghost-avoidance beam search layer (horizon=30, beamWidth=80, exact upstream
 *     rectanglesCollide ghost hitbox [gx, gx+12.5] x [gy, gy+12.5] + linear velocity lookahead,
 *     pad=2.0 px) with ±4 px corridor corner-cutting and horizontal row re-alignment
 *     (|dy| > 21 px) to guarantee full dot pickup coverage after vertical micro-dodges.
 *  4. Double-run SHA-256 verification on canonical seed=42 and divergence seed=99.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const adapter = require('../ext_js_pacman/adapter');

const ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(ROOT, 'submissions/runs');
const SUMMARY_PATH = path.join(__dirname, 'summary.json');

const T = 50;             // tileSize = 650 / 13 = 50 px
const PAC_R = 20;         // pacman radius = (50 / 2) * 0.8 = 20 px
const DOT_R = 3.75;       // dot radius = (50 / 2) * 0.15 = 3.75 px (pickup < 23.75 px)
const G_SIZE = 12.5;      // upstream ghost hitbox width/height = (50 / 2) * 0.5 = 12.5 px
const STEP = 3;           // pacman speed = 3 px/tick
const SCARED_TICKS = 500; // 10,000 ms / 20 ms per tick

const DIRS = [
  { name: 'UP', dx: 0, dy: -STEP },
  { name: 'DOWN', dx: 0, dy: STEP },
  { name: 'LEFT', dx: -STEP, dy: 0 },
  { name: 'RIGHT', dx: STEP, dy: 0 },
];

const DEFAULT_CFG = {
  tour: '12->1->7->1',
  pickupRadiusPx: PAC_R + DOT_R,
  corridorClearancePx: 4,
  pad: 2,
  scaredBuffer: 15,
  lookAhead: 10,
  horizon: 30,
  beamWidth: 80,
  rowRealignPx: 21,
};

function sha256Json(obj) {
  return 'sha256:' + crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

function buildTourWaypoints() {
  // Exact 3-px lattice coordinates (x ≡ 1 mod 3, y ≡ 0 mod 3) for zero overshoot
  const xL = 196;    // dot(3) center 175 + 21 < 23.75
  const xD1 = 271;   // col 4 wall edge 250 + PAC_R(20) + 1 px clearance
  const xD2 = 454;   // dot(9) center 475 - 21 < 23.75
  const x1 = 76;     // col 1 center 75 ± 4 px window
  const x7 = 376;    // col 7 center 375 ± 4 px window
  const xR12 = 604;  // dot(12,12) center 625 - 21 < 23.75
  return [
    // Block 0: (12,1) -> (1,3)
    { x: xL,   y: 75  },
    { x: xD1,  y: 75  },
    { x: xD1,  y: 126 },
    { x: xD2,  y: 126 },
    { x: xD2,  y: 174 },
    { x: x1,   y: 174 },
    // Transition B0 -> B1 along col 1 (collects PowerPellet@(1,5))
    { x: x1,   y: 276 },
    // Block 1: (1,5) -> (7,7)
    { x: xD2,  y: 276 },
    { x: xD2,  y: 324 },
    { x: xD1,  y: 324 },
    { x: xD1,  y: 375 },
    { x: xL,   y: 375 },
    { x: xD2,  y: 375 },
    { x: x7,   y: 375 },
    // Transition B1 -> B2 along col 7
    { x: x7,   y: 474 },
    // Block 2: (7,9) -> (1,11)
    { x: xD2,  y: 474 },
    { x: xL,   y: 474 },
    { x: xD1,  y: 474 },
    { x: xD1,  y: 525 },
    { x: xD2,  y: 525 },
    { x: xD2,  y: 576 },
    { x: x1,   y: 576 },
    // Row 12: (1,12) -> (12,12)
    { x: x1,   y: 624 },
    { x: xR12, y: 624 },
  ];
}

function hitsWall(grid, w, h, px, py) {
  const minX = px - PAC_R;
  const maxX = px + PAC_R;
  const minY = py - PAC_R;
  const maxY = py + PAC_R;
  const gy0 = Math.max(0, Math.floor(minY / T));
  const gy1 = Math.min(h - 1, Math.floor(maxY / T));
  const gx0 = Math.max(0, Math.floor(minX / T));
  const gx1 = Math.min(w - 1, Math.floor(maxX / T));
  for (let gy = gy0; gy <= gy1; gy++) {
    for (let gx = gx0; gx <= gx1; gx++) {
      if (grid[gy][gx] !== '#') continue;
      const wx = gx * T;
      const wy = gy * T;
      if (maxX >= wx && minX <= wx + T && maxY >= wy && minY <= wy + T) {
        return true;
      }
    }
  }
  return false;
}

function hitsGhost(px, py, gx, gy, pad) {
  return (
    Math.abs(px - (gx + G_SIZE / 2)) <= PAC_R + G_SIZE / 2 + pad &&
    Math.abs(py - (gy + G_SIZE / 2)) <= PAC_R + G_SIZE / 2 + pad
  );
}

function ghostDangerAt(px, py, ghosts, tOffset, pad) {
  for (let i = 0; i < ghosts.length; i++) {
    const g = ghosts[i];
    if (hitsGhost(px, py, g.x + g.dx * tOffset, g.y + g.dy * tOffset, pad)) {
      return true;
    }
  }
  return false;
}

function beamDodge(grid, w, h, px0, py0, wp, ghosts, pad, horizon, beamWidth) {
  let beam = [{ x: px0, y: py0, firstDir: null, cost: 0 }];
  let best = null;
  for (let t = 1; t <= horizon; t++) {
    const next = [];
    const seen = new Set();
    for (let i = 0; i < beam.length; i++) {
      const n = beam[i];
      for (let j = 0; j < DIRS.length; j++) {
        const d = DIRS[j];
        const nx = n.x + d.dx;
        const ny = n.y + d.dy;
        if (hitsWall(grid, w, h, nx, ny) || ghostDangerAt(nx, ny, ghosts, t, pad)) {
          continue;
        }
        const k = `${nx},${ny}`;
        if (seen.has(k)) continue;
        seen.add(k);
        const fDir = n.firstDir || d.name;
        const dist = Math.abs(wp.x - nx) + Math.abs(wp.y - ny);
        next.push({ x: nx, y: ny, firstDir: fDir, cost: dist, dist });
      }
    }
    if (next.length === 0) break;
    next.sort((a, b) => a.cost - b.cost);
    beam = next.slice(0, beamWidth);
    if (beam[0].dist <= 3) return beam[0].firstDir;
    best = beam[0];
  }
  return best ? best.firstDir : null;
}

function createTasV2Policy(cfg = DEFAULT_CFG) {
  const wps = buildTourWaypoints();
  let wi = 0;
  let scaredTimers = [];
  let prevPowerCount = null;

  return function policy(state) {
    const {
      tick, grid, gridWidth: w, gridHeight: h, pacman, ghosts, pellets, ghostsScared,
    } = state;

    // Exact upstream PowerPellet setTimeout timer tracking (earliest expiry clears ghostsScared)
    const curPowerCount = pellets.filter((p) => p.kind === 'PowerPellet').length;
    if (prevPowerCount !== null && curPowerCount < prevPowerCount) {
      scaredTimers.push(tick + SCARED_TICKS);
    }
    scaredTimers = scaredTimers.filter((exp) => exp > tick);
    prevPowerCount = curPowerCount;
    const safeMode =
      ghostsScared && scaredTimers.length > 0 && scaredTimers[0] - tick > cfg.scaredBuffer;

    while (
      wi < wps.length &&
      Math.abs(wps[wi].x - pacman.x) <= 1.5 &&
      Math.abs(wps[wi].y - pacman.y) <= 1.5
    ) {
      wi++;
    }
    if (wi >= wps.length) return 'NONE';

    const wp = wps[wi];
    const prevWp = wi > 0 ? wps[wi - 1] : { x: 625, y: 75 };
    const horizSeg = Math.abs(wp.y - prevWp.y) < Math.abs(wp.x - prevWp.x);
    const dx = wp.x - pacman.x;
    const dy = wp.y - pacman.y;

    let prefDir =
      Math.abs(dx) >= Math.abs(dy)
        ? dx > 0 ? 'RIGHT' : 'LEFT'
        : dy > 0 ? 'DOWN' : 'UP';

    // Re-align vertically back into horizontal row center if a micro-dodge drifted past pickup range
    if (horizSeg && Math.abs(dy) > cfg.rowRealignPx) {
      const yStep = dy > 0 ? STEP : -STEP;
      if (!hitsWall(grid, w, h, pacman.x, pacman.y + yStep)) {
        prefDir = dy > 0 ? 'DOWN' : 'UP';
      }
    }

    // Check straight-line tour safety over lookAhead ticks
    let cx = pacman.x;
    let cy = pacman.y;
    let straightSafe = true;
    for (let t = 1; t <= cfg.lookAhead; t++) {
      const rdx = wp.x - cx;
      const rdy = wp.y - cy;
      if (Math.abs(rdx) <= 1.5 && Math.abs(rdy) <= 1.5) break;
      const d =
        horizSeg && Math.abs(rdy) > cfg.rowRealignPx && !hitsWall(grid, w, h, cx, cy + (rdy > 0 ? STEP : -STEP))
          ? rdy > 0 ? DIRS[1] : DIRS[0]
          : Math.abs(rdx) >= Math.abs(rdy)
            ? rdx > 0 ? DIRS[3] : DIRS[2]
            : rdy > 0 ? DIRS[1] : DIRS[0];
      const nx = cx + d.dx;
      const ny = cy + d.dy;
      if (hitsWall(grid, w, h, nx, ny) || (!safeMode && ghostDangerAt(nx, ny, ghosts, t, cfg.pad))) {
        straightSafe = false;
        break;
      }
      cx = nx;
      cy = ny;
    }

    if (straightSafe) return prefDir;

    return (
      beamDodge(grid, w, h, pacman.x, pacman.y, wp, ghosts, cfg.pad, cfg.horizon, cfg.beamWidth) ||
      beamDodge(grid, w, h, pacman.x, pacman.y, wp, ghosts, 0.2, 16, 60) ||
      prefDir
    );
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

  return {
    state,
    actions,
    actionsSha256: sha256Json(actions),
    determinismHash: env.hashState(),
    elapsedSec: Math.round(Date.now() - t0) / 1000,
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
      name: 'subtile_tour_beam_v2_seed42',
      agentId: 'subtile_tour_beam_v2',
      seed: 42,
      file: 'ext_js_pacman_tas_v2_subtile_tour_beam_v2_seed42.json',
      notes: 'Sub-tile exact-pickup-radius (23.75 px) stub-reversal tour (12->1->7->1) + rolling ghost-avoidance beam search (pad=2, lookAhead=10, horizon=30, beamWidth=80, scaredBuffer=15, rowRealignPx=21) on canonical seed=42.',
    },
    {
      name: 'subtile_tour_beam_v2_seed99',
      agentId: 'subtile_tour_beam_v2',
      seed: 99,
      file: 'ext_js_pacman_tas_v2_subtile_tour_beam_v2_seed99.json',
      notes: 'RNG generalization & determinism check on seed=99 with the same sub-tile tour + rolling beam search TAS v2 solver.',
    },
  ];

  const summaryRuns = [];
  const hashes = {};

  for (const cfg of configs) {
    const run1 = runEpisode(cfg.seed, () => createTasV2Policy(DEFAULT_CFG));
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
      `[${cfg.name}] seed=${cfg.seed} solved=${s.won && !s.dead} end=${s.endReason} tick=${s.tick} death_tick=${s.deathTick} score=${s.score} dots=${s.dotsEaten}/${s.dotsTotal} pellets=${s.pelletsEaten} ghosts_eaten=${s.ghostsEaten} hash=${run1.determinismHash} verified=${verified} elapsed=${run1.elapsedSec}s`
    );
  }

  const diverged = hashes[42] !== hashes[99];
  console.log(`[divergence_check] seed42 != seed99: ${diverged}`);

  const summary = {
    game_id: adapter.GAME_ID,
    adapter_variant: 'ext_js_pacman_tas_v2',
    level_file: adapter.LEVEL_FILE,
    level_id: adapter.LEVEL_ID,
    solver_config: DEFAULT_CFG,
    seed_divergence_verified: diverged,
    baseline_comparison: {
      prior_agent: 'bfs_rollout_tas',
      seed42: { dots_eaten: 55, dots_total: 69, death_tick: null, frames_or_moves: 1400, score: 6100, solved: false },
      seed99: { dots_eaten: 56, dots_total: 69, death_tick: null, frames_or_moves: 1400, score: 7000, solved: false },
    },
    generated_at: new Date().toISOString(),
    runs: summaryRuns,
  };
  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(`Wrote ${SUMMARY_PATH}`);
}

main();
