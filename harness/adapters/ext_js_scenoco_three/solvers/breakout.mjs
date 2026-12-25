import { BREAKOUT_CONST, BreakoutSim } from '../core/breakout.mjs';

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function predictLandingX(ball) {
  let x = ball.x;
  let y = ball.y;
  let vx = ball.vx;
  let vy = ball.vy;
  if (vy >= 0) return x;
  const targetY = BREAKOUT_CONST.paddleY + BREAKOUT_CONST.paddleHalfHeight + BREAKOUT_CONST.ballRadius;
  const r = BREAKOUT_CONST.ballRadius;
  const t = (targetY - y) / vy;
  if (t <= 0 || t > 6) return x;
  let px = x + vx * t;
  const left = BREAKOUT_CONST.wallLeft + r;
  const right = BREAKOUT_CONST.wallRight - r;
  const span = right - left;
  let rel = px - left;
  const period = 2 * span;
  rel = ((rel % period) + period) % period;
  return rel <= span ? left + rel : right - (rel - span);
}

export function solveBreakoutBaseline(seed = 42, maxFrames = 9000) {
  const sim = new BreakoutSim(seed);
  const actions = [];
  for (let f = 0; f < maxFrames && sim.phase !== 'won' && sim.phase !== 'lost'; f++) {
    let move = 0;
    let launch = false;
    let fire = false;
    if (sim.phase === 'ready') {
      launch = true;
    } else {
      let lowest = sim.balls[0];
      for (const b of sim.balls) {
        if (b.y < lowest.y) lowest = b;
      }
      const dx = lowest.x - sim.paddleX;
      move = clamp(dx * 0.9, -1, 1);
    }
    const act = { f, m: Number(move.toFixed(3)), l: launch ? 1 : 0, s: fire ? 1 : 0 };
    actions.push(act);
    sim.step({ move: act.m, launch: !!act.l, fire: !!act.s });
  }
  return { actions, snapshot: sim.snapshot() };
}

export function solveBreakoutTas(seed = 42, maxFrames = 9000) {
  const sim = new BreakoutSim(seed);
  const actions = [];
  let bounceIdx = 0;
  let lastCombo = 0;
  for (let f = 0; f < maxFrames && sim.phase !== 'won' && sim.phase !== 'lost'; f++) {
    if (sim.combo < lastCombo) bounceIdx += 1;
    lastCombo = sim.combo;

    let move = 0;
    let launch = false;
    let fire = false;
    if (sim.phase === 'ready') {
      const alive = sim.bricks.filter((b) => b.alive);
      const tgt = alive.length ? alive[bounceIdx % alive.length].x : 0;
      const wantPad = clamp(tgt * 0.45, -3.5, 3.5);
      if (Math.abs(sim.paddleX - wantPad) > 0.3 && f % 90 < 22) {
        move = Math.sign(wantPad - sim.paddleX);
      } else {
        launch = true;
      }
    } else {
      fire = true;
      let urgent = sim.balls[0];
      let bestScore = -Infinity;
      for (const b of sim.balls) {
        const urgency = b.vy < 0 ? (20 - b.y) * 2.5 : (20 - b.y) * 0.4;
        if (urgency > bestScore) { bestScore = urgency; urgent = b; }
      }
      let landX = urgent.vy < 0 ? predictLandingX(urgent) : urgent.x;
      let targetX = landX;

      const alive = sim.bricks.filter((b) => b.alive);
      if (alive.length > 0 && urgent.vy < 0) {
        // Cycle through alive bricks (prioritizing multi-hit and bonus bricks) so we never loop
        const targetBrick = alive[bounceIdx % alive.length];
        const dy = Math.max(2.0, targetBrick.y - (BREAKOUT_CONST.paddleY + BREAKOUT_CONST.paddleHalfHeight));
        const dx = targetBrick.x - landX;
        const desiredAngleDeg = Math.atan2(dx, dy) * (180 / Math.PI);
        // Add tiny anti-loop jitter deterministic in bounceIdx
        const jitter = Math.sin(bounceIdx * 2.39996 + seed) * 0.08;
        const normOff = clamp(desiredAngleDeg / BREAKOUT_CONST.steerDeg + jitter, -0.82, 0.82);
        targetX = clamp(
          landX - normOff * sim.paddleHalfW,
          BREAKOUT_CONST.wallLeft + sim.paddleHalfW,
          BREAKOUT_CONST.wallRight - sim.paddleHalfW
        );
      }

      // Catch good pickups (wide/multi/laser) when ball is safe; dodge slim
      for (const p of sim.pickups) {
        if (p.bonus === 'slim') continue;
        if (urgent.vy > 0 || urgent.y > 6.5) {
          if (p.y < 10.5 && Math.abs(p.x - sim.paddleX) < 7) {
            targetX = p.x;
            break;
          }
        }
      }

      // If laser is active and no ball is immediately threatening, align with an alive brick
      if ((sim.effects.laser ?? 0) > sim.time && alive.length > 0 && (urgent.vy > 0 || urgent.y > 7.5)) {
        const b = alive[Math.floor(f / 18) % alive.length];
        targetX = b.x;
      }

      const dx = targetX - sim.paddleX;
      const stepPerFrame = BREAKOUT_CONST.paddleSpeed * BREAKOUT_CONST.dt;
      move = clamp(dx / stepPerFrame, -1, 1);
    }
    const act = { f, m: Number(move.toFixed(3)), l: launch ? 1 : 0, s: fire ? 1 : 0 };
    actions.push(act);
    sim.step({ move: act.m, launch: !!act.l, fire: !!act.s });
  }
  return { actions, snapshot: sim.snapshot() };
}
