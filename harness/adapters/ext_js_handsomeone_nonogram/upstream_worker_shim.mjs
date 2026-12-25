// Headless ES module shim around HandsomeOne/Nonogram src/worker.ts
// Upstream: https://github.com/HandsomeOne/Nonogram
// Commit:   8940df6f986665da7a8ac77f453b03aee30c6171
// License:  MIT
//
// Only changes from src/worker.ts:
//   - Removed legacy TypeScript type annotations & angle-bracket casts
//   - Removed WebWorker /// <reference> directives and onmessage global
//   - Captured postMessage() payloads into a synchronous return object
//   - Added pure read-only helpers (scanSteps counter & exported utilities)

export const WorkerStatus = {
  EMPTY: 0,
  FILLED: 1,
  UNSET: 2,
  TEMP_FILLED: 3,
  TEMP_EMPTY: 4,
  INCONSTANT: 5,
};

const sum = (array) => array.reduce((a, b) => a + b, 0);

const cellValueMap = new Map();
cellValueMap.set(WorkerStatus.TEMP_FILLED, WorkerStatus.FILLED);
cellValueMap.set(WorkerStatus.TEMP_EMPTY, WorkerStatus.EMPTY);
cellValueMap.set(WorkerStatus.INCONSTANT, WorkerStatus.UNSET);

export function eekwall(arr1, arr2) {
  return arr1.length === arr2.length && arr1.every((e, i) => e === arr2[i]);
}

export function getSingleLineFromGrid(grid, direction, i) {
  const g = [];
  const m = grid.length;
  const n = grid.length && grid[0].length;
  if (direction === 'row') {
    for (let j = 0; j < n; j += 1) {
      g[j] = grid[i][j];
    }
  } else if (direction === 'column') {
    for (let j = 0; j < m; j += 1) {
      g[j] = grid[j][i];
    }
  }
  return g;
}

export function calculateHintsFromGrid(grid, direction, i) {
  const hints = [];
  const line = getSingleLineFromGrid(grid, direction, i);
  line.reduce((lastIsFilled, cell) => {
    if (cell === WorkerStatus.FILLED) {
      hints.push(lastIsFilled ? hints.pop() + 1 : 1);
    } else if (cell !== WorkerStatus.EMPTY) {
      throw new Error('UNSET cell in line');
    }
    return cell === WorkerStatus.FILLED;
  }, false);
  return hints;
}

export function isLineCorrectInGrid(grid, hints, direction, i) {
  try {
    return eekwall(calculateHintsFromGrid(grid, direction, i), hints[direction][i]);
  } catch (e) {
    return false;
  }
}

export class UpstreamWorkerSolver {
  constructor(data, emitMessage) {
    this.hints = data.hints;
    this.delay = 0;
    this.grid = data.grid;
    this.emitMessage = emitMessage;
    this.scanSteps = 0;
    this.cellsUpdated = 0;

    this.scanner = {
      direction: 'row',
      i: -1,
    };
    this.possibleBlanks = {
      row: [],
      column: [],
    };
    this.scan();
  }

  getSingleLine(direction, i) {
    return getSingleLineFromGrid(this.grid, direction, i);
  }

  calculateHints(direction, i) {
    return calculateHintsFromGrid(this.grid, direction, i);
  }

  isLineCorrect(direction, i) {
    return isLineCorrectInGrid(this.grid, this.hints, direction, i);
  }

  scan() {
    while (this.updateScanner()) {
      this.scanSteps += 1;
      this.isError = true;

      const { direction, i } = this.scanner;
      this.currentHints = this.hints[direction][i];
      this.currentHints.unchanged = true;

      this.currentLine = this.getSingleLine(direction, i);
      const finished = this.currentLine.every((cell) => cell !== WorkerStatus.UNSET);
      if (!finished) {
        this.solveSingleLine();
        this.setBackToGrid(this.currentLine);
      }

      if (this.isLineCorrect(direction, i)) {
        this.hints[direction][i].isCorrect = true;
        this.isError = false;
      }

      if (this.isError) {
        this.message = {
          type: 'error',
          grid: this.grid,
          scanner: { ...this.scanner },
          hints: this.hints,
        };
        this.emitMessage(this.message);
        return;
      }
    }
  }

  updateScanner() {
    let line;
    do {
      this.isError = false;
      this.scanner.i += 1;
      if (this.hints[this.scanner.direction][this.scanner.i] === undefined) {
        this.scanner.direction = this.scanner.direction === 'row' ? 'column' : 'row';
        this.scanner.i = 0;
      }
      line = this.hints[this.scanner.direction][this.scanner.i];

      if (
        this.hints.row.every((row) => !!row.unchanged) &&
        this.hints.column.every((col) => !!col.unchanged)
      ) {
        this.message = {
          type: 'finish',
          grid: this.grid,
          hints: this.hints,
        };
        this.emitMessage(this.message);
        return false;
      }
    } while (line.isCorrect || line.unchanged);

    return true;
  }

  setBackToGrid(line) {
    const { direction, i } = this.scanner;
    if (direction === 'row') {
      line.forEach((cell, j) => {
        if (cellValueMap.has(cell)) {
          const mapped = cellValueMap.get(cell);
          if (this.grid[i][j] !== mapped) {
            this.grid[i][j] = mapped;
            this.hints.column[j].unchanged = false;
            this.cellsUpdated += 1;
          }
        }
      });
    } else if (direction === 'column') {
      line.forEach((cell, j) => {
        if (cellValueMap.has(cell)) {
          const mapped = cellValueMap.get(cell);
          if (this.grid[j][i] !== mapped) {
            this.grid[j][i] = mapped;
            this.hints.row[j].unchanged = false;
            this.cellsUpdated += 1;
          }
        }
      });
    }
  }

  solveSingleLine() {
    this.isError = true;
    const { direction, i } = this.scanner;
    if (this.possibleBlanks[direction][i] === undefined) {
      this.possibleBlanks[direction][i] = [];
      this.findAll(this.currentLine.length - sum(this.currentHints) + 1);
    }
    this.merge();
  }

  findAll(max, array = [], index = 0) {
    if (index === this.currentHints.length) {
      const blanks = array.slice(0, this.currentHints.length);
      blanks[0] -= 1;
      const { direction, i } = this.scanner;
      if (this.possibleBlanks[direction][i]) {
        this.possibleBlanks[direction][i].push(blanks);
      }
      return;
    }

    for (let i = 1; i <= max; i += 1) {
      array[index] = i;
      this.findAll(max - array[index], array, index + 1);
    }
  }

  merge() {
    const { direction, i } = this.scanner;
    const possibleBlanks = this.possibleBlanks[direction][i];
    possibleBlanks.forEach((blanks, p) => {
      const line = [];
      for (let k = 0; k < this.currentHints.length; k += 1) {
        line.push(...new Array(blanks[k]).fill(WorkerStatus.TEMP_EMPTY));
        line.push(...new Array(this.currentHints[k]).fill(WorkerStatus.TEMP_FILLED));
      }
      line.push(...new Array(this.currentLine.length - line.length).fill(WorkerStatus.TEMP_EMPTY));

      const improper = line.some(
        (cell, idx) =>
          (cell === WorkerStatus.TEMP_EMPTY && this.currentLine[idx] === WorkerStatus.FILLED) ||
          (cell === WorkerStatus.TEMP_FILLED && this.currentLine[idx] === WorkerStatus.EMPTY),
      );
      if (improper) {
        delete possibleBlanks[p];
        return;
      }

      this.isError = false;
      line.forEach((cell, idx) => {
        if (cell === WorkerStatus.TEMP_FILLED) {
          if (this.currentLine[idx] === WorkerStatus.TEMP_EMPTY) {
            this.currentLine[idx] = WorkerStatus.INCONSTANT;
          } else if (this.currentLine[idx] === WorkerStatus.UNSET) {
            this.currentLine[idx] = WorkerStatus.TEMP_FILLED;
          }
        } else if (cell === WorkerStatus.TEMP_EMPTY) {
          if (this.currentLine[idx] === WorkerStatus.TEMP_FILLED) {
            this.currentLine[idx] = WorkerStatus.INCONSTANT;
          } else if (this.currentLine[idx] === WorkerStatus.UNSET) {
            this.currentLine[idx] = WorkerStatus.TEMP_EMPTY;
          }
        }
      });
    });
    this.possibleBlanks[direction][i] = possibleBlanks.filter((e) => e);
  }
}

export function runUpstreamWorkerSolver(rowHints, colHints) {
  const hints = {
    row: rowHints.map((r) => {
      const copy = r.filter((v) => v > 0);
      return copy;
    }),
    column: colHints.map((c) => {
      const copy = c.filter((v) => v > 0);
      return copy;
    }),
  };
  const m = hints.row.length;
  const n = hints.column.length;
  const grid = Array.from({ length: m }, () => new Array(n).fill(WorkerStatus.UNSET));

  let lastMessage = null;
  const solver = new UpstreamWorkerSolver({ delay: 0, grid, hints }, (msg) => {
    lastMessage = msg;
  });

  return {
    type: lastMessage ? lastMessage.type : 'error',
    grid: lastMessage ? lastMessage.grid : grid,
    hints: lastMessage ? lastMessage.hints : hints,
    scanner: lastMessage ? lastMessage.scanner : null,
    scanSteps: solver.scanSteps,
    cellsUpdated: solver.cellsUpdated,
  };
}
