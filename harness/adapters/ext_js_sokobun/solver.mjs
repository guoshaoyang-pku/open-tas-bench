import { DIRS, parseLevel } from "./adapter.mjs";

/**
 * Min-heap priority queue keyed by numeric priority.
 */
class MinHeap {
  constructor() {
    this.keys = [];
    this.vals = [];
  }
  get size() {
    return this.keys.length;
  }
  push(key, val) {
    let i = this.keys.length;
    this.keys.push(key);
    this.vals.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.keys[p] <= this.keys[i]) break;
      [this.keys[p], this.keys[i]] = [this.keys[i], this.keys[p]];
      [this.vals[p], this.vals[i]] = [this.vals[i], this.vals[p]];
      i = p;
    }
  }
  pop() {
    const topKey = this.keys[0];
    const topVal = this.vals[0];
    const lastKey = this.keys.pop();
    const lastVal = this.vals.pop();
    if (this.keys.length > 0) {
      this.keys[0] = lastKey;
      this.vals[0] = lastVal;
      let i = 0;
      const n = this.keys.length;
      while (true) {
        let s = i;
        const l = 2 * i + 1;
        const r = 2 * i + 2;
        if (l < n && this.keys[l] < this.keys[s]) s = l;
        if (r < n && this.keys[r] < this.keys[s]) s = r;
        if (s === i) break;
        [this.keys[i], this.keys[s]] = [this.keys[s], this.keys[i]];
        [this.vals[i], this.vals[s]] = [this.vals[s], this.vals[i]];
        i = s;
      }
    }
    return [topKey, topVal];
  }
}

/**
 * Pull-back box-alone shortest push distance from every floor cell to each goal.
 * Returns { nearest: Int32Array, live: Uint8Array, goalDist: Int32Array[] }.
 */
function precomputePullDistances(w, h, floor, goals) {
  const size = w * h;
  const nearest = new Int32Array(size).fill(1e9);
  const live = new Uint8Array(size);
  const goalDist = [];

  for (const g of goals) {
    const d = new Int32Array(size).fill(1e9);
    d[g] = 0;
    nearest[g] = 0;
    live[g] = 1;
    const q = [g];
    for (let qi = 0; qi < q.length; qi++) {
      const x = q[qi];
      const cx = x % w;
      const cy = Math.floor(x / w);
      for (let k = 0; k < 4; k++) {
        const dx = DIRS[k][0];
        const dy = DIRS[k][1];
        const bx = cx - dx;
        const by = cy - dy;
        const px = bx - dx;
        const py = by - dy;
        if (
          bx < 0 || bx >= w || by < 0 || by >= h ||
          px < 0 || px >= w || py < 0 || py >= h
        ) continue;
        const bi = by * w + bx;
        const pi = py * w + px;
        if (floor[bi] && floor[pi] && d[bi] === 1e9) {
          d[bi] = d[x] + 1;
          live[bi] = 1;
          if (d[bi] < nearest[bi]) nearest[bi] = d[bi];
          q.push(bi);
        }
      }
    }
    goalDist.push(d);
  }
  return { nearest, live, goalDist };
}

/**
 * BFS from player position over empty floor cells.
 * Returns Int32Array of walk distances (-1 if unreachable) and parent dir array.
 */
function bfsReach(w, h, floor, boxSet, start) {
  const size = w * h;
  const dist = new Int32Array(size).fill(-1);
  const parent = new Int32Array(size).fill(-1);
  const parentDir = new Int8Array(size).fill(-1);
  dist[start] = 0;
  const q = [start];
  let minCell = start;

  for (let qi = 0; qi < q.length; qi++) {
    const p = q[qi];
    if (p < minCell) minCell = p;
    const px = p % w;
    const py = Math.floor(p / w);
    for (let k = 0; k < 4; k++) {
      const nx = px + DIRS[k][0];
      const ny = py + DIRS[k][1];
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const ni = ny * w + nx;
      if (floor[ni] && !boxSet[ni] && dist[ni] < 0) {
        dist[ni] = dist[p] + 1;
        parent[ni] = p;
        parentDir[ni] = k;
        q.push(ni);
      }
    }
  }
  return { dist, parent, parentDir, minCell };
}

function reconstructWalk(parent, parentDir, from, to) {
  const out = [];
  let cur = to;
  while (cur !== from) {
    out.push(DIRS[parentDir[cur]][2]);
    cur = parent[cur];
  }
  out.reverse();
  return out;
}

/**
 * Exact min-cost bipartite matching (Hungarian algorithm) for n <= 12.
 * Returns admissible lower bound on pushes remaining.
 */
function hungarianMinCost(costMatrix) {
  const n = costMatrix.length;
  const u = new Float64Array(n + 1);
  const v = new Float64Array(n + 1);
  const p = new Int32Array(n + 1);
  const way = new Int32Array(n + 1);

  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Float64Array(n + 1).fill(Infinity);
    const used = new Uint8Array(n + 1);
    do {
      used[j0] = 1;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (!used[j]) {
          const cur = costMatrix[i0 - 1][j - 1] - u[i0] - v[j];
          if (cur < minv[j]) {
            minv[j] = cur;
            way[j] = j0;
          }
          if (minv[j] < delta) {
            delta = minv[j];
            j1 = j;
          }
        }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0 !== 0);
  }
  const ans = -v[0];
  return ans >= 1e8 ? Infinity : ans;
}

/**
 * Simple 2x2 non-goal wall/box freeze check (conservative, never prunes solvable states).
 */
function hasDeadlock2x2(w, h, floor, boxSet, goalSet, bx, by) {
  for (let oy = -1; oy <= 0; oy++) {
    for (let ox = -1; ox <= 0; ox++) {
      let blocked = 0;
      let ungoaledBox = false;
      for (let dy = 0; dy <= 1; dy++) {
        for (let dx = 0; dx <= 1; dx++) {
          const cx = bx + ox + dx;
          const cy = by + oy + dy;
          const ci = cy * w + cx;
          if (cx < 0 || cx >= w || cy < 0 || cy >= h || !floor[ci]) {
            blocked++;
          } else if (boxSet[ci]) {
            blocked++;
            if (!goalSet[ci]) ungoaledBox = true;
          }
        }
      }
      if (blocked === 4 && ungoaledBox) return true;
    }
  }
  return false;
}

/**
 * Push-macro A* / Greedy Best-First solver.
 * mode:
 *   - "greedy": greedy best-first minimizing heuristic h (fast non-optimal baseline)
 *   - "astar":  weighted A* minimizing g + weight*h where g = total player moves
 *               When weight=1, optimal move count is strictly proven!
 */
export function solvePushMacro(levelDef, options = {}) {
  const {
    weight = 1,
    greedy = false,
    maxExpanded = 150_000,
    useHungarian = true,
    canonicalPlayer = false,
    pushCostOnly = false,
  } = options;

  const t0 = process.hrtime.bigint();
  const parsed = parseLevel(levelDef.xsb, levelDef.name);
  const { w, h, floor, goals } = parsed;
  const size = w * h;
  const numBoxes = parsed.boxes.length;

  const goalSet = new Uint8Array(size);
  for (const g of goals) goalSet[g] = 1;

  const { nearest, live, goalDist } = precomputePullDistances(w, h, floor, goals);

  const calcHeuristic = (boxes) => {
    for (const b of boxes) {
      if (!live[b]) return Infinity;
    }
    if (!useHungarian || numBoxes <= 1) {
      let s = 0;
      for (const b of boxes) s += nearest[b];
      return s;
    }
    const mat = new Array(numBoxes);
    for (let i = 0; i < numBoxes; i++) {
      const b = boxes[i];
      const row = new Float64Array(numBoxes);
      for (let j = 0; j < numBoxes; j++) {
        row[j] = goalDist[j][b];
      }
      mat[i] = row;
    }
    return hungarianMinCost(mat);
  };

  const isSolved = (boxes) => {
    for (const b of boxes) if (!goalSet[b]) return false;
    return true;
  };

  const stateKey = (boxes, playerCell) => `${boxes.join(",")}|${playerCell}`;

  const startBoxes = parsed.boxes.slice().sort((a, b) => a - b);
  const startBoxSet = new Uint8Array(size);
  for (const b of startBoxes) startBoxSet[b] = 1;
  const startReach = bfsReach(w, h, floor, startBoxSet, parsed.player);
  const rootH = calcHeuristic(startBoxes);

  if (!Number.isFinite(rootH)) {
    return {
      solved: false,
      actions: [],
      expanded: 0,
      lowerBoundRoot: -1,
      optimalProven: false,
      reason: "unsolvable_root_deadlock",
      elapsedSec: Number(process.hrtime.bigint() - t0) / 1e9,
    };
  }

  // Node store for compact backtracking
  // Each node: { boxes, player, g, pushes, parentNode, walkFrom, walkTo, pushDir }
  const nodes = [
    {
      boxes: startBoxes,
      player: parsed.player,
      g: 0,
      pushes: 0,
      parentIdx: -1,
      walkActions: [],
      pushChar: "",
    },
  ];

  const heap = new MinHeap();
  const rootF = greedy ? rootH : weight * rootH;
  heap.push(rootF, 0);

  const bestG = new Map();
  // Exact player cell key is required for strict move optimality (w=1);
  // canonical min-reachable cell is safe for push-only/weighted/greedy.
  const useCanon = greedy || canonicalPlayer;
  const keyFn = (boxes, playerCell, minCell) =>
    useCanon ? stateKey(boxes, minCell) : stateKey(boxes, playerCell);

  bestG.set(keyFn(startBoxes, parsed.player, startReach.minCell), 0);

  let expanded = 0;
  while (heap.size > 0) {
    const [, nodeIdx] = heap.pop();
    const node = nodes[nodeIdx];
    const { boxes, player, g, pushes } = node;

    if (isSolved(boxes)) {
      // Reconstruct full action sequence
      const chunks = [];
      let cur = nodeIdx;
      while (cur > 0) {
        const nd = nodes[cur];
        chunks.push(nd.pushChar);
        if (nd.walkActions.length > 0) {
          for (let i = nd.walkActions.length - 1; i >= 0; i--) {
            chunks.push(nd.walkActions[i]);
          }
        }
        cur = nd.parentIdx;
      }
      chunks.reverse();
      return {
        solved: true,
        actions: chunks,
        expanded,
        lowerBoundRoot: rootH,
        optimalProven: !greedy && weight === 1,
        reason: null,
        elapsedSec: Number(process.hrtime.bigint() - t0) / 1e9,
      };
    }

    if (expanded >= maxExpanded) {
      return {
        solved: false,
        actions: [],
        expanded,
        lowerBoundRoot: rootH,
        optimalProven: false,
        reason: "max_expanded_exceeded",
        elapsedSec: Number(process.hrtime.bigint() - t0) / 1e9,
      };
    }
    expanded++;

    const boxSet = new Uint8Array(size);
    for (const b of boxes) boxSet[b] = 1;
    const reach = bfsReach(w, h, floor, boxSet, player);

    const curKey = keyFn(boxes, player, reach.minCell);
    if (!greedy && bestG.get(curKey) < g) continue;

    for (let bi = 0; bi < numBoxes; bi++) {
      const b = boxes[bi];
      const bx = b % w;
      const by = Math.floor(b / w);

      for (let k = 0; k < 4; k++) {
        const dx = DIRS[k][0];
        const dy = DIRS[k][1];
        const px = bx - dx;
        const py = by - dy;
        const tx = bx + dx;
        const ty = by + dy;
        if (
          px < 0 || px >= w || py < 0 || py >= h ||
          tx < 0 || tx >= w || ty < 0 || ty >= h
        ) continue;

        const stand = py * w + px;
        const target = ty * w + tx;
        if (reach.dist[stand] < 0) continue;
        if (!floor[target] || boxSet[target]) continue;
        if (!live[target]) continue;

        // Apply push
        boxSet[b] = 0;
        boxSet[target] = 1;
        const dead = hasDeadlock2x2(w, h, floor, boxSet, goalSet, tx, ty);
        boxSet[target] = 0;
        boxSet[b] = 1;
        if (dead) continue;

        const nextBoxes = boxes.slice();
        nextBoxes[bi] = target;
        nextBoxes.sort((a, c) => a - c);

        const nextG = pushCostOnly ? pushes + 1 : g + reach.dist[stand] + 1;
        const nextPlayer = b;

        let nextKey;
        if (useCanon) {
          const nbs = new Uint8Array(size);
          for (const nb of nextBoxes) nbs[nb] = 1;
          const nReach = bfsReach(w, h, floor, nbs, nextPlayer);
          nextKey = stateKey(nextBoxes, nReach.minCell);
        } else {
          nextKey = stateKey(nextBoxes, nextPlayer);
        }

        const prevBest = bestG.get(nextKey);
        if (prevBest !== undefined && prevBest <= nextG) continue;

        const hVal = calcHeuristic(nextBoxes);
        if (!Number.isFinite(hVal)) continue;

        bestG.set(nextKey, nextG);
        const walkActions = reconstructWalk(reach.parent, reach.parentDir, player, stand);
        const childIdx = nodes.length;
        nodes.push({
          boxes: nextBoxes,
          player: nextPlayer,
          g: nextG,
          pushes: pushes + 1,
          parentIdx: nodeIdx,
          walkActions,
          pushChar: DIRS[k][2],
        });
        const f = greedy ? hVal : nextG + weight * hVal;
        heap.push(f, childIdx);
      }
    }
  }

  return {
    solved: false,
    actions: [],
    expanded,
    lowerBoundRoot: rootH,
    optimalProven: false,
    reason: "search_exhausted",
    elapsedSec: Number(process.hrtime.bigint() - t0) / 1e9,
  };
}

export function solveGreedyBaseline(levelDef) {
  return solvePushMacro(levelDef, {
    greedy: true,
    useHungarian: false,
    maxExpanded: 50_000,
  });
}

export function solveTasAStar(levelDef) {
  // 1. Exact move-optimal A* (weight = 1, exact player-cell deduplication, Hungarian LB)
  const exact = solvePushMacro(levelDef, {
    weight: 1,
    greedy: false,
    useHungarian: true,
    canonicalPlayer: false,
    pushCostOnly: false,
    maxExpanded: 100_000,
  });
  if (exact.solved) {
    return { ...exact, solverTag: "push_macro_astar_w1_hungarian" };
  }

  // 2. For harder 6+ box puzzles, run push-cost A* and weighted move A* with
  // canonical reachable-player deduplication and keep the best move count.
  const candidates = [
    {
      tag: "push_macro_astar_pushes_w2_hungarian",
      opts: { weight: 2, useHungarian: true, canonicalPlayer: true, pushCostOnly: true, maxExpanded: 80_000 },
    },
    {
      tag: "push_macro_wastar_w12_hungarian",
      opts: { weight: 12, useHungarian: true, canonicalPlayer: true, pushCostOnly: false, maxExpanded: 80_000 },
    },
    {
      tag: "push_macro_wastar_w3_hungarian",
      opts: { weight: 3, useHungarian: true, canonicalPlayer: true, pushCostOnly: true, maxExpanded: 80_000 },
    },
  ];

  let best = null;
  let totalExpanded = exact.expanded;
  let totalElapsed = exact.elapsedSec;
  for (const cand of candidates) {
    const res = solvePushMacro(levelDef, { greedy: false, ...cand.opts });
    totalExpanded += res.expanded;
    totalElapsed += res.elapsedSec;
    if (res.solved) {
      if (!best || res.actions.length < best.actions.length) {
        best = {
          ...res,
          optimalProven: false,
          solverTag: cand.tag,
        };
      }
    }
  }
  if (best) {
    return {
      ...best,
      expanded: totalExpanded,
      elapsedSec: totalElapsed,
    };
  }
  return {
    ...exact,
    expanded: totalExpanded,
    elapsedSec: totalElapsed,
    optimalProven: false,
    solverTag: "push_macro_wastar_fallback_unsolved",
  };
}
