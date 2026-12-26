import { Board, BoardCell } from "./vendor/lib/board/index.ts";
import {
  selectFilledImbalancedLine,
  selectLineThatIsEqualToOthers,
  selectThreeOrMoreIdenticalSequentialCells,
  selectUnfilledBalancedLine,
  selectMiddleCellBetweenTwoIdentical,
  selectNextCellAfterTwoIdentical,
} from "./vendor/lib/board-selectors/index.ts";

export const EMPTY = 0;
export const BLUE = 1;  // 'B'
export const RED = 2;   // 'R'

export function charToVal(ch) {
  if (ch === "B") return BLUE;
  if (ch === "R") return RED;
  return EMPTY;
}

export function valToChar(v) {
  if (v === BLUE) return "B";
  if (v === RED) return "R";
  return ".";
}

export function opp(v) {
  return v === BLUE ? RED : BLUE;
}

export function rowsToGrid(rows) {
  const n = rows.length;
  const grid = new Uint8Array(n * n);
  for (let r = 0; r < n; r++) {
    const row = rows[r];
    for (let c = 0; c < n; c++) {
      grid[r * n + c] = charToVal(row[c]);
    }
  }
  return grid;
}

export function gridToRows(grid, n) {
  const rows = [];
  for (let r = 0; r < n; r++) {
    let s = "";
    for (let c = 0; c < n; c++) {
      s += valToChar(grid[r * n + c]);
    }
    rows.push(s);
  }
  return rows;
}

export function gridToUpstreamBoard(grid, n) {
  const states = [];
  for (let r = 0; r < n; r++) {
    const row = [];
    for (let c = 0; c < n; c++) {
      const v = grid[r * n + c];
      row.push(v === BLUE ? "B" : v === RED ? "R" : "E");
    }
    states.push(row);
  }
  return Board.create(states);
}

/**
 * Authoritative upstream verification using lozinsky/binairo board-selectors.
 */
export function verifyWithUpstream(grid, n, initialRows) {
  const board = gridToUpstreamBoard(grid, n);
  const errors = [];

  // Check initial clues preserved
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const ch = initialRows[r][c];
      if (ch !== "." && valToChar(grid[r * n + c]) !== ch) {
        errors.push(`clue_mismatch@${r},${c}`);
      }
    }
  }

  // Check complete
  let emptyCount = 0;
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] === EMPTY) emptyCount++;
  }
  if (emptyCount > 0) {
    errors.push(`incomplete:${emptyCount}_empty`);
  }

  // Upstream rule checks
  const triplet = selectThreeOrMoreIdenticalSequentialCells(board);
  if (triplet !== undefined) {
    errors.push(`upstream:three-or-more-identical-sequential-cells(${triplet.orientation})`);
  }
  const imbalanced = selectFilledImbalancedLine(board);
  if (imbalanced !== undefined) {
    errors.push(`upstream:line-is-filled-and-imbalanced(${imbalanced.orientation})`);
  }
  const duplicate = selectLineThatIsEqualToOthers(board);
  if (duplicate !== undefined) {
    errors.push(`upstream:line-is-equal-to-others(${duplicate.orientation})`);
  }

  return {
    valid: errors.length === 0,
    emptyCount,
    errors,
    progress: board.progress,
    upstreamBoardValue: board.valueOf(),
  };
}

export function upstreamHintSummary(grid, n) {
  const board = gridToUpstreamBoard(grid, n);
  return {
    unfilledBalanced: selectUnfilledBalancedLine(board) !== undefined,
    middleBetweenTwo: selectMiddleCellBetweenTwoIdentical(board) !== undefined,
    nextAfterTwo: selectNextCellAfterTwoIdentical(board) !== undefined,
  };
}

/**
 * Fast partial consistency check (matches upstream Binairo rules):
 *  - No 3 consecutive identical filled cells in any row/col
 *  - No row/col has more than n/2 of BLUE or RED
 *  - No two completed rows (or completed cols) are identical
 */
export function isPartialValid(grid, n) {
  const half = n >> 1;
  // Rows
  for (let r = 0; r < n; r++) {
    const base = r * n;
    let cb = 0;
    let cr = 0;
    for (let c = 0; c < n; c++) {
      const v = grid[base + c];
      if (v === BLUE) cb++;
      else if (v === RED) cr++;
      if (v !== EMPTY && c >= 2 && grid[base + c - 1] === v && grid[base + c - 2] === v) {
        return false;
      }
    }
    if (cb > half || cr > half) return false;
  }
  // Cols
  for (let c = 0; c < n; c++) {
    let cb = 0;
    let cr = 0;
    for (let r = 0; r < n; r++) {
      const v = grid[r * n + c];
      if (v === BLUE) cb++;
      else if (v === RED) cr++;
      if (v !== EMPTY && r >= 2 && grid[(r - 1) * n + c] === v && grid[(r - 2) * n + c] === v) {
        return false;
      }
    }
    if (cb > half || cr > half) return false;
  }
  // Duplicate completed rows
  for (let r1 = 0; r1 < n; r1++) {
    const b1 = r1 * n;
    let full1 = true;
    for (let c = 0; c < n; c++) {
      if (grid[b1 + c] === EMPTY) { full1 = false; break; }
    }
    if (!full1) continue;
    for (let r2 = r1 + 1; r2 < n; r2++) {
      const b2 = r2 * n;
      let same = true;
      for (let c = 0; c < n; c++) {
        if (grid[b1 + c] !== grid[b2 + c]) { same = false; break; }
      }
      if (same) return false;
    }
  }
  // Duplicate completed cols
  for (let c1 = 0; c1 < n; c1++) {
    let full1 = true;
    for (let r = 0; r < n; r++) {
      if (grid[r * n + c1] === EMPTY) { full1 = false; break; }
    }
    if (!full1) continue;
    for (let c2 = c1 + 1; c2 < n; c2++) {
      let same = true;
      for (let r = 0; r < n; r++) {
        if (grid[r * n + c1] !== grid[r * n + c2]) { same = false; break; }
      }
      if (same) return false;
    }
  }
  return true;
}

export function isCellConsistent(grid, n, r, c) {
  const half = n >> 1;
  const v = grid[r * n + c];
  const base = r * n;
  // Row triplets touching c
  if (c >= 2 && grid[base + c - 2] === v && grid[base + c - 1] === v) return false;
  if (c >= 1 && c + 1 < n && grid[base + c - 1] === v && grid[base + c + 1] === v) return false;
  if (c + 2 < n && grid[base + c + 1] === v && grid[base + c + 2] === v) return false;
  // Col triplets touching r
  if (r >= 2 && grid[(r - 2) * n + c] === v && grid[(r - 1) * n + c] === v) return false;
  if (r >= 1 && r + 1 < n && grid[(r - 1) * n + c] === v && grid[(r + 1) * n + c] === v) return false;
  if (r + 2 < n && grid[(r + 1) * n + c] === v && grid[(r + 2) * n + c] === v) return false;

  // Row balance & duplicate check
  let rc = 0;
  let rFull = true;
  for (let j = 0; j < n; j++) {
    const u = grid[base + j];
    if (u === v) rc++;
    else if (u === EMPTY) rFull = false;
  }
  if (rc > half) return false;
  if (rFull) {
    for (let r2 = 0; r2 < n; r2++) {
      if (r2 === r) continue;
      const b2 = r2 * n;
      let same = true;
      for (let j = 0; j < n; j++) {
        if (grid[b2 + j] !== grid[base + j]) { same = false; break; }
      }
      if (same) return false;
    }
  }

  // Col balance & duplicate check
  let cc = 0;
  let cFull = true;
  for (let i = 0; i < n; i++) {
    const u = grid[i * n + c];
    if (u === v) cc++;
    else if (u === EMPTY) cFull = false;
  }
  if (cc > half) return false;
  if (cFull) {
    for (let c2 = 0; c2 < n; c2++) {
      if (c2 === c) continue;
      let same = true;
      for (let i = 0; i < n; i++) {
        if (grid[i * n + c2] !== grid[i * n + c]) { same = false; break; }
      }
      if (same) return false;
    }
  }

  return true;
}

export { Board, BoardCell };
