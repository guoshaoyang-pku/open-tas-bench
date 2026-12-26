import crypto from "node:crypto";
import * as narabe from "./upstream/src/index.ts";

export { narabe };

export const METRIC_LABEL = "win_speed_score (win: 200-plies, draw: 0, loss: plies-200)";
const INF = 10000000;
const WIN_SCORE = 100000;

export function moveKey(m) {
  if (m.kind === "pass") return "pass";
  if (m.kind === "place") return `p:${m.row},${m.col}`;
  return `m:${m.fromRow},${m.fromCol}->${m.toRow},${m.toCol}`;
}

export function stateKey(state) {
  // Compact canonical board + side-to-move + phase + winner key for TT & hashing
  const b = state.board;
  let s = state.toPlay[0] + "|" + (state.moves.length) + "|";
  for (let i = 0; i < b.length; i++) {
    const c = b[i];
    s += c === null ? "." : c === "black" ? "B" : c === "white" ? "W" : "X";
  }
  if (state.pendingRemoval) s += "|R";
  if (state.pendingShot !== null) s += "|S";
  return s;
}

export function boardKeyOnly(state) {
  const b = state.board;
  let s = state.toPlay[0] + "|";
  for (let i = 0; i < b.length; i++) {
    const c = b[i];
    s += c === null ? "." : c === "black" ? "B" : c === "white" ? "W" : "X";
  }
  if (state.pendingRemoval) s += "|R";
  if (state.pendingShot !== null) s += "|S";
  return s;
}

export function listMoves(state) {
  if (state.status !== narabe.GAME_STATUS.playing) return [];
  const spec = narabe.VARIANT_SPECS[state.settings.variant];
  const size = state.settings.size;

  // Forced pass (e.g., Reversi when player has no flips)
  if (narabe.mustPass(state)) {
    return [{ kind: "pass" }];
  }

  // Piece-movement variants or move phase of Teeko-like variants
  if (spec.movers !== null || spec.checkers || spec.chineseCheckers || narabe.inMovePhase(state)) {
    const moves = [];
    for (let i = 0; i < state.board.length; i++) {
      if (state.board[i] === state.toPlay) {
        const from = narabe.pointOf(size, i);
        const dests = narabe.pieceMoves(state, from);
        for (const to of dests) {
          moves.push({
            kind: "move",
            fromRow: from.row,
            fromCol: from.col,
            toRow: to.row,
            toCol: to.col,
          });
        }
      }
    }
    moves.sort((a, b) => (moveKey(a) < moveKey(b) ? -1 : moveKey(a) > moveKey(b) ? 1 : 0));
    return moves;
  }

  // Placement variants (including dropFour, clearDrop, reversi, notakto, squareFour laying phase)
  const pts = narabe.legalPoints(state);
  const moves = pts.map((p) => ({ kind: "place", row: p.row, col: p.col }));
  moves.sort((a, b) => (moveKey(a) < moveKey(b) ? -1 : moveKey(a) > moveKey(b) ? 1 : 0));
  return moves;
}

export function applyMove(state, move) {
  if (move.kind === "pass") {
    return narabe.passTurn(state);
  }
  if (move.kind === "place") {
    return narabe.playMove(state, { row: move.row, col: move.col });
  }
  return narabe.movePiece(
    state,
    { row: move.fromRow, col: move.fromCol },
    { row: move.toRow, col: move.toCol },
  );
}

/**
 * Pure deterministic static evaluation from the perspective of `perspective` ("black"|"white").
 */
export function evaluateState(state, perspective) {
  if (state.status !== narabe.GAME_STATUS.playing) {
    if (state.winner === perspective) return WIN_SCORE;
    if (state.winner !== null) return -WIN_SCORE;
    return 0;
  }

  const spec = narabe.VARIANT_SPECS[state.settings.variant];
  const size = state.settings.size;
  const board = state.board;
  const opp = narabe.otherStone(perspective);

  // 1. Reversi / Anti-Reversi
  if (spec.flips) {
    const counts = narabe.discCount(board);
    const myDiscs = counts[perspective];
    const oppDiscs = counts[opp];
    const empty = size * size - (myDiscs + oppDiscs);
    const sign = spec.misere ? -1 : 1;

    let cornerDiff = 0;
    let dangerDiff = 0;
    let edgeDiff = 0;
    const corners = [
      [0, 0],
      [0, size - 1],
      [size - 1, 0],
      [size - 1, size - 1],
    ];
    for (const [r, c] of corners) {
      const cell = board[r * size + c];
      if (cell === perspective) cornerDiff++;
      else if (cell === opp) cornerDiff--;
      else {
        const dr = r === 0 ? 1 : -1;
        const dc = c === 0 ? 1 : -1;
        const xCell = board[(r + dr) * size + (c + dc)];
        if (xCell === perspective) dangerDiff++;
        else if (xCell === opp) dangerDiff--;
      }
    }
    for (let i = 1; i < size - 1; i++) {
      for (const idx of [i, (size - 1) * size + i, i * size, i * size + (size - 1)]) {
        if (board[idx] === perspective) edgeDiff++;
        else if (board[idx] === opp) edgeDiff--;
      }
    }
    const mobility = listMoves(state).length;
    const mobTerm = (state.toPlay === perspective ? 1 : -1) * mobility * (spec.misere ? -2 : 4);
    const discWeight = empty <= 12 ? 12 : 1;
    return (
      sign * (myDiscs - oppDiscs) * discWeight +
      sign * cornerDiff * 120 -
      sign * dangerDiff * 25 +
      sign * edgeDiff * 14 +
      mobTerm
    );
  }

  // 2. Breakthrough (pawn race: black starts at bottom moving up to row 0, white moves down to size-1)
  if (spec.movers === "breakthrough") {
    let myCount = 0;
    let oppCount = 0;
    let myAdv = 0;
    let oppAdv = 0;
    let myBest = 0;
    let oppBest = 0;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const cell = board[r * size + c];
        if (cell === null) continue;
        const isBlack = cell === "black";
        const adv = isBlack ? size - 1 - r : r;
        const val = adv * adv * 2 + adv * 5;
        if (cell === perspective) {
          myCount++;
          myAdv += val;
          if (adv > myBest) myBest = adv;
        } else if (cell === opp) {
          oppCount++;
          oppAdv += val;
          if (adv > oppBest) oppBest = adv;
        }
      }
    }
    const myWinBonus = myBest >= size - 2 ? 120 : 0;
    const oppWinPenalty = oppBest >= size - 2 ? 120 : 0;
    return (myCount - oppCount) * 80 + (myAdv - oppAdv) + (myWinBonus - oppWinPenalty);
  }

  // 3. Notakto (single-colour misere 3-in-a-row)
  if (spec.singleColour && spec.misere) {
    // Count how many safe moves remain; prefer leaving odd/even forced trap
    const pts = narabe.legalPoints(state);
    let safe = 0;
    for (const p of pts) {
      const next = narabe.playMove(state, p);
      if (next.status === narabe.GAME_STATUS.playing) safe++;
    }
    const isMyTurn = state.toPlay === perspective;
    // If no safe move on my turn, I lose immediately on next move
    if (safe === 0) return isMyTurn ? -500 : 500;
    return (safe % 2 === 1 ? 1 : -1) * (isMyTurn ? 10 : -10);
  }

  // 4. Square Four (Teeko-style: 4-in-a-row or 2x2 square)
  if (spec.squareWins) {
    let score = 0;
    const dirs = [
      [0, 1],
      [1, 0],
      [1, 1],
      [1, -1],
    ];
    // Score 2x2 squares
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        let my = 0;
        let op = 0;
        for (const [dr, dc] of [[0,0],[0,1],[1,0],[1,1]]) {
          const cell = board[(r + dr) * size + (c + dc)];
          if (cell === perspective) my++;
          else if (cell === opp) op++;
        }
        if (my > 0 && op === 0) score += my * my * 20;
        else if (op > 0 && my === 0) score -= op * op * 20;
      }
    }
    // Score length-4 lines
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        for (const [dr, dc] of dirs) {
          const er = r + 3 * dr;
          const ec = c + 3 * dc;
          if (er < 0 || er >= size || ec < 0 || ec >= size) continue;
          let my = 0;
          let op = 0;
          for (let k = 0; k < 4; k++) {
            const cell = board[(r + k * dr) * size + (c + k * dc)];
            if (cell === perspective) my++;
            else if (cell === opp) op++;
          }
          if (my > 0 && op === 0) score += my * my * 15;
          else if (op > 0 && my === 0) score -= op * op * 15;
        }
      }
    }
    // Mild center bias
    const mid = (size - 1) / 2;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const cell = board[r * size + c];
        if (cell === null) continue;
        const dist = Math.abs(r - mid) + Math.abs(c - mid);
        const w = Math.max(0, 4 - dist) * 3;
        score += cell === perspective ? w : -w;
      }
    }
    return score;
  }

  // 5. Drop Four / Clear Drop / generic line-in-a-row
  const winLen = state.settings.winLength || 4;
  let score = 0;
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  const mid = (size - 1) / 2;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const cell = board[r * size + c];
      if (cell === perspective) score += Math.max(0, 4 - Math.abs(c - mid)) * 4;
      else if (cell === opp) score -= Math.max(0, 4 - Math.abs(c - mid)) * 4;

      for (const [dr, dc] of dirs) {
        const er = r + (winLen - 1) * dr;
        const ec = c + (winLen - 1) * dc;
        if (er < 0 || er >= size || ec < 0 || ec >= size) continue;
        let my = 0;
        let op = 0;
        for (let k = 0; k < winLen; k++) {
          const v = board[(r + k * dr) * size + (c + k * dc)];
          if (v === perspective) my++;
          else if (v === opp) op++;
        }
        if (my > 0 && op === 0) {
          score += my === 3 ? 120 : my === 2 ? 22 : 4;
        } else if (op > 0 && my === 0) {
          score -= op === 3 ? 130 : op === 2 ? 22 : 4;
        }
      }
    }
  }
  return score;
}

function orderMoves(state, moves, ttBestKey) {
  const size = state.settings.size;
  const mid = (size - 1) / 2;
  const spec = narabe.VARIANT_SPECS[state.settings.variant];
  const scored = moves.map((m) => {
    const k = moveKey(m);
    let prio = 0;
    if (ttBestKey && k === ttBestKey) prio += 100000;
    if (m.kind === "place") {
      if (spec.flips) {
        const isCorner = (m.row === 0 || m.row === size - 1) && (m.col === 0 || m.col === size - 1);
        if (isCorner) prio += spec.misere ? -500 : 500;
      } else {
        prio += (size - Math.abs(m.col - mid)) * 2 - Math.abs(m.row - mid);
      }
    } else if (m.kind === "move") {
      // Captures first, then forward progress
      const target = state.board[m.toRow * size + m.toCol];
      if (target !== null) prio += 200;
      const adv = state.toPlay === "black" ? m.fromRow - m.toRow : m.toRow - m.fromRow;
      prio += adv * 10;
    }
    return { m, k, prio };
  });
  scored.sort((a, b) => (b.prio !== a.prio ? b.prio - a.prio : a.k < b.k ? -1 : a.k > b.k ? 1 : 0));
  return scored;
}

/**
 * Deterministic Iterative-Deepening Negamax with Alpha-Beta Pruning + TT.
 * Strictly node-budgeted (zero wall-clock nondeterminism).
 */
export function chooseMoveSearch(state, { maxDepth = 6, nodeBudget = 50000 } = {}) {
  const rootMoves = listMoves(state);
  if (rootMoves.length === 0) return { move: null, nodes: 0, ttHits: 0, depthReached: 0 };
  if (rootMoves.length === 1) return { move: rootMoves[0], nodes: 1, ttHits: 0, depthReached: 1 };

  const tt = new Map();
  let nodes = 0;
  let ttHits = 0;
  let aborted = false;

  function negamax(st, depth, alpha, beta, plyFromRoot) {
    nodes++;
    if (nodes > nodeBudget) {
      aborted = true;
      return 0;
    }

    if (st.status !== narabe.GAME_STATUS.playing) {
      if (st.winner === st.toPlay) return WIN_SCORE - plyFromRoot;
      if (st.winner !== null) return -WIN_SCORE + plyFromRoot;
      return 0;
    }
    if (depth === 0) {
      return evaluateState(st, st.toPlay);
    }

    const key = boardKeyOnly(st);
    const origAlpha = alpha;
    const entry = tt.get(key);
    let ttBestKey = null;
    if (entry) {
      ttBestKey = entry.bestKey;
      if (entry.depth >= depth) {
        ttHits++;
        if (entry.flag === 0) return entry.score;
        if (entry.flag === 1 && entry.score > alpha) alpha = entry.score;
        else if (entry.flag === 2 && entry.score < beta) beta = entry.score;
        if (alpha >= beta) return entry.score;
      }
    }

    const moves = listMoves(st);
    if (moves.length === 0) return evaluateState(st, st.toPlay);

    const ordered = orderMoves(st, moves, ttBestKey);
    let bestScore = -INF;
    let bestKey = ordered[0].k;

    for (const { m, k } of ordered) {
      const next = applyMove(st, m);
      let score;
      if (next.toPlay === st.toPlay) {
        score = negamax(next, depth - 1, alpha, beta, plyFromRoot + 1);
      } else {
        score = -negamax(next, depth - 1, -beta, -alpha, plyFromRoot + 1);
      }
      if (aborted) return 0;
      if (score > bestScore) {
        bestScore = score;
        bestKey = k;
      }
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }

    let flag = 0; // exact
    if (bestScore <= origAlpha) flag = 2; // upper bound
    else if (bestScore >= beta) flag = 1; // lower bound
    if (tt.size < 200000) {
      tt.set(key, { depth, score: bestScore, flag, bestKey });
    }
    return bestScore;
  }

  let bestMove = rootMoves[0];
  let depthReached = 0;

  for (let d = 1; d <= maxDepth; d++) {
    aborted = false;
    const rootEntry = tt.get(boardKeyOnly(state));
    const ordered = orderMoves(state, rootMoves, rootEntry?.bestKey || null);
    let iterBestMove = ordered[0].m;
    let iterBestScore = -INF;
    let alpha = -INF;
    const beta = INF;

    for (const { m } of ordered) {
      const next = applyMove(state, m);
      let score;
      if (next.toPlay === state.toPlay) {
        score = negamax(next, d - 1, alpha, beta, 1);
      } else {
        score = -negamax(next, d - 1, -beta, -alpha, 1);
      }
      if (aborted) break;
      if (score > iterBestScore) {
        iterBestScore = score;
        iterBestMove = m;
      }
      if (score > alpha) alpha = score;
    }

    if (!aborted) {
      bestMove = iterBestMove;
      depthReached = d;
      if (Math.abs(iterBestScore) >= WIN_SCORE - 100) break; // forced win/loss found
    } else {
      break;
    }
  }

  return { move: bestMove, nodes, ttHits, depthReached };
}

/**
 * Shallow depth-1 greedy baseline (zero lookahead beyond immediate position evaluation).
 */
export function chooseMoveBaseline(state) {
  const moves = listMoves(state);
  if (moves.length === 0) return { move: null, nodes: 0, ttHits: 0, depthReached: 0 };
  let bestMove = moves[0];
  let bestScore = -INF;
  const spec = narabe.VARIANT_SPECS[state.settings.variant];

  for (const m of moves) {
    const next = applyMove(state, m);
    let sc;
    if (next.status !== narabe.GAME_STATUS.playing) {
      sc = next.winner === state.toPlay ? WIN_SCORE : next.winner !== null ? -WIN_SCORE : 0;
    } else if (spec.flips) {
      // Pure greedy flip maximizer (classic naive baseline)
      const c = narabe.discCount(next.board);
      sc = c[state.toPlay] - c[narabe.otherStone(state.toPlay)];
    } else {
      sc = evaluateState(next, state.toPlay);
    }
    if (sc > bestScore) {
      bestScore = sc;
      bestMove = m;
    }
  }
  return { move: bestMove, nodes: moves.length, ttHits: 0, depthReached: 1 };
}

export function sha256Hex(obj) {
  const text = typeof obj === "string" ? obj : JSON.stringify(obj);
  return "sha256:" + crypto.createHash("sha256").update(text).digest("hex");
}

export function buildInitialState(scenario) {
  let state = narabe.createGame({ variant: scenario.variant, size: scenario.size }, 0);
  for (const om of scenario.openingMoves || []) {
    if (om.kind === "place" && om.row === undefined) {
      const target = narabe.dropTarget(state.board, state.settings.size, om.col);
      state = narabe.playMove(state, target);
    } else if (om.kind === "place") {
      state = narabe.playMove(state, { row: om.row, col: om.col });
    } else if (om.kind === "move") {
      state = narabe.movePiece(state, { row: om.fromRow, col: om.fromCol }, { row: om.toRow, col: om.toCol });
    }
  }
  return state;
}

export function playEpisode(scenario, agentId) {
  let state = buildInitialState(scenario);
  const actions = [];
  let totalNodes = 0;
  let totalTtHits = 0;
  let maxDepthCompleted = 0;
  let agentMoves = 0;
  let plies = 0;

  while (state.status === narabe.GAME_STATUS.playing && plies < scenario.maxPlies) {
    const side = state.toPlay;
    let choice;
    if (side === scenario.agentColor) {
      if (agentId === "baseline_greedy_d1") {
        choice = chooseMoveBaseline(state);
      } else {
        choice = chooseMoveSearch(state, {
          maxDepth: scenario.tasMaxDepth,
          nodeBudget: scenario.tasNodeBudget,
        });
      }
      totalNodes += choice.nodes;
      totalTtHits += choice.ttHits;
      if (choice.depthReached > maxDepthCompleted) maxDepthCompleted = choice.depthReached;
      agentMoves++;
    } else {
      choice = chooseMoveSearch(state, {
        maxDepth: scenario.opponentDepth,
        nodeBudget: scenario.opponentNodeBudget,
      });
    }

    if (!choice.move) break;
    actions.push({
      ply: plies + 1,
      player: side,
      move: choice.move,
      key: moveKey(choice.move),
    });
    state = applyMove(state, choice.move);
    plies++;
  }

  let outcome = "draw";
  if (state.status !== narabe.GAME_STATUS.playing) {
    if (state.winner === scenario.agentColor) outcome = "win";
    else if (state.winner !== null) outcome = "loss";
    else outcome = "draw";
  } else {
    outcome = "draw_cap";
  }

  const solved = outcome === "win";
  const finalScore =
    outcome === "win" ? 200 - plies : outcome === "loss" ? plies - 200 : 0;

  const actionsHash = sha256Hex(actions);
  const statePayload = {
    variant: scenario.variant,
    size: scenario.size,
    status: state.status,
    winner: state.winner,
    winBy: state.winBy,
    final_board: state.board,
    plies,
  };
  const stateHash = sha256Hex(statePayload);
  const determinismHash = sha256Hex({
    scenario_id: scenario.id,
    agent_id: agentId,
    actions_sha256: actionsHash,
    state_sha256: stateHash,
    final_score: finalScore,
    plies,
    solved,
  });

  return {
    scenario,
    agentId,
    outcome,
    solved,
    finalScore,
    plies,
    agentMoves,
    winner: state.winner,
    winBy: state.winBy,
    status: state.status,
    actions,
    actionsHash,
    stateHash,
    determinismHash,
    totalNodes,
    totalTtHits,
    maxDepthCompleted,
    discCounts: narabe.VARIANT_SPECS[scenario.variant].flips ? narabe.discCount(state.board) : null,
  };
}
