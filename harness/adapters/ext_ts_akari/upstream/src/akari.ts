// Akari (Light Up / 美術館) engine: cell geometry, a sound constraint-propagation
// layer, and a backtracking solver that proves a puzzle's solution is unique.
//
// Board model. A puzzle is an R×C grid. Some cells are WALLS (black); the rest
// are WHITE. The player drops light bulbs into white cells. A bulb lights its
// own cell and shoots a beam along its row and column that travels until a wall
// (or the board edge) blocks it. A solution must satisfy three rules:
//
//   1. Illumination — every white cell is lit.
//   2. No mutual sight — no bulb lies in the beam of another bulb.
//   3. Wall counts — a numbered wall has exactly that many bulbs orthogonally
//      adjacent to it (0..4).
//
// The whole file is pure — no DOM, no globals. The UI in ./main drives it.

export const UNKNOWN = 0; // white cell, undecided
export const BULB = 1; // white cell, holds a bulb
export const EMPTY = 2; // white cell, decided to be bulb-free
export const WALL = 3; // a wall (never changes)
export type CellState = typeof UNKNOWN | typeof BULB | typeof EMPTY | typeof WALL;

export interface Puzzle {
  rows: number;
  cols: number;
  /** walls[r][c] — true for a black cell. */
  walls: boolean[][];
  /** nums[r][c] — 0..4 for a numbered wall, else null (white cell or blank wall). */
  nums: (number | null)[][];
}

// ---- Geometry -------------------------------------------------------------
//
// Cell ids are row-major: id(r,c) = r*cols + c. For every white cell we
// precompute `sight` — the white cells it shares a beam with (same row or
// column, no wall between). Sight is symmetric: i sees j iff j sees i. A bulb
// at i lights exactly {i} ∪ sight[i], and the only cells that can ever light i
// are {i} ∪ sight[i] too.

export interface Geom {
  rows: number;
  cols: number;
  cellCount: number;
  isWall: boolean[];
  /** white cell id -> ids of white cells in its four beams (until a wall). */
  sight: number[][];
  /** numbered wall id -> { n, adj: white cell ids orthogonally adjacent }. */
  numberedWalls: { id: number; n: number; adj: number[] }[];
  /** every white cell id, in row-major order. */
  whites: number[];
}

export function geom(puzzle: Puzzle): Geom {
  const { rows, cols } = puzzle;
  const cellCount = rows * cols;
  const id = (r: number, c: number) => r * cols + c;
  const isWall: boolean[] = new Array(cellCount);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) isWall[id(r, c)] = puzzle.walls[r][c];

  const whites: number[] = [];
  for (let i = 0; i < cellCount; i++) if (!isWall[i]) whites.push(i);

  const sight: number[][] = [];
  const dirs: [number, number][] = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  for (const i of whites) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const seen: number[] = [];
    for (const [dr, dc] of dirs) {
      let rr = r + dr;
      let cc = c + dc;
      while (rr >= 0 && rr < rows && cc >= 0 && cc < cols && !isWall[id(rr, cc)]) {
        seen.push(id(rr, cc));
        rr += dr;
        cc += dc;
      }
    }
    sight[i] = seen;
  }

  const numberedWalls: { id: number; n: number; adj: number[] }[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const n = puzzle.nums[r][c];
      if (!puzzle.walls[r][c] || n == null) continue;
      const adj: number[] = [];
      for (const [dr, dc] of dirs) {
        const rr = r + dr;
        const cc = c + dc;
        if (rr >= 0 && rr < rows && cc >= 0 && cc < cols && !isWall[id(rr, cc)]) adj.push(id(rr, cc));
      }
      numberedWalls.push({ id: id(r, c), n, adj });
    }
  }

  return { rows, cols, cellCount, isWall, sight, numberedWalls, whites };
}

/** A fresh state: walls fixed to WALL, every white cell UNKNOWN. */
export function initialState(g: Geom): CellState[] {
  const state: CellState[] = new Array(g.cellCount);
  for (let i = 0; i < g.cellCount; i++) state[i] = g.isWall[i] ? WALL : UNKNOWN;
  return state;
}

/** True iff cell i is lit under the current bulbs (i itself, or a bulb in sight). */
export function isLit(state: CellState[], g: Geom, i: number): boolean {
  if (state[i] === BULB) return true;
  for (const j of g.sight[i]) if (state[j] === BULB) return true;
  return false;
}

// ---- Propagation ----------------------------------------------------------
//
// Three sound rules, each a strict logical implication — nothing here ever
// guesses. propagate() applies them to a fixpoint, recording the order in which
// cells were forced (so the UI can replay deductions), and reports a
// contradiction the moment one appears.

export interface PropResult {
  ok: boolean;
  /** cell ids newly decided (to BULB or EMPTY), in the order they were forced. */
  forced: number[];
}

export function propagate(state: CellState[], g: Geom): PropResult {
  const forced: number[] = [];
  const set = (i: number, val: typeof BULB | typeof EMPTY): boolean => {
    if (state[i] === val) return true;
    if (state[i] !== UNKNOWN) return false; // conflicting fixed value
    state[i] = val;
    forced.push(i);
    return true;
  };

  let changed = true;
  while (changed) {
    changed = false;
    const before = forced.length;

    // Rule 1 — wall counts. For a numbered wall, count bulbs/unknowns among its
    // orthogonal white neighbours.
    for (const w of g.numberedWalls) {
      let bulbs = 0;
      let unknown = 0;
      for (const j of w.adj) {
        if (state[j] === BULB) bulbs++;
        else if (state[j] === UNKNOWN) unknown++;
      }
      if (bulbs > w.n) return { ok: false, forced };
      if (bulbs + unknown < w.n) return { ok: false, forced };
      if (unknown > 0 && bulbs === w.n) {
        for (const j of w.adj) if (state[j] === UNKNOWN && !set(j, EMPTY)) return { ok: false, forced };
      } else if (unknown > 0 && bulbs + unknown === w.n) {
        for (const j of w.adj) if (state[j] === UNKNOWN && !set(j, BULB)) return { ok: false, forced };
      }
    }

    // Rule 2 — no mutual sight. A bulb empties every cell it can see; two bulbs
    // in one beam is an immediate contradiction.
    for (const i of g.whites) {
      if (state[i] !== BULB) continue;
      for (const j of g.sight[i]) {
        if (state[j] === BULB) return { ok: false, forced };
        if (state[j] === UNKNOWN && !set(j, EMPTY)) return { ok: false, forced };
      }
    }

    // Rule 3 — illumination. A white cell that is not yet a bulb and not yet lit
    // must still be lightable: at least one of {itself, unknowns in its beam}
    // can hold a bulb. If exactly one such candidate remains, it is forced.
    for (const i of g.whites) {
      if (state[i] === BULB) continue;
      if (isLit(state, g, i)) continue;
      let candidate = -1;
      let count = 0;
      if (state[i] === UNKNOWN) {
        candidate = i;
        count = 1;
      }
      for (const j of g.sight[i]) {
        if (state[j] === UNKNOWN) {
          candidate = j;
          count++;
        }
      }
      if (count === 0) return { ok: false, forced }; // can never be lit
      if (count === 1 && !set(candidate, BULB)) return { ok: false, forced };
    }

    if (forced.length > before) changed = true;
  }
  return { ok: true, forced };
}

// ---- Solution test --------------------------------------------------------

/**
 * Player-facing win test. Identical to isSolved except undecided cells are
 * treated as bulb-free: the player wins once every cell is lit, no two bulbs
 * see each other, and every clue is exact — the leftover "no bulb" marks are
 * just an aid and needn't be filled in.
 */
export function isWin(state: CellState[], g: Geom): boolean {
  for (const i of g.whites) if (!isLit(state, g, i)) return false;
  for (const i of g.whites) {
    if (state[i] !== BULB) continue;
    for (const j of g.sight[i]) if (state[j] === BULB) return false;
  }
  for (const w of g.numberedWalls) {
    let bulbs = 0;
    for (const j of w.adj) if (state[j] === BULB) bulbs++;
    if (bulbs !== w.n) return false;
  }
  return true;
}

/** True iff `state` (walls + bulbs/empties, no UNKNOWN) is a valid solution. */
export function isSolved(state: CellState[], g: Geom): boolean {
  for (const i of g.whites) {
    if (state[i] === UNKNOWN) return false;
    if (!isLit(state, g, i)) return false; // every white cell lit
  }
  // No two bulbs share a beam.
  for (const i of g.whites) {
    if (state[i] !== BULB) continue;
    for (const j of g.sight[i]) if (state[j] === BULB) return false;
  }
  // Every numbered wall exact.
  for (const w of g.numberedWalls) {
    let bulbs = 0;
    for (const j of w.adj) if (state[j] === BULB) bulbs++;
    if (bulbs !== w.n) return false;
  }
  return true;
}

// ---- Backtracking solver --------------------------------------------------

/**
 * Pick the next cell to branch on. After propagation every *lit* unknown has
 * been emptied (rule 2), so the remaining unknowns are all still-dark. We pick
 * the darkest cell with the fewest bulb candidates (minimum-remaining-values)
 * and branch on one of them — the tightest illumination constraint on the board.
 */
function chooseCell(state: CellState[], g: Geom): number {
  let best = -1;
  let bestCount = Infinity;
  for (const i of g.whites) {
    if (state[i] === BULB || isLit(state, g, i)) continue;
    let candidate = -1;
    let count = 0;
    if (state[i] === UNKNOWN) {
      candidate = i;
      count = 1;
    }
    for (const j of g.sight[i]) if (state[j] === UNKNOWN) (candidate = j), count++;
    if (count < bestCount) {
      bestCount = count;
      best = candidate;
      if (count <= 1) return best; // can't do better; (0 is a dead end caught by propagate)
    }
  }
  if (best !== -1) return best;
  // No dark cell but unknowns remain (unusual): just take the first unknown.
  for (const i of g.whites) if (state[i] === UNKNOWN) return i;
  return -1;
}

/**
 * Enumerate solutions, stopping after `limit`. Each returned solution is a fully
 * decided CellState[] (walls + BULB/EMPTY). Backtracking guesses a bulb cell,
 * both branches are pruned by propagate(), and a complete assignment is accepted
 * only if isSolved() holds.
 */
export function solveAll(puzzle: Puzzle, limit = Infinity): CellState[][] {
  const g = geom(puzzle);
  const solutions: CellState[][] = [];

  const search = (state: CellState[]): void => {
    if (solutions.length >= limit) return;
    const res = propagate(state, g);
    if (!res.ok) return;

    const cell = chooseCell(state, g);
    if (cell === -1) {
      // No branchable cell. Remaining unknowns (if any) are lit → make them
      // EMPTY, then accept iff it's a real solution.
      const done = state.slice();
      for (const i of g.whites) if (done[i] === UNKNOWN) done[i] = EMPTY;
      if (isSolved(done, g)) solutions.push(done);
      return;
    }

    for (const val of [BULB, EMPTY] as (typeof BULB | typeof EMPTY)[]) {
      if (solutions.length >= limit) return;
      const next = state.slice();
      next[cell] = val;
      search(next);
    }
  };

  search(initialState(g));
  return solutions;
}

/** The first solution, or null if none. */
export function solve(puzzle: Puzzle): CellState[] | null {
  const sols = solveAll(puzzle, 1);
  return sols.length ? sols[0] : null;
}

/** True iff the puzzle has exactly one solution. */
export function hasUniqueSolution(puzzle: Puzzle): boolean {
  return solveAll(puzzle, 2).length === 1;
}
