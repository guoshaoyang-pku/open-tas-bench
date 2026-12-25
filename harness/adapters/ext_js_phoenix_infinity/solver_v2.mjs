// Campaign v2 zero-death MPC shmup TAS solver for ext_js_phoenix_infinity.
// Fixes shop controller state reset bug, improves weapon/upgrade priority,
// adds accurate bullet accel/turn integration, smarter focus firing, and
// edge-avoidance + boss/hyper management.
import { BTN, WORLD_W, WORLD_H } from "./adapter.mjs";

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

const DIRS = [
  { dx: 0, dy: 0, mask: 0 },
  { dx: -1, dy: 0, mask: BTN.LEFT },
  { dx: 1, dy: 0, mask: BTN.RIGHT },
  { dx: 0, dy: -1, mask: BTN.UP },
  { dx: 0, dy: 1, mask: BTN.DOWN },
  { dx: -0.7071, dy: -0.7071, mask: BTN.LEFT | BTN.UP },
  { dx: 0.7071, dy: -0.7071, mask: BTN.RIGHT | BTN.UP },
  { dx: -0.7071, dy: 0.7071, mask: BTN.LEFT | BTN.DOWN },
  { dx: 0.7071, dy: 0.7071, mask: BTN.RIGHT | BTN.DOWN },
];

const WEAPON_RANK = {
  orbit: 100,
  swarm: 95,
  rail: 90,
  wave: 85,
  homing: 80,
  wide: 70,
  triple: 55,
  double: 40,
  laser: 25,
  single: 0,
};

// Deterministic shop automation using pure key inputs (no direct state edits).
// Properly resets desiredIndex on every shop entry/exit.
function createShopController() {
  let buyCooldown = 0;
  let desiredIndex = null;
  let lastShopFrame = -999;

  function chooseDesiredItem(api) {
    const G = api.getG();
    const items = api.shopItems();
    const curRank = WEAPON_RANK[G.weapon] || 0;

    // 1. Always repair if damaged (low cost, protects 0-death).
    for (let i = 0; i < items.length; i++) {
      if (items[i].label === "REPAIR" && items[i].ok && G.money >= items[i].cost) return i;
    }

    // 2. Best affordable weapon upgrade (or switch to stronger owned weapon).
    let bestW = -1, bestWR = curRank;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.w) continue;
      const r = WEAPON_RANK[it.w.id] || 0;
      const owned = !!G.owned[it.w.id];
      if (r > bestWR && (owned || G.money >= it.cost)) {
        bestWR = r;
        bestW = i;
      }
    }
    if (bestW >= 0) return bestW;

    // 3. Bombs first if era >= 1 and we have fewer than 3 (crucial for 0-hit saves).
    if (G.era >= 1 && G.bombs < 3) {
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.label.startsWith("BOMB") && it.ok && G.money >= it.cost) return i;
      }
    }

    // 4. DPS & survival upgrades: RAPID, POWER, more BOMBs, then SHIELD+1.
    const priority = ["RAPID", "POWER", "BOMB", "SHIELD+1"];
    for (const prefix of priority) {
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.label.startsWith(prefix) && it.ok && G.money >= it.cost) {
          return i;
        }
      }
    }
    return -1;
  }

  return (api, prevMask) => {
    const G = api.getG();
    if (G.state !== "shop") {
      desiredIndex = null;
      buyCooldown = 0;
      return 0;
    }
    // Detect fresh shop visit (even though caller only invokes us during shop state).
    if (G.frame > lastShopFrame + 2) {
      desiredIndex = null;
      buyCooldown = 0;
    }
    lastShopFrame = G.frame;

    if (buyCooldown > 0) {
      buyCooldown--;
      return 0;
    }
    if (desiredIndex === null) {
      desiredIndex = chooseDesiredItem(api);
    }
    const items = api.shopItems();
    const n = items.length;
    if (desiredIndex < 0 || desiredIndex >= n) {
      desiredIndex = null;
      return (prevMask & BTN.CLEAR) ? 0 : BTN.CLEAR;
    }
    if (G.menu === desiredIndex) {
      desiredIndex = null;
      buyCooldown = 1;
      return (prevMask & BTN.ENTER) ? 0 : BTN.ENTER;
    }
    // Move along shortest wrap-around direction.
    const downDist = (desiredIndex - G.menu + n) % n;
    const upDist = (G.menu - desiredIndex + n) % n;
    const dirBit = downDist <= upDist ? BTN.DOWN : BTN.UP;
    if (prevMask & dirBit) return 0;
    return dirBit;
  };
}

function chooseTarget(G, T) {
  let best = null, bestScore = -1e9;
  for (const e of G.en) {
    if (e.dead || e.delay > 0 || e.y < -15) continue;
    const t = T[e.type];
    let sc = 0;
    if (t.boss) sc += 400;
    if (e.mode === "dive") sc += 140;
    if (e.y > WORLD_H * 0.45) sc += 85;
    sc += (e.y / WORLD_H) * 60;
    sc -= Math.abs(e.x - G.p.x) * 0.6;
    if (sc > bestScore) { bestScore = sc; best = e; }
  }
  return best;
}

function precomputeBullets(eb, px, py, horizon, hr) {
  const out = [];
  for (let i = 0; i < eb.length; i++) {
    const b = eb[i];
    if (Math.abs(b.x - px) > 140 || Math.abs(b.y - py) > 140) continue;
    const xs = new Float32Array(horizon + 1);
    const ys = new Float32Array(horizon + 1);
    let bx = b.x, by = b.y, ba = b.a, spd = b.spd;
    const acc = b.acc || 0, maxSpd = b.max || 9, turn = b.turn || 0;
    for (let t = 1; t <= horizon; t++) {
      if (acc) spd = clamp(spd + acc, 0.3, maxSpd);
      ba += turn;
      bx += Math.cos(ba) * spd;
      by += Math.sin(ba) * spd;
      xs[t] = bx;
      ys[t] = by;
    }
    const hitR = b.r * 0.8 + hr + 0.6; // small safety buffer
    out.push({ xs, ys, hitR, hitR2: hitR * hitR, safeR: hitR + 10 });
  }
  return out;
}

function evalTrajectory(x0, y0, dx1, dy1, spd1, dx2, dy2, spd2, preBullets, preLasers, preEnemies, hr, minY, target, prefY, items, horizon, hasOrbit) {
  let x = x0, y = y0;
  let score = 0;
  let minClear = 1e9;
  let firstHitT = -1;
  const seg1Len = 4;

  for (let t = 1; t <= horizon; t++) {
    const isSeg1 = t <= seg1Len;
    const dx = isSeg1 ? dx1 : dx2;
    const dy = isSeg1 ? dy1 : dy2;
    const spd = isSeg1 ? spd1 : spd2;
    x = clamp(x + dx * spd, 10, WORLD_W - 10);
    y = clamp(y + dy * spd, minY, WORLD_H - 12);

    for (let i = 0; i < preBullets.length; i++) {
      const b = preBullets[i];
      const ddx = x - b.xs[t], ddy = y - b.ys[t];
      const dist2 = ddx * ddx + ddy * ddy;
      if (dist2 < b.hitR2) {
        if (firstHitT < 0) firstHitT = t;
        score -= (hasOrbit ? 60000 : 100000) / (t * 0.45 + 0.5);
      } else {
        const d = Math.sqrt(dist2);
        const clear = d - b.hitR;
        if (clear < minClear) minClear = clear;
        const soft = b.safeR + 16;
        if (d < soft) {
          const w = (soft - d) / soft;
          score -= w * w * (t <= 6 ? 20 : 7);
        }
      }
    }

    for (let i = 0; i < preLasers.length; i++) {
      const l = preLasers[i];
      const lt = l.t + t;
      if (lt < l.warn - 8 || lt > l.warn + l.life) continue;
      const la = l.a + (lt > l.warn ? l.rot * (lt - l.warn) : 0);
      const ca = Math.cos(la), sa = Math.sin(la);
      const ddx = x - l.x, ddy = y - l.y;
      const along = ddx * ca + ddy * sa;
      if (along > -5) {
        const perp = Math.abs(-ddx * sa + ddy * ca);
        const hitW = l.w * 0.45 + hr + 1.5;
        if (perp < hitW + 2) {
          if (lt > l.warn) {
            if (firstHitT < 0) firstHitT = t;
            score -= 130000 / (t * 0.45 + 0.5);
          } else {
            score -= 1800 / (t + 1);
          }
        } else if (perp < hitW + 24) {
          score -= ((hitW + 24 - perp) / 24) * 16;
        }
      }
    }

    for (let i = 0; i < preEnemies.length; i++) {
      const e = preEnemies[i];
      const ex = e.x + e.vx * t;
      const ey = e.y + e.vy * t;
      const ddx = x - ex, ddy = y - ey;
      const dist2 = ddx * ddx + ddy * ddy;
      const hitR = e.hitR + hr;
      if (dist2 < hitR * hitR) {
        if (firstHitT < 0) firstHitT = t;
        score -= 160000 / (t * 0.45 + 0.5);
      } else {
        const d = Math.sqrt(dist2);
        if (d < hitR + 20) {
          const w = (hitR + 20 - d) / (hitR + 20);
          score -= w * w * 24;
        }
      }
    }

    if (t === horizon) {
      if (target) {
        const distX = Math.abs(x - target.x);
        score -= distX * 0.16;
      } else {
        score -= Math.abs(x - WORLD_W * 0.5) * 0.05;
      }
      score -= Math.abs(y - prefY) * 0.09;
      // Stronger anti-corner margin so we have escape lanes left & right
      if (x < 34) score -= (34 - x) * 0.45;
      if (x > WORLD_W - 34) score -= (x - (WORLD_W - 34)) * 0.45;
      if (y > WORLD_H - 22) score -= (y - (WORLD_H - 22)) * 0.25;
    }
  }

  if (firstHitT < 0 && minClear > 8 && items.length > 0) {
    let bestD = 1e9;
    for (const it of items) {
      const d = Math.hypot(x - it.x, y - it.y);
      if (d < bestD) bestD = d;
    }
    if (bestD < 75) score += (75 - bestD) * 0.06;
  }

  if (minClear < 1e8) score += Math.min(minClear, 30) * 0.4;
  return { score, firstHitT, minClear };
}

export function runTasCampaignV2(adapter, seed, maxTicks = 60000, opts = {}) {
  const horizon = opts.horizon ?? 18;
  const useBombs = opts.useBombs ?? true;
  adapter.reset(seed, 0);
  const shop = createShopController();
  const actions = [];

  for (let t = 0; t < maxTicks; t++) {
    const api = adapter.api;
    const G = adapter.G;
    const T = api.getT();
    const ERAS = api.getERAS();
    if (G.state === "over" || G.state === "win") break;

    if (G.state === "shop") {
      const mask = shop(api, adapter.prevMask);
      actions.push(mask);
      adapter.step(mask);
      continue;
    }
    if (G.state !== "play") {
      actions.push(0);
      adapter.step(0);
      continue;
    }

    const p = G.p;
    const era = G.era;
    const eraInfo = ERAS[era];
    const hr = eraInfo.hit;
    const minY = era === 0 ? WORLD_H * 0.45 : 30;
    const baseSpd = eraInfo.spd;
    const prefY = era === 0 ? WORLD_H - 24 : (era === 3 ? WORLD_H - 42 : WORLD_H - 36);

    const preBullets = precomputeBullets(G.eb, p.x, p.y, horizon, hr + (era === 0 ? 1.2 : 0.4));
    const preLasers = [];
    for (let i = 0; i < G.lz.length; i++) {
      const l = G.lz[i];
      preLasers.push({ x: l.x, y: l.y, a: l.a, w: l.w, warn: l.warn, life: l.life, t: l.t, rot: l.rot });
    }
    const preEnemies = [];
    for (let i = 0; i < G.en.length; i++) {
      const e = G.en[i];
      if (e.dead || e.delay > 0) continue;
      if (Math.abs(e.x - p.x) > 150 || Math.abs(e.y - p.y) > 150) continue;
      let vx = 0, vy = 0;
      if (e.mode === "dive") {
        vx = clamp(p.x - e.x, -1, 1) * 0.6;
        vy = 2.4;
      } else if (e.ai === "chase") {
        vx = clamp(p.x - e.x, -1.4, 1.4);
        vy = 1.8;
      }
      preEnemies.push({ x: e.x, y: e.y, vx, vy, hitR: e.r * 0.7 + 1.5 });
    }

    const target = chooseTarget(G, T);
    const nearThreat = preBullets.length > 0 || preLasers.length > 0;
    const spreadWeapon = G.weapon === "triple" || G.weapon === "wide" || G.weapon === "wave" || G.weapon === "rail" || G.weapon === "swarm" || G.weapon === "orbit";
    const alignedBoss = target && T[target.type].boss && Math.abs(p.x - target.x) < 42;
    const focusOpts = (era >= 1 && nearThreat) || (spreadWeapon && alignedBoss) ? [0, 1] : [0];
    const activeLaser = era === 3 && p.laser;
    const speedMultLaser = activeLaser ? 0.55 : 1;
    const hasOrbit = G.weapon === "orbit";

    let bestMask = BTN.FIRE;
    let bestScore = -1e18;
    let bestHitT = -1;

    for (const focus of focusOpts) {
      const spd = baseSpd * (focus ? 0.45 : 1) * speedMultLaser;
      const focusDpsBonus = (focus && spreadWeapon && alignedBoss && !nearThreat) ? 2.5 : 0;
      for (let i = 0; i < DIRS.length; i++) {
        const d1 = DIRS[i];
        let dirBest = -1e18;
        let dirHitT = -1;
        const step2 = preBullets.length > 5 || preLasers.length > 0 ? 1 : 2;
        for (let j = 0; j < DIRS.length; j += step2) {
          const d2 = DIRS[j];
          const res = evalTrajectory(
            p.x, p.y,
            d1.dx, d1.dy, spd,
            d2.dx, d2.dy, spd,
            preBullets, preLasers, preEnemies,
            hr, minY, target, prefY, G.items, horizon, hasOrbit
          );
          if (res.score > dirBest) {
            dirBest = res.score;
            dirHitT = res.firstHitT;
          }
        }
        const prevDir = adapter.prevMask & (BTN.LEFT | BTN.RIGHT | BTN.UP | BTN.DOWN);
        if (d1.mask === prevDir) dirBest += 0.35;
        dirBest += focusDpsBonus;

        if (dirBest > bestScore) {
          bestScore = dirBest;
          bestHitT = dirHitT;
          const fireBit = (era === 3 && G.weapon !== "rail" && p.hold >= 12) ? 0 : BTN.FIRE;
          bestMask = d1.mask | fireBit | (focus ? BTN.FOCUS : 0);
        }
      }
    }

    if (useBombs && era >= 1 && p.inv <= 0 && bestHitT > 0 && bestHitT <= 9) {
      if (era === 3 && G.hstock > 0 && G.hyper <= 0) {
        bestMask |= (adapter.prevMask & BTN.HYPER) ? 0 : BTN.HYPER;
      } else if (G.bombs > 0 && G.bombT <= 0) {
        bestMask |= (adapter.prevMask & BTN.BOMB) ? 0 : BTN.BOMB;
      }
    }

    if (useBombs && era === 3 && G.hstock > 0 && G.hyper <= 0 && target && T[target.type].boss && G.eb.length >= 60) { bestMask |= (adapter.prevMask & BTN.HYPER) ? 0 : BTN.HYPER; }
    actions.push(bestMask);
    adapter.step(bestMask);
  }

  return { actions, summary: adapter.getStateSummary(), hash: adapter.stateHash() };
}
