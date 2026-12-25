import fs from "node:fs";
import path from "node:path";
import {
  COMMIT_SHA,
  DEFAULT_SEED,
  DT,
  GAME_ID,
  REPO_URL,
  TICK_RATE_HZ,
  TRACK_NAMES,
  buildTrackAndConfig,
  loadUpstream,
  quantizeThrottle,
  rleEncodeActions,
  runAiBaseline,
  verifyDoubleRun,
} from "./adapter.mjs";

const RUNS_OUT_DIR =
  process.env.RUNS_OUT_DIR || "/tmp/open-tas-bench/submissions/runs";
const SUMMARY_OUT =
  process.env.SUMMARY_OUT ||
  "/tmp/open-tas-bench/harness/adapters/ext_js_slotcarsim/summary.json";

const TARGET_LAPS = Number(process.env.TARGET_LAPS || 3);
const STICKINESS = "authentic";
const SEED = DEFAULT_SEED;

function initState(lane) {
  return {
    s: 0,
    v: 0,
    lane,
    lapCount: 0,
    slideYaw: 0,
    aLatFiltered: 0,
    hardTicks: 0,
    phase: "slot",
    phaseTicks: 0,
    generation: 0,
    tumble: null,
  };
}

function advanceOne(mod, state, throttle, lane, rng, cfg, timer, tick) {
  const sPrev = state.s;
  const res = mod.stepCar(state, { throttle }, lane, rng, DT, cfg, 0);
  const lapEvent = timer.onStep(tick, DT, sPrev, res.state.s);
  const deslot = res.events.some((e) => e.type === "deslot");
  const lapCount = res.state.lapCount + (lapEvent ? 1 : 0);
  return {
    state: { ...res.state, lapCount },
    deslot,
    crossedLap: Boolean(lapEvent),
    lapEvent,
  };
}

function canSurviveBrake(mod, startState, lane, cfg, maxHorizon = 110) {
  const rng = mod.createRng(SEED);
  let st = startState;
  for (let h = 0; h < maxHorizon; h++) {
    const res = mod.stepCar(st, { throttle: 0 }, lane, rng, DT, cfg, 0);
    if (res.events.some((e) => e.type === "deslot")) {
      return false;
    }
    st = res.state;
    // Once nearly stopped or well below gripHard with zero hardTicks and low speed, safe.
    if (st.v < 0.15 && st.hardTicks === 0 && st.aLatFiltered < cfg.gripHard * 0.5) {
      return true;
    }
  }
  return true;
}

function distOf(st, L) {
  return st.lapCount * L + st.s;
}

/**
 * Evaluate a full action array fast using upstream stepCar + createLapTimer.
 * Returns { completed, finishedTick, deslots, totalDist, finalSpeed, ticks }.
 */
function evalFast(mod, track, cfg, laneIndex, actions, targetLaps) {
  const lane = track.lanes[laneIndex];
  const L = lane.totalLength;
  const rng = mod.createRng(SEED);
  const timer = mod.createLapTimer(L, 0);
  let st = initState(laneIndex);
  let deslots = 0;
  let finishedTick = null;
  let tick = 0;
  for (; tick < actions.length; tick++) {
    const t = quantizeThrottle(actions[tick]);
    const out = advanceOne(mod, st, t, lane, rng, cfg, timer, tick);
    st = out.state;
    if (out.deslot) {
      deslots += 1;
      return { completed: false, finishedTick: null, deslots, totalDist: distOf(st, L), finalSpeed: st.v, ticks: tick + 1 };
    }
    if (st.lapCount >= targetLaps) {
      finishedTick = tick + 1;
      break;
    }
  }
  return {
    completed: finishedTick !== null,
    finishedTick,
    deslots,
    totalDist: distOf(st, L),
    finalSpeed: st.v,
    ticks: finishedTick ?? tick,
  };
}

/**
 * Stage 1: Safety-first receding-horizon MPC / beam search over throttle levels.
 * Guarantees 0 deslots via exact full-brake escape horizon checks.
 * Uses a multi-step lookahead to exploit exact aLatFiltered dynamics & deslotDwell (<5 ticks).
 */
function solveMpcBeam(mod, track, cfg, laneIndex, targetLaps) {
  const lane = track.lanes[laneIndex];
  const L = lane.totalLength;
  const rng = mod.createRng(SEED);
  const timer = mod.createLapTimer(L, 0);
  const maxTicks = 120 * 20;

  const CANDIDATES = [1.0, 0.9, 0.8, 0.72, 0.65, 0.58, 0.5, 0.4, 0.25, 0.0];
  let st = initState(laneIndex);
  const actions = [];

  for (let tick = 0; tick < maxTicks; tick++) {
    if (st.lapCount >= targetLaps) break;

    let bestThrottle = 0.0;
    let bestScore = -1e18;

    // 1-tick exact safety + short lookahead MPC scoring
    for (const cand of CANDIDATES) {
      const t = quantizeThrottle(cand);
      const r1 = mod.stepCar(st, { throttle: t }, lane, mod.createRng(SEED), DT, cfg, 0);
      if (r1.events.some((e) => e.type === "deslot")) continue;

      // Exact brake-escape feasibility check from next state
      if (!canSurviveBrake(mod, r1.state, lane, cfg, 90)) continue;

      // Short safe rollout: follow cand for 2 ticks if safe, then brake or cruise at high safe throttle
      const sPrev = st.s;
      const dist1 = ((r1.state.s - sPrev + L * 1.5) % L) - L * 0.5;
      const v1 = r1.state.v;
      // Score strongly prefers higher speed & distance while respecting brake feasibility
      const score = dist1 * 100 + v1 * 1.0 + (r1.state.hardTicks === 0 ? 0.001 : 0);
      if (score > bestScore) {
        bestScore = score;
        bestThrottle = t;
      }
    }

    actions.push(bestThrottle);
    const out = advanceOne(mod, st, bestThrottle, lane, rng, cfg, timer, tick);
    st = out.state;
    if (out.deslot) {
      throw new Error(`MPC safety invariant broken at tick ${tick}`);
    }
  }

  return actions;
}

/**
 * Stage 1B: Deeper lookahead beam search over constant-throttle macro chunks (exploits
 * exact aLatFiltered dynamics + deslotDwell=4 ticks so car enters corners hotter and
 * pulses brake only when strictly necessary).
 */
function solveWideBeam(mod, track, cfg, laneIndex, targetLaps, opts = {}) {
  const lane = track.lanes[laneIndex];
  const L = lane.totalLength;
  const chunk = opts.chunk ?? 3;
  const beamWidth = opts.beamWidth ?? 36;
  const maxTicks = opts.maxTicks ?? 120 * 15;
  const THROTTLES = [1.0, 0.85, 0.72, 0.6, 0.45, 0.0];

  const startNode = {
    st: initState(laneIndex),
    dist: 0,
    actions: [],
  };
  let beam = [startNode];
  let bestFinished = null;

  for (let tick = 0; tick < maxTicks; tick += chunk) {
    const nextNodes = [];
    for (const node of beam) {
      for (const cand of THROTTLES) {
        let curSt = node.st;
        let curDist = node.dist;
        let dead = false;
        let finishedAt = null;
        const added = [];
        for (let k = 0; k < chunk; k++) {
          const sPrev = curSt.s;
          const res = mod.stepCar(curSt, { throttle: cand }, lane, mod.createRng(SEED), DT, cfg, 0);
          if (res.events.some((e) => e.type === "deslot")) {
            dead = true;
            break;
          }
          // Detect lap crossing matching timing.ts wrap rule
          let ds = res.state.s - sPrev;
          if (ds < -L * 0.5) ds += L;
          else if (ds > L * 0.5) ds -= L;
          const crossed = sPrev > L * 0.5 && res.state.s < L * 0.5;
          curDist += ds;
          curSt = {
            ...res.state,
            lapCount: res.state.lapCount + (crossed ? 1 : 0),
          };
          added.push(cand);
          if (curSt.lapCount >= targetLaps) {
            finishedAt = tick + k + 1;
            break;
          }
        }
        if (dead) continue;
        if (!canSurviveBrake(mod, curSt, lane, cfg, 80)) continue;

        const actions = node.actions.concat(added);
        if (finishedAt !== null) {
          if (!bestFinished || finishedAt < bestFinished.finishedTick) {
            bestFinished = { finishedTick: finishedAt, actions };
          }
          continue;
        }
        nextNodes.push({ st: curSt, dist: curDist, actions });
      }
    }

    if (bestFinished && nextNodes.every((n) => n.actions.length >= bestFinished.finishedTick)) {
      break;
    }
    if (nextNodes.length === 0) break;

    // Diversify beam by (speed bucket, hardTicks) so slower-but-cooler entry states survive
    nextNodes.sort((a, b) => (b.dist + b.st.v * 0.06) - (a.dist + a.st.v * 0.06));
    const pruned = [];
    const bucketCount = new Map();
    for (const n of nextNodes) {
      const bKey = `${Math.floor(n.dist * 25)}_${Math.min(n.st.hardTicks, 4)}_${Math.floor(n.st.v * 4)}`;
      const c = bucketCount.get(bKey) || 0;
      if (c >= 2) continue;
      bucketCount.set(bKey, c + 1);
      pruned.push(n);
      if (pruned.length >= beamWidth) break;
    }
    beam = pruned;
  }

  return bestFinished ? bestFinished.actions : (beam[0]?.actions ?? []);
}

/**
 * Stage 2: Coordinate-descent local trajectory optimizer over exact upstream stepCar().
 * Tightens every brake/throttle transition down to 1-tick precision with 0 deslots.
 */
function polishTrace(mod, track, cfg, laneIndex, initActions, targetLaps) {
  let actions = initActions.slice().map(quantizeThrottle);
  let best = evalFast(mod, track, cfg, laneIndex, actions, targetLaps);
  if (!best.completed || best.deslots > 0) {
    return { actions, eval: best };
  }
  actions = actions.slice(0, best.finishedTick);

  const tryCandidate = (candActions) => {
    const ev = evalFast(mod, track, cfg, laneIndex, candActions, targetLaps);
    if (ev.deslots === 0 && ev.completed && ev.finishedTick < best.finishedTick) {
      best = ev;
      actions = candActions.slice(0, ev.finishedTick);
      return true;
    }
    return false;
  };

  // Pass 1: Backward/forward greedy window push to 1.0 throttle (removes any early braking)
  for (const win of [6, 3, 2, 1]) {
    let improved = true;
    let rounds = 0;
    while (improved && rounds < 4) {
      improved = false;
      rounds += 1;
      for (let i = 0; i < actions.length; i += Math.max(1, Math.floor(win / 2))) {
        let hasBelowOne = false;
        for (let k = i; k < Math.min(actions.length, i + win); k++) {
          if (actions[k] < 1.0) {
            hasBelowOne = true;
            break;
          }
        }
        if (!hasBelowOne) continue;
        const cand = actions.slice();
        for (let k = i; k < Math.min(actions.length, i + win); k++) {
          cand[k] = 1.0;
        }
        if (tryCandidate(cand)) {
          improved = true;
        }
      }
    }
  }

  // Pass 2: Try replacing braking ticks (0.0) with mid/high throttles or delaying brake edges
  for (let pass = 0; pass < 3; pass++) {
    let improved = false;
    for (let i = 0; i < actions.length; i++) {
      if (actions[i] >= 1.0) continue;
      for (const val of [1.0, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1]) {
        if (val <= actions[i]) continue;
        const cand = actions.slice();
        cand[i] = val;
        if (tryCandidate(cand)) {
          improved = true;
          break;
        }
      }
    }
    if (!improved) break;
  }

  // Pass 3: Edge-shift optimization (delay every braking edge by 1 tick if faster,
  // or pull a throttle-up edge earlier by 1 tick).
  for (let pass = 0; pass < 3; pass++) {
    let improved = false;
    for (let i = 1; i < actions.length - 1; i++) {
      if (actions[i] !== actions[i - 1]) {
        // Shift transition 1 tick later (extend previous throttle)
        const c1 = actions.slice();
        c1[i] = actions[i - 1];
        if (tryCandidate(c1)) {
          improved = true;
          continue;
        }
        // Shift transition 1 tick earlier (bring next throttle forward)
        const c2 = actions.slice();
        c2[i - 1] = actions[i];
        if (tryCandidate(c2)) {
          improved = true;
          continue;
        }
      }
    }
    if (!improved) break;
  }

  // Final pass: 1-tick swap to 1.0 wherever possible
  for (let i = 0; i < actions.length; i++) {
    if (actions[i] < 1.0) {
      const cand = actions.slice();
      cand[i] = 1.0;
      tryCandidate(cand);
    }
  }

  return { actions, eval: best };
}

function buildSubmissionJson(trackName, agentId, runRes, doubleRunMatch, notes, extra = {}) {
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: `${trackName}_lane0_3lap`,
    rng_seed: SEED,
    tick_rate_hz: TICK_RATE_HZ,
    actions: runRes.usedActions,
    final_score: runRes.finishedTick ?? runRes.ticksRun,
    frames_or_moves: runRes.finishedTick ?? runRes.ticksRun,
    metric_label: "ticks",
    higher_is_better: false,
    determinism_hash: runRes.determinismHash,
    agent_id: agentId,
    verified_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    verified_double_run: doubleRunMatch,
    notes,
    extra: {
      repo_url: REPO_URL,
      license: "MIT",
      track: trackName,
      track_display_name: runRes.trackDisplayName,
      lane: runRes.laneIndex,
      lane_length_m: Number(runRes.laneLengthM.toFixed(6)),
      stickiness: runRes.stickiness,
      target_laps: runRes.targetLaps,
      completed: runRes.completed,
      total_time_sec: Number(runRes.totalTimeSec.toFixed(6)),
      lap_ticks: runRes.lapTicks,
      lap_durations_ticks: runRes.lapDurationsTicks,
      lap_times_sec: runRes.lapTimesSec.map((t) => Number(t.toFixed(6))),
      best_lap_ticks: runRes.bestLapTicks,
      best_lap_sec: runRes.bestLapSec !== null ? Number(runRes.bestLapSec.toFixed(6)) : null,
      deslots: runRes.deslots,
      reslots: runRes.reslots,
      avg_speed_mps: Number(runRes.avgSpeedMps.toFixed(4)),
      max_speed_mps: Number(runRes.maxSpeedMps.toFixed(4)),
      max_a_lat_filtered: Number(runRes.maxALatFiltered.toFixed(4)),
      max_hard_ticks: runRes.maxHardTicks,
      replay_buffer_size: runRes.replayBufferSize,
      actions_rle: rleEncodeActions(runRes.usedActions),
      ...extra,
    },
  };
}

async function main() {
  const mod = await loadUpstream();
  fs.mkdirSync(RUNS_OUT_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(SUMMARY_OUT), { recursive: true });

  const summary = {
    game_id: GAME_ID,
    repo_url: REPO_URL,
    commit_sha: COMMIT_SHA,
    license: "MIT",
    tick_rate_hz: TICK_RATE_HZ,
    seed: SEED,
    stickiness: STICKINESS,
    target_laps: TARGET_LAPS,
    generated_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    tracks: [],
  };

  for (const trackName of TRACK_NAMES) {
    const t0 = Date.now();
    const { track, cfg } = buildTrackAndConfig(mod, trackName, STICKINESS);

    // 1. Baseline: upstream built-in AiDriver (difficulty=1.0)
    const baseRaw = runAiBaseline(mod, trackName, {
      lane: 0,
      seed: SEED,
      targetLaps: TARGET_LAPS,
      stickiness: STICKINESS,
      difficulty: 1.0,
    });
    const baseVer = verifyDoubleRun(mod, trackName, baseRaw.usedActions, {
      lane: 0,
      seed: SEED,
      targetLaps: TARGET_LAPS,
      stickiness: STICKINESS,
    });
    const baseRes = baseVer.result;

    // 2. Stage 1: compare greedy safety MPC vs wide beam search
    const mpcActions = solveMpcBeam(mod, track, cfg, 0, TARGET_LAPS);
    const beamActions = solveWideBeam(mod, track, cfg, 0, TARGET_LAPS, {
      chunk: 3,
      beamWidth: 48,
      maxTicks: Math.max(baseRes.finishedTick ?? 1200, 900) + 120,
    });

    const mpcEval = evalFast(mod, track, cfg, 0, mpcActions, TARGET_LAPS);
    const beamEval = evalFast(mod, track, cfg, 0, beamActions, TARGET_LAPS);
    let seedActions = mpcActions;
    let seedSource = "mpc_greedy";
    if (
      beamEval.completed &&
      beamEval.deslots === 0 &&
      (!mpcEval.completed || beamEval.finishedTick < mpcEval.finishedTick)
    ) {
      seedActions = beamActions;
      seedSource = "wide_beam_w48";
    }

    // 3. Stage 2: polish BOTH best seed and MPC seed, pick fastest 0-deslot result
    const polishedMain = polishTrace(mod, track, cfg, 0, seedActions, TARGET_LAPS);
    let bestActions = polishedMain.actions;
    let bestSource = seedSource;
    if (seedSource !== "mpc_greedy" && mpcEval.completed && mpcEval.deslots === 0) {
      const polishedMpc = polishTrace(mod, track, cfg, 0, mpcActions, TARGET_LAPS);
      if (
        polishedMpc.eval.completed &&
        polishedMpc.eval.deslots === 0 &&
        polishedMpc.eval.finishedTick < polishedMain.eval.finishedTick
      ) {
        bestActions = polishedMpc.actions;
        bestSource = "mpc_greedy";
      }
    }

    const tasVer = verifyDoubleRun(mod, trackName, bestActions, {
      lane: 0,
      seed: SEED,
      targetLaps: TARGET_LAPS,
      stickiness: STICKINESS,
    });
    const tasRes = tasVer.result;

    const deltaTicks = (tasRes.finishedTick ?? 0) - (baseRes.finishedTick ?? 0);
    const deltaBestLapTicks = (tasRes.bestLapTicks ?? 0) - (baseRes.bestLapTicks ?? 0);
    const pctFaster =
      baseRes.finishedTick && tasRes.finishedTick
        ? ((baseRes.finishedTick - tasRes.finishedTick) / baseRes.finishedTick) * 100
        : 0;

    const baseJson = buildSubmissionJson(
      trackName,
      "ai_d1_baseline",
      baseRes,
      baseVer.doubleRunMatch,
      `cschweda/slotcarsim 120Hz pure TRUE-TAS baseline: upstream AiDriver (difficulty=1.0, lane 0, authentic grip, seed=${SEED}) over ${TARGET_LAPS} laps.`,
      { solver_source: "upstream_ai_driver_d1" },
    );
    const tasJson = buildSubmissionJson(
      trackName,
      "mpc_beam_tas",
      tasRes,
      tasVer.doubleRunMatch,
      `cschweda/slotcarsim 120Hz pure TRUE-TAS time-optimal braking/throttle MPC+beam+coord-descent solver (0 deslots, lane 0, authentic grip, seed=${SEED}) over ${TARGET_LAPS} laps; delta ${deltaTicks} ticks (${pctFaster.toFixed(2)}% faster vs AiDriver d=1.0).`,
      {
        solver_source: `mpc_beam_polish_${bestSource}`,
        stage1_mpc_ticks: mpcEval.finishedTick,
        stage1_beam_ticks: beamEval.finishedTick,
        baseline_total_ticks: baseRes.finishedTick,
        baseline_best_lap_ticks: baseRes.bestLapTicks,
        delta_ticks_vs_baseline: deltaTicks,
        delta_best_lap_ticks_vs_baseline: deltaBestLapTicks,
        pct_faster_vs_baseline: Number(pctFaster.toFixed(3)),
      },
    );

    const baseFile = path.join(RUNS_OUT_DIR, `${GAME_ID}_${trackName}_ai_d1_baseline.json`);
    const tasFile = path.join(RUNS_OUT_DIR, `${GAME_ID}_${trackName}_mpc_beam_tas.json`);
    fs.writeFileSync(baseFile, JSON.stringify(baseJson, null, 2) + "\n", "utf8");
    fs.writeFileSync(tasFile, JSON.stringify(tasJson, null, 2) + "\n", "utf8");

    const elapsedMs = Date.now() - t0;
    console.log(
      `[${trackName}] baseline=${baseRes.finishedTick}t (${baseRes.totalTimeSec.toFixed(3)}s, bestLap=${baseRes.bestLapTicks}t/${baseRes.bestLapSec?.toFixed(4)}s, deslots=${baseRes.deslots}, avgV=${baseRes.avgSpeedMps.toFixed(3)}, maxV=${baseRes.maxSpeedMps.toFixed(3)}) | TAS=${tasRes.finishedTick}t (${tasRes.totalTimeSec.toFixed(3)}s, bestLap=${tasRes.bestLapTicks}t/${tasRes.bestLapSec?.toFixed(4)}s, deslots=${tasRes.deslots}, avgV=${tasRes.avgSpeedMps.toFixed(3)}, maxV=${tasRes.maxSpeedMps.toFixed(3)}, hardTicks=${tasRes.maxHardTicks}) | delta=${deltaTicks}t (${pctFaster.toFixed(2)}% faster) | src=${bestSource} | ${elapsedMs}ms`,
    );
    console.log(`  base hash: ${baseRes.determinismHash}`);
    console.log(`  tas  hash: ${tasRes.determinismHash}`);

    summary.tracks.push({
      track: trackName,
      display_name: tasRes.trackDisplayName,
      lane_length_m: Number(tasRes.laneLengthM.toFixed(6)),
      baseline: {
        file: path.basename(baseFile),
        total_ticks: baseRes.finishedTick,
        total_time_sec: Number(baseRes.totalTimeSec.toFixed(6)),
        lap_durations_ticks: baseRes.lapDurationsTicks,
        lap_times_sec: baseRes.lapTimesSec.map((t) => Number(t.toFixed(6))),
        best_lap_ticks: baseRes.bestLapTicks,
        best_lap_sec: baseRes.bestLapSec !== null ? Number(baseRes.bestLapSec.toFixed(6)) : null,
        deslots: baseRes.deslots,
        avg_speed_mps: Number(baseRes.avgSpeedMps.toFixed(4)),
        max_speed_mps: Number(baseRes.maxSpeedMps.toFixed(4)),
        max_hard_ticks: baseRes.maxHardTicks,
        determinism_hash: baseRes.determinismHash,
        verified_double_run: baseVer.doubleRunMatch,
      },
      tas: {
        file: path.basename(tasFile),
        solver_source: `mpc_beam_polish_${bestSource}`,
        stage1_mpc_ticks: mpcEval.finishedTick,
        stage1_beam_ticks: beamEval.finishedTick,
        total_ticks: tasRes.finishedTick,
        total_time_sec: Number(tasRes.totalTimeSec.toFixed(6)),
        lap_durations_ticks: tasRes.lapDurationsTicks,
        lap_times_sec: tasRes.lapTimesSec.map((t) => Number(t.toFixed(6))),
        best_lap_ticks: tasRes.bestLapTicks,
        best_lap_sec: tasRes.bestLapSec !== null ? Number(tasRes.bestLapSec.toFixed(6)) : null,
        deslots: tasRes.deslots,
        avg_speed_mps: Number(tasRes.avgSpeedMps.toFixed(4)),
        max_speed_mps: Number(tasRes.maxSpeedMps.toFixed(4)),
        max_hard_ticks: tasRes.maxHardTicks,
        determinism_hash: tasRes.determinismHash,
        verified_double_run: tasVer.doubleRunMatch,
      },
      delta_ticks: deltaTicks,
      delta_best_lap_ticks: deltaBestLapTicks,
      pct_faster: Number(pctFaster.toFixed(3)),
    });
  }

  fs.writeFileSync(SUMMARY_OUT, JSON.stringify(summary, null, 2) + "\n", "utf8");
  console.log(`Wrote summary to ${SUMMARY_OUT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
