'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const adapter = require('../ext_js_space_invaders/adapter');

const ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(ROOT, 'submissions/runs');
const SUMMARY_PATH = path.join(__dirname, 'summary.json');
const TAS_GAME_ID = 'ext_js_space_invaders_tas';

const PLAYER_SPEED = 5;
const PLAYER_BULLET_SPEED = 10;
const PLAYER_BULLET_RADIUS = 4;
const HORIZON = 120; // > 576 / 5 = 115.2 ticks (full screen drop at slowest vy=5)
const X_STEP = 5;
const MAX_X_FALLBACK = 956.5;

function sha256Json(obj) {
  return 'sha256:' + crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

/**
 * Predict lethal X-intervals for each future step k (1..HORIZON).
 * In upstream index.js:
 * - On tick t (action_t), bullet updates by vy (unless prev y+h >= GAME_HEIGHT,
 *   in which case it stays and is spliced AFTER the hit check), then checks:
 *     b.y + b.h >= player.y && b.x + b.w >= player.x && b.x <= player.x + player.w
 *   (no bottom bound check: remains lethal until spliced!).
 * - Player movement from action_t is applied AFTER the hit check on tick t,
 *   so action_t governs player.x during tick t+1's hit check.
 *
 * Therefore, step k in dangerIntervals[k] corresponds to tick t + k's collision
 * check against the player position resulting from actions up to t + k - 1.
 */
function buildDangerIntervals(state, horizon, pad = 1.0) {
  const { player, invaderProjectiles, height } = state;
  const py = player.y;
  const pw = player.w;
  const buckets = Array.from({ length: horizon + 1 }, () => []);

  for (let i = 0; i < invaderProjectiles.length; i++) {
    const b = invaderProjectiles[i];
    const vy = b.vy;
    const xLo = b.x - pw - pad;
    const xHi = b.x + b.w + pad;
    let by = b.y;
    let alive = true;

    for (let k = 1; k <= horizon && alive; k++) {
      // Upstream animate() step for this bullet on tick t + k
      if (by + b.h >= height) {
        // Scheduled for splice after hit check (does not move this tick)
        alive = false;
      } else {
        by += vy;
      }
      if (by + b.h >= py) {
        buckets[k].push([xLo, xHi]);
      }
    }
  }
  return buckets;
}

/**
 * Build discrete X grid anchored so current player.x is exactly on a node.
 * Covers [0, maxX] with step X_STEP = 5 (matching exact PLAYER_SPEED).
 */
function buildXGrid(currentX, maxX) {
  const xs = [];
  // Offset so currentX lies directly on the grid
  const mod = ((currentX % X_STEP) + X_STEP) % X_STEP;
  for (let x = mod; x <= maxX; x += X_STEP) {
    xs.push(x);
  }
  if (xs.length === 0 || xs[0] > 0.01) xs.unshift(0);
  if (xs[xs.length - 1] < maxX - 0.01) xs.push(maxX);
  let curIdx = 0;
  let bestD = Infinity;
  for (let i = 0; i < xs.length; i++) {
    const d = Math.abs(xs[i] - currentX);
    if (d < bestD) {
      bestD = d;
      curIdx = i;
    }
  }
  return { xs, curIdx };
}

function clampNextX(x, dir, maxX) {
  const nx = x + dir * PLAYER_SPEED;
  if (nx < 0) return 0;
  if (nx > maxX) return maxX;
  return nx;
}

function nearestIdx(xs, x) {
  let lo = 0;
  let hi = xs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(xs[lo - 1] - x) <= Math.abs(xs[lo] - x)) return lo - 1;
  return lo;
}

function isDangerous(x, intervals) {
  for (let i = 0; i < intervals.length; i++) {
    if (x >= intervals[i][0] && x <= intervals[i][1]) return true;
  }
  return false;
}

/**
 * Exact backward-safe DP over horizon ticks.
 * Returns safeAfterMove[dirIdx] (for dir in [-1, 0, +1]) and a survival margin score.
 */
function computeSafeMoves(state, pad = 1.0) {
  const { player, width, shieldActive } = state;
  const maxX = Math.max(0, width - player.w) || MAX_X_FALLBACK;
  const curX = player.x;
  const H = HORIZON;

  // When shield is active, projectiles can't kill us right now; still plan conservatively
  // using a light danger check so we don't sit directly on a bullet when shield expires.
  const effectivePad = shieldActive ? -1.5 : pad;
  const danger = buildDangerIntervals(state, H, effectivePad);
  const { xs } = buildXGrid(curX, maxX);
  const N = xs.length;

  // Precompute transition indices for left/stay/right
  const nextL = new Int16Array(N);
  const nextS = new Int16Array(N);
  const nextR = new Int16Array(N);
  for (let i = 0; i < N; i++) {
    nextL[i] = nearestIdx(xs, clampNextX(xs[i], -1, maxX));
    nextS[i] = i;
    nextR[i] = nearestIdx(xs, clampNextX(xs[i], 1, maxX));
  }

  // safe[k][i] = can survive from step k (collision check k) through H
  const safe = new Array(H + 2);
  safe[H + 1] = new Uint8Array(N);
  safe[H + 1].fill(1);

  for (let k = H; k >= 2; k--) {
    const row = new Uint8Array(N);
    const prev = safe[k + 1];
    const intervals = danger[k];
    for (let i = 0; i < N; i++) {
      if (isDangerous(xs[i], intervals)) continue;
      if (prev[nextL[i]] || prev[nextS[i]] || prev[nextR[i]]) {
        row[i] = 1;
      }
    }
    safe[k] = row;
  }

  // Also compute continuous safe-width margin at step k=2 for tie-breaking
  const safeAt2 = safe[2];
  const results = [];
  for (const dir of [-1, 0, 1]) {
    const nx = clampNextX(curX, dir, maxX);
    const idx = nearestIdx(xs, nx);
    // Check collision at k=2 (since tick t action moves player after tick t's check,
    // so nx is tested on tick t+1's bullet positions — which is danger[2] if we account
    // for tick t's movement occurring AFTER tick t's bullet check).
    // Note: danger[1] is checked against curX (unchanged by action_t), and danger[2]
    // is checked against nx!
    const ok = !isDangerous(nx, danger[2]) && safeAt2[idx] === 1;
    // Count how many adjacent safe cells exist around idx at step 2
    let margin = 0;
    if (safeAt2[idx]) {
      let l = idx;
      while (l > 0 && safeAt2[l - 1]) l--;
      let r = idx;
      while (r < N - 1 && safeAt2[r + 1]) r++;
      margin = Math.min(idx - l, r - idx);
    }
    // Also check if immediate nx avoids danger[2] even if full horizon is tight
    const okShort = !isDangerous(nx, danger[2]) && !isDangerous(nx, danger[3] || []);
    // Earliest hit tick if forced to move here
    let firstHit = H + 1;
    for (let k = 2; k <= H; k++) {
      if (isDangerous(nx, danger[k])) {
        firstHit = k;
        break;
      }
    }
    results.push({ dir, nx, idx, ok, okShort, margin, firstHit });
  }
  return results;
}

/**
 * Predict an invader's center X at tick delta `dt` assuming simple reflection bounce.
 */
function predictInvaderX(inv, dt, width) {
  let x = inv.x + inv.vx * dt;
  const maxIx = width - inv.w;
  if (x < 0) x = -x;
  if (x > maxIx) x = maxIx - (x - maxIx);
  if (x < 0) x = 0;
  if (x > maxIx) x = maxIx;
  return x + inv.w / 2;
}

/**
 * Check if an existing player bullet is already traveling straight into `inv`.
 */
function isInvaderAlreadyTargeted(inv, projectiles, playerY, width) {
  const invCenterNow = inv.x + inv.w / 2;
  for (let i = 0; i < projectiles.length; i++) {
    const p = projectiles[i];
    if (p.y < inv.y) continue;
    const dy = p.y - (inv.y + inv.h);
    const dt = dy > 0 ? dy / PLAYER_BULLET_SPEED : 0;
    const predCenter = predictInvaderX(inv, dt, width);
    const hitHalfW = inv.w / 2 + PLAYER_BULLET_RADIUS - 1;
    if (Math.abs(p.x - predCenter) <= hitHalfW) {
      return true;
    }
    // Check current overlap as well for close shots
    if (dy <= 20 && Math.abs(p.x - invCenterNow) <= hitHalfW) {
      return true;
    }
  }
  return false;
}

function chooseTargetX(state) {
  const { player, invaders, projectiles, powerUps, width, shieldActive, nextLevelPending } = state;
  const pxCenter = player.x + player.w / 2;

  // 1. High-priority safe power-up grab (shield is huge for 0-death; points is 2x score)
  if (powerUps.length > 0) {
    let bestPu = null;
    let bestPuScore = -Infinity;
    for (let i = 0; i < powerUps.length; i++) {
      const pu = powerUps[i];
      if (pu.y > player.y + player.h) continue;
      const distY = Math.max(0, player.y - (pu.y + pu.h));
      const tArrive = distY / (pu.vy || 2);
      const puCenter = pu.x + pu.w / 2;
      const distX = Math.abs(puCenter - pxCenter);
      const tReach = distX / PLAYER_SPEED;
      if (tReach <= tArrive + 2) {
        const val = (pu.type === 'shield' ? (shieldActive ? 600 : 1200) : 700) - distX * 0.8 - tArrive * 2;
        if (val > bestPuScore) {
          bestPuScore = val;
          bestPu = puCenter;
        }
      }
    }
    if (bestPu !== null) return bestPu;
  }

  // 2. If waiting for nextLevel timer (no invaders), drift back toward center
  if (invaders.length === 0 || nextLevelPending) {
    return width / 2;
  }

  // 3. Optimal column-volley targeting:
  //    Group/score untargeted invaders, prioritizing lowest Y (closest threat),
  //    and closest horizontal travel from player so shots fire immediately on cooldown.
  let bestTargetX = null;
  let bestScore = -Infinity;

  // Compute remaining count per column bucket (30px) to favor fast column/grid clear
  const colCounts = new Map();
  for (let i = 0; i < invaders.length; i++) {
    const inv = invaders[i];
    const colKey = Math.round(inv.x / 30);
    colCounts.set(colKey, (colCounts.get(colKey) || 0) + 1);
  }

  for (let pass = 0; pass < 2; pass++) {
    const allowTargeted = pass === 1;
    for (let i = 0; i < invaders.length; i++) {
      const inv = invaders[i];
      if (!allowTargeted && isInvaderAlreadyTargeted(inv, projectiles, player.y, width)) {
        continue;
      }
      const dy = Math.max(0, player.y - (inv.y + inv.h));
      const tFlight = dy / PLAYER_BULLET_SPEED;
      const predX = predictInvaderX(inv, tFlight, width);
      const distX = Math.abs(predX - pxCenter);

      // Priority:
      // - Minimize horizontal travel distance (high hit rate per 5-tick volley)
      // - Prioritize lowest invaders (closest to player)
      // - Slight preference for clearing smaller/edge columns and avoiding far corners
      const colKey = Math.round(inv.x / 30);
      const colCount = colCounts.get(colKey) || 1;
      const edgePenalty = predX < 60 || predX > width - 60 ? 35 : 0;
      const score =
        inv.y * 1.4 -
        distX * 0.9 -
        (colCount <= 2 ? -25 : 0) -
        edgePenalty;

      if (score > bestScore) {
        bestScore = score;
        bestTargetX = predX;
      }
    }
    if (bestTargetX !== null) break;
  }

  return bestTargetX !== null ? bestTargetX : width / 2;
}

function makeTasPolicy() {
  return function tasPolicy(state) {
    const { player, width, invaders, canShoot, projectiles } = state;
    const maxX = Math.max(0, width - player.w) || MAX_X_FALLBACK;

    // 1. Compute safe moves with comfortable padding first, then relax if tight
    let moves = computeSafeMoves(state, 2.0);
    let safeMoves = moves.filter((m) => m.ok);
    if (safeMoves.length === 0) {
      moves = computeSafeMoves(state, 0.5);
      safeMoves = moves.filter((m) => m.ok);
    }
    if (safeMoves.length === 0) {
      moves = computeSafeMoves(state, -0.5);
      safeMoves = moves.filter((m) => m.ok);
    }
    if (safeMoves.length === 0) {
      // Emergency: pick move that maximizes firstHit tick, then margin
      moves.sort((a, b) => b.firstHit - a.firstHit || b.margin - a.margin);
      safeMoves = [moves[0]];
    }

    // 2. Among safe moves, optimize alignment with optimal column-volley target
    const targetX = chooseTargetX(state);
    let bestMove = safeMoves[0];
    let bestMoveScore = -Infinity;

    for (let i = 0; i < safeMoves.length; i++) {
      const m = safeMoves[i];
      const nextCenter = m.nx + player.w / 2;
      const distToTarget = Math.abs(nextCenter - targetX);
      const centerBias = -Math.abs(nextCenter - width / 2) * 0.03;
      const edgePenalty = m.nx < 35 || m.nx > maxX - 35 ? 20 : 0;
      // Reward high safety margin so newly fired bullets are easier to dodge
      const marginBonus = Math.min(m.margin, 16) * 1.8;
      const moveScore = -distToTarget * 1.0 + marginBonus + centerBias - edgePenalty;
      if (moveScore > bestMoveScore) {
        bestMoveScore = moveScore;
        bestMove = m;
      }
    }

    const moveLeft = bestMove.dir === -1 ? 1 : 0;
    const moveRight = bestMove.dir === 1 ? 1 : 0;

    // 3. Fire whenever an invader exists and shot is ready (unlimited ammo, 5t cooldown)
    const shouldFire = invaders.length > 0 && canShoot ? 1 : 0;

    return [moveLeft, moveRight, shouldFire];
  };
}

function runEpisode(seed, policyFn, maxTicks = adapter.MAX_TICKS) {
  const t0 = Date.now();
  const env = adapter.createEnv(seed);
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
  const endReason = s.won ? 'win' : s.dead ? 'death' : 'tick_budget_exceeded';
  return {
    schema_version: '1.0',
    game_id: TAS_GAME_ID,
    commit_sha: adapter.COMMIT_SHA,
    level_id: adapter.LEVEL_ID,
    rng_seed: seed,
    tick_rate_hz: adapter.TICK_RATE_HZ,
    actions: run.actions,
    final_score: s.score,
    frames_or_moves: s.tick,
    metric_label: 'score (higher_is_better; clear target level>=6 & score>=15000 & 0 deaths)',
    higher_is_better: true,
    determinism_hash: run.determinismHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: verifiedDoubleRun,
    notes,
    extra: {
      agent_tier: 'tas_solver',
      upstream_game_id: adapter.GAME_ID,
      upstream_repo: adapter.UPSTREAM_REPO,
      upstream_license: adapter.UPSTREAM_LICENSE,
      solved: s.won,
      end_reason: endReason,
      dead: s.dead,
      won: s.won,
      death_tick: s.deathTick,
      level_reached: s.maxLevel,
      levels_cleared: s.levelsCleared,
      kills_est: s.killsEst,
      shots_fired: s.shotsFired,
      power_ups_collected: s.powerUpsCollected,
      max_ticks_budget: adapter.MAX_TICKS,
      target_level: adapter.TARGET_LEVEL,
      target_score: adapter.TARGET_SCORE,
      actions_sha256: run.actionsSha256,
      elapsed_sec: run.elapsedSec,
    },
  };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  const specs = [
    {
      name: 'tas_dp_dodge_volley_seed42',
      agentId: 'tas_dp_dodge_volley',
      seed: 42,
      fileName: 'ext_js_space_invaders_tas_dp_dodge_volley_seed42.json',
      notes: 'Exact horizon-DP projectile-prediction dodge + optimal column-volley TAS solver on canonical seed=42.',
    },
    {
      name: 'tas_dp_dodge_volley_seed99',
      agentId: 'tas_dp_dodge_volley',
      seed: 99,
      fileName: 'ext_js_space_invaders_tas_dp_dodge_volley_seed99.json',
      notes: 'Exact horizon-DP projectile-prediction dodge + optimal column-volley TAS solver on seed=99.',
    },
  ];

  const summaryRuns = [];
  for (const spec of specs) {
    const run = runEpisode(spec.seed, makeTasPolicy());
    const replay = replayActions(spec.seed, run.actions);
    const verified = replay.determinismHash === run.determinismHash;
    if (!verified) {
      throw new Error(
        `Double-run SHA-256 mismatch for ${spec.name}: ${run.determinismHash} !== ${replay.determinismHash}`
      );
    }

    const doc = buildReplayDoc({
      agentId: spec.agentId,
      seed: spec.seed,
      run,
      verifiedDoubleRun: verified,
      notes: spec.notes,
    });

    const relPath = `submissions/runs/${spec.fileName}`;
    fs.writeFileSync(path.join(ROOT, relPath), JSON.stringify(doc) + '\n', 'utf8');

    const s = run.state;
    const endReason = s.won ? 'win' : s.dead ? 'death' : 'tick_budget_exceeded';
    summaryRuns.push({
      name: spec.name,
      agent_id: spec.agentId,
      agent_tier: 'tas_solver',
      rng_seed: spec.seed,
      replay_file: relPath,
      solved: s.won,
      end_reason: endReason,
      death_tick: s.deathTick,
      frames_or_moves: s.tick,
      final_score: s.score,
      dead: s.dead,
      won: s.won,
      level_reached: s.maxLevel,
      levels_cleared: s.levelsCleared,
      kills_est: s.killsEst,
      shots_fired: s.shotsFired,
      power_ups_collected: s.powerUpsCollected,
      invaders_remaining_at_end: s.invaders.length,
      grids_at_end: s.gridsCount,
      actions_sha256: run.actionsSha256,
      determinism_hash: run.determinismHash,
      verified_double_run: verified,
      elapsed_sec: run.elapsedSec,
    });
  }

  const s42 = summaryRuns[0];
  const s99 = summaryRuns[1];
  const seedDivergenceVerified =
    s42.determinism_hash !== s99.determinism_hash || s42.actions_sha256 !== s99.actions_sha256;

  const summary = {
    game_id: TAS_GAME_ID,
    upstream_game_id: adapter.GAME_ID,
    upstream_repo: adapter.UPSTREAM_REPO,
    commit_sha: adapter.COMMIT_SHA,
    upstream_license: adapter.UPSTREAM_LICENSE,
    local_checkout: adapter.LOCAL_CHECKOUT,
    level_id: adapter.LEVEL_ID,
    win_condition: {
      description:
        'Strict hard arcade clear: complete Levels 1-5 (level >= 6) AND reach score >= 15000 with 0 deaths within 3000 ticks (60.0s @ 50 Hz).',
      target_level: adapter.TARGET_LEVEL,
      target_score: adapter.TARGET_SCORE,
      max_ticks_budget: adapter.MAX_TICKS,
    },
    tick_rate_hz: adapter.TICK_RATE_HZ,
    step_ms: adapter.STEP_MS,
    seed_divergence_verified: seedDivergenceVerified,
    generated_at: new Date().toISOString(),
    runs: summaryRuns,
  };

  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(summary, null, 2));
}

main();
