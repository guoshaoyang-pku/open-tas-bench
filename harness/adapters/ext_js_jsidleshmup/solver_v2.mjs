// Multi-stage zero-death TAS solver v2 for ext_js_jsidleshmup (vihithr/JSIdleShmup, pure bitECS core)
// Key verified mechanics from game.js / enemies.js / systems.js / stages.js:
//  - SH.STAGE_SCRIPTS defines 5 stages (duration 30/34/38/42/46s, boss HP 260/325/390/455/520).
//  - Unfocused fire is 160 DPS at power 8 (8 needles / 0.05s) vs Focused 100 DPS (7 needles / 0.07s).
//  - Stage clears do NOT clear bullets; ambient stream spawns up to 60 enemies.
//  - Spinners (type=4) emit ~45 bullets/s each; suppressing spinners prevents 2,000+ bullet snowballs.
//  - Dash (Space) gives 0.16s at 3.2x speed + 0.25s invuln (1.6s cooldown).
//  - Exact bullet-lifetime culling (B.life[id]) and exact segment-circle collision matching collision.js.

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
const SAFE_Y_MAX = H * 0.78 - 10; // 458, strictly above 468px 3x-mult / drain boundary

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

const SEG1_MODES = [];
for (const d of DIRS) SEG1_MODES.push({ dir: d, focus: false });
for (const d of DIRS) if (d.mask !== 0) SEG1_MODES.push({ dir: d, focus: true });

// SH.ENEMY_LIST: drifter:0, weaver:1, orbiter:2, sniper:3, spinner:4, tank:5, bomber:6, boss:7
const TYPE_THREAT_BONUS = [0, 80, 380, 260, 1200, 600, 180, 5000];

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

function movePlayer(x, y, dir, focus, dashing) {
  if (dir.mask === 0) return [x, y];
  const speed = (focus ? 165 : 330) * (dashing ? 3.2 : 1);
  const dx = clamp(dir.dx * 100, -speed * DT, speed * DT);
  const dy = clamp(dir.dy * 100, -speed * DT, speed * DT);
  return [clamp(x + dx, 16, W - 16), clamp(y + dy, 16, H - 16)];
}

function chooseTarget(p, power, enemies, items, enemyBulletCount, cfg) {
  let boss = null;
  let bestSpinner = null;
  let bestSpinScore = -Infinity;

  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (e.boss) boss = e;
    if (e.type === 4 && e.y > 0 && e.y < 380) {
      const sc = 400 - Math.abs(e.x - p.x) + e.y * 0.4;
      if (sc > bestSpinScore) {
        bestSpinScore = sc;
        bestSpinner = e;
      }
    }
  }

  // Emergency spinner suppression when bullet count is high (prevents 2,000+ bullet snowballs)
  if (bestSpinner && enemyBulletCount > cfg.spinnerThresh) {
    return {
      x: clamp(bestSpinner.x, 48, W - 48),
      y: clamp(bestSpinner.y + 180, 260, SAFE_Y_MAX - 16),
      isBoss: false,
      isItem: false,
    };
  }

  // Power-up collection early while power < 8
  if (power < 8 && items.length > 0 && (!boss || power < 6)) {
    let bestItem = null;
    let bestDist = Infinity;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.y < 80 || it.y > SAFE_Y_MAX + 20) continue;
      const d = Math.hypot(it.x - p.x, it.y - p.y);
      if (d < bestDist) {
        bestDist = d;
        bestItem = it;
      }
    }
    if (bestItem && bestDist < 520) {
      return {
        x: clamp(bestItem.x, 36, W - 36),
        y: clamp(bestItem.y, 175, SAFE_Y_MAX - 8),
        isBoss: false,
        isItem: true,
      };
    }
  }

  // Boss rush: stay under boss for unfocused 160-DPS needle barrage
  if (boss) {
    const ty = boss.y < 100 ? cfg.bossTargetY : clamp(boss.y + cfg.bossOffsetY, 240, 390);
    return {
      x: clamp(boss.x, 56, W - 56),
      y: ty,
      isBoss: true,
      isItem: false,
    };
  }

  // Priority kill: spinner > tank > orbiter > sniper > bomber > weaver > drifter
  let bestEnemy = null;
  let bestVal = -Infinity;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (e.y < -10 || e.y > 400) continue;
    const dx = Math.abs(e.x - p.x);
    const threat = TYPE_THREAT_BONUS[e.type] || 0;
    const val = threat + e.score * 0.8 + (e.y > 40 ? 120 : 0) - dx * 0.9;
    if (val > bestVal) {
      bestVal = val;
      bestEnemy = e;
    }
  }
  if (bestEnemy) {
    return {
      x: clamp(bestEnemy.x, 48, W - 48),
      y: clamp(bestEnemy.y + 195, 260, SAFE_Y_MAX - 16),
      isBoss: false,
      isItem: false,
    };
  }

  return { x: W / 2, y: 360, isBoss: false, isItem: false };
}

function evalTraj(p0, bullets, enemies, target, dir1, focus1, dir2, focus2, dash1, step1, horizon, cfg) {
  let x = p0.x;
  let y = p0.y;
  let invuln = p0.invuln;
  let dashTimer = p0.dash;
  if (dash1 && p0.dashCd <= 0) {
    dashTimer = 0.16;
    invuln = Math.max(invuln, 0.25);
  }

  const pr = p0.r;
  let hitRisk = 0;
  let firstHitTick = 999;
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

    if (x < 30) wallPen += (30 - x) * 0.4;
    if (x > W - 30) wallPen += (x - (W - 30)) * 0.4;
    if (y < 165) wallPen += (165 - y) * 0.3;
    if (y > SAFE_Y_MAX) bottomPen += (y - SAFE_Y_MAX) * 28;
    if (y > H * 0.78) bottomPen += 450;

    const t0 = (k - 1) * DT;
    const t1 = k * DT;
    if (invuln <= 0) {
      for (let i = 0; i < bullets.length; i++) {
        const b = bullets[i];
        if (t0 >= b.life) continue;
        const bx0 = b.x + b.vx * t0;
        const by0 = b.y + b.vy * t0;
        const bx1 = b.x + b.vx * t1;
        const by1 = b.y + b.vy * t1;
        if (bx1 < -30 || bx1 > W + 30 || by1 < -30 || by1 > H + 30) continue;
        const maxDx = Math.abs(b.vx) * DT + 40;
        const maxDy = Math.abs(b.vy) * DT + 40;
        if (Math.abs(bx0 - x) > maxDx || Math.abs(by0 - y) > maxDy) continue;

        const d2 = segCircleDist2(bx0, by0, bx1, by1, x, y);
        const rr = b.r + pr;
        const clear = Math.sqrt(d2) - rr;
        if (clear < minClear) minClear = clear;
        if (clear <= 0.4) {
          if (k < firstHitTick) firstHitTick = k;
          hitRisk += 100000 * (horizon - k + 2);
        } else if (clear < 6.5) {
          hitRisk += (6.5 - clear) * (6.5 - clear) * 14;
        } else if (clear < 14) {
          hitRisk += (14 - clear) * 0.75;
        } else if (d2 < 34 * 34) {
          grazeBonus += 0.12;
        }
      }
    }

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.y < 0 || e.y > H) continue;
      const d = Math.hypot(x - e.x, y - e.y);
      const rSafe = e.boss ? 85 : 44;
      if (d < rSafe) enemyMuzzlePen += (rSafe - d) * 3.0;
    }
  }

  const distX = Math.abs(x - target.x);
  const distY = Math.abs(y - target.y);
  const wX = target.isBoss ? cfg.wXBoss : target.isItem ? 6.0 : 5.2;
  const wY = target.isBoss ? cfg.wYBoss : target.isItem ? 3.8 : 1.5;
  const alignCost = distX * wX + distY * wY;
  const focusPen = focus1 ? 18 : 0;
  const dashCost = dash1 ? 25 : 0;
  const clearBonus = Math.min(minClear, 18) * 0.6;

  return {
    score:
      -hitRisk -
      bottomPen -
      wallPen -
      enemyMuzzlePen -
      alignCost -
      focusPen -
      dashCost +
      clearBonus +
      grazeBonus,
    firstHitTick,
  };
}

export function solveTasV2({
  seed = 42,
  targetStages = 5,
  maxTicks = 26000,
  horizon = 26,
  step1Default = 6,
  bossTargetY = 290,
  bossOffsetY = 170,
  wXBoss = 11.0,
  wYBoss = 3.2,
  spinnerThresh = 450,
  progressEvery = 0,
  stopOnFirstDeath = false,
} = {}) {
  const t0 = Date.now();
  const cfg = { bossTargetY, bossOffsetY, wXBoss, wYBoss, spinnerThresh };
  const env = createEnv({ seed, targetStages });
  const game = env.game;
  const C = game.world.components;
  const P = C.Position, V = C.Velocity, B = C.Bullet, E = C.Enemy, CI = C.Circle;

  const actions = [];
  const splits = [];
  const deathLog = [];
  let maxEnemyBullets = 0;

  const prevOnClear = game.onStageClear.bind(game);
  let clearedCount = 0;
  game.onStageClear = function () {
    clearedCount++;
    prevOnClear();
    splits.push({
      stage_cleared: clearedCount,
      tick: actions.length,
      score: Math.round(game.score),
      deaths: game.hits,
      power: game.player.power,
      graze: game.player.graze,
      max_bullets: maxEnemyBullets,
      bottom_time_s: Number(game.bottomTime.toFixed(3)),
    });
  };

  for (let tick = 0; tick < maxTicks && !env.isDone(); tick++) {
    const p = game.player;
    const enemies = [];
    for (const id of game.enemyIds) {
      if (E.dead[id]) continue;
      enemies.push({
        type: E.type[id],
        x: P.x[id],
        y: P.y[id],
        hp: E.hp[id],
        boss: E.boss[id] === 1,
        score: E.score[id],
      });
    }
    const items = [];
    if (p.power < 8) {
      for (const id of game.itemIds) {
        items.push({ x: P.x[id], y: P.y[id] });
      }
    }

    const margin = 300;
    const nearBullets = [];
    let enemyBulletCount = 0;
    for (const id of game.bulletIds) {
      if (B.dead[id] || B.friendly[id]) continue;
      enemyBulletCount++;
      const bx = P.x[id], by = P.y[id];
      const dx = Math.abs(bx - p.x), dy = Math.abs(by - p.y);
      if (dx < margin && dy < margin) {
        nearBullets.push({
          x: bx,
          y: by,
          vx: V.x[id],
          vy: V.y[id],
          r: CI.r[id],
          life: B.life[id],
        });
      }
    }
    if (enemyBulletCount > maxEnemyBullets) maxEnemyBullets = enemyBulletCount;

    const target = chooseTarget(p, p.power, enemies, items, enemyBulletCount, cfg);

    let bestScore = -Infinity;
    let bestAct = 0;
    let bestFirstHit = 0;

    for (let m1 = 0; m1 < SEG1_MODES.length; m1++) {
      const mode1 = SEG1_MODES[m1];
      let modeBest = -Infinity;
      let modeHit = 0;
      for (let d2 = 0; d2 < DIRS.length; d2++) {
        const res = evalTraj(p, nearBullets, enemies, target, mode1.dir, mode1.focus, DIRS[d2], false, false, step1Default, horizon, cfg);
        if (res.score > modeBest) {
          modeBest = res.score;
          modeHit = res.firstHitTick;
        }
      }
      if (modeBest > bestScore) {
        bestScore = modeBest;
        bestAct = mode1.dir.mask | (mode1.focus ? ACT_FOCUS : 0);
        bestFirstHit = modeHit;
      }
    }

    if (bestScore < -50000) {
      for (const s1 of [3, 10]) {
        for (let m1 = 0; m1 < SEG1_MODES.length; m1++) {
          const mode1 = SEG1_MODES[m1];
          for (let d2 = 0; d2 < DIRS.length; d2++) {
            const res = evalTraj(p, nearBullets, enemies, target, mode1.dir, mode1.focus, DIRS[d2], false, false, s1, horizon, cfg);
            if (res.score > bestScore) {
              bestScore = res.score;
              bestAct = mode1.dir.mask | (mode1.focus ? ACT_FOCUS : 0);
              bestFirstHit = res.firstHitTick;
            }
          }
        }
        if (bestScore >= -50000) break;
      }
    }

    if (bestScore < -50000 && p.dashCd <= 0 && bestFirstHit <= 18) {
      let bestDashScore = -Infinity;
      let bestDashAct = ACT_DASH;
      for (let d1 = 0; d1 < DIRS.length; d1++) {
        for (let d2 = 0; d2 < DIRS.length; d2++) {
          const res = evalTraj(p, nearBullets, enemies, target, DIRS[d1], false, DIRS[d2], false, true, 10, horizon, cfg);
          if (res.score > bestDashScore) {
            bestDashScore = res.score;
            bestDashAct = DIRS[d1].mask | ACT_DASH;
          }
        }
      }
      if (bestDashScore > bestScore) {
        bestScore = bestDashScore;
        bestAct = bestDashAct;
      }
    }

    const hitsBefore = game.hits;
    actions.push(bestAct);
    env.step(bestAct);
    if (game.hits > hitsBefore) {
      deathLog.push({
        tick: tick + 1,
        stage: game.director.stage,
        stagesCleared: clearedCount,
        bullets: enemyBulletCount,
        dashCd: Number(game.player.dashCd.toFixed(3)),
        px: Number(game.player.x.toFixed(1)),
        py: Number(game.player.y.toFixed(1)),
        bestScore: Math.round(bestScore),
        bestFirstHit,
      });
      if (stopOnFirstDeath) break;
    }

    if (progressEvery > 0 && (tick + 1) % progressEvery === 0) {
      let bossHp = 0;
      for (const e of enemies) if (e.boss) bossHp = e.hp;
      console.error(
        `[s${seed} t=${tick + 1}] st=${game.director.stage} clr=${clearedCount} sc=${Math.round(game.score)} d=${game.hits} pw=${game.player.power} gr=${game.player.graze} curB=${enemyBulletCount} maxB=${maxEnemyBullets} bossHp=${Math.round(bossHp)}`
      );
    }
  }

  return {
    actions,
    state: env.getState(),
    splits,
    deathLog,
    solve_ms: Date.now() - t0,
  };
}
