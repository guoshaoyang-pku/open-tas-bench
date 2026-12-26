// 8 deterministic, guaranteed-solvable Lights Out puzzles spanning 3x3 to 8x8.
// Each initial board is constructed by applying `generatorPresses` to an all-OFF grid
// using the standard orthogonal (+) toggle rule.

export function applyPress(board, n, r, c) {
  const dirs = [
    [0, 0],
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  for (const [dr, dc] of dirs) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr >= 0 && nr < n && nc >= 0 && nc < n) {
      board[nr * n + nc] ^= 1;
    }
  }
}

export function buildBoard(n, generatorPresses) {
  const board = new Array(n * n).fill(0);
  for (const [r, c] of generatorPresses) {
    applyPress(board, n, r, c);
  }
  return board;
}

export const SCENARIOS = [
  {
    id: "p01_3x3_center",
    name: "3x3 Center Cross",
    category: "tiny",
    size: 3,
    gf2_full_rank: true,
    generatorPresses: [[1, 1]],
  },
  {
    id: "p02_3x3_corners",
    name: "3x3 Four Corners",
    category: "tiny",
    size: 3,
    gf2_full_rank: true,
    generatorPresses: [
      [0, 0],
      [0, 2],
      [2, 0],
      [2, 2],
    ],
  },
  {
    id: "p03_4x4_diag",
    name: "4x4 Main Diagonal",
    category: "small",
    size: 4,
    gf2_full_rank: false,
    generatorPresses: [
      [0, 0],
      [1, 1],
      [2, 2],
      [3, 3],
    ],
  },
  {
    id: "p04_5x5_classic_cross",
    name: "5x5 Classic Cross & Corners",
    category: "medium",
    size: 5,
    gf2_full_rank: false,
    generatorPresses: [
      [0, 0],
      [0, 4],
      [2, 2],
      [4, 0],
      [4, 4],
    ],
  },
  {
    id: "p05_6x6_frame",
    name: "6x6 Perimeter Frame",
    category: "medium",
    size: 6,
    gf2_full_rank: true,
    generatorPresses: [
      [0, 1],
      [0, 4],
      [1, 0],
      [1, 5],
      [4, 0],
      [4, 5],
      [5, 1],
      [5, 4],
    ],
  },
  {
    id: "p06_6x6_checker",
    name: "6x6 Sparse Checker",
    category: "medium",
    size: 6,
    gf2_full_rank: true,
    generatorPresses: [
      [0, 0],
      [0, 2],
      [1, 3],
      [1, 5],
      [2, 1],
      [3, 4],
      [4, 0],
      [4, 2],
      [5, 3],
      [5, 5],
    ],
  },
  {
    id: "p07_7x7_diamond",
    name: "7x7 Symmetric Diamond",
    category: "large",
    size: 7,
    gf2_full_rank: true,
    generatorPresses: [
      [0, 3],
      [1, 2],
      [1, 4],
      [2, 1],
      [2, 5],
      [3, 0],
      [3, 3],
      [3, 6],
      [4, 3],
    ],
  },
  {
    id: "p08_8x8_asymmetric",
    name: "8x8 Asymmetric Multi-Region",
    category: "large",
    size: 8,
    gf2_full_rank: true,
    generatorPresses: [
      [0, 0],
      [0, 5],
      [1, 2],
      [1, 6],
      [2, 1],
      [2, 4],
      [3, 3],
      [3, 7],
      [4, 0],
      [4, 5],
      [5, 2],
      [5, 6],
      [6, 1],
      [7, 4],
    ],
  },
];
