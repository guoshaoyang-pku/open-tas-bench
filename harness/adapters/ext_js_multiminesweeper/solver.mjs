import { Game, GameStatus, neighboursForGrid, createRng } from "./core/index.mjs";

export const CURATED_BOARDS = [
  {
    id: "beginner_plane_s1",
    preset: "beginner",
    config: { rows: 9, cols: 9, minesTotal: 30, maxMinesPerCell: 4, density: 0.7, topology: "plane", gridShape: "square", negativeMines: false, safeFirstClick: true, includeVertexNeighbors: true, seed: 1 },
  },
  {
    id: "intermediate_plane_s101",
    preset: "intermediate",
    config: { rows: 16, cols: 16, minesTotal: 60, maxMinesPerCell: 5, density: 0.6, topology: "plane", gridShape: "square", negativeMines: false, safeFirstClick: true, includeVertexNeighbors: true, seed: 101 },
  },
  {
    id: "hex_plane_s202",
    preset: "hex",
    config: { rows: 14, cols: 20, minesTotal: 120, maxMinesPerCell: 6, density: 0.6, topology: "plane", gridShape: "hex", negativeMines: false, safeFirstClick: true, includeVertexNeighbors: true, seed: 202 },
  },
  {
    id: "hard_plane_s303",
    preset: "hard",
    config: { rows: 16, cols: 30, minesTotal: 170, maxMinesPerCell: 6, density: 0.6, topology: "plane", gridShape: "square", negativeMines: false, safeFirstClick: true, includeVertexNeighbors: true, seed: 303 },
  },
  {
    id: "cylinder_s404",
    preset: "cylinder",
    config: { rows: 16, cols: 30, minesTotal: 170, maxMinesPerCell: 6, density: 0.6, topology: "cylinder", gridShape: "square", negativeMines: false, safeFirstClick: true, includeVertexNeighbors: true, seed: 404 },
  },
  {
    id: "torus_s505",
    preset: "torus",
    config: { rows: 16, cols: 30, minesTotal: 170, maxMinesPerCell: 6, density: 0.6, topology: "torus", gridShape: "square", negativeMines: false, safeFirstClick: true, includeVertexNeighbors: true, seed: 505 },
  },
  {
    id: "expert_plane_s606",
    preset: "expert",
    config: { rows: 16, cols: 30, minesTotal: 250, maxMinesPerCell: 6, density: 0.6, topology: "plane", gridShape: "square", negativeMines: false, safeFirstClick: true, includeVertexNeighbors: true, seed: 606 },
  },
  {
    id: "nightmare_plane_s707",
    preset: "nightmare",
    config: { rows: 20, cols: 35, minesTotal: 450, maxMinesPerCell: 6, density: 0.45, topology: "plane", gridShape: "square", negativeMines: false, safeFirstClick: true, includeVertexNeighbors: true, seed: 707 },
  },
];

export function buildNeighborTable(config) {
  const { rows, cols, topology, gridShape, seed, includeVertexNeighbors = true } = config;
  const n = rows * cols;
  const table = new Array(n);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const nbrs = neighboursForGrid(r, c, rows, cols, topology, gridShape, seed, includeVertexNeighbors);
      table[idx] = nbrs.map((p) => p.row * cols + p.col);
    }
  }
  return table;
}

function setMarkerExact(game, r, c, count, actions) {
  const cv = game.cellView(r, c);
  if (cv.opened || cv.markerCount === count) return;
  let guard = 0;
  while (game.cellView(r, c).markerCount !== count && guard < 16) {
    game.cycleMarker(r, c);
    guard++;
  }
  actions.push(["flag", r, c, count]);
}

function openCell(game, r, c, actions) {
  actions.push(["open", r, c]);
  return game.open(r, c);
}

/**
 * Fair baseline agent: single-cell deduction only + greedy local risk / seeded PRNG guess.
 */
export function runBaseline(config) {
  const game = new Game(config);
  const { rows, cols, seed } = config;
  const nbrTable = buildNeighborTable(config);
  const rng = createRng((seed ^ 0x5f3759df) | 0);
  const actions = [];
  const stats = {
    deduced_safe_moves: 0,
    deduced_flags: 0,
    guesses: 0,
    csp_moves: 0,
    subset_deductions: 0,
  };

  // First click at center (safeFirstClick guarantees depth-1 safe zone).
  openCell(game, Math.floor(rows / 2), Math.floor(cols / 2), actions);

  const maxSteps = rows * cols * 4;
  for (let step = 0; step < maxSteps && game.status === GameStatus.Playing; step++) {
    let progressed = false;

    for (let r = 0; r < rows && !progressed && game.status === GameStatus.Playing; r++) {
      for (let c = 0; c < cols && !progressed && game.status === GameStatus.Playing; c++) {
        const cv = game.cellView(r, c);
        if (!cv.opened || cv.hint === null) continue;
        const idx = r * cols + c;
        let markerSum = 0;
        const unmarked = [];
        for (const ni of nbrTable[idx]) {
          const nr = Math.floor(ni / cols);
          const nc = ni % cols;
          const ncv = game.cellView(nr, nc);
          if (!ncv.opened) {
            if (ncv.markerCount !== 0) markerSum += ncv.markerCount;
            else unmarked.push([nr, nc]);
          }
        }
        if (unmarked.length === 0) continue;
        const rem = cv.hint - markerSum;
        if (rem === 0) {
          const [ur, uc] = unmarked[0];
          openCell(game, ur, uc, actions);
          stats.deduced_safe_moves++;
          progressed = true;
        } else if (unmarked.length === 1 && rem > 0 && rem <= config.maxMinesPerCell) {
          const [ur, uc] = unmarked[0];
          setMarkerExact(game, ur, uc, rem, actions);
          stats.deduced_flags++;
          progressed = true;
        }
      }
    }

    if (progressed) continue;

    // Otherwise guess: compute naive local risk score for each unmarked unopened cell.
    const candidates = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cv = game.cellView(r, c);
        if (cv.opened || cv.markerCount !== 0) continue;
        const idx = r * cols + c;
        let maxLocalRisk = -1;
        let openedNeighbors = 0;
        for (const ni of nbrTable[idx]) {
          const nr = Math.floor(ni / cols);
          const nc = ni % cols;
          const ncv = game.cellView(nr, nc);
          if (ncv.opened && ncv.hint !== null) {
            openedNeighbors++;
            let ms = 0;
            let uc = 0;
            for (const nni of nbrTable[ni]) {
              const nnr = Math.floor(nni / cols);
              const nnc = nni % cols;
              const nncv = game.cellView(nnr, nnc);
              if (!nncv.opened) {
                if (nncv.markerCount !== 0) ms += nncv.markerCount;
                else uc++;
              }
            }
            if (uc > 0) {
              const avg = (ncv.hint - ms) / uc;
              if (avg > maxLocalRisk) maxLocalRisk = avg;
            }
          }
        }
        candidates.push({
          r,
          c,
          risk: openedNeighbors > 0 ? maxLocalRisk : 1.0,
          tie: rng(),
        });
      }
    }

    if (candidates.length === 0) break;
    candidates.sort((a, b) => a.risk - b.risk || a.tie - b.tie);
    const pick = candidates[0];
    openCell(game, pick.r, pick.c, actions);
    stats.guesses++;
  }

  return { game, actions, stats };
}

/**
 * Exact Constraint-Propagation + Pairwise Subset/Difference + Connected-Component
 * Backtracking (CSP) probability solver for Multi-Minesweeper.
 * Strictly fair: observes only game.cellView(r, c) and public config.
 */
export function runTasSolver(config, opts = {}) {
  const maxCspNodes = opts.maxCspNodes ?? 80000;
  const maxComponentVars = opts.maxComponentVars ?? 18;
  const game = new Game(config);
  const { rows, cols, maxMinesPerCell, minesTotal } = config;
  const totalCells = rows * cols;
  const nbrTable = buildNeighborTable(config);
  const actions = [];
  const stats = {
    deduced_safe_moves: 0,
    deduced_flags: 0,
    subset_deductions: 0,
    global_deductions: 0,
    csp_moves: 0,
    csp_flags: 0,
    csp_components_solved: 0,
    csp_components_capped: 0,
    guesses: 0,
  };

  // Persistent exact bounds per cell (only monotonically tightened).
  const lo = new Int8Array(totalCells);
  const hi = new Int8Array(totalCells);
  for (let i = 0; i < totalCells; i++) {
    lo[i] = 0;
    hi[i] = maxMinesPerCell;
  }

  // First click at center.
  openCell(game, Math.floor(rows / 2), Math.floor(cols / 2), actions);

  const syncOpenedBounds = () => {
    for (let i = 0; i < totalCells; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const cv = game.cellView(r, c);
      if (cv.opened) {
        lo[i] = 0;
        hi[i] = 0;
      } else if (cv.markerCount > 0) {
        lo[i] = cv.markerCount;
        hi[i] = cv.markerCount;
      }
    }
  };

  const buildEquations = () => {
    const eqMap = new Map();
    for (let i = 0; i < totalCells; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const cv = game.cellView(r, c);
      if (!cv.opened || cv.hint === null) continue;
      let rem = cv.hint;
      const vars = [];
      for (const ni of nbrTable[i]) {
        if (lo[ni] === hi[ni]) {
          rem -= lo[ni];
        } else {
          vars.push(ni);
        }
      }
      if (vars.length === 0) continue;
      vars.sort((a, b) => a - b);
      const key = vars.join(",");
      if (!eqMap.has(key)) {
        eqMap.set(key, { vars, target: rem });
      }
    }
    return Array.from(eqMap.values());
  };

  const propagateBounds = (equations) => {
    let changed = false;
    let iter = 0;
    while (iter < 12) {
      iter++;
      let iterChanged = false;

      // 1. Single-equation interval tightening.
      for (const eq of equations) {
        let sumLo = 0;
        let sumHi = 0;
        for (const v of eq.vars) {
          sumLo += lo[v];
          sumHi += hi[v];
        }
        for (const v of eq.vars) {
          const otherLo = sumLo - lo[v];
          const otherHi = sumHi - hi[v];
          const newLo = Math.max(lo[v], eq.target - otherHi);
          const newHi = Math.min(hi[v], eq.target - otherLo);
          if (newLo > lo[v] && newLo <= hi[v]) {
            lo[v] = newLo;
            sumLo = otherLo + newLo;
            iterChanged = true;
            changed = true;
          }
          if (newHi < hi[v] && newHi >= lo[v]) {
            hi[v] = newHi;
            sumHi = otherHi + newHi;
            iterChanged = true;
            changed = true;
          }
        }
      }

      // 2. Pairwise subset & extremal difference deduction.
      const eqSets = equations.map((eq) => new Set(eq.vars));
      // Map variable -> equations containing it so we only inspect overlapping pairs.
      const varToEqs = new Map();
      for (let ei = 0; ei < equations.length; ei++) {
        for (const v of equations[ei].vars) {
          let list = varToEqs.get(v);
          if (!list) {
            list = [];
            varToEqs.set(v, list);
          }
          list.push(ei);
        }
      }
      const seenPairs = new Set();
      for (let ei = 0; ei < equations.length; ei++) {
        const A = equations[ei];
        if (A.vars.length > 8) continue;
        const setA = eqSets[ei];
        for (const v of A.vars) {
          const peers = varToEqs.get(v);
          if (!peers) continue;
          for (const ej of peers) {
            if (ej <= ei) continue;
            const pairKey = ei * 10000 + ej;
            if (seenPairs.has(pairKey)) continue;
            seenPairs.add(pairKey);
            const B = equations[ej];
            if (B.vars.length > 8) continue;
            const setB = eqSets[ej];

            const aOnly = [];
            const bOnly = [];
            let aMin = 0, aMax = 0, bMin = 0, bMax = 0;
            for (const x of A.vars) {
              if (!setB.has(x)) {
                aOnly.push(x);
                aMin += lo[x];
                aMax += hi[x];
              }
            }
            for (const y of B.vars) {
              if (!setA.has(y)) {
                bOnly.push(y);
                bMin += lo[y];
                bMax += hi[y];
              }
            }
            if (aOnly.length === 0 && bOnly.length === 0) continue;

            // (sum bOnly) - (sum aOnly) = B.target - A.target
            const diff = B.target - A.target;
            const maxDiff = bMax - aMin;
            const minDiff = bMin - aMax;

            if (diff === maxDiff) {
              for (const y of bOnly) {
                if (lo[y] < hi[y]) {
                  lo[y] = hi[y];
                  iterChanged = true;
                  changed = true;
                  stats.subset_deductions++;
                }
              }
              for (const x of aOnly) {
                if (hi[x] > lo[x]) {
                  hi[x] = lo[x];
                  iterChanged = true;
                  changed = true;
                  stats.subset_deductions++;
                }
              }
            } else if (diff === minDiff) {
              for (const y of bOnly) {
                if (hi[y] > lo[y]) {
                  hi[y] = lo[y];
                  iterChanged = true;
                  changed = true;
                  stats.subset_deductions++;
                }
              }
              for (const x of aOnly) {
                if (lo[x] < hi[x]) {
                  lo[x] = hi[x];
                  iterChanged = true;
                  changed = true;
                  stats.subset_deductions++;
                }
              }
            } else if (aOnly.length === 0 && bOnly.length > 0) {
              // Strict subset A ⊂ B: sum(bOnly) = diff
              for (const y of bOnly) {
                const otherLo = bMin - lo[y];
                const otherHi = bMax - hi[y];
                const nLo = Math.max(lo[y], diff - otherHi);
                const nHi = Math.min(hi[y], diff - otherLo);
                if (nLo > lo[y] && nLo <= hi[y]) {
                  lo[y] = nLo;
                  bMin = otherLo + nLo;
                  iterChanged = true;
                  changed = true;
                  stats.subset_deductions++;
                }
                if (nHi < hi[y] && nHi >= lo[y]) {
                  hi[y] = nHi;
                  bMax = otherHi + nHi;
                  iterChanged = true;
                  changed = true;
                  stats.subset_deductions++;
                }
              }
            } else if (bOnly.length === 0 && aOnly.length > 0) {
              // Strict subset B ⊂ A: sum(aOnly) = -diff
              const targetA = -diff;
              for (const x of aOnly) {
                const otherLo = aMin - lo[x];
                const otherHi = aMax - hi[x];
                const nLo = Math.max(lo[x], targetA - otherHi);
                const nHi = Math.min(hi[x], targetA - otherLo);
                if (nLo > lo[x] && nLo <= hi[x]) {
                  lo[x] = nLo;
                  aMin = otherLo + nLo;
                  iterChanged = true;
                  changed = true;
                  stats.subset_deductions++;
                }
                if (nHi < hi[x] && nHi >= lo[x]) {
                  hi[x] = nHi;
                  aMax = otherHi + nHi;
                  iterChanged = true;
                  changed = true;
                  stats.subset_deductions++;
                }
              }
            }
          }
        }
      }

      if (!iterChanged) break;
    }
    return changed;
  };

  const applyGlobalConstraint = () => {
    let sumLo = 0;
    let sumHi = 0;
    const unknown = [];
    for (let i = 0; i < totalCells; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const cv = game.cellView(r, c);
      if (cv.opened) continue;
      sumLo += lo[i];
      sumHi += hi[i];
      if (lo[i] < hi[i]) unknown.push(i);
    }
    let changed = false;
    if (unknown.length > 0) {
      if (sumLo === minesTotal) {
        for (const i of unknown) {
          hi[i] = lo[i];
          changed = true;
          stats.global_deductions++;
        }
      } else if (sumHi === minesTotal) {
        for (const i of unknown) {
          lo[i] = hi[i];
          changed = true;
          stats.global_deductions++;
        }
      } else if (minesTotal - sumLo === 0) {
        for (const i of unknown) {
          hi[i] = lo[i];
          changed = true;
          stats.global_deductions++;
        }
      }
    }
    return changed;
  };

  const solveComponentsCSP = (equations) => {
    // Only include variables that are still undecided (lo < hi).
    const activeEqs = [];
    const varSet = new Set();
    for (const eq of equations) {
      let rem = eq.target;
      const vars = [];
      for (const v of eq.vars) {
        if (lo[v] === hi[v]) rem -= lo[v];
        else vars.push(v);
      }
      if (vars.length > 0) {
        activeEqs.push({ vars, target: rem });
        for (const v of vars) varSet.add(v);
      }
    }
    if (varSet.size === 0) return { safe: [], mines: [], probs: new Map() };

    const adjEqs = new Map();
    for (let ei = 0; ei < activeEqs.length; ei++) {
      for (const v of activeEqs[ei].vars) {
        let list = adjEqs.get(v);
        if (!list) {
          list = [];
          adjEqs.set(v, list);
        }
        list.push(ei);
      }
    }

    const visitedVars = new Set();
    const safe = [];
    const mines = [];
    const probs = new Map();

    for (const startVar of varSet) {
      if (visitedVars.has(startVar)) continue;
      // BFS to extract connected component of variables and equations.
      const compVars = [];
      const compEqSet = new Set();
      const q = [startVar];
      visitedVars.add(startVar);
      while (q.length > 0) {
        const v = q.shift();
        compVars.push(v);
        for (const ei of adjEqs.get(v) || []) {
          compEqSet.add(ei);
          for (const ov of activeEqs[ei].vars) {
            if (!visitedVars.has(ov)) {
              visitedVars.add(ov);
              q.push(ov);
            }
          }
        }
      }

      if (compVars.length > maxComponentVars) {
        stats.csp_components_capped++;
        continue;
      }

      // Map global var -> local index 0..m-1.
      const m = compVars.length;
      // Sort variables by degree descending for faster pruning.
      compVars.sort((a, b) => (adjEqs.get(b)?.length || 0) - (adjEqs.get(a)?.length || 0));
      const localIdx = new Map();
      for (let i = 0; i < m; i++) localIdx.set(compVars[i], i);

      const compEqs = Array.from(compEqSet).map((ei) => ({
        vars: activeEqs[ei].vars.map((v) => localIdx.get(v)),
        target: activeEqs[ei].target,
      }));
      const localEqAdj = Array.from({ length: m }, () => []);
      for (let k = 0; k < compEqs.length; k++) {
        for (const li of compEqs[k].vars) localEqAdj[li].push(k);
      }

      const lLo = compVars.map((v) => lo[v]);
      const lHi = compVars.map((v) => hi[v]);
      const eqRem = compEqs.map((e) => e.target);
      const eqMin = compEqs.map((e) => e.vars.reduce((s, li) => s + lLo[li], 0));
      const eqMax = compEqs.map((e) => e.vars.reduce((s, li) => s + lHi[li], 0));
      const assignment = new Int8Array(m);

      let totalSolutions = 0;
      let nodes = 0;
      let capped = false;
      const zeroCounts = new Float64Array(m);
      const minSeen = new Int8Array(m).fill(127);
      const maxSeen = new Int8Array(m).fill(-1);

      const dfs = (pos) => {
        if (capped) return;
        nodes++;
        if (nodes > maxCspNodes) {
          capped = true;
          return;
        }
        if (pos === m) {
          totalSolutions++;
          for (let i = 0; i < m; i++) {
            const val = assignment[i];
            if (val === 0) zeroCounts[i]++;
            if (val < minSeen[i]) minSeen[i] = val;
            if (val > maxSeen[i]) maxSeen[i] = val;
          }
          return;
        }

        const vLo = lLo[pos];
        const vHi = lHi[pos];
        const touched = localEqAdj[pos];

        for (let val = vLo; val <= vHi; val++) {
          assignment[pos] = val;
          let feasible = true;
          for (let t = 0; t < touched.length; t++) {
            const k = touched[t];
            eqRem[k] -= val;
            eqMin[k] -= vLo;
            eqMax[k] -= vHi;
            if (eqRem[k] < eqMin[k] || eqRem[k] > eqMax[k]) {
              feasible = false;
            }
          }
          if (feasible) dfs(pos + 1);
          for (let t = 0; t < touched.length; t++) {
            const k = touched[t];
            eqRem[k] += val;
            eqMin[k] += vLo;
            eqMax[k] += vHi;
          }
          if (capped) return;
        }
      };

      dfs(0);
      if (capped || totalSolutions === 0) {
        if (capped) stats.csp_components_capped++;
        continue;
      }

      stats.csp_components_solved++;
      for (let i = 0; i < m; i++) {
        const gv = compVars[i];
        const pMine = 1 - zeroCounts[i] / totalSolutions;
        probs.set(gv, pMine);
        if (zeroCounts[i] === totalSolutions) {
          safe.push(gv);
        } else if (zeroCounts[i] === 0) {
          mines.push({ idx: gv, minVal: minSeen[i], maxVal: maxSeen[i] });
        }
      }
    }

    return { safe, mines, probs };
  };

  const maxSteps = totalCells * 4;
  for (let step = 0; step < maxSteps && game.status === GameStatus.Playing; step++) {
    syncOpenedBounds();
    const equations = buildEquations();
    propagateBounds(equations);
    applyGlobalConstraint();

    // Flag any newly deduced exact mines first (keeps remainingMines & cellView exact).
    let flaggedAny = false;
    for (let i = 0; i < totalCells; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const cv = game.cellView(r, c);
      if (!cv.opened && lo[i] > 0 && lo[i] === hi[i] && cv.markerCount !== lo[i]) {
        setMarkerExact(game, r, c, lo[i], actions);
        stats.deduced_flags++;
        flaggedAny = true;
      }
    }
    if (flaggedAny) continue;

    // Open any guaranteed safe cell (hi === 0).
    let openedAny = false;
    for (let i = 0; i < totalCells; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const cv = game.cellView(r, c);
      if (!cv.opened && cv.markerCount === 0 && hi[i] === 0) {
        openCell(game, r, c, actions);
        stats.deduced_safe_moves++;
        openedAny = true;
        break;
      }
    }
    if (openedAny) continue;

    // Run exact connected-component CSP backtracking.
    const csp = solveComponentsCSP(equations);
    if (csp.mines.length > 0) {
      let updatedMine = false;
      for (const mInfo of csp.mines) {
        const i = mInfo.idx;
        if (mInfo.minVal > lo[i]) {
          lo[i] = mInfo.minVal;
          updatedMine = true;
        }
        if (mInfo.maxVal < hi[i]) {
          hi[i] = mInfo.maxVal;
          updatedMine = true;
        }
        if (lo[i] === hi[i]) {
          const r = Math.floor(i / cols);
          const c = i % cols;
          if (game.cellView(r, c).markerCount !== lo[i]) {
            setMarkerExact(game, r, c, lo[i], actions);
            stats.csp_flags++;
            updatedMine = true;
          }
        }
      }
      if (updatedMine && csp.safe.length === 0) continue;
    }

    if (csp.safe.length > 0) {
      const pickIdx = csp.safe[0];
      hi[pickIdx] = 0;
      const r = Math.floor(pickIdx / cols);
      const c = pickIdx % cols;
      openCell(game, r, c, actions);
      stats.csp_moves++;
      continue;
    }

    // No guaranteed safe cell exists — make the lowest-probability deterministic guess.
    let flaggedMineSum = 0;
    let flaggedCellCount = 0;
    const unflagged = [];
    for (let i = 0; i < totalCells; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const cv = game.cellView(r, c);
      if (cv.opened) continue;
      if (cv.markerCount > 0) {
        flaggedMineSum += cv.markerCount;
        flaggedCellCount++;
      } else {
        unflagged.push(i);
      }
    }
    if (unflagged.length === 0) break;

    const remMines = Math.max(0, minesTotal - flaggedMineSum);
    // Empirical average mines per occupied cell (clamped safely to [1, maxMinesPerCell]).
    const densityPrior = 1 + (config.density ?? 0.5) * (maxMinesPerCell - 1) * 0.5;
    const avgStack = flaggedCellCount >= 3
      ? Math.max(1, Math.min(maxMinesPerCell, flaggedMineSum / flaggedCellCount))
      : Math.max(1, Math.min(maxMinesPerCell, densityPrior));
    const bgProb = Math.min(1, remMines / (avgStack * Math.max(1, unflagged.length)));

    let bestIdx = unflagged[0];
    let bestProb = Infinity;
    let bestOpenAdj = -1;

    for (const i of unflagged) {
      let pMine;
      if (csp.probs.has(i)) {
        pMine = csp.probs.get(i);
      } else if (hi[i] === 0) {
        pMine = 0;
      } else if (lo[i] > 0) {
        pMine = 1;
      } else {
        // Check local equations touching i for a tight heuristic risk estimate.
        const r = Math.floor(i / cols);
        const c = i % cols;
        let maxLocal = -1;
        let hasEq = false;
        for (const ni of nbrTable[i]) {
          const nr = Math.floor(ni / cols);
          const nc = ni % cols;
          const ncv = game.cellView(nr, nc);
          if (ncv.opened && ncv.hint !== null) {
            hasEq = true;
            let rem = ncv.hint;
            let uc = 0;
            for (const nni of nbrTable[ni]) {
              if (lo[nni] === hi[nni]) rem -= lo[nni];
              else uc++;
            }
            if (uc > 0) {
              const est = Math.min(1, rem / (uc * Math.max(1, avgStack)));
              if (est > maxLocal) maxLocal = est;
            }
          }
        }
        pMine = hasEq && maxLocal >= 0 ? maxLocal : bgProb;
      }

      let openAdj = 0;
      for (const ni of nbrTable[i]) {
        const nr = Math.floor(ni / cols);
        const nc = ni % cols;
        if (game.cellView(nr, nc).opened) openAdj++;
      }

      if (
        pMine < bestProb - 1e-9 ||
        (Math.abs(pMine - bestProb) <= 1e-9 && openAdj > bestOpenAdj)
      ) {
        bestProb = pMine;
        bestIdx = i;
        bestOpenAdj = openAdj;
      }
    }

    openCell(game, Math.floor(bestIdx / cols), bestIdx % cols, actions);
    stats.guesses++;
  }

  return { game, actions, stats };
}
