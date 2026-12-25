#!/usr/bin/env node
/**
 * adapter.mjs — Deterministic Node CLI harness & TAS optimizer for
 * Borealiscodes/Cosmic-Ballet-Traversal (MIT, commit 20aed1828d4b5e0ec647a165d7539198c5026fb6).
 *
 * Drives upstream src/core.js, src/ballet-threads.js, and src/ballet-physics.js
 * directly without altering physics.
 *
 * Action encoding per 60 Hz tick: [dx, dy, chime]
 *   dx, dy in {-1, 0, 1}  (keyboard WASD/Arrows -> accel = dir * 340)
 *   chime  in {0, 1}      (Space -> emits chime pulse if chimeRadiusQ16 === 0)
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const GAME_ID = "ext_js_cosmic_ballet";
const COMMIT_SHA = "20aed1828d4b5e0ec647a165d7539198c5026fb6";
const LEVEL_ID = "manifold-9rasa";
const TICK_RATE_HZ = 60;
const ARENA_W = 640;
const ARENA_H = 460;
const START_X = ARENA_W / 2;
const START_Y = ARENA_H - 75;
const KEY_ACCEL = 340;
const DEFAULT_MAX_TICKS = 1800;

function parseArgs(argv) {
  const args = {
    upstream: "/tmp/open-tas-ext-batch41/Borealiscodes__Cosmic-Ballet-Traversal",
    outDir: "/tmp/open-tas-ext-batch41/ext_js_cosmic_ballet_work/runs",
    seeds: [42, 99],
    maxTicks: DEFAULT_MAX_TICKS,
    replayOnly: null,
  };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    if (k === "--upstream") args.upstream = argv[++i];
    else if (k === "--out-dir") args.outDir = argv[++i];
    else if (k === "--seeds") args.seeds = argv[++i].split(",").map((s) => Number(s.trim()));
    else if (k === "--max-ticks") args.maxTicks = Number(argv[++i]);
    else if (k === "--replay") args.replayOnly = argv[++i];
  }
  return args;
}

function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function cloneState(s) {
  return {
    tick: s.tick,
    traveler: {
      xQ16: s.traveler.xQ16,
      yQ16: s.traveler.yQ16,
      vxQ16: s.traveler.vxQ16,
      vyQ16: s.traveler.vyQ16,
      chimeRadiusQ16: s.traveler.chimeRadiusQ16,
      ribbon: s.traveler.ribbon.map((n) => ({ ...n })),
    },
    threads: s.threads.map((th) => ({ ...th })),
    alignedCount: s.alignedCount,
    netLiftQ16: s.netLiftQ16,
    allAligned: s.allAligned,
    chimeCount: s.chimeCount,
  };
}

async function loadUpstream(upstreamDir) {
  const core = await import(pathToFileURL(path.join(upstreamDir, "src/core.js")).href);
  const threadsMod = await import(pathToFileURL(path.join(upstreamDir, "src/ballet-threads.js")).href);
  const physics = await import(pathToFileURL(path.join(upstreamDir, "src/ballet-physics.js")).href);
  return { ...core, ...threadsMod, ...physics };
}

function createInitialState(api, seed) {
  const rng = api.createSeededRng(seed >>> 0);
  return {
    tick: 0,
    traveler: api.createTravelerState(START_X, START_Y),
    threads: api.buildInitialBalletThreads(rng, ARENA_W, ARENA_H),
    alignedCount: 0,
    netLiftQ16: 0,
    allAligned: false,
    chimeCount: 0,
  };
}

function stepState(api, state, dx, dy, chime) {
  state.tick += 1;
  if (chime && state.traveler.chimeRadiusQ16 === 0) {
    state.traveler.chimeRadiusQ16 = api.toQ16(8.0);
    state.chimeCount += 1;
  }
  const ax = dx * KEY_ACCEL;
  const ay = dy * KEY_ACCEL;
  const totalAyQ16 = api.toQ16(ay) + state.netLiftQ16;
  state.traveler = api.stepTravelerGlide(
    state.traveler,
    api.toQ16(ax),
    totalAyQ16,
    ARENA_W,
    ARENA_H
  );
  const alignOut = api.updateThreadsAlignment(
    state.threads,
    state.traveler,
    state.tick,
    ARENA_W
  );
  state.threads = alignOut.threads;
  state.alignedCount = alignOut.alignedCount;
  state.netLiftQ16 = alignOut.netLiftQ16;
  state.allAligned = alignOut.allAligned;
}

function replayActions(api, seed, actions, maxTicks = DEFAULT_MAX_TICKS) {
  const state = createInitialState(api, seed);
  const hasher = crypto.createHash("sha256");
  hasher.update(`seed:${seed}|level:${LEVEL_ID}|commit:${COMMIT_SHA}\n`);

  const limit = Math.min(actions.length, maxTicks);
  for (let i = 0; i < limit; i++) {
    const [dx, dy, chime] = actions[i];
    stepState(api, state, dx, dy, chime);
    hasher.update(
      `${state.tick},${state.traveler.xQ16},${state.traveler.yQ16},${state.traveler.vxQ16},${state.traveler.vyQ16},${state.traveler.chimeRadiusQ16},${state.alignedCount}\n`
    );
    if (state.allAligned) break;
  }
  for (const th of state.threads) {
    hasher.update(
      `th:${th.id},${th.xQ16},${th.yQ16},${th.resonanceQ16},${th.aligned ? 1 : 0}\n`
    );
  }
  for (const n of state.traveler.ribbon) {
    hasher.update(`rb:${n.xQ16},${n.yQ16},${n.oldXQ16},${n.oldYQ16}\n`);
  }
  const effectiveActions = actions.slice(0, state.tick);
  return {
    ticks: state.tick,
    clearTimeS: Number((state.tick / TICK_RATE_HZ).toFixed(4)),
    cleared: state.allAligned,
    alignedCount: state.alignedCount,
    totalThreads: state.threads.length,
    chimeCount: state.chimeCount,
    finalX: Number(api.fromQ16(state.traveler.xQ16).toFixed(3)),
    finalY: Number(api.fromQ16(state.traveler.yQ16).toFixed(3)),
    determinismHash: "sha256:" + hasher.digest("hex"),
    actionsSha256: sha256Hex(JSON.stringify(effectiveActions)),
    actions: effectiveActions,
  };
}

function verifyDoubleRun(api, seed, actions, maxTicks = DEFAULT_MAX_TICKS) {
  const r1 = replayActions(api, seed, actions, maxTicks);
  const r2 = replayActions(api, seed, r1.actions, maxTicks);
  const ok =
    r1.determinismHash === r2.determinismHash &&
    r1.actionsSha256 === r2.actionsSha256 &&
    r1.ticks === r2.ticks &&
    r1.cleared === r2.cleared &&
    r1.alignedCount === r2.alignedCount;
  if (!ok) {
    throw new Error(
      `Double-run mismatch for seed=${seed}: h1=${r1.determinismHash} h2=${r2.determinismHash}`
    );
  }
  return r1;
}

function dirToward(fromX, fromY, toX, toY, deadzone = 12) {
  const dx = toX - fromX;
  const dy = toY - fromY;
  return [
    Math.abs(dx) > deadzone ? (dx > 0 ? 1 : -1) : 0,
    Math.abs(dy) > deadzone ? (dy > 0 ? 1 : -1) : 0,
  ];
}

// Baseline: visit unaligned threads sequentially in index order (0 -> 8)
function runBaseline(api, seed, maxTicks) {
  const state = createInitialState(api, seed);
  const actions = [];
  while (state.tick < maxTicks && !state.allAligned) {
    const target = state.threads.find((th) => !th.aligned);
    const tx = api.fromQ16(state.traveler.xQ16);
    const ty = api.fromQ16(state.traveler.yQ16);
    const gx = api.fromQ16(target.xQ16);
    const gy = api.fromQ16(target.yQ16);
    const dist = Math.hypot(gx - tx, gy - ty);
    const [dx, dy] = dirToward(tx, ty, gx, gy, 10);
    const chime = state.traveler.chimeRadiusQ16 === 0 && dist < 140 ? 1 : 0;
    actions.push([dx, dy, chime]);
    stepState(api, state, dx, dy, chime);
  }
  return actions;
}

// Heuristic waypoint / chime-sweep rollout used for Stage 1 search
function runWaypointPolicy(api, seed, orderFn, opts, maxTicks) {
  const state = createInitialState(api, seed);
  const actions = [];
  while (state.tick < maxTicks && !state.allAligned) {
    const tx = api.fromQ16(state.traveler.xQ16);
    const ty = api.fromQ16(state.traveler.yQ16);
    const vx = api.fromQ16(state.traveler.vxQ16);
    const vy = api.fromQ16(state.traveler.vyQ16);
    const unaligned = state.threads.filter((th) => !th.aligned);

    let targetX, targetY;
    if (opts.mode === "centroid" && unaligned.length > 0) {
      let sx = 0, sy = 0;
      for (const th of unaligned) {
        sx += api.fromQ16(th.xQ16);
        sy += api.fromQ16(th.yQ16);
      }
      targetX = sx / unaligned.length;
      targetY = sy / unaligned.length;
    } else if (opts.mode === "order" && opts.order) {
      const th = opts.order.map((idx) => state.threads[idx]).find((t) => !t.aligned) || unaligned[0];
      targetX = api.fromQ16(th.xQ16) - vx * opts.leadTime;
      targetY = api.fromQ16(th.yQ16) - vy * opts.leadTime;
    } else {
      const target = orderFn(unaligned, tx, ty, state);
      targetX = api.fromQ16(target.xQ16) - vx * opts.leadTime;
      targetY = api.fromQ16(target.yQ16) - vy * opts.leadTime;
    }

    const [dx, dy] = dirToward(tx, ty, targetX, targetY, opts.deadzone);

    let chime = 0;
    if (state.traveler.chimeRadiusQ16 === 0) {
      let hitsInRange = 0;
      let minDist = Infinity;
      for (const th of unaligned) {
        const d = Math.hypot(api.fromQ16(th.xQ16) - tx, api.fromQ16(th.yQ16) - ty);
        if (d < minDist) minDist = d;
        if (d <= opts.chimeMaxDist && d >= opts.chimeMinDist) hitsInRange++;
      }
      if (hitsInRange >= opts.minHits || (minDist <= opts.fallbackDist && hitsInRange >= 1)) {
        chime = 1;
      }
    }

    actions.push([dx, dy, chime]);
    stepState(api, state, dx, dy, chime);
  }
  return actions;
}

// Stage 2: Receding-horizon Beam Search over discrete keyboard inputs + chime
function runBeamSearch(api, seed, maxTicks, opts = {}) {
  const beamWidth = opts.beamWidth ?? 36;
  const macroTicks = opts.macroTicks ?? 4;
  const dirs = [
    [-1, -1], [0, -1], [1, -1],
    [-1, 0],  [0, 0],  [1, 0],
    [-1, 1],  [0, 1],  [1, 1],
  ];

  const evalState = (s) => {
    if (s.allAligned) return 1e9 - s.tick * 1000;
    const tx = api.fromQ16(s.traveler.xQ16);
    const ty = api.fromQ16(s.traveler.yQ16);
    const chimeR = api.fromQ16(s.traveler.chimeRadiusQ16);
    let score = s.alignedCount * 50000;
    let sumRes = 0;
    let sumDist = 0;
    let maxDist = 0;
    for (const th of s.threads) {
      if (th.aligned) continue;
      sumRes += api.fromQ16(th.resonanceQ16);
      const d = Math.hypot(api.fromQ16(th.xQ16) - tx, api.fromQ16(th.yQ16) - ty);
      sumDist += d;
      if (d > maxDist) maxDist = d;
    }
    // Reward chime wave sweeping toward unaligned threads
    if (chimeR > 0) {
      let waveHits = 0;
      for (const th of s.threads) {
        if (th.aligned) continue;
        const d = Math.hypot(api.fromQ16(th.xQ16) - tx, api.fromQ16(th.yQ16) - ty);
        if (d >= chimeR - 20 && d <= 178) waveHits += 1;
      }
      score += waveHits * 900;
    }
    score += sumRes * 14000;
    score -= sumDist * 6.5;
    score -= maxDist * 18.0;
    score -= s.tick * 4.0;
    return score;
  };

  let beam = [{ state: createInitialState(api, seed), actions: [], score: 0 }];
  let bestComplete = null;
  let evals = 0;

  while (beam.length > 0) {
    const next = [];
    for (const node of beam) {
      if (node.state.tick >= maxTicks) continue;
      const canChime = node.state.traveler.chimeRadiusQ16 === 0;
      const chimeOpts = canChime ? [1, 0] : [0];
      for (const chime of chimeOpts) {
        for (const [dx, dy] of dirs) {
          const s = cloneState(node.state);
          const chunk = [];
          for (let k = 0; k < macroTicks && s.tick < maxTicks && !s.allAligned; k++) {
            const c = k === 0 ? chime : 0;
            stepState(api, s, dx, dy, c);
            chunk.push([dx, dy, c]);
          }
          evals++;
          if (s.allAligned) {
            if (!bestComplete || s.tick < bestComplete.ticks) {
              bestComplete = { ticks: s.tick, actions: node.actions.concat(chunk) };
            }
          } else if (!bestComplete || s.tick < bestComplete.ticks - 1) {
            next.push({ state: s, actions: node.actions.concat(chunk), score: evalState(s) });
          }
        }
      }
    }
    if (bestComplete && next.length === 0) break;
    next.sort((a, b) => b.score - a.score);
    // Prune states too close to bestComplete so beam terminates cleanly
    beam = next.slice(0, beamWidth);
    if (beam.length > 0 && bestComplete && beam[0].state.tick >= bestComplete.ticks) {
      break;
    }
  }
  return { bestComplete, evals };
}

// Stage 3: Local-window coordinate refinement directly on the action tape
function localRefine(api, seed, startActions, maxTicks) {
  let bestActions = startActions.slice();
  let bestRes = replayActions(api, seed, bestActions, maxTicks);
  let evals = 0;

  const dirs = [
    [-1, -1], [0, -1], [1, -1],
    [-1, 0],  [0, 0],  [1, 0],
    [-1, 1],  [0, 1],  [1, 1],
  ];

  const tryCandidate = (cand) => {
    evals++;
    const res = replayActions(api, seed, cand, maxTicks);
    if (res.cleared && (!bestRes.cleared || res.ticks < bestRes.ticks)) {
      bestActions = res.actions;
      bestRes = res;
      return true;
    }
    return false;
  };

  // Pass 1: Move chime pulses earlier/later by +/- 1..6 ticks
  let improved = true;
  let round = 0;
  while (improved && round < 4) {
    improved = false;
    round++;
    const chimeTicks = [];
    for (let i = 0; i < bestActions.length; i++) {
      if (bestActions[i][2] === 1) chimeTicks.push(i);
    }
    for (const ct of chimeTicks) {
      for (const delta of [-6, -4, -2, -1, 1, 2, 4, 6]) {
        const nt = ct + delta;
        if (nt < 0 || nt >= bestActions.length) continue;
        const cand = bestActions.map((a) => a.slice());
        cand[ct][2] = 0;
        cand[nt][2] = 1;
        if (tryCandidate(cand)) {
          improved = true;
          break;
        }
      }
      if (improved) break;
    }

    // Pass 2: Replace direction in 6-tick windows
    for (let winStart = 0; winStart < bestActions.length - 6; winStart += 6) {
      const winLen = Math.min(8, bestActions.length - winStart);
      for (const [dx, dy] of dirs) {
        if (dx === bestActions[winStart][0] && dy === bestActions[winStart][1]) continue;
        const cand = bestActions.map((a) => a.slice());
        for (let k = winStart; k < winStart + winLen; k++) {
          cand[k][0] = dx;
          cand[k][1] = dy;
        }
        if (tryCandidate(cand)) {
          improved = true;
        }
      }
    }

    // Pass 3: Try dropping extra chime pulses if unnecessary
    for (let i = 0; i < bestActions.length; i++) {
      if (bestActions[i][2] === 1) {
        const cand = bestActions.map((a) => a.slice());
        cand[i][2] = 0;
        if (tryCandidate(cand)) {
          improved = true;
          break;
        }
      }
    }
  }

  return { actions: bestActions, result: bestRes, evals };
}

function optimizeTAS(api, seed, maxTicks) {
  let bestActions = null;
  let bestRes = null;
  let bestSource = "none";
  let evals = 0;

  const consider = (actions, source) => {
    evals++;
    const res = replayActions(api, seed, actions, maxTicks);
    if (res.cleared && (!bestRes || res.ticks < bestRes.ticks)) {
      bestActions = res.actions;
      bestRes = res;
      bestSource = source;
    }
  };

  // Stage 1: Diverse heuristic sweep policies
  const orderFns = [
    ["nearest", (u, tx, ty) => u.reduce((a, b) => Math.hypot(api.fromQ16(a.xQ16) - tx, api.fromQ16(a.yQ16) - ty) < Math.hypot(api.fromQ16(b.xQ16) - tx, api.fromQ16(b.yQ16) - ty) ? a : b)],
    ["farthest", (u, tx, ty) => u.reduce((a, b) => Math.hypot(api.fromQ16(a.xQ16) - tx, api.fromQ16(a.yQ16) - ty) > Math.hypot(api.fromQ16(b.xQ16) - tx, api.fromQ16(b.yQ16) - ty) ? a : b)],
    ["bottom_first", (u) => u.reduce((a, b) => a.yQ16 > b.yQ16 ? a : b)],
    ["top_first", (u) => u.reduce((a, b) => a.yQ16 < b.yQ16 ? a : b)],
    ["left_first", (u) => u.reduce((a, b) => a.xQ16 < b.xQ16 ? a : b)],
    ["right_first", (u) => u.reduce((a, b) => a.xQ16 > b.xQ16 ? a : b)],
    ["center_out", (u) => u.reduce((a, b) => Math.hypot(api.fromQ16(a.xQ16) - 320, api.fromQ16(a.yQ16) - 230) < Math.hypot(api.fromQ16(b.xQ16) - 320, api.fromQ16(b.yQ16) - 230) ? a : b)],
  ];

  for (const [name, fn] of orderFns) {
    for (const leadTime of [0, 0.12, 0.25]) {
      for (const chimeMaxDist of [168, 152, 130]) {
        for (const minHits of [1, 2]) {
          const actions = runWaypointPolicy(api, seed, fn, {
            mode: "fn",
            leadTime,
            deadzone: 8,
            chimeMinDist: 0,
            chimeMaxDist,
            minHits,
            fallbackDist: 165,
          }, maxTicks);
          consider(actions, `waypoint:${name}:lt${leadTime}:d${chimeMaxDist}:h${minHits}`);
        }
      }
    }
  }

  for (const chimeMaxDist of [170, 155, 135]) {
    const actions = runWaypointPolicy(api, seed, null, {
      mode: "centroid",
      leadTime: 0.1,
      deadzone: 6,
      chimeMinDist: 0,
      chimeMaxDist,
      minHits: 1,
      fallbackDist: 170,
    }, maxTicks);
    consider(actions, `centroid:d${chimeMaxDist}`);
  }

  // Stage 2: Receding-horizon Beam Search (4-tick and 6-tick macro windows)
  const cap = bestRes ? Math.min(maxTicks, bestRes.ticks + 10) : maxTicks;
  for (const cfg of [
    { macroTicks: 6, beamWidth: 48 },
    { macroTicks: 4, beamWidth: 64 },
  ]) {
    const b = runBeamSearch(api, seed, cap, cfg);
    evals += b.evals;
    if (b.bestComplete) {
      consider(b.bestComplete.actions, `beam:m${cfg.macroTicks}:w${cfg.beamWidth}`);
    }
  }

  // Stage 3: Local-window coordinate refinement
  const refined = localRefine(api, seed, bestActions, maxTicks);
  evals += refined.evals;
  if (refined.result.cleared && refined.result.ticks < bestRes.ticks) {
    bestActions = refined.actions;
    bestRes = refined.result;
    bestSource += "+local_refine";
  }

  return { actions: bestActions, result: bestRes, source: bestSource, evals };
}

function buildSubmission({ seed, policyName, agentId, result, extra }) {
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: result.actions,
    final_score: result.clearTimeS,
    frames_or_moves: result.ticks,
    metric_label: "clear_time_s",
    higher_is_better: false,
    determinism_hash: result.determinismHash,
    agent_id: agentId,
    verified_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    verified_double_run: true,
    extra: {
      policy: policyName,
      cleared: result.cleared,
      aligned_count: result.alignedCount,
      total_threads: result.totalThreads,
      chime_count: result.chimeCount,
      clear_ticks: result.ticks,
      clear_time_s: result.clearTimeS,
      final_x: result.finalX,
      final_y: result.finalY,
      actions_sha256: result.actionsSha256,
      ...extra,
    },
  };
}

async function main() {
  const args = parseArgs(process.argv);
  const api = await loadUpstream(args.upstream);

  if (args.replayOnly) {
    const doc = JSON.parse(fs.readFileSync(args.replayOnly, "utf8"));
    const res = verifyDoubleRun(api, doc.rng_seed, doc.actions, args.maxTicks);
    const match = res.determinismHash === doc.determinism_hash && res.actionsSha256 === doc.extra?.actions_sha256;
    console.log(JSON.stringify({
      file: args.replayOnly,
      verified: match,
      ticks: res.ticks,
      clear_time_s: res.clearTimeS,
      cleared: res.cleared,
      aligned_count: res.alignedCount,
      determinism_hash: res.determinismHash,
      actions_sha256: res.actionsSha256,
    }, null, 2));
    process.exit(match ? 0 : 1);
  }

  fs.mkdirSync(args.outDir, { recursive: true });
  const summary = {
    game_id: GAME_ID,
    upstream_repo: "https://github.com/Borealiscodes/Cosmic-Ballet-Traversal",
    license: "MIT",
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    tick_rate_hz: TICK_RATE_HZ,
    arena: { width: ARENA_W, height: ARENA_H, start_x: START_X, start_y: START_Y },
    verified_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    runs: [],
  };

  for (const seed of args.seeds) {
    const baseRaw = runBaseline(api, seed, args.maxTicks);
    const baseRes = verifyDoubleRun(api, seed, baseRaw, args.maxTicks);
    const baseDoc = buildSubmission({
      seed,
      policyName: "baseline",
      agentId: "baseline_seq_glide_v1",
      result: baseRes,
      extra: {},
    });
    const baseFile = path.join(args.outDir, `${GAME_ID}_manifold_9rasa_s${seed}_baseline.json`);
    fs.writeFileSync(baseFile, JSON.stringify(baseDoc));

    const tasOpt = optimizeTAS(api, seed, args.maxTicks);
    const tasRes = verifyDoubleRun(api, seed, tasOpt.actions, args.maxTicks);
    const deltaTicks = tasRes.ticks - baseRes.ticks;
    const deltaTimeS = Number((tasRes.clearTimeS - baseRes.clearTimeS).toFixed(4));
    const speedup = Number((baseRes.ticks / tasRes.ticks).toFixed(3));
    const tasDoc = buildSubmission({
      seed,
      policyName: "tas",
      agentId: "tas_chime_beam_v1",
      result: tasRes,
      extra: {
        baseline_ticks: baseRes.ticks,
        baseline_time_s: baseRes.clearTimeS,
        delta_ticks_vs_baseline: deltaTicks,
        delta_time_s_vs_baseline: deltaTimeS,
        speedup_x: speedup,
        search_source: tasOpt.source,
        search_evals: tasOpt.evals,
      },
    });
    const tasFile = path.join(args.outDir, `${GAME_ID}_manifold_9rasa_s${seed}_tas.json`);
    fs.writeFileSync(tasFile, JSON.stringify(tasDoc));

    console.log(
      `[seed ${seed}] baseline: ${baseRes.ticks}t (${baseRes.clearTimeS}s, cleared=${baseRes.cleared}, chimes=${baseRes.chimeCount}) ` +
      `| TAS: ${tasRes.ticks}t (${tasRes.clearTimeS}s, cleared=${tasRes.cleared}, chimes=${tasRes.chimeCount}, ${deltaTicks}t / ${deltaTimeS}s, ${speedup}x) ` +
      `[${tasOpt.source}, ${tasOpt.evals} evals]`
    );

    summary.runs.push({
      seed,
      baseline: {
        file: path.basename(baseFile),
        ticks: baseRes.ticks,
        clear_time_s: baseRes.clearTimeS,
        cleared: baseRes.cleared,
        aligned_count: baseRes.alignedCount,
        chime_count: baseRes.chimeCount,
        determinism_hash: baseRes.determinismHash,
        actions_sha256: baseRes.actionsSha256,
      },
      tas: {
        file: path.basename(tasFile),
        ticks: tasRes.ticks,
        clear_time_s: tasRes.clearTimeS,
        cleared: tasRes.cleared,
        aligned_count: tasRes.alignedCount,
        chime_count: tasRes.chimeCount,
        delta_ticks_vs_baseline: deltaTicks,
        delta_time_s_vs_baseline: deltaTimeS,
        speedup_x: speedup,
        search_source: tasOpt.source,
        search_evals: tasOpt.evals,
        determinism_hash: tasRes.determinismHash,
        actions_sha256: tasRes.actionsSha256,
      },
    });
  }

  fs.writeFileSync(
    path.join(args.outDir, "summary.json"),
    JSON.stringify(summary, null, 2) + "\n"
  );
  console.log("DONE");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
