import crypto from "node:crypto";
import { createInitialState, step, tick, aliveCount, bombSpeed, NO_INPUT } from "./core/game.js";
import {
  TICK_MS,
  START_LIVES,
  PLAYER_W,
  PLAYER_H,
  PLAYER_Y,
  PLAYER_MIN_X,
  PLAYER_MAX_X,
  PLAYER_SPEED,
  SHOT_SPEED,
  SHOT_H,
  SHOT_TOP_Y,
  SHOT_COOLDOWN_TICKS,
  BUNKER_Y,
  CELL_W,
  CELL_H,
  COLS,
  ROWS,
  ALIEN_COUNT,
  UFO_W,
  UFO_Y,
  UFO_SPEED,
  FIELD_W,
  FIELD_H,
  GROUND_Y,
  INVASION_Y,
  BOMB_W,
  BOMB_H,
} from "./core/constants.js";
import { alienBox, bottomRowInColumn, formationBounds, marchInterval, ALIEN_POINTS } from "./core/formation.js";
import { bunkerPixel, bunkerHit } from "./core/bunkers.js";
import { makeRng } from "./core/rng.js";
import { chooseInput as builtinAutopilot } from "./core/autopilot.js";

export const GAME_ID = "ext_js_zoliqua_invaders";
export const UPSTREAM_REPO = "https://github.com/ZoliQua/Space-Invaders-Game";
export const COMMIT_SHA = "747c27359380";
export const LICENSE = "MIT";
export const TICK_RATE_HZ = 60;
export const TARGET_WAVES = 3;
export const MAX_TICKS = 18000; // 300s @ 60 Hz safety cap
export const LEVEL_ID = "arcade_3waves_0death_fast";

export {
  createInitialState,
  step,
  tick,
  aliveCount,
  bombSpeed,
  NO_INPUT,
  alienBox,
  bottomRowInColumn,
  formationBounds,
  marchInterval,
  ALIEN_POINTS,
  bunkerPixel,
  bunkerHit,
  makeRng,
  builtinAutopilot,
  TICK_MS,
  START_LIVES,
  PLAYER_W,
  PLAYER_H,
  PLAYER_Y,
  PLAYER_MIN_X,
  PLAYER_MAX_X,
  PLAYER_SPEED,
  SHOT_SPEED,
  SHOT_H,
  SHOT_TOP_Y,
  SHOT_COOLDOWN_TICKS,
  BUNKER_Y,
  CELL_W,
  CELL_H,
  COLS,
  ROWS,
  ALIEN_COUNT,
  UFO_W,
  UFO_Y,
  UFO_SPEED,
  FIELD_W,
  FIELD_H,
  GROUND_Y,
  INVASION_Y,
  BOMB_W,
  BOMB_H,
};

export const ACTION_CODES = [".", "L", "R", "F", "LF", "RF"];

export function decodeAction(code) {
  switch (code) {
    case "L":
      return { left: true, right: false, fire: false, targetX: null };
    case "R":
      return { left: false, right: true, fire: false, targetX: null };
    case "F":
      return { left: false, right: false, fire: true, targetX: null };
    case "LF":
      return { left: true, right: false, fire: true, targetX: null };
    case "RF":
      return { left: false, right: true, fire: true, targetX: null };
    case ".":
    default:
      return NO_INPUT;
  }
}

export function encodeAction(input) {
  const l = !!input.left && !input.right;
  const r = !!input.right && !input.left;
  const f = !!input.fire;
  if (l && f) return "LF";
  if (r && f) return "RF";
  if (l) return "L";
  if (r) return "R";
  if (f) return "F";
  return ".";
}

export function createRun(seed) {
  return createInitialState({ status: "running", seed: seed >>> 0 });
}

/** Drive the upstream step(state, dtMs, input) entrypoint at exact 60 Hz. */
export function stepAction(state, code) {
  const prevTick = state.tick;
  const next = step(state, TICK_MS, decodeAction(code));
  if (state.status === "running" && next.tick !== prevTick + 1) {
    throw new Error(`Expected tick ${prevTick + 1}, got ${next.tick}`);
  }
  return next;
}

export function wavesClearedOf(s) {
  if (s.phase === "waveClear") return s.wave;
  return Math.max(0, s.wave - 1);
}

export function canonicalState(s) {
  return {
    tick: s.tick,
    status: s.status,
    phase: s.phase,
    phaseTicks: s.phaseTicks,
    rng: s.rng >>> 0,
    score: s.score,
    lives: s.lives,
    wave: s.wave,
    extraLifeAwarded: s.extraLifeAwarded,
    invaded: s.invaded,
    playerX: s.playerX,
    shot: s.shot ? [s.shot.x, s.shot.y] : null,
    shotCooldown: s.shotCooldown,
    shotsFired: s.shotsFired,
    aliveMask: s.alive.map((a) => (a ? "1" : "0")).join(""),
    fx: s.fx,
    fy: s.fy,
    dir: s.dir,
    frame: s.frame,
    marchTimer: s.marchTimer,
    marchNote: s.marchNote,
    bombs: s.bombs.map((b) => [b.x, Math.round(b.y * 1000) / 1000, b.kind, b.age]),
    bombTimer: s.bombTimer,
    bombCycle: s.bombCycle,
    ufo: s.ufo ? [Math.round(s.ufo.x * 1000) / 1000, s.ufo.dir] : null,
    ufoTimer: s.ufoTimer,
    bunkers: s.bunkers,
  };
}

export function hashState(s) {
  return "sha256:" + crypto.createHash("sha256").update(JSON.stringify(canonicalState(s))).digest("hex");
}

export function hashActions(actions) {
  return "sha256:" + crypto.createHash("sha256").update(JSON.stringify(actions)).digest("hex");
}

/**
 * Deterministic replay verifier: replays `actions` from scratch on `seed`
 * using step(state, TICK_MS, input) and returns metrics + state SHA-256.
 */
export function replayActions(seed, actions, targetWaves = TARGET_WAVES) {
  let s = createRun(seed);
  let deaths = 0;
  let prevPhase = s.phase;
  let aliensKilled = 0;
  let prevAlive = aliveCount(s.alive);
  let prevWave = s.wave;
  let waveClearTicks = {};
  let ufoHits = 0;
  let endReason = "action_end";

  for (let i = 0; i < actions.length; i++) {
    if (s.status !== "running") {
      endReason = s.status;
      break;
    }
    s = stepAction(s, actions[i]);

    if (s.phase === "dying" && prevPhase !== "dying") deaths += 1;
    if (s.phase === "waveClear" && prevPhase !== "waveClear") {
      waveClearTicks[s.wave] = s.tick;
    }
    if (s.wave === prevWave) {
      const curAlive = aliveCount(s.alive);
      if (curAlive < prevAlive) aliensKilled += prevAlive - curAlive;
      prevAlive = curAlive;
    } else {
      prevWave = s.wave;
      prevAlive = aliveCount(s.alive);
    }
    if (s.effects.some((e) => e.kind === "ufo" && e.ttl === 59)) {
      ufoHits += 1;
    }
    prevPhase = s.phase;

    if (s.phase === "waveClear" && s.wave >= targetWaves) {
      endReason = "target_waves_cleared";
      break;
    }
    if (s.status === "gameOver") {
      endReason = s.invaded ? "invaded" : "game_over";
      break;
    }
  }

  return {
    finalState: s,
    tick: s.tick,
    score: s.score,
    lives: s.lives,
    wave: s.wave,
    waves_cleared: wavesClearedOf(s),
    deaths,
    shots_fired: s.shotsFired,
    aliens_killed: aliensKilled,
    ufo_hits: ufoHits,
    wave_clear_ticks: waveClearTicks,
    solved: wavesClearedOf(s) >= targetWaves && deaths === 0,
    end_reason: endReason,
    determinism_hash: hashState(s),
    actions_sha256: hashActions(actions),
  };
}
