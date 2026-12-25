'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const adapter = require('../ext_js_asteroids/adapter');

const ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(ROOT, 'submissions/runs');
const SUMMARY_PATH = path.join(__dirname, 'summary.json');
const BASE_EPOCH = 1700000000000;
const OUTER = 50;
const SHIP_FRICTION = 0.98;
const BULLET_SPEED = 20; // upstream: turn * 10 * friction(2)

function sha256Json(obj) {
  return 'sha256:' + crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

function l1Turn(dx, dy) {
  const denom = Math.abs(dx) + Math.abs(dy);
  if (denom < 1e-9) return { x: 1, y: 0 };
  return { x: dx / denom, y: dy / denom };
}

function wrapCoord(v, limit) {
  if (v < 0) return limit;
  if (v > limit) return 0;
  return v;
}

function inAsteroidActiveBox(x, y, width, height) {
  return !(x > width + OUTER || x < -OUTER || y > height + OUTER || y < -OUTER);
}

// Verify exact upstream bullet step (L1-normalized mouse direction) hits asteroid a
function verifyShot(sx, sy, mx, my, a, maxT, width, height) {
  const t = l1Turn(mx - sx, my - sy);
  const bdx = t.x * BULLET_SPEED;
  const bdy = t.y * BULLET_SPEED;
  let bx = sx;
  let by = sy;
  for (let k = 1; k <= maxT; k++) {
    const ax = a.x + a.dx * k;
    const ay = a.y + a.dy * k;
    if (!inAsteroidActiveBox(ax, ay, width, height)) return null;
    bx += bdx;
    by += bdy;
    if (bx > width || bx < 0 || by > height || by < 0) return null;
    const dist = Math.hypot(ax - bx, ay - by);
    if (dist < a.size2) {
      return { hitTick: k, hitDist: dist, ax, ay };
    }
  }
  return null;
}

// Compute exact aim point for intercepting asteroid a with L1-normalized bullet
function solveIntercept(sx, sy, a, width, height) {
  let best = null;
  for (let t = 1; t <= 48; t++) {
    const ax = a.x + a.dx * t;
    const ay = a.y + a.dy * t;
    if (!inAsteroidActiveBox(ax, ay, width, height)) break;
    if (ax < 0 || ax > width || ay < 0 || ay > height) continue;

    // Extend aim vector to reduce integer rounding error of mouse coordinates
    const vx = ax - sx;
    const vy = ay - sy;
    const dist = Math.hypot(vx, vy);
    if (dist < 1) continue;
    const scale = dist < 160 ? 220 / dist : 1;
    let mx = Math.round(sx + vx * scale);
    let my = Math.round(sy + vy * scale);
    if (mx === Math.round(sx) && my === Math.round(sy)) mx += 20;

    const hit = verifyShot(sx, sy, mx, my, a, t + 2, width, height);
    if (hit) {
      best = { mx, my, hitTick: hit.hitTick, hitDist: hit.hitDist, ax: hit.ax, ay: hit.ay };
      break;
    }
  }
  return best;
}

// Estimate minimum future clearance between ship and asteroid without thrust
function asteroidThreatMetrics(ship, a, width, height, horizon = 42) {
  let minClear = Infinity;
  let minTick = Infinity;
  let sx = ship.x;
  let sy = ship.y;
  let sdx = ship.dx;
  let sdy = ship.dy;
  for (let t = 1; t <= horizon; t++) {
    const ax = a.x + a.dx * t;
    const ay = a.y + a.dy * t;
    if (!inAsteroidActiveBox(ax, ay, width, height)) break;
    sx = wrapCoord(sx + sdx, width);
    sy = wrapCoord(sy + sdy, height);
    sdx *= SHIP_FRICTION;
    sdy *= SHIP_FRICTION;
    const clear = Math.hypot(ax - sx, ay - sy) - (a.size2 + adapter.SHIP_RADIUS);
    if (clear < minClear) {
      minClear = clear;
      minTick = t;
    }
  }
  return { minClear, minTick };
}

// Evaluate a candidate action (mx, my, thrust) held for holdTicks then coasting
function evaluateMotion(state, mx, my, thrust, holdTicks, horizon = 32) {
  const { ship, asteroids, width, height } = state;
  let sx = ship.x;
  let sy = ship.y;
  let sdx = ship.dx;
  let sdy = ship.dy;

  const turn = thrust ? l1Turn(mx - sx, my - sy) : { x: 0, y: 0 };
  let deathTick = Infinity;
  let minClear = Infinity;
  let penalty = 0;

  for (let t = 1; t <= horizon; t++) {
    if (thrust && t <= holdTicks) {
      sdx += turn.x * 0.5;
      sdy += turn.y * 0.5;
    }
    sx = wrapCoord(sx + sdx, width);
    sy = wrapCoord(sy + sdy, height);
    sdx *= SHIP_FRICTION;
    sdy *= SHIP_FRICTION;

    for (let i = 0; i < asteroids.length; i++) {
      const a = asteroids[i];
      const ax = a.x + a.dx * t;
      const ay = a.y + a.dy * t;
      if (!inAsteroidActiveBox(ax, ay, width, height)) continue;
      const clear = Math.hypot(ax - sx, ay - sy) - (a.size2 + adapter.SHIP_RADIUS);
      if (clear < minClear) minClear = clear;
      if (clear <= 0 && t < deathTick) {
        deathTick = t;
        penalty += 1e6 / (t * 0.5 + 1);
      } else if (clear < 105) {
        const urgency = 1 / (1 + t * 0.08);
        penalty += Math.exp((105 - clear) / 24) * urgency * 22;
      }
    }

    // Softly stay out of asteroid spawn bands along the 4 edges
    const edgeMargin = 115;
    const dEdge = Math.min(sx, width - sx, sy, height - sy);
    if (dEdge < edgeMargin) {
      penalty += ((edgeMargin - dEdge) / edgeMargin) * 2.6;
    }

    // Mild preference to stay near inner safe zone and avoid runaway speed
    const distCenter = Math.hypot(sx - width * 0.5, sy - height * 0.5);
    penalty += distCenter * 0.0022;
    const spd = Math.hypot(sdx, sdy);
    if (spd > 6.5) {
      penalty += (spd - 6.5) * 1.4;
    }
  }

  return { deathTick, minClear, penalty };
}

function makeAcePolicy() {
  // Track recently shot targets briefly to avoid double-tapping the same asteroid
  const firedHistory = [];

  function pruneHistory(tick) {
    while (firedHistory.length > 0 && firedHistory[0].expireTick <= tick) {
      firedHistory.shift();
    }
  }

  function isRecentlyTargeted(a, tick) {
    for (let i = 0; i < firedHistory.length; i++) {
      const h = firedHistory[i];
      if (h.expireTick <= tick) continue;
      const dt = tick - h.tick;
      const ex = h.ax + h.adx * dt;
      const ey = h.ay + h.ady * dt;
      if (Math.hypot(a.x - ex, a.y - ey) < 12 && Math.abs(a.size - h.size) < 1) {
        return true;
      }
    }
    return false;
  }

  // Precompute 24 evenly spaced unit directions
  const dirs = [];
  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2;
    dirs.push([Math.cos(ang), Math.sin(ang)]);
  }

  return function acePolicy(state) {
    const { ship, asteroids, width, height, tick } = state;
    pruneHistory(tick);

    const nextTime = BASE_EPOCH + (tick + 1) * adapter.STEP_MS;
    const canFire = nextTime - ship.lastShot > 200;

    // Evaluate best dodge/position motion first (always needed)
    let bestMotion = null;
    const candidates = [{ mx: Math.round(ship.x + 100), my: Math.round(ship.y), thrust: 0, hold: 0 }];

    // Add brake candidate if moving
    if (Math.hypot(ship.dx, ship.dy) > 0.3) {
      candidates.push({
        mx: Math.round(ship.x - ship.dx * 150),
        my: Math.round(ship.y - ship.dy * 150),
        thrust: 1,
        hold: 3,
      });
    }

    for (let i = 0; i < dirs.length; i++) {
      const [ux, uy] = dirs[i];
      const mx = Math.round(ship.x + ux * 200);
      const my = Math.round(ship.y + uy * 200);
      candidates.push({ mx, my, thrust: 1, hold: 2 });
      candidates.push({ mx, my, thrust: 1, hold: 6 });
    }

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const ev = evaluateMotion(state, c.mx, c.my, c.thrust, c.hold, 32);
      if (
        !bestMotion ||
        ev.deathTick > bestMotion.ev.deathTick ||
        (ev.deathTick === bestMotion.ev.deathTick && ev.penalty < bestMotion.ev.penalty)
      ) {
        bestMotion = { c, ev };
      }
    }

    if (!canFire || asteroids.length === 0) {
      return [bestMotion.c.mx, bestMotion.c.my, 0, bestMotion.c.thrust];
    }

    // Solve exact L1-normalized bullet intercept for each asteroid
    let bestShot = null;
    for (let i = 0; i < asteroids.length; i++) {
      const a = asteroids[i];
      if (isRecentlyTargeted(a, tick)) continue;

      const sol = solveIntercept(ship.x, ship.y, a, width, height);
      if (!sol) continue;

      const threat = asteroidThreatMetrics(ship, a, width, height, 40);
      let priority = 0;

      // Threat priority: shoot asteroids on collision course first
      if (threat.minClear < 10) {
        priority += 1400 / Math.max(1, threat.minTick * 0.4 + 1);
      } else if (threat.minClear < 75) {
        priority += 450 / Math.max(1, threat.minTick * 0.5 + 1);
      }

      // Score value priority: small asteroids = 100 pts, large = 20 pts (splits into 2)
      if (a.size <= 30) {
        priority += 210;
      } else {
        priority += 65;
      }

      // Prefer faster, higher-certainty hits
      priority -= sol.hitTick * 1.9;
      if (sol.ax > 60 && sol.ax < width - 60 && sol.ay > 60 && sol.ay < height - 60) {
        priority += 20;
      }

      if (!bestShot || priority > bestShot.priority) {
        bestShot = { a, sol, priority };
      }
    }

    if (!bestShot) {
      return [bestMotion.c.mx, bestMotion.c.my, 0, bestMotion.c.thrust];
    }

    // Check safety of firing with thrust=0 vs thrust=1 along shot vector
    const evFireCoast = evaluateMotion(state, bestShot.sol.mx, bestShot.sol.my, 0, 0, 12);
    const evFireThrust = evaluateMotion(state, bestShot.sol.mx, bestShot.sol.my, 1, 1, 12);

    // If imminent collision (<= 4 ticks) and dodging saves us, defer shot by 1 tick
    const fireDeath = Math.max(evFireCoast.deathTick, evFireThrust.deathTick);
    if (fireDeath <= 4 && bestMotion.ev.deathTick > fireDeath) {
      return [bestMotion.c.mx, bestMotion.c.my, 0, bestMotion.c.thrust];
    }

    const useThrust = evFireThrust.deathTick > evFireCoast.deathTick ||
      (evFireThrust.deathTick === evFireCoast.deathTick && evFireThrust.penalty < evFireCoast.penalty)
      ? 1
      : 0;

    firedHistory.push({
      tick,
      expireTick: tick + bestShot.sol.hitTick + 2,
      ax: bestShot.a.x,
      ay: bestShot.a.y,
      adx: bestShot.a.dx,
      ady: bestShot.a.dy,
      size: bestShot.a.size,
    });

    return [bestShot.sol.mx, bestShot.sol.my, 1, useThrust];
  };
}

function runEpisode(seed, policyFactory, maxTicks = adapter.MAX_TICKS) {
  const t0 = Date.now();
  const env = adapter.createEnv(seed);
  const policyFn = policyFactory();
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

function replayActions(seed, actions) {
  const env = adapter.createEnv(seed);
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
    metric_label: 'score (target >= 6000, waves >= 10, 0 deaths)',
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
      kills: s.kills,
      large_kills: s.largeKills,
      small_kills: s.smallKills,
      waves_cleared: s.wavesCleared,
      shots_fired: s.shotsFired,
      objects_target_at_end: s.objectsTarget,
      actions_sha256: run.actionsSha256,
      target_score: adapter.TARGET_SCORE,
      target_waves: adapter.TARGET_WAVES,
      max_ticks: adapter.MAX_TICKS,
    },
  };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  const configs = [
    {
      name: 'ace_lead_predict_seed42',
      agentId: 'ace_lead_predict',
      agentTier: 'scripted_ace',
      seed: 42,
      file: 'ext_js_asteroids_ace_seed42.json',
      notes: 'Exact L1-normalized lead-aiming + decoupled fire/thrust predictive dodge agent on canonical seed=42.',
    },
    {
      name: 'ace_lead_predict_seed99',
      agentId: 'ace_lead_predict',
      agentTier: 'scripted_ace',
      seed: 99,
      file: 'ext_js_asteroids_ace_seed99.json',
      notes: 'Exact L1-normalized lead-aiming + decoupled fire/thrust predictive dodge agent on seed=99.',
    },
  ];

  const summaryRuns = [];
  const hashesBySeed = {};

  for (const cfg of configs) {
    const run1 = runEpisode(cfg.seed, makeAcePolicy);
    const run2 = replayActions(cfg.seed, run1.actions);
    const verified =
      run1.determinismHash === run2.determinismHash &&
      run1.state.score === run2.state.score &&
      run1.state.tick === run2.state.tick;
    if (!verified) {
      throw new Error(`Double-run determinism mismatch for ${cfg.name}: ${run1.determinismHash} vs ${run2.determinismHash}`);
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
      kills: s.kills,
      large_kills: s.largeKills,
      small_kills: s.smallKills,
      waves_cleared: s.wavesCleared,
      shots_fired: s.shotsFired,
      objects_target_at_end: s.objectsTarget,
      actions_sha256: run1.actionsSha256,
      determinism_hash: run1.determinismHash,
      verified_double_run: verified,
      elapsed_sec: run1.elapsedSec,
    });
    console.log(
      `[${cfg.name}] seed=${cfg.seed} solved=${s.won && !s.dead} end=${s.endReason} tick=${s.tick} score=${s.score} kills=${s.kills} (L=${s.largeKills},S=${s.smallKills}) waves=${s.wavesCleared} shots=${s.shotsFired} hash=${run1.determinismHash} verified=${verified} elapsed=${run1.elapsedSec}s`
    );
  }

  const diverged = hashesBySeed.ace_lead_predict_seed42 !== hashesBySeed.ace_lead_predict_seed99;
  console.log(`[divergence_check] seed42 != seed99: ${diverged}`);
  if (!diverged) {
    throw new Error('Expected RNG divergence between seed=42 and seed=99!');
  }

  const summary = {
    game_id: adapter.GAME_ID,
    agent_suite: 'ext_js_asteroids_ace',
    adapter_reused: 'harness/adapters/ext_js_asteroids/adapter.js',
    upstream_repo: 'https://github.com/7affer/asteroids-html5',
    commit_sha: adapter.COMMIT_SHA,
    upstream_license: 'MIT',
    level_id: adapter.LEVEL_ID,
    win_condition: {
      description: 'Strict hard arcade survival/clear: reach score >= 6000 AND clear >= 10 waves (>= 100 asteroid kills) with 0 deaths within 1800 ticks (45.0s @ 40 Hz).',
      target_score: adapter.TARGET_SCORE,
      target_waves: adapter.TARGET_WAVES,
      kills_per_wave: adapter.KILLS_PER_WAVE,
      ship_radius: adapter.SHIP_RADIUS,
      max_ticks_budget: adapter.MAX_TICKS,
    },
    baseline_comparison: {
      previous_agent: 'scripted_aim_dodge',
      seed42: { final_score: 3420, waves_cleared: 8, death_tick: 1105, solved: false },
      seed99: { final_score: 3160, waves_cleared: 7, death_tick: 1368, solved: false },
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
