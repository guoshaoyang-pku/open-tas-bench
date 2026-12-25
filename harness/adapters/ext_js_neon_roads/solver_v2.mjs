import fs from "node:fs";
import path from "node:path";
import {
  ShipState,
  stepShip,
  quantize,
  Tile,
  ROW_D,
  V_MAX,
  V_BOOST,
  STRAFE_V,
  cellFloor,
  cellFloorTile,
  cellBlock,
  PARS,
} from "./neon_roads_engine.mjs";
import {
  GAME_ID,
  findRoadById,
  encodeAction,
  decodeAction,
  verifyDoubleRun,
  replayActions,
  buildReplayJson,
} from "./adapter.mjs";
import { runBaseline } from "./solver.mjs";

const SIM_OPTS = { jumpAssist: false };

function makeQuantizedActions(mode = "rich") {
  const raw = [];
  const steers =
    mode === "ultra"
      ? [-1, -0.75, -0.5, -0.3, -0.15, 0, 0.15, 0.3, 0.5, 0.75, 1]
      : mode === "rich"
      ? [-1, -0.5, -0.35, 0, 0.35, 0.5, 1]
      : [-1, -0.35, 0, 0.35, 1];
  const throttles = mode === "fast" ? [1] : mode === "basic" ? [1, -1] : [1, 0, -1];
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

/**
 * 2D lateral-propagating DP boost potential map.
 * Propagates boost reward backwards across rows allowing diagonal lane shifts
 * bounded by STRAFE_V / V_MAX.
 */
function precomputeBoostDP(road, decay = 0.90, lateralPenalty = 0.72) {
  const len = road.length;
  const dp = new Float32Array(len * 7);
  const isBoostArr = new Uint8Array(len * 7);
  const isSlipArr = new Uint8Array(len * 7);
  for (let r = len - 1; r >= 0; r--) {
    for (let c = 0; c < 7; c++) {
      const code = road.cell(c, r);
      const fl = cellFloor(code);
      const ft = cellFloorTile(code);
      const blk = cellBlock(code);
      const isB = fl && ft === Tile.Boost && blk === 0;
      const isStk = fl && ft === Tile.Sticky && blk === 0;
      const isBurn = fl && ft === Tile.Burning && blk === 0;
      const isSlp = fl && ft === Tile.Slippery;
      if (isB) isBoostArr[r * 7 + c] = 1;
      if (isSlp) isSlipArr[r * 7 + c] = 1;
      let bestFuture = 0;
      if (r + 1 < len) {
        const base = (r + 1) * 7;
        bestFuture = dp[base + c];
        if (c > 0) bestFuture = Math.max(bestFuture, dp[base + c - 1] * lateralPenalty);
        if (c < 6) bestFuture = Math.max(bestFuture, dp[base + c + 1] * lateralPenalty);
      }
      let local = 0;
      if (isB) local = 1.0;
      else if (isStk) local = -0.35;
      else if (isBurn) local = -0.5;
      else if (!fl) local = -0.25;
      dp[r * 7 + c] = local + bestFuture * decay;
    }
  }
  return { dp, isBoostArr, isSlipArr };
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

/**
 * Physics-aware effective forward progress:
 * Overdrive above V_MAX=21 decays at 4 u/s^2, worth (vz-21)^2 / 8 extra units of z.
 * Below V_MAX=21, speed deficit costs time to re-accelerate at 9 u/s^2.
 */
function effectiveZ(s) {
  if (s.vz > V_MAX) {
    const over = s.vz - V_MAX;
    return s.z + (over * over) / 8;
  }
  const def = V_MAX - s.vz;
  return s.z - (def * def) / 18;
}

export function runTasBeamV2(levelId, opts = {}) {
  const t0 = Date.now();
  const { road } = findRoadById(levelId);
  const beam = opts.beam ?? 600;
  const K = opts.stepsPerDecision ?? 8;
  const mode = opts.mode ?? "rich";
  const boostW = opts.boostHintWeight ?? 0.5;
  const stickyP = opts.stickyPenalty ?? 0.35;
  const vzW = opts.vzWeight ?? 0.15;
  const maxSeconds = opts.maxSeconds ?? 45;
  const keepVx = opts.keepVx ?? true;
  const ACTIONS = makeQuantizedActions(mode);
  const { dp: boostDP, isSlipArr } = precomputeBoostDP(road);

  const start = new ShipState();
  start.reset(road);
  let frontier = [{ s: start, parent: null, action: -1, sc: 0 }];
  const decisions = Math.ceil((maxSeconds * 120) / K);
  let evaluated = 0;

  const scoreState = (s) => {
    const r = Math.max(0, Math.min(road.length - 1, Math.floor(s.z / ROW_D)));
    const c = Math.max(0, Math.min(6, Math.round(s.x + 3)));
    const hint = boostDP[r * 7 + c];
    let bonus = effectiveZ(s) + hint * boostW + Math.max(0, s.vz - V_MAX) * vzW;
    if (s.grounded) {
      if (s.groundTile === Tile.Boost) bonus += 1.0;
      else if (s.groundTile === Tile.Sticky) bonus -= stickyP;
    }
    bonus += s.oxygen * 0.03 + s.fuel * 0.001;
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
        const r = Math.max(0, Math.min(road.length - 1, Math.floor(s.z / ROW_D)));
        const c = Math.max(0, Math.min(6, Math.round(s.x + 3)));
        const onSlip = keepVx && (s.groundTile === Tile.Slippery || isSlipArr[r * 7 + c]);

        const iz = Math.round(s.z * 2.5);
        const ix = Math.round(s.x * 4) + 20;
        const iy = Math.max(-24, Math.min(40, Math.round(s.y * 4))) + 24;
        const iv = Math.round(s.vz * 1.5);
        const ivx = onSlip ? Math.max(0, Math.min(6, Math.round(s.vx * 0.6) + 3)) : 3;
        const ig = s.grounded ? 1 : 0;
        const ip = s.prevJump ? 1 : 0;
        const key = (((((iz * 48 + ix) * 72 + iy) * 48 + iv) * 7 + ivx) * 2 + ig) * 2 + ip;
        const sc = scoreState(s);
        const prev = next.get(key);
        if (!prev || sc > prev.sc) {
          next.set(key, { s, parent: node, action: a, sc });
        }
      }
    }
    if (bestFinish) break;
    const vals = [...next.values()];
    if (vals.length <= beam) {
      frontier = vals;
    } else {
      vals.sort((a, b) => b.sc - a.sc);
      const selected = [];
      const seen = new Set();

      const mainN = Math.floor(beam * 0.48);
      const groundN = Math.floor(beam * 0.22);
      const speedN = Math.floor(beam * 0.16);
      // 1) Top main score
      for (let i = 0; i < vals.length && selected.length < mainN; i++) {
        selected.push(vals[i]);
        seen.add(vals[i]);
      }
      // 2) Best grounded survivors
      for (let i = 0; i < vals.length && selected.length < mainN + groundN; i++) {
        if (!seen.has(vals[i]) && vals[i].s.grounded) {
          selected.push(vals[i]);
          seen.add(vals[i]);
        }
      }
      // 3) Highest overdrive/speed states
      const bySpeed = vals.slice().sort((a, b) => {
        const va = effectiveZ(a.s) + a.s.vz * 0.55;
        const vb = effectiveZ(b.s) + b.s.vz * 0.55;
        return vb - va;
      });
      for (let i = 0; i < bySpeed.length && selected.length < mainN + groundN + speedN; i++) {
        if (!seen.has(bySpeed[i])) {
          selected.push(bySpeed[i]);
          seen.add(bySpeed[i]);
        }
      }
      // 4) Per-lane diversity: top candidates in each of the 7 lanes
      const byLane = Array.from({ length: 7 }, () => []);
      for (let i = 0; i < vals.length; i++) {
        const lane = Math.max(0, Math.min(6, Math.round(vals[i].s.x + 3)));
        if (byLane[lane].length < 25) byLane[lane].push(vals[i]);
      }
      let round = 0;
      while (selected.length < beam && round < 25) {
        let added = false;
        for (let lane = 0; lane < 7 && selected.length < beam; lane++) {
          const item = byLane[lane][round];
          if (item && !seen.has(item)) {
            selected.push(item);
            seen.add(item);
            added = true;
          }
        }
        if (!added) break;
        round++;
      }
      frontier = selected;
    }
  }

  if (!bestFinish) return null;
  const rawActions = buildActionsFromNode(bestFinish, K, ACTIONS);
  const run = verifyDoubleRun(road, rawActions, SIM_OPTS);
  return {
    agentId: opts.agentId ?? "tas_speed_beam_v2",
    run,
    notes: `v2 lane-diverse DP-boost beam (beam=${beam}, K=${K}, mode=${mode}, boostW=${boostW}, stickyP=${stickyP}, vzW=${vzW}, jumpAssist=false).`,
    solverMeta: {
      solver_type: "tas_speed_beam_v2",
      beam,
      steps_per_decision: K,
      action_mode: mode,
      boost_hint_weight: boostW,
      sticky_penalty: stickyP,
      vz_weight: vzW,
      evaluated_rollouts: evaluated,
      elapsed_ms: Date.now() - t0,
    },
  };
}

/**
 * Local polish:
 * 1) Replace non-full-throttle contiguous segments with full throttle.
 * 2) Remove unnecessary jump pulses.
 * 3) Shift jump pulses earlier/later by -4..+4 ticks.
 * 4) Full-replay check for strictly fewer ticks (or equal ticks + more boost ticks).
 */
export function runLocalPolish(road, actions) {
  let best = actions.slice();
  let bestRun = replayActions(road, best, SIM_OPTS);
  let checks = 0;
  let imps = 0;

  const isBetter = (candRun) => {
    if (candRun.state.phase !== "finished") return false;
    if (candRun.state.steps < bestRun.state.steps) return true;
    if (candRun.state.steps === bestRun.state.steps && candRun.state.boostTicks > bestRun.state.boostTicks) return true;
    return false;
  };

  // Pass 1: full throttle segments
  let changed = true;
  let guard = 0;
  while (changed && guard++ < 4) {
    changed = false;
    const segs = [];
    for (let i = 0; i < best.length; ) {
      const tVal = Number(best[i].split(":")[1]);
      if (tVal < 31) {
        let j = i + 1;
        while (j < best.length && Number(best[j].split(":")[1]) === tVal) j++;
        segs.push([i, j]);
        i = j;
      } else i++;
    }
    for (const [a, b] of segs) {
      const cand = best.slice();
      for (let k = a; k < b; k++) {
        const [s, , j] = cand[k].split(":");
        cand[k] = `${s}:31:${j}`;
      }
      checks++;
      const r = replayActions(road, cand, SIM_OPTS);
      if (isBetter(r)) {
        best = r.actions;
        bestRun = r;
        imps++;
        changed = true;
      }
    }

    // Pass 2: remove unnecessary jump pulses
    for (let i = 0; i < best.length; ) {
      if (best[i].endsWith(":1")) {
        let j = i + 1;
        while (j < best.length && best[j].endsWith(":1")) j++;
        const cand = best.slice();
        for (let k = i; k < j; k++) {
          const [s, t] = cand[k].split(":");
          cand[k] = `${s}:${t}:0`;
        }
        checks++;
        const r = replayActions(road, cand, SIM_OPTS);
        if (isBetter(r)) {
          best = r.actions;
          bestRun = r;
          imps++;
          changed = true;
        }
        i = j;
      } else i++;
    }

    // Pass 3: shift jump pulses by -6..+6 ticks
    const jumps = [];
    for (let i = 0; i < best.length; ) {
      if (best[i].endsWith(":1")) {
        let j = i + 1;
        while (j < best.length && best[j].endsWith(":1")) j++;
        jumps.push([i, j]);
        i = j;
      } else i++;
    }
    for (const [a, b] of jumps) {
      const len = Math.min(b - a, 4);
      for (const delta of [-6, -4, -3, -2, -1, 1, 2, 3, 4, 6]) {
        const na = a + delta;
        if (na < 0 || na + len > best.length) continue;
        const cand = best.slice();
        for (let k = a; k < b; k++) {
          const [s, t] = cand[k].split(":");
          cand[k] = `${s}:${t}:0`;
        }
        for (let k = na; k < na + len; k++) {
          const [s, t] = cand[k].split(":");
          cand[k] = `${s}:${t}:1`;
        }
        checks++;
        const r = replayActions(road, cand, SIM_OPTS);
        if (isBetter(r)) {
          best = r.actions;
          bestRun = r;
          imps++;
          changed = true;
          break;
        }
      }
    }
  }

  return { actions: best, run: bestRun, checks, imps };
}

/**
 * Targeted LNS window re-search:
 * Given a solved trajectory, re-optimize overlapping windows [t0, t0+W] with a
 * fine-grained mini-beam (K=4, fast throttle=1 + steer/jump) to shave ticks!
 */
export function runWindowLNS(levelId, baseActions, opts = {}) {
  const t0All = Date.now();
  const { road } = findRoadById(levelId);
  const K = opts.K ?? 4;
  const miniBeam = opts.miniBeam ?? 140;
  const winLen = opts.winLen ?? 240;
  const stride = opts.stride ?? 120;
  const ACTIONS = makeQuantizedActions(opts.mode ?? "fast");
  const { dp: boostDP } = precomputeBoostDP(road, 0.88, 0.72);

  let best = baseActions.slice();
  let bestSteps = replayActions(road, best, SIM_OPTS).state.steps;
  let totalChecks = 0;
  let totalImps = 0;

  // First record exact state snapshots along `best`
  const traceStates = (acts) => {
    const snaps = [];
    const s = new ShipState();
    s.reset(road);
    snaps.push(new ShipState().copyFrom(s));
    const tmp = { steer: 0, throttle: 0, jump: false };
    const q = { steer: 0, throttle: 0, jump: false };
    for (let i = 0; i < acts.length; i++) {
      decodeAction(acts[i], tmp);
      quantize(tmp, q);
      stepShip(road, s, q, SIM_OPTS);
      snaps.push(new ShipState().copyFrom(s));
    }
    return snaps;
  };

  for (let pass = 0; pass < (opts.passes ?? 1); pass++) {
    const snaps = traceStates(best);
    let passImps = 0;
    for (let startT = 0; startT < best.length - 60; startT += stride) {
      const endT = Math.min(best.length, startT + winLen);
      const startState = snaps[startT];
      const targetState = snaps[endT];
      if (!startState || !targetState || startState.phase !== "alive") continue;
      const targetZ = targetState.z;
      const targetIsFinish = endT >= best.length;

      let frontier = [{ s: new ShipState().copyFrom(startState), parent: null, action: -1, sc: 0 }];
      const maxD = Math.ceil((endT - startT) / K);
      let foundAlt = null;

      for (let d = 0; d < maxD && frontier.length > 0; d++) {
        const next = new Map();
        for (let i = 0; i < frontier.length; i++) {
          const node = frontier[i];
          for (let a = 0; a < ACTIONS.length; a++) {
            const act = ACTIONS[a];
            const s = new ShipState().copyFrom(node.s);
            totalChecks++;
            for (let k = 0; k < K && s.phase === "alive"; k++) {
              stepShip(road, s, act, SIM_OPTS);
            }
            if (s.phase === "dead") continue;
            if (targetIsFinish && s.phase === "finished") {
              if (!foundAlt || s.steps < foundAlt.s.steps) {
                foundAlt = { s, parent: node, action: a };
              }
              continue;
            }
            if (!targetIsFinish && s.z >= targetZ && s.phase === "alive") {
              // Check if we can splice with tail! Only consider if faster or higher speed/close state
              if (s.steps < targetState.steps || (s.steps === targetState.steps && s.vz > targetState.vz + 0.3)) {
                if (!foundAlt || effectiveZ(s) > effectiveZ(foundAlt.s)) {
                  foundAlt = { s, parent: node, action: a };
                }
              }
            }
            const r = Math.max(0, Math.min(road.length - 1, Math.floor(s.z / ROW_D)));
            const c = Math.max(0, Math.min(6, Math.round(s.x + 3)));
            const sc = effectiveZ(s) + boostDP[r * 7 + c] * 0.9 + (s.grounded && s.groundTile === Tile.Boost ? 1.0 : 0);
            const iz = Math.round(s.z * 3);
            const ix = Math.round(s.x * 5) + 25;
            const iy = Math.max(-20, Math.min(36, Math.round(s.y * 4))) + 20;
            const iv = Math.round(s.vz * 2);
            const key = (((iz * 60 + ix) * 64 + iy) * 60 + iv) * 2 + (s.grounded ? 1 : 0);
            const prev = next.get(key);
            if (!prev || sc > prev.sc) {
              next.set(key, { s, parent: node, action: a, sc });
            }
          }
        }
        if (targetIsFinish && foundAlt) break;
        const vals = [...next.values()];
        if (vals.length <= miniBeam) {
          frontier = vals;
        } else {
          vals.sort((a, b) => b.sc - a.sc);
          frontier = vals.slice(0, miniBeam);
        }
      }

      if (foundAlt) {
        const seg = buildActionsFromNode(foundAlt, K, ACTIONS);
        const cand = targetIsFinish
          ? best.slice(0, startT).concat(seg)
          : best.slice(0, startT).concat(seg, best.slice(endT));
        const r = replayActions(road, cand, SIM_OPTS);
        if (r.state.phase === "finished" && r.state.steps < bestSteps) {
          best = r.actions;
          bestSteps = r.state.steps;
          passImps++;
          totalImps++;
          break; // restart snapshots on next pass
        }
      }
    }
    if (passImps === 0) break;
  }

  return { actions: best, checks: totalChecks, imps: totalImps, elapsedMs: Date.now() - t0All };
}
