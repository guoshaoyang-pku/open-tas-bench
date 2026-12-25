// Baseline vs Time-Dilation Bullet-Dodging Beam/DP TAS Solver for ext_js_time_loan
import {
  DEF,
  DIRS,
  PLAYER_R,
  SMALL,
  attachCloneableRngs,
  chooseTermCloneable,
  cloneGame,
  compressActions,
  createHeadlessGame,
  decodeDir,
  dueOf,
  enough,
  isLate,
  lastMoment,
  radiusOf,
  rng,
  stepCloneable,
} from "./adapter.mjs";

// Priority order for floor draft clauses (0-death + max score)
const TERM_PRIORITY = {
  chain: 100,
  compound: 90,
  punctual: 85,
  grace: 80,
  bounce: 70,
  cover: 60,
  reserve: 55,
  second: 88,
  parts: 92,
  switch: 75,
  inkasso: 65,
  sprint: 50,
  garden: 45,
};

function pickBestDraft(offers) {
  let bestIdx = 0;
  let bestVal = -1;
  for (let i = 0; i < offers.length; i++) {
    const v = TERM_PRIORITY[offers[i]] || 10;
    if (v > bestVal) {
      bestVal = v;
      bestIdx = i;
    }
  }
  return bestIdx;
}

// 1. Naive baseline: no movement, no borrow/throw
export function runBaselineNoop({ seed = 42, maxTicks = 25000 } = {}) {
  const t0 = performance.now();
  const g = attachCloneableRngs(createHeadlessGame({ seed }));
  const raw = [];
  while (g.phase !== "over" && g.phase !== "won" && g.tick < maxTicks) {
    if (g.phase === "draft") {
      chooseTermCloneable(g, 0);
      raw.push(["draft", 0]);
      continue;
    }
    raw.push({ dir: 0, hold: false });
    stepCloneable(g, [{ x: 0, y: 0, hold: false }]);
  }
  return {
    actions: compressActions(raw),
    game: g,
    elapsedMs: Math.round(performance.now() - t0),
  };
}

// 2. Deterministic port of upstream tools/bots.js "strong" policy
export function runBaselineStrongBot({ seed = 42, maxTicks = 25000 } = {}) {
  const t0 = performance.now();
  const g = attachCloneableRngs(createHeadlessGame({ seed }));
  const r = rng(seed * 97);
  const raw = [];
  let next = 0;
  let curDir = 0;
  let curHold = false;
  let rest = 1.5;

  const evalDir = (d) => {
    const p = g.players[0];
    const sp = 220;
    const slow = p.hold ? 0.35 : p.pay > 0 ? 2 : 1;
    let v = 0;
    for (const t of [0.12, 0.3, 0.51, 0.85]) {
      const x = Math.min(g.w - 12, Math.max(12, p.x + d[0] * sp * Math.min(t, 0.35)));
      const y = Math.min(g.h - 12, Math.max(12, p.y + d[1] * sp * Math.min(t, 0.35)));
      for (const b of g.bullets) {
        if (b.kind === "ours") continue;
        const q = Math.hypot(b.x + b.vx * t * slow - x, b.y + b.vy * t * slow - y);
        if (q < 34) v -= (34 - q) * (q < 15 ? 4 : 0.6);
      }
      for (const e of g.ents) {
        if (e.type === "tree" && Math.hypot(e.x - x, e.y - y) < e.r) v += 1.5;
        if (!e.foe) continue;
        const q = Math.hypot(e.x + (e.vx || 0) * t * slow - x, e.y + (e.vy || 0) * t * slow - y) - e.r;
        if (q < 45) v -= (45 - q) * (q < 12 ? 4 : 0.6);
        if ((e.type === "notary" || e.type === "cuckoo") && e.wind > 0.2) {
          const rx = x - e.x, ry = y - e.y;
          const side = Math.abs(rx * Math.sin(e.a) - ry * Math.cos(e.a));
          const ahead = rx * Math.cos(e.a) + ry * Math.sin(e.a);
          if (ahead > 0 && side < 24) v -= (24 - side) * 2;
        }
      }
      for (const b of g.balls) {
        if (b.by !== p.i && b.by !== undefined) {
          const q = Math.hypot(b.x + Math.cos(b.a) * b.v * t - x, b.y + Math.sin(b.a) * b.v * t - y);
          if (q < 50) v -= (50 - q) * 2;
        }
      }
    }
    const hy = g.h * 0.66;
    v -= (Math.abs(p.x + d[0] * 30 - g.w / 2) / g.w) * 9 + (Math.abs(p.y + d[1] * 30 - hy) / g.h) * 9;
    return v;
  };

  while (g.phase !== "over" && g.phase !== "won" && g.tick < maxTicks) {
    if (g.phase === "draft") {
      const idx = 0;
      chooseTermCloneable(g, idx);
      raw.push(["draft", idx]);
      continue;
    }
    const p = g.players[0];
    if (g.t >= next) {
      next = g.t + 0.09 * (0.7 + 0.6 * r());
      if (r() > 0.01) {
        let best = -Infinity;
        let bd = 0;
        for (let i = 0; i < DIRS.length; i++) {
          const v = evalDir(DIRS[i]);
          if (v > best) {
            best = v;
            bd = i;
          }
        }
        curDir = bd;
      } else {
        curDir = Math.floor(r() * DIRS.length);
      }
      if (p.gift || p.pay > 0) curHold = false;
      else if (!p.hold) {
        const foes = g.ents.filter((e) => (e.foe && !(e.age > 1e6)) || e.type === "egg").length;
        curHold = g.t > rest && foes > 0;
      } else {
        const lock = p.lock && !p.lock.rival && p.lock.type ? p.lock : null;
        const left = dueOf(g, p) - p.t;
        const R = radiusOf(p.years);
        const near = lock
          ? g.ents.filter((e) => e.foe && Math.hypot(e.x - lock.x, e.y - lock.y) < R).length
          : 0;
        if (left < lastMoment(g) - 0.04 && (p.lock || left < 0.12)) curHold = false;
        else if (lock && enough(lock, p.years) && near >= 4) curHold = false;
        if (!curHold) rest = g.t + 0.4;
      }
    }
    raw.push({ dir: curDir, hold: curHold });
    const [dx, dy] = decodeDir(curDir);
    stepCloneable(g, [{ x: dx, y: dy, hold: curHold }]);
  }

  return {
    actions: compressActions(raw),
    game: g,
    elapsedMs: Math.round(performance.now() - t0),
  };
}

// Fast local danger & tactical evaluation for Time-Dilation Beam/DP Solver
function evaluateSafety(g) {
  const p = g.players[0];
  let penalty = 0;
  let minThreat = 1e9;

  for (let i = 0; i < g.bullets.length; i++) {
    const b = g.bullets[i];
    if (b.kind === "ours") continue;
    const dx = b.x - p.x;
    const dy = b.y - p.y;
    const d = Math.hypot(dx, dy) - (b.r + PLAYER_R);
    if (d < minThreat) minThreat = d;
    if (d < 46) {
      const approach = -(dx * b.vx + dy * b.vy) / (Math.hypot(dx, dy) + 1e-4);
      const w = approach > 0 ? 1.5 : 0.6;
      if (d < 10) penalty += (10 - d) * 180 * w;
      else if (d < 24) penalty += (24 - d) * 35 * w;
      else penalty += (46 - d) * 4 * w;
    }
  }

  for (let i = 0; i < g.ents.length; i++) {
    const e = g.ents[i];
    if (!e.foe || e.type === "restorer") continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y) - (e.r * 0.8 + PLAYER_R);
    if (d < minThreat) minThreat = d;
    if (d < 54) {
      if (d < 12) penalty += (12 - d) * 200;
      else penalty += (54 - d) * 18;
    }
    if ((e.type === "notary" || e.type === "cuckoo") && e.wind > 0.15) {
      const rx = p.x - e.x;
      const ry = p.y - e.y;
      const ca = Math.cos(e.a);
      const sa = Math.sin(e.a);
      const ahead = rx * ca + ry * sa;
      const side = Math.abs(rx * sa - ry * ca);
      if (ahead > 0 && side < 30) {
        penalty += (30 - side) * (15 + 45 * e.wind);
      }
    }
  }

  for (let i = 0; i < g.balls.length; i++) {
    const b = g.balls[i];
    if (b.by !== "boss") continue;
    const d = Math.hypot(b.x - p.x, b.y - p.y) - (b.r + PLAYER_R);
    if (d < minThreat) minThreat = d;
    if (d < 65) penalty += (65 - d) * 32;
  }

  const wallMargin = 28;
  if (p.x < wallMargin) penalty += (wallMargin - p.x) * 3.5;
  if (p.x > g.w - wallMargin) penalty += (p.x - (g.w - wallMargin)) * 3.5;
  if (p.y < wallMargin) penalty += (wallMargin - p.y) * 3.5;
  if (p.y > g.h - wallMargin) penalty += (p.y - (g.h - wallMargin)) * 3.5;

  return { penalty, minThreat };
}

function scoreState(g, baseLives, baseScore, survivalOnly = false) {
  const p = g.players[0];
  if (p.dead || g.phase === "over") return -1e12;
  if (p.lives < baseLives) return -1e9 - (baseLives - p.lives) * 1e8;

  const { penalty, minThreat } = evaluateSafety(g);
  if (survivalOnly) {
    return -penalty * 5 + Math.min(minThreat, 120) * 6;
  }

  if (g.phase === "won") return 1e10 + g.score * 10 + p.lives * 50000;
  if (g.phase === "draft") return 1e8 + g.score * 10 + (g.hurtOnFloor ? 0 : 200000);

  let v = 0;
  v += (g.score - baseScore) * 14;
  v += g.rating * 600 + g.credit * 220;

  if (p.pay > 0) v -= 15000 + p.pay * 2000;
  if (p.fee > 0) v -= 4000;

  let foeCount = 0;
  let bossHp = 0;
  for (let i = 0; i < g.ents.length; i++) {
    const e = g.ents[i];
    if (e.foe) foeCount++;
    if (DEF[e.type]?.boss) bossHp += e.hp;
  }
  v -= foeCount * 220;
  v -= bossHp * 18;
  v += g.balls.filter((b) => b.by === 0).length * 280;

  if (p.hold) {
    const left = dueOf(g, p) - p.t;
    if (left < 0.08) v -= 25000;
    else if (p.lock) v += 160 + p.years * 3.5;
    else v -= 120;
    if (isLate(g, p) && p.lock && left > 0.1) v += 450;
  } else if (foeCount > 0 && p.pay <= 0 && !p.fee && !p.gift) {
    if (minThreat > 26) v -= 40;
  }

  const hy = g.h * 0.68;
  v -= Math.abs(p.x - g.w * 0.5) * 0.45 + Math.abs(p.y - hy) * 0.45;
  v -= penalty * 2.2;
  v += Math.min(minThreat, 80) * 1.2;

  return v;
}

function getHoldChoices(g) {
  const p = g.players[0];
  if (p.gift) {
    return p.t < 1.35 ? [true] : [false];
  }
  if (p.pay > 0 || p.fee > 0) return [false];

  const foes = g.ents.filter((e) => e.foe || e.type === "egg");
  if (!p.hold) {
    return foes.length > 0 ? [true, false] : [false];
  }

  const left = dueOf(g, p) - p.t;
  if (left <= 0.10) return [false];

  const bossBall = g.balls.find((b) => b.by === "boss");
  if (bossBall && p.years >= 20) return [false, true];

  const late = isLate(g, p);
  const lock = p.lock;
  if (late) {
    return lock ? [false, true] : [false];
  }
  if (p.years >= SMALL && lock) {
    const R = radiusOf(p.years);
    const near = g.ents.filter(
      (e) => (e.foe || e.type === "egg") && Math.hypot(e.x - lock.x, e.y - lock.y) < R
    ).length;
    if (
      near >= 4 ||
      (lock.type === "egg" && p.years >= DEF.egg.need) ||
      (lock.type && DEF[lock.type]?.boss && p.years >= 80)
    ) {
      return [true, false];
    }
  }
  return [true];
}

function candidateDirs(g, maxDirs = 8) {
  const p = g.players[0];
  const sp = 235 * (p.hold ? 0.88 : 1) * (p.pay > 0 ? 1.45 : 1);
  const dt = 0.08;
  const slow = p.hold ? 0.22 : p.pay > 0 ? 2.1 : 1;
  const scored = [];

  for (let d = 0; d < DIRS.length; d++) {
    const [dx, dy] = DIRS[d];
    const nx = Math.min(g.w - 12, Math.max(12, p.x + dx * sp * dt));
    const ny = Math.min(g.h - 12, Math.max(12, p.y + dy * sp * dt));
    let pen = 0;
    for (let i = 0; i < g.bullets.length; i++) {
      const b = g.bullets[i];
      if (b.kind === "ours") continue;
      const bx = b.x + b.vx * slow * dt;
      const by = b.y + b.vy * slow * dt;
      const q = Math.hypot(bx - nx, by - ny) - (b.r + PLAYER_R);
      if (q < 38) pen += (38 - q) * (q < 10 ? 120 : 12);
    }
    for (let i = 0; i < g.ents.length; i++) {
      const e = g.ents[i];
      if (!e.foe || e.type === "restorer") continue;
      const ex = e.x + (e.vx || 0) * slow * dt;
      const ey = e.y + (e.vy || 0) * slow * dt;
      const q = Math.hypot(ex - nx, ey - ny) - (e.r * 0.8 + PLAYER_R);
      if (q < 45) pen += (45 - q) * (q < 10 ? 120 : 10);
    }
    for (let i = 0; i < g.balls.length; i++) {
      const b = g.balls[i];
      if (b.by !== "boss") continue;
      const bx = b.x + Math.cos(b.a) * b.v * dt;
      const by = b.y + Math.sin(b.a) * b.v * dt;
      const q = Math.hypot(bx - nx, by - ny) - (b.r + PLAYER_R);
      if (q < 60) pen += (60 - q) * 35;
    }
    const wall = Math.min(nx - 12, g.w - 12 - nx, ny - 12, g.h - 12 - ny);
    if (wall < 20) pen += (20 - wall) * 4;
    scored.push({ d, pen });
  }

  scored.sort((a, b) => a.pen - b.pen);
  const out = [];
  for (let i = 0; i < Math.min(maxDirs, scored.length); i++) out.push(scored[i].d);
  if (!out.includes(0) && scored.find((s) => s.d === 0)?.pen < 200) out.push(0);
  return out;
}

function advanceMacro(g, dirIdx, hold, macroTicks) {
  const [dx, dy] = decodeDir(dirIdx);
  const inp = [{ x: dx, y: dy, hold }];
  for (let k = 0; k < macroTicks; k++) {
    if (g.phase !== "play") break;
    stepCloneable(g, inp);
  }
  return g;
}

function beamChooseMove(rootG, { macroTicks = 6, horizon = 3, beamWidth = 8, maxDirs = 8, survivalOnly = false } = {}) {
  const baseLives = rootG.players[0].lives;
  const baseScore = rootG.score;

  let beam = [{ g: cloneGame(rootG), firstDir: 0, firstHold: false, score: 0 }];

  for (let depth = 0; depth < horizon; depth++) {
    const next = [];
    for (let bi = 0; bi < beam.length; bi++) {
      const node = beam[bi];
      if (node.g.phase !== "play") {
        next.push(node);
        continue;
      }
      const holds = getHoldChoices(node.g);
      const dirs = candidateDirs(node.g, depth === 0 ? maxDirs : Math.min(5, maxDirs));
      for (const h of holds) {
        for (const d of dirs) {
          const ng = cloneGame(node.g);
          advanceMacro(ng, d, h, macroTicks);
          const sc = scoreState(ng, baseLives, baseScore, survivalOnly);
          next.push({
            g: ng,
            firstDir: depth === 0 ? d : node.firstDir,
            firstHold: depth === 0 ? h : node.firstHold,
            score: sc,
          });
        }
      }
    }
    next.sort((a, b) => b.score - a.score);
    beam = next.slice(0, beamWidth);
    if (beam.length === 0 || beam[0].g.players[0].lives < baseLives) break;
  }

  return beam[0] || { firstDir: 0, firstHold: false, score: -1e12, g: rootG };
}

// 3. Time-Dilation Bullet-Dodging Beam/DP TAS Solver with rollback safety valve
export function runTimeDilationBeamTAS({
  seed = 42,
  maxTicks = 25000,
  macroTicks = 6,
  horizon = 3,
  beamWidth = 8,
  maxDirs = 8,
} = {}) {
  const t0 = performance.now();
  let g = attachCloneableRngs(createHeadlessGame({ seed }));
  let raw = [];
  const checkpoints = [];
  let rollbacks = 0;
  let survivalBoostTicks = 0;

  while (g.phase !== "over" && g.phase !== "won" && g.tick < maxTicks) {
    if (g.phase === "draft") {
      const idx = pickBestDraft(g.offers);
      chooseTermCloneable(g, idx);
      raw.push(["draft", idx]);
      checkpoints.length = 0;
      continue;
    }

    if (g.tick % 24 === 0) {
      checkpoints.push({ g: cloneGame(g), rawLen: raw.length, tick: g.tick });
      if (checkpoints.length > 10) checkpoints.shift();
    }

    const opts =
      survivalBoostTicks > 0
        ? { macroTicks: 5, horizon: 4, beamWidth: 16, maxDirs: 12, survivalOnly: true }
        : { macroTicks, horizon, beamWidth, maxDirs, survivalOnly: false };

    const best = beamChooseMove(g, opts);
    const prevLives = g.players[0].lives;

    const [dx, dy] = decodeDir(best.firstDir);
    const inp = [{ x: dx, y: dy, hold: best.firstHold }];
    const stepLen = opts.macroTicks;
    for (let k = 0; k < stepLen; k++) {
      if (g.phase !== "play" || g.tick >= maxTicks) break;
      raw.push({ dir: best.firstDir, hold: best.firstHold });
      stepCloneable(g, inp);
    }
    if (survivalBoostTicks > 0) survivalBoostTicks -= stepLen;

    if (g.players[0].lives < prevLives && checkpoints.length >= 2 && rollbacks < 120) {
      rollbacks++;
      const cp = checkpoints.length >= 3 ? checkpoints[checkpoints.length - 3] : checkpoints[0];
      checkpoints.length = Math.max(1, checkpoints.indexOf(cp));
      g = cloneGame(cp.g);
      raw = raw.slice(0, cp.rawLen);
      survivalBoostTicks = 120;
    }
  }

  return {
    actions: compressActions(raw),
    game: g,
    rollbacks,
    elapsedMs: Math.round(performance.now() - t0),
  };
}
