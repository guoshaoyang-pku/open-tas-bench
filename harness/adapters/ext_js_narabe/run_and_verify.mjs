import fs from "node:fs";
import path from "node:path";
import {
  COMMIT_SHA,
  GAME_ID,
  LICENSE,
  SCENARIOS,
  UPSTREAM_REPO,
  UPSTREAM_URL,
} from "./scenarios.mjs";
import { METRIC_LABEL, playEpisode } from "./solver.mjs";

const outDir = process.argv[2] || "/dev/shm/narabe_work/runs";
fs.mkdirSync(outDir, { recursive: true });

const AGENTS = ["baseline_greedy_d1", "tas_id_alphabeta"];
const summary = [];
let allMatch = true;

for (const sc of SCENARIOS) {
  for (const agentId of AGENTS) {
    const t0 = Date.now();
    const r1 = playEpisode(sc, agentId);
    const r2 = playEpisode(sc, agentId);
    const elapsedMs = Date.now() - t0;

    const detOk =
      r1.determinismHash === r2.determinismHash &&
      r1.actionsHash === r2.actionsHash &&
      r1.stateHash === r2.stateHash &&
      r1.finalScore === r2.finalScore &&
      r1.plies === r2.plies &&
      r1.solved === r2.solved;

    if (!detOk) {
      allMatch = false;
      console.error(`DETERMINISM MISMATCH: ${sc.id} / ${agentId}`);
      process.exitCode = 1;
    }

    const levelId = `${sc.id}_${agentId}`;
    const filename = `${GAME_ID}_${sc.id}_${agentId}.json`;
    const replay = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: levelId,
      rng_seed: 0,
      tick_rate_hz: 0,
      actions: r1.actions,
      final_score: r1.finalScore,
      frames_or_moves: r1.plies,
      metric_label: METRIC_LABEL,
      higher_is_better: true,
      determinism_hash: r1.determinismHash,
      agent_id: agentId,
      verified_at: new Date().toISOString(),
      verified_double_run: detOk,
      solved: r1.solved,
      notes: `${sc.title} | variant=${sc.variant} (${sc.size}x${sc.size}) | agent=${agentId} | opp=${sc.opponent} | outcome=${r1.outcome} | plies=${r1.plies} | score=${r1.finalScore} | nodes=${r1.totalNodes} | max_d=${r1.maxDepthCompleted} | double_run=${detOk}`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        upstream_url: UPSTREAM_URL,
        license: LICENSE,
        scenario_id: sc.id,
        variant: sc.variant,
        board_size: sc.size,
        family: sc.family,
        title: sc.title,
        agent_color: sc.agentColor,
        opponent: sc.opponent,
        outcome: r1.outcome,
        winner: r1.winner,
        win_by: r1.winBy,
        status: r1.status,
        solved: r1.solved,
        plies: r1.plies,
        agent_moves: r1.agentMoves,
        search_nodes: r1.totalNodes,
        tt_hits: r1.totalTtHits,
        max_depth_completed: r1.maxDepthCompleted,
        disc_counts: r1.discCounts,
        double_run_elapsed_ms: elapsedMs,
        actions_sha256: r1.actionsHash,
        state_sha256: r1.stateHash,
      },
    };

    fs.writeFileSync(path.join(outDir, filename), JSON.stringify(replay, null, 2) + "\n");
    summary.push({
      scenario: sc.id,
      variant: sc.variant,
      size: sc.size,
      agent: agentId,
      outcome: r1.outcome,
      solved: r1.solved,
      score: r1.finalScore,
      plies: r1.plies,
      nodes: r1.totalNodes,
      maxD: r1.maxDepthCompleted,
      detOk,
      filename,
      detHash: r1.determinismHash,
      actHash: r1.actionsHash,
      stHash: r1.stateHash,
      ms: elapsedMs,
    });
    console.log(
      `${sc.id.padEnd(22)} | ${agentId.padEnd(18)} | ${r1.outcome.padEnd(8)} | solved=${String(r1.solved).padEnd(5)} | score=${String(r1.finalScore).padStart(4)} | plies=${String(r1.plies).padStart(3)} | nodes=${String(r1.totalNodes).padStart(7)} | d=${r1.maxDepthCompleted} | det=${detOk} | ${elapsedMs}ms`,
    );
  }
}

console.log(`\nALL_DOUBLE_RUN_OK=${allMatch} RUNS=${summary.length}`);
fs.writeFileSync(path.join(outDir, "_summary.json"), JSON.stringify(summary, null, 2) + "\n");
