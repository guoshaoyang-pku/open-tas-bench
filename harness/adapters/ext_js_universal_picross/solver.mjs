import { countSolutions, deduceWithStats, solveWithStats } from "./core/solver.mjs";

function extractHorizontalRuns(grid) {
  const rows = grid.length;
  const cols = grid[0].length;
  const runs = [];
  for (let r = 0; r < rows; r++) {
    let c = 0;
    while (c < cols) {
      if (grid[r][c] === true) {
        const c1 = c;
        while (c + 1 < cols && grid[r][c + 1] === true) c++;
        runs.push({ r, c1, c2: c, action: `H ${r} ${c1} ${c}` });
      }
      c++;
    }
  }
  return runs;
}

function extractVerticalRuns(grid) {
  const rows = grid.length;
  const cols = grid[0].length;
  const runs = [];
  for (let c = 0; c < cols; c++) {
    let r = 0;
    while (r < rows) {
      if (grid[r][c] === true) {
        const r1 = r;
        while (r + 1 < rows && grid[r + 1][c] === true) r++;
        runs.push({ c, r1, r2: r, action: `V ${c} ${r1} ${r}` });
      }
      r++;
    }
  }
  return runs;
}

function konigMinStrokeCover(solution) {
  const rows = solution.length;
  const cols = solution[0].length;
  const hRuns = extractHorizontalRuns(solution);
  const vRuns = extractVerticalRuns(solution);

  const cellH = Array.from({ length: rows }, () => Array(cols).fill(-1));
  const cellV = Array.from({ length: rows }, () => Array(cols).fill(-1));

  hRuns.forEach((h, idx) => {
    for (let c = h.c1; c <= h.c2; c++) cellH[h.r][c] = idx;
  });
  vRuns.forEach((v, idx) => {
    for (let r = v.r1; r <= v.r2; r++) cellV[r][v.c] = idx;
  });

  const adj = Array.from({ length: hRuns.length }, () => []);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (solution[r][c]) {
        adj[cellH[r][c]].push(cellV[r][c]);
      }
    }
  }

  // Maximum bipartite matching via deterministic augmenting paths (Kuhn)
  const matchV = Array(vRuns.length).fill(-1);
  const matchH = Array(hRuns.length).fill(-1);

  function augment(u, seen) {
    for (const v of adj[u]) {
      if (seen[v]) continue;
      seen[v] = true;
      if (matchV[v] === -1 || augment(matchV[v], seen)) {
        matchV[v] = u;
        matchH[u] = v;
        return true;
      }
    }
    return false;
  }

  let matchingSize = 0;
  for (let u = 0; u < hRuns.length; u++) {
    const seen = Array(vRuns.length).fill(false);
    if (augment(u, seen)) matchingSize++;
  }

  // Kőnig minimum vertex cover: alternating reachability from unmatched left vertices
  const visH = Array(hRuns.length).fill(false);
  const visV = Array(vRuns.length).fill(false);
  const stack = [];
  for (let u = 0; u < hRuns.length; u++) {
    if (matchH[u] === -1) {
      visH[u] = true;
      stack.push(u);
    }
  }
  while (stack.length > 0) {
    const u = stack.pop();
    for (const v of adj[u]) {
      if (!visV[v] && matchH[u] !== v) {
        visV[v] = true;
        const u2 = matchV[v];
        if (u2 !== -1 && !visH[u2]) {
          visH[u2] = true;
          stack.push(u2);
        }
      }
    }
  }

  const chosenH = [];
  const chosenV = [];
  for (let u = 0; u < hRuns.length; u++) {
    if (!visH[u]) chosenH.push(hRuns[u].action);
  }
  for (let v = 0; v < vRuns.length; v++) {
    if (visV[v]) chosenV.push(vRuns[v].action);
  }

  return {
    actions: [...chosenH, ...chosenV],
    chosen_h: chosenH.length,
    chosen_v: chosenV.length,
    h_runs_total: hRuns.length,
    v_runs_total: vRuns.length,
    matching_size: matchingSize,
  };
}

export function solveBaselineLineLogic(puzzle) {
  const ded = deduceWithStats(puzzle);
  if (!ded.ok || !ded.grid) {
    return {
      agent_id: "baseline_line_logic",
      agent_tier: "baseline",
      actions: [],
      chosen_h: 0,
      chosen_v: 0,
      h_runs_total: 0,
      v_runs_total: 0,
      matching_size: 0,
      optimal_proven: false,
      solver_status: "contradiction",
      solver_nodes: ded.nodes,
      solver_guesses: 0,
      solver_propagation_rounds: ded.propagationRounds,
      undecided_cells: ded.undecided,
    };
  }
  const hRuns = extractHorizontalRuns(ded.grid);
  return {
    agent_id: "baseline_line_logic",
    agent_tier: "baseline",
    actions: hRuns.map((h) => h.action),
    chosen_h: hRuns.length,
    chosen_v: 0,
    h_runs_total: hRuns.length,
    v_runs_total: 0,
    matching_size: hRuns.length,
    optimal_proven: false,
    solver_status: ded.undecided === 0 ? "line_logic_solved" : "line_logic_incomplete",
    solver_nodes: ded.nodes,
    solver_guesses: 0,
    solver_propagation_rounds: ded.propagationRounds,
    undecided_cells: ded.undecided,
  };
}

export function solveTasCspMinStroke(puzzle) {
  const res = solveWithStats(puzzle);
  if (!res.solution) {
    return {
      agent_id: "tas_csp_min_stroke",
      agent_tier: "tas_optimal",
      actions: [],
      chosen_h: 0,
      chosen_v: 0,
      h_runs_total: 0,
      v_runs_total: 0,
      matching_size: 0,
      optimal_proven: false,
      solver_status: "unsolvable",
      solver_nodes: res.nodes,
      solver_guesses: res.backtracks,
      solver_propagation_rounds: res.propagationRounds,
      undecided_cells: puzzle.rows * puzzle.cols,
    };
  }
  const unique = countSolutions(puzzle, 2) === 1;
  const cover = konigMinStrokeCover(res.solution);
  return {
    agent_id: "tas_csp_min_stroke",
    agent_tier: "tas_optimal",
    ...cover,
    optimal_proven: cover.actions.length === cover.matching_size,
    solver_status: unique ? "unique" : "multiple",
    solver_nodes: res.nodes,
    solver_guesses: res.backtracks,
    solver_propagation_rounds: res.propagationRounds,
    undecided_cells: 0,
    unique_solution: unique,
  };
}
