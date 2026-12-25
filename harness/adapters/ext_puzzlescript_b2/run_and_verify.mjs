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

const REPO_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');

const GAMES = [
  {
    id: 'mazezam',
    gameId: 'ext-puzzlescript-mazezam',
    gameName: 'MazezaM (mazezam.txt)',
    demoFile: 'src/demo/mazezam.txt',
    author: 'Malcolm Tyrrell',
    levelIndex: 1,
    levelId: 'first-principles',
    seed: 42,
    baselineActions: Array.from({ length: 40 }, (_, i) => [3, 2, 1, 0][i % 4]),
    bfsOptions: { maxNodes: 100000, maxDepth: 80, actionSet: [0, 1, 2, 3] },
  },
  {
    id: 'ebony_and_ivory',
    gameId: 'ext-puzzlescript-ebony-and-ivory',
    gameName: 'Ebony & Ivory (ebony and ivory.txt)',
    demoFile: 'src/demo/ebony and ivory.txt',
    author: 'Guilherme Töws',
    levelIndex: 0,
    levelId: 'level-0',
    seed: 42,
    baselineActions: Array.from({ length: 40 }, (_, i) => [3, 2, 1, 0][i % 4]),
    bfsOptions: { maxNodes: 100000, maxDepth: 80, actionSet: [0, 1, 2, 3] },
  },
  {
    id: 'whaleworld',
    gameId: 'ext-puzzlescript-whaleworld',
    gameName: '2D Whale World (whaleworld.txt)',
    demoFile: 'src/demo/whaleworld.txt',
    author: 'increpare',
    levelIndex: 1,
    levelId: 'level-1-of-8',
    seed: 42,
    baselineActions: Array.from({ length: 40 }, (_, i) => [3, 2, 1, 0][i % 4]),
    bfsOptions: { maxNodes: 100000, maxDepth: 80, actionSet: [0, 1, 2, 3] },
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

function buildReplayJson({ game, agentId, actions, verifiedRun, notes, extra }) {
  const { run1 } = verifiedRun;
  return {
    schema_version: '1.0',
    game_id: game.gameId,
    commit_sha: PINNED_SHA,
    level_id: game.levelId,
    rng_seed: game.seed,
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
      upstream_repo: UPSTREAM_REPO,
      upstream_url: UPSTREAM_URL,
      upstream_license: UPSTREAM_LICENSE,
      upstream_demo_file: game.demoFile,
      game_name: game.gameName,
      game_author: game.author,
      level_index: game.levelIndex,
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
  const summary = [];

  for (const game of GAMES) {
    const fullPath = path.join(upstreamDir, game.demoFile);
    const gameSource = fs.readFileSync(fullPath, 'utf8');
    console.log(`\n=== ${game.gameName} (${game.levelId}, index=${game.levelIndex}) ===`);

    // 1. Baseline
    const baselineCheck = doubleRunVerify(
      gameSource,
      game.levelIndex,
      game.seed,
      game.baselineActions,
      upstreamDir,
    );
    const baselinePath = path.join(RUNS_DIR, `ext_ps_b2_${game.id}_baseline.json`);
    const baselineJson = buildReplayJson({
      game,
      agentId: 'baseline-cyclic-sweep',
      actions: baselineCheck.run1.actionsExecuted,
      verifiedRun: baselineCheck,
      notes: `Deterministic cyclic sweep baseline ([right,down,left,up]x10) on unmodified ${game.demoFile}.`,
      extra: { policy: 'cyclic_sweep', solver_expanded_nodes: 0 },
    });
    fs.writeFileSync(baselinePath, `${JSON.stringify(baselineJson, null, 2)}\n`, 'utf8');
    console.log(
      `  baseline: solved=${baselineCheck.run1.won}, moves=${baselineCheck.run1.movesTaken}, size=${baselineCheck.run1.width}x${baselineCheck.run1.height}, hash=${baselineCheck.run1.determinismHash}`,
    );
    summary.push({
      game: game.gameName,
      agent: 'baseline-cyclic-sweep',
      file: path.relative(REPO_ROOT, baselinePath),
      solved: baselineCheck.run1.won,
      moves: baselineCheck.run1.movesTaken,
      size: `${baselineCheck.run1.width}x${baselineCheck.run1.height}`,
      determinism_hash: baselineCheck.run1.determinismHash,
      final_state_hash: baselineCheck.run1.finalStateHash,
      run1_ms: baselineCheck.run1.elapsedMs,
    });

    // 2. BFS optimal move solver
    const solveRes = solveBFS(gameSource, game.levelIndex, game.seed, {
      ...game.bfsOptions,
      upstreamDir,
    });
    if (!solveRes.solved) {
      throw new Error(
        `BFS failed to solve ${game.gameName} within maxNodes=${game.bfsOptions.maxNodes}, maxDepth=${game.bfsOptions.maxDepth} (expanded=${solveRes.expandedNodes}, visited=${solveRes.visitedStates})`,
      );
    }
    const bfsCheck = doubleRunVerify(
      gameSource,
      game.levelIndex,
      game.seed,
      solveRes.actions,
      upstreamDir,
    );
    const bfsPath = path.join(RUNS_DIR, `ext_ps_b2_${game.id}_bfs_optimal.json`);
    const bfsJson = buildReplayJson({
      game,
      agentId: 'bfs-optimal-solver',
      actions: solveRes.actions,
      verifiedRun: bfsCheck,
      notes: `Exact BFS shortest-move solution on unmodified ${game.demoFile} (expanded ${solveRes.expandedNodes} nodes, visited ${solveRes.visitedStates} states in ${solveRes.elapsedMs}ms).`,
      extra: {
        policy: 'bfs_optimal',
        solver_expanded_nodes: solveRes.expandedNodes,
        solver_visited_states: solveRes.visitedStates,
        solver_elapsed_ms: solveRes.elapsedMs,
        action_names: solveRes.actions.map((a) => ACTION_NAMES[a]),
      },
    });
    fs.writeFileSync(bfsPath, `${JSON.stringify(bfsJson, null, 2)}\n`, 'utf8');
    console.log(
      `  bfs_opt : solved=${bfsCheck.run1.won}, moves=${bfsCheck.run1.movesTaken}, expanded=${solveRes.expandedNodes}, visited=${solveRes.visitedStates}, ms=${solveRes.elapsedMs}, hash=${bfsCheck.run1.determinismHash}`,
    );
    summary.push({
      game: game.gameName,
      agent: 'bfs-optimal-solver',
      file: path.relative(REPO_ROOT, bfsPath),
      solved: bfsCheck.run1.won,
      moves: bfsCheck.run1.movesTaken,
      size: `${bfsCheck.run1.width}x${bfsCheck.run1.height}`,
      expanded_nodes: solveRes.expandedNodes,
      visited_states: solveRes.visitedStates,
      determinism_hash: bfsCheck.run1.determinismHash,
      final_state_hash: bfsCheck.run1.finalStateHash,
      solver_ms: solveRes.elapsedMs,
      run1_ms: bfsCheck.run1.elapsedMs,
    });
  }

  console.log('\nSUMMARY_JSON=' + JSON.stringify(summary));
}

main();
