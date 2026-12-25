import crypto from "node:crypto";
import * as breakoutGame from "./core/breakout/game.mjs";
import * as breakoutConst from "./core/breakout/constants.mjs";
import * as tetrisGame from "./core/tetris/game.mjs";
import * as tetrisConst from "./core/tetris/constants.mjs";
import * as pacmanGame from "./core/pacman/game.mjs";
import * as pacmanConst from "./core/pacman/constants.mjs";

export const ADAPTER_ID = "ext_js_zoliqua_arcade";
export const UPSTREAM_REPO = "https://github.com/ZoliQua/Arcade-Game-Center";
export const COMMIT_SHA = "a5d01e45";
export const LICENSE = "MIT";

export function sha256(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// BREAKOUT (120 Hz fixed step, native seeded uint32 RNG)
// Target: clear 3 levels with 0 deaths
// Action encoding: integer per tick:
//   dir = (a & 3) - 1   (-1, 0, 1)
//   launch = Boolean(a & 4)
// ---------------------------------------------------------------------------
export const BREAKOUT_TARGET_LEVELS = 3;
export const BREAKOUT_TICK_HZ = 120;
export const BREAKOUT_MAX_TICKS = 120 * 240; // 240s safety cap

export function encodeBreakoutInput(input) {
  return (input.dir + 1) | (input.launch ? 4 : 0);
}

export function decodeBreakoutInput(code) {
  return {
    dir: (code & 3) - 1,
    targetX: null,
    launch: Boolean(code & 4),
  };
}

export function replayBreakout(seed, actions, targetLevels = BREAKOUT_TARGET_LEVELS) {
  let state = breakoutGame.createInitialState({ status: "running", level: 1, seed: seed >>> 0 });
  let ticks = 0;
  let bricksBroken = 0;
  let powerupsCaught = 0;
  let deaths = 0;
  const levelClearTicks = {};
  const events = [];

  for (let i = 0; i < actions.length && ticks < BREAKOUT_MAX_TICKS; i++) {
    if (state.status !== "running") break;
    const prevLevel = state.level;
    events.length = 0;
    state = breakoutGame.step(state, breakoutConst.STEP_MS, decodeBreakoutInput(actions[i]), events);
    ticks++;
    for (const ev of events) {
      if (ev === "brick") bricksBroken++;
      else if (ev === "powerup") powerupsCaught++;
      else if (ev === "lifeLost" || ev === "gameOver") deaths++;
      else if (ev === "levelClear") levelClearTicks[String(prevLevel)] = ticks;
    }
    if (state.level > targetLevels) {
      break;
    }
  }

  const levelsCleared = Math.max(0, state.level - 1);
  const solved = levelsCleared >= targetLevels && deaths === 0;
  let endReason = "max_ticks";
  if (levelsCleared >= targetLevels) endReason = deaths === 0 ? "target_levels_cleared" : "target_levels_cleared_with_deaths";
  else if (state.status === "gameOver") endReason = "game_over";

  const canonical = {
    game: "breakout",
    seed,
    ticks,
    score: state.score,
    levels_cleared: levelsCleared,
    deaths,
    lives_remaining: state.lives,
    bricks_broken: bricksBroken,
    powerups_caught: powerupsCaught,
    level_clear_ticks: levelClearTicks,
    end_reason: endReason,
    bricks_left: breakoutGame.bricksLeft(state),
  };
  return {
    ...canonical,
    solved,
    actions_sha256: sha256(JSON.stringify(actions)),
    determinism_hash: sha256(JSON.stringify(canonical)),
  };
}

// ---------------------------------------------------------------------------
// TETRIS (SRS Guideline + 7-bag RNG via deterministic mulberry32(seed))
// Target: 40-line sprint (clear >= 40 lines without game over)
// Action encoding: short string tokens matching GameAction
// ---------------------------------------------------------------------------
export const TETRIS_TARGET_LINES = 40;
export const TETRIS_START_LEVEL = 1;
export const TETRIS_MAX_ACTIONS = 2000;

export function encodeTetrisAction(a) {
  switch (a.type) {
    case "move": return a.dx < 0 ? "L" : "R";
    case "rotate": return a.dir > 0 ? "CW" : "CCW";
    case "hardDrop": return "HD";
    case "hold": return "H";
    case "softStep": return "S";
    default: return "N";
  }
}

export function decodeTetrisAction(tok) {
  switch (tok) {
    case "L": return { type: "move", dx: -1 };
    case "R": return { type: "move", dx: 1 };
    case "CW": return { type: "rotate", dir: 1 };
    case "CCW": return { type: "rotate", dir: -1 };
    case "HD": return { type: "hardDrop" };
    case "H": return { type: "hold" };
    case "S": return { type: "softStep" };
    default: return { type: "tick", dtMs: 16 };
  }
}

export function replayTetris(seed, actions, targetLines = TETRIS_TARGET_LINES) {
  const rng = mulberry32(seed);
  let state = tetrisGame.advanceGame(tetrisGame.initialState(TETRIS_START_LEVEL), { type: "start", startLevel: TETRIS_START_LEVEL }, rng);
  let steps = 0;
  let piecesPlaced = 0;
  let singles = 0;
  let doubles = 0;
  let triples = 0;
  let tetrises = 0;

  for (let i = 0; i < actions.length && steps < TETRIS_MAX_ACTIONS; i++) {
    if (state.status !== "running") break;
    const prevLines = state.lines;
    const tok = actions[i];
    state = tetrisGame.advanceGame(state, decodeTetrisAction(tok), rng);
    steps++;
    if (tok === "HD") {
      piecesPlaced++;
      const dl = state.lines - prevLines;
      if (dl === 1) singles++;
      else if (dl === 2) doubles++;
      else if (dl === 3) triples++;
      else if (dl >= 4) tetrises++;
    }
    if (state.lines >= targetLines) break;
  }

  const solved = state.lines >= targetLines && state.status !== "gameOver";
  const deaths = state.status === "gameOver" ? 1 : 0;
  let endReason = "max_actions";
  if (state.lines >= targetLines) endReason = "target_lines_cleared";
  else if (state.status === "gameOver") endReason = "game_over";

  const canonical = {
    game: "tetris",
    seed,
    ticks: steps,
    score: state.score,
    lines_cleared: state.lines,
    level_reached: state.level,
    pieces_placed: piecesPlaced,
    singles,
    doubles,
    triples,
    tetrises,
    deaths,
    end_reason: endReason,
  };
  return {
    ...canonical,
    solved,
    actions_sha256: sha256(JSON.stringify(actions)),
    determinism_hash: sha256(JSON.stringify(canonical)),
  };
}

// ---------------------------------------------------------------------------
// PAC-MAN (Pure deterministic maze simulation, TICK_MS = 150, NO upstream RNG)
// Target: clear Level 1 with 0 deaths
// Action encoding: 0=NONE, 1=UP, 2=LEFT, 3=DOWN, 4=RIGHT
// ---------------------------------------------------------------------------
export const PACMAN_TARGET_LEVEL = 1;
export const PACMAN_TICK_HZ = Math.round(1000 / pacmanConst.TICK_MS);
export const PACMAN_MAX_TICKS = 1500;
const PAC_DIRS = ["NONE", "UP", "LEFT", "DOWN", "RIGHT"];
export const PAC_DIR_TO_CODE = { NONE: 0, UP: 1, LEFT: 2, DOWN: 3, RIGHT: 4 };

export function replayPacman(seed, actions, targetLevel = PACMAN_TARGET_LEVEL) {
  let state = pacmanGame.createInitialState({ status: "running" });
  const initialPellets = state.pellets.size + state.powerPellets.size;
  let ticks = 0;
  let deaths = 0;
  let ghostsEaten = 0;
  let levelsCleared = 0;
  let prevChain = 0;

  for (let i = 0; i < actions.length && ticks < PACMAN_MAX_TICKS; i++) {
    if (state.status === "gameOver") break;
    const dir = PAC_DIRS[actions[i]] || "NONE";
    const prevStatus = state.status;
    const prevLevel = state.level;
    const nextInput = state.status === "running"
      ? { ...state, pacman: { ...state.pacman, nextDir: dir } }
      : state;
    state = pacmanGame.advanceGame(nextInput);
    ticks++;
    if (prevStatus === "running" && state.status === "dying") deaths++;
    if (state.ghostChain > prevChain) ghostsEaten += state.ghostChain - prevChain;
    prevChain = state.ghostChain;
    if (prevStatus === "running" && state.status === "levelClear") {
      levelsCleared = Math.max(levelsCleared, prevLevel);
      if (levelsCleared >= targetLevel) break;
    }
    if (state.level > targetLevel) {
      levelsCleared = Math.max(levelsCleared, targetLevel);
      break;
    }
  }

  const pelletsRemaining = state.pellets.size + state.powerPellets.size;
  const pelletsEaten = levelsCleared >= targetLevel ? initialPellets : initialPellets - pelletsRemaining;
  const solved = levelsCleared >= targetLevel && deaths === 0;
  let endReason = "max_ticks";
  if (levelsCleared >= targetLevel) endReason = deaths === 0 ? "level_cleared" : "level_cleared_with_deaths";
  else if (state.status === "gameOver") endReason = "game_over";

  const canonical = {
    game: "pacman",
    seed,
    rng_used: false,
    ticks,
    score: state.score,
    levels_cleared: levelsCleared,
    pellets_eaten: pelletsEaten,
    pellets_total: initialPellets,
    ghosts_eaten: ghostsEaten,
    deaths,
    lives_remaining: state.lives,
    end_reason: endReason,
  };
  return {
    ...canonical,
    solved,
    actions_sha256: sha256(JSON.stringify(actions)),
    determinism_hash: sha256(JSON.stringify(canonical)),
  };
}
