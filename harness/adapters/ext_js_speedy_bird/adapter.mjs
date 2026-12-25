import crypto from "node:crypto";
import {
  BIRD_FLAP,
  BIRD_GRAVITY,
  BIRD_H,
  BIRD_RADIUS,
  BIRD_X,
  BIRD_Y_START,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  GROUND_H,
  PIPE_GAP,
  PIPE_H,
  PIPE_W,
  STEP_MS,
} from "./core/constants.js";
import { STATE_OVER, STATE_PLAY, STATE_READY } from "./core/types.js";
import {
  collidesWithPipe,
  createGame,
  speedMultiplier,
  spawnInterval,
  step,
  tap,
} from "./core/game/engine.js";

export const GAME_ID = "ext_js_speedy_bird";
export const UPSTREAM_REPO = "jonathanperis/speedy-bird-lynx";
export const COMMIT_SHA = "f384de770522";
export const TICK_RATE_HZ = 60;
export const DEFAULT_TARGET_PIPES = 100;
export const DEFAULT_MAX_TICKS = 18000;
export const GROUND_Y = CANVAS_HEIGHT - GROUND_H;
export const BIRD_REST_Y = GROUND_Y - BIRD_H / 2;

export {
  BIRD_FLAP,
  BIRD_GRAVITY,
  BIRD_H,
  BIRD_RADIUS,
  BIRD_X,
  BIRD_Y_START,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  GROUND_H,
  PIPE_GAP,
  PIPE_H,
  PIPE_W,
  STEP_MS,
  STATE_OVER,
  STATE_PLAY,
  STATE_READY,
  collidesWithPipe,
  createGame,
  speedMultiplier,
  spawnInterval,
  step,
  tap,
};

export function sha256Hex(payload) {
  return "sha256:" + crypto.createHash("sha256").update(payload).digest("hex");
}

export function normalizeActions(actions) {
  const seen = new Set();
  const out = [];
  for (const ev of actions) {
    const tick = Number(ev.tick) | 0;
    if (tick < 0 || seen.has(tick)) continue;
    seen.add(tick);
    out.push({ tick, action: "flap" });
  }
  out.sort((a, b) => a.tick - b.tick);
  return out;
}

export function validateInputCadence(actions, minGapTicks = 3) {
  for (let i = 1; i < actions.length; i++) {
    if (actions[i].tick - actions[i - 1].tick < minGapTicks) return false;
  }
  return true;
}

export function computeMinClearance(state) {
  let minMargin = Math.min(state.birdY - BIRD_H / 2, GROUND_Y - (state.birdY + BIRD_H / 2));
  for (const p of state.pipes) {
    const overlapsX = BIRD_X - BIRD_RADIUS < p.x + PIPE_W && BIRD_X + BIRD_RADIUS > p.x;
    if (!overlapsX) continue;
    const gapTop = p.y + PIPE_H;
    const gapBottom = gapTop + PIPE_GAP;
    const gapMargin = Math.min(state.birdY - BIRD_RADIUS - gapTop, gapBottom - (state.birdY + BIRD_RADIUS));
    if (gapMargin < minMargin) minMargin = gapMargin;
  }
  return minMargin;
}

export function getNextPipe(state) {
  for (const p of state.pipes) {
    if (!p.passed && p.x + PIPE_W >= BIRD_X - BIRD_RADIUS) return p;
  }
  return null;
}

export function replayEpisode(seed, rawActions, opts = {}) {
  const targetPipes = opts.targetPipes ?? DEFAULT_TARGET_PIPES;
  const maxTicks = opts.maxTicks ?? DEFAULT_MAX_TICKS;
  const actions = normalizeActions(rawActions);
  const actionTicks = new Set(actions.map((a) => a.tick));

  let state = createGame(seed >>> 0, 0);
  const passTicks = [];
  let lastScore = 0;
  let minClearance = Infinity;
  let deathCause = null;
  let dieTick = -1;
  let lastSounds = [];

  while (state.gameState !== STATE_OVER && state.frame < maxTicks && state.score < targetPipes) {
    if (actionTicks.has(state.frame)) {
      state = tap(state).state;
    }
    const tr = step(state);
    state = tr.state;
    lastSounds = tr.sounds;

    if (state.gameState === STATE_OVER) {
      dieTick = state.frame;
      deathCause = lastSounds.includes("collision") ? "pipe_collision" : lastSounds.includes("fall") ? "ground" : "other";
    } else if (state.gameState === STATE_PLAY) {
      const m = computeMinClearance(state);
      if (m < minClearance) minClearance = m;
    }

    while (lastScore < state.score) {
      lastScore++;
      passTicks.push(state.frame);
    }
  }

  const alive = state.gameState !== STATE_OVER;
  const actionsSha = sha256Hex(JSON.stringify(actions));
  const statePayload = JSON.stringify({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    seed: seed >>> 0,
    target_pipes: targetPipes,
    max_ticks: maxTicks,
    score: state.score,
    alive,
    tick: state.frame,
    die_tick: dieTick,
    death_cause: deathCause,
    bird_y_bits: state.birdY.toFixed(12),
    bird_vy_bits: state.birdVelocity.toFixed(12),
    random_state: state.randomState >>> 0,
    pass_ticks: passTicks,
    flaps: actions.length,
    actions_sha256: actionsSha,
  });
  const determinismHash = sha256Hex(statePayload);
  const cadenceValid = validateInputCadence(actions, 3);

  return {
    seed: seed >>> 0,
    score: state.score,
    pipes_cleared: state.score,
    target_pipes: targetPipes,
    cleared_target: alive && state.score >= targetPipes,
    alive,
    deaths: alive ? 0 : 1,
    death_cause: deathCause,
    die_tick: dieTick,
    ticks: state.frame,
    flaps: actions.length,
    min_clearance_px: Number.isFinite(minClearance) ? Number(minClearance.toFixed(4)) : 0,
    cadence_valid: cadenceValid,
    actions_sha256: actionsSha,
    determinism_hash: determinismHash,
    pass_ticks: passTicks,
    actions,
  };
}
