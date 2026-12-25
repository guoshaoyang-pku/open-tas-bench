import fs from "node:fs";
import path from "node:path";
import {
  UPSTREAM_REPO,
  UPSTREAM_COMMIT,
  UPSTREAM_VERSION,
  UPSTREAM_LICENSE,
  loadKazuModules,
  replayPuzzle,
  computeDeterminismHash,
} from "./adapter.mjs";
import { solveBaselineLocalProp, solveTasExactCspBt } from "./solver.mjs";

const kazuSrcDir = process.env.KAZU_SRC_DIR || "/dev/shm/kazu_work/kazu/src";
const outAdapterDir = process.env.OUT_ADAPTER_DIR || "/dev/shm/kazu_work/out/adapter";
const outRunsDir = process.env.OUT_RUNS_DIR || "/dev/shm/kazu_work/out/runs";
fs.mkdirSync(outAdapterDir, { recursive: true });
fs.mkdirSync(outRunsDir, { recursive: true });

const mods = await loadKazuModules(kazuSrcDir);

const SPECS = [
  { id: "akari_5x5_easy_s101", game: "akari", w: 5, h: 5, seed: 101, level: "easy" },
  { id: "akari_7x7_hard_s303", game: "akari", w: 7, h: 7, seed: 303, level: "hard" },
  { id: "akari_7x7_xhard_s309", game: "akari", w: 7, h: 7, seed: 309, level: "extra-hard" },
  { id: "loop_5x5_easy_s404", game: "slitherlink", w: 5, h: 5, seed: 404, level: "easy" },
  { id: "loop_5x5_hard_s505", game: "slitherlink", w: 5, h: 5, seed: 505, level: "hard" },
  { id: "loop_7x7_hard_s606", game: "slitherlink", w: 7, h: 7, seed: 606, level: "hard" },
  { id: "kakuro_5x5_easy_s707", game: "kakuro", size: 5, seed: 707, level: "easy" },
  { id: "kakuro_7x7_hard_s909", game: "kakuro", size: 7, seed: 909, level: "hard" },
];

const puzzles = SPECS.map((s) => {
  if (s.game === "akari") {
    const p = mods.akari.generateAkari(s.w, s.h, s.seed, s.level);
    return {
      level_id: s.id,
      game: s.game,
      width: p.width,
      height: p.height,
      rng_seed: s.seed,
      difficulty: p.level,
      board: { width: p.width, height: p.height, cells: p.cells },
    };
  }
  if (s.game === "slitherlink") {
    const p = mods.loop.generateLoop(s.w, s.h, s.seed, s.level);
    return {
      level_id: s.id,
      game: s.game,
      width: p.width,
      height: p.height,
      rng_seed: s.seed,
      difficulty: p.level,
      board: { width: p.width, height: p.height, clues: p.clues },
    };
  }
  if (s.game === "kakuro") {
    const p = mods.kakuro.generateCrossSums(s.seed, s.level, s.size);
    return {
      level_id: s.id,
      game: s.game,
      width: p.width,
      height: p.height,
      rng_seed: s.seed,
      difficulty: p.level,
      board: { width: p.width, height: p.height, cells: p.cells },
    };
  }
  throw new Error(`Unknown game: ${s.game}`);
});

fs.writeFileSync(path.join(outAdapterDir, "puzzles.json"), JSON.stringify(puzzles, null, 2) + "\n");

const UNSOLVED_PENALTY = 10000;
const METRIC_LABEL = "Penalty-adjusted actions (moves + 10000 if unsolved, lower is better)";
const summaryRows = [];
const runFiles = [];

for (const puzzle of puzzles) {
  for (const [tier, solverFn] of [
    ["baseline", solveBaselineLocalProp],
    ["tas", solveTasExactCspBt],
  ]) {
    // Run 1
    const solve1 = solverFn(mods, puzzle);
    const rep1 = replayPuzzle(mods, puzzle, solve1.actions);
    const det1 = computeDeterminismHash(puzzle.level_id, puzzle.rng_seed, solve1.actions, rep1.stateSha256);

    // Run 2 (strict double-run determinism check)
    const solve2 = solverFn(mods, puzzle);
    const rep2 = replayPuzzle(mods, puzzle, solve2.actions);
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
    const filename = `ext_js_kazu_${puzzle.level_id}_${solve1.agentId}_seed${puzzle.rng_seed}.json`;
    const record = {
      schema_version: "1.0",
      game_id: "ext_js_kazu",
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
      notes: `Upstream ${UPSTREAM_REPO} (${UPSTREAM_LICENSE}, v${UPSTREAM_VERSION}, commit ${UPSTREAM_COMMIT.slice(0, 7)}). Game=${puzzle.game} (${puzzle.width}x${puzzle.height}, difficulty=${puzzle.difficulty}, seed=${puzzle.rng_seed}). solved=${rep1.solved}, moves=${moves}, score=${finalScore}, errors=${rep1.errors}, nodes=${solve1.solverNodes}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        upstream_version: UPSTREAM_VERSION,
        license: UPSTREAM_LICENSE,
        subgame: puzzle.game,
        agent_tier: tier,
        width: puzzle.width,
        height: puzzle.height,
        difficulty: puzzle.difficulty,
        actions_sha256: rep1.actionsSha256,
        state_sha256: rep1.stateSha256,
        replay_verified: true,
        double_run_match: true,
        solved: rep1.solved,
        errors_count: rep1.errors,
        solver_nodes: solve1.solverNodes,
        unique_complete: solve1.uniqueComplete ?? null,
        elapsed_sec: solve1.elapsedSec,
      },
    };

    fs.writeFileSync(path.join(outRunsDir, filename), JSON.stringify(record, null, 2) + "\n");
    runFiles.push(filename);
    summaryRows.push({
      level_id: puzzle.level_id,
      subgame: puzzle.game,
      size: `${puzzle.width}x${puzzle.height}`,
      difficulty: puzzle.difficulty,
      agent_id: solve1.agentId,
      solved: rep1.solved,
      moves,
      final_score: finalScore,
      errors: rep1.errors,
      solver_nodes: solve1.solverNodes,
      elapsed_sec: solve1.elapsedSec,
      determinism_hash: det1,
      actions_sha256: rep1.actionsSha256,
      state_sha256: rep1.stateSha256,
      filename,
    });
  }
}

const summary = {
  game_id: "ext_js_kazu",
  upstream_repo: UPSTREAM_REPO,
  upstream_commit: UPSTREAM_COMMIT,
  upstream_version: UPSTREAM_VERSION,
  license: UPSTREAM_LICENSE,
  total_puzzles: puzzles.length,
  total_runs: runFiles.length,
  baseline_cleared: summaryRows.filter((r) => r.agent_id === "baseline_local_prop_v1" && r.solved).length,
  tas_cleared: summaryRows.filter((r) => r.agent_id === "tas_exact_csp_bt_v1" && r.solved).length,
  metric_label: METRIC_LABEL,
  results: summaryRows,
};

fs.writeFileSync(path.join(outAdapterDir, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
