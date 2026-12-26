// Bundled puzzles. Each is authored as nothing more than a *wall layout* — a
// grid of '#' (wall) and '.' (white). The clues and the intended solution are
// both derived by the solver itself, so there is no hand-authored answer key
// that could ever drift out of sync with the picture:
//
//   1. Solve the wall layout with *no* numbered clues. Illumination + mutual-
//      sight logic alone pins down a valid bulb arrangement S (the solution).
//   2. Number *every* wall with how many bulbs of S sit next to it. Now the
//      fully-clued board has S as a solution; we require it to be its *only*
//      one, or the layout is rejected.
//   3. Greedily blank clues (in reading order) as long as the solution stays
//      unique, leaving the player real deductions to make.
//
// The test suite re-runs the solver on the finished puzzle and asserts it finds
// exactly S — same discipline as the Nonogram and Slitherlink entries: ship
// your levels through your solver.

import { BULB, WALL, geom, solveAll, hasUniqueSolution, type CellState, type Puzzle } from './akari';

export interface PuzzleDef {
  name: string;
  /** rows of '#' (wall) and '.' (white); all rows equal length. */
  mask: string[];
}

// Every layout below was found by random search under 180° rotational symmetry
// and kept only if its solver-derived clues admit exactly one solution (see the
// commented stats). They are ordered by size, easiest first.
export const PUZZLE_DEFS: PuzzleDef[] = [
  {
    name: 'Foyer', // 7x7, 10 walls, 7 bulbs
    mask: [
      '.......',
      '...#.#.',
      '.#.#..#',
      '.......',
      '#..#.#.',
      '.#.#...',
      '.......',
    ],
  },
  {
    name: 'Lantern', // 7x7, 12 walls, 7 bulbs
    mask: [
      '.....#.',
      '.#.#.#.',
      '.#.....',
      '..#.#..',
      '.....#.',
      '.#.#.#.',
      '.#.....',
    ],
  },
  {
    name: 'Pinwheel', // 8x8, 16 walls, 10 bulbs
    mask: [
      '....#..#',
      '#.....#.',
      '.##.....',
      '.....##.',
      '.##.....',
      '.....##.',
      '.#.....#',
      '#..#....',
    ],
  },
  {
    name: 'Courtyard', // 9x9, 16 walls, 10 bulbs
    mask: [
      '.##..#...',
      '.........',
      '......#.#',
      '##.#.....',
      '.........',
      '.....#.##',
      '#.#......',
      '.........',
      '...#..##.',
    ],
  },
  {
    name: 'Gallery', // 10x10, 20 walls, 16 bulbs
    mask: [
      '..........',
      '...##...#.',
      '...#......',
      '#........#',
      '..#.#.##..',
      '..##.#.#..',
      '#........#',
      '......#...',
      '.#...##...',
      '..........',
    ],
  },
];

/** Parse a mask into a wall grid. */
function parseWalls(mask: string[]): boolean[][] {
  return mask.map((row) => [...row].map((ch) => ch === '#'));
}

/** A puzzle with the mask's walls but no numbered clues. */
function bareWalls(mask: string[]): Puzzle {
  const walls = parseWalls(mask);
  const nums = walls.map((row) => row.map(() => null as number | null));
  return { rows: walls.length, cols: walls[0].length, walls, nums };
}

/** Number every wall with how many bulbs of `solution` sit orthogonally next. */
function numberFromSolution(walls: boolean[][], solution: CellState[]): Puzzle {
  const rows = walls.length;
  const cols = walls[0].length;
  const idAt = (r: number, c: number) => r * cols + c;
  const nums: (number | null)[][] = [];
  for (let r = 0; r < rows; r++) {
    nums[r] = [];
    for (let c = 0; c < cols; c++) {
      if (!walls[r][c]) {
        nums[r][c] = null;
        continue;
      }
      let n = 0;
      for (const [dr, dc] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        const rr = r + dr;
        const cc = c + dc;
        if (rr >= 0 && rr < rows && cc >= 0 && cc < cols && !walls[rr][cc] && solution[idAt(rr, cc)] === BULB) n++;
      }
      nums[r][c] = n;
    }
  }
  return { rows, cols, walls, nums };
}

export interface BuildResult {
  puzzle: Puzzle;
  solution: CellState[];
}

/**
 * Build a playable puzzle from a wall mask. Throws if the layout can't be turned
 * into a puzzle with a single provable solution (so a bad hand-drawn layout
 * fails loudly at load/test time rather than shipping an ambiguous board).
 */
export function buildPuzzle(def: PuzzleDef): BuildResult {
  const walls = parseWalls(def.mask);

  // Step 1: find any valid arrangement using illumination logic alone.
  const bare = bareWalls(def.mask);
  const bareSolutions = solveAll(bare, 1);
  if (bareSolutions.length === 0) throw new Error(`"${def.name}": wall layout has no valid lighting`);
  const solution = bareSolutions[0];

  // Step 2: clue every wall from that solution; require the result to be unique.
  const full = numberFromSolution(walls, solution);
  if (!hasUniqueSolution(full)) throw new Error(`"${def.name}": fully-clued board is not unique — pick another layout`);

  // Step 3: blank clues while uniqueness holds.
  const nums = full.nums.map((row) => row.slice());
  const puzzle: Puzzle = { rows: full.rows, cols: full.cols, walls, nums };
  for (let r = 0; r < full.rows; r++) {
    for (let c = 0; c < full.cols; c++) {
      if (nums[r][c] == null) continue;
      const keep = nums[r][c];
      nums[r][c] = null;
      if (!hasUniqueSolution(puzzle)) nums[r][c] = keep; // blank broke uniqueness — restore
    }
  }

  return { puzzle, solution };
}

export interface BuiltPuzzle {
  name: string;
  puzzle: Puzzle;
  solution: CellState[];
  mask: string[];
}

let _cache: BuiltPuzzle[] | null = null;

/** Build every bundled puzzle (memoized). */
export function getPuzzles(): BuiltPuzzle[] {
  if (_cache) return _cache;
  _cache = PUZZLE_DEFS.map((def) => {
    const { puzzle, solution } = buildPuzzle(def);
    return { name: def.name, puzzle, solution, mask: def.mask };
  });
  return _cache;
}

// Re-export a couple of engine bits the UI and tests lean on for convenience.
export { geom, WALL };
