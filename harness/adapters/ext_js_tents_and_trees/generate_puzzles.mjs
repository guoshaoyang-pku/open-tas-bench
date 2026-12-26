import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createSolverContext,
  verifySolution,
  solveBaselineLocalForced,
  solveTasUpstreamMrv,
} from "./tents_and_trees_env.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const ADJ8 = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1],
];

function generateValidPuzzle(rows, cols, targetTents, seed) {
  const rng = mulberry32(seed);
  for (let attempt = 0; attempt < 200; attempt++) {
    const tents = [];
    const occupied = Array.from({ length: rows }, () => new Int8Array(cols));
    const candidates = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) candidates.push([r, c]);
    }
    // Fisher-Yates shuffle
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }

    for (const [r, c] of candidates) {
      if (tents.length >= targetTents) break;
      let blocked = false;
      for (const [dr, dc] of ADJ8) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && occupied[nr][nc] === 1) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        occupied[r][c] = 1;
        tents.push([r, c]);
      }
    }

    if (tents.length < targetTents) continue;

    // Assign each tent an adjacent free cell for its paired tree
    const treeMap = Array.from({ length: rows }, () => Array(cols).fill(false));
    let ok = true;
    for (const [tr, tc] of tents) {
      const adj = [];
      for (const [dr, dc] of ORTH) {
        const nr = tr + dr;
        const nc = tc + dc;
        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && occupied[nr][nc] === 0 && !treeMap[nr][nc]) {
          adj.push([nr, nc]);
        }
      }
      if (adj.length === 0) {
        ok = false;
        break;
      }
      const [pr, pc] = adj[Math.floor(rng() * adj.length)];
      treeMap[pr][pc] = true;
    }
    if (!ok) continue;

    const topHints = Array(cols).fill(0);
    const leftHints = Array(rows).fill(0);
    for (const [r, c] of tents) {
      leftHints[r]++;
      topHints[c]++;
    }

    if (!verifySolution(treeMap, topHints, leftHints, tents).valid) continue;
    return { rows, cols, treeMap, topHints, leftHints, seed };
  }
  return null;
}

const specs = [
  { id: "tt_5x5_easy_s101", rows: 5, cols: 5, targetTents: 4, seedBase: 101, difficulty: "easy", preferBaselineSolved: true },
  { id: "tt_5x5_med_s202", rows: 5, cols: 5, targetTents: 5, seedBase: 202, difficulty: "medium", preferBaselineSolved: false },
  { id: "tt_6x6_med_s303", rows: 6, cols: 6, targetTents: 7, seedBase: 303, difficulty: "medium", preferBaselineSolved: false },
  { id: "tt_7x7_hard_s404", rows: 7, cols: 7, targetTents: 9, seedBase: 404, difficulty: "hard", preferBaselineSolved: false },
  { id: "tt_8x8_med_s505", rows: 8, cols: 8, targetTents: 11, seedBase: 505, difficulty: "medium", preferBaselineSolved: true },
  { id: "tt_8x8_hard_s606", rows: 8, cols: 8, targetTents: 13, seedBase: 606, difficulty: "hard", preferBaselineSolved: false },
  { id: "tt_9x9_hard_s707", rows: 9, cols: 9, targetTents: 15, seedBase: 707, difficulty: "hard", preferBaselineSolved: false },
  { id: "tt_10x10_hard_s808", rows: 10, cols: 10, targetTents: 18, seedBase: 808, difficulty: "hard", preferBaselineSolved: false },
];

const tt = createSolverContext();
const puzzles = [];

for (const s of specs) {
  let chosen = null;
  let fallback = null;
  for (let offset = 0; offset < 500; offset++) {
    const seed = s.seedBase + offset * 17;
    const cand = generateValidPuzzle(s.rows, s.cols, s.targetTents, seed);
    if (!cand) continue;
    const base = solveBaselineLocalForced(cand.treeMap, cand.topHints, cand.leftHints);
    const tas = solveTasUpstreamMrv(tt, cand.treeMap, cand.topHints, cand.leftHints, { maxNodes: 20000 });
    if (!tas.solved) continue;
    const entry = {
      id: s.id,
      rows: cand.rows,
      cols: cand.cols,
      seed: cand.seed,
      difficulty: s.difficulty,
      treeMap: cand.treeMap,
      topHints: cand.topHints,
      leftHints: cand.leftHints,
    };
    if (!fallback) fallback = { entry, base, tas };
    if (s.preferBaselineSolved && base.solved) {
      chosen = { entry, base, tas };
      break;
    }
    if (!s.preferBaselineSolved && !base.solved) {
      chosen = { entry, base, tas };
      break;
    }
  }
  const pick = chosen || fallback;
  if (!pick) throw new Error(`Could not generate puzzle for ${s.id}`);
  console.log(
    `${pick.entry.id} (${pick.entry.rows}x${pick.entry.cols}, seed=${pick.entry.seed}, tents=${s.targetTents}): base=${pick.base.solved}(${pick.base.status}) tas=${pick.tas.solved}(nodes=${pick.tas.nodes_expanded}, rules=${pick.tas.upstream_rules_fired})`
  );
  puzzles.push(pick.entry);
}

fs.writeFileSync(path.join(__dirname, "puzzles.json"), JSON.stringify(puzzles, null, 2) + "\n");
console.log(`Wrote ${puzzles.length} puzzles to puzzles.json`);
