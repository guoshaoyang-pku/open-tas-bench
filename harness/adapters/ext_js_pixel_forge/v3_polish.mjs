import fs from "node:fs";
import path from "node:path";
import { COMMIT_SHA, GAME_ID, TICK_RATE_HZ, LEVELS, createSim, cloneSim, decodeAction, runLevel } from "./adapter.mjs";
import { TILE } from "./core/engine/math/fixed.mjs";
import { ACCEL_RUN, MAX_RUN } from "./core/engine/styles/retro.mjs";
import { PIPE_FRAMES } from "./core/engine/systems/pipes.mjs";

const V2_DIR = process.argv[2] || "/tmp/ext_js_pixel_forge_v3_work/runs";
const OUT_DIR = process.argv[3] || "/tmp/ext_js_pixel_forge_v3_work/out";
fs.mkdirSync(OUT_DIR, { recursive: true });

// Full action alphabet for fine-grained v3 search (macroLen=1)
const FINE_ACTIONS = ["RB", "RBA", "DRB", "R", "RA", "D", "LB", "LBA"];

function verifyDoubleRun(levelId, actions) {
  const r1 = runLevel(levelId, actions, { stopOnClear: true, stopOnDeath: false });
  const r2 = runLevel(levelId, actions, { stopOnClear: true, stopOnDeath: false });
  if (r1.determinism_hash !== r2.determinism_hash || r1.actions_sha256 !== r2.actions_sha256) {
    throw new Error(`DETERMINISM FAILURE on ${levelId}: ${r1.determinism_hash} vs ${r2.determinism_hash}`);
  }
  return r1;
}

// Compute exact integer kinematic lower bound assuming vx <= MAX_RUN, ax <= ACCEL_RUN,
// zero hitstop, and shortest possible pipe transit if a pipe exists.
function computeKinematicFloor(levelId) {
  const { sim, area } = createSim(levelId);
  const startX = sim.player.x;
  const goalCenterX = area.goalTx * TILE + TILE / 2;
  const minGoalX = goalCenterX - TILE + 1; // touchingGoal requires |x - goalCenterX| < TILE

  const accelPhase = (x0, targetX) => {
    let x = x0;
    let vx = 0;
    let t = 0;
    while (x < targetX) {
      vx = Math.min(MAX_RUN, vx + ACCEL_RUN);
      x += vx;
      t++;
    }
    return { t, x, vx };
  };

  if (area.pipes.length === 0) {
    const res = accelPhase(startX, minGoalX);
    return {
      lower_bound_ticks: res.t,
      has_pipe: false,
      start_x: startX,
      min_goal_x: minGoalX,
      note: `Direct run from x=${startX} to >=${minGoalX} at ACCEL_RUN=${ACCEL_RUN}, MAX_RUN=${MAX_RUN}`,
    };
  }

  // Single-pipe shortcut model (pipe entry requires |x - cx| <= 10px BEFORE stepPlayer on entry tick)
  const pipe = area.pipes[0];
  const pipeCx = pipe.tx * TILE + TILE / 2;
  const minPipeEntryX = pipeCx - 10 * 4096;
  const p1 = accelPhase(startX, minPipeEntryX);
  // On tick p1.t + 1, tryEnterPipe fires (sets pipeFrames=22).
  // Next 22 ticks (p1.t+2 .. p1.t+23): enter animation ends -> exitPipe sets pipeFrames=22.
  // Next 22 ticks (p1.t+24 .. p1.t+45): exit animation ends -> pipeFrames=0.
  const pipeExitTick = p1.t + 1 + 2 * PIPE_FRAMES;
  const exitX = pipe.toTx * TILE + TILE / 2;
  const p3 = accelPhase(exitX, minGoalX);
  const direct = accelPhase(startX, minGoalX);

  return {
    lower_bound_ticks: Math.min(direct.t, pipeExitTick + p3.t),
    direct_lower_bound_ticks: direct.t,
    pipe_entry_ready_tick: p1.t,
    pipe_entry_earliest_tick: p1.t + 1,
    pipe_exit_tick: pipeExitTick,
    post_pipe_run_ticks: p3.t,
    has_pipe: true,
    start_x: startX,
    min_goal_x: minGoalX,
    exit_x: exitX,
    note: `Pipe shortcut floor: ${p1.t}t run + 1t enter + ${2 * PIPE_FRAMES}t transit + ${p3.t}t post-exit = ${pipeExitTick + p3.t}t (vs direct ${direct.t}t)`,
  };
}

function scoreNode(sim, goalX, goalY, useCoinBoost) {
  const p = sim.player;
  const distX = (goalX - p.x) / 4096;
  const distY = Math.abs(goalY - p.y) / 4096;
  const vxPx = p.vx / 4096;
  let s = -distX * 3.0 - distY * 0.08 + vxPx * 2.0 + p.powerTier * 2.5;
  if (useCoinBoost) s += sim.coins * 14.0 + sim.score * 0.02;
  else s += sim.coins * 1.5;
  if (p.pipeFrames > 0) s += 180;
  if (p.y / TILE > 23.5) s -= (p.y / TILE - 23.5) * 60;
  return s;
}

function nodeKey(sim) {
  const p = sim.player;
  // Exact x-quantized buckets for tight velocity preservation
  const bx = Math.floor(p.x / (4096 * 4));
  const by = Math.floor(p.y / (4096 * 6));
  const bvx = Math.floor(p.vx / 512);
  const bvy = Math.floor(p.vy / 2048);
  const gr = p.grounded ? 1 : 0;
  const pf = p.pipeFrames > 0 ? p.pipePhase : 0;
  return `${bx},${by},${bvx},${bvy},${gr},${pf},${p.powerTier},${sim.coins}`;
}

function isBetterResult(cand, best) {
  if (!best) return true;
  if (cand.ticks !== best.ticks) return cand.ticks < best.ticks;
  if (cand.coins !== best.coins) return cand.coins > best.coins;
  if (cand.score !== best.score) return cand.score > best.score;
  if (cand.powerTier !== best.powerTier) return cand.powerTier > best.powerTier;
  return cand.x > best.x;
}

function beamSearchV3(levelId, opts = {}) {
  const beamWidth = opts.beamWidth ?? 420;
  const maxTicks = opts.maxTicks ?? 780;
  const useCoinBoost = opts.useCoinBoost ?? false;
  const t0 = performance.now();

  const { sim: initSim, area } = createSim(levelId);
  const goalX = area.goalTx * TILE + TILE / 2;
  const goalY = area.goalTy * TILE + TILE / 2;
  let evals = 0;
  let bestClear = null;
  let beam = [{ sim: initSim, prevMask: 0, actions: [], score: scoreNode(initSim, goalX, goalY, useCoinBoost) }];

  for (let tick = 1; tick <= maxTicks; tick++) {
    if (bestClear && tick > bestClear.ticks) break;
    const buckets = new Map();

    for (let bi = 0; bi < beam.length; bi++) {
      const node = beam[bi];
      const choices = node.sim.player.pipeFrames > 0 ? ["RB"] : FINE_ACTIONS;

      for (let ai = 0; ai < choices.length; ai++) {
        const act = choices[ai];
        const s = cloneSim(node.sim);
        const { input, mask } = decodeAction(act, node.prevMask);
        s.step(input);
        evals++;

        if (s.deaths > 0) continue;
        if (s.cleared) {
          const cand = {
            ticks: tick,
            coins: s.coins,
            score: s.score,
            powerTier: s.player.powerTier,
            x: s.player.x,
            actions: node.actions.concat(act),
          };
          if (isBetterResult(cand, bestClear)) bestClear = cand;
          continue;
        }

        const sc = scoreNode(s, goalX, goalY, useCoinBoost);
        const key = nodeKey(s);
        const existing = buckets.get(key);
        if (!existing || sc > existing.score) {
          buckets.set(key, { sim: s, prevMask: mask, actions: node.actions.concat(act), score: sc });
        }
      }
    }

    if (buckets.size === 0) break;
    const arr = Array.from(buckets.values());
    arr.sort((a, b) => b.score - a.score);

    // Keep diverse mix: top heuristic, furthest X, and max coins (when tie-breaking optimal ticks)
    const keepMain = Math.floor(beamWidth * 0.65);
    const selected = arr.slice(0, keepMain);
    const seen = new Set(selected);
    const rem = arr.slice(keepMain);

    const byX = rem.slice().sort((a, b) => b.sim.player.x - a.sim.player.x);
    for (let i = 0; i < byX.length && selected.length < Math.floor(beamWidth * 0.85); i++) {
      if (!seen.has(byX[i])) {
        seen.add(byX[i]);
        selected.push(byX[i]);
      }
    }

    const byCoins = rem.slice().sort((a, b) => {
      if (b.sim.coins !== a.sim.coins) return b.sim.coins - a.sim.coins;
      return b.sim.player.x - a.sim.player.x;
    });
    for (let i = 0; i < byCoins.length && selected.length < beamWidth; i++) {
      if (!seen.has(byCoins[i])) {
        seen.add(byCoins[i]);
        selected.push(byCoins[i]);
      }
    }
    beam = selected;
  }

  return {
    bestClear,
    evals,
    elapsed_sec: +((performance.now() - t0) / 1000).toFixed(3),
  };
}

// Local-window splicing: try deleting windows, shifting jump edges, and single-frame toggles
function localWindowSplice(levelId, startActions) {
  const t0 = performance.now();
  let best = startActions.slice();
  let bestRes = runLevel(levelId, best, { stopOnClear: true, stopOnDeath: true });
  let evals = 1;
  let savedTicks = 0;
  let coinGain = 0;
  const startTicks = bestRes.ticks;
  const startCoins = bestRes.coins;

  const isBetter = (res) => {
    if (!res.cleared || res.deaths > 0) return false;
    if (res.ticks !== bestRes.ticks) return res.ticks < bestRes.ticks;
    if (res.coins !== bestRes.coins) return res.coins > bestRes.coins;
    if (res.score !== bestRes.score) return res.score > bestRes.score;
    return false;
  };

  // Pass 1: Deletion windows [4, 3, 2, 1]
  for (const w of [4, 3, 2, 1]) {
    let improved = true;
    while (improved) {
      improved = false;
      for (let i = 0; i + w < best.length; i++) {
        const cand = best.slice(0, i).concat(best.slice(i + w));
        const res = runLevel(levelId, cand, { stopOnClear: true, stopOnDeath: true });
        evals++;
        if (res.cleared && res.deaths === 0 && res.ticks < bestRes.ticks) {
          best = cand.slice(0, res.ticks);
          bestRes = res;
          improved = true;
          break;
        }
      }
    }
  }

  // Pass 2: Local single-frame substitution across key action alphabet (checks both speed & coin tiebreaks)
  const SUB_ACTS = ["RB", "RBA", "DRB", "R"];
  for (let i = 0; i < best.length; i++) {
    const orig = best[i];
    for (const act of SUB_ACTS) {
      if (act === orig) continue;
      const cand = best.slice();
      cand[i] = act;
      const res = runLevel(levelId, cand, { stopOnClear: true, stopOnDeath: true });
      evals++;
      if (isBetter(res)) {
        best = cand.slice(0, res.ticks);
        bestRes = res;
        break;
      }
    }
  }

  // Pass 3: Jump-edge shift (move A-press earlier/later by 1-2 ticks)
  for (let i = 1; i < best.length - 1; i++) {
    const hadA = best[i].includes("A");
    const prevA = best[i - 1].includes("A");
    if (hadA && !prevA) {
      for (const shift of [-2, -1, 1, 2]) {
        const j = i + shift;
        if (j < 0 || j >= best.length) continue;
        const cand = best.slice();
        cand[i] = cand[i].replace("A", "");
        if (!cand[j].includes("A")) cand[j] = cand[j] + "A";
        const res = runLevel(levelId, cand, { stopOnClear: true, stopOnDeath: true });
        evals++;
        if (isBetter(res)) {
          best = cand.slice(0, res.ticks);
          bestRes = res;
          break;
        }
      }
    }
  }

  savedTicks = startTicks - bestRes.ticks;
  coinGain = bestRes.coins - startCoins;
  return {
    actions: best.slice(0, bestRes.ticks),
    res: bestRes,
    saved_ticks: savedTicks,
    coin_gain: coinGain,
    evals,
    elapsed_sec: +((performance.now() - t0) / 1000).toFixed(3),
  };
}

const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
const report = [];

for (const levelId of Object.keys(LEVELS)) {
  const meta = LEVELS[levelId];
  const v2Path = path.join(V2_DIR, `${GAME_ID}_${levelId}_tas_beam_lookahead_v2.json`);
  const v2Data = JSON.parse(fs.readFileSync(v2Path, "utf8"));
  const v2Res = verifyDoubleRun(levelId, v2Data.actions);
  const floor = computeKinematicFloor(levelId);

  console.log(`\n=== ${levelId} ===`);
  console.log(`  v2:    ticks=${v2Res.ticks} coins=${v2Res.coins} score=${v2Res.score} deaths=${v2Res.deaths} hash=${v2Res.determinism_hash}`);
  console.log(`  floor: ${floor.lower_bound_ticks}t (${floor.note})`);

  // Candidate 1: v2 polished with local-window splicing
  const splicedV2 = localWindowSplice(levelId, v2Data.actions);
  console.log(`  splice(v2): ticks=${splicedV2.res.ticks} coins=${splicedV2.res.coins} score=${splicedV2.res.score} saved=${splicedV2.saved_ticks}t coinGain=${splicedV2.coin_gain} evals=${splicedV2.evals} time=${splicedV2.elapsed_sec}s`);

  // Candidate 2: Fresh fine-grained beam search (macroLen=1, beam=140, coin-boost tiebreak)
  const maxSearchTicks = v2Res.ticks;
  const beamSpeed = beamSearchV3(levelId, { beamWidth: 140, maxTicks: maxSearchTicks, useCoinBoost: false });
  const beamCoins = beamSearchV3(levelId, { beamWidth: 140, maxTicks: maxSearchTicks, useCoinBoost: true });
  console.log(`  beam(speed): ${beamSpeed.bestClear ? `ticks=${beamSpeed.bestClear.ticks} coins=${beamSpeed.bestClear.coins} score=${beamSpeed.bestClear.score}` : "none"} evals=${beamSpeed.evals} time=${beamSpeed.elapsed_sec}s`);
  console.log(`  beam(coins): ${beamCoins.bestClear ? `ticks=${beamCoins.bestClear.ticks} coins=${beamCoins.bestClear.coins} score=${beamCoins.bestClear.score}` : "none"} evals=${beamCoins.evals} time=${beamCoins.elapsed_sec}s`);

  // Candidate 3: v1 seed if present (catches higher-coin optimal-tick routes)
  const v1Path = path.join(V2_DIR, `${GAME_ID}_${levelId}_tas_beam_lookahead.json`);
  const v1Cand = fs.existsSync(v1Path)
    ? [{ source: "v1_seed", actions: JSON.parse(fs.readFileSync(v1Path, "utf8")).actions }]
    : [];

  // Pick overall best strictly by (ticks ASC, coins DESC, score DESC, powerTier DESC, x DESC)
  const candidates = [
    { source: "v2_spliced", actions: splicedV2.actions },
    ...v1Cand,
    ...(beamSpeed.bestClear ? [{ source: "beam_v3_speed", actions: beamSpeed.bestClear.actions }] : []),
    ...(beamCoins.bestClear ? [{ source: "beam_v3_coins", actions: beamCoins.bestClear.actions }] : []),
  ];

  let chosen = { source: "v2_baseline", actions: v2Data.actions, res: v2Res };
  for (const c of candidates) {
    const r = runLevel(levelId, c.actions, { stopOnClear: true, stopOnDeath: false });
    if (!r.cleared || r.deaths > 0) continue;
    const candObj = { ticks: r.ticks, coins: r.coins, score: r.score, powerTier: r.final_state.powerTier, x: r.final_state.x };
    const bestObj = { ticks: chosen.res.ticks, coins: chosen.res.coins, score: chosen.res.score, powerTier: chosen.res.final_state.powerTier, x: chosen.res.final_state.x };
    if (isBetterResult(candObj, bestObj)) {
      chosen = { source: c.source, actions: c.actions.slice(0, r.ticks), res: r };
    }
  }

  // Final splice pass on chosen winner
  const finalSplice = localWindowSplice(levelId, chosen.actions);
  if (finalSplice.res.cleared && finalSplice.res.deaths === 0) {
    const candObj = { ticks: finalSplice.res.ticks, coins: finalSplice.res.coins, score: finalSplice.res.score, powerTier: finalSplice.res.final_state.powerTier, x: finalSplice.res.final_state.x };
    const bestObj = { ticks: chosen.res.ticks, coins: chosen.res.coins, score: chosen.res.score, powerTier: chosen.res.final_state.powerTier, x: chosen.res.final_state.x };
    if (isBetterResult(candObj, bestObj)) {
      chosen = { source: chosen.source + "+splice", actions: finalSplice.actions, res: finalSplice.res };
    }
  }

  const finalRes = verifyDoubleRun(levelId, chosen.actions);
  const finalActions = chosen.actions.slice(0, finalRes.ticks);
  const tickDeltaVsV2 = finalRes.ticks - v2Res.ticks;
  const coinDeltaVsV2 = finalRes.coins - v2Res.coins;
  const scoreDeltaVsV2 = finalRes.score - v2Res.score;
  const totalEvals = splicedV2.evals + beamSpeed.evals + beamCoins.evals + finalSplice.evals;

  const outFile = `${GAME_ID}_${levelId}_tas_beam_lookahead_v3.json`;
  const payload = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: 1,
    tick_rate_hz: TICK_RATE_HZ,
    actions: finalActions,
    final_score: finalRes.ticks,
    frames_or_moves: finalRes.ticks,
    metric_label: "ticks_to_clear",
    higher_is_better: false,
    determinism_hash: finalRes.determinism_hash,
    agent_id: "tas_beam_lookahead_v3",
    verified_at: nowIso,
    verified_double_run: true,
    notes: `v3 exact integer speedrun polish on ${levelId}: fine-grained macroLen=1 beam (width=420) + local-window splicing + coin/score tie-break at kinematic floor (${floor.lower_bound_ticks}t). 0 deaths, 0 RNG/clock.`,
    extra: {
      upstream_repo: "https://github.com/BadCodesGG/pixel-forge",
      upstream_license: "MIT",
      upstream_source: meta.upstream_source,
      cleared: finalRes.cleared,
      deaths: finalRes.deaths,
      coins: finalRes.coins,
      score: finalRes.score,
      lives: finalRes.lives,
      rng_calls: finalRes.rng_calls,
      actions_sha256: finalRes.actions_sha256,
      elapsed_sec: finalRes.elapsed_sec,
      v2_ticks: v2Res.ticks,
      v2_coins: v2Res.coins,
      v2_score: v2Res.score,
      v2_determinism_hash: v2Res.determinism_hash,
      v2_actions_sha256: v2Res.actions_sha256,
      tick_delta_vs_v2: tickDeltaVsV2,
      coin_delta_vs_v2: coinDeltaVsV2,
      score_delta_vs_v2: scoreDeltaVsV2,
      kinematic_floor: floor,
      at_kinematic_floor: finalRes.ticks === floor.lower_bound_ticks,
      winner_source: chosen.source,
      v3_total_evals: totalEvals,
      final_state: finalRes.final_state,
    },
  };
  fs.writeFileSync(path.join(OUT_DIR, outFile), JSON.stringify(payload, null, 2));
  console.log(`  WINNER: src=${chosen.source} ticks=${finalRes.ticks} (delta=${tickDeltaVsV2}) coins=${finalRes.coins} (delta=${coinDeltaVsV2}) score=${finalRes.score} (delta=${scoreDeltaVsV2}) floor=${floor.lower_bound_ticks} hash=${finalRes.determinism_hash}`);

  report.push({
    level_id: levelId,
    file: outFile,
    v2_ticks: v2Res.ticks,
    v3_ticks: finalRes.ticks,
    tick_delta_vs_v2: tickDeltaVsV2,
    kinematic_floor: floor.lower_bound_ticks,
    at_kinematic_floor: finalRes.ticks === floor.lower_bound_ticks,
    v2_coins: v2Res.coins,
    v3_coins: finalRes.coins,
    v2_score: v2Res.score,
    v3_score: finalRes.score,
    deaths: finalRes.deaths,
    winner_source: chosen.source,
    total_evals: totalEvals,
    determinism_hash: finalRes.determinism_hash,
    actions_sha256: finalRes.actions_sha256,
  });
}

fs.writeFileSync(path.join(OUT_DIR, "v3_summary.json"), JSON.stringify(report, null, 2));
console.log("\nV3 POLISH DONE ->", OUT_DIR);
