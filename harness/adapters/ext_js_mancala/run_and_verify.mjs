import fs from 'node:fs';
import path from 'node:path';
import { SCENARIOS } from './scenarios.mjs';
import {
  AGENTS,
  GAME_ID,
  METRIC_LABEL,
  OPPONENT_CONFIG,
  UPSTREAM_COMMIT,
  UPSTREAM_REPO,
  playEpisode,
} from './adapter.mjs';

const OUT_DIR = process.env.MANCALA_RUNS_DIR || path.resolve(import.meta.dirname, '../runs');
fs.mkdirSync(OUT_DIR, { recursive: true });

const agentIds = Object.keys(AGENTS);
const summaryRows = [];
let allDet = true;

for (const sc of SCENARIOS) {
  for (const agentId of agentIds) {
    const r1 = playEpisode(sc, agentId);
    const r2 = playEpisode(sc, agentId);

    const detMatch =
      r1.determinism_hash === r2.determinism_hash &&
      r1.actions_sha256 === r2.actions_sha256 &&
      r1.state_sha256 === r2.state_sha256 &&
      r1.margin === r2.margin &&
      r1.p1Moves.length === r2.p1Moves.length &&
      r1.solved === r2.solved &&
      r1.totalNodes === r2.totalNodes;

    if (!detMatch) {
      allDet = false;
      console.error(`DETERMINISM MISMATCH: ${sc.level_id} / ${agentId}`, {
        h1: r1.determinism_hash,
        h2: r2.determinism_hash,
        n1: r1.totalNodes,
        n2: r2.totalNodes,
      });
    }

    const replayFilename = `${GAME_ID}_${sc.level_id}_${agentId}_seed${sc.seed}.json`;
    const record = {
      schema_version: '1.0',
      game_id: GAME_ID,
      commit_sha: UPSTREAM_COMMIT,
      level_id: sc.level_id,
      rng_seed: sc.seed,
      tick_rate_hz: 60,
      actions: r1.actions,
      final_score: r1.margin,
      frames_or_moves: r1.p1Moves.length,
      metric_label: METRIC_LABEL,
      higher_is_better: true,
      determinism_hash: r1.determinism_hash,
      agent_id: agentId,
      verified_at: new Date().toISOString(),
      verified_double_run: detMatch,
      notes: `Upstream ${UPSTREAM_REPO} (MIT, commit ${UPSTREAM_COMMIT.slice(0, 10)}). Phase=${sc.phase}, difficulty=${sc.difficulty}, seed=${sc.seed}. P1=${r1.p1Store} vs P2=${r1.p2Store} (margin=${r1.margin}, outcome=${r1.outcome}, solved=${r1.solved}), p1_moves=${r1.p1Moves.length}, plies=${r1.totalPlies}, nodes=${r1.totalNodes}, max_depth=${r1.maxDepthSeen}, exact_moves=${r1.exactMoves}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        license: 'MIT',
        agent_tier: r1.agent_tier,
        phase: sc.phase,
        difficulty: sc.difficulty,
        description: sc.description,
        initial_pits: sc.pits,
        final_pits: r1.finalPits,
        p1_store: r1.p1Store,
        p2_store: r1.p2Store,
        margin: r1.margin,
        winner: r1.winner,
        outcome: r1.outcome,
        solved: r1.solved,
        p1_moves: r1.p1Moves.length,
        total_plies: r1.totalPlies,
        p1_captures: r1.p1Captures,
        p1_extra_turns: r1.p1ExtraTurns,
        total_sow_frames: r1.totalSowFrames,
        search_nodes: r1.totalNodes,
        max_depth_seen: r1.maxDepthSeen,
        exact_moves: r1.exactMoves,
        opponent_policy: `engine.ts alpha-beta depth=${OPPONENT_CONFIG.maxDepth} maxNodes=${OPPONENT_CONFIG.maxNodes}`,
        actions_sha256: r1.actions_sha256,
        state_sha256: r1.state_sha256,
        replay_verified: detMatch,
        double_run_match: detMatch,
        elapsed_sec: r1.elapsed_sec,
      },
    };

    fs.writeFileSync(path.join(OUT_DIR, replayFilename), JSON.stringify(record, null, 2) + '\n');

    summaryRows.push({
      replay_file: replayFilename,
      level_id: sc.level_id,
      phase: sc.phase,
      difficulty: sc.difficulty,
      seed: sc.seed,
      agent_id: agentId,
      p1_store: r1.p1Store,
      p2_store: r1.p2Store,
      margin: r1.margin,
      outcome: r1.outcome,
      solved: r1.solved,
      p1_moves: r1.p1Moves.length,
      total_plies: r1.totalPlies,
      search_nodes: r1.totalNodes,
      max_depth_seen: r1.maxDepthSeen,
      exact_moves: r1.exactMoves,
      double_run_match: detMatch,
      determinism_hash: r1.determinism_hash,
      actions_sha256: r1.actions_sha256,
      state_sha256: r1.state_sha256,
      elapsed_sec: r1.elapsed_sec,
    });
  }
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: UPSTREAM_COMMIT,
  license: 'MIT',
  metric_label: METRIC_LABEL,
  all_double_run_match: allDet,
  total_runs: summaryRows.length,
  rows: summaryRows,
};
fs.writeFileSync(path.resolve(import.meta.dirname, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');

console.log(JSON.stringify({ allDet, total_runs: summaryRows.length }));
for (const row of summaryRows) {
  console.log(
    `${row.level_id.padEnd(26)} | ${row.agent_id.padEnd(22)} | ${String(row.p1_store).padStart(2)}-${String(row.p2_store).padEnd(2)} (${String(row.margin).padStart(3)}) | ${row.outcome.padEnd(4)} | solved=${String(row.solved).padEnd(5)} | p1m=${String(row.p1_moves).padStart(2)} | nodes=${String(row.search_nodes).padStart(7)} | det=${row.double_run_match}`
  );
}
if (!allDet) process.exit(1);
