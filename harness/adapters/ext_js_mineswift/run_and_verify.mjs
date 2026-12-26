import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  UPSTREAM_REPO,
  UPSTREAM_COMMIT,
  UPSTREAM_VERSION,
  UPSTREAM_LICENSE,
  BOARD_SPECS,
  createSeededBoard,
  replayBoard,
  computeDeterminismHash,
} from "./adapter.mjs";
import { solveBaselineLocal1Step, solveTasCspExactProb } from "./solver.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mineswiftPath = process.env.MINESWIFT_JS || path.join(__dirname, "vendor", "mineswift.js");
const outAdapterDir = process.env.OUT_ADAPTER_DIR || __dirname;
const outRunsDir = process.env.OUT_RUNS_DIR || path.join(__dirname, "out_runs");

fs.mkdirSync(outAdapterDir, { recursive: true });
fs.mkdirSync(outRunsDir, { recursive: true });

const UNSOLVED_PENALTY = 10000;
const METRIC_LABEL = "Penalty-adjusted clicks (open_actions + 10000 if unsolved, lower is better)";

// Deterministically curate 8 boards across Beginner, Intermediate, Custom, and Expert tiers
const boards = BOARD_SPECS.map((spec) => createSeededBoard(spec, mineswiftPath));
fs.writeFileSync(path.join(outAdapterDir, "boards.json"), JSON.stringify(boards, null, 2) + "\n");

const summaryRows = [];
const runFiles = [];

for (const board of boards) {
  for (const [tier, solverFn] of [
    ["baseline", solveBaselineLocal1Step],
    ["tas", solveTasCspExactProb],
  ]) {
    // Run 1
    const s1 = solverFn(board, mineswiftPath);
    const r1 = replayBoard(board, s1.actions, mineswiftPath);
    const det1 = computeDeterminismHash(board.level_id, board.rng_seed, s1.actions, r1.stateSha256);

    // Run 2 (strict double-run determinism verification)
    const s2 = solverFn(board, mineswiftPath);
    const r2 = replayBoard(board, s2.actions, mineswiftPath);
    const det2 = computeDeterminismHash(board.level_id, board.rng_seed, s2.actions, r2.stateSha256);

    if (
      det1 !== det2 ||
      r1.actionsSha256 !== r2.actionsSha256 ||
      r1.stateSha256 !== r2.stateSha256 ||
      r1.solved !== r2.solved ||
      r1.lost !== r2.lost
    ) {
      throw new Error(`Determinism mismatch for ${board.level_id} / ${s1.agentId}`);
    }

    const finalScore = r1.solved ? r1.openActions : r1.openActions + UNSOLVED_PENALTY;
    const filename = `ext_js_mineswift_${board.level_id}_${s1.agentId}_seed${board.rng_seed}.json`;
    const record = {
      schema_version: "1.0",
      game_id: "ext_js_mineswift",
      commit_sha: UPSTREAM_COMMIT,
      level_id: board.level_id,
      rng_seed: board.rng_seed,
      tick_rate_hz: 60,
      actions: s1.actions,
      final_score: finalScore,
      frames_or_moves: s1.actions.length,
      metric_label: METRIC_LABEL,
      higher_is_better: false,
      solved: r1.solved,
      determinism_hash: det1,
      agent_id: s1.agentId,
      verified_at: new Date().toISOString(),
      verified_double_run: true,
      notes: `Upstream ${UPSTREAM_REPO} (${UPSTREAM_LICENSE}, v${UPSTREAM_VERSION}, commit ${UPSTREAM_COMMIT.slice(0, 10)}). Tier=${board.tier}, grid=${board.rows}x${board.cols}, mines=${board.mines_count}. solved=${r1.solved}, lost=${r1.lost}, open_actions=${r1.openActions}, flag_actions=${r1.flagActions}, safe_remaining=${r1.safeRemaining}, guesses=${s1.guesses}, score=${finalScore}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        upstream_version: UPSTREAM_VERSION,
        license: UPSTREAM_LICENSE,
        agent_tier: tier,
        difficulty_tier: board.tier,
        rows: board.rows,
        cols: board.cols,
        mines_count: board.mines_count,
        first_move: board.first_move,
        actions_sha256: r1.actionsSha256,
        state_sha256: r1.stateSha256,
        replay_verified: true,
        double_run_match: true,
        solved: r1.solved,
        lost: r1.lost,
        open_actions: r1.openActions,
        flag_actions: r1.flagActions,
        invalid_actions: r1.invalidActions,
        safe_total: r1.safeTotal,
        open_safe: r1.openSafe,
        safe_remaining: r1.safeRemaining,
        flagged_correct: r1.flaggedCorrect,
        wrong_flags: r1.wrongFlags,
        guesses: s1.guesses,
        subset_deductions: s1.subsetDeductions,
        csp_deductions: s1.cspDeductions,
        exact_prob_guesses: s1.exactProbGuesses,
        elapsed_sec: Number(s1.elapsedSec.toFixed(6)),
      },
    };
    fs.writeFileSync(path.join(outRunsDir, filename), JSON.stringify(record, null, 2) + "\n");
    runFiles.push(filename);
    summaryRows.push({
      level_id: board.level_id,
      tier: board.tier,
      dim: `${board.rows}x${board.cols}`,
      mines: board.mines_count,
      agent_id: s1.agentId,
      agent_tier: tier,
      solved: r1.solved,
      lost: r1.lost,
      open_actions: r1.openActions,
      flag_actions: r1.flagActions,
      moves: s1.actions.length,
      safe_remaining: r1.safeRemaining,
      guesses: s1.guesses,
      subset_deductions: s1.subsetDeductions,
      csp_deductions: s1.cspDeductions,
      exact_prob_guesses: s1.exactProbGuesses,
      final_score: finalScore,
      elapsed_sec: Number(s1.elapsedSec.toFixed(6)),
      determinism_hash: det1,
      actions_sha256: r1.actionsSha256,
      state_sha256: r1.stateSha256,
      filename,
    });
  }
}

const baselineRows = summaryRows.filter((r) => r.agent_tier === "baseline");
const tasRows = summaryRows.filter((r) => r.agent_tier === "tas");
const summary = {
  game_id: "ext_js_mineswift",
  upstream_repo: UPSTREAM_REPO,
  upstream_version: UPSTREAM_VERSION,
  commit_sha: UPSTREAM_COMMIT,
  license: UPSTREAM_LICENSE,
  node_version: process.version,
  metric_label: METRIC_LABEL,
  higher_is_better: false,
  total_boards: boards.length,
  total_runs: runFiles.length,
  baseline_solved: baselineRows.filter((r) => r.solved).length,
  tas_solved: tasRows.filter((r) => r.solved).length,
  all_double_run_match: true,
  rows: summaryRows,
};

fs.writeFileSync(path.join(outAdapterDir, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
