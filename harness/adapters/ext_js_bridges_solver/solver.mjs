import { createRequire } from "node:module";
import { buildEdges, extractBridgeActionsFromSolution } from "./adapter.mjs";

const require = createRequire(import.meta.url);

/**
 * Weak baseline: single-pass forced-bridge deduction only.
 * Places bridges on an island's open incident edges when:
 *  - remaining == openCap (all remaining bridges are forced to max)
 *  - remaining == openCap - 1 (at least 1 bridge forced on every open edge)
 * Single pass only: no iteration, no isolation pruning, no backtracking.
 */
export function solveBaselineSinglePassForced(puzzle) {
  const t0 = process.hrtime.bigint();
  const { islands, edges, adj, crossings } = buildEdges(puzzle.board);
  const bridgeCount = Array(edges.length).fill(0);
  const blocked = Array(edges.length).fill(false);

  const setBridge = (eid, val) => {
    if (val > bridgeCount[eid]) {
      bridgeCount[eid] = val;
      for (const x of crossings[eid]) blocked[x] = true;
    }
  };

  for (let i = 0; i < islands.length; i++) {
    let used = 0;
    const open = [];
    for (const eid of adj[i]) {
      used += bridgeCount[eid];
      if (!blocked[eid] && bridgeCount[eid] < 2) {
        const e = edges[eid];
        const other = e.u === i ? e.v : e.u;
        let otherUsed = 0;
        for (const oeid of adj[other]) otherUsed += bridgeCount[oeid];
        const otherRem = islands[other].req - otherUsed;
        const cap = Math.min(2 - bridgeCount[eid], otherRem);
        if (cap > 0) open.push({ eid, cap });
      }
    }
    const rem = islands[i].req - used;
    if (rem <= 0 || open.length === 0) continue;
    const totalCap = open.reduce((s, o) => s + o.cap, 0);
    if (rem === totalCap) {
      for (const o of open) setBridge(o.eid, bridgeCount[o.eid] + o.cap);
    } else if (rem === totalCap - 1) {
      for (const o of open) {
        if (o.cap === 2) setBridge(o.eid, bridgeCount[o.eid] + 1);
      }
    }
  }

  const actions = [];
  for (let i = 0; i < edges.length; i++) {
    if (bridgeCount[i] > 0) {
      const e = edges[i];
      actions.push({ r1: e.r1, c1: e.c1, r2: e.r2, c2: e.c2, count: bridgeCount[i] });
    }
  }
  const elapsedSec = Number(process.hrtime.bigint() - t0) / 1e9;
  return {
    agentId: "baseline_single_pass_forced_v1",
    actions,
    upstreamSolved: null,
    solverSteps: 1,
    elapsedSec,
  };
}

/**
 * Upstream deterministic TAS solver: tonivrbic/bridges-solver lib/index.cjs.js
 * Runs solver(board, depth=2, checkForMultipleSolutions=false).
 */
export function makeUpstreamSolver(cjsPath) {
  const { solver } = require(cjsPath);
  return function solveUpstreamBridgesSolver(puzzle) {
    const t0 = process.hrtime.bigint();
    const matrixCopy = puzzle.board.map((row) => row.slice());
    const result = solver(matrixCopy, 2, false);
    const elapsedSec = Number(process.hrtime.bigint() - t0) / 1e9;
    const solutionMatrix =
      result.solution ||
      (result.steps && result.steps.length > 0 ? result.steps[result.steps.length - 1] : null);
    const actions = solutionMatrix
      ? extractBridgeActionsFromSolution(puzzle.board, solutionMatrix)
      : [];
    return {
      agentId: "tas_upstream_bridges_solver_v1",
      actions,
      upstreamSolved: Boolean(result.solved),
      solverSteps: result.steps ? result.steps.length : 0,
      elapsedSec,
    };
  };
}
