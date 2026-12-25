import { loadGridFromString, GameStatusConstant, MoveTypeConstant, MOVE_TO_ACTION, upstreamLexSerialize, canonicalSerialize } from "./adapter.mjs";

const DIRS = [
  { code: "U", move: MoveTypeConstant.UP, dr: -1, dc: 0 },
  { code: "D", move: MoveTypeConstant.DOWN, dr: 1, dc: 0 },
  { code: "L", move: MoveTypeConstant.LEFT, dr: 0, dc: -1 },
  { code: "R", move: MoveTypeConstant.RIGHT, dr: 0, dc: 1 },
];

class MinHeap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(item) {
    const a = this.a;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f < item.f || (a[p].f === item.f && a[p].g <= item.g)) break;
      a[i] = a[p];
      i = p;
    }
    a[i] = item;
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length > 0) {
      let i = 0;
      const n = a.length;
      while (true) {
        const l = (i << 1) + 1;
        const r = l + 1;
        let smallest = i;
        if (l < n && (a[l].f < last.f || (a[l].f === last.f && a[l].g < last.g))) smallest = l;
        if (r < n) {
          const ref = smallest === i ? last : a[smallest];
          if (a[r].f < ref.f || (a[r].f === ref.f && a[r].g < ref.g)) smallest = r;
        }
        if (smallest === i) break;
        a[i] = a[smallest];
        i = smallest;
      }
      a[i] = last;
    }
    return top;
  }
}

function popcount(x) {
  let c = 0;
  while (x) { x &= x - 1; c++; }
  return c;
}

function buildGeometry(level) {
  const grid = loadGridFromString(level.raw);
  const H = grid.getHeight();
  const W = grid.getWidth();
  const border = grid.getBorder();
  const targets = grid.getTargetPoints();
  const boxes = grid.getBoxPoints();

  const rcToId = new Int16Array(H * W).fill(-1);
  const cells = [];
  const isGoal = [];

  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const idx = r * W + c;
      if (!border.has(idx)) {
        rcToId[idx] = cells.length;
        cells.push({ r, c, idx });
        isGoal.push(targets.has(idx) ? 1 : 0);
      }
    }
  }

  const numCells = cells.length;
  const neighbors = Array.from({ length: numCells }, () => [-1, -1, -1, -1]);
  for (let id = 0; id < numCells; id++) {
    const { r, c } = cells[id];
    for (let d = 0; d < 4; d++) {
      const nr = r + DIRS[d].dr;
      const nc = c + DIRS[d].dc;
      if (nr >= 0 && nr < H && nc >= 0 && nc < W) {
        const nid = rcToId[nr * W + nc];
        if (nid !== -1) neighbors[id][d] = nid;
      }
    }
  }

  // Static corner deadlock detection (non-goal cell with perpendicular walls)
  const deadCell = new Uint8Array(numCells);
  for (let id = 0; id < numCells; id++) {
    if (isGoal[id]) continue;
    const [u, dn, l, ri] = neighbors[id];
    if ((u === -1 || dn === -1) && (l === -1 || ri === -1)) {
      deadCell[id] = 1;
    }
  }

  const goalIds = Array.from(targets).sort((a, b) => a - b).map((idx) => rcToId[idx]);
  const startBoxes = Array.from(boxes).sort((a, b) => a - b).map((idx) => rcToId[idx]);
  startBoxes.sort((a, b) => a - b);
  const startPlayer = rcToId[grid.getPlayerPoint()];

  const distToGoal = goalIds.map((gid) => {
    const gr = cells[gid].r;
    const gc = cells[gid].c;
    const arr = new Int16Array(numCells);
    for (let id = 0; id < numCells; id++) {
      arr[id] = Math.abs(cells[id].r - gr) + Math.abs(cells[id].c - gc);
    }
    return arr;
  });
  const minDistToGoal = new Int16Array(numCells);
  for (let id = 0; id < numCells; id++) {
    let best = 1e9;
    for (let g = 0; g < goalIds.length; g++) {
      if (distToGoal[g][id] < best) best = distToGoal[g][id];
    }
    minDistToGoal[id] = best;
  }

  return {
    H, W, numCells, cells, neighbors, isGoal, goalIds, deadCell,
    startBoxes, startPlayer, distToGoal, minDistToGoal,
  };
}

function heuristic(boxes, geo) {
  const k = boxes.length;
  if (k <= 6) {
    const size = 1 << k;
    const dp = new Int32Array(size).fill(1e9);
    dp[0] = 0;
    for (let mask = 0; mask < size; mask++) {
      const bIdx = popcount(mask);
      if (bIdx >= k || dp[mask] >= 1e9) continue;
      const boxCell = boxes[bIdx];
      for (let g = 0; g < k; g++) {
        if (mask & (1 << g)) continue;
        const nmask = mask | (1 << g);
        const cand = dp[mask] + geo.distToGoal[g][boxCell];
        if (cand < dp[nmask]) dp[nmask] = cand;
      }
    }
    return dp[size - 1];
  }
  let s = 0;
  for (let i = 0; i < k; i++) s += geo.minDistToGoal[boxes[i]];
  return s;
}

function isSolved(boxes, isGoal) {
  for (let i = 0; i < boxes.length; i++) {
    if (!isGoal[boxes[i]]) return false;
  }
  return true;
}

function stateKey(playerId, boxes) {
  return `${playerId}|${boxes.join(",")}`;
}

function reachableDistances(startPlayer, boxesSet, geo) {
  const n = geo.numCells;
  const dist = new Int16Array(n).fill(-1);
  const parent = new Int16Array(n).fill(-1);
  const pdir = new Int8Array(n).fill(-1);
  const q = new Int16Array(n);
  let head = 0, tail = 0;
  dist[startPlayer] = 0;
  q[tail++] = startPlayer;
  let minCell = startPlayer;

  while (head < tail) {
    const u = q[head++];
    if (u < minCell) minCell = u;
    const nu = geo.neighbors[u];
    for (let d = 0; d < 4; d++) {
      const v = nu[d];
      if (v === -1 || dist[v] !== -1 || boxesSet[v]) continue;
      dist[v] = dist[u] + 1;
      parent[v] = u;
      pdir[v] = d;
      q[tail++] = v;
    }
  }
  return { dist, parent, pdir, minCell };
}

function reconstructWalk(target, parent, pdir) {
  const out = [];
  let cur = target;
  while (parent[cur] !== -1) {
    out.push(DIRS[pdir[cur]].code);
    cur = parent[cur];
  }
  out.reverse();
  return out;
}

export function solvePushMacroAStar(level, { weight = 1, mode = "moves", maxExpanded = 800000, timeLimitMs = 30000 } = {}) {
  const t0 = performance.now();
  const geo = buildGeometry(level);
  const boxesSet = new Uint8Array(geo.numCells);

  if (isSolved(geo.startBoxes, geo.isGoal)) {
    return {
      solved: true,
      actions: [],
      pushes: 0,
      expanded: 0,
      optimalProven: true,
      lowerBoundRoot: 0,
      elapsedSec: (performance.now() - t0) / 1000,
      failureReason: null,
    };
  }

  const h0 = heuristic(geo.startBoxes, geo);
  const nodes = [];
  const open = new MinHeap();
  const bestG = new Map();

  for (const b of geo.startBoxes) boxesSet[b] = 1;
  const r0 = reachableDistances(geo.startPlayer, boxesSet, geo);
  for (const b of geo.startBoxes) boxesSet[b] = 0;

  const rootKey = stateKey(mode === "moves" ? geo.startPlayer : r0.minCell, geo.startBoxes);
  bestG.set(rootKey, 0);
  nodes.push({
    player: geo.startPlayer,
    boxes: geo.startBoxes,
    g: 0,
    moves: 0,
    pushes: 0,
    parent: -1,
    pushBoxIdx: -1,
    pushDir: -1,
    pushFromPlayer: -1,
  });
  open.push({ idx: 0, g: 0, f: weight * h0 });

  let expanded = 0;
  const opp = [1, 0, 3, 2];

  while (open.size > 0) {
    if (expanded >= maxExpanded || performance.now() - t0 > timeLimitMs) {
      return {
        solved: false,
        actions: [],
        pushes: 0,
        expanded,
        optimalProven: false,
        lowerBoundRoot: h0,
        elapsedSec: (performance.now() - t0) / 1000,
        failureReason: expanded >= maxExpanded ? "max_expanded_reached" : "time_limit_exceeded",
      };
    }

    const curItem = open.pop();
    const curIdx = curItem.idx;
    const node = nodes[curIdx];

    for (const b of node.boxes) boxesSet[b] = 1;
    const reach = reachableDistances(node.player, boxesSet, geo);
    const ck = stateKey(mode === "moves" ? node.player : reach.minCell, node.boxes);
    if (curItem.g > (bestG.get(ck) ?? Infinity)) {
      for (const b of node.boxes) boxesSet[b] = 0;
      continue;
    }

    expanded++;

    if (isSolved(node.boxes, geo.isGoal)) {
      for (const b of node.boxes) boxesSet[b] = 0;
      const chain = [];
      let p = curIdx;
      while (nodes[p].parent !== -1) {
        chain.push(nodes[p]);
        p = nodes[p].parent;
      }
      chain.reverse();

      const actions = [];
      let curPlayer = geo.startPlayer;
      const curBoxes = geo.startBoxes.slice();
      for (const stepNode of chain) {
        for (const b of curBoxes) boxesSet[b] = 1;
        const r = reachableDistances(curPlayer, boxesSet, geo);
        for (const b of curBoxes) boxesSet[b] = 0;
        const walk = reconstructWalk(stepNode.pushFromPlayer, r.parent, r.pdir);
        for (const w of walk) actions.push(w);
        actions.push(DIRS[stepNode.pushDir].code);

        const boxCell = curBoxes[stepNode.pushBoxIdx];
        const nextBoxCell = geo.neighbors[boxCell][stepNode.pushDir];
        curPlayer = boxCell;
        curBoxes[stepNode.pushBoxIdx] = nextBoxCell;
        curBoxes.sort((a, b) => a - b);
      }

      return {
        solved: true,
        actions,
        pushes: node.pushes,
        expanded,
        optimalProven: weight === 1 && mode === "moves",
        lowerBoundRoot: h0,
        elapsedSec: (performance.now() - t0) / 1000,
        failureReason: null,
      };
    }

    for (let bi = 0; bi < node.boxes.length; bi++) {
      const bCell = node.boxes[bi];
      const bn = geo.neighbors[bCell];
      for (let d = 0; d < 4; d++) {
        const pushFrom = bn[opp[d]];
        const pushTo = bn[d];
        if (pushFrom === -1 || pushTo === -1) continue;
        if (reach.dist[pushFrom] === -1) continue;
        if (boxesSet[pushTo]) continue;
        if (geo.deadCell[pushTo]) continue;

        const walkDist = reach.dist[pushFrom];
        const newMoves = node.moves + walkDist + 1;
        const newPushes = node.pushes + 1;
        const newG = mode === "moves" ? newMoves : newPushes;

        const newBoxes = node.boxes.slice();
        newBoxes[bi] = pushTo;
        newBoxes.sort((a, b) => a - b);

        boxesSet[bCell] = 0;
        boxesSet[pushTo] = 1;
        let minCell = bCell;
        if (mode !== "moves") {
          const q = new Int16Array(geo.numCells);
          const vis = new Uint8Array(geo.numCells);
          let qh = 0, qt = 0;
          vis[bCell] = 1;
          q[qt++] = bCell;
          while (qh < qt) {
            const u = q[qh++];
            if (u < minCell) minCell = u;
            const nu = geo.neighbors[u];
            for (let dd = 0; dd < 4; dd++) {
              const v = nu[dd];
              if (v !== -1 && !vis[v] && !boxesSet[v]) {
                vis[v] = 1;
                q[qt++] = v;
              }
            }
          }
        }
        boxesSet[pushTo] = 0;
        boxesSet[bCell] = 1;

        const nk = stateKey(mode === "moves" ? bCell : minCell, newBoxes);
        const prevG = bestG.get(nk);
        if (prevG !== undefined && newG >= prevG) continue;
        bestG.set(nk, newG);

        const h = heuristic(newBoxes, geo);
        const newIdx = nodes.length;
        nodes.push({
          player: bCell,
          boxes: newBoxes,
          g: newG,
          moves: newMoves,
          pushes: newPushes,
          parent: curIdx,
          pushBoxIdx: bi,
          pushDir: d,
          pushFromPlayer: pushFrom,
        });
        open.push({ idx: newIdx, g: newG, f: newG + weight * h });
      }
    }

    for (const b of node.boxes) boxesSet[b] = 0;
  }

  return {
    solved: false,
    actions: [],
    pushes: 0,
    expanded,
    optimalProven: false,
    lowerBoundRoot: h0,
    elapsedSec: (performance.now() - t0) / 1000,
    failureReason: "unsolvable",
  };
}

// Check if upstream solver.ts lexicographical sort differs from numeric sort on initial level boxes
export function checkLexSortBug(level) {
  const g = loadGridFromString(level.raw);
  const boxes = Array.from(g.getBoxPoints());
  const lexKey = upstreamLexSerialize(boxes, g.getPlayerPoint());
  const numSorted = boxes.slice().sort((a, b) => a - b);
  const lexSorted = boxes.slice().sort();
  return {
    differs: numSorted.join(",") !== lexSorted.join(","),
    numericOrder: numSorted,
    lexOrder: lexSorted,
    lexKey,
    canonicalKey: canonicalSerialize(boxes, g.getPlayerPoint()),
  };
}
