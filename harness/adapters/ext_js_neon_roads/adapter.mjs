import crypto from "node:crypto";
import {
  WORLDS,
  getRoad,
  roadId,
  ShipState,
  stepShip,
  Ev,
  InputTape,
  quantize,
  packFrame,
  unpackFrame,
  SIM_HZ,
  DT,
  ROW_D,
  Tile,
  PARS,
} from "./neon_roads_engine.mjs";

export const GAME_ID = "ext_js_neon_roads";
export const UPSTREAM_REPO = "abhas9/neon-roads";
export const COMMIT_SHA = "42d689d5a43718df8d918b98464db1479e31149a";
export const TICK_RATE_HZ = SIM_HZ;
export const QUANT_Q = 31;

export function sha256(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

export function findRoadById(id) {
  for (let w = 0; w < WORLDS.length; w++) {
    for (let r = 0; r < WORLDS[w].roads.length; r++) {
      if (roadId(w, r) === id) {
        return { road: getRoad(w, r), world: WORLDS[w], worldIndex: w, roadIndex: r, id };
      }
    }
  }
  throw new Error(`Unknown road id: ${id}`);
}

export function encodeAction(frame) {
  const s = Math.round(Math.max(-1, Math.min(1, frame.steer)) * QUANT_Q);
  const t = Math.round(Math.max(-1, Math.min(1, frame.throttle)) * QUANT_Q);
  const j = frame.jump ? 1 : 0;
  return `${s}:${t}:${j}`;
}

export function decodeAction(str, out) {
  const parts = str.split(":");
  out.steer = Number(parts[0]) / QUANT_Q;
  out.throttle = Number(parts[1]) / QUANT_Q;
  out.jump = parts[2] === "1";
  return out;
}

export function actionsFromTape(tape, maxTicks = tape.length) {
  const out = [];
  const tmp = { steer: 0, throttle: 0, jump: false };
  const n = Math.min(tape.length, maxTicks);
  for (let i = 0; i < n; i++) {
    tape.read(i, tmp);
    out.push(encodeAction(tmp));
  }
  return out;
}

export function replayActions(road, actions, opts = { jumpAssist: false }) {
  const s = new ShipState();
  s.reset(road);
  const tmp = { steer: 0, throttle: 0, jump: false };
  const q = { steer: 0, throttle: 0, jump: false };
  const tape = new InputTape();

  let maxSpeed = 0;
  let boostTicks = 0;
  let stickyTicks = 0;
  let slipperyTicks = 0;
  let airTicks = 0;
  let jumpCount = 0;
  let finishTick = null;

  for (let i = 0; i < actions.length; i++) {
    decodeAction(actions[i], tmp);
    quantize(tmp, q);
    tape.push(q);
    stepShip(road, s, q, opts);
    if (s.vz > maxSpeed) maxSpeed = s.vz;
    if (s.events & Ev.Jump) jumpCount++;
    if (s.grounded) {
      if (s.groundTile === Tile.Boost) boostTicks++;
      else if (s.groundTile === Tile.Sticky) stickyTicks++;
      else if (s.groundTile === Tile.Slippery) slipperyTicks++;
    } else {
      airTicks++;
    }
    if (s.phase === "finished") {
      finishTick = i + 1;
      break;
    }
    if (s.phase === "dead") {
      break;
    }
  }

  const trimmedActions = finishTick !== null ? actions.slice(0, finishTick) : actions.slice(0, s.steps);
  const tapeRoundtrip = InputTape.decode(tape.encode());
  let tapeRoundtripOk = tapeRoundtrip.length === tape.length;
  if (tapeRoundtripOk) {
    for (let i = 0; i < tape.length; i++) {
      if (tapeRoundtrip.frames[i] !== tape.frames[i]) {
        tapeRoundtripOk = false;
        break;
      }
    }
  }

  const stateObj = {
    phase: s.phase,
    cause: s.cause,
    steps: s.steps,
    time: s.time,
    x: s.x,
    y: s.y,
    z: s.z,
    vx: s.vx,
    vy: s.vy,
    vz: s.vz,
    grounded: s.grounded,
    groundTile: s.groundTile,
    oxygen: s.oxygen,
    fuel: s.fuel,
    maxSpeed,
    deaths: s.phase === "dead" ? 1 : 0,
    boostTicks,
    stickyTicks,
    slipperyTicks,
    airTicks,
    jumpCount,
  };

  const actionsSha = sha256(JSON.stringify(trimmedActions));
  const detHash = sha256(JSON.stringify({ ...stateObj, actions_sha256: actionsSha }));

  return {
    actions: trimmedActions,
    tapeB64: tape.encode(),
    tapeRoundtripOk,
    state: stateObj,
    actions_sha256: actionsSha,
    determinism_hash: detHash,
  };
}

export function verifyDoubleRun(road, actions, opts = { jumpAssist: false }) {
  const run1 = replayActions(road, actions, opts);
  const run2 = replayActions(road, run1.actions, opts);
  const match =
    run1.determinism_hash === run2.determinism_hash &&
    run1.actions_sha256 === run2.actions_sha256 &&
    run1.state.steps === run2.state.steps &&
    run1.state.phase === run2.state.phase &&
    run1.tapeRoundtripOk &&
    run2.tapeRoundtripOk;
  if (!match) {
    throw new Error(
      `Determinism mismatch! run1=${run1.determinism_hash} run2=${run2.determinism_hash}`
    );
  }
  return { ...run1, verified_double_run: true };
}

export function buildReplayJson({ levelId, agentId, rngSeed = 0, run, notes = "", solverMeta = {} }) {
  const { road, world } = findRoadById(levelId);
  const st = run.state;
  const par = PARS[levelId] ?? null;
  const distanceUnits = road.length * ROW_D;
  const avgSpeed = st.time > 0 ? st.z / st.time : 0;

  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: rngSeed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: run.actions,
    final_score: st.steps,
    frames_or_moves: st.steps,
    metric_label: "ticks",
    higher_is_better: false,
    determinism_hash: run.determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: run.verified_double_run,
    notes,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      world_id: world.id,
      world_name: world.name,
      level_name: road.name,
      rows: road.length,
      distance_units: distanceUnits,
      gravity: road.gravity,
      oxygen_start: road.oxygen,
      fuel_start: road.fuel,
      par_time_s: par,
      jump_assist: false,
      cleared: st.phase === "finished",
      phase: st.phase,
      cause: st.cause,
      deaths: st.deaths,
      ticks: st.steps,
      time_s: Number(st.time.toFixed(6)),
      delta_vs_par_s: par !== null ? Number((st.time - par).toFixed(4)) : null,
      avg_speed_ups: Number(avgSpeed.toFixed(4)),
      max_speed_ups: Number(st.maxSpeed.toFixed(4)),
      final_x: Number(st.x.toFixed(4)),
      final_y: Number(st.y.toFixed(4)),
      final_z: Number(st.z.toFixed(4)),
      final_vz: Number(st.vz.toFixed(4)),
      oxygen_left: Number(st.oxygen.toFixed(4)),
      fuel_left: Number(st.fuel.toFixed(4)),
      boost_ticks: st.boostTicks,
      sticky_ticks: st.stickyTicks,
      slippery_ticks: st.slipperyTicks,
      air_ticks: st.airTicks,
      jump_count: st.jumpCount,
      actions_sha256: run.actions_sha256,
      tape_b64: run.tapeB64,
      tape_roundtrip_ok: run.tapeRoundtripOk,
      determinism_verified: run.verified_double_run,
      action_encoding: "quantized_steer:quantized_throttle:jump (Q=31)",
      ...solverMeta,
    },
  };
}
