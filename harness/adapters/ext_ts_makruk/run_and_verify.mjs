import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SCENARIOS } from "./scenarios.mjs";
import { runMatch, GAME_ID, COMMIT_SHA, UPSTREAM_REPO, LICENSE } from "./adapter.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = process.env.OUT_DIR || path.join(__dirname, "out_runs");
const SUMMARY_PATH = process.env.SUMMARY_PATH || path.join(__dirname, "summary.json");
const AGENTS = ["baseline_greedy_d1_v1", "tas_alphabeta_id_v1"];

fs.mkdirSync(OUT_DIR, { recursive: true });

const results = [];
let doubleRunFailures = 0;

for (const scenario of SCENARIOS) {
  for (const agentId of AGENTS) {
    const r1 = runMatch(scenario, agentId);
    const r2 = runMatch(scenario, agentId);

    const detMatch = r1.determinism_hash === r2.determinism_hash;
    const actMatch = r1.extra.actions_sha256 === r2.extra.actions_sha256;
    const stateMatch = r1.extra.state_sha256 === r2.extra.state_sha256;
    const exactMatch = detMatch && actMatch && stateMatch;

    if (!exactMatch) {
      doubleRunFailures++;
      console.error(
        `[FAIL] Double-run mismatch for ${scenario.level_id} / ${agentId}: det=${detMatch} act=${actMatch} state=${stateMatch}`
      );
    }

    r1.verified_double_run = exactMatch;
    r1.extra.double_run_match = exactMatch;
    r1.extra.replay_verified = exactMatch;

    const filename = `${GAME_ID}_${scenario.level_id}_${agentId}_seed${scenario.seed}.json`;
    fs.writeFileSync(path.join(OUT_DIR, filename), JSON.stringify(r1, null, 2) + "\n", "utf8");

    console.log(
      `[${exactMatch ? "OK" : "FAIL"}] ${filename} | outcome=${r1.extra.outcome} solved=${r1.solved} score=${r1.final_score} plies=${r1.extra.total_plies} nodes=${r1.extra.search_nodes} t=${r1.extra.elapsed_sec}s det=${r1.determinism_hash.slice(0, 19)}`
    );

    results.push({
      filename,
      level_id: scenario.level_id,
      phase: scenario.phase,
      difficulty: scenario.difficulty,
      agent_side: r1.extra.agent_side,
      agent_id: agentId,
      seed: scenario.seed,
      outcome: r1.extra.outcome,
      result_desc: r1.extra.result_desc,
      solved: r1.solved,
      final_score: r1.final_score,
      total_plies: r1.extra.total_plies,
      agent_moves: r1.extra.agent_moves,
      agent_captures: r1.extra.agent_captures,
      search_nodes: r1.extra.search_nodes,
      max_depth_seen: r1.extra.max_depth_seen,
      elapsed_sec: r1.extra.elapsed_sec,
      double_run_match: exactMatch,
      determinism_hash: r1.determinism_hash,
      actions_sha256: r1.extra.actions_sha256,
      state_sha256: r1.extra.state_sha256,
    });
  }
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  license: LICENSE,
  generated_at: new Date().toISOString(),
  total_runs: results.length,
  double_run_failures: doubleRunFailures,
  all_double_run_pass: doubleRunFailures === 0,
  by_agent: Object.fromEntries(
    AGENTS.map((a) => {
      const sub = results.filter((r) => r.agent_id === a);
      const wins = sub.filter((r) => r.outcome === "win").length;
      const draws = sub.filter((r) => r.outcome === "draw").length;
      const losses = sub.filter((r) => r.outcome === "loss").length;
      const avgScore = Number((sub.reduce((s, r) => s + r.final_score, 0) / sub.length).toFixed(2));
      return [a, { runs: sub.length, wins, draws, losses, avg_score: avgScore }];
    })
  ),
  results,
};

fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + "\n", "utf8");
console.log("=== SUMMARY ===");
console.log(JSON.stringify(summary.by_agent, null, 2));
console.log(`Double-run failures: ${doubleRunFailures}`);

if (doubleRunFailures > 0) {
  process.exit(1);
}
