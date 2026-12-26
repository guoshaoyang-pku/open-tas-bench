import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPSTREAM_SOLVER_PATH = path.join(__dirname, "upstream", "solver.js");
const UPSTREAM_SOLVER_CODE = fs.readFileSync(UPSTREAM_SOLVER_PATH, "utf8");

export const UPSTREAM_REPO = "g2384/tents-and-trees-puzzle-solver";
export const UPSTREAM_URL = "https://github.com/g2384/tents-and-trees-puzzle-solver";
export const COMMIT_SHA = "5bc0fb61bdf878e93dc1a13b93377bc4590ab929";
export const LICENSE = "MIT";

export function createSolverContext() {
  const sandbox = {};
  const ctx = vm.createContext(sandbox);
  vm.runInContext(
    `${UPSTREAM_SOLVER_CODE}\n` +
      `globalThis.__tt = {\n` +
      `  Cell, CellType, solve2,\n` +
      `  RemoveZeroColumnRow, excludeLand, PlaceExplicitTents, SetGrassAroundTent,\n` +
      `  PlaceTentNextToIsolatedTree, PlaceDeducedTents, ExcludeFullyFilledLine,\n` +
      `  ExcludeDiagonallyJointCell, ExcludeCornerCell, ExcludeImpossibleCell,\n` +
      `  RemoveAssociatedTreesAndTents, CopySetCells, DeepCopyMap, DeepCopyArray,\n` +
      `  checkIsValid, checkIsSolved\n` +
      `};\n`,
    ctx,
    { filename: "upstream/solver.js" }
  );
  return sandbox.__tt;
}

const ORTH_DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

const ADJ8_DIRS = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1],
];

function inBounds(r, c, rows, cols) {
  return r >= 0 && r < rows && c >= 0 && c < cols;
}

export function extractTrees(treeMap) {
  const trees = [];
  for (let r = 0; r < treeMap.length; r++) {
    for (let c = 0; c < treeMap[0].length; c++) {
      if (treeMap[r][c]) trees.push([r, c]);
    }
  }
  return trees;
}

/**
 * Checks whether there exists a perfect 1-to-1 matching between trees
 * and orthogonally adjacent tents using deterministic DFS augmenting paths.
 */
export function hasPerfectMatching(trees, tentCoords, rows, cols) {
  if (trees.length !== tentCoords.length) return false;
  const tentIndex = new Map();
  for (let i = 0; i < tentCoords.length; i++) {
    const [r, c] = tentCoords[i];
    tentIndex.set(r * cols + c, i);
  }
  const adj = trees.map(([tr, tc]) => {
    const list = [];
    for (const [dr, dc] of ORTH_DIRS) {
      const nr = tr + dr;
      const nc = tc + dc;
      if (inBounds(nr, nc, rows, cols)) {
        const ti = tentIndex.get(nr * cols + nc);
        if (ti !== undefined) list.push(ti);
      }
    }
    return list;
  });

  const matchTent = new Int32Array(tentCoords.length).fill(-1);
  let matched = 0;

  function dfs(tIdx, seen) {
    const neighbors = adj[tIdx];
    for (let k = 0; k < neighbors.length; k++) {
      const j = neighbors[k];
      if (seen[j]) continue;
      seen[j] = 1;
      if (matchTent[j] === -1 || dfs(matchTent[j], seen)) {
        matchTent[j] = tIdx;
        return true;
      }
    }
    return false;
  }

  for (let i = 0; i < trees.length; i++) {
    const seen = new Uint8Array(tentCoords.length);
    if (dfs(i, seen)) matched++;
    else return false;
  }
  return matched === trees.length;
}

/**
 * Independent verifier enforcing all Tents and Trees rules:
 *  - valid in-bounds unique coordinates, never on a tree
 *  - exact row and column hint counts
 *  - no two tents adjacent (orthogonally or diagonally)
 *  - perfect 1-to-1 orthogonal matching between trees and tents
 */
export function verifySolution(treeMap, topHints, leftHints, tentCoords) {
  const rows = leftHints.length;
  const cols = topHints.length;
  if (!Array.isArray(tentCoords)) {
    return { valid: false, reason: "tents_not_array" };
  }
  const trees = extractTrees(treeMap);
  if (tentCoords.length !== trees.length) {
    return {
      valid: false,
      reason: `tent_count_mismatch:${tentCoords.length}!=${trees.length}`,
    };
  }

  const rowCounts = new Int32Array(rows);
  const colCounts = new Int32Array(cols);
  const occupied = new Uint8Array(rows * cols);

  for (const coord of tentCoords) {
    if (!Array.isArray(coord) || coord.length !== 2) {
      return { valid: false, reason: "bad_coord_format" };
    }
    const [r, c] = coord;
    if (!Number.isInteger(r) || !Number.isInteger(c) || !inBounds(r, c, rows, cols)) {
      return { valid: false, reason: `out_of_bounds:${r},${c}` };
    }
    if (treeMap[r][c]) {
      return { valid: false, reason: `tent_on_tree:${r},${c}` };
    }
    const idx = r * cols + c;
    if (occupied[idx]) {
      return { valid: false, reason: `duplicate_tent:${r},${c}` };
    }
    for (const [dr, dc] of ADJ8_DIRS) {
      const nr = r + dr;
      const nc = c + dc;
      if (inBounds(nr, nc, rows, cols) && occupied[nr * cols + nc]) {
        return { valid: false, reason: `adjacent_tents:${r},${c}` };
      }
    }
    occupied[idx] = 1;
    rowCounts[r]++;
    colCounts[c]++;
  }

  for (let r = 0; r < rows; r++) {
    if (rowCounts[r] !== leftHints[r]) {
      return { valid: false, reason: `row_hint_mismatch:${r}` };
    }
  }
  for (let c = 0; c < cols; c++) {
    if (colCounts[c] !== topHints[c]) {
      return { valid: false, reason: `col_hint_mismatch:${c}` };
    }
  }
  if (!hasPerfectMatching(trees, tentCoords, rows, cols)) {
    return { valid: false, reason: "no_perfect_tree_tent_matching" };
  }
  return { valid: true, reason: "ok" };
}

function buildCellMap(tt, treeMap, rows, cols) {
  const tentMap = new Array(rows);
  for (let r = 0; r < rows; r++) {
    tentMap[r] = new Array(cols);
    for (let c = 0; c < cols; c++) {
      tentMap[r][c] = new tt.Cell(r, c);
      if (treeMap[r][c]) {
        tentMap[r][c].setType(tt.CellType.tree);
      }
    }
  }
  return tentMap;
}

function extractTentsFromGrid(grid, rows, cols) {
  const tents = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] === 1) tents.push([r, c]);
    }
  }
  return tents;
}

function gridFromCellMap(cellMap, rows, cols) {
  const g = new Array(rows);
  for (let r = 0; r < rows; r++) {
    g[r] = new Int8Array(cols);
    for (let c = 0; c < cols; c++) {
      const t = cellMap[r][c].type;
      // 0=unknown, 1=tent, 3=grass, 4=tree
      g[r][c] = t === 2 ? 0 : t;
    }
  }
  return g;
}

function isLocallyConsistent(grid, treeMap, topHints, leftHints) {
  const rows = leftHints.length;
  const cols = topHints.length;
  for (let r = 0; r < rows; r++) {
    let tents = 0;
    let unk = 0;
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] === 1) tents++;
      else if (grid[r][c] === 0) unk++;
    }
    if (tents > leftHints[r] || tents + unk < leftHints[r]) return false;
  }
  for (let c = 0; c < cols; c++) {
    let tents = 0;
    let unk = 0;
    for (let r = 0; r < rows; r++) {
      if (grid[r][c] === 1) tents++;
      else if (grid[r][c] === 0) unk++;
    }
    if (tents > topHints[c] || tents + unk < topHints[c]) return false;
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (treeMap[r][c]) {
        let hasCand = false;
        for (const [dr, dc] of ORTH_DIRS) {
          const nr = r + dr;
          const nc = c + dc;
          if (inBounds(nr, nc, rows, cols) && (grid[nr][nc] === 0 || grid[nr][nc] === 1)) {
            hasCand = true;
            break;
          }
        }
        if (!hasCand) return false;
      } else if (grid[r][c] === 1) {
        for (const [dr, dc] of ADJ8_DIRS) {
          const nr = r + dr;
          const nc = c + dc;
          if (inBounds(nr, nc, rows, cols) && grid[nr][nc] === 1) {
            return false;
          }
        }
      }
    }
  }
  return true;
}

/**
 * Simple local forced-cell propagation (returns false on contradiction).
 */
function propagateLocal(grid, treeMap, topHints, leftHints) {
  const rows = leftHints.length;
  const cols = topHints.length;
  let auxSteps = 0;
  let changed = true;

  function setGrass(r, c) {
    if (grid[r][c] === 0) {
      grid[r][c] = 3;
      auxSteps++;
      changed = true;
      return true;
    }
    return grid[r][c] !== 1;
  }

  function setTent(r, c) {
    if (grid[r][c] === 1) return true;
    if (grid[r][c] !== 0) return false;
    grid[r][c] = 1;
    auxSteps++;
    changed = true;
    for (const [dr, dc] of ADJ8_DIRS) {
      const nr = r + dr;
      const nc = c + dc;
      if (inBounds(nr, nc, rows, cols) && grid[nr][nc] === 1) return false;
      if (inBounds(nr, nc, rows, cols) && grid[nr][nc] === 0) {
        grid[nr][nc] = 3;
        auxSteps++;
      }
    }
    return true;
  }

  // Initial open-land rule: cells with no orthogonal tree must be grass
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] === 0) {
        let adjTree = false;
        for (const [dr, dc] of ORTH_DIRS) {
          const nr = r + dr;
          const nc = c + dc;
          if (inBounds(nr, nc, rows, cols) && treeMap[nr][nc]) {
            adjTree = true;
            break;
          }
        }
        if (!adjTree) {
          grid[r][c] = 3;
          auxSteps++;
        }
      }
    }
  }

  while (changed) {
    changed = false;
    for (let r = 0; r < rows; r++) {
      let tents = 0;
      const unks = [];
      for (let c = 0; c < cols; c++) {
        if (grid[r][c] === 1) tents++;
        else if (grid[r][c] === 0) unks.push(c);
      }
      if (tents > leftHints[r] || tents + unks.length < leftHints[r]) {
        return { ok: false, auxSteps };
      }
      if (tents === leftHints[r] && unks.length > 0) {
        for (const c of unks) setGrass(r, c);
      } else if (tents + unks.length === leftHints[r] && unks.length > 0) {
        for (const c of unks) {
          if (!setTent(r, c)) return { ok: false, auxSteps };
        }
      }
    }

    for (let c = 0; c < cols; c++) {
      let tents = 0;
      const unks = [];
      for (let r = 0; r < rows; r++) {
        if (grid[r][c] === 1) tents++;
        else if (grid[r][c] === 0) unks.push(r);
      }
      if (tents > topHints[c] || tents + unks.length < topHints[c]) {
        return { ok: false, auxSteps };
      }
      if (tents === topHints[c] && unks.length > 0) {
        for (const r of unks) setGrass(r, c);
      } else if (tents + unks.length === topHints[c] && unks.length > 0) {
        for (const r of unks) {
          if (!setTent(r, c)) return { ok: false, auxSteps };
        }
      }
    }
  }

  return { ok: isLocallyConsistent(grid, treeMap, topHints, leftHints), auxSteps };
}

/**
 * Baseline policy: local forced-cell deduction only (zero search, zero isolated-tree
 * or advanced upstream rules).
 */
export function solveBaselineLocalForced(treeMap, topHints, leftHints) {
  const rows = leftHints.length;
  const cols = topHints.length;
  const grid = new Array(rows);
  for (let r = 0; r < rows; r++) {
    grid[r] = new Int8Array(cols);
    for (let c = 0; c < cols; c++) {
      if (treeMap[r][c]) grid[r][c] = 4;
    }
  }
  const { ok, auxSteps } = propagateLocal(grid, treeMap, topHints, leftHints);
  const tents = extractTentsFromGrid(grid, rows, cols);
  let hasUnknown = false;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] === 0) {
        hasUnknown = true;
        break;
      }
    }
    if (hasUnknown) break;
  }

  if (!hasUnknown && ok) {
    const v = verifySolution(treeMap, topHints, leftHints, tents);
    if (v.valid) {
      return {
        solved: true,
        status: "solved",
        solution: tents,
        nodes_expanded: 1,
        aux_steps: auxSteps,
        total_steps: 1 + auxSteps,
        upstream_rules_fired: 0,
      };
    }
  }

  return {
    solved: false,
    status: ok ? "stalled_incomplete" : "contradiction",
    solution: null,
    nodes_expanded: 1,
    aux_steps: auxSteps,
    total_steps: 1 + auxSteps,
    upstream_rules_fired: 0,
  };
}

/**
 * Runs upstream g2384/tents-and-trees-puzzle-solver deductive pipeline to fixpoint.
 */
function runUpstreamPropagation(tt, treeMap, topHints, leftHints) {
  const rows = leftHints.length;
  const cols = topHints.length;
  const tentMap = buildCellMap(tt, treeMap, rows, cols);
  const [valid] = tt.checkIsValid(tentMap, topHints, leftHints);
  if (!valid) {
    return { ok: false, grid: null, rulesFired: 0 };
  }

  let rulesFired = 0;
  try {
    tt.RemoveZeroColumnRow(tentMap, topHints, leftHints);
    rulesFired++;
    const simplifiedMap = tt.DeepCopyMap(tentMap);
    const sTop = tt.DeepCopyArray(topHints);
    const sLeft = tt.DeepCopyArray(leftHints);

    for (let iter = 0; iter < 128; iter++) {
      tt.CopySetCells(simplifiedMap, tentMap);
      tt.RemoveAssociatedTreesAndTents(simplifiedMap, sTop, sLeft);

      if (tt.excludeLand(simplifiedMap)) {
        tt.CopySetCells(tentMap, simplifiedMap);
        rulesFired++;
        continue;
      }
      if (tt.PlaceExplicitTents(simplifiedMap, sTop, sLeft)) {
        tt.CopySetCells(tentMap, simplifiedMap);
        tt.SetGrassAroundTent(tentMap);
        rulesFired++;
        continue;
      }
      if (tt.PlaceTentNextToIsolatedTree(simplifiedMap)) {
        tt.CopySetCells(tentMap, simplifiedMap);
        tt.SetGrassAroundTent(tentMap);
        rulesFired++;
        continue;
      }
      if (tt.PlaceDeducedTents(simplifiedMap, sTop, sLeft)) {
        tt.CopySetCells(tentMap, simplifiedMap);
        tt.SetGrassAroundTent(tentMap);
        rulesFired++;
        continue;
      }
      if (tt.ExcludeFullyFilledLine(simplifiedMap, sTop, sLeft)) {
        tt.CopySetCells(tentMap, simplifiedMap);
        rulesFired++;
        continue;
      }
      if (tt.ExcludeDiagonallyJointCell(simplifiedMap, sTop, sLeft)) {
        tt.CopySetCells(tentMap, simplifiedMap);
        rulesFired++;
        continue;
      }
      if (tt.ExcludeCornerCell(simplifiedMap)) {
        tt.CopySetCells(tentMap, simplifiedMap);
        rulesFired++;
        continue;
      }
      if (tt.ExcludeImpossibleCell(simplifiedMap)) {
        tt.CopySetCells(tentMap, simplifiedMap);
        rulesFired++;
        continue;
      }
      break;
    }
  } catch {
    // Upstream solver throws if a cell conflicts during speculative propagation.
    return { ok: false, grid: null, rulesFired };
  }

  return { ok: true, grid: gridFromCellMap(tentMap, rows, cols), rulesFired };
}

function cloneGrid(grid) {
  return grid.map((row) => new Int8Array(row));
}

function countUnknowns(grid) {
  let n = 0;
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[0].length; c++) {
      if (grid[r][c] === 0) n++;
    }
  }
  return n;
}

/**
 * Picks the next branching cell using Minimum Remaining Values (most constrained
 * row/col or tree with fewest candidate tent cells).
 */
function pickMrvCell(grid, treeMap, topHints, leftHints) {
  const rows = leftHints.length;
  const cols = topHints.length;
  let best = null;
  let bestScore = Infinity;

  // Prefer trees with fewest candidate tent spots (binary choice on first cand)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!treeMap[r][c]) continue;
      let hasTent = false;
      const cands = [];
      for (const [dr, dc] of ORTH_DIRS) {
        const nr = r + dr;
        const nc = c + dc;
        if (!inBounds(nr, nc, rows, cols)) continue;
        if (grid[nr][nc] === 1) hasTent = true;
        else if (grid[nr][nc] === 0) cands.push([nr, nc]);
      }
      if (!hasTent && cands.length > 0 && cands.length < bestScore) {
        bestScore = cands.length;
        best = cands[0];
        if (bestScore === 1) return best;
      }
    }
  }

  // Fallback: most constrained row/col
  for (let r = 0; r < rows; r++) {
    const unks = [];
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] === 0) unks.push([r, c]);
    }
    if (unks.length > 0 && unks.length < bestScore) {
      bestScore = unks.length;
      best = unks[0];
    }
  }
  for (let c = 0; c < cols; c++) {
    const unks = [];
    for (let r = 0; r < rows; r++) {
      if (grid[r][c] === 0) unks.push([r, c]);
    }
    if (unks.length > 0 && unks.length < bestScore) {
      bestScore = unks.length;
      best = unks[0];
    }
  }
  return best;
}

/**
 * TAS policy: upstream g2384/tents-and-trees-puzzle-solver deductive propagation
 * pipeline followed by deterministic MRV backtracking with exact verification.
 */
export function solveTasUpstreamMrv(tt, treeMap, topHints, leftHints, options = {}) {
  const maxNodes = options.maxNodes ?? 200000;
  const rows = leftHints.length;
  const cols = topHints.length;

  let nodes = 0;
  let auxSteps = 0;
  let upstreamRulesFired = 0;
  let budgetExceeded = false;

  const up = runUpstreamPropagation(tt, treeMap, topHints, leftHints);
  upstreamRulesFired = up.rulesFired;
  let startGrid;
  if (up.ok && up.grid && isLocallyConsistent(up.grid, treeMap, topHints, leftHints)) {
    startGrid = up.grid;
  } else {
    startGrid = new Array(rows);
    for (let r = 0; r < rows; r++) {
      startGrid[r] = new Int8Array(cols);
      for (let c = 0; c < cols; c++) {
        if (treeMap[r][c]) startGrid[r][c] = 4;
      }
    }
  }

  function propagateWithIsolated(grid) {
    let totalAux = 0;
    let changed = true;
    while (changed) {
      changed = false;
      const p = propagateLocal(grid, treeMap, topHints, leftHints);
      totalAux += p.auxSteps;
      if (!p.ok) return { ok: false, auxSteps: totalAux };

      // Isolated tree rule: tree with no tent yet and only 1 candidate cell
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (!treeMap[r][c]) continue;
          let hasTent = false;
          const cands = [];
          for (const [dr, dc] of ORTH_DIRS) {
            const nr = r + dr;
            const nc = c + dc;
            if (!inBounds(nr, nc, rows, cols)) continue;
            if (grid[nr][nc] === 1) hasTent = true;
            else if (grid[nr][nc] === 0) cands.push([nr, nc]);
          }
          if (!hasTent && cands.length === 0) return { ok: false, auxSteps: totalAux };
          if (!hasTent && cands.length === 1) {
            const [tr, tc] = cands[0];
            grid[tr][tc] = 1;
            totalAux++;
            changed = true;
            for (const [dr, dc] of ADJ8_DIRS) {
              const nr = tr + dr;
              const nc = tc + dc;
              if (inBounds(nr, nc, rows, cols) && grid[nr][nc] === 1) {
                return { ok: false, auxSteps: totalAux };
              }
              if (inBounds(nr, nc, rows, cols) && grid[nr][nc] === 0) {
                grid[nr][nc] = 3;
                totalAux++;
              }
            }
          }
        }
      }
    }
    return { ok: true, auxSteps: totalAux };
  }

  function dfs(grid) {
    if (nodes >= maxNodes) {
      budgetExceeded = true;
      return null;
    }
    nodes++;
    const p = propagateWithIsolated(grid);
    auxSteps += p.auxSteps;
    if (!p.ok) return null;

    if (countUnknowns(grid) === 0) {
      const tents = extractTentsFromGrid(grid, rows, cols);
      const v = verifySolution(treeMap, topHints, leftHints, tents);
      if (v.valid) return tents;
      return null;
    }

    const cell = pickMrvCell(grid, treeMap, topHints, leftHints);
    if (!cell) return null;
    const [br, bc] = cell;

    // Try tent first
    const g1 = cloneGrid(grid);
    g1[br][bc] = 1;
    let adjConflict = false;
    for (const [dr, dc] of ADJ8_DIRS) {
      const nr = br + dr;
      const nc = bc + dc;
      if (inBounds(nr, nc, rows, cols) && g1[nr][nc] === 1) {
        adjConflict = true;
        break;
      }
      if (inBounds(nr, nc, rows, cols) && g1[nr][nc] === 0) {
        g1[nr][nc] = 3;
      }
    }
    if (!adjConflict) {
      const res1 = dfs(g1);
      if (res1) return res1;
    }

    if (nodes >= maxNodes) {
      budgetExceeded = true;
      return null;
    }

    // Try grass
    const g2 = cloneGrid(grid);
    g2[br][bc] = 3;
    return dfs(g2);
  }

  const solution = dfs(cloneGrid(startGrid));
  if (solution) {
    return {
      solved: true,
      status: "solved",
      solution,
      nodes_expanded: nodes,
      aux_steps: auxSteps,
      total_steps: nodes + auxSteps,
      upstream_rules_fired: upstreamRulesFired,
    };
  }
  return {
    solved: false,
    status: budgetExceeded ? "budget_exceeded" : "unsat",
    solution: null,
    nodes_expanded: nodes,
    aux_steps: auxSteps,
    total_steps: nodes + auxSteps,
    upstream_rules_fired: upstreamRulesFired,
  };
}
