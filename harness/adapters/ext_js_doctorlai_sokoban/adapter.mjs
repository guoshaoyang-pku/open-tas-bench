import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { register } from "node:module";
import { pathToFileURL } from "node:url";

export const GAME_ID = "ext_js_doctorlai_sokoban";
export const UPSTREAM_REPO = "DoctorLai/sokoban-web";
export const UPSTREAM_LICENSE = "MIT";
export const CANONICAL_ACTIONS = ["U", "D", "L", "R"];

const DIR_DELTAS = [
  { dir: "U", dx: 0, dy: -1 },
  { dir: "D", dx: 0, dy: 1 },
  { dir: "L", dx: -1, dy: 0 },
  { dir: "R", dx: 1, dy: 0 },
];

let loaderRegistered = false;

export function sha256Hex(str) {
  return `sha256:${crypto.createHash("sha256").update(str).digest("hex")}`;
}

export function loadAllLevels(repoPath) {
  const levelsRoot = path.join(repoPath, "src", "levels");
  const groups = ["world1", "world2", "world3", "world4", "gen"];
  const byId = new Map();
  const list = [];
  for (const group of groups) {
    const dir = path.join(levelsRoot, group);
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir).sort()) {
      if (!file.endsWith(".json")) continue;
      const fullPath = path.join(dir, file);
      const raw = JSON.parse(fs.readFileSync(fullPath, "utf8"));
      const entry = {
        ...raw,
        group,
        relFile: `src/levels/${group}/${file}`,
      };
      byId.set(entry.id, entry);
      list.push(entry);
    }
  }
  return { byId, list };
}

export async function loadSokobanWeb(repoPath, commitFull = "", commitShort = "") {
  if (!loaderRegistered) {
    register("./ts_loader.mjs", import.meta.url);
    loaderRegistered = true;
  }
  const resolved = path.resolve(repoPath);
  const toUrl = (rel) => pathToFileURL(path.join(resolved, rel)).href;

  const [levelMod, stateMod, solverMod, deadlockMod] = await Promise.all([
    import(toUrl("src/core/level.ts")),
    import(toUrl("src/core/state.ts")),
    import(toUrl("src/solver/solver.ts")),
    import(toUrl("src/solver/deadlock.ts")),
  ]);

  const { byId, list } = loadAllLevels(resolved);

  let fullSha = commitFull;
  let shortSha = commitShort;
  if (!fullSha) {
    const f = path.join(resolved, "..", "COMMIT_FULL");
    if (fs.existsSync(f)) fullSha = fs.readFileSync(f, "utf8").trim();
  }
  if (!shortSha && fullSha) shortSha = fullSha.slice(0, 8);
  if (!shortSha) shortSha = "86b9831e";
  if (!fullSha) fullSha = "86b9831e010b42b66f55c2f34b9baf5579b630bf";

  return {
    repoPath: resolved,
    commitFull: fullSha,
    commitShort: shortSha,
    parseLevel: levelMod.parseLevel,
    cloneLevel: levelMod.cloneLevel,
    countBoxes: levelMod.countBoxes,
    applyMove: stateMod.applyMove,
    isWin: stateMod.isWin,
    solveMinPushes: solverMod.solveMinPushes,
    computeDeadSquares: deadlockMod.computeDeadSquares,
    hasDeadSquare: deadlockMod.hasDeadSquare,
    isCornerDeadlock: deadlockMod.isCornerDeadlock,
    levelsById: byId,
    levels: list,
  };
}

function sortedBoxIndices(boxes) {
  const out = [];
  for (let i = 0; i < boxes.length; i += 1) {
    if (boxes[i]) out.push(i);
  }
  return out;
}

function countBoxesOnGoal(state) {
  let c = 0;
  for (let i = 0; i < state.boxes.length; i += 1) {
    if (state.boxes[i] && state.goals[i]) c += 1;
  }
  return c;
}

export function replayActions(engine, level, actions) {
  const state = engine.parseLevel(level);
  const numBoxes = engine.countBoxes(state.boxes);
  let moves = 0;
  let pushes = 0;
  let blocked = 0;
  const trace = [
    {
      step: 0,
      player: state.player,
      boxes: sortedBoxIndices(state.boxes),
      on_goal: countBoxesOnGoal(state),
      moves: 0,
      pushes: 0,
      blocked: 0,
      solved: engine.isWin(state),
    },
  ];

  for (let i = 0; i < actions.length; i += 1) {
    const dir = actions[i];
    if (!CANONICAL_ACTIONS.includes(dir)) {
      throw new Error(`Invalid action '${dir}' at index ${i}`);
    }
    const res = engine.applyMove(state, dir);
    if (res.changed) {
      moves += 1;
      if (res.pushed) pushes += 1;
    } else {
      blocked += 1;
    }
    trace.push({
      step: i + 1,
      player: state.player,
      boxes: sortedBoxIndices(state.boxes),
      on_goal: countBoxesOnGoal(state),
      moves,
      pushes,
      blocked,
      solved: engine.isWin(state),
    });
  }

  const solved = engine.isWin(state);
  const boxesOnGoal = countBoxesOnGoal(state);
  const totalSteps = actions.length;
  const finalScore = solved ? 10000 - totalSteps : boxesOnGoal * 100 - totalSteps;

  return {
    solved,
    num_boxes: numBoxes,
    boxes_on_goal: boxesOnGoal,
    total_moves: totalSteps,
    effective_moves: moves,
    pushes,
    blocked_moves: blocked,
    frames_or_moves: totalSteps,
    final_score: finalScore,
    actions_sha256: sha256Hex(JSON.stringify(actions)),
    determinism_hash: sha256Hex(JSON.stringify(trace)),
    w: state.w,
    h: state.h,
  };
}

export async function solveBaseline(engine, level, maxExpanded = 500_000) {
  const t0 = performance.now();
  const initial = engine.parseLevel(level);
  const res = await engine.solveMinPushes(initial, maxExpanded);
  const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(4));
  if (!res.ok || !res.steps) {
    return {
      ok: false,
      actions: [],
      expanded: res.expanded ?? 0,
      minPushes: null,
      reason: res.reason ?? "unsolved",
      elapsedSec,
    };
  }
  return {
    ok: true,
    actions: res.steps.map((s) => s.dir),
    expanded: res.expanded ?? 0,
    minPushes: res.minPushes ?? null,
    reason: null,
    elapsedSec,
  };
}

class MinHeap {
  constructor() {
    this.f = [];
    this.g = [];
    this.id = [];
  }
  get size() {
    return this.id.length;
  }
  push(fVal, gVal, nodeId) {
    const f = this.f;
    const g = this.g;
    const id = this.id;
    let i = id.length;
    f.push(fVal);
    g.push(gVal);
    id.push(nodeId);
    while (i > 0) {
      const p = (i - 1) >> 1;
      // Tie-break on higher g (deeper node) when f is equal
      if (f[p] < f[i] || (f[p] === f[i] && g[p] >= g[i])) break;
      [f[p], f[i]] = [f[i], f[p]];
      [g[p], g[i]] = [g[i], g[p]];
      [id[p], id[i]] = [id[i], id[p]];
      i = p;
    }
  }
  pop() {
    const f = this.f;
    const g = this.g;
    const id = this.id;
    const topF = f[0];
    const topG = g[0];
    const topId = id[0];
    const lastF = f.pop();
    const lastG = g.pop();
    const lastId = id.pop();
    if (id.length > 0) {
      f[0] = lastF;
      g[0] = lastG;
      id[0] = lastId;
      const n = id.length;
      let i = 0;
      while (true) {
        const l = 2 * i + 1;
        const r = 2 * i + 2;
        let s = i;
        if (l < n && (f[l] < f[s] || (f[l] === f[s] && g[l] > g[s]))) s = l;
        if (r < n && (f[r] < f[s] || (f[r] === f[s] && g[r] > g[s]))) s = r;
        if (s === i) break;
        [f[s], f[i]] = [f[i], f[s]];
        [g[s], g[i]] = [g[i], g[s]];
        [id[s], id[i]] = [id[i], id[s]];
        i = s;
      }
    }
    return [topF, topG, topId];
  }
}

function buildReversePushDistances(w, h, walls, goals) {
  const N = w * h;
  const goalCells = [];
  for (let i = 0; i < N; i += 1) {
    if (goals[i] && !walls[i]) goalCells.push(i);
  }
  const INF = 1e9;
  const tables = goalCells.map((gCell) => {
    const dist = new Int32Array(N).fill(INF);
    dist[gCell] = 0;
    const q = new Int32Array(N);
    let qs = 0;
    let qe = 0;
    q[qe++] = gCell;
    while (qs < qe) {
      const D = q[qs++];
      const dx = D % w;
      const dy = (D / w) | 0;
      const nd = dist[D] + 1;
      for (const d of DIR_DELTAS) {
        const bx = dx - d.dx;
        const by = dy - d.dy;
        if (bx < 0 || bx >= w || by < 0 || by >= h) continue;
        const B = by * w + bx;
        if (walls[B] || dist[B] <= nd) continue;
        const px = bx - d.dx;
        const py = by - d.dy;
        if (px < 0 || px >= w || py < 0 || py >= h) continue;
        const P = py * w + px;
        if (walls[P]) continue;
        dist[B] = nd;
        q[qe++] = B;
      }
    }
    return dist;
  });
  return { goalCells, tables, INF };
}

function hasFreeze2x2(w, h, walls, goals, boxMask) {
  // Check if any 2x2 block of (wall|box) contains at least one non-goal box
  for (let y = 0; y < h - 1; y += 1) {
    const row = y * w;
    for (let x = 0; x < w - 1; x += 1) {
      const c0 = row + x;
      const c1 = c0 + 1;
      const c2 = c0 + w;
      const c3 = c2 + 1;
      const b0 = boxMask[c0];
      const b1 = boxMask[c1];
      const b2 = boxMask[c2];
      const b3 = boxMask[c3];
      if (!(b0 || b1 || b2 || b3)) continue;
      if (
        (walls[c0] || b0) &&
        (walls[c1] || b1) &&
        (walls[c2] || b2) &&
        (walls[c3] || b3)
      ) {
        if (
          (b0 && !goals[c0]) ||
          (b1 && !goals[c1]) ||
          (b2 && !goals[c2]) ||
          (b3 && !goals[c3])
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

export function solveMoveOptimalAStar(engine, level, opts = {}) {
  const maxExpanded = opts.maxExpanded ?? 2_000_000;
  const maxTimeMs = opts.maxTimeMs ?? 30_000;
  const weight = opts.weight ?? 1;

  const t0 = performance.now();
  const initial = engine.parseLevel(level);
  const { w, h, walls, goals } = initial;
  const N = w * h;

  const deadSquares = engine.computeDeadSquares(initial);
  const { goalCells, tables, INF } = buildReversePushDistances(w, h, walls, goals);
  const initBoxes = sortedBoxIndices(initial.boxes);
  const K = initBoxes.length;
  const G = goalCells.length;

  function minMatchingLB(boxArr) {
    if (K > G) return INF;
    if (K <= 12 && G <= 12) {
      // Exact min-weight bipartite matching via bitmask DP
      const size = 1 << G;
      const dp = new Int32Array(size).fill(INF);
      dp[0] = 0;
      for (let i = 0; i < K; i += 1) {
        const b = boxArr[i];
        const next = new Int32Array(size).fill(INF);
        for (let mask = 0; mask < size; mask += 1) {
          const curVal = dp[mask];
          if (curVal >= INF) continue;
          for (let j = 0; j < G; j += 1) {
            if (mask & (1 << j)) continue;
            const d = tables[j][b];
            if (d >= INF) continue;
            const nm = mask | (1 << j);
            const cand = curVal + d;
            if (cand < next[nm]) next[nm] = cand;
          }
        }
        dp.set(next);
      }
      let best = INF;
      for (let mask = 0; mask < size; mask += 1) {
        if (dp[mask] < best) best = dp[mask];
      }
      return best;
    }
    // Fallback admissible lower bound: sum of min box->goal distances
    let sum = 0;
    for (let i = 0; i < K; i += 1) {
      const b = boxArr[i];
      let best = INF;
      for (let j = 0; j < G; j += 1) {
        const d = tables[j][b];
        if (d < best) best = d;
      }
      if (best >= INF) return INF;
      sum += best;
    }
    return sum;
  }

  function heuristic(player, boxArr) {
    const matching = minMatchingLB(boxArr);
    if (matching >= INF) return INF;
    if (matching === 0) return 0;
    const px = player % w;
    const py = (player / w) | 0;
    let minUnplaced = INF;
    for (let i = 0; i < K; i += 1) {
      const b = boxArr[i];
      if (goals[b]) continue;
      const d = Math.abs((b % w) - px) + Math.abs(((b / w) | 0) - py) - 1;
      if (d < minUnplaced) minUnplaced = d;
    }
    const walkSlack = minUnplaced > 0 && minUnplaced < INF ? minUnplaced : 0;
    return matching + walkSlack;
  }

  function isGoalBoxes(boxArr) {
    for (let i = 0; i < K; i += 1) {
      if (!goals[boxArr[i]]) return false;
    }
    return true;
  }

  function makeStateKey(player, boxArr) {
    let s = String.fromCharCode(player + 1);
    for (let i = 0; i < K; i += 1) {
      s += String.fromCharCode(boxArr[i] + 1);
    }
    return s;
  }

  const rootH = heuristic(initial.player, initBoxes);
  if (rootH >= INF) {
    return {
      ok: false,
      actions: [],
      optimalProven: false,
      lowerBoundRoot: -1,
      expanded: 0,
      generated: 0,
      deadPruned: 0,
      freezePruned: 0,
      elapsedSec: Number(((performance.now() - t0) / 1000).toFixed(4)),
      reason: "unreachable_goal",
    };
  }

  // Node pool arrays for compact memory footprint
  const nodePlayer = [initial.player];
  const nodeBoxes = [initBoxes];
  const nodeParent = [-1];
  const nodeDir = [-1];
  const nodeG = [0];

  const heap = new MinHeap();
  const bestG = new Map();
  const rootKey = makeStateKey(initial.player, initBoxes);
  bestG.set(rootKey, 0);
  heap.push(weight * rootH, 0, 0);

  const boxMask = new Uint8Array(N);
  let expanded = 0;
  let generated = 1;
  let deadPruned = 0;
  let freezePruned = 0;

  while (heap.size > 0) {
    if (expanded >= maxExpanded || performance.now() - t0 > maxTimeMs) {
      return {
        ok: false,
        actions: [],
        optimalProven: false,
        lowerBoundRoot: rootH,
        expanded,
        generated,
        deadPruned,
        freezePruned,
        elapsedSec: Number(((performance.now() - t0) / 1000).toFixed(4)),
        reason: expanded >= maxExpanded ? "max_expanded" : "max_time_ms",
      };
    }

    const [, g, id] = heap.pop();
    const player = nodePlayer[id];
    const boxes = nodeBoxes[id];
    const key = makeStateKey(player, boxes);
    const recordedG = bestG.get(key);
    if (recordedG !== undefined && g > recordedG) continue;

    expanded += 1;

    if (isGoalBoxes(boxes)) {
      const actions = [];
      let cur = id;
      while (nodeParent[cur] !== -1) {
        actions.push(DIR_DELTAS[nodeDir[cur]].dir);
        cur = nodeParent[cur];
      }
      actions.reverse();
      return {
        ok: true,
        actions,
        optimalProven: weight === 1,
        optimalMoves: actions.length,
        lowerBoundRoot: rootH,
        expanded,
        generated,
        deadPruned,
        freezePruned,
        elapsedSec: Number(((performance.now() - t0) / 1000).toFixed(4)),
        reason: null,
      };
    }

    boxMask.fill(0);
    for (let i = 0; i < K; i += 1) boxMask[boxes[i]] = 1;

    const px = player % w;
    const py = (player / w) | 0;
    const ng = g + 1;

    for (let dIdx = 0; dIdx < 4; dIdx += 1) {
      const d = DIR_DELTAS[dIdx];
      const nx = px + d.dx;
      const ny = py + d.dy;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const p1 = ny * w + nx;
      if (walls[p1]) continue;

      let nextBoxes = boxes;
      if (boxMask[p1]) {
        const nnx = nx + d.dx;
        const nny = ny + d.dy;
        if (nnx < 0 || nnx >= w || nny < 0 || nny >= h) continue;
        const p2 = nny * w + nnx;
        if (walls[p2] || boxMask[p2]) continue;
        if (deadSquares[p2] && !goals[p2]) {
          deadPruned += 1;
          continue;
        }
        boxMask[p1] = 0;
        boxMask[p2] = 1;
        if (hasFreeze2x2(w, h, walls, goals, boxMask)) {
          boxMask[p1] = 1;
          boxMask[p2] = 0;
          freezePruned += 1;
          continue;
        }
        nextBoxes = sortedBoxIndices(boxMask);
        boxMask[p1] = 1;
        boxMask[p2] = 0;
      }

      const nKey = makeStateKey(p1, nextBoxes);
      const prevG = bestG.get(nKey);
      if (prevG !== undefined && ng >= prevG) continue;

      const nh = heuristic(p1, nextBoxes);
      if (nh >= INF) continue;

      bestG.set(nKey, ng);
      const nid = nodePlayer.length;
      nodePlayer.push(p1);
      nodeBoxes.push(nextBoxes);
      nodeParent.push(id);
      nodeDir.push(dIdx);
      nodeG.push(ng);
      heap.push(ng + weight * nh, ng, nid);
      generated += 1;
    }
  }

  return {
    ok: false,
    actions: [],
    optimalProven: false,
    lowerBoundRoot: rootH,
    expanded,
    generated,
    deadPruned,
    freezePruned,
    elapsedSec: Number(((performance.now() - t0) / 1000).toFixed(4)),
    reason: "exhausted",
  };
}
