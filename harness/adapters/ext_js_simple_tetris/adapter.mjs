import crypto from "node:crypto";
import {
  AUTO_MOVE_DOWN_TIME_STEPS,
  DEFAULT_MATRIX_SIZE_X,
  DEFAULT_MATRIX_SIZE_Y,
  DEVELOPMENT_MATRIX_20_10,
  KEY_CODE_HARD_DROP,
  KEY_CODE_LEFT,
  KEY_CODE_RIGHT,
  KEY_CODE_ROTATE,
  TETRIMINO_LIST,
  TETRIMINO_ROTATIONS,
  TETRIMINO_SIZE_X,
  TETRIMINO_SIZE_Y,
  TIME_STEP_DURATION,
  createStore,
  gameLoopIteration,
  isNotCollidingSelector,
  matrixBlocksToRenderSelector,
} from "./core_bundle.mjs";

export const GAME_ID = "ext_js_simple_tetris";
export const UPSTREAM_REPO = "https://github.com/robertrypula/simple-tetris";
export const COMMIT_SHA = "64bda72bd826a8e64a60c53e0a238e64842fc344";
export const LEVEL_ID = "dev_matrix_500p";
export const TICK_RATE_HZ = Math.round(1000 / TIME_STEP_DURATION); // 25 Hz (40ms time step)
export const PIECE_HORIZON = 500;
export const SHAPE_NAMES = ["I", "J", "L", "O", "S", "T", "Z"];
export const SCORE_TABLE = [0, 40, 100, 300, 1200];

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
    seq[i] = Math.floor(rng() * TETRIMINO_LIST.length);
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

export function stampAndClear(blocks, sizeX, sizeY, tetrimino) {
  const next = blocks.slice();
  const shape = TETRIMINO_LIST[tetrimino.index][tetrimino.rotation];
  for (let y = 0; y < TETRIMINO_SIZE_Y; y++) {
    for (let x = 0; x < TETRIMINO_SIZE_X; x++) {
      if (shape[y * TETRIMINO_SIZE_X + x]) {
        const mx = tetrimino.x + x;
        const my = tetrimino.y + y;
        if (mx >= 0 && mx < sizeX && my >= 0 && my < sizeY) {
          next[my * sizeX + mx] = 1;
        }
      }
    }
  }
  let cleared = 0;
  const rows = [];
  for (let y = 0; y < sizeY; y++) {
    let full = true;
    const base = y * sizeX;
    for (let x = 0; x < sizeX; x++) {
      if (!next[base + x]) {
        full = false;
        break;
      }
    }
    if (full) {
      cleared++;
    } else {
      rows.push(next.slice(base, base + sizeX));
    }
  }
  if (cleared === 0) {
    return { blocks: next, cleared: 0 };
  }
  const result = new Array(sizeX * sizeY).fill(0);
  const startRow = sizeY - rows.length;
  for (let r = 0; r < rows.length; r++) {
    const destBase = (startRow + r) * sizeX;
    const row = rows[r];
    for (let x = 0; x < sizeX; x++) {
      result[destBase + x] = row[x];
    }
  }
  return { blocks: result, cleared };
}

export function replayActions(seed, actions) {
  const rng = mulberry32(seed);
  let store;
  let timeStep = 0;
  let score = 0;
  let piecesSpawned = 1;
  let piecesLocked = 0;
  let linesCleared = 0;
  const lineClearHist = { 1: 0, 2: 0, 3: 0, 4: 0 };
  let gameover = false;
  let stepsExecuted = 0;

  withSeededRandom(rng, () => {
    store = createStore({
      matrixSizeX: DEFAULT_MATRIX_SIZE_X,
      matrixSizeY: DEFAULT_MATRIX_SIZE_Y,
      time: 0,
    });

    if (!isNotCollidingSelector(0, 0)(store.getState())) {
      gameover = true;
      return;
    }

    for (let i = 0; i < actions.length; i++) {
      const tok = actions[i];
      stepsExecuted++;

      if (tok === "T") {
        const prevState = store.getState();
        const prevTet = { ...prevState.tetrimino };
        const prevBlocks = prevState.matrix.blocks.slice();
        const { sizeX, sizeY } = prevState.matrix;

        timeStep += 1;
        const willLock =
          timeStep >= prevTet.autoMoveDownAt &&
          !isNotCollidingSelector(0, 1)(prevState);

        gameLoopIteration(store, timeStep * TIME_STEP_DURATION);

        if (willLock) {
          // Adapter-layer completion of upstream "// TODO attach to matrix in 1.4.x"
          const { blocks: updatedBlocks, cleared } = stampAndClear(
            prevBlocks,
            sizeX,
            sizeY,
            prevTet
          );
          store.getState().matrix.blocks = updatedBlocks;
          piecesLocked++;
          if (cleared > 0) {
            linesCleared += cleared;
            lineClearHist[cleared] = (lineClearHist[cleared] || 0) + 1;
            score += SCORE_TABLE[cleared] || 0;
          }
          piecesSpawned++;
          if (!isNotCollidingSelector(0, 0)(store.getState())) {
            gameover = true;
            break;
          }
        }
      } else if (tok === "L") {
        gameLoopIteration(store, timeStep * TIME_STEP_DURATION, KEY_CODE_LEFT);
      } else if (tok === "R") {
        gameLoopIteration(store, timeStep * TIME_STEP_DURATION, KEY_CODE_RIGHT);
      } else if (tok === "U") {
        gameLoopIteration(store, timeStep * TIME_STEP_DURATION, KEY_CODE_ROTATE);
      } else if (tok === "H") {
        gameLoopIteration(store, timeStep * TIME_STEP_DURATION, KEY_CODE_HARD_DROP);
      } else {
        throw new Error(`Unknown action token: ${tok}`);
      }
    }
  });

  const finalBlocks = store.getState().matrix.blocks;
  const boardSummary = finalBlocks.map((c) => (c ? "1" : "0")).join("");
  const actionsJson = JSON.stringify(actions);
  const actionsSha256 =
    "sha256:" + crypto.createHash("sha256").update(actionsJson).digest("hex");
  const detPayload = JSON.stringify({
    game_id: GAME_ID,
    seed,
    score,
    piecesLocked,
    piecesSpawned,
    linesCleared,
    lineClearHist,
    gameover,
    timeStep,
    board: boardSummary,
    actionsSha256,
  });
  const determinismHash =
    "sha256:" + crypto.createHash("sha256").update(detPayload).digest("hex");

  return {
    state: store.getState(),
    score,
    timeStep,
    frames_or_moves: stepsExecuted,
    gameover,
    piecesSpawned,
    piecesLocked,
    linesCleared,
    lineClearHist,
    actions_sha256: actionsSha256,
    determinism_hash: determinismHash,
    board_width: DEFAULT_MATRIX_SIZE_X,
    board_height: DEFAULT_MATRIX_SIZE_Y,
  };
}

export {
  AUTO_MOVE_DOWN_TIME_STEPS,
  DEFAULT_MATRIX_SIZE_X,
  DEFAULT_MATRIX_SIZE_Y,
  DEVELOPMENT_MATRIX_20_10,
  TETRIMINO_LIST,
  TETRIMINO_ROTATIONS,
  TETRIMINO_SIZE_X,
  TETRIMINO_SIZE_Y,
  TIME_STEP_DURATION,
  matrixBlocksToRenderSelector,
};
