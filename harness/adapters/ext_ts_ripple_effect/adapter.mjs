import crypto from 'node:crypto';
import {
  bit,
  colOf,
  countDecided,
  isComplete,
  makeBoard,
  makePuzzle,
  only,
  popcount,
  propagateRegion,
  propagatorFor,
  rippleReach,
  rowOf,
  toGrid,
  validate,
  valuesOf,
} from './upstream/src/ripple.ts';

export const GAME_ID = 'ext_ts_ripple_effect';
export const UPSTREAM_REPO = 'https://github.com/sen-ltd/ripple-effect';
export const COMMIT_SHA = 'd71de600df0d4d056e43bd76ca29dafd08a8e22e';
export const LICENSE = 'MIT';

export function sha256Prefixed(value) {
  const hash = crypto.createHash('sha256').update(String(value)).digest('hex');
  return `sha256:${hash}`;
}

export function buildPuzzle(scenario) {
  const givens = new Int32Array(scenario.n * scenario.n);
  for (const [idx, val] of scenario.givens) {
    givens[idx] = val;
  }
  return makePuzzle(scenario.n, scenario.regionOf, givens);
}

export function formatAction(idx, val, n) {
  return `fill:${rowOf(idx, n)},${colOf(idx, n)}=${val}`;
}

export function parseAction(action, n) {
  const m = /^fill:(\d+),(\d+)=(\d+)$/.exec(action);
  if (!m) {
    throw new Error(`Invalid action format: ${action}`);
  }
  const r = Number(m[1]);
  const c = Number(m[2]);
  const v = Number(m[3]);
  if (r < 0 || r >= n || c < 0 || c >= n || v < 1 || v > n) {
    throw new Error(`Out-of-bounds action: ${action} for n=${n}`);
  }
  return { idx: r * n + c, r, c, v };
}

export function serializeGrid(grid, n) {
  const rows = [];
  for (let r = 0; r < n; r += 1) {
    rows.push(Array.from(grid.subarray(r * n, (r + 1) * n)).join(','));
  }
  return rows.join('/');
}

/**
 * Checks whether placing `v` at `idx` violates region uniqueness or the ripple
 * distance rule against any currently filled cell in `grid`.
 */
export function isPlacementConsistent(grid, p, idx, v) {
  const regionCells = p.regions[p.regionOf[idx]];
  if (v < 1 || v > regionCells.length) return false;
  for (const m of regionCells) {
    if (m !== idx && grid[m] === v) return false;
  }
  for (const m of rippleReach(idx, v, p.n)) {
    if (grid[m] === v) return false;
  }
  return true;
}

/**
 * Baseline policy: local region naked-single propagation only.
 * Uses upstream `propagateRegion` iteratively to fixpoint without ripple distance
 * propagation, hidden singles, line-capacity reasoning, or backtracking search.
 */
export function solveBaselineRegionOnly(scenario) {
  const startMs = Date.now();
  const p = buildPuzzle(scenario);
  const board = makeBoard(p);
  const totalCells = p.n * p.n;
  const maxSteps = scenario.move_limit;

  const isGiven = new Uint8Array(totalCells);
  for (const [idx] of scenario.givens) isGiven[idx] = 1;

  const recorded = new Uint8Array(totalCells);
  for (let k = 0; k < totalCells; k += 1) {
    if (isGiven[k]) recorded[k] = 1;
  }

  const actions = [];
  let conflict = false;
  let propagations = 0;

  while (actions.length < maxSteps) {
    const ok = propagateRegion(board, p);
    propagations += 1;
    if (!ok) {
      conflict = true;
      break;
    }

    let newlyDecided = 0;
    for (let k = 0; k < totalCells; k += 1) {
      const v = only(board[k]);
      if (v && !recorded[k]) {
        actions.push(formatAction(k, v, p.n));
        recorded[k] = 1;
        newlyDecided += 1;
        if (actions.length >= maxSteps) break;
      }
    }
    if (newlyDecided === 0) break;
  }

  const grid = toGrid(board);
  const complete = !conflict && isComplete(board) && validate(grid, p);
  const decided = countDecided(board);
  const budgetExceeded = !complete && !conflict && actions.length >= maxSteps;

  return {
    agent_id: 'baseline_region_only_v1',
    agent_tier: 'baseline',
    actions,
    final_score: complete ? totalCells : decided,
    total_cells: totalCells,
    moves_used: actions.length,
    solved: complete,
    conflict,
    budget_exceeded: budgetExceeded,
    nodes_expanded: propagations,
    backtracks: 0,
    rule_set: 'region',
    elapsed_sec: Number(((Date.now() - startMs) / 1000).toFixed(3)),
  };
}

/**
 * TAS policy: full upstream distance-constraint propagation (`region` + `ripple`
 * + `hidden` + `lines`) combined with MRV (minimum remaining values) backtracking
 * search. Uses a deterministic node budget.
 */
export function solveTasRippleMrv(scenario, options = {}) {
  const startMs = Date.now();
  const maxNodes = options.maxNodes ?? 20000;
  const ruleSet = options.ruleSet ?? 'lines';
  const prop = propagatorFor(ruleSet);
  const p = buildPuzzle(scenario);
  const totalCells = p.n * p.n;

  const isGiven = new Uint8Array(totalCells);
  for (const [idx] of scenario.givens) isGiven[idx] = 1;

  let nodesExpanded = 0;
  let backtracks = 0;
  let solution = null;
  let budgetExceeded = false;

  const search = (b) => {
    if (solution || budgetExceeded) return;
    nodesExpanded += 1;
    if (nodesExpanded > maxNodes) {
      budgetExceeded = true;
      return;
    }

    const t = b.slice();
    if (!prop(t, p)) {
      backtracks += 1;
      return;
    }

    let pick = -1;
    let best = 999;
    for (let k = 0; k < t.length; k += 1) {
      const c = popcount(t[k]);
      if (c > 1 && c < best) {
        best = c;
        pick = k;
        if (c === 2) break;
      }
    }

    if (pick < 0) {
      const g = toGrid(t);
      if (validate(g, p)) {
        solution = g;
      } else {
        backtracks += 1;
      }
      return;
    }

    for (const v of valuesOf(t[pick])) {
      const next = t.slice();
      next[pick] = bit(v);
      search(next);
      if (solution || budgetExceeded) return;
    }
    backtracks += 1;
  };

  const initialBoard = makeBoard(p);
  search(initialBoard);

  const actions = [];
  if (solution) {
    for (let k = 0; k < totalCells; k += 1) {
      if (!isGiven[k]) {
        actions.push(formatAction(k, solution[k], p.n));
      }
    }
  } else {
    // Emit whatever cells were forced purely by initial propagation for honest partial state.
    const t = initialBoard.slice();
    if (prop(t, p)) {
      for (let k = 0; k < totalCells; k += 1) {
        const v = only(t[k]);
        if (v && !isGiven[k]) {
          actions.push(formatAction(k, v, p.n));
        }
      }
    }
  }

  const solved = solution !== null && validate(solution, p);
  return {
    agent_id: 'tas_ripple_mrv_v1',
    agent_tier: 'tas',
    actions,
    final_score: solved ? totalCells : scenario.givens.length + actions.length,
    total_cells: totalCells,
    moves_used: actions.length,
    solved,
    conflict: false,
    budget_exceeded: budgetExceeded,
    nodes_expanded: nodesExpanded,
    backtracks,
    rule_set: ruleSet,
    elapsed_sec: Number(((Date.now() - startMs) / 1000).toFixed(3)),
  };
}

/**
 * Independently replays an action sequence from scratch on the puzzle board,
 * checking every cell placement against region uniqueness and ripple distance rules,
 * and validates the final board with upstream `validate`.
 */
export function replayActions(scenario, actions) {
  const p = buildPuzzle(scenario);
  const totalCells = p.n * p.n;
  const grid = new Int32Array(totalCells);

  for (const [idx, val] of scenario.givens) {
    grid[idx] = val;
  }

  const trace = [serializeGrid(grid, p.n)];
  let validPlacements = scenario.givens.length;
  let invalidStep = null;

  for (let i = 0; i < actions.length; i += 1) {
    const action = actions[i];
    const { idx, v } = parseAction(action, p.n);
    if (grid[idx] !== 0) {
      invalidStep = `Cell already filled at step ${i}: ${action}`;
      break;
    }
    if (!isPlacementConsistent(grid, p, idx, v)) {
      invalidStep = `Constraint violation at step ${i}: ${action}`;
      break;
    }
    grid[idx] = v;
    validPlacements += 1;
    trace.push(serializeGrid(grid, p.n));
  }

  const solved = invalidStep === null && validate(grid, p);
  const finalScore = solved ? totalCells : validPlacements;
  const finalState = serializeGrid(grid, p.n);
  const actionsSha256 = sha256Prefixed(JSON.stringify(actions));
  const stateSha256 = sha256Prefixed(JSON.stringify(trace));
  const determinismHash = sha256Prefixed(
    JSON.stringify({
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: scenario.level_id,
      rng_seed: scenario.rng_seed,
      actions_sha256: actionsSha256,
      state_sha256: stateSha256,
      final_score: finalScore,
      moves_used: actions.length,
      solved,
    }),
  );

  return {
    final_score: finalScore,
    total_cells: totalCells,
    moves_used: actions.length,
    solved,
    invalid_step: invalidStep,
    final_state: finalState,
    actions_sha256: actionsSha256,
    state_sha256: stateSha256,
    determinism_hash: determinismHash,
  };
}
