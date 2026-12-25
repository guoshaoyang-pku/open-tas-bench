import crypto from "node:crypto";
import { allCluesEqual, computeClues } from "./core/clues.mjs";
import { countSolutions, solveWithStats } from "./core/solver.mjs";

export function sha256Hex(payload) {
  return "sha256:" + crypto.createHash("sha256").update(payload).digest("hex");
}

export function buildPuzzle(spec) {
  const puzzle = {
    rows: spec.rows,
    cols: spec.cols,
    clues: {
      rows: spec.rowClues.map((r) => [...r]),
      cols: spec.colClues.map((c) => [...c]),
    },
  };
  const { solution } = solveWithStats(puzzle);
  const unique = solution ? countSolutions(puzzle, 2) === 1 : false;
  return { puzzle, solution, unique };
}

export function replayActions(built, actions) {
  const { puzzle, solution } = built;
  const { rows, cols, clues } = puzzle;
  const board = Array.from({ length: rows }, () => Array(cols).fill(false));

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
        r < 0 || r >= rows || c1 < 0 || c2 >= cols || c1 > c2
      ) {
        invalidActions++;
        continue;
      }
      for (let c = c1; c <= c2; c++) {
        if (!solution || !solution[r][c]) mistakes++;
        if (board[r][c]) overlapPaints++;
        board[r][c] = true;
        cellsPainted++;
      }
    } else if (kind === "V" && parts.length === 4) {
      const c = Number(parts[1]);
      const r1 = Number(parts[2]);
      const r2 = Number(parts[3]);
      if (
        !Number.isInteger(c) || !Number.isInteger(r1) || !Number.isInteger(r2) ||
        c < 0 || c >= cols || r1 < 0 || r2 >= rows || r1 > r2
      ) {
        invalidActions++;
        continue;
      }
      for (let r = r1; r <= r2; r++) {
        if (!solution || !solution[r][c]) mistakes++;
        if (board[r][c]) overlapPaints++;
        board[r][c] = true;
        cellsPainted++;
      }
    } else if (kind === "F" && parts.length === 3) {
      const r = Number(parts[1]);
      const c = Number(parts[2]);
      if (
        !Number.isInteger(r) || !Number.isInteger(c) ||
        r < 0 || r >= rows || c < 0 || c >= cols
      ) {
        invalidActions++;
        continue;
      }
      if (!solution || !solution[r][c]) mistakes++;
      if (board[r][c]) overlapPaints++;
      board[r][c] = true;
      cellsPainted++;
    } else {
      invalidActions++;
    }
  }

  let filledCorrect = 0;
  let totalFilled = 0;
  let exactSolutionMatch = Boolean(solution);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const isSol = Boolean(solution && solution[r][c]);
      const isBoard = board[r][c];
      if (isSol) totalFilled++;
      if (isSol && isBoard) filledCorrect++;
      if (isSol !== isBoard) exactSolutionMatch = false;
    }
  }

  const actualClues = computeClues(board);
  const cluesMatch = allCluesEqual(actualClues, clues);
  const solved = exactSolutionMatch && cluesMatch && mistakes === 0 && invalidActions === 0;
  const strokes = actions.length;
  const finalScore = solved ? 10000 - strokes : 0;

  const boardBits = board.map((row) => row.map((v) => (v ? "1" : "0")).join("")).join("");
  const statePayload = JSON.stringify({
    rows,
    cols,
    board: boardBits,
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
