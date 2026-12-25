#!/usr/bin/env node
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  UPSTREAM_REPO,
  UPSTREAM_COMMIT_FULL,
  UPSTREAM_COMMIT_SHORT,
  UPSTREAM_LICENSE,
  UPSTREAM_SHIM_DESC,
  METRIC_LABEL,
  doubleRunVerify,
} from "./adapter.mjs";
import { solveGreedyBaseline, solveTasAStar } from "./solver.mjs";
import { LEVELS } from "./levels.mjs";

const outDir = resolve(process.argv[2] ?? "./out");
mkdirSync(outDir, { recursive: true });

const verifiedAt = new Date().toISOString();
const results = [];

for (const level of LEVELS) {
  // Baseline agent: greedy best-first push-macro solver (fast, non-optimal)
  const baseSol = solveGreedyBaseline(level);
  const baseDouble = doubleRunVerify(level, baseSol.actions);
  if (!baseDouble.match) {
    throw new Error(`Double-run determinism FAILED for baseline on ${level.id}`);
  }
  const baseRun = baseDouble.run1;

  // TAS agent: exact move-optimal A* (w=1, Hungarian pull-distance LB) with w=2 fallback
  const tasSol = solveTasAStar(level);
  const tasDouble = doubleRunVerify(level, tasSol.actions);
  if (!tasDouble.match) {
    throw new Error(`Double-run determinism FAILED for tas on ${level.id}`);
  }
  const tasRun = tasDouble.run1;

  const movesSaved =
    baseRun.solved && tasRun.solved ? baseRun.totalMoves - tasRun.totalMoves : 0;
  const pushesDelta =
    baseRun.solved && tasRun.solved ? tasRun.pushes - baseRun.pushes : 0;

  const makePayload = (agentId, agentTier, run, extraSolverMeta) => ({
    schema_version: "1.0",
    game_id: "ext_js_sokobun",
    commit_sha: UPSTREAM_COMMIT_SHORT,
    level_id: level.id,
    rng_seed: 0,
    tick_rate_hz: 1,
    actions: run.actions,
    final_score: run.finalScore,
    frames_or_moves: run.totalMoves,
    metric_label: METRIC_LABEL,
    higher_is_better: true,
    determinism_hash: run.determinismHash,
    agent_id: agentId,
    verified_at: verifiedAt,
    verified_double_run: true,
    notes:
      `level=${level.id} (${level.grid_size}, ${level.num_boxes} boxes), ` +
      `solved=${run.solved}, moves=${run.totalMoves} (pushes=${run.pushes}, blocked=${run.blockedMoves}, ` +
      `saved_vs_base=${agentTier === "tas" ? movesSaved : 0}), rng_used=false`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_commit: UPSTREAM_COMMIT_SHORT,
      upstream_commit_full: UPSTREAM_COMMIT_FULL,
      upstream_license: UPSTREAM_LICENSE,
      upstream_shim: UPSTREAM_SHIM_DESC,
      level_source: level.source,
      level_name: level.name,
      difficulty: level.difficulty,
      grid_size: level.grid_size,
      num_boxes: level.num_boxes,
      solved: run.solved,
      legal: run.legal,
      rng_used: false,
      total_moves: run.totalMoves,
      effective_moves: run.effectiveMoves,
      pushes: run.pushes,
      blocked_moves: run.blockedMoves,
      boxes_on_goal: run.boxesOnGoal,
      agent_tier: agentTier,
      actions_sha256: run.actionsSha256,
      state_sha256: run.stateSha256,
      determinism_hash: run.determinismHash,
      double_run_match: true,
      moves_saved_vs_baseline: agentTier === "tas" ? movesSaved : 0,
      pushes_delta_vs_baseline: agentTier === "tas" ? pushesDelta : 0,
      failure_reason: run.solved ? null : (extraSolverMeta.reason ?? "unsolved"),
      ...extraSolverMeta,
    },
  });

  const basePayload = makePayload(
    "baseline_greedy_push_bfs",
    "baseline",
    baseRun,
    {
      solver: "greedy_best_first_nearest_pull",
      optimal_objective: "none",
      optimal_proven: false,
      lower_bound_root: baseSol.lowerBoundRoot,
      expanded_states: baseSol.expanded,
      solve_elapsed_sec: Number(baseSol.elapsedSec.toFixed(6)),
      reason: baseSol.reason ?? null,
    },
  );
  const tasPayload = makePayload(
    "tas_astar_move_optimal",
    "tas",
    tasRun,
    {
      solver: tasSol.solverTag,
      optimal_objective: "moves",
      optimal_proven: tasSol.optimalProven && tasRun.solved,
      lower_bound_root: tasSol.lowerBoundRoot,
      expanded_states: tasSol.expanded,
      solve_elapsed_sec: Number(tasSol.elapsedSec.toFixed(6)),
      reason: tasSol.reason ?? null,
    },
  );

  const baseFile = `ext_js_sokobun_${level.id}_baseline_greedy_push_bfs.json`;
  const tasFile = `ext_js_sokobun_${level.id}_tas_astar_move_optimal.json`;
  writeFileSync(join(outDir, baseFile), JSON.stringify(basePayload) + "\n", "utf8");
  writeFileSync(join(outDir, tasFile), JSON.stringify(tasPayload) + "\n", "utf8");

  results.push({
    level_id: level.id,
    source: level.source,
    difficulty: level.difficulty,
    grid_size: level.grid_size,
    num_boxes: level.num_boxes,
    base_file: baseFile,
    base_solved: baseRun.solved,
    base_moves: baseRun.totalMoves,
    base_pushes: baseRun.pushes,
    base_score: baseRun.finalScore,
    base_expanded: baseSol.expanded,
    base_elapsed_sec: Number(baseSol.elapsedSec.toFixed(4)),
    base_reason: baseSol.reason ?? null,
    base_hash: baseRun.determinismHash,
    base_actions_sha256: baseRun.actionsSha256,
    base_state_sha256: baseRun.stateSha256,
    tas_file: tasFile,
    tas_solved: tasRun.solved,
    tas_moves: tasRun.totalMoves,
    tas_pushes: tasRun.pushes,
    tas_score: tasRun.finalScore,
    tas_solver: tasSol.solverTag,
    tas_expanded: tasSol.expanded,
    tas_elapsed_sec: Number(tasSol.elapsedSec.toFixed(4)),
    tas_optimal_proven: tasSol.optimalProven && tasRun.solved,
    tas_reason: tasSol.reason ?? null,
    tas_hash: tasRun.determinismHash,
    tas_actions_sha256: tasRun.actionsSha256,
    tas_state_sha256: tasRun.stateSha256,
    moves_saved: movesSaved,
    pushes_delta: pushesDelta,
  });
}

console.log(JSON.stringify({ count: results.length, results }, null, 2));
