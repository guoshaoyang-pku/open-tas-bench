// Ported from JulienMattiussi/universal-picross src/lib/solver.ts
// Commit: 15739004aa9e4ccda23890d3f85844a9c12a7df1 (MIT declared in README.md)

export function solveLine(clue, line) {
  const n = line.length;
  const blocks = clue.length === 1 && clue[0] === 0 ? [] : clue;
  const k = blocks.length;

  const placeAt = (j, i) => {
    const end = i + blocks[j];
    if (end > n) return -1;
    for (let p = i; p < end; p++) if (line[p] === false) return -1;
    if (end === n) return n;
    return line[end] === true ? -1 : end + 1;
  };

  const canFinish = Array.from({ length: k + 1 }, () => Array(n + 2).fill(false));
  for (let i = n; i >= 0; i--) {
    canFinish[k][i] = i === n || (line[i] !== true && canFinish[k][i + 1]);
  }
  for (let j = k - 1; j >= 0; j--) {
    for (let i = n - 1; i >= 0; i--) {
      const next = placeAt(j, i);
      canFinish[j][i] =
        (line[i] !== true && canFinish[j][i + 1]) || (next >= 0 && canFinish[j + 1][next]);
    }
  }
  if (!canFinish[0][0]) return null;

  const reached = Array.from({ length: k + 1 }, () => Array(n + 1).fill(false));
  reached[0][0] = true;
  const canFill = Array(n).fill(false);
  const canEmpty = Array(n).fill(false);

  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= k; j++) {
      if (!reached[j][i] || !canFinish[j][i] || i === n) continue;
      if (line[i] !== true && canFinish[j][i + 1]) {
        canEmpty[i] = true;
        reached[j][i + 1] = true;
      }
      if (j < k) {
        const next = placeAt(j, i);
        if (next >= 0 && canFinish[j + 1][next]) {
          for (let p = i; p < i + blocks[j]; p++) canFill[p] = true;
          if (next > i + blocks[j]) canEmpty[i + blocks[j]] = true;
          reached[j + 1][next] = true;
        }
      }
    }
  }

  return Array.from({ length: n }, (_, i) => {
    if (canFill[i] && !canEmpty[i]) return true;
    if (canEmpty[i] && !canFill[i]) return false;
    return line[i];
  });
}

function propagate(grid, puzzle, stats) {
  const { rows, cols, clues } = puzzle;
  let changed = true;

  while (changed) {
    changed = false;
    stats.propagationRounds++;

    for (let r = 0; r < rows; r++) {
      const result = solveLine(clues.rows[r], grid[r]);
      if (!result) return false;
      for (let c = 0; c < cols; c++) {
        if (grid[r][c] === null && result[c] !== null) {
          grid[r][c] = result[c];
          changed = true;
        }
      }
    }

    for (let c = 0; c < cols; c++) {
      const col = grid.map((row) => row[c]);
      const result = solveLine(clues.cols[c], col);
      if (!result) return false;
      for (let r = 0; r < rows; r++) {
        if (grid[r][c] === null && result[r] !== null) {
          grid[r][c] = result[r];
          changed = true;
        }
      }
    }
  }
  return true;
}

function findUnknown(grid, rows, cols) {
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] === null) return [r, c];
    }
  }
  return null;
}

function cloneGrid(grid) {
  return grid.map((row) => [...row]);
}

function countUndecided(grid) {
  let u = 0;
  for (const row of grid) {
    for (const cell of row) {
      if (cell === null) u++;
    }
  }
  return u;
}

export function deduceWithStats(puzzle) {
  const { rows, cols } = puzzle;
  const grid = Array.from({ length: rows }, () => Array(cols).fill(null));
  const stats = { propagationRounds: 0, nodes: 1, backtracks: 0 };
  const ok = propagate(grid, puzzle, stats);
  const undecided = ok ? countUndecided(grid) : rows * cols;
  return { ok, grid: ok ? grid : null, undecided, ...stats };
}

export function solveWithStats(puzzle) {
  const { rows, cols } = puzzle;
  const grid = Array.from({ length: rows }, () => Array(cols).fill(null));
  const stats = { propagationRounds: 0, nodes: 0, backtracks: 0 };

  function dfs(g) {
    stats.nodes++;
    if (!propagate(g, puzzle, stats)) return null;
    const unknown = findUnknown(g, rows, cols);
    if (!unknown) {
      return g.map((row) => row.map((cell) => cell === true));
    }
    const [r, c] = unknown;
    stats.backtracks++;
    for (const value of [true, false]) {
      const next = cloneGrid(g);
      next[r][c] = value;
      const sol = dfs(next);
      if (sol) return sol;
    }
    return null;
  }

  const solution = dfs(grid);
  return { solution, ...stats };
}

export function countSolutions(puzzle, limit = 2) {
  const { rows, cols } = puzzle;
  const grid = Array.from({ length: rows }, () => Array(cols).fill(null));
  const dummy = { propagationRounds: 0 };

  function countFrom(g, rem) {
    if (!propagate(g, puzzle, dummy)) return 0;
    const unknown = findUnknown(g, rows, cols);
    if (!unknown) return 1;
    const [r, c] = unknown;
    let total = 0;
    for (const value of [true, false]) {
      const next = cloneGrid(g);
      next[r][c] = value;
      total += countFrom(next, rem - total);
      if (total >= rem) break;
    }
    return total;
  }

  return countFrom(grid, limit);
}
