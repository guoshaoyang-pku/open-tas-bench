import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

export const GAME_ID = "ext_js_gavq_kakuro";
export const COMMIT_SHA = "cb6866fab9e1";

let cachedUpstream = null;

export function loadUpstream(upstreamDir = process.env.KAKURO_UPSTREAM_DIR || "/dev/shm/kakuro_js_tas") {
  if (cachedUpstream && cachedUpstream.dir === upstreamDir) {
    return cachedUpstream;
  }
  const kakuroPath = path.join(upstreamDir, "kakuro.js");
  if (!fs.existsSync(kakuroPath)) {
    throw new Error(`Upstream kakuro.js not found at ${kakuroPath}`);
  }
  const source = fs.readFileSync(kakuroPath, "utf8");
  const context = vm.createContext({
    console: { log: () => {}, warn: () => {}, error: () => {} },
  });
  const wrapped = `${source}
globalThis.__kakuro = {
  EmptyCell, ValueCell, DownAcrossCell, DownCell, AcrossCell,
  drawRow, drawGrid, v, e, da, d, a,
  solveStep, solvePair, solveLine, solveRow, solveColumn, solveGrid, gridEquals,
};
`;
  vm.runInContext(wrapped, context, { filename: kakuroPath });
  cachedUpstream = { dir: upstreamDir, ...context.__kakuro };
  return cachedUpstream;
}

/**
 * Build a Kakuro puzzle from a ground-truth solution matrix where:
 *   0   = black/empty cell
 *   1-9 = playable value cell with that digit
 *
 * Clues (DownCell, AcrossCell, DownAcrossCell, EmptyCell) are derived directly
 * from the solution matrix so every puzzle is guaranteed 100% consistent.
 */
export function buildPuzzleFromSolution(solutionMatrix, upstream) {
  const { e, v, d, a, da } = upstream;
  const rows = solutionMatrix.length;
  const cols = solutionMatrix[0].length;
  const grid = [];

  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let c = 0; c < cols; c++) {
      if (solutionMatrix[r][c] > 0) {
        row.push(v());
      } else {
        let downSum = 0;
        let hasDown = false;
        for (let rr = r + 1; rr < rows && solutionMatrix[rr][c] > 0; rr++) {
          downSum += solutionMatrix[rr][c];
          hasDown = true;
        }
        let acrossSum = 0;
        let hasAcross = false;
        for (let cc = c + 1; cc < cols && solutionMatrix[r][cc] > 0; cc++) {
          acrossSum += solutionMatrix[r][cc];
          hasAcross = true;
        }
        if (hasDown && hasAcross) row.push(da(downSum, acrossSum));
        else if (hasDown) row.push(d(downSum));
        else if (hasAcross) row.push(a(acrossSum));
        else row.push(e());
      }
    }
    grid.push(row);
  }
  return grid;
}

export function cloneGrid(grid, upstream) {
  const { EmptyCell, ValueCell, DownAcrossCell, DownCell, AcrossCell } = upstream;
  return grid.map((row) =>
    row.map((cell) => {
      if (cell instanceof ValueCell) return new ValueCell(cell.values.slice());
      if (cell instanceof DownAcrossCell) return new DownAcrossCell(cell.down, cell.across);
      if (cell instanceof DownCell) return new DownCell(cell.down);
      if (cell instanceof AcrossCell) return new AcrossCell(cell.across);
      if (cell instanceof EmptyCell) return new EmptyCell();
      throw new Error(`Unknown cell type: ${cell}`);
    })
  );
}

/**
 * Extract all playable coordinates and all across/down runs from a grid.
 */
export function extractStructure(grid, upstream) {
  const { ValueCell, DownAcrossCell, DownCell, AcrossCell } = upstream;
  const rows = grid.length;
  const cols = grid[0].length;
  const valueCells = [];
  const runs = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = grid[r][c];
      if (cell instanceof ValueCell) {
        valueCells.push([r, c]);
      }
      if (cell instanceof AcrossCell || cell instanceof DownAcrossCell) {
        const coords = [];
        for (let cc = c + 1; cc < cols && grid[r][cc] instanceof ValueCell; cc++) {
          coords.push([r, cc]);
        }
        if (coords.length > 0) {
          runs.push({ dir: "across", target: cell.getAcross(), coords });
        }
      }
      if (cell instanceof DownCell || cell instanceof DownAcrossCell) {
        const coords = [];
        for (let rr = r + 1; rr < rows && grid[rr][c] instanceof ValueCell; rr++) {
          coords.push([rr, c]);
        }
        if (coords.length > 0) {
          runs.push({ dir: "down", target: cell.getDown(), coords });
        }
      }
    }
  }

  return { rows, cols, valueCells, runs };
}

/**
 * Replay an action list (strings of form "r,c=val") onto an empty puzzle grid
 * and evaluate correctness, completeness, and determinism hash.
 */
export function replayAndScore(grid, actions, upstream) {
  const structure = extractStructure(grid, upstream);
  const { rows, cols, valueCells, runs } = structure;
  const validSet = new Set(valueCells.map(([r, c]) => `${r},${c}`));
  const board = Array.from({ length: rows }, () => Array(cols).fill(0));

  for (const act of actions) {
    const m = /^(\d+),(\d+)=([1-9])$/.exec(act);
    if (!m) {
      throw new Error(`Invalid action format: ${act}`);
    }
    const r = Number(m[1]);
    const c = Number(m[2]);
    const val = Number(m[3]);
    if (!validSet.has(`${r},${c}`)) {
      throw new Error(`Action targets non-value cell: ${act}`);
    }
    board[r][c] = val;
  }

  let filledCells = 0;
  for (const [r, c] of valueCells) {
    if (board[r][c] >= 1 && board[r][c] <= 9) filledCells++;
  }

  let satisfiedRuns = 0;
  let validSoFar = true;
  for (const run of runs) {
    const vals = run.coords.map(([r, c]) => board[r][c]);
    const nonZero = vals.filter((x) => x > 0);
    if (new Set(nonZero).size !== nonZero.length) {
      validSoFar = false;
    }
    const sum = nonZero.reduce((acc, x) => acc + x, 0);
    if (nonZero.length === vals.length) {
      if (sum === run.target && new Set(vals).size === vals.length) {
        satisfiedRuns++;
      } else {
        validSoFar = false;
      }
    } else if (sum >= run.target) {
      validSoFar = false;
    }
  }

  const totalRuns = runs.length;
  const totalCells = valueCells.length;
  const solved = filledCells === totalCells && satisfiedRuns === totalRuns && validSoFar;

  // Canonical board digest
  const boardStr = valueCells.map(([r, c]) => board[r][c]).join(",");
  const hashPayload = JSON.stringify({
    game_id: GAME_ID,
    board: boardStr,
    actions,
    filledCells,
    totalCells,
    satisfiedRuns,
    totalRuns,
    solved,
  });
  const determinism_hash = "sha256:" + crypto.createHash("sha256").update(hashPayload).digest("hex");
  const actions_sha256 = "sha256:" + crypto.createHash("sha256").update(JSON.stringify(actions)).digest("hex");

  return {
    board,
    filledCells,
    totalCells,
    satisfiedRuns,
    totalRuns,
    validSoFar,
    solved,
    final_score: satisfiedRuns,
    determinism_hash,
    actions_sha256,
  };
}
