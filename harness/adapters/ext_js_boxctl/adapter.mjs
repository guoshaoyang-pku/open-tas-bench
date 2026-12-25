import crypto from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";

export const GAME_ID = "ext_js_boxctl";
export const UPSTREAM_REPO = "agayushh/boxctl";
export const UPSTREAM_LICENSE = "MIT";
export const DEFAULT_COMMIT_SHORT = "3f0d1a29";
export const DEFAULT_COMMIT_FULL = "3f0d1a29a9006d01224ed9b4bcab3bd63d83fcc0";
export const ACTIONS = ["up", "down", "left", "right"];
const INF = 1e9;

export async function loadBoxctl(repoPath) {
  const abs = path.resolve(repoPath);
  const parseMod = await import(pathToFileURL(path.join(abs, "dist/engine/parse.js")).href);
  const gameMod = await import(pathToFileURL(path.join(abs, "dist/engine/game.js")).href);
  const solverMod = await import(pathToFileURL(path.join(abs, "dist/engine/solver.js")).href);
  const coordsMod = await import(pathToFileURL(path.join(abs, "dist/engine/coords.js")).href);
  const typesMod = await import(pathToFileURL(path.join(abs, "dist/engine/types.js")).href);
  const campaignMod = await import(pathToFileURL(path.join(abs, "dist/levels/campaign.js")).href);

  let commitFull = DEFAULT_COMMIT_FULL;
  let commitShort = DEFAULT_COMMIT_SHORT;
  try {
    commitFull = execFileSync("git", ["-C", abs, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    commitShort = commitFull.slice(0, 8);
  } catch {
    // Fallback to pinned commit metadata if .git is unavailable
  }

  return {
    parseLevel: parseMod.parseLevel,
    isSolved: parseMod.isSolved,
    boxesOnGoals: parseMod.boxesOnGoals,
    applyMove: gameMod.applyMove,
    Session: gameMod.Session,
    upstreamSolve: solverMod.solve,
    pack: coordsMod.pack,
    unpack: coordsMod.unpack,
    step: coordsMod.step,
    DELTA: typesMod.DELTA,
    DIRS: typesMod.DIRS,
    LEVELS: campaignMod.LEVELS,
    levelById: campaignMod.levelById,
    commitFull,
    commitShort,
  };
}

export function sha256Prefixed(str) {
  return "sha256:" + crypto.createHash("sha256").update(str, "utf8").digest("hex");
}

export function canonicalJson(obj) {
  return JSON.stringify(obj);
}

export function replayActions(engine, level, actions) {
  const parsed = engine.parseLevel(level.map);
  const { board } = parsed;
  let state = { player: parsed.state.player, boxes: new Set(parsed.state.boxes) };
  let moves = 0;
  let pushes = 0;
  let blocked = 0;

  const trace = [];
  const snap = (stepIdx) => {
    const boxesSorted = [...state.boxes].sort((a, b) => a - b);
    const onGoal = engine.boxesOnGoals(board, state);
    const solved = engine.isSolved(board, state);
    trace.push({
      step: stepIdx,
      player: state.player,
      boxes: boxesSorted,
      on_goal: onGoal,
      moves,
      pushes,
      blocked,
      solved,
    });
  };

  snap(0);
  for (let i = 0; i < actions.length; i += 1) {
    const dir = actions[i];
    if (!ACTIONS.includes(dir)) {
      throw new Error(`Invalid action ${JSON.stringify(dir)} at step ${i}`);
    }
    const res = engine.applyMove(state, board, dir);
    if (!res.ok || !res.state) {
      blocked += 1;
    } else {
      state = res.state;
      moves += 1;
      if (res.pushed) pushes += 1;
    }
    snap(i + 1);
  }

  const solved = engine.isSolved(board, state);
  const onGoal = engine.boxesOnGoals(board, state);
  const totalSteps = actions.length;
  const finalScore = solved ? 10000 - moves : onGoal * 100 - moves;
  const determinismHash = sha256Prefixed(canonicalJson(trace));
  const actionsHash = sha256Prefixed(canonicalJson(actions));

  return {
    solved,
    final_score: finalScore,
    frames_or_moves: totalSteps,
    total_moves: moves,
    pushes,
    blocked_moves: blocked,
    boxes_on_goal: onGoal,
    num_boxes: board.goals.size,
    determinism_hash: determinismHash,
    actions_sha256: actionsHash,
  };
}

export function verifyWithUpstreamSession(engine, level, actions) {
  const parsed = engine.parseLevel(level.map);
  const session = new engine.Session(level, parsed);
  for (const dir of actions) {
    if (!session.won) {
      session.tryMove(dir);
    }
  }
  return {
    won: session.won,
    moves: session.moves,
    pushes: session.pushes,
    placed: session.placed,
  };
}

function buildReversePushDistances(engine, board) {
  const goals = [...board.goals].sort((a, b) => a - b);
  const distByGoal = [];
  const liveSquares = new Set();

  for (const g of goals) {
    const dist = new Map([[g, 0]]);
    const queue = [g];
    liveSquares.add(g);
    for (let head = 0; head < queue.length; head += 1) {
      const boxPos = queue[head];
      const d = dist.get(boxPos);
      for (const dir of engine.DIRS) {
        const [dx, dy] = engine.DELTA[dir];
        // Reverse of pushing box from prevBox -> boxPos (player stood at prevPlayer)
        const prevBox = engine.step(boxPos, -dx, -dy);
        const prevPlayer = engine.step(boxPos, -2 * dx, -2 * dy);
        if (!board.floors.has(prevBox) || board.walls.has(prevBox)) continue;
        if (!board.floors.has(prevPlayer) || board.walls.has(prevPlayer)) continue;
        if (!dist.has(prevBox)) {
          dist.set(prevBox, d + 1);
          liveSquares.add(prevBox);
          queue.push(prevBox);
        }
      }
    }
    distByGoal.push(dist);
  }

  return { goals, distByGoal, liveSquares };
}

function isFrozen2x2(engine, board, boxPos, boxSet) {
  if (board.goals.has(boxPos)) return false;
  const { x, y } = engine.unpack(boxPos);
  const offsets = [
    [-1, -1],
    [0, -1],
    [-1, 0],
    [0, 0],
  ];
  const isBlocked = (cx, cy) => {
    const c = engine.pack(cx, cy);
    return board.walls.has(c) || !board.floors.has(c);
  };
  for (const [ox, oy] of offsets) {
    const cells = [
      [x + ox, y + oy],
      [x + ox + 1, y + oy],
      [x + ox, y + oy + 1],
      [x + ox + 1, y + oy + 1],
    ];
    let allSolid = true;
    let unplacedBox = false;
    for (const [cx, cy] of cells) {
      const c = engine.pack(cx, cy);
      if (isBlocked(cx, cy)) continue;
      if (boxSet.has(c)) {
        if (!board.goals.has(c)) unplacedBox = true;
        continue;
      }
      allSolid = false;
      break;
    }
    if (allSolid && unplacedBox) return true;
  }
  return false;
}

class MinHeap {
  constructor() {
    this.items = [];
  }
  get size() {
    return this.items.length;
  }
  push(item) {
    this.items.push(item);
    this._siftUp(this.items.length - 1);
  }
  pop() {
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0) {
      this.items[0] = last;
      this._siftDown(0);
    }
    return top;
  }
  _less(a, b) {
    if (a.f !== b.f) return a.f < b.f;
    // Prefer higher g (smaller h) when f ties
    if (a.g !== b.g) return a.g > b.g;
    return a.seq < b.seq;
  }
  _siftUp(i) {
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this._less(this.items[i], this.items[p])) {
        const tmp = this.items[i];
        this.items[i] = this.items[p];
        this.items[p] = tmp;
        i = p;
      } else {
        break;
      }
    }
  }
  _siftDown(i) {
    const n = this.items.length;
    while (true) {
      let best = i;
      const l = (i << 1) + 1;
      const r = l + 1;
      if (l < n && this._less(this.items[l], this.items[best])) best = l;
      if (r < n && this._less(this.items[r], this.items[best])) best = r;
      if (best === i) break;
      const tmp = this.items[i];
      this.items[i] = this.items[best];
      this.items[best] = tmp;
      i = best;
    }
  }
}

export function solveMoveOptimalAStar(engine, level, options = {}) {
  const maxExpanded = options.maxExpanded ?? 2_000_000;
  const maxTimeMs = options.maxTimeMs ?? 30_000;
  const weight = options.weight ?? 1.0;

  const t0 = performance.now();
  const parsed = engine.parseLevel(level.map);
  const { board } = parsed;
  const { goals, distByGoal, liveSquares } = buildReversePushDistances(engine, board);
  const k = goals.length;
  const goalSet = board.goals;
  const startBoxes = [...parsed.state.boxes].sort((a, b) => a - b);
  const startPlayer = parsed.state.player;

  // Compact bitmask DP cache for box-tuple bipartite min-weight matching
  const matchCache = new Map();
  const dpBuf = new Int32Array(1 << k);

  function minMatching(boxes) {
    const key = boxes.join(",");
    const cached = matchCache.get(key);
    if (cached !== undefined) return cached;

    const fullMask = (1 << k) - 1;
    dpBuf.fill(INF);
    dpBuf[0] = 0;

    for (let i = 0; i < k; i += 1) {
      const box = boxes[i];
      const next = dpBuf.slice();
      next.fill(INF);
      for (let mask = 0; mask <= fullMask; mask += 1) {
        const cur = dpBuf[mask];
        if (cur >= INF) continue;
        // Popcount check isn't strictly needed if we only populate layer i,
        // so track exact popcount by iterating only compatible masks.
        for (let g = 0; g < k; g += 1) {
          if (mask & (1 << g)) continue;
          const d = distByGoal[g].get(box);
          if (d === undefined) continue;
          const nm = mask | (1 << g);
          if (cur + d < next[nm]) next[nm] = cur + d;
        }
      }
      dpBuf.set(next);
    }

    const ans = dpBuf[fullMask];
    matchCache.set(key, ans);
    return ans;
  }

  // Admissible and consistent move lower bound:
  //   h = minMatching(boxes) + max(0, min_{unplaced b} (manhattan(player, b) - 1))
  function heuristic(player, boxes) {
    const m = minMatching(boxes);
    if (m >= INF) return INF;
    const { x: px, y: py } = engine.unpack(player);
    let minWalk = INF;
    let hasUnplaced = false;
    for (let i = 0; i < k; i += 1) {
      const b = boxes[i];
      if (!goalSet.has(b)) {
        hasUnplaced = true;
        const { x: bx, y: by } = engine.unpack(b);
        const md = Math.abs(px - bx) + Math.abs(py - by) - 1;
        if (md < minWalk) minWalk = md;
      }
    }
    if (!hasUnplaced) return m;
    return m + (minWalk > 0 ? minWalk : 0);
  }

  // Compact parent storage for fast path reconstruction
  const parentIdx = [];
  const parentAction = [];
  const gScore = new Map();
  const heap = new MinHeap();
  let seq = 0;

  const h0 = heuristic(startPlayer, startBoxes);
  const startKey = `${startPlayer}|${startBoxes.join(",")}`;
  gScore.set(startKey, 0);
  parentIdx.push(-1);
  parentAction.push(-1);
  heap.push({
    f: weight * h0,
    g: 0,
    player: startPlayer,
    boxes: startBoxes,
    nodeIdx: 0,
    key: startKey,
    seq: seq++,
  });

  let expanded = 0;
  let generated = 1;
  let deadPruned = 0;
  let freezePruned = 0;

  while (heap.size > 0) {
    if (expanded >= maxExpanded || performance.now() - t0 > maxTimeMs) {
      return {
        solved: false,
        optimal_proven: false,
        actions: [],
        moves: -1,
        pushes: -1,
        lower_bound_root: h0,
        expanded_states: expanded,
        generated_states: generated,
        dead_squares_pruned: deadPruned,
        freeze_pruned: freezePruned,
        solve_elapsed_sec: Number(((performance.now() - t0) / 1000).toFixed(4)),
        reason: expanded >= maxExpanded ? "max_expanded" : "timeout",
      };
    }

    const cur = heap.pop();
    const bestG = gScore.get(cur.key);
    if (cur.g !== bestG) continue;

    expanded += 1;

    // Goal check on pop guarantees global optimality when w == 1.0 and h is admissible
    let allOnGoal = true;
    for (let i = 0; i < k; i += 1) {
      if (!goalSet.has(cur.boxes[i])) {
        allOnGoal = false;
        break;
      }
    }
    if (allOnGoal) {
      const rev = [];
      let idx = cur.nodeIdx;
      while (idx > 0) {
        rev.push(ACTIONS[parentAction[idx]]);
        idx = parentIdx[idx];
      }
      rev.reverse();
      return {
        solved: true,
        optimal_proven: weight === 1.0,
        actions: rev,
        moves: cur.g,
        lower_bound_root: h0,
        expanded_states: expanded,
        generated_states: generated,
        dead_squares_pruned: deadPruned,
        freeze_pruned: freezePruned,
        solve_elapsed_sec: Number(((performance.now() - t0) / 1000).toFixed(4)),
      };
    }

    const boxSet = new Set(cur.boxes);
    for (let a = 0; a < 4; a += 1) {
      const dir = ACTIONS[a];
      const [dx, dy] = engine.DELTA[dir];
      const dest = engine.step(cur.player, dx, dy);
      if (!board.floors.has(dest) || board.walls.has(dest)) continue;

      let nextBoxes = cur.boxes;
      if (boxSet.has(dest)) {
        const beyond = engine.step(dest, dx, dy);
        if (!board.floors.has(beyond) || board.walls.has(beyond) || boxSet.has(beyond)) {
          continue;
        }
        if (!liveSquares.has(beyond)) {
          deadPruned += 1;
          continue;
        }
        const nb = cur.boxes.slice();
        for (let i = 0; i < k; i += 1) {
          if (nb[i] === dest) {
            nb[i] = beyond;
            break;
          }
        }
        // Keep sorted
        nb.sort((u, v) => u - v);
        const nbSet = new Set(nb);
        if (isFrozen2x2(engine, board, beyond, nbSet)) {
          freezePruned += 1;
          continue;
        }
        nextBoxes = nb;
      }

      const nextG = cur.g + 1;
      const nextKey = `${dest}|${nextBoxes.join(",")}`;
      const prevG = gScore.get(nextKey);
      if (prevG !== undefined && prevG <= nextG) continue;

      const h = heuristic(dest, nextBoxes);
      if (h >= INF) continue;

      gScore.set(nextKey, nextG);
      const nextNodeIdx = parentIdx.length;
      parentIdx.push(cur.nodeIdx);
      parentAction.push(a);
      generated += 1;
      heap.push({
        f: nextG + weight * h,
        g: nextG,
        player: dest,
        boxes: nextBoxes,
        nodeIdx: nextNodeIdx,
        key: nextKey,
        seq: seq++,
      });
    }
  }

  return {
    solved: false,
    optimal_proven: false,
    actions: [],
    moves: -1,
    lower_bound_root: h0,
    expanded_states: expanded,
    generated_states: generated,
    dead_squares_pruned: deadPruned,
    freeze_pruned: freezePruned,
    solve_elapsed_sec: Number(((performance.now() - t0) / 1000).toFixed(4)),
    reason: "exhausted",
  };
}
