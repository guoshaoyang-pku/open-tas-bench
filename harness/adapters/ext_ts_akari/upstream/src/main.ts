// UI shell for the Akari engine in ./akari. The engine is pure; this file owns
// the grid (clickable white cells, wall numbers), the warm light rendering, the
// one-deduction Hint, and the animated Solve that lights the board.

import {
  UNKNOWN,
  BULB,
  EMPTY,
  geom,
  initialState,
  propagate,
  isLit,
  isWin,
  solve,
  type CellState,
  type Geom,
  type Puzzle,
} from './akari';
import { getPuzzles } from './puzzles';

const boardEl = document.getElementById('board') as HTMLDivElement;
const statusEl = document.getElementById('status') as HTMLSpanElement;
const puzzleEl = document.getElementById('puzzle') as HTMLSelectElement;
const hintBtn = document.getElementById('hint') as HTMLButtonElement;
const solveBtn = document.getElementById('solve') as HTMLButtonElement;
const clearBtn = document.getElementById('clear') as HTMLButtonElement;

const PUZZLES = getPuzzles();

PUZZLES.forEach((p, i) => {
  const opt = document.createElement('option');
  opt.value = String(i);
  opt.textContent = `${p.name}  ${p.puzzle.rows}×${p.puzzle.cols}`;
  puzzleEl.appendChild(opt);
});

let puzzle: Puzzle = PUZZLES[0].puzzle;
let g: Geom = geom(puzzle);
let state: CellState[] = [];
let animating = false;

let cellEls: HTMLDivElement[] = [];
let numEls: (HTMLSpanElement | null)[] = [];

function load(i: number) {
  puzzle = PUZZLES[i].puzzle;
  g = geom(puzzle);
  state = initialState(g);
  buildBoard();
  setStatus('');
  paint();
}

function setStatus(text: string, cls = '') {
  statusEl.textContent = text;
  statusEl.className = cls;
}

function buildBoard() {
  const cell = Math.max(34, Math.min(50, Math.floor(430 / puzzle.cols)));
  boardEl.style.setProperty('--cell', `${cell}px`);
  boardEl.style.gridTemplateColumns = `repeat(${puzzle.cols}, var(--cell))`;
  boardEl.innerHTML = '';
  boardEl.classList.remove('won');

  cellEls = [];
  numEls = [];
  for (let i = 0; i < g.cellCount; i++) {
    const div = document.createElement('div');
    div.className = 'cell';
    if (g.isWall[i]) {
      div.classList.add('wall');
      const r = Math.floor(i / puzzle.cols);
      const c = i % puzzle.cols;
      const n = puzzle.nums[r][c];
      if (n != null) {
        const span = document.createElement('span');
        span.className = 'num';
        span.textContent = String(n);
        div.appendChild(span);
        numEls[i] = span;
      } else {
        numEls[i] = null;
      }
    } else {
      div.classList.add('white');
      numEls[i] = null;
      div.addEventListener('click', () => cycle(i));
    }
    boardEl.appendChild(div);
    cellEls[i] = div;
  }
}

function cycle(i: number) {
  if (animating) return;
  state[i] = state[i] === UNKNOWN ? BULB : state[i] === BULB ? EMPTY : UNKNOWN;
  clearHints();
  paint();
}

function clearHints() {
  for (const el of cellEls) el?.classList.remove('hint');
}

/** Repaint the whole board from `state`. */
function paint() {
  // Which cells are lit, and which bulbs conflict.
  for (const i of g.whites) {
    const el = cellEls[i];
    el.classList.toggle('lit', isLit(state, g, i));

    // content
    el.querySelector('.bulb, .mark')?.remove();
    el.classList.remove('conflict');
    if (state[i] === BULB) {
      const b = document.createElement('div');
      b.className = 'bulb';
      el.appendChild(b);
      for (const j of g.sight[i]) {
        if (state[j] === BULB) {
          el.classList.add('conflict');
          break;
        }
      }
    } else if (state[i] === EMPTY) {
      const m = document.createElement('div');
      m.className = 'mark';
      el.appendChild(m);
    }
  }

  // Clue satisfaction.
  for (const w of g.numberedWalls) {
    const span = numEls[w.id];
    if (!span) continue;
    let bulbs = 0;
    for (const j of w.adj) if (state[j] === BULB) bulbs++;
    span.classList.toggle('met', bulbs === w.n);
    span.classList.toggle('over', bulbs > w.n);
  }

  checkWin();
}

function checkWin(): boolean {
  if (isWin(state, g)) {
    setStatus('Lit — every cell, no clashes ✔', 'win');
    boardEl.classList.add('won');
    return true;
  }
  boardEl.classList.remove('won');
  return false;
}

// ---- Hint: one guess-free deduction ---------------------------------------
//
// Propagate purely from the clues (a fresh board, ignoring the player's marks)
// and reveal the first cell the deduction forces that the player hasn't matched.
// If pure logic is exhausted, dip one cell into the unique solution.

function hint() {
  if (animating) return;
  clearHints();

  const forcedState = initialState(g);
  const res = propagate(forcedState, g);
  let target = -1;
  let logical = true;

  if (res.ok) {
    for (const i of res.forced) {
      if (state[i] !== forcedState[i]) {
        target = i;
        state[i] = forcedState[i];
        break;
      }
    }
  }

  if (target === -1) {
    const sol = solve(puzzle);
    if (sol) {
      for (const i of g.whites) {
        // Treat player's UNKNOWN/EMPTY as "no bulb" — only reveal real diffs.
        const want = sol[i];
        const have = state[i] === BULB ? BULB : EMPTY;
        const wantN = want === BULB ? BULB : EMPTY;
        if (have !== wantN) {
          target = i;
          state[i] = want;
          logical = false;
          break;
        }
      }
    }
  }

  paint();
  if (target === -1) {
    checkWin() || setStatus('Nothing left to deduce.');
    return;
  }
  cellEls[target].classList.add('hint');
  const kind = state[target] === BULB ? 'a bulb' : 'no bulb';
  setStatus(logical ? `Forced: ${kind} here (guess-free).` : `Revealed: ${kind} here.`);
  checkWin();
}

// ---- Solve: light the whole board -----------------------------------------

function runSolve() {
  if (animating) return;
  clearHints();
  const sol = solve(puzzle);
  if (!sol) {
    setStatus('No solution.', 'bad');
    return;
  }
  const bulbs = g.whites.filter((i) => sol[i] === BULB);
  state = initialState(g);
  paint();
  animating = true;
  setStatus('Solving…');
  let i = 0;
  const step = () => {
    if (i >= bulbs.length) {
      animating = false;
      // Fill the remaining "no bulb" marks for a tidy finished board.
      for (const w of g.whites) if (state[w] === UNKNOWN) state[w] = EMPTY;
      paint();
      return;
    }
    state[bulbs[i]] = BULB;
    i++;
    paint();
    setTimeout(step, 90);
  };
  step();
}

puzzleEl.addEventListener('change', () => load(Number(puzzleEl.value)));
hintBtn.addEventListener('click', hint);
solveBtn.addEventListener('click', runSolve);
clearBtn.addEventListener('click', () => {
  if (animating) return;
  state = initialState(g);
  clearHints();
  setStatus('');
  paint();
});

load(0);
