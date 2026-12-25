import * as h from "../core/hayao_bundle.mjs";
import { buildLumenLevel } from "../adapter.mjs";

function countBits(n) {
  let c = 0;
  let x = n;
  while (x) {
    c += x & 1;
    x >>>= 1;
  }
  return c;
}

function solveGreedy(level) {
  const target = h.lumenAllLitMask(level);
  const occupied = new Set(level.prisms.map((p) => p.cell));
  const totalCells = level.width * level.height;
  let lit = 0;
  const actions = [];

  for (let step = 0; step < level.sparks && lit !== target; step++) {
    let bestCell = -1;
    let bestGain = -1;
    let bestWaves = -1;
    for (let cell = 0; cell < totalCells; cell++) {
      if (occupied.has(cell)) continue;
      const res = h.lumenChainFrom(level, lit, cell);
      const gain = countBits(res.mask & ~lit);
      const waves = res.waves.length;
      if (
        gain > bestGain ||
        (gain === bestGain && waves > bestWaves)
      ) {
        bestGain = gain;
        bestWaves = waves;
        bestCell = cell;
      }
    }
    if (bestCell < 0) break;
    actions.push(bestCell);
    lit = h.lumenResolveMask(level, lit, bestCell);
  }
  return actions;
}

function solveExactMaxCascade(level) {
  const target = h.lumenAllLitMask(level);
  const occupied = new Set(level.prisms.map((p) => p.cell));
  const totalCells = level.width * level.height;
  const validCells = [];
  for (let c = 0; c < totalCells; c++) {
    if (!occupied.has(c)) validCells.push(c);
  }

  // First get engine solver minimum depth & reference path
  const ref = h.solve(h.lumenMakePuzzle(level), { maxDepth: level.sparks, nodeCap: 300_000 });
  const maxDepth = ref.solvable && ref.depth !== undefined ? ref.depth : level.sparks;

  let bestPath = ref.path ? ref.path.slice() : [];
  let bestMaxWave = -1;
  let bestTotalWaves = -1;

  // Search all useful moves up to maxDepth to maximize cascade depth (spectacle) at minimum sparks
  function dfs(lit, depth, path, maxWave, totalWaves) {
    if (lit === target) {
      if (
        depth < bestPath.length ||
        bestPath.length === 0 ||
        (depth === bestPath.length && (
          maxWave > bestMaxWave ||
          (maxWave === bestMaxWave && totalWaves > bestTotalWaves)
        ))
      ) {
        bestPath = path.slice();
        bestMaxWave = maxWave;
        bestTotalWaves = totalWaves;
      }
      return;
    }
    if (depth >= maxDepth) return;
    // Order moves that actually light >= 1 dormant prism
    for (let i = 0; i < validCells.length; i++) {
      const cell = validCells[i];
      const res = h.lumenChainFrom(level, lit, cell);
      if (res.mask === lit) continue;
      path.push(cell);
      dfs(
        res.mask,
        depth + 1,
        path,
        Math.max(maxWave, res.waves.length),
        totalWaves + res.waves.length,
      );
      path.pop();
    }
  }

  dfs(0, 0, [], 0, 0);
  return bestPath;
}

export function solveLumen(agentId, seed) {
  const t0 = performance.now();
  const level = buildLumenLevel(seed);
  if (agentId === "baseline_noop") {
    return { actions: [], elapsedSec: (performance.now() - t0) / 1000 };
  }
  if (agentId === "baseline_greedy") {
    return { actions: solveGreedy(level), elapsedSec: (performance.now() - t0) / 1000 };
  }
  if (agentId === "tas_exact_solver") {
    return { actions: solveExactMaxCascade(level), elapsedSec: (performance.now() - t0) / 1000 };
  }
  throw new Error(`Unknown lumen agent: ${agentId}`);
}
