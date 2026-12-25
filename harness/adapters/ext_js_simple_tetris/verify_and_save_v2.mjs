import fs from "node:fs";
import path from "node:path";
import {
  COMMIT_SHA,
  GAME_ID,
  LEVEL_ID,
  PIECE_HORIZON,
  TICK_RATE_HZ,
  UPSTREAM_REPO,
  replayActions,
} from "./adapter.mjs";

const args = process.argv.slice(2);
const seed = Number(args[0]);
const actFile = args[1];
const agentId = args[2];
const outPath = args[3];
const label = args[4];

const raw = fs.readFileSync(actFile, "utf-8").trim();
const actions = raw.split("");

const t0 = Date.now();
const run1 = replayActions(seed, actions);
const run2 = replayActions(seed, actions);
const elapsedMs = Date.now() - t0;

if (run1.determinism_hash !== run2.determinism_hash) {
  throw new Error(`Determinism mismatch for ${agentId} seed=${seed}`);
}
if (run1.actions_sha256 !== run2.actions_sha256) {
  throw new Error(`actions_sha256 mismatch for ${agentId} seed=${seed}`);
}
if (run1.score !== run2.score) {
  throw new Error(`Score mismatch for ${agentId} seed=${seed}`);
}
if (run1.gameover) {
  throw new Error(`Game over detected for ${agentId} seed=${seed}`);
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
  metric_label: "final_score (classic [0,40,100,300,1200] line-clear score, higher is better)",
  higher_is_better: true,
  determinism_hash: run1.determinism_hash,
  actions_sha256: run1.actions_sha256,
  agent_id: agentId,
  verified_at: new Date().toISOString(),
  verified_double_run: true,
  notes: `MIT robertrypula/simple-tetris (${COMMIT_SHA.slice(0, 8)}, v1.3.0-rc); unmodified TypeScript Redux-style store/reducer bundled into core_bundle.mjs; Mulberry32 PRNG injected strictly for the single Math.random() call in src/lib/game/utilities.ts:24. Starts on upstream default DEVELOPMENT_MATRIX_20_10 board. Upstream v1.3.0-rc left attach-to-matrix/line-clear/gameover as TODO ("// TODO attach to matrix in 1.4.x"), completed cleanly in adapter.mjs. ${label}.`,
  extra: {
    upstream_repo: UPSTREAM_REPO,
    upstream_license: "MIT (LICENCE)",
    upstream_version: "1.3.0-rc",
    board_width: run1.board_width,
    board_height: run1.board_height,
    initial_board: "DEVELOPMENT_MATRIX_20_10",
    auto_move_down_time_steps: 20,
    piece_horizon: PIECE_HORIZON,
    pieces_placed: run1.piecesLocked,
    pieces_locked: run1.piecesLocked,
    pieces_spawned: run1.piecesSpawned,
    lines_cleared: run1.linesCleared,
    line_clear_hist: run1.lineClearHist,
    gameover: run1.gameover,
    time_steps: run1.timeStep,
    verify_elapsed_ms: elapsedMs,
    actions_sha256: run1.actions_sha256,
    determinism_hash: run1.determinism_hash,
    verified_double_run: true,
    adapter_completions: [
      "attach_landed_tetrimino_to_matrix",
      "full_line_clear",
      "classic_tetris_score_0_40_100_300_1200",
      "spawn_collision_gameover",
    ],
  },
};

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(replayDoc, null, 2) + "\n", "utf-8");

console.log(JSON.stringify({
  file: path.basename(outPath),
  seed,
  agent_id: agentId,
  final_score: run1.score,
  lines_cleared: run1.linesCleared,
  line_clear_hist: run1.lineClearHist,
  pieces_placed: run1.piecesLocked,
  pieces_locked: run1.piecesLocked,
  gameover: run1.gameover,
  frames_or_moves: run1.frames_or_moves,
  time_steps: run1.timeStep,
  actions_sha256: run1.actions_sha256,
  determinism_hash: run1.determinism_hash,
  verified_double_run: true,
}));
