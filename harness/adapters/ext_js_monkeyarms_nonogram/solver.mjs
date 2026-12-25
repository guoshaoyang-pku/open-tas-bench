import { getUpstream } from './adapter.mjs';

/**
 * Baseline solver: delegates directly to upstream monkeyArms/nonogram Solver
 * (iterative human-style line-pass heuristics, no DP intersection or backtracking).
 */
export async function solveBaselineUpstream(puzzle) {
  const { Solver } = await getUpstream();
  const t0 = process.hrtime.bigint();
  const solver = new Solver(puzzle);
  const rawSolved = Boolean(solver.solve());
  const actions = [];
  let decidedCells = 0;

  for (let i = 0; i < puzzle.cells.length; i++) {
    const v = puzzle.cells[i].aiSolution;
    if (v === 0 || v === 1) decidedCells++;
    if (v === 1) actions.push(`F:${i}`);
  }

  const elapsedSec = Number(process.hrtime.bigint() - t0) / 1e9;
  return {
    agent_id: 'baseline_upstream_line_pass_v1',
    agent_tier: 'baseline',
    reported_solved: rawSolved,
    actions,
    decided_cells: decidedCells,
    total_cells: puzzle.cells.length,
    solver_nodes: 0,
    backtracks: 0,
    elapsed_sec: Number(elapsedSec.toFixed(6)),
  };
}

/**
 * Exact O(L * K) forward-backward DP line constraint propagator.
 * Line values: -1 = unknown, 0 = empty, 1 = filled.
 * Returns null on contradiction, or { changed, fixedCount } otherwise.
 */
function propagateLine(line, hints) {
  const L = line.length;
  const K = hints.length;

  // Special case: empty clue => all cells must be 0
  if (K === 0) {
    let changed = 0;
    for (let i = 0; i < L; i++) {
      if (line[i] === 1) return null;
      if (line[i] === -1) {
        line[i] = 0;
        changed++;
      }
    }
    return { changed };
  }

  // Prefix sums for O(1) range checks:
  // zeroPref[i] = count of known 0s in [0, i)
  // onePref[i]  = count of known 1s in [0, i)
  const zeroPref = new Int32Array(L + 1);
  const onePref = new Int32Array(L + 1);
  for (let i = 0; i < L; i++) {
    zeroPref[i + 1] = zeroPref[i] + (line[i] === 0 ? 1 : 0);
    onePref[i + 1] = onePref[i] + (line[i] === 1 ? 1 : 0);
  }

  // pref[k][i]: can first k clues fit in [0, i) with no uncovered 1s?
  // Indices: k in 0..K, i in 0..L
  const stride = L + 1;
  const pref = new Uint8Array((K + 1) * stride);
  pref[0] = 1;
  for (let i = 1; i <= L; i++) {
    pref[i] = onePref[i] === 0 ? 1 : 0;
  }

  for (let k = 1; k <= K; k++) {
    const len = hints[k - 1];
    const rowOff = k * stride;
    const prevOff = (k - 1) * stride;
    for (let i = 1; i <= L; i++) {
      // Option 1: cell i-1 is empty (0)
      if (line[i - 1] !== 1 && pref[rowOff + i - 1]) {
        pref[rowOff + i] = 1;
        continue;
      }
      // Option 2: clue k ends at i-1, occupying [i-len, i)
      const s = i - len;
      if (s >= 0 && zeroPref[i] - zeroPref[s] === 0) {
        if (k === 1) {
          if (onePref[s] === 0) pref[rowOff + i] = 1;
        } else if (s >= 1 && line[s - 1] !== 1 && pref[prevOff + s - 1]) {
          pref[rowOff + i] = 1;
        }
      }
    }
  }

  if (!pref[K * stride + L]) return null;

  // suff[k][i]: can clues k..K-1 fit in [i, L) with no uncovered 1s?
  // Indices: k in 0..K, i in 0..L
  const suff = new Uint8Array((K + 1) * stride);
  suff[K * stride + L] = 1;
  for (let i = L - 1; i >= 0; i--) {
    suff[K * stride + i] = onePref[L] - onePref[i] === 0 ? 1 : 0;
  }

  for (let k = K - 1; k >= 0; k--) {
    const len = hints[k];
    const rowOff = k * stride;
    const nextOff = (k + 1) * stride;
    for (let i = L - 1; i >= 0; i--) {
      // Option 1: cell i is empty (0)
      if (line[i] !== 1 && suff[rowOff + i + 1]) {
        suff[rowOff + i] = 1;
        continue;
      }
      // Option 2: clue k starts at i, occupying [i, i+len)
      const e = i + len;
      if (e <= L && zeroPref[e] - zeroPref[i] === 0) {
        if (k === K - 1) {
          if (onePref[L] - onePref[e] === 0) suff[rowOff + i] = 1;
        } else if (e < L && line[e] !== 1 && suff[nextOff + e + 1]) {
          suff[rowOff + i] = 1;
        }
      }
    }
  }

  // Difference arrays to mark cells that can be 1 or 0
  const fillDiff = new Int32Array(L + 1);
  const canEmpty = new Uint8Array(L);

  // Check where empty cells are valid:
  // A cell i can be empty if there exists k in 0..K such that
  // first k clues fit in [0, i) and clues k..K-1 fit in [i+1, L)
  for (let i = 0; i < L; i++) {
    if (line[i] === 1) continue;
    for (let k = 0; k <= K; k++) {
      if (pref[k * stride + i] && suff[k * stride + i + 1]) {
        canEmpty[i] = 1;
        break;
      }
    }
  }

  // Check valid placements of each clue k starting at s:
  for (let k = 0; k < K; k++) {
    const len = hints[k];
    const prevOff = k * stride;
    const nextOff = (k + 1) * stride;
    for (let s = 0; s + len <= L; s++) {
      const e = s + len;
      if (zeroPref[e] - zeroPref[s] !== 0) continue;
      const leftOk = k === 0
        ? onePref[s] === 0
        : (s >= 1 && line[s - 1] !== 1 && pref[prevOff + s - 1]);
      if (!leftOk) continue;
      const rightOk = k === K - 1
        ? onePref[L] - onePref[e] === 0
        : (e < L && line[e] !== 1 && suff[nextOff + e + 1]);
      if (!rightOk) continue;
      fillDiff[s]++;
      fillDiff[e]--;
    }
  }

  let changed = 0;
  let activeFill = 0;
  for (let i = 0; i < L; i++) {
    activeFill += fillDiff[i];
    const can1 = line[i] !== 0 && activeFill > 0;
    const can0 = line[i] !== 1 && canEmpty[i] === 1;
    if (!can0 && !can1) return null;
    if (line[i] === -1) {
      if (can1 && !can0) {
        line[i] = 1;
        changed++;
      } else if (can0 && !can1) {
        line[i] = 0;
        changed++;
      }
    }
  }
  return { changed };
}

/**
 * Exact deterministic TAS solver: DP line propagation + MRV backtracking.
 */
export function solveExactTas(puzzle, { maxNodes = 200000 } = {}) {
  const t0 = process.hrtime.bigint();
  const W = puzzle.width;
  const H = puzzle.height;
  const total = W * H;
  const rowHints = puzzle.rowHints;
  const colHints = puzzle.columnHints;

  const initGrid = new Int8Array(total);
  initGrid.fill(-1);

  let nodes = 0;
  let backtracks = 0;
  let maxDepth = 0;
  let propIters = 0;
  let budgetExceeded = false;

  const rowBuf = new Int8Array(W);
  const colBuf = new Int8Array(H);

  function propagate(grid) {
    const dirtyRow = new Uint8Array(H);
    const dirtyCol = new Uint8Array(W);
    dirtyRow.fill(1);
    dirtyCol.fill(1);

    let progressed = true;
    while (progressed) {
      progressed = false;
      for (let r = 0; r < H; r++) {
        if (!dirtyRow[r]) continue;
        dirtyRow[r] = 0;
        const base = r * W;
        for (let c = 0; c < W; c++) rowBuf[c] = grid[base + c];
        const res = propagateLine(rowBuf, rowHints[r]);
        propIters++;
        if (res === null) return false;
        if (res.changed > 0) {
          progressed = true;
          for (let c = 0; c < W; c++) {
            if (grid[base + c] !== rowBuf[c]) {
              grid[base + c] = rowBuf[c];
              dirtyCol[c] = 1;
            }
          }
        }
      }
      for (let c = 0; c < W; c++) {
        if (!dirtyCol[c]) continue;
        dirtyCol[c] = 0;
        for (let r = 0; r < H; r++) colBuf[r] = grid[r * W + c];
        const res = propagateLine(colBuf, colHints[c]);
        propIters++;
        if (res === null) return false;
        if (res.changed > 0) {
          progressed = true;
          for (let r = 0; r < H; r++) {
            const idx = r * W + c;
            if (grid[idx] !== colBuf[r]) {
              grid[idx] = colBuf[r];
              dirtyRow[r] = 1;
            }
          }
        }
      }
    }
    return true;
  }

  function pickBranchCell(grid) {
    // Choose undecided cell in the most constrained undecided row/col
    // (fewest undecided cells, tie-break by lowest cell index)
    const rowUndec = new Int32Array(H);
    const colUndec = new Int32Array(W);
    for (let r = 0; r < H; r++) {
      for (let c = 0; c < W; c++) {
        if (grid[r * W + c] === -1) {
          rowUndec[r]++;
          colUndec[c]++;
        }
      }
    }
    let bestIdx = -1;
    let bestScore = Infinity;
    for (let r = 0; r < H; r++) {
      for (let c = 0; c < W; c++) {
        const idx = r * W + c;
        if (grid[idx] !== -1) continue;
        const score = Math.min(rowUndec[r], colUndec[c]) * 10000 + rowUndec[r] + colUndec[c];
        if (score < bestScore) {
          bestScore = score;
          bestIdx = idx;
        }
      }
    }
    return bestIdx;
  }

  function search(grid, depth) {
    if (depth > maxDepth) maxDepth = depth;
    if (!propagate(grid)) return null;
    const branchIdx = pickBranchCell(grid);
    if (branchIdx === -1) return grid;

    if (nodes >= maxNodes) {
      budgetExceeded = true;
      return null;
    }
    nodes++;

    // Deterministic branch order: try filled (1) first, then empty (0)
    for (const val of [1, 0]) {
      const next = grid.slice();
      next[branchIdx] = val;
      const found = search(next, depth + 1);
      if (found) return found;
      if (budgetExceeded) return null;
      backtracks++;
    }
    return null;
  }

  const solvedGrid = search(initGrid, 0);
  const actions = [];
  if (solvedGrid) {
    for (let i = 0; i < total; i++) {
      if (solvedGrid[i] === 1) actions.push(`F:${i}`);
    }
  }
  const elapsedSec = Number(process.hrtime.bigint() - t0) / 1e9;
  return {
    agent_id: 'tas_line_prop_bt_v1',
    agent_tier: 'tas',
    reported_solved: Boolean(solvedGrid),
    budget_exceeded: budgetExceeded,
    actions,
    decided_cells: solvedGrid ? total : 0,
    total_cells: total,
    solver_nodes: nodes,
    backtracks,
    max_depth: maxDepth,
    prop_iterations: propIters,
    elapsed_sec: Number(elapsedSec.toFixed(6)),
  };
}
