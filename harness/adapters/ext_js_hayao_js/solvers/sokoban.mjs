import * as h from "../core/hayao_bundle.mjs";
import { SOKOBAN_MOVE_NAMES, SOKOBAN_MAX_MOVES_PER_LEVEL } from "../adapter.mjs";

const MOVE_TO_CODE = { up: 0, down: 1, left: 2, right: 3 };

function boxGoalDist(state, lvl) {
  let total = 0;
  for (const b of state.boxes) {
    let best = Infinity;
    for (const g of lvl.goals) {
      const d = Math.abs(b.x - g.x) + Math.abs(b.y - g.y);
      if (d < best) best = d;
    }
    total += best;
  }
  return total;
}

function playerToBoxDist(state) {
  let best = Infinity;
  for (const b of state.boxes) {
    const d = Math.abs(state.player.x - b.x) + Math.abs(state.player.y - b.y);
    if (d < best) best = d;
  }
  return best;
}

function stateKey(s) {
  return `${s.player.x},${s.player.y}|${s.boxes.map((b) => `${b.x},${b.y}`).join(";")}`;
}

function solveGreedyLevel(levelIndex, maxMoves = SOKOBAN_MAX_MOVES_PER_LEVEL) {
  const lvl = h.SOKOBAN_LEVELS[levelIndex];
  let state = h.sokobanInitialState(levelIndex);
  const visited = new Map([[stateKey(state), 1]]);
  const moves = [];

  for (let step = 0; step < maxMoves; step++) {
    if (h.sokobanIsSolved(state)) break;
    let bestMove = null;
    let bestScore = Infinity;
    for (let code = 0; code < 4; code++) {
      const name = SOKOBAN_MOVE_NAMES[code];
      const next = h.sokobanApplyMove(state, name);
      if (next.player.x === state.player.x && next.player.y === state.player.y) continue;
      if (h.sokobanIsDead(next)) continue;
      const k = stateKey(next);
      const visits = visited.get(k) ?? 0;
      const sc = boxGoalDist(next, lvl) * 10 + playerToBoxDist(next) + visits * 25;
      if (sc < bestScore) {
        bestScore = sc;
        bestMove = { code, next, k };
      }
    }
    if (!bestMove) break;
    moves.push(bestMove.code);
    state = bestMove.next;
    visited.set(bestMove.k, (visited.get(bestMove.k) ?? 0) + 1);
  }
  return moves;
}

export function solveSokoban(agentId) {
  const t0 = performance.now();
  if (agentId === "baseline_noop") {
    return { actions: [], elapsedSec: (performance.now() - t0) / 1000 };
  }
  if (agentId === "baseline_greedy") {
    const actions = [];
    for (let i = 0; i < h.SOKOBAN_LEVELS.length; i++) {
      const lvlMoves = solveGreedyLevel(i);
      actions.push(...lvlMoves);
      // Stop if level not cleared so replay accurately reflects levels_cleared
      let s = h.sokobanInitialState(i);
      for (const code of lvlMoves) s = h.sokobanApplyMove(s, SOKOBAN_MOVE_NAMES[code]);
      if (!h.sokobanIsSolved(s)) break;
    }
    return { actions, elapsedSec: (performance.now() - t0) / 1000 };
  }
  if (agentId === "tas_bfs_min_moves") {
    const actions = [];
    for (let i = 0; i < h.SOKOBAN_LEVELS.length; i++) {
      const res = h.solve(h.sokobanPuzzle, { level: i, maxDepth: 200, nodeCap: 300_000 });
      if (!res.solvable || !res.path) throw new Error(`Sokoban level ${i} unsolvable`);
      for (const name of res.path) {
        actions.push(MOVE_TO_CODE[name]);
      }
    }
    return { actions, elapsedSec: (performance.now() - t0) / 1000 };
  }
  throw new Error(`Unknown sokoban agent: ${agentId}`);
}
