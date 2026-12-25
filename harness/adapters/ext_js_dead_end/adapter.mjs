import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createInitialState,
  applyMove,
  getCanonicalBoardString,
  replayActions,
  DIR_ORDER,
} from "./engine/dead_end_engine.mjs";
import { GridDimensions, MapObjects, DIR_DELTA } from "./engine/constants.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const COMMIT_SHA = "bfb53a0d294fda94f32f255a8978122cfcbd11d1";
export const GAME_ID = "ext_js_dead_end";

export const CURATED_LEVELS = [
  { key: "level_01", levelId: 1, tier: "easy", desc: "15x8 opener, 28 regular stones" },
  { key: "level_05", levelId: 5, tier: "easy", desc: "13x10 compact chamber, 21 regular stones" },
  { key: "level_06", levelId: 6, tier: "easy", desc: "11x11 tight corridor, 13 regular stones" },
  { key: "level_38", levelId: 38, tier: "medium", desc: "17x11 symmetric gallery, 26 regular stones" },
  { key: "level_11", levelId: 11, tier: "medium", desc: "8x12 arrow-stone showcase, 6 reg + 15 arrow stones" },
  { key: "level_09", levelId: 9, tier: "medium", desc: "21x9 wide corridor, 17 regular stones" },
  { key: "level_15", levelId: 15, tier: "hard", desc: "15x14 mixed arrow puzzle, 28 reg + 5 arrow stones" },
  { key: "level_28", levelId: 28, tier: "expert", desc: "18x14 arrow-majority gauntlet, 17 reg + 21 arrow stones" },
];

function sha256(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

// Fast binary min-heap for A*
class MinHeap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(node) {
    const a = this.a;
    a.push(node);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f < node.f || (a[p].f === node.f && a[p].h <= node.h)) break;
      a[i] = a[p];
      i = p;
    }
    a[i] = node;
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length > 0) {
      let i = 0;
      const n = a.length;
      while (true) {
        let l = (i << 1) + 1;
        let r = l + 1;
        let m = i;
        if (l < n && (a[l].f < last.f || (a[l].f === last.f && a[l].h < last.h))) m = l;
        if (r < n && (a[r].f < (m === i ? last.f : a[m].f) || (a[r].f === (m === i ? last.f : a[m].f) && a[r].h < (m === i ? last.h : a[m].h)))) m = r;
        if (m === i) break;
        a[i] = a[m];
        i = m;
      }
      a[i] = last;
    }
    return top;
  }
}

// Baseline agent: zero-lookahead greedy Manhattan with visited-state avoidance
export function solveBaseline(levelId, maxMoves = 200) {
  const t0 = Date.now();
  let state = createInitialState(levelId);
  const actions = [];
  const visitCount = new Map();
  visitCount.set(getCanonicalBoardString(state), 1);

  for (let step = 0; step < maxMoves; step += 1) {
    if (state.solved) break;
    const candidates = [];
    for (let di = 0; di < DIR_ORDER.length; di += 1) {
      const dir = DIR_ORDER[di];
      const res = applyMove(state, dir, { allowBump: false });
      if (!res.valid || !res.moved) continue;
      const key = getCanonicalBoardString(res.state);
      const vc = visitCount.get(key) || 0;
      const dist = Math.abs(res.state.ballY - res.state.exitY) + Math.abs(res.state.ballX - res.state.exitX);
      candidates.push({ dir, res, key, vc, dist, di });
    }
    if (candidates.length === 0) break;
    candidates.sort((a, b) => (a.vc - b.vc) || (a.dist - b.dist) || (a.di - b.di));
    const best = candidates[0];
    actions.push(best.dir);
    state = best.res.state;
    visitCount.set(best.key, best.vc + 1);
    if (state.solved) break;
  }

  return {
    agentId: "dead_end_greedy_baseline",
    actions,
    solved: state.solved,
    finalState: state,
    expanded: actions.length,
    budgetExceeded: !state.solved && actions.length >= maxMoves,
    solveMs: Date.now() - t0,
    optimal: false,
  };
}

// Exact A* TAS solver over compact typed-array board state minimizing move_count
// Admissible heuristic: h = |by - ey| + |bx - ex| (exact lower bound on ball moves)
export function solveAStar(levelId, { maxExpanded = 350000, weight = 1 } = {}) {
  const t0 = Date.now();
  const init = createInitialState(levelId);
  const H = GridDimensions.Height;
  const W = GridDimensions.Width;
  const size = H * W;

  const baseGrid = new Uint8Array(size);
  const isWall = new Uint8Array(size);
  const isExit = new Uint8Array(size);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const idx = y * W + x;
      const s = init.stonePositions[y][x];
      baseGrid[idx] = s;
      if (init.boardMap[y][x] === MapObjects.Wall) isWall[idx] = 1;
      if (init.boardMap[y][x] === MapObjects.Exit) isExit[idx] = 1;
    }
  }

  // Track compact stone index array for fast hashing
  const initStones = [];
  for (let idx = 0; idx < size; idx += 1) {
    if (baseGrid[idx] >= 4) initStones.push((idx << 4) | baseGrid[idx]);
  }
  const stoneCount = initStones.length;
  const ey = init.exitY;
  const ex = init.exitX;
  const exitIdx = ey * W + ex;

  function hashKey(bIdx, grid) {
    // Only hash ball pos + sorted stone cells (wait: stones in scan order is fast via active list)
    let h = `${bIdx}|`;
    for (let i = 0; i < size; i += 1) {
      const v = grid[i];
      if (v >= 4) h += `${i}:${v},`;
    }
    return h;
  }

  // Include ALL non-wall cells inside the level bounding box so moved stones are never dropped from state hash
  let minY = H, maxY = -1, minX = W, maxX = -1;
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      if (init.boardMap[y][x] !== 0) {
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }
  }
  const activeCells = [];
  for (let y = Math.max(0, minY - 1); y <= Math.min(H - 1, maxY + 1); y += 1) {
    for (let x = Math.max(0, minX - 1); x <= Math.min(W - 1, maxX + 1); x += 1) {
      const i = y * W + x;
      if (!isWall[i]) activeCells.push(i);
    }
  }
  const activeLen = activeCells.length;
  function fastKey(bIdx, grid) {
    let out = String(bIdx);
    for (let k = 0; k < activeLen; k += 1) {
      const i = activeCells[k];
      const v = grid[i];
      if (v >= 4) out += "|" + i + ":" + v;
    }
    return out;
  }

  const dIndices = [-W, 1, W, -1];
  const dArrows = [5, 6, 7, 8];

  const startBall = init.ballY * W + init.ballX;
  const startH = Math.abs(init.ballY - ey) + Math.abs(init.ballX - ex);
  const startKey = fastKey(startBall, baseGrid);

  const states = [{ ball: startBall, grid: baseGrid, g: 0, parent: -1, dir: -1 }];
  const bestG = new Map();
  bestG.set(startKey, 0);
  const heap = new MinHeap();
  heap.push({ id: 0, f: weight * startH, h: startH });

  let expanded = 0;
  let goalNode = -1;
  let bestDistSeen = startH;
  let bestDistNode = 0;

  while (heap.size > 0) {
    const cur = heap.pop();
    const s = states[cur.id];
    const g = s.g;
    const key = fastKey(s.ball, s.grid);
    const known = bestG.get(key);
    if (known !== undefined && g > known) continue;

    expanded += 1;
    const by = (s.ball / W) | 0;
    const bx = s.ball % W;
    const dExit = Math.abs(by - ey) + Math.abs(bx - ex);
    if (dExit < bestDistSeen) {
      bestDistSeen = dExit;
      bestDistNode = cur.id;
    }

    if (s.ball === exitIdx) {
      goalNode = cur.id;
      break;
    }
    if (expanded >= maxExpanded) break;

    const grid = s.grid;
    for (let di = 0; di < 4; di += 1) {
      const delta = dIndices[di];
      const ny = by + (di === 0 ? -1 : di === 2 ? 1 : 0);
      const nx = bx + (di === 1 ? 1 : di === 3 ? -1 : 0);
      if (ny < 0 || ny >= H || nx < 0 || nx >= W) continue;
      const nIdx = s.ball + delta;
      const nc = grid[nIdx];
      if (nc === 0 || nc === 2) {
        const ng = g + 1;
        const nKey = fastKey(nIdx, grid);
        const prev = bestG.get(nKey);
        if (prev === undefined || ng < prev) {
          bestG.set(nKey, ng);
          const nh = Math.abs(ny - ey) + Math.abs(nx - ex);
          const nid = states.length;
          states.push({ ball: nIdx, grid, g: ng, parent: cur.id, dir: di });
          heap.push({ id: nid, f: ng + weight * nh, h: nh });
        }
      } else {
        // Kickback check
        const py = by - (di === 0 ? -1 : di === 2 ? 1 : 0);
        const px = bx - (di === 1 ? 1 : di === 3 ? -1 : 0);
        if (py < 0 || py >= H || px < 0 || px >= W) continue;
        if (grid[s.ball - delta] !== 0) continue;
        if (isWall[nIdx]) continue;
        if (nc !== 4 && nc !== dArrows[di]) continue;
        const nny = ny + (di === 0 ? -1 : di === 2 ? 1 : 0);
        const nnx = nx + (di === 1 ? 1 : di === 3 ? -1 : 0);
        if (nny < 0 || nny >= H || nnx < 0 || nnx >= W) continue;
        const nnIdx = nIdx + delta;
        if (grid[nnIdx] !== 0 || isExit[nnIdx]) continue;
        const nGrid = grid.slice();
        nGrid[nIdx] = 0;
        nGrid[nnIdx] = nc;
        const ng = g + 1;
        const nKey = fastKey(nIdx, nGrid);
        const prev = bestG.get(nKey);
        if (prev === undefined || ng < prev) {
          bestG.set(nKey, ng);
          const nh = Math.abs(ny - ey) + Math.abs(nx - ex);
          const nid = states.length;
          states.push({ ball: nIdx, grid: nGrid, g: ng, parent: cur.id, dir: di });
          heap.push({ id: nid, f: ng + weight * nh, h: nh });
        }
      }
    }
  }

  const endId = goalNode !== -1 ? goalNode : bestDistNode;
  const actions = [];
  let p = endId;
  while (p > 0) {
    actions.push(DIR_ORDER[states[p].dir]);
    p = states[p].parent;
  }
  actions.reverse();

  const finalState = replayActions(levelId, actions);
  return {
    agentId: weight === 1 ? "dead_end_tas_astar" : `dead_end_tas_wastar_w${weight}`,
    actions,
    solved: finalState.solved,
    finalState,
    expanded,
    budgetExceeded: goalNode === -1,
    solveMs: Date.now() - t0,
    optimal: goalNode !== -1 && weight === 1,
    bestDistToExit: bestDistSeen,
  };
}

function buildRecord(levelMeta, result) {
  const actionsJson = JSON.stringify(result.actions);
  const stateJson = JSON.stringify({
    levelId: levelMeta.levelId,
    ball: [result.finalState.ballY, result.finalState.ballX],
    exit: [result.finalState.exitY, result.finalState.exitX],
    stepsCount: result.finalState.stepsCount,
    pushesCount: result.finalState.pushesCount,
    bumpsCount: result.finalState.bumpsCount,
    solved: result.finalState.solved,
    board: getCanonicalBoardString(result.finalState),
  });
  const actionsSha = sha256(actionsJson);
  const stateSha = sha256(stateJson);
  const detHash = sha256(`${GAME_ID}|${COMMIT_SHA}|${levelMeta.key}|${result.agentId}|${actionsSha}|${stateSha}`);

  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: levelMeta.key,
    rng_seed: 0,
    tick_rate_hz: 60,
    actions: result.actions,
    final_score: result.finalState.stepsCount,
    frames_or_moves: result.finalState.stepsCount,
    metric_label: "Moves (minimum moves to reach exit, lower is better)",
    higher_is_better: false,
    determinism_hash: detHash,
    agent_id: result.agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: false,
    notes: `Upstream DeadEnd level #${levelMeta.levelId} (${levelMeta.tier}: ${levelMeta.desc}); ${result.solved ? (result.optimal ? "exact optimal A*" : "solved") : "unsolved (budget exceeded)"}; ${result.solveMs}ms, ${result.expanded} expanded.`,
    extra: {
      upstream_level_id: levelMeta.levelId,
      tier: levelMeta.tier,
      solved: result.solved,
      optimal: result.optimal,
      moves: result.finalState.stepsCount,
      pushes: result.finalState.pushesCount,
      bumps: result.finalState.bumpsCount,
      expanded_nodes: result.expanded,
      budget_exceeded: result.budgetExceeded,
      final_ball: [result.finalState.ballY, result.finalState.ballX],
      exit: [result.finalState.exitY, result.finalState.exitX],
      actions_sha256: actionsSha,
      state_sha256: stateSha,
      solve_ms: result.solveMs,
    },
  };
}

function doubleRunVerify(levelMeta, record) {
  const s1 = replayActions(levelMeta.levelId, record.actions);
  const s2 = replayActions(levelMeta.levelId, record.actions);
  const mkStateSha = (s) => sha256(JSON.stringify({
    levelId: levelMeta.levelId,
    ball: [s.ballY, s.ballX],
    exit: [s.exitY, s.exitX],
    stepsCount: s.stepsCount,
    pushesCount: s.pushesCount,
    bumpsCount: s.bumpsCount,
    solved: s.solved,
    board: getCanonicalBoardString(s),
  }));
  const aSha = sha256(JSON.stringify(record.actions));
  const st1 = mkStateSha(s1);
  const st2 = mkStateSha(s2);
  const dh1 = sha256(`${GAME_ID}|${COMMIT_SHA}|${levelMeta.key}|${record.agent_id}|${aSha}|${st1}`);
  const dh2 = sha256(`${GAME_ID}|${COMMIT_SHA}|${levelMeta.key}|${record.agent_id}|${aSha}|${st2}`);
  if (st1 !== st2 || st1 !== record.extra.state_sha256 || dh1 !== dh2 || dh1 !== record.determinism_hash) {
    throw new Error(`Double-run determinism mismatch on ${levelMeta.key} (${record.agent_id})`);
  }
  return true;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const outDir = process.argv[2] || path.join(__dirname, "runs");
  const maxExpanded = Number(process.argv[3] || 350000);
  fs.mkdirSync(outDir, { recursive: true });
  const summary = [];

  for (const lv of CURATED_LEVELS) {
    const baseRes = solveBaseline(lv.levelId, 200);
    const baseRec = buildRecord(lv, baseRes);
    baseRec.verified_double_run = doubleRunVerify(lv, baseRec);
    const baseFile = `${GAME_ID}_${lv.key}_baseline.json`;
    fs.writeFileSync(path.join(outDir, baseFile), JSON.stringify(baseRec, null, 2) + "\n");

    const tasRes = solveAStar(lv.levelId, { maxExpanded, weight: 1 });
    const tasRec = buildRecord(lv, tasRes);
    tasRec.verified_double_run = doubleRunVerify(lv, tasRec);
    const tasFile = `${GAME_ID}_${lv.key}_tas.json`;
    fs.writeFileSync(path.join(outDir, tasFile), JSON.stringify(tasRec, null, 2) + "\n");

    const row = {
      level_id: lv.key,
      upstream_id: lv.levelId,
      tier: lv.tier,
      baseline: {
        file: baseFile,
        solved: baseRec.extra.solved,
        moves: baseRec.frames_or_moves,
        pushes: baseRec.extra.pushes,
        solve_ms: baseRec.extra.solve_ms,
        determinism_hash: baseRec.determinism_hash,
        actions_sha256: baseRec.extra.actions_sha256,
        state_sha256: baseRec.extra.state_sha256,
        verified_double_run: baseRec.verified_double_run,
      },
      tas: {
        file: tasFile,
        solved: tasRec.extra.solved,
        optimal: tasRec.extra.optimal,
        moves: tasRec.frames_or_moves,
        pushes: tasRec.extra.pushes,
        expanded: tasRec.extra.expanded_nodes,
        budget_exceeded: tasRec.extra.budget_exceeded,
        solve_ms: tasRec.extra.solve_ms,
        determinism_hash: tasRec.determinism_hash,
        actions_sha256: tasRec.extra.actions_sha256,
        state_sha256: tasRec.extra.state_sha256,
        verified_double_run: tasRec.verified_double_run,
      },
    };
    summary.push(row);
    console.log(
      `${lv.key} (${lv.tier}): base=${row.baseline.solved ? "SOLVED" : "FAIL"}(${row.baseline.moves}m/${row.baseline.solve_ms}ms) | tas=${row.tas.solved ? (row.tas.optimal ? "OPT" : "SOLVED") : "BUDGET"}(${row.tas.moves}m/${row.tas.pushes}p/${row.tas.expanded}exp/${row.tas.solve_ms}ms)`
    );
  }

  fs.writeFileSync(path.join(__dirname, "summary.json"), JSON.stringify({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    levels_count: CURATED_LEVELS.length,
    runs_count: summary.length * 2,
    double_run_verified: summary.every((r) => r.baseline.verified_double_run && r.tas.verified_double_run),
    results: summary,
  }, null, 2) + "\n");
}
