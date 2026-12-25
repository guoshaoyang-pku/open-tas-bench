#!/usr/bin/env node
// solver_v2.mjs - Deeper receding-horizon exact-physics TAS optimizer for jeiel85/drift-duel
// Imports upstream src/game/ modules verbatim with ZERO physics modifications.
// Writes ONLY ext_js_drift_duel_tas_v2_<track>_seed<seed>.json (never overwrites v1 files).

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_GAME_DIR = "/tmp/open-tas-ext-batch32/jeiel85_drift-duel";
const COMMIT_SHA = "d2e3fc1e606d55b5f55d0ab87644e0983345d2a6";
const FIXED_DT = 1 / 120;
const TICK_RATE_HZ = 120;
const MAX_TICKS = 120 * 120;

function parseArgs(argv) {
  const args = {
    gameDir: DEFAULT_GAME_DIR,
    outDir: "/tmp/open-tas-ext-drift-v2/out",
    tracks: ["harbor", "canyon", "neon"],
    seeds: [42, 99],
    playerCar: "vela",
    rivalCar: "bruiser",
    configs: null, // JSON string or null -> default sweep
    quick: false,
    onlyTrack: null,
    onlySeed: null,
    targetTicks: null,
    stage1Only: false,
    noWindowPolish: false,
    randomSamples: 120,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--game-dir") args.gameDir = argv[++i];
    else if (a === "--out-dir") args.outDir = argv[++i];
    else if (a === "--track") args.tracks = [argv[++i]];
    else if (a === "--tracks") args.tracks = argv[++i].split(",");
    else if (a === "--seed") args.seeds = [Number(argv[++i])];
    else if (a === "--seeds") args.seeds = argv[++i].split(",").map(Number);
    else if (a === "--player-car") args.playerCar = argv[++i];
    else if (a === "--rival-car") args.rivalCar = argv[++i];
    else if (a === "--configs") args.configs = JSON.parse(argv[++i]);
    else if (a === "--quick") args.quick = true;
    else if (a === "--stage1-only") args.stage1Only = true;
    else if (a === "--no-window-polish") args.noWindowPolish = true;
    else if (a === "--random-samples") args.randomSamples = Number(argv[++i]);
  }
  return args;
}

const r3 = (v) => Math.round(v * 1000) / 1000;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function wrapAngle(a) {
  a = (a + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

function quantizeInput(inp) {
  return [
    r3(clamp(inp.steer ?? 0, -1, 1)),
    r3(clamp(inp.throttle ?? 0, 0, 1)),
    r3(clamp(inp.brake ?? 0, 0, 1)),
    inp.nitro ? 1 : 0,
  ];
}

function tupleToInput(t) {
  return { steer: t[0], throttle: t[1], brake: t[2], nitro: t[3] === 1 };
}

function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function gridSlotsForSeed(seed) {
  return seed === 99 ? { playerSlot: 1, rivalSlot: 0 } : { playerSlot: 0, rivalSlot: 1 };
}

function mulberry32(a) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cloneEntrant(e) {
  return {
    name: e.name,
    isBot: e.isBot,
    car: { ...e.car },
    near: { ...e.near },
    lastS: e.lastS,
    progress: e.progress,
    lapsDone: e.lapsDone,
    lapStart: e.lapStart,
    lapTimes: e.lapTimes.slice(),
    finished: e.finished,
    finishTime: e.finishTime,
    impact: e.impact,
    kicked: e.kicked,
    stuck: e.stuck,
    respawned: e.respawned,
    drift: { ...e.drift },
  };
}

// Track-specific v1 best seeds so Stage 1 always starts at least as strong as v1
const V1_SEED_PARAMS = {
  harbor: {
    lineGain: 560, lineLead: 1, outerBias: 0, margin: 1.4, lineSmooth: 4, padLead: 50,
    lookBase: 9.5, lookSpeed: 0.38, steerGain: 5, slipDamp: 0.42, brakeBase: 10, brakeSpeed: 0.95,
    cornerAcc: 68, coastSlack: 0.5, brakeThreshold: 4.5, brakeDiv: 10,
    nitroMin: 0.15, nitroZone: 22, nitroKMax: 0.014, miniSnap: false, nitroHyst: true,
    steerCurve: 1.0, driftSteerBoost: 0.0, miniBias: 0.12,
  },
  canyon: {
    lineGain: 560, lineLead: 1, outerBias: 0.3, margin: 0.7, lineSmooth: 4, padLead: 68,
    lookBase: 9.5, lookSpeed: 0.44, steerGain: 5, slipDamp: 0.42, brakeBase: 10, brakeSpeed: 0.95,
    cornerAcc: 78, coastSlack: 0.5, brakeThreshold: 4.5, brakeDiv: 10,
    nitroMin: 0.15, nitroZone: 22, nitroKMax: 0.022, miniSnap: true, nitroHyst: true,
    steerCurve: 1.0, driftSteerBoost: 0.0, miniBias: 0.08,
  },
  neon: {
    lineGain: 560, lineLead: 3, outerBias: 0.2, margin: 1.0, lineSmooth: 4, padLead: 36,
    lookBase: 9.5, lookSpeed: 0.38, steerGain: 5, slipDamp: 0.34, brakeBase: 10, brakeSpeed: 0.95,
    cornerAcc: 44, coastSlack: 0.5, brakeThreshold: 4.5, brakeDiv: 10,
    nitroMin: 0.15, nitroZone: 22, nitroKMax: 0.022, miniSnap: false, nitroHyst: true,
    steerCurve: 1.0, driftSteerBoost: 0.0, miniBias: 0.08,
  },
};

function buildRacingLine(track, opts = {}) {
  const count = track.count;
  const maxOff = track.halfWidth - 1.0 - (opts.margin ?? 1.0);
  const gain = opts.lineGain ?? 560;
  const lead = opts.lineLead ?? 1;
  const outBias = opts.outerBias ?? 0;
  const raw = new Float64Array(count);

  for (let i = 0; i < count; i++) {
    let apexSum = 0;
    let apexW = 0;
    for (let d = -2; d <= 16; d++) {
      const idx = (i + d + count) % count;
      const w = Math.exp(-Math.abs(d - lead) / 5.5);
      apexSum += track.curvature[idx] * w;
      apexW += w;
    }
    const kApex = apexSum / apexW;

    let entrySum = 0;
    let entryW = 0;
    if (outBias > 0) {
      for (let d = 10; d <= 26; d++) {
        const idx = (i + d + count) % count;
        const w = Math.exp(-Math.abs(d - 16) / 6);
        entrySum += track.curvature[idx] * w;
        entryW += w;
      }
    }
    const kEntry = entryW > 0 ? entrySum / entryW : 0;
    raw[i] = clamp(kApex * gain - kEntry * outBias * gain, -maxOff, maxOff);
  }

  const smooth = new Float64Array(count);
  const W = opts.lineSmooth ?? 4;
  for (let i = 0; i < count; i++) {
    let s = 0;
    for (let d = -W; d <= W; d++) s += raw[(i + d + count) % count];
    smooth[i] = s / (W * 2 + 1);
  }

  const L = track.length;
  const padLead = opts.padLead ?? 50;
  const padClear = opts.padClear ?? 14;
  for (const p of track.pads) {
    for (let i = 0; i < count; i++) {
      const s = i * track.step;
      const dist = ((s - p + L * 1.5) % L) - L / 2;
      if (dist >= -padLead && dist <= 8) {
        const blend = dist < -padClear ? (-dist - padClear) / Math.max(1, padLead - padClear) : 0;
        smooth[i] *= clamp(blend, 0, 1);
      }
    }
  }

  return (s) => {
    const ws = track.wrapS(s);
    const f = ws / track.step;
    const i = Math.floor(f) % count;
    const j = (i + 1) % count;
    const w = f - Math.floor(f);
    return smooth[i] + (smooth[j] - smooth[i]) * w;
  };
}

function makeParamPolicy(track, p) {
  const lineAt = buildRacingLine(track, p);
  const capBase = p.capSpeed ?? 999;

  return function policy(e) {
    const car = e.car;
    const s = e.near.s;
    const speed = Math.max(car.forwardSpeed, 0);

    const look = p.lookBase + speed * p.lookSpeed;
    const off = lineAt(s + look);
    const target = track.pointAt(s + look, off);
    const want = Math.atan2(target.z - car.z, target.x - car.x);
    const diff = wrapAngle(want - car.heading) - car.slip * p.slipDamp;
    let rawSteer = diff * p.steerGain;
    if (p.steerCurve && p.steerCurve !== 1.0) {
      const sg = Math.sign(rawSteer);
      rawSteer = sg * Math.pow(Math.abs(rawSteer), p.steerCurve);
    }
    let steer = clamp(rawSteer, -1, 1);

    // Optional snap-straight to trigger driftExit mini_kick once charged and road ahead is straight
    if (
      p.miniSnap &&
      car.drifting &&
      car.driftTime >= 0.6 &&
      Math.abs(diff) < (p.miniBias ?? 0.08) &&
      track.maxCurvature(s, s + 20 + car.speed) < 1 / 60
    ) {
      steer = 0;
    }

    const brakeZone = p.brakeBase + speed * p.brakeSpeed;
    const k = track.maxCurvature(s, s + brakeZone);
    const targetSpeed = Math.min(capBase, Math.sqrt(p.cornerAcc / Math.max(k, 1e-4)));

    const over = speed - targetSpeed;
    const throttle = over > p.coastSlack ? 0 : 1;
    const brake = over > p.brakeThreshold ? clamp((over - p.brakeThreshold) / p.brakeDiv, 0.15, 1) : 0;

    const kNitro = track.maxCurvature(s, s + p.nitroZone + speed * 0.35);
    const hasNitro = p.nitroHyst ? (car.boosting ? car.nitro > 0 : car.nitro >= p.nitroMin) : car.nitro >= p.nitroMin;
    const nitro = hasNitro && kNitro < p.nitroKMax && brake === 0;
    return quantizeInput({ steer, throttle, brake, nitro });
  };
}

function makeLookaheadPolicy(track, basePolicy, horizon, planInterval, game, opts = {}) {
  const { stepEntrant } = game;
  const limit = track.halfWidth - 1.0;
  const totalLen = track.length * opts.laps;
  const richSteer = opts.richSteer ?? true;
  const nitroWeight = opts.nitroWeight ?? 20;
  const miniWeight = opts.miniWeight ?? 26;
  const speedWeight = opts.speedWeight ?? 0.42;
  const padWeight = opts.padWeight ?? 80;
  const progWeight = opts.progWeight ?? 2.8;
  const roomThresh = opts.roomThresh ?? 0.55;
  const wallPenalty = opts.wallPenalty ?? 50000;
  const holdMode = opts.holdMode ?? "plan"; // "plan" holds firstInp for planInterval

  function scoreRollout(startE, firstAct, env, laps, raceTime0) {
    const sim = cloneEntrant(startE);
    let wallHits = 0;
    let crashes = 0;
    let padHits = 0;
    let miniKicks = 0;
    let respawns = 0;
    let t = raceTime0;
    const firstInp = tupleToInput(firstAct);
    const holdTicks = holdMode === "plan" ? planInterval : Math.max(1, Math.min(planInterval, 4));

    for (let k = 0; k < horizon; k++) {
      t += FIXED_DT;
      const inp = k < holdTicks ? firstInp : tupleToInput(basePolicy(sim));
      stepEntrant(sim, inp, FIXED_DT, track, env, t, laps);
      if (sim.impact > 0) wallHits++;
      if (sim.impact > 4) crashes++;
      if (sim.kicked === "pad") padHits++;
      if (sim.kicked === "mini") miniKicks++;
      if (sim.respawned) respawns++;
      if (sim.finished) {
        if (wallHits > 0 || crashes > 0 || respawns > 0) {
          return -wallHits * wallPenalty - crashes * 200000 - respawns * 500000;
        }
        return 1000000 - k * 10;
      }
      // Early bailout if we already hit a wall and are doing strict zero-wall search
      if (wallHits > 0 && k > holdTicks + 6) {
        return -wallHits * wallPenalty - crashes * 200000 - respawns * 500000;
      }
    }

    const dProg = sim.progress - startE.progress;
    const room = limit - Math.abs(sim.near.lateral);
    return (
      dProg * progWeight +
      sim.car.forwardSpeed * speedWeight +
      padHits * padWeight +
      miniKicks * miniWeight +
      sim.car.nitro * nitroWeight -
      wallHits * wallPenalty -
      crashes * 200000 -
      respawns * 500000 +
      (room < roomThresh ? -8 * (roomThresh - room) : 0)
    );
  }

  let cached = [0, 1, 0, 0];
  return (e, tick, env, laps, raceTime0) => {
    if (tick % planInterval !== 0) return cached;
    const defAct = basePolicy(e);
    const car = e.car;
    const s0 = defAct[0];
    const n0 = defAct[3];
    const rem = totalLen - e.progress;
    const canNitro = car.boosting ? car.nitro > 0 : car.nitro >= 0.15;
    const forceEndNitro = canNitro && rem < 140;

    const cands = [defAct];
    const steerOffsets = richSteer
      ? [-0.14, 0.14, -0.32, 0.32, -0.58, 0.58, -0.9, 0.9]
      : [-0.25, 0.25, -0.55, 0.55];

    for (const d of steerOffsets) {
      cands.push(quantizeInput({ steer: clamp(s0 + d, -1, 1), throttle: 1, brake: 0, nitro: n0 === 1 || forceEndNitro }));
    }
    // Extreme steering to cut apex or initiate/hold drift
    cands.push(quantizeInput({ steer: -1, throttle: 1, brake: 0, nitro: n0 === 1 }));
    cands.push(quantizeInput({ steer: 1, throttle: 1, brake: 0, nitro: n0 === 1 }));
    // Nitro on/off toggle
    cands.push(quantizeInput({ steer: s0, throttle: 1, brake: 0, nitro: false }));
    if (canNitro && n0 === 0) {
      cands.push(quantizeInput({ steer: s0, throttle: 1, brake: 0, nitro: true }));
      cands.push(quantizeInput({ steer: clamp(s0 - 0.25, -1, 1), throttle: 1, brake: 0, nitro: true }));
      cands.push(quantizeInput({ steer: clamp(s0 + 0.25, -1, 1), throttle: 1, brake: 0, nitro: true }));
    }
    // Braking & coasting options
    cands.push(quantizeInput({ steer: s0, throttle: 0, brake: 0, nitro: false }));
    cands.push(quantizeInput({ steer: s0, throttle: 0, brake: 0.35, nitro: false }));
    cands.push(quantizeInput({ steer: s0, throttle: 0, brake: 0.75, nitro: false }));
    if (Math.abs(s0) > 0.25) {
      cands.push(quantizeInput({ steer: clamp(s0 * 1.3, -1, 1), throttle: 0, brake: 0.4, nitro: false }));
    }
    // Mini-kick snap candidate (straighten out when drift charged)
    if (car.drifting && car.driftTime >= 0.56 && s0 !== 0) {
      cands.push([0, 1, 0, n0]);
      if (canNitro) cands.push([0, 1, 0, 1]);
    }
    // Pure straight line
    if (Math.abs(s0) < 0.45 && s0 !== 0) {
      cands.push([0, 1, 0, n0]);
    }

    const seen = new Set();
    let bestScore = -Infinity;
    let bestAct = defAct;
    for (const c of cands) {
      const key = c.join(",");
      if (seen.has(key)) continue;
      seen.add(key);
      const sc = scoreRollout(e, c, env, laps, raceTime0);
      if (sc > bestScore) {
        bestScore = sc;
        bestAct = c;
      }
    }
    cached = bestAct;
    return cached;
  };
}

function runRaceFast(game, trackDef, track, opts, policyFn) {
  const { carById, createCar, createEntrant, gridPosition, stepEntrant } = game;
  const env = { gripMul: trackDef.gripMul ?? 1, assist: false };
  const laps = trackDef.laps;
  const { playerSlot } = gridSlotsForSeed(opts.seed);
  const pPos = gridPosition(track, playerSlot);
  const player = createEntrant(createCar(carById(opts.playerCar), pPos.x, pPos.z, pPos.heading), track, { name: "TAS", isBot: false });
  let wallHits = 0;
  let crashes = 0;
  let respawns = 0;
  let padsHit = 0;
  let miniKicks = 0;
  let tick = 0;

  while (tick < MAX_TICKS) {
    tick++;
    const raceTime = tick * FIXED_DT;
    const act = policyFn(player, tick - 1, env, laps, raceTime - FIXED_DT);
    stepEntrant(player, tupleToInput(act), FIXED_DT, track, env, raceTime, laps);
    if (player.impact > 0) wallHits++;
    if (player.impact > 4) crashes++;
    if (player.respawned) respawns++;
    if (player.kicked === "pad") padsHit++;
    if (player.kicked === "mini") miniKicks++;
    if (player.finished) break;
  }

  return {
    finishTicks: player.finished ? Math.round(player.finishTime * TICK_RATE_HZ) : MAX_TICKS,
    finished: player.finished,
    crashes,
    wallHits,
    respawns,
    padsHit,
    miniKicks,
    driftScore: player.drift.total,
  };
}

function runRaceFull(game, trackDef, track, opts, policyFn = null, replayActions = null) {
  const { carById, createCar, createEntrant, gridPosition, stepEntrant, botInput, SKILLS } = game;
  const env = { gripMul: trackDef.gripMul ?? 1, assist: false };
  const laps = trackDef.laps;
  const { playerSlot, rivalSlot } = gridSlotsForSeed(opts.seed);

  const pPos = gridPosition(track, playerSlot);
  const rPos = gridPosition(track, rivalSlot);
  const player = createEntrant(createCar(carById(opts.playerCar), pPos.x, pPos.z, pPos.heading), track, { name: "TAS", isBot: false });
  const rival = createEntrant(createCar(carById(opts.rivalCar), rPos.x, rPos.z, rPos.heading), track, { name: "Rival Hard", isBot: true });

  const actions = [];
  const hasher = crypto.createHash("sha256");
  let wallHits = 0;
  let crashes = 0;
  let respawns = 0;
  let padsHit = 0;
  let miniKicks = 0;
  let maxImpact = 0;
  let raceTime = 0;
  let tick = 0;

  while (tick < MAX_TICKS) {
    tick++;
    raceTime = tick * FIXED_DT;

    let act;
    if (replayActions) {
      act = replayActions[tick - 1] ?? [0, 0, 0, 0];
    } else {
      act = policyFn(player, tick - 1, env, laps, raceTime - FIXED_DT);
      actions.push(act);
    }
    const pInp = tupleToInput(act);
    const rInp = botInput(rival, track, SKILLS.hard);

    stepEntrant(player, pInp, FIXED_DT, track, env, raceTime, laps);
    stepEntrant(rival, rInp, FIXED_DT, track, env, raceTime, laps);

    if (player.impact > 0) wallHits++;
    if (player.impact > maxImpact) maxImpact = player.impact;
    if (player.impact > 4) crashes++;
    if (player.respawned) respawns++;
    if (player.kicked === "pad") padsHit++;
    if (player.kicked === "mini") miniKicks++;

    hasher.update(
      `${tick}|${player.car.x.toFixed(6)},${player.car.z.toFixed(6)},${player.car.heading.toFixed(6)},${player.car.speed.toFixed(6)},${player.progress.toFixed(6)},${player.lapsDone},${player.drift.total},${player.car.nitro.toFixed(6)}|${rival.progress.toFixed(6)},${rival.lapsDone}\n`
    );

    if (player.finished && rival.finished) break;
    if (player.finished && tick > MAX_TICKS - 10) break;
  }

  const playerFinishTicks = player.finished ? Math.round(player.finishTime * TICK_RATE_HZ) : tick;
  const rivalFinishTicks = rival.finished ? Math.round(rival.finishTime * TICK_RATE_HZ) : tick;
  const win = player.finished && (!rival.finished || player.finishTime < rival.finishTime);

  const usedActions = replayActions ?? actions;
  const actionsSha = sha256Hex(JSON.stringify(usedActions));
  hasher.update(`FINAL|${playerFinishTicks}|${rivalFinishTicks}|${win}|${player.drift.total}|${crashes}|${wallHits}|${respawns}|${padsHit}|${miniKicks}|${actionsSha}`);
  const detHash = "sha256:" + hasher.digest("hex");

  return {
    trackId: trackDef.id,
    trackName: trackDef.name,
    difficulty: trackDef.difficulty,
    seed: opts.seed,
    playerSlot,
    rivalSlot,
    laps,
    finishTicks: playerFinishTicks,
    finishTimeS: r3(playerFinishTicks / TICK_RATE_HZ),
    rivalFinishTicks,
    rivalFinishTimeS: r3(rivalFinishTicks / TICK_RATE_HZ),
    marginTicks: rivalFinishTicks - playerFinishTicks,
    marginS: r3((rivalFinishTicks - playerFinishTicks) / TICK_RATE_HZ),
    win,
    lapTimesS: player.lapTimes.map((t) => r3(t)),
    rivalLapTimesS: rival.lapTimes.map((t) => r3(t)),
    driftScore: player.drift.total,
    bestDriftChain: player.drift.best,
    crashes,
    wallHits,
    maxImpact: r3(maxImpact),
    respawns,
    padsHit,
    miniKicks,
    totalSimTicks: tick,
    determinismHash: detHash,
    actionsSha256: actionsSha,
    actions: usedActions,
  };
}

function buildReplayJson(res, opts, agentId, verifiedDoubleRun, notes, extra = {}) {
  return {
    schema_version: "1.0",
    game_id: "ext_js_drift_duel",
    commit_sha: COMMIT_SHA,
    level_id: `drift_duel_${res.trackId}_seed${res.seed}`,
    rng_seed: res.seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: res.actions.slice(0, res.finishTicks),
    final_score: res.finishTicks,
    frames_or_moves: res.finishTicks,
    metric_label: "finish_ticks (120Hz, lower is better)",
    higher_is_better: false,
    determinism_hash: res.determinismHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: verifiedDoubleRun,
    notes,
    extra: {
      track_id: res.trackId,
      track_name: res.trackName,
      difficulty: res.difficulty,
      laps: res.laps,
      player_car: opts.playerCar,
      rival_car: opts.rivalCar,
      player_slot: res.playerSlot,
      rival_slot: res.rivalSlot,
      rival_skill: "hard",
      assist: false,
      win: res.win,
      finish_ticks: res.finishTicks,
      finish_time_s: res.finishTimeS,
      rival_finish_ticks: res.rivalFinishTicks,
      rival_finish_time_s: res.rivalFinishTimeS,
      margin_ticks: res.marginTicks,
      margin_s: res.marginS,
      lap_times_s: res.lapTimesS,
      rival_lap_times_s: res.rivalLapTimesS,
      drift_score: res.driftScore,
      best_drift_chain: res.bestDriftChain,
      crashes: res.crashes,
      wall_hits: res.wallHits,
      max_impact: res.maxImpact,
      respawns: res.respawns,
      pads_hit: res.padsHit,
      mini_kicks: res.miniKicks,
      total_sim_ticks: res.totalSimTicks,
      actions_sha256: res.actionsSha256,
      ...extra,
    },
  };
}

function doubleVerify(game, trackDef, track, opts, res) {
  const parsedActions = JSON.parse(JSON.stringify(res.actions));
  const check = runRaceFull(game, trackDef, track, opts, null, parsedActions);
  const ok =
    check.determinismHash === res.determinismHash &&
    check.actionsSha256 === res.actionsSha256 &&
    check.finishTicks === res.finishTicks &&
    check.win === res.win &&
    check.crashes === res.crashes &&
    check.wallHits === res.wallHits &&
    check.driftScore === res.driftScore;
  if (!ok) {
    throw new Error(
      `DOUBLE-RUN MISMATCH on ${trackDef.id}_seed${opts.seed}: ` +
      `hash ${res.determinismHash} vs ${check.determinismHash}, ` +
      `ticks ${res.finishTicks} vs ${check.finishTicks}`
    );
  }
  return true;
}

function isBetterClean(r, bestR) {
  if (!r.finished) return false;
  if (!bestR || !bestR.finished) return true;
  const rClean = r.crashes === 0 && r.wallHits === 0 && r.respawns === 0;
  const bClean = bestR.crashes === 0 && bestR.wallHits === 0 && bestR.respawns === 0;
  if (rClean !== bClean) return rClean;
  if (!rClean) {
    if (r.wallHits !== bestR.wallHits) return r.wallHits < bestR.wallHits;
  }
  return r.finishTicks < bestR.finishTicks;
}

function generateInitialCandidates(trackId, seed, randomSamples) {
  const base = V1_SEED_PARAMS[trackId] ?? V1_SEED_PARAMS.harbor;
  const list = [{ ...base }, { ...base, miniSnap: true }, { ...base, miniSnap: false }];

  // Focused grid around high-speed apex-cutting regimes
  for (const lineGain of [480, 680, 920, 1200]) {
    for (const cornerAcc of [44, 60, 82, 115, 160]) {
      for (const margin of [0.25, 0.7, 1.3]) {
        list.push({
          ...base,
          lineGain,
          cornerAcc,
          margin,
          steerGain: 5.5,
          slipDamp: 0.48,
          lookBase: 9.5,
          lookSpeed: 0.42,
          nitroHyst: true,
          miniSnap: true,
        });
      }
    }
  }

  // Deterministic random exploration
  const rng = mulberry32((seed * 10007) ^ (trackId.charCodeAt(0) * 97));
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const rand = (lo, hi) => r3(lo + rng() * (hi - lo));

  for (let i = 0; i < randomSamples; i++) {
    list.push({
      lineGain: pick([300, 420, 560, 720, 900, 1150, 1400]),
      lineLead: pick([-1, 0, 1, 2, 3, 5, 7, 9]),
      outerBias: pick([0, 0.1, 0.2, 0.35, 0.5, 0.65]),
      margin: rand(0.05, 2.0),
      lineSmooth: pick([2, 3, 4, 5, 6, 8]),
      padLead: pick([24, 36, 50, 68, 86]),
      padClear: pick([8, 12, 16, 22]),
      lookBase: rand(4.0, 16.0),
      lookSpeed: rand(0.22, 0.62),
      steerGain: rand(2.5, 8.5),
      slipDamp: rand(0.15, 0.8),
      steerCurve: pick([0.8, 0.9, 1.0, 1.15]),
      brakeBase: pick([4, 7, 10, 14, 18, 22]),
      brakeSpeed: rand(0.45, 1.35),
      cornerAcc: rand(34, 200),
      coastSlack: pick([0, 0.25, 0.5, 1.0, 2.0, 3.5]),
      brakeThreshold: pick([1.5, 3.0, 4.5, 6.5, 9.0, 14.0]),
      brakeDiv: pick([6, 10, 16]),
      nitroMin: 0.15,
      nitroZone: pick([10, 16, 22, 30, 40]),
      nitroKMax: pick([0.012, 0.018, 0.026, 0.038, 0.06, 0.12, 0.25]),
      miniSnap: pick([true, false]),
      miniBias: pick([0.06, 0.1, 0.15, 0.22]),
      nitroHyst: true,
    });
  }
  return list;
}

function coordinateRefine(game, trackDef, track, opts, startParams, rounds = 3) {
  let bestP = { ...startParams };
  let bestR = runRaceFast(game, trackDef, track, opts, makeParamPolicy(track, bestP));

  const tweaks = [
    ["lineGain", [360, 480, 560, 680, 820, 980, 1180, 1400]],
    ["cornerAcc", [36, 44, 52, 62, 72, 84, 100, 125, 160, 220]],
    ["margin", [0.05, 0.15, 0.3, 0.5, 0.7, 0.95, 1.25, 1.6, 2.0]],
    ["outerBias", [0, 0.08, 0.18, 0.3, 0.45, 0.6]],
    ["lineLead", [-1, 0, 1, 2, 3, 5, 7, 9]],
    ["lineSmooth", [2, 3, 4, 5, 6, 8]],
    ["lookBase", [4.5, 6, 7.5, 9.5, 11.5, 13.5, 16]],
    ["lookSpeed", [0.24, 0.32, 0.38, 0.44, 0.52, 0.6]],
    ["steerGain", [3.0, 4.0, 5.0, 6.2, 7.5, 9.0]],
    ["slipDamp", [0.18, 0.28, 0.36, 0.44, 0.54, 0.66, 0.8]],
    ["steerCurve", [0.8, 0.9, 1.0, 1.1, 1.25]],
    ["brakeBase", [4, 7, 10, 14, 18]],
    ["brakeSpeed", [0.5, 0.7, 0.95, 1.15, 1.35]],
    ["coastSlack", [0, 0.5, 1.0, 2.0, 4.0]],
    ["brakeThreshold", [2.0, 3.5, 4.5, 6.5, 10.0, 20.0]],
    ["nitroZone", [10, 16, 22, 30, 42]],
    ["nitroKMax", [0.012, 0.018, 0.025, 0.036, 0.055, 0.09, 0.2, 1.0]],
    ["padLead", [24, 36, 50, 68, 86]],
    ["padClear", [8, 12, 16, 22]],
    ["miniSnap", [true, false]],
    ["miniBias", [0.06, 0.1, 0.16, 0.24]],
  ];

  for (let round = 0; round < rounds; round++) {
    let improved = false;
    for (const [key, vals] of tweaks) {
      for (const v of vals) {
        if (bestP[key] === v) continue;
        const cand = { ...bestP, [key]: v };
        const r = runRaceFast(game, trackDef, track, opts, makeParamPolicy(track, cand));
        if (isBetterClean(r, bestR)) {
          bestP = cand;
          bestR = r;
          improved = true;
        }
      }
    }
    if (!improved) break;
  }
  return { bestP, bestR };
}

function defaultMpcConfigs(quick) {
  if (quick) {
    return [
      { horizon: 144, planInterval: 6, richSteer: true, nitroWeight: 22, miniWeight: 28, speedWeight: 0.42, progWeight: 2.8, holdMode: "plan" },
    ];
  }
  return [
    { horizon: 108, planInterval: 6, richSteer: true, nitroWeight: 18, miniWeight: 24, speedWeight: 0.40, progWeight: 2.6, holdMode: "plan" },
    { horizon: 144, planInterval: 6, richSteer: true, nitroWeight: 22, miniWeight: 30, speedWeight: 0.42, progWeight: 2.8, holdMode: "plan" },
    { horizon: 168, planInterval: 6, richSteer: true, nitroWeight: 24, miniWeight: 32, speedWeight: 0.44, progWeight: 3.0, holdMode: "plan" },
    { horizon: 192, planInterval: 6, richSteer: true, nitroWeight: 26, miniWeight: 34, speedWeight: 0.45, progWeight: 3.0, holdMode: "plan" },
    { horizon: 144, planInterval: 4, richSteer: true, nitroWeight: 22, miniWeight: 30, speedWeight: 0.42, progWeight: 2.8, holdMode: "plan" },
    { horizon: 180, planInterval: 4, richSteer: true, nitroWeight: 28, miniWeight: 36, speedWeight: 0.45, progWeight: 3.0, holdMode: "plan" },
    { horizon: 120, planInterval: 3, richSteer: true, nitroWeight: 20, miniWeight: 28, speedWeight: 0.42, progWeight: 2.8, holdMode: "plan" },
    { horizon: 240, planInterval: 8, richSteer: true, nitroWeight: 30, miniWeight: 40, speedWeight: 0.46, progWeight: 3.0, holdMode: "plan" },
  ];
}

async function main() {
  const args = parseArgs(process.argv);
  const gUrl = (p) => pathToFileURL(path.join(args.gameDir, "src/game", p)).href;
  const [{ buildTrack }, { TRACKS }, { carById }, { createCar }, raceMod, { botInput, SKILLS }] = await Promise.all([
    import(gUrl("track.js")),
    import(gUrl("tracks.js")),
    import(gUrl("cars.js")),
    import(gUrl("physics.js")),
    import(gUrl("race.js")),
    import(gUrl("ai.js")),
  ]);
  const game = { buildTrack, carById, createCar, ...raceMod, botInput, SKILLS };

  fs.mkdirSync(args.outDir, { recursive: true });
  const mpcConfigs = args.configs ?? defaultMpcConfigs(args.quick);

  for (const tid of args.tracks) {
    const trackDef = TRACKS.find((t) => t.id === tid);
    if (!trackDef) throw new Error(`Unknown track: ${tid}`);
    const track = buildTrack(trackDef);

    for (const seed of args.seeds) {
      const opts = { ...args, seed };
      const tStart = Date.now();
      console.log(`\n=== [${tid}/seed${seed}] Starting solver_v2 (laps=${trackDef.laps}, gripMul=${trackDef.gripMul}, randomSamples=${args.randomSamples}) ===`);

      // Stage 1: Global search + multi-start coordinate descent
      const cands = generateInitialCandidates(tid, seed, args.randomSamples);
      const scored = [];
      for (const p of cands) {
        const r = runRaceFast(game, trackDef, track, opts, makeParamPolicy(track, p));
        if (r.finished) scored.push({ p, r });
      }
      scored.sort((a, b) => {
        const ac = a.r.crashes === 0 && a.r.wallHits === 0 && a.r.respawns === 0;
        const bc = b.r.crashes === 0 && b.r.wallHits === 0 && b.r.respawns === 0;
        if (ac !== bc) return ac ? -1 : 1;
        if (!ac && a.r.wallHits !== b.r.wallHits) return a.r.wallHits - b.r.wallHits;
        return a.r.finishTicks - b.r.finishTicks;
      });

      const topStarts = scored.slice(0, 4).map((x) => x.p);
      // Always include v1 seed explicitly
      topStarts.push({ ...V1_SEED_PARAMS[tid], nitroHyst: true });

      const refinedList = [];
      for (let idx = 0; idx < topStarts.length; idx++) {
        const ref = coordinateRefine(game, trackDef, track, opts, topStarts[idx], 3);
        const fullR = runRaceFull(game, trackDef, track, opts, makeParamPolicy(track, ref.bestP));
        console.log(`  [S1-start${idx}] ticks=${fullR.finishTicks} (${fullR.finishTimeS}s) win=${fullR.win} crashes=${fullR.crashes} wall=${fullR.wallHits} pads=${fullR.padsHit} mini=${fullR.miniKicks} drift=${fullR.driftScore}`);
        refinedList.push({ p: ref.bestP, res: fullR, agent: "tas_v2_racing_line_cd", notes: "Expanded Stage-1 apex-cutting racing-line + nitro hysteresis + multi-start coordinate-descent TAS (exact physics, assist=false)." });
      }

      refinedList.sort((a, b) => {
        const ac = a.res.win && a.res.crashes === 0 && a.res.wallHits === 0 && a.res.respawns === 0;
        const bc = b.res.win && b.res.crashes === 0 && b.res.wallHits === 0 && b.res.respawns === 0;
        if (ac !== bc) return ac ? -1 : 1;
        return a.res.finishTicks - b.res.finishTicks;
      });

      let best = refinedList[0];
      console.log(`  [S1-BEST] ${tid}/seed${seed}: ticks=${best.res.finishTicks} (${best.res.finishTimeS}s) win=${best.res.win} wall=${best.res.wallHits} crashes=${best.res.crashes} mini=${best.res.miniKicks} drift=${best.res.driftScore} (${Date.now() - tStart}ms)`);

      // Stage 2: Deeper receding-horizon exact-physics lookahead across top-2 distinct Stage-1 seeds × MPC configs
      if (!args.stage1Only) {
        const seedPolicies = [];
        const seenKeys = new Set();
        for (const item of refinedList) {
          const key = `${item.res.finishTicks}|${item.p.cornerAcc}|${item.p.margin}|${item.p.lineGain}`;
          if (seenKeys.has(key)) continue;
          seenKeys.add(key);
          seedPolicies.push(item);
          if (seedPolicies.length >= 2) break;
        }

        for (let sIdx = 0; sIdx < seedPolicies.length; sIdx++) {
          const sp = seedPolicies[sIdx];
          const s1Policy = makeParamPolicy(track, sp.p);
          for (const cfg of mpcConfigs) {
            const t1 = Date.now();
            const rhPolicy = makeLookaheadPolicy(track, s1Policy, cfg.horizon, cfg.planInterval, game, {
              ...cfg,
              laps: trackDef.laps,
            });
            const r = runRaceFull(game, trackDef, track, opts, rhPolicy);
            const clean = r.win && r.crashes === 0 && r.wallHits === 0 && r.respawns === 0;
            const mark = clean && r.finishTicks < best.res.finishTicks ? " ***NEW BEST***" : "";
            console.log(`  [S2 s${sIdx} H=${cfg.horizon} P=${cfg.planInterval} nw=${cfg.nitroWeight} mw=${cfg.miniWeight}] ticks=${r.finishTicks} (${r.finishTimeS}s) win=${r.win} crashes=${r.crashes} wall=${r.wallHits} pads=${r.padsHit} mini=${r.miniKicks} drift=${r.driftScore} (${Date.now() - t1}ms)${mark}`);
            if (clean && (!best.res.win || best.res.crashes > 0 || best.res.wallHits > 0 || r.finishTicks < best.res.finishTicks)) {
              best = {
                p: sp.p,
                res: r,
                agent: `tas_v2_rh_h${cfg.horizon}_p${cfg.planInterval}_s${sIdx}`,
                notes: `v2 multi-start racing-line + nitro hysteresis + deeper receding-horizon exact-physics lookahead (H=${cfg.horizon}, P=${cfg.planInterval}, nw=${cfg.nitroWeight}, mw=${cfg.miniWeight}, assist=false).`,
                mpcConfig: cfg,
              };
            }
          }
        }
      }

      // Verify clean double-run
      doubleVerify(game, trackDef, track, opts, best.res);
      const outFile = `ext_js_drift_duel_tas_v2_${tid}_seed${seed}.json`;
      const outPath = path.join(args.outDir, outFile);
      fs.writeFileSync(
        outPath,
        JSON.stringify(
          buildReplayJson(best.res, opts, best.agent, true, best.notes, {
            solver_params: best.p,
            mpc_config: best.mpcConfig ?? null,
          }),
          null,
          2
        )
      );

      console.log(`[FINAL] ${tid}/seed${seed}: file=${outFile} ticks=${best.res.finishTicks} (${best.res.finishTimeS}s) rival=${best.res.rivalFinishTicks} win=${best.res.win} margin=${best.res.marginTicks}t (${best.res.marginS}s) crashes=${best.res.crashes} wall=${best.res.wallHits} respawns=${best.res.respawns} pads=${best.res.padsHit} mini=${best.res.miniKicks} drift=${best.res.driftScore} hash=${best.res.determinismHash} actionsSha=${best.res.actionsSha256} elapsed=${((Date.now() - tStart) / 1000).toFixed(1)}s`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
