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
  { agent_id: "tas_alphabeta_v1", tier: "tas" },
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
      notes: `Upstream ${UPSTREAM_REPO} (${UPSTREAM_LICENSE}, commit ${UPSTREAM_COMMIT.slice(0, 10)}). Unmodified upstream/engine/engine.ts hosts deterministic 2-player Patchwork tile-ring Sim/Scene (Math.random shimmed + engine w.die()). pool=${scenario.pool_style}, track=${scenario.track_len}, quilt=${scenario.quilt_size}x${scenario.quilt_size}, agent_seat=${scenario.agent_seat}, seed=${scenario.rng_seed}. outcome=${r1.outcome}, solved=${r1.solved}, margin=${r1.final_score} (${r1.agent_score} vs ${r1.opp_score}), plies=${r1.total_plies}, agent_moves=${r1.frames_or_moves}, nodes=${r1.search_nodes}, max_depth=${r1.max_depth_seen}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        license: UPSTREAM_LICENSE,
        upstream_engine_note: "outsidedata/patchwork is a deterministic multiplayer TS engine; this adapter runs a 2-player Patchwork tile-ring Sim/Scene on unmodified upstream/engine/engine.ts.",
        agent_tier: agent.tier,
        pool_style: scenario.pool_style,
        track_len: scenario.track_len,
        quilt_size: scenario.quilt_size,
        bonus_size: scenario.bonus_size,
        ring_size: scenario.ring_size,
        start_buttons: scenario.start_buttons,
        agent_seat: scenario.agent_seat,
        difficulty: scenario.difficulty,
        description: scenario.description,
        outcome: r1.outcome,
        solved: r1.solved,
        agent_score: r1.agent_score,
        opp_score: r1.opp_score,
        margin: r1.final_score,
        agent_buttons: r1.agent_buttons,
        opp_buttons: r1.opp_buttons,
        agent_income: r1.agent_income,
        opp_income: r1.opp_income,
        agent_filled: r1.agent_filled,
        opp_filled: r1.opp_filled,
        agent_patches: r1.agent_patches,
        opp_patches: r1.opp_patches,
        agent_bonus: r1.agent_bonus,
        opp_bonus: r1.opp_bonus,
        total_cells: r1.total_cells,
        tiles_remaining: r1.tiles_remaining,
        total_plies: r1.total_plies,
        agent_moves: r1.frames_or_moves,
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
      pool_style: scenario.pool_style,
      agent_seat: scenario.agent_seat,
      agent_id: agent.agent_id,
      agent_tier: agent.tier,
      outcome: r1.outcome,
      solved: r1.solved,
      final_score: r1.final_score,
      agent_score: r1.agent_score,
      opp_score: r1.opp_score,
      total_plies: r1.total_plies,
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
      `${replayFileName} | outcome=${r1.outcome} solved=${r1.solved} margin=${r1.final_score} (${r1.agent_score}:${r1.opp_score}) plies=${r1.total_plies} nodes=${r1.search_nodes} depth=${r1.max_depth_seen} match=${exactMatch} (${r1.elapsed_sec}s)`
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
  `\nSUMMARY: runs=${rows.length} all_match=${allMatch} baseline_wins=${summary.baseline_wins}/${SCENARIOS.length} tas_wins=${summary.tas_wins}/${SCENARIOS.length}`
);
if (!allMatch) process.exit(1);
