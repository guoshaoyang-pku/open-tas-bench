import { AKARI_WHITE, adjacent, akariSight, validAkari } from './adapter.mjs';

function stateToActions(clues, state, n) {
  const actions = [];
  for (let i = 0; i < state.length; i++) {
    if (clues[i] === AKARI_WHITE && state[i] === 1) {
      const r = Math.floor(i / n);
      const c = i % n;
      actions.push(`B:${r},${c}`);
    }
  }
  return actions;
}

/**
 * Weaker baseline: single-pass forced-bulb deduction only.
 * 1) Single pass over numbered walls: clue==0 blocks neighbors; clue==unknown places bulbs.
 * 2) Single pass over white cells: unlit cell with only 1 available sightline cell gets a bulb.
 * No fixed-point iteration, no multi-step propagation, no backtracking.
 */
export function solveBaselineSinglePass(spec) {
  const t0 = performance.now();
  const n = spec.size;
  const clues = spec.clues;
  const sight = akariSight(clues, n);
  // -1 unknown, 0 blocked/empty, 1 bulb
  const a = clues.map((c) => (c === AKARI_WHITE ? -1 : -2));
  const white = [];
  for (let i = 0; i < clues.length; i++) {
    if (clues[i] === AKARI_WHITE) white.push(i);
  }

  let nodes = 1;
  // Pass 1: numbered wall clues (single pass)
  for (let i = 0; i < clues.length; i++) {
    const clue = clues[i];
    if (clue < 0) continue;
    const neighbors = adjacent(i, n).filter((j) => clues[j] === AKARI_WHITE);
    const bulbs = neighbors.filter((j) => a[j] === 1).length;
    const unknown = neighbors.filter((j) => a[j] === -1);
    if (bulbs === clue) {
      for (const j of unknown) a[j] = 0;
    } else if (bulbs + unknown.length === clue) {
      for (const j of unknown) {
        a[j] = 1;
        for (const k of sight[j]) {
          if (k !== j && a[k] === -1) a[k] = 0;
        }
      }
    }
  }

  // Pass 2: white cells with a unique unlit sightline option (single pass)
  for (const i of white) {
    if (sight[i].some((j) => a[j] === 1)) continue;
    const possible = sight[i].filter((j) => a[j] === -1);
    if (possible.length === 1) {
      const target = possible[0];
      a[target] = 1;
      for (const k of sight[target]) {
        if (k !== target && a[k] === -1) a[k] = 0;
      }
    }
  }

  const result = a.map((v, i) => (clues[i] === AKARI_WHITE ? (v === 1 ? 1 : 0) : -1));
  const actions = stateToActions(clues, result, n);
  const solved = validAkari(clues, result, n, sight);
  const decided = a.filter((v) => v === 0 || v === 1).length;
  const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(6));

  return {
    agent_id: 'baseline_single_pass_forced_v1',
    agent_tier: 'baseline',
    actions,
    reported_solved: solved,
    budget_exceeded: false,
    solver_nodes: nodes,
    backtracks: 0,
    decided_cells: decided,
    total_cells: white.length,
    elapsed_sec: elapsedSec,
  };
}

/**
 * Exact deterministic TAS solver: fixed-point constraint propagation + MRV backtracking.
 */
export function solveExactTas(spec, opts = {}) {
  const t0 = performance.now();
  const maxNodes = opts.maxNodes ?? 200000;
  const n = spec.size;
  const clues = spec.clues;
  const sight = akariSight(clues, n);
  const white = [];
  const numbered = [];
  for (let i = 0; i < clues.length; i++) {
    if (clues[i] === AKARI_WHITE) white.push(i);
    else if (clues[i] >= 0) {
      numbered.push({
        cell: i,
        cells: adjacent(i, n).filter((j) => clues[j] === AKARI_WHITE),
        total: clues[i],
      });
    }
  }

  let nodes = 0;
  let backtracks = 0;
  let budgetExceeded = false;
  let solution = null;

  function propagate(a) {
    while (true) {
      let changed = false;
      for (const i of white) {
        let bulbCount = 0;
        let possibleCount = 0;
        let lastPossible = -1;
        const sc = sight[i];
        if (a[i] === 1) {
          for (let k = 0; k < sc.length; k++) {
            const j = sc[k];
            if (j !== i) {
              if (a[j] === 1) return false;
              if (a[j] === -1) {
                a[j] = 0;
                changed = true;
              }
            }
          }
          bulbCount = 1;
        } else {
          for (let k = 0; k < sc.length; k++) {
            const j = sc[k];
            if (a[j] === 1) {
              bulbCount++;
              break;
            }
            if (a[j] === -1) {
              possibleCount++;
              lastPossible = j;
            }
          }
          if (bulbCount === 0) {
            if (possibleCount === 0) return false;
            if (possibleCount === 1) {
              a[lastPossible] = 1;
              changed = true;
            }
          }
        }
      }
      for (const { cells, total } of numbered) {
        let bulbs = 0;
        let unknown = 0;
        for (let k = 0; k < cells.length; k++) {
          const v = a[cells[k]];
          if (v === 1) bulbs++;
          else if (v === -1) unknown++;
        }
        if (bulbs > total || bulbs + unknown < total) return false;
        if (unknown > 0 && (bulbs === total || bulbs + unknown === total)) {
          const fill = bulbs === total ? 0 : 1;
          for (let k = 0; k < cells.length; k++) {
            const j = cells[k];
            if (a[j] === -1) {
              a[j] = fill;
              changed = true;
            }
          }
        }
      }
      if (!changed) return true;
    }
  }

  function pickBranchCell(a) {
    // MRV over unlit white cells (smallest candidate domain >= 2), tie-break by largest sightline then lowest index.
    let bestCell = -1;
    let bestDomain = Infinity;
    let bestSightLen = -1;
    for (const i of white) {
      const sc = sight[i];
      let lit = false;
      let cand = 0;
      let firstUndecided = -1;
      for (let k = 0; k < sc.length; k++) {
        const j = sc[k];
        if (a[j] === 1) {
          lit = true;
          break;
        }
        if (a[j] === -1) {
          cand++;
          if (firstUndecided === -1) firstUndecided = j;
        }
      }
      if (!lit && cand >= 2) {
        // Choose candidate within this tight domain that maximizes sightline coverage.
        if (cand < bestDomain) {
          bestDomain = cand;
          let chosen = firstUndecided;
          let chosenLen = sight[chosen].length;
          for (let k = 0; k < sc.length; k++) {
            const j = sc[k];
            if (a[j] === -1 && sight[j].length > chosenLen) {
              chosen = j;
              chosenLen = sight[j].length;
            }
          }
          bestCell = chosen;
          bestSightLen = chosenLen;
        } else if (cand === bestDomain) {
          for (let k = 0; k < sc.length; k++) {
            const j = sc[k];
            if (a[j] === -1 && sight[j].length > bestSightLen) {
              bestCell = j;
              bestSightLen = sight[j].length;
            }
          }
        }
      }
    }
    if (bestCell !== -1) return bestCell;
    for (const i of white) {
      if (a[i] === -1) {
        if (bestCell === -1 || sight[i].length > sight[bestCell].length) {
          bestCell = i;
        }
      }
    }
    return bestCell;
  }

  function visit(a) {
    if (solution !== null || budgetExceeded) return;
    if (++nodes > maxNodes) {
      budgetExceeded = true;
      return;
    }
    if (!propagate(a)) return;
    const branch = pickBranchCell(a);
    if (branch === -1) {
      const result = a.map((v, i) => (clues[i] === AKARI_WHITE ? (v === 1 ? 1 : 0) : -1));
      if (validAkari(clues, result, n, sight)) {
        solution = result;
      }
      return;
    }
    for (const val of [1, 0]) {
      if (solution !== null || budgetExceeded) return;
      const next = a.slice();
      next[branch] = val;
      visit(next);
      if (solution === null && !budgetExceeded) backtracks++;
    }
  }

  const init = clues.map((c) => (c === AKARI_WHITE ? -1 : -2));
  visit(init);

  const solved = solution !== null;
  const finalGrid = solved ? solution : clues.map((c) => (c === AKARI_WHITE ? 0 : -1));
  const actions = stateToActions(clues, finalGrid, n);
  const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(6));

  return {
    agent_id: 'tas_csp_prop_bt_v1',
    agent_tier: 'tas',
    actions,
    reported_solved: solved,
    budget_exceeded: budgetExceeded,
    solver_nodes: nodes,
    backtracks,
    decided_cells: solved ? white.length : 0,
    total_cells: white.length,
    elapsed_sec: elapsedSec,
  };
}
