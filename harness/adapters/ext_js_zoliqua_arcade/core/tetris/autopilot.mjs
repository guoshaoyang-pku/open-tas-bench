// apps/tetris/src/logic/constants.ts
var COLS = 10;
var VISIBLE_ROWS = 20;
var HIDDEN_ROWS = 2;
var ROWS = VISIBLE_ROWS + HIDDEN_ROWS;
var NEXT_QUEUE_SIZE = 5;
var LOCK_DELAY_MS = 500;
var LOCK_RESET_CAP = 15;
var MAX_LEVEL = 15;
var MAX_START_LEVEL = 10;
var GRAVITY_MS = [
  800,
  717,
  633,
  550,
  467,
  383,
  300,
  217,
  133,
  100,
  83,
  83,
  83,
  67,
  67
];
function gravityForLevel(level) {
  const idx = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level))) - 1;
  return GRAVITY_MS[idx];
}
function softDropGravity(level) {
  return Math.max(30, Math.floor(gravityForLevel(level) / 20));
}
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
var ALL_KINDS = ["I", "O", "T", "S", "Z", "J", "L"];
var JLSTZ_KICKS = {
  "0->1": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "1->0": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  "1->2": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  "2->1": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "2->3": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  "3->2": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "3->0": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "0->3": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  "0->2": [[0, 0]],
  "2->0": [[0, 0]],
  "1->3": [[0, 0]],
  "3->1": [[0, 0]],
  "0->0": [[0, 0]],
  "1->1": [[0, 0]],
  "2->2": [[0, 0]],
  "3->3": [[0, 0]]
};
var I_KICKS = {
  "0->1": [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  "1->0": [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  "1->2": [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
  "2->1": [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  "2->3": [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  "3->2": [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  "3->0": [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  "0->3": [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
  "0->2": [[0, 0]],
  "2->0": [[0, 0]],
  "1->3": [[0, 0]],
  "3->1": [[0, 0]],
  "0->0": [[0, 0]],
  "1->1": [[0, 0]],
  "2->2": [[0, 0]],
  "3->3": [[0, 0]]
};
var POINTS_PER_LINES = {
  1: 100,
  2: 300,
  3: 500,
  4: 800
};
var SOFT_DROP_POINTS = 1;
var HARD_DROP_POINTS = 2;
var LINES_PER_LEVEL = 10;

// apps/tetris/src/logic/board.ts
function emptyBoard() {
  const board = [];
  for (let y = 0; y < ROWS; y++) {
    const row = new Array(COLS).fill(0);
    board.push(row);
  }
  return board;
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

// apps/tetris/src/logic/bag.ts
function defaultRng() {
  return Math.random;
}
function shuffleBag(rng) {
  const bag = [...ALL_KINDS];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  return bag;
}
function refill(queue, bag, minQueue, rng) {
  const nextQueue = [...queue];
  let nextBag = [...bag];
  while (nextQueue.length < minQueue) {
    if (nextBag.length === 0) {
      nextBag = shuffleBag(rng);
    }
    nextQueue.push(nextBag.shift());
  }
  return { queue: nextQueue, bag: nextBag };
}
function takeNext(queue, bag, minQueue, rng) {
  let currentQueue = queue;
  let currentBag = bag;
  if (currentQueue.length === 0) {
    const refilled = refill(currentQueue, currentBag, minQueue + 1, rng);
    currentQueue = refilled.queue;
    currentBag = refilled.bag;
  }
  const [piece, ...rest] = currentQueue;
  const topped = refill(rest, currentBag, minQueue, rng);
  return { piece, queue: topped.queue, bag: topped.bag };
}

// apps/tetris/src/logic/tetromino.ts
function spawnPiece(kind) {
  const { x, y } = SPAWN_POS[kind];
  return { kind, rotation: 0, x, y };
}

// apps/tetris/src/logic/rotation.ts
function nextRotation(from, dir) {
  return ((from + dir) % 4 + 4) % 4;
}
function tryRotate(board, piece, dir) {
  if (piece.kind === "O") return piece;
  const from = piece.rotation;
  const to = nextRotation(from, dir);
  const table = piece.kind === "I" ? I_KICKS : JLSTZ_KICKS;
  const key = `${from}->${to}`;
  const kicks = table[key];
  for (const [dx, dy] of kicks) {
    const nx = piece.x + dx;
    const ny = piece.y + dy;
    if (!collides(board, piece.kind, to, nx, ny)) {
      return { kind: piece.kind, rotation: to, x: nx, y: ny };
    }
  }
  return null;
}

// apps/tetris/src/logic/scoring.ts
function linePoints(clearedLines, level) {
  if (clearedLines < 1 || clearedLines > 4) return 0;
  const base = POINTS_PER_LINES[clearedLines];
  return base * level;
}
function softDropPoints(cells) {
  return SOFT_DROP_POINTS * Math.max(0, cells);
}
function hardDropPoints(cells) {
  return HARD_DROP_POINTS * Math.max(0, cells);
}
function levelFromLines(totalLines, startLevel) {
  const clamped = Math.max(1, Math.min(MAX_LEVEL, startLevel + Math.floor(totalLines / LINES_PER_LEVEL)));
  return clamped;
}

// apps/tetris/src/logic/game.ts
function initialState(startLevel = 1) {
  const level = clampStart(startLevel);
  return {
    board: emptyBoard(),
    active: null,
    next: [],
    bag: [],
    hold: null,
    canHold: true,
    status: "idle",
    score: 0,
    lines: 0,
    level,
    startLevel: level,
    lockTimer: null,
    lockResets: 0,
    isSoftDropping: false,
    gravityAccumMs: 0
  };
}
function clampStart(startLevel) {
  return Math.max(1, Math.min(MAX_START_LEVEL, Math.floor(startLevel)));
}
function isGrounded(board, piece) {
  return collides(board, piece.kind, piece.rotation, piece.x, piece.y + 1);
}
function bootstrapPieces(state, rng) {
  const taken = takeNext(state.next, state.bag, NEXT_QUEUE_SIZE, rng);
  const active = spawnPiece(taken.piece);
  if (collides(state.board, active.kind, active.rotation, active.x, active.y)) {
    return null;
  }
  return { active, next: taken.queue, bag: taken.bag };
}
function startRunningFromIdle(state, startLevel, rng) {
  const level = clampStart(startLevel);
  const refilled = refill([], [], NEXT_QUEUE_SIZE + 1, rng);
  const baseState = {
    ...state,
    board: emptyBoard(),
    next: refilled.queue,
    bag: refilled.bag,
    hold: null,
    canHold: true,
    score: 0,
    lines: 0,
    level,
    startLevel: level,
    lockTimer: null,
    lockResets: 0,
    isSoftDropping: false,
    gravityAccumMs: 0,
    active: null,
    status: "running"
  };
  const spawned = bootstrapPieces(baseState, rng);
  if (!spawned) {
    return { ...baseState, status: "gameOver" };
  }
  return { ...baseState, active: spawned.active, next: spawned.next, bag: spawned.bag };
}
function lockAndSpawn(state, rng) {
  if (!state.active) return state;
  const merged = mergePiece(state.board, state.active);
  const { board: cleared, cleared: linesCleared } = clearFullRows(merged);
  if (hasCellsAboveVisibleTop(cleared)) {
    return { ...state, board: merged, active: null, status: "gameOver" };
  }
  const lines = state.lines + linesCleared;
  const score = state.score + linePoints(linesCleared, state.level);
  const level = levelFromLines(lines, state.startLevel);
  const spawned = bootstrapPieces(
    { ...state, board: cleared, next: state.next, bag: state.bag },
    rng
  );
  if (!spawned) {
    return {
      ...state,
      board: cleared,
      active: null,
      status: "gameOver",
      lines,
      level,
      score
    };
  }
  return {
    ...state,
    board: cleared,
    active: spawned.active,
    next: spawned.next,
    bag: spawned.bag,
    hold: state.hold,
    canHold: true,
    score,
    lines,
    level,
    lockTimer: null,
    lockResets: 0,
    gravityAccumMs: 0
  };
}
function afterMoveOrRotate(board, piece, prev) {
  if (isGrounded(board, piece)) {
    if (prev.lockResets < LOCK_RESET_CAP) {
      return { lockTimer: LOCK_DELAY_MS, lockResets: prev.lockResets + 1 };
    }
    return { lockTimer: prev.lockTimer ?? 0 };
  }
  return { lockTimer: null };
}
function applyMove(state, dx) {
  if (!state.active) return state;
  const candidate = { ...state.active, x: state.active.x + dx };
  if (collides(state.board, candidate.kind, candidate.rotation, candidate.x, candidate.y)) {
    return state;
  }
  return { ...state, active: candidate, ...afterMoveOrRotate(state.board, candidate, state) };
}
function applyRotate(state, dir) {
  if (!state.active) return state;
  if (state.active.kind === "O") return state;
  const rotated = tryRotate(state.board, state.active, dir);
  if (!rotated) return state;
  return { ...state, active: rotated, ...afterMoveOrRotate(state.board, rotated, state) };
}
function applyHardDrop(state, rng) {
  if (!state.active) return state;
  let dy = 0;
  const { active, board } = state;
  while (!collides(board, active.kind, active.rotation, active.x, active.y + dy + 1)) {
    dy++;
  }
  const dropped = { ...active, y: active.y + dy };
  const withDrop = {
    ...state,
    active: dropped,
    score: state.score + hardDropPoints(dy)
  };
  return lockAndSpawn(withDrop, rng);
}
function applySoftStep(state) {
  if (!state.active) return state;
  const { active, board } = state;
  if (collides(board, active.kind, active.rotation, active.x, active.y + 1)) return state;
  return {
    ...state,
    active: { ...active, y: active.y + 1 },
    score: state.score + softDropPoints(1),
    lockTimer: null,
    lockResets: 0
  };
}
function applyHold(state, rng) {
  if (!state.active || !state.canHold) return state;
  const currentKind = state.active.kind;
  if (state.hold === null) {
    const taken = takeNext(state.next, state.bag, NEXT_QUEUE_SIZE, rng);
    const active2 = spawnPiece(taken.piece);
    if (collides(state.board, active2.kind, active2.rotation, active2.x, active2.y)) {
      return { ...state, hold: currentKind, active: null, status: "gameOver", canHold: false };
    }
    return {
      ...state,
      hold: currentKind,
      canHold: false,
      active: active2,
      next: taken.queue,
      bag: taken.bag,
      lockTimer: null,
      lockResets: 0,
      gravityAccumMs: 0
    };
  }
  const active = spawnPiece(state.hold);
  if (collides(state.board, active.kind, active.rotation, active.x, active.y)) {
    return { ...state, hold: currentKind, active: null, status: "gameOver", canHold: false };
  }
  return {
    ...state,
    hold: currentKind,
    canHold: false,
    active,
    lockTimer: null,
    lockResets: 0,
    gravityAccumMs: 0
  };
}
function applyTick(state, dtMs, rng) {
  if (!state.active) return state;
  const stepMs = state.isSoftDropping ? softDropGravity(state.level) : gravityForLevel(state.level);
  let accum = state.gravityAccumMs + Math.max(0, dtMs);
  let active = state.active;
  let score = state.score;
  let lockTimer = state.lockTimer;
  let lockResets = state.lockResets;
  let softCells = 0;
  while (accum >= stepMs) {
    accum -= stepMs;
    if (collides(state.board, active.kind, active.rotation, active.x, active.y + 1)) {
      break;
    }
    active = { ...active, y: active.y + 1 };
    if (state.isSoftDropping) softCells++;
    lockTimer = null;
    lockResets = 0;
  }
  if (softCells > 0) {
    score += softDropPoints(softCells);
  }
  const grounded = collides(state.board, active.kind, active.rotation, active.x, active.y + 1);
  if (grounded) {
    if (lockTimer === null) {
      lockTimer = LOCK_DELAY_MS;
    } else {
      lockTimer -= dtMs;
    }
  } else {
    lockTimer = null;
  }
  const nextState = {
    ...state,
    active,
    score,
    lockTimer,
    lockResets,
    gravityAccumMs: grounded ? 0 : accum
  };
  if (grounded && lockTimer !== null && lockTimer <= 0) {
    return lockAndSpawn(nextState, rng);
  }
  return nextState;
}
function isGameplayAction(action) {
  switch (action.type) {
    case "move":
    case "rotate":
    case "softDrop":
    case "hardDrop":
    case "softStep":
    case "hold":
      return true;
    default:
      return false;
  }
}
function advanceGame(state, action, rng = defaultRng()) {
  switch (action.type) {
    case "start": {
      if (state.status === "running") return state;
      const level = action.startLevel ?? state.startLevel;
      return startRunningFromIdle(state, level, rng);
    }
    case "restart": {
      const level = action.startLevel ?? state.startLevel;
      return startRunningFromIdle(initialState(level), level, rng);
    }
    case "pause": {
      if (state.status === "running") return { ...state, status: "paused", isSoftDropping: false };
      if (state.status === "paused") return { ...state, status: "running" };
      return state;
    }
    case "finish": {
      if (state.status !== "running" && state.status !== "paused") return state;
      return { ...state, status: "gameOver", isSoftDropping: false, lockTimer: null };
    }
    default:
      break;
  }
  if (state.status === "idle" && isGameplayAction(action)) {
    const started = startRunningFromIdle(state, state.startLevel, rng);
    if (started.status !== "running") return started;
    return advanceGame(started, action, rng);
  }
  if (state.status !== "running" || !state.active) return state;
  switch (action.type) {
    case "move":
      return applyMove(state, action.dx);
    case "rotate":
      return applyRotate(state, action.dir);
    case "softDrop":
      return { ...state, isSoftDropping: action.pressed };
    case "hardDrop":
      return applyHardDrop(state, rng);
    case "softStep":
      return applySoftStep(state);
    case "hold":
      return applyHold(state, rng);
    case "tick":
      return applyTick(state, action.dtMs, rng);
    default:
      return state;
  }
}

// apps/tetris/src/logic/autopilot.ts
var WEIGHTS = {
  aggregateHeight: -0.510066,
  completeLines: 0.760666,
  holes: -0.35663,
  bumpiness: -0.184483
};
function boardFeatures(board) {
  const heights = [];
  let holes = 0;
  for (let x = 0; x < COLS; x++) {
    let top = ROWS;
    for (let y = 0; y < ROWS; y++) {
      if (board[y][x] !== 0) {
        top = y;
        break;
      }
    }
    heights.push(ROWS - top);
    for (let y = top + 1; y < ROWS; y++) {
      if (board[y][x] === 0) holes++;
    }
  }
  let bumpiness = 0;
  for (let x = 0; x < COLS - 1; x++) bumpiness += Math.abs(heights[x] - heights[x + 1]);
  return { aggregateHeight: heights.reduce((a, b) => a + b, 0), holes, bumpiness };
}
function scoreBoard(board, linesCleared) {
  const f = boardFeatures(board);
  return WEIGHTS.aggregateHeight * f.aggregateHeight + WEIGHTS.completeLines * linesCleared + WEIGHTS.holes * f.holes + WEIGHTS.bumpiness * f.bumpiness;
}
var ROTATIONS = [
  [],
  [{ type: "rotate", dir: 1 }],
  [
    { type: "rotate", dir: 1 },
    { type: "rotate", dir: 1 }
  ],
  [{ type: "rotate", dir: -1 }]
];
var SIM_RNG = () => 0;
var LOSS_SCORE = -1e9;
function planMove(state) {
  if (state.status !== "running" || !state.active) return { actions: [], score: 0 };
  let best = null;
  const seen = /* @__PURE__ */ new Set();
  for (const rotation of ROTATIONS) {
    let rotated = state;
    for (const a of rotation) rotated = advanceGame(rotated, a, SIM_RNG);
    const piece = rotated.active;
    if (!piece) continue;
    for (const dir of [-1, 1]) {
      let moved = rotated;
      const shifts = [];
      for (let step = 0; step <= COLS; step++) {
        if (step > 0) {
          const next = advanceGame(moved, { type: "move", dx: dir }, SIM_RNG);
          if (next.active?.x === moved.active?.x) break;
          moved = next;
          shifts.push({ type: "move", dx: dir });
        }
        const p = moved.active;
        if (!p) break;
        const key = `${p.rotation}:${p.x}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const dropped = advanceGame(moved, { type: "hardDrop" }, SIM_RNG);
        const cleared = dropped.lines - state.lines;
        const score = dropped.status === "gameOver" ? LOSS_SCORE : scoreBoard(dropped.board, cleared);
        if (!best || score > best.score) {
          best = { actions: [...rotation, ...shifts, { type: "hardDrop" }], score };
        }
      }
    }
  }
  return best ?? { actions: [{ type: "hardDrop" }], score: LOSS_SCORE };
}
function stepDemo(demo, rng) {
  if (demo.game.status !== "running") return demo;
  const queue = demo.queue.length > 0 ? demo.queue : planMove(demo.game).actions;
  const [action, ...rest] = queue;
  if (!action) return demo;
  return { game: advanceGame(demo.game, action, rng), queue: rest };
}
export {
  WEIGHTS,
  boardFeatures,
  planMove,
  scoreBoard,
  stepDemo
};
