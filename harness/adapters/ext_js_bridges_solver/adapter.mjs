import crypto from "node:crypto";

export const UPSTREAM_REPO = "https://github.com/tonivrbic/bridges-solver";
export const UPSTREAM_COMMIT = "8d168c393b42c423fd2081be36b5accd548fbe98";
export const UPSTREAM_VERSION = "1.4.0";
export const UPSTREAM_LICENSE = "MIT";

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

export function extractIslands(board) {
  const rows = board.length;
  const cols = board[0].length;
  const islands = [];
  const gridIdx = Array.from({ length: rows }, () => Array(cols).fill(-1));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const val = board[r][c];
      if (val > 0) {
        gridIdx[r][c] = islands.length;
        islands.push({ id: islands.length, r, c, req: val });
      }
    }
  }
  return { rows, cols, islands, gridIdx };
}

export function buildEdges(board) {
  const { rows, cols, islands, gridIdx } = extractIslands(board);
  const edges = [];
  const edgeMap = new Map();
  const adj = islands.map(() => []);

  for (let i = 0; i < islands.length; i++) {
    const a = islands[i];
    // Right neighbor
    for (let c = a.c + 1; c < cols; c++) {
      const j = gridIdx[a.r][c];
      if (j !== -1) {
        const edge = {
          id: edges.length,
          u: i,
          v: j,
          r1: a.r,
          c1: a.c,
          r2: a.r,
          c2: c,
          dir: "H",
        };
        edges.push(edge);
        edgeMap.set(`${a.r},${a.c}->${a.r},${c}`, edge.id);
        adj[i].push(edge.id);
        adj[j].push(edge.id);
        break;
      }
    }
    // Down neighbor
    for (let r = a.r + 1; r < rows; r++) {
      const j = gridIdx[r][a.c];
      if (j !== -1) {
        const edge = {
          id: edges.length,
          u: i,
          v: j,
          r1: a.r,
          c1: a.c,
          r2: r,
          c2: a.c,
          dir: "V",
        };
        edges.push(edge);
        edgeMap.set(`${a.r},${a.c}->${r},${a.c}`, edge.id);
        adj[i].push(edge.id);
        adj[j].push(edge.id);
        break;
      }
    }
  }

  // Compute crossing pairs (strictly interior intersection)
  const crossings = edges.map(() => []);
  for (let i = 0; i < edges.length; i++) {
    const e1 = edges[i];
    if (e1.dir !== "H") continue;
    for (let j = 0; j < edges.length; j++) {
      const e2 = edges[j];
      if (e2.dir !== "V") continue;
      if (
        e1.c1 < e2.c1 &&
        e2.c1 < e1.c2 &&
        e2.r1 < e1.r1 &&
        e1.r1 < e2.r2
      ) {
        crossings[i].push(j);
        crossings[j].push(i);
      }
    }
  }

  return { rows, cols, islands, gridIdx, edges, edgeMap, adj, crossings };
}

export function extractBridgeActionsFromSolution(board, solutionMatrix) {
  const { edges } = buildEdges(board);
  const actions = [];
  for (const e of edges) {
    let count = 0;
    if (e.dir === "H") {
      if (e.c2 - e.c1 > 1) {
        const ch = String(solutionMatrix[e.r1][e.c1 + 1]);
        if (ch === "-") count = 1;
        else if (ch === "=") count = 2;
      }
    } else {
      if (e.r2 - e.r1 > 1) {
        const ch = String(solutionMatrix[e.r1 + 1][e.c1]);
        if (ch === "|") count = 1;
        else if (ch === "$") count = 2;
      }
    }
    if (count > 0) {
      actions.push({ r1: e.r1, c1: e.c1, r2: e.r2, c2: e.c2, count });
    }
  }
  return actions;
}

export function replayPuzzle(puzzle, actions) {
  const board = puzzle.board;
  const { rows, cols, islands, edges, edgeMap, adj, crossings } = buildEdges(board);
  const bridgeCount = Array(edges.length).fill(0);
  let errors = 0;

  for (const act of actions) {
    const r1 = act.r1;
    const c1 = act.c1;
    const r2 = act.r2;
    const c2 = act.c2;
    const key =
      r1 < r2 || (r1 === r2 && c1 < c2)
        ? `${r1},${c1}->${r2},${c2}`
        : `${r2},${c2}->${r1},${c1}`;
    const eid = edgeMap.get(key);
    if (eid === undefined) {
      errors++;
      continue;
    }
    const cnt = act.count;
    if (cnt !== 1 && cnt !== 2) {
      errors++;
      continue;
    }
    bridgeCount[eid] = cnt;
  }

  // Crossing errors
  let crossingErrors = 0;
  for (let i = 0; i < edges.length; i++) {
    if (bridgeCount[i] === 0) continue;
    for (const j of crossings[i]) {
      if (i < j && bridgeCount[j] > 0) {
        crossingErrors++;
      }
    }
  }

  // Degree check
  let unsatisfiedIslands = 0;
  let overSatisfiedIslands = 0;
  for (let i = 0; i < islands.length; i++) {
    let sum = 0;
    for (const eid of adj[i]) sum += bridgeCount[eid];
    if (sum !== islands[i].req) unsatisfiedIslands++;
    if (sum > islands[i].req) overSatisfiedIslands++;
  }

  // Connectivity BFS
  const visited = Array(islands.length).fill(false);
  let visitedCount = 0;
  if (islands.length > 0) {
    const queue = [0];
    visited[0] = true;
    while (queue.length > 0) {
      const u = queue.shift();
      visitedCount++;
      for (const eid of adj[u]) {
        if (bridgeCount[eid] > 0) {
          const e = edges[eid];
          const v = e.u === u ? e.v : e.u;
          if (!visited[v]) {
            visited[v] = true;
            queue.push(v);
          }
        }
      }
    }
  }
  const connected = islands.length > 0 && visitedCount === islands.length;
  const totalBridges = bridgeCount.reduce((a, b) => a + b, 0);
  const solved =
    errors === 0 &&
    crossingErrors === 0 &&
    overSatisfiedIslands === 0 &&
    unsatisfiedIslands === 0 &&
    connected;

  const actionsSha256 = sha256Hex(JSON.stringify(actions));
  const statePayload = {
    level_id: puzzle.level_id,
    rows,
    cols,
    edge_counts: bridgeCount,
    solved,
    connected,
    unsatisfied_islands: unsatisfiedIslands,
    crossing_errors: crossingErrors,
    errors,
  };
  const stateSha256 = sha256Hex(JSON.stringify(statePayload));

  return {
    solved,
    connected,
    unsatisfiedIslands,
    overSatisfiedIslands,
    crossingErrors,
    errors,
    totalBridges,
    actionsSha256,
    stateSha256,
  };
}

export function computeDeterminismHash(levelId, rngSeed, actions, stateSha256) {
  return sha256Hex(
    JSON.stringify({
      level_id: levelId,
      rng_seed: rngSeed,
      actions,
      state_sha256: stateSha256,
    })
  );
}
