import crypto from "node:crypto";
import * as h from "./core/hayao_bundle.mjs";

export const ADAPTER_ID = "ext_js_hayao_js";
export const UPSTREAM_REPO = "hellojanpacan/hayao-js";
export const COMMIT_SHA = "2522b8bc";
export const LICENSE = "MIT";

export const SMALL_FLAME_TICK_HZ = 60;
export const SMALL_FLAME_DT = 1 / 60;
export const SMALL_FLAME_MAX_TICKS = 3000;

export const LUMEN_RATING_BAND = 1800;
export const LUMEN_MAX_STEPS = 12;

export const SOKOBAN_MAX_MOVES_PER_LEVEL = 120;

export const SMALL_FLAME_ACTIONS = ["noop", "left", "right", "thrust", "left+thrust", "right+thrust"];
export const SOKOBAN_MOVE_NAMES = ["up", "down", "left", "right"];

export function sha256Json(value) {
  return "sha256:" + crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export function decodeSmallFlameAction(code) {
  const moveX = code === 1 || code === 4 ? -1 : code === 2 || code === 5 ? 1 : 0;
  const thrustHeld = code === 3 || code === 4 || code === 5;
  return { moveX, thrustHeld };
}

export function encodeSmallFlameActionStrings(list) {
  const l = list.includes("left");
  const r = list.includes("right");
  const t = list.includes("thrust");
  if (l && !r && t) return 4;
  if (r && !l && t) return 5;
  if (t) return 3;
  if (l && !r) return 1;
  if (r && !l) return 2;
  return 0;
}

export function replaySmallFlame(seed, actions, maxTicks = SMALL_FLAME_MAX_TICKS) {
  const s = h.smallFlameSpawn(h.DEFAULT_FLAME);
  let prevThrust = false;
  let deaths = 0;
  let pops = 0;
  let embersCollected = 0;
  let minFuel = s.fuel;
  let maxHeightReached = s.y;
  let endReason = "max_ticks";

  const n = Math.min(actions.length, maxTicks);
  for (let i = 0; i < n; i++) {
    const code = actions[i] | 0;
    const { moveX, thrustHeld } = decodeSmallFlameAction(code);
    const ev = h.stepFlame(
      s,
      { moveX, thrustHeld, thrustPressed: thrustHeld && !prevThrust },
      SMALL_FLAME_DT,
      h.SMALL_FLAME_MAP,
      h.DEFAULT_FLAME,
      h.EMBER_POINTS,
      h.GOAL_POINT,
    );
    prevThrust = thrustHeld;
    if (ev.popped) pops++;
    if (ev.refueled) embersCollected++;
    if (s.fuel < minFuel) minFuel = s.fuel;
    if (s.y < maxHeightReached) maxHeightReached = s.y;
    if (ev.died) {
      deaths++;
      endReason = "died";
      break;
    }
    if (ev.reachedGoal || s.won) {
      endReason = "won";
      break;
    }
  }

  const won = Boolean(s.won);
  const fuelAtWin = won ? Number(s.fuel.toFixed(6)) : Number(s.fuel.toFixed(6));
  const medal = won ? h.smallFlameMedalFor(s.fuel) : "none";
  const score = won ? Math.max(0, SMALL_FLAME_MAX_TICKS - s.ticks) : 0;
  const actionsSha256 = sha256Json(actions);
  const canonicalState = {
    game: "small_flame",
    seed,
    won,
    deaths,
    ticks: s.ticks,
    x: Number(s.x.toFixed(6)),
    y: Number(s.y.toFixed(6)),
    vx: Number(s.vx.toFixed(6)),
    vy: Number(s.vy.toFixed(6)),
    fuel: Number(s.fuel.toFixed(6)),
    emberTaken: s.emberTaken,
    pops,
    score,
    actions_sha256: actionsSha256,
  };
  return {
    game: "small_flame",
    seed,
    rng_used: false,
    solved: won && deaths === 0,
    won,
    deaths,
    ticks: s.ticks,
    fuel_at_win: fuelAtWin,
    min_fuel: Number(minFuel.toFixed(6)),
    medal,
    embers_collected: embersCollected,
    embers_total: h.EMBER_POINTS.length,
    pops,
    final_x: Number(s.x.toFixed(3)),
    final_y: Number(s.y.toFixed(3)),
    score,
    end_reason: endReason,
    actions_sha256: actionsSha256,
    determinism_hash: sha256Json(canonicalState),
  };
}

export function buildLumenLevel(seed, ratingBand = LUMEN_RATING_BAND) {
  const params = h.lumenParamsForRating(ratingBand);
  return h.lumenGenerateLevel(seed, params);
}

export function replayLumen(seed, actions, ratingBand = LUMEN_RATING_BAND) {
  const level = buildLumenLevel(seed, ratingBand);
  const target = h.lumenAllLitMask(level);
  let lit = 0;
  let sparksUsed = 0;
  let totalWaves = 0;
  let maxWaveDepth = 0;
  let invalidMoves = 0;
  let endReason = "incomplete";

  for (const cell of actions) {
    if (lit === target) break;
    if (sparksUsed >= level.sparks) {
      endReason = "spark_budget_exhausted";
      break;
    }
    if (
      !Number.isInteger(cell) ||
      cell < 0 ||
      cell >= level.width * level.height ||
      level.prisms.some((p) => p.cell === cell)
    ) {
      invalidMoves++;
      continue;
    }
    const res = h.lumenChainFrom(level, lit, cell);
    lit = res.mask;
    sparksUsed++;
    totalWaves += res.waves.length;
    if (res.waves.length > maxWaveDepth) maxWaveDepth = res.waves.length;
    if (lit === target) {
      endReason = "solved";
      break;
    }
  }

  let prismsLit = 0;
  for (let i = 0; i < level.prisms.length; i++) {
    if (lit & (1 << i)) prismsLit++;
  }
  const solved = lit === target && sparksUsed <= level.sparks;
  const score = prismsLit * 100 + (solved ? 1000 + Math.max(0, 4 - sparksUsed) * 200 + maxWaveDepth * 10 : 0);
  const actionsSha256 = sha256Json(actions);
  const canonicalState = {
    game: "lumen",
    seed,
    rating_band: ratingBand,
    level_rating: level.rating,
    prisms_total: level.prisms.length,
    sparks_budget: level.sparks,
    lit,
    prisms_lit: prismsLit,
    sparks_used: sparksUsed,
    total_waves: totalWaves,
    max_wave_depth: maxWaveDepth,
    invalid_moves: invalidMoves,
    solved,
    score,
    actions_sha256: actionsSha256,
  };

  return {
    game: "lumen",
    seed,
    rng_used: true,
    solved,
    end_reason: endReason,
    board_width: level.width,
    board_height: level.height,
    level_rating: level.rating,
    prisms_lit: prismsLit,
    prisms_total: level.prisms.length,
    sparks_used: sparksUsed,
    sparks_budget: level.sparks,
    total_waves: totalWaves,
    max_wave_depth: maxWaveDepth,
    invalid_moves: invalidMoves,
    ticks: sparksUsed,
    score,
    actions_sha256: actionsSha256,
    determinism_hash: sha256Json(canonicalState),
  };
}

export function replaySokoban(seed, actions) {
  // actions is a flat array of move codes (0=up,1=down,2=left,3=right) or -1 as level separator
  let levelIndex = 0;
  let state = h.sokobanInitialState(0);
  let levelsCleared = 0;
  let totalMoves = 0;
  let blockedMoves = 0;
  let deadEndsHit = 0;
  const levelMoves = {};

  let movesThisLevel = 0;
  for (let i = 0; i < actions.length; i++) {
    const code = actions[i];
    if (levelIndex >= h.SOKOBAN_LEVELS.length) break;
    if (code === -1) {
      // ignore explicit separator if already solved
      continue;
    }
    const moveName = SOKOBAN_MOVE_NAMES[code];
    if (!moveName) continue;
    const next = h.sokobanApplyMove(state, moveName);
    totalMoves++;
    movesThisLevel++;
    if (
      next.player.x === state.player.x &&
      next.player.y === state.player.y
    ) {
      blockedMoves++;
    }
    state = next;
    if (h.sokobanIsDead(state)) {
      deadEndsHit++;
    }
    if (h.sokobanIsSolved(state)) {
      levelsCleared++;
      levelMoves[`level_${levelIndex}`] = movesThisLevel;
      levelIndex++;
      movesThisLevel = 0;
      if (levelIndex < h.SOKOBAN_LEVELS.length) {
        state = h.sokobanInitialState(levelIndex);
      }
    }
  }

  const solved = levelsCleared === h.SOKOBAN_LEVELS.length;
  const score = levelsCleared * 1000 + (solved ? Math.max(0, 300 - totalMoves) : 0);
  const endReason = solved ? "all_levels_cleared" : deadEndsHit > 0 ? "dead_end" : "incomplete";
  const actionsSha256 = sha256Json(actions);
  const canonicalState = {
    game: "sokoban",
    seed,
    levels_cleared: levelsCleared,
    levels_total: h.SOKOBAN_LEVELS.length,
    total_moves: totalMoves,
    blocked_moves: blockedMoves,
    dead_ends_hit: deadEndsHit,
    level_moves: levelMoves,
    solved,
    score,
    actions_sha256: actionsSha256,
  };

  return {
    game: "sokoban",
    seed,
    rng_used: false,
    solved,
    end_reason: endReason,
    levels_cleared: levelsCleared,
    levels_total: h.SOKOBAN_LEVELS.length,
    total_moves: totalMoves,
    blocked_moves: blockedMoves,
    dead_ends_hit: deadEndsHit,
    level_moves: levelMoves,
    ticks: totalMoves,
    score,
    actions_sha256: actionsSha256,
    determinism_hash: sha256Json(canonicalState),
  };
}
