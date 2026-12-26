import crypto from "node:crypto";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

export const UPSTREAM_REPO = "zWolfrost/mineswift";
export const UPSTREAM_URL = "https://github.com/zWolfrost/mineswift";
export const UPSTREAM_VERSION = "1.6.0";
export const UPSTREAM_COMMIT = "f1e7023fdb52ff66df9a36570e0a35c3cc39c7a9";
export const UPSTREAM_LICENSE = "MIT";

export const BOARD_SPECS = [
  { level_id: "ms_beg_9x9_m10_s101", tier: "beginner", rows: 9, cols: 9, mines: 10, rng_seed: 101 },
  { level_id: "ms_beg_9x9_m10_s202", tier: "beginner", rows: 9, cols: 9, mines: 10, rng_seed: 202 },
  { level_id: "ms_int_16x16_m40_s303", tier: "intermediate", rows: 16, cols: 16, mines: 40, rng_seed: 303 },
  { level_id: "ms_int_16x16_m40_s404", tier: "intermediate", rows: 16, cols: 16, mines: 40, rng_seed: 404 },
  { level_id: "ms_cus_10x10_m22_s505", tier: "custom_dense", rows: 10, cols: 10, mines: 22, rng_seed: 505 },
  { level_id: "ms_cus_12x18_m45_s606", tier: "custom_rect", rows: 12, cols: 18, mines: 45, rng_seed: 606 },
  { level_id: "ms_exp_16x30_m99_s707", tier: "expert", rows: 16, cols: 30, mines: 99, rng_seed: 707 },
  { level_id: "ms_exp_16x30_m99_s808", tier: "expert", rows: 16, cols: 30, mines: 99, rng_seed: 808 },
];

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

export function withSeededMathRandom(seed, fn) {
  const orig = Math.random;
  const rng = mulberry32(seed);
  Math.random = rng;
  try {
    return fn(rng);
  } finally {
    Math.random = orig;
  }
}

export function loadMinefield(mineswiftPath) {
  const resolved = mineswiftPath || path.join(__dirname, "vendor", "mineswift.js");
  return require(resolved);
}

export function createSeededBoard(spec, mineswiftPath) {
  const Minefield = loadMinefield(mineswiftPath);
  const firstMove = [Math.floor(spec.rows / 2), Math.floor(spec.cols / 2)];
  return withSeededMathRandom(spec.rng_seed, (rng) => {
    const field = new Minefield(spec.rows, spec.cols, { mines: spec.mines, rng });
    const mines = [];
    for (let r = 0; r < spec.rows; r++) {
      for (let c = 0; c < spec.cols; c++) {
        if (field[r][c].isMine) mines.push([r, c]);
      }
    }
    return {
      level_id: spec.level_id,
      tier: spec.tier,
      rows: spec.rows,
      cols: spec.cols,
      mines_count: spec.mines,
      rng_seed: spec.rng_seed,
      first_move: firstMove,
      mines,
    };
  });
}

export function instantiateField(board, mineswiftPath) {
  const Minefield = loadMinefield(mineswiftPath);
  return withSeededMathRandom(board.rng_seed, () => {
    return new Minefield(board.rows, board.cols, {
      mines: board.mines.map(([r, c]) => [r, c]),
    });
  });
}

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

export function canonicalStateString(field) {
  const lines = [];
  for (let r = 0; r < field.rows; r++) {
    let row = "";
    for (let c = 0; c < field.cols; c++) {
      const cell = field[r][c];
      if (cell.isOpen) {
        row += cell.isMine ? "X" : String(cell.mines);
      } else if (cell.isFlag) {
        row += "F";
      } else {
        row += ".";
      }
    }
    lines.push(row);
  }
  return lines.join("\n");
}

export function getBoardStats(field) {
  let openSafe = 0;
  let openMines = 0;
  let flagged = 0;
  let flaggedCorrect = 0;
  let totalMines = 0;
  let totalCells = field.rows * field.cols;
  for (let r = 0; r < field.rows; r++) {
    for (let c = 0; c < field.cols; c++) {
      const cell = field[r][c];
      if (cell.isMine) totalMines++;
      if (cell.isOpen) {
        if (cell.isMine) openMines++;
        else openSafe++;
      } else if (cell.isFlag) {
        flagged++;
        if (cell.isMine) flaggedCorrect++;
      }
    }
  }
  const safeTotal = totalCells - totalMines;
  const cleared = field.isCleared();
  const lost = field.isLost();
  return {
    totalCells,
    totalMines,
    safeTotal,
    openSafe,
    openMines,
    safeRemaining: safeTotal - openSafe,
    flagged,
    flaggedCorrect,
    wrongFlags: flagged - flaggedCorrect,
    cleared,
    lost,
    over: field.isOver(),
  };
}

export function replayBoard(board, actions, mineswiftPath) {
  return withSeededMathRandom(board.rng_seed, () => {
    const field = instantiateField(board, mineswiftPath);
    let openActions = 0;
    let flagActions = 0;
    let invalidActions = 0;
    let firstDone = false;

    for (const act of actions) {
      if (field.isOver()) {
        invalidActions++;
        continue;
      }
      const { type, row, col } = act;
      if (row < 0 || row >= board.rows || col < 0 || col >= board.cols) {
        invalidActions++;
        continue;
      }
      const cell = field[row][col];
      if (type === "flag") {
        if (!cell.isOpen && !cell.isFlag) {
          cell.isFlag = true;
          flagActions++;
        } else {
          invalidActions++;
        }
      } else if (type === "open") {
        if (!cell.isOpen && !cell.isFlag) {
          field.open([row, col], {
            firstMove: !firstDone,
            nearbyOpening: false,
            nearbyFlagging: false,
          });
          firstDone = true;
          openActions++;
        } else {
          invalidActions++;
        }
      } else {
        invalidActions++;
      }
    }

    const stats = getBoardStats(field);
    const stateStr = canonicalStateString(field) + `|cleared=${stats.cleared}|lost=${stats.lost}|open=${stats.openSafe}|flags=${stats.flagged}`;
    const actionsSha256 = sha256Hex(JSON.stringify(actions));
    const stateSha256 = sha256Hex(stateStr);
    return {
      ...stats,
      solved: stats.cleared,
      openActions,
      flagActions,
      invalidActions,
      actionsSha256,
      stateSha256,
    };
  });
}

export function computeDeterminismHash(levelId, rngSeed, actions, stateSha256) {
  return sha256Hex(`${levelId}|${rngSeed}|${JSON.stringify(actions)}|${stateSha256}`);
}
