/**
 * Deterministic Shogi agents for ext_js_shogi:
 * - greedy_d1: weaker baseline (depth-1 greedy evaluation)
 * - tas_id_ab_d3: iterative-deepening alpha-beta search with deterministic Zobrist TT,
 *   MVV-LVA / check / promotion / killer move ordering
 * - opp_ab_d2: fixed deterministic depth-2 alpha-beta opponent
 */
import {
  MATE_SCORE,
  PIECE_VALUE,
  applyMove,
  undoMove,
  generateLegalMoves,
  evaluate,
  hashPosition,
  isKingInCheck,
  createZobrist,
} from "./engine.mjs";

export const DEFAULT_SEED = 20261226;
export const OPPONENT_ID = "opp_ab_d2";

const TT_EXACT = 0;
const TT_LOWER = 1;
const TT_UPPER = 2;

function scoreMove(m, ttUsi, killerA, killerB) {
  if (ttUsi && m.usi === ttUsi) return 10_000_000;
  let s = 0;
  if (m.capture) {
    s += 1_000_000 + PIECE_VALUE[m.capture] * 10 - (PIECE_VALUE[m.kind] || 0);
  }
  if (m.givesCheck) s += 500_000;
  if (m.promote) s += 200_000;
  if (killerA && m.usi === killerA) s += 100_000;
  else if (killerB && m.usi === killerB) s += 90_000;
  if (!m.drop) s += 10_000;
  return s;
}

function makeGreedyAgent() {
  return {
    id: "greedy_d1",
    tier: "baseline",
    depth: 1,
    chooseMove(shogi, legalMoves) {
      let nodes = 0;
      let bestMove = legalMoves[0];
      let bestScore = -Infinity;
      for (let i = 0; i < legalMoves.length; i++) {
        const m = legalMoves[i];
        const undo = applyMove(shogi, m);
        nodes++;
        const score = -evaluate(shogi);
        undoMove(shogi, undo);
        if (score > bestScore) {
          bestScore = score;
          bestMove = m;
        }
      }
      return { move: bestMove, score: bestScore, nodes, ttHits: 0 };
    },
  };
}

function makeAlphaBetaAgent({ id, tier, depth, iterativeDeepening, useTT, seed }) {
  const zobrist = createZobrist(seed);
  const tt = useTT ? new Map() : null;

  return {
    id,
    tier,
    depth,
    chooseMove(shogi, rootLegal) {
      let nodes = 0;
      let ttHits = 0;
      const killers = Array.from({ length: depth + 4 }, () => [null, null]);

      const storeKiller = (ply, usi) => {
        if (killers[ply][0] !== usi) {
          killers[ply][1] = killers[ply][0];
          killers[ply][0] = usi;
        }
      };

      function negamax(remDepth, alpha, beta, ply) {
        nodes++;
        const alphaOrig = alpha;
        const hashKey = useTT ? hashPosition(shogi, zobrist) : 0n;
        let ttUsi = null;

        if (useTT) {
          const entry = tt.get(hashKey);
          if (entry && entry.depth >= remDepth) {
            ttHits++;
            ttUsi = entry.bestUsi;
            if (entry.flag === TT_EXACT) return entry.score;
            if (entry.flag === TT_LOWER && entry.score > alpha) alpha = entry.score;
            else if (entry.flag === TT_UPPER && entry.score < beta) beta = entry.score;
            if (alpha >= beta) return entry.score;
          } else if (entry) {
            ttUsi = entry.bestUsi;
          }
        }

        if (remDepth === 0) {
          return evaluate(shogi);
        }

        const legal = ply === 0 ? rootLegal : generateLegalMoves(shogi);
        if (legal.length === 0) {
          const inCheck = isKingInCheck(shogi, shogi.turn);
          return inCheck ? -(MATE_SCORE - ply) : 0;
        }

        const kA = killers[ply][0];
        const kB = killers[ply][1];
        const scored = legal.map((m) => ({
          m,
          s: scoreMove(m, ttUsi, kA, kB),
        }));
        scored.sort((a, b) => {
          if (b.s !== a.s) return b.s - a.s;
          return a.m.usi < b.m.usi ? -1 : a.m.usi > b.m.usi ? 1 : 0;
        });

        let bestScore = -Infinity;
        let bestUsi = scored[0].m.usi;

        // Deterministic interior-node quiet-drop cap to control Shogi branching factor
        // while always keeping ALL captures, checks, promotions, TT moves, killers, and board moves.
        let quietDropsSeen = 0;
        const maxQuietDrops = ply === 0 ? 999 : remDepth >= 2 ? 12 : 8;

        for (let i = 0; i < scored.length; i++) {
          const m = scored[i].m;
          const isTactical = m.capture || m.givesCheck || m.promote || m.usi === ttUsi || m.usi === kA || m.usi === kB;
          if (m.drop && !isTactical) {
            quietDropsSeen++;
            if (quietDropsSeen > maxQuietDrops) continue;
          }

          const undo = applyMove(shogi, m);
          const score = -negamax(remDepth - 1, -beta, -alpha, ply + 1);
          undoMove(shogi, undo);

          if (score > bestScore) {
            bestScore = score;
            bestUsi = m.usi;
          }
          if (score > alpha) alpha = score;
          if (alpha >= beta) {
            if (!m.capture) storeKiller(ply, m.usi);
            break;
          }
        }

        if (useTT) {
          let flag = TT_EXACT;
          if (bestScore <= alphaOrig) flag = TT_UPPER;
          else if (bestScore >= beta) flag = TT_LOWER;
          tt.set(hashKey, { depth: remDepth, score: bestScore, flag, bestUsi });
        }

        return bestScore;
      }

      let bestMove = rootLegal[0];
      let bestScore = -Infinity;
      const startDepth = iterativeDeepening ? 1 : depth;

      for (let d = startDepth; d <= depth; d++) {
        let localBest = rootLegal[0];
        let localScore = -Infinity;
        const hashKey = useTT ? hashPosition(shogi, zobrist) : 0n;
        const entry = useTT ? tt.get(hashKey) : null;
        const ttUsi = entry ? entry.bestUsi : bestMove.usi;

        const ordered = rootLegal.map((m) => ({
          m,
          s: scoreMove(m, ttUsi, killers[0][0], killers[0][1]),
        }));
        ordered.sort((a, b) => {
          if (b.s !== a.s) return b.s - a.s;
          return a.m.usi < b.m.usi ? -1 : a.m.usi > b.m.usi ? 1 : 0;
        });

        let alpha = -Infinity;
        const beta = Infinity;

        for (let i = 0; i < ordered.length; i++) {
          const m = ordered[i].m;
          const undo = applyMove(shogi, m);
          const score = -negamax(d - 1, -beta, -alpha, 1);
          undoMove(shogi, undo);

          if (score > localScore) {
            localScore = score;
            localBest = m;
          }
          if (score > alpha) alpha = score;
        }

        bestMove = localBest;
        bestScore = localScore;
        if (useTT) {
          tt.set(hashKey, { depth: d, score: bestScore, flag: TT_EXACT, bestUsi: bestMove.usi });
        }
        // Forced mate found cleanly
        if (bestScore > MATE_SCORE - 100) break;
      }

      return { move: bestMove, score: bestScore, nodes, ttHits };
    },
  };
}

export const AGENTS = [
  {
    id: "greedy_d1",
    tier: "baseline",
    depth: 1,
    create: () => makeGreedyAgent(),
  },
  {
    id: "tas_id_ab_d3",
    tier: "tas_search",
    depth: 3,
    create: (seed = DEFAULT_SEED) =>
      makeAlphaBetaAgent({
        id: "tas_id_ab_d3",
        tier: "tas_search",
        depth: 3,
        iterativeDeepening: true,
        useTT: true,
        seed,
      }),
  },
];

export function makeOpponent() {
  return makeAlphaBetaAgent({
    id: OPPONENT_ID,
    tier: "opponent",
    depth: 2,
    iterativeDeepening: false,
    useTT: true,
    seed: 0x1337c0de,
  });
}
