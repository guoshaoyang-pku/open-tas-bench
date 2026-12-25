import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WorkerStatus, isLineCorrectInGrid } from './upstream_worker_shim.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const GAME_ID = 'ext_js_handsomeone_nonogram';
export const UPSTREAM_REPO = 'https://github.com/HandsomeOne/Nonogram';
export const COMMIT_SHA = '8940df6f986665da7a8ac77f453b03aee30c6171';
export const LICENSE = 'MIT';

export function sha256Hex(value) {
  return 'sha256:' + crypto.createHash('sha256').update(value).digest('hex');
}

export function loadCuratedPuzzles() {
  const raw = fs.readFileSync(path.join(__dirname, 'puzzles.json'), 'utf8');
  return JSON.parse(raw);
}

export function parseStroke(action) {
  const m = /^([HV]):(\d+):(\d+)-(\d+)$/.exec(action);
  if (!m) throw new Error(`Invalid stroke action: ${action}`);
  const dir = m[1];
  const idx = Number(m[2]);
  const a = Number(m[3]);
  const b = Number(m[4]);
  if (a > b) throw new Error(`Reversed stroke range: ${action}`);
  return { dir, idx, a, b };
}

export function replayStrokes(puzzle, actions) {
  const height = puzzle.rows.length;
  const width = puzzle.cols.length;
  const grid = Array.from({ length: height }, () => new Array(width).fill(WorkerStatus.EMPTY));
  const hitCount = Array.from({ length: height }, () => new Array(width).fill(0));
  const hints = {
    row: puzzle.rows.map((r) => r.filter((v) => v > 0)),
    column: puzzle.cols.map((c) => c.filter((v) => v > 0)),
  };

  for (const action of actions) {
    const { dir, idx, a, b } = parseStroke(action);
    if (dir === 'H') {
      if (idx < 0 || idx >= height || a < 0 || b >= width) {
        throw new Error(`Out-of-bounds horizontal stroke: ${action} on ${height}x${width}`);
      }
      for (let x = a; x <= b; x += 1) {
        grid[idx][x] = WorkerStatus.FILLED;
        hitCount[idx][x] += 1;
      }
    } else {
      if (idx < 0 || idx >= width || a < 0 || b >= height) {
        throw new Error(`Out-of-bounds vertical stroke: ${action} on ${height}x${width}`);
      }
      for (let y = a; y <= b; y += 1) {
        grid[y][idx] = WorkerStatus.FILLED;
        hitCount[y][idx] += 1;
      }
    }
  }

  let filledCount = 0;
  let overlapCells = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (grid[y][x] === WorkerStatus.FILLED) filledCount += 1;
      if (hitCount[y][x] > 1) overlapCells += 1;
    }
  }

  let rowsCorrect = 0;
  let colsCorrect = 0;
  for (let y = 0; y < height; y += 1) {
    if (isLineCorrectInGrid(grid, hints, 'row', y)) rowsCorrect += 1;
  }
  for (let x = 0; x < width; x += 1) {
    if (isLineCorrectInGrid(grid, hints, 'column', x)) colsCorrect += 1;
  }

  const solved = rowsCorrect === height && colsCorrect === width;
  const actionsSha256 = sha256Hex(JSON.stringify(actions));
  const stateSha256 = sha256Hex(JSON.stringify({ grid, rowsCorrect, colsCorrect, solved }));

  return {
    strokes: actions.length,
    filledCount,
    overlapCells,
    rowsCorrect,
    colsCorrect,
    totalRows: height,
    totalCols: width,
    solved,
    actionsSha256,
    stateSha256,
    grid,
  };
}
