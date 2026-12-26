import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import {
  COMMIT_SHA,
  GAME_ID,
  buildPuzzleFromSolution,
  loadUpstream,
  replayAndScore,
} from "./engine.mjs";
import { SCENARIOS } from "./scenarios.mjs";
import { solveBaseline, solveTas } from "./solver.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");
const RUNS_DIR = path.join(REPO_ROOT, "submissions", "runs");

function verifyGroundTruthSolution(scenario, grid, upstream) {
  const actions = [];
  for (let r = 0; r < scenario.solution.length; r++) {
    for (let c = 0; c < scenario.solution[r].length; c++) {
      if (scenario.solution[r][c] > 0) {
        actions.push(`${r},${c}=${scenario.solution[r][c]}`);
      }
    }
  }
  const res = replayAndScore(grid, actions, upstream);
  if (!res.solved) {
    throw new Error(
      `Ground truth solution invalid for ${scenario.level_id}: filled=${res.filledCells}/${res.totalCells}, runs=${res.satisfiedRuns}/${res.totalRuns}, valid=${res.validSoFar}`
    );
  }
  return res;
}

function main() {
  const outDir = process.env.RUNS_OUT_DIR || RUNS_DIR;
  fs.mkdirSync(outDir, { recursive: true });

  const upstream = loadUpstream();
  const agents = [
    { id: "baseline", fn: (g) => solveBaseline(g, upstream, 400) },
    { id: "tas_solver", fn: (g) => solveTas(g, upstream) },
  ];

  let written = 0;
  let baselineSolved = 0;
  let tasSolved = 0;
  const rows = [];

  for (const scenario of SCENARIOS) {
    const puzzleGrid = buildPuzzleFromSolution(scenario.solution, upstream);
    const gt = verifyGroundTruthSolution(scenario, puzzleGrid, upstream);

    for (const agent of agents) {
      const t0 = performance.now();
      const run1 = agent.fn(puzzleGrid);
      const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(4));
      const eval1 = replayAndScore(puzzleGrid, run1.actions, upstream);

      // Double-run determinism verification
      const run2 = agent.fn(puzzleGrid);
      const eval2 = replayAndScore(puzzleGrid, run2.actions, upstream);

      if (
        eval1.determinism_hash !== eval2.determinism_hash ||
        eval1.final_score !== eval2.final_score ||
        eval1.solved !== eval2.solved ||
        JSON.stringify(run1.actions) !== JSON.stringify(run2.actions)
      ) {
        throw new Error(`Determinism mismatch for ${scenario.level_id} / ${agent.id}`);
      }

      if (agent.id === "baseline" && eval1.solved) baselineSolved++;
      if (agent.id === "tas_solver" && eval1.solved) tasSolved++;

      const metricLabel = `Clue runs satisfied (0-${eval1.totalRuns}; target ${eval1.totalRuns}/${eval1.totalRuns} solved)`;
      const record = {
        schema_version: "1.0",
        game_id: GAME_ID,
        commit_sha: COMMIT_SHA,
        level_id: scenario.level_id,
        rng_seed: scenario.rng_seed,
        tick_rate_hz: 1,
        actions: run1.actions,
        final_score: eval1.final_score,
        frames_or_moves: run1.actions.length,
        metric_label: metricLabel,
        higher_is_better: true,
        solved: eval1.solved,
        determinism_hash: eval1.determinism_hash,
        agent_id: agent.id,
        verified_at: new Date().toISOString(),
        verified_double_run: true,
        notes: `runs=${eval1.satisfiedRuns}/${eval1.totalRuns}, cells=${eval1.filledCells}/${eval1.totalCells}, nodes=${run1.nodes_expanded}, prop_passes=${run1.propagation_passes}, backtracks=${run1.backtracks}`,
        extra: {
          agent_tier: run1.agent_tier,
          agent_strategy: run1.agent_strategy,
          solved: eval1.solved,
          runs_satisfied: eval1.satisfiedRuns,
          runs_total: eval1.totalRuns,
          cells_filled: eval1.filledCells,
          cells_total: eval1.totalCells,
          nodes_expanded: run1.nodes_expanded,
          backtracks: run1.backtracks,
          propagation_passes: run1.propagation_passes,
          budget_exhausted: run1.budget_exhausted,
          actions_sha256: eval1.actions_sha256,
          solve_elapsed_sec: elapsedSec,
          grid_shape: `${scenario.solution.length}x${scenario.solution[0].length}`,
          description: scenario.description,
        },
      };

      const fileName = `${GAME_ID}_${agent.id}_${scenario.level_id}.json`;
      const outPath = path.join(outDir, fileName);
      fs.writeFileSync(outPath, JSON.stringify(record));
      written++;

      rows.push({
        level: scenario.level_id,
        agent: agent.id,
        cells: `${eval1.filledCells}/${gt.totalCells}`,
        runs: `${eval1.satisfiedRuns}/${eval1.totalRuns}`,
        solved: eval1.solved,
        nodes: run1.nodes_expanded,
        passes: run1.propagation_passes,
        sec: elapsedSec,
        hash: eval1.determinism_hash.slice(0, 18),
      });
    }
  }

  console.log(`=== ${GAME_ID} (${COMMIT_SHA}) ===`);
  console.log(`Written: ${written} double-run verified replay JSONs to ${outDir}`);
  console.log(`Solved: baseline ${baselineSolved}/${SCENARIOS.length}, tas_solver ${tasSolved}/${SCENARIOS.length}`);
  console.table(rows);
}

main();
