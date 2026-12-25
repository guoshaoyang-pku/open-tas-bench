import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

export const GAME_ID = "ext_js_jev_pacman";
export const UPSTREAM_REPO = "tetsuya-dev-jp/jev-pacman";
export const COMMIT_SHA = "e364d2ee";
export const TICK_RATE_HZ = 60;
export const DEFAULT_MAX_TICKS = 15000;
export const DIRS = ["UP", "LEFT", "DOWN", "RIGHT"];

export const DIR_TO_CODE = {
  UP: "U",
  LEFT: "L",
  DOWN: "D",
  RIGHT: "R",
  NONE: ".",
};

export const CODE_TO_DIR = {
  U: "UP",
  L: "LEFT",
  D: "DOWN",
  R: "RIGHT",
  UP: "UP",
  LEFT: "LEFT",
  DOWN: "DOWN",
  RIGHT: "RIGHT",
};

export function loadEngine(engineDir = process.env.JEV_PACMAN_ENGINE_DIR || "/tmp/open-tas-jev-pacman-build") {
  const abs = path.resolve(engineDir);
  const engine = require(path.join(abs, "engine.js"));
  const types = require(path.join(abs, "types.js"));
  const pathfinding = require(path.join(abs, "pathfinding.js"));
  const collision = require(path.join(abs, "collision.js"));
  return { engine, types, pathfinding, collision, engineDir: abs };
}

export function cloneState(state) {
  return {
    maze: state.maze,
    status: state.status,
    tick: state.tick,
    playTimeMs: state.playTimeMs,
    epoch: state.epoch,
    seed: state.seed,
    rngState: state.rngState,
    score: state.score,
    lives: state.lives,
    level: state.level,
    pelletsEaten: state.pelletsEaten,
    ghostsEaten: state.ghostsEaten,
    pellets: new Set(state.pellets),
    powerPellets: new Set(state.powerPellets),
    pacman: {
      tile: { x: state.pacman.tile.x, y: state.pacman.tile.y },
      position: { x: state.pacman.position.x, y: state.pacman.position.y },
      direction: state.pacman.direction,
      requestedDirection: state.pacman.requestedDirection,
    },
    ghosts: state.ghosts.map((g) => ({
      name: g.name,
      tile: { x: g.tile.x, y: g.tile.y },
      position: { x: g.position.x, y: g.position.y },
      direction: g.direction,
      mode: g.mode,
      baseMode: g.baseMode,
      houseDelayMs: g.houseDelayMs,
      returnDelayMs: g.returnDelayMs,
      scatterTarget: { x: g.scatterTarget.x, y: g.scatterTarget.y },
    })),
    fright: {
      active: state.fright.active,
      remainingMs: state.fright.remainingMs,
      eaten: state.fright.eaten,
    },
    modeTimer: {
      phase: state.modeTimer.phase,
      remainingMs: state.modeTimer.remainingMs,
    },
    deathPauseMs: state.deathPauseMs,
  };
}

export function canonicalStateSnapshot(state, meta) {
  return {
    won: meta.won,
    tick: state.tick,
    level_reached: state.level,
    status: meta.won ? "CLEARED" : state.status,
    score: state.score,
    lives: state.lives,
    deaths: meta.deaths,
    pellets_eaten: state.pelletsEaten,
    power_pellets_eaten: meta.powerPelletsEaten,
    ghosts_eaten: state.ghostsEaten,
    pellets_remaining: meta.won ? 0 : state.pellets.size,
    power_pellets_remaining: meta.won ? 0 : state.powerPellets.size,
    rng_state: state.rngState,
    play_time_ms: Number(state.playTimeMs.toFixed(6)),
    pacman: {
      x: Number(state.pacman.position.x.toFixed(6)),
      y: Number(state.pacman.position.y.toFixed(6)),
      tile_x: state.pacman.tile.x,
      tile_y: state.pacman.tile.y,
      dir: state.pacman.direction,
    },
    ghosts: state.ghosts.map((g) => ({
      name: g.name,
      mode: g.mode,
      x: Number(g.position.x.toFixed(6)),
      y: Number(g.position.y.toFixed(6)),
      dir: g.direction,
    })),
  };
}

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

export function compactActions(actions) {
  if (actions.length === 0) return "";
  const parts = [];
  let cur = actions[0];
  let count = 1;
  for (let i = 1; i < actions.length; i += 1) {
    if (actions[i] === cur) {
      count += 1;
    } else {
      parts.push(`${cur}:${count}f`);
      cur = actions[i];
      count = 1;
    }
  }
  parts.push(`${cur}:${count}f`);
  return parts.join(", ");
}

export function replayActions(engineCtx, seed, actions, maxTicks = DEFAULT_MAX_TICKS) {
  const { engine, types } = engineCtx;
  const state = engine.createGame({ seed });
  engine.startGame(state);

  let won = false;
  let deaths = 0;
  let powerPelletsEaten = 0;
  const limit = Math.min(actions.length, maxTicks);

  for (let t = 0; t < limit; t += 1) {
    const code = actions[t];
    const dir = CODE_TO_DIR[code] ?? null;
    if (dir !== null) {
      engine.requestDirection(state, dir);
    }
    const events = engine.stepGame(state, types.FIXED_DT_MS);
    for (const ev of events) {
      if (ev.type === "POWER_PELLET_EATEN") powerPelletsEaten += 1;
      else if (ev.type === "PACMAN_DIED") deaths += 1;
      else if (ev.type === "LEVEL_CLEARED") {
        won = true;
      }
    }
    if (won || state.status === "GAME_OVER") break;
  }

  const snapshot = canonicalStateSnapshot(state, { won, deaths, powerPelletsEaten });
  const determinismHash = sha256Hex(JSON.stringify(snapshot));
  const actionsUsed = actions.slice(0, state.tick);
  const actionsSha256 = sha256Hex(JSON.stringify(actionsUsed));
  return {
    snapshot,
    won,
    deaths,
    powerPelletsEaten,
    ticks: state.tick,
    score: state.score,
    pelletsEaten: state.pelletsEaten,
    ghostsEaten: state.ghostsEaten,
    determinismHash,
    actionsSha256,
    actionsUsed,
  };
}

export function verifyDoubleRun(engineCtx, seed, actions, maxTicks = DEFAULT_MAX_TICKS) {
  const r1 = replayActions(engineCtx, seed, actions, maxTicks);
  const r2 = replayActions(engineCtx, seed, actions, maxTicks);
  const match =
    r1.determinismHash === r2.determinismHash &&
    r1.actionsSha256 === r2.actionsSha256 &&
    r1.ticks === r2.ticks &&
    r1.score === r2.score &&
    r1.deaths === r2.deaths &&
    r1.won === r2.won;
  if (!match) {
    throw new Error(
      `Double-run determinism mismatch: r1=(${r1.determinismHash}, ${r1.ticks}f, ${r1.score}) vs r2=(${r2.determinismHash}, ${r2.ticks}f, ${r2.score})`,
    );
  }
  return { ...r1, verifiedDoubleRun: true };
}

export function buildSubmissionRecord({
  seed,
  agentId,
  verified,
  notes,
  extra,
}) {
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: "level_1",
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: verified.actionsUsed,
    final_score: verified.ticks,
    frames_or_moves: verified.ticks,
    metric_label: "clear_frames",
    higher_is_better: false,
    determinism_hash: verified.determinismHash,
    actions_sha256: verified.actionsSha256,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: verified.verifiedDoubleRun,
    notes,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      dimensions: 2,
      solved: verified.won,
      won: verified.won,
      game_score: verified.score,
      deaths: verified.deaths,
      lives: verified.snapshot.lives,
      pellets_eaten: verified.pelletsEaten,
      power_pellets_eaten: verified.powerPelletsEaten,
      ghosts_eaten: verified.ghostsEaten,
      pellets_remaining: verified.snapshot.pellets_remaining,
      power_pellets_remaining: verified.snapshot.power_pellets_remaining,
      play_time_ms: verified.snapshot.play_time_ms,
      action_changes: verified.actionsUsed.filter((a) => a !== ".").length,
      compact_inputs: compactActions(verified.actionsUsed),
      ...extra,
    },
  };
}

// CLI: node adapter.mjs --mode verify --file path/to/run.json
if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const getArg = (flag, def = null) => {
    const i = args.indexOf(flag);
    return i >= 0 && i + 1 < args.length ? args[i + 1] : def;
  };
  const mode = getArg("--mode", "verify");
  const engineDir = getArg("--engine-dir", process.env.JEV_PACMAN_ENGINE_DIR || "/tmp/open-tas-jev-pacman-build");
  const engineCtx = loadEngine(engineDir);

  if (mode === "verify") {
    const file = getArg("--file");
    if (!file) throw new Error("Missing --file for --mode verify");
    const rec = JSON.parse(fs.readFileSync(file, "utf-8"));
    const v = verifyDoubleRun(engineCtx, rec.rng_seed, rec.actions);
    const ok =
      v.determinismHash === rec.determinism_hash &&
      v.actionsSha256 === rec.actions_sha256 &&
      v.ticks === rec.frames_or_moves;
    console.log(JSON.stringify({
      ok,
      file,
      seed: rec.rng_seed,
      won: v.won,
      ticks: v.ticks,
      game_score: v.score,
      deaths: v.deaths,
      pellets_eaten: v.pelletsEaten,
      power_pellets_eaten: v.powerPelletsEaten,
      ghosts_eaten: v.ghostsEaten,
      determinism_hash: v.determinismHash,
      actions_sha256: v.actionsSha256,
    }, null, 2));
    process.exit(ok ? 0 : 1);
  } else {
    throw new Error(`Unknown mode: ${mode}`);
  }
}
