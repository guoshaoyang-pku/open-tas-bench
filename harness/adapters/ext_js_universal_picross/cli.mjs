import fs from "node:fs";
import path from "node:path";
import { buildPuzzle, replayActions } from "./adapter.mjs";
import { LEVELS, UPSTREAM_META } from "./levels.mjs";
import { solveBaselineLineLogic, solveTasCspMinStroke } from "./solver.mjs";

const outDir = process.argv[2] || path.resolve("../runs");
fs.mkdirSync(outDir, { recursive: true });

const verifiedAt = new Date().toISOString();
const rows = [];

for (const spec of LEVELS) {
  const built = buildPuzzle(spec);
  const filledCells = built.solution
    ? built.solution.flat().filter(Boolean).length
    : 0;

  const baselinePlan = solveBaselineLineLogic(built.puzzle);
  const tasPlan = solveTasCspMinStroke(built.puzzle);

  for (const plan of [baselinePlan, tasPlan]) {
    // Double-run determinism check
    const built2 = buildPuzzle(spec);
    const run1 = replayActions(built, plan.actions);
    const run2 = replayActions(built2, plan.actions);

    const doubleRunMatch =
      run1.determinism_hash === run2.determinism_hash &&
      run1.actions_sha256 === run2.actions_sha256 &&
      run1.state_sha256 === run2.state_sha256;

    if (!doubleRunMatch) {
      throw new Error(`Determinism mismatch for ${spec.level_id} / ${plan.agent_id}`);
    }

    const savedVsBase = run1.solved && baselinePlan.undecided_cells === 0
      ? baselinePlan.actions.length - plan.actions.length
      : null;
    const savedVsClicks = run1.solved ? filledCells - plan.actions.length : null;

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
      solved: run1.solved,
      metric_label: "Zero-mistake stroke-optimal score (10000 - strokes when solved with 0 mistakes; higher is better)",
      higher_is_better: true,
      determinism_hash: run1.determinism_hash,
      agent_id: plan.agent_id,
      verified_at: verifiedAt,
      verified_double_run: true,
      notes: `level=${spec.level_id} (${spec.rows}x${spec.cols} ${spec.difficulty}, filled=${filledCells}, fixture=${spec.fixture_id}), solved=${run1.solved}, mistakes=${run1.mistakes}, strokes=${run1.strokes} (H=${plan.chosen_h}, V=${plan.chosen_v}), undecided=${plan.undecided_cells}, status=${plan.solver_status}, optimal_proven=${plan.optimal_proven}, unique=${built.unique}, nodes=${plan.solver_nodes}, guesses=${plan.solver_guesses}, prop_rounds=${plan.solver_propagation_rounds}`,
      extra: {
        upstream_repo: UPSTREAM_META.repo,
        upstream_commit: UPSTREAM_META.commit,
        upstream_commit_full: UPSTREAM_META.commit_full,
        upstream_license: UPSTREAM_META.license,
        level_name: spec.name,
        grid_size: `${spec.rows}x${spec.cols}`,
        difficulty: spec.difficulty,
        fixture_id: spec.fixture_id,
        fixture_file: spec.fixture_file,
        unique_solution: built.unique,
        filled_cells: filledCells,
        filled_correct: run1.filled_correct,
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
        saved_vs_line_base: savedVsBase,
        saved_vs_clicks: savedVsClicks,
        optimal_proven: plan.optimal_proven,
        agent_tier: plan.agent_tier,
        solver_status: plan.solver_status,
        solver_nodes: plan.solver_nodes,
        solver_guesses: plan.solver_guesses,
        solver_propagation_rounds: plan.solver_propagation_rounds,
        undecided_cells: plan.undecided_cells,
        actions_sha256: run1.actions_sha256,
        state_sha256: run1.state_sha256,
        determinism_hash: run1.determinism_hash,
        double_run_match: doubleRunMatch,
        rng_used: false,
        rng_impl: "none (pure deterministic upstream fixture corpus)",
      },
    };

    const fileName = `${UPSTREAM_META.game_id}_${spec.level_id}_${plan.agent_id}.json`;
    fs.writeFileSync(path.join(outDir, fileName), JSON.stringify(record) + "\n", "utf8");
    rows.push({
      file: fileName,
      level: spec.level_id,
      size: `${spec.rows}x${spec.cols}`,
      diff: spec.difficulty,
      filled: filledCells,
      filled_correct: run1.filled_correct,
      agent: plan.agent_id,
      solved: run1.solved,
      strokes: run1.strokes,
      score: run1.final_score,
      h: plan.chosen_h,
      v: plan.chosen_v,
      undecided: plan.undecided_cells,
      nodes: plan.solver_nodes,
      guesses: plan.solver_guesses,
      rounds: plan.solver_propagation_rounds,
      optimal: plan.optimal_proven,
      det: run1.determinism_hash,
      act: run1.actions_sha256,
      st: run1.state_sha256,
    });
  }
}

console.log(JSON.stringify(rows, null, 2));
