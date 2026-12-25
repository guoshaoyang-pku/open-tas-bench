import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  COMMIT_SHA,
  UPSTREAM_REPO,
  UPSTREAM_LICENSE,
  TICK_RATE_HZ,
  CAMPAIGN_LEVELS,
  verifyDoubleRun,
  validateLevel,
} from "./adapter.mjs";
import {
  solveBaselineGreedyDirect,
  solveBaselineRuleBlind,
  solveTasRuleAwareAStar,
} from "./solver.mjs";

const OUT_DIR = process.argv[2] || path.resolve("./runs");
fs.mkdirSync(OUT_DIR, { recursive: true });

const VERIFIED_AT = new Date().toISOString();
const results = [];
let allVerified = true;

for (const level of CAMPAIGN_LEVELS) {
  const upstreamVal = validateLevel(level);
  const runs = [
    solveBaselineGreedyDirect(level),
    solveBaselineRuleBlind(level),
    solveTasRuleAwareAStar(level),
  ];

  const levelSummary = {
    level_id: level.id,
    level_name: level.name,
    width: level.width,
    height: level.height,
    rng_seed: level.seed,
    rules_count: level.rules.length,
    upstream_bfs_optimal_moves: upstreamVal.solutionLength,
    upstream_bfs_states_explored: upstreamVal.statesExplored,
    solvers: {},
  };

  for (const sol of runs) {
    const dbl = verifyDoubleRun(level, sol.actions);
    if (!dbl.verified) allVerified = false;

    const r = dbl.run1;
    const fileName = `${GAME_ID}_${level.id}_${sol.agent_id}_seed${level.seed}.json`;
    const filePath = path.join(OUT_DIR, fileName);

    const replayJson = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: level.id,
      rng_seed: level.seed,
      tick_rate_hz: TICK_RATE_HZ,
      actions: r.actions,
      final_score: r.frames_or_moves,
      frames_or_moves: r.frames_or_moves,
      metric_label: "Actions",
      higher_is_better: false,
      determinism_hash: r.determinism_hash,
      agent_id: sol.agent_id,
      verified_at: VERIFIED_AT,
      verified_double_run: dbl.verified,
      notes: `RuleShift ${level.id} (${level.name}, ${level.width}x${level.height}, seed=${level.seed}) solved by ${sol.agent_id}: outcome=${r.outcome}, moves=${r.moves}, respawns=${r.respawns}, deaths=${r.deaths}, total_actions=${r.frames_or_moves}, states_explored=${sol.states_explored}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        upstream_license: UPSTREAM_LICENSE,
        agent_tier: sol.agent_tier,
        level_name: level.name,
        solved: r.cleared,
        outcome: r.outcome,
        moves: r.moves,
        respawns: r.respawns,
        deaths: r.deaths,
        events_count: r.events_count,
        states_explored: sol.states_explored,
        upstream_bfs_optimal_moves: upstreamVal.solutionLength,
        upstream_replay_ok: r.upstream_replay_ok,
        virtual_clock_step_ms: 100,
        actions_sha256: r.actions_sha256,
        double_run_hash_match: dbl.run1.determinism_hash === dbl.run2.determinism_hash,
        double_run_actions_sha_match: dbl.run1.actions_sha256 === dbl.run2.actions_sha256,
      },
    };

    fs.writeFileSync(filePath, JSON.stringify(replayJson, null, 2) + "\n", "utf8");

    levelSummary.solvers[sol.agent_id] = {
      solved: r.cleared,
      outcome: r.outcome,
      moves: r.moves,
      respawns: r.respawns,
      deaths: r.deaths,
      total_actions: r.frames_or_moves,
      events_count: r.events_count,
      states_explored: sol.states_explored,
      verified_double_run: dbl.verified,
      upstream_replay_ok: r.upstream_replay_ok,
      determinism_hash: r.determinism_hash,
      actions_sha256: r.actions_sha256,
      actions: r.actions,
      file: fileName,
    };
  }

  const tas = levelSummary.solvers.tas_rule_aware_astar;
  const bGreedy = levelSummary.solvers.baseline_greedy_direct;
  const bSafe = levelSummary.solvers.baseline_rule_blind;
  levelSummary.delta_vs_greedy_direct = {
    actions_saved: bGreedy.solved ? bGreedy.total_actions - tas.total_actions : null,
    moves_saved: bGreedy.solved ? bGreedy.moves - tas.moves : null,
    deaths_avoided: bGreedy.solved ? bGreedy.deaths - tas.deaths : null,
  };
  levelSummary.delta_vs_rule_blind = {
    actions_saved: bSafe.solved ? bSafe.total_actions - tas.total_actions : null,
    moves_saved: bSafe.solved ? bSafe.moves - tas.moves : null,
    deaths_avoided: bSafe.solved ? bSafe.deaths - tas.deaths : null,
  };

  results.push(levelSummary);
}

const summary = {
  game_id: GAME_ID,
  commit_sha: COMMIT_SHA,
  upstream_repo: UPSTREAM_REPO,
  upstream_license: UPSTREAM_LICENSE,
  tick_rate_hz: TICK_RATE_HZ,
  verified_at: VERIFIED_AT,
  all_double_run_verified: allVerified,
  levels: results,
};

const summaryPath = path.resolve(path.dirname(OUT_DIR), "summary.json");
fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n", "utf8");
console.log(JSON.stringify(summary, null, 2));
if (!allVerified) process.exit(1);
