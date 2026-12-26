import {
  BOARD_MASK,
  BOTTOM_MASK,
  CENTER_COL_MASK,
  CENTER_ORDER,
  COLS,
  H1,
  ROWS,
  countBits,
  fastIsWin,
} from "./engine.mjs";

export const DEFAULT_SEED = 20260501;
export const OPPONENT_ID = "opp_tactical_d4";

const INF = 1000000;
const WIN_SCORE = 100000;
const TT_EXACT = 0;
const TT_LOWER = 1;
const TT_UPPER = 2;

function colMask(col) {
  return ((1n << BigInt(ROWS)) - 1n) << BigInt(col * H1);
}

function topMask(col) {
  return 1n << BigInt(col * H1 + (ROWS - 1));
}

function computeWinningPositions(position, mask) {
  // Exact 64-bit Connect Four threat computation (matches directions 1, 7, 6, 8)
  // Vertical
  let r = (position << 1n) & (position << 2n) & (position << 3n);

  // Horizontal
  let p = (position << 7n) & (position << 14n);
  r |= p & (position << 21n);
  r |= p & (position >> 7n);
  p = (position >> 7n) & (position >> 14n);
  r |= p & (position << 7n);
  r |= p & (position >> 21n);

  // Diagonal 6 (down-right)
  p = (position << 6n) & (position << 12n);
  r |= p & (position << 18n);
  r |= p & (position >> 6n);
  p = (position >> 6n) & (position >> 12n);
  r |= p & (position << 6n);
  r |= p & (position >> 18n);

  // Diagonal 8 (up-right)
  p = (position << 8n) & (position << 16n);
  r |= p & (position << 24n);
  r |= p & (position >> 8n);
  p = (position >> 8n) & (position >> 16n);
  r |= p & (position << 8n);
  r |= p & (position >> 24n);

  return r & (BOARD_MASK ^ mask);
}

function evaluate(pos, mask) {
  const opp = mask ^ pos;
  const playable = (mask + BOTTOM_MASK) & BOARD_MASK;

  const myWinSpots = computeWinningPositions(pos, mask);
  const oppWinSpots = computeWinningPositions(opp, mask);

  const myImm = myWinSpots & playable;
  const oppImm = oppWinSpots & playable;

  // Immediate win on turn
  if (myImm !== 0n) return 5000;
  // Opponent has 2+ immediate winning threats (fork we cannot stop in 1 move)
  if (countBits(oppImm) >= 2) return -4000;

  let score = 0;
  // Center control
  score += (countBits(pos & CENTER_COL_MASK) - countBits(opp & CENTER_COL_MASK)) * 12;
  // Adjacent-to-center columns (2 and 4)
  score += (countBits(pos & (colMask(2) | colMask(4))) - countBits(opp & (colMask(2) | colMask(4)))) * 5;
  // Threat counts (total + forcing double-threat bonus)
  const myThreats = countBits(myWinSpots);
  const oppThreats = countBits(oppWinSpots);
  score += (myThreats - oppThreats) * 18;
  score += (countBits(myImm) - countBits(oppImm)) * 45;

  // Odd-even parity bonus on non-immediate threats
  const ODD_ROW_MASK = 0b010101n;
  let oddMask = 0n;
  for (let c = 0; c < COLS; c++) oddMask |= ODD_ROW_MASK << BigInt(c * H1);
  score += (countBits(myWinSpots & oddMask) - countBits(oppWinSpots & oddMask)) * 4;

  return score;
}

function greedyWinBlockChoose(state) {
  const pos = state.turn === 1 ? state.p1 : state.p2;
  const opp = state.turn === 1 ? state.p2 : state.p1;
  const mask = pos | opp;
  const legal = [];
  for (const col of CENTER_ORDER) {
    if ((mask & topMask(col)) === 0n) legal.push(col);
  }
  let nodes = 0;
  // 1. Immediate win
  for (const col of legal) {
    nodes++;
    const move = (mask + (1n << BigInt(col * H1))) & colMask(col);
    if (fastIsWin(pos | move)) return { col, score: WIN_SCORE, depth: 1, nodes, ttHits: 0 };
  }
  // 2. Immediate block
  for (const col of legal) {
    nodes++;
    const move = (mask + (1n << BigInt(col * H1))) & colMask(col);
    if (fastIsWin(opp | move)) return { col, score: -100, depth: 1, nodes, ttHits: 0 };
  }
  // 3. Deterministic center-column preference
  return { col: legal[0], score: 0, depth: 1, nodes, ttHits: 0 };
}

function createNegamaxAgent(id, tier, maxDepth, iterativeDeepening = false) {
  return {
    id,
    tier,
    depth: maxDepth,
    create() {
      return {
        chooseMove(state) {
          const posInit = state.turn === 1 ? state.p1 : state.p2;
          const oppInit = state.turn === 1 ? state.p2 : state.p1;
          const maskInit = posInit | oppInit;

          const tt = new Map();
          let nodes = 0;
          let ttHits = 0;

          function negamax(pos, mask, depth, alpha, beta, movesLeft) {
            nodes++;
            if (movesLeft === 0) return 0;

            const playable = (mask + BOTTOM_MASK) & BOARD_MASK;
            const myWinSpots = computeWinningPositions(pos, mask);
            if ((myWinSpots & playable) !== 0n) {
              return WIN_SCORE + movesLeft;
            }

            if (depth === 0) {
              return evaluate(pos, mask);
            }

            const alphaOrig = alpha;
            const key = pos + mask;
            const entry = tt.get(key);
            let ttMove = -1;
            if (entry && entry.depth >= depth) {
              ttHits++;
              ttMove = entry.bestCol;
              if (entry.flag === TT_EXACT) return entry.score;
              if (entry.flag === TT_LOWER && entry.score > alpha) alpha = entry.score;
              else if (entry.flag === TT_UPPER && entry.score < beta) beta = entry.score;
              if (alpha >= beta) return entry.score;
            } else if (entry) {
              ttMove = entry.bestCol;
            }

            // Deterministic move ordering: TT best move first, then center-first
            const ordered = [];
            if (ttMove !== -1 && (mask & topMask(ttMove)) === 0n) ordered.push(ttMove);
            for (const c of CENTER_ORDER) {
              if (c !== ttMove && (mask & topMask(c)) === 0n) ordered.push(c);
            }

            let bestScore = -INF;
            let bestCol = ordered[0];
            for (const col of ordered) {
              const nextMask = mask | (mask + (1n << BigInt(col * H1))) & colMask(col);
              const nextPos = pos ^ mask; // flip to opponent
              const score = -negamax(nextPos, nextMask, depth - 1, -beta, -alpha, movesLeft - 1);
              if (score > bestScore) {
                bestScore = score;
                bestCol = col;
              }
              if (bestScore > alpha) alpha = bestScore;
              if (alpha >= beta) break;
            }

            let flag = TT_EXACT;
            if (bestScore <= alphaOrig) flag = TT_UPPER;
            else if (bestScore >= beta) flag = TT_LOWER;
            if (tt.size < 250000) {
              tt.set(key, { depth, score: bestScore, flag, bestCol });
            }
            return bestScore;
          }

          const movesLeft = COLS * ROWS - state.movesPlayed;
          const legal = [];
          for (const c of CENTER_ORDER) {
            if ((maskInit & topMask(c)) === 0n) legal.push(c);
          }

          // Check immediate win before search
          for (const col of legal) {
            const move = (maskInit + (1n << BigInt(col * H1))) & colMask(col);
            if (fastIsWin(posInit | move)) {
              return { col, score: WIN_SCORE + movesLeft, depth: 1, nodes: 1, ttHits: 0 };
            }
          }

          const startDepth = iterativeDeepening ? 1 : maxDepth;
          let bestCol = legal[0];
          let bestScore = -INF;
          let reachedDepth = 0;

          for (let d = startDepth; d <= Math.min(maxDepth, movesLeft); d++) {
            const ordered = [bestCol, ...legal.filter((c) => c !== bestCol)];
            let curBestCol = ordered[0];
            let curBestScore = -INF;
            let alpha = -INF;
            const beta = INF;

            for (const col of ordered) {
              const nextMask = maskInit | ((maskInit + (1n << BigInt(col * H1))) & colMask(col));
              const nextPos = posInit ^ maskInit;
              const score = -negamax(nextPos, nextMask, d - 1, -beta, -alpha, movesLeft - 1);
              if (score > curBestScore) {
                curBestScore = score;
                curBestCol = col;
              }
              if (curBestScore > alpha) alpha = curBestScore;
            }

            bestCol = curBestCol;
            bestScore = curBestScore;
            reachedDepth = d;
            if (bestScore >= WIN_SCORE) break; // Forced win found
          }

          return { col: bestCol, score: bestScore, depth: reachedDepth, nodes, ttHits };
        },
      };
    },
  };
}

export const AGENTS = [
  {
    id: "baseline_greedy_c1",
    tier: "baseline",
    depth: 1,
    create() {
      return { chooseMove: greedyWinBlockChoose };
    },
  },
  createNegamaxAgent("tas_alphabeta_id_d8", "tas", 8, true),
];

export function makeOpponent() {
  return createNegamaxAgent(OPPONENT_ID, "opponent", 4, false).create();
}
