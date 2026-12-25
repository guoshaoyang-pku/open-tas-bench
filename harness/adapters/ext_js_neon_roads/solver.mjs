import {
  ShipState,
  stepShip,
  solveRoad,
  quantize,
  Tile,
  ROW_D,
  V_MAX,
  cellFloor,
  cellFloorTile,
  cellBlock,
} from "./neon_roads_engine.mjs";
import { findRoadById, actionsFromTape, encodeAction, verifyDoubleRun, replayActions } from "./adapter.mjs";

const SIM_OPTS = { jumpAssist: false };

function makeQuantizedActions(rich = true) {
  const raw = [];
  const steers = rich ? [-1, -0.5, -0.35, 0, 0.35, 0.5, 1] : [-1, -0.35, 0, 0.35, 1];
  const throttles = rich ? [1, 0, -1] : [1, -1];
  for (const throttle of throttles) {
    for (const steer of steers) {
      for (const jump of [false, true]) {
        const q = { steer: 0, throttle: 0, jump: false };
        quantize({ steer, throttle, jump }, q);
        raw.push(q);
      }
    }
  }
  return raw;
}

function precomputeBoostLookahead(road) {
  const len = road.length;
  const boostHint = new Float32Array(len * 7);
  for (let r = len - 1; r >= 0; r--) {
    for (let c = 0; c < 7; c++) {
      const code = road.cell(c, r);
      const isBoost = cellFloor(code) && cellFloorTile(code) === Tile.Boost && cellBlock(code) === 0;
      const prev = r + 1 < len ? boostHint[(r + 1) * 7 + c] : 0;
      boostHint[r * 7 + c] = isBoost ? 1.0 : prev * 0.88;
    }
  }
  return boostHint;
}

function buildActionsFromNode(end, K, actions) {
  const idxs = [];
  for (let n = end; n && n.parent; n = n.parent) {
    idxs.push(n.action);
  }
  idxs.reverse();
  const out = [];
  for (const a of idxs) {
    const enc = encodeAction(actions[a]);
    for (let k = 0; k < K; k++) out.push(enc);
  }
  return out;
}

export function runBaseline(levelId) {
  const t0 = Date.now();
  const { road } = findRoadById(levelId);
  let beam = 100;
  let rich = false;
  let res = solveRoad(road, { sim: SIM_OPTS, maxSeconds: 240 });
  if (!res.solved) {
    beam = 400;
    rich = true;
    res = solveRoad(road, { sim: SIM_OPTS, maxSeconds: 240, beam: 400, rich: true });
  }
  if (!res.solved || !res.tape) {
    throw new Error(`Baseline failed to solve ${levelId}: furthest=${res.furthest} causes=${JSON.stringify(res.causes)}`);
  }
  const rawActions = actionsFromTape(res.tape);
  const run = verifyDoubleRun(road, rawActions, SIM_OPTS);
  const elapsedMs = Date.now() - t0;
  return {
    agentId: "baseline_upstream_beam",
    run,
    notes: `Unmodified upstream src/sim/solver.ts solveRoad (beam=${beam}, K=12, rich=${rich}, jumpAssist=false), matching tools/solve.ts.`,
    solverMeta: {
      solver_type: "upstream_beam",
      beam,
      steps_per_decision: 12,
      rich_actions: rich,
      elapsed_ms: elapsedMs,
    },
  };
}

/**
 * Physics-aware effective forward progress:
 * - Overdrive above V_MAX=21 decays at OVERDRIVE_DECAY=4 u/s^2, worth (vz - 21)^2 / 8 extra units of z.
 * - Below V_MAX=21, speed deficit costs time to re-accelerate at ACCEL=9 u/s^2.
 */
function effectiveZ(s) {
  if (s.vz > V_MAX) {
    const over = s.vz - V_MAX;
    return s.z + (over * over) / 8;
  }
  const def = V_MAX - s.vz;
  return s.z - (def * def) / 18;
}

export function runTasSpeedBeam(levelId, opts = {}) {
  const t0 = Date.now();
  const { road } = findRoadById(levelId);
  const beam = opts.beam ?? 320;
  const K = opts.stepsPerDecision ?? 8;
  const rich = opts.rich ?? true;
  const boostHintWeight = opts.boostHintWeight ?? 0.65;
  const stickyPenalty = opts.stickyPenalty ?? 0.25;
  const maxSeconds = opts.maxSeconds ?? 60;
  const ACTIONS = makeQuantizedActions(rich);
  const boostHint = precomputeBoostLookahead(road);

  const start = new ShipState();
  start.reset(road);
  let frontier = [{ s: start, parent: null, action: -1, sc: 0 }];
  const decisions = Math.ceil((maxSeconds * 120) / K);
  let evaluated = 0;

  const scoreState = (s) => {
    const r = Math.max(0, Math.min(road.length - 1, Math.floor(s.z / ROW_D)));
    const c = Math.max(0, Math.min(6, Math.round(s.x + 3)));
    const hint = boostHint[r * 7 + c];
    let bonus = effectiveZ(s) + hint * boostHintWeight;
    if (s.grounded) {
      if (s.groundTile === Tile.Boost) bonus += 0.9;
      else if (s.groundTile === Tile.Sticky) bonus -= stickyPenalty;
    }
    bonus += s.oxygen * 0.04 + s.fuel * 0.002;
    return bonus;
  };

  let bestFinish = null;
  for (let d = 0; d < decisions && frontier.length > 0; d++) {
    const next = new Map();
    for (let i = 0; i < frontier.length; i++) {
      const node = frontier[i];
      for (let a = 0; a < ACTIONS.length; a++) {
        const act = ACTIONS[a];
        const s = new ShipState().copyFrom(node.s);
        evaluated++;
        for (let k = 0; k < K && s.phase === "alive"; k++) {
          stepShip(road, s, act, SIM_OPTS);
        }
        if (s.phase === "dead") continue;
        if (s.phase === "finished") {
          if (!bestFinish || s.steps < bestFinish.s.steps) {
            bestFinish = { s, parent: node, action: a };
          }
          continue;
        }
        const iz = Math.round(s.z * 2.5);
        const ix = Math.round(s.x * 4) + 20;
        const iy = Math.max(-24, Math.min(40, Math.round(s.y * 4))) + 24;
        const iv = Math.round(s.vz * 1.5);
        const ig = s.grounded ? 1 : 0;
        const ip = s.prevJump ? 1 : 0;
        const key = ((((iz * 48 + ix) * 72 + iy) * 48 + iv) * 2 + ig) * 2 + ip;
        const sc = scoreState(s);
        const prev = next.get(key);
        if (!prev || sc > prev.sc) {
          next.set(key, { s, parent: node, action: a, sc });
        }
      }
    }
    if (bestFinish) {
      break;
    }
    const vals = [...next.values()];
    if (vals.length <= beam) {
      frontier = vals;
    } else {
      vals.sort((a, b) => b.sc - a.sc);
      const selected = [];
      const seen = new Set();
      const mainN = Math.floor(beam * 0.55);
      const groundN = Math.floor(beam * 0.25);
      for (let i = 0; i < vals.length && selected.length < mainN; i++) {
        selected.push(vals[i]);
        seen.add(vals[i]);
      }
      // Reserve share for grounded survivors (same safety idea as upstream, avoids doomed arcs).
      for (let i = 0; i < vals.length && selected.length < mainN + groundN; i++) {
        if (!seen.has(vals[i]) && vals[i].s.grounded) {
          selected.push(vals[i]);
          seen.add(vals[i]);
        }
      }
      // Reserve share for highest-speed overdrive states (closest to boost cap).
      const bySpeed = vals.slice().sort((a, b) => effectiveZ(b.s) + b.s.vz * 0.4 - (effectiveZ(a.s) + a.s.vz * 0.4));
      for (let i = 0; i < bySpeed.length && selected.length < beam; i++) {
        if (!seen.has(bySpeed[i])) {
          selected.push(bySpeed[i]);
          seen.add(bySpeed[i]);
        }
      }
      frontier = selected;
    }
  }

  if (!bestFinish) {
    return null;
  }

  const rawActions = buildActionsFromNode(bestFinish, K, ACTIONS);
  const run = verifyDoubleRun(road, rawActions, SIM_OPTS);
  const elapsedMs = Date.now() - t0;

  return {
    agentId: opts.agentId ?? "tas_speed_beam",
    run,
    notes: `Physics-aware effective-Z speed beam (beam=${beam}, K=${K}, rich=${rich}, boostW=${boostHintWeight}, stickyP=${stickyPenalty}, jumpAssist=false) with exact finish-tick trimming.`,
    solverMeta: {
      solver_type: "tas_speed_beam",
      beam,
      steps_per_decision: K,
      rich_actions: rich,
      boost_hint_weight: boostHintWeight,
      sticky_penalty: stickyPenalty,
      evaluated_rollouts: evaluated,
      elapsed_ms: elapsedMs,
    },
  };
}

export function runTasThrottlePolish(levelId, baseResult, opts = {}) {
  const t0 = Date.now();
  const { road } = findRoadById(levelId);
  let best = baseResult.run.actions.slice();
  let bestSteps = baseResult.run.state.steps;
  let evaluated = 0;
  let improvements = 0;

  // Pass 1: replace non-full-throttle contiguous segments with full throttle (31) where safe and strictly faster.
  const segs = [];
  for (let i = 0; i < best.length; ) {
    const tVal = Number(best[i].split(":")[1]);
    if (tVal < 31) {
      let j = i + 1;
      while (j < best.length && Number(best[j].split(":")[1]) === tVal) j++;
      segs.push([i, j]);
      i = j;
    } else {
      i++;
    }
  }
  for (const [start, end] of segs) {
    const cand = best.slice();
    for (let k = start; k < end; k++) {
      const [s, , j] = cand[k].split(":");
      cand[k] = `${s}:31:${j}`;
    }
    const r = replayActions(road, cand, SIM_OPTS);
    evaluated++;
    if (r.state.phase === "finished" && r.state.steps < bestSteps) {
      best = r.actions;
      bestSteps = r.state.steps;
      improvements++;
    }
  }

  // Pass 2: remove unnecessary jump pulses (often allows staying grounded longer on boost pads).
  for (let i = 0; i < best.length; ) {
    if (best[i].endsWith(":1")) {
      let j = i + 1;
      while (j < best.length && best[j].endsWith(":1")) j++;
      const cand = best.slice();
      for (let k = i; k < j; k++) {
        const [s, t] = cand[k].split(":");
        cand[k] = `${s}:${t}:0`;
      }
      const r = replayActions(road, cand, SIM_OPTS);
      evaluated++;
      if (r.state.phase === "finished" && r.state.steps < bestSteps) {
        best = r.actions;
        bestSteps = r.state.steps;
        improvements++;
      }
      i = j;
    } else {
      i++;
    }
  }

  const verified = verifyDoubleRun(road, best, SIM_OPTS);
  const elapsedMs = Date.now() - t0;
  return {
    agentId: opts.agentId ?? "tas_speed_beam_polished",
    run: verified,
    notes: `${baseResult.notes} + post-clear throttle/jump polish (${improvements} improving edits, ${evaluated} checks).`,
    solverMeta: {
      ...baseResult.solverMeta,
      polish_improvements: improvements,
      polish_checks: evaluated,
      polish_elapsed_ms: elapsedMs,
      total_elapsed_ms: (baseResult.solverMeta.elapsed_ms ?? 0) + elapsedMs,
    },
  };
}
