import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const GAME_ID = 'ext_js_claude_nanogram';
export const UPSTREAM_REPO = 'https://github.com/pcowhill/claude-nanogram';
export const COMMIT_SHA = '74e7b7d2a822cabfdd8d1ddc65a057ae3e27b09f';
export const LICENSE = 'MIT';

const UPSTREAM_DIR = process.env.UPSTREAM_DIR || '/dev/shm/claude_nanogram_work/repo';

function toUrl(rel) {
  return pathToFileURL(path.join(UPSTREAM_DIR, rel)).href;
}

export async function loadUpstream() {
  const boardMod = await import(toUrl('src/game/board.ts'));
  const solverMod = await import(toUrl('src/core/logicalSolver.ts'));
  const encMod = await import(toUrl('src/core/encoding.ts'));
  const typesMod = await import(toUrl('src/core/types.ts'));
  const exactMod = await import(toUrl('src/core/exactSolver.ts'));
  return { boardMod, solverMod, encMod, typesMod, exactMod };
}

export function loadCuratedPuzzles() {
  const p = path.join(__dirname, 'puzzles.json');
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

export function sha256Hex(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex');
}

export function formatStroke(orientation, coord, start, end) {
  return `${orientation}:${coord}:${start}-${end}`;
}

export function parseStroke(stroke) {
  const m = /^(H|V):(\d+):(\d+)-(\d+)$/.exec(stroke);
  if (!m) throw new Error(`Invalid stroke action: ${stroke}`);
  const orientation = m[1];
  const coord = Number(m[2]);
  const start = Number(m[3]);
  const end = Number(m[4]);
  if (start > end) throw new Error(`Reversed stroke range: ${stroke}`);
  return { orientation, coord, start, end };
}

export function replayStrokes(upstream, puzzle, actions) {
  const { boardMod, encMod } = upstream;
  const { width, height, level } = puzzle;
  const clues = { rows: puzzle.rowClues, cols: puzzle.colClues };
  const solution = encMod.decodeSolution(puzzle.solution, width, height);

  let classicBoard = boardMod.createBoard(level, width, height, 'classic', 1);
  let threeLifeBoard = boardMod.createBoard(level, width, height, 'three-life', 1);

  let totalCellsMarked = 0;
  let overlapCells = 0;
  let mistakes = 0;

  for (const strokeStr of actions) {
    const { orientation, coord, start, end } = parseStroke(strokeStr);
    const changes = [];

    if (orientation === 'H') {
      if (coord < 0 || coord >= height || start < 0 || end >= width) {
        throw new Error(`Stroke out of bounds: ${strokeStr} for ${width}x${height}`);
      }
      for (let x = start; x <= end; x += 1) {
        const idx = coord * width + x;
        const from = classicBoard.marks[idx];
        if (from === boardMod.MARK_FILL) {
          overlapCells += 1;
        } else {
          totalCellsMarked += 1;
        }
        changes.push({ index: idx, from, to: boardMod.MARK_FILL });
        const outcome = boardMod.attemptThreeLifeMove(threeLifeBoard, solution, idx, 'fill');
        threeLifeBoard = outcome.board;
        if (outcome.kind === 'incorrect') mistakes += 1;
      }
    } else {
      if (coord < 0 || coord >= width || start < 0 || end >= height) {
        throw new Error(`Stroke out of bounds: ${strokeStr} for ${width}x${height}`);
      }
      for (let y = start; y <= end; y += 1) {
        const idx = y * width + coord;
        const from = classicBoard.marks[idx];
        if (from === boardMod.MARK_FILL) {
          overlapCells += 1;
        } else {
          totalCellsMarked += 1;
        }
        changes.push({ index: idx, from, to: boardMod.MARK_FILL });
        const outcome = boardMod.attemptThreeLifeMove(threeLifeBoard, solution, idx, 'fill');
        threeLifeBoard = outcome.board;
        if (outcome.kind === 'incorrect') mistakes += 1;
      }
    }

    classicBoard = boardMod.applyStroke(classicBoard, changes, 'mark');
  }

  const solvedClassic = boardMod.isSolved(classicBoard, solution);
  const solvedThreeLife = boardMod.isSolved(threeLifeBoard, solution);
  const submitFeedback = boardMod.evaluateSubmission(classicBoard, clues, solution);
  const progressCheck = boardMod.checkProgress(classicBoard, solution);
  const filledCount = boardMod.countFilled(classicBoard);

  const actionsJson = JSON.stringify(actions);
  const actionsSha = sha256Hex(actionsJson);
  const statePayload = JSON.stringify({
    level,
    width,
    height,
    marks: classicBoard.marks,
    solvedClassic,
    solvedThreeLife,
    livesLeft: threeLifeBoard.lives,
    mistakes,
    anyIncorrect: progressCheck.anyIncorrect,
    filledCount,
  });
  const stateSha = sha256Hex(statePayload);

  return {
    solved:
      solvedClassic &&
      solvedThreeLife &&
      submitFeedback.solved &&
      !progressCheck.anyIncorrect &&
      mistakes === 0,
    solvedClassic,
    solvedThreeLife,
    submitSolved: submitFeedback.solved,
    anyIncorrect: progressCheck.anyIncorrect,
    mistakes,
    livesLeft: threeLifeBoard.lives,
    filledCount,
    totalCellsMarked,
    overlapCells,
    strokes: actions.length,
    actionsSha256: actionsSha,
    stateSha256: stateSha,
  };
}
