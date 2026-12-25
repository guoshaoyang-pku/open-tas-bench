import crypto from "node:crypto";
import { TetrisEngine } from "./core/engine.mjs";
import { mulberry32 } from "./core/rng.mjs";
import { COLS, TOTAL_ROWS, VISIBLE_ROWS } from "./core/types.mjs";

export const GAME_ID = "ext_js_ts_tetris";
export const UPSTREAM_REPO = "https://github.com/Chienwei82/ts-tetris";
export const UPSTREAM_LICENSE = "MIT (LICENSE)";
export const UPSTREAM_VERSION = "1.0.0";
export const COMMIT_SHA = "8b74d58eaed3c40bf4db156835e241ecbf83796f";
export const LEVEL_ID = "classic_300p";
export const PIECE_HORIZON = 300;
export const TICK_RATE_HZ = 60;
export const VALID_ACTIONS = new Set(["L", "R", "W", "C", "D", "H", "K", "T"]);

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

export function createEnv(seed, startLevel = 1) {
  const rng = mulberry32(seed >>> 0);
  const engine = new TetrisEngine({
    rng,
    mode: "classic",
    seed: seed >>> 0,
  });
  engine.start(startLevel);
  return { engine, seed: seed >>> 0, startLevel, steps: 0 };
}

export function stepAction(env, tok) {
  const e = env.engine;
  if (e.phase !== "playing") return false;
  switch (tok) {
    case "L": e.move(-1); break;
    case "R": e.move(1); break;
    case "W": e.rotate(1); break;
    case "C": e.rotate(-1); break;
    case "D": e.moveDown(); break;
    case "H": e.hardDrop(); break;
    case "K": e.hold(); break;
    case "T": e.update(1 / TICK_RATE_HZ); break;
    default: throw new Error(`Unknown action token: ${tok}`);
  }
  env.steps += 1;
  return true;
}

export function serializeGrid(grid) {
  const rows = [];
  for (let r = TOTAL_ROWS - 1; r >= 0; r--) {
    const row = grid[r];
    rows.push(row.map((c) => (c === 0 ? "." : c)).join(""));
  }
  return rows;
}

export function snapshotState(env) {
  const e = env.engine;
  return {
    phase: e.phase,
    score: e.score,
    lines: e.lines,
    level: e.level,
    combo: e.combo,
    holdKind: e.holdKind,
    active: e.active ? { ...e.active } : null,
    stats: {
      pieces: e.stats.pieces,
      clears: { ...e.stats.clears },
      tspins: { ...e.stats.tspins },
      maxCombo: e.stats.maxCombo,
      maxB2b: e.stats.maxB2b,
      perfectClears: e.stats.perfectClears,
      holds: e.stats.holds,
      hardDrops: e.stats.hardDrops,
    },
    grid: serializeGrid(e.grid),
    board_width: COLS,
    board_height: VISIBLE_ROWS,
  };
}

export function replayAndHash(seed, actions, pieceHorizon = PIECE_HORIZON, startLevel = 1) {
  const env = createEnv(seed, startLevel);
  for (let i = 0; i < actions.length; i++) {
    const e = env.engine;
    if (e.phase !== "playing" || e.stats.pieces >= pieceHorizon) break;
    stepAction(env, actions[i]);
  }
  const state = snapshotState(env);
  const actionsJson = JSON.stringify(actions);
  const stateJson = JSON.stringify(state);
  const actions_sha256 = sha256Hex(actionsJson);
  const state_sha256 = sha256Hex(stateJson);
  const determinism_hash = sha256Hex(
    JSON.stringify({
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: LEVEL_ID,
      rng_seed: seed >>> 0,
      actions_sha256,
      state_sha256,
      final_score: state.score,
      lines: state.lines,
      level: state.level,
      pieces: state.stats.pieces,
      phase: state.phase,
    })
  );
  return { state, steps: env.steps, actions_sha256, state_sha256, determinism_hash };
}
