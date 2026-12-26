import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  COMMIT_SHA,
  GAME_ID,
  LICENSE,
  UPSTREAM_REPO,
  replayActions,
  solveBaselineRegionOnly,
  solveTasRippleMrv,
} from './adapter.mjs';
import { SCENARIOS } from './scenarios.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = process.env.OUT_DIR
  ? path.resolve(process.env.OUT_DIR)
  : path.resolve(__dirname, '../../../submissions/runs');
const summaryPath = process.env.SUMMARY_PATH
  ? path.resolve(process.env.SUMMARY_PATH)
  : path.resolve(__dirname, 'summary.json');

fs.mkdirSync(outDir, { recursive: true });

const results = [];
const verifiedAt = new Date().toISOString();

for (const scenario of SCENARIOS) {
  const runs = [
    solveBaselineRegionOnly(scenario),
    solveTasRippleMrv(scenario, { ruleSet: 'lines', maxNodes: 20000 }),
  ];

  for (const run of runs) {
    // Double-run deterministic verification from scratch.
    const r1 = replayActions(scenario, run.actions);
    const r2 = replayActions(scenario, run.actions);

    const doubleRunMatch =
      r1.determinism_hash === r2.determinism_hash &&
      r1.actions_sha256 === r2.actions_sha256 &&
      r1.state_sha256 === r2.state_sha256 &&
      r1.final_score === r2.final_score &&
      r1.solved === r2.solved &&
      r1.final_score === run.final_score &&
      r1.solved === run.solved;

    if (!doubleRunMatch) {
      throw new Error(
        `Double-run mismatch for ${scenario.level_id} / ${run.agent_id}: ` +
          `r1=(score=${r1.final_score}, solved=${r1.solved}, invalid=${r1.invalid_step}) ` +
          `r2=(score=${r2.final_score}, solved=${r2.solved}) ` +
          `run=(score=${run.final_score}, solved=${run.solved})`,
      );
    }

    const budgetExceeded = run.budget_exceeded || (!r1.solved && r1.moves_used >= scenario.move_limit);
    const outcome = r1.solved
      ? 'solved'
      : run.conflict
        ? 'conflict'
        : budgetExceeded
          ? 'budget_exceeded'
          : 'stuck';
    const filename = `${GAME_ID}_${scenario.level_id}_${run.agent_id}_seed${scenario.rng_seed}.json`;

    const payload = {
      schema_version: '1.0',
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: scenario.level_id,
      rng_seed: scenario.rng_seed,
      tick_rate_hz: 60,
      actions: run.actions,
      final_score: r1.final_score,
      frames_or_moves: r1.moves_used,
      metric_label: 'Cells Solved',
      higher_is_better: true,
      solved: r1.solved,
      determinism_hash: r1.determinism_hash,
      agent_id: run.agent_id,
      verified_at: verifiedAt,
      verified_double_run: true,
      notes: `Upstream ${UPSTREAM_REPO} (${LICENSE}, commit ${COMMIT_SHA.slice(0, 12)}). grid=${scenario.n}x${scenario.n}, givens=${scenario.givens.length}, regions=${scenario.region_count}, difficulty=${scenario.difficulty}, rule_set=${run.rule_set}, outcome=${outcome}, solved=${r1.solved}, cells_solved=${r1.final_score}/${r1.total_cells}, moves=${r1.moves_used}, nodes_expanded=${run.nodes_expanded}, backtracks=${run.backtracks}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        license: LICENSE,
        shim: 'none (pure zero-import TypeScript executed under Node v22.24.0 --experimental-strip-types)',
        agent_tier: run.agent_tier,
        n: scenario.n,
        total_cells: r1.total_cells,
        givens_count: scenario.givens.length,
        region_count: scenario.region_count,
        move_limit: scenario.move_limit,
        difficulty: scenario.difficulty,
        source: scenario.source,
        description: scenario.description,
        rule_set: run.rule_set,
        outcome,
        solved: r1.solved,
        budget_exceeded: budgetExceeded,
        nodes_expanded: run.nodes_expanded,
        backtracks: run.backtracks,
        final_state: r1.final_state,
        actions_sha256: r1.actions_sha256,
        state_sha256: r1.state_sha256,
        replay_verified: true,
        double_run_match: doubleRunMatch,
        elapsed_sec: run.elapsed_sec,
      },
    };

    const fullPath = path.join(outDir, filename);
    fs.writeFileSync(fullPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');

    results.push({
      filename,
      level_id: scenario.level_id,
      rng_seed: scenario.rng_seed,
      grid: `${scenario.n}x${scenario.n}`,
      givens: scenario.givens.length,
      regions: scenario.region_count,
      difficulty: scenario.difficulty,
      agent_id: run.agent_id,
      agent_tier: run.agent_tier,
      final_score: r1.final_score,
      total_cells: r1.total_cells,
      moves_used: r1.moves_used,
      solved: r1.solved,
      budget_exceeded: budgetExceeded,
      outcome,
      nodes_expanded: run.nodes_expanded,
      backtracks: run.backtracks,
      elapsed_sec: run.elapsed_sec,
      double_run_match: doubleRunMatch,
      determinism_hash: r1.determinism_hash,
      actions_sha256: r1.actions_sha256,
      state_sha256: r1.state_sha256,
    });
  }
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  license: LICENSE,
  generated_at: verifiedAt,
  total_runs: results.length,
  double_run_passed: results.filter((r) => r.double_run_match).length,
  baseline_solved: results.filter((r) => r.agent_tier === 'baseline' && r.solved).length,
  tas_solved: results.filter((r) => r.agent_tier === 'tas' && r.solved).length,
  results,
};

fs.writeFileSync(summaryPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
console.log(JSON.stringify(summary, null, 2));
