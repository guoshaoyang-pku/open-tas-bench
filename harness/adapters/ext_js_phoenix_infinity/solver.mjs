// Baseline + zero-death wave-clear / high-score shmup TAS solvers for ext_js_phoenix_infinity.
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

// Deterministic shop automation using pure key inputs (no direct state edits).
function createShopController() {
  let buyCooldown = 0;
  let desiredIndex = null;

  function chooseDesiredItem(api) {
    const G = api.getG();
    const items = api.shopItems();
    const weaponRank = {
      orbit: 100, swarm: 95, rail: 90, wave: 85, homing: 80,
      wide: 70, laser: 55, triple: 50, double: 40, single: 0,
    };
    const curRank = weaponRank[G.weapon] || 0;

    for (let i = 0; i < items.length; i++) {
      if (items[i].label === "REPAIR" && items[i].ok && G.money >= items[i].cost) return i;
    }
    let bestW = -1, bestWR = curRank;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.w) continue;
      const r = weaponRank[it.w.id] || 0;
      const owned = !!G.owned[it.w.id];
      if (r > bestWR && (owned || G.money >= it.cost)) {
        bestWR = r;
        bestW = i;
      }
    }
    if (bestW >= 0) return bestW;

    const priority = ["POWER", "RAPID", "SHIELD+1", "BOMB"];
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
    if (buyCooldown > 0) {
      buyCooldown--;
      return 0;
    }
    if (desiredIndex === null) {
      desiredIndex = chooseDesiredItem(api);
    }
    if (desiredIndex < 0) {
      return (prevMask & BTN.CLEAR) ? 0 : BTN.CLEAR;
    }
    if (G.menu === desiredIndex) {
      desiredIndex = null;
      buyCooldown = 1;
      return (prevMask & BTN.ENTER) ? 0 : BTN.ENTER;
    }
    const dirBit = BTN.DOWN;
    if (prevMask & dirBit) return 0;
    return dirBit;
  };
}

export function runBaselineIdle(adapter, seed, maxTicks = 12000) {
  adapter.reset(seed, 0);
  const actions = [];
  for (let t = 0; t < maxTicks; t++) {
    const G = adapter.G;
    if (G.state === "over" || G.state === "win") break;
    let mask = BTN.FIRE;
    if (G.state === "shop") mask = (adapter.prevMask & BTN.CLEAR) ? 0 : BTN.CLEAR;
    actions.push(mask);
    adapter.step(mask);
  }
  return { actions, summary: adapter.getStateSummary(), hash: adapter.stateHash() };
}

export function runBaselineSweep(adapter, seed, maxTicks = 12000) {
  adapter.reset(seed, 0);
  const actions = [];
  for (let t = 0; t < maxTicks; t++) {
    const G = adapter.G;
    if (G.state === "over" || G.state === "win") break;
    let mask = BTN.FIRE;
    if (G.state === "shop") {
      mask = (adapter.prevMask & BTN.CLEAR) ? 0 : BTN.CLEAR;
    } else if (G.state === "play") {
      mask |= Math.floor(t / 55) % 2 === 0 ? BTN.LEFT : BTN.RIGHT;
    }
    actions.push(mask);
    adapter.step(mask);
  }
  return { actions, summary: adapter.getStateSummary(), hash: adapter.stateHash() };
}

export function runBaselineAutopilot(adapter, seed, maxTicks = 12000) {
  adapter.reset(seed, 0);
  const shop = createShopController();
  const actions = [];
  for (let t = 0; t < maxTicks; t++) {
    const api = adapter.api;
    const G = adapter.G;
    if (G.state === "over" || G.state === "win") break;
    let mask = 0;
    if (G.state === "shop") {
      mask = shop(api, adapter.prevMask);
    } else if (G.state === "play") {
      api.autopilot();
      const I = adapter.I;
      if (I.left) mask |= BTN.LEFT;
      if (I.right) mask |= BTN.RIGHT;
      if (I.up) mask |= BTN.UP;
      if (I.down) mask |= BTN.DOWN;
      if (I.fire) mask |= BTN.FIRE;
      if (I.focus) mask |= BTN.FOCUS;
    }
    actions.push(mask);
    adapter.step(mask);
  }
  return { actions, summary: adapter.getStateSummary(), hash: adapter.stateHash() };
}

function chooseTarget(G, T) {
  let best = null, bestScore = -1e9;
  for (const e of G.en) {
    if (e.dead || e.delay > 0 || e.y < -15) continue;
    const t = T[e.type];
    let sc = 0;
    if (t.boss) sc += 300;
    if (e.mode === "dive") sc += 120;
    if (e.y > WORLD_H * 0.45) sc += 80;
    sc += (e.y / WORLD_H) * 60;
    sc -= Math.abs(e.x - G.p.x) * 0.65;
    if (sc > bestScore) { bestScore = sc; best = e; }
  }
  return best;
}

function evalTrajectory(x0, y0, dx1, dy1, spd1, dx2, dy2, spd2, preBullets, preLasers, preEnemies, hr, minY, target, prefY, items, horizon) {
  let x = x0, y = y0;
  let score = 0;
  let minClear = 1e9;
  let firstHitT = -1;

  for (let t = 1; t <= horizon; t++) {
    const isSeg1 = t <= 4;
    const dx = isSeg1 ? dx1 : dx2;
    const dy = isSeg1 ? dy1 : dy2;
    const spd = isSeg1 ? spd1 : spd2;
    x = clamp(x + dx * spd, 10, WORLD_W - 10);
    y = clamp(y + dy * spd, minY, WORLD_H - 12);

    for (let i = 0; i < preBullets.length; i++) {
      const b = preBullets[i];
      const ba = b.a + b.turn * t;
      const bx = b.x + Math.cos(ba) * b.spd * t;
      const by = b.y + Math.sin(ba) * b.spd * t;
      const ddx = x - bx, ddy = y - by;
      const dist2 = ddx * ddx + ddy * ddy;
      const hitR = b.hitR + hr;
      const safeR = hitR + 10;
      if (dist2 < hitR * hitR) {
        if (firstHitT < 0) firstHitT = t;
        score -= 100000 / (t * 0.5 + 0.5);
      } else {
        const d = Math.sqrt(dist2);
        const clear = d - hitR;
        if (clear < minClear) minClear = clear;
        if (d < safeR + 16) {
          const w = (safeR + 16 - d) / (safeR + 16);
          score -= w * w * (t <= 6 ? 18 : 6);
        }
      }
    }

    for (let i = 0; i < preLasers.length; i++) {
      const l = preLasers[i];
      const lt = l.t + t;
      if (lt < l.warn - 6 || lt > l.warn + l.life) continue;
      const la = l.a + (lt > l.warn ? l.rot * (lt - l.warn) : 0);
      const ca = Math.cos(la), sa = Math.sin(la);
      const ddx = x - l.x, ddy = y - l.y;
      const along = ddx * ca + ddy * sa;
      if (along > -5) {
        const perp = Math.abs(-ddx * sa + ddy * ca);
        const hitW = l.w * 0.45 + hr;
        if (perp < hitW + 2) {
          if (lt > l.warn) {
            if (firstHitT < 0) firstHitT = t;
            score -= 120000 / (t * 0.5 + 0.5);
          } else {
            score -= 1200 / (t + 1);
          }
        } else if (perp < hitW + 20) {
          score -= ((hitW + 20 - perp) / 20) * 14;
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
        score -= 150000 / (t * 0.5 + 0.5);
      } else {
        const d = Math.sqrt(dist2);
        if (d < hitR + 18) {
          const w = (hitR + 18 - d) / (hitR + 18);
          score -= w * w * 22;
        }
      }
    }

    if (target && t === horizon) {
      const distX = Math.abs(x - target.x);
      score -= distX * 0.14;
      score -= Math.abs(y - prefY) * 0.08;
      if (x < 28) score -= (28 - x) * 0.25;
      if (x > WORLD_W - 28) score -= (x - (WORLD_W - 28)) * 0.25;
    }
  }

  if (firstHitT < 0 && minClear > 8 && items.length > 0) {
    let bestD = 1e9;
    for (const it of items) {
      const d = Math.hypot(x - it.x, y - it.y);
      if (d < bestD) bestD = d;
    }
    if (bestD < 70) score += (70 - bestD) * 0.04;
  }

  if (minClear < 1e8) score += Math.min(minClear, 28) * 0.35;
  return { score, firstHitT, minClear };
}

export function runTasMpcSolver(adapter, seed, maxTicks = 12000, opts = {}) {
  const horizon = opts.horizon ?? 14;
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
    const prefY = era === 0 ? WORLD_H - 22 : WORLD_H - 36;

    const preBullets = [];
    for (let i = 0; i < G.eb.length; i++) {
      const b = G.eb[i];
      if (Math.abs(b.x - p.x) > 120 || Math.abs(b.y - p.y) > 120) continue;
      const spd = b.acc ? Math.min(b.max, b.spd + b.acc * 5) : b.spd;
      preBullets.push({
        x: b.x, y: b.y,
        a: b.a, spd, turn: b.turn || 0,
        hitR: b.r * 0.8 + 1.6,
      });
    }
    const preLasers = [];
    for (let i = 0; i < G.lz.length; i++) {
      const l = G.lz[i];
      preLasers.push({ x: l.x, y: l.y, a: l.a, w: l.w, warn: l.warn, life: l.life, t: l.t, rot: l.rot });
    }
    const preEnemies = [];
    for (let i = 0; i < G.en.length; i++) {
      const e = G.en[i];
      if (e.dead || e.delay > 0) continue;
      if (Math.abs(e.x - p.x) > 140 || Math.abs(e.y - p.y) > 140) continue;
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
    const focusOpts = era >= 2 && nearThreat ? [0, 1] : [0];
    const activeLaser = era === 3 && p.laser;
    const speedMultLaser = activeLaser ? 0.55 : 1;

    let bestMask = BTN.FIRE;
    let bestScore = -1e18;
    let bestHitT = -1;

    for (const focus of focusOpts) {
      const spd = baseSpd * (focus ? 0.45 : 1) * speedMultLaser;
      for (let i = 0; i < DIRS.length; i++) {
        const d1 = DIRS[i];
        let dirBest = -1e18;
        let dirHitT = -1;
        const step2 = preBullets.length > 6 || preLasers.length > 0 ? 1 : 2;
        for (let j = 0; j < DIRS.length; j += step2) {
          const d2 = DIRS[j];
          const res = evalTrajectory(
            p.x, p.y,
            d1.dx, d1.dy, spd,
            d2.dx, d2.dy, spd,
            preBullets, preLasers, preEnemies,
            hr, minY, target, prefY, G.items, horizon
          );
          if (res.score > dirBest) {
            dirBest = res.score;
            dirHitT = res.firstHitT;
          }
        }
        const prevDir = adapter.prevMask & (BTN.LEFT | BTN.RIGHT | BTN.UP | BTN.DOWN);
        if (d1.mask === prevDir) dirBest += 0.3;

        if (dirBest > bestScore) {
          bestScore = dirBest;
          bestHitT = dirHitT;
          bestMask = d1.mask | BTN.FIRE | (focus ? BTN.FOCUS : 0);
        }
      }
    }

    if (useBombs && era >= 1 && p.inv <= 0 && bestHitT > 0 && bestHitT <= 7) {
      if (era === 3 && G.hstock > 0 && G.hyper <= 0) {
        bestMask |= (adapter.prevMask & BTN.HYPER) ? 0 : BTN.HYPER;
      } else if (G.bombs > 0 && G.bombT <= 0) {
        bestMask |= (adapter.prevMask & BTN.BOMB) ? 0 : BTN.BOMB;
      }
    }

    actions.push(bestMask);
    adapter.step(bestMask);
  }

  return { actions, summary: adapter.getStateSummary(), hash: adapter.stateHash() };
}
