import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import {
  SCENARIOS,
  UPSTREAM_REPO,
  UPSTREAM_URL,
  COMMIT_SHA,
  LICENSE,
  GAME_ID,
} from './scenarios.mjs';
import { HeadlessMinesweeper, sha256Hex } from './engine.mjs';
import { runBaselineSolver, runTasCspBacktrackSolver } from './solver.mjs';

const AGENTS = [
  { id: 'baseline_single_cell', run: runBaselineSolver },
  { id: 'tas_csp_backtrack', run: runTasCspBacktrackSolver },
];

function executeOnce(scenario, agent) {
  const t0 = performance.now();
  const game = new HeadlessMinesweeper(scenario);
  const stats = agent.run(game);
  const elapsedMs = Math.round((performance.now() - t0) * 100) / 100;
  const snap = game.snapshot();

  const actionsSha = sha256Hex(JSON.stringify(game.actions));
  const stateSha = sha256Hex(JSON.stringify(snap));
  const detHash = sha256Hex(
    JSON.stringify({
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      board_id: scenario.id,
      rng_seed: scenario.seed,
      agent_id: agent.id,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
    })
  );

  return {
    actions: game.actions,
    snap,
    stats,
    elapsedMs,
    actionsSha,
    stateSha,
    detHash,
  };
}

function main() {
  const outArg = process.argv.indexOf('--out-dir');
  const outDir =
    outArg !== -1 && process.argv[outArg + 1]
      ? path.resolve(process.argv[outArg + 1])
      : path.resolve(process.cwd(), 'submissions/runs');
  fs.mkdirSync(outDir, { recursive: true });

  const results = [];
  let allDeterministic = true;

  for (const scenario of SCENARIOS) {
    for (const agent of AGENTS) {
      const run1 = executeOnce(scenario, agent);
      const run2 = executeOnce(scenario, agent);

      const detOk =
        run1.detHash === run2.detHash &&
        run1.actionsSha === run2.actionsSha &&
        run1.stateSha === run2.stateSha;
      if (!detOk) {
        allDeterministic = false;
        throw new Error(
          `Determinism mismatch on ${scenario.id} (${agent.id}): ` +
            `${run1.detHash} vs ${run2.detHash}`
        );
      }

      const solved = Boolean(run1.snap.solved);
      const filename = `${GAME_ID}_${scenario.id}_${agent.id}.json`;
      const levelId = `${scenario.id}_${agent.id}`;
      const record = {
        schema_version: '1.0',
        game_id: GAME_ID,
        commit_sha: COMMIT_SHA,
        level_id: levelId,
        rng_seed: scenario.seed,
        tick_rate_hz: 1,
        actions: run1.actions,
        final_score: run1.snap.safe_cells_opened,
        frames_or_moves: run1.actions.length,
        metric_label: 'safe_cells_opened (higher_is_better)',
        higher_is_better: true,
        solved,
        determinism_hash: run1.detHash,
        agent_id: agent.id,
        verified_at: new Date().toISOString(),
        verified_double_run: true,
        notes:
          `${UPSTREAM_REPO} ${scenario.tier} (${scenario.rows}x${scenario.cols}, mines=${scenario.mines}, seed=${scenario.seed}) ` +
          `agent=${agent.id}: ${run1.snap.status} ${run1.snap.safe_cells_opened}/${run1.snap.safe_cell_total} ` +
          `(${run1.snap.clear_pct}%), actions=${run1.actions.length}, guesses=${run1.stats.guesses}.`,
        extra: {
          upstream_repo: UPSTREAM_REPO,
          upstream_url: UPSTREAM_URL,
          license: LICENSE,
          board_id: scenario.id,
          tier: scenario.tier,
          config: {
            rows: scenario.rows,
            cols: scenario.cols,
            mines: scenario.mines,
            seed: scenario.seed,
            first_click: scenario.firstClick,
          },
          solved,
          status: run1.snap.status,
          safe_cells_opened: run1.snap.safe_cells_opened,
          safe_cell_total: run1.snap.safe_cell_total,
          clear_pct: run1.snap.clear_pct,
          mine_cells_total: run1.snap.mine_cells_total,
          mines_flagged_exact: run1.snap.mines_flagged_exact,
          flags_placed: run1.snap.flags_placed,
          exploded_pos: run1.snap.exploded_pos,
          board_digest_sha256: run1.snap.board_digest_sha256,
          actions_sha256: run1.actionsSha,
          state_sha256: run1.stateSha,
          stats: run1.stats,
          elapsed_ms: run1.elapsedMs,
        },
      };

      fs.writeFileSync(path.join(outDir, filename), JSON.stringify(record, null, 2) + '\n');
      results.push({
        filename,
        board: scenario.id,
        tier: scenario.tier,
        size: `${scenario.rows}x${scenario.cols}`,
        mines: scenario.mines,
        seed: scenario.seed,
        agent: agent.id,
        status: run1.snap.status,
        solved,
        safe: `${run1.snap.safe_cells_opened}/${run1.snap.safe_cell_total}`,
        clear_pct: run1.snap.clear_pct,
        actions: run1.actions.length,
        guesses: run1.stats.guesses,
        upstream_csp: run1.stats.upstream_csp_safe + run1.stats.upstream_csp_flags,
        subset: run1.stats.subset_deductions,
        exact_csp: run1.stats.exact_csp_safe + run1.stats.exact_csp_flags,
        backtrack_nodes: run1.stats.backtrack_nodes,
        det_ok: detOk,
        determinism_hash: run1.detHash,
        actions_sha256: run1.actionsSha,
        state_sha256: run1.stateSha,
        elapsed_ms: run1.elapsedMs,
      });
    }
  }

  console.log(JSON.stringify({ all_deterministic: allDeterministic, total_runs: results.length, results }, null, 2));
}

main();
