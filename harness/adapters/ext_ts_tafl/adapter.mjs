import crypto from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

// Load unmodified upstream TypeScript source under Node v22.24.0 --experimental-transform-types
globalThis.require = require;
const upstreamMod = await import("./upstream/src/index.ts");
export const {
  Piece,
  Tafl,
  TaflBoard,
  TaflRepetitionOutcome,
  TaflRule,
  TaflRuleSet,
  TaflSide,
} = upstreamMod;

export const UPSTREAM_REPO = "https://github.com/demircancelebi/tafl";
export const UPSTREAM_COMMIT = "0051d73b2bb2c2969a5982bbe03aa27f80ecb189";
export const UPSTREAM_LICENSE = "MIT";
export const GAME_ID = "ext_ts_tafl";
export const METRIC_LABEL =
  "Outcome score (+1000 win bonus, -1000 loss penalty, 0 draw, plus ply & material margin; higher is better)";

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

export function formatAction(side, action) {
  const s = side === TaflSide.ATTACKER ? "A" : "D";
  return `${s}:${action.from.r},${action.from.c}->${action.to.r},${action.to.c}`;
}

export function parseBoardString(board) {
  return board.map((row) => row.join("")).join("/");
}

export function resolvePresetBoard(scenario) {
  if (scenario.board) return scenario.board.map((r) => r.slice());
  if (scenario.board_preset === "TaflBoard._7_BRANDUBH") return TaflBoard._7_BRANDUBH.map((r) => r.slice());
  if (scenario.board_preset === "TaflBoard._9_TABLUT") return TaflBoard._9_TABLUT.map((r) => r.slice());
  return TaflBoard._11_CLASSIC.map((r) => r.slice());
}

export function buildRules(scenario, { saveActions = true } = {}) {
  return {
    ...TaflRuleSet.COPENHAGEN,
    ...scenario.rules,
    [TaflRule.STARTING_SIDE]: scenario.starting_side,
    [TaflRule.SAVE_BOARD_HISTORY]: true,
    [TaflRule.SAVE_ACTIONS]: saveActions,
  };
}

export function countPieces(board) {
  let attackers = 0;
  let defenders = 0;
  let king = null;
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[r].length; c++) {
      const p = board[r][c];
      if (p === Piece.PA) attackers++;
      else if (p === Piece.PD) defenders++;
      else if (p === Piece.PK) king = { r, c };
    }
  }
  return { attackers, defenders, king };
}

function isLineClear(board, r1, c1, r2, c2) {
  if (r1 !== r2 && c1 !== c2) return false;
  const dr = Math.sign(r2 - r1);
  const dc = Math.sign(c2 - c1);
  let r = r1 + dr;
  let c = c1 + dc;
  while (r !== r2 || c !== c2) {
    if (board[r][c] !== Piece.__) return false;
    r += dr;
    c += dc;
  }
  return board[r2][c] === Piece.__;
}

function evaluateFromDefender(tafl, state) {
  const board = state.board;
  const n = board.length;
  const { attackers, defenders, king } = countPieces(board);
  if (!king) return -9500;

  const edgeEscape = Boolean(state.rules?.[TaflRule.EDGE_ESCAPE]);
  const center = (n - 1) / 2;

  // Material: defenders are scarce, attackers plentiful
  let score = defenders * 18 - attackers * 10;

  // Escape targets
  const corners = [
    { r: 0, c: 0 },
    { r: 0, c: n - 1 },
    { r: n - 1, c: 0 },
    { r: n - 1, c: n - 1 },
  ];

  let minEscapeDist = 99;
  let clearEscapeLines = 0;

  if (edgeEscape) {
    const edgeTargets = [
      { r: 0, c: king.c },
      { r: n - 1, c: king.c },
      { r: king.r, c: 0 },
      { r: king.r, c: n - 1 },
    ];
    for (const t of edgeTargets) {
      const d = Math.abs(king.r - t.r) + Math.abs(king.c - t.c);
      if (d < minEscapeDist) minEscapeDist = d;
      if (d > 0 && isLineClear(board, king.r, king.c, t.r, t.c)) {
        clearEscapeLines++;
      }
    }
    if (king.r === 0 || king.r === n - 1 || king.c === 0 || king.c === n - 1) {
      score += 500;
    }
  } else {
    for (const t of corners) {
      const d = Math.abs(king.r - t.r) + Math.abs(king.c - t.c);
      if (d < minEscapeDist) minEscapeDist = d;
      if (king.r === t.r || king.c === t.c) {
        if (isLineClear(board, king.r, king.c, t.r, t.c)) {
          clearEscapeLines += 2;
        } else {
          score += 14;
        }
      }
    }
  }

  // Reward advancing King toward escape squares
  score += (n - minEscapeDist) * 14;
  score += clearEscapeLines * 110;

  // Slight penalty for lingering in center once midgame develops
  const distFromCenter = Math.abs(king.r - center) + Math.abs(king.c - center);
  score += Math.min(distFromCenter, 4) * 3;

  // King threat / adjacency
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  let adjAttackers = 0;
  let adjDefenders = 0;
  for (const [dr, dc] of dirs) {
    const nr = king.r + dr;
    const nc = king.c + dc;
    if (nr < 0 || nr >= n || nc < 0 || nc >= n) {
      adjAttackers += 0.5;
      continue;
    }
    const p = board[nr][nc];
    if (p === Piece.PA) adjAttackers++;
    else if (p === Piece.PD) adjDefenders++;
  }
  const captureNeed = Number(state.rules?.[TaflRule.ATTACKER_COUNT_TO_CAPTURE] ?? 4);
  if (captureNeed === 2) {
    score -= adjAttackers * 48;
  } else {
    score -= adjAttackers * 22;
  }
  score += adjDefenders * 10;

  return Math.round(score);
}

export function evaluateState(tafl, state, perspectiveSide) {
  if (state.result?.finished) {
    if (!state.result.winner) return 0;
    return state.result.winner === perspectiveSide ? 10000 : -10000;
  }
  const defScore = evaluateFromDefender(tafl, state);
  return perspectiveSide === TaflSide.DEFENDER ? defScore : -defScore;
}

function compareActionsDeterministic(a, b) {
  if (a.from.r !== b.from.r) return a.from.r - b.from.r;
  if (a.from.c !== b.from.c) return a.from.c - b.from.c;
  if (a.to.r !== b.to.r) return a.to.r - b.to.r;
  return a.to.c - b.to.c;
}

function orderActions(tafl, state, actions) {
  const n = state.board.length;
  const side = tafl.turnSide(state);
  const { king } = countPieces(state.board);
  const edgeEscape = Boolean(state.rules?.[TaflRule.EDGE_ESCAPE]);
  const scored = actions.map((action) => {
    const piece = state.board[action.from.r][action.from.c];
    let prio = 0;
    if (piece === Piece.PK) {
      prio += 60;
      if (edgeEscape) {
        if (action.to.r === 0 || action.to.r === n - 1 || action.to.c === 0 || action.to.c === n - 1) {
          prio += 500;
        }
      } else {
        const isCorner =
          (action.to.r === 0 || action.to.r === n - 1) &&
          (action.to.c === 0 || action.to.c === n - 1);
        if (isCorner) prio += 1000;
        const dBefore = Math.min(action.from.r, n - 1 - action.from.r) + Math.min(action.from.c, n - 1 - action.from.c);
        const dAfter = Math.min(action.to.r, n - 1 - action.to.r) + Math.min(action.to.c, n - 1 - action.to.c);
        prio += (dBefore - dAfter) * 12;
      }
    } else if (side === TaflSide.ATTACKER && king) {
      const distBefore = Math.abs(action.from.r - king.r) + Math.abs(action.from.c - king.c);
      const distAfter = Math.abs(action.to.r - king.r) + Math.abs(action.to.c - king.c);
      prio += (distBefore - distAfter) * 5;
      if (distAfter === 1) prio += 25;
    } else if (side === TaflSide.DEFENDER && king) {
      const distAfter = Math.abs(action.to.r - king.r) + Math.abs(action.to.c - king.c);
      if (distAfter === 1) prio += 10;
    }
    return { action, prio };
  });
  scored.sort((x, y) => {
    if (y.prio !== x.prio) return y.prio - x.prio;
    return compareActionsDeterministic(x.action, y.action);
  });
  return scored.map((s) => s.action);
}

export function chooseGreedyD1(tafl, state) {
  const side = tafl.turnSide(state);
  const actions = orderActions(tafl, state, tafl.getPossibleActions(state));
  let bestAction = actions[0];
  let bestScore = -Infinity;
  let nodes = 0;

  for (const action of actions) {
    const next = tafl.act(state, action);
    nodes++;
    const s = evaluateState(tafl, next, side);
    if (s > bestScore) {
      bestScore = s;
      bestAction = action;
    }
    if (s >= 10000) break;
  }
  return { action: bestAction, score: bestScore, nodes, depthReached: 1 };
}

export function chooseAlphaBetaID(tafl, state, maxDepth, nodeBudget) {
  const rootSide = tafl.turnSide(state);
  const rootActions = orderActions(tafl, state, tafl.getPossibleActions(state));
  if (rootActions.length === 1) {
    return { action: rootActions[0], score: 0, nodes: 1, depthReached: 1 };
  }

  let nodes = 0;
  let aborted = false;
  const tt = new Map();

  function negamax(s, depth, alpha, beta, sideToMove) {
    if (nodes >= nodeBudget) {
      aborted = true;
      return evaluateState(tafl, s, sideToMove);
    }
    nodes++;

    if (s.result?.finished) {
      if (!s.result.winner) return 0;
      return s.result.winner === sideToMove ? 10000 + depth : -10000 - depth;
    }
    if (depth === 0) {
      return evaluateState(tafl, s, sideToMove);
    }

    const key = `${sideToMove}|${parseBoardString(s.board)}`;
    const cached = tt.get(key);
    if (cached && cached.depth >= depth) {
      return cached.score;
    }

    const actions = orderActions(tafl, s, tafl.getPossibleActions(s));
    if (actions.length === 0) return -10000 - depth;

    const nextSide = sideToMove === TaflSide.ATTACKER ? TaflSide.DEFENDER : TaflSide.ATTACKER;
    let best = -Infinity;
    for (const action of actions) {
      const child = tafl.act(s, action);
      const val = -negamax(child, depth - 1, -beta, -alpha, nextSide);
      if (aborted) return best === -Infinity ? val : best;
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (alpha >= beta) break;
    }

    if (!aborted && tt.size < 40000) {
      tt.set(key, { depth, score: best });
    }
    return best;
  }

  let bestAction = rootActions[0];
  let bestScore = -Infinity;
  let depthReached = 0;

  for (let d = 1; d <= maxDepth; d++) {
    aborted = false;
    let iterBestAction = bestAction;
    let iterBestScore = -Infinity;
    let alpha = -Infinity;
    const beta = Infinity;
    const nextSide = rootSide === TaflSide.ATTACKER ? TaflSide.DEFENDER : TaflSide.ATTACKER;

    for (const action of rootActions) {
      const child = tafl.act(state, action);
      const val = -negamax(child, d - 1, -beta, -alpha, nextSide);
      if (aborted && d > 1) break;
      if (val > iterBestScore) {
        iterBestScore = val;
        iterBestAction = action;
      }
      if (val > alpha) alpha = val;
      if (val >= 10000) break;
    }

    if (!aborted || d === 1) {
      bestAction = iterBestAction;
      bestScore = iterBestScore;
      depthReached = d;
      // Promote best move to front for next iteration
      const idx = rootActions.indexOf(bestAction);
      if (idx > 0) {
        rootActions.splice(idx, 1);
        rootActions.unshift(bestAction);
      }
      if (bestScore >= 10000) break;
    } else {
      break;
    }
  }

  return { action: bestAction, score: bestScore, nodes, depthReached };
}

export function runMatch(scenario, agentId) {
  const tafl = new Tafl();
  const initialBoard = resolvePresetBoard(scenario);
  const rules = buildRules(scenario, { saveActions: false });
  let state = tafl.initialState({ board: initialBoard, rules });

  const actions = [];
  let agentMoves = 0;
  let searchNodes = 0;
  let maxDepthSeen = 0;
  let agentCaptures = 0;

  const agentSide = scenario.agent_side;
  const oppSide = agentSide === TaflSide.ATTACKER ? TaflSide.DEFENDER : TaflSide.ATTACKER;

  const t0 = process.hrtime.bigint();

  for (let ply = 0; ply < scenario.max_plies; ply++) {
    if (state.result?.finished) break;
    const side = tafl.turnSide(state);
    const possible = tafl.getPossibleActions(state);
    if (possible.length === 0) break;

    let decision;
    if (side === agentSide) {
      if (agentId === "baseline_greedy_d1_v1") {
        decision = chooseGreedyD1(tafl, state);
      } else {
        decision = chooseAlphaBetaID(tafl, state, scenario.tas_max_depth, scenario.tas_node_budget);
      }
      agentMoves++;
      searchNodes += decision.nodes;
      if (decision.depthReached > maxDepthSeen) maxDepthSeen = decision.depthReached;
    } else {
      decision = chooseAlphaBetaID(tafl, state, scenario.opp_depth, scenario.opp_node_budget);
    }

    const beforeCounts = countPieces(state.board);
    state = tafl.act(state, decision.action);
    const afterCounts = countPieces(state.board);
    if (side === agentSide) {
      const cap =
        side === TaflSide.ATTACKER
          ? Math.max(0, beforeCounts.defenders - afterCounts.defenders)
          : Math.max(0, beforeCounts.attackers - afterCounts.attackers);
      agentCaptures += cap;
    }
    actions.push(formatAction(side, decision.action));
  }

  const elapsedSec = Number(process.hrtime.bigint() - t0) / 1e9;
  const totalPlies = actions.length;
  const finalCounts = countPieces(state.board);

  let outcome = "draw";
  let resultDesc = "max_plies_draw";
  if (state.result?.finished) {
    resultDesc = state.result.desc || "finished";
    if (!state.result.winner) outcome = "draw";
    else if (state.result.winner === agentSide) outcome = "win";
    else outcome = "loss";
  }

  const solved = outcome === "win";
  const materialMargin =
    agentSide === TaflSide.DEFENDER
      ? finalCounts.defenders * 2 - finalCounts.attackers
      : finalCounts.attackers - finalCounts.defenders * 2;
  const plyBonus = scenario.max_plies - totalPlies;
  let finalScore = materialMargin;
  if (outcome === "win") finalScore = 1000 + plyBonus + materialMargin;
  else if (outcome === "loss") finalScore = -1000 - plyBonus + materialMargin;

  const finalBoardStr = parseBoardString(state.board);
  const actionsSha = sha256Hex(JSON.stringify(actions));
  const statePayload = JSON.stringify({
    level_id: scenario.level_id,
    agent_id: agentId,
    outcome,
    result_desc: resultDesc,
    total_plies: totalPlies,
    final_score: finalScore,
    final_board: finalBoardStr,
    attackers_left: finalCounts.attackers,
    defenders_left: finalCounts.defenders,
    king_pos: finalCounts.king,
  });
  const stateSha = sha256Hex(statePayload);
  const determinismHash = sha256Hex(`${actionsSha}|${stateSha}|${finalScore}|${solved}`);

  return {
    level_id: scenario.level_id,
    agent_id: agentId,
    actions,
    final_score: finalScore,
    frames_or_moves: agentMoves,
    solved,
    outcome,
    result_desc: resultDesc,
    total_plies: totalPlies,
    agent_captures: agentCaptures,
    attackers_left: finalCounts.attackers,
    defenders_left: finalCounts.defenders,
    king_pos: finalCounts.king,
    material_margin: materialMargin,
    search_nodes: searchNodes,
    max_depth_seen: maxDepthSeen,
    final_board: finalBoardStr,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
    determinism_hash: determinismHash,
    elapsed_sec: Number(elapsedSec.toFixed(6)),
    opp_side: oppSide,
  };
}
