// Deterministic Reversi/Othello agents using unmodified upstream Game and StaticEvaluation.
import path from "node:path";
import { pathToFileURL } from "node:url";

export const DEFAULT_SEED = 20260681;
export const OPPONENT_ID = "opp_static_d1";

const REVERSAI_DIR = process.env.REVERSAI_DIR || "/dev/shm/reversai_tas";
const { default: Game } = await import(pathToFileURL(path.join(REVERSAI_DIR, "src/game.js")).href);
const { default: StaticEvaluation } = await import(
  pathToFileURL(path.join(REVERSAI_DIR, "src/static.evaluation.js")).href
);

// Matches upstream StaticEvaluation.staticWeights matrix for fast move ordering.
const POS_WEIGHTS = [
  [4, -3, 2, 2, 2, 2, -3, 4],
  [-3, -4, -1, -1, -1, -1, -4, -3],
  [2, -1, 1, 0, 0, 1, -1, 2],
  [2, -1, 0, 1, 1, 0, -1, 2],
  [2, -1, 0, 1, 1, 0, -1, 2],
  [2, -1, 1, 0, 0, 1, -1, 2],
  [-3, -4, -1, -1, -1, -1, -4, -3],
  [4, -3, 2, 2, 2, 2, -3, 4],
];

export function fastCloneGame(src) {
  const dst = Object.create(Game.prototype);
  dst.BOARD_LENGTH = src.BOARD_LENGTH;
  dst.STATE = src.STATE;
  dst.BLACK_PIECE = src.BLACK_PIECE;
  dst.WHITE_PIECE = src.WHITE_PIECE;
  dst.previousNoMoveCount = src.previousNoMoveCount;
  dst.board = [
    src.board[0].slice(),
    src.board[1].slice(),
    src.board[2].slice(),
    src.board[3].slice(),
    src.board[4].slice(),
    src.board[5].slice(),
    src.board[6].slice(),
    src.board[7].slice(),
  ];
  dst.blackPiecesCount = src.blackPiecesCount;
  dst.whitePiecesCount = src.whitePiecesCount;
  dst.surroundingCells = new Set(src.surroundingCells);
  dst.state = src.state;
  const sw = [];
  let len = 0;
  for (const key of Object.keys(src.sandwiches)) {
    sw[key] = src.sandwiches[key].slice();
    len += 1;
  }
  sw.length = len;
  dst.sandwiches = sw;
  return dst;
}

export function isTerminal(game) {
  return (
    game.state === game.STATE.WIN_BLACK ||
    game.state === game.STATE.WIN_WHITE ||
    game.state === game.STATE.DRAW
  );
}

export function legalMovesSorted(game) {
  const moves = Object.keys(game.sandwiches).filter((k) => k !== "length");
  moves.sort((a, b) => {
    const [ra, ca] = Game.cellToIndex(a);
    const [rb, cb] = Game.cellToIndex(b);
    const dw = POS_WEIGHTS[rb][cb] - POS_WEIGHTS[ra][ca];
    if (dw !== 0) return dw;
    return a < b ? -1 : a > b ? 1 : 0;
  });
  return moves;
}

function terminalScore(game, isMaxBlack) {
  const diff = isMaxBlack
    ? game.blackPiecesCount - game.whitePiecesCount
    : game.whitePiecesCount - game.blackPiecesCount;
  if (diff > 0) return 10000 + diff;
  if (diff < 0) return -10000 + diff;
  return 0;
}

function chooseGreedyFlip(game) {
  const moves = Object.keys(game.sandwiches).filter((k) => k !== "length").sort();
  let bestMove = moves[0];
  let bestFlips = -1;
  for (const m of moves) {
    const flips = game.sandwiches[m].length;
    if (flips > bestFlips) {
      bestFlips = flips;
      bestMove = m;
    }
  }
  return { move: bestMove, nodes: moves.length };
}

function chooseStaticD1(game, isMaxBlack) {
  const moves = Object.keys(game.sandwiches).filter((k) => k !== "length").sort();
  let bestMove = moves[0];
  let bestVal = -Infinity;
  let nodes = 0;
  for (const m of moves) {
    const child = fastCloneGame(game);
    child.placePiece(m);
    nodes += 1;
    const val = isTerminal(child)
      ? terminalScore(child, isMaxBlack)
      : StaticEvaluation.staticEvaluation(fastCloneGame(child), isMaxBlack);
    if (val > bestVal) {
      bestVal = val;
      bestMove = m;
    }
  }
  return { move: bestMove, nodes };
}

function chooseAlphaBeta(game, depth, isMaxBlack) {
  let nodes = 0;
  const maxState = isMaxBlack ? game.STATE.BLACK_TURN : game.STATE.WHITE_TURN;

  function search(node, d, alpha, beta) {
    nodes += 1;
    if (isTerminal(node)) {
      return terminalScore(node, isMaxBlack);
    }
    if (d === 0) {
      return StaticEvaluation.staticEvaluation(fastCloneGame(node), isMaxBlack);
    }
    const moves = legalMovesSorted(node);
    if (moves.length === 0) {
      return StaticEvaluation.staticEvaluation(fastCloneGame(node), isMaxBlack);
    }

    const maximizing = node.state === maxState;
    if (maximizing) {
      let best = -Infinity;
      for (const m of moves) {
        const child = fastCloneGame(node);
        child.placePiece(m);
        const val = search(child, d - 1, alpha, beta);
        if (val > best) best = val;
        if (val > alpha) alpha = val;
        if (beta <= alpha) break;
      }
      return best;
    }
    let best = Infinity;
    for (const m of moves) {
      const child = fastCloneGame(node);
      child.placePiece(m);
      const val = search(child, d - 1, alpha, beta);
      if (val < best) best = val;
      if (val < beta) beta = val;
      if (beta <= alpha) break;
    }
    return best;
  }

  const rootMoves = legalMovesSorted(game);
  let bestMove = rootMoves[0];
  let bestVal = -Infinity;
  let alpha = -Infinity;
  const beta = Infinity;

  for (const m of rootMoves) {
    const child = fastCloneGame(game);
    child.placePiece(m);
    const val = search(child, depth - 1, alpha, beta);
    if (val > bestVal || (val === bestVal && m < bestMove)) {
      bestVal = val;
      bestMove = m;
    }
    if (val > alpha) alpha = val;
  }
  return { move: bestMove, nodes };
}

export const AGENTS = [
  {
    id: "baseline",
    tier: "baseline",
    depth: 1,
    description: "Greedy disc-flip maximizer with lexicographic tie-break",
    choose: (game) => chooseGreedyFlip(game),
  },
  {
    id: "tas_solver",
    tier: "tas",
    depth: 4,
    description: "Depth-4 alpha-beta minimax using upstream StaticEvaluation with forced-pass turn handling and positional move ordering",
    choose: (game) => chooseAlphaBeta(game, 4, true),
  },
];

export function playOpeningMatch(prefix, agentDef) {
  const game = new Game();
  const actions = [];

  for (const cell of prefix) {
    if (!Object.prototype.hasOwnProperty.call(game.sandwiches, cell)) {
      throw new Error(`Illegal opening move "${cell}" in prefix [${prefix.join(",")}]`);
    }
    const actor = game.state === game.STATE.BLACK_TURN ? "B" : "W";
    game.placePiece(cell);
    actions.push(`${actor}:${cell}`);
  }

  let totalNodes = 0;
  let maxPlies = 128;
  while (!isTerminal(game) && maxPlies > 0) {
    maxPlies -= 1;
    const isBlack = game.state === game.STATE.BLACK_TURN;
    const res = isBlack ? agentDef.choose(game) : chooseStaticD1(game, false);
    totalNodes += res.nodes;
    game.placePiece(res.move);
    actions.push(`${isBlack ? "B" : "W"}:${res.move}`);
  }

  const blackDiscs = game.blackPiecesCount;
  const whiteDiscs = game.whitePiecesCount;
  const discDiff = blackDiscs - whiteDiscs;
  const outcome = discDiff > 0 ? "win" : discDiff < 0 ? "loss" : "draw";
  const finalBoard = game.board.map((row) => row.join("")).join("/");

  return {
    actions,
    plies: actions.length - prefix.length,
    totalPlies: actions.length,
    blackDiscs,
    whiteDiscs,
    discDiff,
    outcome,
    finalBoard,
    totalNodes,
  };
}
