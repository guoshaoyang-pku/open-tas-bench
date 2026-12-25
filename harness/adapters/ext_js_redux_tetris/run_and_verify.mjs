import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  COMMIT_SHA,
  GAME_ID,
  LEVEL_ID,
  PIECE_HORIZON,
  TICK_RATE_HZ,
  UPSTREAM_REPO,
  replayActions,
} from "./adapter.mjs";
import { generateRun } from "./solver.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = process.env.OUT_DIR || path.resolve(__dirname, "../../../submissions/runs");
fs.mkdirSync(OUT_DIR, { recursive: true });

const SEEDS = [42, 99];
const AGENTS = [
  { id: "baseline_greedy_1ply", mode: "baseline_greedy_1ply", label: "Baseline 1-ply greedy (height/holes/bumpiness, no well or lookahead)" },
  { id: "tas_beam32_well", mode: "tas_beam32_well", label: "TAS beam-32 well-maximization solver (column-11 Tetris well, 25^k scoring)" },
];

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  level_id: LEVEL_ID,
  piece_horizon: PIECE_HORIZON,
  runs: [],
};

for (const seed of SEEDS) {
  for (const agent of AGENTS) {
    const t0 = Date.now();
    const { actions, piecesPlaced } = generateRun(seed, PIECE_HORIZON, agent.mode);
    const run1 = replayActions(seed, actions);
    const run2 = replayActions(seed, actions);
    const elapsedMs = Date.now() - t0;

    if (run1.determinism_hash !== run2.determinism_hash) {
      throw new Error(`Determinism mismatch for ${agent.id} seed=${seed}`);
    }
    if (run1.actions_sha256 !== run2.actions_sha256) {
      throw new Error(`actions_sha256 mismatch for ${agent.id} seed=${seed}`);
    }
    if (run1.score !== run2.score) {
      throw new Error(`Score mismatch for ${agent.id} seed=${seed}`);
    }

    const replayDoc = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: LEVEL_ID,
      rng_seed: seed,
      tick_rate_hz: TICK_RATE_HZ,
      actions,
      final_score: run1.score,
      frames_or_moves: run1.frames_or_moves,
      metric_label: "final_score (25^k line-clear bonus + 1/slow-tick, higher is better)",
      higher_is_better: true,
      determinism_hash: run1.determinism_hash,
      actions_sha256: run1.actions_sha256,
      agent_id: agent.id,
      verified_at: new Date().toISOString(),
      verified_double_run: true,
      notes: `MIT davidgtonge/redux-tetris (${COMMIT_SHA}); unmodified Redux/Ramda reducer bundled via rolldown into core_bundle.mjs; Mulberry32 PRNG injected strictly for the single Math.random() call in src/tetris/tetris.ts:34. ${agent.label}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        board_width: run1.board_width,
        board_height: run1.board_height,
        gamespeed: 12,
        piece_horizon: PIECE_HORIZON,
        pieces_placed: piecesPlaced,
        pieces_spawned: run1.piecesSpawned,
        lines_cleared: run1.linesCleared,
        line_clear_hist: run1.lineClearHist,
        gameover: run1.gameover,
        counter_ticks: run1.counter,
        elapsed_ms: elapsedMs,
        actions_sha256: run1.actions_sha256,
        determinism_hash: run1.determinism_hash,
        verified_double_run: true,
      },
    };

    const filename = `${GAME_ID}_${agent.id}_seed${seed}.json`;
    const outPath = path.join(OUT_DIR, filename);
    fs.writeFileSync(outPath, JSON.stringify(replayDoc, null, 2) + "\n", "utf-8");

    const row = {
      file: filename,
      seed,
      agent_id: agent.id,
      final_score: run1.score,
      lines_cleared: run1.linesCleared,
      line_clear_hist: run1.lineClearHist,
      pieces_placed: piecesPlaced,
      gameover: run1.gameover,
      frames_or_moves: run1.frames_or_moves,
      counter_ticks: run1.counter,
      actions_sha256: run1.actions_sha256,
      determinism_hash: run1.determinism_hash,
      verified_double_run: true,
      elapsed_ms: elapsedMs,
    };
    summary.runs.push(row);
    console.log(JSON.stringify(row));
  }
}

fs.writeFileSync(path.join(__dirname, "summary.json"), JSON.stringify(summary, null, 2) + "\n", "utf-8");
