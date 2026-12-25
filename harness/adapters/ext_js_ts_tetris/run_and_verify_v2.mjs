import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  UPSTREAM_REPO,
  UPSTREAM_LICENSE,
  UPSTREAM_VERSION,
  COMMIT_SHA,
  LEVEL_ID,
  PIECE_HORIZON,
  TICK_RATE_HZ,
  replayAndHash,
} from "./adapter.mjs";

const actDir = process.argv[2];
const outDir = process.argv[3];
const agentId = process.argv[4] || "tas_v2_cpp_beam_tspin_pc";
const SEEDS = [42, 99, 1337];

if (!actDir || !outDir) {
  console.error("Usage: node run_and_verify_v2.mjs <actDir> <outDir> [agentId]");
  process.exit(1);
}
fs.mkdirSync(outDir, { recursive: true });

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  upstream_license: UPSTREAM_LICENSE,
  upstream_version: UPSTREAM_VERSION,
  level_id: LEVEL_ID,
  piece_horizon: PIECE_HORIZON,
  tick_rate_hz: TICK_RATE_HZ,
  agent_id: agentId,
  seeds: SEEDS,
  runs: [],
};

for (const seed of SEEDS) {
  const actFile = path.join(actDir, `best_seed${seed}.act`);
  const actStr = fs.readFileSync(actFile, "utf8").trim();
  const actions = actStr.split("");

  const r1 = replayAndHash(seed, actions, PIECE_HORIZON, 1);
  const r2 = replayAndHash(seed, actions, PIECE_HORIZON, 1);

  const match =
    r1.determinism_hash === r2.determinism_hash &&
    r1.actions_sha256 === r2.actions_sha256 &&
    r1.state_sha256 === r2.state_sha256 &&
    r1.state.score === r2.state.score &&
    r1.steps === r2.steps;

  if (!match) {
    throw new Error(`DOUBLE-RUN MISMATCH for ${agentId} seed=${seed}`);
  }

  const st = r1.state;
  const outcome = st.phase === "gameover" ? "death" : "piece_cap";
  const filename = `${GAME_ID}_${agentId}_seed${seed}.json`;
  const notes =
    "MIT Chienwei82/ts-tetris (8b74d58e, v1.0.0); unmodified src/game TypeScript core stripped to zero-dep ESM via Node v22 stripTypeScriptTypes; Mulberry32 PRNG injected via opts.rng for classic 7-bag determinism. TAS v2 global C++17 bitboard beam search (300-piece horizon) with exact SRS rotation/kick BFS reachability (including T-spin full/mini classification and soft-drop tucks), hold-piece swap branching, board deduplication, T-slot/well/B2B/Perfect-Clear heuristics, and direct score maximization. Pure piece-placement tokens (L/R/W/C/D/H/K); zero frame-time level stalling.";

  const record = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: st.score,
    frames_or_moves: r1.steps,
    metric_label: "final_score (ts-tetris classic guideline score with B2B/combo/T-spin/PC, higher is better)",
    higher_is_better: true,
    determinism_hash: r1.determinism_hash,
    actions_sha256: r1.actions_sha256,
    state_sha256: r1.state_sha256,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_license: UPSTREAM_LICENSE,
      upstream_version: UPSTREAM_VERSION,
      board_width: 10,
      board_height: 20,
      mode: "classic",
      piece_horizon: PIECE_HORIZON,
      pieces_placed: st.stats.pieces,
      lines_cleared: st.lines,
      final_level: st.level,
      clears: st.stats.clears,
      tspins: st.stats.tspins,
      max_combo: st.stats.maxCombo,
      max_b2b: st.stats.maxB2b,
      perfect_clears: st.stats.perfectClears,
      holds: st.stats.holds,
      hard_drops: st.stats.hardDrops,
      outcome,
      gameover: st.phase === "gameover",
      actions_sha256: r1.actions_sha256,
      state_sha256: r1.state_sha256,
      determinism_hash: r1.determinism_hash,
      verified_double_run: true,
    },
  };

  fs.writeFileSync(path.join(outDir, filename), JSON.stringify(record, null, 2) + "\n");
  const row = {
    file: filename,
    agent_id: agentId,
    seed,
    outcome,
    pieces: st.stats.pieces,
    lines: st.lines,
    level: st.level,
    final_score: st.score,
    clears: st.stats.clears,
    tetrises: st.stats.clears.tetris,
    tspins_full: st.stats.tspins.full,
    tspins_mini: st.stats.tspins.mini,
    perfect_clears: st.stats.perfectClears,
    max_b2b: st.stats.maxB2b,
    max_combo: st.stats.maxCombo,
    holds: st.stats.holds,
    actions: r1.steps,
    double_run_ok: match,
    determinism_hash: r1.determinism_hash,
    actions_sha256: r1.actions_sha256,
    state_sha256: r1.state_sha256,
  };
  summary.runs.push(row);
  console.log(JSON.stringify(row));
}

fs.writeFileSync(path.join(outDir, "summary_v2.json"), JSON.stringify(summary, null, 2) + "\n");
console.log("ALL_V2_DONE");
