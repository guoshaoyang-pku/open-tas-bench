"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { performance } = require("perf_hooks");
const {
  UPSTREAM_REPO,
  PINNED_SHA,
  CODE_TO_DIR,
  loadUpstreamScripts,
  createEnv,
  replayTape,
} = require("../ext_2048/adapter");

const REPO_ROOT = path.resolve(__dirname, "../../..");
const RUNS_DIR = path.join(REPO_ROOT, "submissions", "runs");
const SUMMARY_PATH = path.join(__dirname, "summary.json");

const SEEDS = [42, 99];
const TARGET_TILE = 8192;
const MAX_MOVES = 20000;
const DEPTH = 4;

// Adaptive depth & tighter deterministic cumulative-probability pruning (4x tighter than d4)
const ADAPTIVE_EMPTY_THRESHOLD = 9; // drop to depth 3 when board has >= 9 empty cells
const CPROB_THRESH_BASE = 0.00005; // 5e-5 (was 2e-4 in d4)
const CPROB_THRESH_OPEN = 0.0002; // 2e-4 when emptyCount >= 7 (was 8e-4 in d4)

// --- Fast 16-bit row lookup tables (nibble = log2(tile), 0 = empty, up to 15 = 32768) ---
const MOVE_LEFT = new Uint16Array(65536);
const MOVE_RIGHT = new Uint16Array(65536);
const ROW_HEUR = new Float64Array(65536);
const ROW_EMPTY = new Uint8Array(65536);

// Tuned nneonneo heuristic weights
const SCORE_LOST_PENALTY = 200000.0;
const SCORE_MONOTONICITY_POWER = 4.0;
const SCORE_MONOTONICITY_WEIGHT = 47.0;
const SCORE_SUM_POWER = 3.5;
const SCORE_SUM_WEIGHT = 11.0;
const SCORE_MERGES_WEIGHT = 700.0;
const SCORE_EMPTY_WEIGHT = 270.0;
const SCORE_CORNER_WEIGHT = 50.0;

// Transposition table (2M-entry open-addressed, generation-stamped, zero-GC)
const TT_BITS = 21;
const TT_SIZE = 1 << TT_BITS;
const TT_MASK = TT_SIZE - 1;
const TT_LO = new Uint32Array(TT_SIZE);
const TT_HI = new Uint32Array(TT_SIZE);
const TT_VAL = new Float64Array(TT_SIZE);
const TT_DEPTH = new Uint8Array(TT_SIZE);
const TT_GEN = new Uint16Array(TT_SIZE);
let currentGen = 0;

// Search telemetry (reset per seed)
let nodesEvaluated = 0;
let ttHits = 0;
let prunedBranches = 0;
let depth4Moves = 0;
let depth3Moves = 0;

function reverseRow(row) {
  return (
    ((row & 0x000f) << 12) |
    ((row & 0x00f0) << 4) |
    ((row & 0x0f00) >> 4) |
    ((row & 0xf000) >> 12)
  );
}

function initTables() {
  const line = new Uint8Array(4);
  for (let row = 0; row < 65536; row++) {
    line[0] = row & 0xf;
    line[1] = (row >> 4) & 0xf;
    line[2] = (row >> 8) & 0xf;
    line[3] = (row >> 12) & 0xf;

    let sum = 0.0;
    let empty = 0;
    let merges = 0;
    let prev = 0;
    let counter = 0;

    for (let i = 0; i < 4; i++) {
      const rank = line[i];
      sum += Math.pow(rank, SCORE_SUM_POWER);
      if (rank === 0) {
        empty++;
      } else {
        if (prev === rank) {
          counter++;
        } else if (counter > 0) {
          merges += 1 + counter;
          counter = 0;
        }
        prev = rank;
      }
    }
    if (counter > 0) {
      merges += 1 + counter;
    }

    let monoLeft = 0.0;
    let monoRight = 0.0;
    for (let i = 1; i < 4; i++) {
      if (line[i - 1] > line[i]) {
        monoLeft +=
          Math.pow(line[i - 1], SCORE_MONOTONICITY_POWER) -
          Math.pow(line[i], SCORE_MONOTONICITY_POWER);
      } else {
        monoRight +=
          Math.pow(line[i], SCORE_MONOTONICITY_POWER) -
          Math.pow(line[i - 1], SCORE_MONOTONICITY_POWER);
      }
    }

    ROW_EMPTY[row] = empty;
    ROW_HEUR[row] =
      SCORE_LOST_PENALTY +
      SCORE_EMPTY_WEIGHT * empty +
      SCORE_MERGES_WEIGHT * merges -
      SCORE_MONOTONICITY_WEIGHT * Math.min(monoLeft, monoRight) -
      SCORE_SUM_WEIGHT * sum;

    // Slide left
    for (let i = 0; i < 3; i++) {
      let j = i + 1;
      while (j < 4 && line[j] === 0) j++;
      if (j === 4) break;
      if (line[i] === 0) {
        line[i] = line[j];
        line[j] = 0;
        i--;
      } else if (line[i] === line[j] && line[i] < 15) {
        line[i]++;
        line[j] = 0;
      }
    }
    const leftResult =
      line[0] | (line[1] << 4) | (line[2] << 8) | (line[3] << 12);
    MOVE_LEFT[row] = leftResult;
    MOVE_RIGHT[reverseRow(row)] = reverseRow(leftResult);
  }
}

initTables();

function boardToRows(board) {
  const rows = new Uint16Array(4);
  for (let y = 0; y < 4; y++) {
    let r = 0;
    for (let x = 0; x < 4; x++) {
      const v = board[y][x];
      if (v > 0) {
        r |= Math.min(Math.round(Math.log2(v)), 15) << (x * 4);
      }
    }
    rows[y] = r;
  }
  return rows;
}

function evalRows(r0, r1, r2, r3) {
  nodesEvaluated++;
  const c0 =
    (r0 & 0x000f) |
    ((r1 & 0x000f) << 4) |
    ((r2 & 0x000f) << 8) |
    ((r3 & 0x000f) << 12);
  const c1 =
    ((r0 >> 4) & 0x000f) |
    (((r1 >> 4) & 0x000f) << 4) |
    (((r2 >> 4) & 0x000f) << 8) |
    (((r3 >> 4) & 0x000f) << 12);
  const c2 =
    ((r0 >> 8) & 0x000f) |
    (((r1 >> 8) & 0x000f) << 4) |
    (((r2 >> 8) & 0x000f) << 8) |
    (((r3 >> 8) & 0x000f) << 12);
  const c3 =
    ((r0 >> 12) & 0x000f) |
    (((r1 >> 12) & 0x000f) << 4) |
    (((r2 >> 12) & 0x000f) << 8) |
    (((r3 >> 12) & 0x000f) << 12);

  let score =
    ROW_HEUR[r0] +
    ROW_HEUR[r1] +
    ROW_HEUR[r2] +
    ROW_HEUR[r3] +
    ROW_HEUR[c0] +
    ROW_HEUR[c1] +
    ROW_HEUR[c2] +
    ROW_HEUR[c3];

  // Rotation-invariant corner bonus for the maximum tile
  let maxRank = 0;
  let maxAtCorner = false;
  for (let i = 0; i < 4; i++) {
    const shift = i * 4;
    const isCornerCol = i === 0 || i === 3;
    const a = (r0 >> shift) & 0xf;
    const b = (r1 >> shift) & 0xf;
    const c = (r2 >> shift) & 0xf;
    const d = (r3 >> shift) & 0xf;
    if (a > maxRank) {
      maxRank = a;
      maxAtCorner = isCornerCol;
    } else if (a === maxRank && isCornerCol) {
      maxAtCorner = true;
    }
    if (b > maxRank) {
      maxRank = b;
      maxAtCorner = false;
    }
    if (c > maxRank) {
      maxRank = c;
      maxAtCorner = false;
    }
    if (d > maxRank) {
      maxRank = d;
      maxAtCorner = isCornerCol;
    } else if (d === maxRank && isCornerCol) {
      maxAtCorner = true;
    }
  }
  if (maxAtCorner) {
    score += SCORE_CORNER_WEIGHT * maxRank * maxRank;
  }

  return score;
}

function ttHash(lo, hi) {
  let h = (lo ^ Math.imul(hi, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) & TT_MASK;
}

function expectimaxChance(r0, r1, r2, r3, depth, cprob, cprobThresh) {
  const emptyCount =
    ROW_EMPTY[r0] + ROW_EMPTY[r1] + ROW_EMPTY[r2] + ROW_EMPTY[r3];
  if (emptyCount === 0) {
    return evalRows(r0, r1, r2, r3);
  }
  if (cprob < cprobThresh) {
    prunedBranches++;
    return evalRows(r0, r1, r2, r3);
  }

  const lo = (r0 | (r1 << 16)) >>> 0;
  const hi = (r2 | (r3 << 16)) >>> 0;
  const idx = ttHash(lo, hi);
  if (
    TT_GEN[idx] === currentGen &&
    TT_LO[idx] === lo &&
    TT_HI[idx] === hi &&
    TT_DEPTH[idx] === depth
  ) {
    ttHits++;
    return TT_VAL[idx];
  }

  let total = 0.0;
  const invEmpty = 1.0 / emptyCount;
  const nextDepth = depth - 1;
  const p2 = cprob * invEmpty * 0.9;
  const p4 = cprob * invEmpty * 0.1;

  for (let s = 0; s < 16; s += 4) {
    if (((r0 >> s) & 0xf) === 0) {
      total +=
        0.9 * expectimaxMax(r0 | (1 << s), r1, r2, r3, nextDepth, p2, cprobThresh) +
        0.1 * expectimaxMax(r0 | (2 << s), r1, r2, r3, nextDepth, p4, cprobThresh);
    }
    if (((r1 >> s) & 0xf) === 0) {
      total +=
        0.9 * expectimaxMax(r0, r1 | (1 << s), r2, r3, nextDepth, p2, cprobThresh) +
        0.1 * expectimaxMax(r0, r1 | (2 << s), r2, r3, nextDepth, p4, cprobThresh);
    }
    if (((r2 >> s) & 0xf) === 0) {
      total +=
        0.9 * expectimaxMax(r0, r1, r2 | (1 << s), r3, nextDepth, p2, cprobThresh) +
        0.1 * expectimaxMax(r0, r1, r2 | (2 << s), r3, nextDepth, p4, cprobThresh);
    }
    if (((r3 >> s) & 0xf) === 0) {
      total +=
        0.9 * expectimaxMax(r0, r1, r2, r3 | (1 << s), nextDepth, p2, cprobThresh) +
        0.1 * expectimaxMax(r0, r1, r2, r3 | (2 << s), nextDepth, p4, cprobThresh);
    }
  }

  const res = total * invEmpty;
  TT_GEN[idx] = currentGen;
  TT_LO[idx] = lo;
  TT_HI[idx] = hi;
  TT_DEPTH[idx] = depth;
  TT_VAL[idx] = res;
  return res;
}

function expectimaxMax(r0, r1, r2, r3, depth, cprob, cprobThresh) {
  if (depth <= 0) {
    return evalRows(r0, r1, r2, r3);
  }
  if (cprob < cprobThresh) {
    prunedBranches++;
    return evalRows(r0, r1, r2, r3);
  }

  nodesEvaluated++;
  let best = 0.0;
  let anyMove = false;

  // Left (3)
  let n0 = MOVE_LEFT[r0], n1 = MOVE_LEFT[r1], n2 = MOVE_LEFT[r2], n3 = MOVE_LEFT[r3];
  if (n0 !== r0 || n1 !== r1 || n2 !== r2 || n3 !== r3) {
    anyMove = true;
    const v = expectimaxChance(n0, n1, n2, n3, depth, cprob, cprobThresh);
    if (v > best) best = v;
  }

  // Right (1)
  n0 = MOVE_RIGHT[r0]; n1 = MOVE_RIGHT[r1]; n2 = MOVE_RIGHT[r2]; n3 = MOVE_RIGHT[r3];
  if (n0 !== r0 || n1 !== r1 || n2 !== r2 || n3 !== r3) {
    anyMove = true;
    const v = expectimaxChance(n0, n1, n2, n3, depth, cprob, cprobThresh);
    if (v > best) best = v;
  }

  // Transpose for Up (0) and Down (2)
  const c0 =
    (r0 & 0x000f) |
    ((r1 & 0x000f) << 4) |
    ((r2 & 0x000f) << 8) |
    ((r3 & 0x000f) << 12);
  const c1 =
    ((r0 >> 4) & 0x000f) |
    (((r1 >> 4) & 0x000f) << 4) |
    (((r2 >> 4) & 0x000f) << 8) |
    (((r3 >> 4) & 0x000f) << 12);
  const c2 =
    ((r0 >> 8) & 0x000f) |
    (((r1 >> 8) & 0x000f) << 4) |
    (((r2 >> 8) & 0x000f) << 8) |
    (((r3 >> 8) & 0x000f) << 12);
  const c3 =
    ((r0 >> 12) & 0x000f) |
    (((r1 >> 12) & 0x000f) << 4) |
    (((r2 >> 12) & 0x000f) << 8) |
    (((r3 >> 12) & 0x000f) << 12);

  // Up (0)
  let m0 = MOVE_LEFT[c0], m1 = MOVE_LEFT[c1], m2 = MOVE_LEFT[c2], m3 = MOVE_LEFT[c3];
  if (m0 !== c0 || m1 !== c1 || m2 !== c2 || m3 !== c3) {
    anyMove = true;
    const ur0 = (m0 & 0x000f) | ((m1 & 0x000f) << 4) | ((m2 & 0x000f) << 8) | ((m3 & 0x000f) << 12);
    const ur1 = ((m0 >> 4) & 0x000f) | (((m1 >> 4) & 0x000f) << 4) | (((m2 >> 4) & 0x000f) << 8) | (((m3 >> 4) & 0x000f) << 12);
    const ur2 = ((m0 >> 8) & 0x000f) | (((m1 >> 8) & 0x000f) << 4) | (((m2 >> 8) & 0x000f) << 8) | (((m3 >> 8) & 0x000f) << 12);
    const ur3 = ((m0 >> 12) & 0x000f) | (((m1 >> 12) & 0x000f) << 4) | (((m2 >> 12) & 0x000f) << 8) | (((m3 >> 12) & 0x000f) << 12);
    const v = expectimaxChance(ur0, ur1, ur2, ur3, depth, cprob, cprobThresh);
    if (v > best) best = v;
  }

  // Down (2)
  m0 = MOVE_RIGHT[c0]; m1 = MOVE_RIGHT[c1]; m2 = MOVE_RIGHT[c2]; m3 = MOVE_RIGHT[c3];
  if (m0 !== c0 || m1 !== c1 || m2 !== c2 || m3 !== c3) {
    anyMove = true;
    const dr0 = (m0 & 0x000f) | ((m1 & 0x000f) << 4) | ((m2 & 0x000f) << 8) | ((m3 & 0x000f) << 12);
    const dr1 = ((m0 >> 4) & 0x000f) | (((m1 >> 4) & 0x000f) << 4) | (((m2 >> 4) & 0x000f) << 8) | (((m3 >> 4) & 0x000f) << 12);
    const dr2 = ((m0 >> 8) & 0x000f) | (((m1 >> 8) & 0x000f) << 4) | (((m2 >> 8) & 0x000f) << 8) | (((m3 >> 8) & 0x000f) << 12);
    const dr3 = ((m0 >> 12) & 0x000f) | (((m1 >> 12) & 0x000f) << 4) | (((m2 >> 12) & 0x000f) << 8) | (((m3 >> 12) & 0x000f) << 12);
    const v = expectimaxChance(dr0, dr1, dr2, dr3, depth, cprob, cprobThresh);
    if (v > best) best = v;
  }

  return anyMove ? best : 0.0;
}

function chooseExpectimaxD4S99Move(env) {
  currentGen = (currentGen + 1) & 0xffff;
  if (currentGen === 0) {
    TT_GEN.fill(0);
    currentGen = 1;
  }

  const rows = boardToRows(env.getBoard());
  const r0 = rows[0], r1 = rows[1], r2 = rows[2], r3 = rows[3];
  const emptyCount =
    ROW_EMPTY[r0] + ROW_EMPTY[r1] + ROW_EMPTY[r2] + ROW_EMPTY[r3];

  const searchDepth = emptyCount >= ADAPTIVE_EMPTY_THRESHOLD ? DEPTH - 1 : DEPTH;
  const cprobThresh = emptyCount >= 7 ? CPROB_THRESH_OPEN : CPROB_THRESH_BASE;
  if (searchDepth === DEPTH) depth4Moves++;
  else depth3Moves++;

  let bestDirCode = -1;
  let bestVal = -Infinity;

  const c0 =
    (r0 & 0x000f) |
    ((r1 & 0x000f) << 4) |
    ((r2 & 0x000f) << 8) |
    ((r3 & 0x000f) << 12);
  const c1 =
    ((r0 >> 4) & 0x000f) |
    (((r1 >> 4) & 0x000f) << 4) |
    (((r2 >> 4) & 0x000f) << 8) |
    (((r3 >> 4) & 0x000f) << 12);
  const c2 =
    ((r0 >> 8) & 0x000f) |
    (((r1 >> 8) & 0x000f) << 4) |
    (((r2 >> 8) & 0x000f) << 8) |
    (((r3 >> 8) & 0x000f) << 12);
  const c3 =
    ((r0 >> 12) & 0x000f) |
    (((r1 >> 12) & 0x000f) << 4) |
    (((r2 >> 12) & 0x000f) << 8) |
    (((r3 >> 12) & 0x000f) << 12);

  // Up (0)
  let m0 = MOVE_LEFT[c0], m1 = MOVE_LEFT[c1], m2 = MOVE_LEFT[c2], m3 = MOVE_LEFT[c3];
  if (m0 !== c0 || m1 !== c1 || m2 !== c2 || m3 !== c3) {
    const ur0 = (m0 & 0x000f) | ((m1 & 0x000f) << 4) | ((m2 & 0x000f) << 8) | ((m3 & 0x000f) << 12);
    const ur1 = ((m0 >> 4) & 0x000f) | (((m1 >> 4) & 0x000f) << 4) | (((m2 >> 4) & 0x000f) << 8) | (((m3 >> 4) & 0x000f) << 12);
    const ur2 = ((m0 >> 8) & 0x000f) | (((m1 >> 8) & 0x000f) << 4) | (((m2 >> 8) & 0x000f) << 8) | (((m3 >> 8) & 0x000f) << 12);
    const ur3 = ((m0 >> 12) & 0x000f) | (((m1 >> 12) & 0x000f) << 4) | (((m2 >> 12) & 0x000f) << 8) | (((m3 >> 12) & 0x000f) << 12);
    const v = expectimaxChance(ur0, ur1, ur2, ur3, searchDepth, 1.0, cprobThresh);
    if (v > bestVal) {
      bestVal = v;
      bestDirCode = 0;
    }
  }

  // Right (1)
  let n0 = MOVE_RIGHT[r0], n1 = MOVE_RIGHT[r1], n2 = MOVE_RIGHT[r2], n3 = MOVE_RIGHT[r3];
  if (n0 !== r0 || n1 !== r1 || n2 !== r2 || n3 !== r3) {
    const v = expectimaxChance(n0, n1, n2, n3, searchDepth, 1.0, cprobThresh);
    if (v > bestVal) {
      bestVal = v;
      bestDirCode = 1;
    }
  }

  // Down (2)
  m0 = MOVE_RIGHT[c0]; m1 = MOVE_RIGHT[c1]; m2 = MOVE_RIGHT[c2]; m3 = MOVE_RIGHT[c3];
  if (m0 !== c0 || m1 !== c1 || m2 !== c2 || m3 !== c3) {
    const dr0 = (m0 & 0x000f) | ((m1 & 0x000f) << 4) | ((m2 & 0x000f) << 8) | ((m3 & 0x000f) << 12);
    const dr1 = ((m0 >> 4) & 0x000f) | (((m1 >> 4) & 0x000f) << 4) | (((m2 >> 4) & 0x000f) << 8) | (((m3 >> 4) & 0x000f) << 12);
    const dr2 = ((m0 >> 8) & 0x000f) | (((m1 >> 8) & 0x000f) << 4) | (((m2 >> 8) & 0x000f) << 8) | (((m3 >> 8) & 0x000f) << 12);
    const dr3 = ((m0 >> 12) & 0x000f) | (((m1 >> 12) & 0x000f) << 4) | (((m2 >> 12) & 0x000f) << 8) | (((m3 >> 12) & 0x000f) << 12);
    const v = expectimaxChance(dr0, dr1, dr2, dr3, searchDepth, 1.0, cprobThresh);
    if (v > bestVal) {
      bestVal = v;
      bestDirCode = 2;
    }
  }

  // Left (3)
  n0 = MOVE_LEFT[r0]; n1 = MOVE_LEFT[r1]; n2 = MOVE_LEFT[r2]; n3 = MOVE_LEFT[r3];
  if (n0 !== r0 || n1 !== r1 || n2 !== r2 || n3 !== r3) {
    const v = expectimaxChance(n0, n1, n2, n3, searchDepth, 1.0, cprobThresh);
    if (v > bestVal) {
      bestVal = v;
      bestDirCode = 3;
    }
  }

  return bestDirCode >= 0 ? CODE_TO_DIR[bestDirCode] : null;
}

function sha256Of(data) {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function runSeed(seed, scripts) {
  nodesEvaluated = 0;
  ttHits = 0;
  prunedBranches = 0;
  depth4Moves = 0;
  depth3Moves = 0;
  TT_GEN.fill(0);
  currentGen = 0;

  const t0 = performance.now();
  const env = createEnv({ seed, keepPlayingAfterWin: true, scripts });
  const actions = [];
  let solveMove = null;
  let endReason = "move_budget";

  for (let move = 0; move < MAX_MOVES; move++) {
    if (env.isTerminated()) {
      endReason = "game_over";
      break;
    }
    const dir = chooseExpectimaxD4S99Move(env);
    if (!dir) {
      endReason = "no_legal_move";
      break;
    }
    const res = env.step(dir);
    if (!res.moved) {
      endReason = "no_op_move";
      break;
    }
    actions.push(dir);
    if (solveMove === null && env.getMaxTile() >= TARGET_TILE) {
      solveMove = actions.length;
      endReason = "target_8192_reached";
      break;
    }
    if (env.isTerminated()) {
      endReason = "game_over";
      break;
    }
  }

  const t1 = performance.now();
  const elapsedSec = Math.max((t1 - t0) / 1000, 1e-6);

  // Double-run verification on two fresh independent Node vm contexts
  const v1 = replayTape(seed, actions, { keepPlayingAfterWin: true, scripts });
  const v2 = replayTape(seed, actions, { keepPlayingAfterWin: true, scripts });

  const match =
    v1.hash === v2.hash &&
    v1.score === v2.score &&
    v1.max_tile === v2.max_tile &&
    v1.over === v2.over &&
    v1.won === v2.won &&
    v1.empty_cells === v2.empty_cells &&
    v1.score === env.getScore();

  if (!match) {
    throw new Error(
      `Double-run determinism check FAILED for seed=${seed}: v1=${v1.hash}, v2=${v2.hash}`
    );
  }

  const solved = v1.max_tile >= TARGET_TILE;
  const actionsSha = `sha256:${sha256Of(JSON.stringify(actions))}`;
  const detHash = `sha256:${v1.hash}`;
  const movesPerSec = Number((actions.length / elapsedSec).toFixed(2));
  const nodesPerSec = Number((nodesEvaluated / elapsedSec).toFixed(0));
  const verifiedAt = new Date().toISOString();
  const replayRelPath = `submissions/runs/ext_2048_expectimax_d4_s99_seed${seed}.json`;
  const outPath = path.join(REPO_ROOT, replayRelPath);

  const record = {
    schema_version: "1.0",
    game_id: "ext_2048_expectimax_d4_s99",
    commit_sha: PINNED_SHA,
    level_id: "standard-4x4-target-8192",
    rng_seed: seed,
    tick_rate_hz: 0.0,
    actions,
    final_score: Number(v1.score),
    frames_or_moves: actions.length,
    metric_label: "score",
    higher_is_better: true,
    determinism_hash: detHash,
    agent_id: "expectimax_d4_s99_bitboard_tt",
    agent_tier: "solver",
    verified_at: verifiedAt,
    verified_double_run: true,
    notes:
      "Deterministic adaptive depth-4 Expectimax with 4x tighter cprob pruning (depth 4 for <=8 empty cells, depth 3 for >=9 empty cells; 16-bit row lookup tables, open-addressed 2M-entry generation-stamped TT, cprob cutoff 5e-5/2e-4 vs 2e-4/8e-4 in d4, tuned empty+merges+monotonicity+sum+corner heuristic) over unmodified gabrielecirulli/2048 in Node vm (keepPlayingAfterWin=true, strict 8192 target).",
    extra: {
      solved,
      target_tile: TARGET_TILE,
      solve_move: solveMove,
      end_reason: endReason,
      max_tile: v1.max_tile,
      moves: actions.length,
      empty_cells: v1.empty_cells,
      over: v1.over,
      won_2048: v1.won,
      keep_playing_after_win: true,
      search_depth: DEPTH,
      adaptive_empty_threshold: ADAPTIVE_EMPTY_THRESHOLD,
      depth_4_moves: depth4Moves,
      depth_3_moves: depth3Moves,
      cprob_thresh_base: CPROB_THRESH_BASE,
      cprob_thresh_open: CPROB_THRESH_OPEN,
      tt_size: TT_SIZE,
      nodes_evaluated: nodesEvaluated,
      nodes_per_sec: nodesPerSec,
      tt_hits: ttHits,
      pruned_branches: prunedBranches,
      policy: "expectimax_d4_s99_bitboard_tt",
      heuristic: "nneonneo_corner_lookup_fast",
      upstream_repo: UPSTREAM_REPO,
      upstream_license: "MIT",
      rng_algo: "mulberry32",
      actions_sha256: actionsSha,
      elapsed_sec: Number(elapsedSec.toFixed(4)),
      throughput_moves_per_sec: movesPerSec,
      verified_double_run_hashes: [v1.hash, v2.hash],
    },
  };

  fs.writeFileSync(outPath, JSON.stringify(record, null, 2) + "\n", "utf8");

  return {
    name: `expectimax_d4_s99_seed${seed}`,
    agent_id: "expectimax_d4_s99_bitboard_tt",
    agent_tier: "solver",
    policy: "expectimax_d4_s99_bitboard_tt",
    seed,
    replay_file: replayRelPath,
    solved,
    end_reason: endReason,
    solve_move: solveMove,
    won_2048: v1.won,
    over: v1.over,
    max_tile: v1.max_tile,
    final_score: Number(v1.score),
    frames_or_moves: actions.length,
    empty_cells: v1.empty_cells,
    depth_4_moves: depth4Moves,
    depth_3_moves: depth3Moves,
    nodes_evaluated: nodesEvaluated,
    nodes_per_sec: nodesPerSec,
    tt_hits: ttHits,
    pruned_branches: prunedBranches,
    actions_sha256: actionsSha,
    determinism_hash: detHash,
    verified_double_run: true,
    elapsed_sec: Number(elapsedSec.toFixed(4)),
    throughput_moves_per_sec: movesPerSec,
  };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const scripts = loadUpstreamScripts();
  const runs = [];

  for (const seed of SEEDS) {
    const r = runSeed(seed, scripts);
    runs.push(r);
    console.log(
      `[seed=${seed}] solved=${r.solved} max_tile=${r.max_tile} score=${r.final_score} moves=${r.frames_or_moves} (d4=${r.depth_4_moves}/d3=${r.depth_3_moves}) nodes=${r.nodes_evaluated} (${r.nodes_per_sec} nodes/s) tt_hits=${r.tt_hits} pruned=${r.pruned_branches} elapsed=${r.elapsed_sec}s hash=${r.determinism_hash}`
    );
  }

  const summary = {
    game_id: "ext_2048_expectimax_d4_s99",
    upstream_repo: UPSTREAM_REPO,
    commit_sha: PINNED_SHA,
    upstream_license: "MIT",
    reused_adapter: "harness/adapters/ext_2048/adapter.js (read-only)",
    reference_adapter: "harness/adapters/ext_2048_expectimax_d4/ (read-only)",
    level_id: "standard-4x4-target-8192",
    solver: {
      agent_id: "expectimax_d4_s99_bitboard_tt",
      search_depth: DEPTH,
      adaptive_empty_threshold: ADAPTIVE_EMPTY_THRESHOLD,
      cprob_thresh_base: CPROB_THRESH_BASE,
      cprob_thresh_open: CPROB_THRESH_OPEN,
      search_structure:
        "adaptive max->chance x4 (empty<=8) or x3 (empty>=9) -> eval with cprob>=5e-5 (<=6 empty) / 2e-4 (>=7 empty) pruning",
      transposition_table:
        "2,097,152-entry open-addressed generation-stamped typed-array TT (keyed on 64-bit board + depth)",
      board_representation:
        "4 x 16-bit row integers (4-bit tile exponents 0..15) with 65536-entry Uint16Array/Float64Array lookup tables",
      heuristic:
        "nneonneo row+col lookup + rotation-invariant corner bonus: empty (270), merges (700), monotonicity^4 (-47), sum^3.5 (-11), corner_max (50*r^2), lost_penalty (200000)",
    },
    win_condition: {
      description:
        "Strict hard clear target: reach the 8192 tile on standard 4x4 2048 (keepPlayingAfterWin=true, max_moves=20000). Honest solved=false whenever 8192 is not reached.",
      target_tile: TARGET_TILE,
      keep_playing_after_win: true,
      max_moves_budget: MAX_MOVES,
    },
    seeds: SEEDS,
    tick_rate_hz: 0,
    generated_at: new Date().toISOString(),
    runs,
  };

  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + "\n", "utf8");
  console.log(`\nWrote summary to ${SUMMARY_PATH}`);
}

main();
