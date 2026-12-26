import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GAME_ID, POLICIES, SCENARIOS, UPSTREAM_COMMIT_SHA, UPSTREAM_LICENSE, UPSTREAM_REPO } from "./scenarios.mjs";
import { runMatch } from "./adapter.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = process.env.OUT_DIR || path.join(__dirname, "out_runs");
fs.mkdirSync(outDir, { recursive: true });

const results = [];
let allMatch = true;

for (const scenario of SCENARIOS) {
  for (const policy of POLICIES) {
    const run1 = runMatch(scenario, policy);
    const run2 = runMatch(scenario, policy);

    const detMatch = run1.determinism_hash === run2.determinism_hash;
    const actMatch = run1.extra.actions_sha256 === run2.extra.actions_sha256;
    const stateMatch = run1.extra.state_sha256 === run2.extra.state_sha256;
    const ok = detMatch && actMatch && stateMatch;

    if (!ok) {
      allMatch = false;
      console.error(`MISMATCH for ${scenario.level_id} / ${policy.agent_id}`, { detMatch, actMatch, stateMatch });
    }

    run1.verified_double_run = ok;
    run1.extra.replay_verified = ok;
    run1.extra.double_run_match = ok;
    run1.extra.solved = run1.solved;

    // Sanity assertions
    for (const h of [run1.determinism_hash, run1.extra.actions_sha256, run1.extra.state_sha256]) {
      if (typeof h !== "string" || !h.startsWith("sha256:")) {
        throw new Error(`Invalid hash format: ${h}`);
      }
    }
    if (!run1.metric_label || run1.metric_label.trim() === "") {
      throw new Error("metric_label must be non-empty");
    }

    const filename = `${GAME_ID}_${scenario.level_id}_${policy.agent_id}_seed${scenario.rng_seed}.json`;
    fs.writeFileSync(path.join(outDir, filename), JSON.stringify(run1, null, 2) + "\n", "utf8");

    results.push({
      filename,
      level_id: scenario.level_id,
      rng_seed: scenario.rng_seed,
      agent_id: policy.agent_id,
      tier: policy.tier,
      outcome: run1.extra.outcome,
      solved: run1.solved,
      p0_score: run1.extra.p0_score,
      p1_score: run1.extra.p1_score,
      score_margin: run1.extra.score_margin,
      rounds_played: run1.extra.rounds_played,
      moves: run1.frames_or_moves,
      p0_bonuses: {
        rows: run1.extra.p0_completed_rows,
        cols: run1.extra.p0_completed_cols,
        colors: run1.extra.p0_completed_colors,
      },
      determinism_hash: run1.determinism_hash,
      actions_sha256: run1.extra.actions_sha256,
      state_sha256: run1.extra.state_sha256,
      double_run_match: ok,
      elapsed_sec: run1.extra.elapsed_sec,
    });
  }
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: UPSTREAM_COMMIT_SHA,
  license: UPSTREAM_LICENSE,
  opponent_id: "opponent_balanced_v1",
  total_runs: results.length,
  double_run_all_match: allMatch,
  generated_at: new Date().toISOString(),
  runs: results,
};

fs.writeFileSync(path.join(__dirname, "summary.json"), JSON.stringify(summary, null, 2) + "\n", "utf8");

console.log(JSON.stringify({
  total_runs: results.length,
  double_run_all_match: allMatch,
  baseline_wins: results.filter((r) => r.tier === "baseline" && r.solved).length,
  baseline_draws: results.filter((r) => r.tier === "baseline" && r.outcome === "draw").length,
  baseline_losses: results.filter((r) => r.tier === "baseline" && r.outcome === "loss").length,
  tas_wins: results.filter((r) => r.tier === "tas" && r.solved).length,
  tas_draws: results.filter((r) => r.tier === "tas" && r.outcome === "draw").length,
  tas_losses: results.filter((r) => r.tier === "tas" && r.outcome === "loss").length,
}, null, 2));

if (!allMatch) process.exit(1);
