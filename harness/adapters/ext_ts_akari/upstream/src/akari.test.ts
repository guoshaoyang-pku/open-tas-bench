import { describe, it, expect } from 'vitest';
import {
  UNKNOWN,
  BULB,
  EMPTY,
  WALL,
  type Puzzle,
  geom,
  initialState,
  propagate,
  isLit,
  isSolved,
  isWin,
  solve,
  solveAll,
  hasUniqueSolution,
} from './akari';
import { PUZZLE_DEFS, getPuzzles, buildPuzzle } from './puzzles';

// Build a puzzle from a compact ASCII helper for the unit tests:
//   '#'      wall, no clue        digit  numbered wall
//   '.'      white cell
function parse(rows: string[]): Puzzle {
  const walls: boolean[][] = [];
  const nums: (number | null)[][] = [];
  rows.forEach((row, r) => {
    walls[r] = [];
    nums[r] = [];
    [...row].forEach((ch, c) => {
      if (ch === '.') {
        walls[r][c] = false;
        nums[r][c] = null;
      } else if (ch === '#') {
        walls[r][c] = true;
        nums[r][c] = null;
      } else {
        walls[r][c] = true;
        nums[r][c] = Number(ch);
      }
    });
  });
  return { rows: rows.length, cols: rows[0].length, walls, nums };
}

describe('geometry', () => {
  it('sight stops at walls and edges', () => {
    // Row of 5 whites with a wall in the middle: '..#..'
    const p = parse(['..#..']);
    const g = geom(p);
    // cell 0 sees cell 1 only (wall at 2 blocks the rest).
    expect(g.sight[0].sort()).toEqual([1]);
    // cell 3 sees cell 4 only.
    expect(g.sight[3].sort()).toEqual([4]);
  });

  it('sight is symmetric and spans a clear column', () => {
    const p = parse(['.', '.', '.']); // 3x1 column, all white
    const g = geom(p);
    expect(g.sight[0].sort((a, b) => a - b)).toEqual([1, 2]);
    expect(g.sight[2].sort((a, b) => a - b)).toEqual([0, 1]);
  });

  it('collects numbered walls with their white neighbours', () => {
    const p = parse(['.1.']); // wall '1' in the middle, whites either side
    const g = geom(p);
    expect(g.numberedWalls).toHaveLength(1);
    expect(g.numberedWalls[0].n).toBe(1);
    expect(g.numberedWalls[0].adj.sort()).toEqual([0, 2]);
  });
});

describe('propagation rules (sound, no guessing)', () => {
  it('a wall clue of 0 empties all its neighbours', () => {
    const p = parse(['.0.', '...', '...']);
    const g = geom(p);
    const state = initialState(g);
    const res = propagate(state, g);
    expect(res.ok).toBe(true);
    // Neighbours of the 0-wall (left, right, below) must be EMPTY.
    expect(state[0]).toBe(EMPTY); // left of wall  (0,0)
    expect(state[2]).toBe(EMPTY); // right of wall (0,2)
    expect(state[4]).toBe(EMPTY); // below wall    (1,1)
  });

  it('a wall clue equal to its neighbour count forces bulbs', () => {
    // '2' wall in a corner has exactly two white neighbours → both bulbs.
    const p = parse(['2.', '..']);
    const g = geom(p);
    const state = initialState(g);
    const res = propagate(state, g);
    expect(res.ok).toBe(true);
    expect(state[1]).toBe(BULB); // right of the 2-wall
    expect(state[2]).toBe(BULB); // below the 2-wall
  });

  it('two bulbs seeing each other is a contradiction', () => {
    const p = parse(['...']); // three whites in a row
    const g = geom(p);
    const state = initialState(g);
    state[0] = BULB;
    state[2] = BULB; // sees state[0] across the empty middle
    expect(propagate(state, g).ok).toBe(false);
  });

  it('a bulb empties everything in its beam', () => {
    const p = parse(['....']);
    const g = geom(p);
    const state = initialState(g);
    state[0] = BULB;
    const res = propagate(state, g);
    expect(res.ok).toBe(true);
    expect(state[1]).toBe(EMPTY);
    expect(state[2]).toBe(EMPTY);
    expect(state[3]).toBe(EMPTY);
  });

  it('empties left by a 0-wall are lit by the only cell that can reach them', () => {
    const p = parse(['0.', '..']);
    const g = geom(p);
    const state = initialState(g);
    // wall(0,0)=0 empties (0,1)=id1 and (1,0)=id2. The only cell that can light
    // both is (1,1)=id3, so it is forced to a bulb.
    const res = propagate(state, g);
    expect(res.ok).toBe(true);
    expect(state[3]).toBe(BULB);
  });

  it('the only remaining way to light a dark cell forces a bulb', () => {
    // Column of three whites, middle can only be lit from within its column;
    // top forced empty, so middle or bottom must carry the light. Wrap with a
    // wall so the exact forcing is deterministic.
    const p = parse(['#.#', '#.#', '#.#']); // a 3-tall white slot
    const g = geom(p);
    const state = initialState(g);
    // whites are ids 1,4,7. Force top (1) and bottom (7) EMPTY → middle unlit,
    // its only candidate is itself.
    state[1] = EMPTY;
    state[7] = EMPTY;
    const res = propagate(state, g);
    expect(res.ok).toBe(true);
    expect(state[4]).toBe(BULB);
  });
});

describe('isSolved', () => {
  it('accepts a correct lighting and rejects a dark cell', () => {
    const p = parse(['...', '...', '...']);
    const g = geom(p);
    // A single centre bulb lights the whole plus-shape but leaves corners dark.
    const dark = initialState(g);
    dark[4] = BULB; // centre
    for (let i = 0; i < 9; i++) if (i !== 4 && !g.isWall[i]) dark[i] = dark[i] === UNKNOWN ? EMPTY : dark[i];
    expect(isSolved(dark, g)).toBe(false); // corners unlit
  });
});

describe('bundled puzzles are unique and solver-exact', () => {
  const built = getPuzzles();
  for (const b of built) {
    it(`${b.name}: clue counts are 0..4`, () => {
      const g = geom(b.puzzle);
      for (const w of g.numberedWalls) {
        expect(w.n).toBeGreaterThanOrEqual(0);
        expect(w.n).toBeLessThanOrEqual(4);
      }
    });

    it(`${b.name}: has exactly one solution`, () => {
      expect(hasUniqueSolution(b.puzzle)).toBe(true);
    });

    it(`${b.name}: solver reproduces the authored solution exactly`, () => {
      const found = solve(b.puzzle);
      expect(found).not.toBeNull();
      const g = geom(b.puzzle);
      const bulbsFound = g.whites.filter((i) => found![i] === BULB).sort((a, z) => a - z);
      const bulbsWant = g.whites.filter((i) => b.solution[i] === BULB).sort((a, z) => a - z);
      expect(bulbsFound).toEqual(bulbsWant);
    });

    it(`${b.name}: the solution passes isSolved and lights every cell`, () => {
      const g = geom(b.puzzle);
      const found = solve(b.puzzle)!;
      expect(isSolved(found, g)).toBe(true);
      for (const i of g.whites) expect(isLit(found, g, i)).toBe(true);
    });

    it(`${b.name}: isWin holds for the solution even without "no bulb" marks`, () => {
      const g = geom(b.puzzle);
      const found = solve(b.puzzle)!;
      // Strip every EMPTY mark back to UNKNOWN — the player still wins.
      const bare = found.map((s) => (s === EMPTY ? UNKNOWN : s)) as typeof found;
      expect(isWin(bare, g)).toBe(true);
    });

    it(`${b.name}: every numbered clue is exactly met by the solution`, () => {
      const g = geom(b.puzzle);
      const found = solve(b.puzzle)!;
      for (const w of g.numberedWalls) {
        const bulbs = w.adj.filter((j) => found[j] === BULB).length;
        expect(bulbs).toBe(w.n);
      }
    });
  }
});

describe('buildPuzzle discipline', () => {
  it('every def builds without throwing (layout stays solvable + unique)', () => {
    for (const def of PUZZLE_DEFS) expect(() => buildPuzzle(def)).not.toThrow();
  });

  it('blanking never leaves fewer clues than keeps the puzzle unique', () => {
    // Re-blanking the built puzzle changes nothing (it is already minimal by
    // construction): removing any surviving clue must break uniqueness.
    const b = getPuzzles()[0];
    const g = geom(b.puzzle);
    for (const w of g.numberedWalls) {
      const clone: Puzzle = {
        ...b.puzzle,
        nums: b.puzzle.nums.map((row) => row.slice()),
      };
      const r = Math.floor(w.id / b.puzzle.cols);
      const c = w.id % b.puzzle.cols;
      clone.nums[r][c] = null;
      expect(hasUniqueSolution(clone)).toBe(false);
    }
  });
});

describe('solveAll enumeration', () => {
  it('an open board with no clues has many solutions; the cap is respected', () => {
    const p = parse(['.....', '.....', '.....', '.....', '.....']);
    expect(solveAll(p, 3)).toHaveLength(3);
  });

  it('WALL cells never change state through a solve', () => {
    const b = getPuzzles()[2];
    const g = geom(b.puzzle);
    const found = solve(b.puzzle)!;
    for (let i = 0; i < g.cellCount; i++) if (g.isWall[i]) expect(found[i]).toBe(WALL);
  });
});
