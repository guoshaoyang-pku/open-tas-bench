import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { register } from "node:module";
import { pathToFileURL } from "node:url";

export const GAME_ID = "ext_js_nut_sort";
export const UPSTREAM_REPO = "ZoliQua/Nut-Sort-Game";
export const UPSTREAM_LICENSE = "MIT";
export const DEFAULT_COMMIT_FULL = "38ca065acb76871b845e863bbace7a51dbdec50f";
export const DEFAULT_COMMIT_SHORT = "38ca065a";

let loaderRegistered = false;

export function sha256Hex(str) {
  return `sha256:${crypto.createHash("sha256").update(str).digest("hex")}`;
}

export function formatAction(from, to) {
  return `${from}->${to}`;
}

export function parseAction(action) {
  if (typeof action !== "string") {
    throw new Error(`Invalid action type: ${typeof action}`);
  }
  const m = /^(\d+)->(\d+)$/.exec(action);
  if (!m) {
    throw new Error(`Invalid action format '${action}', expected 'from->to'`);
  }
  return [Number(m[1]), Number(m[2])];
}

export async function loadNutSort(repoPath, commitFull = "", commitShort = "") {
  if (!loaderRegistered) {
    register("./ts_loader.mjs", import.meta.url);
    loaderRegistered = true;
  }
  const resolved = path.resolve(repoPath);
  const toUrl = (rel) => pathToFileURL(path.join(resolved, rel)).href;

  const [constantsMod, rulesMod, scoringMod, levelsMod, solverMod, gameMod] = await Promise.all([
    import(toUrl("src/logic/constants.ts")),
    import(toUrl("src/logic/rules.ts")),
    import(toUrl("src/logic/scoring.ts")),
    import(toUrl("src/logic/levels.ts")),
    import(toUrl("src/logic/solver.ts")),
    import(toUrl("src/logic/game.ts")),
  ]);

  const fullSha = commitFull || DEFAULT_COMMIT_FULL;
  const shortSha = commitShort || fullSha.slice(0, 8) || DEFAULT_COMMIT_SHORT;

  const levelsById = new Map();
  for (const lv of levelsMod.LEVELS) {
    levelsById.set(lv.id, lv);
  }

  return {
    repoPath: resolved,
    commitFull: fullSha,
    commitShort: shortSha,
    CAPACITY: constantsMod.CAPACITY,
    LEVEL_COUNT: constantsMod.LEVEL_COUNT,
    LEVEL_BANDS: constantsMod.LEVEL_BANDS,
    bandFor: constantsMod.bandFor,
    canMove: rulesMod.canMove,
    applyMove: rulesMod.applyMove,
    legalMoves: rulesMod.legalMoves,
    isSolved: rulesMod.isSolved,
    levelScore: scoringMod.levelScore,
    maxLevelScore: scoringMod.maxLevelScore,
    levels: levelsMod.LEVELS,
    levelsById,
    canonicalKey: solverMod.canonicalKey,
    heuristic: solverMod.heuristic,
    solve: solverMod.solve,
    createInitialState: gameMod.createInitialState,
    advanceGame: gameMod.advanceGame,
  };
}

function completedBoltsCount(layout, capacity) {
  let c = 0;
  for (const bolt of layout) {
    if (bolt.length === capacity && bolt.every((n) => n === bolt[0])) c += 1;
  }
  return c;
}

export function replayActions(engine, level, actions) {
  let layout = level.layout.map((b) => [...b]);
  const trace = [
    {
      step: 0,
      key: engine.canonicalKey(layout),
      completed: completedBoltsCount(layout, engine.CAPACITY),
      solved: engine.isSolved(layout),
    },
  ];

  for (let i = 0; i < actions.length; i += 1) {
    const move = parseAction(actions[i]);
    if (!engine.canMove(layout, move[0], move[1])) {
      throw new Error(`Illegal move ${actions[i]} at step ${i} on level ${level.id}`);
    }
    layout = engine.applyMove(layout, move);
    trace.push({
      step: i + 1,
      key: engine.canonicalKey(layout),
      completed: completedBoltsCount(layout, engine.CAPACITY),
      solved: engine.isSolved(layout),
    });
  }

  const solved = engine.isSolved(layout);
  const moves = actions.length;
  const maxScore = engine.maxLevelScore(level.types);
  const finalScore = solved
    ? engine.levelScore({ types: level.types, par: level.par, moves, restarts: 0 })
    : 0;

  return {
    solved,
    types: level.types,
    bolts: level.layout.length,
    par: level.par,
    moves,
    completed_bolts: completedBoltsCount(layout, engine.CAPACITY),
    frames_or_moves: moves,
    final_score: finalScore,
    max_score: maxScore,
    actions_sha256: sha256Hex(JSON.stringify(actions)),
    determinism_hash: sha256Hex(JSON.stringify(trace)),
  };
}

function isUniformBolt(bolt) {
  for (let i = 1; i < bolt.length; i += 1) {
    if (bolt[i] !== bolt[0]) return false;
  }
  return true;
}

function topRunLength(bolt) {
  if (bolt.length === 0) return 0;
  const top = bolt[bolt.length - 1];
  let r = 1;
  while (r < bolt.length && bolt[bolt.length - 1 - r] === top) r += 1;
  return r;
}

/**
 * Deterministic greedy heuristic baseline (1-step lookahead, no backtracking search).
 * Avoids revisiting previously seen canonical states and skips provably pointless splits.
 */
export function solveBaselineGreedy(engine, level, maxMoves = 500) {
  const t0 = performance.now();
  let layout = level.layout.map((b) => [...b]);
  const visited = new Set([engine.canonicalKey(layout)]);
  const actions = [];
  let reason = null;

  for (let step = 0; step < maxMoves; step += 1) {
    if (engine.isSolved(layout)) break;
    const moves = engine.legalMoves(layout);
    const candidates = [];

    for (const [from, to] of moves) {
      const src = layout[from];
      const dst = layout[to];
      const uniformSrc = isUniformBolt(src);
      if (uniformSrc && src.length === engine.CAPACITY) continue;
      if (dst.length === 0 && uniformSrc) continue;

      const next = engine.applyMove(layout, [from, to]);
      const key = engine.canonicalKey(next);
      if (visited.has(key)) continue;

      const h = engine.heuristic(next);
      const completesBolt = dst.length + 1 === engine.CAPACITY && isUniformBolt(next[to]);
      const stacksSame = dst.length > 0 && dst[dst.length - 1] === src[src.length - 1];
      const revealsDifferent = src.length > topRunLength(src);
      const rank =
        (completesBolt ? 1000 : 0) +
        (stacksSame ? 100 : 0) +
        (revealsDifferent ? 20 : 0) -
        h * 5;

      candidates.push({ from, to, next, key, rank });
    }

    if (candidates.length === 0) {
      reason = "dead_end";
      break;
    }

    candidates.sort((a, b) => {
      if (b.rank !== a.rank) return b.rank - a.rank;
      if (a.from !== b.from) return a.from - b.from;
      return a.to - b.to;
    });

    const chosen = candidates[0];
    layout = chosen.next;
    visited.add(chosen.key);
    actions.push(formatAction(chosen.from, chosen.to));
  }

  if (!engine.isSolved(layout) && reason === null) {
    reason = "max_moves";
  }

  const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(4));
  return {
    ok: engine.isSolved(layout),
    actions,
    visited: visited.size,
    reason,
    elapsedSec,
  };
}

/**
 * Exact shortest-path A* solver using upstream admissible heuristic and canonical keys.
 */
export function solveOptimalAStar(engine, level, opts = {}) {
  const maxExpanded = opts.maxExpanded ?? 2_000_000;
  const prune = opts.prune ?? true;
  const t0 = performance.now();
  let expanded = 0;
  const lb0 = engine.heuristic(level.layout);
  const sol = engine.solve(level.layout, {
    maxExpanded,
    prune,
    onStats: (s) => {
      expanded = s.expanded;
    },
  });
  const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(4));
  if (!sol) {
    return {
      ok: false,
      actions: [],
      optimalProven: false,
      optimalMoves: null,
      lowerBoundRoot: lb0,
      expanded,
      prune,
      elapsedSec,
      reason: "max_expanded_or_unsolved",
    };
  }
  return {
    ok: true,
    actions: sol.map(([f, t]) => formatAction(f, t)),
    optimalProven: true,
    optimalMoves: sol.length,
    lowerBoundRoot: lb0,
    expanded,
    prune,
    elapsedSec,
    reason: null,
  };
}
