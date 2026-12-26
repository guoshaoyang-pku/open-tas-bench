import fs from 'node:fs';
import path from 'node:path';
import { SCENARIOS, validateScenarios } from './scenarios.mjs';
import { playMatch, GAME_ID, COMMIT_SHA, UPSTREAM_REPO, LICENSE, OPPONENT_POLICY } from './adapter.mjs';

const outRunsDir = process.env.OUT_RUNS_DIR || path.resolve(process.cwd(), 'out_runs');
const outSummaryPath = process.env.OUT_SUMMARY_PATH || path.resolve(process.cwd(), 'summary.json');
fs.mkdirSync(outRunsDir, { recursive: true });

validateScenarios();

const AGENTS = ['baseline_greedy_nowall_v1', 'tas_alphabeta_wall_v1'];
const rows = [];
let allMatch = true;

for (const sc of SCENARIOS) {
  for (const agentId of AGENTS) {
    const r1 = playMatch(sc, agentId);
    const r2 = playMatch(sc, agentId);

    const detOk = r1.determinism_hash === r2.determinism_hash;
    const actOk = r1.extra.actions_sha256 === r2.extra.actions_sha256;
    const stateOk = r1.extra.state_sha256 === r2.extra.state_sha256;
    const match = detOk && actOk && stateOk;
    if (!match) {
      allMatch = false;
      throw new Error(`DOUBLE-RUN MISMATCH on ${sc.level_id} / ${agentId}`);
    }

    r1.verified_double_run = true;
    r1.extra.double_run_match = true;
    r1.extra.solved = r1.solved;

    const filename = `${GAME_ID}_${sc.level_id}_${agentId}_seed${sc.seed}.json`;
    const filePath = path.join(outRunsDir, filename);
    fs.writeFileSync(filePath, JSON.stringify(r1, null, 2) + '\n', 'utf8');

    rows.push({
      filename,
      level_id: sc.level_id,
      phase: sc.phase,
      difficulty: sc.difficulty,
      agent_side: `P${sc.agent_side}`,
      seed: sc.seed,
      agent_id: agentId,
      outcome: r1.extra.outcome,
      solved: r1.solved,
      final_score: r1.final_score,
      total_plies: r1.extra.total_plies,
      agent_moves: r1.extra.agent_moves,
      walls_placed: r1.extra.walls_placed_agent,
      nodes: r1.extra.search_nodes,
      elapsed_sec: r1.extra.elapsed_sec,
      double_run_match: match,
      determinism_hash: r1.determinism_hash,
      actions_sha256: r1.extra.actions_sha256,
      state_sha256: r1.extra.state_sha256,
    });

    console.log(
      `[OK] ${filename} | ${r1.extra.outcome.toUpperCase()} | solved=${r1.solved} | score=${r1.final_score} | plies=${r1.extra.total_plies} | walls=${r1.extra.walls_placed_agent} | nodes=${r1.extra.search_nodes} | ${r1.extra.elapsed_sec}s | det=${r1.determinism_hash.slice(0, 19)}`
    );
  }
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  license: LICENSE,
  opponent_policy: OPPONENT_POLICY,
  scenarios_count: SCENARIOS.length,
  agents: AGENTS,
  total_runs: rows.length,
  double_run_all_match: allMatch,
  generated_at: new Date().toISOString(),
  runs: rows,
};

fs.writeFileSync(outSummaryPath, JSON.stringify(summary, null, 2) + '\n', 'utf8');
console.log(`\nDONE: ${rows.length} runs, double_run_all_match=${allMatch}`);
