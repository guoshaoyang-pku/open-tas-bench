"use strict";

const crypto = require("crypto");

// Matches upstream src/klotski.js:
// dirIdx: 0 = down (+row), 1 = right (+col), 2 = up (-row), 3 = left (-col)
const DIR_DELTA = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
const DIR_CHAR = ["D", "R", "U", "L"];

function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function cloneBlocks(blocks) {
  return blocks.map((b) => ({
    shape: [b.shape[0], b.shape[1]],
    row: b.row !== undefined ? b.row : b.position[0],
    col: b.col !== undefined ? b.col : b.position[1],
    directions: b.directions ? b.directions.slice() : null,
  }));
}

function buildGrid(blocks, rows, cols) {
  const grid = new Int8Array(rows * cols);
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const h = b.shape[0];
    const w = b.shape[1];
    for (let dr = 0; dr < h; dr++) {
      for (let dc = 0; dc < w; dc++) {
        const r = b.row + dr;
        const c = b.col + dc;
        if (r < 0 || r >= rows || c < 0 || c >= cols) {
          throw new Error(`Block ${i} out of bounds at (${r},${c})`);
        }
        if (grid[r * cols + c] !== 0) {
          throw new Error(`Block ${i} overlaps at (${r},${c})`);
        }
        grid[r * cols + c] = i + 1;
      }
    }
  }
  return grid;
}

function canMove(grid, blocks, blockIdx, dirIdx, rows, cols) {
  const b = blocks[blockIdx];
  if (b.directions && !b.directions.includes(dirIdx)) return false;
  const [dr, dc] = DIR_DELTA[dirIdx];
  const h = b.shape[0];
  const w = b.shape[1];
  const nr = b.row + dr;
  const nc = b.col + dc;
  if (nr < 0 || nr + h > rows || nc < 0 || nc + w > cols) return false;
  const id = blockIdx + 1;
  for (let r = nr; r < nr + h; r++) {
    for (let c = nc; c < nc + w; c++) {
      const val = grid[r * cols + c];
      if (val !== 0 && val !== id) return false;
    }
  }
  return true;
}

function applyMoveInPlace(grid, blocks, blockIdx, dirIdx, rows, cols) {
  const b = blocks[blockIdx];
  const id = blockIdx + 1;
  const h = b.shape[0];
  const w = b.shape[1];
  for (let dr = 0; dr < h; dr++) {
    for (let dc = 0; dc < w; dc++) {
      grid[(b.row + dr) * cols + (b.col + dc)] = 0;
    }
  }
  b.row += DIR_DELTA[dirIdx][0];
  b.col += DIR_DELTA[dirIdx][1];
  for (let dr = 0; dr < h; dr++) {
    for (let dc = 0; dc < w; dc++) {
      grid[(b.row + dr) * cols + (b.col + dc)] = id;
    }
  }
}

function isGoal(blocks, escapePoint) {
  return blocks[0].row === escapePoint[0] && blocks[0].col === escapePoint[1];
}

function shapeChar(shape) {
  if (shape[0] === 2 && shape[1] === 2) return "Q";
  if (shape[0] === 2 && shape[1] === 1) return "V";
  if (shape[0] === 1 && shape[1] === 2) return "H";
  if (shape[0] === 1 && shape[1] === 1) return "S";
  return `${shape[0]}x${shape[1]}`;
}

function canonicalKey(grid, blocks, rows, cols, useMirror = false) {
  let s1 = "";
  let s2 = "";
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const id = grid[r * cols + c];
      s1 += id === 0 ? "." : shapeChar(blocks[id - 1].shape);
      if (useMirror) {
        const mc = cols - 1 - c;
        const mid = grid[r * cols + mc];
        s2 += mid === 0 ? "." : shapeChar(blocks[mid - 1].shape);
      }
    }
  }
  if (!useMirror) return s1;
  return s1 < s2 ? s1 : s2;
}

function stateFingerprint(grid, blocks, rows, cols) {
  const parts = [];
  for (let i = 0; i < blocks.length; i++) {
    parts.push(`${i}:${blocks[i].row},${blocks[i].col}:${blocks[i].shape[0]}x${blocks[i].shape[1]}`);
  }
  return `${rows}x${cols}|` + parts.join(";") + "|" + Array.from(grid).join(",");
}

function replayAndVerify(level, moves) {
  const [rows, cols] = level.boardSize;
  const blocks = cloneBlocks(level.blocks);
  const grid = buildGrid(blocks, rows, cols);
  const actions = [];
  for (let step = 0; step < moves.length; step++) {
    const m = moves[step];
    if (!canMove(grid, blocks, m.blockIdx, m.dirIdx, rows, cols)) {
      throw new Error(
        `Illegal move at step ${step} on ${level.level_id}: block=${m.blockIdx}, dir=${m.dirIdx}`
      );
    }
    applyMoveInPlace(grid, blocks, m.blockIdx, m.dirIdx, rows, cols);
    actions.push(`b${m.blockIdx}:${DIR_CHAR[m.dirIdx]}`);
  }
  const solved = isGoal(blocks, level.escapePoint);
  const finalState = stateFingerprint(grid, blocks, rows, cols);
  return { solved, actions, finalState };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

module.exports = {
  DIR_DELTA,
  DIR_CHAR,
  sha256Hex,
  cloneBlocks,
  buildGrid,
  canMove,
  applyMoveInPlace,
  isGoal,
  canonicalKey,
  stateFingerprint,
  replayAndVerify,
  mulberry32,
};
