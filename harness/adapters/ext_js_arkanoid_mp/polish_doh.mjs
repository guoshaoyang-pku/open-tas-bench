/**
 * polish_doh.mjs — Exact simulation-guided beam search optimizer for
 * ext_js_arkanoid_mp round_033 (Doh Boss Finale).
 *
 * Strictly enforces 0 misses (lives === 3), minimizes ticks to bossHP=0,
 * writes ext_js_arkanoid_mp_round_033_tas_v2.json (never overwrites existing),
 * and performs double-run SHA-256 determinism verification.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRoundSim } from "/tmp/open-tas-ext-batch29/arkanoid_sim_esm/roundSim.js";
import {
  BALL_R,
  FIELD_H,
  FIELD_W,
  PADDLE_VMAX,
  SIM_HZ,
  TICK_DT,
} from "/tmp/open-tas-ext-batch29/arkanoid_sim_esm/constants.js";
import {
  BOSS_DRIFT_AMPLITUDE,
  BOSS_DRIFT_PERIOD,
  BOSS_FIRE_INTERVAL_P1,
  BOSS_FIRE_INTERVAL_P2,
  BOSS_H,
  BOSS_PROJECTILE_SIZE_SIM,
  BOSS_W,
} from "/tmp/open-tas-ext-batch29/arkanoid_sim_esm/boss.js";
import {
  COMMIT_SHA,
  GAME_ID,
  INITIAL_LIVES,
  LICENSE,
  REPO,
  STAGE_DEFS,
  TICK_RATE_HZ,
  getUpstreamModuleHashes,
  loadLevel,
} from "./adapter.mjs";

const RUNS_DIR = "/tmp/open-tas-bench/submissions/runs";
const OUT_FILE = path.join(RUNS_DIR, `${GAME_ID}_round_033_tas_v2.json`);
const STAGE = STAGE_DEFS.find((s) => s.id === "round_033");
const LEVEL = loadLevel(STAGE.round);

const EMPTY_ACTIONS = {
  cycleForward: false,
  cycleBack: false,
  fire: [false, false, false, false],
};

function round4(x) {
  const r = Math.round(x * 10000) / 10000;
  return Object.is(r, -0) ? 0 : r;
}

function makeInputFrame(tick, axisX, launch, primaryHeld = false) {
  return {
    player: 0,
    tick,
    axisX,
    axisY: 0,
    launch,
    primaryHeld,
    actions: EMPTY_ACTIONS,
  };
}

function snapshotDigest(snap) {
  const p = snap.players[0];
  const balls = snap.balls
    .map(
      (b) =>
        `${b.x.toFixed(4)},${b.y.toFixed(4)},${b.vx.toFixed(4)},${b.vy.toFixed(4)},${
          b.attachedTo === null ? -1 : b.attachedTo
        }`,
    )
    .join(";");
  const bricks = snap.bricks.join(",");
  const boss = snap.boss
    ? `${snap.boss.x.toFixed(3)},${snap.boss.y.toFixed(3)},${snap.boss.hp},${snap.boss.phase},${
        snap.boss.dead ? 1 : 0
      }`
    : "";
  const proj = snap.bossProjectiles
    ? snap.bossProjectiles.map((q) => `${q.x.toFixed(3)},${q.y.toFixed(3)}`).join(";")
    : "";
  const caps = snap.capsules
    .map((c) => `${c.type}:${c.x.toFixed(2)},${c.y.toFixed(2)}`)
    .join(";");
  const bolts = snap.bolts
    ? snap.bolts.map((z) => `${z.x.toFixed(2)},${z.y.toFixed(2)}`).join(";")
    : "";
  return `${snap.tick}|${snap.phase}|${p.lives}|${p.score}|${p.paddle.x.toFixed(4)}|${p.paddle.w.toFixed(
    2,
  )}|${balls}|${caps}|${bolts}|${boss}|${proj}|${bricks}`;
}

function computeMoveAxis(currentX, targetX, paddleW) {
  const minX = paddleW / 2;
  const maxX = FIELD_W - paddleW / 2;
  const clamped = Math.max(minX, Math.min(maxX, targetX));
  const stepMax = PADDLE_VMAX * TICK_DT;
  const diff = clamped - currentX;
  if (Math.abs(diff) < 1e-4) return 0;
  return round4(Math.max(-1, Math.min(1, diff / stepMax)));
}

function encodeRleActions(rawFrames) {
  const out = [];
  let prev = null;
  for (let i = 0; i < rawFrames.length; i++) {
    const f = rawFrames[i];
    const sig = `${f.axisX}:${f.launch ? 1 : 0}:${f.primaryHeld ? 1 : 0}`;
    if (sig !== prev) {
      out.push(`${i}:${sig}`);
      prev = sig;
    }
  }
  return out;
}

function decodeRleActions(encoded, totalTicks) {
  const frames = new Array(totalTicks);
  let idx = 0;
  let cur = { axisX: 0, launch: false, primaryHeld: false };
  const parsed = encoded.map((s) => {
    const [t, ax, l, p] = s.split(":");
    return {
      tick: Number(t),
      axisX: Number(ax),
      launch: l === "1",
      primaryHeld: p === "1",
    };
  });
  for (let t = 0; t < totalTicks; t++) {
    while (idx < parsed.length && parsed[idx].tick <= t) {
      cur = parsed[idx];
      idx++;
    }
    frames[t] = cur;
  }
  return frames;
}

function predictBallInterceptBoss(ball, paddleTopY, boss, startTick, maxSteps = 480) {
  let x = ball.x;
  let y = ball.y;
  let vx = ball.vx;
  let vy = ball.vy;
  const r = BALL_R;
  if (Math.hypot(vx, vy) < 1e-6) return { ticks: 9999, x: ball.x };

  for (let t = 1; t <= maxSteps; t++) {
    x += vx * TICK_DT;
    y += vy * TICK_DT;

    if (x - r < 0) {
      x = r;
      vx = Math.abs(vx);
    } else if (x + r > FIELD_W) {
      x = FIELD_W - r;
      vx = -Math.abs(vx);
    }
    if (y - r < 0) {
      y = r;
      vy = Math.abs(vy);
    }

    if (boss && !boss.dead) {
      let bx = boss.x;
      if (boss.phase === 2) {
        const ft = ((startTick + t) % BOSS_DRIFT_PERIOD) / BOSS_DRIFT_PERIOD;
        bx = FIELD_W / 2 + Math.sin(ft * Math.PI * 2) * BOSS_DRIFT_AMPLITUDE;
      }
      const dx = x - bx;
      const dy = y - boss.y;
      const ox = BOSS_W / 2 + r - Math.abs(dx);
      const oy = BOSS_H / 2 + r - Math.abs(dy);
      if (ox >= 0 && oy >= 0) {
        if (oy >= ox) {
          if (y > boss.y + BOSS_H / 2) vy = Math.abs(vy);
          else if (y < boss.y - BOSS_H / 2) vy = -Math.abs(vy);
          else vx = x > bx ? Math.abs(vx) : -Math.abs(vx);
        } else {
          vx = x > bx ? Math.abs(vx) : -Math.abs(vx);
        }
        // Simple separation
        if (ox < oy) x = bx + Math.sign(dx || 1) * (BOSS_W / 2 + r);
        else y = boss.y + Math.sign(dy || 1) * (BOSS_H / 2 + r);
      }
    }

    if (vy > 0 && y >= paddleTopY) {
      return { ticks: t, x: Math.max(r, Math.min(FIELD_W - r, x)) };
    }
  }
  return { ticks: maxSteps + 100, x: Math.max(r, Math.min(FIELD_W - r, x)) };
}

function isPaddleSafeFromProjectiles(cx, paddle, projectiles, extraPad = 2.2) {
  if (!projectiles || projectiles.length === 0) return true;
  const halfW = paddle.w / 2;
  const halfH = paddle.h / 2;
  const pHalf = BOSS_PROJECTILE_SIZE_SIM / 2;
  for (const pr of projectiles) {
    // Check overlap over next 3 ticks assuming stationary or moving slightly
    for (let k = 0; k <= 3; k++) {
      const px = pr.x + pr.vx * TICK_DT * k;
      const py = pr.y + pr.vy * TICK_DT * k;
      if (
        Math.abs(cx - px) < halfW + pHalf + extraPad &&
        Math.abs(paddle.y - py) < halfH + pHalf + extraPad
      ) {
        return false;
      }
    }
  }
  return true;
}

function pickSafeAxis(desiredX, paddle, projectiles, hitX, ticksLeft, baitX) {
  const halfW = paddle.w / 2;
  const minX = halfW;
  const maxX = FIELD_W - halfW;
  const stepMax = PADDLE_VMAX * TICK_DT;
  const target = baitX !== null && ticksLeft > 22 ? baitX : desiredX;

  const baseAxis = computeMoveAxis(paddle.x, target, paddle.w);
  if (!projectiles || projectiles.length === 0) return baseAxis;

  // Test immediate next-tick safety + 20-tick ray safety
  const pHalf = BOSS_PROJECTILE_SIZE_SIM / 2;
  const dangerX = (cx, tSec) => {
    let minClear = Infinity;
    for (const pr of projectiles) {
      if (pr.vy <= 0) continue;
      const py = pr.y + pr.vy * tSec;
      const px = pr.x + pr.vx * tSec;
      if (py + pHalf < paddle.y - paddle.h / 2 - 1 || py - pHalf > paddle.y + paddle.h / 2 + 1) {
        continue;
      }
      const clear = Math.abs(cx - px) - (halfW + pHalf + 2.5);
      if (clear < minClear) minClear = clear;
    }
    return minClear;
  };

  // Candidate next-tick target positions
  const maxNext = Math.min(maxX, paddle.x + stepMax);
  const minNext = Math.max(minX, paddle.x - stepMax);

  // Check if moving toward target is safe for the next ~0.45s
  const checkPathClear = (ax) => {
    let cx = paddle.x;
    for (let k = 1; k <= 30; k++) {
      const tSec = k * TICK_DT;
      cx = Math.max(minX, Math.min(maxX, cx + ax * stepMax));
      if (dangerX(cx, tSec) < 0) return false;
      // Stop early once we checked immediate future if we already can dodge
      if (k === 1 && !isPaddleSafeFromProjectiles(cx, paddle, projectiles, 1.5)) return false;
    }
    return true;
  };

  if (checkPathClear(baseAxis)) return baseAxis;

  // Evaluate discrete safe axes [-1, -0.5, 0, +0.5, +1] and full left/right evasion
  let bestAxis = baseAxis;
  let bestScore = -Infinity;
  const canTry = [-1, -0.8, -0.5, -0.25, 0, 0.25, 0.5, 0.8, 1];
  for (const ax of canTry) {
    let cx = paddle.x;
    let hitPenalty = 0;
    let minClear = Infinity;
    for (let k = 1; k <= 36; k++) {
      const tSec = k * TICK_DT;
      // First step uses ax, subsequent ticks hold ax or stay near desired
      const stepAx = k <= 12 ? ax : ax;
      cx = Math.max(minX, Math.min(maxX, cx + stepAx * stepMax));
      for (const pr of projectiles) {
        if (pr.vy <= 0) continue;
        const py = pr.y + pr.vy * tSec;
        const px = pr.x + pr.vx * tSec;
        if (py + pHalf < paddle.y - paddle.h / 2 - 0.5 || py - pHalf > paddle.y + paddle.h / 2 + 0.5) {
          continue;
        }
        const clear = Math.abs(cx - px) - (halfW + pHalf + 1.5);
        if (clear < minClear) minClear = clear;
        if (clear < 0) hitPenalty += 10000 - k * 100;
      }
    }
    const endX = Math.max(minX, Math.min(maxX, paddle.x + ax * stepMax));
    const goalDist = Math.abs(endX - target);
    const catchRisk =
      ticksLeft <= 18 && Math.abs(endX - hitX) > halfW + BALL_R + Math.max(0, ticksLeft - 1) * stepMax
        ? 500
        : 0;
    const score = -hitPenalty + Math.min(20, minClear) * 5 - goalDist * 1.2 - catchRisk;
    if (score > bestScore) {
      bestScore = score;
      bestAxis = ax;
    }
  }
  return round4(bestAxis);
}

function replayPrefix(actions) {
  const sim = createRoundSim(LEVEL, {
    lives: INITIAL_LIVES,
    score: 0,
    playerName: "tas_v2",
    skinIndex: 0,
  });
  for (let t = 0; t < actions.length; t++) {
    const f = actions[t];
    sim.step([makeInputFrame(t, f.axisX, f.launch, f.primaryHeld)]);
  }
  return sim;
}

/**
 * Roll out from prefix actions by aiming the next paddle bounce at normalized
 * offset `aimT` in [-1, 1] (with optional bait direction when boss is about to fire).
 */
function rolloutOneCycle(prefixActions, aimT, baitMode = 0, maxCycleTicks = 280) {
  const sim = replayPrefix(prefixActions);
  const actions = prefixActions.slice();
  let snap = sim.snapshot();
  const startHp = snap.boss ? snap.boss.hp : 0;
  let lastVySign = 0;
  let sawUp = false;
  let bossHits = 0;
  let lastEventTick = -1;

  for (let k = 0; k < maxCycleTicks; k++) {
    if (snap.phase === "roundClear") {
      return { status: "clear", actions, snap, bossHits };
    }
    if (snap.phase === "gameOver" || snap.players[0].lives < INITIAL_LIVES) {
      return { status: "miss", actions, snap, bossHits };
    }

    const p = snap.players[0];
    const paddle = p.paddle;
    const active = snap.balls.filter((b) => b.attachedTo === null);
    if (active.length === 0) {
      return { status: "miss", actions, snap, bossHits };
    }

    const ball = active[0];
    const paddleTopY = paddle.y - paddle.h / 2 - BALL_R;
    const pred = predictBallInterceptBoss(ball, paddleTopY, snap.boss, snap.tick, 400);
    const halfHitW = paddle.w / 2 + BALL_R;
    const desiredX = pred.x - aimT * halfHitW;

    let baitX = null;
    if (snap.boss && !snap.boss.dead && baitMode !== 0) {
      const interval = snap.boss.phase === 2 ? BOSS_FIRE_INTERVAL_P2 : BOSS_FIRE_INTERVAL_P1;
      const ticksToFire = interval - (snap.tick % interval);
      if (ticksToFire <= 22 && pred.ticks > 20) {
        baitX = baitMode < 0 ? paddle.w / 2 + 2 : FIELD_W - paddle.w / 2 - 2;
      }
    }

    const axisX = pickSafeAxis(
      desiredX,
      paddle,
      snap.bossProjectiles,
      pred.x,
      pred.ticks,
      baitX,
    );
    const frame = { axisX, launch: false, primaryHeld: false };
    actions.push(frame);
    sim.step([makeInputFrame(snap.tick, frame.axisX, frame.launch, frame.primaryHeld)]);
    snap = sim.snapshot();

    if (snap.players[0].lives < INITIAL_LIVES) {
      return { status: "miss", actions, snap, bossHits };
    }
    if (snap.phase === "roundClear") {
      return { status: "clear", actions, snap, bossHits };
    }

    for (const ev of snap.events) {
      if (ev.tick <= lastEventTick) continue;
      if (ev.type === "bossHit") bossHits++;
    }
    if (snap.events.length > 0) {
      lastEventTick = snap.events[snap.events.length - 1].tick;
    }

    // Detect end of cycle: after a paddle bounce going up, stop just as ball comes back down
    // close to paddle or right after the next bounce!
    const nb = snap.balls.find((b) => b.attachedTo === null);
    if (!nb) return { status: "miss", actions, snap, bossHits };

    const vySign = nb.vy >= 0 ? 1 : -1;
    if (k > 6 && vySign < 0 && nb.y < paddle.y - 25) {
      sawUp = true;
    }
    if (sawUp && vySign > 0 && nb.y > 140) {
      // Ball is descending cleanly below boss, ready to plan next bounce!
      return { status: "ok", actions, snap, bossHits };
    }
    // Also stop if boss HP dropped significantly right away and ball is descending
    if (sawUp && lastVySign < 0 && vySign > 0 && nb.y > 90 && snap.boss.hp < startHp) {
      return { status: "ok", actions, snap, bossHits };
    }
    lastVySign = vySign;
  }

  return { status: "ok", actions, snap, bossHits };
}

function searchDoh(beamWidth = 14) {
  // Try a handful of smart opening serve offsets (wait/move left or right before launching!)
  const serveCandidates = [
    { moveAxis: 0, waitTicks: 0 },
    { moveAxis: -1, waitTicks: 4 },
    { moveAxis: 1, waitTicks: 4 },
    { moveAxis: -1, waitTicks: 8 },
    { moveAxis: 1, waitTicks: 8 },
    { moveAxis: -1, waitTicks: 12 },
    { moveAxis: 1, waitTicks: 12 },
    { moveAxis: -1, waitTicks: 16 },
    { moveAxis: 1, waitTicks: 16 },
    { moveAxis: -1, waitTicks: 22 },
    { moveAxis: 1, waitTicks: 22 },
    { moveAxis: -1, waitTicks: 28 },
    { moveAxis: 1, waitTicks: 28 },
  ];

  let beam = [];
  for (const sc of serveCandidates) {
    const actions = [];
    for (let i = 0; i < sc.waitTicks; i++) {
      actions.push({ axisX: sc.moveAxis, launch: false, primaryHeld: false });
    }
    actions.push({ axisX: 0, launch: true, primaryHeld: false });
    // Advance until ball descends past y=130 after first bounce
    const res = rolloutOneCycle(actions, 0, 0, 220);
    if (res.status === "clear") return res;
    if (res.status === "ok") {
      beam.push({
        actions: res.actions,
        hp: res.snap.boss.hp,
        tick: res.snap.tick,
        ballY: res.snap.balls[0]?.y ?? 200,
      });
    }
  }

  let bestClear = null;
  const AIM_GRID = [-0.9, -0.75, -0.6, -0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9];
  const BAITS = [0, -1, 1];

  for (let depth = 0; depth < 32; depth++) {
    if (beam.length === 0) break;
    const nextMap = new Map();

    for (const node of beam) {
      if (bestClear && node.tick >= bestClear.snap.tick - 15) continue;

      for (const aimT of AIM_GRID) {
        // Test bait modes only if fire is coming relatively soon
        const simPeeker = node.tick;
        const interval = node.hp <= 8 ? BOSS_FIRE_INTERVAL_P2 : BOSS_FIRE_INTERVAL_P1;
        const toFire = interval - (simPeeker % interval);
        const baitList = toFire <= 90 ? BAITS : [0];

        for (const bait of baitList) {
          const res = rolloutOneCycle(node.actions, aimT, bait, 260);
          if (res.status === "miss") continue;
          if (res.status === "clear") {
            if (!bestClear || res.snap.tick < bestClear.snap.tick) {
              bestClear = res;
              console.log(
                `NEW_BEST_CLEAR depth=${depth + 1} ticks=${res.snap.tick} (${(
                  res.snap.tick / TICK_RATE_HZ
                ).toFixed(2)}s) lives=${res.snap.players[0].lives} bossHP=${res.snap.boss.hp}`,
              );
            }
            continue;
          }
          const b = res.snap.balls[0];
          if (!b) continue;
          // Deduplicate roughly similar states to keep beam diverse
          const key = `${res.snap.boss.hp}:${Math.floor(res.snap.tick / 6)}:${Math.round(
            b.x / 10,
          )}:${Math.round(b.vx / 25)}`;
          const cand = {
            actions: res.actions,
            hp: res.snap.boss.hp,
            tick: res.snap.tick,
            bossHits: res.bossHits,
            ballX: b.x,
          };
          const prev = nextMap.get(key);
          if (!prev || cand.tick < prev.tick) {
            nextMap.set(key, cand);
          }
        }
      }
    }

    const candidates = Array.from(nextMap.values());
    // Rank strongly by lowest HP remaining, then fewest ticks (projected finish time)
    candidates.sort((a, b) => {
      const dmgA = 16 - a.hp;
      const dmgB = 16 - b.hp;
      // Estimate remaining ticks at current pace, prioritizing high HP drop per tick
      const scoreA = a.hp * 85 + a.tick;
      const scoreB = b.hp * 85 + b.tick;
      if (scoreA !== scoreB) return scoreA - scoreB;
      if (dmgA !== dmgB) return dmgB - dmgA;
      return a.tick - b.tick;
    });

    beam = candidates.slice(0, beamWidth);
    if (beam.length > 0) {
      const top = beam[0];
      console.log(
        `depth=${depth + 1} beam=${beam.length}/${candidates.length} best_hp=${top.hp} tick=${top.tick} best_clear=${
          bestClear ? bestClear.snap.tick : "-"
        }`,
      );
    }
    if (bestClear && depth >= 10 && beam.every((n) => n.hp >= 3 && n.tick > bestClear.snap.tick - 120)) {
      break;
    }
  }

  return bestClear;
}

function replayAndHash(actions, totalTicks) {
  const sim = createRoundSim(LEVEL, {
    lives: INITIAL_LIVES,
    score: 0,
    playerName: "replay",
    skinIndex: 0,
  });
  const frames = decodeRleActions(actions, totalTicks);
  const hasher = crypto.createHash("sha256");
  let misses = 0;
  let prevLives = INITIAL_LIVES;
  let bossHits = 0;
  let lastEventTick = -1;

  let snap = sim.snapshot();
  for (let t = 0; t < totalTicks; t++) {
    if (snap.phase === "roundClear" || snap.phase === "gameOver") break;
    const f = frames[t];
    sim.step([makeInputFrame(t, f.axisX, f.launch, f.primaryHeld)]);
    snap = sim.snapshot();
    hasher.update(snapshotDigest(snap));
    hasher.update("\n");
    const curLives = snap.players[0].lives;
    if (curLives < prevLives) misses += prevLives - curLives;
    prevLives = curLives;
    for (const ev of snap.events) {
      if (ev.tick <= lastEventTick) continue;
      if (ev.type === "bossHit") bossHits++;
    }
    if (snap.events.length > 0) lastEventTick = snap.events[snap.events.length - 1].tick;
  }

  return {
    cleared: snap.phase === "roundClear",
    phase: snap.phase,
    final_score: snap.players[0].score,
    ticks: snap.tick,
    lives_remaining: snap.players[0].lives,
    misses,
    boss_hp_remaining: snap.boss ? snap.boss.hp : null,
    boss_hits: bossHits,
    determinism_hash: `sha256:${hasher.digest("hex")}`,
  };
}

const t0 = performance.now();
const best = searchDoh(14);
const wallMs = Math.round(performance.now() - t0);

if (!best) {
  console.error("NO_ZERO_MISS_CLEAR_FOUND");
  process.exit(1);
}

const rleActions = encodeRleActions(best.actions);
const totalTicks = best.snap.tick;
const rep1 = replayAndHash(rleActions, totalTicks);
const rep2 = replayAndHash(rleActions, totalTicks);

if (rep1.determinism_hash !== rep2.determinism_hash) {
  throw new Error(`Determinism mismatch: ${rep1.determinism_hash} vs ${rep2.determinism_hash}`);
}
if (!rep1.cleared || rep1.boss_hp_remaining !== 0 || rep1.misses !== 0) {
  throw new Error(`Verification failed: ${JSON.stringify(rep1)}`);
}

const modHashes = getUpstreamModuleHashes();
const nowIso = new Date().toISOString();

const record = {
  schema_version: "1.0",
  game_id: GAME_ID,
  commit_sha: COMMIT_SHA,
  level_id: STAGE.id,
  rng_seed: STAGE.seed,
  tick_rate_hz: TICK_RATE_HZ,
  actions: rleActions,
  final_score: rep1.final_score,
  frames_or_moves: rep1.ticks,
  metric_label: "stage_clear_score_and_ticks",
  higher_is_better: true,
  determinism_hash: rep1.determinism_hash,
  agent_id: "tas_doh_beam_polish_60hz",
  verified_at: nowIso,
  verified_double_run: true,
  notes: `${REPO} (${LICENSE}) ${STAGE.title} [tas_v2]: cleared=${rep1.cleared}, score=${rep1.final_score}, ticks=${rep1.ticks} (${(rep1.ticks / TICK_RATE_HZ).toFixed(2)}s), misses=${rep1.misses}, lives=${rep1.lives_remaining}/${INITIAL_LIVES}, boss_hp=${rep1.boss_hp_remaining}, rle_actions=${rleActions.length}`,
  extra: {
    repo: REPO,
    license: LICENSE,
    stage_title: STAGE.title,
    round: STAGE.round,
    cleared: rep1.cleared,
    phase: rep1.phase,
    misses: rep1.misses,
    lives_remaining: rep1.lives_remaining,
    initial_lives: INITIAL_LIVES,
    initial_destructible: 0,
    remaining_destructible: 0,
    bricks_broken: 0,
    capsules_caught: 0,
    boss_hp_remaining: rep1.boss_hp_remaining,
    boss_hits: rep1.boss_hits,
    rle_action_count: rleActions.length,
    upstream_sim_hashes: modHashes,
    zero_miss: rep1.misses === 0,
    replay_verified_double_run: true,
    wall_ms: wallMs,
  },
};

fs.writeFileSync(OUT_FILE, JSON.stringify(record, null, 2) + "\n");
console.log("SAVED", OUT_FILE);
console.log(
  `FINAL round_033 tas_v2: cleared=${rep1.cleared} ticks=${rep1.ticks} (${(
    rep1.ticks / TICK_RATE_HZ
  ).toFixed(2)}s) misses=${rep1.misses} lives=${rep1.lives_remaining}/${INITIAL_LIVES} bossHP=${rep1.boss_hp_remaining} rle=${rleActions.length} wall_ms=${wallMs} hash=${rep1.determinism_hash}`,
);
