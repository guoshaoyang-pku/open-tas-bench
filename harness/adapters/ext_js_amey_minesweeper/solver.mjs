import { CSPSolver } from './vendor/engine/CSPSolver.js';
import { GAME_STATE } from './vendor/constants.js';

function idxToRC(board, idx) {
  return [Math.floor(idx / board.cols), idx % board.cols];
}

function collectConstraints(board) {
  const constraints = [];
  const seen = new Set();

  for (let i = 0; i < board.totalCells; i++) {
    if (!board.isRevealed(i)) continue;
    const req = board.getNeighbors(i);
    if (req === 0) continue;

    const [r, c] = idxToRC(board, i);
    let flagged = 0;
    const hidden = [];
    board.forEachNeighbor(r, c, (nr, nc, nIdx) => {
      if (board.isRevealed(nIdx)) return;
      if (board.isFlagged(nIdx)) flagged++;
      else hidden.push(nIdx);
    });

    const rem = req - flagged;
    if (hidden.length === 0) continue;
    hidden.sort((a, b) => a - b);
    const key = hidden.join(',') + ':' + rem;
    if (!seen.has(key)) {
      seen.add(key);
      constraints.push({ vars: hidden, rem });
    }
  }
  return constraints;
}

function getHiddenUnflagged(board) {
  const out = [];
  for (let i = 0; i < board.totalCells; i++) {
    if (!board.isRevealed(i) && !board.isFlagged(i)) out.push(i);
  }
  return out;
}

function solveSubsetDeductions(constraints) {
  const safeSet = new Set();
  const mineSet = new Set();
  const len = constraints.length;

  for (let i = 0; i < len; i++) {
    const a = constraints[i];
    if (a.vars.length === 0) continue;
    const setA = new Set(a.vars);
    for (let j = 0; j < len; j++) {
      if (i === j) continue;
      const b = constraints[j];
      if (b.vars.length <= a.vars.length) continue;

      let isSub = true;
      for (const v of a.vars) {
        if (!b.vars.includes(v)) {
          isSub = false;
          break;
        }
      }
      if (!isSub) continue;

      const diff = b.vars.filter((v) => !setA.has(v));
      const diffRem = b.rem - a.rem;
      if (diff.length === 0) continue;

      if (diffRem === 0) {
        for (const v of diff) safeSet.add(v);
      } else if (diffRem === diff.length) {
        for (const v of diff) mineSet.add(v);
      }
    }
  }
  return {
    safe: Array.from(safeSet).sort((a, b) => a - b),
    mines: Array.from(mineSet).sort((a, b) => a - b),
  };
}

function splitComponents(constraints) {
  const varToConstraints = new Map();
  for (let ci = 0; ci < constraints.length; ci++) {
    for (const v of constraints[ci].vars) {
      if (!varToConstraints.has(v)) varToConstraints.set(v, []);
      varToConstraints.get(v).push(ci);
    }
  }

  const visitedC = new Uint8Array(constraints.length);
  const components = [];

  for (let ci = 0; ci < constraints.length; ci++) {
    if (visitedC[ci]) continue;
    const queue = [ci];
    visitedC[ci] = 1;
    const compConstraints = [];
    const compVarSet = new Set();

    while (queue.length > 0) {
      const cur = queue.shift();
      compConstraints.push(constraints[cur]);
      for (const v of constraints[cur].vars) {
        compVarSet.add(v);
        for (const nextC of varToConstraints.get(v) || []) {
          if (!visitedC[nextC]) {
            visitedC[nextC] = 1;
            queue.push(nextC);
          }
        }
      }
    }

    components.push({
      vars: Array.from(compVarSet).sort((a, b) => a - b),
      constraints: compConstraints,
    });
  }
  return components;
}

function exactBacktrackComponent(comp, remainingMines, totalHiddenUnflagged, maxNodes = 250000) {
  const vars = comp.vars;
  const n = vars.length;
  const varIdxMap = new Map();
  for (let i = 0; i < n; i++) varIdxMap.set(vars[i], i);

  const localCons = comp.constraints.map((c) => ({
    vars: c.vars.map((v) => varIdxMap.get(v)),
    rem: c.rem,
    assigned: 0,
    unassigned: c.vars.length,
  }));

  const varToCons = Array.from({ length: n }, () => []);
  for (let ci = 0; ci < localCons.length; ci++) {
    for (const vi of localCons[ci].vars) varToCons[vi].push(ci);
  }

  // Order variables deterministically by constraint degree descending, then var index ascending.
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => {
    const d = varToCons[b].length - varToCons[a].length;
    return d !== 0 ? d : a - b;
  });

  const assignment = new Int8Array(n).fill(-1);
  const mineCounts = new Float64Array(n);
  const mustEqualTotal = n === totalHiddenUnflagged;
  const maxOtherMines = totalHiddenUnflagged - n;

  let validSolutions = 0;
  let totalMinesSum = 0;
  let nodes = 0;
  let aborted = false;

  function dfs(pos, minesUsed) {
    if (aborted) return;
    nodes++;
    if (nodes > maxNodes) {
      aborted = true;
      return;
    }

    if (minesUsed > remainingMines) return;
    if (mustEqualTotal && minesUsed + (n - pos) < remainingMines) return;
    if (!mustEqualTotal && remainingMines - minesUsed > maxOtherMines + (n - pos)) return;

    if (pos === n) {
      if (mustEqualTotal && minesUsed !== remainingMines) return;
      if (remainingMines - minesUsed > maxOtherMines) return;
      validSolutions++;
      totalMinesSum += minesUsed;
      for (let i = 0; i < n; i++) {
        if (assignment[i] === 1) mineCounts[i]++;
      }
      return;
    }

    const vi = order[pos];
    const consList = varToCons[vi];

    // Check feasibility and try 0 (safe) then 1 (mine).
    for (let val = 0; val <= 1; val++) {
      let ok = true;
      for (let k = 0; k < consList.length; k++) {
        const c = localCons[consList[k]];
        const newAssigned = c.assigned + val;
        const newUnassigned = c.unassigned - 1;
        if (newAssigned > c.rem || newAssigned + newUnassigned < c.rem) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;

      assignment[vi] = val;
      for (let k = 0; k < consList.length; k++) {
        const c = localCons[consList[k]];
        c.assigned += val;
        c.unassigned -= 1;
      }

      dfs(pos + 1, minesUsed + val);

      for (let k = 0; k < consList.length; k++) {
        const c = localCons[consList[k]];
        c.assigned -= val;
        c.unassigned += 1;
      }
      assignment[vi] = -1;
      if (aborted) return;
    }
  }

  dfs(0, 0);

  if (aborted || validSolutions === 0) {
    return { ok: false, aborted, nodes, validSolutions };
  }

  const probs = new Map();
  const safe = [];
  const mines = [];
  for (let i = 0; i < n; i++) {
    const v = vars[i];
    const p = mineCounts[i] / validSolutions;
    probs.set(v, p);
    if (mineCounts[i] === 0) safe.push(v);
    else if (mineCounts[i] === validSolutions) mines.push(v);
  }

  return {
    ok: true,
    aborted: false,
    nodes,
    validSolutions,
    expectedMines: totalMinesSum / validSolutions,
    probs,
    safe,
    mines,
  };
}

export function runBaselineSolver(game) {
  const stats = {
    deduced_safe_moves: 0,
    deduced_flags: 0,
    guesses: 0,
    upstream_csp_safe: 0,
    upstream_csp_flags: 0,
    subset_deductions: 0,
    exact_csp_safe: 0,
    exact_csp_flags: 0,
    backtrack_nodes: 0,
  };

  // Guaranteed safe first click.
  game.open(game.scenario.firstClick[0], game.scenario.firstClick[1]);

  while (game.state === GAME_STATE.PLAYING) {
    let madeProgress = false;

    // Strict local single-cell deduction (one pass, no cross-cell propagation).
    for (let i = 0; i < game.board.totalCells && game.state === GAME_STATE.PLAYING; i++) {
      if (!game.board.isRevealed(i)) continue;
      const req = game.board.getNeighbors(i);
      if (req === 0) continue;

      const [r, c] = idxToRC(game.board, i);
      let flagged = 0;
      const hidden = [];
      game.board.forEachNeighbor(r, c, (nr, nc, nIdx) => {
        if (!game.board.isRevealed(nIdx)) {
          if (game.board.isFlagged(nIdx)) flagged++;
          else hidden.push(nIdx);
        }
      });

      if (hidden.length > 0 && req - flagged === hidden.length) {
        for (const nIdx of hidden) {
          const [nr, nc] = idxToRC(game.board, nIdx);
          if (game.flag(nr, nc)) {
            stats.deduced_flags++;
            madeProgress = true;
          }
        }
      } else if (hidden.length > 0 && req === flagged) {
        for (const nIdx of hidden) {
          const [nr, nc] = idxToRC(game.board, nIdx);
          if (game.open(nr, nc)) {
            stats.deduced_safe_moves++;
            madeProgress = true;
            if (game.state !== GAME_STATE.PLAYING) break;
          }
        }
      }
    }

    if (madeProgress || game.state !== GAME_STATE.PLAYING) continue;

    // Deterministic fallback guess: first unrevealed, unflagged cell in row-major order.
    const hidden = getHiddenUnflagged(game.board);
    if (hidden.length === 0) break;
    const target = hidden[0];
    const [tr, tc] = idxToRC(game.board, target);
    game.open(tr, tc);
    stats.guesses++;
  }

  return stats;
}

export function runTasCspBacktrackSolver(game) {
  const stats = {
    deduced_safe_moves: 0,
    deduced_flags: 0,
    guesses: 0,
    upstream_csp_safe: 0,
    upstream_csp_flags: 0,
    subset_deductions: 0,
    exact_csp_safe: 0,
    exact_csp_flags: 0,
    backtrack_nodes: 0,
  };

  const upstreamSolver = new CSPSolver(game.board);

  // Guaranteed safe first click.
  game.open(game.scenario.firstClick[0], game.scenario.firstClick[1]);

  while (game.state === GAME_STATE.PLAYING) {
    // Tier 1: Upstream CSPSolver.js direct invocation.
    const cspRes = upstreamSolver.solve();
    let progressed = false;

    const uMines = cspRes.mines.slice().sort((a, b) => a - b);
    for (const idx of uMines) {
      const [r, c] = idxToRC(game.board, idx);
      if (game.flag(r, c)) {
        stats.upstream_csp_flags++;
        stats.deduced_flags++;
        progressed = true;
      }
    }
    const uSafe = cspRes.safeCells.slice().sort((a, b) => a - b);
    for (const idx of uSafe) {
      const [r, c] = idxToRC(game.board, idx);
      if (game.open(r, c)) {
        stats.upstream_csp_safe++;
        stats.deduced_safe_moves++;
        progressed = true;
        if (game.state !== GAME_STATE.PLAYING) break;
      }
    }
    if (progressed || game.state !== GAME_STATE.PLAYING) continue;

    // Tier 2: Global mine-count trivial check.
    const hiddenAll = getHiddenUnflagged(game.board);
    if (hiddenAll.length === 0) break;
    const remainingMines = game.mines - game.board.flagsCount;

    if (remainingMines === 0) {
      for (const idx of hiddenAll) {
        const [r, c] = idxToRC(game.board, idx);
        if (game.open(r, c)) {
          stats.deduced_safe_moves++;
          stats.exact_csp_safe++;
          progressed = true;
          if (game.state !== GAME_STATE.PLAYING) break;
        }
      }
      if (progressed || game.state !== GAME_STATE.PLAYING) continue;
    } else if (remainingMines === hiddenAll.length) {
      for (const idx of hiddenAll) {
        const [r, c] = idxToRC(game.board, idx);
        if (game.flag(r, c)) {
          stats.deduced_flags++;
          stats.exact_csp_flags++;
          progressed = true;
        }
      }
      if (progressed) continue;
    }

    // Tier 3: Pairwise subset/difference deduction.
    const constraints = collectConstraints(game.board);
    const subRes = solveSubsetDeductions(constraints);
    for (const idx of subRes.mines) {
      const [r, c] = idxToRC(game.board, idx);
      if (game.flag(r, c)) {
        stats.subset_deductions++;
        stats.deduced_flags++;
        progressed = true;
      }
    }
    for (const idx of subRes.safe) {
      const [r, c] = idxToRC(game.board, idx);
      if (game.open(r, c)) {
        stats.subset_deductions++;
        stats.deduced_safe_moves++;
        progressed = true;
        if (game.state !== GAME_STATE.PLAYING) break;
      }
    }
    if (progressed || game.state !== GAME_STATE.PLAYING) continue;

    // Tier 4: Connected-component exact backtracking enumeration.
    const components = splitComponents(constraints);
    const probMap = new Map();
    const frontierSet = new Set();
    let expectedFrontierMines = 0;
    let allExactOk = true;

    const exactMines = new Set();
    const exactSafe = new Set();

    for (const comp of components) {
      for (const v of comp.vars) frontierSet.add(v);
      const res = exactBacktrackComponent(comp, remainingMines, hiddenAll.length, 250000);
      stats.backtrack_nodes += res.nodes;
      if (res.ok) {
        expectedFrontierMines += res.expectedMines;
        for (const [v, p] of res.probs.entries()) probMap.set(v, p);
        for (const v of res.mines) exactMines.add(v);
        for (const v of res.safe) exactSafe.add(v);
      } else {
        allExactOk = false;
      }
    }

    if (exactMines.size > 0 || exactSafe.size > 0) {
      for (const idx of Array.from(exactMines).sort((a, b) => a - b)) {
        const [r, c] = idxToRC(game.board, idx);
        if (game.flag(r, c)) {
          stats.exact_csp_flags++;
          stats.deduced_flags++;
          progressed = true;
        }
      }
      for (const idx of Array.from(exactSafe).sort((a, b) => a - b)) {
        const [r, c] = idxToRC(game.board, idx);
        if (game.open(r, c)) {
          stats.exact_csp_safe++;
          stats.deduced_safe_moves++;
          progressed = true;
          if (game.state !== GAME_STATE.PLAYING) break;
        }
      }
      if (progressed || game.state !== GAME_STATE.PLAYING) continue;
    }

    // Tier 5: Provably lowest mine-probability forced guess.
    const interior = hiddenAll.filter((v) => !frontierSet.has(v));
    const fallbackProb =
      allExactOk && interior.length > 0
        ? Math.max(0, Math.min(1, (remainingMines - expectedFrontierMines) / interior.length))
        : Math.max(0, Math.min(1, remainingMines / hiddenAll.length));

    let bestIdx = hiddenAll[0];
    let bestProb = Infinity;

    for (const v of hiddenAll) {
      let p;
      if (probMap.has(v)) {
        p = probMap.get(v);
      } else if (!frontierSet.has(v)) {
        p = fallbackProb;
      } else {
        // Approximate local constraint density for aborted huge component.
        let sum = 0;
        let cnt = 0;
        for (const c of constraints) {
          if (c.vars.includes(v)) {
            sum += c.rem / c.vars.length;
            cnt++;
          }
        }
        p = cnt > 0 ? sum / cnt : fallbackProb;
      }
      if (p < bestProb - 1e-12 || (Math.abs(p - bestProb) <= 1e-12 && v < bestIdx)) {
        bestProb = p;
        bestIdx = v;
      }
    }

    const [gr, gc] = idxToRC(game.board, bestIdx);
    game.open(gr, gc);
    stats.guesses++;
  }

  return stats;
}
