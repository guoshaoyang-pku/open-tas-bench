'use strict';

const fs = require('fs');
const path = require('path');
const { performance } = require('perf_hooks');
const {
  PINNED_SHA,
  GAME_ID,
  LEVEL_ID,
  TICK_RATE_HZ,
  createSokobanEnv,
} = require('./adapter');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');

const DIRS = [
  { token: 'U', dx: 0, dy: -1 },
  { token: 'D', dx: 0, dy: 1 },
  { token: 'L', dx: -1, dy: 0 },
  { token: 'R', dx: 1, dy: 0 },
];

function buildCompactLevel(board, levelOneMap) {
  const H = board.length;
  const W = board[0].length;
  const cellToIdx = Array.from({ length: H }, () => new Array(W).fill(-1));
  const idxToXY = [];
  const isTarget = [];
  const isCornerDeadlock = [];

  // Flood-fill reachable non-wall cells from initial player position
  let startX = -1;
  let startY = -1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (board[y][x] === 'player') {
        startX = x;
        startY = y;
      }
    }
  }
  const seen = new Set([`${startX},${startY}`]);
  const stack = [[startX, startY]];
  while (stack.length > 0) {
    const [cx, cy] = stack.pop();
    const idx = idxToXY.length;
    cellToIdx[cy][cx] = idx;
    idxToXY.push([cx, cy]);
    const orig = levelOneMap[cy][cx];
    const target = orig === 'void' || orig === 'success_block';
    isTarget.push(target);

    for (const d of DIRS) {
      const nx = cx + d.dx;
      const ny = cy + d.dy;
      if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
      if (board[ny][nx] === 'wall') continue;
      const key = `${nx},${ny}`;
      if (!seen.has(key)) {
        seen.add(key);
        stack.push([nx, ny]);
      }
    }
  }

  const K = idxToXY.length;
  if (K > 30) {
    throw new Error(`Expected <= 30 reachable cells for 32-bit bitmask, got ${K}`);
  }

  // Precompute neighbor indices & corner deadlocks
  const neighbors = Array.from({ length: K }, () => new Array(4).fill(-1));
  let targetMask = 0;
  let initBoxMask = 0;
  let initPlayerIdx = cellToIdx[startY][startX];

  for (let i = 0; i < K; i++) {
    const [x, y] = idxToXY[i];
    if (isTarget[i]) targetMask |= 1 << i;
    if (board[y][x] === 'block' || board[y][x] === 'success_block') {
      initBoxMask |= 1 << i;
    }
    for (let di = 0; di < 4; di++) {
      const nx = x + DIRS[di].dx;
      const ny = y + DIRS[di].dy;
      if (nx >= 0 && nx < W && ny >= 0 && ny < H && board[ny][nx] !== 'wall') {
        neighbors[i][di] = cellToIdx[ny][nx];
      }
    }
    const wallU = neighbors[i][0] === -1;
    const wallD = neighbors[i][1] === -1;
    const wallL = neighbors[i][2] === -1;
    const wallR = neighbors[i][3] === -1;
    // Corner deadlock is safe even with multi-box pushing (cannot push out of wall)
    isCornerDeadlock.push(!isTarget[i] && (wallU || wallD) && (wallL || wallR));
  }

  return {
    W,
    H,
    K,
    neighbors,
    isTarget,
    isCornerDeadlock,
    targetMask,
    initBoxMask,
    initPlayerIdx,
    idxToXY,
  };
}

/**
 * Exact BFS over the upstream movePlayer/movePlayerAndBoxes semantics
 * (including multi-block pushing in a row).
 */
function solveBfsOptimal(level, maxStates = 5000000) {
  const t0 = performance.now();
  const { K, neighbors, isCornerDeadlock, targetMask, initBoxMask, initPlayerIdx } = level;

  const qPlayer = [initPlayerIdx];
  const qBox = [initBoxMask];
  const qParent = [-1];
  const qAct = [-1];

  const encode = (p, box) => box * 64 + p; // Safe exact integer: box < 2^30, p < 64 => < 2^36 < 2^53
  const visited = new Set([encode(initPlayerIdx, initBoxMask)]);

  let head = 0;
  let expanded = 0;
  let foundIdx = -1;

  while (head < qPlayer.length) {
    const p = qPlayer[head];
    const box = qBox[head];
    expanded += 1;

    if (box === targetMask) {
      foundIdx = head;
      break;
    }

    for (let di = 0; di < 4; di++) {
      const adj = neighbors[p][di];
      if (adj === -1) continue; // wall

      const adjBit = 1 << adj;
      let nextP = adj;
      let nextBox = box;

      if ((box & adjBit) !== 0) {
        // Adjacent cell has a box: mirror upstream multi-box push logic
        let cur = adj;
        let chain = [];
        while (cur !== -1 && (box & (1 << cur)) !== 0) {
          chain.push(cur);
          cur = neighbors[cur][di];
        }
        // cur is the cell after the last consecutive box
        if (cur === -1) continue; // blocked by wall
        // Shift all boxes in chain forward by 1 cell
        let deadlock = false;
        let newBox = box;
        // Clear old chain start
        newBox &= ~(1 << adj);
        // Set destination cell after chain (middle cells remain set)
        newBox |= 1 << cur;
        if (isCornerDeadlock[cur]) {
          deadlock = true;
        }
        if (deadlock) continue;
        nextBox = newBox;
      }

      const key = encode(nextP, nextBox);
      if (!visited.has(key)) {
        visited.add(key);
        qPlayer.push(nextP);
        qBox.push(nextBox);
        qParent.push(head);
        qAct.push(di);
      }
    }

    head += 1;
    if (visited.size > maxStates) {
      throw new Error(`BFS exceeded maxStates=${maxStates} (expanded=${expanded})`);
    }
  }

  if (foundIdx === -1) {
    throw new Error(`BFS exhausted state space without solution (visited=${visited.size})`);
  }

  const actions = [];
  let cur = foundIdx;
  while (cur > 0) {
    actions.push(DIRS[qAct[cur]].token);
    cur = qParent[cur];
  }
  actions.reverse();

  return {
    actions,
    expanded,
    visited: visited.size,
    elapsedMs: Number((performance.now() - t0).toFixed(3)),
    reachableCells: K,
  };
}

function replayActions(actions) {
  const t0 = performance.now();
  const env = createSokobanEnv();
  for (const a of actions) {
    env.step(a);
  }
  const elapsedMs = Number((performance.now() - t0).toFixed(3));
  return {
    metrics: env.getMetrics(),
    hash: env.computeHash(actions),
    elapsedMs,
  };
}

function buildReplayJson({ agentId, actions, run1, hash2, notes, policy, extra }) {
  return {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: PINNED_SHA,
    level_id: LEVEL_ID,
    rng_seed: 0,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: run1.metrics.win ? 1 : 0,
    frames_or_moves: actions.length,
    metric_label: 'moves (lower is better; solved=1)',
    higher_is_better: false,
    determinism_hash: `sha256:${run1.hash}`,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: run1.hash === hash2,
    notes,
    extra: {
      upstream_repo: 'taniarascia/sokoban',
      upstream_url: 'https://github.com/taniarascia/sokoban',
      upstream_license: 'MIT',
      solved: run1.metrics.win,
      moves: run1.metrics.moves,
      pushes: run1.metrics.pushes,
      success_blocks: run1.metrics.success_blocks,
      void_cells: run1.metrics.void_cells,
      final_player: run1.metrics.player,
      final_board: run1.metrics.board,
      policy,
      run1_ms: run1.elapsedMs,
      verified_double_run_hashes: [run1.hash, hash2],
      ...extra,
    },
  };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  // Inspect initial level from unmodified upstream VM
  const probeEnv = createSokobanEnv();
  const level = buildCompactLevel(probeEnv.getRawBoard(), probeEnv.getLevelOneMap());

  // 1. Baseline: deterministic cyclic sweep [R, D, L, U] x 10 = 40 moves
  const baselineActions = [];
  for (let i = 0; i < 10; i++) {
    baselineActions.push('R', 'D', 'L', 'U');
  }
  const baseRun1 = replayActions(baselineActions);
  const baseRun2 = replayActions(baselineActions);
  if (baseRun1.hash !== baseRun2.hash) {
    throw new Error(`Baseline determinism mismatch: ${baseRun1.hash} !== ${baseRun2.hash}`);
  }
  const basePath = path.join(RUNS_DIR, 'ext_tania_sokoban_level1_baseline_cyclic.json');
  const baseJson = buildReplayJson({
    agentId: 'baseline-cyclic-sweep',
    actions: baselineActions,
    run1: baseRun1,
    hash2: baseRun2.hash,
    policy: 'cyclic_sweep_rdlu_x10',
    notes: 'Deterministic cyclic sweep baseline ([R,D,L,U]x10) on unmodified taniarascia/sokoban levelOneMap in Node vm.',
    extra: {
      solver_expanded_nodes: 0,
      reachable_cells: level.K,
    },
  });
  fs.writeFileSync(basePath, JSON.stringify(baseJson, null, 2) + '\n', 'utf8');

  // 2. Exact BFS shortest-path solver (multi-box push aware)
  const bfsResult = solveBfsOptimal(level);
  const optRun1 = replayActions(bfsResult.actions);
  const optRun2 = replayActions(bfsResult.actions);
  if (!optRun1.metrics.win) {
    throw new Error(`BFS solution failed upstream win verification! Metrics: ${JSON.stringify(optRun1.metrics)}`);
  }
  if (optRun1.hash !== optRun2.hash) {
    throw new Error(`BFS solver determinism mismatch: ${optRun1.hash} !== ${optRun2.hash}`);
  }
  const optPath = path.join(RUNS_DIR, 'ext_tania_sokoban_level1_bfs_optimal.json');
  const optJson = buildReplayJson({
    agentId: 'bfs-optimal-solver',
    actions: bfsResult.actions,
    run1: optRun1,
    hash2: optRun2.hash,
    policy: 'bfs_optimal_multi_box_push',
    notes: `Exact BFS shortest-move solution on unmodified taniarascia/sokoban levelOneMap (expanded ${bfsResult.expanded} nodes, visited ${bfsResult.visited} states in ${bfsResult.elapsedMs}ms).`,
    extra: {
      solver_expanded_nodes: bfsResult.expanded,
      solver_visited_states: bfsResult.visited,
      solver_elapsed_ms: bfsResult.elapsedMs,
      reachable_cells: level.K,
      multi_box_push_enabled: true,
    },
  });
  fs.writeFileSync(optPath, JSON.stringify(optJson, null, 2) + '\n', 'utf8');

  console.log(JSON.stringify({
    reachable_cells: level.K,
    baseline: {
      path: basePath,
      solved: baseRun1.metrics.win,
      moves: baseRun1.metrics.moves,
      pushes: baseRun1.metrics.pushes,
      success_blocks: baseRun1.metrics.success_blocks,
      double_run_match: baseRun1.hash === baseRun2.hash,
      hash: `sha256:${baseRun1.hash}`,
    },
    bfs_optimal: {
      path: optPath,
      solved: optRun1.metrics.win,
      moves: optRun1.metrics.moves,
      pushes: optRun1.metrics.pushes,
      success_blocks: optRun1.metrics.success_blocks,
      expanded_nodes: bfsResult.expanded,
      visited_states: bfsResult.visited,
      solver_elapsed_ms: bfsResult.elapsedMs,
      double_run_match: optRun1.hash === optRun2.hash,
      hash: `sha256:${optRun1.hash}`,
    },
  }, null, 2));
}

main();
