import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { BitBoard, ChessBitBoard, ConnectFourBitBoard } = require("./bitboards.js");

export const COLS = 7;
export const ROWS = 6;
export const H1 = ROWS + 1; // 7 bits per column (row 6 is sentinel 0)
export const MAX_STONES = COLS * ROWS; // 42
export const CENTER_ORDER = [3, 2, 4, 1, 5, 0, 6];

export const BOTTOM_MASK = (() => {
  let m = 0n;
  for (let c = 0; c < COLS; c++) m |= 1n << BigInt(c * H1);
  return m;
})();

export const BOARD_MASK = (() => {
  let m = 0n;
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < ROWS; r++) m |= 1n << BigInt(c * H1 + r);
  }
  return m;
})();

export const CENTER_COL_MASK = (() => {
  let m = 0n;
  for (let r = 0; r < ROWS; r++) m |= 1n << BigInt(3 * H1 + r);
  return m;
})();

export function bigIntToConnectFourBitBoard(bits) {
  const hi = Number((bits >> 32n) & 0xffffffffn) >>> 0;
  const lo = Number(bits & 0xffffffffn) >>> 0;
  return new ConnectFourBitBoard([hi, lo]);
}

export function upstreamIsWin(bits) {
  return ConnectFourBitBoard.isWin(bigIntToConnectFourBitBoard(bits));
}

export function fastIsWin(pos) {
  // Exact 64-bit mirror of ConnectFourBitBoard.isWin directions [1, 7, 6, 8]
  let m = pos & (pos >> 7n);
  if (m & (m >> 14n)) return true;
  m = pos & (pos >> 6n);
  if (m & (m >> 12n)) return true;
  m = pos & (pos >> 8n);
  if (m & (m >> 16n)) return true;
  m = pos & (pos >> 1n);
  if (m & (m >> 2n)) return true;
  return false;
}

export function countBits(n) {
  let c = 0;
  let x = n;
  while (x !== 0n) {
    x &= x - 1n;
    c++;
  }
  return c;
}

export function makeInitialState() {
  return {
    p1: 0n,
    p2: 0n,
    heights: new Int8Array(COLS), // next free row in each column (0..6)
    turn: 1, // 1 = Player 1 (agent), 2 = Player 2 (opponent)
    movesPlayed: 0,
  };
}

export function cloneState(s) {
  return {
    p1: s.p1,
    p2: s.p2,
    heights: new Int8Array(s.heights),
    turn: s.turn,
    movesPlayed: s.movesPlayed,
  };
}

export function canPlay(s, col) {
  return col >= 0 && col < COLS && s.heights[col] < ROWS;
}

export function legalMoves(s) {
  const moves = [];
  for (const col of CENTER_ORDER) {
    if (s.heights[col] < ROWS) moves.push(col);
  }
  return moves;
}

export function playMove(s, col) {
  if (!canPlay(s, col)) throw new Error(`Illegal column ${col}`);
  const row = s.heights[col];
  const bit = 1n << BigInt(col * H1 + row);
  if (s.turn === 1) s.p1 |= bit;
  else s.p2 |= bit;
  s.heights[col] = row + 1;
  s.turn = s.turn === 1 ? 2 : 1;
  s.movesPlayed += 1;
  return { col, row };
}

export function stateFromSequence(seq) {
  const s = makeInitialState();
  for (const col of seq) {
    if (upstreamIsWin(s.p1) || upstreamIsWin(s.p2)) {
      throw new Error(`Setup sequence already terminal before col ${col}`);
    }
    playMove(s, col);
  }
  return s;
}

export function serializeBoard(s) {
  const rows = [];
  for (let r = ROWS - 1; r >= 0; r--) {
    let line = "";
    for (let c = 0; c < COLS; c++) {
      const bit = 1n << BigInt(c * H1 + r);
      if (s.p1 & bit) line += "X";
      else if (s.p2 & bit) line += "O";
      else line += ".";
    }
    rows.push(line);
  }
  return rows.join("/");
}

export function stateKeyBigInt(pos, mask) {
  // Unique canonical encoding for Connect Four bitboard (49-bit range)
  return pos + mask;
}

export function bitboardMetadata() {
  const bb = new BitBoard();
  const cb = new ChessBitBoard();
  const cf = new ConnectFourBitBoard();
  return {
    exports: ["BitBoard", "ChessBitBoard", "ConnectFourBitBoard"],
    bitboard_length: bb.length,
    chess_class_ok: typeof cb.getIndex === "function",
    cf_class_ok: typeof ConnectFourBitBoard.isWin === "function",
    cf_empty_win: ConnectFourBitBoard.isWin(cf),
  };
}

export function playMatch(scenario, agent, opponent, maxPlies = 42) {
  const s = stateFromSequence(scenario.setupMoves);
  const initialBoard = serializeBoard(s);
  const actions = [];
  let totalNodes = 0;
  let totalTTHits = 0;
  let maxDepthReached = 0;
  let outcome = "draw";
  let endReason = "board_full";

  // Check if initial setup already ended (should never happen for valid scenarios)
  if (upstreamIsWin(s.p1)) {
    return { outcome: "win", endReason: "initial_win", plies: 0, actions, initialBoard, finalBoard: initialBoard, p1Bitboard: bigIntToConnectFourBitBoard(s.p1).toString(), p2Bitboard: bigIntToConnectFourBitBoard(s.p2).toString(), totalNodes, totalTTHits, maxDepthReached };
  }
  if (upstreamIsWin(s.p2)) {
    return { outcome: "loss", endReason: "initial_loss", plies: 0, actions, initialBoard, finalBoard: initialBoard, p1Bitboard: bigIntToConnectFourBitBoard(s.p1).toString(), p2Bitboard: bigIntToConnectFourBitBoard(s.p2).toString(), totalNodes, totalTTHits, maxDepthReached };
  }

  for (let ply = 1; ply <= maxPlies; ply++) {
    if (s.movesPlayed >= MAX_STONES) {
      outcome = "draw";
      endReason = "board_full";
      break;
    }

    const isAgent = s.turn === 1;
    const actor = isAgent ? agent : opponent;
    const decision = actor.chooseMove(cloneState(s));
    const col = decision.col;
    const row = s.heights[col];
    const side = isAgent ? "p1" : "p2";
    const moverBits = playMove(s, col);
    void moverBits;

    if (isAgent) {
      totalNodes += decision.nodes || 0;
      totalTTHits += decision.ttHits || 0;
      if ((decision.depth || 0) > maxDepthReached) maxDepthReached = decision.depth;
    }

    const won = upstreamIsWin(isAgent ? s.p1 : s.p2);
    const fastWon = fastIsWin(isAgent ? s.p1 : s.p2);
    if (won !== fastWon) {
      throw new Error(`Bitboard mismatch between upstream ConnectFourBitBoard.isWin (${won}) and fastIsWin (${fastWon})!`);
    }

    actions.push({
      ply,
      side,
      col,
      row,
      score_est: decision.score ?? 0,
      depth: decision.depth ?? 0,
      nodes: decision.nodes ?? 0,
    });

    if (won) {
      outcome = isAgent ? "win" : "loss";
      endReason = isAgent ? "connect4_p1" : "connect4_p2";
      break;
    }
    if (s.movesPlayed >= MAX_STONES) {
      outcome = "draw";
      endReason = "board_full";
      break;
    }
  }

  const finalBoard = serializeBoard(s);
  return {
    outcome,
    endReason,
    plies: actions.length,
    stonesTotal: s.movesPlayed,
    actions,
    initialBoard,
    finalBoard,
    p1Bitboard: bigIntToConnectFourBitBoard(s.p1).toString(),
    p2Bitboard: bigIntToConnectFourBitBoard(s.p2).toString(),
    totalNodes,
    totalTTHits,
    maxDepthReached,
  };
}
