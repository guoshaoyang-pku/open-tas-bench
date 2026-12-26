import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  GAME_ID,
  METRIC_LABEL,
  UPSTREAM_COMMIT,
  UPSTREAM_LICENSE,
  UPSTREAM_REPO,
  loadPuzzles,
  runOnce,
} from "./adapter.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = process.env.OUT_RUNS_DIR || path.join(__dirname, "..", "runs");
fs.mkdirSync(outDir, { recursive: true });

const AGENTS = [
  { id: "baseline_ac3_naked_singles", tier: "baseline" },
  { id: "mrv_backtracking_v1", tier: "intermediate" },
  { id: "dlx_exact_cover_v1", tier: "exact" },
];

const puzzles = loadPuzzles();
const summaryRows = [];
let allDoubleRunPass = true;
const verifiedAt = new Date().toISOString();

for (const p of puzzles) {
  const solutionsByAgent = {};
  for (const agent of AGENTS) {
    const r1 = runOnce(p, agent.id);
    const r2 = runOnce(p, agent.id);

    const detMatch =
      r1.determinism_hash === r2.determinism_hash &&
      r1.actions_sha256 === r2.actions_sha256 &&
      r1.state_sha256 === r2.state_sha256 &&
      r1.solved === r2.solved &&
      r1.final_score === r2.final_score;

    if (!detMatch) {
      allDoubleRunPass = false;
      throw new Error(`Determinism mismatch on ${p.level_id} / ${agent.id}`);
    }
    if (r1.solved) solutionsByAgent[agent.id] = r1.final_board;

    const replayFile = `${GAME_ID}_${p.level_id}_${agent.id}_seed${p.rng_seed}.json`;
    const replayObj = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: UPSTREAM_COMMIT,
      level_id: p.level_id,
      rng_seed: p.rng_seed,
      tick_rate_hz: 60,
      solved: r1.solved,
      actions: r1.actions,
      final_score: r1.final_score,
      frames_or_moves: r1.moves,
      metric_label: METRIC_LABEL,
      higher_is_better: false,
      determinism_hash: r1.determinism_hash,
      agent_id: agent.id,
      verified_at: verifiedAt,
      verified_double_run: detMatch,
      notes: `Upstream ${UPSTREAM_REPO} (${UPSTREAM_LICENSE}, commit ${UPSTREAM_COMMIT.slice(0, 10)}). ${p.description}. clues=${r1.clues}, empty=${r1.empty_cells}, solved=${r1.solved}, status=${r1.status}, moves=${r1.moves}, backtracks=${r1.backtracks}, score=${r1.final_score}.`,
      extra: {
        solved: r1.solved,
        status: r1.status,
        agent_tier: agent.tier,
        solver_engine: r1.engine_name,
        upstream_repo: UPSTREAM_REPO,
        upstream_commit: UPSTREAM_COMMIT,
        license: UPSTREAM_LICENSE,
        difficulty: p.difficulty,
        source: p.source,
        clues: r1.clues,
        empty_cells: r1.empty_cells,
        filled_by_agent: r1.filled_by_agent,
        step_count: r1.moves,
        backtrack_count: r1.backtracks,
        duration_ms: r1.duration_ms,
        actions_sha256: r1.actions_sha256,
        state_sha256: r1.state_sha256,
        final_board: r1.final_board,
        replay_valid: r1.replay_valid,
      },
    };

    fs.writeFileSync(path.join(outDir, replayFile), JSON.stringify(replayObj, null, 2) + "\n", "utf8");

    summaryRows.push({
      level_id: p.level_id,
      difficulty: p.difficulty,
      clues: r1.clues,
      empty_cells: r1.empty_cells,
      agent_id: agent.id,
      agent_tier: agent.tier,
      solved: r1.solved,
      status: r1.status,
      filled_by_agent: r1.filled_by_agent,
      moves: r1.moves,
      backtracks: r1.backtracks,
      final_score: r1.final_score,
      duration_ms: r1.duration_ms,
      verified_double_run: detMatch,
      determinism_hash: r1.determinism_hash,
      actions_sha256: r1.actions_sha256,
      state_sha256: r1.state_sha256,
      replay_file: replayFile,
    });
  }

  const mrvSol = solutionsByAgent["mrv_backtracking_v1"];
  const dlxSol = solutionsByAgent["dlx_exact_cover_v1"];
  if (mrvSol && dlxSol && mrvSol !== dlxSol) {
    console.warn(`NOTE: ${p.level_id} produced distinct valid solutions between MRV and DLX`);
  }
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  upstream_commit: UPSTREAM_COMMIT,
  license: UPSTREAM_LICENSE,
  node_version: process.version,
  verified_at: verifiedAt,
  all_double_run_pass: allDoubleRunPass,
  total_runs: summaryRows.length,
  puzzles_count: puzzles.length,
  agents: AGENTS.map((a) => a.id),
  solved_counts: Object.fromEntries(
    AGENTS.map((a) => [
      a.id,
      summaryRows.filter((r) => r.agent_id === a.id && r.solved).length,
    ])
  ),
  rows: summaryRows,
};

fs.writeFileSync(path.join(__dirname, "summary.json"), JSON.stringify(summary, null, 2) + "\n", "utf8");

console.log(`DONE: ${summaryRows.length} runs, all_double_run_pass=${allDoubleRunPass}`);
console.log("Solved counts:", JSON.stringify(summary.solved_counts));
for (const r of summaryRows) {
  console.log(
    `${r.level_id.padEnd(24)} ${r.difficulty.padEnd(7)} clues=${String(r.clues).padStart(2)} ${r.agent_id.padEnd(27)} solved=${String(r.solved).padEnd(5)} status=${r.status.padEnd(6)} moves=${String(r.moves).padStart(6)} bt=${String(r.backtracks).padStart(5)} ms=${String(r.duration_ms).padStart(7)} score=${r.final_score}`
  );
}
