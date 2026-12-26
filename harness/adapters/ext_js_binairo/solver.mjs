import {
  EMPTY,
  BLUE,
  RED,
  opp,
  rowsToGrid,
  gridToRows,
  valToChar,
  isCellConsistent,
  isPartialValid,
  verifyWithUpstream,
} from "./engine.mjs";

export const DEFAULT_SEED = 0;

/**
 * Extract deterministic ordered move sequence (all initially empty cells filled).
 */
function buildActions(initialGrid, finalGrid, n, placedOrder) {
  if (placedOrder && placedOrder.length > 0) {
    return placedOrder;
  }
  const actions = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const idx = r * n + c;
      if (initialGrid[idx] === EMPTY && finalGrid[idx] !== EMPTY) {
        actions.push([r, c, valToChar(finalGrid[idx])]);
      }
    }
  }
  return actions;
}

/**
 * Weaker baseline: simple row-major backtracking with only immediate local
 * rule check (triplet avoidance + balance + completed-line duplicate check via
 * isCellConsistent) and NO constraint propagation fixpoint loop.
 */
export function solveBaselineLocalBT(rows, maxNodes = 25000) {
  const n = rows.length;
  const initialGrid = rowsToGrid(rows);
  const grid = new Uint8Array(initialGrid);
  let nodesExpanded = 0;
  let backtracks = 0;
  let budgetExceeded = false;

  const emptyCells = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (grid[r * n + c] === EMPTY) emptyCells.push([r, c]);
    }
  }

  function dfs(pos) {
    if (pos === emptyCells.length) {
      return true;
    }
    const [r, c] = emptyCells[pos];
    const idx = r * n + c;
    for (const v of [BLUE, RED]) {
      nodesExpanded++;
      if (nodesExpanded > maxNodes) {
        budgetExceeded = true;
        return false;
      }
      grid[idx] = v;
      if (isCellConsistent(grid, n, r, c)) {
        if (dfs(pos + 1)) return true;
        if (budgetExceeded) return false;
      }
      grid[idx] = EMPTY;
    }
    backtracks++;
    return false;
  }

  const found = isPartialValid(grid, n) ? dfs(0) : false;
  const verification = found
    ? verifyWithUpstream(grid, n, rows)
    : { valid: false, emptyCount: emptyCells.length, errors: [budgetExceeded ? "budget_exceeded" : "unsat"], progress: 0 };

  const solved = found && verification.valid;
  const status = solved ? "solved" : budgetExceeded ? "budget_exceeded" : "unsat";
  const placedOrder = solved
    ? emptyCells.map(([r, c]) => [r, c, valToChar(grid[r * n + c])])
    : [];

  return {
    agentId: "baseline_local_bt",
    status,
    solved,
    nodesExpanded,
    propSteps: 0,
    backtracks,
    ruleCounts: { triplet: 0, balance: 0, uniqueness: 0, mrvBranches: nodesExpanded },
    verification,
    finalRows: gridToRows(grid, n),
    actions: buildActions(initialGrid, grid, n, placedOrder),
    maxNodes,
  };
}

/**
 * Deterministic TAS constraint propagation:
 *   1. Triplet rules: XX. -> XX!X, .XX -> !XXX, X.X -> X!XX
 *   2. Row/col balance: if count(v) == n/2, fill all empty cells in line with opp(v)
 *   3. Line uniqueness: if an incomplete line has exactly 2 empty cells and matches
 *      a completed line on all filled cells, force the 2 empty cells to be opposite
 *      of the completed line.
 * Returns { ok: boolean, trail: number[] } where trail records modified cell indices.
 */
function propagate(grid, n, ruleCounts) {
  const half = n >> 1;
  const trail = [];

  function assign(r, c, v, rule) {
    const idx = r * n + c;
    const cur = grid[idx];
    if (cur === v) return true;
    if (cur !== EMPTY) return false;
    grid[idx] = v;
    if (!isCellConsistent(grid, n, r, c)) {
      grid[idx] = EMPTY;
      return false;
    }
    trail.push(idx);
    ruleCounts[rule]++;
    return true;
  }

  let changed = true;
  while (changed) {
    changed = false;

    // 1. Triplet rules (rows)
    for (let r = 0; r < n; r++) {
      const base = r * n;
      for (let c = 0; c <= n - 3; c++) {
        const a = grid[base + c];
        const b = grid[base + c + 1];
        const d = grid[base + c + 2];
        if (a !== EMPTY && a === b && d === EMPTY) {
          if (!assign(r, c + 2, opp(a), "triplet")) return { ok: false, trail };
          changed = true;
        } else if (b !== EMPTY && b === d && a === EMPTY) {
          if (!assign(r, c, opp(b), "triplet")) return { ok: false, trail };
          changed = true;
        } else if (a !== EMPTY && a === d && b === EMPTY) {
          if (!assign(r, c + 1, opp(a), "triplet")) return { ok: false, trail };
          changed = true;
        }
      }
    }
    // 1. Triplet rules (cols)
    for (let c = 0; c < n; c++) {
      for (let r = 0; r <= n - 3; r++) {
        const a = grid[r * n + c];
        const b = grid[(r + 1) * n + c];
        const d = grid[(r + 2) * n + c];
        if (a !== EMPTY && a === b && d === EMPTY) {
          if (!assign(r + 2, c, opp(a), "triplet")) return { ok: false, trail };
          changed = true;
        } else if (b !== EMPTY && b === d && a === EMPTY) {
          if (!assign(r, c, opp(b), "triplet")) return { ok: false, trail };
          changed = true;
        } else if (a !== EMPTY && a === d && b === EMPTY) {
          if (!assign(r + 1, c, opp(a), "triplet")) return { ok: false, trail };
          changed = true;
        }
      }
    }
    if (changed) continue;

    // 2. Balance rules (rows & cols)
    for (let r = 0; r < n; r++) {
      const base = r * n;
      let cb = 0, cr = 0;
      for (let c = 0; c < n; c++) {
        const v = grid[base + c];
        if (v === BLUE) cb++;
        else if (v === RED) cr++;
      }
      if (cb > half || cr > half) return { ok: false, trail };
      if (cb === half && cr < half) {
        for (let c = 0; c < n; c++) {
          if (grid[base + c] === EMPTY) {
            if (!assign(r, c, RED, "balance")) return { ok: false, trail };
            changed = true;
          }
        }
      } else if (cr === half && cb < half) {
        for (let c = 0; c < n; c++) {
          if (grid[base + c] === EMPTY) {
            if (!assign(r, c, BLUE, "balance")) return { ok: false, trail };
            changed = true;
          }
        }
      }
    }
    for (let c = 0; c < n; c++) {
      let cb = 0, cr = 0;
      for (let r = 0; r < n; r++) {
        const v = grid[r * n + c];
        if (v === BLUE) cb++;
        else if (v === RED) cr++;
      }
      if (cb > half || cr > half) return { ok: false, trail };
      if (cb === half && cr < half) {
        for (let r = 0; r < n; r++) {
          if (grid[r * n + c] === EMPTY) {
            if (!assign(r, c, RED, "balance")) return { ok: false, trail };
            changed = true;
          }
        }
      } else if (cr === half && cb < half) {
        for (let r = 0; r < n; r++) {
          if (grid[r * n + c] === EMPTY) {
            if (!assign(r, c, BLUE, "balance")) return { ok: false, trail };
            changed = true;
          }
        }
      }
    }
    if (changed) continue;

    // 3. Uniqueness rule (rows)
    const fullRows = [];
    for (let r = 0; r < n; r++) {
      let emptyCount = 0;
      for (let c = 0; c < n; c++) if (grid[r * n + c] === EMPTY) emptyCount++;
      if (emptyCount === 0) fullRows.push(r);
    }
    for (let r = 0; r < n; r++) {
      const empties = [];
      for (let c = 0; c < n; c++) if (grid[r * n + c] === EMPTY) empties.push(c);
      if (empties.length !== 2) continue;
      for (const fr of fullRows) {
        let match = true;
        for (let c = 0; c < n; c++) {
          const v = grid[r * n + c];
          if (v !== EMPTY && v !== grid[fr * n + c]) { match = false; break; }
        }
        if (match) {
          const [c1, c2] = empties;
          if (!assign(r, c1, opp(grid[fr * n + c1]), "uniqueness")) return { ok: false, trail };
          if (!assign(r, c2, opp(grid[fr * n + c2]), "uniqueness")) return { ok: false, trail };
          changed = true;
          break;
        }
      }
    }
    if (changed) continue;

    // 3. Uniqueness rule (cols)
    const fullCols = [];
    for (let c = 0; c < n; c++) {
      let emptyCount = 0;
      for (let r = 0; r < n; r++) if (grid[r * n + c] === EMPTY) emptyCount++;
      if (emptyCount === 0) fullCols.push(c);
    }
    for (let c = 0; c < n; c++) {
      const empties = [];
      for (let r = 0; r < n; r++) if (grid[r * n + c] === EMPTY) empties.push(r);
      if (empties.length !== 2) continue;
      for (const fc of fullCols) {
        let match = true;
        for (let r = 0; r < n; r++) {
          const v = grid[r * n + c];
          if (v !== EMPTY && v !== grid[r * n + fc]) { match = false; break; }
        }
        if (match) {
          const [r1, r2] = empties;
          if (!assign(r1, c, opp(grid[r1 * n + fc]), "uniqueness")) return { ok: false, trail };
          if (!assign(r2, c, opp(grid[r2 * n + fc]), "uniqueness")) return { ok: false, trail };
          changed = true;
          break;
        }
      }
    }
  }

  return { ok: true, trail };
}

function undoTrail(grid, trail) {
  for (let i = trail.length - 1; i >= 0; i--) {
    grid[trail[i]] = EMPTY;
  }
}

/**
 * Pick best empty cell by MRV:
 *   - Count how many values {BLUE, RED} are locally consistent.
 *   - Break ties by max filled cells in row + col (most constrained line),
 *     then row-major order.
 */
function pickMRVCell(grid, n) {
  let best = null;
  let bestDomain = 3;
  let bestScore = -1;
  const rowFill = new Int16Array(n);
  const colFill = new Int16Array(n);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (grid[r * n + c] !== EMPTY) {
        rowFill[r]++;
        colFill[c]++;
      }
    }
  }
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const idx = r * n + c;
      if (grid[idx] !== EMPTY) continue;
      let dom = 0;
      let firstVal = BLUE;
      for (const v of [BLUE, RED]) {
        grid[idx] = v;
        if (isCellConsistent(grid, n, r, c)) {
          if (dom === 0) firstVal = v;
          dom++;
        }
        grid[idx] = EMPTY;
      }
      if (dom === 0) return { r, c, dom: 0, vals: [] };
      const score = rowFill[r] + colFill[c];
      if (dom < bestDomain || (dom === bestDomain && score > bestScore)) {
        bestDomain = dom;
        bestScore = score;
        best = { r, c, dom, vals: dom === 1 ? [firstVal] : [BLUE, RED] };
        if (dom === 1) return best;
      }
    }
  }
  return best;
}

/**
 * Deterministic TAS solver: full constraint propagation fixpoint
 * (triplets + row/col balance + line uniqueness) + MRV backtracking.
 */
export function solveTasPropMRV(rows, maxNodes = 25000) {
  const n = rows.length;
  const initialGrid = rowsToGrid(rows);
  const grid = new Uint8Array(initialGrid);
  let nodesExpanded = 0;
  let backtracks = 0;
  let budgetExceeded = false;
  const ruleCounts = { triplet: 0, balance: 0, uniqueness: 0, mrvBranches: 0 };
  const moveLog = [];

  function search() {
    const prop = propagate(grid, n, ruleCounts);
    if (!prop.ok) {
      undoTrail(grid, prop.trail);
      return false;
    }
    const logLen = moveLog.length;
    for (const idx of prop.trail) {
      moveLog.push([Math.floor(idx / n), idx % n, valToChar(grid[idx])]);
    }

    const pick = pickMRVCell(grid, n);
    if (pick === null) {
      return true;
    }
    if (pick.dom === 0) {
      moveLog.length = logLen;
      undoTrail(grid, prop.trail);
      return false;
    }

    const idx = pick.r * n + pick.c;
    for (const v of pick.vals) {
      nodesExpanded++;
      ruleCounts.mrvBranches++;
      if (nodesExpanded > maxNodes) {
        budgetExceeded = true;
        moveLog.length = logLen;
        undoTrail(grid, prop.trail);
        return false;
      }
      grid[idx] = v;
      if (isCellConsistent(grid, n, pick.r, pick.c)) {
        moveLog.push([pick.r, pick.c, valToChar(v)]);
        if (search()) return true;
        moveLog.pop();
        if (budgetExceeded) {
          moveLog.length = logLen;
          undoTrail(grid, prop.trail);
          return false;
        }
      }
      grid[idx] = EMPTY;
    }

    backtracks++;
    moveLog.length = logLen;
    undoTrail(grid, prop.trail);
    return false;
  }

  const found = isPartialValid(grid, n) ? search() : false;
  const propSteps = ruleCounts.triplet + ruleCounts.balance + ruleCounts.uniqueness;
  const verification = found
    ? verifyWithUpstream(grid, n, rows)
    : { valid: false, emptyCount: grid.filter((x) => x === EMPTY).length, errors: [budgetExceeded ? "budget_exceeded" : "unsat"], progress: 0 };

  const solved = found && verification.valid;
  const status = solved ? "solved" : budgetExceeded ? "budget_exceeded" : "unsat";

  return {
    agentId: "tas_prop_mrv",
    status,
    solved,
    nodesExpanded,
    propSteps,
    backtracks,
    ruleCounts,
    verification,
    finalRows: gridToRows(grid, n),
    actions: solved ? moveLog : [],
    maxNodes,
  };
}

export const AGENTS = [
  { id: "baseline_local_bt", tier: "baseline", label: "Baseline Local-Rule Backtracking", solve: solveBaselineLocalBT },
  { id: "tas_prop_mrv", tier: "tas", label: "TAS Propagation (Triplet+Balance+Uniqueness) + MRV", solve: solveTasPropMRV },
];
