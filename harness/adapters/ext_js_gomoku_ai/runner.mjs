import {
  BOARD_SIZE, EMPTY, BLACK, WHITE,
  createBoard, placeStone, checkWin, isFull, getNearbyCells,
} from '/tmp/open-tas-ext-batch16/gomoku-ai/src/gomoku.js';
import { getAIMove } from '/tmp/open-tas-ext-batch16/gomoku-ai/src/ai.js';

const OPP = { [BLACK]: WHITE, [WHITE]: BLACK };
const MAX_MATCH_MOVES = 120;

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

function naiveAdjacentMove(board, lastMove) {
  if (lastMove) {
    const [lr, lc] = lastMove;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = lr + dr, nc = lc + dc;
        if (nr >= 0 && nr < BOARD_SIZE && nc >= 0 && nc < BOARD_SIZE && board[nr][nc] === EMPTY) {
          return [nr, nc];
        }
      }
    }
  }
  const mid = Math.floor(BOARD_SIZE / 2);
  if (board[mid][mid] === EMPTY) return [mid, mid];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c] === EMPTY) return [r, c];
    }
  }
  return [mid, mid];
}

function lineScoreAt(board, r, c, player) {
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  let score = 0;
  for (const [dr, dc] of dirs) {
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

function runTacticalSuite() {
  const results = [];
  let aiSolved = 0;
  let greedySolved = 0;
  for (const p of TACTICAL_PUZZLES) {
    let board = createBoard();
    for (const [r, c] of p.self_stones) board = placeStone(board, r, c, BLACK);
    for (const [r, c] of p.opp_stones) board = placeStone(board, r, c, WHITE);
    const targetSet = new Set(p.targets.map(([r, c]) => `${r},${c}`));
    const t0 = Date.now();
    const aiMove = getAIMove(board, BLACK, 'medium');
    const aiMs = Date.now() - t0;
    const greedyMove = greedyThreatMove(board, BLACK);
    const aiHit = targetSet.has(`${aiMove[0]},${aiMove[1]}`);
    const greedyHit = targetSet.has(`${greedyMove[0]},${greedyMove[1]}`);
    if (aiHit) aiSolved++;
    if (greedyHit) greedySolved++;
    results.push({
      id: p.id,
      kind: p.kind,
      targets: p.targets,
      ai_move: aiMove,
      ai_solved: aiHit,
      ai_ms: aiMs,
      greedy_move: greedyMove,
      greedy_solved: greedyHit,
    });
  }
  return {
    suite: 'hard-tactical-v1',
    difficulty: 'medium',
    total: TACTICAL_PUZZLES.length,
    ai_solved: aiSolved,
    greedy_solved: greedySolved,
    puzzles: results,
  };
}

function runMatch(matchId, blackAgent, whiteAgent) {
  let board = createBoard();
  let lastMove = null;
  const moves = [];
  let winner = 'draw';
  let reason = 'max_moves';

  function pickMove(agent, color) {
    if (agent === 'gomoku_ai_medium') return getAIMove(board, color, 'medium');
    if (agent === 'naive_adjacent') return naiveAdjacentMove(board, lastMove);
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
    lastMove = [r, c];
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
    runMatch('match-vs-naive-black-v1', 'gomoku_ai_medium', 'naive_adjacent'),
    runMatch('match-vs-naive-white-v1', 'naive_adjacent', 'gomoku_ai_medium'),
    runMatch('match-vs-greedy-black-v1', 'gomoku_ai_medium', 'greedy_threat'),
    runMatch('match-vs-greedy-white-v1', 'greedy_threat', 'gomoku_ai_medium'),
    runMatch('match-selfplay-medium-v1', 'gomoku_ai_medium', 'gomoku_ai_medium'),
  ],
};

console.log(JSON.stringify(payload));
