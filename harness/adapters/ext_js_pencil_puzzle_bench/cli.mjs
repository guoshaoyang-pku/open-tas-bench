import fs from "node:fs";
import path from "node:path";
import { replayAndVerify, sha256Prefixed } from "./adapter.mjs";
import { solvePuzzle } from "./solver.mjs";
import {
  GAME_ID,
  LEVELS,
  METRIC_LABEL,
  UPSTREAM_COMMIT,
  UPSTREAM_COMMIT_FULL,
  UPSTREAM_LICENSE,
  UPSTREAM_REPO,
} from "./levels.mjs";

const AGENTS = [
  { id: "baseline_local_deduction", tier: "baseline" },
  { id: "tas_csp_mrv", tier: "tas_optimal" },
];

function computeDeterminismHash(levelId, agentId, actionsSha, stateSha, solved, finalScore) {
  return sha256Prefixed(
    JSON.stringify({
      game_id: GAME_ID,
      commit_sha: UPSTREAM_COMMIT,
      level_id: levelId,
      agent_id: agentId,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
      solved,
      final_score: finalScore,
    })
  );
}

function runOnce(level, agent) {
  const { actions, stats } = solvePuzzle(level, agent.id);
  const res = replayAndVerify(level.puzzle_url, actions);
  const finalScore = res.solved ? 10000 - actions.length : 0;
  const detHash = computeDeterminismHash(
    level.level_id,
    agent.id,
    res.actions_sha256,
    res.state_sha256,
    res.solved,
    finalScore
  );
  return {
    actions,
    stats,
    res,
    finalScore,
    determinism_hash: detHash,
  };
}

function main() {
  const outArgIdx = process.argv.indexOf("--out");
  const outDir = outArgIdx !== -1 ? process.argv[outArgIdx + 1] : "./runs";
  fs.mkdirSync(outDir, { recursive: true });
  const verifiedAt = new Date().toISOString();
  const rows = [];

  for (const level of LEVELS) {
    for (const agent of AGENTS) {
      const r1 = runOnce(level, agent);
      const r2 = runOnce(level, agent);
      const detMatch = r1.determinism_hash === r2.determinism_hash;
      const actMatch = r1.res.actions_sha256 === r2.res.actions_sha256;
      const stateMatch = r1.res.state_sha256 === r2.res.state_sha256;
      const doubleRunOk = detMatch && actMatch && stateMatch;
      if (!doubleRunOk) {
        throw new Error(
          `Double-run determinism mismatch for ${level.level_id}/${agent.id}: ` +
            `det=${detMatch} act=${actMatch} state=${stateMatch}`
        );
      }

      const filename = `${GAME_ID}_${level.level_id}_${agent.id}.json`;
      const payload = {
        schema_version: "1.0",
        game_id: GAME_ID,
        commit_sha: UPSTREAM_COMMIT,
        level_id: level.level_id,
        rng_seed: 0,
        tick_rate_hz: 1,
        actions: r1.actions,
        final_score: r1.finalScore,
        frames_or_moves: r1.actions.length,
        solved: r1.res.solved,
        metric_label: METRIC_LABEL,
        higher_is_better: true,
        determinism_hash: r1.determinism_hash,
        agent_id: agent.id,
        verified_at: verifiedAt,
        verified_double_run: true,
        notes:
          `level=${level.level_id} (${level.pid} ${level.grid_size} ${level.difficulty}), ` +
          `solved=${r1.res.solved}, lastcode=${r1.res.lastcode}, actions=${r1.actions.length}, ` +
          `nodes=${r1.stats.nodes}, guesses=${r1.stats.guesses}, prop_rounds=${r1.stats.prop_rounds}`,
        extra: {
          upstream_repo: UPSTREAM_REPO,
          upstream_commit: UPSTREAM_COMMIT,
          upstream_commit_full: UPSTREAM_COMMIT_FULL,
          upstream_license: UPSTREAM_LICENSE,
          pzpr_pid: level.pid,
          puzzle_name: level.name,
          puzzle_url: level.puzzle_url,
          grid_size: level.grid_size,
          difficulty: level.difficulty,
          category: level.category,
          source_file: level.source_file,
          solved: r1.res.solved,
          pzpr_check_complete: r1.res.complete,
          pzpr_check_lastcode: r1.res.lastcode,
          agent_tier: agent.tier,
          solver_nodes: r1.stats.nodes,
          solver_guesses: r1.stats.guesses,
          solver_propagation_rounds: r1.stats.prop_rounds,
          actions_sha256: r1.res.actions_sha256,
          state_sha256: r1.res.state_sha256,
          determinism_hash: r1.determinism_hash,
          double_run_match: true,
          rng_used: false,
          rng_impl: "none (pure deterministic upstream pzpr-samples corpus)",
        },
      };

      fs.writeFileSync(path.join(outDir, filename), JSON.stringify(payload));
      rows.push({
        level_id: level.level_id,
        pid: level.pid,
        grid_size: level.grid_size,
        agent_id: agent.id,
        solved: r1.res.solved,
        lastcode: r1.res.lastcode,
        actions: r1.actions.length,
        final_score: r1.finalScore,
        nodes: r1.stats.nodes,
        guesses: r1.stats.guesses,
        prop_rounds: r1.stats.prop_rounds,
        determinism_hash: r1.determinism_hash,
        actions_sha256: r1.res.actions_sha256,
        state_sha256: r1.res.state_sha256,
        filename,
      });
    }
  }

  console.log(JSON.stringify(rows, null, 2));
}

main();
