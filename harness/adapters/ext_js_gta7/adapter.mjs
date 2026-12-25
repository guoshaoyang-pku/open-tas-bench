#!/usr/bin/env node
/**
 * Deterministic headless Node CLI adapter for depixeled-chris/gta7 (MIT, bd5ee61a).
 * Bundles and executes the exact decoupled upstream modules:
 *   src/vehicles/VehicleModel.ts, src/vehicles/profiles.ts,
 *   src/world/City.ts, src/systems/Collision.ts,
 *   src/systems/SpatialGrid.ts, src/core/rng.ts, src/core/math.ts
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  ACTION_TOKENS,
  HORIZON_TICKS,
  TICK_RATE_HZ,
  CHECKPOINT_RADIUS,
  createInitialState,
  cloneState,
  stepSim,
  getActiveCheckpoint,
  getNearestPoliceDist,
  stateSummary,
} from "./core.mjs";

const GAME_ID = "ext_js_gta7";
const COMMIT_SHA = "bd5ee61a";
const LEVEL_ID = "city_pursuit_1800t_60hz";
const UPSTREAM_REPO = "https://github.com/depixeled-chris/gta7";
const UPSTREAM_LICENSE = "MIT";

function sha256(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function hashActions(actions) {
  return sha256(actions.join(","));
}

function hashStateAndActions(state, actions, seed) {
  const s = stateSummary(state);
  const payload = JSON.stringify({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions_sha256: hashActions(actions),
    final_state: s,
  });
  return sha256(payload);
}

function normalizeAngle(a) {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Find the next road-intersection waypoint along the city grid toward the active checkpoint
 * using Manhattan-shortest axis-aligned intersection routing (pure read-only helper).
 */
function findGridWaypoint(city, px, pz, target) {
  const rc = city.roadCenters;
  const nearestIdx = (v) => {
    let bi = 0;
    let bd = Infinity;
    for (let i = 0; i < rc.length; i++) {
      const d = Math.abs(rc[i] - v);
      if (d < bd) { bd = d; bi = i; }
    }
    return bi;
  };
  const ix = nearestIdx(px);
  const iz = nearestIdx(pz);
  const tx = nearestIdx(target.x);
  const tz = nearestIdx(target.z);

  // Already at target intersection
  if (ix === tx && iz === tz) return target;

  const dxToTarget = Math.abs(px - target.x);
  const dzToTarget = Math.abs(pz - target.z);
  const curXDist = Math.abs(px - rc[ix]);
  const curZDist = Math.abs(pz - rc[iz]);

  // Move along whichever road axis we're currently closest to, or align to the nearest road first
  if (curXDist > 12 && curZDist > 12) {
    return { x: rc[ix], z: rc[iz] };
  }
  if (ix !== tx && (curZDist <= curXDist || iz === tz)) {
    const nextIx = ix + (tx > ix ? 1 : -1);
    return { x: rc[nextIx], z: rc[iz] };
  }
  if (iz !== tz) {
    const nextIz = iz + (tz > iz ? 1 : -1);
    return { x: rc[ix], z: rc[nextIz] };
  }
  return target;
}

/**
 * Baseline reactive driving policy:
 * Steers directly toward the active checkpoint (no grid routing, no lookahead, no evasion).
 */
function chooseBaselineAction(world, state) {
  const p = state.cars[0];
  const cp = getActiveCheckpoint(world, state);
  const dx = cp.x - p.x;
  const dz = cp.z - p.z;
  const targetHeading = Math.atan2(-dz, dx);
  const err = normalizeAngle(targetHeading - p.heading);

  if (Math.abs(err) > 1.1) {
    return err > 0 ? "SL" : "SR";
  }
  if (err > 0.14) return "WL";
  if (err < -0.14) return "WR";
  return "WN";
}

function runBaseline(seed, horizon = HORIZON_TICKS) {
  const t0 = Date.now();
  const { world, state } = createInitialState(seed);
  const actions = [];
  for (let t = 0; t < horizon; t++) {
    const act = chooseBaselineAction(world, state);
    actions.push(act);
    stepSim(world, state, act);
  }
  const elapsedSec = Number(((Date.now() - t0) / 1000).toFixed(3));
  return buildReplay({
    seed,
    actions,
    state,
    agentId: "baseline_reactive_v1",
    extraMeta: {
      solver_version: "baseline_reactive_v1",
      search_elapsed_sec: elapsedSec,
      horizon_ticks: horizon,
    },
  });
}

/**
 * Heuristic evaluation of a lookahead state for the TAS beam search.
 * Guides the vehicle cleanly along the city road grid toward checkpoints while
 * avoiding crashes, police pinning, and wasted/busted states.
 */
function evaluateState(world, state, startObjectives, startCrashes, startDist) {
  const p = state.cars[0];
  if (state.wasted || state.busted) return -1e6 + state.score;

  const cp = getActiveCheckpoint(world, state);
  const cpDist = Math.hypot(cp.x - p.x, cp.z - p.z);
  const wp = findGridWaypoint(world.city, p.x, p.z, cp);
  const wpDist = Math.hypot(wp.x - p.x, wp.z - p.z);
  const speed = Math.hypot(p.vx, p.vz);

  // Heading alignment toward current grid waypoint
  const toWpHeading = Math.atan2(-(wp.z - p.z), wp.x - p.x);
  const headingErr = Math.abs(normalizeAngle(toWpHeading - p.heading));

  // Road alignment bonus: penalize straying far from both road centerlines
  const rc = world.city.roadCenters;
  let minRoadDist = Infinity;
  for (let i = 0; i < rc.length; i++) {
    const dx = Math.abs(p.x - rc[i]);
    const dz = Math.abs(p.z - rc[i]);
    const d = dx < dz ? dx : dz;
    if (d < minRoadDist) minRoadDist = d;
  }
  const offRoadPenalty = minRoadDist > 6.5 ? (minRoadDist - 6.5) * 18 : 0;

  // Police proximity risk
  const polDist = getNearestPoliceDist(state);
  const policePenalty = polDist < 24 ? (24 - polDist) * 14 : 0;

  const objGain = (state.objectivesCompleted - startObjectives) * 2800;
  const crashDiff = (state.crashes - startCrashes);
  const distGain = state.distance - startDist;

  // Manhattan distance to checkpoint avoids underestimating block detours
  const manhattanCp = Math.abs(cp.x - p.x) + Math.abs(cp.z - p.z);

  return (
    state.score * 0.6 +
    objGain +
    distGain * 1.4 -
    manhattanCp * 4.2 -
    wpDist * 1.8 -
    cpDist * 0.8 -
    headingErr * 28 +
    speed * 1.6 -
    offRoadPenalty -
    crashDiff * 480 -
    policePenalty
  );
}

/**
 * TAS Solver: Receding-horizon Beam Search over macro action chunks.
 * Uses the exact unaltered physics stepSim to simulate every candidate branch.
 */
function runTasBeam(seed, options = {}) {
  const horizon = options.horizon ?? HORIZON_TICKS;
  const chunkTicks = options.chunkTicks ?? 6;
  const beamWidth = options.beamWidth ?? 14;
  const lookaheadDepth = options.lookaheadDepth ?? 3; // chunks per plan
  const solverVersion = options.solverVersion ?? "tas_beam_v1";

  const t0 = Date.now();
  const { world, state } = createInitialState(seed);
  const actions = [];

  // Candidate macro actions for beam search (focused high-value set including drift & braking)
  const beamActions = ["WN", "WL", "WR", "WLH", "WRH", "CN", "SL", "SR", "SN"];

  while (state.tick < horizon) {
    const remaining = horizon - state.tick;
    const startObjectives = state.objectivesCompleted;
    const startCrashes = state.crashes;
    const startDist = state.distance;

    // Initialize beam with root state
    let beam = [{ st: cloneState(state), seq: [], score: 0 }];
    const depth = Math.min(lookaheadDepth, Math.ceil(remaining / chunkTicks));

    for (let d = 0; d < depth; d++) {
      const nextBeam = [];
      for (let b = 0; b < beam.length; b++) {
        const node = beam[b];
        const ticksLeft = horizon - node.st.tick;
        if (ticksLeft <= 0) {
          nextBeam.push(node);
          continue;
        }
        const steps = Math.min(chunkTicks, ticksLeft);
        // Prune candidate actions slightly at depth > 0 for speed if needed
        const candidates = d === 0 ? beamActions : ["WN", "WL", "WR", "WLH", "WRH", "SL", "SR"];
        for (let k = 0; k < candidates.length; k++) {
          const act = candidates[k];
          const child = cloneState(node.st);
          for (let s = 0; s < steps; s++) {
            stepSim(world, child, act);
          }
          const sc = evaluateState(world, child, startObjectives, startCrashes, startDist);
          nextBeam.push({
            st: child,
            seq: node.seq.concat([act]),
            score: sc,
          });
        }
      }
      nextBeam.sort((a, b) => b.score - a.score);
      beam = nextBeam.slice(0, beamWidth);
    }

    const best = beam[0];
    const execAct = best.seq[0] || "WN";
    const execSteps = Math.min(chunkTicks, horizon - state.tick);
    for (let s = 0; s < execSteps; s++) {
      actions.push(execAct);
      stepSim(world, state, execAct);
    }
  }

  const elapsedSec = Number(((Date.now() - t0) / 1000).toFixed(3));
  return buildReplay({
    seed,
    actions,
    state,
    agentId: solverVersion,
    extraMeta: {
      solver_version: solverVersion,
      beam_width: beamWidth,
      chunk_ticks: chunkTicks,
      lookahead_chunks: lookaheadDepth,
      lookahead_ticks: chunkTicks * lookaheadDepth,
      search_elapsed_sec: elapsedSec,
      horizon_ticks: horizon,
    },
  });
}

function replayActions(seed, actions) {
  const { world, state } = createInitialState(seed);
  for (let i = 0; i < actions.length; i++) {
    stepSim(world, state, actions[i]);
  }
  return state;
}

function buildReplay({ seed, actions, state, agentId, extraMeta = {} }) {
  const sum = stateSummary(state);
  const actionsSha = hashActions(actions);
  const detHash = hashStateAndActions(state, actions, seed);
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: sum.score,
    frames_or_moves: sum.tick,
    metric_label: "Score (checkpoints + distance + drift + evasion - crashes)",
    higher_is_better: true,
    determinism_hash: detHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: false,
    notes: "Headless deterministic GTA7 driving/pursuit/evasion replay using unaltered upstream VehicleModel, profiles, City, Collision, SpatialGrid, and rng modules.",
    extra: {
      ...sum,
      actions_sha256: actionsSha,
      checkpoint_radius: CHECKPOINT_RADIUS,
      completed_horizon: sum.tick >= (extraMeta.horizon_ticks ?? HORIZON_TICKS),
      upstream_repo: UPSTREAM_REPO,
      upstream_license: UPSTREAM_LICENSE,
      action_encoding: "Throttle(W=+1,C=0,S=-1)+Steer(L=+1,N=0,R=-1)+optional H(handbrake)",
      ...extraMeta,
    },
  };
}

function verifyDoubleRun(replayPath) {
  const raw = JSON.parse(fs.readFileSync(replayPath, "utf8"));
  const seed = raw.rng_seed;
  const actions = raw.actions;
  const st1 = replayActions(seed, actions);
  const st2 = replayActions(seed, actions);
  const h1 = hashStateAndActions(st1, actions, seed);
  const h2 = hashStateAndActions(st2, actions, seed);
  const aHash = hashActions(actions);
  const expected = raw.determinism_hash;
  const expectedActions = raw.extra?.actions_sha256;
  const ok = (h1 === h2) && (h1 === expected) && (!expectedActions || aHash === expectedActions);
  return {
    ok,
    file: path.basename(replayPath),
    seed,
    ticks: actions.length,
    score: stateSummary(st1).score,
    h1,
    h2,
    expected,
    actions_sha256: aHash,
    expected_actions_sha256: expectedActions ?? null,
    summary: stateSummary(st1),
  };
}

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      const v = argv[i + 1];
      if (v !== undefined && !v.startsWith("--")) {
        args[k] = v;
        i++;
      } else {
        args[k] = true;
      }
    } else {
      args._.push(a);
    }
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const cmd = args._[0] ?? "help";

if (cmd === "baseline") {
  const seed = Number(args.seed ?? 42);
  const horizon = Number(args.horizon ?? HORIZON_TICKS);
  const out = args.out;
  const replay = runBaseline(seed, horizon);
  if (out) {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(replay, null, 2));
  }
  console.log(JSON.stringify({ mode: "baseline", seed, final_score: replay.final_score, extra: replay.extra }, null, 2));
} else if (cmd === "tas") {
  const seed = Number(args.seed ?? 42);
  const horizon = Number(args.horizon ?? HORIZON_TICKS);
  const beamWidth = Number(args["beam-width"] ?? 14);
  const chunkTicks = Number(args["chunk-ticks"] ?? 6);
  const lookaheadDepth = Number(args["lookahead-chunks"] ?? 3);
  const solverVersion = String(args["solver-version"] ?? "tas_beam_v1");
  const out = args.out;
  const replay = runTasBeam(seed, { horizon, beamWidth, chunkTicks, lookaheadDepth, solverVersion });
  if (out) {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(replay, null, 2));
  }
  console.log(JSON.stringify({ mode: "tas", seed, final_score: replay.final_score, extra: replay.extra }, null, 2));
} else if (cmd === "verify") {
  const file = args.file ?? args._[1];
  if (!file) {
    console.error("Usage: node adapter.mjs verify --file <replay.json> [--stamp]");
    process.exit(1);
  }
  const res = verifyDoubleRun(file);
  if (res.ok && args.stamp) {
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    raw.verified_double_run = true;
    raw.verified_at = new Date().toISOString();
    fs.writeFileSync(file, JSON.stringify(raw, null, 2));
  }
  console.log(JSON.stringify(res, null, 2));
  if (!res.ok) process.exit(2);
} else {
  console.log("Usage:");
  console.log("  node adapter.mjs baseline --seed 42 --out <replay.json>");
  console.log("  node adapter.mjs tas --seed 42 [--beam-width 14] [--chunk-ticks 6] [--lookahead-chunks 3] --out <replay.json>");
  console.log("  node adapter.mjs verify --file <replay.json> [--stamp]");
}
