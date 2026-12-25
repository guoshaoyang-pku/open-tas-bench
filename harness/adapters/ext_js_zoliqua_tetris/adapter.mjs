import crypto from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const GAME_ID = 'ext_js_zoliqua_tetris';
export const UPSTREAM_REPO = 'https://github.com/ZoliQua/Tetris-Game';
export const COMMIT_SHA = '9c580d43ecf4c98ba562efa168f7346437f6dfef';
export const LEVEL_ID = 'marathon-500p-l1';
export const PIECE_CAP = 500;
export const START_LEVEL = 1;
export const TICK_RATE_HZ = 60;

/** Deterministic Mulberry32 PRNG returning floats in [0, 1). */
export function makeMulberry32(seed) {
  let a = (Number(seed) >>> 0);
  return function rng() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sha256Prefixed(data) {
  const h = crypto.createHash('sha256').update(data).digest('hex');
  return `sha256:${h}`;
}

export async function loadUpstreamLogic(logicDir) {
  const base = path.resolve(logicDir);
  const game = await import(pathToFileURL(path.join(base, 'game.ts')).href);
  const constants = await import(pathToFileURL(path.join(base, 'constants.ts')).href);
  const autopilot = await import(pathToFileURL(path.join(base, 'autopilot.ts')).href);
  return { ...game, ...constants, autopilot };
}

export function encodeAction(action) {
  switch (action.type) {
    case 'hold': return 'H';
    case 'hardDrop': return 'HD';
    case 'softStep': return 'SD';
    case 'move': return action.dx < 0 ? 'L' : 'R';
    case 'rotate': return action.dir > 0 ? 'CW' : 'CCW';
    default:
      throw new Error(`Unsupported action type for encoding: ${action.type}`);
  }
}

export function decodeAction(token) {
  switch (token) {
    case 'H': return { type: 'hold' };
    case 'HD': return { type: 'hardDrop' };
    case 'SD': return { type: 'softStep' };
    case 'L': return { type: 'move', dx: -1 };
    case 'R': return { type: 'move', dx: 1 };
    case 'CW': return { type: 'rotate', dir: 1 };
    case 'CCW': return { type: 'rotate', dir: -1 };
    default:
      throw new Error(`Unsupported action token for decoding: ${token}`);
  }
}

export function canonicalStateSnapshot(state, piecesLocked) {
  return {
    status: state.status,
    score: state.score,
    lines: state.lines,
    level: state.level,
    pieces_locked: piecesLocked,
    hold: state.hold,
    next: state.next,
    board: state.board,
  };
}

export function computeHashes({ seed, agentId, actions, state, piecesLocked }) {
  const actionsSha256 = sha256Prefixed(JSON.stringify(actions));
  const stateSha256 = sha256Prefixed(JSON.stringify(canonicalStateSnapshot(state, piecesLocked)));
  const detPayload = JSON.stringify({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: seed,
    agent_id: agentId,
    actions_sha256: actionsSha256,
    state_sha256: stateSha256,
    final_score: state.score,
    lines: state.lines,
    level: state.level,
    pieces_locked: piecesLocked,
    status: state.status,
  });
  return {
    actions_sha256: actionsSha256,
    state_sha256: stateSha256,
    determinism_hash: sha256Prefixed(detPayload),
  };
}

export function replayActions(logic, seed, actions, startLevel = START_LEVEL) {
  const rng = makeMulberry32(seed);
  let state = logic.advanceGame(logic.initialState(startLevel), { type: 'start', startLevel }, rng);
  let piecesLocked = 0;
  let lineClears = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const tok of actions) {
    if (state.status !== 'running') break;
    const prevLines = state.lines;
    const action = decodeAction(tok);
    state = logic.advanceGame(state, action, rng);
    if (tok === 'HD') {
      piecesLocked++;
      const dl = state.lines - prevLines;
      if (dl >= 1 && dl <= 4) lineClears[dl]++;
    }
  }
  return { state, piecesLocked, lineClears };
}
