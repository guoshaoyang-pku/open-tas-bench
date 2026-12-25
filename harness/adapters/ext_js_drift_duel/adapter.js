#!/usr/bin/env node
// Deterministic headless Node CLI adapter & TRUE-TAS optimizer for jeiel85/drift-duel
// Imports upstream src/game/ modules verbatim with ZERO physics modifications.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_GAME_DIR = "/tmp/open-tas-ext-batch32/jeiel85_drift-duel";
const COMMIT_SHA = "d2e3fc1e606d55b5f55d0ab87644e0983345d2a6";
const FIXED_DT = 1 / 120;
const TICK_RATE_HZ = 120;
const MAX_TICKS = 120 * 120; // 120s hard cap

function parseArgs(argv) {
  const args = {
    gameDir: DEFAULT_GAME_DIR,
    outDir: "/tmp/open-tas-ext-batch32/tas_work/out",
    tracks: ["harbor", "canyon", "neon"],
    seeds: [42],
    mode: "all",
    playerCar: "vela",
    rivalCar: "bruiser",
    lookahead: true,
    horizon: 108,
    planInterval: 6,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--game-dir") args.gameDir = argv[++i];
    else if (a === "--out-dir") args.outDir = argv[++i];
    else if (a === "--track") args.tracks = [argv[++i]];
    else if (a === "--tracks") args.tracks = argv[++i].split(",");
    else if (a === "--seed") args.seeds = [Number(argv[++i])];
    else if (a === "--seeds") args.seeds = argv[++i].split(",").map(Number);
    else if (a === "--mode") args.mode = argv[++i];
    else if (a === "--player-car") args.playerCar = argv[++i];
    else if (a === "--rival-car") args.rivalCar = argv[++i];
    else if (a === "--no-lookahead") args.lookahead = false;
    else if (a === "--horizon") args.horizon = Number(argv[++i]);
    else if (a === "--plan-interval") args.planInterval = Number(argv[++i]);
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
  // Deterministic dual-seed grid swap: seed 42 -> player left slot 0; seed 99 -> player right slot 1.
  return seed === 99 ? { playerSlot: 1, rivalSlot: 0 } : { playerSlot: 0, rivalSlot: 1 };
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

function buildRacingLine(track, opts = {}) {
  const count = track.count;
  const maxOff = track.halfWidth - 1.0 - (opts.margin ?? 1.0);
  const gain = opts.lineGain ?? 260;
  const lead = opts.lineLead ?? 4;
  const outBias = opts.outerBias ?? 0;
  const raw = new Float64Array(count);

  // Positive curvature bends right -> inside apex is positive lateral offset.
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

    // Optional slight outer entry widening before sharp bends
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

  // Smooth the offset profile
  const smooth = new Float64Array(count);
  const W = opts.lineSmooth ?? 5;
  for (let i = 0; i < count; i++) {
    let s = 0;
    for (let d = -W; d <= W; d++) s += raw[(i + d + count) % count];
    smooth[i] = s / (W * 2 + 1);
  }

  // Pull smoothly onto centerline for every dash pad so crossedPad always fires
  const L = track.length;
  const padLead = opts.padLead ?? 60;
  for (const p of track.pads) {
    for (let i = 0; i < count; i++) {
      const s = i * track.step;
      const dist = ((s - p + L * 1.5) % L) - L / 2;
      if (dist >= -padLead && dist <= 10) {
        const blend = dist < -16 ? (-dist - 16) / Math.max(1, padLead - 16) : 0;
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
    let steer = clamp(diff * p.steerGain, -1, 1);

    // Optional snap-straight to trigger driftExit mini_kick once a drift is charged and road is straight
    if (p.miniSnap && car.drifting && car.driftTime >= 0.6 && Math.abs(diff) < 0.08 && track.maxCurvature(s, s + 22 + speed) < 1 / 60) {
      steer = 0;
    }

    const brakeZone = p.brakeBase + speed * p.brakeSpeed;
    const k = track.maxCurvature(s, s + brakeZone);
    const targetSpeed = Math.min(capBase, Math.sqrt(p.cornerAcc / Math.max(k, 1e-4)));

    const over = speed - targetSpeed;
    const throttle = over > p.coastSlack ? 0 : 1;
    const brake = over > p.brakeThreshold ? clamp((over - p.brakeThreshold) / p.brakeDiv, 0.15, 1) : 0;

    const kNitro = track.maxCurvature(s, s + p.nitroZone + speed * 0.35);
    const nitro = car.nitro >= p.nitroMin && kNitro < p.nitroKMax && brake === 0;
    return quantizeInput({ steer, throttle, brake, nitro });
  };
}

function makeLookaheadPolicy(track, baseParams, basePolicy, horizon, planInterval, game) {
  const { stepEntrant } = game;
  const limit = track.halfWidth - 1.0;

  function scoreRollout(startE, firstAct, env, laps, raceTime0) {
    const sim = cloneEntrant(startE);
    let wallHits = 0;
    let crashes = 0;
    let padHits = 0;
    let miniKicks = 0;
    let respawns = 0;
    let t = raceTime0;
    const firstInp = tupleToInput(firstAct);

    for (let k = 0; k < horizon; k++) {
      t += FIXED_DT;
      const inp = k < planInterval ? firstInp : tupleToInput(basePolicy(sim));
      stepEntrant(sim, inp, FIXED_DT, track, env, t, laps);
      if (sim.impact > 0) wallHits++;
      if (sim.impact > 4) crashes++;
      if (sim.kicked === "pad") padHits++;
      if (sim.kicked === "mini") miniKicks++;
      if (sim.respawned) respawns++;
      if (sim.finished) {
        return 100000 - k * 10;
      }
    }

    const dProg = sim.progress - startE.progress;
    const room = limit - Math.abs(sim.near.lateral);
    return (
      dProg * 2.5 +
      sim.car.forwardSpeed * 0.35 +
      padHits * 50 +
      miniKicks * 16 +
      sim.car.nitro * 10 -
      wallHits * 25 -
      crashes * 220 -
      respawns * 600 +
      (room < 0.8 ? -10 : 0)
    );
  }

  let cached = [0, 1, 0, 0];
  return (e, tick, env, laps, raceTime0) => {
    if (tick % planInterval !== 0) return cached;
    const defAct = basePolicy(e);
    const car = e.car;
    const s0 = defAct[0];
    const t0 = defAct[1];
    const b0 = defAct[2];
    const n0 = defAct[3];

    const cands = [
      defAct,
      quantizeInput({ steer: clamp(s0 - 0.25, -1, 1), throttle: 1, brake: 0, nitro: n0 === 1 }),
      quantizeInput({ steer: clamp(s0 + 0.25, -1, 1), throttle: 1, brake: 0, nitro: n0 === 1 }),
      quantizeInput({ steer: clamp(s0 - 0.55, -1, 1), throttle: 1, brake: 0, nitro: n0 === 1 }),
      quantizeInput({ steer: clamp(s0 + 0.55, -1, 1), throttle: 1, brake: 0, nitro: n0 === 1 }),
      quantizeInput({ steer: s0, throttle: 1, brake: 0, nitro: false }),
      quantizeInput({ steer: s0, throttle: 0, brake: 0.4, nitro: false }),
    ];
    if (car.nitro >= 0.15 && n0 === 0) {
      cands.push(quantizeInput({ steer: s0, throttle: 1, brake: 0, nitro: true }));
    }
    if (car.drifting && car.driftTime >= 0.6 && s0 !== 0) {
      cands.push([0, 1, 0, n0]);
    }

    // Deduplicate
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
  const { carById, createCar, createEntrant, gridPosition, stepEntrant, botInput, SKILLS } = game;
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

function generateGridParams() {
  const list = [];
  for (const lineGain of [200, 320, 440, 560]) {
    for (const cornerAcc of [36, 44, 54, 68]) {
      for (const steerGain of [2.6, 3.2]) {
        for (const slipDamp of [0.22, 0.34]) {
          list.push({
            lineGain,
            lineLead: 4,
            outerBias: 0.2,
            margin: 1.0,
            lineSmooth: 4,
            padLead: 62,
            lookBase: 6.5,
            lookSpeed: 0.38,
            steerGain,
            slipDamp,
            brakeBase: 10,
            brakeSpeed: 0.95,
            cornerAcc,
            coastSlack: 0.5,
            brakeThreshold: 4.5,
            brakeDiv: 10,
            nitroMin: 0.15,
            nitroZone: 22,
            nitroKMax: 0.022,
            miniSnap: true,
          });
        }
      }
    }
  }
  return list;
}

function coordinateRefine(game, trackDef, track, opts, startParams) {
  let bestP = { ...startParams };
  let bestR = runRaceFast(game, trackDef, track, opts, makeParamPolicy(track, bestP));

  const tweaks = [
    ["lineGain", [160, 260, 360, 480, 620, 760, 900]],
    ["cornerAcc", [30, 38, 46, 54, 64, 78, 95, 120]],
    ["margin", [0.4, 0.7, 1.0, 1.4, 1.9]],
    ["outerBias", [0.0, 0.15, 0.3, 0.45]],
    ["lineLead", [1, 3, 5, 7, 9]],
    ["lookBase", [4.5, 6, 7.5, 9.5]],
    ["lookSpeed", [0.28, 0.36, 0.44, 0.52]],
    ["steerGain", [2.2, 2.8, 3.4, 4.2, 5.0]],
    ["slipDamp", [0.12, 0.22, 0.32, 0.42]],
    ["brakeBase", [6, 10, 14, 18]],
    ["brakeSpeed", [0.65, 0.85, 1.05, 1.25]],
    ["nitroKMax", [0.014, 0.022, 0.032, 0.045, 0.08]],
    ["padLead", [36, 50, 68, 86]],
    ["miniSnap", [true, false]],
  ];

  for (let round = 0; round < 2; round++) {
    let improved = false;
    for (const [key, vals] of tweaks) {
      for (const v of vals) {
        if (bestP[key] === v) continue;
        const cand = { ...bestP, [key]: v };
        const r = runRaceFast(game, trackDef, track, opts, makeParamPolicy(track, cand));
        if (r.finished && (!bestR.finished || r.finishTicks < bestR.finishTicks)) {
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
  const summary = {
    game_id: "ext_js_drift_duel",
    upstream_repo: "jeiel85/drift-duel",
    commit_sha: COMMIT_SHA,
    license: "MIT",
    tick_rate_hz: TICK_RATE_HZ,
    player_car: args.playerCar,
    rival_car: args.rivalCar,
    rival_skill: "hard",
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    runs: [],
  };

  const grid = generateGridParams();

  for (const tid of args.tracks) {
    const trackDef = TRACKS.find((t) => t.id === tid);
    if (!trackDef) throw new Error(`Unknown track: ${tid}`);
    const track = buildTrack(trackDef);

    for (const seed of args.seeds) {
      const opts = { ...args, seed };
      const basePolicy = (e) => quantizeInput(botInput(e, track, SKILLS.hard));
      const baseRes = runRaceFull(game, trackDef, track, opts, basePolicy);
      doubleVerify(game, trackDef, track, opts, baseRes);
      const baseFile = `ext_js_drift_duel_baseline_${tid}_seed${seed}.json`;
      fs.writeFileSync(
        path.join(args.outDir, baseFile),
        JSON.stringify(
          buildReplayJson(baseRes, opts, "bot_hard_centerline", true, "Upstream SKILLS.hard centerline bot baseline (assist=false)."),
          null,
          2
        )
      );
      console.log(`[BASE] ${tid}/seed${seed} (slot${baseRes.playerSlot}): ticks=${baseRes.finishTicks} (${baseRes.finishTimeS}s) rival=${baseRes.rivalFinishTicks} win=${baseRes.win} crashes=${baseRes.crashes} drift=${baseRes.driftScore} pads=${baseRes.padsHit}`);

      if (args.mode === "baseline") continue;

      // Stage 1: Global parameter grid + coordinate refinement
      const t0 = Date.now();
      let topP = grid[0];
      let topR = { finishTicks: Infinity, finished: false };
      for (const p of grid) {
        const r = runRaceFast(game, trackDef, track, opts, makeParamPolicy(track, p));
        if (r.finished && (!topR.finished || r.finishTicks < topR.finishTicks)) {
          topP = p;
          topR = r;
        }
      }
      const { bestP, bestR } = coordinateRefine(game, trackDef, track, opts, topP);
      const s1Policy = makeParamPolicy(track, bestP);
      const s1Res = runRaceFull(game, trackDef, track, opts, s1Policy);
      console.log(`  [S1] ${tid}/seed${seed}: ticks=${s1Res.finishTicks} (${s1Res.finishTimeS}s) delta=${s1Res.finishTicks - baseRes.finishTicks} crashes=${s1Res.crashes} wallHits=${s1Res.wallHits} drift=${s1Res.driftScore} pads=${s1Res.padsHit} mini=${s1Res.miniKicks} (${Date.now() - t0}ms)`);

      // Stage 2: Monotonic receding-horizon exact-physics lookahead seeded by Stage 1
      let finalRes = s1Res;
      let finalAgent = "tas_racing_line_cd";
      let finalNotes = "Global racing-line + corner-speed + nitro + pad-magnet coordinate-descent TAS (exact physics, assist=false).";
      if (args.lookahead) {
        const t1 = Date.now();
        const rhPolicy = makeLookaheadPolicy(track, bestP, s1Policy, args.horizon, args.planInterval, game);
        const s2Res = runRaceFull(game, trackDef, track, opts, rhPolicy);
        console.log(`  [S2] ${tid}/seed${seed}: ticks=${s2Res.finishTicks} (${s2Res.finishTimeS}s) delta=${s2Res.finishTicks - baseRes.finishTicks} crashes=${s2Res.crashes} wallHits=${s2Res.wallHits} drift=${s2Res.driftScore} pads=${s2Res.padsHit} mini=${s2Res.miniKicks} (${Date.now() - t1}ms)`);
        if (s2Res.win && (!s1Res.win || s2Res.finishTicks < s1Res.finishTicks)) {
          finalRes = s2Res;
          finalAgent = `tas_racing_line_rh_h${args.horizon}_p${args.planInterval}`;
          finalNotes = `Stage-1 apex-cutting racing-line + coordinate-descent policy refined by Stage-2 receding-horizon exact-physics lookahead (H=${args.horizon}, P=${args.planInterval}, assist=false).`;
        }
      }

      doubleVerify(game, trackDef, track, opts, finalRes);
      const tasFile = `ext_js_drift_duel_tas_${tid}_seed${seed}.json`;
      fs.writeFileSync(
        path.join(args.outDir, tasFile),
        JSON.stringify(
          buildReplayJson(finalRes, opts, finalAgent, true, finalNotes, { solver_params: bestP }),
          null,
          2
        )
      );

      const deltaTicks = finalRes.finishTicks - baseRes.finishTicks;
      const deltaS = r3(deltaTicks / TICK_RATE_HZ);
      console.log(`[BEST] ${tid}/seed${seed}: ticks=${finalRes.finishTicks} (${finalRes.finishTimeS}s) delta=${deltaTicks} (${deltaS}s) win=${finalRes.win} margin=${finalRes.marginS}s crashes=${finalRes.crashes} drift=${finalRes.driftScore} pads=${finalRes.padsHit} hash=${finalRes.determinismHash}`);

      summary.runs.push({
        track_id: tid,
        name: trackDef.name,
        difficulty: trackDef.difficulty,
        seed,
        player_slot: finalRes.playerSlot,
        laps: trackDef.laps,
        baseline_file: `submissions/runs/${baseFile}`,
        tas_file: `submissions/runs/${tasFile}`,
        baseline_ticks: baseRes.finishTicks,
        baseline_time_s: baseRes.finishTimeS,
        baseline_win: baseRes.win,
        baseline_margin_s: baseRes.marginS,
        baseline_crashes: baseRes.crashes,
        baseline_wall_hits: baseRes.wallHits,
        baseline_drift_score: baseRes.driftScore,
        baseline_pads_hit: baseRes.padsHit,
        baseline_hash: baseRes.determinismHash,
        baseline_actions_sha256: baseRes.actionsSha256,
        tas_ticks: finalRes.finishTicks,
        tas_time_s: finalRes.finishTimeS,
        tas_win: finalRes.win,
        tas_margin_ticks: finalRes.marginTicks,
        tas_margin_s: finalRes.marginS,
        tas_crashes: finalRes.crashes,
        tas_wall_hits: finalRes.wallHits,
        tas_respawns: finalRes.respawns,
        tas_pads_hit: finalRes.padsHit,
        tas_mini_kicks: finalRes.miniKicks,
        tas_drift_score: finalRes.driftScore,
        tas_lap_times_s: finalRes.lapTimesS,
        tas_solver: finalAgent,
        tas_hash: finalRes.determinismHash,
        tas_actions_sha256: finalRes.actionsSha256,
        delta_ticks: deltaTicks,
        delta_s: deltaS,
        verified_double_run: true,
      });
    }
  }

  fs.writeFileSync(path.join(args.outDir, "summary.json"), JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
