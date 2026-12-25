// apps/tetris/src/logic/constants.ts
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
var SPAWN_POS = {
  I: { x: 3, y: 0 },
  O: { x: 4, y: 0 },
  T: { x: 3, y: 0 },
  S: { x: 3, y: 0 },
  Z: { x: 3, y: 0 },
  J: { x: 3, y: 0 },
  L: { x: 3, y: 0 }
};

// apps/tetris/src/logic/tetromino.ts
function pieceCells(piece) {
  const offsets = SHAPES[piece.kind][piece.rotation];
  return offsets.map(([dx, dy]) => [piece.x + dx, piece.y + dy]);
}
function shapeCells(kind, rotation) {
  return SHAPES[kind][rotation];
}
function spawnPiece(kind) {
  const { x, y } = SPAWN_POS[kind];
  return { kind, rotation: 0, x, y };
}
export {
  pieceCells,
  shapeCells,
  spawnPiece
};
