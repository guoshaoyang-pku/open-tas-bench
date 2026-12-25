import { parsePuzzle, renderSolutionGrid } from "./adapter.mjs";

function edgesToActions(graph, counts) {
  const actions = [];
  for (let i = 0; i < graph.edges.length; i++) {
    const cnt = counts[i];
    if (cnt > 0) {
      const e = graph.edges[i];
      actions.push(`B:${e.u}-${e.v}:${cnt}`);
    }
  }
  return actions;
}

/**
 * Constraint propagation for Hashiwokakero.
 * Each edge e has domain [minB[e], maxB[e]] subset of [0, 2].
 * Returns true if consistent, false if contradiction found.
 */
function propagate(graph, minB, maxB) {
  const nIslands = graph.islands.length;
  const nEdges = graph.edges.length;
  let changed = true;

  while (changed) {
    changed = false;

    // 1. Crossing exclusion: if minB[e] > 0, all crossing edges must be 0.
    for (let i = 0; i < nEdges; i++) {
      if (minB[i] > 0) {
        for (const j of graph.edges[i].crossings) {
          if (maxB[j] !== 0) {
            if (minB[j] > 0) return false;
            maxB[j] = 0;
            changed = true;
          }
        }
      }
    }

    // 2. Island degree bounds & forced-edge deduction.
    for (let u = 0; u < nIslands; u++) {
      const isl = graph.islands[u];
      let sumMin = 0;
      let sumMax = 0;
      for (const eid of isl.incident) {
        sumMin += minB[eid];
        sumMax += maxB[eid];
      }
      if (sumMin > isl.target || sumMax < isl.target) return false;

      const rem = isl.target - sumMin;
      const slack = sumMax - sumMin;

      if (rem === 0 && slack > 0) {
        for (const eid of isl.incident) {
          if (maxB[eid] !== minB[eid]) {
            maxB[eid] = minB[eid];
            changed = true;
          }
        }
      } else if (rem === slack && slack > 0) {
        for (const eid of isl.incident) {
          if (minB[eid] !== maxB[eid]) {
            minB[eid] = maxB[eid];
            changed = true;
          }
        }
      } else {
        for (const eid of isl.incident) {
          const cap = maxB[eid] - minB[eid];
          if (cap <= 0) continue;
          const otherMax = slack - cap;
          const need = rem - otherMax;
          if (need > 0) {
            const newMin = minB[eid] + need;
            if (newMin > maxB[eid]) return false;
            if (newMin > minB[eid]) {
              minB[eid] = newMin;
              changed = true;
            }
          }
          if (rem < cap) {
            const newMax = minB[eid] + rem;
            if (newMax < minB[eid]) return false;
            if (newMax < maxB[eid]) {
              maxB[eid] = newMax;
              changed = true;
            }
          }
        }
      }

      // 3. Isolation pruning (no isolated 2-island component when N > 2).
      if (nIslands > 2 && isl.target === 1) {
        for (const eid of isl.incident) {
          const e = graph.edges[eid];
          const v = e.u === u ? e.v : e.u;
          if (graph.islands[v].target === 1 && maxB[eid] > 0) {
            if (minB[eid] > 0) return false;
            maxB[eid] = 0;
            changed = true;
          }
        }
      }
      if (nIslands > 2 && isl.target === 2) {
        for (const eid of isl.incident) {
          const e = graph.edges[eid];
          const v = e.u === u ? e.v : e.u;
          if (graph.islands[v].target === 2 && maxB[eid] === 2) {
            if (minB[eid] === 2) return false;
            maxB[eid] = 1;
            changed = true;
          }
        }
      }
    }

    // 4. Connectedness pruning:
    // (a) No closed connected component of satisfied islands smaller than N.
    const visited = new Uint8Array(nIslands);
    for (let s = 0; s < nIslands; s++) {
      if (visited[s]) continue;
      let allSatisfied = true;
      let size = 0;
      const stack = [s];
      visited[s] = 1;
      while (stack.length > 0) {
        const cur = stack.pop();
        size++;
        let curMin = 0;
        for (const eid of graph.islands[cur].incident) curMin += minB[eid];
        if (curMin !== graph.islands[cur].target) allSatisfied = false;
        for (const eid of graph.islands[cur].incident) {
          if (minB[eid] <= 0) continue;
          const e = graph.edges[eid];
          const nxt = e.u === cur ? e.v : e.u;
          if (!visited[nxt]) {
            visited[nxt] = 1;
            stack.push(nxt);
          }
        }
      }
      if (allSatisfied && size < nIslands) return false;
    }

    // (b) Full-potential reachability using edges with maxB > 0.
    if (nIslands > 1) {
      const reach = new Uint8Array(nIslands);
      const stack = [0];
      reach[0] = 1;
      let count = 1;
      while (stack.length > 0) {
        const cur = stack.pop();
        for (const eid of graph.islands[cur].incident) {
          if (maxB[eid] <= 0) continue;
          const e = graph.edges[eid];
          const nxt = e.u === cur ? e.v : e.u;
          if (!reach[nxt]) {
            reach[nxt] = 1;
            count++;
            stack.push(nxt);
          }
        }
      }
      if (count < nIslands) return false;
    }
  }

  return true;
}

/**
 * Exact Hashiwokakero solver using constraint propagation + MRV backtracking.
 * Finds up to `limit` distinct solutions.
 */
export function findSolutions(grid, limit = 2, maxNodes = 200000) {
  const graph = parsePuzzle(grid);
  const nEdges = graph.edges.length;
  const nIslands = graph.islands.length;
  const minB = new Int8Array(nEdges);
  const maxB = new Int8Array(nEdges);
  maxB.fill(2);

  const solutions = [];
  let nodes = 0;
  let aborted = false;

  function dfs(lo, hi) {
    if (solutions.length >= limit || aborted) return;
    if (!propagate(graph, lo, hi)) return;

    // Choose unassigned edge using MRV (island with smallest remaining slack).
    let bestEdge = -1;
    let bestScore = Infinity;
    for (let u = 0; u < nIslands; u++) {
      const isl = graph.islands[u];
      let sumMin = 0;
      let sumMax = 0;
      let cand = -1;
      for (const eid of isl.incident) {
        sumMin += lo[eid];
        sumMax += hi[eid];
        if (lo[eid] < hi[eid] && cand === -1) cand = eid;
      }
      if (cand !== -1) {
        const slack = sumMax - sumMin;
        if (slack < bestScore) {
          bestScore = slack;
          bestEdge = cand;
        }
      }
    }

    if (bestEdge === -1) {
      // All edges assigned; verify connectivity and save solution.
      solutions.push(Int8Array.from(lo));
      return;
    }

    nodes++;
    if (nodes > maxNodes) {
      aborted = true;
      return;
    }

    // Try values deterministically from highest to lowest.
    for (let val = hi[bestEdge]; val >= lo[bestEdge]; val--) {
      if (solutions.length >= limit || aborted) return;
      const nLo = Int8Array.from(lo);
      const nHi = Int8Array.from(hi);
      nLo[bestEdge] = val;
      nHi[bestEdge] = val;
      dfs(nLo, nHi);
    }
  }

  dfs(minB, maxB);

  return {
    graph,
    solutions,
    nodes,
    aborted,
    solved: solutions.length > 0,
    multipleSolutions: solutions.length > 1,
    solutionGrid: solutions.length > 0 ? renderSolutionGrid(graph, solutions[0]) : null,
  };
}

/**
 * Weaker baseline: single-pass forced-bridge deduction only.
 * Checks each island once with zero iteration, zero isolation pruning, zero backtracking.
 */
export function solveBaselineGreedyForced(puzzle) {
  const t0 = process.hrtime.bigint();
  const graph = parsePuzzle(puzzle.board);
  const counts = new Int8Array(graph.edges.length);

  for (const isl of graph.islands) {
    // Available incident edges that do not cross an already-placed bridge
    const avail = [];
    for (const eid of isl.incident) {
      const e = graph.edges[eid];
      const blocked = e.crossings.some((cid) => counts[cid] > 0);
      if (!blocked) avail.push(eid);
    }
    if (avail.length === 0) continue;

    // Single-pass forced rules:
    // 1. Only 1 available neighbor: put all remaining bridges (up to 2)
    if (avail.length === 1) {
      const eid = avail[0];
      let curSum = 0;
      for (const f of isl.incident) curSum += counts[f];
      const rem = isl.target - curSum;
      if (rem > 0) {
        counts[eid] = Math.min(2, counts[eid] + rem);
      }
      continue;
    }

    // 2. Remaining degree == 2 * avail.length: 2 bridges on every available edge
    let curSum = 0;
    for (const f of isl.incident) curSum += counts[f];
    const maxRemCap = avail.reduce((acc, eid) => acc + (2 - counts[eid]), 0);
    const rem = isl.target - curSum;

    if (rem > 0 && rem === maxRemCap) {
      for (const eid of avail) counts[eid] = 2;
    } else if (rem > 0 && rem === maxRemCap - 1) {
      // At least 1 bridge on every unfilled available edge
      for (const eid of avail) {
        if (counts[eid] === 0) counts[eid] = 1;
      }
    }
  }

  const actions = edgesToActions(graph, counts);
  const elapsedSec = Number(process.hrtime.bigint() - t0) / 1e9;
  return {
    agentId: "baseline_greedy_forced_v1",
    actions,
    solverNodes: 0,
    uniqueComplete: null,
    elapsedSec: Number(elapsedSec.toFixed(6)),
  };
}

/**
 * Exact deterministic TAS solver: constraint propagation + MRV backtracking.
 */
export function solveTasExactCspBt(puzzle) {
  const t0 = process.hrtime.bigint();
  const res = findSolutions(puzzle.board, 2, 200000);
  const actions = res.solutions.length > 0 ? edgesToActions(res.graph, res.solutions[0]) : [];
  const elapsedSec = Number(process.hrtime.bigint() - t0) / 1e9;
  return {
    agentId: "tas_exact_csp_bt_v1",
    actions,
    solverNodes: res.nodes,
    uniqueComplete: res.solved && !res.multipleSolutions && !res.aborted,
    elapsedSec: Number(elapsedSec.toFixed(6)),
  };
}
