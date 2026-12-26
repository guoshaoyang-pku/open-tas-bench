"use strict";

const Klotski = require("./vendor/klotski.js");
const {
  cloneBlocks,
  buildGrid,
  canMove,
  applyMoveInPlace,
  isGoal,
  canonicalKey,
  mulberry32,
} = require("./engine.js");

/**
 * Weaker baseline: deterministic bounded greedy DFS guided by Manhattan distance
 * of the 2x2 Cao Cao block to the escape point, with no mirror symmetry
 * canonicalization and a strict node-expansion budget.
 */
function solveBaselineGreedyDFS(level, options = {}) {
  const maxNodes = options.maxNodes || 20000;
  const maxDepth = options.maxDepth || 300;
  const [rows, cols] = level.boardSize;
  const [er, ec] = level.escapePoint;

  const startBlocks = cloneBlocks(level.blocks);
  const startGrid = buildGrid(startBlocks, rows, cols);
  const visited = new Set([canonicalKey(startGrid, startBlocks, rows, cols, false)]);

  // Explicit stack of { blocks, grid, path, depth }
  const stack = [{ blocks: startBlocks, grid: startGrid, path: [], depth: 0 }];
  let expanded = 0;

  while (stack.length > 0 && expanded < maxNodes) {
    const cur = stack.pop();
    expanded++;

    if (isGoal(cur.blocks, level.escapePoint)) {
      return {
        solved: true,
        status: "solved",
        moves: cur.path,
        expandedNodes: expanded,
        visitedStates: visited.size,
      };
    }
    if (cur.depth >= maxDepth) continue;

    // Generate legal moves and sort so the lowest heuristic is pushed LAST (popped first)
    const candidates = [];
    for (let i = 0; i < cur.blocks.length; i++) {
      for (let d = 0; d < 4; d++) {
        if (!canMove(cur.grid, cur.blocks, i, d, rows, cols)) continue;
        const nb = cloneBlocks(cur.blocks);
        const ng = new Int8Array(cur.grid);
        applyMoveInPlace(ng, nb, i, d, rows, cols);
        const key = canonicalKey(ng, nb, rows, cols, false);
        if (visited.has(key)) continue;
        visited.add(key);
        const h = Math.abs(nb[0].row - er) + Math.abs(nb[0].col - ec);
        candidates.push({ blocks: nb, grid: ng, move: { blockIdx: i, dirIdx: d }, h });
      }
    }

    // Reverse sort: worst h pushed first, best h popped first (tie-break: blockIdx asc, dirIdx asc)
    candidates.sort((a, b) => {
      if (b.h !== a.h) return b.h - a.h;
      if (b.move.blockIdx !== a.move.blockIdx) return b.move.blockIdx - a.move.blockIdx;
      return b.move.dirIdx - a.move.dirIdx;
    });

    for (let k = 0; k < candidates.length; k++) {
      const c = candidates[k];
      stack.push({
        blocks: c.blocks,
        grid: c.grid,
        path: cur.path.concat([c.move]),
        depth: cur.depth + 1,
      });
    }
  }

  return {
    solved: false,
    status: expanded >= maxNodes ? "budget_exceeded" : "unsolved",
    moves: [],
    expandedNodes: expanded,
    visitedStates: visited.size,
  };
}

/**
 * Optimal deterministic TAS solver: upstream jeantimex/klotski BFS with
 * left-right mirror symmetry canonicalization and seeded Math.random for
 * deterministic Zobrist table initialization.
 */
function solveOptimalUpstream(level, rngSeed = 42) {
  const origRandom = Math.random;
  Math.random = mulberry32(rngSeed);
  let moves = null;
  let mergedCount = 0;
  try {
    const klotski = new Klotski();
    moves = klotski.solve({
      blocks: level.blocks.map((b) => ({
        shape: [b.shape[0], b.shape[1]],
        position: [b.position[0], b.position[1]],
        ...(b.directions ? { directions: b.directions.slice() } : {}),
      })),
      boardSize: [level.boardSize[0], level.boardSize[1]],
      escapePoint: [level.escapePoint[0], level.escapePoint[1]],
      singleMove: true,
      useMirror: true,
    });
    if (moves) {
      mergedCount = klotski.mergeSteps(moves).length;
    }
  } finally {
    Math.random = origRandom;
  }

  if (!moves) {
    return {
      solved: false,
      status: "unsolved",
      moves: [],
      mergedSteps: 0,
    };
  }
  return {
    solved: true,
    status: "solved",
    moves: moves.map((m) => ({ blockIdx: m.blockIdx, dirIdx: m.dirIdx })),
    mergedSteps: mergedCount,
  };
}

module.exports = { solveBaselineGreedyDFS, solveOptimalUpstream };
