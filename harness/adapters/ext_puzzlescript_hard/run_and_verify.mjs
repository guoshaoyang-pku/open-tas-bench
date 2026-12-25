import fs from 'node:fs';
import path from 'node:path';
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

const BFS_MAX_NODES = 25000;
const BFS_MAX_DEPTH = 120;
const BASELINE_MOVES = 40;
const BASELINE_ACTIONS = Array.from({ length: BASELINE_MOVES }, (_, i) => [3, 2, 1, 0][i % 4]);

// Six genuinely hard final playable stages from distinct upstream PuzzleScript demos.
// None require the `action` key (pure 4-direction: up/left/down/right).
const HARD_LEVELS = [
  {
    id: 'microban_l19',
    gameId: 'ext-ps-hard-microban',
    gameName: 'Microban (final stage, microban.txt)',
    demoFile: 'src/demo/microban.txt',
    levelIndex: 19,
    levelId: 'level-19-final',
    seed: 42,
    winCondition: 'all Target on Crate',
  },
  {
    id: 'octat_l15',
    gameId: 'ext-ps-hard-octat',
    gameName: 'Octat (final stage, octat.txt)',
    demoFile: 'src/demo/octat.txt',
    levelIndex: 15,
    levelId: 'level-15-final',
    seed: 42,
    winCondition: 'some Player on target',
  },
  {
    id: 'whaleworld_l15',
    gameId: 'ext-ps-hard-whaleworld',
    gameName: '2D Whale World (final stage, whaleworld.txt)',
    demoFile: 'src/demo/whaleworld.txt',
    levelIndex: 15,
    levelId: 'level-15-final',
    seed: 42,
    winCondition: 'no Whale',
  },
  {
    id: 'midas_l29',
    gameId: 'ext-ps-hard-midas',
    gameName: 'Midas (final stage, midas.txt)',
    demoFile: 'src/demo/midas.txt',
    levelIndex: 29,
    levelId: 'level-29-final',
    seed: 42,
    winCondition: 'some Love',
  },
  {
    id: 'mazezam_l59',
    gameId: 'ext-ps-hard-mazezam',
    gameName: 'MazezaM (final stage, mazezam.txt)',
    demoFile: 'src/demo/mazezam.txt',
    levelIndex: 59,
    levelId: 'level-59-final',
    seed: 42,
    winCondition: 'All Player on Target',
  },
  {
    id: 'take_heart_lass_l23',
    gameId: 'ext-ps-hard-take-heart-lass',
    gameName: 'Take Heart Lass (final stage, take heart lass.txt)',
    demoFile: 'src/demo/take heart lass.txt',
    levelIndex: 23,
    levelId: 'level-23-final',
    seed: 42,
    winCondition: 'Some Player on Target',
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
      suite: 'ext_puzzlescript_hard',
      upstream_repo: UPSTREAM_REPO,
      upstream_url: UPSTREAM_URL,
      upstream_license: UPSTREAM_LICENSE,
      upstream_demo_file: level.demoFile,
      game_name: level.gameName,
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

function main() {
  const { upstreamDir, sha } = verifyUpstream(DEFAULT_UPSTREAM_DIR);
  console.log(`Verified upstream ${UPSTREAM_REPO} at ${sha}`);
  console.log(`Suite: ext_puzzlescript_hard (${HARD_LEVELS.length} final-stage levels, BFS cap=${BFS_MAX_NODES} nodes, maxDepth=${BFS_MAX_DEPTH})`);

  const runs = [];
  let baselineSolved = 0;
  let bfsSolved = 0;
  let bfsBudgetExceeded = 0;

  for (const level of HARD_LEVELS) {
    const fullPath = path.join(upstreamDir, level.demoFile);
    const gameSource = fs.readFileSync(fullPath, 'utf8');
    console.log(`\n=== ${level.gameName} (${level.levelId}) ===`);

    // 1. Baseline cyclic sweep (40 moves)
    const baselineCheck = doubleRunVerify(
      gameSource,
      level.levelIndex,
      level.seed,
      BASELINE_ACTIONS,
      upstreamDir,
    );
    if (baselineCheck.run1.won) baselineSolved++;
    const baselinePath = path.join(RUNS_DIR, `ext_ps_hard_${level.id}_baseline.json`);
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
    console.log(
      `  baseline : solved=${baselineCheck.run1.won}, moves=${baselineCheck.run1.movesTaken}, grid=${baselineCheck.run1.width}x${baselineCheck.run1.height}, hash=${baselineCheck.run1.determinismHash}`,
    );
    runs.push({
      id: level.id,
      game: level.gameName,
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
    });

    // 2. Strictly budgeted lightweight BFS (25,000 expanded nodes cap)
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

    if (solveRes.solved) bfsSolved++;
    else if (termReason === 'budget_exceeded') bfsBudgetExceeded++;

    const bfsCheck = doubleRunVerify(
      gameSource,
      level.levelIndex,
      level.seed,
      bfsActions,
      upstreamDir,
    );
    const bfsPath = path.join(RUNS_DIR, `ext_ps_hard_${level.id}_bfs_25k.json`);
    const bfsJson = buildReplayJson({
      level,
      agentId: 'bfs-budgeted-25k',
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
    console.log(
      `  bfs_25k  : solved=${bfsCheck.run1.won} (${termReason}), moves=${bfsCheck.run1.movesTaken}, expanded=${solveRes.expandedNodes}, visited=${solveRes.visitedStates}, ms=${solveRes.elapsedMs}, hash=${bfsCheck.run1.determinismHash}`,
    );
    runs.push({
      id: level.id,
      game: level.gameName,
      demo_file: level.demoFile,
      level_index: level.levelIndex,
      grid_size: `${bfsCheck.run1.width}x${bfsCheck.run1.height}`,
      agent: 'bfs-budgeted-25k',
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
    });
  }

  const summary = {
    suite: 'ext_puzzlescript_hard',
    upstream_repo: UPSTREAM_REPO,
    upstream_url: UPSTREAM_URL,
    upstream_license: UPSTREAM_LICENSE,
    commit_sha: sha,
    adapter_reused_readonly: 'harness/adapters/ext_puzzlescript/adapter.mjs',
    generated_at: new Date().toISOString(),
    config: {
      baseline_agent: 'baseline-cyclic-sweep',
      baseline_moves: BASELINE_MOVES,
      bfs_agent: 'bfs-budgeted-25k',
      bfs_max_nodes: BFS_MAX_NODES,
      bfs_max_depth: BFS_MAX_DEPTH,
      action_set: [0, 1, 2, 3],
    },
    aggregates: {
      total_levels: HARD_LEVELS.length,
      total_replays: runs.length,
      baseline_solved: baselineSolved,
      baseline_clear_rate: `${baselineSolved}/${HARD_LEVELS.length}`,
      bfs_solved: bfsSolved,
      bfs_budget_exceeded: bfsBudgetExceeded,
      bfs_clear_rate: `${bfsSolved}/${HARD_LEVELS.length}`,
    },
    runs,
  };

  fs.writeFileSync(SUMMARY_PATH, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
  console.log(`\nWrote summary to ${path.relative(REPO_ROOT, SUMMARY_PATH)}`);
  console.log(`Aggregates: baseline=${baselineSolved}/${HARD_LEVELS.length}, bfs_25k=${bfsSolved}/${HARD_LEVELS.length} (${bfsBudgetExceeded} budget_exceeded)`);
}

main();
