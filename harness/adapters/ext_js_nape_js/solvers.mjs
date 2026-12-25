import { createScenario, mulberry32 } from "./scenarios.mjs";

function evalActions(levelId, seed, actions) {
  const s = createScenario(levelId, seed);
  let i = 0;
  const used = [];
  while (!s.isDone()) {
    const a = i < actions.length ? actions[i] : "IDLE";
    used.push(a);
    s.step(a);
    i++;
  }
  return { metrics: s.getMetrics(), actions: used, finalSnap: s.getStateSnapshot() };
}

// =====================================================================
// Scenario 1: hill_climb_sprint
// =====================================================================
function solveHillClimbBaseline(seed) {
  const actions = Array(780).fill("D");
  const res = evalActions("hill_climb_sprint", seed, actions);
  return {
    agentId: "baseline_throttle",
    agentTier: "baseline",
    actions: res.actions,
    metrics: res.metrics,
    solverParams: { strategy: "constant_throttle_D" },
  };
}

function solveHillClimbTas(seed) {
  const rng = mulberry32(seed ^ 0xc0ffee);
  const chunkLen = 10;
  const numChunks = 78;
  const palette = ["D", "D+E", "D+Q", "E", "Q", "A", "IDLE"];

  function expand(genes) {
    const out = [];
    for (let i = 0; i < genes.length; i++) {
      for (let k = 0; k < chunkLen; k++) out.push(genes[i]);
    }
    return out;
  }

  // Seed initial population with mostly D + pitch variations
  const popSize = 28;
  let bestGenes = Array(numChunks).fill("D");
  let bestRes = evalActions("hill_climb_sprint", seed, expand(bestGenes));

  let pop = [];
  for (let p = 0; p < popSize; p++) {
    const g = Array(numChunks).fill("D");
    if (p > 0) {
      for (let c = 0; c < numChunks; c++) {
        const r = rng();
        if (r < 0.28) g[c] = "D+E";
        else if (r < 0.48) g[c] = "D+Q";
        else if (r < 0.54) g[c] = "IDLE";
      }
    }
    const res = evalActions("hill_climb_sprint", seed, expand(g));
    pop.push({ genes: g, res });
    if (res.metrics.score > bestRes.metrics.score) {
      bestGenes = g.slice();
      bestRes = res;
    }
  }

  const generations = 36;
  for (let gen = 0; gen < generations; gen++) {
    pop.sort((a, b) => b.res.metrics.score - a.res.metrics.score);
    const elites = pop.slice(0, 6);
    const nextPop = elites.map((e) => ({ genes: e.genes.slice(), res: e.res }));

    while (nextPop.length < popSize) {
      const parentA = elites[Math.floor(rng() * elites.length)].genes;
      const parentB = elites[Math.floor(rng() * elites.length)].genes;
      const child = parentA.slice();
      const split = Math.floor(rng() * numChunks);
      for (let c = split; c < numChunks; c++) {
        if (rng() < 0.5) child[c] = parentB[c];
      }
      // Bias mutations near current failure/end window for faster convergence
      const failChunk = Math.min(numChunks - 1, Math.floor(elites[0].res.metrics.ticks / chunkLen));
      const mutCount = 2 + Math.floor(rng() * 5);
      for (let m = 0; m < mutCount; m++) {
        const idx =
          !elites[0].res.metrics.solved && rng() < 0.65
            ? Math.max(0, Math.min(numChunks - 1, failChunk - 8 + Math.floor(rng() * 14)))
            : Math.floor(rng() * numChunks);
        const rr = rng();
        if (rr < 0.35) child[idx] = "D";
        else if (rr < 0.62) child[idx] = "D+E";
        else if (rr < 0.85) child[idx] = "D+Q";
        else child[idx] = palette[Math.floor(rng() * palette.length)];
      }
      const res = evalActions("hill_climb_sprint", seed, expand(child));
      nextPop.push({ genes: child, res });
      if (res.metrics.score > bestRes.metrics.score) {
        bestGenes = child.slice();
        bestRes = res;
      }
    }
    pop = nextPop;
  }

  // Fine local polish: trim/optimize pitch tokens around the winning trajectory
  let bestActions = expand(bestGenes).slice(0, bestRes.metrics.ticks);
  for (let pass = 0; pass < 2; pass++) {
    const step = pass === 0 ? 10 : 5;
    for (let start = 0; start < bestActions.length; start += step) {
      for (const candAct of ["D", "D+E", "D+Q"]) {
        const cand = bestActions.slice();
        const end = Math.min(cand.length, start + step);
        let changed = false;
        for (let k = start; k < end; k++) {
          if (cand[k] !== candAct) {
            cand[k] = candAct;
            changed = true;
          }
        }
        if (!changed) continue;
        // Pad with D in case changing makes it slightly longer
        const padded = cand.concat(Array(60).fill("D"));
        const res = evalActions("hill_climb_sprint", seed, padded);
        if (res.metrics.score > bestRes.metrics.score) {
          bestRes = res;
          bestActions = res.actions.slice();
        }
      }
    }
  }

  return {
    agentId: "tas_evo_pitch_opt",
    agentTier: "tas",
    actions: bestRes.actions,
    metrics: bestRes.metrics,
    solverParams: {
      strategy: "evo_chunk10_plus_local_polish",
      popSize,
      generations,
      chunkLen,
    },
  };
}

// =====================================================================
// Scenario 2: catapult_target_course
// =====================================================================
function buildCatapultActions(windEnd, fireStart, releaseTick) {
  const actions = Array(280).fill("IDLE");
  for (let t = 0; t < windEnd && t < 280; t++) actions[t] = "WIND";
  for (let t = fireStart; t < releaseTick && t < 280; t++) actions[t] = "FIRE";
  if (releaseTick >= 0 && releaseTick < 280) actions[releaseTick] = "RELEASE";
  return actions;
}

function solveCatapultBaseline(seed) {
  const windEnd = 24;
  const fireStart = 24;
  const releaseTick = 36;
  const actions = buildCatapultActions(windEnd, fireStart, releaseTick);
  const res = evalActions("catapult_target_course", seed, actions);
  return {
    agentId: "baseline_fixed_release",
    agentTier: "baseline",
    actions: res.actions,
    metrics: res.metrics,
    solverParams: { strategy: "fixed_timing", windEnd, fireStart, releaseTick },
  };
}

function solveCatapultTas(seed) {
  let best = null;
  let bestParams = null;

  // Coarse grid over wind duration, fire wait (to time the pendulum gate!), and release frame
  for (let windEnd = 10; windEnd <= 38; windEnd += 4) {
    for (let wait = 0; wait <= 72; wait += 4) {
      const fireStart = windEnd + wait;
      for (let fireDur = 6; fireDur <= 22; fireDur += 2) {
        const releaseTick = fireStart + fireDur;
        if (releaseTick >= 200) continue;
        const actions = buildCatapultActions(windEnd, fireStart, releaseTick);
        const res = evalActions("catapult_target_course", seed, actions);
        if (!best || res.metrics.score > best.metrics.score) {
          best = res;
          bestParams = { windEnd, fireStart, releaseTick };
        }
      }
    }
  }

  // Fine single-frame local search around best
  const b = bestParams;
  for (let w = Math.max(2, b.windEnd - 4); w <= b.windEnd + 4; w++) {
    for (let f = Math.max(w, b.fireStart - 5); f <= b.fireStart + 5; f++) {
      for (let r = f + 3; r <= f + 24; r++) {
        if (r >= 220) continue;
        const actions = buildCatapultActions(w, f, r);
        const res = evalActions("catapult_target_course", seed, actions);
        if (res.metrics.score > best.metrics.score) {
          best = res;
          bestParams = { windEnd: w, fireStart: f, releaseTick: r };
        }
      }
    }
  }

  return {
    agentId: "tas_grid_frame_search",
    agentTier: "tas",
    actions: best.actions,
    metrics: best.metrics,
    solverParams: { strategy: "coarse_grid_plus_1frame_refine", ...bestParams },
  };
}

// =====================================================================
// Scenario 3: rube_goldberg_relay
// =====================================================================
function buildRelayActions(pulses) {
  const actions = Array(540).fill("IDLE");
  for (let t = 0; t < 540; t++) {
    let a1 = false;
    let a2 = false;
    let a3 = false;
    for (const p of pulses) {
      if (t >= p.start && t < p.start + p.dur) {
        if (p.f === 1) a1 = true;
        if (p.f === 2) a2 = true;
        if (p.f === 3) a3 = true;
      }
    }
    if (a1 && a2 && a3) actions[t] = "ALL";
    else if (a1 && a2) actions[t] = "F1+F2";
    else if (a2 && a3) actions[t] = "F2+F3";
    else if (a1 && a3) actions[t] = "F1+F3";
    else if (a1) actions[t] = "F1";
    else if (a2) actions[t] = "F2";
    else if (a3) actions[t] = "F3";
  }
  return actions;
}

function solveRelayBaseline(seed) {
  const actions = [];
  for (let t = 0; t < 540; t++) {
    actions.push(t % 42 < 8 ? "ALL" : "IDLE");
  }
  const res = evalActions("rube_goldberg_relay", seed, actions);
  return {
    agentId: "baseline_periodic_pulse",
    agentTier: "baseline",
    actions: res.actions,
    metrics: res.metrics,
    solverParams: { strategy: "periodic_all_flippers", period: 42, duty: 8 },
  };
}

function solveRelayTas(seed) {
  const rng = mulberry32(seed ^ 0xbeef42);
  let bestPulses = [
    { f: 1, start: 28, dur: 10 },
    { f: 2, start: 92, dur: 10 },
    { f: 3, start: 158, dur: 10 },
  ];
  let bestRes = evalActions("rube_goldberg_relay", seed, buildRelayActions(bestPulses));

  // Random multi-start over 3 timed flipper pulses + optional second pulse
  for (let i = 0; i < 600; i++) {
    const pulses = [
      { f: 1, start: 12 + Math.floor(rng() * 55), dur: 4 + Math.floor(rng() * 14) },
      { f: 2, start: 55 + Math.floor(rng() * 120), dur: 4 + Math.floor(rng() * 14) },
      { f: 3, start: 95 + Math.floor(rng() * 180), dur: 4 + Math.floor(rng() * 16) },
    ];
    if (rng() < 0.45) {
      pulses.push({
        f: 1 + Math.floor(rng() * 3),
        start: 120 + Math.floor(rng() * 220),
        dur: 4 + Math.floor(rng() * 14),
      });
    }
    const res = evalActions("rube_goldberg_relay", seed, buildRelayActions(pulses));
    if (res.metrics.score > bestRes.metrics.score) {
      bestRes = res;
      bestPulses = pulses;
    }
  }

  // Coordinate refinement on winning pulse timings
  for (let round = 0; round < 3; round++) {
    const deltas = round === 0 ? [-8, -4, 4, 8] : round === 1 ? [-2, -1, 1, 2] : [-1, 1];
    for (let idx = 0; idx < bestPulses.length; idx++) {
      for (const field of ["start", "dur"]) {
        for (const d of deltas) {
          const cand = bestPulses.map((p) => ({ ...p }));
          cand[idx][field] = Math.max(field === "dur" ? 2 : 0, cand[idx][field] + d);
          const res = evalActions("rube_goldberg_relay", seed, buildRelayActions(cand));
          if (res.metrics.score > bestRes.metrics.score) {
            bestRes = res;
            bestPulses = cand;
          }
        }
      }
    }
  }

  return {
    agentId: "tas_flipper_timing_opt",
    agentTier: "tas",
    actions: bestRes.actions,
    metrics: bestRes.metrics,
    solverParams: { strategy: "multistart_plus_coord_refine", pulses: bestPulses },
  };
}

export function solveScenario(levelId, seed, solverTier) {
  if (levelId === "hill_climb_sprint") {
    return solverTier === "baseline" ? solveHillClimbBaseline(seed) : solveHillClimbTas(seed);
  }
  if (levelId === "catapult_target_course") {
    return solverTier === "baseline" ? solveCatapultBaseline(seed) : solveCatapultTas(seed);
  }
  if (levelId === "rube_goldberg_relay") {
    return solverTier === "baseline" ? solveRelayBaseline(seed) : solveRelayTas(seed);
  }
  throw new Error(`Unknown scenario: ${levelId}`);
}
