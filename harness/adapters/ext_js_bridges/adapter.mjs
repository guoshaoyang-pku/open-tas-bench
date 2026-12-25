import crypto from "node:crypto";

export const UPSTREAM_REPO = "https://github.com/tonivrbic/bridges-generator";
export const UPSTREAM_COMMIT = "8ef50a81cc2d5f96922dcf3edb1d3d4fe72b59c1";
export const UPSTREAM_VERSION = "1.1.0";
export const UPSTREAM_LICENSE = "MIT";

/**
 * Deterministic Mulberry32 PRNG shim for Math.random().
 */
export function makeMulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function withSeededRandom(seed, fn) {
  const origRandom = Math.random;
  Math.random = makeMulberry32(seed);
  try {
    return fn();
  } finally {
    Math.random = origRandom;
  }
}

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

/**
 * Parse a 2D numeric Hashiwokakero grid (0 = empty, 1..8 = island clue)
 * into islands, candidate edges, incident lists, and crossing pairs.
 */
export function parsePuzzle(grid) {
  const rows = grid.length;
  const cols = grid[0].length;
  const islands = [];
  const islandIndex = new Map();

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const val = Number(grid[r][c]);
      if (val > 0) {
        const id = islands.length;
        islands.push({ id, r, c, target: val, incident: [] });
        islandIndex.set(`${r},${c}`, id);
      }
    }
  }

  const edges = [];
  const edgeByKey = new Map();

  // Horizontal edges
  for (let r = 0; r < rows; r++) {
    let prev = null;
    for (let c = 0; c < cols; c++) {
      const key = `${r},${c}`;
      if (islandIndex.has(key)) {
        const cur = islandIndex.get(key);
        if (prev !== null && c - islands[prev].c > 1) {
          const eid = edges.length;
          const edge = { id: eid, u: prev, v: cur, dir: "H", r, c1: islands[prev].c, c2: c, crossings: [] };
          edges.push(edge);
          edgeByKey.set(`${prev}-${cur}`, eid);
          islands[prev].incident.push(eid);
          islands[cur].incident.push(eid);
        } else if (prev !== null && c - islands[prev].c === 1) {
          // Adjacent islands cannot have a bridge in standard Hashi, though generator prevents adjacency
        }
        prev = cur;
      }
    }
  }

  // Vertical edges
  for (let c = 0; c < cols; c++) {
    let prev = null;
    for (let r = 0; r < rows; r++) {
      const key = `${r},${c}`;
      if (islandIndex.has(key)) {
        const cur = islandIndex.get(key);
        if (prev !== null && r - islands[prev].r > 1) {
          const eid = edges.length;
          const edge = { id: eid, u: prev, v: cur, dir: "V", c, r1: islands[prev].r, r2: r, crossings: [] };
          edges.push(edge);
          edgeByKey.set(`${prev}-${cur}`, eid);
          islands[prev].incident.push(eid);
          islands[cur].incident.push(eid);
        }
        prev = cur;
      }
    }
  }

  // Crossing pairs (strict interior intersection between H and V edges)
  for (let i = 0; i < edges.length; i++) {
    if (edges[i].dir !== "H") continue;
    const h = edges[i];
    for (let j = 0; j < edges.length; j++) {
      if (edges[j].dir !== "V") continue;
      const v = edges[j];
      if (v.c > h.c1 && v.c < h.c2 && h.r > v.r1 && h.r < v.r2) {
        h.crossings.push(j);
        v.crossings.push(i);
      }
    }
  }

  return { rows, cols, grid, islands, edges, edgeByKey };
}

/**
 * Render bridge assignment array into upstream bridges-generator string grid format:
 *   "0" = empty, "1".."8" = island, "-"/"=" = H single/double, "|"/"$" = V single/double.
 */
export function renderSolutionGrid(graph, counts) {
  const out = Array.from({ length: graph.rows }, (_, r) =>
    Array.from({ length: graph.cols }, (_, c) => (graph.grid[r][c] > 0 ? String(graph.grid[r][c]) : "0")),
  );
  for (let i = 0; i < graph.edges.length; i++) {
    const cnt = counts[i];
    if (cnt <= 0) continue;
    const e = graph.edges[i];
    if (e.dir === "H") {
      const ch = cnt === 2 ? "=" : "-";
      for (let c = e.c1 + 1; c < e.c2; c++) {
        out[e.r][c] = ch;
      }
    } else {
      const ch = cnt === 2 ? "$" : "|";
      for (let r = e.r1 + 1; r < e.r2; r++) {
        out[r][e.c] = ch;
      }
    }
  }
  return out;
}

/**
 * Verify a sequence of actions ("B:<u_id>-<v_id>:<count>") on a puzzle.
 */
export function replayPuzzle(puzzle, actions) {
  const graph = parsePuzzle(puzzle.board);
  const counts = new Int8Array(graph.edges.length);
  let errors = 0;

  for (const act of actions) {
    if (typeof act !== "string" || !act.startsWith("B:")) {
      errors++;
      continue;
    }
    const parts = act.split(":");
    if (parts.length !== 3) {
      errors++;
      continue;
    }
    const [uStr, vStr] = parts[1].split("-");
    const u = Number(uStr);
    const v = Number(vStr);
    const cnt = Number(parts[2]);
    const a = Math.min(u, v);
    const b = Math.max(u, v);
    const eid = graph.edgeByKey.get(`${a}-${b}`);
    if (eid === undefined || !Number.isInteger(cnt) || cnt < 0 || cnt > 2) {
      errors++;
      continue;
    }
    counts[eid] = cnt;
  }

  // Check crossing conflicts
  let crossingErrors = 0;
  for (let i = 0; i < graph.edges.length; i++) {
    if (counts[i] <= 0) continue;
    for (const j of graph.edges[i].crossings) {
      if (j > i && counts[j] > 0) {
        crossingErrors++;
      }
    }
  }
  errors += crossingErrors;

  // Check island degrees
  let unsatisfiedIslands = 0;
  let overfilledIslands = 0;
  for (const isl of graph.islands) {
    let sum = 0;
    for (const eid of isl.incident) sum += counts[eid];
    if (sum !== isl.target) unsatisfiedIslands++;
    if (sum > isl.target) {
      overfilledIslands++;
      errors++;
    }
  }

  // Connectivity check via BFS
  let connected = false;
  if (graph.islands.length === 0) {
    connected = true;
  } else {
    const visited = new Uint8Array(graph.islands.length);
    const q = [0];
    visited[0] = 1;
    let seen = 1;
    while (q.length > 0) {
      const cur = q.pop();
      for (const eid of graph.islands[cur].incident) {
        if (counts[eid] <= 0) continue;
        const e = graph.edges[eid];
        const nxt = e.u === cur ? e.v : e.u;
        if (!visited[nxt]) {
          visited[nxt] = 1;
          seen++;
          q.push(nxt);
        }
      }
    }
    connected = seen === graph.islands.length;
  }

  const solved = errors === 0 && unsatisfiedIslands === 0 && connected;
  const solutionGrid = renderSolutionGrid(graph, counts);
  const actionsSha256 = sha256Hex(JSON.stringify(actions));
  const statePayload = JSON.stringify({
    grid: solutionGrid,
    solved,
    connected,
    errors,
    unsatisfiedIslands,
    overfilledIslands,
  });
  const stateSha256 = sha256Hex(statePayload);

  return {
    solved,
    connected,
    errors,
    unsatisfiedIslands,
    overfilledIslands,
    crossingErrors,
    bridgeEdits: actions.length,
    totalBridges: counts.reduce((acc, v) => acc + v, 0),
    actionsSha256,
    stateSha256,
    solutionGrid,
  };
}

export function computeDeterminismHash(levelId, seed, actions, stateSha256) {
  return sha256Hex(`${levelId}|${seed}|${JSON.stringify(actions)}|${stateSha256}`);
}
