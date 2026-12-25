// Baseline and TAS-optimized lookahead/beam solvers for okamyuji/space-invaders
// Runs dual-seed (seed42, seed99) experiments + double-run SHA-256 verification.

import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  UPSTREAM_REPO,
  COMMIT_SHA,
  TICK_RATE_HZ,
  TARGET_WAVES,
  MAX_TICKS,
  PLAYER_SPEED,
  DT,
  advance,
  createSim,
  stepSim,
  replayActions,
  summarizeSim,
} from "./adapter.mjs";

const RUNS_DIR = process.env.RUNS_DIR || "/tmp/open-tas-bench/submissions/runs";

// Policy 1: noop baseline
function policyNoop() {
  return "N";
}

// Policy 2: classic sweep baseline (no dodge, no aim)
function makePolicySweep() {
  let dir = 1;
  return (sim) => {
    const p = sim.world.player;
    if (p.x <= p.field.left + 2) dir = 1;
    else if (p.x + p.width >= p.field.right - 2) dir = -1;
    const fire = p.fireCooldown <= 0;
    if (dir < 0) return fire ? "LF" : "L";
    return fire ? "RF" : "R";
  };
}

// Exact collision constants matching upstream loop.ts / bullet.ts
const BULLET_W = 2;
const BULLET_H = 6;
const PLAYER_H = 8;
const PLAYER_BULLET_SPEED = 360;
const SWARM_TICK_BASE = 0.6;
const FIELD_TOP = 0;

// Check if a player bullet spawned at (originX, originY) on the next tick hits
// an alive invader without hitting an intact bunker cell first.
function simulateShotOutcome(world, originX, originY, maxTicks = 60) {
  const bx = originX;
  let by = originY;
  const invs = world.swarm.invaders;
  const n = invs.length;
  let alive = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  for (let i = 0; i < n; i++) {
    if (invs[i].alive) {
      alive++;
      if (invs[i].x < minX) minX = invs[i].x;
      if (invs[i].x + invs[i].w > maxX) maxX = invs[i].x + invs[i].w;
    }
  }
  if (alive === 0) {
    return { hitInvader: false, hitBunker: false, ticks: maxTicks, row: -1, col: -1, y: 0 };
  }

  let swarmOffsetX = 0;
  let swarmOffsetY = 0;
  let dir = world.swarm.dir;
  let stepAccum = world.stepAccum;
  const total = n || 1;
  const tickInterval = Math.max(0.05, SWARM_TICK_BASE * (alive / total));
  const fieldLeft = world.swarm.field.left;
  const fieldRight = world.swarm.field.right;
  const bunkers = world.bunkers;

  for (let t = 1; t <= maxTicks; t++) {
    by -= PLAYER_BULLET_SPEED * DT;
    if (by < FIELD_TOP) break;

    stepAccum += DT;
    while (stepAccum >= tickInterval) {
      const dx = dir * 4;
      const curMin = minX + swarmOffsetX;
      const curMax = maxX + swarmOffsetX;
      if ((dir === 1 && curMax + dx > fieldRight) || (dir === -1 && curMin + dx < fieldLeft)) {
        dir = dir === 1 ? -1 : 1;
        swarmOffsetY += 8;
      } else {
        swarmOffsetX += dx;
      }
      stepAccum -= tickInterval;
    }

    const bl = bx - BULLET_W / 2;
    const br = bx + BULLET_W / 2;
    const bt = by;
    const bb = by + BULLET_H;

    // 1) Upstream checks playerBullets vs swarm FIRST
    for (let i = 0; i < n; i++) {
      const inv = invs[i];
      if (!inv.alive) continue;
      const ix = inv.x + swarmOffsetX;
      const iy = inv.y + swarmOffsetY;
      if (bl < ix + inv.w && br > ix && bt < iy + inv.h && bb > iy) {
        return { hitInvader: true, hitBunker: false, ticks: t, row: inv.row, col: inv.col, y: iy, value: inv.value };
      }
    }

    // 2) Upstream checks playerBullets vs bunkers second
    for (let bi = 0; bi < bunkers.length; bi++) {
      const bk = bunkers[bi];
      const bw = bk.cols * bk.cellSize;
      const bh = bk.rows * bk.cellSize;
      if (!(bl < bk.x + bw && br > bk.x && bt < bk.y + bh && bb > bk.y)) continue;
      for (let r = 0; r < bk.rows; r++) {
        const cy = bk.y + r * bk.cellSize;
        if (!(bt < cy + bk.cellSize && bb > cy)) continue;
        for (let c = 0; c < bk.cols; c++) {
          if (!bk.cells[r * bk.cols + c]) continue;
          const cx = bk.x + c * bk.cellSize;
          if (bl < cx + bk.cellSize && br > cx) {
            return { hitInvader: false, hitBunker: true, ticks: t, row: -1, col: -1, y: cy };
          }
        }
      }
    }
  }
  return { hitInvader: false, hitBunker: false, ticks: maxTicks, row: -1, col: -1, y: 0 };
}

// Predict whether staying at playerX will be hit by an active invader bullet.
function isBulletThreatAt(world, playerX, horizonTicks = 45, margin = 3.5) {
  const bullets = world.invaderBullets;
  if (bullets.length === 0) return { danger: 0, minTti: Infinity };
  const py = world.player.y;
  const pw = world.player.width;
  const pLeft = playerX - margin;
  const pRight = playerX + pw + margin;
  let danger = 0;
  let minTti = Infinity;

  for (let i = 0; i < bullets.length; i++) {
    const b = bullets[i];
    if (b.vy <= 0) continue;
    const bLeft = b.x - BULLET_W / 2;
    const bRight = b.x + BULLET_W / 2;
    if (!(bLeft < pRight && bRight > pLeft)) continue;

    const tEnter = (py - (b.y + BULLET_H)) / b.vy;
    const tExit = (py + PLAYER_H - b.y) / b.vy;
    if (tExit < 0) continue;
    const ticksEnter = tEnter * TICK_RATE_HZ;
    if (ticksEnter > horizonTicks) continue;

    // Check bunker shielding along bullet path
    let blocked = false;
    const bunkers = world.bunkers;
    for (let bi = 0; bi < bunkers.length && !blocked; bi++) {
      const bk = bunkers[bi];
      const bw = bk.cols * bk.cellSize;
      const bh = bk.rows * bk.cellSize;
      if (bRight <= bk.x || bLeft >= bk.x + bw) continue;
      if (bk.y + bh <= b.y || bk.y >= py) continue;
      const cMin = Math.max(0, Math.floor((bLeft - bk.x) / bk.cellSize));
      const cMax = Math.min(bk.cols - 1, Math.floor((bRight - bk.x) / bk.cellSize));
      for (let r = 0; r < bk.rows && !blocked; r++) {
        const cy = bk.y + r * bk.cellSize;
        if (cy + bk.cellSize <= b.y || cy >= py) continue;
        for (let c = cMin; c <= cMax; c++) {
          if (bk.cells[r * bk.cols + c]) {
            blocked = true;
            break;
          }
        }
      }
    }
    if (blocked) continue;

    const tti = Math.max(0.01, ticksEnter);
    if (tti < minTti) minTti = tti;
    if (ticksEnter <= 22) danger += 1000 / tti;
    else danger += 100 / tti;
  }
  return { danger, minTti };
}

// Exact upstream advance() survival horizon for dodging active bullets
function minSafetyHorizon(world, axis, lookTicks = 28) {
  let w = world;
  const startLives = w.game.lives;
  for (let t = 0; t < lookTicks; t++) {
    w = advance(w, { axis, fire: false }, DT);
    if (w.game.lives < startLives) return t;
    if (w.game.status === "game-over") return t;
  }
  return lookTicks;
}

// Policy 3: TAS lookahead/beam solver
function makePolicyTasBeam() {
  const stepPx = PLAYER_SPEED * DT;

  return (sim) => {
    const world = sim.world;
    const p = world.player;
    const minX = p.field.left;
    const maxX = p.field.right - p.width;
    const cooldownTicks = Math.ceil(p.fireCooldown * TICK_RATE_HZ - 1e-6);

    // 1) Immediate safety evaluation via exact upstream advance() lookahead
    const safety = {};
    let bestSafety = -1;
    for (const axis of [-1, 0, 1]) {
      const w1 = advance(world, { axis, fire: false }, DT);
      if (w1.game.lives < world.game.lives) {
        safety[axis] = -1;
        continue;
      }
      let surv = 0;
      for (const a2 of [axis, 0, -axis]) {
        const s = minSafetyHorizon(w1, a2, 26);
        if (s > surv) surv = s;
      }
      safety[axis] = surv;
      if (surv > bestSafety) bestSafety = surv;
    }

    let safeAxes = [-1, 0, 1].filter((a) => safety[a] === bestSafety);
    if (safeAxes.length === 0) safeAxes = [0];
    const inEmergency = world.invaderBullets.length > 0 && bestSafety < 26;
    const softThreat = (nextX) => isBulletThreatAt(world, nextX, 42, 4.0).danger;

    const aliveInvs = world.swarm.invaders.filter((inv) => inv.alive);
    if (aliveInvs.length === 0) return "N";

    let minInvCol = 999;
    let maxInvCol = -1;
    for (const i of aliveInvs) {
      if (i.col < minInvCol) minInvCol = i.col;
      if (i.col > maxInvCol) maxInvCol = i.col;
    }

    // 2) Off cooldown: fire immediately if any safe axis yields a guaranteed clean hit
    if (p.fireCooldown <= 0 && !inEmergency) {
      let bestFireAction = null;
      let bestFireScore = -Infinity;
      for (const axis of safeAxes) {
        const nx = Math.max(minX, Math.min(maxX, p.x + axis * stepPx));
        const originX = nx + p.width / 2;
        const shot = simulateShotOutcome(world, originX, p.y, 55);
        if (shot.hitInvader) {
          const edgeBonus = (shot.col === minInvCol || shot.col === maxInvCol) ? 18 : 0;
          const speedBonus = (55 - shot.ticks) * 1.2;
          const lowBonus = shot.y * 0.12;
          const threatPenalty = softThreat(nx) * 0.8;
          const score = 1000 + speedBonus + edgeBonus + lowBonus - threatPenalty;
          if (score > bestFireScore) {
            bestFireScore = score;
            bestFireAction = axis < 0 ? "LF" : axis > 0 ? "RF" : "F";
          }
        }
      }
      if (bestFireAction !== null) return bestFireAction;
    }

    // 3) Beam over reachable x positions for next clean shooting lane
    const horizonTicks = Math.max(12, Math.min(55, cooldownTicks + 24));
    const maxReach = horizonTicks * stepPx;
    const scanLeft = Math.max(minX, p.x - maxReach);
    const scanRight = Math.min(maxX, p.x + maxReach);

    const candidates = new Set();
    for (let x = scanLeft; x <= scanRight; x += 6) candidates.add(Math.round(x));
    for (const inv of aliveInvs) {
      const cx = inv.x + inv.w / 2 - p.width / 2;
      if (cx >= minX && cx <= maxX && Math.abs(cx - p.x) <= maxReach + 40) {
        candidates.add(cx);
      }
    }

    let bestTargetX = p.x;
    let bestTargetScore = -Infinity;
    let foundCleanHit = false;

    for (const tx of candidates) {
      const dist = Math.abs(tx - p.x);
      const travelTicks = Math.ceil(dist / stepPx);
      const waitTicks = Math.max(cooldownTicks, travelTicks);
      if (waitTicks > 70) continue;

      const th = isBulletThreatAt(world, tx, waitTicks + 20, 4.0);
      if (th.danger > 250) continue;

      const shot = simulateShotOutcome(world, tx + p.width / 2, p.y, 55);
      if (shot.hitInvader) {
        foundCleanHit = true;
        const edgeBonus = (shot.col === minInvCol || shot.col === maxInvCol) ? 20 : 0;
        const score = 1000 - waitTicks * 6 - shot.ticks * 0.8 + edgeBonus + shot.y * 0.1 - th.danger * 0.5;
        if (score > bestTargetScore) {
          bestTargetScore = score;
          bestTargetX = tx;
        }
      }
    }

    // Fallback when remaining invaders are strictly shielded behind bunkers
    if (!foundCleanHit) {
      let bestInvScore = -Infinity;
      for (const inv of aliveInvs) {
        const cx = Math.max(minX, Math.min(maxX, inv.x + inv.w / 2 - p.width / 2));
        const dist = Math.abs(cx - p.x);
        const edgeBonus = (inv.col === minInvCol || inv.col === maxInvCol) ? 15 : 0;
        const sc = -dist * 0.9 + inv.y * 0.5 + edgeBonus;
        if (sc > bestInvScore) {
          bestInvScore = sc;
          bestTargetX = cx;
        }
      }
      if (p.fireCooldown <= 0 && !inEmergency && Math.abs(bestTargetX - p.x) < 6) {
        const axis = safeAxes.includes(0) ? 0 : safeAxes[0];
        const nx = Math.max(minX, Math.min(maxX, p.x + axis * stepPx));
        const shot = simulateShotOutcome(world, nx + p.width / 2, p.y, 55);
        if (shot.hitBunker) {
          const bx = nx + p.width / 2;
          const aligned = aliveInvs.some((inv) => bx >= inv.x - 4 && bx <= inv.x + inv.w + 4);
          if (aligned) {
            return axis < 0 ? "LF" : axis > 0 ? "RF" : "F";
          }
        }
      }
    }

    // 4) Choose safest axis advancing toward bestTargetX
    let chosenAxis = safeAxes[0];
    let bestAxisScore = -Infinity;
    for (const axis of safeAxes) {
      const nx = Math.max(minX, Math.min(maxX, p.x + axis * stepPx));
      const distAfter = Math.abs(nx - bestTargetX);
      const th = isBulletThreatAt(world, nx, 42, 4.5);
      const sc = -distAfter * 1.2 - th.danger * 2.5 + safety[axis] * 10;
      if (sc > bestAxisScore) {
        bestAxisScore = sc;
        chosenAxis = axis;
      }
    }

    return chosenAxis < 0 ? "L" : chosenAxis > 0 ? "R" : "N";
  };
}

function runAndVerify({ agentId, levelId, seed, makePolicy, notes, outFile }) {
  const sim1 = createSim(seed, TARGET_WAVES);
  const policy1 = makePolicy();
  const actions1 = [];
  while (!sim1.done && sim1.tick < MAX_TICKS) {
    const a = policy1(sim1);
    actions1.push(a);
    stepSim(sim1, a);
  }
  const res1 = summarizeSim(sim1, actions1);

  const sim2 = createSim(seed, TARGET_WAVES);
  const policy2 = makePolicy();
  const actions2 = [];
  while (!sim2.done && sim2.tick < MAX_TICKS) {
    const a = policy2(sim2);
    actions2.push(a);
    stepSim(sim2, a);
  }
  const res2 = summarizeSim(sim2, actions2);

  const replay = replayActions(actions1, seed, TARGET_WAVES);

  const matchDouble =
    res1.determinism_hash === res2.determinism_hash &&
    res1.actions_sha256 === res2.actions_sha256;
  const matchReplay =
    res1.determinism_hash === replay.determinism_hash &&
    res1.actions_sha256 === replay.actions_sha256;

  if (!matchDouble || !matchReplay) {
    throw new Error(
      `Determinism check FAILED for ${agentId} seed=${seed}: ` +
        `matchDouble=${matchDouble}, matchReplay=${matchReplay}`
    );
  }

  const submission = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: actions1,
    final_score: res1.score,
    frames_or_moves: res1.ticks,
    metric_label: "score",
    higher_is_better: true,
    determinism_hash: res1.determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    verified_double_run: true,
    notes,
    extra: {
      solved: res1.won,
      target_waves: TARGET_WAVES,
      waves_cleared: res1.waves_cleared,
      shots_fired: res1.shots_fired,
      kills: res1.kills,
      misses: res1.misses,
      accuracy: res1.accuracy,
      accuracy_pct: res1.accuracy_pct,
      deaths: res1.deaths,
      lives_remaining: res1.lives_remaining,
      first_death_tick: res1.first_death_tick,
      ticks: res1.ticks,
      score: res1.score,
      status: res1.status,
      bunker_cells_remaining: res1.bunker_cells_remaining,
      invader_bullets_spawned: res1.invader_bullets_spawned,
      max_invader_bullets_seen: res1.max_invader_bullets_seen,
      actions_sha256: res1.actions_sha256,
      rng_type: "LCG_1664525_1013904223",
      upstream_repo: UPSTREAM_REPO,
      adapter_path: "harness/adapters/ext_js_okamyuji_invaders/adapter.mjs",
      assets_redistributed: false,
      harness_notes:
        "Upstream src/core/loop.ts implements invaderBullets collision, bunker erosion, and wave increment on clear with no built-in enemy-fire RNG; the headless adapter spawns seeded invader bullets via LCG(1664525, 1013904223) outside advance() and runs 3 consecutive waves without altering any upstream physics.",
    },
  };

  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const outPath = path.join(RUNS_DIR, outFile);
  fs.writeFileSync(outPath, JSON.stringify(submission) + "\n", "utf8");

  return { outFile, ...res1, verified_double_run: true };
}

const JOBS = [
  {
    agentId: "baseline_noop",
    levelId: "campaign_3waves_seeded",
    seed: 42,
    makePolicy: () => policyNoop,
    notes: "No-op baseline (always N) on okamyuji/space-invaders 3-wave campaign (seed=42, 60 Hz).",
    outFile: "ext_js_okamyuji_invaders_baseline_noop_seed42.json",
  },
  {
    agentId: "baseline_sweep",
    levelId: "campaign_3waves_seeded",
    seed: 42,
    makePolicy: makePolicySweep,
    notes: "Classic left-right sweep baseline firing on cooldown without dodging or predictive aim (seed=42, 60 Hz).",
    outFile: "ext_js_okamyuji_invaders_baseline_sweep_seed42.json",
  },
  {
    agentId: "baseline_sweep",
    levelId: "campaign_3waves_seeded",
    seed: 99,
    makePolicy: makePolicySweep,
    notes: "Classic left-right sweep baseline firing on cooldown without dodging or predictive aim (seed=99, 60 Hz).",
    outFile: "ext_js_okamyuji_invaders_baseline_sweep_seed99.json",
  },
  {
    agentId: "tas_lookahead_beam",
    levelId: "campaign_3waves_seeded",
    seed: 42,
    makePolicy: makePolicyTasBeam,
    notes: "TAS lookahead/beam solver using exact forward shot-intercept simulation, bunker-lane clearance, and upstream advance() dodge horizon (seed=42, 60 Hz).",
    outFile: "ext_js_okamyuji_invaders_tas_beam_seed42.json",
  },
  {
    agentId: "tas_lookahead_beam",
    levelId: "campaign_3waves_seeded",
    seed: 99,
    makePolicy: makePolicyTasBeam,
    notes: "TAS lookahead/beam solver using exact forward shot-intercept simulation, bunker-lane clearance, and upstream advance() dodge horizon (seed=99, 60 Hz).",
    outFile: "ext_js_okamyuji_invaders_tas_beam_seed99.json",
  },
];

const results = [];
for (const job of JOBS) {
  const t0 = Date.now();
  const r = runAndVerify(job);
  const ms = Date.now() - t0;
  results.push({ job: job.outFile, agent: job.agentId, seed: job.seed, ms, ...r });
  console.log(
    `[OK ${ms}ms] ${job.outFile} | status=${r.status} waves=${r.waves_cleared}/3 ` +
      `score=${r.score} kills=${r.kills} shots=${r.shots_fired} acc=${r.accuracy_pct}% ` +
      `deaths=${r.deaths} ticks=${r.ticks} hash=${r.determinism_hash.slice(0, 19)}...`
  );
}
fs.writeFileSync(
  "/tmp/open-tas-bench/harness/adapters/ext_js_okamyuji_invaders/summary.json",
  JSON.stringify(results, null, 2) + "\n",
  "utf8"
);
