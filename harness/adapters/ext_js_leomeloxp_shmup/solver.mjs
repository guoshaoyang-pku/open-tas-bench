import {
  ShmupSession,
  WIDTH,
  HEIGHT,
  ACT_LEFT,
  ACT_RIGHT,
  ACT_UP,
  ACT_DOWN,
  ACT_FIRE,
  DT_SEC,
} from "./adapter.mjs";

const MOVE_DIRS = [
  0,
  ACT_LEFT,
  ACT_RIGHT,
  ACT_UP,
  ACT_DOWN,
  ACT_LEFT | ACT_UP,
  ACT_RIGHT | ACT_UP,
  ACT_LEFT | ACT_DOWN,
  ACT_RIGHT | ACT_DOWN,
];

function dirVec(mask) {
  let vx = 0;
  let vy = 0;
  if (mask & ACT_LEFT) vx -= 300;
  if (mask & ACT_RIGHT) vx += 300;
  if (mask & ACT_UP) vy -= 300;
  if (mask & ACT_DOWN) vy += 300;
  return { vx, vy };
}

export function solveBaselineIdleShoot(seed = 42, maxTicks = 18000) {
  const s = new ShmupSession(seed);
  const actions = [];
  for (let t = 0; t < maxTicks && !s.done; t++) {
    const a = ACT_FIRE;
    actions.push(a);
    s.step(a);
  }
  return { actions, snapshot: s.getSnapshot(), determinism_hash: s.hashState() };
}

export function solveBaselineSweepShoot(seed = 42, maxTicks = 18000) {
  const s = new ShmupSession(seed);
  const actions = [];
  let dir = ACT_RIGHT;
  for (let t = 0; t < maxTicks && !s.done; t++) {
    if (s.state.player.x > WIDTH - 60) dir = ACT_LEFT;
    else if (s.state.player.x < 60) dir = ACT_RIGHT;
    const a = dir | ACT_FIRE;
    actions.push(a);
    s.step(a);
  }
  return { actions, snapshot: s.getSnapshot(), determinism_hash: s.hashState() };
}

function minClearanceAt(state, px, py, lookaheadSec = 0) {
  // Player hitbox: 20x20 centered at (px, py - 5)
  const pMinX = px - 10;
  const pMaxX = px + 10;
  const pMinY = py - 15;
  const pMaxY = py + 5;

  let minD = 9999;

  const checkGroup = (pool, pad = 2) => {
    if (pool.destroyed) return;
    for (const e of pool.children) {
      if (!e.alive || !e.exists || !e.body) continue;
      const ex = e.x + e.body.velocity.x * lookaheadSec;
      const ey = e.y + e.body.velocity.y * lookaheadSec;
      const hw = e.body.width * 0.5 + pad;
      const hh = e.body.height * 0.5 + pad;
      const eMinX = ex - hw + e.body.offset.x;
      const eMaxX = ex + hw + e.body.offset.x;
      const eMinY = ey - hh + e.body.offset.y;
      const eMaxY = ey + hh + e.body.offset.y;
      const dx = Math.max(0, eMinX - pMaxX, pMinX - eMaxX);
      const dy = Math.max(0, eMinY - pMaxY, pMinY - eMaxY);
      const d = Math.hypot(dx, dy);
      if (d < minD) minD = d;
    }
  };

  checkGroup(state.enemyBulletPool, 5);
  checkGroup(state.enemyPool, 4);
  checkGroup(state.shooterPool, 5);
  if (!state.bossApproaching && state.boss.alive && !state.bossPool.destroyed) {
    checkGroup(state.bossPool, 8);
  }
  return minD;
}

function pickTarget(state) {
  const px = state.player.x;
  const py = state.player.y;

  // Priority 1: Power-up when weaponLevel < 5
  if (state.weaponLevel < 5 && !state.powerUpPool.destroyed) {
    let bestP = null;
    let bestDist = Infinity;
    for (const p of state.powerUpPool.children) {
      if (!p.alive || !p.exists) continue;
      // Skip powerups already near bottom if unreachable
      if (p.y > HEIGHT - 20) continue;
      const d = Math.hypot(p.x - px, p.y - py);
      if (d < bestDist && minClearanceAt(state, p.x, p.y, 0.05) > 22) {
        bestDist = d;
        bestP = p;
      }
    }
    if (bestP) return { x: bestP.x, y: Math.min(HEIGHT - 40, bestP.y + 10), kind: "powerup" };
  }

  // Priority 2: Boss when alive and vulnerable
  if (state.boss.alive && !state.bossPool.destroyed && !state.bossApproaching) {
    // At high weaponLevel, stay slightly closer under boss for huge multi-bullet spread hits
    const desiredY = state.weaponLevel >= 3 ? Math.min(HEIGHT - 60, state.boss.y + 150) : HEIGHT - 90;
    const predictX = Math.max(
      60,
      Math.min(WIDTH - 60, state.boss.x + state.boss.body.velocity.x * 0.12)
    );
    return { x: predictX, y: desiredY, kind: "boss" };
  }

  // Priority 3: Shooters (whiteEnemy: 400 pts, 50% power-up drop!)
  if (!state.shooterPool.destroyed) {
    let best = null;
    let bestScore = -Infinity;
    for (const e of state.shooterPool.children) {
      if (!e.alive || !e.exists) continue;
      const s = 500 + e.y * 0.8 - Math.abs(e.x - px) * 0.9;
      if (s > bestScore) {
        bestScore = s;
        best = e;
      }
    }
    if (best) {
      const targetY = Math.max(320, Math.min(HEIGHT - 60, best.y + 220));
      return { x: best.x, y: targetY, kind: "shooter" };
    }
  }

  // Priority 4: Green enemies (100 pts, 30% power-up drop)
  if (!state.enemyPool.destroyed) {
    let best = null;
    let bestScore = -Infinity;
    for (const e of state.enemyPool.children) {
      if (!e.alive || !e.exists) continue;
      const s = 200 + e.y * 0.6 - Math.abs(e.x - px) * 0.8;
      if (s > bestScore) {
        bestScore = s;
        best = e;
      }
    }
    if (best) {
      const targetY = Math.max(360, Math.min(HEIGHT - 60, best.y + 200));
      return { x: best.x, y: targetY, kind: "enemy" };
    }
  }

  // Default: hover centered lower-middle waiting for spawns
  return { x: WIDTH * 0.5, y: HEIGHT - 90, kind: "idle" };
}

function scoreCandidateAction(state, mask, target) {
  const { vx, vy } = dirVec(mask);
  const dtStep = DT_SEC * 3;
  const nx = Math.max(10, Math.min(WIDTH - 10, state.player.x + vx * dtStep));
  const ny = Math.max(15, Math.min(HEIGHT - 5, state.player.y + vy * dtStep));

  const c0 = minClearanceAt(state, nx, ny, 0);
  const c1 = minClearanceAt(state, nx, ny, DT_SEC * 3);
  const c2 = minClearanceAt(state, nx, ny, DT_SEC * 7);
  const c3 = minClearanceAt(state, nx, ny, DT_SEC * 14);
  const cMin = Math.min(c0, c1, c2 * 1.05, c3 * 1.15);

  let val = 0;
  // Strong safety barrier
  if (c0 < 8) val -= 100000;
  else if (c1 < 10) val -= 50000;
  else if (cMin < 18) val -= (18 - cMin) * 800;
  else if (cMin < 36) val -= (36 - cMin) * 80;
  else val += Math.min(cMin, 80) * 1.2;

  // Target attraction
  const dist = Math.hypot(target.x - nx, target.y - ny);
  if (target.kind === "powerup") {
    val -= dist * 4.5;
  } else if (target.kind === "boss") {
    val -= Math.abs(target.x - nx) * 2.8 + Math.abs(target.y - ny) * 1.2;
  } else {
    val -= Math.abs(target.x - nx) * 2.4 + Math.abs(target.y - ny) * 0.9;
  }

  // Slight anti-corner penalty so player stays maneuverable during bullet waves
  const edgeX = Math.min(nx, WIDTH - nx);
  if (edgeX < 40) val -= (40 - edgeX) * 2.5;
  const edgeY = Math.min(ny, HEIGHT - ny);
  if (edgeY < 28) val -= (28 - edgeY) * 2.5;

  return val;
}

function chooseHeuristicAction(session) {
  const s = session.state;
  const target = pickTarget(s);
  let bestMask = 0;
  let bestVal = -Infinity;
  for (const m of MOVE_DIRS) {
    const v = scoreCandidateAction(s, m, target);
    if (v > bestVal) {
      bestVal = v;
      bestMask = m;
    }
  }
  return bestMask | ACT_FIRE;
}

function verifySafeLookahead(session, firstAction, horizonTicks = 18) {
  const sim = session.clone();
  const baseDeaths = sim.deaths;
  sim.step(firstAction);
  if (sim.deaths > baseDeaths) return { safe: false, survived: 0 };
  if (sim.victory) return { safe: true, survived: horizonTicks + 10, won: true };
  for (let i = 1; i < horizonTicks; i++) {
    const a = chooseHeuristicAction(sim);
    sim.step(a);
    if (sim.deaths > baseDeaths) return { safe: false, survived: i };
    if (sim.victory) return { safe: true, survived: horizonTicks + 10, won: true };
  }
  return { safe: true, survived: horizonTicks };
}

export function solveTasZeroDeathClear(seed = 42, maxTicks = 12000) {
  const s = new ShmupSession(seed);
  const actions = [];

  for (let t = 0; t < maxTicks && !s.done; t++) {
    const target = pickTarget(s.state);
    // Rank all 9 directional moves (always firing)
    const ranked = MOVE_DIRS.map((m) => ({
      action: m | ACT_FIRE,
      score: scoreCandidateAction(s.state, m, target),
    })).sort((a, b) => b.score - a.score);

    let chosen = ranked[0].action;

    // Only run exact clone lookahead when threats are nearby (fast + zero-death!)
    const nearThreat = minClearanceAt(s.state, s.state.player.x, s.state.player.y, 0.05) < 75;
    if (nearThreat) {
      let foundSafe = false;
      let bestSurvived = -1;
      let bestFallback = chosen;

      for (const cand of ranked) {
        const res = verifySafeLookahead(s, cand.action, 20);
        if (res.safe) {
          chosen = cand.action;
          foundSafe = true;
          break;
        }
        if (res.survived > bestSurvived) {
          bestSurvived = res.survived;
          bestFallback = cand.action;
        }
      }
      if (!foundSafe) chosen = bestFallback;
    }

    actions.push(chosen);
    s.step(chosen);
  }

  return { actions, snapshot: s.getSnapshot(), determinism_hash: s.hashState() };
}
