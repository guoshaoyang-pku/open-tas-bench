// Solvers for ext_js_jsidleshmup (vihithr/JSIdleShmup, pure bitECS core)
// - baseline_idle: hold action 0 (auto-fire only, no movement)
// - baseline_sweep: move up into 3x zone then horizontal patrol (no dodging)
// - tas_zero_death_clear: rolling-horizon MPC / beam dodge + targeting + power-up + dash

import {
  createEnv,
  DT,
  ACT_LEFT,
  ACT_RIGHT,
  ACT_UP,
  ACT_DOWN,
  ACT_FOCUS,
  ACT_DASH,
} from "./adapter.mjs";

const W = 800;
const H = 600;
const SAFE_Y_MAX = H * 0.78 - 10; // 458, safely above 468px 3x-mult / drain boundary

const DIRS = [
  { mask: 0, dx: 0, dy: 0 },
  { mask: ACT_LEFT, dx: -1, dy: 0 },
  { mask: ACT_RIGHT, dx: 1, dy: 0 },
  { mask: ACT_UP, dx: 0, dy: -1 },
  { mask: ACT_DOWN, dx: 0, dy: 1 },
  { mask: ACT_LEFT | ACT_UP, dx: -Math.SQRT1_2, dy: -Math.SQRT1_2 },
  { mask: ACT_RIGHT | ACT_UP, dx: Math.SQRT1_2, dy: -Math.SQRT1_2 },
  { mask: ACT_LEFT | ACT_DOWN, dx: -Math.SQRT1_2, dy: Math.SQRT1_2 },
  { mask: ACT_RIGHT | ACT_DOWN, dx: Math.SQRT1_2, dy: Math.SQRT1_2 },
];

function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}

function segCircleDist2(x0, y0, x1, y1, cx, cy) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((cx - x0) * dx + (cy - y0) * dy) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const px = x0 + dx * t - cx;
  const py = y0 + dy * t - cy;
  return px * px + py * py;
}

// Exact player movement matching game.js updatePlayer (when axis != 0)
function movePlayer(x, y, dir, focus, dashing) {
  if (dir.mask === 0) return [x, y];
  const speed = (focus ? 165 : 330) * (dashing ? 3.2 : 1);
  const tx = x + dir.dx * 100;
  const ty = y + dir.dy * 100;
  const dx = clamp(tx - x, -speed * DT, speed * DT);
  const dy = clamp(ty - y, -speed * DT, speed * DT);
  return [clamp(x + dx, 16, W - 16), clamp(y + dy, 16, H - 16)];
}

export function solveBaselineIdle({ seed = 42, targetStages = 1, maxTicks = 4500 } = {}) {
  const t0 = Date.now();
  const env = createEnv({ seed, targetStages });
  const actions = [];
  for (let i = 0; i < maxTicks && !env.isDone(); i++) {
    actions.push(0);
    env.step(0);
  }
  return { actions, state: env.getState(), solve_ms: Date.now() - t0 };
}

export function solveBaselineSweep({ seed = 42, targetStages = 1, maxTicks = 4500 } = {}) {
  const t0 = Date.now();
  const env = createEnv({ seed, targetStages });
  const actions = [];
  for (let i = 0; i < maxTicks && !env.isDone(); i++) {
    let act = 0;
    if (i < 16) act = ACT_UP; // climb out of bottom drain zone
    else act = Math.floor((i - 16) / 60) % 2 === 0 ? ACT_LEFT : ACT_RIGHT;
    actions.push(act);
    env.step(act);
  }
  return { actions, state: env.getState(), solve_ms: Date.now() - t0 };
}

function chooseStrategicTarget(state) {
  const p = state.player;
  // 1) Aggressively collect power-up items while power < 8
  if (state.power < 8 && state.items.length > 0) {
    let bestItem = null;
    let bestScore = Infinity;
    for (const it of state.items) {
      if (it.y < 60 || it.y > SAFE_Y_MAX + 25) continue;
      const d = Math.hypot(it.x - p.x, it.y - p.y);
      if (d < bestScore) {
        bestScore = d;
        bestItem = it;
      }
    }
    if (bestItem && bestScore < 650) {
      return {
        x: clamp(bestItem.x, 36, W - 36),
        y: clamp(bestItem.y, 180, SAFE_Y_MAX - 6),
        isBoss: false,
        isItem: true,
      };
    }
  }

  // 2) Boss tracking: stay directly beneath the boss at y=360 so focused needles all connect
  const boss = state.enemies.find((e) => e.boss);
  if (boss) {
    return {
      x: clamp(boss.x, 60, W - 60),
      y: 345,
      isBoss: true,
      isItem: false,
    };
  }

  // 3) Highest-value enemy target weighted by score, HP, proximity, and screen presence
  let bestEnemy = null;
  let bestVal = -Infinity;
  for (const e of state.enemies) {
    if (e.y < -20 || e.y > 410) continue;
    const dx = Math.abs(e.x - p.x);
    const val = e.score * 1.1 + e.hp * 26 + (e.y > 60 ? 100 : 0) - dx * 0.9;
    if (val > bestVal) {
      bestVal = val;
      bestEnemy = e;
    }
  }
  if (bestEnemy) {
    const ty = clamp(bestEnemy.y + 240, 340, SAFE_Y_MAX - 10);
    return { x: clamp(bestEnemy.x, 48, W - 48), y: ty, isBoss: false, isItem: false };
  }

  return { x: W / 2, y: 405, isBoss: false, isItem: false };
}

function evaluateTrajectory(p0, bullets, enemies, target, dir1, focus1, dir2, focus2, dash1, invuln0, horizon) {
  const step1 = 8;
  let x = p0.x;
  let y = p0.y;
  let invuln = invuln0;
  let dashTimer = p0.dash;
  if (dash1 && p0.dashCd <= 0) {
    dashTimer = 0.16;
    invuln = Math.max(invuln, 0.25);
  }

  const pr = p0.r;
  let hitRisk = 0;
  let minClear = 999;
  let grazeBonus = 0;
  let wallPen = 0;
  let enemyMuzzlePen = 0;
  let bottomPen = 0;

  for (let k = 1; k <= horizon; k++) {
    const dir = k <= step1 ? dir1 : dir2;
    const focus = k <= step1 ? focus1 : focus2;
    const activeDash = dashTimer > 0;
    [x, y] = movePlayer(x, y, dir, focus, activeDash);
    if (dashTimer > 0) dashTimer -= DT;
    if (invuln > 0) invuln -= DT;

    if (x < 30) wallPen += (30 - x) * 0.35;
    if (x > W - 30) wallPen += (x - (W - 30)) * 0.35;
    if (y < 180) wallPen += (180 - y) * 0.2;
    if (y > SAFE_Y_MAX) bottomPen += (y - SAFE_Y_MAX) * 32;
    if (y > H * 0.78) bottomPen += 500;

    const t0 = (k - 1) * DT;
    const t1 = k * DT;
    if (invuln <= 0) {
      for (let i = 0; i < bullets.length; i++) {
        const b = bullets[i];
        const bx0 = b.x + b.vx * t0;
        const by0 = b.y + b.vy * t0;
        if (bx0 < -40 || bx0 > W + 40 || by0 < -40 || by0 > H + 40) continue;
        const maxMove = Math.abs(b.vx) * DT + Math.abs(b.vy) * DT + 36;
        if (Math.abs(bx0 - x) > maxMove || Math.abs(by0 - y) > maxMove) continue;
        const bx1 = b.x + b.vx * t1;
        const by1 = b.y + b.vy * t1;
        const d = Math.sqrt(segCircleDist2(bx0, by0, bx1, by1, x, y));
        const clear = d - (b.r + pr);
        if (clear < minClear) minClear = clear;
        if (clear <= 0.6) {
          hitRisk += 100000 * (horizon - k + 2);
        } else if (clear < 7.5) {
          hitRisk += (7.5 - clear) * (7.5 - clear) * 16;
        } else if (clear < 16) {
          hitRisk += (16 - clear) * 1.1;
        } else if (d < 34) {
          grazeBonus += 0.3;
        }
      }
    }

    // Light muzzle penalty only for very close enemies (do not repel from boss X lane)
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.y < 0 || e.y > H) continue;
      const d = Math.hypot(x - e.x, y - e.y);
      const rSafe = e.boss ? 90 : 48;
      if (d < rSafe) enemyMuzzlePen += (rSafe - d) * 3.5;
    }
  }

  const distX = Math.abs(x - target.x);
  const distY = Math.abs(y - target.y);
  const wX = target.isBoss ? 4.8 : target.isItem ? 5.2 : 2.6;
  const wY = target.isItem ? 3.2 : 0.65;
  const alignCost = distX * wX + distY * wY;
  const focusReward = target.isBoss && focus1 && distX < 38 ? 30 : 0;
  const dashCost = dash1 ? 30 : 0;
  const clearBonus = Math.min(minClear, 22) * 0.9;

  return (
    -hitRisk -
    bottomPen -
    wallPen -
    enemyMuzzlePen -
    alignCost -
    dashCost +
    clearBonus +
    grazeBonus +
    focusReward
  );
}

export function solveTasZeroDeath({ seed = 42, targetStages = 1, maxTicks = 4800 } = {}) {
  const t0 = Date.now();
  const env = createEnv({ seed, targetStages });
  const actions = [];
  const horizon = 26;

  const seg1Modes = [];
  for (const d of DIRS) {
    seg1Modes.push({ dir: d, focus: false });
    if (d.mask !== 0) seg1Modes.push({ dir: d, focus: true });
  }
  const seg2Dirs = [DIRS[0], DIRS[1], DIRS[2], DIRS[3], DIRS[4], DIRS[5], DIRS[6]];

  for (let tick = 0; tick < maxTicks && !env.isDone(); tick++) {
    const st = env.getState();
    const p = st.player;
    const target = chooseStrategicTarget(st);

    const margin = 360;
    const nearBullets = [];
    for (let i = 0; i < st.bullets.length; i++) {
      const b = st.bullets[i];
      if (Math.abs(b.x - p.x) < margin && Math.abs(b.y - p.y) < margin) {
        nearBullets.push(b);
      }
    }

    let bestScore = -Infinity;
    let bestAct = 0;

    for (let m1 = 0; m1 < seg1Modes.length; m1++) {
      const mode1 = seg1Modes[m1];
      let modeBest = -Infinity;
      for (let d2 = 0; d2 < seg2Dirs.length; d2++) {
        const sc = evaluateTrajectory(
          p,
          nearBullets,
          st.enemies,
          target,
          mode1.dir,
          mode1.focus,
          seg2Dirs[d2],
          false,
          false,
          p.invuln,
          horizon
        );
        if (sc > modeBest) modeBest = sc;
      }
      if (modeBest > bestScore) {
        bestScore = modeBest;
        bestAct = mode1.dir.mask | (mode1.focus ? ACT_FOCUS : 0);
      }
    }

    if (bestScore < -50000 && p.dashCd <= 0) {
      let bestDashScore = -Infinity;
      let bestDashAct = ACT_DASH;
      for (const d1 of DIRS) {
        const sc = evaluateTrajectory(
          p,
          nearBullets,
          st.enemies,
          target,
          d1,
          false,
          DIRS[0],
          false,
          true,
          p.invuln,
          horizon
        );
        if (sc > bestDashScore) {
          bestDashScore = sc;
          bestDashAct = d1.mask | ACT_DASH;
        }
      }
      bestAct = bestDashAct;
    }

    actions.push(bestAct);
    env.step(bestAct);
  }

  return {
    actions,
    state: env.getState(),
    solve_ms: Date.now() - t0,
  };
}
