#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ACT_INTERVAL_TICKS,
  FUSION_RATE,
  MAX_REFINERY,
  REFINERY_COST,
  SHIP_CLASSES,
  SOFT_HANGARS,
  SOFT_HANGAR_SLOTS,
  TICK_HZ,
  autoRebuildUnlocked,
  focused,
  lvl,
  newGame,
  order,
  payout,
  refineEnergy,
  refineThroughput,
  shipCost,
  shipCounts,
  solarRate,
  stepSim,
  steadyPolicy,
  upkeepRate,
  warpCost,
} from "./core.mjs";

const COMMIT_SHA = "f3716470";
const GAME_ID = "ext_js_asteroid_fleet";
const UPSTREAM_REPO = "https://github.com/deadronos/asteroid-fleet";
const UPSTREAM_LICENSE = "MIT";

const SCENARIOS = {
  frontier_12m_seed42: {
    level_id: "frontier_12m_seed42",
    rng_seed: 42,
    horizon_ticks: 7200,
    label: "12-minute (7200t @ 10Hz) mining & fleet expansion, seed 42",
  },
  deep_space_12m_seed1337: {
    level_id: "deep_space_12m_seed1337",
    rng_seed: 1337,
    horizon_ticks: 7200,
    label: "12-minute (7200t @ 10Hz) mining & fleet expansion, seed 1337",
  },
};

function round2(n) {
  return Math.round(n * 100) / 100;
}

function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function canonicalSummary(s, tick, actionsSha, jumps, tierReached) {
  const counts = shipCounts(s);
  const totalShips = SHIP_CLASSES.reduce((acc, c) => acc + counts[c], 0);
  const slots = s.hangars.reduce((acc, h) => acc + h.slots, 0);
  return {
    tick,
    system_id: s.systemId,
    tier: s.systems[s.systemId].tier,
    furthest_tier: s.stats.furthestTier,
    credits: round2(s.credits),
    credits_earned: round2(s.stats.creditsEarned),
    ore_value_delivered: round2(s.stats.oreValueDelivered),
    income_avg: round2(s.incomeAvg),
    rp_500k: payout(s, 500_000),
    ships_total: totalShips,
    ship_counts: counts,
    ships_lost: s.stats.shipsLost,
    hangars: s.hangars.length,
    slots,
    refinery: s.carrier.refinery,
    energy: round2(s.carrier.energy),
    ore_buffered: round2(s.carrier.ore),
    hull: round2(s.carrier.hull),
    jumps_count: jumps.length,
    tiers_reached: tierReached,
    actions_sha256: actionsSha,
  };
}

function computeDeterminismHash(summary) {
  return sha256Hex(JSON.stringify(summary));
}

function refineryIsLimit(s) {
  const fusion = lvl(s, "fusion") > 0 && s.carrier.h2 > 0 ? FUSION_RATE : 0;
  return refineThroughput(s) * refineEnergy(s) < solarRate(s) + fusion - upkeepRate(s);
}

function neighbour(s, dir) {
  const here = s.systems[s.systemId];
  const out = s.systems.filter((x) => x.discovered && x.distance === here.distance + dir);
  return out.sort((a, b) => Number(a.gasGiant) - Number(b.gasGiant) || a.id - b.id)[0] ?? null;
}

function createRecorder(s, tickRef, actions) {
  return function rec(cmd) {
    const err = order(s, cmd);
    if (err === null) {
      actions.push({ t: tickRef.t, o: cmd });
    }
    return err;
  };
}

function recBuyShipOrRoom(s, rec, cls, newHangar) {
  if (s.credits < shipCost(s, cls)) return false;
  const err = rec({ type: "buyShip", cls });
  if (err === null) return true;
  if (err !== "No free hangar slots") return false;
  const smallest = [...s.hangars].sort((a, b) => a.slots - b.slots)[0];
  if (smallest && (smallest.slots < SOFT_HANGAR_SLOTS || s.hangars.length >= SOFT_HANGARS)) {
    return rec({ type: "buySlot", hangarId: smallest.id }) === null;
  }
  return rec({ type: "buyHangar", hangarType: newHangar }) === null;
}

function recJump(s, rec, to, fallbackMode = "balanced") {
  const from = s.systems[s.systemId].distance;
  const cost = warpCost(from, s.systems[to].distance);
  const mode = s.carrier.energy >= cost ? fallbackMode : "defense";
  if (s.powerMode !== mode) rec({ type: "setPower", mode });
  return rec({ type: "warp", systemId: to }) === null;
}

// Baseline: exact mirror of upstream steadyPolicy() routed through recOrder so every action is recorded.
function runBaselineSteady(seed, horizonTicks) {
  const s = focused(newGame(seed));
  const actions = [];
  const tickRef = { t: 0 };
  const rec = createRecorder(s, tickRef, actions);
  const jumps = [];
  const tierReached = { [s.systems[s.systemId].tier]: 0 };

  let lost = 0;
  let lastLoss = 0;
  let windowStart = 0;
  let windowLost = 0;
  let ceiling = Infinity;
  const k = {
    dronesPerBarge: 8,
    fighterShare: 0.25,
    shipsToWarp: (d) => 10 + 6 * d,
    arrivalReserve: 1000,
    calmBeforeWarp: 180,
    retreatShare: 0.25,
    lossWindow: 120,
  };

  function want(n) {
    if (n.drone < 6) return "drone";
    if (n.barge * k.dronesPerBarge < n.drone - 4) return "barge";
    if (n.hauler < n.barge) return "hauler";
    if (s.unlocked.includes("scout") && n.scout < 1) return "scout";
    if (s.unlocked.includes("fighter") && n.fighter < Math.max(2, n.drone * k.fighterShare))
      return "fighter";
    if (s.unlocked.includes("repair") && n.repair < 1) return "repair";
    return "drone";
  }

  for (let t = 1; t <= horizonTicks; t++) {
    tickRef.t = t;
    const from = s.systemId;
    const warpTo = s.warp?.targetSystem;
    stepSim(s);
    if (s.systemId !== from) {
      jumps.push({ t: round2(s.time), to: s.systemId, kind: s.systemId === warpTo ? "warp" : "emergency" });
      const tier = s.systems[s.systemId].tier;
      tierReached[tier] ??= round2(s.time);
    }
    if (t % ACT_INTERVAL_TICKS === 0) {
      if (autoRebuildUnlocked(s) && !s.automation.autoRebuild) {
        rec({ type: "setAutomation", patch: { autoRebuild: true } });
      }
      if (s.stats.shipsLost > lost) {
        lost = s.stats.shipsLost;
        lastLoss = s.time;
      }
      if (s.time - windowStart >= k.lossWindow) {
        windowStart = s.time;
        windowLost = lost;
      }
      if (s.warp) continue;

      const here = s.systems[s.systemId];
      const back = neighbour(s, -1);
      if (back && lost - windowLost > k.retreatShare * Math.max(10, s.ships.length)) {
        ceiling = here.distance - 1;
        windowLost = lost;
        if (recJump(s, rec, back.id)) continue;
      }
      const target = neighbour(s, 1);
      const calm = s.time - lastLoss >= k.calmBeforeWarp && !s.wave.active && !s.wave.warning;
      if (
        target &&
        target.distance <= ceiling &&
        calm &&
        s.ships.length >= k.shipsToWarp(target.distance) &&
        s.credits >= (target.tier > here.tier ? k.arrivalReserve : 0) &&
        recJump(s, rec, target.id)
      ) {
        continue;
      }
      if (s.powerMode !== "balanced") rec({ type: "setPower", mode: "balanced" });

      if (
        s.carrier.refinery < MAX_REFINERY &&
        s.carrier.ore > 300 &&
        refineryIsLimit(s) &&
        s.credits >= REFINERY_COST(s.carrier.refinery)
      ) {
        rec({ type: "upgradeRefinery" });
      }
      for (let i = 0; i < 5; i++) {
        const cls = want(shipCounts(s));
        if (!recBuyShipOrRoom(s, rec, cls, s.hangars.length % 2 ? "cargo" : "launch")) break;
      }
    }
  }

  return { s, actions, jumps, tierReached };
}

// Parameterized TAS policy driving only legal UI orders.
function runTasPolicy(seed, horizonTicks, p, record = true) {
  const s = focused(newGame(seed));
  const actions = [];
  const tickRef = { t: 0 };
  const rec = record ? createRecorder(s, tickRef, actions) : (cmd) => order(s, cmd);
  const jumps = [];
  const tierReached = { [s.systems[s.systemId].tier]: 0 };

  let lost = 0;
  let lastLoss = -999;
  let windowStart = 0;
  let windowLost = 0;
  let ceiling = Infinity;
  let appliedLoadouts = false;
  let appliedTier2Loadouts = false;
  let appliedStance = false;

  // Initial doctrine setup at tick 1 if requested.
  function maybeSetupDoctrine() {
    if (appliedStance) return;
    appliedStance = true;
    if (p.miningStance !== "safe") {
      rec({ type: "setStance", scope: "fleet", patch: { mining: p.miningStance } });
    }
    if (p.underFire && p.underFire !== "retreatHull") {
      rec({ type: "setStance", scope: "fleet", patch: { underFire: p.underFire } });
    }
    if (p.powerMode !== "balanced") {
      rec({ type: "setPower", mode: p.powerMode });
    }
  }

  function maybeSetupLoadouts() {
    if (!p.useModules) return;
    if (!appliedLoadouts && s.credits >= p.moduleMinCredits && s.ships.length >= p.moduleMinShips) {
      appliedLoadouts = true;
      rec({ type: "setLoadout", cls: "drone", modules: [p.droneModule] });
      rec({ type: "applyLoadout", cls: "drone" });
      if (p.bargeModule) {
        rec({ type: "setLoadout", cls: "barge", modules: [p.bargeModule, p.bargeModule2 ?? null] });
        rec({ type: "applyLoadout", cls: "barge" });
      }
      if (p.haulerModule) {
        rec({ type: "setLoadout", cls: "hauler", modules: [p.haulerModule] });
        rec({ type: "applyLoadout", cls: "hauler" });
      }
    }
    if (
      !appliedTier2Loadouts &&
      s.stats.furthestTier >= 2 &&
      p.fighterModule &&
      s.unlocked.includes("fighter")
    ) {
      appliedTier2Loadouts = true;
      rec({ type: "setLoadout", cls: "fighter", modules: [p.fighterModule, p.fighterModule2 ?? null] });
      rec({ type: "applyLoadout", cls: "fighter" });
    }
  }

  function want(n) {
    if (n.drone < p.minDrones) return "drone";
    if (n.barge * p.dronesPerBarge < n.drone - p.bargeOffset) return "barge";
    if (n.hauler < Math.max(p.minHaulers, Math.floor(n.barge * p.haulersPerBarge))) return "hauler";
    if (s.unlocked.includes("scout") && n.scout < p.scouts) return "scout";
    if (s.unlocked.includes("fighter") && n.fighter < Math.max(p.minFighters, Math.floor(n.drone * p.fighterShare)))
      return "fighter";
    if (s.unlocked.includes("repair") && n.repair < p.repairs) return "repair";
    if (s.unlocked.includes("harvester") && s.systems[s.systemId].gasGiant && n.harvester < p.harvesters)
      return "harvester";
    return "drone";
  }

  const interval = p.actInterval || 10;
  for (let t = 1; t <= horizonTicks; t++) {
    tickRef.t = t;
    const from = s.systemId;
    const warpTo = s.warp?.targetSystem;
    stepSim(s);
    if (s.systemId !== from) {
      jumps.push({ t: round2(s.time), to: s.systemId, kind: s.systemId === warpTo ? "warp" : "emergency" });
      const tier = s.systems[s.systemId].tier;
      tierReached[tier] ??= round2(s.time);
    }
    if (t % interval === 0) {
      maybeSetupDoctrine();
      if (autoRebuildUnlocked(s) && !s.automation.autoRebuild) {
        rec({ type: "setAutomation", patch: { autoRebuild: true } });
      }
      if (s.stats.shipsLost > lost) {
        lost = s.stats.shipsLost;
        lastLoss = s.time;
      }
      if (s.time - windowStart >= p.lossWindow) {
        windowStart = s.time;
        windowLost = lost;
      }
      if (s.warp) continue;

      const here = s.systems[s.systemId];
      const back = neighbour(s, -1);
      if (back && p.retreatShare < 1 && lost - windowLost > p.retreatShare * Math.max(10, s.ships.length)) {
        ceiling = here.distance - 1;
        windowLost = lost;
        if (recJump(s, rec, back.id, p.powerMode)) continue;
      }

      // Warp progression outward
      const target = neighbour(s, 1);
      const calm =
        s.time - lastLoss >= p.calmBeforeWarp &&
        (!p.waitForNoWave || (!s.wave.active && !s.wave.warning));
      const warpThreshold = p.warpBase + p.warpPerDist * target?.distance;
      if (
        target &&
        target.distance <= ceiling &&
        here.distance < p.maxDistance &&
        calm &&
        s.ships.length >= warpThreshold &&
        s.credits >= (target.tier > here.tier ? p.arrivalReserve : 0) &&
        recJump(s, rec, target.id, p.powerMode)
      ) {
        continue;
      }

      if (s.powerMode !== p.powerMode) rec({ type: "setPower", mode: p.powerMode });

      maybeSetupLoadouts();

      // Refinery upgrade (aggressive or ore-gated)
      const refOreOk = p.refineryOreGate <= 0 || s.carrier.ore > p.refineryOreGate;
      const refEnergyOk = !p.checkRefineryLimit || refineryIsLimit(s);
      if (
        s.carrier.refinery < Math.min(MAX_REFINERY, p.maxRefinery) &&
        refOreOk &&
        refEnergyOk &&
        s.credits >= REFINERY_COST(s.carrier.refinery)
      ) {
        rec({ type: "upgradeRefinery" });
      }

      // Ship purchasing loop (up to buysPerPass legal orders)
      const buys = p.buysPerPass || 8;
      for (let i = 0; i < buys; i++) {
        const cls = want(shipCounts(s));
        const hangarType = p.hangarPattern[s.hangars.length % p.hangarPattern.length];
        if (!recBuyShipOrRoom(s, rec, cls, hangarType)) break;
      }
    }
  }

  return { s, actions, jumps, tierReached };
}

// Replay strictly from recorded actions array with zero policy logic.
function replayActions(seed, horizonTicks, actions) {
  const s = focused(newGame(seed));
  const jumps = [];
  const tierReached = { [s.systems[s.systemId].tier]: 0 };
  let idx = 0;
  let invalidCount = 0;

  for (let t = 1; t <= horizonTicks; t++) {
    const from = s.systemId;
    const warpTo = s.warp?.targetSystem;
    stepSim(s);
    if (s.systemId !== from) {
      jumps.push({ t: round2(s.time), to: s.systemId, kind: s.systemId === warpTo ? "warp" : "emergency" });
      const tier = s.systems[s.systemId].tier;
      tierReached[tier] ??= round2(s.time);
    }
    while (idx < actions.length && actions[idx].t === t) {
      const err = order(s, actions[idx].o);
      if (err !== null) invalidCount++;
      idx++;
    }
  }
  if (idx !== actions.length) {
    throw new Error(`Replay left ${actions.length - idx} unconsumed actions`);
  }
  if (invalidCount > 0) {
    throw new Error(`Replay encountered ${invalidCount} invalid orders`);
  }
  const actionsSha = sha256Hex(JSON.stringify(actions));
  const summary = canonicalSummary(s, horizonTicks, actionsSha, jumps, tierReached);
  const hash = computeDeterminismHash(summary);
  return { s, summary, hash, actionsSha, jumps, tierReached };
}

function doubleRunVerify(seed, horizonTicks, actions) {
  const r1 = replayActions(seed, horizonTicks, actions);
  const r2 = replayActions(seed, horizonTicks, actions);
  if (r1.hash !== r2.hash || r1.actionsSha !== r2.actionsSha) {
    throw new Error(`Determinism check failed: ${r1.hash} vs ${r2.hash}`);
  }
  return r1;
}

const BASE_TAS = {
  actInterval: 10,
  miningStance: "greedy",
  underFire: "retreatHull",
  powerMode: "income",
  useModules: true,
  moduleMinCredits: 180,
  moduleMinShips: 8,
  droneModule: "drill",
  bargeModule: "compressor",
  bargeModule2: "tractor",
  haulerModule: "tractor",
  fighterModule: "laser",
  fighterModule2: "shield",
  minDrones: 6,
  dronesPerBarge: 6,
  bargeOffset: 2,
  minHaulers: 1,
  haulersPerBarge: 1,
  scouts: 1,
  minFighters: 2,
  fighterShare: 0.2,
  repairs: 1,
  harvesters: 0,
  warpBase: 8,
  warpPerDist: 4,
  maxDistance: 6,
  calmBeforeWarp: 30,
  waitForNoWave: true,
  arrivalReserve: 400,
  retreatShare: 0.35,
  lossWindow: 120,
  refineryOreGate: 100,
  checkRefineryLimit: true,
  maxRefinery: 8,
  buysPerPass: 10,
  hangarPattern: ["launch", "cargo"],
};

function searchTas(seed, horizonTicks) {
  const t0 = performance.now();
  let evals = 0;
  let bestP = { ...BASE_TAS };
  let bestScore = -Infinity;

  function evalCandidate(cand) {
    evals++;
    const { s } = runTasPolicy(seed, horizonTicks, cand, false);
    const sc = s.stats.oreValueDelivered;
    if (sc > bestScore) {
      bestScore = sc;
      bestP = { ...cand };
    }
    return sc;
  }

  // Stage 1: broad strategic grid
  const stage1Grid = {
    powerMode: ["income", "balanced"],
    miningStance: ["greedy", "safe"],
    droneModule: ["drill", "laser", "tractor", "compressor"],
    warpBase: [6, 8, 10, 12],
    warpPerDist: [2, 4, 6],
    dronesPerBarge: [5, 7, 9],
  };

  for (const powerMode of stage1Grid.powerMode) {
    for (const miningStance of stage1Grid.miningStance) {
      for (const droneModule of stage1Grid.droneModule) {
        for (const warpBase of stage1Grid.warpBase) {
          evalCandidate({ ...bestP, powerMode, miningStance, droneModule, warpBase });
        }
      }
    }
  }

  // Stage 2: coordinate descent over all economy / fleet / warp / defense levers
  const coords = [
    ["warpPerDist", [1, 2, 3, 4, 5, 6, 8]],
    ["warpBase", [4, 5, 6, 7, 8, 9, 10, 12, 14]],
    ["calmBeforeWarp", [0, 10, 20, 30, 60, 120, 180]],
    ["arrivalReserve", [0, 200, 400, 800, 1200]],
    ["maxDistance", [2, 3, 4, 5, 6]],
    ["retreatShare", [0.15, 0.25, 0.35, 0.5, 1.0]],
    ["dronesPerBarge", [4, 5, 6, 7, 8, 10, 12]],
    ["bargeOffset", [0, 2, 4]],
    ["minDrones", [4, 6, 8, 10]],
    ["fighterShare", [0.0, 0.1, 0.2, 0.25, 0.35, 0.5]],
    ["minFighters", [0, 1, 2, 3, 4]],
    ["scouts", [0, 1, 2]],
    ["repairs", [0, 1]],
    ["refineryOreGate", [0, 50, 100, 200, 300]],
    ["checkRefineryLimit", [true, false]],
    ["droneModule", ["drill", "laser", "tractor", "compressor"]],
    ["moduleMinCredits", [120, 180, 400, 1000]],
    ["powerMode", ["income", "balanced"]],
    ["miningStance", ["greedy", "safe"]],
    ["useModules", [true, false]],
    ["underFire", ["retreatHull", "stand", "retreatCargo"]],
    ["waitForNoWave", [true, false]],
    ["hangarPattern", [["launch", "cargo"], ["cargo", "launch"], ["launch"], ["launch", "launch", "cargo"]]],
  ];

  for (let pass = 0; pass < 2; pass++) {
    const startBest = bestScore;
    for (const [key, vals] of coords) {
      for (const val of vals) {
        evalCandidate({ ...bestP, [key]: val });
      }
    }
    if (bestScore <= startBest) break;
  }

  const res = runTasPolicy(seed, horizonTicks, bestP, true);
  const elapsedSec = round2((performance.now() - t0) / 1000);
  return { ...res, bestP, evals, elapsedSec };
}

function parseArgs(argv) {
  const out = { level: "frontier_12m_seed42", agent: "baseline", outDir: null, verifyUpstream: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--level") out.level = argv[++i];
    else if (a === "--agent") out.agent = argv[++i];
    else if (a === "--out-dir") out.outDir = argv[++i];
    else if (a === "--verify-upstream") out.verifyUpstream = true;
    else if (a === "--all") out.all = true;
  }
  return out;
}

function buildReplay(sc, agentId, verified, extraFields) {
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: sc.level_id,
    rng_seed: sc.rng_seed,
    tick_rate_hz: TICK_HZ,
    actions: extraFields.actions,
    final_score: verified.summary.ore_value_delivered,
    frames_or_moves: sc.horizon_ticks,
    metric_label: "Ore Value Delivered (credits eq.)",
    higher_is_better: true,
    determinism_hash: verified.hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: extraFields.notes,
    extra: {
      ...verified.summary,
      orders_issued: extraFields.actions.length,
      completed_horizon: true,
      horizon_ticks: sc.horizon_ticks,
      upstream_repo: UPSTREAM_REPO,
      upstream_license: UPSTREAM_LICENSE,
      action_encoding: "Sparse legal UI order events: [{t: tick, o: Order}]",
      solver_version: agentId,
      search_elapsed_sec: extraFields.elapsedSec ?? 0,
      ...(extraFields.extra ?? {}),
    },
  };
}

function runOne(levelId, agent, outDir) {
  const sc = SCENARIOS[levelId];
  if (!sc) throw new Error(`Unknown level: ${levelId}`);

  if (agent === "baseline") {
    const t0 = performance.now();
    const { actions } = runBaselineSteady(sc.rng_seed, sc.horizon_ticks);
    const elapsedSec = round2((performance.now() - t0) / 1000);
    const verified = doubleRunVerify(sc.rng_seed, sc.horizon_ticks, actions);

    // Optional cross-check vs raw upstream steadyPolicy()
    const up = focused(newGame(sc.rng_seed));
    const pol = steadyPolicy();
    for (let t = 1; t <= sc.horizon_ticks; t++) {
      stepSim(up);
      if (t % ACT_INTERVAL_TICKS === 0) pol.act(up);
    }
    if (round2(up.stats.oreValueDelivered) !== verified.summary.ore_value_delivered) {
      throw new Error(
        `Baseline mismatch vs upstream steadyPolicy: ${round2(up.stats.oreValueDelivered)} vs ${verified.summary.ore_value_delivered}`
      );
    }

    const replay = buildReplay(sc, "baseline_steady_v1", verified, {
      actions,
      elapsedSec,
      notes: "Headless deterministic Asteroid Fleet replay matching unmodified upstream steadyPolicy() on src/sim/.",
      extra: { upstream_steady_exact_match: true },
    });
    if (outDir) {
      const p = path.join(outDir, `${GAME_ID}_baseline_${levelId}.json`);
      fs.writeFileSync(p, JSON.stringify(replay, null, 2) + "\n");
      console.log(`WROTE ${p} score=${replay.final_score} orders=${actions.length} hash=${replay.determinism_hash}`);
    } else {
      console.log(JSON.stringify(replay, null, 2));
    }
    return replay;
  }

  if (agent === "tas") {
    const { actions, bestP, evals, elapsedSec } = searchTas(sc.rng_seed, sc.horizon_ticks);
    const verified = doubleRunVerify(sc.rng_seed, sc.horizon_ticks, actions);
    const replay = buildReplay(sc, "tas_fleet_opt_v1", verified, {
      actions,
      elapsedSec,
      notes: "Headless TAS-optimized fleet/mining/economy/module/warp order schedule driving unmodified src/sim/.",
      extra: { candidates_evaluated: evals, best_params: bestP },
    });
    if (outDir) {
      const p = path.join(outDir, `${GAME_ID}_tas_${levelId}.json`);
      fs.writeFileSync(p, JSON.stringify(replay, null, 2) + "\n");
      console.log(`WROTE ${p} score=${replay.final_score} orders=${actions.length} evals=${evals} elapsed=${elapsedSec}s hash=${replay.determinism_hash}`);
    } else {
      console.log(JSON.stringify(replay, null, 2));
    }
    return replay;
  }

  throw new Error(`Unknown agent: ${agent}`);
}

const args = parseArgs(process.argv.slice(2));
if (args.outDir) fs.mkdirSync(args.outDir, { recursive: true });

if (args.all) {
  const results = [];
  for (const levelId of Object.keys(SCENARIOS)) {
    const b = runOne(levelId, "baseline", args.outDir);
    const t = runOne(levelId, "tas", args.outDir);
    const delta = round2(t.final_score - b.final_score);
    const pct = b.final_score > 0 ? round2((delta / b.final_score) * 100) : null;
    results.push({
      level_id: levelId,
      rng_seed: b.rng_seed,
      horizon_ticks: b.frames_or_moves,
      baseline_score: b.final_score,
      baseline_hash: b.determinism_hash,
      baseline_actions_sha256: b.extra.actions_sha256,
      baseline_orders: b.extra.orders_issued,
      baseline_tier: b.extra.furthest_tier,
      baseline_ships_lost: b.extra.ships_lost,
      baseline_rp_500k: b.extra.rp_500k,
      tas_score: t.final_score,
      tas_hash: t.determinism_hash,
      tas_actions_sha256: t.extra.actions_sha256,
      tas_orders: t.extra.orders_issued,
      tas_tier: t.extra.furthest_tier,
      tas_ships_lost: t.extra.ships_lost,
      tas_rp_500k: t.extra.rp_500k,
      tas_evals: t.extra.candidates_evaluated,
      tas_elapsed_sec: t.extra.search_elapsed_sec,
      delta_score: delta,
      delta_pct: pct,
    });
  }
  const summaryPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "summary.json");
  fs.writeFileSync(
    summaryPath,
    JSON.stringify(
      {
        game_id: GAME_ID,
        upstream_repo: UPSTREAM_REPO,
        upstream_license: UPSTREAM_LICENSE,
        commit_sha: COMMIT_SHA,
        tick_rate_hz: TICK_HZ,
        generated_at: new Date().toISOString(),
        scenarios: results,
      },
      null,
      2
    ) + "\n"
  );
  console.log("=== SUMMARY ===");
  console.log(JSON.stringify(results, null, 2));
} else {
  runOne(args.level, args.agent, args.outDir);
}
