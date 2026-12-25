import {
  BOARD_SIZE, EMPTY, BLACK, WHITE,
  createBoard, placeStone, checkWin, isFull, getNearbyCells,
} from '/tmp/open-tas-ext-batch16/gomoku-ai/src/gomoku.js';
import { getAIMove } from '/tmp/open-tas-ext-batch16/gomoku-ai/src/ai.js';

const OPP = { [BLACK]: WHITE, [WHITE]: BLACK };
const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];
const MAX_MATCH_MOVES = 120;
const WIN_SCORE = 1_000_000;

const TACTICAL_PUZZLES = [
  {
    id: 'p01_open_four_win',
    kind: 'open_four_immediate_win',
    self_stones: [[7, 5], [7, 6], [7, 7], [7, 8]],
    opp_stones: [[6, 5], [6, 6], [8, 7], [8, 8]],
    targets: [[7, 4], [7, 9]],
  },
  {
    id: 'p02_closed_four_win',
    kind: 'closed_four_immediate_win',
    self_stones: [[7, 5], [7, 6], [7, 7], [7, 8]],
    opp_stones: [[7, 4], [6, 5], [6, 6], [8, 8]],
    targets: [[7, 9]],
  },
  {
    id: 'p03_gapped_four_h_win',
    kind: 'horizontal_gapped_four_win',
    self_stones: [[7, 5], [7, 6], [7, 8], [7, 9]],
    opp_stones: [[6, 5], [6, 6], [8, 8], [8, 9]],
    targets: [[7, 7]],
  },
  {
    id: 'p04_gapped_four_d_win',
    kind: 'diagonal_gapped_four_win',
    self_stones: [[5, 5], [6, 6], [8, 8], [9, 9]],
    opp_stones: [[5, 6], [6, 7], [8, 7], [9, 8]],
    targets: [[7, 7]],
  },
  {
    id: 'p05_block_open_four',
    kind: 'open_four_block',
    self_stones: [[10, 4], [10, 5], [10, 6]],
    opp_stones: [[7, 5], [7, 6], [7, 7], [7, 8]],
    targets: [[7, 4], [7, 9]],
  },
  {
    id: 'p06_block_closed_four',
    kind: 'closed_four_block',
    self_stones: [[7, 4], [10, 5], [10, 6], [10, 7]],
    opp_stones: [[7, 5], [7, 6], [7, 7], [7, 8]],
    targets: [[7, 9]],
  },
  {
    id: 'p07_block_gapped_four_d',
    kind: 'diagonal_gapped_four_block',
    self_stones: [[10, 4], [10, 5], [10, 6]],
    opp_stones: [[5, 5], [6, 6], [8, 8], [9, 9]],
    targets: [[7, 7]],
  },
  {
    id: 'p08_double_three_fork',
    kind: 'double_open_three_fork',
    self_stones: [[7, 5], [7, 6], [5, 7], [6, 7]],
    opp_stones: [[8, 9], [8, 10], [5, 10], [6, 10]],
    targets: [[7, 7]],
  },
  {
    id: 'p09_four_three_vcf',
    kind: 'four_three_vcf_win',
    self_stones: [[7, 5], [7, 6], [7, 7], [5, 8], [6, 8]],
    opp_stones: [[7, 4], [8, 5], [8, 6], [4, 7], [9, 9]],
    targets: [[7, 8]],
  },
  {
    id: 'p10_block_four_three_trap',
    kind: 'anti_four_three_block',
    self_stones: [[7, 4], [9, 5], [9, 6], [4, 6], [10, 10]],
    opp_stones: [[7, 5], [7, 6], [7, 7], [5, 8], [6, 8]],
    targets: [[7, 8]],
  },
];

function sortCoords(coords) {
  return coords.slice().sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
}

// ── Exact line threat & fork analyzer ─────────────────────────────────────────
function countRunContaining(line, center) {
  let count = 1;
  for (let i = center - 1; i >= 0 && line[i] === 1; i--) count++;
  for (let i = center + 1; i < line.length && line[i] === 1; i++) count++;
  return count;
}

function countWinningSquares(line, center) {
  let wins = 0;
  for (let i = 1; i < line.length - 1; i++) {
    if (line[i] !== 0) continue;
    line[i] = 1;
    if (countRunContaining(line, center) >= 5) wins++;
    line[i] = 0;
  }
  return wins;
}

function analyzeLineAt(board, r, c, player, dr, dc) {
  // 11-cell window [-5..+5], center = 5
  const line = new Int8Array(11);
  for (let k = -5; k <= 5; k++) {
    if (k === 0) {
      line[5] = 1;
      continue;
    }
    const nr = r + k * dr;
    const nc = c + k * dc;
    if (nr < 0 || nr >= BOARD_SIZE || nc < 0 || nc >= BOARD_SIZE) {
      line[5 + k] = 2;
    } else {
      const v = board[nr][nc];
      line[5 + k] = v === EMPTY ? 0 : (v === player ? 1 : 2);
    }
  }

  if (countRunContaining(line, 5) >= 5) {
    return { kind: 'five', winSq: 1, score: 1_000_000 };
  }

  const winSq = countWinningSquares(line, 5);
  if (winSq >= 2) {
    return { kind: 'openFour', winSq, score: 100_000 };
  }
  if (winSq === 1) {
    return { kind: 'closedFour', winSq: 1, score: 10_000 };
  }

  // Check if placing one more stone on this line creates an openFour (winSq >= 2)
  // This catches consecutive (.XXX.) AND gapped (.X.XX., .XX.X.) open threes!
  let makesOpenFour = false;
  let makesClosedFour = false;
  for (let i = 1; i < 10; i++) {
    if (line[i] !== 0) continue;
    line[i] = 1;
    const w2 = countWinningSquares(line, 5);
    line[i] = 0;
    if (w2 >= 2) {
      makesOpenFour = true;
      break;
    }
    if (w2 === 1) makesClosedFour = true;
  }
  if (makesOpenFour) {
    return { kind: 'openThree', winSq: 0, score: 3_500 };
  }
  if (makesClosedFour) {
    return { kind: 'closedThree', winSq: 0, score: 450 };
  }

  // Check open two (potential to form open three in 1 move)
  let stonesIn5 = 0;
  let hasOpenWindow = false;
  for (let start = 1; start <= 5; start++) {
    let own = 0, blocked = false;
    for (let j = 0; j < 5; j++) {
      const v = line[start + j];
      if (v === 2) { blocked = true; break; }
      if (v === 1) own++;
    }
    if (!blocked) {
      hasOpenWindow = true;
      if (own > stonesIn5) stonesIn5 = own;
    }
  }
  if (hasOpenWindow && stonesIn5 >= 2) {
    return { kind: 'openTwo', winSq: 0, score: 120 };
  }
  if (hasOpenWindow && stonesIn5 === 1) {
    return { kind: 'openOne', winSq: 0, score: 12 };
  }
  return { kind: 'none', winSq: 0, score: 0 };
}

function analyzeMoveThreats(board, r, c, player) {
  let five = 0, openFour = 0, closedFour = 0, openThree = 0, closedThree = 0, openTwo = 0;
  let score = 0;
  for (const [dr, dc] of DIRS) {
    const res = analyzeLineAt(board, r, c, player, dr, dc);
    score += res.score;
    if (res.kind === 'five') five++;
    else if (res.kind === 'openFour') openFour++;
    else if (res.kind === 'closedFour') closedFour++;
    else if (res.kind === 'openThree') openThree++;
    else if (res.kind === 'closedThree') closedThree++;
    else if (res.kind === 'openTwo') openTwo++;
  }

  const isDoubleFour = openFour >= 1 || closedFour >= 2;
  const isFourThree = closedFour >= 1 && openThree >= 1;
  const isDoubleThree = openThree >= 2;

  if (isDoubleFour) score += 250_000;
  else if (isFourThree) score += 90_000;
  else if (isDoubleThree) score += 35_000;

  return {
    r, c, five, openFour, closedFour, openThree, closedThree, openTwo,
    isDoubleFour, isFourThree, isDoubleThree, score,
  };
}

// Fast full-board evaluation with consecutive + gapped patterns
function evaluateLineArray(cells, len, player) {
  let score = 0;
  const opp = OPP[player];
  // Sliding 5-cell windows for consecutive + gapped threats
  let pOpen4 = 0, pClosed4 = 0, pOpen3 = 0, pClosed3 = 0;
  let oOpen4 = 0, oClosed4 = 0, oOpen3 = 0, oClosed3 = 0;

  for (let i = 0; i <= len - 5; i++) {
    let pCnt = 0, oCnt = 0;
    for (let k = 0; k < 5; k++) {
      const v = cells[i + k];
      if (v === player) pCnt++;
      else if (v === opp) oCnt++;
    }
    if (pCnt > 0 && oCnt === 0) {
      if (pCnt === 5) return WIN_SCORE;
      const beforeOpen = i > 0 && cells[i - 1] === EMPTY;
      const afterOpen = i + 5 < len && cells[i + 5] === EMPTY;
      if (pCnt === 4) {
        if (beforeOpen && afterOpen && cells[i] === player && cells[i + 4] === player) pOpen4++;
        else pClosed4++;
      } else if (pCnt === 3) {
        if (beforeOpen && afterOpen && (cells[i] === EMPTY || cells[i + 4] === EMPTY)) pOpen3++;
        else pClosed3++;
      } else if (pCnt === 2) {
        score += (beforeOpen && afterOpen) ? 80 : 16;
      } else if (pCnt === 1) {
        score += (beforeOpen && afterOpen) ? 8 : 2;
      }
    } else if (oCnt > 0 && pCnt === 0) {
      if (oCnt === 5) return -WIN_SCORE;
      const beforeOpen = i > 0 && cells[i - 1] === EMPTY;
      const afterOpen = i + 5 < len && cells[i + 5] === EMPTY;
      if (oCnt === 4) {
        if (beforeOpen && afterOpen && cells[i] === opp && cells[i + 4] === opp) oOpen4++;
        else oClosed4++;
      } else if (oCnt === 3) {
        if (beforeOpen && afterOpen && (cells[i] === EMPTY || cells[i + 4] === EMPTY)) oOpen3++;
        else oClosed3++;
      } else if (oCnt === 2) {
        score -= (beforeOpen && afterOpen) ? 95 : 18;
      } else if (oCnt === 1) {
        score -= (beforeOpen && afterOpen) ? 9 : 2;
      }
    }
  }

  score += pOpen4 * 12000 + pClosed4 * 1800 + pOpen3 * 650 + pClosed3 * 90;
  score -= oOpen4 * 16000 + oClosed4 * 2400 + oOpen3 * 850 + oClosed3 * 110;
  return score;
}

const lineBuf = new Int8Array(BOARD_SIZE);

function evaluateBoardFast(board, player) {
  let total = 0;
  // Horizontal
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) lineBuf[c] = board[r][c];
    const s = evaluateLineArray(lineBuf, BOARD_SIZE, player);
    if (s >= WIN_SCORE || s <= -WIN_SCORE) return s;
    total += s;
  }
  // Vertical
  for (let c = 0; c < BOARD_SIZE; c++) {
    for (let r = 0; r < BOARD_SIZE; r++) lineBuf[r] = board[r][c];
    const s = evaluateLineArray(lineBuf, BOARD_SIZE, player);
    if (s >= WIN_SCORE || s <= -WIN_SCORE) return s;
    total += s;
  }
  // Diagonal ↘
  for (let start = -(BOARD_SIZE - 5); start <= BOARD_SIZE - 5; start++) {
    let len = 0;
    for (let r = 0; r < BOARD_SIZE; r++) {
      const c = r - start;
      if (c >= 0 && c < BOARD_SIZE) lineBuf[len++] = board[r][c];
    }
    const s = evaluateLineArray(lineBuf, len, player);
    if (s >= WIN_SCORE || s <= -WIN_SCORE) return s;
    total += s;
  }
  // Diagonal ↙
  for (let start = 4; start <= 2 * BOARD_SIZE - 6; start++) {
    let len = 0;
    for (let r = 0; r < BOARD_SIZE; r++) {
      const c = start - r;
      if (c >= 0 && c < BOARD_SIZE) lineBuf[len++] = board[r][c];
    }
    const s = evaluateLineArray(lineBuf, len, player);
    if (s >= WIN_SCORE || s <= -WIN_SCORE) return s;
    total += s;
  }
  return total;
}

function scoreAndOrderCandidates(board, player, limit = 12) {
  const opp = OPP[player];
  const raw = sortCoords(getNearbyCells(board, 2));
  const items = [];
  for (const [r, c] of raw) {
    const sInfo = analyzeMoveThreats(board, r, c, player);
    const oInfo = analyzeMoveThreats(board, r, c, opp);
    const centerBias = 14 - (Math.abs(r - 7) + Math.abs(c - 7));
    const priority = sInfo.score + oInfo.score * 1.12 + centerBias;
    items.push({ r, c, sInfo, oInfo, priority });
  }
  items.sort((a, b) => (b.priority - a.priority) || (a.r - b.r) || (a.c - b.c));
  return limit > 0 ? items.slice(0, limit) : items;
}

function pickImmediateTactical(items) {
  // 1. Immediate win
  const selfWin = items.find(it => it.sInfo.five > 0);
  if (selfWin) return [selfWin.r, selfWin.c];

  // 2. Block opponent immediate win
  const oppWin = items.find(it => it.oInfo.five > 0);
  if (oppWin) return [oppWin.r, oppWin.c];

  // 3. Self open-four / double-four (unstoppable win)
  const selfD4 = items.find(it => it.sInfo.isDoubleFour);
  if (selfD4) return [selfD4.r, selfD4.c];

  // 4. Self four-three fork (forced win in 2)
  const self43 = items.find(it => it.sInfo.isFourThree);
  if (self43) return [self43.r, self43.c];

  // 5. Block opponent open-four / double-four
  const oppD4 = items.find(it => it.oInfo.isDoubleFour);
  if (oppD4) return [oppD4.r, oppD4.c];

  // 6. Block opponent four-three trap
  const opp43 = items.find(it => it.oInfo.isFourThree);
  if (opp43) return [opp43.r, opp43.c];

  // 7. Self double-open-three fork
  const selfD3 = items.find(it => it.sInfo.isDoubleThree);
  if (selfD3) return [selfD3.r, selfD3.c];

  // 8. Block opponent double-open-three fork
  const oppD3 = items.find(it => it.oInfo.isDoubleThree);
  if (oppD3) return [oppD3.r, oppD3.c];

  return null;
}

function alphaBetaFork(board, depth, isMax, rootPlayer, alpha, beta) {
  const curPlayer = isMax ? rootPlayer : OPP[rootPlayer];
  if (depth === 0 || isFull(board)) {
    return evaluateBoardFast(board, rootPlayer);
  }

  const ordered = scoreAndOrderCandidates(board, curPlayer, depth >= 2 ? 10 : 8);
  if (ordered.length === 0) return 0;

  // Immediate win check at this node
  if (ordered[0].sInfo.five > 0) {
    return isMax ? (WIN_SCORE + depth) : (-WIN_SCORE - depth);
  }

  // If opponent has immediate win(s), restrict to blocking moves only
  const oppWins = ordered.filter(it => it.oInfo.five > 0);
  const branchMoves = oppWins.length > 0 ? oppWins : ordered;

  if (isMax) {
    let best = -Infinity;
    for (const it of branchMoves) {
      const nb = placeStone(board, it.r, it.c, curPlayer);
      if (it.sInfo.isDoubleFour && oppWins.length === 0) {
        return WIN_SCORE - 10 + depth;
      }
      const val = alphaBetaFork(nb, depth - 1, false, rootPlayer, alpha, beta);
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const it of branchMoves) {
      const nb = placeStone(board, it.r, it.c, curPlayer);
      if (it.sInfo.isDoubleFour && oppWins.length === 0) {
        return -WIN_SCORE + 10 - depth;
      }
      const val = alphaBetaFork(nb, depth - 1, true, rootPlayer, alpha, beta);
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (beta <= alpha) break;
    }
    return best;
  }
}

function getForkAIMove(board, player, searchDepth = 3) {
  const allItems = scoreAndOrderCandidates(board, player, 0);
  if (allItems.length === 0) return [Math.floor(BOARD_SIZE / 2), Math.floor(BOARD_SIZE / 2)];
  if (allItems.length === 1) return [allItems[0].r, allItems[0].c];

  // Exact tactical threat-space layer (win-1, block-1, double-4, 4-3, double-3)
  const forced = pickImmediateTactical(allItems);
  if (forced) return forced;

  // Otherwise alpha-beta minimax over top-K threat-ordered moves
  const top = allItems.slice(0, 12);
  let bestScore = -Infinity;
  let bestMove = [top[0].r, top[0].c];
  let alpha = -Infinity;
  const beta = Infinity;

  for (const it of top) {
    const nb = placeStone(board, it.r, it.c, player);
    const val = alphaBetaFork(nb, searchDepth - 1, false, player, alpha, beta);
    if (val > bestScore) {
      bestScore = val;
      bestMove = [it.r, it.c];
    }
    if (bestScore > alpha) alpha = bestScore;
  }
  return bestMove;
}

// ── Baseline greedy_threat (copied verbatim from ext_js_gomoku_ai) ────────────
function lineScoreAt(board, r, c, player) {
  let score = 0;
  for (const [dr, dc] of DIRS) {
    for (let shift = -4; shift <= 0; shift++) {
      let own = 0, opp = 0;
      for (let k = 0; k < 5; k++) {
        const nr = r + (shift + k) * dr;
        const nc = c + (shift + k) * dc;
        if (nr < 0 || nr >= BOARD_SIZE || nc < 0 || nc >= BOARD_SIZE) {
          opp = 99;
          break;
        }
        const v = board[nr][nc];
        if (v === player) own++;
        else if (v !== EMPTY) { opp++; break; }
      }
      if (opp === 0 && own > 0) {
        if (own === 4) score += 10000;
        else if (own === 3) score += 500;
        else if (own === 2) score += 40;
        else if (own === 1) score += 3;
      }
    }
  }
  return score;
}

function greedyThreatMove(board, player) {
  const opp = OPP[player];
  const candidates = sortCoords(getNearbyCells(board, 2));
  if (candidates.length === 0) return [Math.floor(BOARD_SIZE / 2), Math.floor(BOARD_SIZE / 2)];
  for (const [r, c] of candidates) {
    const nb = placeStone(board, r, c, player);
    if (checkWin(nb, r, c, player)) return [r, c];
  }
  for (const [r, c] of candidates) {
    const nb = placeStone(board, r, c, opp);
    if (checkWin(nb, r, c, opp)) return [r, c];
  }
  let bestScore = -1;
  let bestMove = candidates[0];
  for (const [r, c] of candidates) {
    const bSelf = placeStone(board, r, c, player);
    const bOpp = placeStone(board, r, c, opp);
    const s = lineScoreAt(bSelf, r, c, player) + 1.05 * lineScoreAt(bOpp, r, c, opp);
    if (s > bestScore) {
      bestScore = s;
      bestMove = [r, c];
    }
  }
  return bestMove;
}

// ── Benchmark runners ─────────────────────────────────────────────────────────
function runTacticalSuite() {
  const results = [];
  let forkSolved = 0;
  let mediumSolved = 0;
  for (const p of TACTICAL_PUZZLES) {
    let board = createBoard();
    for (const [r, c] of p.self_stones) board = placeStone(board, r, c, BLACK);
    for (const [r, c] of p.opp_stones) board = placeStone(board, r, c, WHITE);
    const targetSet = new Set(p.targets.map(([r, c]) => `${r},${c}`));

    const t0 = Date.now();
    const forkMove = getForkAIMove(board, BLACK, 3);
    const forkMs = Date.now() - t0;

    const t1 = Date.now();
    const medMove = getAIMove(board, BLACK, 'medium');
    const medMs = Date.now() - t1;

    const forkHit = targetSet.has(`${forkMove[0]},${forkMove[1]}`);
    const medHit = targetSet.has(`${medMove[0]},${medMove[1]}`);
    if (forkHit) forkSolved++;
    if (medHit) mediumSolved++;

    results.push({
      id: p.id,
      kind: p.kind,
      targets: p.targets,
      fork_move: forkMove,
      fork_solved: forkHit,
      fork_ms: forkMs,
      medium_move: medMove,
      medium_solved: medHit,
      medium_ms: medMs,
    });
  }
  return {
    suite: 'hard-tactical-v1',
    total: TACTICAL_PUZZLES.length,
    fork_solved: forkSolved,
    medium_solved: mediumSolved,
    puzzles: results,
  };
}

function runMatch(matchId, blackAgent, whiteAgent) {
  let board = createBoard();
  const moves = [];
  let winner = 'draw';
  let reason = 'max_moves';

  function pickMove(agent, color) {
    if (agent === 'gomoku_ai_fork_ts_ab') return getForkAIMove(board, color, 3);
    if (agent === 'gomoku_ai_medium_d2') return getAIMove(board, color, 'medium');
    if (agent === 'greedy_threat') return greedyThreatMove(board, color);
    throw new Error(`Unknown agent: ${agent}`);
  }

  for (let ply = 1; ply <= MAX_MATCH_MOVES; ply++) {
    const color = (ply % 2 === 1) ? BLACK : WHITE;
    const agent = (color === BLACK) ? blackAgent : whiteAgent;
    const [r, c] = pickMove(agent, color);
    if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE || board[r][c] !== EMPTY) {
      winner = (color === BLACK) ? 'white' : 'black';
      reason = 'illegal_move';
      break;
    }
    board = placeStone(board, r, c, color);
    moves.push({ ply, player: color === BLACK ? 'black' : 'white', agent, r, c });
    if (checkWin(board, r, c, color)) {
      winner = color === BLACK ? 'black' : 'white';
      reason = 'five_in_a_row';
      break;
    }
    if (isFull(board)) {
      winner = 'draw';
      reason = 'board_full';
      break;
    }
  }

  return {
    match_id: matchId,
    black_agent: blackAgent,
    white_agent: whiteAgent,
    winner,
    reason,
    plies: moves.length,
    moves,
  };
}

const payload = {
  tactical: runTacticalSuite(),
  matches: [
    runMatch('match-fork-vs-medium-black-v1', 'gomoku_ai_fork_ts_ab', 'gomoku_ai_medium_d2'),
    runMatch('match-fork-vs-medium-white-v1', 'gomoku_ai_medium_d2', 'gomoku_ai_fork_ts_ab'),
    runMatch('match-fork-vs-greedy-black-v1', 'gomoku_ai_fork_ts_ab', 'greedy_threat'),
    runMatch('match-fork-vs-greedy-white-v1', 'greedy_threat', 'gomoku_ai_fork_ts_ab'),
    runMatch('match-fork-selfplay-v1', 'gomoku_ai_fork_ts_ab', 'gomoku_ai_fork_ts_ab'),
  ],
};

console.log(JSON.stringify(payload));
