import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  CarPhysics,
  getLevel,
  createAutopilot,
  TUNING,
} from "./roadster_engine.mjs";

export const GAME_ID = "ext_js_roadster";
export const UPSTREAM_REPO = "sebayaki/roadster";
export const COMMIT_SHA = "8486687c6c88";
export const FULL_COMMIT_SHA = "8486687c6c885d49231744d5d9434ac4fe21f951";
export const TICK_RATE_HZ = 240;
export const DT = TUNING.substep; // exact 1 / 240
export const MAX_TICKS = 240 * 45;

export function encodeAction(c) {
  const t = Number(c.throttle || 0);
  const b = Number(c.brake || 0);
  const th = c.thrust ? 1 : 0;
  const s = Number(c.spin || 0);
  const ts = t === 0 || t === 1 ? String(t) : t.toFixed(3);
  const bs = b === 0 || b === 1 ? String(b) : b.toFixed(3);
  const ss = s === 0 || s === 1 || s === -1 ? String(s) : s.toFixed(3);
  return `${ts}:${bs}:${th}:${ss}`;
}

export function decodeAction(str) {
  const parts = str.split(":");
  if (parts.length !== 4) {
    throw new Error(`Invalid action encoding: ${str}`);
  }
  return {
    throttle: Number(parts[0]),
    brake: Number(parts[1]),
    thrust: parts[2] === "1",
    spin: Number(parts[3]),
  };
}

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function round6(x) {
  return Number.isFinite(x) ? Number(x.toFixed(6)) : x;
}

export function runSimulation(levelId, driverOrActions, maxTicks = MAX_TICKS) {
  const level = getLevel(levelId);
  const physics = new CarPhysics(level);
  const isArray = Array.isArray(driverOrActions);
  const actions = isArray ? driverOrActions : [];
  const limit = isArray ? Math.min(driverOrActions.length, maxTicks) : maxTicks;

  let ticks = 0;
  let landEvent = null;
  let crashEvent = null;
  let flipCount = 0;
  let maxFlipsAbs = 0;
  let maxSpeed = 0;
  let maxHeight = 0;
  let launchCount = 0;
  let rampEnterCount = 0;
  let gasEmptyTick = null;
  let launchedFromRamp = false;

  for (let i = 0; i < limit; i++) {
    let rawCtrl;
    if (isArray) {
      rawCtrl = decodeAction(driverOrActions[i]);
    } else {
      rawCtrl = driverOrActions(physics.car, i, DT, physics);
      // Quantize to canonical encoded action so playback is 100% faithful.
      const encoded = encodeAction(rawCtrl);
      actions.push(encoded);
      rawCtrl = decodeAction(encoded);
    }

    physics.step(DT, rawCtrl);
    ticks++;

    const car = physics.car;
    if (car.speed > maxSpeed) maxSpeed = car.speed;
    if (car.heightAboveGround > maxHeight) maxHeight = car.heightAboveGround;

    const evs = physics.drainEvents();
    for (const e of evs) {
      if (e.type === "rampEnter") rampEnterCount++;
      else if (e.type === "launch") {
        launchCount++;
        if (e.fromRamp) launchedFromRamp = true;
      } else if (e.type === "gasEmpty" && gasEmptyTick === null) {
        gasEmptyTick = ticks;
      } else if (e.type === "flip") {
        flipCount++;
        const absT = Math.abs(e.turns);
        if (absT > maxFlipsAbs) maxFlipsAbs = absT;
      } else if (e.type === "land") {
        landEvent = e;
      } else if (e.type === "crash") {
        crashEvent = e;
      }
    }

    if (landEvent || crashEvent) break;
  }

  const car = physics.car;
  const land = landEvent ? landEvent.result : null;
  const finalScore = land ? land.score.total : 0;

  const canonicalState = {
    level_id: levelId,
    ticks,
    mode: car.mode,
    pos: [round6(car.position.x), round6(car.position.y), round6(car.position.z)],
    vel: [round6(car.velocity.x), round6(car.velocity.y), round6(car.velocity.z)],
    pitch: round6(car.pitch),
    roll: round6(car.roll),
    gas: round6(car.gas),
    trick_pitch: round6(car.trickPitch),
    trick_roll: round6(car.trickRoll),
    air_time: round6(land ? land.stats.airTime : car.airTime),
    max_height: round6(land ? land.stats.maxHeight : maxHeight),
    distance: round6(land ? land.stats.distance : 0),
    final_score: finalScore,
    grade: land ? land.grade : null,
    goal_met: land ? land.goalMet : false,
    trick_name: land ? land.trick.name : null,
    crash_reason: crashEvent ? crashEvent.reason : null,
    crash_obstacle: crashEvent ? crashEvent.obstacle ?? null : null,
  };

  const actionsSha256 = sha256Hex(JSON.stringify(actions));
  const determinismHash = sha256Hex(
    JSON.stringify({ actions_sha256: actionsSha256, state: canonicalState })
  );

  return {
    levelId,
    ticks,
    actions,
    actionsSha256,
    determinismHash,
    finalScore,
    land,
    crash: crashEvent,
    state: canonicalState,
    stats: {
      ticks,
      timeS: Number((ticks * DT).toFixed(4)),
      landed: Boolean(land),
      crashes: crashEvent ? 1 : 0,
      goalMet: land ? land.goalMet : false,
      grade: land ? land.grade : null,
      trickName: land ? land.trick.name : null,
      pitchTurns: land ? land.trick.pitchTurns : 0,
      rollTurns: land ? land.trick.rollTurns : 0,
      angleErrorDeg: land ? Number(((land.angleError * 180) / Math.PI).toFixed(3)) : null,
      impactSpeed: land ? Number(land.impactSpeed.toFixed(3)) : null,
      airTimeS: land ? Number(land.stats.airTime.toFixed(4)) : 0,
      maxHeightM: land ? Number(land.stats.maxHeight.toFixed(3)) : Number(maxHeight.toFixed(3)),
      distanceM: land ? Number(land.stats.distance.toFixed(3)) : 0,
      gasLeft: land ? Number(land.stats.gasLeft.toFixed(4)) : Number(car.gas.toFixed(4)),
      topSpeedMps: land ? Number(land.stats.topSpeed.toFixed(3)) : Number(maxSpeed.toFixed(3)),
      scoreBreakdown: land ? land.score : null,
      launchCount,
      rampEnterCount,
      launchedFromRamp,
      flipEvents: flipCount,
      maxFlipsAbs,
      gasEmptyTick,
    },
  };
}

export function verifyDoubleRun(levelId, actions) {
  const runA = runSimulation(levelId, actions);
  const runB = runSimulation(levelId, actions);
  const match =
    runA.actionsSha256 === runB.actionsSha256 &&
    runA.determinismHash === runB.determinismHash &&
    runA.finalScore === runB.finalScore &&
    runA.ticks === runB.ticks &&
    JSON.stringify(runA.state) === JSON.stringify(runB.state);
  if (!match) {
    throw new Error(
      `Determinism mismatch on ${levelId}: A=${runA.determinismHash} vs B=${runB.determinismHash}`
    );
  }
  return { verified: true, run: runA };
}

export function buildReplayJson({ levelId, agentId, rngSeed = 0, run, notes = "" }) {
  const verified = verifyDoubleRun(levelId, run.actions);
  const vrun = verified.run;
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: rngSeed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: vrun.actions,
    final_score: vrun.finalScore,
    frames_or_moves: vrun.ticks,
    metric_label: "stunt_score",
    higher_is_better: true,
    determinism_hash: vrun.determinismHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      full_commit_sha: FULL_COMMIT_SHA,
      actions_sha256: vrun.actionsSha256,
      ...vrun.stats,
      final_pos: vrun.state.pos,
      final_vel: vrun.state.vel,
      crash_reason: vrun.state.crash_reason,
      crash_obstacle: vrun.state.crash_obstacle,
    },
  };
}

// CLI entrypoint
if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  if (args[0] === "--verify" && args[1]) {
    const data = JSON.parse(fs.readFileSync(args[1], "utf8"));
    const { run } = verifyDoubleRun(data.level_id, data.actions);
    const ok =
      run.determinismHash === data.determinism_hash &&
      run.actionsSha256 === data.extra?.actions_sha256 &&
      run.finalScore === data.final_score &&
      run.ticks === data.frames_or_moves;
    console.log(
      JSON.stringify({
        file: path.basename(args[1]),
        ok,
        level_id: data.level_id,
        agent_id: data.agent_id,
        final_score: run.finalScore,
        ticks: run.ticks,
        determinism_hash: run.determinismHash,
        actions_sha256: run.actionsSha256,
      })
    );
    if (!ok) process.exit(1);
  } else if (args[0] === "--autopilot") {
    const levelId = args[1] || "backflip";
    const style = args[2] || "clean";
    const level = getLevel(levelId);
    const pilot = createAutopilot(level, style);
    const run = runSimulation(levelId, (car, _i, dt) => pilot(car, dt));
    const v = verifyDoubleRun(levelId, run.actions);
    console.log(JSON.stringify({ ...v.run.stats, final_score: v.run.finalScore, determinism_hash: v.run.determinismHash }, null, 2));
  } else {
    console.error("Usage: node adapter.mjs --verify <replay.json> | --autopilot <level> <clean|double>");
    process.exit(1);
  }
}
