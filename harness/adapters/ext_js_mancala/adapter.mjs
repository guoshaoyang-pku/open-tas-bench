// open-tas-bench adapter for boisedude/mancala-game (MIT, commit 52e2aa5070130aa5e973739d95fbcd978d68bdcb).
// Requires: node --experimental-strip-types --import ./shim_alias.mjs
import crypto from 'node:crypto';
import {
  P1_STORE,
  P2_STORE,
  executeMove,
  finalizeGame,
  getValidMoves,
  isGameOver,
} from '@/lib/mancalaRules';
import { clearTranspositionTable, searchBestMove } from '@/lib/engine';
import { buildSowFrames } from '@/lib/sowing';

export const UPSTREAM_REPO = 'https://github.com/boisedude/mancala-game';
export const UPSTREAM_COMMIT = '52e2aa5070130aa5e973739d95fbcd978d68bdcb';
export const GAME_ID = 'ext_js_mancala';
export const METRIC_LABEL = 'Final stone margin (P1 store - P2 store, higher is better)';

// Fixed deterministic opponent (P2): upstream alpha-beta search at fixed depth 4 / node cap 25k.
export const OPPONENT_CONFIG = {
  maxDepth: 4,
  maxNodes: 25000,
  timeMs: 600000,
  varietyMargin: -1,
  clearTT: true,
};

export const AGENTS = {
  baseline_greedy_d1_v1: {
    tier: 'baseline',
    description: '1-ply greedy max-capture + extra-turn heuristic (no multi-ply search)',
    chooseMove(board, player) {
      const valid = getValidMoves(board, player);
      const store = player === 1 ? P1_STORE : P2_STORE;
      let bestMove = valid[0];
      let bestScore = -Infinity;
      // Tie-break deterministically by pit index descending (closest to own store).
      for (const pit of [...valid].sort((a, b) => b - a)) {
        const { board: next, move } = executeMove(board, pit, player);
        const storeGain = next.pits[store] - board.pits[store];
        const capBonus = (move.capturedStones || 0) * 3;
        const extraBonus = move.extraTurn ? 4 : 0;
        const score = storeGain * 2 + capBonus + extraBonus;
        if (score > bestScore) {
          bestScore = score;
          bestMove = pit;
        }
      }
      return { move: bestMove, nodes: valid.length, depth: 1, exact: false };
    },
  },
  tas_alphabeta_id_v1: {
    tier: 'tas',
    description: 'Upstream engine.ts iterative-deepening negamax alpha-beta (maxDepth=10, maxNodes=250000, varietyMargin=-1)',
    chooseMove(board, player) {
      clearTranspositionTable();
      const res = searchBestMove(board, player, {
        maxDepth: 10,
        maxNodes: 250000,
        timeMs: 600000,
        varietyMargin: -1,
        clearTT: true,
      });
      return { move: res.move, nodes: res.nodes, depth: res.depth, exact: res.exact };
    },
  },
};

function sha256(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex');
}

export function playEpisode(scenario, agentId) {
  const agent = AGENTS[agentId];
  if (!agent) throw new Error(`Unknown agent: ${agentId}`);

  const t0 = performance.now();
  let board = { pits: [...scenario.pits] };
  let player = 1;
  const actions = []; // All moves in turn order: P1:<pit> / P2:<pit>
  const p1Moves = [];
  let totalSowFrames = 0;
  let totalNodes = 0;
  let maxDepthSeen = 0;
  let exactMoves = 0;
  let p1Captures = 0;
  let p1ExtraTurns = 0;
  let ply = 0;
  const maxPlies = 300;
  const stateTrace = [board.pits.join(',')];

  while (!isGameOver(board) && ply < maxPlies) {
    let pick;
    if (player === 1) {
      pick = agent.chooseMove(board, 1);
      totalNodes += pick.nodes;
      if (pick.depth > maxDepthSeen) maxDepthSeen = pick.depth;
      if (pick.exact) exactMoves += 1;
      p1Moves.push(pick.move);
    } else {
      clearTranspositionTable();
      const opp = searchBestMove(board, 2, OPPONENT_CONFIG);
      pick = { move: opp.move, nodes: opp.nodes, depth: opp.depth, exact: opp.exact };
    }

    const before = board;
    const { board: after, move } = executeMove(before, pick.move, player);
    const frames = buildSowFrames(before, move, after, 50);
    totalSowFrames += frames.length;

    if (player === 1) {
      if (move.capturedStones) p1Captures += move.capturedStones;
      if (move.extraTurn) p1ExtraTurns += 1;
    }

    actions.push(`P${player}:${pick.move}`);
    board = after;
    stateTrace.push(`${move.extraTurn ? player : (player === 1 ? 2 : 1)}:${board.pits.join(',')}`);

    if (!move.extraTurn) {
      player = player === 1 ? 2 : 1;
    }
    ply += 1;
  }

  const finished = finalizeGame(board);
  const p1Store = finished.board.pits[P1_STORE];
  const p2Store = finished.board.pits[P2_STORE];
  const margin = p1Store - p2Store;
  const winner = finished.winner;
  const solved = winner === 1;
  const outcome = winner === 1 ? 'win' : winner === 2 ? 'loss' : 'draw';
  const elapsedSec = (performance.now() - t0) / 1000;

  const actionsSha = sha256(JSON.stringify(actions));
  const stateSha = sha256(JSON.stringify({
    initial_pits: scenario.pits,
    trace: stateTrace,
    final_pits: finished.board.pits,
    winner,
    margin,
    total_sow_frames: totalSowFrames,
  }));
  const detPayload = JSON.stringify({
    game_id: GAME_ID,
    commit_sha: UPSTREAM_COMMIT,
    level_id: scenario.level_id,
    rng_seed: scenario.seed,
    agent_id: agentId,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
    final_score: margin,
    frames_or_moves: p1Moves.length,
    solved,
  });
  const determinismHash = sha256(detPayload);

  return {
    actions,
    p1Moves,
    totalPlies: ply,
    p1Store,
    p2Store,
    margin,
    winner,
    outcome,
    solved,
    totalSowFrames,
    totalNodes,
    maxDepthSeen,
    exactMoves,
    p1Captures,
    p1ExtraTurns,
    finalPits: finished.board.pits,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
    determinism_hash: determinismHash,
    elapsed_sec: Number(elapsedSec.toFixed(6)),
    agent_tier: agent.tier,
  };
}
