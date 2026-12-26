import "./ts_shim.mjs";
import {
  UNKNOWN,
  BULB,
  EMPTY,
  WALL,
  geom,
  initialState,
  isLit,
  propagate,
  isSolved,
  isWin,
} from "./upstream/src/akari.ts";

export const NODE_BUDGET = 25000;

export function encodeState(state, g) {
  const chars = new Array(g.cellCount);
  for (let i = 0; i < g.cellCount; i++) {
    const v = state[i];
    if (v === WALL) chars[i] = "#";
    else if (v === BULB) chars[i] = "B";
    else if (v === EMPTY) chars[i] = ".";
    else chars[i] = "?";
  }
  return chars.join("");
}

function fmtAction(i, val, cols, tag) {
  const r = Math.floor(i / cols);
  const c = i % cols;
  const ch = val === BULB ? "B" : "E";
  return `${ch}@r${r}c${c}:${tag}`;
}

function chooseCellMRV(state, g) {
  let best = -1;
  let bestCount = Infinity;
  for (const i of g.whites) {
    if (state[i] === BULB || isLit(state, g, i)) continue;
    let candidate = -1;
    let count = 0;
    if (state[i] === UNKNOWN) {
      candidate = i;
      count = 1;
    }
    for (const j of g.sight[i]) {
      if (state[j] === UNKNOWN) {
        candidate = j;
        count++;
      }
    }
    if (count < bestCount) {
      bestCount = count;
      best = candidate;
      if (count <= 1) return best;
    }
  }
  if (best !== -1) return best;
  for (const i of g.whites) {
    if (state[i] === UNKNOWN) return i;
  }
  return -1;
}

/**
 * Baseline policy: local forced-cell constraint propagation only (zero backtracking).
 * Calls upstream propagate() to fixpoint and checks isSolved()/isWin().
 */
export function runBaselineLocalProp(scenario) {
  const g = geom(scenario.puzzle);
  const state = initialState(g);
  const res = propagate(state, g);
  const actions = res.forced.map((i) => fmtAction(i, state[i], g.cols, "prop"));

  const finalState = state.slice();
  if (res.ok) {
    const hasDark = g.whites.some((i) => finalState[i] !== BULB && !isLit(finalState, g, i));
    if (!hasDark) {
      for (const i of g.whites) {
        if (finalState[i] === UNKNOWN) finalState[i] = EMPTY;
      }
    }
  }

  const solved = res.ok && isSolved(finalState, g) && isWin(finalState, g);
  const undecided = g.whites.filter((i) => finalState[i] === UNKNOWN).length;
  const outcome = !res.ok
    ? "contradiction"
    : solved
      ? "solved"
      : "unsolved_propagation_only";

  return {
    agent_id: "baseline_local_prop_v1",
    agent_tier: "baseline",
    solved,
    outcome,
    budget_exceeded: false,
    nodes_expanded: 1,
    prop_steps: res.forced.length,
    backtracks: 0,
    undecided_cells: undecided,
    actions,
    final_state_encoded: encodeState(finalState, g),
  };
}

/**
 * TAS policy: CSP constraint propagation + MRV backtracking (darkest cell, fewest candidates).
 */
export function runTasCspMrv(scenario, nodeBudget = NODE_BUDGET) {
  const g = geom(scenario.puzzle);
  let nodesExpanded = 0;
  let propSteps = 0;
  let backtracks = 0;
  let budgetExceeded = false;
  let solvedState = null;
  let bestActions = [];

  const search = (state, trail) => {
    if (solvedState || budgetExceeded) return;
    nodesExpanded++;
    if (nodesExpanded > nodeBudget) {
      budgetExceeded = true;
      return;
    }

    const res = propagate(state, g);
    propSteps += res.forced.length;
    const localActions = res.forced.map((i) => fmtAction(i, state[i], g.cols, "prop"));
    if (!res.ok) {
      backtracks++;
      return;
    }

    const nextTrail = trail.concat(localActions);
    const cell = chooseCellMRV(state, g);
    if (cell === -1) {
      const done = state.slice();
      for (const i of g.whites) if (done[i] === UNKNOWN) done[i] = EMPTY;
      if (isSolved(done, g) && isWin(done, g)) {
        solvedState = done;
        bestActions = nextTrail;
        return;
      }
      backtracks++;
      return;
    }

    for (const val of [BULB, EMPTY]) {
      if (solvedState || budgetExceeded) return;
      const next = state.slice();
      next[cell] = val;
      search(next, nextTrail.concat([fmtAction(cell, val, g.cols, "mrv")]));
    }
  };

  search(initialState(g), []);

  const solved = solvedState !== null && isSolved(solvedState, g) && isWin(solvedState, g);
  const outcome = solved
    ? "solved"
    : budgetExceeded
      ? "budget_exceeded"
      : "unsatisfiable";
  const finalState = solvedState || initialState(g);

  return {
    agent_id: "tas_csp_mrv_v1",
    agent_tier: "tas",
    solved,
    outcome,
    budget_exceeded: budgetExceeded,
    nodes_expanded: nodesExpanded,
    prop_steps: propSteps,
    backtracks,
    undecided_cells: g.whites.filter((i) => finalState[i] === UNKNOWN).length,
    actions: bestActions,
    final_state_encoded: encodeState(finalState, g),
  };
}
