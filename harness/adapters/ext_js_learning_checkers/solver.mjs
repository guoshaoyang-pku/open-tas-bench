import { LogicalMoveEngine, MachinePlayer, serializeBoard } from "./engine.mjs";

export const DEFAULT_SEED = 42;
export const OPPONENT_ID = "upstream_machine_medium_d3";

export function makeOpponent(version) {
  const machine = new MachinePlayer("medium", version);
  return {
    id: OPPONENT_ID,
    chooseMove(board, color, rules, legal) {
      const mv = machine.chooseBestMove(
        board.cells.map((row) => row.map((c) => (c ? { ...c } : null))),
        color
      );
      if (mv) {
        const matched = legal.find(
          (m) => m.fromX === mv.fromX && m.fromY === mv.fromY && m.toX === mv.toX && m.toY === mv.toY
        );
        if (matched) return { move: matched, nodes: 1, ttHits: 0 };
      }
      return { move: legal[0], nodes: 1, ttHits: 0 };
    },
  };
}

// Baseline agent: upstream greedy / depth-1 material heuristic.
function makeBaselineAgent() {
  return {
    id: "baseline",
    tier: "baseline_d1",
    depth: 1,
    chooseMove(board, color, rules, legal) {
      const machine = new MachinePlayer("easy", rules.version);
      const mv = machine.chooseBestMove(
        board.cells.map((row) => row.map((c) => (c ? { ...c } : null))),
        color
      );
      if (mv) {
        const matched = legal.find(
          (m) => m.fromX === mv.fromX && m.fromY === mv.fromY && m.toX === mv.toX && m.toY === mv.toY
        );
        if (matched) return { move: matched, nodes: legal.length, ttHits: 0 };
      }
      return { move: legal[0], nodes: legal.length, ttHits: 0 };
    },
  };
}

// Positional + material evaluation from `povColor`'s perspective.
function evaluateBoard(board, povColor) {
  let score = 0;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const c = board.get(x, y);
      if (!c) continue;
      let val;
      if (c.isQueen) {
        val = 320;
        // Encourage central king activity.
        const distCenter = Math.abs(x - 3.5) + Math.abs(y - 3.5);
        val += Math.round((7 - distCenter) * 4);
      } else {
        val = 100;
        // Advancement bonus.
        const adv = c.color === "white" ? 7 - y : y;
        val += adv * 7;
        // Keep back-row guard slightly valuable.
        if (adv === 0) val += 14;
        // Center control bonus.
        if (x >= 2 && x <= 5 && y >= 2 && y <= 5) val += 12;
        // Edge safety penalty avoided, slight edge stability.
        if (x === 0 || x === 7) val += 4;
      }
      score += c.color === povColor ? val : -val;
    }
  }
  return score;
}

function orderMoves(moves, board, color) {
  return [...moves].sort((a, b) => {
    const capDiff = b.eatPositions.length - a.eatPositions.length;
    if (capDiff !== 0) return capDiff;
    const pa = board.get(a.fromX, a.fromY);
    const pb = board.get(b.fromX, b.fromY);
    const promA = pa && !pa.isQueen && (color === "white" ? a.toY === 0 : a.toY === 7) ? 1 : 0;
    const promB = pb && !pb.isQueen && (color === "white" ? b.toY === 0 : b.toY === 7) ? 1 : 0;
    if (promB !== promA) return promB - promA;
    const centerA = Math.abs(a.toX - 3.5) + Math.abs(a.toY - 3.5);
    const centerB = Math.abs(b.toX - 3.5) + Math.abs(b.toY - 3.5);
    return centerA - centerB;
  });
}

// TAS solver: deterministic negamax alpha-beta search with transposition table.
function makeTasSolverAgent(depth = 6) {
  const MAX_TT = 100000;
  return {
    id: "tas_solver",
    tier: "alphabeta_tt",
    depth,
    chooseMove(board, color, rules, legal) {
      const tt = new Map();
      let nodes = 0;
      let ttHits = 0;

      function negamax(b, d, alpha, beta, side) {
        nodes++;
        const alphaOrig = alpha;
        const ttKey = `${side}:${d}:${serializeBoard(b)}`;
        const entry = tt.get(ttKey);
        if (entry !== undefined) {
          ttHits++;
          if (entry.flag === "E") return entry.val;
          if (entry.flag === "L" && entry.val > alpha) alpha = entry.val;
          else if (entry.flag === "U" && entry.val < beta) beta = entry.val;
          if (alpha >= beta) return entry.val;
        }

        if (b.isTerminal()) {
          let hasSide = false;
          for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
              const c = b.get(x, y);
              if (c && c.color === side) {
                hasSide = true;
                break;
              }
            }
            if (hasSide) break;
          }
          return hasSide ? 10000 + d : -(10000 + d);
        }

        const moves = LogicalMoveEngine.getAllMoves(b, side, rules);
        if (!moves.length) {
          return -(10000 + d);
        }

        if (d <= 0) {
          return evaluateBoard(b, side);
        }

        const opp = side === "white" ? "black" : "white";
        const ordered = orderMoves(moves, b, side);
        let best = -Infinity;

        for (const mv of ordered) {
          const next = b.clone().applyMove(mv);
          const val = -negamax(next, d - 1, -beta, -alpha, opp);
          if (val > best) best = val;
          if (val > alpha) alpha = val;
          if (alpha >= beta) break;
        }

        if (tt.size < MAX_TT) {
          let flag = "E";
          if (best <= alphaOrig) flag = "U";
          else if (best >= beta) flag = "L";
          tt.set(ttKey, { val: best, flag });
        }
        return best;
      }

      if (legal.length === 1) {
        return { move: legal[0], nodes: 1, ttHits: 0 };
      }

      const opp = color === "white" ? "black" : "white";
      const ordered = orderMoves(legal, board, color);
      let bestMove = ordered[0];
      let bestScore = -Infinity;
      let alpha = -Infinity;
      const beta = Infinity;

      for (const mv of ordered) {
        const next = board.clone().applyMove(mv);
        const val = -negamax(next, depth - 1, -beta, -alpha, opp);
        if (val > bestScore) {
          bestScore = val;
          bestMove = mv;
        }
        if (val > alpha) alpha = val;
      }

      return { move: bestMove, nodes, ttHits };
    },
  };
}

export const AGENTS = [
  { id: "baseline", tier: "baseline_d1", depth: 1, create: () => makeBaselineAgent() },
  { id: "tas_solver", tier: "alphabeta_tt", depth: 6, create: () => makeTasSolverAgent(6) },
];
