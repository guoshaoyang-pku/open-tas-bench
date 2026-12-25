import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  UPSTREAM_REPO,
  UPSTREAM_COMMIT,
  UPSTREAM_VERSION,
  UPSTREAM_LICENSE,
  withSeededRandom,
  replayPuzzle,
  computeDeterminismHash,
} from "./adapter.mjs";
import { solveBaselineGreedyForced, solveTasExactCspBt } from "./solver.mjs";

const upstreamEntry = process.env.BRIDGES_ENTRY || "/dev/shm/bridges_work/upstream/lib/index.js";
const outAdapterDir = process.env.OUT_ADAPTER_DIR || "/dev/shm/bridges_work/out/adapter";
const outRunsDir = process.env.OUT_RUNS_DIR || "/dev/shm/bridges_work/out/runs";
fs.mkdirSync(outAdapterDir, { recursive: true });
fs.mkdirSync(outRunsDir, { recursive: true });

const { generate } = await import(pathToFileURL(upstreamEntry).href);

const SPECS = [
  { id: "bridges_5x5_i6_easy_s101", rows: 5, cols: 5, islands: 6, doubleBridges: 0.2, seed: 101, difficulty: "easy" },
  { id: "bridges_6x6_i8_easy_s202", rows: 6, cols: 6, islands: 8, doubleBridges: 0.25, seed: 202, difficulty: "easy" },
  { id: "bridges_7x7_i10_med_s303", rows: 7, cols: 7, islands: 10, doubleBridges: 0.25, seed: 303, difficulty: "medium" },
  { id: "bridges_8x8_i14_med_s404", rows: 8, cols: 8, islands: 14, doubleBridges: 0.3, seed: 404, difficulty: "medium" },
  { id: "bridges_9x9_i18_hard_s505", rows: 9, cols: 9, islands: 18, doubleBridges: 0.3, seed: 505, difficulty: "hard" },
  { id: "bridges_10x10_i22_hard_s606", rows: 10, cols: 10, islands: 22, doubleBridges: 0.3, seed: 606, difficulty: "hard" },
  { id: "bridges_11x11_i26_xhard_s707", rows: 11, cols: 11, islands: 26, doubleBridges: 0.35, seed: 707, difficulty: "extra-hard" },
  { id: "bridges_12x12_i30_xhard_s808", rows: 12, cols: 12, islands: 30, doubleBridges: 0.35, seed: 808, difficulty: "extra-hard" },
];

const puzzles = SPECS.map((s) => {
  const gen = withSeededRandom(s.seed, () => generate(s.rows, s.cols, s.islands, s.doubleBridges));
  return {
    level_id: s.id,
    rows: s.rows,
    cols: s.cols,
    islands: s.islands,
    double_bridges: s.doubleBridges,
    rng_seed: s.seed,
    difficulty: s.difficulty,
    board: gen.puzzle,
  };
});

fs.writeFileSync(path.join(outAdapterDir, "puzzles.json"), JSON.stringify(puzzles, null, 2) + "\n");

const UNSOLVED_PENALTY = 10000;
const METRIC_LABEL = "Penalty-adjusted bridge edits (actions + 10000 if unsolved, lower is better)";
const summaryRows = [];
const runFiles = [];

for (const puzzle of puzzles) {
  for (const [tier, solverFn] of [
    ["baseline", solveBaselineGreedyForced],
    ["tas", solveTasExactCspBt],
  ]) {
    // Run 1
    const solve1 = solverFn(puzzle);
    const rep1 = replayPuzzle(puzzle, solve1.actions);
    const det1 = computeDeterminismHash(puzzle.level_id, puzzle.rng_seed, solve1.actions, rep1.stateSha256);

    // Run 2 (strict double-run determinism check)
    const solve2 = solverFn(puzzle);
    const rep2 = replayPuzzle(puzzle, solve2.actions);
    const det2 = computeDeterminismHash(puzzle.level_id, puzzle.rng_seed, solve2.actions, rep2.stateSha256);

    if (
      det1 !== det2 ||
      rep1.actionsSha256 !== rep2.actionsSha256 ||
      rep1.stateSha256 !== rep2.stateSha256 ||
      rep1.solved !== rep2.solved
    ) {
      throw new Error(`Determinism mismatch for ${puzzle.level_id} / ${solve1.agentId}`);
    }

    const moves = solve1.actions.length;
    const finalScore = rep1.solved ? moves : moves + UNSOLVED_PENALTY;
    const filename = `ext_js_bridges_${puzzle.level_id}_${solve1.agentId}_seed${puzzle.rng_seed}.json`;
    const record = {
      schema_version: "1.0",
      game_id: "ext_js_bridges",
      commit_sha: UPSTREAM_COMMIT,
      level_id: puzzle.level_id,
      rng_seed: puzzle.rng_seed,
      tick_rate_hz: 60,
      actions: solve1.actions,
      final_score: finalScore,
      frames_or_moves: moves,
      metric_label: METRIC_LABEL,
      higher_is_better: false,
      determinism_hash: det1,
      agent_id: solve1.agentId,
      verified_at: new Date().toISOString(),
      verified_double_run: true,
      notes: `Upstream ${UPSTREAM_REPO} (${UPSTREAM_LICENSE}, v${UPSTREAM_VERSION}, commit ${UPSTREAM_COMMIT.slice(0, 7)}). Grid=${puzzle.rows}x${puzzle.cols}, islands=${puzzle.islands}, difficulty=${puzzle.difficulty}, seed=${puzzle.rng_seed}. solved=${rep1.solved}, connected=${rep1.connected}, edits=${moves}, bridges=${rep1.totalBridges}, score=${finalScore}, errors=${rep1.errors}, nodes=${solve1.solverNodes}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        upstream_version: UPSTREAM_VERSION,
        license: UPSTREAM_LICENSE,
        agent_tier: tier,
        rows: puzzle.rows,
        cols: puzzle.cols,
        islands: puzzle.islands,
        double_bridges: puzzle.double_bridges,
        difficulty: puzzle.difficulty,
        actions_sha256: rep1.actionsSha256,
        state_sha256: rep1.stateSha256,
        replay_verified: true,
        double_run_match: true,
        solved: rep1.solved,
        connected: rep1.connected,
        unsatisfied_islands: rep1.unsatisfiedIslands,
        errors_count: rep1.errors,
        crossing_errors: rep1.crossingErrors,
        total_bridges: rep1.totalBridges,
        solver_nodes: solve1.solverNodes,
        unique_complete: solve1.uniqueComplete ?? null,
        elapsed_sec: solve1.elapsedSec,
      },
    };

    fs.writeFileSync(path.join(outRunsDir, filename), JSON.stringify(record, null, 2) + "\n");
    runFiles.push(filename);
    summaryRows.push({
      level_id: puzzle.level_id,
      size: `${puzzle.rows}x${puzzle.cols}`,
      islands: puzzle.islands,
      difficulty: puzzle.difficulty,
      agent_id: solve1.agentId,
      solved: rep1.solved,
      connected: rep1.connected,
      unsatisfied_islands: rep1.unsatisfiedIslands,
      moves,
      total_bridges: rep1.totalBridges,
      final_score: finalScore,
      errors: rep1.errors,
      solver_nodes: solve1.solverNodes,
      unique_complete: solve1.uniqueComplete,
      elapsed_sec: solve1.elapsedSec,
      determinism_hash: det1,
      actions_sha256: rep1.actionsSha256,
      state_sha256: rep1.stateSha256,
      filename,
    });
  }
}

const summary = {
  game_id: "ext_js_bridges",
  upstream_repo: UPSTREAM_REPO,
  upstream_commit: UPSTREAM_COMMIT,
  upstream_version: UPSTREAM_VERSION,
  license: UPSTREAM_LICENSE,
  total_puzzles: puzzles.length,
  total_runs: runFiles.length,
  baseline_cleared: summaryRows.filter((r) => r.agent_id === "baseline_greedy_forced_v1" && r.solved).length,
  tas_cleared: summaryRows.filter((r) => r.agent_id === "tas_exact_csp_bt_v1" && r.solved).length,
  metric_label: METRIC_LABEL,
  results: summaryRows,
};

fs.writeFileSync(path.join(outAdapterDir, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
