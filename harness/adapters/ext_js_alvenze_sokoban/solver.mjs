import { DIRS, parseLevel, pullDistances, liveSquares } from "./adapter.mjs";

/**
 * Min-heap ordered by (f, h, tie) for deterministic A* expansion.
 */
class MinHeap {
  constructor() {
    this.a = [];
  }
  get size() {
    return this.a.length;
  }
  less(i, j) {
    const x = this.a[i];
    const y = this.a[j];
    if (x[0] !== y[0]) return x[0] < y[0];
    if (x[1] !== y[1]) return x[1] < y[1];
    return x[2] < y[2];
  }
  push(item) {
    const a = this.a;
    let i = a.length;
    a.push(item);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(i, p)) break;
      const t = a[i];
      a[i] = a[p];
      a[p] = t;
      i = p;
    }
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length > 0) {
      a[0] = last;
      for (let i = 0; ; ) {
        let c = (i << 1) + 1;
        if (c >= a.length) break;
        if (c + 1 < a.length && this.less(c + 1, c)) c++;
        if (!this.less(c, i)) break;
        const t = a[i];
        a[i] = a[c];
        a[c] = t;
        i = c;
      }
    }
    return top;
  }
}

/** Frozen 2x2 block of walls/boxes containing an off-goal box (exact upstream check). */
function frozenBlock(w, wall, occupied, goal, t) {
  for (const a of [t, t - 1, t - w, t - w - 1]) {
    if (a < 0 || a + w + 1 >= wall.length) continue;
    const b = a + 1;
    const c = a + w;
    const d = c + 1;
    if (
      !(wall[a] || occupied[a]) ||
      !(wall[b] || occupied[b]) ||
      !(wall[c] || occupied[c]) ||
      !(wall[d] || occupied[d])
    ) {
      continue;
    }
    if (
      (occupied[a] && !goal[a]) ||
      (occupied[b] && !goal[b]) ||
      (occupied[c] && !goal[c]) ||
      (occupied[d] && !goal[d])
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Exact BFS walk distances from playerStart around walls & occupied boxes.
 */
function bfsDistances(w, wall, occupied, start, dist, prev, how, queue) {
  dist.fill(-1);
  let qh = 0;
  let qt = 0;
  dist[start] = 0;
  prev[start] = start;
  queue[qt++] = start;
  while (qh < qt) {
    const p = queue[qh++];
    const dp = dist[p];
    for (let k = 0; k < 4; k++) {
      const q = p + DIRS[k][1] * w + DIRS[k][0];
      if (q < 0 || q >= wall.length || wall[q] || occupied[q] || dist[q] !== -1) continue;
      dist[q] = dp + 1;
      prev[q] = p;
      how[q] = k;
      queue[qt++] = q;
    }
  }
}

function reconstructWalk(from, to, prev, how) {
  const out = [];
  for (let p = to; p !== from; p = prev[p]) {
    out.push(DIRS[how[p]][3]);
  }
  out.reverse();
  return out;
}

/**
 * Exact move-optimal push-macro A* solver (with configurable weight w).
 *
 * State key = (exact player cell, sorted box cells). Using exact player position
 * (instead of only reachable region) guarantees exact cumulative move cost g and
 * mathematical move optimality when weight === 1.
 *
 * Admissible heuristic h(boxes) = sum of pullDistances[box] (each box must be
 * pushed at least pullDistances[box] times, each push costing >= 1 move).
 */
export function solveMoveOptimalAStar(levelDef, { weight = 1, maxExpanded = 400_000 } = {}) {
  const t0 = process.hrtime.bigint();
  const parsed = parseLevel(levelDef.xsb);
  const { w, wall, goals, boxes: startBoxes, player: startPlayer } = parsed;
  const size = wall.length;

  const goal = new Uint8Array(size);
  for (const g of goals) goal[g] = 1;
  const live = liveSquares(w, wall, goals);
  const pullDist = pullDistances(w, wall, goals);

  const hBoxes = (bs) => {
    let s = 0;
    for (let i = 0; i < bs.length; i++) {
      const d = pullDist[bs[i]];
      if (d < 0) return -1;
      s += d;
    }
    return s;
  };
  const isGoal = (bs) => {
    for (let i = 0; i < bs.length; i++) if (!goal[bs[i]]) return false;
    return true;
  };
  const keyOf = (bs, p) => `${p}|${bs.join(",")}`;

  const h0 = hBoxes(startBoxes);
  if (h0 < 0) {
    return {
      solved: false,
      actions: [],
      expanded: 0,
      lowerBoundRoot: -1,
      optimalProven: false,
      elapsedSec: Number(process.hrtime.bigint() - t0) / 1e9,
      reason: "dead_root_box",
    };
  }
  if (isGoal(startBoxes)) {
    return {
      solved: true,
      actions: [],
      expanded: 0,
      lowerBoundRoot: 0,
      optimalProven: true,
      elapsedSec: Number(process.hrtime.bigint() - t0) / 1e9,
      reason: null,
    };
  }

  const occupied = new Uint8Array(size);
  const walkDist = new Int32Array(size);
  const prev = new Int32Array(size);
  const how = new Uint8Array(size);
  const queue = new Int32Array(size);

  const stBoxes = [startBoxes.slice()];
  const stPlayer = [startPlayer];
  const stParent = [-1];
  const stG = [0];
  const stPushTo = [0];
  const stPushDir = [0];

  const best = new Map();
  const rootKey = keyOf(startBoxes, startPlayer);
  best.set(rootKey, 0);

  const heap = new MinHeap();
  let tie = 0;
  heap.push([weight * h0, h0, tie++, 0]);

  let expanded = 0;
  let found = -1;

  while (heap.size > 0) {
    const [, , , s] = heap.pop();
    const bs = stBoxes[s];
    const p = stPlayer[s];
    const g = stG[s];
    const kCur = keyOf(bs, p);
    if (best.get(kCur) !== g) continue;

    if (isGoal(bs)) {
      found = s;
      break;
    }
    if (++expanded > maxExpanded) {
      return {
        solved: false,
        actions: [],
        expanded,
        lowerBoundRoot: h0,
        optimalProven: false,
        elapsedSec: Number(process.hrtime.bigint() - t0) / 1e9,
        reason: "max_expanded",
      };
    }

    for (let i = 0; i < bs.length; i++) occupied[bs[i]] = 1;
    bfsDistances(w, wall, occupied, p, walkDist, prev, how, queue);

    for (let bi = 0; bi < bs.length; bi++) {
      const b = bs[bi];
      for (let dIdx = 0; dIdx < 4; dIdx++) {
        const delta = DIRS[dIdx][1] * w + DIRS[dIdx][0];
        const stand = b - delta;
        const target = b + delta;
        if (stand < 0 || stand >= size || target < 0 || target >= size) continue;
        const wd = walkDist[stand];
        if (wd < 0 || wall[target] || occupied[target] || !live[target]) continue;

        occupied[b] = 0;
        occupied[target] = 1;
        const frozen = frozenBlock(w, wall, occupied, goal, target);
        occupied[target] = 0;
        occupied[b] = 1;
        if (frozen) continue;

        const nextBoxes = bs.slice();
        nextBoxes[bi] = target;
        nextBoxes.sort((a, c) => a - c);

        const nextG = g + wd + 1;
        const nKey = keyOf(nextBoxes, b);
        const prevBest = best.get(nKey);
        if (prevBest !== undefined && prevBest <= nextG) continue;

        const h = hBoxes(nextBoxes);
        if (h < 0) continue;

        const nid = stBoxes.length;
        stBoxes.push(nextBoxes);
        stPlayer.push(b);
        stParent.push(s);
        stG.push(nextG);
        stPushTo.push(target);
        stPushDir.push(dIdx);
        best.set(nKey, nextG);
        heap.push([nextG + weight * h, h, tie++, nid]);
      }
    }

    for (let i = 0; i < bs.length; i++) occupied[bs[i]] = 0;
  }

  if (found < 0) {
    return {
      solved: false,
      actions: [],
      expanded,
      lowerBoundRoot: h0,
      optimalProven: false,
      elapsedSec: Number(process.hrtime.bigint() - t0) / 1e9,
      reason: "exhausted",
    };
  }

  // Reconstruct full move sequence with shortest walks between pushes
  const chain = [];
  for (let s = found; s > 0; s = stParent[s]) chain.push(s);
  chain.reverse();

  const actions = [];
  let curPlayer = startPlayer;
  for (const s of chain) {
    const pState = stParent[s];
    const pBoxes = stBoxes[pState];
    const dIdx = stPushDir[s];
    const target = stPushTo[s];
    const delta = DIRS[dIdx][1] * w + DIRS[dIdx][0];
    const boxPos = target - delta;
    const standPos = boxPos - delta;

    for (let i = 0; i < pBoxes.length; i++) occupied[pBoxes[i]] = 1;
    bfsDistances(w, wall, occupied, curPlayer, walkDist, prev, how, queue);
    const walk = reconstructWalk(curPlayer, standPos, prev, how);
    for (let i = 0; i < pBoxes.length; i++) occupied[pBoxes[i]] = 0;

    for (let i = 0; i < walk.length; i++) actions.push(walk[i]);
    actions.push(DIRS[dIdx][3]);
    curPlayer = boxPos;
  }

  return {
    solved: true,
    actions,
    pushes: chain.length,
    moves: actions.length,
    expanded,
    lowerBoundRoot: h0,
    optimalProven: weight === 1,
    elapsedSec: Number(process.hrtime.bigint() - t0) / 1e9,
    reason: null,
  };
}
