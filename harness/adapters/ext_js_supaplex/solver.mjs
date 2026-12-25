import { createRequire } from "node:module";
import { createRunner, stepRunner } from "./adapter.mjs";

const require = createRequire(import.meta.url);
const { TILE_ID, TILE_FROM_ID } = require("./core/core/level/LevelLoader.js");
const { isPassableTile } = require("./core/core/tiles/tiles.js");
const { directionDelta } = require("./core/core/direction.js");

const DIRS = [
  { a: "U", dir: "UP", dx: 0, dy: -1 },
  { a: "D", dir: "DOWN", dx: 0, dy: 1 },
  { a: "L", dir: "LEFT", dx: -1, dy: 0 },
  { a: "R", dir: "RIGHT", dx: 1, dy: 0 },
];
const ACTIONS = ["U", "D", "L", "R", "N"];

function snapshotEngine(engine) {
  return {
    tiles: engine.grid.tiles.slice(),
    entity: engine.grid.entity.slice(),
    movers: engine.movers.map((m) => ({ ...m })),
    generators: engine.generators.map((g) => ({
      x: g.x,
      y: g.y,
      reach: { ...g.reach },
      pulseTick: g.pulseTick,
    })),
    explosions: Array.from(engine.explosions.entries()),
    murphyX: engine.murphyX,
    murphyY: engine.murphyY,
    murphyCarrying: engine.murphyCarrying,
    murphyDead: engine.murphyDead,
    infotronsRemaining: engine.infotronsRemaining,
    electronsRemaining: engine.electronsRemaining,
    baseOpen: engine.baseOpen,
    levelComplete: engine.levelComplete,
    tickCount: engine.tickCount,
  };
}

function restoreEngine(engine, snap) {
  engine.grid.tiles.set(snap.tiles);
  for (let i = 0; i < snap.entity.length; i++) {
    engine.grid.entity[i] = snap.entity[i];
  }
  engine.movers = snap.movers.map((m) => ({ ...m }));
  engine.generators = snap.generators.map((g) => ({
    x: g.x,
    y: g.y,
    reach: { ...g.reach },
    pulseTick: g.pulseTick,
  }));
  engine.explosions = new Map(snap.explosions);
  engine.murphyX = snap.murphyX;
  engine.murphyY = snap.murphyY;
  engine.murphyCarrying = snap.murphyCarrying;
  engine.murphyDead = snap.murphyDead;
  engine.infotronsRemaining = snap.infotronsRemaining;
  engine.electronsRemaining = snap.electronsRemaining;
  engine.baseOpen = snap.baseOpen;
  engine.levelComplete = snap.levelComplete;
  engine.tickCount = snap.tickCount;
}

function findTileCoords(level, tileKind) {
  const id = TILE_ID[tileKind];
  const out = [];
  for (let y = 0; y < level.height; y++) {
    for (let x = 0; x < level.width; x++) {
      if (level.tiles[y * level.width + x] === id) out.push({ x, y });
    }
  }
  return out;
}

function portalTarget(portalPairs, x, y) {
  for (const [a, b] of portalPairs) {
    if (a.x === x && a.y === y) return b;
    if (b.x === x && b.y === y) return a;
  }
  return null;
}

// Compute BFS shortest step distances from a single source cell (sx, sy)
function bfsDistances(level, sx, sy, { allowPortals = true, allowDestructible = false } = {}) {
  const W = level.width;
  const H = level.height;
  const INF = 1e9;
  const dist = new Int32Array(W * H).fill(INF);
  const start = sy * W + sx;
  dist[start] = 0;
  const q = [start];
  let head = 0;
  while (head < q.length) {
    const cur = q[head++];
    const cx = cur % W;
    const cy = Math.floor(cur / W);
    const cd = dist[cur];
    for (const d of DIRS) {
      const nx = cx + d.dx;
      const ny = cy + d.dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const t = TILE_FROM_ID[level.tiles[ny * W + nx]];
      const passable = isPassableTile(t, d.dir) || (allowDestructible && t === "DESTRUCTIBLE_WALL");
      if (!passable) continue;
      let tx = nx;
      let ty = ny;
      if (allowPortals && t === "PORTAL") {
        const exit = portalTarget(level.portalPairs, nx, ny);
        if (exit) {
          const ex = exit.x + d.dx;
          const ey = exit.y + d.dy;
          if (ex >= 0 && ey >= 0 && ex < W && ey < H) {
            const et = TILE_FROM_ID[level.tiles[ey * W + ex]];
            if (isPassableTile(et, d.dir) || (allowDestructible && et === "DESTRUCTIBLE_WALL")) {
              tx = ex;
              ty = ey;
            }
          }
        }
      }
      const nxt = ty * W + tx;
      if (cd + 1 < dist[nxt]) {
        dist[nxt] = cd + 1;
        q.push(nxt);
      }
    }
  }
  return dist;
}

// State key for deduplication
function stateKey(snap, infotronCells, width) {
  let mask = 0;
  const infId = TILE_ID.INFOTRON;
  for (let i = 0; i < infotronCells.length; i++) {
    const c = infotronCells[i];
    if (snap.tiles[c.y * width + c.x] === infId) mask |= 1 << i;
  }
  let mStr = "";
  for (const m of snap.movers) {
    mStr += `${m.x},${m.y},${m.dir},${m.fallDir ?? ""};`;
  }
  let gStr = "";
  if (snap.generators.length > 0) {
    for (const g of snap.generators) {
      gStr += `${g.pulseTick % 6},${g.reach.UP},${g.reach.DOWN},${g.reach.LEFT},${g.reach.RIGHT};`;
    }
  }
  let eStr = "";
  if (snap.explosions.length > 0) {
    const arr = snap.explosions
      .map(([k, exp]) => `${k}:${exp - snap.tickCount}`)
      .sort();
    eStr = arr.join(",");
  }
  return `${snap.murphyX},${snap.murphyY},${mask},${snap.murphyCarrying ? 1 : 0},${snap.baseOpen ? 1 : 0}|${mStr}|${gStr}|${eStr}`;
}

// Admissible lower-bound heuristic in ticks (2 ticks per Murphy step)
function makeHeuristic(level, infotronCells, baseCell, allowDestructible) {
  const W = level.width;
  const baseIdx = baseCell.y * W + baseCell.x;
  const allTargets = [...infotronCells, baseCell];
  // Precompute reverse-friendly all-pairs via BFS from each target (or full cell table on demand)
  const fromCellCache = new Map();
  function distBetween(x1, y1, x2, y2) {
    const k = y1 * W + x1;
    let d = fromCellCache.get(k);
    if (!d) {
      d = bfsDistances(level, x1, y1, { allowPortals: true, allowDestructible });
      fromCellCache.set(k, d);
    }
    return d[y2 * W + x2];
  }

  // Exact TSP over remaining infotrons ending at baseCell (fast since <= 6 infotrons)
  function tsp(cx, cy, rem) {
    if (rem.length === 0) return distBetween(cx, cy, baseCell.x, baseCell.y);
    if (rem.length > 6) {
      let best = Infinity;
      for (const t of rem) {
        const v = distBetween(cx, cy, t.x, t.y) + distBetween(t.x, t.y, baseCell.x, baseCell.y);
        if (v < best) best = v;
      }
      return best;
    }
    let best = Infinity;
    for (let i = 0; i < rem.length; i++) {
      const t = rem[i];
      const step = distBetween(cx, cy, t.x, t.y);
      if (step >= best) continue;
      const nextRem = rem.slice(0, i).concat(rem.slice(i + 1));
      const total = step + tsp(t.x, t.y, nextRem);
      if (total < best) best = total;
    }
    return best;
  }

  return function hTicks(snap) {
    if (snap.baseOpen || snap.infotronsRemaining === 0) {
      const d = distBetween(snap.murphyX, snap.murphyY, baseCell.x, baseCell.y);
      return d >= 1e8 ? 1e9 : d * 2;
    }
    const infId = TILE_ID.INFOTRON;
    const rem = [];
    for (const c of infotronCells) {
      if (snap.tiles[c.y * W + c.x] === infId) rem.push(c);
    }
    const d = tsp(snap.murphyX, snap.murphyY, rem);
    return d >= 1e8 ? 1e9 : d * 2;
  };
}

// Binary min-heap for A*
class MinHeap {
  constructor() {
    this.a = [];
  }
  get size() {
    return this.a.length;
  }
  push(node) {
    this.a.push(node);
    let i = this.a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.a[p].f <= this.a[i].f) break;
      [this.a[p], this.a[i]] = [this.a[i], this.a[p]];
      i = p;
    }
  }
  pop() {
    const top = this.a[0];
    const last = this.a.pop();
    if (this.a.length > 0) {
      this.a[0] = last;
      let i = 0;
      while (true) {
        let s = i;
        const l = 2 * i + 1;
        const r = 2 * i + 2;
        if (l < this.a.length && this.a[l].f < this.a[s].f) s = l;
        if (r < this.a.length && this.a[r].f < this.a[s].f) s = r;
        if (s === i) break;
        [this.a[i], this.a[s]] = [this.a[s], this.a[i]];
        i = s;
      }
    }
    return top;
  }
}

// Baseline solver: static 4-dir BFS toward nearest infotron (then base),
// ignoring portals, dynamic enemies, explosions, and electrons.
export function solveBaselineGreedy(levelIndex, maxSteps = 200) {
  const runner = createRunner(levelIndex);
  const { level, engine } = runner;
  const W = level.width;
  const H = level.height;
  const baseCell = findTileCoords(level, "BASE")[0];
  const actions = [];

  for (let step = 0; step < maxSteps; step++) {
    if (engine.isLevelComplete || !engine.murphyAlive) break;

    const mx = engine.murphyPosition.x;
    const my = engine.murphyPosition.y;
    const targetKind = engine.isBaseOpen ? "BASE" : "INFOTRON";
    const infId = TILE_ID[targetKind];
    const tiles = engine.grid.tileBuffer;

    // BFS from Murphy ignoring portals and dynamic hazards
    const parent = new Int32Array(W * H).fill(-1);
    const parentAction = new Array(W * H).fill(null);
    const start = my * W + mx;
    const q = [start];
    parent[start] = start;
    let found = -1;
    let head = 0;
    while (head < q.length) {
      const cur = q[head++];
      if (tiles[cur] === infId) {
        found = cur;
        break;
      }
      const cx = cur % W;
      const cy = Math.floor(cur / W);
      for (const d of DIRS) {
        const nx = cx + d.dx;
        const ny = cy + d.dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const nxt = ny * W + nx;
        if (parent[nxt] !== -1) continue;
        const t = TILE_FROM_ID[tiles[nxt]];
        if (!isPassableTile(t, d.dir)) continue;
        parent[nxt] = cur;
        parentAction[nxt] = d.a;
        q.push(nxt);
      }
    }

    let chosen = "N";
    if (found !== -1 && found !== start) {
      let cur = found;
      while (parent[cur] !== start && parent[cur] !== -1) cur = parent[cur];
      chosen = parentAction[cur] ?? "N";
    }

    // Hold chosen action for 2 ticks (1 Murphy step cadence)
    for (let t = 0; t < 2; t++) {
      actions.push(chosen);
      stepRunner(runner, chosen);
      if (engine.isLevelComplete || !engine.murphyAlive) break;
    }
  }

  return {
    actions,
    cleared: runner.metrics.level_cleared,
    deaths: runner.metrics.deaths,
    ticks: engine.tick,
    infotrons_collected: runner.metrics.infotrons_collected,
    electrons_deposited: runner.metrics.electrons_deposited,
    game_score: runner.session.getScore(),
  };
}

// TAS-optimized A* (exact when weight === 1.0) over full engine simulation
export function solveAStar(levelIndex, { weight = 1.0, maxNodes = 250000, maxTicks = 400 } = {}) {
  const runner = createRunner(levelIndex);
  const { level, engine } = runner;
  const infotronCells = findTileCoords(level, "INFOTRON");
  const baseCell = findTileCoords(level, "BASE")[0];
  const allowDestructible = engine.generators.length > 0;
  const hTicks = makeHeuristic(level, infotronCells, baseCell, allowDestructible);

  const rootSnap = snapshotEngine(engine);
  const rootH = hTicks(rootSnap);
  const nodes = [{ snap: rootSnap, g: 0, parent: -1, action: null }];
  const heap = new MinHeap();
  heap.push({ idx: 0, f: rootH * weight, g: 0 });
  const bestG = new Map();
  bestG.set(stateKey(rootSnap, infotronCells, level.width), 0);

  let expanded = 0;
  while (heap.size > 0 && expanded < maxNodes) {
    const item = heap.pop();
    const node = nodes[item.idx];
    if (node.snap.levelComplete) {
      return reconstructPath(nodes, item.idx, expanded, weight);
    }
    if (node.g >= maxTicks) continue;

    const k = stateKey(node.snap, infotronCells, level.width);
    const prev = bestG.get(k);
    if (prev !== undefined && prev < node.g) continue;
    expanded++;

    for (const a of ACTIONS) {
      restoreEngine(engine, node.snap);
      stepRunner(runner, a);
      stepRunner(runner, a);
      if (engine.murphyDead) continue;

      const childSnap = snapshotEngine(engine);
      const cg = childSnap.tickCount;
      if (childSnap.levelComplete) {
        const childIdx = nodes.length;
        nodes.push({ snap: childSnap, g: cg, parent: item.idx, action: a });
        return reconstructPath(nodes, childIdx, expanded, weight);
      }

      const ck = stateKey(childSnap, infotronCells, level.width);
      const oldG = bestG.get(ck);
      if (oldG !== undefined && oldG <= cg) continue;
      const ch = hTicks(childSnap);
      if (ch >= 1e8) continue;

      bestG.set(ck, cg);
      const childIdx = nodes.length;
      nodes.push({ snap: childSnap, g: cg, parent: item.idx, action: a });
      heap.push({ idx: childIdx, f: cg + weight * ch, g: cg });
    }
  }

  return { actions: [], cleared: false, expanded, weight, timed_out: true };
}

function reconstructPath(nodes, goalIdx, expanded, weight) {
  const stepActions = [];
  let cur = goalIdx;
  while (nodes[cur].parent !== -1) {
    stepActions.push(nodes[cur].action);
    cur = nodes[cur].parent;
  }
  stepActions.reverse();
  const actions = [];
  for (const a of stepActions) {
    actions.push(a, a);
  }
  return {
    actions,
    cleared: true,
    expanded,
    weight,
    timed_out: false,
    ticks: nodes[goalIdx].g,
  };
}
