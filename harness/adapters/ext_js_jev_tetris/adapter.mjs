// Headless deterministic fixed-dt (60 Hz) TRUE-TAS adapter driving
// pinebit/jev-tetris public/game.js directly (zero DOM, zero upstream edits).
import crypto from "node:crypto";
import {
  WIDTH,
  HEIGHT,
  createBoard,
  createBag,
  spawn,
  applyMove,
  collides,
  dropPosition,
  lockPiece,
  clearRows,
  pieceCells,
} from "/tmp/open-tas-ext-batch26/pinebit__jev-tetris/jev-tetris-main/public/game.js";

export const UPSTREAM_REPO = "pinebit/jev-tetris";
export const UPSTREAM_SHA = "7cc68d54d9f6a2047f1838b6ef4c10c70c64d4c3";
export const UPSTREAM_LICENSE = "MIT";
export const TICK_RATE_HZ = 60;
export const FIXED_DT = 1 / TICK_RATE_HZ;

// Standard guideline line-clear points multiplied by level
const LINE_SCORES = [0, 100, 300, 500, 800];

// Deterministic seeded PRNG (mulberry32) injected into jev-tetris createBag()
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gravityInterval(level) {
  return Math.max(4, 48 - (level - 1) * 4);
}

export class JevTetrisAdapter {
  constructor(seed = 42, options = {}) {
    this.seed = seed >>> 0;
    this.mode = options.mode || "marathon"; // "sprint40" | "marathon"
    this.targetLines = options.targetLines ?? (this.mode === "sprint40" ? 40 : 0);
    this.rng = mulberry32(this.seed);
    this.bag = createBag(this.rng);
    this.reset();
  }

  reset() {
    this.rng = mulberry32(this.seed);
    this.bag = createBag(this.rng);
    this.board = createBoard();
    this.tick = 0;
    this.gravityCounter = 0;
    this.lines = 0;
    this.score = 0;
    this.pieces = 0;
    this.singles = 0;
    this.doubles = 0;
    this.triples = 0;
    this.tetrises = 0;
    this.topOuts = 0;
    this.gameOver = false;
    this.cleared = false;
    this.actions = [];
    this.nextType = this.bag();
    this.piece = null;
    this._spawnNext();
    this._hasher = crypto.createHash("sha256");
    this._updateHash("init");
  }

  _spawnNext() {
    const type = this.nextType;
    this.nextType = this.bag();
    const p = spawn(type);
    if (collides(this.board, p)) {
      this.piece = p;
      this.gameOver = true;
      this.topOuts += 1;
      return false;
    }
    this.piece = p;
    this.gravityCounter = 0;
    return true;
  }

  _lockCurrent(pieceToLock, hardDropDist = 0) {
    const locked = lockPiece(this.board, pieceToLock);
    if (!locked) {
      this.gameOver = true;
      this.topOuts += 1;
      return false;
    }
    const clearedCount = locked.fullRows.length;
    this.board = clearedCount > 0 ? clearRows(locked.board, locked.fullRows) : locked.board;
    this.pieces += 1;
    this.lines += clearedCount;
    const levelBefore = 1 + Math.floor((this.lines - clearedCount) / 10);
    this.score += (LINE_SCORES[clearedCount] || 0) * levelBefore + hardDropDist * 2;
    if (clearedCount === 1) this.singles += 1;
    else if (clearedCount === 2) this.doubles += 1;
    else if (clearedCount === 3) this.triples += 1;
    else if (clearedCount >= 4) this.tetrises += 1;

    if (this.targetLines > 0 && this.lines >= this.targetLines) {
      this.cleared = true;
      this.gameOver = true;
      this.piece = null;
      return true;
    }
    return this._spawnNext();
  }

  _updateHash(action) {
    const boardStr = this.board
      .map((row) => row.map((c) => c || ".").join(""))
      .join("|");
    const pStr = this.piece
      ? `${this.piece.type}:${this.piece.rotation}:${this.piece.row}:${this.piece.col}`
      : "none";
    this._hasher.update(
      `${this.tick}|${action}|${this.nextType}|${pStr}|${this.lines}|${this.score}|${this.pieces}|${this.topOuts}|${this.cleared ? 1 : 0}|${this.gameOver ? 1 : 0}|${boardStr}\n`
    );
  }

  step(action = "noop") {
    if (this.gameOver) return this.summary();
    this.tick += 1;
    this.actions.push(action);

    let lockedThisTick = false;
    if (action === "left" || action === "right" || action === "rotate") {
      const candidate = applyMove(this.piece, action);
      if (!collides(this.board, candidate)) this.piece = candidate;
    } else if (action === "down") {
      const candidate = applyMove(this.piece, "down");
      if (!collides(this.board, candidate)) {
        this.piece = candidate;
        this.score += 1; // soft drop point
        this.gravityCounter = 0;
      } else {
        this._lockCurrent(this.piece, 0);
        lockedThisTick = true;
      }
    } else if (action === "drop") {
      const landed = dropPosition(this.board, this.piece);
      const dist = landed.row - this.piece.row;
      this._lockCurrent(landed, dist);
      lockedThisTick = true;
    } else if (action !== "noop") {
      throw new Error(`Unknown action: ${action}`);
    }

    // Fixed-dt gravity tick
    if (!this.gameOver && !lockedThisTick) {
      const level = 1 + Math.floor(this.lines / 10);
      this.gravityCounter += 1;
      if (this.gravityCounter >= gravityInterval(level)) {
        this.gravityCounter = 0;
        const downPiece = applyMove(this.piece, "down");
        if (!collides(this.board, downPiece)) {
          this.piece = downPiece;
        } else {
          this._lockCurrent(this.piece, 0);
        }
      }
    }

    this._updateHash(action);
    return this.summary();
  }

  digest() {
    // Copy hash state without finalizing internal hasher
    return "sha256:" + this._hasher.copy().digest("hex");
  }

  summary() {
    return {
      seed: this.seed,
      mode: this.mode,
      targetLines: this.targetLines,
      tick: this.tick,
      time_s: Number((this.tick * FIXED_DT).toFixed(4)),
      lines: this.lines,
      score: this.score,
      pieces: this.pieces,
      level: 1 + Math.floor(this.lines / 10),
      singles: this.singles,
      doubles: this.doubles,
      triples: this.triples,
      tetrises: this.tetrises,
      top_outs: this.topOuts,
      cleared: this.cleared,
      game_over: this.gameOver,
      hash: this.digest(),
    };
  }

  static replay(actions, seed, options = {}) {
    const adapter = new JevTetrisAdapter(seed, options);
    for (const action of actions) {
      adapter.step(action);
      if (adapter.gameOver) break;
    }
    return { actions: adapter.actions, summary: adapter.summary() };
  }
}

export { WIDTH, HEIGHT, pieceCells, applyMove, collides, dropPosition, lockPiece, clearRows, spawn };
