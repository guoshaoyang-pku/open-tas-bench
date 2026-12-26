// Headless deterministic ESM port of lhttjdr/xiangqi (MIT, commit 273ebe7505)
// Excludes src/UI/ completely. Zero DOM, zero wall-clock search dependence.

export const PLAYER = {
  Red: 0,
  Black: 1,
};

export function opponent(self) {
  return self === PLAYER.Black ? PLAYER.Red : PLAYER.Black;
}

export const PIECE = {
  King: 0,
  Guard: 1,
  Bishop: 2,
  Knight: 3,
  Rook: 4,
  Cannon: 5,
  Pawn: 6,
};

export const PIECE_CODE = ["K", "G", "B", "N", "R", "C", "P"];

export const SIZE = {
  files: 9,
  ranks: 10,
};

export const STATUS = {
  NotEnded: 0,
  Win: 1,
  Lost: 2,
  Draw: 3,
  FlyCheck: 4,
  Stalemate: 5,
  Impossible: 6,
};

export const ENTRYTYPE = {
  Exact: 0,
  LowerBound: 1,
  UpperBound: 2,
};

export function pos2idx(x, y) {
  return y * SIZE.files + x;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Point {
  constructor(x = 0, y = 0) {
    this.x = x;
    this.y = y;
  }
  moveTo(x, y) {
    this.x = x;
    this.y = y;
  }
  moveBy(dx, dy) {
    this.x += dx;
    this.y += dy;
  }
  equals(other) {
    return this.x === other.x && this.y === other.y;
  }
  clone() {
    return new Point(this.x, this.y);
  }
}

export class Piece {
  constructor(owner, type) {
    this.owner = owner;
    this.type = type;
  }
  isOwnedBy(player) {
    return this.owner === player;
  }
  isSameOwnerWith(other) {
    return this.owner === other.owner;
  }
  equals(other) {
    return this.owner === other.owner && this.type === other.type;
  }
  clone() {
    return new Piece(this.owner, this.type);
  }
}

const FILES_ALPHA = "abcdefghi";

export class Move {
  constructor(from, to) {
    this.from = from;
    this.to = to;
    this.target = null;
    this.protege = null;
  }
  attack(pieceType) {
    this.target = pieceType;
  }
  guard(pieceType) {
    this.protege = pieceType;
  }
  equals(other) {
    return this.from.equals(other.from) && this.to.equals(other.to);
  }
  clone() {
    const m = new Move(this.from.clone(), this.to.clone());
    m.target = this.target;
    m.protege = this.protege;
    return m;
  }
  toUCI() {
    return `${FILES_ALPHA[this.from.x]}${this.from.y}${FILES_ALPHA[this.to.x]}${this.to.y}`;
  }
}

export class Rule {
  static isOutsideBoard(pos) {
    return pos.x < 0 || pos.x >= SIZE.files || pos.y < 0 || pos.y >= SIZE.ranks;
  }
  static isInCastle(pos, owner, board) {
    if (pos.x < 3 || pos.x > 5) return false;
    return owner === board.upSidePlayer ? pos.y <= 2 : pos.y >= 7;
  }
  static isCrossRiver(pos, owner, board) {
    return owner === board.upSidePlayer ? pos.y >= 5 : pos.y <= 4;
  }
  static quickTestStatus(board) {
    let own = null;
    let opp = null;
    const pos = new Point();
    for (const x of [3, 4, 5]) {
      for (const y of [0, 1, 2, 7, 8, 9]) {
        pos.moveTo(x, y);
        const piece = board.at(pos);
        if (piece == null) continue;
        if (piece.type === PIECE.King) {
          if (piece.isOwnedBy(board.currentMover)) own = pos.clone();
          else opp = pos.clone();
        }
      }
    }
    if (own == null && opp == null) return STATUS.Impossible;
    if (own == null) return STATUS.Lost;
    if (opp == null) return STATUS.Win;

    // Flying general check
    if (own.x === opp.x) {
      const up = board.currentMover === board.upSidePlayer ? own.y : opp.y;
      const down = board.currentMover === board.blewSidePlayer ? own.y : opp.y;
      let intervening = false;
      pos.moveTo(own.x, up + 1);
      while (pos.y < down) {
        if (!board.empty(pos)) {
          intervening = true;
          break;
        }
        pos.y += 1;
      }
      if (!intervening) return STATUS.FlyCheck;
    }

    // 60-ply no-capture rule (matches upstream Rule.quickTestStatus)
    if (board.moveHistory.length > 60) {
      if (board.moveHistory.slice(-60).every((m) => m.target == null)) {
        return STATUS.Draw;
      }
    }
    return STATUS.NotEnded;
  }

  static isLegalMove(move, board) {
    const { from, to } = move;
    if (Rule.isOutsideBoard(from) || Rule.isOutsideBoard(to)) return false;
    const piece = board.at(from);
    if (piece == null) return false;
    if (!piece.isOwnedBy(board.currentMover)) return false;
    const target = board.at(to);
    if (target != null && piece.isSameOwnerWith(target)) return false;

    switch (piece.type) {
      case PIECE.King:
        if (!Rule.isInCastle(from, piece.owner, board) || !Rule.isInCastle(to, piece.owner, board)) return false;
        return Math.abs(to.x - from.x) + Math.abs(to.y - from.y) === 1;
      case PIECE.Guard:
        if (!Rule.isInCastle(from, piece.owner, board) || !Rule.isInCastle(to, piece.owner, board)) return false;
        return Math.abs(to.x - from.x) === 1 && Math.abs(to.y - from.y) === 1;
      case PIECE.Bishop: {
        if (Rule.isCrossRiver(from, piece.owner, board) || Rule.isCrossRiver(to, piece.owner, board)) return false;
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        if (Math.abs(dx) !== 2 || Math.abs(dy) !== 2) return false;
        return board.empty(new Point(from.x + dx / 2, from.y + dy / 2));
      }
      case PIECE.Knight: {
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        if (dx === 0 || dy === 0 || Math.abs(dx) + Math.abs(dy) !== 3) return false;
        const leg = new Point(from.x + (Math.abs(dx) === 2 ? dx / 2 : 0), from.y + (Math.abs(dy) === 2 ? dy / 2 : 0));
        return board.empty(leg);
      }
      case PIECE.Rook: {
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        if (dx !== 0 && dy !== 0) return false;
        const steps = Math.abs(dx) || Math.abs(dy);
        const ux = dx === 0 ? 0 : dx > 0 ? 1 : -1;
        const uy = dy === 0 ? 0 : dy > 0 ? 1 : -1;
        const p = from.clone();
        for (let i = 1; i < steps; i++) {
          p.moveBy(ux, uy);
          if (!board.empty(p)) return false;
        }
        return true;
      }
      case PIECE.Cannon: {
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        if (dx !== 0 && dy !== 0) return false;
        const steps = Math.abs(dx) || Math.abs(dy);
        const ux = dx === 0 ? 0 : dx > 0 ? 1 : -1;
        const uy = dy === 0 ? 0 : dy > 0 ? 1 : -1;
        const p = from.clone();
        let mid = 0;
        for (let i = 1; i < steps; i++) {
          p.moveBy(ux, uy);
          if (!board.empty(p)) mid++;
          if (mid > 1) return false;
        }
        return board.empty(to) ? mid === 0 : mid === 1;
      }
      case PIECE.Pawn: {
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        if (!Rule.isCrossRiver(from, piece.owner, board) && dx !== 0) return false;
        if (piece.owner === board.upSidePlayer && dy < 0) return false;
        if (piece.owner === board.blewSidePlayer && dy > 0) return false;
        return Math.abs(dx) + Math.abs(dy) === 1;
      }
      default:
        return false;
    }
  }

  static possibleMove(piece, from, to, relate) {
    const move = new Move(from.clone(), to.clone());
    if (relate != null) {
      if (piece.isSameOwnerWith(relate)) move.guard(relate.type);
      else move.attack(relate.type);
    }
    return move;
  }

  static getPossibleMoves(board, currentMoverOnly = true) {
    const allMoves = [];
    const pos = new Point(0, 0);
    for (let x = 0; x < SIZE.files; x++) {
      for (let y = 0; y < SIZE.ranks; y++) {
        pos.moveTo(x, y);
        const piece = board.at(pos);
        if (piece == null) continue;
        if (currentMoverOnly && piece.owner !== board.currentMover) continue;
        const from = pos.clone();
        switch (piece.type) {
          case PIECE.King:
            for (const [dx, dy] of [[-1, 0], [0, -1], [1, 0], [0, 1]]) {
              const to = new Point(from.x + dx, from.y + dy);
              if (!Rule.isOutsideBoard(to) && Rule.isInCastle(to, piece.owner, board)) {
                allMoves.push(Rule.possibleMove(piece, from, to, board.at(to)));
              }
            }
            break;
          case PIECE.Guard:
            for (const [dx, dy] of [[-1, 1], [1, -1], [1, 1], [-1, -1]]) {
              const to = new Point(from.x + dx, from.y + dy);
              if (!Rule.isOutsideBoard(to) && Rule.isInCastle(to, piece.owner, board)) {
                allMoves.push(Rule.possibleMove(piece, from, to, board.at(to)));
              }
            }
            break;
          case PIECE.Bishop:
            for (const [dx, dy] of [[-2, 2], [2, -2], [2, 2], [-2, -2]]) {
              const to = new Point(from.x + dx, from.y + dy);
              if (!Rule.isOutsideBoard(to) && !Rule.isCrossRiver(to, piece.owner, board)) {
                if (board.empty(new Point(from.x + dx / 2, from.y + dy / 2))) {
                  allMoves.push(Rule.possibleMove(piece, from, to, board.at(to)));
                }
              }
            }
            break;
          case PIECE.Knight:
            for (const [dx, dy] of [[1, -2], [2, -1], [2, 1], [1, 2], [-1, 2], [-2, 1], [-2, -1], [-1, -2]]) {
              const to = new Point(from.x + dx, from.y + dy);
              if (!Rule.isOutsideBoard(to)) {
                const hx = dx > 0 ? Math.floor(dx / 2) : Math.ceil(dx / 2);
                const hy = dy > 0 ? Math.floor(dy / 2) : Math.ceil(dy / 2);
                if (board.empty(new Point(from.x + hx, from.y + hy))) {
                  allMoves.push(Rule.possibleMove(piece, from, to, board.at(to)));
                }
              }
            }
            break;
          case PIECE.Rook:
            for (const [dx, dy] of [[-1, 0], [1, 0], [0, 1], [0, -1]]) {
              const to = new Point(from.x + dx, from.y + dy);
              while (!Rule.isOutsideBoard(to) && board.empty(to)) {
                allMoves.push(new Move(from.clone(), to.clone()));
                to.moveBy(dx, dy);
              }
              if (!Rule.isOutsideBoard(to)) {
                allMoves.push(Rule.possibleMove(piece, from, to, board.at(to)));
              }
            }
            break;
          case PIECE.Cannon:
            for (const [dx, dy] of [[-1, 0], [1, 0], [0, 1], [0, -1]]) {
              const to = new Point(from.x + dx, from.y + dy);
              while (!Rule.isOutsideBoard(to) && board.empty(to)) {
                allMoves.push(new Move(from.clone(), to.clone()));
                to.moveBy(dx, dy);
              }
              if (!Rule.isOutsideBoard(to)) to.moveBy(dx, dy);
              while (!Rule.isOutsideBoard(to) && board.empty(to)) {
                to.moveBy(dx, dy);
              }
              if (!Rule.isOutsideBoard(to)) {
                allMoves.push(Rule.possibleMove(piece, from, to, board.at(to)));
              }
            }
            break;
          case PIECE.Pawn:
            for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
              const notBackward =
                (piece.isOwnedBy(board.upSidePlayer) && dy !== -1) ||
                (piece.isOwnedBy(board.blewSidePlayer) && dy !== 1);
              if (notBackward && (Rule.isCrossRiver(from, piece.owner, board) || dx === 0)) {
                const to = new Point(from.x + dx, from.y + dy);
                if (!Rule.isOutsideBoard(to)) {
                  allMoves.push(Rule.possibleMove(piece, from, to, board.at(to)));
                }
              }
            }
            break;
          default:
            throw new Error(`Unknown piece type: ${piece.type}`);
        }
      }
    }
    return currentMoverOnly ? allMoves.filter((m) => m.protege == null) : allMoves;
  }
}

export class Board {
  constructor() {
    this.boardMap = new Array(SIZE.files * SIZE.ranks).fill(null);
    this.upSide = PLAYER.Black;
    this.mover = PLAYER.Red;
    this.history = [];
  }
  at(pos) {
    return this.boardMap[pos2idx(pos.x, pos.y)];
  }
  set(pos, piece) {
    this.boardMap[pos2idx(pos.x, pos.y)] = piece;
  }
  empty(pos) {
    return this.boardMap[pos2idx(pos.x, pos.y)] == null;
  }
  get currentMover() {
    return this.mover;
  }
  get upSidePlayer() {
    return this.upSide;
  }
  get blewSidePlayer() {
    return opponent(this.upSide);
  }
  get moveHistory() {
    return this.history;
  }
  switchMover() {
    this.mover = opponent(this.mover);
  }
  doMove(move) {
    if (move.from.equals(move.to)) return;
    if (!Rule.isLegalMove(move, this)) {
      throw new Error(`Invalid Move: ${move.toUCI()}`);
    }
    const target = this.at(move.to);
    if (target != null) move.attack(target.type);
    this.set(move.to, this.at(move.from));
    this.set(move.from, null);
    this.history.push(move);
    this.switchMover();
  }
  undoMove() {
    if (this.history.length === 0) throw new Error("No previous move!");
    const move = this.history.pop();
    this.set(move.from, this.at(move.to));
    if (move.target != null) {
      this.set(move.to, new Piece(this.currentMover, move.target));
    } else {
      this.set(move.to, null);
    }
    this.switchMover();
  }
  quickTestStatus() {
    return Rule.quickTestStatus(this);
  }
  clone() {
    const b = new Board();
    b.upSide = this.upSide;
    b.mover = this.mover;
    for (let i = 0; i < this.boardMap.length; i++) {
      if (this.boardMap[i] != null) b.boardMap[i] = this.boardMap[i].clone();
    }
    return b;
  }
  canonicalKey() {
    // Compact FEN-like string (upper = Red, lower = Black) + mover
    const mapUpper = { 0: "K", 1: "A", 2: "B", 3: "N", 4: "R", 5: "C", 6: "P" };
    const rows = [];
    for (let y = 0; y < SIZE.ranks; y++) {
      let row = "";
      let emptyCount = 0;
      for (let x = 0; x < SIZE.files; x++) {
        const p = this.boardMap[pos2idx(x, y)];
        if (p == null) {
          emptyCount++;
        } else {
          if (emptyCount > 0) {
            row += emptyCount;
            emptyCount = 0;
          }
          const ch = mapUpper[p.type];
          row += p.owner === PLAYER.Red ? ch : ch.toLowerCase();
        }
      }
      if (emptyCount > 0) row += emptyCount;
      rows.push(row);
    }
    return `${rows.join("/")} ${this.mover === PLAYER.Red ? "w" : "b"}`;
  }
}

export function loadFEN(fen) {
  const [boardPart, moverPart = "w"] = fen.trim().split(/\s+/);
  const rows = boardPart.split("/");
  if (rows.length !== SIZE.ranks) throw new Error(`FEN must have 10 rows, got ${rows.length}`);
  const charMap = {
    K: PIECE.King,
    A: PIECE.Guard,
    G: PIECE.Guard,
    B: PIECE.Bishop,
    E: PIECE.Bishop,
    N: PIECE.Knight,
    H: PIECE.Knight,
    R: PIECE.Rook,
    C: PIECE.Cannon,
    P: PIECE.Pawn,
  };
  const board = new Board();
  for (let y = 0; y < SIZE.ranks; y++) {
    let x = 0;
    for (const ch of rows[y]) {
      if (ch >= "1" && ch <= "9") {
        x += Number(ch);
      } else {
        const up = ch.toUpperCase();
        if (!(up in charMap)) throw new Error(`Unknown FEN char '${ch}'`);
        const owner = ch === up ? PLAYER.Red : PLAYER.Black;
        board.set(new Point(x, y), new Piece(owner, charMap[up]));
        x += 1;
      }
    }
    if (x !== SIZE.files) throw new Error(`FEN row ${y} width ${x} != 9`);
  }
  board.mover = moverPart === "b" ? PLAYER.Black : PLAYER.Red;
  return board;
}

const BASE_VALUE = [10000, 200, 200, 400, 900, 450, 100]; // King, Guard, Bishop, Knight, Rook, Cannon, Pawn
const FLEXIBILITY = [0, 1, 1, 12, 6, 6, 15];
// Row-major [y][x] for upSide player (Black moves down; Red mirrored vertically)
const PAWN_BONUS = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [70, 70, 70, 70, 70, 70, 70, 70, 70],
  [70, 90, 110, 110, 110, 110, 110, 90, 70],
  [90, 90, 110, 120, 120, 120, 110, 90, 90],
  [90, 90, 110, 120, 120, 120, 110, 90, 90],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
];

export class SimpleEvaluator {
  constructor() {
    this.threshold = 19900;
    this.maxSearchDepth = 100;
  }
  get WIN() {
    return this.threshold + this.maxSearchDepth;
  }
  get LOST() {
    return -(this.threshold + this.maxSearchDepth);
  }
  win(step) {
    return this.threshold + this.maxSearchDepth - step;
  }
  lost(step) {
    return -(this.threshold + this.maxSearchDepth - step);
  }
  isWin(score, step) {
    return score >= this.threshold + this.maxSearchDepth - step;
  }
  isLost(score, step) {
    return score <= -(this.threshold + this.maxSearchDepth - step);
  }
  static baseValue(type) {
    return BASE_VALUE[type];
  }
  static extraPawnValue(board, owner, x, y) {
    const row = owner === board.upSidePlayer ? y : SIZE.ranks - 1 - y;
    const clampedRow = row < 0 ? 0 : row > 9 ? 9 : row;
    return PAWN_BONUS[clampedRow][x];
  }
  evaluate(board) {
    const attack = new Int32Array(SIZE.files * SIZE.ranks);
    const guard = new Int32Array(SIZE.files * SIZE.ranks);
    const flex = new Int32Array(SIZE.files * SIZE.ranks);
    const possible = Rule.getPossibleMoves(board, false);
    for (let i = 0; i < possible.length; i++) {
      const m = possible[i];
      const fromIdx = pos2idx(m.from.x, m.from.y);
      const toIdx = pos2idx(m.to.x, m.to.y);
      flex[fromIdx] += 1;
      if (m.protege != null) {
        guard[toIdx] += 1;
      } else if (m.target !== null) {
        const attacker = board.boardMap[fromIdx];
        const attackee = board.boardMap[toIdx];
        if (attacker == null || attackee == null) continue;
        attack[toIdx] += 3 + Math.floor(0.01 * (BASE_VALUE[attackee.type] - BASE_VALUE[attacker.type]));
        if (attackee.type === PIECE.King && board.currentMover !== attackee.owner) {
          return this.WIN;
        }
      }
    }

    let self = 0;
    let opp = 0;
    for (let x = 0; x < SIZE.files; x++) {
      for (let y = 0; y < SIZE.ranks; y++) {
        const idx = pos2idx(x, y);
        const piece = board.boardMap[idx];
        if (piece == null) continue;
        let val = BASE_VALUE[piece.type] + FLEXIBILITY[piece.type] * flex[idx];
        if (piece.type === PIECE.Pawn) {
          val += SimpleEvaluator.extraPawnValue(board, piece.owner, x, y);
        }
        const unit = Math.floor(BASE_VALUE[piece.type] / 16);
        if (attack[idx] > 0) {
          if (board.currentMover === piece.owner) {
            if (piece.type === PIECE.King) {
              val -= 20;
            } else {
              val -= 2 * unit;
              if (guard[idx] > 0) val += unit;
            }
          } else {
            if (piece.type === PIECE.King) {
              return this.WIN;
            }
            val -= 10 * unit;
            if (guard[idx] > 0) val += 9 * unit;
          }
          val -= attack[idx];
        } else if (guard[idx] > 0) {
          val += 5;
        }
        if (piece.owner === board.currentMover) self += val;
        else opp += val;
      }
    }
    return self - opp;
  }
}

export function materialBalance(board, side = PLAYER.Red) {
  let score = 0;
  for (let i = 0; i < board.boardMap.length; i++) {
    const p = board.boardMap[i];
    if (p == null || p.type === PIECE.King) continue;
    score += p.owner === side ? BASE_VALUE[p.type] : -BASE_VALUE[p.type];
  }
  return score;
}

export class HistoryHeuristic {
  constructor() {
    this.table = new Int32Array(90 * 90);
  }
  clear() {
    this.table.fill(0);
  }
  get(move) {
    const from = pos2idx(move.from.x, move.from.y);
    const to = pos2idx(move.to.x, move.to.y);
    return this.table[from * 90 + to];
  }
  update(move, depth) {
    const from = pos2idx(move.from.x, move.from.y);
    const to = pos2idx(move.to.x, move.to.y);
    this.table[from * 90 + to] += 1 << Math.min(depth, 10);
  }
}

export class TranspositionTable {
  constructor(sizeBits = 18, seed = 20260501) {
    this.sizeBits = sizeBits;
    this.mask = (1 << sizeBits) - 1;
    this.rng = mulberry32(seed);
    this.hashKey32 = 0;
    this.hashKey64_0 = 0;
    this.hashKey64_1 = 0;
    this.hashKey32Table = new Int32Array(14 * 90);
    this.hashKey64_0Table = new Int32Array(14 * 90);
    this.hashKey64_1Table = new Int32Array(14 * 90);
    for (let i = 0; i < 14 * 90; i++) {
      this.hashKey32Table[i] = Math.floor(this.rng() * 0x7fffffff) | 0;
      this.hashKey64_0Table[i] = Math.floor(this.rng() * 0x7fffffff) | 0;
      this.hashKey64_1Table[i] = Math.floor(this.rng() * 0x7fffffff) | 0;
    }
    this.sideKey32 = Math.floor(this.rng() * 0x7fffffff) | 0;
    this.sideKey64_0 = Math.floor(this.rng() * 0x7fffffff) | 0;
    this.sideKey64_1 = Math.floor(this.rng() * 0x7fffffff) | 0;
    this.table = new Array(1 << sizeBits).fill(null);
  }
  clear() {
    this.table.fill(null);
  }
  pieceIndex(piece) {
    return piece.owner === PLAYER.Red ? piece.type * 2 : piece.type * 2 + 1;
  }
  hash(board) {
    let h32 = 0;
    let h0 = 0;
    let h1 = 0;
    for (let idx = 0; idx < 90; idx++) {
      const p = board.boardMap[idx];
      if (p == null) continue;
      const ti = this.pieceIndex(p) * 90 + idx;
      h32 ^= this.hashKey32Table[ti];
      h0 ^= this.hashKey64_0Table[ti];
      h1 ^= this.hashKey64_1Table[ti];
    }
    if (board.currentMover === PLAYER.Black) {
      h32 ^= this.sideKey32;
      h0 ^= this.sideKey64_0;
      h1 ^= this.sideKey64_1;
    }
    this.hashKey32 = h32;
    this.hashKey64_0 = h0;
    this.hashKey64_1 = h1;
  }
  // Fixed incremental hash: XOR moved piece out of `from` and into `to`, plus captured target at `to`, plus side flip
  toggleMove(move, piece, target) {
    const fromIdx = pos2idx(move.from.x, move.from.y);
    const toIdx = pos2idx(move.to.x, move.to.y);
    const pBase = this.pieceIndex(piece) * 90;
    this.hashKey32 ^= this.hashKey32Table[pBase + fromIdx] ^ this.hashKey32Table[pBase + toIdx] ^ this.sideKey32;
    this.hashKey64_0 ^= this.hashKey64_0Table[pBase + fromIdx] ^ this.hashKey64_0Table[pBase + toIdx] ^ this.sideKey64_0;
    this.hashKey64_1 ^= this.hashKey64_1Table[pBase + fromIdx] ^ this.hashKey64_1Table[pBase + toIdx] ^ this.sideKey64_1;
    if (target != null) {
      const tIdx = this.pieceIndex(target) * 90 + toIdx;
      this.hashKey32 ^= this.hashKey32Table[tIdx];
      this.hashKey64_0 ^= this.hashKey64_0Table[tIdx];
      this.hashKey64_1 ^= this.hashKey64_1Table[tIdx];
    }
  }
  lookup(alpha, beta, depth) {
    const key = this.hashKey32 & this.mask;
    const item = this.table[key];
    if (item == null) return null;
    if (item.check0 !== this.hashKey64_0 || item.check1 !== this.hashKey64_1) return null;
    if (item.depth >= depth) {
      if (item.entryType === ENTRYTYPE.Exact) return item;
      if (item.entryType === ENTRYTYPE.LowerBound && item.score >= beta) return item;
      if (item.entryType === ENTRYTYPE.UpperBound && item.score <= alpha) return item;
    }
    return null;
  }
  update(entryType, score, depth) {
    const key = this.hashKey32 & this.mask;
    this.table[key] = {
      check0: this.hashKey64_0,
      check1: this.hashKey64_1,
      entryType,
      score,
      depth,
    };
  }
}

export class AlphaBetaEngine {
  constructor(depth = 1) {
    this.maxDepth = depth;
    this.evaluator = new SimpleEvaluator();
    this.nodes = 0;
    this.bestMove = null;
  }
  search(board) {
    this.nodes = 0;
    this.bestMove = null;
    this.currentBoard = board.clone();
    const score = this.alphabeta(this.maxDepth, this.evaluator.LOST, this.evaluator.WIN);
    return { move: this.bestMove, score, nodes: this.nodes, ttHits: 0, depth: this.maxDepth };
  }
  quickEvaluate(ply) {
    const status = this.currentBoard.quickTestStatus();
    if (status === STATUS.Win) return this.evaluator.win(ply);
    if (status === STATUS.Lost) return this.evaluator.lost(ply);
    if (status === STATUS.FlyCheck) return this.evaluator.win(ply);
    if (status === STATUS.Impossible) throw new Error("Impossible board state");
    return 0;
  }
  alphabeta(depth, alpha, beta) {
    this.nodes++;
    const ply = this.maxDepth - depth;
    const q = this.quickEvaluate(ply);
    if (q !== 0) return q;
    if (depth === 0) return this.evaluator.evaluate(this.currentBoard);
    const possible = Rule.getPossibleMoves(this.currentBoard, true);
    if (possible.length === 0) return this.evaluator.lost(ply);

    for (let i = 0; i < possible.length; i++) {
      const move = possible[i];
      this.currentBoard.doMove(move);
      const score = -this.alphabeta(depth - 1, -beta, -alpha);
      this.currentBoard.undoMove();
      if (score >= beta) return beta;
      if (score > alpha) {
        alpha = score;
        if (depth === this.maxDepth) this.bestMove = move.clone();
      }
    }
    return alpha;
  }
}

export class NegaScoutTTHHEngine {
  constructor(depth = 3, seed = 20260501, ttBits = 18) {
    this.maxDepth = depth;
    this.evaluator = new SimpleEvaluator();
    this.TT = new TranspositionTable(ttBits, seed);
    this.HH = new HistoryHeuristic();
    this.nodes = 0;
    this.ttHits = 0;
    this.bestMove = null;
  }
  search(board) {
    this.nodes = 0;
    this.ttHits = 0;
    this.bestMove = null;
    this.HH.clear();
    this.TT.clear();
    this.currentBoard = board.clone();
    this.TT.hash(this.currentBoard);
    const score = this.negascout(this.maxDepth, this.evaluator.LOST, this.evaluator.WIN);
    return { move: this.bestMove, score, nodes: this.nodes, ttHits: this.ttHits, depth: this.maxDepth };
  }
  quickEvaluate(ply) {
    const status = this.currentBoard.quickTestStatus();
    if (status === STATUS.Win) return this.evaluator.win(ply);
    if (status === STATUS.Lost) return this.evaluator.lost(ply);
    if (status === STATUS.FlyCheck) return this.evaluator.win(ply);
    if (status === STATUS.Impossible) throw new Error("Impossible board state");
    return 0;
  }
  negascout(depth, alpha, beta) {
    this.nodes++;
    const ply = this.maxDepth - depth;
    const q = this.quickEvaluate(ply);
    if (q !== 0) return q;

    const hit = this.TT.lookup(alpha, beta, depth);
    if (hit != null) {
      this.ttHits++;
      return hit.score;
    }

    if (depth <= 0) {
      const score = this.evaluator.evaluate(this.currentBoard);
      this.TT.update(ENTRYTYPE.Exact, score, depth);
      return score;
    }

    const possible = Rule.getPossibleMoves(this.currentBoard, true);
    if (possible.length === 0) return this.evaluator.lost(ply);

    // Deterministic move ordering: MVV-LVA captures first, then history heuristic, then canonical tiebreak
    possible.sort((a, b) => {
      const capA = a.target != null ? BASE_VALUE[a.target] : 0;
      const capB = b.target != null ? BASE_VALUE[b.target] : 0;
      if (capB !== capA) return capB - capA;
      const hA = this.HH.get(a);
      const hB = this.HH.get(b);
      if (hB !== hA) return hB - hA;
      return a.toUCI().localeCompare(b.toUCI());
    });

    let entryType = ENTRYTYPE.UpperBound;
    let bestLocal = null;
    for (let i = 0; i < possible.length; i++) {
      const move = possible[i];
      const piece = this.currentBoard.at(move.from);
      const target = this.currentBoard.at(move.to);
      this.TT.toggleMove(move, piece, target);
      this.currentBoard.doMove(move);

      let score;
      if (i === 0) {
        score = -this.negascout(depth - 1, -beta, -alpha);
      } else {
        score = -this.negascout(depth - 1, -(alpha + 1), -alpha);
        if (alpha < score && score < beta) {
          score = -this.negascout(depth - 1, -beta, -score);
        }
      }

      this.currentBoard.undoMove();
      this.TT.toggleMove(move, piece, target);

      if (score > alpha) {
        alpha = score;
        entryType = ENTRYTYPE.Exact;
        bestLocal = move;
        if (depth === this.maxDepth) {
          this.bestMove = move.clone();
        }
      }
      if (alpha >= beta) {
        entryType = ENTRYTYPE.LowerBound;
        break;
      }
    }
    this.TT.update(entryType, alpha, depth);
    if (bestLocal != null) {
      this.HH.update(bestLocal, depth);
    }
    return alpha;
  }
}

export function playMatch(fen, redEngine, blackEngine, maxPlies = 40) {
  const board = loadFEN(fen);
  const actions = [];
  const stateCounts = new Map();
  const initialKey = board.canonicalKey();
  stateCounts.set(initialKey, 1);

  let outcome = "draw";
  let endReason = "max_plies";
  let totalNodes = 0;
  let totalTTHits = 0;

  for (let ply = 1; ply <= maxPlies; ply++) {
    const q = board.quickTestStatus();
    if (q === STATUS.Win) {
      outcome = board.currentMover === PLAYER.Red ? "win" : "loss";
      endReason = "king_captured";
      break;
    } else if (q === STATUS.Lost) {
      outcome = board.currentMover === PLAYER.Red ? "loss" : "win";
      endReason = "king_captured";
      break;
    } else if (q === STATUS.FlyCheck) {
      outcome = board.currentMover === PLAYER.Red ? "win" : "loss";
      endReason = "flying_general";
      break;
    } else if (q === STATUS.Draw) {
      outcome = "draw";
      endReason = "60_ply_no_capture";
      break;
    }

    const legalMoves = Rule.getPossibleMoves(board, true);
    if (legalMoves.length === 0) {
      outcome = board.currentMover === PLAYER.Red ? "loss" : "win";
      endReason = "stalemate";
      break;
    }

    const side = board.currentMover === PLAYER.Red ? "red" : "black";
    const engine = board.currentMover === PLAYER.Red ? redEngine : blackEngine;
    const res = engine.search(board);
    if (board.currentMover === PLAYER.Red) {
      totalNodes += res.nodes;
      totalTTHits += res.ttHits;
    }

    const move = res.move != null ? res.move : legalMoves[0];
    const piece = board.at(move.from);
    const target = board.at(move.to);
    board.doMove(move);

    actions.push({
      ply,
      side,
      uci: move.toUCI(),
      from: [move.from.x, move.from.y],
      to: [move.to.x, move.to.y],
      piece: PIECE_CODE[piece.type],
      capture: target != null ? PIECE_CODE[target.type] : null,
    });

    const postQ = board.quickTestStatus();
    if (postQ === STATUS.Win) {
      outcome = board.currentMover === PLAYER.Red ? "win" : "loss";
      endReason = "king_captured";
      break;
    } else if (postQ === STATUS.Lost) {
      outcome = board.currentMover === PLAYER.Red ? "loss" : "win";
      endReason = "king_captured";
      break;
    } else if (postQ === STATUS.FlyCheck) {
      // Side that just moved caused flying general -> side to move wins immediately
      outcome = board.currentMover === PLAYER.Red ? "win" : "loss";
      endReason = "flying_general";
      break;
    }

    const key = board.canonicalKey();
    const seen = (stateCounts.get(key) || 0) + 1;
    stateCounts.set(key, seen);
    if (seen >= 3) {
      outcome = "draw";
      endReason = "threefold_repetition";
      break;
    }
  }

  return {
    outcome,
    endReason,
    plies: actions.length,
    actions,
    finalFen: board.canonicalKey(),
    finalMaterialDiff: materialBalance(board, PLAYER.Red),
    totalNodes,
    totalTTHits,
  };
}
