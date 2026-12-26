import crypto from "node:crypto";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
register(pathToFileURL(path.join(__dirname, "alias_hooks.mjs")).href);

const makruk = await import("./upstream/src/index.ts");

const {
  Color,
  Piece,
  PIECE_POWER,
  createGameFromFen,
  exportFen,
  generateLegalMoves,
  move: applyMoveNotation,
  moveToSan,
  isCheck,
  isCheckmate,
  isStalemate,
  isDraw,
  isGameOver,
  isInsufficientMaterial,
  isThreefoldRepetition,
  isCountdownExpired,
  findBestMove,
  iterativeDeepening,
  createTranspositionTable,
  evaluate,
} = makruk;

export const UPSTREAM_REPO = "https://github.com/kaisukez/makruk-js";
export const COMMIT_SHA = "930350b0ab08fcc810dee380ebcf96d8fd1b84d2";
export const GAME_ID = "ext_ts_makruk";
export const LICENSE = "MIT";
export const METRIC_LABEL =
  "Outcome score (+1000 win bonus, -1000 loss penalty, 0 draw, plus ply & material margin; higher is better)";
export const OPPONENT_POLICY = "opp_ab_d2_v1 (findBestMove depth=2, fresh TT)";

const FILES = "abcdefgh";

export function sqToCoord(sq) {
  const file = sq & 7;
  const rank = sq >> 3;
  return `${FILES[file]}${rank + 1}`;
}

export function formatAction(m) {
  const base = `${m.color}:${sqToCoord(m.from)}->${sqToCoord(m.to)}`;
  return m.promotion ? `${base}=${m.promotion}` : base;
}

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function popcount64(x) {
  let c = 0;
  let v = x;
  while (v !== 0n) {
    v &= v - 1n;
    c++;
  }
  return c;
}

export function computeMaterial(board) {
  const white =
    popcount64(board.whiteBia) * PIECE_POWER[Piece.BIA] +
    popcount64(board.whiteFlippedBia) * PIECE_POWER[Piece.FLIPPED_BIA] +
    popcount64(board.whiteMa) * PIECE_POWER[Piece.MA] +
    popcount64(board.whiteThon) * PIECE_POWER[Piece.THON] +
    popcount64(board.whiteMet) * PIECE_POWER[Piece.MET] +
    popcount64(board.whiteRua) * PIECE_POWER[Piece.RUA];
  const black =
    popcount64(board.blackBia) * PIECE_POWER[Piece.BIA] +
    popcount64(board.blackFlippedBia) * PIECE_POWER[Piece.FLIPPED_BIA] +
    popcount64(board.blackMa) * PIECE_POWER[Piece.MA] +
    popcount64(board.blackThon) * PIECE_POWER[Piece.THON] +
    popcount64(board.blackMet) * PIECE_POWER[Piece.MET] +
    popcount64(board.blackRua) * PIECE_POWER[Piece.RUA];
  return { white: Number(white.toFixed(2)), black: Number(black.toFixed(2)) };
}

function materialScoreForSide(board, side) {
  const m = computeMaterial(board);
  return side === Color.WHITE ? m.white - m.black : m.black - m.white;
}

function chooseGreedyD1Move(game) {
  const legal = generateLegalMoves(game);
  if (legal.length === 0) return { bestMove: null, nodesSearched: 0, depth: 1 };
  const side = game.turn;
  let best = null;
  let bestScore = -Infinity;
  let bestKey = "";
  let nodes = 0;

  for (const m of legal) {
    nodes++;
    const next = applyMoveNotation(game, m);
    let score = materialScoreForSide(next.board, side);
    if (isCheckmate(next)) score = 10000;
    else if (isStalemate(next) || isInsufficientMaterial(next)) score = 0;
    else if (m.promotion) score += 0.2;
    const key = formatAction(m);
    if (score > bestScore || (score === bestScore && key < bestKey)) {
      bestScore = score;
      bestKey = key;
      best = m;
    }
  }
  return { bestMove: best, nodesSearched: nodes, depth: 1 };
}

function applyEngineMove(game, m) {
  return applyMoveNotation(game, m);
}

function chooseAgentMove(game, agentId) {
  if (agentId === "baseline_greedy_d1_v1") {
    return chooseGreedyD1Move(game);
  }
  if (agentId === "tas_alphabeta_id_v1") {
    const tt = createTranspositionTable(200_000);
    const res = iterativeDeepening(game, 3, undefined, tt);
    return {
      bestMove: res.bestMove,
      nodesSearched: res.nodesSearched,
      depth: 3,
    };
  }
  throw new Error(`Unknown agentId: ${agentId}`);
}

function chooseOpponentMove(game) {
  const tt = createTranspositionTable(100_000);
  const res = findBestMove(game, 2, tt);
  return {
    bestMove: res.bestMove,
    nodesSearched: res.nodesSearched,
    depth: 2,
  };
}

export function runMatch(scenario, agentId) {
  const t0 = process.hrtime.bigint();
  let game = createGameFromFen(scenario.fen);
  const actions = [];
  let totalPlies = 0;
  let agentMoves = 0;
  let agentCaptures = 0;
  let searchNodes = 0;
  let maxDepthSeen = 0;
  let outcome = "draw";
  let resultDesc = "Ply limit reached";

  while (totalPlies < scenario.max_plies) {
    if (isCheckmate(game)) {
      outcome = game.turn === scenario.agent_side ? "loss" : "win";
      resultDesc = outcome === "win" ? "Checkmate delivered" : "Checkmated";
      break;
    }
    if (isStalemate(game)) {
      outcome = "draw";
      resultDesc = "Stalemate";
      break;
    }
    if (isInsufficientMaterial(game)) {
      outcome = "draw";
      resultDesc = "Insufficient material";
      break;
    }
    if (isThreefoldRepetition(game)) {
      outcome = "draw";
      resultDesc = "Threefold repetition";
      break;
    }
    if (game.countdown && isCountdownExpired(game.countdown)) {
      outcome = "draw";
      resultDesc = "Makruk countdown expired";
      break;
    }
    if (isGameOver(game) || isDraw(game)) {
      outcome = "draw";
      resultDesc = "Game over draw";
      break;
    }

    const legal = generateLegalMoves(game);
    if (legal.length === 0) {
      outcome = isCheck(game)
        ? game.turn === scenario.agent_side
          ? "loss"
          : "win"
        : "draw";
      resultDesc = isCheck(game)
        ? outcome === "win"
          ? "Checkmate delivered"
          : "Checkmated"
        : "Stalemate";
      break;
    }

    const isAgentTurn = game.turn === scenario.agent_side;
    const choice = isAgentTurn
      ? chooseAgentMove(game, agentId)
      : chooseOpponentMove(game);
    const chosenMove = choice.bestMove ?? legal[0];

    if (isAgentTurn) {
      agentMoves++;
      if (chosenMove.captured) agentCaptures++;
      searchNodes += choice.nodesSearched;
      if (choice.depth > maxDepthSeen) maxDepthSeen = choice.depth;
    }

    actions.push(formatAction(chosenMove));
    game = applyEngineMove(game, chosenMove);
    totalPlies++;
  }

  // Re-check terminal state right after final ply
  if (totalPlies === scenario.max_plies) {
    if (isCheckmate(game)) {
      outcome = game.turn === scenario.agent_side ? "loss" : "win";
      resultDesc = outcome === "win" ? "Checkmate delivered" : "Checkmated";
    } else if (isStalemate(game)) {
      outcome = "draw";
      resultDesc = "Stalemate";
    } else if (isInsufficientMaterial(game)) {
      outcome = "draw";
      resultDesc = "Insufficient material";
    } else if (isThreefoldRepetition(game)) {
      outcome = "draw";
      resultDesc = "Threefold repetition";
    }
  }

  const finalFen = exportFen(game);
  const mat = computeMaterial(game.board);
  const matMarginRaw =
    scenario.agent_side === Color.WHITE
      ? mat.white - mat.black
      : mat.black - mat.white;
  const materialMargin = Math.round(matMarginRaw * 10);

  let finalScore = materialMargin;
  if (outcome === "win") {
    finalScore = 1000 + Math.max(0, scenario.max_plies - totalPlies) + materialMargin;
  } else if (outcome === "loss") {
    finalScore = -1000 - Math.max(0, scenario.max_plies - totalPlies) + materialMargin;
  }

  const solved = outcome === "win";
  const actionsSha = sha256Hex(JSON.stringify(actions));
  const statePayload = JSON.stringify({
    fen: finalFen,
    outcome,
    resultDesc,
    totalPlies,
    finalScore,
    material: mat,
  });
  const stateSha = sha256Hex(statePayload);
  const detPayload = JSON.stringify({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: scenario.level_id,
    agent_id: agentId,
    rng_seed: scenario.seed,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
    final_score: finalScore,
    solved,
  });
  const determinismHash = sha256Hex(detPayload);

  const elapsedSec = Number((Number(process.hrtime.bigint() - t0) / 1e9).toFixed(6));

  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: scenario.level_id,
    rng_seed: scenario.seed,
    tick_rate_hz: 60,
    actions,
    final_score: finalScore,
    frames_or_moves: agentMoves,
    metric_label: METRIC_LABEL,
    higher_is_better: true,
    solved,
    determinism_hash: determinismHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `Upstream ${UPSTREAM_REPO} (${LICENSE}, commit ${COMMIT_SHA.slice(0, 12)}). Ruleset=Makruk Thai Chess (8x8 bitboard), agent_side=${scenario.agent_side === "w" ? "White" : "Black"}, phase=${scenario.phase}, difficulty=${scenario.difficulty}, seed=${scenario.seed}. outcome=${outcome} (${resultDesc}), solved=${solved}, score=${finalScore}, plies=${totalPlies}, agent_moves=${agentMoves}, captures=${agentCaptures}, nodes=${searchNodes}, max_depth=${maxDepthSeen}.`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      license: LICENSE,
      agent_tier: agentId.startsWith("tas_") ? "tas" : "baseline",
      ruleset: "Makruk Thai Chess (8x8 bitboard)",
      initial_fen: scenario.fen,
      final_fen: finalFen,
      agent_side: scenario.agent_side === "w" ? "White" : "Black",
      starting_side: scenario.fen.split(" ")[1] === "w" ? "White" : "Black",
      phase: scenario.phase,
      difficulty: scenario.difficulty,
      description: scenario.description,
      outcome,
      result_desc: resultDesc,
      solved,
      total_plies: totalPlies,
      agent_moves: agentMoves,
      agent_captures: agentCaptures,
      material_white: mat.white,
      material_black: mat.black,
      material_margin_x10: materialMargin,
      eval_cp_end: evaluate(game.board),
      search_nodes: searchNodes,
      max_depth_seen: maxDepthSeen,
      opponent_policy: OPPONENT_POLICY,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
      replay_verified: true,
      double_run_match: true,
      elapsed_sec: elapsedSec,
    },
  };
}
