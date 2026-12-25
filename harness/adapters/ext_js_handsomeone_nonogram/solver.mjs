import { WorkerStatus, runUpstreamWorkerSolver, isLineCorrectInGrid } from './upstream_worker_shim.mjs';

const UNSET = -1;
const EMPTY = 0;
const FILLED = 1;

function extractRuns(grid) {
  const height = grid.length;
  const width = grid[0].length;
  const hRuns = [];
  const vRuns = [];

  for (let y = 0; y < height; y += 1) {
    let x = 0;
    while (x < width) {
      if (grid[y][x] === FILLED) {
        const x0 = x;
        while (x + 1 < width && grid[y][x + 1] === FILLED) x += 1;
        hRuns.push({ y, x0, x1: x, action: `H:${y}:${x0}-${x}` });
      }
      x += 1;
    }
  }

  for (let x = 0; x < width; x += 1) {
    let y = 0;
    while (y < height) {
      if (grid[y][x] === FILLED) {
        const y0 = y;
        while (y + 1 < height && grid[y + 1][x] === FILLED) y += 1;
        vRuns.push({ x, y0, y1: y, action: `V:${x}:${y0}-${y}` });
      }
      y += 1;
    }
  }

  return { hRuns, vRuns };
}

function solveKonigMinStroke(grid) {
  const height = grid.length;
  const width = grid[0].length;
  const { hRuns, vRuns } = extractRuns(grid);
  const nH = hRuns.length;
  const nV = vRuns.length;

  const hIndex = Array.from({ length: height }, () => new Int32Array(width).fill(-1));
  const vIndex = Array.from({ length: height }, () => new Int32Array(width).fill(-1));

  for (let i = 0; i < nH; i += 1) {
    const r = hRuns[i];
    for (let x = r.x0; x <= r.x1; x += 1) hIndex[r.y][x] = i;
  }
  for (let j = 0; j < nV; j += 1) {
    const c = vRuns[j];
    for (let y = c.y0; y <= c.y1; y += 1) vIndex[y][c.x] = j;
  }

  const adj = Array.from({ length: nH }, () => []);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (grid[y][x] === FILLED) {
        adj[hIndex[y][x]].push(vIndex[y][x]);
      }
    }
  }

  // Maximum bipartite matching via Kuhn's augmenting paths
  const matchH = new Int32Array(nH).fill(-1);
  const matchV = new Int32Array(nV).fill(-1);

  function dfs(u, visited) {
    for (const v of adj[u]) {
      if (visited[v]) continue;
      visited[v] = 1;
      if (matchV[v] === -1 || dfs(matchV[v], visited)) {
        matchH[u] = v;
        matchV[v] = u;
        return true;
      }
    }
    return false;
  }

  let matchingSize = 0;
  for (let u = 0; u < nH; u += 1) {
    if (matchH[u] === -1) {
      const visited = new Uint8Array(nV);
      if (dfs(u, visited)) matchingSize += 1;
    }
  }

  // König's theorem: alternating BFS from unmatched H vertices
  const visH = new Uint8Array(nH);
  const visV = new Uint8Array(nV);
  const queue = [];
  for (let u = 0; u < nH; u += 1) {
    if (matchH[u] === -1) {
      visH[u] = 1;
      queue.push(u);
    }
  }
  let head = 0;
  while (head < queue.length) {
    const u = queue[head++];
    for (const v of adj[u]) {
      if (!visV[v] && matchH[u] !== v) {
        visV[v] = 1;
        const u2 = matchV[v];
        if (u2 !== -1 && !visH[u2]) {
          visH[u2] = 1;
          queue.push(u2);
        }
      }
    }
  }

  // Minimum vertex cover = (H \ visH) U visV
  const chosenH = [];
  const chosenV = [];
  for (let u = 0; u < nH; u += 1) {
    if (!visH[u]) chosenH.push(hRuns[u].action);
  }
  for (let v = 0; v < nV; v += 1) {
    if (visV[v]) chosenV.push(vRuns[v].action);
  }

  const coverSize = chosenH.length + chosenV.length;
  if (coverSize !== matchingSize) {
    throw new Error(`König optimality check failed: cover=${coverSize} !== matching=${matchingSize}`);
  }

  return {
    actions: [...chosenH, ...chosenV],
    hRunCount: nH,
    vRunCount: nV,
    chosenH: chosenH.length,
    chosenV: chosenV.length,
    konigMatchingSize: matchingSize,
  };
}

// Fast exact DP line-constraint propagator (handles arbitrary lengths & empty hints)
function deduceLine(line, clue) {
  const len = line.length;
  const k = clue.length;

  if (k === 0) {
    for (let i = 0; i < len; i += 1) {
      if (line[i] === FILLED) return { contradiction: true, changed: false, line };
    }
    let changed = false;
    const out = line.slice();
    for (let i = 0; i < len; i += 1) {
      if (out[i] === UNSET) {
        out[i] = EMPTY;
        changed = true;
      }
    }
    return { contradiction: false, changed, line: out };
  }

  const suffixMin = new Int32Array(k + 1);
  for (let j = k - 1; j >= 0; j -= 1) {
    suffixMin[j] = clue[j] + (j + 1 < k ? 1 + suffixMin[j + 1] : 0);
  }

  // prefixCanFill[i][j] = whether positions [0..i-1] can match clues [0..j-1]
  // Compute forward & backward reachability tables for exact cell deduction
  const W = k + 1;
  const fwd = new Uint8Array((len + 1) * W);
  fwd[0] = 1;

  for (let i = 0; i < len; i += 1) {
    for (let j = 0; j <= k; j += 1) {
      if (!fwd[i * W + j]) continue;
      // Place EMPTY at i
      if (line[i] !== FILLED) {
        fwd[(i + 1) * W + j] = 1;
      }
      // Place clue[j] starting at i
      if (j < k) {
        const runLen = clue[j];
        const end = i + runLen;
        if (end <= len) {
          let ok = true;
          for (let p = i; p < end; p += 1) {
            if (line[p] === EMPTY) {
              ok = false;
              break;
            }
          }
          if (ok) {
            if (end === len) {
              if (j + 1 === k) fwd[len * W + (j + 1)] = 1;
            } else if (line[end] !== FILLED) {
              fwd[(end + 1) * W + (j + 1)] = 1;
            }
          }
        }
      }
    }
  }

  if (!fwd[len * W + k]) {
    return { contradiction: true, changed: false, line };
  }

  const bwd = new Uint8Array((len + 1) * W);
  bwd[len * W + k] = 1;

  for (let i = len - 1; i >= 0; i -= 1) {
    for (let j = k; j >= 0; j -= 1) {
      // Place EMPTY at i
      if (line[i] !== FILLED && bwd[(i + 1) * W + j]) {
        bwd[i * W + j] = 1;
      }
      // Place clue[j] starting at i
      if (j < k) {
        const runLen = clue[j];
        const end = i + runLen;
        if (end <= len) {
          let ok = true;
          for (let p = i; p < end; p += 1) {
            if (line[p] === EMPTY) {
              ok = false;
              break;
            }
          }
          if (ok) {
            if (end === len) {
              if (j + 1 === k && bwd[len * W + (j + 1)]) bwd[i * W + j] = 1;
            } else if (line[end] !== FILLED && bwd[(end + 1) * W + (j + 1)]) {
              bwd[i * W + j] = 1;
            }
          }
        }
      }
    }
  }

  const canEmpty = new Uint8Array(len);
  const canFill = new Uint8Array(len);

  for (let i = 0; i < len; i += 1) {
    for (let j = 0; j <= k; j += 1) {
      if (!fwd[i * W + j]) continue;
      if (line[i] !== FILLED && bwd[(i + 1) * W + j]) {
        canEmpty[i] = 1;
      }
      if (j < k) {
        const runLen = clue[j];
        const end = i + runLen;
        if (end <= len) {
          let ok = true;
          for (let p = i; p < end; p += 1) {
            if (line[p] === EMPTY) {
              ok = false;
              break;
            }
          }
          if (ok) {
            const afterOk =
              end === len
                ? j + 1 === k && bwd[len * W + (j + 1)]
                : line[end] !== FILLED && bwd[(end + 1) * W + (j + 1)];
            if (afterOk) {
              for (let p = i; p < end; p += 1) canFill[p] = 1;
              if (end < len) canEmpty[end] = 1;
            }
          }
        }
      }
    }
  }

  let changed = false;
  const out = line.slice();
  for (let i = 0; i < len; i += 1) {
    if (canFill[i] && !canEmpty[i]) {
      if (out[i] === EMPTY) return { contradiction: true, changed: false, line };
      if (out[i] === UNSET) {
        out[i] = FILLED;
        changed = true;
      }
    } else if (canEmpty[i] && !canFill[i]) {
      if (out[i] === FILLED) return { contradiction: true, changed: false, line };
      if (out[i] === UNSET) {
        out[i] = EMPTY;
        changed = true;
      }
    } else if (!canFill[i] && !canEmpty[i]) {
      return { contradiction: true, changed: false, line };
    }
  }

  return { contradiction: false, changed, line: out };
}

function solveExactBacktrack(rowHints, colHints) {
  const height = rowHints.length;
  const width = colHints.length;
  const rows = rowHints.map((r) => r.filter((v) => v > 0));
  const cols = colHints.map((c) => c.filter((v) => v > 0));
  const grid = Array.from({ length: height }, () => new Int8Array(width).fill(UNSET));

  let propSteps = 0;
  let backtracks = 0;

  function propagate(g) {
    const dirtyRow = new Uint8Array(height).fill(1);
    const dirtyCol = new Uint8Array(width).fill(1);
    let progressed = true;
    while (progressed) {
      progressed = false;
      for (let y = 0; y < height; y += 1) {
        if (!dirtyRow[y]) continue;
        dirtyRow[y] = 0;
        propSteps += 1;
        const line = Array.from(g[y]);
        const res = deduceLine(line, rows[y]);
        if (res.contradiction) return false;
        if (res.changed) {
          for (let x = 0; x < width; x += 1) {
            if (g[y][x] !== res.line[x]) {
              g[y][x] = res.line[x];
              dirtyCol[x] = 1;
            }
          }
          progressed = true;
        }
      }
      for (let x = 0; x < width; x += 1) {
        if (!dirtyCol[x]) continue;
        dirtyCol[x] = 0;
        propSteps += 1;
        const line = new Array(height);
        for (let y = 0; y < height; y += 1) line[y] = g[y][x];
        const res = deduceLine(line, cols[x]);
        if (res.contradiction) return false;
        if (res.changed) {
          for (let y = 0; y < height; y += 1) {
            if (g[y][x] !== res.line[y]) {
              g[y][x] = res.line[y];
              dirtyRow[y] = 1;
            }
          }
          progressed = true;
        }
      }
    }
    return true;
  }

  function cloneGrid(g) {
    return g.map((row) => new Int8Array(row));
  }

  function search(g) {
    if (!propagate(g)) return null;

    // Pick first unset cell in the most constrained row/col (fewest unset cells > 0)
    let bestY = -1;
    let bestX = -1;
    let bestScore = Infinity;

    for (let y = 0; y < height; y += 1) {
      let unsetInRow = 0;
      let firstX = -1;
      for (let x = 0; x < width; x += 1) {
        if (g[y][x] === UNSET) {
          unsetInRow += 1;
          if (firstX === -1) firstX = x;
        }
      }
      if (unsetInRow > 0 && unsetInRow < bestScore) {
        bestScore = unsetInRow;
        bestY = y;
        bestX = firstX;
      }
    }

    if (bestY === -1) {
      return g; // Completely solved!
    }

    // Deterministic branch order: try FILLED first, then EMPTY
    for (const val of [FILLED, EMPTY]) {
      backtracks += 1;
      const nextG = cloneGrid(g);
      nextG[bestY][bestX] = val;
      const sol = search(nextG);
      if (sol) return sol;
    }

    return null;
  }

  const solved = search(grid);
  if (!solved) {
    throw new Error('Puzzle has no valid solution');
  }
  return {
    grid: solved.map((row) => Array.from(row)),
    propSteps,
    backtracks,
  };
}

export function planBaselineLineProp(puzzle) {
  const t0 = performance.now();
  const workerRes = runUpstreamWorkerSolver(puzzle.rows, puzzle.cols);
  const elapsedSec = (performance.now() - t0) / 1000;

  const height = puzzle.rows.length;
  const width = puzzle.cols.length;
  let unsetCount = 0;
  const normalizedGrid = workerRes.grid.map((row) =>
    row.map((cell) => {
      if (cell === WorkerStatus.FILLED) return FILLED;
      if (cell === WorkerStatus.EMPTY) return EMPTY;
      unsetCount += 1;
      return UNSET;
    }),
  );

  const hints = {
    row: puzzle.rows.map((r) => r.filter((v) => v > 0)),
    column: puzzle.cols.map((c) => c.filter((v) => v > 0)),
  };
  let allCorrect = unsetCount === 0;
  if (allCorrect) {
    for (let y = 0; y < height; y += 1) {
      if (!isLineCorrectInGrid(normalizedGrid, hints, 'row', y)) {
        allCorrect = false;
        break;
      }
    }
    if (allCorrect) {
      for (let x = 0; x < width; x += 1) {
        if (!isLineCorrectInGrid(normalizedGrid, hints, 'column', x)) {
          allCorrect = false;
          break;
        }
      }
    }
  }

  const { hRuns, vRuns } = extractRuns(normalizedGrid);
  const actions = hRuns.map((r) => r.action);

  return {
    actions,
    hRunCount: hRuns.length,
    vRunCount: vRuns.length,
    chosenH: actions.length,
    chosenV: 0,
    konigMatchingSize: null,
    solvedByPlanner: allCorrect,
    workerType: workerRes.type,
    scanSteps: workerRes.scanSteps,
    cellsUpdated: workerRes.cellsUpdated,
    unsetCells: unsetCount,
    backtracks: 0,
    elapsedSec: Number(elapsedSec.toFixed(6)),
  };
}

export function planBacktrackKonigMinStroke(puzzle) {
  const t0 = performance.now();
  const { grid, propSteps, backtracks } = solveExactBacktrack(puzzle.rows, puzzle.cols);
  const konig = solveKonigMinStroke(grid);
  const elapsedSec = (performance.now() - t0) / 1000;

  return {
    actions: konig.actions,
    hRunCount: konig.hRunCount,
    vRunCount: konig.vRunCount,
    chosenH: konig.chosenH,
    chosenV: konig.chosenV,
    konigMatchingSize: konig.konigMatchingSize,
    solvedByPlanner: true,
    workerType: 'backtrack_dp',
    scanSteps: propSteps,
    cellsUpdated: null,
    unsetCells: 0,
    backtracks,
    elapsedSec: Number(elapsedSec.toFixed(6)),
  };
}
