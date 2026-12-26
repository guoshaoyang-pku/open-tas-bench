import crypto from 'node:crypto';
import { BoardEngine } from './vendor/engine/BoardEngine.js';
import { floodFill } from './vendor/engine/FloodFill.js';
import { GAME_STATE } from './vendor/constants.js';

function makeMulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sha256Hex(data) {
  return 'sha256:' + crypto.createHash('sha256').update(data).digest('hex');
}

export class HeadlessMinesweeper {
  constructor(scenario) {
    this.scenario = scenario;
    this.rows = scenario.rows;
    this.cols = scenario.cols;
    this.mines = scenario.mines;
    this.seed = scenario.seed;
    this.safeTotal = this.rows * this.cols - this.mines;

    // Seeded Math.random shim around upstream BoardEngine construction
    // (belt-and-suspenders alongside upstream SeedRNG).
    const origRandom = Math.random;
    Math.random = makeMulberry32(this.seed);
    try {
      this.board = new BoardEngine(this.rows, this.cols, this.seed);
    } finally {
      Math.random = origRandom;
    }

    this.state = GAME_STATE.IDLE;
    this.actions = [];
    this.explodedPos = null;
  }

  open(row, col) {
    if (this.state === GAME_STATE.WON || this.state === GAME_STATE.LOST) return false;
    if (!this.board.isValid(row, col)) return false;
    const idx = this.board.getIndex(row, col);
    if (this.board.isRevealed(idx) || this.board.isFlagged(idx)) return false;

    this.actions.push(['open', row, col]);

    if (!this.board.minesPlaced) {
      this.board.placeMines(this.mines, row, col);
      this.state = GAME_STATE.PLAYING;
    }

    if (this.board.isMine(idx)) {
      this.board.setRevealed(idx);
      this.state = GAME_STATE.LOST;
      this.explodedPos = [row, col];
      return true;
    }

    floodFill(this.board, row, col);

    if (this.board.revealedCount >= this.safeTotal) {
      this.state = GAME_STATE.WON;
    }
    return true;
  }

  flag(row, col) {
    if (this.state === GAME_STATE.WON || this.state === GAME_STATE.LOST) return false;
    if (!this.board.isValid(row, col)) return false;
    const idx = this.board.getIndex(row, col);
    if (this.board.isRevealed(idx) || this.board.isFlagged(idx)) return false;

    this.actions.push(['flag', row, col]);
    this.board.toggleFlag(idx);
    return true;
  }

  getMinesFlaggedExact() {
    let exact = 0;
    for (let i = 0; i < this.board.totalCells; i++) {
      if (this.board.isFlagged(i) && this.board.isMine(i)) exact++;
    }
    return exact;
  }

  getSafeCellsOpened() {
    let safe = 0;
    for (let i = 0; i < this.board.totalCells; i++) {
      if (this.board.isRevealed(i) && !this.board.isMine(i)) safe++;
    }
    return safe;
  }

  getBoardDigestSha256() {
    return sha256Hex(Buffer.from(this.board.grid));
  }

  snapshot() {
    const safeOpened = this.getSafeCellsOpened();
    const solved = this.state === GAME_STATE.WON;
    const clearPct = Math.round((safeOpened / this.safeTotal) * 10000) / 100;
    return {
      status: this.state,
      solved,
      safe_cells_opened: safeOpened,
      safe_cell_total: this.safeTotal,
      clear_pct: clearPct,
      mine_cells_total: this.mines,
      mines_flagged_exact: this.getMinesFlaggedExact(),
      flags_placed: this.board.flagsCount,
      exploded_pos: this.explodedPos,
      board_digest_sha256: this.getBoardDigestSha256(),
    };
  }
}
