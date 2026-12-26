import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  UPSTREAM_META,
  loadPuzzlesFile,
  sha256Hex,
  verifyActions,
} from './adapter.mjs';
import { solveBaselineSinglePass, solveExactTas } from './solver.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_RUNS_DIR = process.env.OUT_RUNS_DIR || path.join(__dirname, 'runs');
const OUT_SUMMARY_PATH = process.env.OUT_SUMMARY_PATH || path.join(__dirname, 'summary.json');

function buildDeterminismHash(levelId, rngSeed, agentId, finalScore, moves, actionsHash, stateHash) {
  return 'sha256:' + sha256Hex(
    JSON.stringify({
      game_id: UPSTREAM_META.game_id,
      commit_sha: UPSTREAM_META.commit_sha,
      level_id: levelId,
      rng_seed: rngSeed,
      agent_id: agentId,
      final_score: finalScore,
      frames_or_moves: moves,
      actions_sha256: actionsHash,
      state_sha256: stateHash,
    }),
  );
}

function runAgentOnce(spec, agentName) {
  const res = agentName === 'baseline'
    ? solveBaselineSinglePass(spec)
    : solveExactTas(spec, { maxNodes: 200000 });
  const ver = verifyActions(spec, res.actions);
  const solved = ver.solved;
  const finalScore = ver.moves + (solved ? 0 : UPSTREAM_META.unsolved_penalty);
  const determinismHash = buildDeterminismHash(
    spec.level_id,
    spec.rng_seed,
    res.agent_id,
    finalScore,
    ver.moves,
    ver.actionsHash,
    ver.stateHash,
  );
  return { res, ver, solved, finalScore, determinismHash };
}

function main() {
  fs.mkdirSync(OUT_RUNS_DIR, { recursive: true });
  const puzzles = loadPuzzlesFile();
  const verifiedAt = new Date().toISOString();
  const rows = [];
  let totalRuns = 0;
  let allDoubleRunMatch = true;

  for (const spec of puzzles) {
    for (const agentName of ['baseline', 'tas']) {
      const run1 = runAgentOnce(spec, agentName);
      const run2 = runAgentOnce(spec, agentName);

      const doubleRunMatch =
        run1.determinismHash === run2.determinismHash &&
        run1.ver.actionsHash === run2.ver.actionsHash &&
        run1.ver.stateHash === run2.ver.stateHash &&
        run1.solved === run2.solved &&
        run1.finalScore === run2.finalScore;

      if (!doubleRunMatch) {
        allDoubleRunMatch = false;
        throw new Error(`Determinism mismatch on ${spec.level_id} (${agentName})`);
      }

      const { res, ver, solved, finalScore, determinismHash } = run1;
      const filename = `${UPSTREAM_META.game_id}_${spec.level_id}_${res.agent_id}_seed${spec.rng_seed}.json`;
      const replay = {
        schema_version: '1.0',
        game_id: UPSTREAM_META.game_id,
        commit_sha: UPSTREAM_META.commit_sha,
        level_id: spec.level_id,
        rng_seed: spec.rng_seed,
        tick_rate_hz: 60,
        actions: res.actions,
        final_score: finalScore,
        frames_or_moves: ver.moves,
        metric_label: UPSTREAM_META.metric_label,
        higher_is_better: UPSTREAM_META.higher_is_better,
        determinism_hash: determinismHash,
        agent_id: res.agent_id,
        verified_at: verifiedAt,
        verified_double_run: doubleRunMatch,
        notes: `Upstream ${UPSTREAM_META.repo_url} (${UPSTREAM_META.license}, src/akari.ts, commit ${UPSTREAM_META.commit_sha.slice(0, 10)}). ${spec.description}. solved=${solved}, bulbs=${ver.bulbsPlaced}/${spec.target_bulbs}, unlit=${ver.unlitWhite}, clue_mm=${ver.clueMismatches}, conflicts=${ver.conflictsCount}, score=${finalScore}, nodes=${res.solver_nodes}, bt=${res.backtracks}.`,
        extra: {
          upstream_repo: UPSTREAM_META.repo_url,
          upstream_version: UPSTREAM_META.upstream_version,
          license: UPSTREAM_META.license,
          source: spec.source,
          agent_tier: res.agent_tier,
          size: spec.size,
          difficulty: spec.difficulty,
          walls: spec.walls,
          numbered_walls: spec.numbered_walls,
          white_cells: ver.whiteTotal,
          lit_white: ver.litWhite,
          unlit_white: ver.unlitWhite,
          bulbs_placed: ver.bulbsPlaced,
          target_bulbs: spec.target_bulbs,
          clue_mismatches: ver.clueMismatches,
          conflicts_count: ver.conflictsCount,
          invalid_actions: ver.invalidActions,
          actions_sha256: ver.actionsHash,
          state_sha256: ver.stateHash,
          replay_verified: solved,
          double_run_match: doubleRunMatch,
          solved,
          reported_solved: res.reported_solved,
          budget_exceeded: Boolean(res.budget_exceeded),
          decided_cells: res.decided_cells,
          total_cells: res.total_cells,
          solver_nodes: res.solver_nodes,
          backtracks: res.backtracks || 0,
          elapsed_sec: res.elapsed_sec,
        },
      };

      fs.writeFileSync(path.join(OUT_RUNS_DIR, filename), JSON.stringify(replay, null, 2) + '\n', 'utf8');
      totalRuns++;

      rows.push({
        level_id: spec.level_id,
        size: `${spec.size}x${spec.size}`,
        difficulty: spec.difficulty,
        rng_seed: spec.rng_seed,
        agent_id: res.agent_id,
        solved,
        moves: ver.moves,
        target_bulbs: spec.target_bulbs,
        unlit_white: ver.unlitWhite,
        clue_mismatches: ver.clueMismatches,
        final_score: finalScore,
        solver_nodes: res.solver_nodes,
        backtracks: res.backtracks || 0,
        elapsed_sec: res.elapsed_sec,
        double_run_match: doubleRunMatch,
        determinism_hash: determinismHash,
        actions_sha256: ver.actionsHash,
        state_sha256: ver.stateHash,
        filename,
      });
      console.log(
        `[${spec.level_id} | ${spec.size}x${spec.size} | ${spec.difficulty}] ${res.agent_id}: solved=${solved} bulbs=${ver.bulbsPlaced}/${spec.target_bulbs} unlit=${ver.unlitWhite} clue_mm=${ver.clueMismatches} score=${finalScore} nodes=${res.solver_nodes} bt=${res.backtracks || 0} t=${res.elapsed_sec}s double=${doubleRunMatch}`,
      );
    }
  }

  const baselineCleared = rows.filter((r) => r.agent_id === 'baseline_single_pass_forced_v1' && r.solved).length;
  const tasCleared = rows.filter((r) => r.agent_id === 'tas_csp_prop_bt_v1' && r.solved).length;
  const summary = {
    game_id: UPSTREAM_META.game_id,
    repo_url: UPSTREAM_META.repo_url,
    commit_sha: UPSTREAM_META.commit_sha,
    upstream_version: UPSTREAM_META.upstream_version,
    license: UPSTREAM_META.license,
    verified_at: verifiedAt,
    host: process.env.OFFLOAD_HOST || 'pro5kvrdma2',
    total_puzzles: puzzles.length,
    total_runs: totalRuns,
    all_double_run_match: allDoubleRunMatch,
    baseline_cleared: baselineCleared,
    tas_cleared: tasCleared,
    runs: rows,
  };
  fs.writeFileSync(OUT_SUMMARY_PATH, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(`\nDONE: ${totalRuns} runs, all_double_run_match=${allDoubleRunMatch}, baseline=${baselineCleared}/${puzzles.length}, tas=${tasCleared}/${puzzles.length}`);
}

main();
