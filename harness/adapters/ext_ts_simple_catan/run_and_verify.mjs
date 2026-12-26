import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  GAME_ID,
  METRIC_LABEL,
  UPSTREAM_COMMIT,
  UPSTREAM_LICENSE,
  UPSTREAM_REPO,
  runMatch,
} from "./adapter.mjs";
import { SCENARIOS } from "./scenarios.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outRunsDir = process.env.OUT_RUNS_DIR || path.resolve(__dirname, "../../../submissions/runs");
const outSummaryPath = process.env.OUT_SUMMARY_PATH || path.join(__dirname, "summary.json");

fs.mkdirSync(outRunsDir, { recursive: true });

const AGENTS = [
  { agent_id: "baseline_greedy_v1", tier: "baseline" },
  { agent_id: "tas_ev_lookahead_v1", tier: "tas" },
];

const rows = [];
const nowIso = new Date().toISOString();
let allMatch = true;

for (const scenario of SCENARIOS) {
  for (const agent of AGENTS) {
    const r1 = runMatch(scenario, agent.agent_id);
    const r2 = runMatch(scenario, agent.agent_id);

    const exactMatch =
      r1.determinism_hash === r2.determinism_hash &&
      r1.actions_sha256 === r2.actions_sha256 &&
      r1.state_sha256 === r2.state_sha256 &&
      r1.final_score === r2.final_score &&
      r1.solved === r2.solved;

    if (!exactMatch) {
      allMatch = false;
      console.error(`DETERMINISM MISMATCH on ${scenario.level_id} / ${agent.agent_id}`);
    }

    const replayFileName = `${GAME_ID}_${scenario.level_id}_${agent.agent_id}_seed${scenario.rng_seed}.json`;
    const replay = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: UPSTREAM_COMMIT,
      level_id: scenario.level_id,
      rng_seed: scenario.rng_seed,
      tick_rate_hz: 60,
      actions: r1.actions,
      final_score: r1.final_score,
      frames_or_moves: r1.frames_or_moves,
      metric_label: METRIC_LABEL,
      higher_is_better: true,
      solved: r1.solved,
      determinism_hash: r1.determinism_hash,
      agent_id: agent.agent_id,
      verified_at: nowIso,
      verified_double_run: exactMatch,
      notes: `Upstream ${UPSTREAM_REPO} (${UPSTREAM_LICENSE}, commit ${UPSTREAM_COMMIT.slice(0, 10)}). Unmodified src/model/ + src/utils/random.ts via Node v22 strip-types hook. players=${scenario.player_count}, seat=${scenario.agent_seat} (${r1.agent_color}), board_seed=${scenario.board_seed}, difficulty=${scenario.difficulty}. outcome=${r1.outcome}, winner=${r1.winner}, solved=${r1.solved}, score=${r1.final_score}, vp=${r1.agent_vp} vs best_opp=${r1.best_opp_vp}, pips=${r1.agent_pips} vs ${r1.best_opp_pips}, turns=${r1.total_turns}, actions=${r1.total_actions}, agent_moves=${r1.frames_or_moves}, nodes=${r1.search_nodes}, max_depth=${r1.max_depth_seen}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        license: UPSTREAM_LICENSE,
        agent_tier: agent.tier,
        player_count: scenario.player_count,
        board_seed: scenario.board_seed,
        agent_seat: scenario.agent_seat,
        agent_color: r1.agent_color,
        max_turns: scenario.max_turns,
        difficulty: scenario.difficulty,
        description: scenario.description,
        outcome: r1.outcome,
        winner: r1.winner,
        solved: r1.solved,
        agent_vp: r1.agent_vp,
        best_opp_vp: r1.best_opp_vp,
        vp_margin: r1.vp_margin,
        agent_pips: r1.agent_pips,
        best_opp_pips: r1.best_opp_pips,
        prod_margin: r1.prod_margin,
        agent_roads: r1.agent_roads,
        agent_settlements: r1.agent_settlements,
        agent_cities: r1.agent_cities,
        agent_longest_road: r1.agent_longest_road,
        longest_road_holder: r1.longest_road_holder,
        total_turns: r1.total_turns,
        total_actions: r1.total_actions,
        agent_moves: r1.frames_or_moves,
        search_nodes: r1.search_nodes,
        max_depth_seen: r1.max_depth_seen,
        final_state_summary: r1.final_state_summary,
        opponent_policy: "opp_balanced_v1 (deterministic pip+diversity+smart-trade)",
        actions_sha256: r1.actions_sha256,
        state_sha256: r1.state_sha256,
        replay_verified: exactMatch,
        double_run_match: exactMatch,
        elapsed_sec: r1.elapsed_sec,
      },
    };

    fs.writeFileSync(path.join(outRunsDir, replayFileName), JSON.stringify(replay, null, 2) + "\n");

    rows.push({
      replay_file: replayFileName,
      level_id: scenario.level_id,
      player_count: scenario.player_count,
      agent_seat: scenario.agent_seat,
      agent_color: r1.agent_color,
      agent_id: agent.agent_id,
      agent_tier: agent.tier,
      outcome: r1.outcome,
      winner: r1.winner,
      solved: r1.solved,
      final_score: r1.final_score,
      agent_vp: r1.agent_vp,
      best_opp_vp: r1.best_opp_vp,
      vp_margin: r1.vp_margin,
      agent_pips: r1.agent_pips,
      best_opp_pips: r1.best_opp_pips,
      total_turns: r1.total_turns,
      total_actions: r1.total_actions,
      agent_moves: r1.frames_or_moves,
      search_nodes: r1.search_nodes,
      max_depth_seen: r1.max_depth_seen,
      determinism_hash: r1.determinism_hash,
      actions_sha256: r1.actions_sha256,
      state_sha256: r1.state_sha256,
      double_run_match: exactMatch,
      elapsed_sec: r1.elapsed_sec,
    });

    console.log(
      `${replayFileName} | outcome=${r1.outcome} solved=${r1.solved} vp=${r1.agent_vp}:${r1.best_opp_vp} pips=${r1.agent_pips}:${r1.best_opp_pips} turns=${r1.total_turns} score=${r1.final_score} nodes=${r1.search_nodes} depth=${r1.max_depth_seen} match=${exactMatch} (${r1.elapsed_sec}s)`
    );
  }
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: UPSTREAM_COMMIT,
  license: UPSTREAM_LICENSE,
  generated_at: nowIso,
  node_version: process.version,
  all_double_run_match: allMatch,
  total_runs: rows.length,
  baseline_wins: rows.filter((r) => r.agent_tier === "baseline" && r.solved).length,
  tas_wins: rows.filter((r) => r.agent_tier === "tas" && r.solved).length,
  baseline_draws: rows.filter((r) => r.agent_tier === "baseline" && r.outcome === "draw").length,
  tas_draws: rows.filter((r) => r.agent_tier === "tas" && r.outcome === "draw").length,
  rows,
};

fs.writeFileSync(outSummaryPath, JSON.stringify(summary, null, 2) + "\n");
console.log(
  `\nSUMMARY: runs=${rows.length} all_match=${allMatch} baseline_wins=${summary.baseline_wins}/${SCENARIOS.length} tas_wins=${summary.tas_wins}/${SCENARIOS.length} baseline_draws=${summary.baseline_draws} tas_draws=${summary.tas_draws}`
);
if (!allMatch) process.exit(1);
