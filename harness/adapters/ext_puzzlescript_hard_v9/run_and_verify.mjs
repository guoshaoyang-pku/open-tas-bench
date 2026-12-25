import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  DEFAULT_UPSTREAM_DIR,
  PINNED_SHA,
  UPSTREAM_LICENSE,
  UPSTREAM_REPO,
  UPSTREAM_URL,
  ACTION_NAMES,
  verifyUpstream,
  compileGame,
  backupState,
  restoreState,
  stepEngine,
  isLevelWon,
  getStateKey,
  runReplay,
  solveBFS,
} from '../ext_puzzlescript/adapter.mjs';

const THIS_DIR = path.dirname(new URL(import.meta.url).pathname);
const REPO_ROOT = path.resolve(THIS_DIR, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');
const SUMMARY_PATH = path.join(THIS_DIR, 'summary.json');

const BUDGET_MAX_NODES = 35000;
const BUDGET_MAX_DEPTH = 150;
const WASTAR_WEIGHT = 4;
const BASELINE_MOVES = 40;

// Five genuinely hard late/final-stage upstream PuzzleScript demo targets
// with ZERO (demo_file, level_index) overlap against ext_puzzlescript (b1-b5)
// and ext_puzzlescript_hard{,_v2,_v3,_v4,_v5,_v6,_v7,_v8}.
const HARD_V9_LEVELS = [
  {
    id: 'cakemonsters_l36',
    gameId: 'ext-ps-hard-v9-cakemonsters',
    gameName: 'Cake Monsters (final stage 36/36, cakemonsters.txt)',
    author: 'Matt Rix',
    demoFile: 'src/demo/cakemonsters.txt',
    levelIndex: 52,
    levelId: 'level-52',
    seed: 42,
    actionSet: [0, 1, 2, 3],
    winCondition: 'No Cake',
  },
  {
    id: 'mazezam_l30',
    gameId: 'ext-ps-hard-v9-mazezam',
    gameName: 'MazezaM (final stage 30/30: The Beast, mazezam.txt)',
    author: 'Malcolm Tyrrell',
    demoFile: 'src/demo/mazezam.txt',
    levelIndex: 59,
    levelId: 'level-59',
    seed: 42,
    actionSet: [0, 1, 2, 3],
    winCondition: 'All Player on Target',
  },
  {
    id: 'push_l20',
    gameId: 'ext-ps-hard-v9-push',
    gameName: 'PUSH (20/20: Spinal Cannon, push.txt)',
    author: 'lonebot - demake by rmmh',
    demoFile: 'src/demo/push.txt',
    levelIndex: 39,
    levelId: 'level-39',
    seed: 42,
    actionSet: [0, 1, 2, 3],
    winCondition: 'no Idol',
  },
  {
    id: 'cratopia_l14',
    gameId: 'ext-ps-hard-v9-cratopia',
    gameName: 'Cratopia (late stage, cratopia.txt)',
    author: 'CHz [v1]',
    demoFile: 'src/demo/cratopia.txt',
    levelIndex: 14,
    levelId: 'level-14',
    seed: 42,
    actionSet: [0, 1, 2, 3, 4],
    winCondition: 'rule: player stationary on goal',
  },
  {
    id: 'sokobond_demake_l24',
    gameId: 'ext-ps-hard-v9-sokobond-demake',
    gameName: 'Sokobond: The Demake (late stage, sokobond demake.txt)',
    author: 'Jonah Ostroff',
    demoFile: 'src/demo/sokobond demake.txt',
    levelIndex: 24,
    levelId: 'level-24',
    seed: 42,
    actionSet: [0, 1, 2, 3],
    winCondition: 'No Orbital',
  },
];

function getBaselineActions(actionSet) {
  const cycle = actionSet.length === 5 ? [3, 2, 1, 0, 4] : [3, 2, 1, 0];
  return Array.from({ length: BASELINE_MOVES }, (_, i) => cycle[i % cycle.length]);
}

function doubleRunVerify(gameSource, levelIndex, seed, actions, upstreamDir) {
  const run1 = runReplay(gameSource, levelIndex, seed, actions, upstreamDir);
  const run2 = runReplay(gameSource, levelIndex, seed, actions, upstreamDir);
  if (run1.determinismHash !== run2.determinismHash) {
    throw new Error(`Determinism check failed: ${run1.determinismHash} !== ${run2.determinismHash}`);
  }
  if (run1.finalStateHash !== run2.finalStateHash) {
    throw new Error(`Final state hash mismatch: ${run1.finalStateHash} !== ${run2.finalStateHash}`);
  }
  if (run1.won !== run2.won || run1.movesTaken !== run2.movesTaken) {
    throw new Error('Outcome mismatch across double-run verification');
  }
  return { run1, run2, verified: true };
}

class MinHeap {
  constructor() {
    this.a = [];
  }
  get size() {
    return this.a.length;
  }
  push(item) {
    const a = this.a;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f <= a[i].f && (a[p].f < a[i].f || a[p].h <= a[i].h)) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      const n = a.length;
      while (true) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < n && (a[l].f < a[m].f || (a[l].f === a[m].f && a[l].h < a[m].h))) m = l;
        if (r < n && (a[r].f < a[m].f || (a[r].f === a[m].f && a[r].h < a[m].h))) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

function buildWinHeuristic(ps) {
  const st = ps.getState();
  const winconds = st.winconditions || [];
  const names = Object.keys(st.objects || {});
  const lowerMap = new Map(names.map((n) => [n.toLowerCase(), n]));
  const playerMask = st.playerMask;

  function findObjIndices(name) {
    if (!name) return [];
    const target = lowerMap.get(name.toLowerCase());
    if (target && st.objects[target]?.id !== undefined) return [st.objects[target].id];
    const prop = st.properties?.[name.toLowerCase()];
    if (Array.isArray(prop)) {
      return prop.map((n) => st.objects[n]?.id).filter((id) => id !== undefined);
    }
    return [];
  }

  function hasAnyObj(lev, cellIdx, ids) {
    if (!ids.length) return false;
    const cell = lev.getCell(cellIdx);
    for (const id of ids) {
      if (cell.get(id)) return true;
    }
    return false;
  }

  const parsed = winconds.map((wc) => {
    const type = wc[0]; // -1 = no, 0 = some, 1 = all
    const m1 = wc[1]; // BitVec mask
    const m2 = wc[2]; // BitVec mask or null
    return { type, m1, m2 };
  });

  // Return generic admissible-style goal-distance estimate from engine bitmasks
  return function computeHeuristic() {
    const lev = ps.getLevel();
    const w = lev.width;
    const h = lev.height;
    const totalCells = w * h;
    const maxDist = Math.max(1, w + h);

    const playerCoords = [];
    if (playerMask) {
      for (let i = 0; i < totalCells; i++) {
        if (lev.cellContains(i, playerMask)) {
          playerCoords.push([Math.floor(i / h), i % h]);
        }
      }
    }

    let score = 0;
    let nearestGoalDist = Infinity;

    for (const wc of parsed) {
      if (wc.type === -1) {
        // NO m1 (on m2 if present)
        for (let i = 0; i < totalCells; i++) {
          const hit1 = wc.m1 && lev.cellContains(i, wc.m1);
          const hit2 = !wc.m2 || lev.cellContains(i, wc.m2);
          if (hit1 && hit2) {
            score += 1;
            const cx = Math.floor(i / h);
            const cy = i % h;
            for (const [px, py] of playerCoords) {
              const d = Math.abs(px - cx) + Math.abs(py - cy);
              if (d < nearestGoalDist) nearestGoalDist = d;
            }
          }
        }
      } else if (wc.type === 1) {
        // ALL m1 on m2
        const targets = [];
        const unplaced = [];
        for (let i = 0; i < totalCells; i++) {
          if (wc.m2 && lev.cellContains(i, wc.m2)) targets.push([Math.floor(i / h), i % h]);
          if (wc.m1 && lev.cellContains(i, wc.m1) && (!wc.m2 || !lev.cellContains(i, wc.m2))) {
            unplaced.push([Math.floor(i / h), i % h]);
          }
        }
        score += unplaced.length;
        for (const [ux, uy] of unplaced) {
          let bestT = Infinity;
          for (const [tx, ty] of targets) {
            const d = Math.abs(ux - tx) + Math.abs(uy - ty);
            if (d < bestT) bestT = d;
          }
          if (bestT < nearestGoalDist) nearestGoalDist = bestT;
        }
      } else if (wc.type === 0) {
        // SOME m1 (on m2 if present)
        let satisfied = false;
        const m1Coords = [];
        const m2Coords = [];
        for (let i = 0; i < totalCells; i++) {
          const c1 = wc.m1 && lev.cellContains(i, wc.m1);
          const c2 = !wc.m2 || lev.cellContains(i, wc.m2);
          if (c1 && c2) {
            satisfied = true;
            break;
          }
          if (c1) m1Coords.push([Math.floor(i / h), i % h]);
          if (wc.m2 && lev.cellContains(i, wc.m2)) m2Coords.push([Math.floor(i / h), i % h]);
        }
        if (!satisfied) {
          score += 1;
          for (const [x1, y1] of m1Coords) {
            for (const [x2, y2] of m2Coords) {
              const d = Math.abs(x1 - x2) + Math.abs(y1 - y2);
              if (d < nearestGoalDist) nearestGoalDist = d;
            }
          }
        }
      }
    }

    const tie = Number.isFinite(nearestGoalDist) ? nearestGoalDist / maxDist : 0;
    return score + tie;
  };
}

function solveWeightedAStar(gameSource, levelIndex, seed, options = {}) {
  const maxNodes = options.maxNodes ?? BUDGET_MAX_NODES;
  const maxDepth = options.maxDepth ?? BUDGET_MAX_DEPTH;
  const weight = options.weight ?? WASTAR_WEIGHT;
  const actionSet = options.actionSet ?? [0, 1, 2, 3];
  const upstreamDir = options.upstreamDir ?? DEFAULT_UPSTREAM_DIR;

  const t0 = performance.now();
  compileGame(gameSource, levelIndex, seed, upstreamDir);
  const ps = globalThis.__psBridge;

  let hFn;
  try {
    const testLev = ps.getLevel();
    if (typeof testLev.cellContains === 'function') {
      hFn = buildWinHeuristic(ps);
    } else {
      hFn = () => 0;
    }
  } catch {
    hFn = () => 0;
  }

  const initKey = getStateKey();
  if (isLevelWon()) {
    return {
      solved: true,
      actions: [],
      expandedNodes: 0,
      visitedStates: 1,
      elapsedMs: Number((performance.now() - t0).toFixed(3)),
    };
  }

  const bestG = new Map([[initKey, 0]]);
  const parent = new Map();
  const heap = new MinHeap();
  const h0 = hFn();
  heap.push({ bak: backupState(), key: initKey, g: 0, h: h0, f: weight * h0 });

  let expandedNodes = 0;

  while (heap.size > 0 && expandedNodes < maxNodes) {
    const node = heap.pop();
    const knownG = bestG.get(node.key);
    if (knownG !== undefined && node.g > knownG) continue;
    if (node.g >= maxDepth) continue;
    expandedNodes++;

    for (const dir of actionSet) {
      restoreState(node.bak);
      stepEngine(dir);
      const nextKey = getStateKey();
      if (nextKey === node.key) continue;

      const ng = node.g + 1;
      if (isLevelWon()) {
        const actions = [dir];
        let cur = node.key;
        while (parent.has(cur)) {
          const p = parent.get(cur);
          actions.push(p.action);
          cur = p.prevKey;
        }
        actions.reverse();
        return {
          solved: true,
          actions,
          expandedNodes,
          visitedStates: bestG.size + 1,
          elapsedMs: Number((performance.now() - t0).toFixed(3)),
        };
      }

      const prevG = bestG.get(nextKey);
      if (prevG === undefined || ng < prevG) {
        bestG.set(nextKey, ng);
        parent.set(nextKey, { prevKey: node.key, action: dir });
        const nh = hFn();
        heap.push({ bak: backupState(), key: nextKey, g: ng, h: nh, f: ng + weight * nh });
      }
    }
  }

  return {
    solved: false,
    actions: null,
    expandedNodes,
    visitedStates: bestG.size,
    elapsedMs: Number((performance.now() - t0).toFixed(3)),
  };
}

function buildReplayJson({ level, agentId, actions, verifiedRun, notes, extra }) {
  const { run1 } = verifiedRun;
  return {
    schema_version: '1.0',
    game_id: level.gameId,
    commit_sha: PINNED_SHA,
    level_id: level.levelId,
    rng_seed: level.seed,
    tick_rate_hz: 0,
    actions,
    final_score: run1.won ? 1 : 0,
    frames_or_moves: run1.movesTaken,
    metric_label: 'moves (lower is better; solved=1)',
    higher_is_better: false,
    determinism_hash: run1.determinismHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes,
    extra: {
      suite: 'ext_puzzlescript_hard_v9',
      upstream_repo: UPSTREAM_REPO,
      upstream_url: UPSTREAM_URL,
      upstream_license: UPSTREAM_LICENSE,
      upstream_demo_file: level.demoFile,
      game_name: level.gameName,
      game_author: level.author,
      level_index: level.levelIndex,
      win_condition: level.winCondition,
      grid_size: `${run1.width}x${run1.height}`,
      solved: run1.won,
      action_set: level.actionSet,
      action_encoding: ACTION_NAMES,
      final_state_hash: run1.finalStateHash,
      run1_ms: run1.elapsedMs,
      ...extra,
    },
  };
}

function runWorkerForLevel(levelId) {
  const level = HARD_V9_LEVELS.find((l) => l.id === levelId);
  if (!level) throw new Error(`Unknown level id: ${levelId}`);
  const { upstreamDir } = verifyUpstream(DEFAULT_UPSTREAM_DIR);
  const fullPath = path.join(upstreamDir, level.demoFile);
  const gameSource = fs.readFileSync(fullPath, 'utf8');

  const entries = [];

  // 1. Baseline cyclic sweep (40 moves)
  const baselineActions = getBaselineActions(level.actionSet);
  const baselineCheck = doubleRunVerify(
    gameSource,
    level.levelIndex,
    level.seed,
    baselineActions,
    upstreamDir,
  );
  const baselinePath = path.join(RUNS_DIR, `ext_puzzlescript_hard_v9_${level.id}_baseline.json`);
  const cycleDesc = level.actionSet.length === 5 ? '[right,down,left,up,action]x8' : '[right,down,left,up]x10';
  const baselineJson = buildReplayJson({
    level,
    agentId: 'baseline-cyclic-sweep',
    actions: baselineCheck.run1.actionsExecuted,
    verifiedRun: baselineCheck,
    notes: `Deterministic cyclic sweep baseline (${cycleDesc}, ${BASELINE_MOVES} moves) on unmodified ${level.demoFile} level ${level.levelIndex}.`,
    extra: {
      policy: 'cyclic_sweep',
      status: baselineCheck.run1.won ? 'solved' : 'unsolved',
      termination_reason: baselineCheck.run1.won ? 'win_condition_met' : 'move_limit_reached',
      solver_expanded_nodes: 0,
    },
  });
  fs.writeFileSync(baselinePath, `${JSON.stringify(baselineJson, null, 2)}\n`, 'utf8');
  entries.push({
    id: level.id,
    game: level.gameName,
    author: level.author,
    demo_file: level.demoFile,
    level_index: level.levelIndex,
    grid_size: `${baselineCheck.run1.width}x${baselineCheck.run1.height}`,
    action_set: level.actionSet,
    agent: 'baseline-cyclic-sweep',
    file: path.relative(REPO_ROOT, baselinePath),
    solved: baselineCheck.run1.won,
    termination_reason: baselineCheck.run1.won ? 'win_condition_met' : 'move_limit_reached',
    moves: baselineCheck.run1.movesTaken,
    expanded_nodes: 0,
    visited_states: null,
    determinism_hash: baselineCheck.run1.determinismHash,
    final_state_hash: baselineCheck.run1.finalStateHash,
    run1_ms: baselineCheck.run1.elapsedMs,
    verified_double_run: true,
  });

  // 2. Strictly budgeted lightweight BFS (35,000 expanded nodes cap)
  const bfsRes = solveBFS(gameSource, level.levelIndex, level.seed, {
    maxNodes: BUDGET_MAX_NODES,
    maxDepth: BUDGET_MAX_DEPTH,
    actionSet: level.actionSet,
    upstreamDir,
  });
  const bfsActions = bfsRes.solved ? bfsRes.actions : [];
  const bfsTerm = bfsRes.solved
    ? 'win_condition_met'
    : bfsRes.expandedNodes >= BUDGET_MAX_NODES
      ? 'budget_exceeded'
      : 'search_exhausted';
  const bfsCheck = doubleRunVerify(
    gameSource,
    level.levelIndex,
    level.seed,
    bfsActions,
    upstreamDir,
  );
  const bfsPath = path.join(RUNS_DIR, `ext_puzzlescript_hard_v9_${level.id}_bfs_35k.json`);
  const bfsJson = buildReplayJson({
    level,
    agentId: 'bfs-budgeted-35k',
    actions: bfsActions,
    verifiedRun: bfsCheck,
    notes: bfsRes.solved
      ? `Exact BFS solution within strict ${BUDGET_MAX_NODES}-node budget on unmodified ${level.demoFile} level ${level.levelIndex} (expanded ${bfsRes.expandedNodes} nodes, visited ${bfsRes.visitedStates} states in ${bfsRes.elapsedMs}ms).`
      : `Strictly budgeted BFS (${BUDGET_MAX_NODES}-node cap, maxDepth=${BUDGET_MAX_DEPTH}) terminated with ${bfsTerm} on unmodified ${level.demoFile} level ${level.levelIndex} (expanded ${bfsRes.expandedNodes} nodes, visited ${bfsRes.visitedStates} states in ${bfsRes.elapsedMs}ms). No winning replay claimed.`,
    extra: {
      policy: 'bfs_budgeted',
      status: bfsRes.solved ? 'solved' : bfsTerm,
      termination_reason: bfsTerm,
      budget_max_nodes: BUDGET_MAX_NODES,
      budget_max_depth: BUDGET_MAX_DEPTH,
      solver_expanded_nodes: bfsRes.expandedNodes,
      solver_visited_states: bfsRes.visitedStates,
      solver_elapsed_ms: bfsRes.elapsedMs,
      ...(bfsRes.solved ? { action_names: bfsActions.map((a) => ACTION_NAMES[a]) } : {}),
    },
  });
  fs.writeFileSync(bfsPath, `${JSON.stringify(bfsJson, null, 2)}\n`, 'utf8');
  entries.push({
    id: level.id,
    game: level.gameName,
    author: level.author,
    demo_file: level.demoFile,
    level_index: level.levelIndex,
    grid_size: `${bfsCheck.run1.width}x${bfsCheck.run1.height}`,
    action_set: level.actionSet,
    agent: 'bfs-budgeted-35k',
    file: path.relative(REPO_ROOT, bfsPath),
    solved: bfsCheck.run1.won,
    termination_reason: bfsTerm,
    moves: bfsCheck.run1.movesTaken,
    budget_max_nodes: BUDGET_MAX_NODES,
    budget_max_depth: BUDGET_MAX_DEPTH,
    expanded_nodes: bfsRes.expandedNodes,
    visited_states: bfsRes.visitedStates,
    solver_ms: bfsRes.elapsedMs,
    determinism_hash: bfsCheck.run1.determinismHash,
    final_state_hash: bfsCheck.run1.finalStateHash,
    run1_ms: bfsCheck.run1.elapsedMs,
    verified_double_run: true,
  });

  // 3. Weighted A* (w=4, strict 35,000-node cap)
  const waRes = solveWeightedAStar(gameSource, level.levelIndex, level.seed, {
    maxNodes: BUDGET_MAX_NODES,
    maxDepth: BUDGET_MAX_DEPTH,
    weight: WASTAR_WEIGHT,
    actionSet: level.actionSet,
    upstreamDir,
  });
  const waActions = waRes.solved ? waRes.actions : [];
  const waTerm = waRes.solved
    ? 'win_condition_met'
    : waRes.expandedNodes >= BUDGET_MAX_NODES
      ? 'budget_exceeded'
      : 'search_exhausted';
  const waCheck = doubleRunVerify(
    gameSource,
    level.levelIndex,
    level.seed,
    waActions,
    upstreamDir,
  );
  const waPath = path.join(RUNS_DIR, `ext_puzzlescript_hard_v9_${level.id}_wastar_w4.json`);
  const waJson = buildReplayJson({
    level,
    agentId: 'wastar-w4-35k',
    actions: waActions,
    verifiedRun: waCheck,
    notes: waRes.solved
      ? `Weighted A* (w=${WASTAR_WEIGHT}) win-condition heuristic solution within strict ${BUDGET_MAX_NODES}-node budget on unmodified ${level.demoFile} level ${level.levelIndex} (expanded ${waRes.expandedNodes} nodes, visited ${waRes.visitedStates} states in ${waRes.elapsedMs}ms).`
      : `Weighted A* (w=${WASTAR_WEIGHT}, ${BUDGET_MAX_NODES}-node cap, maxDepth=${BUDGET_MAX_DEPTH}) terminated with ${waTerm} on unmodified ${level.demoFile} level ${level.levelIndex} (expanded ${waRes.expandedNodes} nodes, visited ${waRes.visitedStates} states in ${waRes.elapsedMs}ms). No winning replay claimed.`,
    extra: {
      policy: 'wastar_w4_budgeted',
      heuristic: 'win_condition_bitmask_count_plus_manhattan_tiebreak',
      heuristic_weight: WASTAR_WEIGHT,
      status: waRes.solved ? 'solved' : waTerm,
      termination_reason: waTerm,
      budget_max_nodes: BUDGET_MAX_NODES,
      budget_max_depth: BUDGET_MAX_DEPTH,
      solver_expanded_nodes: waRes.expandedNodes,
      solver_visited_states: waRes.visitedStates,
      solver_elapsed_ms: waRes.elapsedMs,
      ...(waRes.solved ? { action_names: waActions.map((a) => ACTION_NAMES[a]) } : {}),
    },
  });
  fs.writeFileSync(waPath, `${JSON.stringify(waJson, null, 2)}\n`, 'utf8');
  entries.push({
    id: level.id,
    game: level.gameName,
    author: level.author,
    demo_file: level.demoFile,
    level_index: level.levelIndex,
    grid_size: `${waCheck.run1.width}x${waCheck.run1.height}`,
    action_set: level.actionSet,
    agent: 'wastar-w4-35k',
    file: path.relative(REPO_ROOT, waPath),
    solved: waCheck.run1.won,
    termination_reason: waTerm,
    moves: waCheck.run1.movesTaken,
    budget_max_nodes: BUDGET_MAX_NODES,
    budget_max_depth: BUDGET_MAX_DEPTH,
    heuristic_weight: WASTAR_WEIGHT,
    expanded_nodes: waRes.expandedNodes,
    visited_states: waRes.visitedStates,
    solver_ms: waRes.elapsedMs,
    determinism_hash: waCheck.run1.determinismHash,
    final_state_hash: waCheck.run1.finalStateHash,
    run1_ms: waCheck.run1.elapsedMs,
    verified_double_run: true,
  });

  process.stdout.write(`__RESULT__:${JSON.stringify(entries)}\n`);
}

function main() {
  const workerFlagIdx = process.argv.indexOf('--worker');
  if (workerFlagIdx !== -1 && process.argv[workerFlagIdx + 1]) {
    runWorkerForLevel(process.argv[workerFlagIdx + 1]);
    return;
  }

  const { sha } = verifyUpstream(DEFAULT_UPSTREAM_DIR);
  console.log(`Verified upstream ${UPSTREAM_REPO} at ${sha}`);
  console.log(
    `Suite: ext_puzzlescript_hard_v9 (${HARD_V9_LEVELS.length} hard late/final-stage levels, BFS & WA*(w=${WASTAR_WEIGHT}) cap=${BUDGET_MAX_NODES} nodes, maxDepth=${BUDGET_MAX_DEPTH})`,
  );

  const runs = [];
  const counts = {
    baseline: { solved: 0 },
    bfs: { solved: 0, budget_exceeded: 0, search_exhausted: 0 },
    wastar: { solved: 0, budget_exceeded: 0, search_exhausted: 0 },
  };

  for (const level of HARD_V9_LEVELS) {
    console.log(`\n=== ${level.gameName} (${level.levelId}) ===`);
    const selfPath = new URL(import.meta.url).pathname;
    const out = execFileSync(process.execPath, [selfPath, '--worker', level.id], {
      encoding: 'utf8',
    });
    const line = out.split('\n').find((l) => l.startsWith('__RESULT__:'));
    if (!line) throw new Error(`Worker produced no __RESULT__ for ${level.id}:\n${out}`);
    const entries = JSON.parse(line.slice('__RESULT__:'.length));
    for (const e of entries) {
      runs.push(e);
      if (e.agent === 'baseline-cyclic-sweep') {
        if (e.solved) counts.baseline.solved++;
        console.log(`  baseline  : solved=${e.solved}, moves=${e.moves}, grid=${e.grid_size}, hash=${e.determinism_hash}`);
      } else if (e.agent === 'bfs-budgeted-35k') {
        if (e.solved) counts.bfs.solved++;
        else if (e.termination_reason === 'budget_exceeded') counts.bfs.budget_exceeded++;
        else counts.bfs.search_exhausted++;
        console.log(`  bfs_35k   : solved=${e.solved} (${e.termination_reason}), moves=${e.moves}, expanded=${e.expanded_nodes}, visited=${e.visited_states}, ms=${e.solver_ms}, hash=${e.determinism_hash}`);
      } else if (e.agent === 'wastar-w4-35k') {
        if (e.solved) counts.wastar.solved++;
        else if (e.termination_reason === 'budget_exceeded') counts.wastar.budget_exceeded++;
        else counts.wastar.search_exhausted++;
        console.log(`  wastar_w4 : solved=${e.solved} (${e.termination_reason}), moves=${e.moves}, expanded=${e.expanded_nodes}, visited=${e.visited_states}, ms=${e.solver_ms}, hash=${e.determinism_hash}`);
      }
    }
  }

  const summary = {
    suite: 'ext_puzzlescript_hard_v9',
    upstream_repo: UPSTREAM_REPO,
    upstream_url: UPSTREAM_URL,
    upstream_license: UPSTREAM_LICENSE,
    commit_sha: sha,
    adapter_reused_readonly: 'harness/adapters/ext_puzzlescript/adapter.mjs',
    generated_at: new Date().toISOString(),
    config: {
      baseline_agent: 'baseline-cyclic-sweep',
      baseline_moves: BASELINE_MOVES,
      bfs_agent: 'bfs-budgeted-35k',
      wastar_agent: 'wastar-w4-35k',
      wastar_weight: WASTAR_WEIGHT,
      budget_max_nodes: BUDGET_MAX_NODES,
      budget_max_depth: BUDGET_MAX_DEPTH,
      per_level_action_sets: Object.fromEntries(HARD_V9_LEVELS.map((l) => [l.id, l.actionSet])),
      isolated_worker_per_level: true,
    },
    aggregates: {
      total_levels: HARD_V9_LEVELS.length,
      total_replays: runs.length,
      baseline_solved: counts.baseline.solved,
      baseline_clear_rate: `${counts.baseline.solved}/${HARD_V9_LEVELS.length}`,
      bfs_solved: counts.bfs.solved,
      bfs_budget_exceeded: counts.bfs.budget_exceeded,
      bfs_search_exhausted: counts.bfs.search_exhausted,
      bfs_clear_rate: `${counts.bfs.solved}/${HARD_V9_LEVELS.length}`,
      wastar_w4_solved: counts.wastar.solved,
      wastar_w4_budget_exceeded: counts.wastar.budget_exceeded,
      wastar_w4_search_exhausted: counts.wastar.search_exhausted,
      wastar_w4_clear_rate: `${counts.wastar.solved}/${HARD_V9_LEVELS.length}`,
    },
    runs,
  };

  fs.writeFileSync(SUMMARY_PATH, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
  console.log(`\nWrote summary to ${path.relative(REPO_ROOT, SUMMARY_PATH)}`);
  console.log(
    `Aggregates: baseline=${counts.baseline.solved}/${HARD_V9_LEVELS.length}, bfs_35k=${counts.bfs.solved}/${HARD_V9_LEVELS.length} (${counts.bfs.budget_exceeded} budget_exceeded), wastar_w4=${counts.wastar.solved}/${HARD_V9_LEVELS.length} (${counts.wastar.budget_exceeded} budget_exceeded)`,
  );
}

main();
