// Ported from JulienMattiussi/universal-picross src/lib/clues.ts
// Commit: 15739004aa9e4ccda23890d3f85844a9c12a7df1 (MIT declared in README.md)

export function computeLineClue(line) {
  const groups = [];
  let count = 0;

  for (const cell of line) {
    if (cell) {
      count++;
    } else if (count > 0) {
      groups.push(count);
      count = 0;
    }
  }
  if (count > 0) groups.push(count);

  return groups.length > 0 ? groups : [0];
}

export function computeClues(grid) {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;

  const rowClues = grid.map((row) => computeLineClue(row));
  const colClues = Array.from({ length: cols }, (_, c) => {
    const col = Array.from({ length: rows }, (_, r) => grid[r][c]);
    return computeLineClue(col);
  });

  return { rows: rowClues, cols: colClues };
}

export function cluesEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function allCluesEqual(c1, c2) {
  if (c1.rows.length !== c2.rows.length || c1.cols.length !== c2.cols.length) return false;
  for (let r = 0; r < c1.rows.length; r++) {
    if (!cluesEqual(c1.rows[r], c2.rows[r])) return false;
  }
  for (let c = 0; c < c1.cols.length; c++) {
    if (!cluesEqual(c1.cols[c], c2.cols[c])) return false;
  }
  return true;
}
