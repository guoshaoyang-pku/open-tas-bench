/* Run all ext_js_azul_ludometer scenarios x agents, double-run verify determinism, and emit canonical replays + summary.json. */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { GAME_ID, COMMIT_SHA, UPSTREAM_REPO, LICENSE, METRIC_LABEL, playMatch } from "./adapter.mjs";
import { SCENARIOS } from "./scenarios.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT_RUNS_DIR = process.env.OUT_RUNS_DIR || join(HERE, "runs_out");
const OUT_SUMMARY = process.env.OUT_SUMMARY || join(HERE, "summary.json");

const AGENTS = [
  {
    agent_id: "baseline_greedy_v1",
    tier: "baseline",
    type: "baseline",
  },
  {
    agent_id: "tas_alphabeta_v1",
    tier: "tas",
    type: "tas",
    search: { depth: 3, beamRoot: 14, beamInner: 8 },
  },
];

function main() {
  mkdirSync(OUT_RUNS_DIR, { recursive: true });
  const results = [];
  let mismatches = 0;

  for (const scenario of SCENARIOS) {
    for (const agent of AGENTS) {
      const r1 = playMatch(scenario, agent);
      const r2 = playMatch(scenario, agent);

      const match =
        r1.hashes.determinism_hash === r2.hashes.determinism_hash &&
        r1.hashes.actions_sha256 === r2.hashes.actions_sha256 &&
        r1.hashes.state_sha256 === r2.hashes.state_sha256;

      if (!match) {
        mismatches += 1;
        console.error(`DETERMINISM MISMATCH: ${scenario.level_id} / ${agent.agent_id}`);
      }

      const filename = `${GAME_ID}_${scenario.level_id}_${agent.agent_id}_seed${scenario.rng_seed}.json`;
      const outPath = join(OUT_RUNS_DIR, filename);
      writeFileSync(outPath, JSON.stringify(r1.replay, null, 2) + "\n", "utf8");

      const ex = r1.replay.extra;
      results.push({
        filename,
        level_id: scenario.level_id,
        phase: scenario.phase,
        difficulty: scenario.difficulty,
        rng_seed: scenario.rng_seed,
        agent_id: agent.agent_id,
        tier: agent.tier,
        p0_score: ex.p0_score,
        p1_score: ex.p1_score,
        margin: ex.margin,
        outcome: ex.outcome,
        solved: r1.replay.solved,
        extra_solved: ex.solved,
        rounds: ex.rounds,
        p0_moves: ex.p0_moves,
        total_plies: ex.total_plies,
        search_nodes: ex.search_nodes,
        max_depth_seen: ex.max_depth_seen,
        elapsed_sec: ex.elapsed_sec,
        determinism_hash: r1.hashes.determinism_hash,
        actions_sha256: r1.hashes.actions_sha256,
        state_sha256: r1.hashes.state_sha256,
        double_run_match: match,
      });

      console.log(
        `${scenario.level_id.padEnd(24)} ${agent.agent_id.padEnd(20)} ` +
          `P0=${String(ex.p0_score).padStart(3)} P1=${String(ex.p1_score).padStart(3)} ` +
          `margin=${String(ex.margin).padStart(4)} ${ex.outcome.padEnd(4)} ` +
          `solved=${String(r1.replay.solved).padEnd(5)} nodes=${String(ex.search_nodes).padStart(6)} ` +
          `t=${ex.elapsed_sec.toFixed(3)}s det=${match ? "OK" : "FAIL"}`
      );
    }
  }

  const byAgent = {};
  for (const agent of AGENTS) {
    const rows = results.filter((r) => r.agent_id === agent.agent_id);
    const wins = rows.filter((r) => r.outcome === "win").length;
    const draws = rows.filter((r) => r.outcome === "draw").length;
    const losses = rows.filter((r) => r.outcome === "loss").length;
    const avgMargin = rows.reduce((s, r) => s + r.margin, 0) / rows.length;
    byAgent[agent.agent_id] = {
      runs: rows.length,
      wins,
      draws,
      losses,
      solved_count: wins,
      avg_margin: Number(avgMargin.toFixed(2)),
    };
  }

  const summary = {
    game_id: GAME_ID,
    upstream_repo: UPSTREAM_REPO,
    commit_sha: COMMIT_SHA,
    license: LICENSE,
    metric_label: METRIC_LABEL,
    total_runs: results.length,
    determinism_mismatches: mismatches,
    all_double_run_match: mismatches === 0,
    by_agent: byAgent,
    results,
  };

  writeFileSync(OUT_SUMMARY, JSON.stringify(summary, null, 2) + "\n", "utf8");
  console.log(`\nSummary: ${results.length} runs, mismatches=${mismatches}`);
  console.log(JSON.stringify(byAgent, null, 2));
  process.exit(mismatches === 0 ? 0 : 1);
}

main();
