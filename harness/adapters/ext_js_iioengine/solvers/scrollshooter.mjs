import {
  SHOOTER_WIDTH,
  SHOOTER_HEIGHT,
  SHOOTER_MAX_TICKS,
  createScrollShooterSim,
} from "../adapter.mjs";

const SHIP_W = 99;

function runAutopilot(seed) {
  const sim = createScrollShooterSim(seed);
  const actions = [];
  for (let t = 0; t < SHOOTER_MAX_TICKS; t++) {
    const s = sim.state;
    const target = SHOOTER_WIDTH / 2 + Math.sin(s.time * 0.8) * SHOOTER_WIDTH * 0.35;
    let mask = 16; // always hold fire
    if (target > s.x + 8) mask |= 2;
    else if (target < s.x - 8) mask |= 1;
    actions.push(mask);
    if (sim.step(mask)) break;
  }
  return { actions, result: sim.result() };
}

function runTas(seed, preferBig = 1.6, targetY = SHOOTER_HEIGHT - 80) {
  const sim = createScrollShooterSim(seed);
  const actions = [];
  const laserOffset = SHIP_W / 3; // 33 px

  for (let t = 0; t < SHOOTER_MAX_TICKS; t++) {
    const s = sim.state;
    // TRUE TAS TECH: upstream recovers cooldown 2x faster when fire is released!
    // Pulse fire ONLY on the exact tick cooldown <= 0.
    const shouldFire = s.cooldown <= 0;

    let bestTarget = null;
    let bestScore = -Infinity;

    for (const m of s.meteors) {
      if (m.y >= s.y - 10) continue; // only above ship
      const dy = s.y - m.y;
      const tFlight = dy / (1200 + m.vy);
      if (tFlight < 0 || tFlight > 1.2) continue;
      const predX = m.x + m.vx * tFlight;
      if (predX < 20 || predX > SHOOTER_WIDTH - 20) continue;

      // Closest laser offset (-33 or +33) to predX
      const dxLeft = Math.abs(predX - (s.x - laserOffset));
      const dxRight = Math.abs(predX - (s.x + laserOffset));
      const dx = Math.min(dxLeft, dxRight);
      const tMove = dx / 480;

      // Prefer meteors we can actually intercept quickly, weighted toward big meteors
      const value = m.isBig ? 50 * preferBig : 10;
      const sc = value / (0.12 + tFlight + tMove * 1.4);
      if (sc > bestScore) {
        bestScore = sc;
        bestTarget = {
          aimX: dxLeft < dxRight ? predX + laserOffset : predX - laserOffset,
          dx,
        };
      }
    }

    let mask = shouldFire ? 16 : 0;
    if (bestTarget) {
      if (bestTarget.aimX > s.x + 8) mask |= 2;
      else if (bestTarget.aimX < s.x - 8) mask |= 1;
    }

    // Hold optimal vertical band (moving closer reduces laser flight time)
    if (s.y > targetY + 10) mask |= 4; // up
    else if (s.y < targetY - 10) mask |= 8; // down

    actions.push(mask);
    if (sim.step(mask)) break;
  }
  return { actions, result: sim.result() };
}

export function solveScrollShooter(agentId, seed) {
  const t0 = performance.now();

  if (agentId === "baseline_noop") {
    const actions = new Array(SHOOTER_MAX_TICKS).fill(0);
    return { actions, elapsedSec: (performance.now() - t0) / 1000 };
  }

  if (agentId === "builtin_autopilot") {
    const { actions } = runAutopilot(seed);
    return { actions, elapsedSec: (performance.now() - t0) / 1000 };
  }

  // tas_intercept: double-recovery cooldown pulsing + predictive intercept search
  let best = runAutopilot(seed);
  for (const preferBig of [1.0, 1.5, 2.5, 4.0]) {
    for (const targetY of [SHOOTER_HEIGHT - 80, SHOOTER_HEIGHT - 180, SHOOTER_HEIGHT - 280]) {
      const cand = runTas(seed, preferBig, targetY);
      if (cand.result.score > best.result.score) {
        best = cand;
      }
    }
  }

  return { actions: best.actions, elapsedSec: (performance.now() - t0) / 1000 };
}
