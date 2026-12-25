import crypto from "node:crypto";
import { computeClues, cluesEqual } from "./core/clues.mjs";
import { generatePuzzle, UNLIMITED_TIME_BUDGET_MS } from "./core/generator.mjs";
import { FILLED, UNKNOWN } from "./core/types.mjs";

export function sha256Hex(payload) {
  return "sha256:" + crypto.createHash("sha256").update(payload).digest("hex");
}

export function buildPuzzle(spec) {
  const gen = generatePuzzle({
    width: spec.width,
    height: spec.height,
    difficulty: spec.difficulty,
    seed: spec.seed,
    timeBudgetMs: UNLIMITED_TIME_BUDGET_MS,
    maxAttempts: spec.maxAttempts,
    allowDowngrade: false,
  });
  return gen;
}

export function replayActions(puzzle, actions) {
  const { width, height, solution, rowClues, colClues } = puzzle;
  const board = new Uint8Array(width * height);
  board.fill(UNKNOWN);

  let mistakes = 0;
  let cellsPainted = 0;
  let overlapPaints = 0;
  let invalidActions = 0;

  for (const act of actions) {
    if (typeof act !== "string") {
      invalidActions++;
      continue;
    }
    const parts = act.trim().split(/\s+/);
    const kind = parts[0];

    if (kind === "H" && parts.length === 4) {
      const r = Number(parts[1]);
      const c1 = Number(parts[2]);
      const c2 = Number(parts[3]);
      if (
        !Number.isInteger(r) || !Number.isInteger(c1) || !Number.isInteger(c2) ||
        r < 0 || r >= height || c1 < 0 || c2 >= width || c1 > c2
      ) {
        invalidActions++;
        continue;
      }
      for (let c = c1; c <= c2; c++) {
        const idx = r * width + c;
        if (solution[idx] !== 1) mistakes++;
        if (board[idx] === FILLED) overlapPaints++;
        board[idx] = FILLED;
        cellsPainted++;
      }
    } else if (kind === "V" && parts.length === 4) {
      const c = Number(parts[1]);
      const r1 = Number(parts[2]);
      const r2 = Number(parts[3]);
      if (
        !Number.isInteger(c) || !Number.isInteger(r1) || !Number.isInteger(r2) ||
        c < 0 || c >= width || r1 < 0 || r2 >= height || r1 > r2
      ) {
        invalidActions++;
        continue;
      }
      for (let r = r1; r <= r2; r++) {
        const idx = r * width + c;
        if (solution[idx] !== 1) mistakes++;
        if (board[idx] === FILLED) overlapPaints++;
        board[idx] = FILLED;
        cellsPainted++;
      }
    } else if (kind === "F" && parts.length === 3) {
      const r = Number(parts[1]);
      const c = Number(parts[2]);
      if (
        !Number.isInteger(r) || !Number.isInteger(c) ||
        r < 0 || r >= height || c < 0 || c >= width
      ) {
        invalidActions++;
        continue;
      }
      const idx = r * width + c;
      if (solution[idx] !== 1) mistakes++;
      if (board[idx] === FILLED) overlapPaints++;
      board[idx] = FILLED;
      cellsPainted++;
    } else {
      invalidActions++;
    }
  }

  let filledCorrect = 0;
  let totalFilled = 0;
  let exactSolutionMatch = true;
  for (let i = 0; i < width * height; i++) {
    const isSol = solution[i] === 1;
    const isBoard = board[i] === FILLED;
    if (isSol) totalFilled++;
    if (isSol && isBoard) filledCorrect++;
    if (isSol !== isBoard) exactSolutionMatch = false;
  }

  const boardBinary = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    boardBinary[i] = board[i] === FILLED ? 1 : 0;
  }
  const actualClues = computeClues(boardBinary, width, height);
  let cluesMatch = true;
  for (let r = 0; r < height; r++) {
    if (!cluesEqual(actualClues.rowClues[r], rowClues[r])) cluesMatch = false;
  }
  for (let c = 0; c < width; c++) {
    if (!cluesEqual(actualClues.colClues[c], colClues[c])) cluesMatch = false;
  }

  const solved = exactSolutionMatch && cluesMatch && mistakes === 0 && invalidActions === 0;
  const strokes = actions.length;
  const finalScore = solved ? 10000 - strokes : 0;

  const statePayload = JSON.stringify({
    width,
    height,
    board: Array.from(boardBinary).join(""),
    solved,
    mistakes,
    invalidActions,
    cluesMatch,
    exactSolutionMatch,
    filledCorrect,
    totalFilled,
    strokes,
    cellsPainted,
    overlapPaints,
  });

  const actionsSha = sha256Hex(JSON.stringify(actions));
  const stateSha = sha256Hex(statePayload);
  const determinismHash = sha256Hex(`${actionsSha}|${stateSha}|${finalScore}`);

  return {
    solved,
    final_score: finalScore,
    strokes,
    mistakes,
    invalid_actions: invalidActions,
    clues_match: cluesMatch,
    exact_solution_match: exactSolutionMatch,
    filled_correct: filledCorrect,
    total_filled: totalFilled,
    cells_painted: cellsPainted,
    overlap_paints: overlapPaints,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
    determinism_hash: determinismHash,
  };
}
