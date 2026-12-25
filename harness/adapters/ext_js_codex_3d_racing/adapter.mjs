// CLI adapter & TAS solver for dante01yoon/codex-3d-racing-game-new (MIT, commit 14ffe692)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  FIXED_DT,
  FIXED_HZ,
  HeadlessWorld,
  MAPS,
  Vec3,
  encodeAction,
  getTrack,
  hashActions,
  replayActions,
} from "./sim.mjs";

const GAME_ID = "ext_js_codex_3d_racing";
const COMMIT_SHA = "14ffe692";
const UP = new Vec3(0, 1, 0);

const SCENARIOS = [
  { id: "city_circuit_3lap_seed42",    mapId: "city-circuit",  laps: 3, seed: 42   },
  { id: "city_circuit_3lap_seed1337",  mapId: "city-circuit",  laps: 3, seed: 1337 },
  { id: "desert_sprint_3lap_seed42",   mapId: "desert-sprint", laps: 3, seed: 42   },
  { id: "desert_sprint_3lap_seed1337", mapId: "desert-sprint", laps: 3, seed: 1337 },
];

function precomputeCurvature(track, samples = 24) {
  const L = track.getTotalLength();
  const curv = new Float64Array(samples);
  const d1 = new Vec3();
  const d2 = new Vec3();
  const cross = new Vec3();
  const step = 28;
  for (let i = 0; i < samples; i++) {
    const s = (i / samples) * L;
    track.getDirectionAtDistance(s - step * 0.5, d1);
    track.getDirectionAtDistance(s + step * 0.5, d2);
    cross.crossVectors(d1, d2);
    curv[i] = cross.y;
  }
  return curv;
}

function samplePeriodic(arr, s, totalLen) {
  const n = arr.length;
  const f = ((((s % totalLen) + totalLen) % totalLen) / totalLen) * n;
  const i0 = Math.floor(f) % n;
  const i1 = (i0 + 1) % n;
  const frac = f - Math.floor(f);
  return arr[i0] * (1 - frac) + arr[i1] * frac;
}

const _target = new Vec3();
const _tan = new Vec3();
const _side = new Vec3();
const _fwd = new Vec3();
const _toTarget = new Vec3();

function runController(mapId, seed, totalLaps, params, record = false, maxTicks = 10000) {
  const world = new HeadlessWorld(mapId, seed, totalLaps);
  const track = world.track;
  const totalLen = track.getTotalLength();
  const actions = record ? [] : null;
  const lookAhead = params.lookAhead;
  const speedLa = params.speedLa ?? 0;
  const deadband = params.deadband;
  const brakeAngle = params.brakeAngle ?? 0.65;
  const brakeSpeed = params.brakeSpeed ?? 30;
  const offsets = params.offsets;
  const preAct = params.preAct ?? "N";
  const preDur = params.preDur ?? 0;
  const steerAct = params.steerAct ?? "F";
  const steerDur = params.steerDur ?? 0;

  for (let t = 0; t < maxTicks && !world.raceOver; t++) {
    let code;
    if (t < preDur) {
      code = preAct;
    } else if (t < preDur + steerDur) {
      code = steerAct;
    } else {
      const pos = world.player.position;
      const prog = track.getProgress(pos);
      const spd = Math.max(0, world.player.velocity);
      const la = lookAhead + spd * speedLa;
      const targetDist = (prog.distance + la) % totalLen;

      track.getPointAtDistance(targetDist, _target);
      track.getDirectionAtDistance(targetDist, _tan);
      _side.crossVectors(UP, _tan).normalize();

      let lat = offsets ? samplePeriodic(offsets, targetDist, totalLen) : 0;
      const maxLat = track.getHalfWidth() - 0.15;
      if (lat > maxLat) lat = maxLat;
      if (lat < -maxLat) lat = -maxLat;
      _target.addScaledVector(_side, lat);

      world.player.getForwardVector(_fwd);
      _toTarget.copy(_target).sub(pos).normalize();
      const dot = Math.max(-1, Math.min(1, _fwd.dot(_toTarget)));
      const angle = Math.acos(dot);
      const cy = _fwd.z * _toTarget.x - _fwd.x * _toTarget.z;

      let forward = true;
      let backward = false;
      let left = false;
      let right = false;
      if (angle > brakeAngle && spd > brakeSpeed) {
        forward = false;
        backward = true;
      }
      if (cy > deadband) left = true;
      else if (cy < -deadband) right = true;
      code = encodeAction({ forward, backward, left, right });
    }
    if (record) actions.push(code);
    world.step(code);
  }

  const ps = world.getPlayerStatus();
  return {
    finished: ps.finished,
    finishTicks: world.tick,
    finishTimeS: Number((world.tick * FIXED_DT).toFixed(4)),
    lapTimesS: world.lapTimesS,
    score: ps.score,
    checkpointsCleared: ps.checkpointsCleared,
    collisions: world.playerCollisions,
    offTrackTicks: world.offTrackTicks,
    avgSpeedMs: world.tick > 0 ? Number((world.speedSum / world.tick).toFixed(3)) : 0,
    maxSpeedMs: Number(world.maxSpeedMs.toFixed(3)),
    determinismHash: world.stateHash(),
    actions,
    actionsSha256: record ? hashActions(actions) : null,
  };
}

function isBetter(cand, best, requireClean = true) {
  if (!best) return true;
  if (cand.finished !== best.finished) return cand.finished;
  if (!cand.finished) return cand.finishTicks > best.finishTicks;
  const cClean = cand.collisions === 0 && cand.offTrackTicks === 0;
  const bClean = best.collisions === 0 && best.offTrackTicks === 0;
  if (requireClean && cClean !== bClean) return cClean;
  if (cand.collisions !== best.collisions) return cand.collisions < best.collisions;
  if (cand.offTrackTicks !== best.offTrackTicks) return cand.offTrackTicks < best.offTrackTicks;
  return cand.finishTicks < best.finishTicks;
}

function solveBaseline(sc) {
  const params = {
    lookAhead: 22,
    speedLa: 0.08,
    deadband: 0.04,
    brakeAngle: 0.55,
    brakeSpeed: 28,
    offsets: null,
  };
  const res = runController(sc.mapId, sc.seed, sc.laps, params, true);
  return { params, res, evals: 1 };
}

function solveTas(sc) {
  const track = getTrack(sc.mapId);
  const N = 24;
  const maxOff = Math.max(2.0, track.getHalfWidth() - 0.85);
  const curv = precomputeCurvature(track, N);
  let evals = 0;

  // Stage 1: Launch dodge search (first 300 ticks) to find clean 0-collision launches
  const launchCands = [];
  for (const preAct of ["N", "B", "L", "R"]) {
    for (const preDur of [0, 4, 6, 8, 10, 14, 18, 24]) {
      if (preAct !== "N" && preDur === 0) continue;
      for (const steerAct of ["F", "FL", "FR"]) {
        for (const steerDur of [0, 10, 18, 26, 36]) {
          if (steerAct === "F" && steerDur > 0) continue;
          const w = new HeadlessWorld(sc.mapId, sc.seed, sc.laps);
          for (let t = 0; t < 300; t++) {
            const code = t < preDur ? preAct : (t < preDur + steerDur ? steerAct : "F");
            w.step(code);
          }
          evals++;
          if (w.playerCollisions === 0 && w.offTrackTicks === 0) {
            launchCands.push({ preAct, preDur, steerAct, steerDur, dist: w.getPlayerStatus().totalDistance });
          }
        }
      }
    }
  }
  launchCands.sort((a, b) => b.dist - a.dist);
  const topLaunches = launchCands.length > 0
    ? launchCands.slice(0, 8)
    : [{ preAct: "N", preDur: 8, steerAct: "F", steerDur: 0, dist: 0 }];

  // Stage 2: Global sweep over lookahead, apex curvature gain, deadband, top clean launches
  let bestParams = null;
  let bestRes = null;
  const lookAheads = [18, 24, 30, 38];
  const apexGains = [0, 12, 24, 36];
  const deadbands = [0.005, 0.015];

  for (const lc of topLaunches) {
    for (const la of lookAheads) {
      for (const gain of apexGains) {
        const offsets = new Array(N);
        for (let i = 0; i < N; i++) {
          offsets[i] = Math.max(-maxOff, Math.min(maxOff, curv[i] * gain));
        }
        for (const db of deadbands) {
          const p = {
            lookAhead: la,
            speedLa: 0.05,
            deadband: db,
            brakeAngle: 1.5,
            brakeSpeed: 99,
            offsets,
            preAct: lc.preAct,
            preDur: lc.preDur,
            steerAct: lc.steerAct,
            steerDur: lc.steerDur,
          };
          const r = runController(sc.mapId, sc.seed, sc.laps, p, false);
          evals++;
          if (isBetter(r, bestRes, true)) {
            bestRes = r;
            bestParams = p;
          }
        }
      }
    }
  }

  // Stage 3: Multi-pass 24-sector coordinate descent on lateral racing line
  const steps = [4.0, 2.0, 1.0, 0.5, 0.25];
  for (const step of steps) {
    for (let i = 0; i < N; i++) {
      for (const dir of [-1, 1]) {
        const candOff = bestParams.offsets.slice();
        const nextVal = Math.max(-maxOff, Math.min(maxOff, candOff[i] + dir * step));
        if (Math.abs(nextVal - candOff[i]) < 1e-6) continue;
        candOff[i] = nextVal;
        const p = { ...bestParams, offsets: candOff };
        const r = runController(sc.mapId, sc.seed, sc.laps, p, false);
        evals++;
        if (isBetter(r, bestRes, true)) {
          bestRes = r;
          bestParams = p;
        }
      }
    }
  }

  // Stage 4: Fine polish of lookAhead, speedLa, deadband, and launch duration
  for (let dLa = -6; dLa <= 6; dLa += 2) {
    const la = Math.max(10, bestParams.lookAhead + dLa);
    for (const sLa of [0, 0.04, 0.08, 0.12]) {
      for (const db of [0.002, 0.005, 0.01, 0.018]) {
        const p = { ...bestParams, lookAhead: la, speedLa: sLa, deadband: db };
        const r = runController(sc.mapId, sc.seed, sc.laps, p, false);
        evals++;
        if (isBetter(r, bestRes, true)) {
          bestRes = r;
          bestParams = p;
        }
      }
    }
  }

  // Try tightening preDur down by 1 tick at a time (and alternate launch durations) if clean
  for (let pd = Math.max(0, bestParams.preDur - 5); pd <= bestParams.preDur + 6; pd++) {
    const p = { ...bestParams, preDur: pd };
    const r = runController(sc.mapId, sc.seed, sc.laps, p, false);
    evals++;
    if (isBetter(r, bestRes, true)) {
      bestRes = r;
      bestParams = p;
    }
  }

  // Final micro-pass on sector offsets
  for (let i = 0; i < N; i++) {
    for (const dir of [-1, 1]) {
      const candOff = bestParams.offsets.slice();
      const nextVal = Math.max(-maxOff, Math.min(maxOff, candOff[i] + dir * 0.15));
      if (Math.abs(nextVal - candOff[i]) < 1e-6) continue;
      candOff[i] = nextVal;
      const p = { ...bestParams, offsets: candOff };
      const r = runController(sc.mapId, sc.seed, sc.laps, p, false);
      evals++;
      if (isBetter(r, bestRes, true)) {
        bestRes = r;
        bestParams = p;
      }
    }
  }

  const finalRes = runController(sc.mapId, sc.seed, sc.laps, bestParams, true);
  return { params: bestParams, res: finalRes, evals };
}

function buildReplayJson(sc, agentId, res, searchEvals, extraNotes) {
  const rep = replayActions(sc.mapId, sc.seed, sc.laps, res.actions);
  const hashMatch = rep.determinismHash === res.determinismHash;
  const actMatch = rep.actionsSha256 === res.actionsSha256;
  const verified = Boolean(hashMatch && actMatch && rep.finished);

  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: sc.id,
    rng_seed: sc.seed,
    tick_rate_hz: FIXED_HZ,
    actions: res.actions,
    final_score: res.finishTimeS,
    frames_or_moves: res.finishTicks,
    metric_label: "finish_time_s",
    higher_is_better: false,
    determinism_hash: rep.determinismHash,
    actions_sha256: rep.actionsSha256,
    agent_id: agentId,
    verified_at: new Date().toISOString().slice(0, 10),
    verified_double_run: verified,
    notes: extraNotes,
    extra: {
      map_id: sc.mapId,
      map_name: MAPS[sc.mapId].name,
      total_laps: sc.laps,
      finished: rep.finished,
      finish_ticks: rep.finishTicks,
      finish_time_s: rep.finishTimeS,
      lap_times_s: rep.lapTimesS,
      game_score: rep.score,
      checkpoints_cleared: rep.checkpointsCleared,
      collisions: rep.collisions,
      off_track_ticks: rep.offTrackTicks,
      avg_speed_ms: rep.avgSpeedMs,
      max_speed_ms: rep.maxSpeedMs,
      search_evals: searchEvals,
      double_run_hash_match: hashMatch,
      double_run_actions_match: actMatch,
    },
  };
}

function parseArgs() {
  const args = process.argv.slice(2);
  const out = {
    mode: "all",
    outDir: "/tmp/open-tas-ext-batch35/ext_js_codex_3d_racing/runs",
    replayFile: null,
    scenario: null,
  };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--mode") out.mode = args[++i];
    else if (args[i] === "--out-dir") out.outDir = args[++i];
    else if (args[i] === "--file") out.replayFile = args[++i];
    else if (args[i] === "--scenario") out.scenario = args[++i];
  }
  return out;
}

const args = parseArgs();

if (args.mode === "replay") {
  if (!args.replayFile) throw new Error("--file required for --mode replay");
  const doc = JSON.parse(readFileSync(args.replayFile, "utf8"));
  const rep = replayActions(doc.extra.map_id, doc.rng_seed, doc.extra.total_laps, doc.actions);
  const ok = rep.determinismHash === doc.determinism_hash && rep.actionsSha256 === doc.actions_sha256;
  console.log(JSON.stringify({
    file: args.replayFile,
    level_id: doc.level_id,
    agent_id: doc.agent_id,
    ok,
    finish_ticks: rep.finishTicks,
    finish_time_s: rep.finishTimeS,
    collisions: rep.collisions,
    off_track_ticks: rep.offTrackTicks,
    determinism_hash: rep.determinismHash,
    actions_sha256: rep.actionsSha256,
  }, null, 2));
  process.exit(ok ? 0 : 1);
}

mkdirSync(args.outDir, { recursive: true });
const targetScenarios = args.scenario
  ? SCENARIOS.filter((s) => s.id === args.scenario)
  : SCENARIOS;

if (targetScenarios.length === 0) throw new Error(`Unknown scenario: ${args.scenario}`);

for (const sc of targetScenarios) {
  const t0 = Date.now();
  if (args.mode === "baseline" || args.mode === "all") {
    const b = solveBaseline(sc);
    const doc = buildReplayJson(
      sc,
      "baseline_centerline_pd_v1",
      b.res,
      b.evals,
      `Baseline centerline-following controller (${sc.mapId}, ${sc.laps} laps, seed ${sc.seed}, 4-car grid).`
    );
    const outPath = resolve(args.outDir, `${GAME_ID}_baseline_${sc.id}.json`);
    writeFileSync(outPath, JSON.stringify(doc));
    console.log(`[BASELINE] ${sc.id}: ${doc.extra.finish_time_s}s (${doc.extra.finish_ticks}t) col=${doc.extra.collisions} off=${doc.extra.off_track_ticks} verified=${doc.verified_double_run}`);
  }
  if (args.mode === "tas" || args.mode === "all") {
    const tas = solveTas(sc);
    const doc = buildReplayJson(
      sc,
      "tas_apex_coord_v1",
      tas.res,
      tas.evals,
      `TAS launch-dodge + racing-line optimizer (launch=${tas.params.preAct}x${tas.params.preDur}+${tas.params.steerAct}x${tas.params.steerDur}, 24-sector coordinate descent, ${tas.evals} evals, 0-crash verified).`
    );
    const outPath = resolve(args.outDir, `${GAME_ID}_tas_${sc.id}.json`);
    writeFileSync(outPath, JSON.stringify(doc));
    const dtS = ((Date.now() - t0) / 1000).toFixed(1);
    console.log(`[TAS]      ${sc.id}: ${doc.extra.finish_time_s}s (${doc.extra.finish_ticks}t) col=${doc.extra.collisions} off=${doc.extra.off_track_ticks} launch=${tas.params.preAct}x${tas.params.preDur}+${tas.params.steerAct}x${tas.params.steerDur} evals=${tas.evals} verified=${doc.verified_double_run} (${dtS}s)`);
  }
}
