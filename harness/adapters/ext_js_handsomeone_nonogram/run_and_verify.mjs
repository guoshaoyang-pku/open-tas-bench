import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GAME_ID,
  UPSTREAM_REPO,
  COMMIT_SHA,
  LICENSE,
  loadCuratedPuzzles,
  replayStrokes,
  sha256Hex,
} from './adapter.mjs';
import { planBaselineLineProp, planBacktrackKonigMinStroke } from './solver.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_RUNS_DIR = process.env.OUT_RUNS_DIR || path.resolve(__dirname, '../../../submissions/runs');
const OUT_SUMMARY_PATH = process.env.OUT_SUMMARY_PATH || path.join(__dirname, 'summary.json');
const RNG_SEED = 42;
const METRIC_LABEL = 'Strokes (zero-mistake, lower is better)';

const AGENTS = [
  {
    id: 'baseline_line_prop',
    tier: 'baseline',
    fn: planBaselineLineProp,
  },
  {
    id: 'tas_backtrack_konig_v1',
    tier: 'tas',
    fn: planBacktrackKonigMinStroke,
  },
];

function computeDeterminismHash(levelId, agentId, actionsSha, stateSha, finalScore, framesOrMoves) {
  return sha256Hex(
    JSON.stringify({
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: levelId,
      agent_id: agentId,
      rng_seed: RNG_SEED,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
      final_score: finalScore,
      frames_or_moves: framesOrMoves,
    }),
  );
}

async function main() {
  fs.mkdirSync(OUT_RUNS_DIR, { recursive: true });
  const puzzles = loadCuratedPuzzles();
  const verifiedAt = new Date().toISOString();

  const summaryRows = [];

  for (const puzzle of puzzles) {
    const height = puzzle.rows.length;
    const width = puzzle.cols.length;
    const levelId = `${height}x${width}-${puzzle.id}`;
    const baselineRes = {};

    for (const agent of AGENTS) {
      // Independent run 1
      const plan1 = agent.fn(puzzle);
      const replay1 = replayStrokes(puzzle, plan1.actions);
      const detHash1 = computeDeterminismHash(
        levelId,
        agent.id,
        replay1.actionsSha256,
        replay1.stateSha256,
        replay1.strokes,
        replay1.strokes,
      );

      // Independent run 2 (double-run determinism check)
      const plan2 = agent.fn(puzzle);
      const replay2 = replayStrokes(puzzle, plan2.actions);
      const detHash2 = computeDeterminismHash(
        levelId,
        agent.id,
        replay2.actionsSha256,
        replay2.stateSha256,
        replay2.strokes,
        replay2.strokes,
      );

      const doubleRunOk =
        detHash1 === detHash2 &&
        replay1.actionsSha256 === replay2.actionsSha256 &&
        replay1.stateSha256 === replay2.stateSha256 &&
        replay1.strokes === replay2.strokes &&
        replay1.solved === replay2.solved;

      if (!doubleRunOk) {
        throw new Error(`Determinism mismatch for ${levelId} / ${agent.id}`);
      }

      if (agent.id === 'tas_backtrack_konig_v1' && !replay1.solved) {
        throw new Error(`TAS solver failed to solve ${levelId}!`);
      }

      if (agent.id === 'baseline_line_prop') {
        baselineRes.strokes = replay1.strokes;
        baselineRes.solved = replay1.solved;
      }

      const filename = `${GAME_ID}_${levelId}_${agent.id}_seed${RNG_SEED}.json`;
      const payload = {
        schema_version: '1.0',
        game_id: GAME_ID,
        commit_sha: COMMIT_SHA,
        level_id: levelId,
        rng_seed: RNG_SEED,
        tick_rate_hz: 60,
        actions: plan1.actions,
        final_score: replay1.strokes,
        frames_or_moves: replay1.strokes,
        metric_label: METRIC_LABEL,
        higher_is_better: false,
        solved: replay1.solved,
        determinism_hash: detHash1,
        agent_id: agent.id,
        verified_at: verifiedAt,
        verified_double_run: true,
        notes: `Upstream ${UPSTREAM_REPO} (${LICENSE}, commit ${COMMIT_SHA.slice(0, 10)}). ${puzzle.title} (${height}x${width}, diff=${puzzle.difficulty}, source=${puzzle.source}). solved=${replay1.solved}, rows=${replay1.rowsCorrect}/${replay1.totalRows}, cols=${replay1.colsCorrect}/${replay1.totalCols}, strokes=${replay1.strokes} (H=${plan1.chosenH}, V=${plan1.chosenV}), filled=${replay1.filledCount}, overlap=${replay1.overlapCells}, unset=${plan1.unsetCells}, scan_steps=${plan1.scanSteps}, backtracks=${plan1.backtracks}.`,
        extra: {
          upstream_repo: UPSTREAM_REPO,
          license: LICENSE,
          agent_tier: agent.tier,
          puzzle_id: puzzle.id,
          puzzle_title: puzzle.title,
          puzzle_source: puzzle.source,
          width,
          height,
          difficulty: puzzle.difficulty,
          actions_sha256: replay1.actionsSha256,
          state_sha256: replay1.stateSha256,
          replay_verified: true,
          solved: replay1.solved,
          rows_correct: replay1.rowsCorrect,
          cols_correct: replay1.colsCorrect,
          filled_cells: replay1.filledCount,
          overlap_cells: replay1.overlapCells,
          unset_cells: plan1.unsetCells,
          worker_status: plan1.workerType,
          scan_steps: plan1.scanSteps,
          backtracks: plan1.backtracks,
          h_runs_total: plan1.hRunCount,
          v_runs_total: plan1.vRunCount,
          chosen_h_strokes: plan1.chosenH,
          chosen_v_strokes: plan1.chosenV,
          konig_matching_size: plan1.konigMatchingSize,
          elapsed_sec: plan1.elapsedSec,
        },
      };

      fs.writeFileSync(path.join(OUT_RUNS_DIR, filename), JSON.stringify(payload, null, 2) + '\n');

      summaryRows.push({
        level_id: levelId,
        title: puzzle.title,
        size: `${height}x${width}`,
        difficulty: puzzle.difficulty,
        agent_id: agent.id,
        solved: replay1.solved,
        strokes: replay1.strokes,
        chosen_h: plan1.chosenH,
        chosen_v: plan1.chosenV,
        h_runs_total: plan1.hRunCount,
        v_runs_total: plan1.vRunCount,
        filled_cells: replay1.filledCount,
        overlap_cells: replay1.overlapCells,
        unset_cells: plan1.unsetCells,
        scan_steps: plan1.scanSteps,
        backtracks: plan1.backtracks,
        worker_status: plan1.workerType,
        konig_matching_size: plan1.konigMatchingSize,
        determinism_hash: detHash1,
        actions_sha256: replay1.actionsSha256,
        state_sha256: replay1.stateSha256,
        filename,
        elapsed_sec: plan1.elapsedSec,
        vs_baseline_delta:
          agent.id === 'tas_backtrack_konig_v1' && baselineRes.solved
            ? replay1.strokes - baselineRes.strokes
            : null,
      });

      console.log(
        `[${replay1.solved ? 'SOLVED' : 'UNSOLVED'}] ${levelId} | ${agent.id} | strokes=${replay1.strokes} (H=${plan1.chosenH}, V=${plan1.chosenV}) | filled=${replay1.filledCount} | unset=${plan1.unsetCells} | bt=${plan1.backtracks} | t=${plan1.elapsedSec}s | det=${detHash1.slice(0, 19)}...`,
      );
    }
  }

  const summary = {
    game_id: GAME_ID,
    upstream_repo: UPSTREAM_REPO,
    commit_sha: COMMIT_SHA,
    license: LICENSE,
    metric_label: METRIC_LABEL,
    higher_is_better: false,
    rng_seed: RNG_SEED,
    total_puzzles: puzzles.length,
    total_runs: summaryRows.length,
    verified_at: verifiedAt,
    runs: summaryRows,
  };

  fs.writeFileSync(OUT_SUMMARY_PATH, JSON.stringify(summary, null, 2) + '\n');
  console.log(`\nDone! ${summaryRows.length} runs verified & written to ${OUT_RUNS_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
