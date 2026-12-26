import crypto from "node:crypto";
import { PLAYER_MAX_X, PLAYER_MIN_X } from "./upstream/src/logic/constants.ts";
import { aliveCount } from "./upstream/src/logic/formation.ts";
import { tick } from "./upstream/src/logic/game.ts";
import { chooseInput } from "./upstream/src/logic/autopilot.ts";

export function sha256Prefixed(data) {
  return "sha256:" + crypto.createHash("sha256").update(data).digest("hex");
}

export function encodeAction(input) {
  const l = Boolean(input.left);
  const r = Boolean(input.right);
  const f = Boolean(input.fire);
  if (l && f) return "LF";
  if (r && f) return "RF";
  if (l) return "L";
  if (r) return "R";
  if (f) return "F";
  return ".";
}

/**
 * Clean baseline policy: naive horizontal sweep + fire whenever cooldown allows.
 * No bomb dodging and no column targeting.
 */
export function makeBaselineSweepPolicy() {
  let dir = 1;
  return (s) => {
    if (s.status !== "running" || s.phase === "dying") {
      return { left: false, right: false, fire: false, targetX: null };
    }
    if (s.playerX <= PLAYER_MIN_X + 1) dir = 1;
    else if (s.playerX >= PLAYER_MAX_X - 1) dir = -1;
    return {
      left: dir < 0,
      right: dir > 0,
      fire: s.shot === null,
      targetX: null,
    };
  };
}

/**
 * Stronger TAS policy: wraps upstream autopilot (bomb dodging + column-lead aiming + UFO lead).
 */
export function makeTasAutopilotPolicy() {
  return (s) => chooseInput(s);
}

export function hashState(s) {
  const canonical = JSON.stringify({
    status: s.status,
    phase: s.phase,
    phaseTicks: s.phaseTicks,
    tick: s.tick,
    rng: s.rng,
    score: s.score,
    lives: s.lives,
    wave: s.wave,
    invaded: s.invaded,
    playerX: s.playerX,
    shot: s.shot,
    shotsFired: s.shotsFired,
    alive: s.alive,
    fx: s.fx,
    fy: s.fy,
    dir: s.dir,
    frame: s.frame,
    bombs: s.bombs,
    ufo: s.ufo,
    bunkers: s.bunkers,
  });
  return sha256Prefixed(canonical);
}

export function runEpisode(scenario, policyFactory) {
  let state = scenario.buildState();
  const initialAlive = aliveCount(state.alive);
  const startWave = state.wave;
  const policy = policyFactory();
  const actions = [];
  let waveCleared = false;

  while (state.status === "running" && state.tick < scenario.max_ticks) {
    if (state.phase === "waveClear" || state.wave > startWave) {
      waveCleared = true;
      break;
    }
    const input = policy(state);
    actions.push(encodeAction(input));
    state = tick(state, input);
    if (state.phase === "waveClear" || state.wave > startWave) {
      waveCleared = true;
      break;
    }
  }

  const remainingAlive = waveCleared ? 0 : aliveCount(state.alive);
  const aliensCleared = Math.max(0, initialAlive - remainingAlive);
  const outcome = waveCleared
    ? "wave_clear"
    : state.invaded
      ? "invaded"
      : state.status === "gameOver"
        ? "game_over"
        : "timeout";

  const actionsSha256 = sha256Prefixed(actions.join(","));
  const stateSha256 = hashState(state);
  const determinismHash = sha256Prefixed(`${actionsSha256}|${stateSha256}`);

  return {
    solved: waveCleared,
    outcome,
    score: state.score,
    ticks: state.tick,
    actions,
    initial_alive: initialAlive,
    aliens_cleared: aliensCleared,
    remaining_alive: remainingAlive,
    lives_left: state.lives,
    shots_fired: state.shotsFired,
    wave_cleared: waveCleared,
    actions_sha256: actionsSha256,
    state_sha256: stateSha256,
    determinism_hash: determinismHash,
  };
}
