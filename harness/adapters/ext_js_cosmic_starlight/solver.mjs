/**
 * solver.mjs — Baseline & Bullet-Avoidance DP / Potential-Field TAS Solver
 * for ext_js_cosmic_starlight (12D229D/cosmic-starlight-shmup).
 */

import {
  CANVAS_W,
  CANVAS_H,
  ACT_LEFT,
  ACT_RIGHT,
  ACT_UP,
  ACT_DOWN,
  ACT_SHOOT,
  ACT_FOCUS,
  ACT_BOMB,
} from "./adapter.mjs";

const DIRS = [
  { mask: 0,                    dx: 0,  dy: 0  },
  { mask: ACT_LEFT,             dx: -1, dy: 0  },
  { mask: ACT_RIGHT,            dx: 1,  dy: 0  },
  { mask: ACT_UP,               dx: 0,  dy: -1 },
  { mask: ACT_DOWN,             dx: 0,  dy: 1  },
  { mask: ACT_LEFT | ACT_UP,    dx: -1, dy: -1 },
  { mask: ACT_RIGHT | ACT_UP,   dx: 1,  dy: -1 },
  { mask: ACT_LEFT | ACT_DOWN,  dx: -1, dy: 1  },
  { mask: ACT_RIGHT | ACT_DOWN, dx: 1,  dy: 1  },
];

// 18 actions: 9 directions x {normal, focus}, always shooting
const CANDIDATES = [];
for (const focus of [false, true]) {
  for (const d of DIRS) {
    CANDIDATES.push({
      mask: d.mask | ACT_SHOOT | (focus ? ACT_FOCUS : 0),
      dx: d.dx,
      dy: d.dy,
      focus,
    });
  }
}

export function runBaseline(adapter, maxTicks = 24000) {
  const actions = [];
  for (let t = 0; t < maxTicks && !adapter.isDone(); t++) {
    const phase = t % 160;
    let mask = ACT_SHOOT;
    if (phase < 80) mask |= ACT_RIGHT;
    else mask |= ACT_LEFT;
    actions.push(mask);
    adapter.step(mask);
  }
  return { actions, result: adapter.summary() };
}

/**
 * Predicts whether a constant-action trajectory collides over horizon H ticks,
 * and computes a composite DP + potential-field score.
 */
function scoreCandidate(cand, state, enemies, boss, enemyBullets, powerups, H = 14) {
  const ps = state.player;
  const hw = ps.w / 2;
  const hh = ps.h / 2;
  const pr = ps.hitR;
  const spd = cand.focus ? ps.focusSpeed : ps.speed;
  const invNow = ps.isInvincible || ps.isBombing;

  let x = ps.x;
  let y = ps.y;

  let minBulletClear = Infinity;
  let minEnemyClear = Infinity;
  let hitTick = 9999;
  let fieldCost = 0;
  let grazeBonus = 0;

  for (let dt = 1; dt <= H; dt++) {
    x += cand.dx * spd;
    y += cand.dy * spd;
    if (x < hw) x = hw;
    else if (x > CANVAS_W - hw) x = CANVAS_W - hw;
    if (y < hh) y = hh;
    else if (y > CANVAS_H - hh) y = CANVAS_H - hh;

    const w = 1 / (1 + (dt - 1) * 0.22);

    // Enemy bullets (linearly propagated)
    for (let i = 0; i < enemyBullets.length; i++) {
      const b = enemyBullets[i];
      const bx = b.x + b.vx * dt;
      const by = b.y + b.vy * dt;
      if (bx < -20 || bx > CANVAS_W + 20 || by < -20 || by > CANVAS_H + 20) continue;

      const dx = x - bx;
      const dy = y - by;
      const d = Math.hypot(dx, dy);
      const killR = pr + b.r * 0.3 + 2.2; // safety pad for floating-point/edge
      const clear = d - killR;

      if (clear < minBulletClear) minBulletClear = clear;
      if (clear < 0 && !invNow && dt < hitTick) {
        hitTick = dt;
      }

      if (clear < 52) {
        const eff = Math.max(0.5, d - pr);
        fieldCost += w * (1800 / (eff * eff + 6));
      }
      // Small graze reward strictly outside kill pad
      if (dt <= 3 && clear > 3.2 && d < pr + 8) {
        grazeBonus += 0.35;
      }
    }

    // Minor enemies (linearly propagated)
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const ex = e.x + e.vx * dt;
      const ey = e.y + e.vy * dt;
      if (ey < -40 || ey > CANVAS_H + 40) continue;

      const dx = x - ex;
      const dy = y - ey;
      const d = Math.hypot(dx, dy);
      const killR = pr + 6 + e.r + 3.0;
      const clear = d - killR;
      if (clear < minEnemyClear) minEnemyClear = clear;
      if (clear < 0 && !invNow && dt < hitTick) {
        hitTick = dt;
      }
      if (clear < 55) {
        const eff = Math.max(1.0, clear + 10);
        fieldCost += w * (2400 / (eff * eff + 12));
      }
    }

    // Boss body
    if (boss && boss.alive) {
      const bx = boss.x;
      const by = boss.y;
      const br = (boss.w ? boss.w * 0.48 : 40) + pr + 10;
      const d = Math.hypot(x - bx, y - by);
      const clear = d - br;
      if (clear < minEnemyClear) minEnemyClear = clear;
      if (clear < 0 && !invNow && dt < hitTick) {
        hitTick = dt;
      }
      if (clear < 60) {
        fieldCost += w * (3000 / (Math.max(1, clear + 15) ** 2 + 20));
      }
    }
  }

  // Wall penalty so we do not get pinned into corners unless necessary
  const distLeft = x - hw;
  const distRight = CANVAS_W - hw - x;
  const distTop = y - hh;
  const distBot = CANVAS_H - hh - y;
  let wallCost = 0;
  if (distLeft < 28) wallCost += (28 - distLeft) * 0.85;
  if (distRight < 28) wallCost += (28 - distRight) * 0.85;
  if (distBot < 22) wallCost += (22 - distBot) * 0.95;
  if (distTop < 260) wallCost += (260 - distTop) * 0.08;

  // Target alignment: line up horizontally with boss or best enemy to maximize DPS
  let targetX = CANVAS_W / 2;
  let targetY = 530;
  let hasTarget = false;

  if (boss && boss.alive && !boss.entering) {
    targetX = boss.x;
    targetY = 540;
    hasTarget = true;
  } else if (enemies.length > 0) {
    let best = null;
    let bestScore = -Infinity;
    for (const e of enemies) {
      if (e.y < -15 || e.y > CANVAS_H - 60) continue;
      const sc = e.hp * 2.0 + e.y * 0.12 - Math.abs(e.x - ps.x) * 0.35;
      if (sc > bestScore) {
        bestScore = sc;
        best = e;
      }
    }
    if (best) {
      targetX = best.x;
      targetY = Math.max(460, Math.min(565, best.y + 180));
      hasTarget = true;
    }
  }

  let alignCost = 0.032 * Math.abs(x - targetX) + 0.025 * Math.abs(y - targetY);
  if (!hasTarget) {
    alignCost = 0.015 * Math.abs(x - CANVAS_W / 2) + 0.02 * Math.abs(y - 535);
  }

  // Powerup attraction when safe
  let powerupBonus = 0;
  if (hitTick === 9999 && minBulletClear > 18 && powerups.length > 0) {
    let bestP = null;
    let bestD = Infinity;
    for (const p of powerups) {
      if (p.y < 100 || p.y > CANVAS_H - 10) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { bestD = d; bestP = p; }
    }
    if (bestP && bestD < 260) {
      powerupBonus = (260 - bestD) * 0.055;
    }
  }

  // Hard lexicographic priority: survive first!
  const hitPenalty = hitTick < 9999 ? (1e7 - hitTick * 2e5) : 0;

  // Prefer slight clearance margin & DPS alignment; small focus preference when dense
  const densityBonus = cand.focus && enemyBullets.length >= 12 ? 0.45 : 0;
  const moveJitter = (cand.dx === 0 && cand.dy === 0) ? 0.05 : 0;

  return (
    -hitPenalty -
    fieldCost -
    wallCost -
    alignCost +
    powerupBonus +
    grazeBonus +
    densityBonus +
    moveJitter +
    Math.min(minBulletClear, 40) * 0.14 +
    Math.min(minEnemyClear, 40) * 0.08
  );
}

export function runBulletAvoidanceTas(adapter, maxTicks = 30000) {
  const actions = [];
  const H = 14;

  for (let t = 0; t < maxTicks && !adapter.isDone(); t++) {
    const s = adapter.getRawState();
    if (s.gameState !== "playing") {
      actions.push(0);
      adapter.step(0);
      continue;
    }

    const ps = s.player;
    const enemies = s.enemies.filter((e) => e.alive);
    const boss = s.boss && s.boss.alive ? s.boss : null;
    const powerups = s.powerups;

    const enemyBullets = [];
    const pool = s.bullets;
    for (let i = 0; i < pool.length; i++) {
      const b = pool[i];
      if (!b.active || b.owner !== "enemy") continue;
      // Only consider bullets within plausible interaction radius
      if (Math.abs(b.x - ps.x) < 160 && Math.abs(b.y - ps.y) < 200) {
        enemyBullets.push(b);
      }
    }

    let bestCand = CANDIDATES[0];
    let bestScore = -Infinity;
    let allHitSoon = true;

    for (let i = 0; i < CANDIDATES.length; i++) {
      const cand = CANDIDATES[i];
      const sc = scoreCandidate(cand, s, enemies, boss, enemyBullets, powerups, H);
      if (sc > -5e6) allHitSoon = false;
      if (sc > bestScore) {
        bestScore = sc;
        bestCand = cand;
      }
    }

    let mask = bestCand.mask;

    // Emergency bomb only if EVERY candidate has an imminent unavoidable hit (within 2 ticks)
    if (allHitSoon && ps.bombs > 0 && !ps.isBombing && !ps.isInvincible) {
      let unavoidableNow = true;
      for (let i = 0; i < CANDIDATES.length; i++) {
        const scShort = scoreCandidate(CANDIDATES[i], s, enemies, boss, enemyBullets, powerups, 2);
        if (scShort > -5e6) {
          unavoidableNow = false;
          break;
        }
      }
      if (unavoidableNow) {
        mask |= ACT_BOMB;
      }
    }

    actions.push(mask);
    adapter.step(mask);
  }

  return { actions, result: adapter.summary() };
}
