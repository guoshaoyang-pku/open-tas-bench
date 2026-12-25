import { solvePuzzle } from "./core/solver.mjs";

/**
 * Solve purely from rowClues and colClues (never reads puzzle.solution).
 */
export function solveFromClues(puzzle) {
  const res = solvePuzzle({
    width: puzzle.width,
    height: puzzle.height,
    rowClues: puzzle.rowClues,
    colClues: puzzle.colClues,
  });
  if (!res.solution) {
    throw new Error(`No solution found from clues for puzzle ${puzzle.id} (status=${res.status})`);
  }
  return {
    status: res.status,
    solutionCount: res.solutionCount ?? 1,
    grid: res.solution,
    stats: {
      nodes: res.details?.nodes ?? 0,
      guesses: res.stats?.backtrackCount ?? 0,
      propagationRounds: res.stats?.propagationRounds ?? 0,
    },
  };
}

/**
 * Extract maximal contiguous horizontal and vertical runs of filled (1) cells.
 */
function extractRuns(grid, width, height) {
  const hRuns = [];
  const hOf = new Int32Array(width * height).fill(-1);
  for (let r = 0; r < height; r++) {
    let c = 0;
    while (c < width) {
      if (grid[r * width + c] === 1) {
        const c1 = c;
        while (c + 1 < width && grid[r * width + c + 1] === 1) c++;
        const id = hRuns.length;
        hRuns.push({ id, r, c1, c2: c, action: `H ${r} ${c1} ${c}` });
        for (let x = c1; x <= c; x++) hOf[r * width + x] = id;
      }
      c++;
    }
  }

  const vRuns = [];
  const vOf = new Int32Array(width * height).fill(-1);
  for (let c = 0; c < width; c++) {
    let r = 0;
    while (r < height) {
      if (grid[r * width + c] === 1) {
        const r1 = r;
        while (r + 1 < height && grid[(r + 1) * width + c] === 1) r++;
        const id = vRuns.length;
        vRuns.push({ id, c, r1, r2: r, action: `V ${c} ${r1} ${r}` });
        for (let y = r1; y <= r; y++) vOf[y * width + c] = id;
      }
      r++;
    }
  }

  return { hRuns, vRuns, hOf, vOf };
}

/**
 * Baseline agent: solves from clues using upstream solver, emits maximal horizontal runs.
 */
export function solveBaselineRowRuns(puzzle) {
  const solved = solveFromClues(puzzle);
  const { hRuns } = extractRuns(solved.grid, puzzle.width, puzzle.height);
  const actions = hRuns.map((run) => run.action);
  return {
    agent_id: "baseline_row_runs",
    agent_tier: "baseline",
    actions,
    optimal_proven: false,
    solver_status: solved.status,
    solver_nodes: solved.stats?.nodes ?? 0,
    solver_guesses: solved.stats?.guesses ?? 0,
    solver_propagation_rounds: solved.stats?.propagationRounds ?? 0,
    h_runs_total: hRuns.length,
    v_runs_total: 0,
    chosen_h: hRuns.length,
    chosen_v: 0,
    matching_size: null,
  };
}

/**
 * Exact zero-mistake minimum-stroke TAS solver using Konig's Theorem:
 * - Left vertices L = maximal horizontal runs of filled cells
 * - Right vertices R = maximal vertical runs of filled cells
 * - Edges E = filled cells (r, c) connecting hRun(r, c) to vRun(r, c)
 * A minimum vertex cover in (L, R, E) is provably the minimum number of
 * axis-aligned zero-mistake paint strokes covering all filled cells.
 */
export function solveKonigMinStroke(puzzle) {
  const solved = solveFromClues(puzzle);
  const { width, height } = puzzle;
  const { hRuns, vRuns, hOf, vOf } = extractRuns(solved.grid, width, height);
  const nL = hRuns.length;
  const nR = vRuns.length;

  const adj = Array.from({ length: nL }, () => []);
  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const idx = r * width + c;
      if (solved.grid[idx] === 1) {
        adj[hOf[idx]].push(vOf[idx]);
      }
    }
  }

  // Kuhn's augmenting-path algorithm for maximum bipartite matching
  const matchL = new Int32Array(nL).fill(-1);
  const matchR = new Int32Array(nR).fill(-1);
  let seenStamp = 0;
  const seenR = new Int32Array(nR);

  function tryAugment(u) {
    for (let i = 0; i < adj[u].length; i++) {
      const v = adj[u][i];
      if (seenR[v] === seenStamp) continue;
      seenR[v] = seenStamp;
      if (matchR[v] === -1 || tryAugment(matchR[v])) {
        matchL[u] = v;
        matchR[v] = u;
        return true;
      }
    }
    return false;
  }

  let matchingSize = 0;
  for (let u = 0; u < nL; u++) {
    seenStamp++;
    if (tryAugment(u)) matchingSize++;
  }

  // Konig's theorem alternating BFS from unmatched left vertices
  const visL = new Uint8Array(nL);
  const visR = new Uint8Array(nR);
  const queue = [];
  for (let u = 0; u < nL; u++) {
    if (matchL[u] === -1) {
      visL[u] = 1;
      queue.push(u);
    }
  }
  let head = 0;
  while (head < queue.length) {
    const u = queue[head++];
    for (let i = 0; i < adj[u].length; i++) {
      const v = adj[u][i];
      if (matchL[u] !== v && !visR[v]) {
        visR[v] = 1;
        const u2 = matchR[v];
        if (u2 !== -1 && !visL[u2]) {
          visL[u2] = 1;
          queue.push(u2);
        }
      }
    }
  }

  // Minimum vertex cover = (L \ visL) U (R intersect visR)
  const chosenH = [];
  const chosenV = [];
  for (let u = 0; u < nL; u++) {
    if (!visL[u]) chosenH.push(hRuns[u]);
  }
  for (let v = 0; v < nR; v++) {
    if (visR[v]) chosenV.push(vRuns[v]);
  }

  if (chosenH.length + chosenV.length !== matchingSize) {
    throw new Error(`Konig theorem sanity check failed: ${chosenH.length + chosenV.length} != ${matchingSize}`);
  }

  // Canonical deterministic ordering: horizontal runs (r, c1), then vertical runs (c, r1)
  chosenH.sort((a, b) => a.r - b.r || a.c1 - b.c1);
  chosenV.sort((a, b) => a.c - b.c || a.r1 - b.r1);
  const actions = [...chosenH.map((x) => x.action), ...chosenV.map((x) => x.action)];

  return {
    agent_id: "tas_konig_min_stroke",
    agent_tier: "tas_optimal",
    actions,
    optimal_proven: true,
    solver_status: solved.status,
    solver_nodes: solved.stats?.nodes ?? 0,
    solver_guesses: solved.stats?.guesses ?? 0,
    solver_propagation_rounds: solved.stats?.propagationRounds ?? 0,
    h_runs_total: nL,
    v_runs_total: nR,
    chosen_h: chosenH.length,
    chosen_v: chosenV.length,
    matching_size: matchingSize,
  };
}
