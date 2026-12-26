import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SOLVER_PATH = path.join(__dirname, "upstream", "solver.js");
const SOLVER_SOURCE = fs.readFileSync(SOLVER_PATH, "utf8");

export const UPSTREAM_REPO = "MelodyLucien/starbattle";
export const UPSTREAM_URL = "https://github.com/MelodyLucien/starbattle";
export const COMMIT_SHA = "a8434038d21479af7983baa23f45834d7bc22cfa";
export const LICENSE = "MIT";

export function makeMulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createStarBattleContext(seed = 1, perfStep = 0.01) {
  let perfCounter = 0;
  const rng = makeMulberry32(seed);
  const mathShim = Object.create(Math, {
    random: { value: rng, enumerable: false, configurable: false },
  });
  const context = vm.createContext({
    Math: mathShim,
    performance: {
      now: () => {
        perfCounter += perfStep;
        return perfCounter;
      },
    },
    Map,
    Set,
    Array,
    Number,
    Object,
    Infinity,
  });
  vm.runInContext(SOLVER_SOURCE, context, { filename: "upstream/solver.js" });
  return context;
}

export function rowsToRegionMap(rows) {
  const N = rows.length;
  const map = new Map();
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      map.set(`${r},${c}`, rows[r][c]);
    }
  }
  return map;
}

export function sortStars(stars) {
  return stars
    .map(([r, c]) => [r, c])
    .sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]));
}

export function verifySolution(N, K, regionRows, stars, relaxed = false) {
  const expected = N * K;
  if (!Array.isArray(stars) || stars.length !== expected) {
    return { valid: false, reason: `expected ${expected} stars, got ${stars?.length}` };
  }
  const seen = new Set();
  const rowCounts = new Array(N).fill(0);
  const colCounts = new Array(N).fill(0);
  const regCounts = new Array(N).fill(0);
  const grid = Array.from({ length: N }, () => new Uint8Array(N));

  for (const [r, c] of stars) {
    if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r >= N || c < 0 || c >= N) {
      return { valid: false, reason: `out of bounds (${r},${c})` };
    }
    const key = `${r},${c}`;
    if (seen.has(key)) return { valid: false, reason: `duplicate star at (${r},${c})` };
    seen.add(key);
    grid[r][c] = 1;
    rowCounts[r]++;
    colCounts[c]++;
    const rid = regionRows[r][c];
    if (rid < 0 || rid >= N) return { valid: false, reason: `invalid region id ${rid}` };
    regCounts[rid]++;
  }

  for (let i = 0; i < N; i++) {
    if (rowCounts[i] !== K) return { valid: false, reason: `row ${i} has ${rowCounts[i]} != ${K}` };
    if (colCounts[i] !== K) return { valid: false, reason: `col ${i} has ${colCounts[i]} != ${K}` };
    if (regCounts[i] !== K) return { valid: false, reason: `region ${i} has ${regCounts[i]} != ${K}` };
  }

  for (const [r, c] of stars) {
    if (relaxed) {
      if (c + 1 < N && grid[r][c + 1]) return { valid: false, reason: `horizontal adj (${r},${c})` };
    } else {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < N && nc >= 0 && nc < N && grid[nr][nc]) {
            return { valid: false, reason: `adjacent stars (${r},${c}) and (${nr},${nc})` };
          }
        }
      }
    }
  }

  return { valid: true, reason: "ok" };
}

/**
 * Baseline solver: mirrors upstream solve(N, regions, K, relaxed, 1) row-order backtracking
 * using upstream combosK(N, K) with zero constraint propagation or MRV ordering.
 */
export function solveBaselineRowBacktrack(ctx, N, K, regionRows, { relaxed = false, maxNodes = 250000 } = {}) {
  const regions = rowsToRegionMap(regionRows);
  const rowCombos = ctx.combosK(N, K);
  const colCounts = new Int32Array(N);
  const regionCounts = new Int32Array(N);
  const stars = [];

  let nodesExpanded = 0;
  let comboChecks = 0;
  let budgetExceeded = false;
  let found = null;

  function backtrack(row) {
    if (found || budgetExceeded) return;
    nodesExpanded++;
    if (nodesExpanded > maxNodes) {
      budgetExceeded = true;
      return;
    }
    if (row === N) {
      found = sortStars(stars);
      return;
    }
    for (let ci = 0; ci < rowCombos.length; ci++) {
      const cols = rowCombos[ci];
      comboChecks++;
      let ok = true;
      const pendingReg = new Map();
      for (let k = 0; k < cols.length; k++) {
        const c = cols[k];
        if (colCounts[c] >= K) {
          ok = false;
          break;
        }
        if (!relaxed && row > 0) {
          for (let i = stars.length - 1; i >= 0; i--) {
            const [pr, pc] = stars[i];
            if (pr !== row - 1) break;
            if (Math.abs(c - pc) <= 1) {
              ok = false;
              break;
            }
          }
          if (!ok) break;
        }
        const rid = regions.get(`${row},${c}`);
        const nextCount = (pendingReg.get(rid) || 0) + 1;
        if (rid === undefined || regionCounts[rid] + nextCount > K) {
          ok = false;
          break;
        }
        pendingReg.set(rid, nextCount);
      }
      if (!ok) continue;

      for (let k = 0; k < cols.length; k++) {
        const c = cols[k];
        colCounts[c]++;
        const rid = regions.get(`${row},${c}`);
        regionCounts[rid]++;
        stars.push([row, c]);
      }
      backtrack(row + 1);
      for (let k = 0; k < K; k++) stars.pop();
      for (let k = 0; k < cols.length; k++) {
        const c = cols[k];
        colCounts[c]--;
        const rid = regions.get(`${row},${c}`);
        regionCounts[rid]--;
      }
      if (found || budgetExceeded) return;
    }
  }

  backtrack(0);

  return {
    solved: found !== null,
    status: found !== null ? "solved" : budgetExceeded ? "budget_exceeded" : "unsolved",
    solution: found,
    nodes_expanded: nodesExpanded,
    aux_steps: comboChecks,
    total_steps: nodesExpanded + comboChecks,
  };
}

/**
 * TAS solver: deterministic constraint propagation + MRV unit/cell backtracking.
 */
export function solveTasCpMrv(N, K, regionRows, { relaxed = false, maxNodes = 250000 } = {}) {
  const numCells = N * N;
  const cellReg = new Int32Array(numCells);
  const regionCells = Array.from({ length: N }, () => []);
  const units = [];

  for (let r = 0; r < N; r++) {
    const cells = [];
    for (let c = 0; c < N; c++) {
      const idx = r * N + c;
      const rid = regionRows[r][c];
      cellReg[idx] = rid;
      regionCells[rid].push(idx);
      cells.push(idx);
    }
    units.push({ kind: 1, id: r, cells }); // row
  }
  for (let c = 0; c < N; c++) {
    const cells = [];
    for (let r = 0; r < N; r++) cells.push(r * N + c);
    units.push({ kind: 2, id: c, cells }); // col
  }
  for (let rid = 0; rid < N; rid++) {
    units.push({ kind: 0, id: rid, cells: regionCells[rid] }); // region first in tie-break
  }

  const neighbors = Array.from({ length: numCells }, (_, idx) => {
    const r = Math.floor(idx / N);
    const c = idx % N;
    const out = [];
    if (relaxed) {
      if (c > 0) out.push(r * N + (c - 1));
      if (c + 1 < N) out.push(r * N + (c + 1));
    } else {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < N && nc >= 0 && nc < N) out.push(nr * N + nc);
        }
      }
    }
    return out;
  });

  // State: 0 = unknown, 1 = star, -1 = eliminated
  let nodesExpanded = 0;
  let propSteps = 0;
  let budgetExceeded = false;
  let found = null;

  function placeStar(state, idx) {
    if (state[idx] === 1) return true;
    if (state[idx] === -1) return false;
    state[idx] = 1;
    const nb = neighbors[idx];
    for (let i = 0; i < nb.length; i++) {
      const n = nb[i];
      if (state[n] === 1) return false;
      state[n] = -1;
    }
    return true;
  }

  function propagate(state) {
    let changed = true;
    while (changed) {
      changed = false;
      propSteps++;

      // 1. Unit quota checks, eliminations, forced placements
      for (let u = 0; u < units.length; u++) {
        const cells = units[u].cells;
        let stars = 0;
        let unk = 0;
        for (let i = 0; i < cells.length; i++) {
          const v = state[cells[i]];
          if (v === 1) stars++;
          else if (v === 0) unk++;
        }
        const rem = K - stars;
        if (rem < 0 || unk < rem) return false;
        if (rem === 0 && unk > 0) {
          for (let i = 0; i < cells.length; i++) {
            const idx = cells[i];
            if (state[idx] === 0) {
              state[idx] = -1;
              changed = true;
            }
          }
        } else if (rem === unk && unk > 0) {
          for (let i = 0; i < cells.length; i++) {
            const idx = cells[i];
            if (state[idx] === 0) {
              if (!placeStar(state, idx)) return false;
              changed = true;
            }
          }
        }
      }

      // 2. Line-region locking: if all unknowns of a region lie in one row/col,
      //    and that row/col needs the exact same remaining stars, eliminate outside.
      for (let rid = 0; rid < N; rid++) {
        const rcells = regionCells[rid];
        let stars = 0;
        let singleR = -1;
        let singleC = -1;
        let sameR = true;
        let sameC = true;
        let unk = 0;
        for (let i = 0; i < rcells.length; i++) {
          const idx = rcells[i];
          if (state[idx] === 1) stars++;
          else if (state[idx] === 0) {
            unk++;
            const r = Math.floor(idx / N);
            const c = idx % N;
            if (singleR === -1) {
              singleR = r;
              singleC = c;
            } else {
              if (r !== singleR) sameR = false;
              if (c !== singleC) sameC = false;
            }
          }
        }
        const rem = K - stars;
        if (rem > 0 && unk > 0 && sameR) {
          let rStars = 0;
          for (let c = 0; c < N; c++) if (state[singleR * N + c] === 1) rStars++;
          if (K - rStars === rem) {
            for (let c = 0; c < N; c++) {
              const idx = singleR * N + c;
              if (state[idx] === 0 && cellReg[idx] !== rid) {
                state[idx] = -1;
                changed = true;
              }
            }
          }
        }
        if (rem > 0 && unk > 0 && sameC) {
          let cStars = 0;
          for (let r = 0; r < N; r++) if (state[r * N + singleC] === 1) cStars++;
          if (K - cStars === rem) {
            for (let r = 0; r < N; r++) {
              const idx = r * N + singleC;
              if (state[idx] === 0 && cellReg[idx] !== rid) {
                state[idx] = -1;
                changed = true;
              }
            }
          }
        }
      }

      // 3. 2x2 exclusion (standard Star Battle): if 2x2 block of cells can hold at most 1 star,
      //    check if any row/col/region would have no valid placements in adjacent pairs.
      //    (Handled cleanly via simple greedy independent-set upper bound per unit below.)
      if (!relaxed && K >= 2) {
        for (let u = 0; u < units.length; u++) {
          const unit = units[u];
          if (unit.kind === 0) continue; // row/col 1D upper bound is exact
          const cells = unit.cells;
          let stars = 0;
          let maxExtra = 0;
          let prevPicked = -2;
          for (let i = 0; i < cells.length; i++) {
            const v = state[cells[i]];
            if (v === 1) {
              stars++;
            } else if (v === 0 && i > prevPicked + 1) {
              maxExtra++;
              prevPicked = i;
            }
          }
          if (stars + maxExtra < K) return false;
        }
      }
    }
    return true;
  }

  function extractStars(state) {
    const out = [];
    for (let idx = 0; idx < numCells; idx++) {
      if (state[idx] === 1) out.push([Math.floor(idx / N), idx % N]);
    }
    return sortStars(out);
  }

  function search(state) {
    if (found || budgetExceeded) return;
    nodesExpanded++;
    if (nodesExpanded > maxNodes) {
      budgetExceeded = true;
      return;
    }

    if (!propagate(state)) return;

    // Pick MRV unit (smallest unknown count among units with remaining stars > 0)
    let bestUnit = null;
    let bestUnk = Infinity;
    let bestKind = 9;
    let bestId = Infinity;
    let totalRemaining = 0;

    for (let u = 0; u < units.length; u++) {
      const unit = units[u];
      const cells = unit.cells;
      let stars = 0;
      let unk = 0;
      for (let i = 0; i < cells.length; i++) {
        const v = state[cells[i]];
        if (v === 1) stars++;
        else if (v === 0) unk++;
      }
      const rem = K - stars;
      if (rem > 0) {
        totalRemaining += rem;
        if (
          unk < bestUnk ||
          (unk === bestUnk && unit.kind < bestKind) ||
          (unk === bestUnk && unit.kind === bestKind && unit.id < bestId)
        ) {
          bestUnit = unit;
          bestUnk = unk;
          bestKind = unit.kind;
          bestId = unit.id;
        }
      }
    }

    if (totalRemaining === 0) {
      found = extractStars(state);
      return;
    }
    if (!bestUnit || bestUnk === 0) return;

    // Pick first unknown cell in MRV unit (deterministic index order)
    let branchIdx = -1;
    for (let i = 0; i < bestUnit.cells.length; i++) {
      const idx = bestUnit.cells[i];
      if (state[idx] === 0) {
        branchIdx = idx;
        break;
      }
    }
    if (branchIdx === -1) return;

    // Branch 1: place star
    const s1 = state.slice();
    if (placeStar(s1, branchIdx)) {
      search(s1);
    }
    if (found || budgetExceeded) return;

    // Branch 2: eliminate cell
    const s2 = state.slice();
    s2[branchIdx] = -1;
    search(s2);
  }

  search(new Int8Array(numCells));

  return {
    solved: found !== null,
    status: found !== null ? "solved" : budgetExceeded ? "budget_exceeded" : "unsolved",
    solution: found,
    nodes_expanded: nodesExpanded,
    aux_steps: propSteps,
    total_steps: nodesExpanded + propSteps,
  };
}
