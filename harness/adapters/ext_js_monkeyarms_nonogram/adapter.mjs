import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPSTREAM_DIR = process.env.UPSTREAM_DIR || path.join(__dirname, 'upstream');

async function importUpstream() {
  const srcDir = path.join(UPSTREAM_DIR, 'src');
  const [{ Creator }, { Puzzle }, { PuzzleCell }, { PuzzleLibrary }, { Solver }] = await Promise.all([
    import(pathToFileURL(path.join(srcDir, 'creator.js')).href),
    import(pathToFileURL(path.join(srcDir, 'puzzle.js')).href),
    import(pathToFileURL(path.join(srcDir, 'puzzle-cell.js')).href),
    import(pathToFileURL(path.join(srcDir, 'puzzle-library.js')).href),
    import(pathToFileURL(path.join(srcDir, 'solver.js')).href),
  ]);
  return { Creator, Puzzle, PuzzleCell, PuzzleLibrary, Solver };
}

export const UPSTREAM_META = {
  game_id: 'ext_js_monkeyarms_nonogram',
  repo_url: 'https://github.com/monkeyArms/nonogram',
  commit_sha: 'a61efe2cb85452417fcdcdb6e2399eb4f7bd45b1',
  upstream_version: '0.2.1',
  license: 'MIT',
  metric_label: 'Penalty-adjusted cell toggles (moves + 10000 if unsolved, lower is better)',
  higher_is_better: false,
  unsolved_penalty: 10000,
};

export function sha256Hex(input) {
  return 'sha256:' + crypto.createHash('sha256').update(input).digest('hex');
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function withSeededRandom(seed, fn) {
  const origRandom = Math.random;
  Math.random = mulberry32(seed);
  try {
    return fn();
  } finally {
    Math.random = origRandom;
  }
}

export function computeLineRuns(arr) {
  const runs = [];
  let cur = 0;
  for (let i = 0; i < arr.length; i++) {
    if (arr[i] === 1) {
      cur++;
    } else if (cur > 0) {
      runs.push(cur);
      cur = 0;
    }
  }
  if (cur > 0) runs.push(cur);
  return runs;
}

export function computeHintsFromGrid(grid) {
  const height = grid.length;
  const width = grid[0].length;
  const row = [];
  const column = [];
  for (let r = 0; r < height; r++) {
    row.push(computeLineRuns(grid[r]));
  }
  for (let c = 0; c < width; c++) {
    const colArr = [];
    for (let r = 0; r < height; r++) colArr.push(grid[r][c]);
    column.push(computeLineRuns(colArr));
  }
  return { row, column };
}

export function arraysEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

let cachedUpstream = null;
export async function getUpstream() {
  if (!cachedUpstream) {
    cachedUpstream = await importUpstream();
  }
  return cachedUpstream;
}

export async function loadPuzzle(spec) {
  const { Creator, Puzzle, PuzzleCell, PuzzleLibrary } = await getUpstream();
  let puzzle;
  if (spec.source === 'library') {
    const entry = PuzzleLibrary[spec.library_key];
    if (!entry) throw new Error(`Unknown PuzzleLibrary key: ${spec.library_key}`);
    if (entry.solutionGrid) {
      puzzle = new Puzzle(entry.width, entry.height);
      Creator._populatePuzzleFromGrid(puzzle, entry.solutionGrid.map((r) => r.slice()));
    } else {
      puzzle = new Puzzle(entry.width, entry.height);
      puzzle.rowHints = entry.hints.row.map((r) => r.slice());
      puzzle.columnHints = entry.hints.column.map((c) => c.slice());
      for (let r = 0; r < entry.height; r++) {
        for (let c = 0; c < entry.width; c++) {
          puzzle.cells.push(new PuzzleCell({ index: r * entry.width + c, row: r, column: c }));
        }
      }
    }
  } else if (spec.source === 'grid') {
    const height = spec.grid.length;
    const width = spec.grid[0].length;
    puzzle = new Puzzle(width, height);
    Creator._populatePuzzleFromGrid(puzzle, spec.grid.map((r) => r.slice()));
  } else if (spec.source === 'hints') {
    const width = spec.hints.column.length;
    const height = spec.hints.row.length;
    puzzle = new Puzzle(width, height);
    puzzle.rowHints = spec.hints.row.map((r) => r.slice());
    puzzle.columnHints = spec.hints.column.map((c) => c.slice());
    for (let r = 0; r < height; r++) {
      for (let c = 0; c < width; c++) {
        puzzle.cells.push(new PuzzleCell({ index: r * width + c, row: r, column: c }));
      }
    }
  } else if (spec.source === 'generated') {
    puzzle = withSeededRandom(spec.rng_seed, () => {
      const creator = new Creator();
      return creator.createRandom(spec.width, spec.height, spec.density);
    });
  } else {
    throw new Error(`Unsupported puzzle source: ${spec.source}`);
  }
  return puzzle;
}

export async function verifyActions(spec, actions) {
  const puzzle = await loadPuzzle(spec);
  const total = puzzle.width * puzzle.height;
  const seen = new Set();
  let invalidActions = 0;

  for (const act of actions) {
    if (typeof act !== 'string' || !act.startsWith('F:')) {
      invalidActions++;
      continue;
    }
    const idx = Number.parseInt(act.slice(2), 10);
    if (!Number.isInteger(idx) || idx < 0 || idx >= total || seen.has(idx)) {
      invalidActions++;
      continue;
    }
    seen.add(idx);
    puzzle.cells[idx].userSolution = 1;
  }

  let rowMismatches = 0;
  let colMismatches = 0;
  const board = [];
  for (let r = 0; r < puzzle.height; r++) {
    const rowArr = [];
    for (let c = 0; c < puzzle.width; c++) {
      const v = puzzle.cells[r * puzzle.width + c].userSolution === 1 ? 1 : 0;
      rowArr.push(v);
    }
    board.push(rowArr);
    const actual = computeLineRuns(rowArr);
    if (!arraysEqual(actual, puzzle.rowHints[r])) rowMismatches++;
  }
  for (let c = 0; c < puzzle.width; c++) {
    const colArr = [];
    for (let r = 0; r < puzzle.height; r++) colArr.push(board[r][c]);
    const actual = computeLineRuns(colArr);
    if (!arraysEqual(actual, puzzle.columnHints[c])) colMismatches++;
  }

  const solved = invalidActions === 0 && rowMismatches === 0 && colMismatches === 0;
  const stateStr = board.map((r) => r.join('')).join('\n');
  const stateHash = sha256Hex(stateStr);
  const actionsHash = sha256Hex(JSON.stringify(actions));
  const targetFilled = puzzle.rowHints.reduce((acc, row) => acc + row.reduce((a, b) => a + b, 0), 0);

  return {
    solved,
    invalidActions,
    rowMismatches,
    colMismatches,
    moves: actions.length,
    targetFilled,
    width: puzzle.width,
    height: puzzle.height,
    stateHash,
    actionsHash,
  };
}

export function loadPuzzlesFile(puzzlesPath = path.join(__dirname, 'puzzles.json')) {
  return JSON.parse(fs.readFileSync(puzzlesPath, 'utf8'));
}
