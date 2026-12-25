import { formatStroke } from './adapter.mjs';

/**
 * Pure clue-only logical solve using upstream `solveLogically` (zero peeking at solution bitmap).
 */
export function solveFromClues(upstream, puzzle) {
  const { solverMod, typesMod } = upstream;
  const clues = { rows: puzzle.rowClues, cols: puzzle.colClues };
  const result = solverMod.solveLogically(clues, puzzle.width, puzzle.height, {
    maxTier: 5,
    recordTrace: false,
  });
  if (!result.solved) {
    throw new Error(`Upstream logical solver did not solve level ${puzzle.level} (${puzzle.id})`);
  }
  const filledGrid = new Uint8Array(puzzle.width * puzzle.height);
  for (let i = 0; i < filledGrid.length; i += 1) {
    filledGrid[i] = result.board[i] === typesMod.FILLED ? 1 : 0;
  }
  return { filledGrid, stats: result.stats, maxTier: result.maxTier };
}

/**
 * Extract all maximal contiguous horizontal and vertical runs of filled cells.
 */
export function extractMaximalRuns(filledGrid, width, height) {
  const hRuns = [];
  const vRuns = [];
  const hOfCell = new Int32Array(width * height).fill(-1);
  const vOfCell = new Int32Array(width * height).fill(-1);

  for (let y = 0; y < height; y += 1) {
    let x = 0;
    while (x < width) {
      if (filledGrid[y * width + x] === 1) {
        const start = x;
        while (x + 1 < width && filledGrid[y * width + (x + 1)] === 1) x += 1;
        const id = hRuns.length;
        hRuns.push({ id, orientation: 'H', coord: y, start, end: x });
        for (let cx = start; cx <= x; cx += 1) {
          hOfCell[y * width + cx] = id;
        }
      }
      x += 1;
    }
  }

  for (let x = 0; x < width; x += 1) {
    let y = 0;
    while (y < height) {
      if (filledGrid[y * width + x] === 1) {
        const start = y;
        while (y + 1 < height && filledGrid[(y + 1) * width + x] === 1) y += 1;
        const id = vRuns.length;
        vRuns.push({ id, orientation: 'V', coord: x, start, end: y });
        for (let cy = start; cy <= y; cy += 1) {
          vOfCell[cy * width + x] = id;
        }
      }
      y += 1;
    }
  }

  return { hRuns, vRuns, hOfCell, vOfCell };
}

/**
 * Baseline agent: maximal horizontal row-run strokes (deterministic, zero-mistake).
 */
export function planBaselineRowSweep(upstream, puzzle) {
  const t0 = performance.now();
  const { filledGrid, stats, maxTier } = solveFromClues(upstream, puzzle);
  const { hRuns, vRuns } = extractMaximalRuns(filledGrid, puzzle.width, puzzle.height);
  const actions = hRuns.map((r) => formatStroke('H', r.coord, r.start, r.end));
  const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(4));
  return {
    actions,
    elapsedSec,
    solverStats: stats,
    maxTier,
    hRunCount: hRuns.length,
    vRunCount: vRuns.length,
    konigMatchingSize: null,
    chosenH: hRuns.length,
    chosenV: 0,
  };
}

/**
 * Exact Kőnig / minimum-vertex-cover min-stroke TAS solver.
 *
 * Bipartite graph G = (H_runs, V_runs, E) where each filled cell (y, x) is an edge
 * between its maximal horizontal run and maximal vertical run.
 * By Kőnig's theorem, |MVC(G)| = |MaxMatching(G)|, giving the provably minimum
 * number of contiguous axis-aligned fill strokes covering every filled cell.
 */
export function planKonigMinStroke(upstream, puzzle) {
  const t0 = performance.now();
  const { width, height } = puzzle;
  const { filledGrid, stats, maxTier } = solveFromClues(upstream, puzzle);
  const { hRuns, vRuns, hOfCell, vOfCell } = extractMaximalRuns(filledGrid, width, height);

  const nL = hRuns.length;
  const nR = vRuns.length;
  const adj = Array.from({ length: nL }, () => []);
  const edges = [];

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = y * width + x;
      if (filledGrid[idx] === 1) {
        const u = hOfCell[idx];
        const v = vOfCell[idx];
        adj[u].push(v);
        edges.push([u, v]);
      }
    }
  }

  // Deterministic Kuhn maximum bipartite matching
  const matchL = new Int32Array(nL).fill(-1);
  const matchR = new Int32Array(nR).fill(-1);

  function tryAugment(u, seen) {
    for (const v of adj[u]) {
      if (seen[v]) continue;
      seen[v] = 1;
      if (matchR[v] === -1 || tryAugment(matchR[v], seen)) {
        matchL[u] = v;
        matchR[v] = u;
        return true;
      }
    }
    return false;
  }

  let matchingSize = 0;
  for (let u = 0; u < nL; u += 1) {
    const seen = new Uint8Array(nR);
    if (tryAugment(u, seen)) matchingSize += 1;
  }

  // Kőnig minimum vertex cover via alternating BFS from unmatched left vertices
  const visL = new Uint8Array(nL);
  const visR = new Uint8Array(nR);
  const queue = [];

  for (let u = 0; u < nL; u += 1) {
    if (matchL[u] === -1) {
      visL[u] = 1;
      queue.push(u);
    }
  }

  while (queue.length > 0) {
    const u = queue.shift();
    for (const v of adj[u]) {
      if (v === matchL[u]) continue; // non-matching edge L -> R
      if (!visR[v]) {
        visR[v] = 1;
        const uNext = matchR[v];
        if (uNext !== -1 && !visL[uNext]) {
          visL[uNext] = 1; // matching edge R -> L
          queue.push(uNext);
        }
      }
    }
  }

  // MVC = (L \ visL) U (R ∩ visR)
  const chosenH = [];
  const chosenV = [];
  for (let u = 0; u < nL; u += 1) {
    if (!visL[u]) chosenH.push(hRuns[u]);
  }
  for (let v = 0; v < nR; v += 1) {
    if (visR[v]) chosenV.push(vRuns[v]);
  }

  // Certificate checks
  if (chosenH.length + chosenV.length !== matchingSize) {
    throw new Error(
      `Konig optimality certificate failed on level ${puzzle.level}: cover=${chosenH.length + chosenV.length} != match=${matchingSize}`,
    );
  }
  for (const [u, v] of edges) {
    if (visL[u] && !visR[v]) {
      throw new Error(`Uncovered filled cell edge (${u}, ${v}) on level ${puzzle.level}`);
    }
  }

  const actions = [
    ...chosenH.map((r) => formatStroke('H', r.coord, r.start, r.end)),
    ...chosenV.map((r) => formatStroke('V', r.coord, r.start, r.end)),
  ];

  const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(4));
  return {
    actions,
    elapsedSec,
    solverStats: stats,
    maxTier,
    hRunCount: hRuns.length,
    vRunCount: vRuns.length,
    konigMatchingSize: matchingSize,
    chosenH: chosenH.length,
    chosenV: chosenV.length,
  };
}
