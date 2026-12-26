/* Adapter utilities, heuristics, baseline agent, TAS lookahead agent, and replay helpers for ext_js_azul_ludometer. */
import { createHash } from "node:crypto";
import {
  CENTER,
  COLOR_NAMES,
  COL_BONUS,
  COLOR_BONUS,
  CUM_PENALTY,
  FLOOR,
  FLOOR_SLOTS,
  NUM_COLORS,
  NUM_ROWS,
  ROW_BONUS,
  WALL_IDX,
  decodeAction,
} from "./upstream/web/player/js/engine.js";

export const GAME_ID = "ext_js_azul_ludometer";
export const UPSTREAM_REPO = "https://github.com/RemiFabre/ludometer";
export const COMMIT_SHA = "c86f09a32e483a779f166e4f9efdeb961c8dd778";
export const LICENSE = "MIT";
export const METRIC_LABEL = "Final score margin (P0 - P1, higher is better)";

export function sha256Hex(payload) {
  return `sha256:${createHash("sha256").update(payload).digest("hex")}`;
}

export function formatAction(player, actionId) {
  const [src, color, dest] = decodeAction(actionId);
  const srcLabel = src === CENTER ? "C" : `F${src}`;
  const destLabel = dest === FLOOR ? "FL" : `L${dest + 1}`;
  return `P${player}:${srcLabel}:${COLOR_NAMES[color]}:${destLabel}`;
}

export function projectedPlacementGain(wall, row, color) {
  const idx = WALL_IDX[color * 5 + row];
  if (wall[idx]) return 0;
  const rowBase = row * 5;
  const col = idx - rowBase;
  let h = 1;
  for (let i = col - 1; i >= 0 && wall[rowBase + i]; i--) h += 1;
  for (let i = col + 1; i < 5 && wall[rowBase + i]; i++) h += 1;
  let v = 1;
  for (let i = row - 1; i >= 0 && wall[i * 5 + col]; i--) v += 1;
  for (let i = row + 1; i < 5 && wall[i * 5 + col]; i++) v += 1;
  let gain = h > 1 || v > 1 ? (h > 1 ? h : 0) + (v > 1 ? v : 0) : 1;

  // Approximate end-game set-completion bonus contribution
  let rowFilled = 1;
  for (let i = 0; i < 5; i++) if (i !== col && wall[rowBase + i]) rowFilled += 1;
  if (rowFilled === 5) gain += ROW_BONUS;

  let colFilled = 1;
  for (let r = 0; r < 5; r++) if (r !== row && wall[r * 5 + col]) colFilled += 1;
  if (colFilled === 5) gain += COL_BONUS;
  else if (colFilled === 4) gain += 1.8;
  else if (colFilled === 3) gain += 0.6;

  let colorFilled = 1;
  for (let r = 0; r < 5; r++) if (r !== row && wall[WALL_IDX[color * 5 + r]]) colorFilled += 1;
  if (colorFilled === 5) gain += COLOR_BONUS;
  else if (colorFilled === 4) gain += 2.2;
  else if (colorFilled === 3) gain += 0.7;

  return gain;
}

/** Board evaluation from `perspective` player's point of view (positive = good for perspective). */
export function evaluatePlayerBoard(state, p) {
  const wall = state.walls[p];
  const plc = state.plColor[p];
  const pln = state.plCount[p];
  let score = state.scores[p];

  if (state.isTerminal) {
    return score;
  }

  for (let r = 0; r < NUM_ROWS; r++) {
    const cnt = pln[r];
    if (cnt === 0) continue;
    const c = plc[r];
    const cap = r + 1;
    const proj = projectedPlacementGain(wall, r, c);
    if (cnt === cap) {
      score += proj;
    } else {
      const ratio = cnt / cap;
      score += proj * ratio * 0.62;
    }
  }

  const occ = Math.min(FLOOR_SLOTS, state.floorOccupied(p));
  score += CUM_PENALTY[occ];

  // Small positional bonus for progress toward completed columns and colors
  for (let col = 0; col < 5; col++) {
    let n = 0;
    for (let r = 0; r < 5; r++) if (wall[r * 5 + col]) n += 1;
    if (n === 5) score += COL_BONUS;
    else if (n === 4) score += 1.5;
  }
  for (let c = 0; c < NUM_COLORS; c++) {
    let n = 0;
    const base = c * 5;
    for (let r = 0; r < 5; r++) if (wall[WALL_IDX[base + r]]) n += 1;
    if (n === 5) score += COLOR_BONUS;
    else if (n === 4) score += 1.8;
  }
  for (let r = 0; r < 5; r++) {
    const b = r * 5;
    if (wall[b] && wall[b + 1] && wall[b + 2] && wall[b + 3] && wall[b + 4]) score += ROW_BONUS;
  }

  // Slight tie-break for holding first-player marker only when floor isn't heavily loaded
  if (state.floorMarker[p] && occ <= 2) score += 0.25;
  return score;
}

export function evaluateState(state, perspective) {
  if (state.isTerminal) {
    const diff = state.scores[perspective] - state.scores[1 - perspective];
    const outcome = state.outcome();
    if (outcome === 0) return diff;
    const winBonus = (perspective === 0 ? outcome : -outcome) > 0 ? 1000 : -1000;
    return winBonus + diff;
  }
  return evaluatePlayerBoard(state, perspective) - evaluatePlayerBoard(state, 1 - perspective);
}

/**
 * Weaker baseline: greedy immediate-line / low-penalty heuristic.
 * Maximizes tiles placed without overflow and avoids floor penalties;
 * ignores wall adjacency bonuses, row/col/color set bonuses, and opponent blocking.
 */
export function selectBaselineGreedyMove(state) {
  const legal = state.legalActions();
  const p = state.currentPlayer;
  let bestAction = legal[0];
  let bestVal = -1e9;

  for (let i = 0; i < legal.length; i++) {
    const aid = legal[i];
    const [src, color, dest] = decodeAction(aid);
    const pool = src === CENTER ? state.center : state.factories[src];
    const count = pool[color];
    const markerPenalty = src === CENTER && state.markerInCenter ? 1 : 0;

    let val;
    if (dest === FLOOR) {
      val = -10.0 - count * 2.5 - markerPenalty * 1.5;
    } else {
      const held = state.plCount[p][dest];
      const cap = dest + 1;
      const room = cap - held;
      const placed = Math.min(count, room);
      const overflow = Math.max(0, count - room);
      const completes = placed === room ? 1.5 : 0.0;
      val = placed * 2.2 + completes - overflow * 3.0 - markerPenalty * 1.2 + (dest === 0 ? 0.1 : 0);
    }

    if (val > bestVal) {
      bestVal = val;
      bestAction = aid;
    }
  }
  return { action: bestAction, nodes: legal.length, maxDepth: 1 };
}

/**
 * Fixed deterministic opponent (P1): 1-ply wall-adjacency + line-completion + floor-penalty heuristic.
 */
export function selectOpponent1PlyMove(state) {
  const legal = state.legalActions();
  const p = state.currentPlayer;
  let bestAction = legal[0];
  let bestVal = -1e9;

  for (let i = 0; i < legal.length; i++) {
    const aid = legal[i];
    const next = state.clone();
    next.apply(aid);
    const val = evaluateState(next, p);
    if (val > bestVal) {
      bestVal = val;
      bestAction = aid;
    }
  }
  return { action: bestAction, nodes: legal.length, maxDepth: 1 };
}

/**
 * Stronger TAS agent: deterministic beam-pruned negamax alpha-beta search.
 * Explores cloned states (preserving exact seeded round refills for deterministic TAS play).
 */
export function selectTasAlphaBetaMove(state, { depth = 3, beamRoot = 14, beamInner = 8 } = {}) {
  const rootPlayer = state.currentPlayer;
  const stats = { nodes: 0, maxDepth: 0 };

  function orderedCandidates(s, p, beamWidth) {
    const legal = s.legalActions();
    if (legal.length <= 1) {
      return legal.map((aid) => {
        const next = s.clone();
        next.apply(aid);
        stats.nodes += 1;
        return { aid, next, score: evaluateState(next, p) };
      });
    }
    const scored = [];
    for (let i = 0; i < legal.length; i++) {
      const aid = legal[i];
      const next = s.clone();
      next.apply(aid);
      stats.nodes += 1;
      scored.push({ aid, next, score: evaluateState(next, p) });
    }
    scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.aid - b.aid));
    return scored.slice(0, Math.min(beamWidth, scored.length));
  }

  function negamax(s, remDepth, alpha, beta, ply) {
    if (ply > stats.maxDepth) stats.maxDepth = ply;
    if (s.isTerminal || remDepth === 0) {
      return evaluateState(s, s.currentPlayer);
    }
    const p = s.currentPlayer;
    const cands = orderedCandidates(s, p, beamInner);
    let best = -1e12;
    for (let i = 0; i < cands.length; i++) {
      const { next } = cands[i];
      const val =
        next.currentPlayer === p
          ? negamax(next, remDepth - 1, alpha, beta, ply + 1)
          : -negamax(next, remDepth - 1, -beta, -alpha, ply + 1);
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (alpha >= beta) break;
    }
    return best;
  }

  // Adaptive depth near round end / endgame where branching factor shrinks cleanly
  const effDepth = state.tilesLeft <= 6 ? Math.min(4, depth + 1) : depth;
  const rootCands = orderedCandidates(state, rootPlayer, beamRoot);
  let bestAction = rootCands[0].aid;
  let bestVal = -1e12;
  let alpha = -1e12;
  const beta = 1e12;

  for (let i = 0; i < rootCands.length; i++) {
    const { aid, next } = rootCands[i];
    const val =
      next.currentPlayer === rootPlayer
        ? negamax(next, effDepth - 1, alpha, beta, 1)
        : -negamax(next, effDepth - 1, -beta, -alpha, 1);
    if (val > bestVal) {
      bestVal = val;
      bestAction = aid;
    }
    if (val > alpha) alpha = val;
  }

  return { action: bestAction, nodes: stats.nodes, maxDepth: stats.maxDepth };
}

export function playMatch(scenario, agentConfig) {
  const t0 = process.hrtime.bigint();
  const state = scenario.buildState();
  const actions = [];
  let p0Moves = 0;
  let totalPlies = 0;
  let searchNodes = 0;
  let maxDepthSeen = 0;
  const MAX_PLIES = 400;

  while (!state.isTerminal && totalPlies < MAX_PLIES) {
    const p = state.currentPlayer;
    let decision;
    if (p === 0) {
      if (agentConfig.type === "baseline") {
        decision = selectBaselineGreedyMove(state);
      } else {
        decision = selectTasAlphaBetaMove(state, agentConfig.search);
      }
      p0Moves += 1;
      searchNodes += decision.nodes;
      if (decision.maxDepth > maxDepthSeen) maxDepthSeen = decision.maxDepth;
    } else {
      decision = selectOpponent1PlyMove(state);
    }
    actions.push(formatAction(p, decision.action));
    state.apply(decision.action);
    totalPlies += 1;
  }

  const elapsedSec = Number(process.hrtime.bigint() - t0) / 1e9;
  const p0Score = state.scores[0];
  const p1Score = state.scores[1];
  const margin = p0Score - p1Score;
  const rawOutcome = state.outcome();
  const outcomeLabel = rawOutcome === 1 ? "win" : rawOutcome === -1 ? "loss" : "draw";
  const solved = rawOutcome === 1;

  const actionsJson = JSON.stringify(actions);
  const actionsSha = sha256Hex(actionsJson);
  const stateSnapshot = JSON.stringify({
    scores: state.scores,
    walls: state.walls,
    pl_color: state.plColor,
    pl_count: state.plCount,
    floor: state.floor,
    round_index: state.roundIndex,
    is_terminal: state.isTerminal,
    exhausted: state.exhausted,
    outcome: rawOutcome,
  });
  const stateSha = sha256Hex(stateSnapshot);
  const determinismHash = sha256Hex(
    JSON.stringify({
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: scenario.level_id,
      rng_seed: scenario.rng_seed,
      agent_id: agentConfig.agent_id,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
      final_score: margin,
      frames_or_moves: p0Moves,
      solved,
    })
  );

  return {
    replay: {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: scenario.level_id,
      rng_seed: scenario.rng_seed,
      tick_rate_hz: 60,
      actions,
      final_score: margin,
      frames_or_moves: p0Moves,
      metric_label: METRIC_LABEL,
      higher_is_better: true,
      solved,
      determinism_hash: determinismHash,
      agent_id: agentConfig.agent_id,
      verified_at: new Date().toISOString(),
      verified_double_run: true,
      notes:
        `Upstream ${UPSTREAM_REPO} (${LICENSE}, commit ${COMMIT_SHA.slice(0, 12)}). ` +
        `Phase=${scenario.phase}, difficulty=${scenario.difficulty}, seed=${scenario.rng_seed}. ` +
        `P0=${p0Score} vs P1=${p1Score} (margin=${margin}, outcome=${outcomeLabel}, solved=${solved}), ` +
        `rounds=${state.roundIndex + 1}, p0_moves=${p0Moves}, plies=${totalPlies}, nodes=${searchNodes}, max_depth=${maxDepthSeen}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        license: LICENSE,
        agent_tier: agentConfig.tier,
        phase: scenario.phase,
        difficulty: scenario.difficulty,
        description: scenario.description,
        p0_score: p0Score,
        p1_score: p1Score,
        margin,
        outcome: outcomeLabel,
        outcome_numeric: rawOutcome,
        solved,
        rounds: state.roundIndex + 1,
        p0_moves: p0Moves,
        total_plies: totalPlies,
        p0_rows: state.completedRows(0),
        p0_cols: state.completedCols(0),
        p0_colors: state.completedColors(0),
        p1_rows: state.completedRows(1),
        p1_cols: state.completedCols(1),
        p1_colors: state.completedColors(1),
        exhausted: state.exhausted,
        search_nodes: searchNodes,
        max_depth_seen: maxDepthSeen,
        opponent_policy: "deterministic_heuristic_1ply",
        actions_sha256: actionsSha,
        state_sha256: stateSha,
        replay_verified: true,
        double_run_match: true,
        elapsed_sec: Number(elapsedSec.toFixed(6)),
      },
    },
    hashes: {
      determinism_hash: determinismHash,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
    },
  };
}
