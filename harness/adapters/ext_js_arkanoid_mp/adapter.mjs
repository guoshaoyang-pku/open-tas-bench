/**
 * ext_js_arkanoid_mp — Pure TRUE-TAS headless deterministic adapter for
 * Guisardo/arkanoid-multiplayer (MIT, SHA d10b0dee708a).
 *
 * Drives upstream src/sim/ (roundSim.ts, collision.ts, boss.ts, constants.ts)
 * bundled directly to pure ESM via esbuild — zero DOM, zero Pixi, zero network.
 * Fixed timestep: 60 Hz (TICK_DT = 1/60 s).
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRoundSim } from "/tmp/open-tas-ext-batch29/arkanoid_sim_esm/roundSim.js";
import {
  BALL_R,
  BRICK_COLS,
  BRICK_H,
  BRICK_ROWS,
  BRICK_TOP_OFFSET,
  BRICK_W,
  CAPSULE_FALL_SPEED,
  FIELD_H,
  FIELD_W,
  PADDLE_VMAX,
  SIM_HZ,
  TICK_DT,
} from "/tmp/open-tas-ext-batch29/arkanoid_sim_esm/constants.js";
import {
  BOSS_PROJECTILE_SIZE_SIM,
  BOSS_H,
  BOSS_W,
  BOSS_DRIFT_AMPLITUDE,
  BOSS_DRIFT_PERIOD,
  BOSS_FIRE_INTERVAL_P1,
  BOSS_FIRE_INTERVAL_P2,
} from "/tmp/open-tas-ext-batch29/arkanoid_sim_esm/boss.js";

export const GAME_ID = "ext_js_arkanoid_mp";
export const REPO = "Guisardo/arkanoid-multiplayer";
export const COMMIT_SHA = "d10b0dee708a";
export const LICENSE = "MIT";
export const TICK_RATE_HZ = SIM_HZ;
export const INITIAL_LIVES = 3;

const UPSTREAM_ROOT = "/tmp/open-tas-ext-batch29/Guisardo_arkanoid-multiplayer";
const LEVELS_DIR = path.join(UPSTREAM_ROOT, "src/content/levels");
const UPSTREAM_SIM_FILES = [
  "src/sim/roundSim.ts",
  "src/sim/collision.ts",
  "src/sim/boss.ts",
  "src/sim/constants.ts",
  "src/sim/capsules.ts",
  "src/sim/ballSpeed.ts",
  "src/sim/bolts.ts",
];

export const STAGE_DEFS = [
  { id: "round_001", round: 1, seed: 0, maxTicks: 18000, title: "Round 1 (Opening Colored)" },
  { id: "round_005", round: 5, seed: 0, maxTicks: 24000, title: "Round 5 (Gold Wall Tunnel)" },
  { id: "round_010", round: 10, seed: 0, maxTicks: 24000, title: "Round 10 (Dense Colored 70)" },
  { id: "round_016", round: 16, seed: 0, maxTicks: 30000, title: "Round 16 (Silver Fortress)" },
  { id: "round_033", round: 33, seed: 0, maxTicks: 18000, title: "Round 33 (Doh Boss Finale)" },
];

const EMPTY_ACTIONS = {
  cycleForward: false,
  cycleBack: false,
  fire: [false, false, false, false],
};

function round4(x) {
  const r = Math.round(x * 10000) / 10000;
  return Object.is(r, -0) ? 0 : r;
}

export function getUpstreamModuleHashes() {
  const hashes = {};
  for (const rel of UPSTREAM_SIM_FILES) {
    const p = path.join(UPSTREAM_ROOT, rel);
    const data = fs.readFileSync(p);
    hashes[rel] = crypto.createHash("sha256").update(data).digest("hex").slice(0, 12);
  }
  return hashes;
}

export function loadLevel(round) {
  const fname = `round-${String(round).padStart(3, "0")}.json`;
  return JSON.parse(fs.readFileSync(path.join(LEVELS_DIR, fname), "utf8"));
}

function makeInputFrame(tick, axisX, launch, primaryHeld) {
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

function countDestructible(bricks) {
  let n = 0;
  for (let i = 0; i < bricks.length; i++) {
    const c = bricks[i];
    if (c !== 0 && c !== 13) n++;
  }
  return n;
}

function snapshotDigest(snap) {
  const p = snap.players[0];
  const balls = snap.balls
    .map((b) => `${b.x.toFixed(4)},${b.y.toFixed(4)},${b.vx.toFixed(4)},${b.vy.toFixed(4)},${b.attachedTo === null ? -1 : b.attachedTo}`)
    .join(";");
  const bricks = snap.bricks.join(",");
  const boss = snap.boss
    ? `${snap.boss.x.toFixed(3)},${snap.boss.y.toFixed(3)},${snap.boss.hp},${snap.boss.phase},${snap.boss.dead ? 1 : 0}`
    : "";
  const proj = snap.bossProjectiles
    ? snap.bossProjectiles.map((q) => `${q.x.toFixed(3)},${q.y.toFixed(3)}`).join(";")
    : "";
  const caps = snap.capsules.map((c) => `${c.type}:${c.x.toFixed(2)},${c.y.toFixed(2)}`).join(";");
  const bolts = snap.bolts ? snap.bolts.map((z) => `${z.x.toFixed(2)},${z.y.toFixed(2)}`).join(";") : "";
  return `${snap.tick}|${snap.phase}|${p.lives}|${p.score}|${p.paddle.x.toFixed(4)}|${p.paddle.w.toFixed(2)}|${balls}|${caps}|${bolts}|${boss}|${proj}|${bricks}`;
}

function predictBallIntercept(ball, paddleTopY, bricks, boss, maxSteps = 480) {
  let x = ball.x;
  let y = ball.y;
  let vx = ball.vx;
  let vy = ball.vy;
  const r = BALL_R;

  if (Math.hypot(vx, vy) < 1e-6) {
    return { ticks: 9999, x: ball.x, hitBrick: false };
  }

  let hitBrick = false;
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

    if (!hitBrick && bricks) {
      const gx = Math.floor(x / BRICK_W);
      const gy = Math.floor((y - BRICK_TOP_OFFSET) / BRICK_H);
      if (gx >= 0 && gx < BRICK_COLS && gy >= 0 && gy < BRICK_ROWS) {
        const cell = bricks[gy * BRICK_COLS + gx];
        if (cell !== 0) {
          const bx = gx * BRICK_W + BRICK_W / 2;
          const by = BRICK_TOP_OFFSET + gy * BRICK_H + BRICK_H / 2;
          const dx = x - bx;
          const dy = y - by;
          const ox = BRICK_W / 2 + r - Math.abs(dx);
          const oy = BRICK_H / 2 + r - Math.abs(dy);
          if (ox >= 0 && oy >= 0) {
            hitBrick = true;
            if (ox < oy) {
              x = bx + Math.sign(dx || 1) * (BRICK_W / 2 + r);
              vx = dx >= 0 ? Math.abs(vx) : -Math.abs(vx);
            } else {
              y = by + Math.sign(dy || 1) * (BRICK_H / 2 + r);
              vy = dy >= 0 ? Math.abs(vy) : -Math.abs(vy);
            }
          }
        }
      }
    }

    if (boss && !boss.dead) {
      const dx = x - boss.x;
      const dy = y - boss.y;
      const ox = BOSS_W / 2 + r - Math.abs(dx);
      const oy = BOSS_H / 2 + r - Math.abs(dy);
      if (ox >= 0 && oy >= 0) {
        if (ox < oy) {
          x = boss.x + Math.sign(dx || 1) * (BOSS_W / 2 + r);
          vx = dx >= 0 ? Math.abs(vx) : -Math.abs(vx);
        } else {
          y = boss.y + Math.sign(dy || 1) * (BOSS_H / 2 + r);
          vy = dy >= 0 ? Math.abs(vy) : -Math.abs(vy);
        }
      }
    }

    if (vy > 0 && y >= paddleTopY) {
      return { ticks: t, x: Math.max(r, Math.min(FIELD_W - r, x)), hitBrick };
    }
  }
  return { ticks: maxSteps + 100, x: Math.max(r, Math.min(FIELD_W - r, x)), hitBrick };
}

/**
 * Forward-simulate an outgoing ball shot from (startX, startY) at normalized
 * paddle offset t in [-1, 1] to evaluate how many destructible bricks (or
 * boss hits) it scores before returning to the paddle line.
 */
function scoreShotOffset(startX, startY, speed, tOffset, snap, maxSteps = 260) {
  const maxDeflect = (60 * Math.PI) / 180;
  const angle = tOffset * maxDeflect;
  let x = startX;
  let y = startY;
  let vx = speed * Math.sin(angle);
  let vy = -speed * Math.cos(angle);
  const r = BALL_R;
  const boss = snap.boss && !snap.boss.dead ? snap.boss : null;
  const bricks = snap.bricks;
  const broken = new Set();
  let score = 0;
  let firstHitTick = maxSteps;
  let goldHits = 0;
  let bossHit = 0;

  for (let step = 1; step <= maxSteps; step++) {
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

    if (boss) {
      // Predict Phase 2 drift for boss aiming accuracy
      let bx = boss.x;
      if (boss.phase === 2) {
        const ft = ((snap.tick + step) % BOSS_DRIFT_PERIOD) / BOSS_DRIFT_PERIOD;
        bx = FIELD_W / 2 + Math.sin(ft * Math.PI * 2) * BOSS_DRIFT_AMPLITUDE;
      }
      const dx = x - bx;
      const dy = y - boss.y;
      const ox = BOSS_W / 2 + r - Math.abs(dx);
      const oy = BOSS_H / 2 + r - Math.abs(dy);
      if (ox >= 0 && oy >= 0) {
        bossHit++;
        score += 1000 - step;
        if (ox < oy) {
          x = bx + Math.sign(dx || 1) * (BOSS_W / 2 + r);
          vx = dx >= 0 ? Math.abs(vx) : -Math.abs(vx);
        } else {
          y = boss.y + Math.sign(dy || 1) * (BOSS_H / 2 + r);
          vy = dy >= 0 ? Math.abs(vy) : -Math.abs(vy);
        }
        if (bossHit >= 2) break;
      }
    } else {
      const gx = Math.floor(x / BRICK_W);
      const gy = Math.floor((y - BRICK_TOP_OFFSET) / BRICK_H);
      if (gx >= 0 && gx < BRICK_COLS && gy >= 0 && gy < BRICK_ROWS) {
        const idx = gy * BRICK_COLS + gx;
        if (!broken.has(idx)) {
          const cell = bricks[idx];
          if (cell !== 0) {
            const bx = gx * BRICK_W + BRICK_W / 2;
            const by = BRICK_TOP_OFFSET + gy * BRICK_H + BRICK_H / 2;
            const dx = x - bx;
            const dy = y - by;
            const ox = BRICK_W / 2 + r - Math.abs(dx);
            const oy = BRICK_H / 2 + r - Math.abs(dy);
            if (ox >= 0 && oy >= 0) {
              if (ox < oy) {
                x = bx + Math.sign(dx || 1) * (BRICK_W / 2 + r);
                vx = dx >= 0 ? Math.abs(vx) : -Math.abs(vx);
              } else {
                y = by + Math.sign(dy || 1) * (BRICK_H / 2 + r);
                vy = dy >= 0 ? Math.abs(vy) : -Math.abs(vy);
              }
              if (cell === 13) {
                goldHits++;
                score -= 12;
              } else {
                broken.add(idx);
                if (firstHitTick === maxSteps) firstHitTick = step;
                score += cell > 8 ? 160 : 120;
                // Bonus for breaking bricks above the ceiling/inside pockets
                if (y < 140) score += 25;
              }
            }
          }
        }
      }
    }

    if (vy > 0 && y >= startY) break;
  }

  if (broken.size > 0) {
    score -= firstHitTick * 0.6;
  }
  return score;
}

function chooseBestAimOffset(hitX, paddle, speed, snap, loopCounter, projectiles) {
  const paddleTopY = paddle.y - paddle.h / 2 - BALL_R;
  const halfHitW = paddle.w / 2 + BALL_R;
  const maxSafeT = snap.boss && !snap.boss.dead ? 0.85 : 0.84;
  const stepCount = 17; // -0.84 .. +0.84
  let bestT = 0;
  let bestScore = -Infinity;

  // Deterministic tie-breaker when loopCounter rises
  const nudge = loopCounter >= 2 ? ((loopCounter % 5) - 2) * 0.08 : 0;

  for (let i = 0; i < stepCount; i++) {
    const rawT = -maxSafeT + (2 * maxSafeT * i) / (stepCount - 1);
    const t = Math.max(-maxSafeT, Math.min(maxSafeT, rawT + nudge * 0.25));
    const candX = Math.max(paddle.w / 2, Math.min(FIELD_W - paddle.w / 2, hitX - t * halfHitW));
    // Verify the paddle would actually still intercept hitX at candX
    if (Math.abs(hitX - candX) > paddle.w / 2 + BALL_R - 1.2) continue;

    // On boss round: reject paddle positions that collide with incoming projectiles
    if (projectiles && projectiles.length > 0) {
      let unsafe = false;
      const pHalf = BOSS_PROJECTILE_SIZE_SIM / 2;
      for (const pr of projectiles) {
        if (pr.vy <= 0) continue;
        const distY = paddle.y - paddle.h / 2 - pHalf - pr.y;
        if (distY < -paddle.h) continue;
        const tHit = distY / pr.vy;
        if (tHit > 0.45) continue;
        const xHit = pr.x + pr.vx * Math.max(0, tHit);
        if (Math.abs(candX - xHit) <= paddle.w / 2 + pHalf + 1.8) {
          unsafe = true;
          break;
        }
      }
      if (unsafe) continue;
    }

    let sc = scoreShotOffset(hitX, paddleTopY, speed || 120, t, snap, snap.boss ? 180 : 280);
    // Slight bonus for hitting bricks with moderate angles to avoid flat loops
    if (Math.abs(t) < 0.05 && loopCounter >= 1) sc -= 15;
    if (sc > bestScore) {
      bestScore = sc;
      bestT = t;
    }
  }

  return bestT;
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

function getSafePaddleX(desiredX, currentX, paddle, projectiles) {
  if (!projectiles || projectiles.length === 0) return desiredX;
  const halfW = paddle.w / 2;
  const pHalf = BOSS_PROJECTILE_SIZE_SIM / 2;
  const dangerPad = pHalf + 4.5;
  const minX = halfW;
  const maxX = FIELD_W - halfW;
  const stepMax = PADDLE_VMAX * TICK_DT;

  const threats = [];
  for (const pr of projectiles) {
    if (pr.vy <= 0) continue;
    const topDistY = paddle.y - paddle.h / 2 - pHalf - pr.y;
    const botDistY = paddle.y + paddle.h / 2 + pHalf - pr.y;
    if (botDistY < 0) continue;
    const tEnter = Math.max(0, topDistY / pr.vy);
    const tExit = botDistY / pr.vy;
    if (tEnter > 0.9) continue;
    const xEnter = pr.x + pr.vx * tEnter;
    const xExit = pr.x + pr.vx * tExit;
    threats.push({
      xMin: Math.min(xEnter, xExit),
      xMax: Math.max(xEnter, xExit),
      xMid: (xEnter + xExit) / 2,
      tEnter,
    });
  }
  if (threats.length === 0) return desiredX;

  const dangerMargin = (cx) => {
    let minClear = Infinity;
    for (const th of threats) {
      const dist = cx < th.xMin ? th.xMin - cx : cx > th.xMax ? cx - th.xMax : 0;
      const clear = dist - (halfW + dangerPad);
      if (clear < minClear) minClear = clear;
    }
    return minClear;
  };

  // Can we safely reach desiredX right now without colliding with any threat?
  const reachTime = (cx) => Math.abs(cx - currentX) / (PADDLE_VMAX || 150);
  const directOk = (cx) => {
    const dir = cx >= currentX ? 1 : -1;
    for (const th of threats) {
      if (th.tEnter > 0.55) continue;
      // Check position at t = th.tEnter if moving toward cx
      const moveDist = Math.min(Math.abs(cx - currentX), th.tEnter * PADDLE_VMAX);
      const posAtT = currentX + dir * moveDist;
      const lo = th.xMin - (halfW + dangerPad);
      const hi = th.xMax + (halfW + dangerPad);
      if (posAtT >= lo && posAtT <= hi) return false;
    }
    return true;
  };

  if (dangerMargin(desiredX) >= 0 && directOk(desiredX)) return desiredX;

  let bestX = currentX;
  let bestScore = -Infinity;
  for (let cx = minX; cx <= maxX; cx += 2) {
    const clear = dangerMargin(cx);
    const ok = directOk(cx);
    const distGoal = Math.abs(cx - desiredX);
    const rt = reachTime(cx);
    const score =
      (ok ? 5000 : 0) +
      (clear >= 0 ? 2000 : clear * 100) -
      distGoal * 1.5 -
      rt * 40;
    if (score > bestScore) {
      bestScore = score;
      bestX = cx;
    }
  }
  return bestX;
}

function chooseBaselineInput(snap) {
  const p = snap.players[0];
  const paddle = p.paddle;
  if (snap.phase === "serve") {
    return { axisX: 0, launch: true, primaryHeld: false };
  }
  const active = snap.balls.filter((b) => b.attachedTo === null);
  if (active.length === 0) return { axisX: 0, launch: false, primaryHeld: false };
  let lowest = active[0];
  for (const b of active) {
    if (b.y > lowest.y) lowest = b;
  }
  const axisX = computeMoveAxis(paddle.x, lowest.x, paddle.w);
  return { axisX, launch: false, primaryHeld: false };
}

function createTasPolicy() {
  let lastBreakCount = -1;
  let lastBossHp = -1;
  let hitsSinceProgress = 0;
  let lastBallVySign = 0;
  let lastChosenX = null;
  let lastUrgentKey = "";

  return function chooseTasInput(snap) {
    const p = snap.players[0];
    const paddle = p.paddle;
    const armed = Boolean(p.effects && p.effects.L);
    const hasCatch = Boolean(p.effects && p.effects.C);
    const remBricks = countDestructible(snap.bricks);
    const isBoss = Boolean(snap.boss && !snap.boss.dead);

    if (lastBreakCount === -1 || remBricks < lastBreakCount) {
      lastBreakCount = remBricks;
      hitsSinceProgress = 0;
    }
    if (isBoss && (lastBossHp === -1 || snap.boss.hp < lastBossHp)) {
      lastBossHp = snap.boss.hp;
      hitsSinceProgress = 0;
    }

    if (snap.phase === "serve") {
      lastChosenX = null;
      lastUrgentKey = "";
      if (isBoss) {
        // Launch straight up into Doh right away
        return { axisX: 0, launch: true, primaryHeld: false };
      }
      return { axisX: 0, launch: true, primaryHeld: false };
    }

    const active = snap.balls.filter((b) => b.attachedTo === null);
    if (active.length === 0) {
      return { axisX: 0, launch: true, primaryHeld: armed };
    }

    const paddleTopY = paddle.y - paddle.h / 2 - BALL_R;
    const predictions = active.map((b) => ({
      ball: b,
      pred: predictBallIntercept(b, paddleTopY, snap.bricks, snap.boss, 480),
    }));
    predictions.sort((a, b) => a.pred.ticks - b.pred.ticks);

    const urgent = predictions[0];
    const hitX = urgent.pred.x;
    const ticksLeft = urgent.pred.ticks;
    const speed = Math.hypot(urgent.ball.vx, urgent.ball.vy) || 120;

    // Detect paddle bounce without progress
    const vySign = urgent.ball.vy >= 0 ? 1 : -1;
    if (lastBallVySign > 0 && vySign < 0 && urgent.ball.y > paddle.y - 24) {
      hitsSinceProgress++;
      lastChosenX = null;
    }
    lastBallVySign = vySign;

    // Recompute optimal aim offset when the incoming ball changes or every few ticks
    const urgentKey = `${Math.round(hitX)}:${Math.floor(ticksLeft / 12)}:${hitsSinceProgress}:${isBoss ? snap.boss.hp : remBricks}`;
    if (lastChosenX === null || urgentKey !== lastUrgentKey || isBoss) {
      const aimT = chooseBestAimOffset(
        hitX,
        paddle,
        speed,
        snap,
        hitsSinceProgress,
        isBoss ? snap.bossProjectiles : null,
      );
      const halfHitW = paddle.w / 2 + BALL_R;
      lastChosenX = hitX - aimT * halfHitW;
      lastUrgentKey = urgentKey;
    }

    let desiredX = lastChosenX;

    // On Doh boss stage: bait projectiles away when ball is high, dodge strictly when close
    if (isBoss) {
      const interval = snap.boss.phase === 2 ? BOSS_FIRE_INTERVAL_P2 : BOSS_FIRE_INTERVAL_P1;
      const ticksToFire = interval - (snap.tick % interval);
      const hasProj = snap.bossProjectiles && snap.bossProjectiles.length > 0;
      if (ticksLeft > 28 && ticksToFire <= 16) {
        // Bait shot toward the opposite corner from where the ball will land
        desiredX = hitX < FIELD_W / 2 ? FIELD_W - paddle.w / 2 - 4 : paddle.w / 2 + 4;
      }
      if (hasProj) {
        if (ticksLeft > 14) {
          desiredX = getSafePaddleX(desiredX, paddle.x, paddle, snap.bossProjectiles);
        } else {
          const evaded = getSafePaddleX(desiredX, paddle.x, paddle, snap.bossProjectiles);
          const safeMargin = paddle.w / 2 + BALL_R - 1.5;
          desiredX = Math.max(hitX - safeMargin, Math.min(hitX + safeMargin, evaded));
        }
      }
    }

    // Beneficial capsules (E, M, L, P, B, C) when ball has slack
    const GOOD_CAPS = new Set(["E", "M", "L", "P", "B"]);
    if (!hasCatch) GOOD_CAPS.add("C");
    const BAD_CAPS = new Set(["S", "R"]);

    if (snap.capsules && snap.capsules.length > 0 && ticksLeft > 18) {
      let bestCap = null;
      let bestScore = Infinity;
      for (const c of snap.capsules) {
        if (!GOOD_CAPS.has(c.type)) continue;
        const distY = paddle.y - c.y;
        if (distY < -4) continue;
        const tCap = distY / (CAPSULE_FALL_SPEED * TICK_DT);
        if (tCap > ticksLeft - 6) continue;
        const reachCap = Math.abs(c.x - paddle.x) / (PADDLE_VMAX * TICK_DT);
        const returnDist = Math.abs(hitX - c.x) / (PADDLE_VMAX * TICK_DT);
        if (reachCap <= tCap + 2 && reachCap + returnDist <= ticksLeft - 4) {
          const prio =
            c.type === "B" ? -150 :
            c.type === "L" ? -120 :
            c.type === "M" ? -100 :
            c.type === "E" ? -60 : 0;
          const sc = tCap + prio;
          if (sc < bestScore) {
            bestScore = sc;
            bestCap = c;
          }
        }
      }
      if (bestCap) {
        desiredX = bestCap.x;
      } else if (ticksLeft > 14) {
        for (const c of snap.capsules) {
          if (!BAD_CAPS.has(c.type)) continue;
          const distY = paddle.y - c.y;
          if (distY > 0 && distY < 35 && Math.abs(c.x - desiredX) < paddle.w / 2 + 8) {
            desiredX = c.x < FIELD_W / 2 ? c.x + paddle.w / 2 + 14 : c.x - paddle.w / 2 - 14;
          }
        }
      }
    }

    // Laser auto-aim under lowest reachable destructible brick when safe
    if (armed && ticksLeft > 24 && !isBoss) {
      let bestColX = null;
      let bestColY = -1;
      for (let row = BRICK_ROWS - 1; row >= 0; row--) {
        for (let col = 0; col < BRICK_COLS; col++) {
          const cell = snap.bricks[row * BRICK_COLS + col];
          if (cell !== 0 && cell !== 13) {
            const bx = col * BRICK_W + BRICK_W / 2;
            const by = BRICK_TOP_OFFSET + row * BRICK_H + BRICK_H / 2;
            const reach = Math.abs(bx - paddle.x) / (PADDLE_VMAX * TICK_DT);
            const ret = Math.abs(hitX - bx) / (PADDLE_VMAX * TICK_DT);
            if (reach + ret <= ticksLeft - 8) {
              if (by > bestColY) {
                bestColY = by;
                bestColX = bx;
              }
            }
          }
        }
        if (bestColX !== null) break;
      }
      if (bestColX !== null) desiredX = bestColX;
    }

    const shouldLaunch = hasCatch && snap.balls.some((b) => b.attachedTo !== null);
    const axisX = computeMoveAxis(paddle.x, desiredX, paddle.w);
    return {
      axisX,
      launch: shouldLaunch,
      primaryHeld: armed,
    };
  };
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

export function runPolicy(stageDef, policyName) {
  const level = loadLevel(stageDef.round);
  const sim = createRoundSim(level, {
    lives: INITIAL_LIVES,
    score: 0,
    playerName: policyName,
    skinIndex: 0,
  });

  const policyFn = policyName === "tas" ? createTasPolicy() : chooseBaselineInput;
  const rawFrames = [];
  const hasher = crypto.createHash("sha256");

  let misses = 0;
  let prevLives = INITIAL_LIVES;
  let bricksBroken = 0;
  let capsulesCaught = 0;
  let bossHits = 0;
  let lastEventTick = -1;
  const initialDestructible = countDestructible(sim.snapshot().bricks);

  let snap = sim.snapshot();
  for (let t = 0; t < stageDef.maxTicks; t++) {
    if (snap.phase === "roundClear" || snap.phase === "gameOver") break;
    const inp = policyFn(snap);
    rawFrames.push(inp);
    sim.step([makeInputFrame(t, inp.axisX, inp.launch, inp.primaryHeld)]);
    snap = sim.snapshot();

    hasher.update(snapshotDigest(snap));
    hasher.update("\n");

    const curLives = snap.players[0].lives;
    if (curLives < prevLives) misses += prevLives - curLives;
    prevLives = curLives;

    for (const ev of snap.events) {
      if (ev.tick <= lastEventTick) continue;
      if (ev.type === "brickBreak") bricksBroken++;
      else if (ev.type === "capsuleCatch") capsulesCaught++;
      else if (ev.type === "bossHit") bossHits++;
    }
    if (snap.events.length > 0) {
      lastEventTick = snap.events[snap.events.length - 1].tick;
    }
  }

  const p = snap.players[0];
  const actions = encodeRleActions(rawFrames);
  const cleared = snap.phase === "roundClear";
  const digest = `sha256:${hasher.digest("hex")}`;

  return {
    stageDef,
    policyName,
    cleared,
    phase: snap.phase,
    final_score: p.score,
    ticks: snap.tick,
    lives_remaining: p.lives,
    misses,
    initial_destructible: initialDestructible,
    remaining_destructible: countDestructible(snap.bricks),
    bricks_broken: bricksBroken,
    capsules_caught: capsulesCaught,
    boss_hp_remaining: snap.boss ? snap.boss.hp : null,
    boss_hits: bossHits,
    actions,
    determinism_hash: digest,
  };
}

export function replayActions(stageDef, actions, totalTicks) {
  const level = loadLevel(stageDef.round);
  const sim = createRoundSim(level, {
    lives: INITIAL_LIVES,
    score: 0,
    playerName: "replay",
    skinIndex: 0,
  });
  const frames = decodeRleActions(actions, totalTicks);
  const hasher = crypto.createHash("sha256");

  let misses = 0;
  let prevLives = INITIAL_LIVES;
  let snap = sim.snapshot();
  for (let t = 0; t < totalTicks; t++) {
    if (snap.phase === "roundClear" || snap.phase === "gameOver") break;
    const inp = frames[t];
    sim.step([makeInputFrame(t, inp.axisX, inp.launch, inp.primaryHeld)]);
    snap = sim.snapshot();
    hasher.update(snapshotDigest(snap));
    hasher.update("\n");
    const curLives = snap.players[0].lives;
    if (curLives < prevLives) misses += prevLives - curLives;
    prevLives = curLives;
  }

  const p = snap.players[0];
  return {
    cleared: snap.phase === "roundClear",
    phase: snap.phase,
    final_score: p.score,
    ticks: snap.tick,
    lives_remaining: p.lives,
    misses,
    remaining_destructible: countDestructible(snap.bricks),
    boss_hp_remaining: snap.boss ? snap.boss.hp : null,
    determinism_hash: `sha256:${hasher.digest("hex")}`,
  };
}
