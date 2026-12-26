import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  UPSTREAM_REPO,
  UPSTREAM_COMMIT,
  UPSTREAM_VERSION,
  UPSTREAM_LICENSE,
  replayPuzzle,
  computeDeterminismHash,
} from "./adapter.mjs";
import { solveBaselineSinglePassForced, makeUpstreamSolver } from "./solver.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const upstreamRoot = process.env.BRIDGES_SOLVER_ROOT || __dirname;
const cjsPath = process.env.BRIDGES_SOLVER_CJS || path.join(upstreamRoot, "vendor", "index.cjs.js");
const puzzlesJsonPath = process.env.PUZZLES_JSON || path.join(__dirname, "puzzles.json");
const outAdapterDir = process.env.OUT_ADAPTER_DIR || __dirname;
const outRunsDir = process.env.OUT_RUNS_DIR || path.join(__dirname, "out_runs");

fs.mkdirSync(outAdapterDir, { recursive: true });
fs.mkdirSync(outRunsDir, { recursive: true });

// Load curated puzzles from puzzles.json if present; otherwise extract from upstream test/puzzles.ts
let puzzles;
if (fs.existsSync(puzzlesJsonPath)) {
  puzzles = JSON.parse(fs.readFileSync(puzzlesJsonPath, "utf8"));
} else {
  const testPuzzlesTs = fs.readFileSync(
    path.join(upstreamRoot, "test", "puzzles.ts"),
    "utf8"
  );
  const m = testPuzzlesTs.match(/export const puzzles = (\[[\s\S]*\]);/);
  if (!m) throw new Error("Failed to parse test/puzzles.ts");
  const all = eval(m[1].replace(/\/\/.*$/gm, ""));
  const SPECS = [
    { idx: 0, level_id: "bs_7x7_i12_easy_p0", difficulty: "easy", rng_seed: 1000 },
    { idx: 9, level_id: "bs_7x7_i14_hard_p9", difficulty: "hard", rng_seed: 1009 },
    { idx: 30, level_id: "bs_10x10_i22_norm_p30", difficulty: "normal", rng_seed: 1030 },
    { idx: 7, level_id: "bs_10x10_i18_med_p7", difficulty: "medium", rng_seed: 1007 },
    { idx: 6, level_id: "bs_10x10_i24_hard_p6", difficulty: "hard", rng_seed: 1006 },
    { idx: 35, level_id: "bs_10x10_i37_vhard_p35", difficulty: "very-hard", rng_seed: 1035 },
    { idx: 38, level_id: "bs_15x9_i29_rect_hard_p38", difficulty: "hard", rng_seed: 1038 },
    { idx: 8, level_id: "bs_15x15_i41_hard_p8", difficulty: "hard", rng_seed: 1008 },
  ];
  puzzles = SPECS.map((s) => {
    const board = all[s.idx];
    const rows = board.length;
    const cols = board[0].length;
    let islands = 0;
    for (const row of board) for (const v of row) if (v > 0) islands++;
    return {
      level_id: s.level_id,
      upstream_test_index: s.idx,
      rows,
      cols,
      islands,
      difficulty: s.difficulty,
      rng_seed: s.rng_seed,
      board,
    };
  });
  fs.writeFileSync(path.join(outAdapterDir, "puzzles.json"), JSON.stringify(puzzles, null, 2) + "\n");
}

const solveUpstream = makeUpstreamSolver(cjsPath);
const UNSOLVED_PENALTY = 10000;
const METRIC_LABEL = "Penalty-adjusted bridge edges (edges + 10000 if unsolved, lower is better)";

const summaryRows = [];
const runFiles = [];

for (const puzzle of puzzles) {
  for (const [tier, solverFn] of [
    ["baseline", solveBaselineSinglePassForced],
    ["tas", solveUpstream],
  ]) {
    // Run 1
    const s1 = solverFn(puzzle);
    const r1 = replayPuzzle(puzzle, s1.actions);
    const det1 = computeDeterminismHash(puzzle.level_id, puzzle.rng_seed, s1.actions, r1.stateSha256);

    // Run 2 (strict double-run determinism check)
    const s2 = solverFn(puzzle);
    const r2 = replayPuzzle(puzzle, s2.actions);
    const det2 = computeDeterminismHash(puzzle.level_id, puzzle.rng_seed, s2.actions, r2.stateSha256);

    if (
      det1 !== det2 ||
      r1.actionsSha256 !== r2.actionsSha256 ||
      r1.stateSha256 !== r2.stateSha256 ||
      r1.solved !== r2.solved
    ) {
      throw new Error(`Determinism mismatch for ${puzzle.level_id} / ${s1.agentId}`);
    }

    const moves = s1.actions.length;
    const finalScore = r1.solved ? moves : moves + UNSOLVED_PENALTY;
    const filename = `ext_js_bridges_solver_${puzzle.level_id}_${s1.agentId}_seed${puzzle.rng_seed}.json`;
    const record = {
      schema_version: "1.0",
      game_id: "ext_js_bridges_solver",
      commit_sha: UPSTREAM_COMMIT,
      level_id: puzzle.level_id,
      rng_seed: puzzle.rng_seed,
      tick_rate_hz: 60,
      actions: s1.actions,
      final_score: finalScore,
      frames_or_moves: moves,
      metric_label: METRIC_LABEL,
      higher_is_better: false,
      solved: r1.solved,
      determinism_hash: det1,
      agent_id: s1.agentId,
      verified_at: new Date().toISOString(),
      verified_double_run: true,
      notes: `Upstream ${UPSTREAM_REPO} (${UPSTREAM_LICENSE}, v${UPSTREAM_VERSION}, commit ${UPSTREAM_COMMIT.slice(0, 10)}). Grid=${puzzle.rows}x${puzzle.cols}, islands=${puzzle.islands}, difficulty=${puzzle.difficulty}, test_idx=${puzzle.upstream_test_index}. solved=${r1.solved}, connected=${r1.connected}, edges=${moves}, bridges=${r1.totalBridges}, score=${finalScore}, errors=${r1.errors}, crossings=${r1.crossingErrors}, steps=${s1.solverSteps}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        upstream_version: UPSTREAM_VERSION,
        license: UPSTREAM_LICENSE,
        agent_tier: tier,
        rows: puzzle.rows,
        cols: puzzle.cols,
        islands: puzzle.islands,
        difficulty: puzzle.difficulty,
        upstream_test_index: puzzle.upstream_test_index,
        actions_sha256: r1.actionsSha256,
        state_sha256: r1.stateSha256,
        replay_verified: true,
        double_run_match: true,
        solved: r1.solved,
        upstream_reported_solved: s1.upstreamSolved,
        connected: r1.connected,
        unsatisfied_islands: r1.unsatisfiedIslands,
        errors_count: r1.errors,
        crossing_errors: r1.crossingErrors,
        total_bridges: r1.totalBridges,
        solver_steps: s1.solverSteps,
        elapsed_sec: Number(s1.elapsedSec.toFixed(6)),
      },
    };
    fs.writeFileSync(path.join(outRunsDir, filename), JSON.stringify(record, null, 2) + "\n");
    runFiles.push(filename);
    summaryRows.push({
      level_id: puzzle.level_id,
      dim: `${puzzle.rows}x${puzzle.cols}`,
      islands: puzzle.islands,
      difficulty: puzzle.difficulty,
      agent_id: s1.agentId,
      tier,
      solved: r1.solved,
      connected: r1.connected,
      unsatisfied_islands: r1.unsatisfiedIslands,
      edges: moves,
      total_bridges: r1.totalBridges,
      final_score: finalScore,
      solver_steps: s1.solverSteps,
      elapsed_sec: Number(s1.elapsedSec.toFixed(6)),
      determinism_hash: det1,
      actions_sha256: r1.actionsSha256,
      state_sha256: r1.stateSha256,
      filename,
    });
  }
}

const baselineRows = summaryRows.filter((r) => r.tier === "baseline");
const tasRows = summaryRows.filter((r) => r.tier === "tas");
const summary = {
  game_id: "ext_js_bridges_solver",
  upstream_repo: UPSTREAM_REPO,
  upstream_version: UPSTREAM_VERSION,
  commit_sha: UPSTREAM_COMMIT,
  license: UPSTREAM_LICENSE,
  node_version: process.version,
  metric_label: METRIC_LABEL,
  higher_is_better: false,
  total_puzzles: puzzles.length,
  total_runs: runFiles.length,
  baseline_solved: baselineRows.filter((r) => r.solved).length,
  tas_solved: tasRows.filter((r) => r.solved).length,
  all_double_run_match: true,
  rows: summaryRows,
};

fs.writeFileSync(path.join(outAdapterDir, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
