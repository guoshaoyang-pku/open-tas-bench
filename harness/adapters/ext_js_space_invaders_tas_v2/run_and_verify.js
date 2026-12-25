'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const adapter = require('../ext_js_space_invaders/adapter');

const ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(ROOT, 'submissions/runs');
const SUMMARY_PATH = path.join(__dirname, 'summary.json');
const TAS_GAME_ID = 'ext_js_space_invaders_tas_v2';

const GAME_W = adapter.GAME_WIDTH;
const GAME_H = adapter.GAME_HEIGHT;
const PLAYER_SPEED = 5;
const PLAYER_BULLET_SPEED = 10;
const PLAYER_BULLET_R = 4;
const FIRE_COOLDOWN = 6;
const HORIZON = 120;
const X_STEP = 5;
const MAX_X_FALLBACK = 956.5;

function sha256Json(obj) {
  return 'sha256:' + crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex');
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

function buildXGrid(currentX, maxX) {
  const xs = [];
  const mod = ((currentX % X_STEP) + X_STEP) % X_STEP;
  for (let x = mod; x <= maxX + 1e-6; x += X_STEP) {
    xs.push(x);
  }
  if (xs.length === 0 || xs[0] > 0.01) xs.unshift(0);
  if (xs[xs.length - 1] < maxX - 0.01) xs.push(maxX);
  return xs;
}

function isDangerous(x, intervals) {
  for (let i = 0; i < intervals.length; i++) {
    if (x >= intervals[i][0] && x <= intervals[i][1]) return true;
  }
  return false;
}

/**
 * Exact danger intervals for future collision checks k = 1..horizon,
 * including the cull-frame collision fix: when b.y + b.h >= GAME_H,
 * upstream does NOT move the bullet on that tick, STILL checks collision
 * against player.x/y, and splices the bullet via setTimeout(..., 0) afterward.
 */
function buildDangerIntervals(state, horizon, pad = 0.25) {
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
      if (by + b.h >= height) {
        // Cull-frame: stays put this tick, still lethal, removed after check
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
 * Reconstruct exact grids (position.x, width, vx, vy, invaders) from flat state.invaders.
 */
function splitInvadersIntoGrids(state, tracker) {
  const invs = state.invaders;
  const gCount = state.gridsCount;
  if (invs.length === 0 || gCount === 0) return [];

  const groups = [];
  let cur = [invs[0]];
  for (let i = 1; i < invs.length; i++) {
    const prev = invs[i - 1];
    const it = invs[i];
    if (Math.abs(it.vx - prev.vx) > 1e-6 || it.x < prev.x - 1e-6) {
      groups.push(cur);
      cur = [it];
    } else {
      cur.push(it);
    }
  }
  groups.push(cur);

  const grids = [];
  for (let gi = 0; gi < groups.length; gi++) {
    const arr = groups[gi];
    const first = arr[0];
    const last = arr[arr.length - 1];
    const colsSet = new Set();
    const rowsSet = new Set();
    for (let i = 0; i < arr.length; i++) {
      colsSet.add(Math.round(arr[i].x));
      rowsSet.add(Math.round(arr[i].y));
    }
    const isFreshRect = arr.length === colsSet.size * rowsSet.size;
    let posX = first.x;
    let width = isFreshRect ? (last.x - first.x + 30) : (last.x - first.x + last.w);
    let vy = 0;
    let vx = first.vx;

    if (tracker && tracker.prevGrids && tracker.prevGrids[gi]) {
      const pg = tracker.prevGrids[gi];
      if (
        Math.abs(pg.firstX - first.x) < 1e-4 &&
        Math.abs(pg.firstY - first.y) < 1e-4 &&
        Math.abs(pg.vx - vx) < 1e-4
      ) {
        posX = pg.posX;
        width = pg.width;
        vy = pg.vy;
      }
    }

    grids.push({
      posX,
      width,
      vx,
      vy,
      invaders: arr.map((inv, idx) => ({
        x: inv.x,
        y: inv.y,
        w: inv.w,
        h: inv.h,
        uid: gi * 10000 + idx,
      })),
    });
  }
  return grids;
}

function cloneGrids(grids) {
  return grids.map((g) => ({
    posX: g.posX,
    width: g.width,
    vx: g.vx,
    vy: g.vy,
    invaders: g.invaders.map((inv) => ({ x: inv.x, y: inv.y, w: inv.w, h: inv.h, uid: inv.uid })),
  }));
}

function stepGridsAndProjectiles(grids, projs, doomedMap, tickIdx, recordFrames) {
  const cullProj = new Set();
  for (let j = 0; j < projs.length; j++) {
    const p = projs[j];
    if (p.y + p.r <= 0) {
      cullProj.add(p);
    } else {
      p.y += p.vy;
    }
  }

  const pendingHits = [];
  for (let gi = 0; gi < grids.length; gi++) {
    const g = grids[gi];
    g.posX += g.vx;
    g.vy = 0;
    if (g.posX + g.width >= GAME_W || g.posX <= 0) {
      g.vx = -g.vx;
      g.vy = 30;
    }
    for (let i = 0; i < g.invaders.length; i++) {
      const inv = g.invaders[i];
      inv.x += g.vx;
      inv.y += g.vy;
      if (recordFrames) {
        let arr = recordFrames.get(inv.uid);
        if (!arr) {
          arr = [];
          recordFrames.set(inv.uid, arr);
        }
        arr[tickIdx] = [inv.x, inv.y];
      }
      for (let j = 0; j < projs.length; j++) {
        const p = projs[j];
        if (
          p.y - p.r <= inv.y + inv.h &&
          p.x + p.r >= inv.x &&
          p.x - p.r <= inv.x + inv.w &&
          p.y + p.r >= inv.y
        ) {
          pendingHits.push({ g, inv, p });
        }
      }
    }
  }

  for (const p of cullProj) {
    const idx = projs.indexOf(p);
    if (idx >= 0) projs.splice(idx, 1);
  }
  for (let h = 0; h < pendingHits.length; h++) {
    const { g, inv, p } = pendingHits[h];
    const iIdx = g.invaders.indexOf(inv);
    const pIdx = projs.indexOf(p);
    if (iIdx >= 0 && pIdx >= 0) {
      if (doomedMap && !doomedMap.has(inv.uid)) doomedMap.set(inv.uid, tickIdx);
      g.invaders.splice(iIdx, 1);
      projs.splice(pIdx, 1);
      if (g.invaders.length > 0) {
        const first = g.invaders[0];
        const last = g.invaders[g.invaders.length - 1];
        g.width = last.x - first.x + last.w;
        g.posX = first.x;
      } else {
        const gIdx = grids.indexOf(g);
        if (gIdx >= 0) grids.splice(gIdx, 1);
      }
    }
  }
}

function simulateWorld(grids, state, simHorizon) {
  const gClone = cloneGrids(grids);
  const pClone = state.projectiles.map((p) => ({ x: p.x, y: p.y, r: p.r, vy: p.vy }));
  const doomedMap = new Map();
  const frames = new Map();
  for (let k = 1; k <= simHorizon; k++) {
    if (gClone.length === 0) break;
    stepGridsAndProjectiles(gClone, pClone, doomedMap, k, frames);
  }
  const g1 = cloneGrids(grids);
  const p1 = state.projectiles.map((p) => ({ x: p.x, y: p.y, r: p.r, vy: p.vy }));
  stepGridsAndProjectiles(g1, p1, null, 1, null);
  return { doomedMap, frames, postTick1Grids: g1 };
}

function evalShot(spawnX, s, playerY, undoomedMeta, frames, simHorizon) {
  let bestHit = null;
  let bestD = Infinity;

  for (let i = 0; i < undoomedMeta.length; i++) {
    const meta = undoomedMeta[i];
    const posArr = frames.get(meta.uid);
    if (!posArr) continue;

    const minD = Math.max(1, Math.floor((playerY - (meta.y + meta.h + 4 + 90)) / PLAYER_BULLET_SPEED));
    const maxD = Math.min(simHorizon - s, Math.ceil((playerY - (meta.y - 4 - 180)) / PLAYER_BULLET_SPEED));

    for (let d = minD; d <= maxD; d++) {
      if (d > bestD) break;
      const k = s + d;
      if (k < 1 || k > simHorizon) continue;
      const pos = posArr[k];
      if (!pos) break;
      const py = playerY - PLAYER_BULLET_SPEED * d;
      if (py + PLAYER_BULLET_R < pos[1]) break;
      if (
        py - PLAYER_BULLET_R <= pos[1] + meta.h &&
        py + PLAYER_BULLET_R >= pos[1] &&
        spawnX + PLAYER_BULLET_R >= pos[0] &&
        spawnX - PLAYER_BULLET_R <= pos[0] + meta.w
      ) {
        if (d < bestD) {
          bestD = d;
          bestHit = { uid: meta.uid, hitTick: k, d, x: pos[0], y: pos[1], isEdge: meta.isEdge, colCount: meta.colCount };
        }
        break;
      }
    }
  }
  return bestHit;
}

function computeSafeDP(state, pad) {
  const { player, width } = state;
  const maxX = Math.max(0, width - player.w) || MAX_X_FALLBACK;
  const curX = player.x;
  const xs = buildXGrid(curX, maxX);
  const N = xs.length;
  const danger = buildDangerIntervals(state, HORIZON, pad);

  const nextL = new Int16Array(N);
  const nextS = new Int16Array(N);
  const nextR = new Int16Array(N);
  for (let i = 0; i < N; i++) {
    nextL[i] = nearestIdx(xs, clampNextX(xs[i], -1, maxX));
    nextS[i] = i;
    nextR[i] = nearestIdx(xs, clampNextX(xs[i], 1, maxX));
  }

  const safe = new Array(HORIZON + 2);
  safe[HORIZON + 1] = new Uint8Array(N);
  safe[HORIZON + 1].fill(1);
  for (let k = HORIZON; k >= 2; k--) {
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

  const curIdx = nearestIdx(xs, curX);
  const moves = [];
  for (const dir of [-1, 0, 1]) {
    const nx = clampNextX(curX, dir, maxX);
    const idx = nearestIdx(xs, nx);
    const ok = !isDangerous(nx, danger[2]) && safe[2][idx] === 1;
    let margin = 0;
    if (safe[2][idx]) {
      let l = idx;
      while (l > 0 && safe[2][l - 1]) l--;
      let r = idx;
      while (r < N - 1 && safe[2][r + 1]) r++;
      margin = Math.min(idx - l, r - idx);
    }
    let firstHit = HORIZON + 1;
    for (let k = 2; k <= HORIZON; k++) {
      if (isDangerous(nx, danger[k])) {
        firstHit = k;
        break;
      }
    }
    moves.push({ dir, nx, idx, ok, margin, firstHit });
  }
  return { xs, N, nextL, nextS, nextR, safe, danger, curIdx, maxX, moves };
}

function makeTasV2Policy() {
  const tracker = {
    prevGrids: null,
    lastShotTick: -100,
    prevShield: false,
    shieldExpiryTick: -1,
  };

  return function policy(state) {
    const { player, width, canShoot, shieldActive, powerUps, nextLevelPending } = state;
    const t = state.tick;

    if (shieldActive && !tracker.prevShield) {
      tracker.shieldExpiryTick = t + 250;
    } else if (!shieldActive) {
      tracker.shieldExpiryTick = -1;
    }
    tracker.prevShield = shieldActive;
    const shieldTicksLeft = shieldActive ? Math.max(0, tracker.shieldExpiryTick - t) : 0;

    const grids = splitInvadersIntoGrids(state, tracker);
    const SIM_H = 84;
    const { doomedMap, frames, postTick1Grids } = simulateWorld(grids, state, SIM_H);

    tracker.prevGrids = postTick1Grids.map((g) => ({
      posX: g.posX,
      width: g.width,
      vx: g.vx,
      vy: g.vy,
      firstX: g.invaders[0]?.x ?? -999,
      firstY: g.invaders[0]?.y ?? -999,
    }));

    const colCounts = new Map();
    const undoomedMeta = [];
    for (let gi = 0; gi < grids.length; gi++) {
      const g = grids[gi];
      if (g.invaders.length === 0) continue;
      const minX = g.invaders[0].x;
      const maxInvX = g.invaders[g.invaders.length - 1].x;
      for (let i = 0; i < g.invaders.length; i++) {
        const inv = g.invaders[i];
        if (doomedMap.has(inv.uid)) continue;
        const colKey = Math.round(inv.x / 30);
        colCounts.set(colKey, (colCounts.get(colKey) || 0) + 1);
        undoomedMeta.push({
          uid: inv.uid,
          x: inv.x,
          y: inv.y,
          w: inv.w,
          h: inv.h,
          isEdge: Math.abs(inv.x - minX) < 1 || Math.abs(inv.x - maxInvX) < 1,
          colKey,
        });
      }
    }
    for (let i = 0; i < undoomedMeta.length; i++) {
      undoomedMeta[i].colCount = colCounts.get(undoomedMeta[i].colKey) || 1;
    }

    let dp;
    let safeMoves = [];
    const pads = shieldTicksLeft > 25 ? [-100] : [1.0, 0.2, 0.0, -0.25];
    for (const pad of pads) {
      dp = computeSafeDP(state, pad);
      safeMoves = dp.moves.filter((m) => m.ok);
      if (safeMoves.length > 0) break;
    }
    if (safeMoves.length === 0) {
      dp.moves.sort((a, b) => b.firstHit - a.firstHit || b.margin - a.margin);
      safeMoves = [dp.moves[0]];
    }

    let shouldFire = 0;
    if (canShoot && undoomedMeta.length > 0) {
      const spawnX = player.x + player.w / 2;
      const hitNow = evalShot(spawnX, 0, player.y, undoomedMeta, frames, SIM_H);
      if (hitNow !== null) {
        shouldFire = 1;
        tracker.lastShotTick = t;
      }
    }

    let nextFireIn = 0;
    if (shouldFire) {
      nextFireIn = FIRE_COOLDOWN;
    } else if (canShoot) {
      nextFireIn = 1;
    } else {
      nextFireIn = Math.max(1, FIRE_COOLDOWN - (t - tracker.lastShotTick));
    }

    const { xs, N, nextL, nextS, nextR, safe } = dp;
    const DP_T = Math.min(24, HORIZON - 2);
    const val = new Array(DP_T + 2);
    for (let s = 0; s <= DP_T + 1; s++) val[s] = new Float64Array(N);

    const terminalMode = undoomedMeta.length > 0 && undoomedMeta.length <= 10;
    let bestInterceptX = null;
    if (undoomedMeta.length > 0) {
      let bestScore = -Infinity;
      const pxCenter = player.x + player.w / 2;
      for (let i = 0; i < undoomedMeta.length; i++) {
        const meta = undoomedMeta[i];
        const posArr = frames.get(meta.uid);
        if (!posArr) continue;
        const dEst = Math.max(1, Math.min(SIM_H - nextFireIn, Math.round((player.y - (meta.y + meta.h)) / PLAYER_BULLET_SPEED)));
        const k = Math.min(SIM_H, nextFireIn + dEst);
        const pos = posArr[k] || [meta.x, meta.y];
        const targetCx = pos[0] + meta.w / 2;
        const dx = Math.abs(targetCx - pxCenter);
        const edgeBonus = meta.isEdge ? 25 : 0;
        const termBonus = terminalMode ? -dEst * 2.5 : 0;
        const sc = meta.y * 1.15 - dx * 1.0 + edgeBonus + termBonus;
        if (sc > bestScore) {
          bestScore = sc;
          bestInterceptX = targetCx;
        }
      }
    }

    let puTargetX = null;
    if (powerUps.length > 0 && !shieldActive) {
      const pxCenter = player.x + player.w / 2;
      for (let i = 0; i < powerUps.length; i++) {
        const pu = powerUps[i];
        if (pu.type !== 'shield') continue;
        const distY = Math.max(0, player.y - (pu.y + pu.h));
        const tArr = distY / (pu.vy || 2);
        const cx = pu.x + pu.w / 2;
        if (Math.abs(cx - pxCenter) / PLAYER_SPEED <= tArr - 1 && tArr < 100) {
          puTargetX = cx;
          break;
        }
      }
    }

    if (undoomedMeta.length === 0 || nextLevelPending) {
      const goalX = puTargetX !== null ? puTargetX : width / 2;
      let bestMove = safeMoves[0];
      let bestS = -Infinity;
      for (const m of safeMoves) {
        const sc = -Math.abs(m.nx + player.w / 2 - goalX) + Math.min(m.margin, 10) * 0.5;
        if (sc > bestS) {
          bestS = sc;
          bestMove = m;
        }
      }
      return [bestMove.dir === -1 ? 1 : 0, bestMove.dir === 1 ? 1 : 0, shouldFire];
    }

    const shotSteps = new Set();
    for (let s = nextFireIn; s <= DP_T; s += FIRE_COOLDOWN) shotSteps.add(s);

    const gamma = 0.88;
    const attractX = puTargetX !== null ? puTargetX : (bestInterceptX !== null ? bestInterceptX : width / 2);
    for (let i = 0; i < N; i++) {
      const cx = xs[i] + player.w / 2;
      val[DP_T + 1][i] = -Math.abs(cx - attractX) * 1.5;
    }

    for (let s = DP_T; s >= 1; s--) {
      const safeRow = safe[s + 1];
      const isShotStep = shotSteps.has(s);
      for (let i = 0; i < N; i++) {
        if (safeRow && !safeRow[i]) {
          val[s][i] = -1e9;
          continue;
        }
        const bestNext = Math.max(val[s + 1][nextL[i]], val[s + 1][nextS[i]], val[s + 1][nextR[i]]);
        let reward = 0;
        if (isShotStep) {
          const hit = evalShot(xs[i] + player.w / 2, s, player.y, undoomedMeta, frames, SIM_H);
          if (hit !== null) {
            reward = 300 + (hit.isEdge ? 30 : 0) + hit.y * 0.35 - hit.d * 0.8;
          }
        }
        const cx = xs[i] + player.w / 2;
        const pull = -Math.abs(cx - attractX) * 0.25;
        val[s][i] = reward + pull + gamma * bestNext;
      }
    }

    let bestMove = safeMoves[0];
    let bestScore = -Infinity;
    for (let i = 0; i < safeMoves.length; i++) {
      const m = safeMoves[i];
      const sc = val[1][m.idx] + Math.min(m.margin, 12) * 0.35;
      if (sc > bestScore) {
        bestScore = sc;
        bestMove = m;
      }
    }

    return [bestMove.dir === -1 ? 1 : 0, bestMove.dir === 1 ? 1 : 0, shouldFire];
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
  const hitEff = s.shotsFired > 0 ? Math.round((s.killsEst / s.shotsFired) * 1000) / 10 : 0;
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
      hit_efficiency_pct: hitEff,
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
      name: 'tas_v2_exact_dp_seed42',
      agentId: 'tas_v2_exact_dp',
      seed: 42,
      fileName: 'ext_js_space_invaders_tas_v2_exact_dp_seed42.json',
      notes: 'Exact-physics forward simulation + doomed-target skipping + cull-frame collision fix + value-DP volley scheduling with chase-intercept terminal attraction on seed=42.',
    },
    {
      name: 'tas_v2_exact_dp_seed99',
      agentId: 'tas_v2_exact_dp',
      seed: 99,
      fileName: 'ext_js_space_invaders_tas_v2_exact_dp_seed99.json',
      notes: 'Exact-physics forward simulation + doomed-target skipping + cull-frame collision fix + value-DP volley scheduling with chase-intercept terminal attraction on seed=99.',
    },
  ];

  const summaryRuns = [];
  for (const spec of specs) {
    const run = runEpisode(spec.seed, makeTasV2Policy());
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
    const hitEff = s.shotsFired > 0 ? Math.round((s.killsEst / s.shotsFired) * 1000) / 10 : 0;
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
      hit_efficiency_pct: hitEff,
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
