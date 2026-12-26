import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Puzzle = require("./vendor/puzzle.js");

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeScramble(walkSteps, seed) {
  const rng = mulberry32(seed);
  let board = Puzzle.GOAL.slice();
  let prevBlank = -1;
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  for (let s = 0; s < walkSteps; s++) {
    const z = board.indexOf(0);
    const zr = z >> 2;
    const zc = z & 3;
    const candidates = [];
    for (const [dr, dc] of dirs) {
      const r = zr + dr;
      const c = zc + dc;
      if (r < 0 || r > 3 || c < 0 || c > 3) continue;
      const n = r * 4 + c;
      if (n === prevBlank) continue;
      candidates.push(n);
    }
    const pick = candidates[Math.floor(rng() * candidates.length)];
    const tile = board[pick];
    board[z] = tile;
    board[pick] = 0;
    prevBlank = z;
  }
  if (!Puzzle.isSolvable(board) || Puzzle.isGoal(board)) {
    throw new Error(`Invalid scramble for seed=${seed}, walkSteps=${walkSteps}`);
  }
  return board;
}

const SPECS = [
  { id: "p01_easy_d10", difficulty: "easy", walkSteps: 10, walkSeed: 1001, maxGreedyMoves: 200 },
  { id: "p02_easy_d14", difficulty: "easy", walkSteps: 14, walkSeed: 1002, maxGreedyMoves: 200 },
  { id: "p03_med_d18", difficulty: "medium", walkSteps: 18, walkSeed: 1003, maxGreedyMoves: 200 },
  { id: "p04_med_d22", difficulty: "medium", walkSteps: 22, walkSeed: 1004, maxGreedyMoves: 200 },
  { id: "p05_hard_d26", difficulty: "hard", walkSteps: 26, walkSeed: 1005, maxGreedyMoves: 250 },
  { id: "p06_hard_d30", difficulty: "hard", walkSteps: 30, walkSeed: 1006, maxGreedyMoves: 250 },
  { id: "p07_expert_d34", difficulty: "expert", walkSteps: 34, walkSeed: 1007, maxGreedyMoves: 250 },
  { id: "p08_expert_d38", difficulty: "expert", walkSteps: 38, walkSeed: 1008, maxGreedyMoves: 250 },
];

export const SCENARIOS = SPECS.map((spec) => {
  const board = makeScramble(spec.walkSteps, spec.walkSeed);
  return {
    ...spec,
    board,
    hex: Puzzle.toHex(board),
  };
});
