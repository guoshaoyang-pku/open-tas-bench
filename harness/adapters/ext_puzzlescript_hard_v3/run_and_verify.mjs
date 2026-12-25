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
  runReplay,
  solveBFS,
} from '../ext_puzzlescript/adapter.mjs';

const THIS_DIR = path.dirname(new URL(import.meta.url).pathname);
const REPO_ROOT = path.resolve(THIS_DIR, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');
const SUMMARY_PATH = path.join(THIS_DIR, 'summary.json');

const BFS_MAX_NODES = 35000;
const BFS_MAX_DEPTH = 150;
const BASELINE_MOVES = 40;
const BASELINE_ACTIONS = Array.from({ length: BASELINE_MOVES }, (_, i) => [3, 2, 1, 0][i % 4]);

// Six distinct upstream PuzzleScript demos NOT covered in
// ext_puzzlescript (b1-b5), ext_puzzlescript_hard, or ext_puzzlescript_hard_v2.
// All pure 4-direction control (no action key, non-realtime).
const HARD_V3_LEVELS = [
  {
    id: 'smother_l28',
    gameId: 'ext-ps-hard-v3-smother',
    gameName: 'Smother (late stage, smother.txt)',
    author: 'Team Borse',
    demoFile: 'src/demo/smother.txt',
    levelIndex: 28,
    levelId: 'level-28',
    seed: 42,
    winCondition: 'All PlayerWin on Exit; No Heart',
  },
  {
    id: 'kettle_l25',
    gameId: 'ext-ps-hard-v3-kettle',
    gameName: 'Kettle (late stage, kettle.txt)',
    author: 'increpare',
    demoFile: 'src/demo/kettle.txt',
    levelIndex: 25,
    levelId: 'level-25',
    seed: 42,
    winCondition: 'all target on Crate',
  },
  {
    id: 'dropswap_l14',
    gameId: 'ext-ps-hard-v3-dropswap',
    gameName: 'Drop Swap (final playable stage, dropswap.txt)',
    author: 'Aaron Steed',
    demoFile: 'src/demo/dropswap.txt',
    levelIndex: 14,
    levelId: 'level-14',
    seed: 42,
    winCondition: 'No Marked; Some DropWallMarked',
  },
  {
    id: 'dungeon_janitor_l9',
    gameId: 'ext-ps-hard-v3-dungeon-janitor',
    gameName: 'Dungeon Janitor (final playable stage, dungeon janitor.txt)',
    author: 'Farbs',
    demoFile: 'src/demo/dungeon janitor.txt',
    levelIndex: 9,
    levelId: 'level-9',
    seed: 42,
    winCondition: 'ALL Player ON ExitOpen',
  },
  {
    id: 'notsnake_l0',
    gameId: 'ext-ps-hard-v3-notsnake',
    gameName: 'Notsnake (single-stage demo, notsnake.txt)',
    author: 'Terry Cavanagh',
    demoFile: 'src/demo/notsnake.txt',
    levelIndex: 0,
    levelId: 'level-0',
    seed: 42,
    winCondition: 'no Trail',
  },
  {
    id: 'sok7_l0',
    gameId: 'ext-ps-hard-v3-sok7',
    gameName: 'Sok7 (single-stage demo, sok7.txt)',
    author: 'Kevin Cancienne',
    demoFile: 'src/demo/sok7.txt',
    levelIndex: 0,
    levelId: 'level-0',
    seed: 42,
    winCondition: 'No Disc',
  },
];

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
      suite: 'ext_puzzlescript_hard_v3',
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
      action_encoding: ACTION_NAMES,
      final_state_hash: run1.finalStateHash,
      run1_ms: run1.elapsedMs,
      ...extra,
    },
  };
}

function runWorkerForLevel(levelId) {
  const level = HARD_V3_LEVELS.find((l) => l.id === levelId);
  if (!level) throw new Error(`Unknown level id: ${levelId}`);
  const { upstreamDir } = verifyUpstream(DEFAULT_UPSTREAM_DIR);
  const fullPath = path.join(upstreamDir, level.demoFile);
  const gameSource = fs.readFileSync(fullPath, 'utf8');

  // 1. Baseline cyclic sweep (40 moves)
  const baselineCheck = doubleRunVerify(
    gameSource,
    level.levelIndex,
    level.seed,
    BASELINE_ACTIONS,
    upstreamDir,
  );
  const baselinePath = path.join(RUNS_DIR, `ext_puzzlescript_hard_v3_${level.id}_baseline.json`);
  const baselineJson = buildReplayJson({
    level,
    agentId: 'baseline-cyclic-sweep',
    actions: baselineCheck.run1.actionsExecuted,
    verifiedRun: baselineCheck,
    notes: `Deterministic cyclic sweep baseline ([right,down,left,up]x10, ${BASELINE_MOVES} moves) on unmodified ${level.demoFile} level ${level.levelIndex}.`,
    extra: {
      policy: 'cyclic_sweep',
      status: baselineCheck.run1.won ? 'solved' : 'unsolved',
      termination_reason: baselineCheck.run1.won ? 'win_condition_met' : 'move_limit_reached',
      solver_expanded_nodes: 0,
    },
  });
  fs.writeFileSync(baselinePath, `${JSON.stringify(baselineJson, null, 2)}\n`, 'utf8');

  // 2. Strictly budgeted lightweight BFS (35,000 expanded nodes cap)
  const solveRes = solveBFS(gameSource, level.levelIndex, level.seed, {
    maxNodes: BFS_MAX_NODES,
    maxDepth: BFS_MAX_DEPTH,
    actionSet: [0, 1, 2, 3],
    upstreamDir,
  });
  const bfsActions = solveRes.solved ? solveRes.actions : [];
  const termReason = solveRes.solved
    ? 'win_condition_met'
    : solveRes.expandedNodes >= BFS_MAX_NODES
      ? 'budget_exceeded'
      : 'search_exhausted';

  const bfsCheck = doubleRunVerify(
    gameSource,
    level.levelIndex,
    level.seed,
    bfsActions,
    upstreamDir,
  );
  const bfsPath = path.join(RUNS_DIR, `ext_puzzlescript_hard_v3_${level.id}_bfs_35k.json`);
  const bfsJson = buildReplayJson({
    level,
    agentId: 'bfs-budgeted-35k',
    actions: bfsActions,
    verifiedRun: bfsCheck,
    notes: solveRes.solved
      ? `Exact BFS solution within strict ${BFS_MAX_NODES}-node budget on unmodified ${level.demoFile} level ${level.levelIndex} (expanded ${solveRes.expandedNodes} nodes, visited ${solveRes.visitedStates} states in ${solveRes.elapsedMs}ms).`
      : `Strictly budgeted BFS (${BFS_MAX_NODES}-node cap, maxDepth=${BFS_MAX_DEPTH}) terminated with ${termReason} on unmodified ${level.demoFile} level ${level.levelIndex} (expanded ${solveRes.expandedNodes} nodes, visited ${solveRes.visitedStates} states in ${solveRes.elapsedMs}ms). No winning replay claimed.`,
    extra: {
      policy: 'bfs_budgeted',
      status: solveRes.solved ? 'solved' : termReason,
      termination_reason: termReason,
      budget_max_nodes: BFS_MAX_NODES,
      budget_max_depth: BFS_MAX_DEPTH,
      solver_expanded_nodes: solveRes.expandedNodes,
      solver_visited_states: solveRes.visitedStates,
      solver_elapsed_ms: solveRes.elapsedMs,
      ...(solveRes.solved ? { action_names: bfsActions.map((a) => ACTION_NAMES[a]) } : {}),
    },
  });
  fs.writeFileSync(bfsPath, `${JSON.stringify(bfsJson, null, 2)}\n`, 'utf8');

  const entries = [
    {
      id: level.id,
      game: level.gameName,
      author: level.author,
      demo_file: level.demoFile,
      level_index: level.levelIndex,
      grid_size: `${baselineCheck.run1.width}x${baselineCheck.run1.height}`,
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
    },
    {
      id: level.id,
      game: level.gameName,
      author: level.author,
      demo_file: level.demoFile,
      level_index: level.levelIndex,
      grid_size: `${bfsCheck.run1.width}x${bfsCheck.run1.height}`,
      agent: 'bfs-budgeted-35k',
      file: path.relative(REPO_ROOT, bfsPath),
      solved: bfsCheck.run1.won,
      termination_reason: termReason,
      moves: bfsCheck.run1.movesTaken,
      budget_max_nodes: BFS_MAX_NODES,
      budget_max_depth: BFS_MAX_DEPTH,
      expanded_nodes: solveRes.expandedNodes,
      visited_states: solveRes.visitedStates,
      solver_ms: solveRes.elapsedMs,
      determinism_hash: bfsCheck.run1.determinismHash,
      final_state_hash: bfsCheck.run1.finalStateHash,
      run1_ms: bfsCheck.run1.elapsedMs,
      verified_double_run: true,
    },
  ];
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
    `Suite: ext_puzzlescript_hard_v3 (${HARD_V3_LEVELS.length} hard/late-stage levels, BFS cap=${BFS_MAX_NODES} nodes, maxDepth=${BFS_MAX_DEPTH})`,
  );

  const runs = [];
  let baselineSolved = 0;
  let bfsSolved = 0;
  let bfsBudgetExceeded = 0;

  for (const level of HARD_V3_LEVELS) {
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
        if (e.solved) baselineSolved++;
        console.log(
          `  baseline : solved=${e.solved}, moves=${e.moves}, grid=${e.grid_size}, hash=${e.determinism_hash}`,
        );
      } else {
        if (e.solved) bfsSolved++;
        else if (e.termination_reason === 'budget_exceeded') bfsBudgetExceeded++;
        console.log(
          `  bfs_35k  : solved=${e.solved} (${e.termination_reason}), moves=${e.moves}, expanded=${e.expanded_nodes}, visited=${e.visited_states}, ms=${e.solver_ms}, hash=${e.determinism_hash}`,
        );
      }
    }
  }

  const summary = {
    suite: 'ext_puzzlescript_hard_v3',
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
      bfs_max_nodes: BFS_MAX_NODES,
      bfs_max_depth: BFS_MAX_DEPTH,
      action_set: [0, 1, 2, 3],
      isolated_worker_per_level: true,
    },
    aggregates: {
      total_levels: HARD_V3_LEVELS.length,
      total_replays: runs.length,
      baseline_solved: baselineSolved,
      baseline_clear_rate: `${baselineSolved}/${HARD_V3_LEVELS.length}`,
      bfs_solved: bfsSolved,
      bfs_budget_exceeded: bfsBudgetExceeded,
      bfs_clear_rate: `${bfsSolved}/${HARD_V3_LEVELS.length}`,
    },
    runs,
  };

  fs.writeFileSync(SUMMARY_PATH, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
  console.log(`\nWrote summary to ${path.relative(REPO_ROOT, SUMMARY_PATH)}`);
  console.log(
    `Aggregates: baseline=${baselineSolved}/${HARD_V3_LEVELS.length}, bfs_35k=${bfsSolved}/${HARD_V3_LEVELS.length} (${bfsBudgetExceeded} budget_exceeded)`,
  );
}

main();
