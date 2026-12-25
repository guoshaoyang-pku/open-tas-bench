import crypto from "node:crypto";
import { TRACKS, getTrackById } from "./core/src/data/tracks.js";
import { CARS, getCarById } from "./core/src/data/cars.js";
import { OPPONENT_PRESETS } from "./core/src/data/opponents.js";
import { generateTrack, nearestCenterlinePoint } from "./core/src/game/tracks/trackGenerator.js";
import { stepCarPhysics, createInitialCarState } from "./core/src/game/physics/physics.js";
import { isOffRoad, checkObstacleCollisions } from "./core/src/game/collision/collision.js";
import { computeOpponentInput } from "./core/src/game/ai/opponentAI.js";
import {
  createRaceProgress,
  updateRaceProgress,
  recordCollision,
} from "./core/src/game/engine/raceProgress.js";

export const COMMIT_SHA = "6a8a74989115bcafb1d14ca0e8e03a27d5dc4605";
export const UPSTREAM_REPO = "https://github.com/fazal305/raceforge";
export const UPSTREAM_LICENSE = "MIT";
export const GAME_ID = "ext_js_raceforge";
export const TICK_HZ = 60;
export const FIXED_DT = 1 / TICK_HZ;
export const CAR_COLLISION_RADIUS = 13;
export const CHECKPOINT_RADIUS = 70;

export const DISCRETE_ACTIONS = {
  N: { throttle: 0, brake: 0, steer: 0 },
  W: { throttle: 1, brake: 0, steer: 0 },
  WL: { throttle: 1, brake: 0, steer: -1 },
  WR: { throttle: 1, brake: 0, steer: 1 },
  S: { throttle: 0, brake: 1, steer: 0 },
  SL: { throttle: 0, brake: 1, steer: -1 },
  SR: { throttle: 0, brake: 1, steer: 1 },
  CL: { throttle: 0, brake: 0, steer: -1 },
  CR: { throttle: 0, brake: 0, steer: 1 },
};

export function decodeAction(action) {
  if (typeof action === "string") {
    const mapped = DISCRETE_ACTIONS[action];
    if (!mapped) throw new Error(`Unknown discrete action: ${action}`);
    return mapped;
  }
  if (Array.isArray(action) && action.length === 3) {
    return {
      throttle: Number(action[0]),
      brake: Number(action[1]),
      steer: Number(action[2]),
    };
  }
  throw new Error(`Invalid action format: ${JSON.stringify(action)}`);
}

export function createEpisode(trackId = "harborline", carId = "balanced") {
  const trackConfig = getTrackById(trackId);
  const carConfig = getCarById(carId);
  const track = generateTrack(trackConfig);
  const state = createInitialCarState(
    track.startPosition.x,
    track.startPosition.y,
    track.startHeading,
  );
  const progress = createRaceProgress(track.checkpoints.length, track.laps);
  return {
    trackConfig,
    carConfig,
    track,
    state,
    progress,
    ticks: 0,
    raceTime: 0,
    offRoadTicks: 0,
    maxSpeed: 0,
    speedSum: 0,
  };
}

export function stepEpisode(ep, action, dt = FIXED_DT) {
  const input = decodeAction(action);
  ep.ticks += 1;
  ep.raceTime += dt;

  const offRoad = isOffRoad(ep.track, ep.state.x, ep.state.y);
  if (offRoad) ep.offRoadTicks += 1;

  const nextState = stepCarPhysics(
    ep.state,
    input,
    ep.carConfig.stats,
    dt,
    offRoad,
  );

  const hits = checkObstacleCollisions(
    ep.track,
    nextState.x,
    nextState.y,
    CAR_COLLISION_RADIUS,
  );
  if (hits.length > 0) {
    nextState.speed *= 0.4;
    ep.progress = recordCollision(ep.progress);
  }

  ep.state = nextState;
  const absSpeed = Math.abs(nextState.speed);
  if (absSpeed > ep.maxSpeed) ep.maxSpeed = absSpeed;
  ep.speedSum += absSpeed;

  const res = updateRaceProgress(
    ep.progress,
    nextState.x,
    nextState.y,
    ep.track.checkpoints,
    ep.raceTime,
  );
  ep.progress = res.progress;

  return {
    offRoad,
    collision: hits.length > 0,
    checkpointHit: res.checkpointHit,
    lapCompleted: res.lapCompleted,
    raceFinished: res.raceFinished,
  };
}

export function hashEpisodeState(ep) {
  const payload = {
    trackId: ep.trackConfig.id,
    carId: ep.carConfig.id,
    ticks: ep.ticks,
    raceTime: Number(ep.raceTime.toFixed(10)),
    x: Number(ep.state.x.toFixed(8)),
    y: Number(ep.state.y.toFixed(8)),
    heading: Number(ep.state.heading.toFixed(8)),
    speed: Number(ep.state.speed.toFixed(8)),
    lapsCompleted: ep.progress.lapsCompleted,
    nextCheckpointIndex: ep.progress.nextCheckpointIndex,
    lapTimes: ep.progress.lapTimes.map((t) => Number(t.toFixed(10))),
    finished: ep.progress.finished,
    finishTime:
      ep.progress.finishTime === null
        ? null
        : Number(ep.progress.finishTime.toFixed(10)),
    collisions: ep.progress.collisions,
    offRoadTicks: ep.offRoadTicks,
  };
  return (
    "sha256:" +
    crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex")
  );
}

export function hashActions(actions) {
  return (
    "sha256:" +
    crypto.createHash("sha256").update(JSON.stringify(actions)).digest("hex")
  );
}

export function replayActions(trackId, carId, actions) {
  const ep = createEpisode(trackId, carId);
  for (let i = 0; i < actions.length; i += 1) {
    stepEpisode(ep, actions[i], FIXED_DT);
    if (ep.progress.finished) break;
  }
  return {
    episode: ep,
    stateHash: hashEpisodeState(ep),
    actionsHash: hashActions(actions),
  };
}

export function runOpponentAIBaseline(trackId, carId = "balanced", presetId = "vector", maxTicks = 20000) {
  const preset = OPPONENT_PRESETS.find((o) => o.id === presetId) ?? OPPONENT_PRESETS[3];
  const ep = createEpisode(trackId, carId);
  const actions = [];
  while (!ep.progress.finished && ep.ticks < maxTicks) {
    const inp = computeOpponentInput(ep.state, ep.track, preset);
    const action = [
      Number(inp.throttle.toFixed(6)),
      Number(inp.brake.toFixed(6)),
      Number(inp.steer.toFixed(6)),
    ];
    actions.push(action);
    stepEpisode(ep, action, FIXED_DT);
  }
  return {
    preset,
    actions,
    episode: ep,
    stateHash: hashEpisodeState(ep),
    actionsHash: hashActions(actions),
  };
}

export { TRACKS, CARS, OPPONENT_PRESETS, nearestCenterlinePoint };
