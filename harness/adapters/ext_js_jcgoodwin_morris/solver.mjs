import {
  ADJ,
  LABEL_TO_IDX,
  MILLS,
  MILLS_BY_NODE,
  NUM_NODES,
  applyMoveInPlace,
  boardString,
  cloneState,
  createInitialState,
  getLegalMoves,
  getOutcome,
  isInMill,
  moveKey,
  undoMoveInPlace,
} from "./shim.mjs";

export const DEFAULT_SEED = 20260691;
export const OPPONENT_ID = "opp_mill_d1";

export const AGENTS = [
  { id: "baseline", tier: "baseline", searchDepth: 1 },
  { id: "tas_solver", tier: "tas", searchDepth: 3 },
];

// Count positional features from perspective of `me` (1 or 2).
function evaluate(state, me) {
  const opp = me === 1 ? 2 : 1;
  const board = state.board;
  const myTotal = me === 1 ? state.inHand1 + state.onBoard1 : state.inHand2 + state.onBoard2;
  const oppTotal = opp === 1 ? state.inHand1 + state.onBoard1 : state.inHand2 + state.onBoard2;
  const myOn = me === 1 ? state.onBoard1 : state.onBoard2;
  const oppOn = opp === 1 ? state.onBoard1 : state.onBoard2;

  let myMills = 0;
  let oppMills = 0;
  let myTwo = 0;
  let oppTwo = 0;

  for (let i = 0; i < MILLS.length; i++) {
    const [a, b, c] = MILLS[i];
    const va = board[a];
    const vb = board[b];
    const vc = board[c];
    const mc = (va === me ? 1 : 0) + (vb === me ? 1 : 0) + (vc === me ? 1 : 0);
    const oc = (va === opp ? 1 : 0) + (vb === opp ? 1 : 0) + (vc === opp ? 1 : 0);
    if (mc === 3) myMills++;
    else if (oc === 3) oppMills++;
    else if (mc === 2 && oc === 0) myTwo++;
    else if (oc === 2 && mc === 0) oppTwo++;
  }

  let myMob = 0;
  let oppMob = 0;
  let myDegree = 0;
  let oppDegree = 0;
  for (let i = 0; i < NUM_NODES; i++) {
    const v = board[i];
    if (v === 0) continue;
    const nbrs = ADJ[i];
    if (v === me) {
      myDegree += nbrs.length;
      for (let j = 0; j < nbrs.length; j++) if (board[nbrs[j]] === 0) myMob++;
    } else {
      oppDegree += nbrs.length;
      for (let j = 0; j < nbrs.length; j++) if (board[nbrs[j]] === 0) oppMob++;
    }
  }

  // Piece advantage dominates strongly; mills, threats, mobility, and intersection degree guide play.
  let score = 0;
  score += (myTotal - oppTotal) * 260;
  score += (myOn - oppOn) * 10;
  score += (myMills - oppMills) * 45;
  score += (myTwo - oppTwo) * 28;
  score += (myMob - oppMob) * 7;
  score += (myDegree - oppDegree) * 3;
  return score;
}

function orderMoves(moves, state) {
  const opp = state.turn === 1 ? 2 : 1;
  return moves
    .map((m) => {
      let prio = 0;
      if (m.capture !== -1) prio += 1000;
      // Prefer blocking opponent 2-in-a-row
      const lines = MILLS_BY_NODE[m.to];
      for (let i = 0; i < lines.length; i++) {
        const [a, b, c] = lines[i];
        const oc =
          (state.board[a] === opp ? 1 : 0) +
          (state.board[b] === opp ? 1 : 0) +
          (state.board[c] === opp ? 1 : 0);
        if (oc === 2) prio += 200;
      }
      prio += ADJ[m.to].length * 10;
      return { m, prio, key: moveKey(m) };
    })
    .sort((a, b) => (b.prio !== a.prio ? b.prio - a.prio : a.key.localeCompare(b.key)))
    .map((x) => x.m);
}

// Greedy mill baseline: takes immediate mill capture, blocks opponent mill, else picks highest degree.
function pickBaselineMove(state, counter) {
  const moves = getLegalMoves(state);
  const me = state.turn;
  const opp = me === 1 ? 2 : 1;
  let best = null;
  let bestScore = -Infinity;
  let bestKey = "";

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    counter.nodes++;
    let s = 0;
    if (m.capture !== -1) {
      s += 500;
      // Prefer removing an opponent piece that belongs to a 2-in-a-row threat
      const capLines = MILLS_BY_NODE[m.capture];
      for (let j = 0; j < capLines.length; j++) {
        const [a, b, c] = capLines[j];
        const oc =
          (state.board[a] === opp ? 1 : 0) +
          (state.board[b] === opp ? 1 : 0) +
          (state.board[c] === opp ? 1 : 0);
        if (oc === 2) s += 30;
      }
    }
    // Bonus for blocking opponent's 2-in-a-row
    const toLines = MILLS_BY_NODE[m.to];
    for (let j = 0; j < toLines.length; j++) {
      const [a, b, c] = toLines[j];
      const oc =
        (state.board[a] === opp ? 1 : 0) +
        (state.board[b] === opp ? 1 : 0) +
        (state.board[c] === opp ? 1 : 0);
      if (oc === 2) s += 120;
      const mc =
        (state.board[a] === me ? 1 : 0) +
        (state.board[b] === me ? 1 : 0) +
        (state.board[c] === me ? 1 : 0);
      if (mc === 1 && oc === 0) s += 15;
    }
    s += ADJ[m.to].length * 4;
    const k = moveKey(m);
    if (s > bestScore || (s === bestScore && k < bestKey)) {
      bestScore = s;
      best = m;
      bestKey = k;
    }
  }
  return best;
}

// Deterministic opponent: depth-1 tactical evaluator (takes mills, evaluates full board state).
function pickOpponentMove(state, counter) {
  const me = state.turn;
  const moves = orderMoves(getLegalMoves(state), state);
  let best = moves[0];
  let bestScore = -Infinity;
  let bestKey = "";

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    counter.nodes++;
    applyMoveInPlace(state, m);
    const out = getOutcome(state);
    let s;
    if (out === me) s = 100000 - state.plies;
    else if (out === (me === 1 ? 2 : 1)) s = -100000 + state.plies;
    else if (out === 3) s = 0;
    else s = evaluate(state, me);
    undoMoveInPlace(state, m);
    const k = moveKey(m);
    if (s > bestScore || (s === bestScore && k < bestKey)) {
      bestScore = s;
      best = m;
      bestKey = k;
    }
  }
  return best;
}

function negamax(state, depth, alpha, beta, rootPlayer, counter) {
  counter.nodes++;
  const out = getOutcome(state);
  if (out !== 0) {
    if (out === 3) return 0;
    const val = out === 1 ? 100000 - state.plies : -100000 + state.plies;
    return state.turn === 1 ? val : -val;
  }
  if (depth === 0) {
    return evaluate(state, state.turn);
  }

  let moves = orderMoves(getLegalMoves(state), state);
  // Keep branching factor fast and bounded in flying phase
  if (moves.length > 28) moves = moves.slice(0, 28);

  let best = -Infinity;
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    applyMoveInPlace(state, m);
    const score = -negamax(state, depth - 1, -beta, -alpha, rootPlayer, counter);
    undoMoveInPlace(state, m);
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }
  return best;
}

function pickTasMove(state, depth, counter) {
  const me = state.turn;
  let moves = orderMoves(getLegalMoves(state), state);
  if (moves.length === 1) return moves[0];
  let best = moves[0];
  let bestScore = -Infinity;
  let bestKey = "";
  let alpha = -Infinity;
  const beta = Infinity;

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    applyMoveInPlace(state, m);
    const score = -negamax(state, depth - 1, -beta, -alpha, me, counter);
    undoMoveInPlace(state, m);
    const k = moveKey(m);
    if (score > bestScore || (score === bestScore && k < bestKey)) {
      bestScore = score;
      best = m;
      bestKey = k;
    }
    if (score > alpha) alpha = score;
  }
  return best;
}

export function playOpeningMatch(prefix, agentDef) {
  const state = createInitialState();
  const actions = [];
  const counter = { nodes: 0 };

  // Apply deterministic opening prefix.
  for (const lbl of prefix) {
    const to = LABEL_TO_IDX.get(lbl);
    if (to === undefined || state.board[to] !== 0) {
      throw new Error(`Invalid opening prefix square: ${lbl}`);
    }
    const m = { type: "place", player: state.turn, from: -1, to, capture: -1 };
    actions.push(moveKey(m));
    applyMoveInPlace(state, m);
  }

  let outcomeCode = getOutcome(state);
  while (outcomeCode === 0) {
    let move;
    if (state.turn === 1) {
      if (agentDef.id === "baseline") {
        move = pickBaselineMove(state, counter);
      } else {
        // Use depth 3 in placement/midgame, depth 2 if flying creates huge branching
        const d = state.onBoard1 === 3 || state.onBoard2 === 3 ? 2 : agentDef.searchDepth;
        move = pickTasMove(state, d, counter);
      }
    } else {
      move = pickOpponentMove(state, counter);
    }
    if (!move) break;
    actions.push(moveKey(move));
    applyMoveInPlace(state, move);
    outcomeCode = getOutcome(state);
  }

  const whitePieces = state.inHand1 + state.onBoard1;
  const blackPieces = state.inHand2 + state.onBoard2;
  const pieceDiff = whitePieces - blackPieces;
  const outcome = outcomeCode === 1 ? "win" : outcomeCode === 2 ? "loss" : "draw";

  return {
    actions,
    outcome,
    solved: outcome === "win",
    whitePieces,
    blackPieces,
    pieceDiff,
    plies: state.plies,
    finalBoard: boardString(state),
    searchNodes: counter.nodes,
  };
}
