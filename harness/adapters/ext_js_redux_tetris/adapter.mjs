import crypto from "node:crypto";
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  HIGHLIGHT_COLOUR,
  initialState,
  moveDown,
  moveLeft,
  moveRight,
  reducer,
  rotate,
  tick,
} from "./core_bundle.mjs";

export const GAME_ID = "ext_js_redux_tetris";
export const UPSTREAM_REPO = "https://github.com/davidgtonge/redux-tetris";
export const COMMIT_SHA = "c55c6c84";
export const LEVEL_ID = "marathon_500p";
export const TICK_RATE_HZ = 60;
export const PIECE_HORIZON = 500;
export const SHAPE_NAMES = ["I", "J", "L", "O", "S", "T", "Z"];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function previewPieceSequence(seed, count) {
  const rng = mulberry32(seed);
  const seq = new Array(count);
  for (let i = 0; i < count; i++) {
    seq[i] = SHAPE_NAMES[Math.floor(rng() * SHAPE_NAMES.length)];
  }
  return seq;
}

export function withSeededRandom(rng, fn) {
  const orig = Math.random;
  Math.random = rng;
  try {
    return fn();
  } finally {
    Math.random = orig;
  }
}

export function actionFromToken(tok) {
  switch (tok) {
    case "T": return tick();
    case "L": return moveLeft();
    case "R": return moveRight();
    case "U": return rotate();
    case "D": return moveDown();
    default: throw new Error(`Unknown action token: ${tok}`);
  }
}

export function replayActions(seed, actions) {
  const rng = mulberry32(seed);
  let state = initialState;
  let piecesSpawned = 0;
  let linesCleared = 0;
  const lineClearHist = { 1: 0, 2: 0, 3: 0, 4: 0 };
  let prevScore = 0;
  let prevBlockEmpty = true;
  let prevHadHighlight = false;

  withSeededRandom(rng, () => {
    for (let i = 0; i < actions.length; i++) {
      const a = actionFromToken(actions[i]);
      const prevBoard = state.board;
      const hadHighlight = prevBoard.includes(HIGHLIGHT_COLOUR);
      const wasEmpty = state.block.shape.length === 0;
      const prevTickScore = state.score;

      state = reducer(state, a);

      const isEmpty = state.block.shape.length === 0;
      if (wasEmpty && !isEmpty) {
        piecesSpawned++;
      }
      if (actions[i] === "T" && state.counter % state.gamespeed === 0 && hadHighlight) {
        // Count cleared rows directly from score delta - 1 (slow tick adds +1)
        const bonus = state.score - prevTickScore - 1;
        if (bonus >= 25) {
          let k = 0;
          let v = 1;
          while (k < 4 && v * 25 <= bonus) {
            v *= 25;
            k++;
          }
          if (k > 0) {
            linesCleared += k;
            lineClearHist[k] = (lineClearHist[k] || 0) + 1;
          }
        }
      }
      prevScore = state.score;
      prevBlockEmpty = isEmpty;
      prevHadHighlight = hadHighlight;
      if (state.gameover) break;
    }
  });

  const actionsJson = JSON.stringify(actions);
  const actionsSha256 = "sha256:" + crypto.createHash("sha256").update(actionsJson).digest("hex");
  const boardSummary = state.board.map((c) => (c === 0 ? "0" : String(c)[0])).join("");
  const detPayload = JSON.stringify({
    game_id: GAME_ID,
    seed,
    score: state.score,
    counter: state.counter,
    gameover: state.gameover,
    piecesSpawned,
    linesCleared,
    lineClearHist,
    board: boardSummary,
    actionsSha256,
  });
  const determinismHash = "sha256:" + crypto.createHash("sha256").update(detPayload).digest("hex");

  return {
    state,
    score: state.score,
    counter: state.counter,
    frames_or_moves: actions.length,
    gameover: state.gameover,
    piecesSpawned,
    linesCleared,
    lineClearHist,
    actions_sha256: actionsSha256,
    determinism_hash: determinismHash,
    board_width: BOARD_WIDTH,
    board_height: BOARD_HEIGHT,
  };
}

export { BOARD_HEIGHT, BOARD_WIDTH, HIGHLIGHT_COLOUR, initialState, reducer };
