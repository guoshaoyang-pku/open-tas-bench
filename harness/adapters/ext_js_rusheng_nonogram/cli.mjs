import fs from "node:fs";
import path from "node:path";
import { buildPuzzle, replayActions } from "./adapter.mjs";
import { LEVELS, UPSTREAM_META } from "./levels.mjs";
import { solveBaselineRowRuns, solveKonigMinStroke } from "./solver.mjs";

const outDir = process.argv[2] || path.resolve("../runs");
fs.mkdirSync(outDir, { recursive: true });

const verifiedAt = new Date().toISOString();
const rows = [];

for (const spec of LEVELS) {
  const gen = buildPuzzle(spec);
  const puzzle = gen.puzzle;
  const filledCells = Array.from(puzzle.solution).reduce((a, b) => a + b, 0);

  const baselinePlan = solveBaselineRowRuns(puzzle);
  const tasPlan = solveKonigMinStroke(puzzle);

  for (const plan of [baselinePlan, tasPlan]) {
    // Double-run determinism check on identical freshly generated puzzle + replay
    const gen2 = buildPuzzle(spec);
    const run1 = replayActions(puzzle, plan.actions);
    const run2 = replayActions(gen2.puzzle, plan.actions);

    const doubleRunMatch =
      run1.determinism_hash === run2.determinism_hash &&
      run1.actions_sha256 === run2.actions_sha256 &&
      run1.state_sha256 === run2.state_sha256;

    if (!doubleRunMatch) {
      throw new Error(`Determinism mismatch for ${spec.level_id} / ${plan.agent_id}`);
    }
    if (!run1.solved) {
      throw new Error(`Replay failed to solve ${spec.level_id} / ${plan.agent_id}`);
    }

    const savedVsBase = baselinePlan.actions.length - plan.actions.length;
    const savedVsClicks = filledCells - plan.actions.length;

    const record = {
      schema_version: "1.0",
      game_id: UPSTREAM_META.game_id,
      commit_sha: UPSTREAM_META.commit,
      level_id: spec.level_id,
      rng_seed: spec.rng_seed,
      tick_rate_hz: 1,
      actions: plan.actions,
      final_score: run1.final_score,
      frames_or_moves: run1.strokes,
      metric_label: "Zero-mistake stroke-optimal score (10000 - strokes when solved with 0 mistakes; higher is better)",
      higher_is_better: true,
      determinism_hash: run1.determinism_hash,
      agent_id: plan.agent_id,
      verified_at: verifiedAt,
      verified_double_run: true,
      notes: `level=${spec.level_id} (${spec.width}x${spec.height} ${gen.difficulty}, filled=${filledCells}, seed=${spec.seed}), solved=${run1.solved}, mistakes=${run1.mistakes}, strokes=${run1.strokes} (H=${plan.chosen_h}, V=${plan.chosen_v}, saved_vs_row_base=${savedVsBase}, saved_vs_clicks=${savedVsClicks}), optimal_proven=${plan.optimal_proven}, unique=${gen.unique}, score=${gen.score}`,
      extra: {
        upstream_repo: UPSTREAM_META.repo,
        upstream_commit: UPSTREAM_META.commit,
        upstream_commit_full: UPSTREAM_META.commit_full,
        upstream_license: UPSTREAM_META.license,
        level_name: spec.name,
        grid_size: `${spec.width}x${spec.height}`,
        difficulty: gen.difficulty,
        target_matched: gen.matched,
        difficulty_score: gen.score,
        puzzle_seed: spec.seed,
        puzzle_id: puzzle.id,
        unique_solution: gen.unique,
        filled_cells: filledCells,
        solved: run1.solved,
        mistakes: run1.mistakes,
        invalid_actions: run1.invalid_actions,
        clues_match: run1.clues_match,
        exact_solution_match: run1.exact_solution_match,
        strokes: run1.strokes,
        chosen_h: plan.chosen_h,
        chosen_v: plan.chosen_v,
        h_runs_total: plan.h_runs_total,
        v_runs_total: plan.v_runs_total,
        matching_size: plan.matching_size,
        cells_painted: run1.cells_painted,
        overlap_paints: run1.overlap_paints,
        saved_vs_row_base: savedVsBase,
        saved_vs_clicks: savedVsClicks,
        optimal_proven: plan.optimal_proven,
        agent_tier: plan.agent_tier,
        solver_status: plan.solver_status,
        solver_nodes: plan.solver_nodes,
        solver_guesses: plan.solver_guesses,
        solver_propagation_rounds: plan.solver_propagation_rounds,
        actions_sha256: run1.actions_sha256,
        state_sha256: run1.state_sha256,
        determinism_hash: run1.determinism_hash,
        double_run_match: doubleRunMatch,
        rng_used: true,
        rng_impl: "mulberry32 (deterministic seeded with UNLIMITED_TIME_BUDGET_MS)",
      },
    };

    const fileName = `${UPSTREAM_META.game_id}_${spec.level_id}_${plan.agent_id}.json`;
    fs.writeFileSync(path.join(outDir, fileName), JSON.stringify(record) + "\n", "utf8");
    rows.push({
      file: fileName,
      level: spec.level_id,
      size: `${spec.width}x${spec.height}`,
      diff: gen.difficulty,
      filled: filledCells,
      agent: plan.agent_id,
      strokes: run1.strokes,
      score: run1.final_score,
      h: plan.chosen_h,
      v: plan.chosen_v,
      saved_vs_base: savedVsBase,
      saved_vs_clicks: savedVsClicks,
      mistakes: run1.mistakes,
      optimal: plan.optimal_proven,
      det: run1.determinism_hash,
      act: run1.actions_sha256,
      st: run1.state_sha256,
    });
  }
}

console.log(JSON.stringify(rows, null, 2));
