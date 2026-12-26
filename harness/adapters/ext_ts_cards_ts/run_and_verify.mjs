import "./ts_shim.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SCENARIOS } from "./scenarios.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT_RUNS = process.env.OUT_RUNS_DIR || path.join(HERE, "out_runs");
const OUT_SUMMARY = process.env.OUT_SUMMARY_PATH || path.join(HERE, "summary.json");

const { GAME_ID, runMatch } = await import("./adapter.mjs");

const AGENTS = ["baseline_first_legal_v1", "tas_expected_score_v1"];

fs.mkdirSync(OUT_RUNS, { recursive: true });

const results = [];
let allMatched = true;

for (const scenario of SCENARIOS) {
  for (const agentId of AGENTS) {
    const run1 = await runMatch(scenario, agentId);
    const run2 = await runMatch(scenario, agentId);

    const detOk = run1.determinism_hash === run2.determinism_hash;
    const actOk = run1.extra.actions_sha256 === run2.extra.actions_sha256;
    const stOk = run1.extra.state_sha256 === run2.extra.state_sha256;
    const ok = detOk && actOk && stOk;

    if (!ok) {
      allMatched = false;
      console.error(`MISMATCH for ${scenario.level_id} / ${agentId}: det=${detOk} act=${actOk} state=${stOk}`);
    }

    run1.verified_double_run = ok;
    run1.extra.double_run_match = ok;

    const filename = `${GAME_ID}_${scenario.level_id}_${agentId}_seed${scenario.rng_seed}.json`;
    fs.writeFileSync(path.join(OUT_RUNS, filename), JSON.stringify(run1, null, 2) + "\n");

    results.push({
      filename,
      level_id: scenario.level_id,
      rng_seed: scenario.rng_seed,
      agent_id: agentId,
      agent_tier: run1.extra.agent_tier,
      final_score: run1.final_score,
      best_opponent_points: run1.extra.best_opponent_points,
      margin_vs_best_opp: run1.extra.margin_vs_best_opp,
      outcome: run1.extra.outcome,
      solved: run1.solved,
      moves: run1.frames_or_moves,
      rounds: run1.extra.rounds,
      double_run_match: ok,
      determinism_hash: run1.determinism_hash,
      actions_sha256: run1.extra.actions_sha256,
      state_sha256: run1.extra.state_sha256,
      elapsed_sec: run1.extra.elapsed_sec,
    });
  }
}

const summary = {
  game_id: GAME_ID,
  total_runs: results.length,
  all_double_run_match: allMatched,
  baseline_wins: results.filter((r) => r.agent_tier === "baseline" && r.solved).length,
  tas_wins: results.filter((r) => r.agent_tier === "tas" && r.solved).length,
  baseline_avg_score: Number(
    (
      results.filter((r) => r.agent_tier === "baseline").reduce((s, r) => s + r.final_score, 0) /
      SCENARIOS.length
    ).toFixed(2)
  ),
  tas_avg_score: Number(
    (
      results.filter((r) => r.agent_tier === "tas").reduce((s, r) => s + r.final_score, 0) /
      SCENARIOS.length
    ).toFixed(2)
  ),
  results,
};

fs.writeFileSync(OUT_SUMMARY, JSON.stringify(summary, null, 2) + "\n");

console.log(`TOTAL=${summary.total_runs} DOUBLE_RUN_ALL_MATCH=${summary.all_double_run_match}`);
console.log(`BASELINE: wins=${summary.baseline_wins}/${SCENARIOS.length} avg_pts=${summary.baseline_avg_score}`);
console.log(`TAS:      wins=${summary.tas_wins}/${SCENARIOS.length} avg_pts=${summary.tas_avg_score}`);
for (const r of results) {
  console.log(
    `${r.level_id} | ${r.agent_id} | pts=${r.final_score} opp=${r.best_opponent_points} margin=${r.margin_vs_best_opp} | ${r.outcome} solved=${r.solved} | moves=${r.moves} | match=${r.double_run_match} | ${r.determinism_hash.slice(0, 18)}...`
  );
}

if (!allMatched) process.exit(1);
