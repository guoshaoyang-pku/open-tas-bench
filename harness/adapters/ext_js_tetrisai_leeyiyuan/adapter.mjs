import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPSTREAM_DIR = path.join(__dirname, 'upstream');

export const ADAPTER_ID = 'ext_js_tetrisai_leeyiyuan';
export const UPSTREAM_REPO = 'https://github.com/LeeYiyuan/tetrisai';
export const COMMIT_SHA = '960350ea90d1b4007cfed47c96746c96603e864c';
export const LICENSE = 'MIT';

export const UPSTREAM_WEIGHTS = Object.freeze({
  heightWeight: 0.510066,
  linesWeight: 0.760666,
  holesWeight: 0.35663,
  bumpinessWeight: 0.184483,
});

export function loadEngine() {
  const sandbox = {
    Math,
    Array,
    Object,
    Number,
    console,
  };
  const ctx = vm.createContext(sandbox);
  for (const file of ['grid.js', 'piece.js', 'ai.js']) {
    const code = fs.readFileSync(path.join(UPSTREAM_DIR, file), 'utf8');
    vm.runInContext(code, ctx, { filename: file });
  }
  return {
    Grid: ctx.Grid,
    Piece: ctx.Piece,
    AI: ctx.AI,
  };
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function generateSequence(scenario) {
  const rng = mulberry32(scenario.rng_seed);
  const seq = [];
  const need = scenario.piece_cap + 2; // extra lookahead piece

  if (scenario.generator === 'bag7') {
    while (seq.length < need) {
      seq.push(...shuffleInPlace([0, 1, 2, 3, 4, 5, 6], rng));
    }
  } else if (scenario.generator === 'sz_heavy') {
    // 2x weight on S(4)/Z(3), periodic I(6) rescue every 7th piece
    const pool = [0, 1, 2, 3, 3, 4, 4, 5, 6];
    for (let i = 0; i < need; i++) {
      if (i % 7 === 6) {
        seq.push(6);
      } else {
        seq.push(pool[Math.floor(rng() * pool.length)]);
      }
    }
  } else if (scenario.generator === 'i_drought') {
    // No I(6) piece
    const pool = [0, 1, 2, 3, 4, 5];
    while (seq.length < need) {
      seq.push(...shuffleInPlace([...pool], rng));
    }
  } else if (scenario.generator === 'jl_corners') {
    // Heavy J(1), L(2), T(5) packing
    const pool = [0, 1, 1, 2, 2, 3, 4, 5, 5, 6];
    for (let i = 0; i < need; i++) {
      seq.push(pool[Math.floor(rng() * pool.length)]);
    }
  } else if (scenario.generator === 'oi_sprint') {
    // Fast flat pieces O(0), I(6), T(5), J(1), L(2)
    const pool = [0, 0, 1, 2, 5, 6, 6];
    for (let i = 0; i < need; i++) {
      seq.push(pool[Math.floor(rng() * pool.length)]);
    }
  } else if (scenario.generator === 'alternating_parity') {
    const flatPool = [0, 5, 6];
    const jagPool = [1, 2, 3, 4];
    for (let i = 0; i < need; i++) {
      const p = i % 2 === 0 ? flatPool : jagPool;
      seq.push(p[Math.floor(rng() * p.length)]);
    }
  } else {
    throw new Error(`Unknown generator: ${scenario.generator}`);
  }

  return seq.slice(0, need);
}

export const SCENARIOS = [
  {
    level_id: 'bag7_balanced_40p_t12',
    generator: 'bag7',
    rng_seed: 42,
    piece_cap: 40,
    target_lines: 12,
    description: 'Standard 7-bag shuffled deterministically (seed 42), 40 pieces, target >= 12 lines',
  },
  {
    level_id: 'bag7_balanced_60p_t20',
    generator: 'bag7',
    rng_seed: 1337,
    piece_cap: 60,
    target_lines: 20,
    description: 'Standard 7-bag shuffled deterministically (seed 1337), 60 pieces, target >= 20 lines',
  },
  {
    level_id: 'bag7_marathon_100p_t36',
    generator: 'bag7',
    rng_seed: 2026,
    piece_cap: 100,
    target_lines: 36,
    description: 'Standard 7-bag marathon (seed 2026), 100 pieces, target >= 36 lines',
  },
  {
    level_id: 'sz_drought_50p_t10',
    generator: 'sz_heavy',
    rng_seed: 77,
    piece_cap: 50,
    target_lines: 10,
    description: 'Heavy S/Z adversity with periodic I rescue (seed 77), 50 pieces, target >= 10 lines',
  },
  {
    level_id: 'i_drought_60p_t16',
    generator: 'i_drought',
    rng_seed: 99,
    piece_cap: 60,
    target_lines: 16,
    description: 'No-I-bar drought using 6-bag O/J/L/Z/S/T (seed 99), 60 pieces, target >= 16 lines',
  },
  {
    level_id: 'jl_corners_60p_t20',
    generator: 'jl_corners',
    rng_seed: 314,
    piece_cap: 60,
    target_lines: 20,
    description: 'J/L/T-heavy corner packing sequence (seed 314), 60 pieces, target >= 20 lines',
  },
  {
    level_id: 'oi_sprint_40p_t16',
    generator: 'oi_sprint',
    rng_seed: 512,
    piece_cap: 40,
    target_lines: 16,
    description: 'Fast O/I/T/J/L line-clear sprint (seed 512), 40 pieces, target >= 16 lines',
  },
  {
    level_id: 'alternating_parity_80p_t28',
    generator: 'alternating_parity',
    rng_seed: 808,
    piece_cap: 80,
    target_lines: 28,
    description: 'Alternating flat (O/T/I) and jagged (J/L/S/Z) wave (seed 808), 80 pieces, target >= 28 lines',
  },
];

export function sha256Hex(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex');
}

export function hashGridState(grid, linesCleared, piecesLocked, endReason) {
  const rows = [];
  for (let r = 0; r < grid.rows; r++) {
    rows.push(grid.cells[r].map((v) => (v === 0 ? 0 : 1)).join(''));
  }
  const payload = JSON.stringify({
    rows,
    linesCleared,
    piecesLocked,
    endReason,
  });
  return sha256Hex(payload);
}

/**
 * Enumerate strictly reachable action sequences (ROT^r, then L^k or R^k, DROP)
 * from spawn position for a given piece and grid.
 */
function enumerateReachableMoves(grid, piece) {
  const moves = [];
  for (let rot = 0; rot < 4; rot++) {
    const base = piece.clone();
    for (let i = 0; i < rot; i++) base.rotate(grid);

    // Move left steps: 0, 1, 2, ...
    for (let lefts = 0; ; lefts++) {
      const p = base.clone();
      let ok = true;
      for (let l = 0; l < lefts; l++) {
        if (!p.moveLeft(grid)) {
          ok = false;
          break;
        }
      }
      if (!ok) break;
      const actions = [];
      for (let i = 0; i < rot; i++) actions.push('ROT');
      for (let l = 0; l < lefts; l++) actions.push('L');
      actions.push('DROP');
      moves.push({ piece: p, actions, rot, deltaCol: -lefts });
    }

    // Move right steps: 1, 2, ...
    for (let rights = 1; ; rights++) {
      const p = base.clone();
      let ok = true;
      for (let r = 0; r < rights; r++) {
        if (!p.moveRight(grid)) {
          ok = false;
          break;
        }
      }
      if (!ok) break;
      const actions = [];
      for (let i = 0; i < rot; i++) actions.push('ROT');
      for (let r = 0; r < rights; r++) actions.push('R');
      actions.push('DROP');
      moves.push({ piece: p, actions, rot, deltaCol: rights });
    }
  }
  return moves;
}

/**
 * Clean baseline policy: 1-ply greedy low-column / flat placement.
 * Minimizes aggregateHeight + 0.5 * bumpiness (no line-clear bonus, no hole penalty, no lookahead).
 */
export function chooseBaselineGreedyFlat(grid, currentPiece) {
  const moves = enumerateReachableMoves(grid, currentPiece);
  let best = null;
  let bestScore = -Infinity;
  for (const m of moves) {
    const dropped = m.piece.clone();
    while (dropped.moveDown(grid));
    const g = grid.clone();
    g.addPiece(dropped);
    const score = -1.0 * g.aggregateHeight() - 0.5 * g.bumpiness();
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

/**
 * Upstream TAS AI policy: exact LeeYiyuan/tetrisai AI with trained weights and 2-ply lookahead.
 */
export function chooseUpstreamAI2Ply(ai, grid, currentPiece, nextPiece) {
  const chosen = ai.best(grid, [currentPiece, nextPiece]);
  const moves = enumerateReachableMoves(grid, currentPiece);

  if (chosen) {
    // Match exact target (cells, row, column) among strictly reachable move sequences
    const targetSig = chosen.cells.flat().join(',') + '@' + chosen.row + ',' + chosen.column;
    for (const m of moves) {
      const sig = m.piece.cells.flat().join(',') + '@' + m.piece.row + ',' + m.piece.column;
      if (sig === targetSig) return m;
    }
  }

  // Fallback if upstream column++ skipped a blocked spawn cell: score reachable moves directly
  let best = null;
  let bestScore = -Infinity;
  for (const m of moves) {
    const dropped = m.piece.clone();
    while (dropped.moveDown(grid));
    const g = grid.clone();
    g.addPiece(dropped);
    const score =
      -ai.heightWeight * g.aggregateHeight() +
      ai.linesWeight * g.lines() -
      ai.holesWeight * g.holes() -
      ai.bumpinessWeight * g.bumpiness();
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

export function runPolicy(engine, scenario, agentId) {
  const { Grid, Piece, AI } = engine;
  const grid = new Grid(22, 10);
  const ai = new AI({ ...UPSTREAM_WEIGHTS });
  const seq = generateSequence(scenario);

  const actions = [];
  const lineBreakdown = { 1: 0, 2: 0, 3: 0, 4: 0 };
  let linesCleared = 0;
  let piecesLocked = 0;
  let endReason = 'piece_cap';

  const t0 = performance.now();
  for (let i = 0; i < scenario.piece_cap; i++) {
    const cur = Piece.fromIndex(seq[i]);
    const nxt = Piece.fromIndex(seq[i + 1]);
    if (!grid.valid(cur)) {
      endReason = 'top_out';
      break;
    }

    const move =
      agentId === 'baseline_greedy_flat'
        ? chooseBaselineGreedyFlat(grid, cur)
        : chooseUpstreamAI2Ply(ai, grid, cur, nxt);

    if (!move) {
      endReason = 'no_legal_move';
      break;
    }

    for (const a of move.actions) {
      actions.push(a);
      if (a === 'ROT') cur.rotate(grid);
      else if (a === 'L') cur.moveLeft(grid);
      else if (a === 'R') cur.moveRight(grid);
      else if (a === 'DROP') {
        while (cur.moveDown(grid));
      }
    }

    grid.addPiece(cur);
    const cleared = grid.clearLines();
    if (cleared >= 1 && cleared <= 4) lineBreakdown[cleared]++;
    linesCleared += cleared;
    piecesLocked++;

    if (grid.exceeded()) {
      endReason = 'top_out';
      break;
    }
  }
  const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(4));
  const solved = linesCleared >= scenario.target_lines;
  const actionsSha = sha256Hex(JSON.stringify(actions));
  const stateSha = hashGridState(grid, linesCleared, piecesLocked, endReason);
  const detHash = sha256Hex(`${actionsSha}|${stateSha}|${linesCleared}|${piecesLocked}`);

  return {
    actions,
    linesCleared,
    piecesLocked,
    endReason,
    lineBreakdown,
    solved,
    elapsedSec,
    actionsSha,
    stateSha,
    detHash,
  };
}

/**
 * Pure deterministic replay verifier — executes ONLY the recorded actions array
 * against a fresh Grid(22, 10) and piece sequence (zero AI calls).
 */
export function replayActions(engine, scenario, actions) {
  const { Grid, Piece } = engine;
  const grid = new Grid(22, 10);
  const seq = generateSequence(scenario);

  let pieceIdx = 0;
  let cur = Piece.fromIndex(seq[pieceIdx]);
  let linesCleared = 0;
  let piecesLocked = 0;
  let endReason = 'piece_cap';

  for (const a of actions) {
    if (!cur) break;
    if (a === 'ROT') {
      cur.rotate(grid);
    } else if (a === 'L') {
      cur.moveLeft(grid);
    } else if (a === 'R') {
      cur.moveRight(grid);
    } else if (a === 'DROP') {
      while (cur.moveDown(grid));
      grid.addPiece(cur);
      linesCleared += grid.clearLines();
      piecesLocked++;
      if (grid.exceeded()) {
        endReason = 'top_out';
        break;
      }
      pieceIdx++;
      if (pieceIdx >= scenario.piece_cap) {
        endReason = 'piece_cap';
        break;
      }
      cur = Piece.fromIndex(seq[pieceIdx]);
      if (!grid.valid(cur)) {
        endReason = 'top_out';
        break;
      }
    } else {
      throw new Error(`Invalid action token: ${a}`);
    }
  }

  const solved = linesCleared >= scenario.target_lines;
  const actionsSha = sha256Hex(JSON.stringify(actions));
  const stateSha = hashGridState(grid, linesCleared, piecesLocked, endReason);
  const detHash = sha256Hex(`${actionsSha}|${stateSha}|${linesCleared}|${piecesLocked}`);

  return {
    linesCleared,
    piecesLocked,
    endReason,
    solved,
    actionsSha,
    stateSha,
    detHash,
  };
}
