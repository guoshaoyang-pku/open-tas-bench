import "./ts_shim.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");
const RUNS_DIR = path.join(REPO_ROOT, "submissions", "runs");
const GAME_ID = "ext_ts_zoliqua_invaders";
const COMMIT_SHA = "747c273593801ff0393aa41c9cf1af5a383500ab";

const { SCENARIOS } = await import("./scenarios.mjs");
const { makeBaselineSweepPolicy, makeTasAutopilotPolicy, runEpisode } = await import("./adapter.mjs");

const POLICIES = [
  { agent_id: "baseline_sweep_fire_v1", factory: makeBaselineSweepPolicy },
  { agent_id: "tas_autopilot_dodge_v1", factory: makeTasAutopilotPolicy },
];

fs.mkdirSync(RUNS_DIR, { recursive: true });

const results = [];
let allDoubleRunMatched = true;

for (const scenario of SCENARIOS) {
  for (const pol of POLICIES) {
    const run1 = runEpisode(scenario, pol.factory);
    const run2 = runEpisode(scenario, pol.factory);

    const detMatch = run1.determinism_hash === run2.determinism_hash;
    const actMatch = run1.actions_sha256 === run2.actions_sha256;
    const stateMatch = run1.state_sha256 === run2.state_sha256;
    const verified = detMatch && actMatch && stateMatch;
    if (!verified) allDoubleRunMatched = false;

    const filename = `${GAME_ID}_${scenario.level_id}_${pol.agent_id}_seed${scenario.seed}.json`;
    const filepath = path.join(RUNS_DIR, filename);

    const record = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: scenario.level_id,
      rng_seed: scenario.seed,
      tick_rate_hz: 60,
      actions: run1.actions,
      final_score: run1.score,
      frames_or_moves: run1.ticks,
      metric_label: "Score (pts)",
      higher_is_better: true,
      solved: run1.solved,
      determinism_hash: run1.determinism_hash,
      agent_id: pol.agent_id,
      verified_at: new Date().toISOString(),
      verified_double_run: verified,
      notes: `Upstream https://github.com/ZoliQua/Space-Invaders-Game (MIT, commit ${COMMIT_SHA.slice(0, 12)}). wave=${scenario.wave}, outcome=${run1.outcome}, solved=${run1.solved}, score=${run1.score}, ticks=${run1.ticks}, aliens=${run1.aliens_cleared}/${run1.initial_alive}, lives=${run1.lives_left}.`,
      extra: {
        solved: run1.solved,
        wave: scenario.wave,
        outcome: run1.outcome,
        ticks: run1.ticks,
        initial_alive: run1.initial_alive,
        aliens_cleared: run1.aliens_cleared,
        remaining_alive: run1.remaining_alive,
        lives_left: run1.lives_left,
        shots_fired: run1.shots_fired,
        wave_cleared: run1.wave_cleared,
        actions_sha256: run1.actions_sha256,
        state_sha256: run1.state_sha256,
        double_run_match: {
          determinism_hash: detMatch,
          actions_sha256: actMatch,
          state_sha256: stateMatch,
        },
      },
    };

    fs.writeFileSync(filepath, JSON.stringify(record, null, 2) + "\n", "utf8");

    results.push({
      level_id: scenario.level_id,
      wave: scenario.wave,
      agent_id: pol.agent_id,
      seed: scenario.seed,
      filename,
      outcome: run1.outcome,
      solved: run1.solved,
      score: run1.score,
      ticks: run1.ticks,
      aliens_cleared: run1.aliens_cleared,
      initial_alive: run1.initial_alive,
      lives_left: run1.lives_left,
      shots_fired: run1.shots_fired,
      determinism_hash: run1.determinism_hash,
      actions_sha256: run1.actions_sha256,
      state_sha256: run1.state_sha256,
      verified_double_run: verified,
    });

    console.log(
      `[${verified ? "OK" : "MISMATCH"}] ${scenario.level_id} | ${pol.agent_id} | ${run1.outcome} | solved=${run1.solved} | score=${run1.score} | ticks=${run1.ticks} | aliens=${run1.aliens_cleared}/${run1.initial_alive} | lives=${run1.lives_left} | ${run1.determinism_hash.slice(0, 18)}...`
    );
  }
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: "https://github.com/ZoliQua/Space-Invaders-Game",
  commit_sha: COMMIT_SHA,
  license: "MIT",
  node_version: process.version,
  generated_at: new Date().toISOString(),
  total_runs: results.length,
  all_double_run_matched: allDoubleRunMatched,
  results,
};

fs.writeFileSync(path.join(__dirname, "summary.json"), JSON.stringify(summary, null, 2) + "\n", "utf8");

if (!allDoubleRunMatched) {
  console.error("ERROR: One or more double-run checks failed!");
  process.exit(1);
}
console.log(`\nDONE: ${results.length} replays verified with 100% double-run match.`);
