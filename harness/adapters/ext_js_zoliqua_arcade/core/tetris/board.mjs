// apps/tetris/src/logic/constants.ts
var COLS = 10;
var VISIBLE_ROWS = 20;
var HIDDEN_ROWS = 2;
var ROWS = VISIBLE_ROWS + HIDDEN_ROWS;
var I_SHAPE = {
  0: [[0, 1], [1, 1], [2, 1], [3, 1]],
  1: [[2, 0], [2, 1], [2, 2], [2, 3]],
  2: [[0, 2], [1, 2], [2, 2], [3, 2]],
  3: [[1, 0], [1, 1], [1, 2], [1, 3]]
};
var O_SHAPE = {
  0: [[0, 0], [1, 0], [0, 1], [1, 1]],
  1: [[0, 0], [1, 0], [0, 1], [1, 1]],
  2: [[0, 0], [1, 0], [0, 1], [1, 1]],
  3: [[0, 0], [1, 0], [0, 1], [1, 1]]
};
var J_SHAPE = {
  0: [[0, 0], [0, 1], [1, 1], [2, 1]],
  1: [[1, 0], [2, 0], [1, 1], [1, 2]],
  2: [[0, 1], [1, 1], [2, 1], [2, 2]],
  3: [[1, 0], [1, 1], [0, 2], [1, 2]]
};
var L_SHAPE = {
  0: [[2, 0], [0, 1], [1, 1], [2, 1]],
  1: [[1, 0], [1, 1], [1, 2], [2, 2]],
  2: [[0, 1], [1, 1], [2, 1], [0, 2]],
  3: [[0, 0], [1, 0], [1, 1], [1, 2]]
};
var S_SHAPE = {
  0: [[1, 0], [2, 0], [0, 1], [1, 1]],
  1: [[1, 0], [1, 1], [2, 1], [2, 2]],
  2: [[1, 1], [2, 1], [0, 2], [1, 2]],
  3: [[0, 0], [0, 1], [1, 1], [1, 2]]
};
var T_SHAPE = {
  0: [[1, 0], [0, 1], [1, 1], [2, 1]],
  1: [[1, 0], [1, 1], [2, 1], [1, 2]],
  2: [[0, 1], [1, 1], [2, 1], [1, 2]],
  3: [[1, 0], [0, 1], [1, 1], [1, 2]]
};
var Z_SHAPE = {
  0: [[0, 0], [1, 0], [1, 1], [2, 1]],
  1: [[2, 0], [1, 1], [2, 1], [1, 2]],
  2: [[0, 1], [1, 1], [1, 2], [2, 2]],
  3: [[1, 0], [0, 1], [1, 1], [0, 2]]
};
var SHAPES = {
  I: I_SHAPE,
  O: O_SHAPE,
  T: T_SHAPE,
  S: S_SHAPE,
  Z: Z_SHAPE,
  J: J_SHAPE,
  L: L_SHAPE
};

// apps/tetris/src/logic/board.ts
function emptyBoard() {
  const board = [];
  for (let y = 0; y < ROWS; y++) {
    const row = new Array(COLS).fill(0);
    board.push(row);
  }
  return board;
}
function inBounds(x, y) {
  return x >= 0 && x < COLS && y >= 0 && y < ROWS;
}
function isCellFilled(board, x, y) {
  if (!inBounds(x, y)) return true;
  return board[y][x] !== 0;
}
function collides(board, kind, rotation, x, y) {
  const offsets = SHAPES[kind][rotation];
  for (const [dx, dy] of offsets) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
    if (ny < 0) continue;
    if (board[ny][nx] !== 0) return true;
  }
  return false;
}
function mergePiece(board, piece) {
  const next = board.map((row) => [...row]);
  const offsets = SHAPES[piece.kind][piece.rotation];
  for (const [dx, dy] of offsets) {
    const x = piece.x + dx;
    const y = piece.y + dy;
    if (y >= 0 && y < ROWS && x >= 0 && x < COLS) {
      next[y][x] = piece.kind;
    }
  }
  return next;
}
function clearFullRows(board) {
  const kept = [];
  let cleared = 0;
  for (let y = 0; y < ROWS; y++) {
    const row = board[y];
    const full = row.every((c) => c !== 0);
    if (full) {
      cleared++;
    } else {
      kept.push(row);
    }
  }
  const emptyRows = [];
  for (let i = 0; i < cleared; i++) {
    emptyRows.push(new Array(COLS).fill(0));
  }
  return { board: [...emptyRows, ...kept], cleared };
}
function hasCellsAboveVisibleTop(board) {
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < COLS; x++) {
      if (board[y][x] !== 0) return true;
    }
  }
  return false;
}
export {
  clearFullRows,
  collides,
  emptyBoard,
  hasCellsAboveVisibleTop,
  inBounds,
  isCellFilled,
  mergePiece
};
