import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  METRIC_LABEL,
  TICK_RATE_HZ,
  UPSTREAM_COMMIT,
  UPSTREAM_COMMIT_FULL,
  UPSTREAM_LICENSE,
  UPSTREAM_REPO,
  getCuratedLevels,
  simulateSchedule,
} from "./adapter.mjs";
import { solveBaseline, solveTasTiming } from "./solver.mjs";

const OUT_DIR = process.argv[2] || "/dev/shm/gravity_switch_work/runs";
fs.mkdirSync(OUT_DIR, { recursive: true });

const curated = getCuratedLevels();
const verifiedAt = new Date().toISOString();
const summary = [];

for (const { level, level_id } of curated) {
  const rngSeed = 42;
  const agents = [
    { agent_id: "baseline_authored_solution", tier: "baseline", fn: () => solveBaseline(level), rng_used: false, rng_impl: "none (upstream authored solution schedule)" },
    { agent_id: "tas_timing_search", tier: "tas_optimal", fn: () => solveTasTiming(level, rngSeed), rng_used: true, rng_impl: "mulberry32 (seeded deterministic PRNG)" },
  ];

  for (const ag of agents) {
    const r1 = ag.fn();
    // Independent double-run verification from scratch
    const r2 = simulateSchedule(level, r1.schedule, 2400, true);
    const doubleRunMatch =
      r1.determinism_hash === r2.determinism_hash &&
      r1.actions_sha256 === r2.actions_sha256 &&
      r1.state_sha256 === r2.state_sha256 &&
      r1.total_ticks === r2.total_ticks &&
      r1.move_count === r2.move_count &&
      r1.solved === r2.solved;

    if (!doubleRunMatch) {
      throw new Error(`DOUBLE-RUN MISMATCH on ${level_id} / ${ag.agent_id}`);
    }

    const filename = `${GAME_ID}_${level_id}_${ag.agent_id}.json`;
    const record = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: UPSTREAM_COMMIT,
      level_id,
      rng_seed: rngSeed,
      tick_rate_hz: TICK_RATE_HZ,
      actions: r1.actions,
      final_score: r1.total_sim_ms,
      frames_or_moves: r1.total_ticks,
      solved: r1.solved,
      metric_label: METRIC_LABEL,
      higher_is_better: false,
      determinism_hash: r1.determinism_hash,
      agent_id: ag.agent_id,
      verified_at: verifiedAt,
      verified_double_run: true,
      notes: `level=${level_id} (L${String(level.id).padStart(2, "0")} "${level.name}", d=${level.difficulty}, par=${level.parMoves}), solved=${r1.solved}, total_sim_ms=${r1.total_sim_ms}, ticks=${r1.total_ticks}, moves=${r1.move_count}, evals=${r1.evals}`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        upstream_commit: UPSTREAM_COMMIT,
        upstream_commit_full: UPSTREAM_COMMIT_FULL,
        upstream_license: UPSTREAM_LICENSE,
        level_num: level.id,
        level_name: level.name,
        difficulty: level.difficulty,
        par_moves: level.parMoves,
        move_count: r1.move_count,
        total_ticks: r1.total_ticks,
        total_sim_ms: r1.total_sim_ms,
        solved: r1.solved,
        status: r1.status,
        final_ball_pos: r1.final_ball_pos,
        agent_tier: ag.tier,
        evals: r1.evals,
        actions_sha256: r1.actions_sha256,
        state_sha256: r1.state_sha256,
        determinism_hash: r1.determinism_hash,
        double_run_match: true,
        rng_used: ag.rng_used,
        rng_impl: ag.rng_impl,
      },
    };

    fs.writeFileSync(path.join(OUT_DIR, filename), JSON.stringify(record));
    summary.push({
      level_id,
      difficulty: level.difficulty,
      par_moves: level.parMoves,
      agent_id: ag.agent_id,
      solved: r1.solved,
      total_sim_ms: r1.total_sim_ms,
      total_ticks: r1.total_ticks,
      move_count: r1.move_count,
      evals: r1.evals,
      filename,
      determinism_hash: r1.determinism_hash,
      actions_sha256: r1.actions_sha256,
      state_sha256: r1.state_sha256,
    });

    console.log(
      `${level_id.padEnd(28)} ${ag.agent_id.padEnd(26)} solved=${r1.solved} ms=${String(r1.total_sim_ms).padStart(8)} ticks=${String(r1.total_ticks).padStart(4)} moves=${r1.move_count}/${level.parMoves} evals=${String(r1.evals).padStart(4)} hash=${r1.determinism_hash.slice(7, 19)}`
    );
  }
}

fs.writeFileSync(path.join(OUT_DIR, "_summary.json"), JSON.stringify(summary, null, 2));
console.log(`\nDone: ${summary.length} runs written, 100% double-run verified.`);
