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
  { agent_id: "baseline_greedy_d1_v1", tier: "baseline" },
  { agent_id: "tas_alphabeta_id_v1", tier: "tas" },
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
      notes: `Upstream ${UPSTREAM_REPO} (${UPSTREAM_LICENSE}, commit ${UPSTREAM_COMMIT.slice(0, 10)}). Ruleset=${scenario.ruleset}, agent_side=${scenario.agent_side}, phase=${scenario.phase}, difficulty=${scenario.difficulty}, seed=${scenario.rng_seed}. outcome=${r1.outcome} (${r1.result_desc}), solved=${r1.solved}, score=${r1.final_score}, plies=${r1.total_plies}, agent_moves=${r1.frames_or_moves}, captures=${r1.agent_captures}, nodes=${r1.search_nodes}, max_depth=${r1.max_depth_seen}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        license: UPSTREAM_LICENSE,
        agent_tier: agent.tier,
        ruleset: scenario.ruleset,
        board_preset: scenario.board_preset,
        agent_side: scenario.agent_side,
        starting_side: scenario.starting_side,
        phase: scenario.phase,
        difficulty: scenario.difficulty,
        description: scenario.description,
        outcome: r1.outcome,
        result_desc: r1.result_desc,
        solved: r1.solved,
        total_plies: r1.total_plies,
        agent_moves: r1.frames_or_moves,
        agent_captures: r1.agent_captures,
        attackers_left: r1.attackers_left,
        defenders_left: r1.defenders_left,
        king_pos: r1.king_pos,
        material_margin: r1.material_margin,
        final_board: r1.final_board,
        search_nodes: r1.search_nodes,
        max_depth_seen: r1.max_depth_seen,
        opponent_policy: `opp_ab_d${scenario.opp_depth}_v1 (node_budget=${scenario.opp_node_budget})`,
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
      ruleset: scenario.ruleset,
      agent_side: scenario.agent_side,
      phase: scenario.phase,
      agent_id: agent.agent_id,
      agent_tier: agent.tier,
      outcome: r1.outcome,
      solved: r1.solved,
      final_score: r1.final_score,
      total_plies: r1.total_plies,
      agent_moves: r1.frames_or_moves,
      agent_captures: r1.agent_captures,
      search_nodes: r1.search_nodes,
      max_depth_seen: r1.max_depth_seen,
      determinism_hash: r1.determinism_hash,
      actions_sha256: r1.actions_sha256,
      state_sha256: r1.state_sha256,
      double_run_match: exactMatch,
      elapsed_sec: r1.elapsed_sec,
    });

    console.log(
      `${replayFileName} | outcome=${r1.outcome} solved=${r1.solved} score=${r1.final_score} plies=${r1.total_plies} nodes=${r1.search_nodes} depth=${r1.max_depth_seen} match=${exactMatch} (${r1.elapsed_sec}s)`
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
  rows,
};

fs.writeFileSync(outSummaryPath, JSON.stringify(summary, null, 2) + "\n");
console.log(
  `\nSUMMARY: runs=${rows.length} all_match=${allMatch} baseline_wins=${summary.baseline_wins}/8 tas_wins=${summary.tas_wins}/8`
);
if (!allMatch) process.exit(1);
