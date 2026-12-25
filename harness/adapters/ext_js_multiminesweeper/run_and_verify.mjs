import fs from "node:fs";
import path from "node:path";
import {
  UPSTREAM_REPO,
  UPSTREAM_COMMIT,
  UPSTREAM_LICENSE,
  GAME_ID,
  METRIC_LABEL,
  verifyDoubleRun,
} from "./adapter.mjs";
import { CURATED_BOARDS, runBaseline, runTasSolver } from "./solver.mjs";

const outDir = process.argv[2] || "/dev/shm/multiminesweeper_work/runs";
const summaryPath = process.argv[3] || "/dev/shm/multiminesweeper_work/adapter/summary.json";
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(path.dirname(summaryPath), { recursive: true });

const results = [];
const nowIso = new Date().toISOString();

for (const board of CURATED_BOARDS) {
  for (const policy of ["baseline", "tas"]) {
    const t0 = Date.now();
    const runOut = policy === "baseline"
      ? runBaseline(board.config)
      : runTasSolver(board.config);
    const elapsedMs = Date.now() - t0;

    const ver = verifyDoubleRun(board.config, runOut.actions);
    if (!ver.verified) {
      throw new Error(`DOUBLE-RUN MISMATCH on ${board.id} (${policy})`);
    }

    const agentId = policy === "baseline" ? "baseline_single_cell" : "tas_exact_csp_solver";
    const levelId = `${board.id}_${policy}`;
    const filename = `${GAME_ID}_${board.id}_${policy}.json`;
    const fsObj = ver.finalState;

    const record = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: UPSTREAM_COMMIT,
      level_id: levelId,
      rng_seed: board.config.seed,
      tick_rate_hz: 1,
      actions: runOut.actions,
      final_score: fsObj.safe_cells_opened,
      frames_or_moves: runOut.actions.length,
      metric_label: METRIC_LABEL,
      higher_is_better: true,
      determinism_hash: ver.determinism_hash,
      agent_id: agentId,
      verified_at: nowIso,
      verified_double_run: ver.verified,
      notes: `${UPSTREAM_REPO} ${board.preset} (${board.config.rows}x${board.config.cols}, mines=${board.config.minesTotal}, max=${board.config.maxMinesPerCell}, topo=${board.config.topology}, shape=${board.config.gridShape}, seed=${board.config.seed}) policy=${agentId}: ${fsObj.status} ${fsObj.safe_cells_opened}/${fsObj.safe_cell_total} (${fsObj.clear_pct}%), actions=${runOut.actions.length}, guesses=${runOut.stats.guesses}. Double-run verified on pro5kvrdma2.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        license: UPSTREAM_LICENSE,
        preset: board.preset,
        board_id: board.id,
        policy: agentId,
        config: board.config,
        solved: fsObj.solved,
        status: fsObj.status,
        safe_cells_opened: fsObj.safe_cells_opened,
        safe_cell_total: fsObj.safe_cell_total,
        clear_pct: fsObj.clear_pct,
        mine_cells_total: fsObj.mine_cells_total,
        mines_flagged_exact: fsObj.mines_flagged_exact,
        actions_sha256: ver.actions_sha256,
        state_sha256: ver.state_sha256,
        stats: runOut.stats,
        final_state: fsObj,
        elapsed_ms: elapsedMs,
      },
    };

    fs.writeFileSync(path.join(outDir, filename), JSON.stringify(record, null, 2) + "\n", "utf8");
    results.push({
      file: filename,
      board_id: board.id,
      preset: board.preset,
      rows: board.config.rows,
      cols: board.config.cols,
      minesTotal: board.config.minesTotal,
      maxMinesPerCell: board.config.maxMinesPerCell,
      topology: board.config.topology,
      gridShape: board.config.gridShape,
      seed: board.config.seed,
      policy,
      agent_id: agentId,
      status: fsObj.status,
      solved: fsObj.solved,
      safe_cells_opened: fsObj.safe_cells_opened,
      safe_cell_total: fsObj.safe_cell_total,
      clear_pct: fsObj.clear_pct,
      actions: runOut.actions.length,
      guesses: runOut.stats.guesses,
      csp_moves: runOut.stats.csp_moves || 0,
      subset_deductions: runOut.stats.subset_deductions || 0,
      elapsed_ms: elapsedMs,
      verified_double_run: ver.verified,
      determinism_hash: ver.determinism_hash,
      actions_sha256: ver.actions_sha256,
      state_sha256: ver.state_sha256,
    });
    console.log(
      `[${policy.padEnd(8)}] ${board.id.padEnd(24)} ${fsObj.status.padEnd(7)} ${String(fsObj.safe_cells_opened).padStart(3)}/${String(fsObj.safe_cell_total).padEnd(3)} (${fsObj.clear_pct.toFixed(1).padStart(5)}%) acts=${String(runOut.actions.length).padStart(4)} guesses=${String(runOut.stats.guesses).padStart(2)} ms=${elapsedMs}`
    );
  }
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: UPSTREAM_COMMIT,
  license: UPSTREAM_LICENSE,
  metric_label: METRIC_LABEL,
  verified_at: nowIso,
  total_runs: results.length,
  baseline_wins: results.filter((r) => r.policy === "baseline" && r.solved).length,
  tas_wins: results.filter((r) => r.policy === "tas" && r.solved).length,
  all_double_run_verified: results.every((r) => r.verified_double_run),
  results,
};
fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n", "utf8");
console.log(`\nDONE: ${results.length} runs, baseline_wins=${summary.baseline_wins}/${CURATED_BOARDS.length}, tas_wins=${summary.tas_wins}/${CURATED_BOARDS.length}, all_verified=${summary.all_double_run_verified}`);
