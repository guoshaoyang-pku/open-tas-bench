'use strict';

const fs = require('fs');
const path = require('path');
const { performance } = require('perf_hooks');
const {
  DEFAULT_UPSTREAM_DIR,
  PINNED_SHA,
  GAME_ID,
  LEVEL_ID,
  TICK_RATE_HZ,
  GRID_SIZE,
  ROBOT_NAMES,
  DIR_IDX_TO_TOKEN,
  createRicochetEnv,
} = require('./adapter');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');

/**
 * Build fast precomputed wall-stop table matching robotManager.muovi() semantics.
 * Directions: 0=UP, 1=DOWN, 2=RIGHT, 3=LEFT.
 */
function buildWallStops(walls) {
  const N = GRID_SIZE;
  const stops = [
    new Uint8Array(N * N),
    new Uint8Array(N * N),
    new Uint8Array(N * N),
    new Uint8Array(N * N),
  ];

  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const idx = r * N + c;

      // 0: UP
      let stop = 0;
      for (let i = r; i >= 0; i--) {
        if (walls[i][c].top === 1) {
          stop = i;
          break;
        }
        if (i < r && walls[i][c].bottom === 1) {
          stop = i + 1;
          break;
        }
      }
      stops[0][idx] = stop * N + c;

      // 1: DOWN
      stop = N - 1;
      for (let i = r; i < N - 1; i++) {
        if (i > r && walls[i][c].top === 1) {
          stop = i - 1;
          break;
        }
        if (walls[i][c].bottom === 1) {
          stop = i;
          break;
        }
      }
      stops[1][idx] = stop * N + c;

      // 2: RIGHT
      stop = N - 1;
      for (let i = c; i < N - 1; i++) {
        if (walls[r][i].left === 1 && i !== c) {
          stop = i - 1;
          break;
        }
        if (walls[r][i].right === 1) {
          stop = i;
          break;
        }
      }
      stops[2][idx] = r * N + stop;

      // 3: LEFT
      stop = 0;
      for (let i = c; i >= 0; i--) {
        if (walls[r][i].left === 1) {
          stop = i;
          break;
        }
        if (walls[r][i].right === 1 && i !== c) {
          stop = i + 1;
          break;
        }
      }
      stops[3][idx] = r * N + stop;
    }
  }
  return stops;
}

function slideWithRobots(posIdx, robotPositions, selfSlot, dir, stops) {
  const N = GRID_SIZE;
  const r = (posIdx / N) | 0;
  const c = posIdx % N;
  const wallStop = stops[dir][posIdx];
  let stopR = (wallStop / N) | 0;
  let stopC = wallStop % N;

  for (let i = 0; i < 4; i++) {
    if (i === selfSlot) continue;
    const oIdx = robotPositions[i];
    const oR = (oIdx / N) | 0;
    const oC = oIdx % N;
    if (dir === 0) {
      if (oC === c && r >= oR && oR + 1 > stopR) stopR = oR + 1;
    } else if (dir === 1) {
      if (oC === c && r <= oR && oR - 1 < stopR) stopR = oR - 1;
    } else if (dir === 2) {
      if (oR === r && c <= oC && oC - 1 < stopC) stopC = oC - 1;
    } else if (dir === 3) {
      if (oR === r && c >= oC && oC + 1 > stopC) stopC = oC + 1;
    }
  }
  return stopR * N + stopC;
}

function packCanonical(pos, targetSlot) {
  const t = pos[targetSlot];
  // Collect the 3 helper robots and sort them for symmetry reduction
  let a = 0;
  let b = 0;
  let c = 0;
  let k = 0;
  for (let i = 0; i < 4; i++) {
    if (i === targetSlot) continue;
    if (k === 0) a = pos[i];
    else if (k === 1) b = pos[i];
    else c = pos[i];
    k++;
  }
  if (a > b) { const tmp = a; a = b; b = tmp; }
  if (b > c) { const tmp = b; b = c; c = tmp; }
  if (a > b) { const tmp = a; a = b; b = tmp; }
  return ((t << 24) | (a << 16) | (b << 8) | c) >>> 0;
}

function packExact(pos) {
  return ((pos[0] << 24) | (pos[1] << 16) | (pos[2] << 8) | pos[3]) >>> 0;
}

function unpackExact(key, out) {
  out[0] = (key >>> 24) & 0xff;
  out[1] = (key >>> 16) & 0xff;
  out[2] = (key >>> 8) & 0xff;
  out[3] = key & 0xff;
}

/**
 * Exact BFS shortest-move solver with helper-robot symmetry reduction.
 */
function solveBfsOptimal(walls, initRobots, dest, maxStates = 4000000) {
  const t0 = performance.now();
  const N = GRID_SIZE;
  const stops = buildWallStops(walls);
  const targetSlot = ROBOT_NAMES.indexOf(dest.color);
  if (targetSlot === -1) {
    throw new Error(`Non-single-color destination not supported in solver: ${dest.color}`);
  }
  const destIdx = dest.row * N + dest.col;

  const initPos = ROBOT_NAMES.map((name) => initRobots[name].row * N + initRobots[name].col);
  const initExact = packExact(initPos);
  const initCanon = packCanonical(initPos, targetSlot);

  const visited = new Set([initCanon]);
  const qState = [initExact];
  const qParent = [-1];
  const qAct = [0]; // (robotSlot << 2) | dir

  const cur = new Uint8Array(4);
  const next = new Uint8Array(4);

  let head = 0;
  let expanded = 0;
  let foundIdx = -1;

  while (head < qState.length) {
    const exact = qState[head];
    unpackExact(exact, cur);
    expanded += 1;

    if (cur[targetSlot] === destIdx) {
      foundIdx = head;
      break;
    }

    for (let rSlot = 0; rSlot < 4; rSlot++) {
      for (let dir = 0; dir < 4; dir++) {
        const destPos = slideWithRobots(cur[rSlot], cur, rSlot, dir, stops);
        if (destPos === cur[rSlot]) continue;

        next[0] = cur[0];
        next[1] = cur[1];
        next[2] = cur[2];
        next[3] = cur[3];
        next[rSlot] = destPos;

        const canon = packCanonical(next, targetSlot);
        if (!visited.has(canon)) {
          visited.add(canon);
          qState.push(packExact(next));
          qParent.push(head);
          qAct.push((rSlot << 2) | dir);
        }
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
  let idx = foundIdx;
  while (idx > 0) {
    const act = qAct[idx];
    const rSlot = (act >>> 2) & 0x3;
    const dir = act & 0x3;
    actions.push(`${ROBOT_NAMES[rSlot]}:${DIR_IDX_TO_TOKEN[dir]}`);
    idx = qParent[idx];
  }
  actions.reverse();

  return {
    actions,
    expanded,
    visited: visited.size,
    elapsedMs: Number((performance.now() - t0).toFixed(3)),
  };
}

function replayActions(actions) {
  const t0 = performance.now();
  const env = createRicochetEnv();
  const trace = [];
  for (const a of actions) {
    const stepRes = env.step(a);
    trace.push({
      action: a,
      to: [stepRes.to.row, stepRes.to.col],
      moved: stepRes.moved,
      win: stepRes.win,
    });
  }
  const elapsedMs = Number((performance.now() - t0).toFixed(3));
  return {
    metrics: env.getMetrics(),
    hash: env.computeHash(actions),
    elapsedMs,
    trace,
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
      upstream_repo: 'fabiottini/ricochet-robot',
      upstream_url: 'https://github.com/fabiottini/ricochet-robot',
      upstream_license: 'MIT',
      solved: run1.metrics.win,
      moves: run1.metrics.moves,
      destination: run1.metrics.destination,
      final_robots: run1.metrics.robots,
      policy,
      run1_ms: run1.elapsedMs,
      verified_double_run_hashes: [run1.hash, hash2],
      ...extra,
    },
  };
}

function loadUpstreamOptimalReference() {
  try {
    const raw = fs.readFileSync(
      path.join(DEFAULT_UPSTREAM_DIR, 'jsonConfiguration', 'optimal.json'),
      'utf8'
    );
    const data = JSON.parse(raw);
    const dirMap = { t: 'U', b: 'D', r: 'R', l: 'L' };
    const cursors = { blue: 0, red: 0, green: 0, yellow: 0 };
    const orderKeys = Object.keys(data.order)
      .map(Number)
      .sort((a, b) => a - b);
    const actions = [];
    for (const k of orderKeys) {
      const robot = data.order[String(k)];
      const tok = dirMap[data.solution[robot][cursors[robot]++]];
      actions.push(`${robot}:${tok}`);
    }
    return actions;
  } catch {
    return null;
  }
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  const probeEnv = createRicochetEnv();
  const walls = probeEnv.getBoardWalls();
  const initRobots = probeEnv.getRobotPositions();
  const dest = probeEnv.getDestination();

  // 1. Baseline: deterministic cyclic sweep over all 4 robots (16 moves)
  const baselineActions = [
    'blue:D', 'blue:R',
    'red:D', 'red:R',
    'green:D', 'green:R',
    'yellow:D', 'yellow:R',
    'blue:U', 'blue:L',
    'red:U', 'red:L',
    'green:U', 'green:L',
    'yellow:U', 'yellow:L',
  ];
  const baseRun1 = replayActions(baselineActions);
  const baseRun2 = replayActions(baselineActions);
  if (baseRun1.hash !== baseRun2.hash) {
    throw new Error(`Baseline determinism mismatch: ${baseRun1.hash} !== ${baseRun2.hash}`);
  }
  const basePath = path.join(RUNS_DIR, 'ext_ricochet_robot_default_baseline_sweep.json');
  const baseJson = buildReplayJson({
    agentId: 'baseline-cyclic-sweep',
    actions: baselineActions,
    run1: baseRun1,
    hash2: baseRun2.hash,
    policy: 'cyclic_sweep_4robots_dr_ul',
    notes: 'Deterministic 16-move cyclic sweep baseline across blue/red/green/yellow on unmodified fabiottini/ricochet-robot default 16x16 board in Node vm.',
    extra: {
      solver_expanded_nodes: 0,
    },
  });
  fs.writeFileSync(basePath, JSON.stringify(baseJson, null, 2) + '\n', 'utf8');

  // 2. Exact BFS optimal solver
  const bfsResult = solveBfsOptimal(walls, initRobots, dest);
  const optRun1 = replayActions(bfsResult.actions);
  const optRun2 = replayActions(bfsResult.actions);
  if (!optRun1.metrics.win) {
    throw new Error(`BFS solution failed upstream win verification! Metrics: ${JSON.stringify(optRun1.metrics)}`);
  }
  if (optRun1.hash !== optRun2.hash) {
    throw new Error(`BFS determinism mismatch: ${optRun1.hash} !== ${optRun2.hash}`);
  }

  // Cross-check upstream jsonConfiguration/optimal.json if present
  const refActions = loadUpstreamOptimalReference();
  let refCheck = null;
  if (refActions) {
    const refRun = replayActions(refActions);
    refCheck = {
      moves: refActions.length,
      solved: refRun.metrics.win,
      actions: refActions,
    };
  }

  const optPath = path.join(RUNS_DIR, 'ext_ricochet_robot_default_bfs_optimal.json');
  const optJson = buildReplayJson({
    agentId: 'bfs-optimal-solver',
    actions: bfsResult.actions,
    run1: optRun1,
    hash2: optRun2.hash,
    policy: 'bfs_optimal_helper_symmetry',
    notes: `Exact BFS shortest-move solution on unmodified fabiottini/ricochet-robot default 16x16 board (target yellow at 11,9; expanded ${bfsResult.expanded} nodes, visited ${bfsResult.visited} canonical states in ${bfsResult.elapsedMs}ms).`,
    extra: {
      solver_expanded_nodes: bfsResult.expanded,
      solver_visited_states: bfsResult.visited,
      solver_elapsed_ms: bfsResult.elapsedMs,
      upstream_optimal_ref_moves: refCheck ? refCheck.moves : null,
      upstream_optimal_ref_solved: refCheck ? refCheck.solved : null,
    },
  });
  fs.writeFileSync(optPath, JSON.stringify(optJson, null, 2) + '\n', 'utf8');

  console.log(JSON.stringify({
    destination: dest,
    init_robots: initRobots,
    baseline: {
      path: basePath,
      solved: baseRun1.metrics.win,
      moves: baseRun1.metrics.moves,
      double_run_match: baseRun1.hash === baseRun2.hash,
      hash: `sha256:${baseRun1.hash}`,
    },
    bfs_optimal: {
      path: optPath,
      solved: optRun1.metrics.win,
      moves: optRun1.metrics.moves,
      actions: bfsResult.actions,
      expanded_nodes: bfsResult.expanded,
      visited_states: bfsResult.visited,
      solver_elapsed_ms: bfsResult.elapsedMs,
      double_run_match: optRun1.hash === optRun2.hash,
      hash: `sha256:${optRun1.hash}`,
    },
    upstream_optimal_ref: refCheck,
  }, null, 2));
}

main();
