import crypto from "node:crypto";
import "./ts_shim.mjs";

const { HitoriBoard } = await import("./upstream/src/index.ts");

export const GAME_ID = "ext_ts_sondregj_hitori";
export const UPSTREAM_REPO = "https://github.com/sondregj/hitori";
export const UPSTREAM_COMMIT = "c702dab96da7e1a686a516e11f0196c9110ab388";
export const UPSTREAM_LICENSE = "MIT";
export const METRIC_LABEL = "Nodes Expanded";

const UNDECIDED = 0;
const WHITE = 1;
const BLACK = 2;

const DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

function sha256(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function stateToString(state, n) {
  const chars = new Array(n * n);
  for (let i = 0; i < n * n; i++) {
    chars[i] = state[i] === BLACK ? "B" : state[i] === WHITE ? "W" : ".";
  }
  return chars.join("");
}

function verifyWithUpstream(grid, state) {
  const n = grid.length;
  const board = HitoriBoard.from2DArray(grid);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const s = state[r * n + c];
      if (s === BLACK) {
        board.rows[r].cells[c].confirmedBlack = true;
        board.rows[r].cells[c].confirmedWhite = false;
      } else if (s === WHITE) {
        board.rows[r].cells[c].confirmedBlack = false;
        board.rows[r].cells[c].confirmedWhite = true;
      }
    }
  }
  return board.solved();
}

function isNonBlackConnected(state, n) {
  let start = -1;
  let total = 0;
  for (let i = 0; i < n * n; i++) {
    if (state[i] !== BLACK) {
      total++;
      if (start === -1) start = i;
    }
  }
  if (total === 0) return false;
  const visited = new Uint8Array(n * n);
  const queue = new Int32Array(n * n);
  let head = 0;
  let tail = 0;
  visited[start] = 1;
  queue[tail++] = start;
  let seen = 1;
  while (head < tail) {
    const idx = queue[head++];
    const r = (idx / n) | 0;
    const c = idx % n;
    for (let d = 0; d < 4; d++) {
      const nr = r + DIRS[d][0];
      const nc = c + DIRS[d][1];
      if (nr >= 0 && nr < n && nc >= 0 && nc < n) {
        const ni = nr * n + nc;
        if (!visited[ni] && state[ni] !== BLACK) {
          visited[ni] = 1;
          queue[tail++] = ni;
          seen++;
        }
      }
    }
  }
  return seen === total;
}

function findArticulationPoints(state, n) {
  const N = n * n;
  const disc = new Int32Array(N);
  const low = new Int32Array(N);
  const parent = new Int32Array(N).fill(-1);
  const isAP = new Uint8Array(N);
  let start = -1;
  let nonBlackCount = 0;
  for (let i = 0; i < N; i++) {
    if (state[i] !== BLACK) {
      nonBlackCount++;
      if (start === -1) start = i;
    }
  }
  if (nonBlackCount <= 1) return { connected: nonBlackCount === 1, isAP };

  // Iterative Tarjan articulation points
  const nextDir = new Int8Array(N);
  const childCount = new Int32Array(N);
  const stack = new Int32Array(N);
  let timer = 1;
  let sp = 0;
  let visitedCount = 1;
  disc[start] = low[start] = timer++;
  stack[sp++] = start;

  while (sp > 0) {
    const u = stack[sp - 1];
    const r = (u / n) | 0;
    const c = u % n;
    if (nextDir[u] < 4) {
      const d = nextDir[u]++;
      const nr = r + DIRS[d][0];
      const nc = c + DIRS[d][1];
      if (nr < 0 || nr >= n || nc < 0 || nc >= n) continue;
      const v = nr * n + nc;
      if (state[v] === BLACK) continue;
      if (disc[v] === 0) {
        parent[v] = u;
        childCount[u]++;
        disc[v] = low[v] = timer++;
        visitedCount++;
        stack[sp++] = v;
      } else if (v !== parent[u]) {
        if (disc[v] < low[u]) low[u] = disc[v];
      }
    } else {
      sp--;
      const p = parent[u];
      if (p !== -1) {
        if (low[u] < low[p]) low[p] = low[u];
        if (parent[p] === -1 && childCount[p] > 1) isAP[p] = 1;
        if (parent[p] !== -1 && low[u] >= disc[p]) isAP[p] = 1;
      }
    }
  }
  return { connected: visitedCount === nonBlackCount, isAP };
}

function buildDupIndex(grid) {
  const n = grid.length;
  const rowCounts = Array.from({ length: n }, () => new Map());
  const colCounts = Array.from({ length: n }, () => new Map());
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const v = grid[r][c];
      rowCounts[r].set(v, (rowCounts[r].get(v) || 0) + 1);
      colCounts[c].set(v, (colCounts[c].get(v) || 0) + 1);
    }
  }
  return { rowCounts, colCounts };
}

function hasAdjacentBlack(state, n, r, c) {
  for (let d = 0; d < 4; d++) {
    const nr = r + DIRS[d][0];
    const nc = c + DIRS[d][1];
    if (nr >= 0 && nr < n && nc >= 0 && nc < n) {
      if (state[nr * n + nc] === BLACK) return true;
    }
  }
  return false;
}

function hasWhiteDuplicate(grid, state, n, r, c) {
  const v = grid[r][c];
  for (let cc = 0; cc < n; cc++) {
    if (cc !== c && grid[r][cc] === v && state[r * n + cc] === WHITE) return true;
  }
  for (let rr = 0; rr < n; rr++) {
    if (rr !== r && grid[rr][c] === v && state[rr * n + c] === WHITE) return true;
  }
  return false;
}

// Baseline: simple local-rule row-major backtracking (no CP, no cut-vertex, no MRV).
// Upstream startingTechniques is avoided because upstream markUniqueWhite overwrites
// confirmedWhite using .value+1 instead of .count+1 and checks row OR col (unsound).
function solveBaseline(grid, nodeBudget) {
  const n = grid.length;
  const state = new Uint8Array(n * n);
  const actions = [];
  let propSteps = 0;

  let nodes = 0;
  let budgetExceeded = false;
  let backtracks = 0;

  function dfs(idx) {
    nodes++;
    if (nodes > nodeBudget) {
      budgetExceeded = true;
      return false;
    }
    while (idx < n * n && state[idx] !== UNDECIDED) {
      idx++;
    }
    if (idx === n * n) {
      return isNonBlackConnected(state, n);
    }
    const r = (idx / n) | 0;
    const c = idx % n;

    // Try WHITE first (if no duplicate white already in row/col)
    if (!hasWhiteDuplicate(grid, state, n, r, c)) {
      state[idx] = WHITE;
      actions.push(`W@r${r}c${c}:bt`);
      if (dfs(idx + 1)) return true;
      actions.pop();
      state[idx] = UNDECIDED;
      if (budgetExceeded) return false;
    }

    // Try BLACK (if no orthogonally adjacent black)
    if (!hasAdjacentBlack(state, n, r, c)) {
      state[idx] = BLACK;
      actions.push(`B@r${r}c${c}:bt`);
      if (dfs(idx + 1)) return true;
      actions.pop();
      state[idx] = UNDECIDED;
      if (budgetExceeded) return false;
    }

    backtracks++;
    return false;
  }

  const ok = dfs(0);
  const solved = ok && !budgetExceeded && verifyWithUpstream(grid, state);
  const outcome = solved ? "solved" : budgetExceeded ? "budget_exceeded" : "unsolved";
  return {
    solved,
    outcome,
    nodes_expanded: Math.min(nodes, nodeBudget),
    prop_steps: propSteps,
    backtracks,
    budget_exceeded: budgetExceeded,
    final_state: stateToString(state, n),
    actions,
  };
}

// TAS solver: constraint propagation (unique, triplet, sandwiched pair, pair+single,
// duplicate elimination, orthogonal white, cut-vertex pruning) + MRV backtracking
function solveTas(grid, nodeBudget) {
  const n = grid.length;
  const N = n * n;
  const { rowCounts, colCounts } = buildDupIndex(grid);

  let nodes = 0;
  let propSteps = 0;
  let backtracks = 0;
  let budgetExceeded = false;
  let bestState = new Uint8Array(N);
  let bestActions = [];

  function setCell(state, trail, idx, val, rule) {
    const cur = state[idx];
    if (cur === val) return true;
    if (cur !== UNDECIDED) return false;
    const r = (idx / n) | 0;
    const c = idx % n;
    state[idx] = val;
    const label = val === BLACK ? "B" : "W";
    trail.push(`${label}@r${r}c${c}:${rule}`);
    propSteps++;
    return true;
  }

  function applyStaticPatterns(state, trail) {
    // 1. Unique in row AND column -> White
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const v = grid[r][c];
        if (rowCounts[r].get(v) === 1 && colCounts[c].get(v) === 1) {
          if (!setCell(state, trail, r * n + c, WHITE, "unique")) return false;
        }
      }
    }

    // 2. Adjacent triplets (a a a) -> middle W, outer B
    // 3. Sandwiched pair (a b a) -> middle b W
    // 4. Pair + single (a a ... a) -> non-adjacent a B
    for (let r = 0; r < n; r++) {
      for (let c = 0; c + 2 < n; c++) {
        const v0 = grid[r][c];
        const v1 = grid[r][c + 1];
        const v2 = grid[r][c + 2];
        if (v0 === v1 && v1 === v2) {
          if (!setCell(state, trail, r * n + c, BLACK, "triplet")) return false;
          if (!setCell(state, trail, r * n + c + 1, WHITE, "triplet")) return false;
          if (!setCell(state, trail, r * n + c + 2, BLACK, "triplet")) return false;
        } else if (v0 === v2) {
          if (!setCell(state, trail, r * n + c + 1, WHITE, "sandwich")) return false;
        }
      }
      // Pair + isolated duplicate in row
      for (let c = 0; c + 1 < n; c++) {
        const v = grid[r][c];
        if (grid[r][c + 1] === v) {
          for (let cc = 0; cc < n; cc++) {
            if (cc !== c && cc !== c + 1 && grid[r][cc] === v) {
              if (!setCell(state, trail, r * n + cc, BLACK, "pair_iso")) return false;
            }
          }
        }
      }
    }

    for (let c = 0; c < n; c++) {
      for (let r = 0; r + 2 < n; r++) {
        const v0 = grid[r][c];
        const v1 = grid[r + 1][c];
        const v2 = grid[r + 2][c];
        if (v0 === v1 && v1 === v2) {
          if (!setCell(state, trail, r * n + c, BLACK, "triplet")) return false;
          if (!setCell(state, trail, (r + 1) * n + c, WHITE, "triplet")) return false;
          if (!setCell(state, trail, (r + 2) * n + c, BLACK, "triplet")) return false;
        } else if (v0 === v2) {
          if (!setCell(state, trail, (r + 1) * n + c, WHITE, "sandwich")) return false;
        }
      }
      // Pair + isolated duplicate in col
      for (let r = 0; r + 1 < n; r++) {
        const v = grid[r][c];
        if (grid[r + 1][c] === v) {
          for (let rr = 0; rr < n; rr++) {
            if (rr !== r && rr !== r + 1 && grid[rr][c] === v) {
              if (!setCell(state, trail, rr * n + c, BLACK, "pair_iso")) return false;
            }
          }
        }
      }
    }
    return true;
  }

  function propagate(state, trail) {
    let changed = true;
    while (changed) {
      changed = false;
      const before = trail.length;

      // Local rules: W eliminates duplicates; B forces orthogonal neighbors W
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          const idx = r * n + c;
          const s = state[idx];
          if (s === WHITE) {
            const v = grid[r][c];
            for (let cc = 0; cc < n; cc++) {
              if (cc !== c && grid[r][cc] === v) {
                if (!setCell(state, trail, r * n + cc, BLACK, "dup_elim")) return false;
              }
            }
            for (let rr = 0; rr < n; rr++) {
              if (rr !== r && grid[rr][c] === v) {
                if (!setCell(state, trail, rr * n + c, BLACK, "dup_elim")) return false;
              }
            }
          } else if (s === BLACK) {
            for (let d = 0; d < 4; d++) {
              const nr = r + DIRS[d][0];
              const nc = c + DIRS[d][1];
              if (nr >= 0 && nr < n && nc >= 0 && nc < n) {
                if (!setCell(state, trail, nr * n + nc, WHITE, "adj_white")) return false;
              }
            }
          } else {
            // Undecided: check if only one option is legal
            const canWhite = !hasWhiteDuplicate(grid, state, n, r, c);
            const canBlack = !hasAdjacentBlack(state, n, r, c);
            if (!canWhite && !canBlack) return false;
            if (!canWhite) {
              if (!setCell(state, trail, idx, BLACK, "forced_b")) return false;
            } else if (!canBlack) {
              if (!setCell(state, trail, idx, WHITE, "forced_w")) return false;
            }
          }
        }
      }

      // Connectivity & cut-vertex (articulation point) pruning
      const { connected, isAP } = findArticulationPoints(state, n);
      if (!connected) return false;
      for (let i = 0; i < N; i++) {
        if (state[i] === UNDECIDED && isAP[i]) {
          if (!setCell(state, trail, i, WHITE, "cut_vertex")) return false;
        }
      }

      if (trail.length > before) changed = true;
    }
    return true;
  }

  function pickMRVCell(state) {
    let bestIdx = -1;
    let bestScore = -1;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const idx = r * n + c;
        if (state[idx] !== UNDECIDED) continue;
        const v = grid[r][c];
        let dupScore = 0;
        for (let cc = 0; cc < n; cc++) {
          if (cc !== c && grid[r][cc] === v && state[r * n + cc] === UNDECIDED) dupScore++;
        }
        for (let rr = 0; rr < n; rr++) {
          if (rr !== r && grid[rr][c] === v && state[rr * n + c] === UNDECIDED) dupScore++;
        }
        let decidedNeighbors = 0;
        for (let d = 0; d < 4; d++) {
          const nr = r + DIRS[d][0];
          const nc = c + DIRS[d][1];
          if (nr >= 0 && nr < n && nc >= 0 && nc < n && state[nr * n + nc] !== UNDECIDED) {
            decidedNeighbors++;
          }
        }
        const score = dupScore * 10 + decidedNeighbors;
        if (score > bestScore) {
          bestScore = score;
          bestIdx = idx;
        }
      }
    }
    return bestIdx;
  }

  function dfs(state, trail) {
    nodes++;
    if (nodes > nodeBudget) {
      budgetExceeded = true;
      return false;
    }
    if (!propagate(state, trail)) {
      backtracks++;
      return false;
    }
    const next = pickMRVCell(state);
    if (next === -1) {
      bestState = state.slice();
      bestActions = trail.slice();
      return true;
    }
    const r = (next / n) | 0;
    const c = next % n;
    // Try WHITE first on duplicate-free cells, otherwise try WHITE then BLACK
    const firstVal = WHITE;
    const secondVal = BLACK;

    for (const val of [firstVal, secondVal]) {
      const sCopy = state.slice();
      const tCopy = trail.slice();
      if (setCell(sCopy, tCopy, next, val, "mrv_branch")) {
        if (dfs(sCopy, tCopy)) return true;
        if (budgetExceeded) return false;
      }
    }
    backtracks++;
    return false;
  }

  const initState = new Uint8Array(N);
  const initTrail = [];
  let ok = false;
  if (applyStaticPatterns(initState, initTrail)) {
    ok = dfs(initState, initTrail);
  }
  const solved = ok && !budgetExceeded && verifyWithUpstream(grid, bestState);
  const outcome = solved ? "solved" : budgetExceeded ? "budget_exceeded" : "unsolved";
  return {
    solved,
    outcome,
    nodes_expanded: Math.min(nodes, nodeBudget),
    prop_steps: propSteps,
    backtracks,
    budget_exceeded: budgetExceeded,
    final_state: stateToString(bestState, n),
    actions: bestActions,
  };
}

export function runScenario(scenario, agentId) {
  const t0 = Date.now();
  const res =
    agentId === "baseline_local_bt_v1"
      ? solveBaseline(scenario.grid, scenario.node_budget)
      : solveTas(scenario.grid, scenario.node_budget);
  const elapsedSec = Number(((Date.now() - t0) / 1000).toFixed(4));

  const actionsSha = sha256(JSON.stringify(res.actions));
  const stateSha = sha256(
    JSON.stringify({
      grid: scenario.grid,
      final_state: res.final_state,
      solved: res.solved,
      outcome: res.outcome,
    })
  );
  const detHash = sha256(
    JSON.stringify({
      game_id: GAME_ID,
      commit_sha: UPSTREAM_COMMIT,
      level_id: scenario.level_id,
      rng_seed: scenario.rng_seed,
      agent_id: agentId,
      solved: res.solved,
      outcome: res.outcome,
      nodes_expanded: res.nodes_expanded,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
    })
  );

  return {
    ...res,
    final_score: res.nodes_expanded,
    frames_or_moves: res.actions.length,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
    determinism_hash: detHash,
    elapsed_sec: elapsedSec,
  };
}
