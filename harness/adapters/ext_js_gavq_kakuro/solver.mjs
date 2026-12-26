import { cloneGrid, extractStructure } from "./engine.mjs";

/**
 * Baseline agent: bounded chronological backtracking.
 * Assigns digits 1..9 in fixed row-major order without constraint propagation
 * beyond checking immediate run sum overflow and duplicate digits.
 * Stops cleanly once `maxNodes` search nodes are expanded.
 */
export function solveBaseline(grid, upstream, maxNodes = 400) {
  const { rows, cols, valueCells, runs } = extractStructure(grid, upstream);
  const cellIndex = new Map();
  valueCells.forEach(([r, c], i) => cellIndex.set(`${r},${c}`, i));

  const cellRuns = valueCells.map(() => []);
  runs.forEach((run, rIdx) => {
    run.coords.forEach(([r, c]) => {
      cellRuns[cellIndex.get(`${r},${c}`)].push(rIdx);
    });
  });

  const board = Array.from({ length: rows }, () => Array(cols).fill(0));
  let nodes = 0;
  let backtracks = 0;
  let found = false;
  let bestSnapshot = null;
  let bestSatisfied = -1;

  function countSatisfied() {
    let sat = 0;
    for (const run of runs) {
      const vals = run.coords.map(([r, c]) => board[r][c]);
      if (vals.every((x) => x > 0)) {
        const sum = vals.reduce((a, b) => a + b, 0);
        if (sum === run.target && new Set(vals).size === vals.length) sat++;
      }
    }
    return sat;
  }

  function isConsistent(idx, val) {
    const [r, c] = valueCells[idx];
    board[r][c] = val;
    let ok = true;
    for (const rIdx of cellRuns[idx]) {
      const run = runs[rIdx];
      let sum = 0;
      let filled = 0;
      const seen = new Set();
      for (const [rr, cc] of run.coords) {
        const v = board[rr][cc];
        if (v > 0) {
          if (seen.has(v)) {
            ok = false;
            break;
          }
          seen.add(v);
          sum += v;
          filled++;
        }
      }
      if (!ok) break;
      const remaining = run.coords.length - filled;
      if (remaining === 0) {
        if (sum !== run.target) {
          ok = false;
          break;
        }
      } else {
        if (sum + remaining > run.target || sum + 9 * remaining < run.target) {
          ok = false;
          break;
        }
      }
    }
    if (!ok) board[r][c] = 0;
    return ok;
  }

  function dfs(idx) {
    if (idx === valueCells.length) {
      found = true;
      return true;
    }
    if (nodes >= maxNodes) {
      return false;
    }
    const [r, c] = valueCells[idx];
    for (let val = 1; val <= 9; val++) {
      if (nodes >= maxNodes) break;
      nodes++;
      if (isConsistent(idx, val)) {
        const sat = countSatisfied();
        if (sat > bestSatisfied) {
          bestSatisfied = sat;
          bestSnapshot = board.map((row) => row.slice());
        }
        if (dfs(idx + 1)) return true;
        board[r][c] = 0;
        backtracks++;
      }
    }
    return false;
  }

  dfs(0);

  const finalBoard = found ? board : (bestSnapshot || board);
  const actions = [];
  for (const [r, c] of valueCells) {
    if (finalBoard[r][c] > 0) {
      actions.push(`${r},${c}=${finalBoard[r][c]}`);
    }
  }

  return {
    agent_id: "baseline",
    agent_tier: "baseline",
    agent_strategy: "bounded_chronological_backtrack",
    actions,
    nodes_expanded: nodes,
    backtracks,
    budget_exhausted: !found,
    propagation_passes: 0,
  };
}

/**
 * Propagate candidate sets using upstream `kakuro.js` `solveGrid` until fixed point.
 * Catches empty-domain exceptions caused when upstream `solveStep` returns `[]`
 * on an inconsistent branch and `transpose` produces `undefined` cells.
 */
function propagateUpstream(inputGrid, upstream) {
  const { ValueCell, solveGrid, gridEquals } = upstream;
  let cur = cloneGrid(inputGrid, upstream);
  let passes = 0;
  const maxPasses = 100;

  while (passes < maxPasses) {
    passes++;
    let next;
    try {
      next = solveGrid(cur);
    } catch {
      return { grid: cur, passes, consistent: false, solved: false };
    }
    if (!next || next.length !== cur.length) {
      return { grid: cur, passes, consistent: false, solved: false };
    }
    for (let r = 0; r < cur.length; r++) {
      if (!next[r] || next[r].length !== cur[r].length) {
        return { grid: cur, passes, consistent: false, solved: false };
      }
      for (let c = 0; c < cur[r].length; c++) {
        if (cur[r][c] instanceof ValueCell) {
          if (!(next[r][c] instanceof ValueCell) || next[r][c].values.length === 0) {
            return { grid: next, passes, consistent: false, solved: false };
          }
        }
      }
    }
    if (gridEquals(next, cur)) {
      cur = next;
      break;
    }
    cur = next;
  }

  let solved = true;
  for (let r = 0; r < cur.length; r++) {
    for (let c = 0; c < cur[r].length; c++) {
      if (cur[r][c] instanceof ValueCell && cur[r][c].values.length !== 1) {
        solved = false;
      }
    }
  }
  return { grid: cur, passes, consistent: true, solved };
}

/**
 * TAS solver agent: upstream `gavq/kakuro-js` fixed-point constraint propagation
 * (`solveGrid` / `gridEquals`) plus exact MRV backtracking if any cell remains ambiguous.
 */
export function solveTas(inputGrid, upstream) {
  const { ValueCell } = upstream;
  const { valueCells } = extractStructure(inputGrid, upstream);
  let totalPasses = 0;
  let nodes = 0;
  let backtracks = 0;
  const maxNodes = 20000;

  function search(grid) {
    const prop = propagateUpstream(grid, upstream);
    totalPasses += prop.passes;
    if (!prop.consistent) return null;
    if (prop.solved) return prop.grid;

    // Pick unassigned cell with Minimum Remaining Values (MRV), deterministic row-major tie-break
    let bestR = -1;
    let bestC = -1;
    let bestLen = 10;
    for (const [r, c] of valueCells) {
      const len = prop.grid[r][c].values.length;
      if (len > 1 && len < bestLen) {
        bestLen = len;
        bestR = r;
        bestC = c;
      }
    }
    if (bestR === -1) return prop.grid;

    const candidates = prop.grid[bestR][bestC].values.slice().sort((a, b) => a - b);
    for (const val of candidates) {
      if (nodes >= maxNodes) return null;
      nodes++;
      const branch = cloneGrid(prop.grid, upstream);
      branch[bestR][bestC] = new ValueCell([val]);
      const res = search(branch);
      if (res) return res;
      backtracks++;
    }
    return null;
  }

  const solvedGrid = search(inputGrid);
  const actions = [];
  if (solvedGrid) {
    for (const [r, c] of valueCells) {
      const cell = solvedGrid[r][c];
      if (cell instanceof ValueCell && cell.values.length === 1) {
        actions.push(`${r},${c}=${cell.values[0]}`);
      }
    }
  }

  return {
    agent_id: "tas_solver",
    agent_tier: "tas",
    agent_strategy: "upstream_kakuro_js_constraint_propagation_mrv",
    actions,
    nodes_expanded: nodes,
    backtracks,
    budget_exhausted: !solvedGrid,
    propagation_passes: totalPasses,
  };
}
