import { RACER_MAX_TICKS, createRacerSim } from "../adapter.mjs";

function runAutopilot() {
  const sim = createRacerSim();
  const { LENGTH, W } = sim;
  const LANES = [-1, 0, 1].map((l) => (l * 2 * W) / 3);
  const actions = [];
  let lane = 1;

  for (let t = 0; t < RACER_MAX_TICKS; t++) {
    const s = sim.state;
    const room = LANES.map((x) => {
      let gap = Infinity;
      for (const c of s.traffic) {
        const ahead = (c.y - s.y + LENGTH) % LENGTH;
        if (Math.abs(c.x - x) < 2.5) gap = Math.min(gap, ahead);
      }
      return gap;
    });
    const best = room.indexOf(Math.max(...room));
    if (room[lane] < 45 && room[best] > room[lane] + 10) lane = best;
    const steerVal = Math.max(-1, Math.min(1, (LANES[lane] - s.x) * 0.6));
    const steerBits = steerVal > 0.25 ? 8 : steerVal < -0.25 ? 4 : 0;
    const mask = 1 | steerBits; // throttle + discrete steer
    actions.push(mask);
    if (sim.step(mask)) break;
  }
  return { actions, result: sim.result() };
}

function runTas(params) {
  const { lookaheadDist = 55, lanePad = 2.4, margin = 0.25 } = params;
  const sim = createRacerSim();
  const { LENGTH, W, projection } = sim;
  const LANES = [-1, 0, 1].map((l) => (l * 2 * W) / 3);
  const actions = [];
  let lane = 1;

  for (let t = 0; t < RACER_MAX_TICKS; t++) {
    const s = sim.state;
    // Measure effective clearance to traffic in each lane
    const room = LANES.map((lx) => {
      let gap = Infinity;
      for (const c of s.traffic) {
        const ahead = (c.y - s.y + LENGTH) % LENGTH;
        if (ahead > LENGTH - 5) continue;
        if (Math.abs(c.x - lx) < lanePad) {
          gap = Math.min(gap, ahead);
        }
      }
      return gap;
    });

    // If current lane has a car within lookaheadDist, pick lane with largest room (tie-break: closest to current x)
    if (room[lane] < lookaheadDist) {
      let bestLane = lane;
      let bestScore = -Infinity;
      for (let i = 0; i < LANES.length; i++) {
        const distPenalty = Math.abs(LANES[i] - s.x) * 1.5;
        const sc = Math.min(room[i], 200) - distPenalty;
        if (sc > bestScore) {
          bestScore = sc;
          bestLane = i;
        }
      }
      lane = bestLane;
    }

    // Clamp target x safely inside road shoulder so centrifugal drift never puts us off-road
    const curve = projection.curveAt(s.y);
    const maxSafeX = W - 1.25;
    const rawTarget = LANES[lane];
    // Anticipate curve push slightly
    const curveBias = Math.sign(curve) * Math.min(1.5, Math.abs(curve) * 120);
    const targetX = Math.max(-maxSafeX, Math.min(maxSafeX, rawTarget + curveBias));

    const err = targetX - s.x;
    const outward = (curve * s.speed * s.speed) / 6;
    const desiredVx = err * 6;
    const steerNeeded = desiredVx + outward;

    let steerBits = 0;
    if (steerNeeded > margin) steerBits = 8; // right
    else if (steerNeeded < -margin) steerBits = 4; // left

    // Hard boundary guard: never leave |x| > W - 0.15
    if (s.x > W - 0.45 && steerBits !== 4) steerBits = 4;
    if (s.x < -(W - 0.45) && steerBits !== 8) steerBits = 8;

    const mask = 1 | steerBits; // full throttle always!
    actions.push(mask);
    if (sim.step(mask)) break;
  }
  return { actions, result: sim.result() };
}

export function solveRacer(agentId, seed) {
  const t0 = performance.now();

  if (agentId === "baseline_noop") {
    const actions = new Array(RACER_MAX_TICKS).fill(0);
    return { actions, elapsedSec: (performance.now() - t0) / 1000 };
  }

  if (agentId === "builtin_autopilot") {
    const { actions } = runAutopilot();
    return { actions, elapsedSec: (performance.now() - t0) / 1000 };
  }

  // tas_optimal_line: sweep predictive counter-steer & lane-dodge parameters
  let best = runAutopilot();
  for (const lookaheadDist of [25, 35, 45, 55, 65, 80]) {
    for (const lanePad of [2.1, 2.35, 2.6]) {
      for (const margin of [0.1, 0.5, 1.0]) {
        const cand = runTas({ lookaheadDist, lanePad, margin });
        if (cand.result.score > best.result.score) {
          best = cand;
        }
      }
    }
  }

  return { actions: best.actions, elapsedSec: (performance.now() - t0) / 1000 };
}
