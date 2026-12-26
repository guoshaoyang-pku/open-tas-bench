import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPSTREAM_DIR = process.env.UPSTREAM_DIR || path.resolve(__dirname, "upstream");

const boardGenMod = await import(
  pathToFileURL(path.join(UPSTREAM_DIR, "src/utils/boardGenerator.js")).href
);
const moveLocMod = await import(
  pathToFileURL(path.join(UPSTREAM_DIR, "src/utils/getMoveLocations.js")).href
);

export const generateInitialBoard = boardGenMod.default;
export const getUpstreamMoveLocations = moveLocMod.default;

// Build canonical 24-node graph directly from upstream boardGenerator + getMoveLocations.
const RAW_GRID = generateInitialBoard();
const RAW_ADJ = getUpstreamMoveLocations();

export const NODE_COORDS = [];
export const COORD_TO_IDX = new Map();

for (let r = 0; r < RAW_GRID.length; r++) {
  for (let c = 0; c < RAW_GRID[r].length; c++) {
    if (RAW_GRID[r][c] === "P") {
      const key = `${r},${c}`;
      COORD_TO_IDX.set(key, NODE_COORDS.length);
      NODE_COORDS.push(key);
    }
  }
}

export const NUM_NODES = NODE_COORDS.length; // 24

// Standard algebraic labels mapped cleanly from the 13x13 grid coordinates.
const ROW_TO_RANK = { 0: "7", 2: "6", 4: "5", 6: "4", 8: "3", 10: "2", 12: "1" };
const COL_TO_FILE = { 0: "a", 2: "b", 4: "c", 6: "d", 8: "e", 10: "f", 12: "g" };

export const NODE_LABELS = NODE_COORDS.map((key) => {
  const [r, c] = key.split(",").map(Number);
  return `${COL_TO_FILE[c]}${ROW_TO_RANK[r]}`;
});
export const LABEL_TO_IDX = new Map(NODE_LABELS.map((lbl, i) => [lbl, i]));

// Adjacency list derived strictly from upstream getMoveLocations().
export const ADJ = NODE_COORDS.map((key) => {
  const nbrs = RAW_ADJ[key] || [];
  return nbrs.map((nk) => COORD_TO_IDX.get(nk)).sort((a, b) => a - b);
});

// Derive the 16 canonical 3-in-a-row mills directly from horizontal/vertical lines on RAW_GRID.
function deriveMills(grid) {
  const mills = [];
  const rows = grid.length;
  const cols = grid[0].length;
  // Horizontal runs of P connected by H
  for (let r = 0; r < rows; r++) {
    let run = [];
    for (let c = 0; c < cols; c++) {
      const ch = grid[r][c];
      if (ch === "P") {
        run.push(COORD_TO_IDX.get(`${r},${c}`));
      } else if (ch !== "H") {
        if (run.length === 3) mills.push(run);
        run = [];
      }
    }
    if (run.length === 3) mills.push(run);
  }
  // Vertical runs of P connected by V
  for (let c = 0; c < cols; c++) {
    let run = [];
    for (let r = 0; r < rows; r++) {
      const ch = grid[r][c];
      if (ch === "P") {
        run.push(COORD_TO_IDX.get(`${r},${c}`));
      } else if (ch !== "V") {
        if (run.length === 3) mills.push(run);
        run = [];
      }
    }
    if (run.length === 3) mills.push(run);
  }
  return mills;
}

export const MILLS = deriveMills(RAW_GRID);
export const MILLS_BY_NODE = Array.from({ length: NUM_NODES }, () => []);
for (const m of MILLS) {
  for (const idx of m) MILLS_BY_NODE[idx].push(m);
}

// Piece encoding: 0 = empty, 1 = White (P1), 2 = Black (P2)
export const MAX_PLIES = 120;

export function createInitialState() {
  return {
    board: new Uint8Array(NUM_NODES),
    turn: 1,
    inHand1: 9,
    inHand2: 9,
    onBoard1: 0,
    onBoard2: 0,
    plies: 0,
    history: new Map(),
  };
}

export function cloneState(s) {
  return {
    board: new Uint8Array(s.board),
    turn: s.turn,
    inHand1: s.inHand1,
    inHand2: s.inHand2,
    onBoard1: s.onBoard1,
    onBoard2: s.onBoard2,
    plies: s.plies,
  };
}

export function isInMill(board, idx, player) {
  const lines = MILLS_BY_NODE[idx];
  for (let i = 0; i < lines.length; i++) {
    const [a, b, c] = lines[i];
    if (board[a] === player && board[b] === player && board[c] === player) {
      return true;
    }
  }
  return false;
}

function getRemovableTargets(board, opp) {
  const nonMill = [];
  const all = [];
  for (let i = 0; i < NUM_NODES; i++) {
    if (board[i] === opp) {
      all.push(i);
      if (!isInMill(board, i, opp)) nonMill.push(i);
    }
  }
  return nonMill.length > 0 ? nonMill : all;
}

export function moveKey(m) {
  const p = m.player === 1 ? "W" : "B";
  const base =
    m.type === "place"
      ? `${p}:+${NODE_LABELS[m.to]}`
      : `${p}:${NODE_LABELS[m.from]}-${NODE_LABELS[m.to]}`;
  return m.capture !== -1 ? `${base}x${NODE_LABELS[m.capture]}` : base;
}

export function getLegalMoves(state) {
  const player = state.turn;
  const opp = player === 1 ? 2 : 1;
  const inHand = player === 1 ? state.inHand1 : state.inHand2;
  const onBoard = player === 1 ? state.onBoard1 : state.onBoard2;
  const board = state.board;
  const moves = [];

  if (inHand > 0) {
    for (let to = 0; to < NUM_NODES; to++) {
      if (board[to] !== 0) continue;
      board[to] = player;
      const formed = isInMill(board, to, player);
      if (formed) {
        const caps = getRemovableTargets(board, opp);
        for (let k = 0; k < caps.length; k++) {
          moves.push({ type: "place", player, from: -1, to, capture: caps[k] });
        }
      } else {
        moves.push({ type: "place", player, from: -1, to, capture: -1 });
      }
      board[to] = 0;
    }
  } else if (onBoard === 3) {
    // Phase 3: flying
    for (let from = 0; from < NUM_NODES; from++) {
      if (board[from] !== player) continue;
      for (let to = 0; to < NUM_NODES; to++) {
        if (board[to] !== 0) continue;
        board[from] = 0;
        board[to] = player;
        const formed = isInMill(board, to, player);
        if (formed) {
          const caps = getRemovableTargets(board, opp);
          for (let k = 0; k < caps.length; k++) {
            moves.push({ type: "move", player, from, to, capture: caps[k] });
          }
        } else {
          moves.push({ type: "move", player, from, to, capture: -1 });
        }
        board[to] = 0;
        board[from] = player;
      }
    }
  } else {
    // Phase 2: slide along upstream adjacency
    for (let from = 0; from < NUM_NODES; from++) {
      if (board[from] !== player) continue;
      const nbrs = ADJ[from];
      for (let j = 0; j < nbrs.length; j++) {
        const to = nbrs[j];
        if (board[to] !== 0) continue;
        board[from] = 0;
        board[to] = player;
        const formed = isInMill(board, to, player);
        if (formed) {
          const caps = getRemovableTargets(board, opp);
          for (let k = 0; k < caps.length; k++) {
            moves.push({ type: "move", player, from, to, capture: caps[k] });
          }
        } else {
          moves.push({ type: "move", player, from, to, capture: -1 });
        }
        board[to] = 0;
        board[from] = player;
      }
    }
  }
  return moves;
}

export function applyMoveInPlace(state, m) {
  const player = m.player;
  const opp = player === 1 ? 2 : 1;
  if (m.type === "place") {
    state.board[m.to] = player;
    if (player === 1) {
      state.inHand1--;
      state.onBoard1++;
    } else {
      state.inHand2--;
      state.onBoard2++;
    }
  } else {
    state.board[m.from] = 0;
    state.board[m.to] = player;
  }
  if (m.capture !== -1) {
    state.board[m.capture] = 0;
    if (opp === 1) state.onBoard1--;
    else state.onBoard2--;
  }
  state.turn = opp;
  state.plies++;
}

export function undoMoveInPlace(state, m) {
  const player = m.player;
  const opp = player === 1 ? 2 : 1;
  state.plies--;
  state.turn = player;
  if (m.capture !== -1) {
    state.board[m.capture] = opp;
    if (opp === 1) state.onBoard1++;
    else state.onBoard2++;
  }
  if (m.type === "place") {
    state.board[m.to] = 0;
    if (player === 1) {
      state.inHand1++;
      state.onBoard1--;
    } else {
      state.inHand2++;
      state.onBoard2--;
    }
  } else {
    state.board[m.to] = 0;
    state.board[m.from] = player;
  }
}

export function hasAnyLegalMove(state, player) {
  const inHand = player === 1 ? state.inHand1 : state.inHand2;
  const onBoard = player === 1 ? state.onBoard1 : state.onBoard2;
  if (inHand > 0) return true;
  if (onBoard === 3) {
    for (let i = 0; i < NUM_NODES; i++) if (state.board[i] === 0) return true;
    return false;
  }
  for (let i = 0; i < NUM_NODES; i++) {
    if (state.board[i] !== player) continue;
    const nbrs = ADJ[i];
    for (let j = 0; j < nbrs.length; j++) {
      if (state.board[nbrs[j]] === 0) return true;
    }
  }
  return false;
}

// Returns: 0 = ongoing, 1 = White wins, 2 = Black wins, 3 = draw
export function getOutcome(state) {
  const total1 = state.inHand1 + state.onBoard1;
  const total2 = state.inHand2 + state.onBoard2;
  if (total1 < 3) return 2;
  if (total2 < 3) return 1;
  if (!hasAnyLegalMove(state, state.turn)) {
    return state.turn === 1 ? 2 : 1;
  }
  if (state.plies >= MAX_PLIES) return 3;
  return 0;
}

export function boardString(state) {
  return Array.from(state.board).join("");
}

export function stateKey(state) {
  return `${state.turn}|${state.inHand1},${state.inHand2}|${boardString(state)}`;
}
