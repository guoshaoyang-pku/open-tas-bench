import './ts_shim.mjs';
import crypto from 'node:crypto';
import {
  applyGravity,
  clearMatches,
  createPlayableGrid,
  findMatches,
  hasValidMoves,
  swapTiles,
  wouldCreateMatch,
} from './upstream/src/game.ts';

export const GAME_ID = 'ext_ts_match3_cascading';
export const UPSTREAM_REPO = 'https://github.com/remarkablegames/match3';
export const COMMIT_SHA = '2a531b67c45ab7edd30c72ffd40bd3ddae6383fa';
export const LICENSE = 'MIT';

export function sha256Prefixed(value) {
  const hash = crypto.createHash('sha256').update(String(value)).digest('hex');
  return `sha256:${hash}`;
}

/**
 * Deterministic Mulberry32 PRNG with explicit state save/restore.
 */
export function createRng(seed) {
  let state = seed >>> 0;
  return {
    getState() {
      return state >>> 0;
    },
    setState(nextState) {
      state = nextState >>> 0;
    },
    clone() {
      return createRng(state >>> 0);
    },
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}

export function withRng(rng, fn) {
  const prevRandom = Math.random;
  Math.random = () => rng.next();
  try {
    return fn();
  } finally {
    Math.random = prevRandom;
  }
}

export function cloneGrid(grid) {
  return grid.map((row) => row.slice());
}

export function serializeGrid(grid) {
  return grid.map((row) => row.join('')).join('/');
}

export function formatAction(a, b) {
  return `${a.row},${a.col}->${b.row},${b.col}`;
}

export function parseAction(action) {
  const [from, to] = action.split('->');
  const [r1, c1] = from.split(',').map(Number);
  const [r2, c2] = to.split(',').map(Number);
  return { a: { row: r1, col: c1 }, b: { row: r2, col: c2 } };
}

export function listValidSwaps(grid) {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const swaps = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const a = { row, col };
      if (col + 1 < cols) {
        const b = { row, col: col + 1 };
        if (wouldCreateMatch(grid, a, b)) {
          swaps.push({ a, b, action: formatAction(a, b) });
        }
      }
      if (row + 1 < rows) {
        const b = { row: row + 1, col };
        if (wouldCreateMatch(grid, a, b)) {
          swaps.push({ a, b, action: formatAction(a, b) });
        }
      }
    }
  }
  return swaps;
}

export function initScenario(scenario) {
  const rng = createRng(scenario.rng_seed);
  const grid = withRng(rng, () => createPlayableGrid(scenario.rows, scenario.cols));
  return { grid, rng };
}

/**
 * Applies a swap and resolves all resulting cascades using the upstream engine.
 * Mutates `grid` and advances `rng`.
 */
export function applySwapAndResolve(grid, a, b, rng) {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  swapTiles(grid, a, b);

  let gain = 0;
  let cascades = 0;
  let matchedTiles = 0;
  let combo = 1;

  while (true) {
    const matches = findMatches(grid);
    if (matches.length === 0) break;
    const res = clearMatches(grid, matches, combo);
    gain += res.score;
    matchedTiles += res.matchedPositions.length;
    cascades += 1;
    withRng(rng, () => {
      applyGravity(grid);
    });
    combo += 1;
  }

  let reshuffled = false;
  if (!hasValidMoves(grid)) {
    const fresh = withRng(rng, () => createPlayableGrid(rows, cols));
    for (let r = 0; r < rows; r += 1) {
      grid[r] = fresh[r];
    }
    reshuffled = true;
  }

  return { gain, cascades, matchedTiles, reshuffled };
}

/**
 * Baseline policy: greedy on immediate first-step match score only (no cascade/RNG lookahead).
 */
export function solveBaselineGreedy(scenario) {
  const startMs = Date.now();
  const { grid, rng } = initScenario(scenario);
  const actions = [];
  let score = 0;
  let totalCascades = 0;
  let totalMatched = 0;
  let reshuffles = 0;
  let nodesExpanded = 0;

  for (let move = 0; move < scenario.move_limit; move += 1) {
    if (score >= scenario.target_score) break;
    const swaps = listValidSwaps(grid);
    if (swaps.length === 0) break;

    let bestSwap = swaps[0];
    let bestImmediate = -1;
    for (const s of swaps) {
      nodesExpanded += 1;
      const tmp = cloneGrid(grid);
      swapTiles(tmp, s.a, s.b);
      const matches = findMatches(tmp);
      const res = clearMatches(tmp, matches, 1);
      if (res.score > bestImmediate) {
        bestImmediate = res.score;
        bestSwap = s;
      }
    }

    const outcome = applySwapAndResolve(grid, bestSwap.a, bestSwap.b, rng);
    actions.push(bestSwap.action);
    score += outcome.gain;
    totalCascades += outcome.cascades;
    totalMatched += outcome.matchedTiles;
    if (outcome.reshuffled) reshuffles += 1;
  }

  const solved = score >= scenario.target_score;
  return {
    agent_id: 'baseline_greedy_v1',
    agent_tier: 'baseline',
    actions,
    final_score: score,
    moves_used: actions.length,
    solved,
    total_cascades: totalCascades,
    total_matched: totalMatched,
    reshuffles,
    nodes_expanded: nodesExpanded,
    beam_width: 1,
    elapsed_sec: Number(((Date.now() - startMs) / 1000).toFixed(3)),
  };
}

/**
 * TAS policy: bounded beam search simulating full cascading clears + gravity refills
 * using cloned deterministic PRNG state to optimize cascade score within move budget.
 */
export function solveTasBeamCascade(scenario, options = {}) {
  const startMs = Date.now();
  const beamWidth = options.beamWidth ?? 40;
  const init = initScenario(scenario);

  let beam = [
    {
      grid: init.grid,
      rngState: init.rng.getState(),
      actions: [],
      score: 0,
      cascades: 0,
      matchedTiles: 0,
      reshuffles: 0,
      solved: false,
      stateKey: serializeGrid(init.grid),
    },
  ];

  let bestSolved = null;
  let bestOverall = beam[0];
  let nodesExpanded = 0;

  for (let move = 0; move < scenario.move_limit; move += 1) {
    const nextBeam = [];
    for (const node of beam) {
      if (node.solved) continue;
      const swaps = listValidSwaps(node.grid);
      for (const s of swaps) {
        nodesExpanded += 1;
        const nextGrid = cloneGrid(node.grid);
        const nextRng = createRng(node.rngState);
        const outcome = applySwapAndResolve(nextGrid, s.a, s.b, nextRng);
        const nextScore = node.score + outcome.gain;
        const nextActions = node.actions.concat(s.action);
        const nextSolved = nextScore >= scenario.target_score;
        const cand = {
          grid: nextGrid,
          rngState: nextRng.getState(),
          actions: nextActions,
          score: nextScore,
          cascades: node.cascades + outcome.cascades,
          matchedTiles: node.matchedTiles + outcome.matchedTiles,
          reshuffles: node.reshuffles + (outcome.reshuffled ? 1 : 0),
          solved: nextSolved,
          stateKey: serializeGrid(nextGrid),
        };

        if (cand.score > bestOverall.score || (cand.score === bestOverall.score && cand.actions.length < bestOverall.actions.length)) {
          bestOverall = cand;
        }
        if (cand.solved) {
          if (
            !bestSolved ||
            cand.actions.length < bestSolved.actions.length ||
            (cand.actions.length === bestSolved.actions.length && cand.score > bestSolved.score)
          ) {
            bestSolved = cand;
          }
        } else {
          nextBeam.push(cand);
        }
      }
    }

    if (bestSolved) {
      // Stop as soon as a minimum-move solution within the beam is found.
      break;
    }

    // Deduplicate identical board+RNG states, keeping highest score.
    const dedup = new Map();
    for (const cand of nextBeam) {
      const key = `${cand.stateKey}|${cand.rngState}`;
      const existing = dedup.get(key);
      if (
        !existing ||
        cand.score > existing.score ||
        (cand.score === existing.score && cand.cascades > existing.cascades)
      ) {
        dedup.set(key, cand);
      }
    }

    beam = Array.from(dedup.values()).sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.cascades !== a.cascades) return b.cascades - a.cascades;
      if (b.matchedTiles !== a.matchedTiles) return b.matchedTiles - a.matchedTiles;
      return a.stateKey.localeCompare(b.stateKey);
    }).slice(0, beamWidth);

    if (beam.length === 0) break;
  }

  const chosen = bestSolved ?? bestOverall;
  return {
    agent_id: 'tas_beam_cascade_v1',
    agent_tier: 'tas',
    actions: chosen.actions,
    final_score: chosen.score,
    moves_used: chosen.actions.length,
    solved: chosen.solved,
    total_cascades: chosen.cascades,
    total_matched: chosen.matchedTiles,
    reshuffles: chosen.reshuffles,
    nodes_expanded: nodesExpanded,
    beam_width: beamWidth,
    elapsed_sec: Number(((Date.now() - startMs) / 1000).toFixed(3)),
  };
}

/**
 * Independently replays an action sequence from scratch on the seeded upstream engine.
 */
export function replayActions(scenario, actions) {
  const { grid, rng } = initScenario(scenario);
  let score = 0;
  let totalCascades = 0;
  let totalMatched = 0;
  let reshuffles = 0;
  const trace = [serializeGrid(grid)];

  for (let i = 0; i < actions.length; i += 1) {
    const action = actions[i];
    const { a, b } = parseAction(action);
    if (!wouldCreateMatch(grid, a, b)) {
      throw new Error(`Invalid swap at step ${i} for ${scenario.level_id}: ${action}`);
    }
    const outcome = applySwapAndResolve(grid, a, b, rng);
    score += outcome.gain;
    totalCascades += outcome.cascades;
    totalMatched += outcome.matchedTiles;
    if (outcome.reshuffled) reshuffles += 1;
    trace.push(`${score}:${serializeGrid(grid)}`);
  }

  const finalState = serializeGrid(grid);
  const actionsSha256 = sha256Prefixed(JSON.stringify(actions));
  const stateSha256 = sha256Prefixed(JSON.stringify(trace));
  const determinismHash = sha256Prefixed(
    JSON.stringify({
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: scenario.level_id,
      rng_seed: scenario.rng_seed,
      actions_sha256: actionsSha256,
      state_sha256: stateSha256,
      final_score: score,
      moves_used: actions.length,
      solved: score >= scenario.target_score,
    }),
  );

  return {
    final_score: score,
    moves_used: actions.length,
    solved: score >= scenario.target_score,
    total_cascades: totalCascades,
    total_matched: totalMatched,
    reshuffles,
    final_state: finalState,
    final_rng_state: rng.getState(),
    actions_sha256: actionsSha256,
    state_sha256: stateSha256,
    determinism_hash: determinismHash,
  };
}
