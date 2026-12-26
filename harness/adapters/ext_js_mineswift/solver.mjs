import { performance } from "node:perf_hooks";
import { instantiateField, withSeededMathRandom } from "./adapter.mjs";

function keyOf(r, c) {
  return r * 1000 + c;
}

function getNeighbors(rows, cols, r, c) {
  const res = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) res.push([nr, nc]);
    }
  }
  return res;
}

// Extract public clue constraints from the VISIBLE board only (never peeks at isMine!).
function extractConstraints(field) {
  const rows = field.rows;
  const cols = field.cols;
  const constraints = [];
  const varSet = new Set();

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = field[r][c];
      if (!cell.isOpen || cell.mines === 0) continue;
      const neighbors = getNeighbors(rows, cols, r, c);
      let flagged = 0;
      const unknowns = [];
      for (const [nr, nc] of neighbors) {
        const nb = field[nr][nc];
        if (nb.isFlag) flagged++;
        else if (!nb.isOpen) unknowns.push([nr, nc]);
      }
      const rem = cell.mines - flagged;
      if (unknowns.length > 0) {
        const vars = unknowns.map(([nr, nc]) => ({ r: nr, c: nc, k: keyOf(nr, nc) }));
        vars.sort((a, b) => a.r - b.r || a.c - b.c);
        for (const v of vars) varSet.add(v.k);
        constraints.push({ vars, rem });
      }
    }
  }
  return { constraints, varSet };
}

function collectClosedUnflagged(field) {
  const closed = [];
  let flagged = 0;
  for (let r = 0; r < field.rows; r++) {
    for (let c = 0; c < field.cols; c++) {
      const cell = field[r][c];
      if (cell.isFlag) flagged++;
      else if (!cell.isOpen) closed.push([r, c]);
    }
  }
  return { closed, flagged };
}

// Fast local 1-step safe/flag deduction (used by baseline and as Step 1 in TAS solver).
function findLocal1Step(field) {
  const safeSet = new Map();
  const flagSet = new Map();
  const rows = field.rows;
  const cols = field.cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = field[r][c];
      if (!cell.isOpen || cell.mines === 0) continue;
      const neighbors = getNeighbors(rows, cols, r, c);
      let flagged = 0;
      const unknowns = [];
      for (const [nr, nc] of neighbors) {
        const nb = field[nr][nc];
        if (nb.isFlag) flagged++;
        else if (!nb.isOpen) unknowns.push([nr, nc]);
      }
      if (unknowns.length === 0) continue;
      const rem = cell.mines - flagged;
      if (rem === 0) {
        for (const [nr, nc] of unknowns) safeSet.set(keyOf(nr, nc), [nr, nc]);
      } else if (rem === unknowns.length) {
        for (const [nr, nc] of unknowns) flagSet.set(keyOf(nr, nc), [nr, nc]);
      }
    }
  }
  return {
    safe: [...safeSet.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    flags: [...flagSet.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]),
  };
}

// Coupled subset deduction: if A ⊆ B, then B \ A has (remB - remA) mines.
function findSubsetDeductions(constraints) {
  const safeMap = new Map();
  const flagMap = new Map();

  // Deduplicate identical constraints
  const byKey = new Map();
  for (const con of constraints) {
    const sig = con.vars.map((v) => v.k).join(",");
    if (!byKey.has(sig)) byKey.set(sig, con);
  }
  const list = [...byKey.values()];

  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    const setA = new Set(a.vars.map((v) => v.k));
    for (let j = 0; j < list.length; j++) {
      if (i === j) continue;
      const b = list[j];
      if (a.vars.length >= b.vars.length) continue;
      let isSubset = true;
      for (const v of a.vars) {
        let found = false;
        for (const vb of b.vars) {
          if (vb.k === v.k) {
            found = true;
            break;
          }
        }
        if (!found) {
          isSubset = false;
          break;
        }
      }
      if (!isSubset) continue;
      const diff = b.vars.filter((v) => !setA.has(v.k));
      const diffRem = b.rem - a.rem;
      if (diffRem === 0) {
        for (const v of diff) safeMap.set(v.k, [v.r, v.c]);
      } else if (diffRem === diff.length) {
        for (const v of diff) flagMap.set(v.k, [v.r, v.c]);
      }
    }
  }
  return {
    safe: [...safeMap.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    flags: [...flagMap.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]),
  };
}

// Group frontier constraints into connected components sharing variables.
function buildComponents(constraints) {
  const varToCons = new Map();
  for (let ci = 0; ci < constraints.length; ci++) {
    for (const v of constraints[ci].vars) {
      if (!varToCons.has(v.k)) varToCons.set(v.k, []);
      varToCons.get(v.k).push(ci);
    }
  }

  const visitedCon = new Uint8Array(constraints.length);
  const components = [];

  for (let ci = 0; ci < constraints.length; ci++) {
    if (visitedCon[ci]) continue;
    const queue = [ci];
    visitedCon[ci] = 1;
    const compCons = [];
    const compVarMap = new Map();

    while (queue.length > 0) {
      const cur = queue.shift();
      compCons.push(constraints[cur]);
      for (const v of constraints[cur].vars) {
        if (!compVarMap.has(v.k)) compVarMap.set(v.k, v);
        for (const nxt of varToCons.get(v.k) || []) {
          if (!visitedCon[nxt]) {
            visitedCon[nxt] = 1;
            queue.push(nxt);
          }
        }
      }
    }

    const vars = [...compVarMap.values()].sort((a, b) => a.r - b.r || a.c - b.c);
    components.push({ vars, cons: compCons });
  }
  return components;
}

// Log-binomial helper to avoid overflow on large Expert interiors.
function logChoose(n, k) {
  if (k < 0 || k > n) return -Infinity;
  if (k === 0 || k === n) return 0;
  let kk = Math.min(k, n - k);
  let sum = 0;
  for (let i = 1; i <= kk; i++) {
    sum += Math.log(n - kk + i) - Math.log(i);
  }
  return sum;
}

// Exact backtracking enumeration for a connected component.
// Returns null if search exceeds maxNodes (safe deterministic fallback).
function enumerateComponent(comp, maxMines, maxNodes = 80000, maxSolutions = 40000) {
  const n = comp.vars.length;
  const idxMap = new Map();
  comp.vars.forEach((v, i) => idxMap.set(v.k, i));

  const consIdx = comp.cons.map((con) => ({
    ids: con.vars.map((v) => idxMap.get(v.k)),
    rem: con.rem,
  }));

  // Order variables by constraint degree descending for fast pruning.
  const deg = new Array(n).fill(0);
  const varCons = Array.from({ length: n }, () => []);
  for (let ci = 0; ci < consIdx.length; ci++) {
    for (const vi of consIdx[ci].ids) {
      deg[vi]++;
      varCons[vi].push(ci);
    }
  }
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => deg[b] - deg[a] || a - b);

  const assigned = new Int8Array(n); // -1 unknown, 0 safe, 1 mine
  assigned.fill(-1);

  // Per mine-count distribution: count[m] = number of solutions with m mines in component
  // mineHits[m][vi] = number of solutions with m mines where var vi is a mine
  const count = new Map();
  const mineHits = new Map();

  let nodes = 0;
  let totalSolutions = 0;
  let aborted = false;

  function checkLocal(vi) {
    for (const ci of varCons[vi]) {
      const con = consIdx[ci];
      let mines = 0;
      let unknown = 0;
      for (const id of con.ids) {
        if (assigned[id] === 1) mines++;
        else if (assigned[id] === -1) unknown++;
      }
      if (mines > con.rem || mines + unknown < con.rem) return false;
    }
    return true;
  }

  function dfs(pos, minesUsed) {
    if (aborted) return;
    nodes++;
    if (nodes > maxNodes || totalSolutions > maxSolutions) {
      aborted = true;
      return;
    }
    if (minesUsed > maxMines) return;

    if (pos === n) {
      totalSolutions++;
      count.set(minesUsed, (count.get(minesUsed) || 0) + 1);
      if (!mineHits.has(minesUsed)) mineHits.set(minesUsed, new Float64Array(n));
      const arr = mineHits.get(minesUsed);
      for (let i = 0; i < n; i++) {
        if (assigned[i] === 1) arr[i] += 1;
      }
      return;
    }

    const vi = order[pos];
    // Try 0 (safe) then 1 (mine) deterministically
    assigned[vi] = 0;
    if (checkLocal(vi)) dfs(pos + 1, minesUsed);
    assigned[vi] = 1;
    if (checkLocal(vi)) dfs(pos + 1, minesUsed + 1);
    assigned[vi] = -1;
  }

  dfs(0, 0);
  if (aborted || totalSolutions === 0) return null;
  return { count, mineHits, totalSolutions, nodes };
}

// Compute exact marginal mine probabilities using global mine-count DP convolution.
function solveCspAndProbs(field, totalMines) {
  const { constraints, varSet } = extractConstraints(field);
  const { closed, flagged } = collectClosedUnflagged(field);
  const remMines = totalMines - flagged;

  const interior = closed.filter(([r, c]) => !varSet.has(keyOf(r, c)));
  const interiorCount = interior.length;

  const components = buildComponents(constraints);
  const compResults = [];
  const exactFailedVars = new Map();

  for (const comp of components) {
    const res = comp.vars.length <= 24 ? enumerateComponent(comp, remMines) : null;
    if (res) {
      compResults.push({ comp, res });
    } else {
      // Fallback approximate probability per var in oversized component
      for (const v of comp.vars) exactFailedVars.set(v.k, v);
    }
  }

  // If all components were enumerated exactly, run exact global mine-count DP!
  const safe = [];
  const flags = [];
  const probs = new Map(); // key -> { prob, r, c, onFrontier }

  if (exactFailedVars.size === 0 && compResults.length > 0) {
    const numC = compResults.length;
    // Build log-weight DP for prefix & suffix so each component can be weighted cleanly.
    const prefix = [new Map([[0, 0]])]; // m -> logCount
    for (let i = 0; i < numC; i++) {
      const prev = prefix[i];
      const cur = new Map();
      for (const [m1, l1] of prev.entries()) {
        for (const [m2, c2] of compResults[i].res.count.entries()) {
          const m = m1 + m2;
          if (m > remMines) continue;
          const lv = l1 + Math.log(c2);
          if (!cur.has(m)) cur.set(m, lv);
          else {
            const a = cur.get(m);
            const mx = Math.max(a, lv);
            cur.set(m, mx + Math.log(Math.exp(a - mx) + Math.exp(lv - mx)));
          }
        }
      }
      prefix.push(cur);
    }

    const suffix = new Array(numC + 1);
    suffix[numC] = new Map([[0, 0]]);
    for (let i = numC - 1; i >= 0; i--) {
      const nxt = suffix[i + 1];
      const cur = new Map();
      for (const [m1, l1] of nxt.entries()) {
        for (const [m2, c2] of compResults[i].res.count.entries()) {
          const m = m1 + m2;
          if (m > remMines) continue;
          const lv = l1 + Math.log(c2);
          if (!cur.has(m)) cur.set(m, lv);
          else {
            const a = cur.get(m);
            const mx = Math.max(a, lv);
            cur.set(m, mx + Math.log(Math.exp(a - mx) + Math.exp(lv - mx)));
          }
        }
      }
      suffix[i] = cur;
    }

    // Total log weight including interior binomial
    let logTotal = -Infinity;
    const totalByFrontierMines = new Map();
    for (const [mF, lF] of prefix[numC].entries()) {
      const mInt = remMines - mF;
      if (mInt < 0 || mInt > interiorCount) continue;
      const lw = lF + logChoose(interiorCount, mInt);
      totalByFrontierMines.set(mF, lw);
      if (logTotal === -Infinity) logTotal = lw;
      else {
        const mx = Math.max(logTotal, lw);
        logTotal = mx + Math.log(Math.exp(logTotal - mx) + Math.exp(lw - mx));
      }
    }

    // Interior exact mine probability
    let interiorProb = remMines / Math.max(1, closed.length);
    if (interiorCount > 0 && isFinite(logTotal)) {
      let expIntMines = 0;
      for (const [mF, lw] of totalByFrontierMines.entries()) {
        const mInt = remMines - mF;
        expIntMines += mInt * Math.exp(lw - logTotal);
      }
      interiorProb = expIntMines / interiorCount;
      if (interiorProb <= 1e-12) {
        for (const [r, c] of interior) safe.push([r, c]);
      } else if (interiorProb >= 1 - 1e-12) {
        for (const [r, c] of interior) flags.push([r, c]);
      }
      for (const [r, c] of interior) {
        probs.set(keyOf(r, c), { prob: interiorProb, r, c, onFrontier: false });
      }
    }

    // Per component exact marginals
    for (let i = 0; i < numC; i++) {
      const { comp, res } = compResults[i];
      // Convolve prefix[i] and suffix[i+1]
      const rest = new Map();
      for (const [mp, lp] of prefix[i].entries()) {
        for (const [ms, ls] of suffix[i + 1].entries()) {
          const m = mp + ms;
          if (m > remMines) continue;
          const lv = lp + ls;
          if (!rest.has(m)) rest.set(m, lv);
          else {
            const a = rest.get(m);
            const mx = Math.max(a, lv);
            rest.set(m, mx + Math.log(Math.exp(a - mx) + Math.exp(lv - mx)));
          }
        }
      }

      const compWeights = new Map(); // mComp -> weight (normalized by logTotal)
      for (const [mC] of res.count.entries()) {
        let logSum = -Infinity;
        for (const [mR, lR] of rest.entries()) {
          const mInt = remMines - mC - mR;
          if (mInt < 0 || mInt > interiorCount) continue;
          const lv = lR + logChoose(interiorCount, mInt);
          if (logSum === -Infinity) logSum = lv;
          else {
            const mx = Math.max(logSum, lv);
            logSum = mx + Math.log(Math.exp(logSum - mx) + Math.exp(lv - mx));
          }
        }
        compWeights.set(mC, isFinite(logSum) && isFinite(logTotal) ? Math.exp(logSum - logTotal) : 0);
      }

      for (let vi = 0; vi < comp.vars.length; vi++) {
        const v = comp.vars[vi];
        let p = 0;
        for (const [mC, hitsArr] of res.mineHits.entries()) {
          p += hitsArr[vi] * (compWeights.get(mC) || 0);
        }
        probs.set(v.k, { prob: p, r: v.r, c: v.c, onFrontier: true });
        if (p <= 1e-12) safe.push([v.r, v.c]);
        else if (p >= 1 - 1e-12) flags.push([v.r, v.c]);
      }
    }
  } else {
    // At least one component exceeded exact enumeration cap: still use exact results
    // for every component that succeeded, and max/weighted local ratio for the oversized one.
    for (const { comp, res } of compResults) {
      for (let vi = 0; vi < comp.vars.length; vi++) {
        const v = comp.vars[vi];
        let hits = 0;
        for (const hitsArr of res.mineHits.values()) hits += hitsArr[vi];
        const p = hits / res.totalSolutions;
        probs.set(v.k, { prob: p, r: v.r, c: v.c, onFrontier: true });
        if (hits === 0) safe.push([v.r, v.c]);
        else if (hits === res.totalSolutions) flags.push([v.r, v.c]);
      }
    }

    // Approximate risk for oversized component vars
    const accSum = new Map();
    const accCnt = new Map();
    for (const con of constraints) {
      const pLocal = con.rem / con.vars.length;
      for (const v of con.vars) {
        if (!exactFailedVars.has(v.k)) continue;
        accSum.set(v.k, (accSum.get(v.k) || 0) + pLocal);
        accCnt.set(v.k, (accCnt.get(v.k) || 0) + 1);
      }
    }
    for (const [k, v] of exactFailedVars.entries()) {
      const p = (accSum.get(k) || 0.25) / Math.max(1, accCnt.get(k) || 1);
      probs.set(k, { prob: p, r: v.r, c: v.c, onFrontier: true });
    }
    const baseProb = remMines / Math.max(1, closed.length);
    for (const [r, c] of interior) {
      probs.set(keyOf(r, c), { prob: baseProb, r, c, onFrontier: false });
    }
  }

  return { safe, flags, probs, usedExact: exactFailedVars.size === 0 };
}

export function solveBaselineLocal1Step(board, mineswiftPath) {
  const t0 = performance.now();
  return withSeededMathRandom(board.rng_seed, () => {
    const field = instantiateField(board, mineswiftPath);
    const actions = [];
    let guesses = 0;
    let firstDone = false;

    const doOpen = (r, c, isGuess = false) => {
      if (field.isOver() || field[r][c].isOpen || field[r][c].isFlag) return;
      if (isGuess) guesses++;
      field.open([r, c], {
        firstMove: !firstDone,
        nearbyOpening: false,
        nearbyFlagging: false,
      });
      firstDone = true;
      actions.push({ type: "open", row: r, col: c });
    };

    const doFlag = (r, c) => {
      if (field.isOver() || field[r][c].isOpen || field[r][c].isFlag) return;
      field[r][c].isFlag = true;
      actions.push({ type: "flag", row: r, col: c });
    };

    // Fixed opening cell
    doOpen(board.first_move[0], board.first_move[1], false);

    while (!field.isOver()) {
      const { safe, flags } = findLocal1Step(field);
      if (flags.length > 0 || safe.length > 0) {
        for (const [r, c] of flags) doFlag(r, c);
        for (const [r, c] of safe) doOpen(r, c, false);
        continue;
      }
      // Honest deterministic guess: first unflagged closed cell in row-major order.
      const { closed } = collectClosedUnflagged(field);
      if (closed.length === 0) break;
      doOpen(closed[0][0], closed[0][1], true);
    }

    return {
      agentId: "baseline_local_1step_v1",
      actions,
      guesses,
      cspDeductions: 0,
      subsetDeductions: 0,
      exactProbGuesses: 0,
      elapsedSec: (performance.now() - t0) / 1000,
    };
  });
}

export function solveTasCspExactProb(board, mineswiftPath) {
  const t0 = performance.now();
  return withSeededMathRandom(board.rng_seed, () => {
    const field = instantiateField(board, mineswiftPath);
    const actions = [];
    let guesses = 0;
    let subsetDeductions = 0;
    let cspDeductions = 0;
    let exactProbGuesses = 0;
    let firstDone = false;

    const doOpen = (r, c, isGuess = false) => {
      if (field.isOver() || field[r][c].isOpen || field[r][c].isFlag) return;
      if (isGuess) guesses++;
      field.open([r, c], {
        firstMove: !firstDone,
        nearbyOpening: false,
        nearbyFlagging: false,
      });
      firstDone = true;
      actions.push({ type: "open", row: r, col: c });
    };

    const doFlag = (r, c) => {
      if (field.isOver() || field[r][c].isOpen || field[r][c].isFlag) return;
      field[r][c].isFlag = true;
      actions.push({ type: "flag", row: r, col: c });
    };

    // Fixed opening cell
    doOpen(board.first_move[0], board.first_move[1], false);

    while (!field.isOver()) {
      // 1. Local 1-step safe/flag deduction
      const local = findLocal1Step(field);
      if (local.flags.length > 0 || local.safe.length > 0) {
        for (const [r, c] of local.flags) doFlag(r, c);
        for (const [r, c] of local.safe) doOpen(r, c, false);
        continue;
      }

      // 2. Coupled-constraint subset deduction
      const { constraints } = extractConstraints(field);
      const sub = findSubsetDeductions(constraints);
      if (sub.flags.length > 0 || sub.safe.length > 0) {
        subsetDeductions += sub.flags.length + sub.safe.length;
        for (const [r, c] of sub.flags) doFlag(r, c);
        for (const [r, c] of sub.safe) doOpen(r, c, false);
        continue;
      }

      // 3. Connected-component CSP + exact global mine-count probability
      const csp = solveCspAndProbs(field, board.mines_count);
      if (csp.flags.length > 0 || csp.safe.length > 0) {
        cspDeductions += csp.flags.length + csp.safe.length;
        for (const [r, c] of csp.flags) doFlag(r, c);
        for (const [r, c] of csp.safe) doOpen(r, c, false);
        continue;
      }

      // 4. Honest minimum-risk guess (exact probability when components fit cap)
      const candidates = [...csp.probs.values()];
      if (candidates.length === 0) break;
      candidates.sort((a, b) => {
        if (Math.abs(a.prob - b.prob) > 1e-9) return a.prob - b.prob;
        if (a.onFrontier !== b.onFrontier) return a.onFrontier ? -1 : 1;
        return a.r - b.r || a.c - b.c;
      });
      const pick = candidates[0];
      if (csp.usedExact) exactProbGuesses++;
      doOpen(pick.r, pick.c, true);
    }

    return {
      agentId: "tas_csp_exact_prob_v1",
      actions,
      guesses,
      subsetDeductions,
      cspDeductions,
      exactProbGuesses,
      elapsedSec: (performance.now() - t0) / 1000,
    };
  });
}
