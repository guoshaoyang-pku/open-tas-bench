#!/usr/bin/env node
/**
 * Shared zero-duplication Node.js ESM replay bridge for TASBench Harbor tasks.
 *
 * Reads a JSON request from stdin:
 *   { "repo_root": "...", "adapter": "...", "level_id": "...", "rng_seed": 0, "actions": [...] }
 *
 * Replays the action tape directly against the shared adapter under
 * <repo_root>/harness/adapters/<adapter>/ and writes a JSON result to stdout:
 *   { "ok": true, "final_score": ..., "frames_or_moves": ..., "determinism_hash": "sha256:...", "solved": true|false, "info": {...} }
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

function readStdin() {
  return fs.readFileSync(0, "utf8");
}

function sha256Prefixed(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function assertNonEmptyArray(actions, label) {
  if (!Array.isArray(actions) || actions.length === 0) {
    throw new Error(`${label} actions must be a non-empty JSON array`);
  }
}

async function replayAlvenzeSokoban(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_alvenze_sokoban");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const levelsMod = await import(pathToFileURL(path.join(base, "levels.mjs")).href);

  const levels = levelsMod.LEVELS || levelsMod.default || [];
  const levelDef = levels.find((l) => l.id === levelId);
  if (!levelDef) {
    throw new Error(`Unknown ext_js_alvenze_sokoban level_id: ${levelId}`);
  }
  if (!Array.isArray(actions)) {
    throw new Error("actions must be a list of direction characters (U/D/L/R)");
  }
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (typeof a !== "string" || a.length !== 1 || !"UDLRudlr".includes(a)) {
      throw new Error(`Invalid sokoban action at index ${i}: ${JSON.stringify(a)}`);
    }
  }
  const res = adapterMod.runActions(levelDef, actions);
  return {
    final_score: res.finalScore,
    frames_or_moves: res.totalMoves,
    determinism_hash: res.determinismHash,
    solved: Boolean(res.solved),
    info: {
      legal: res.legal,
      pushes: res.pushes,
      blocked_moves: res.blockedMoves,
      boxes_on_goal: res.boxesOnGoal,
      actions_sha256: res.actionsSha256,
      state_sha256: res.stateSha256,
    },
  };
}

async function replayArilessRoguelike(repoRoot, levelId, rngSeed, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_ariless_roguelike");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);

  const cfg = adapterMod.SCENARIOS.find(
    (s) => s.level_id === levelId && Number(s.rng_seed) === Number(rngSeed)
  );
  if (!cfg) {
    throw new Error(`Unknown ext_js_ariless_roguelike scenario: level=${levelId} seed=${rngSeed}`);
  }
  if (!Array.isArray(actions)) {
    throw new Error("actions must be a list of card/END action strings");
  }
  const validCards = new Set(Object.keys(adapterMod.CARD_COSTS || {}));
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (typeof a !== "string" || !a) {
      throw new Error(`Invalid roguelike action at index ${i}: ${JSON.stringify(a)}`);
    }
    if (a !== "END") {
      const [cardId] = a.split("@");
      if (!validCards.has(cardId)) {
        throw new Error(`Unknown cardId in action[${i}]: ${JSON.stringify(a)}`);
      }
    }
  }
  const res = adapterMod.replayEpisode(cfg, actions);
  const solved = Boolean(res.state.isOver && res.state.winner === "hero");
  return {
    final_score: res.finalScore,
    frames_or_moves: actions.length,
    determinism_hash: res.detHash,
    solved,
    info: {
      winner: res.state.winner ?? null,
      turn: res.state.turn,
      hero_hp: res.state.hero.hp,
      is_over: res.state.isOver,
      actions_sha256: res.actionsSha,
      state_sha256: res.stateSha,
    },
  };
}

async function replayGravitySwitch(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_gravity_switch");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);

  const curated = adapterMod.getCuratedLevels();
  const entry = curated.find((item) => item.level_id === levelId);
  if (!entry) {
    throw new Error(`Unknown ext_js_gravity_switch level_id: ${levelId}`);
  }
  if (!Array.isArray(actions)) {
    throw new Error("actions must be a list of 'tick=<int> dir=<up|down|left|right>' strings");
  }
  const re = /^tick=(\d+)\s+dir=(up|down|left|right)$/;
  const schedule = [];
  for (let i = 0; i < actions.length; i++) {
    const raw = actions[i];
    if (typeof raw !== "string") {
      throw new Error(`Invalid gravity_switch action at index ${i}: ${JSON.stringify(raw)}`);
    }
    const m = raw.match(re);
    if (!m) {
      throw new Error(`Malformed gravity_switch action at index ${i}: ${JSON.stringify(raw)}`);
    }
    schedule.push({ tick: Number(m[1]), direction: m[2] });
  }
  const res = adapterMod.simulateSchedule(entry.level, schedule, adapterMod.MAX_TICKS, true);
  return {
    final_score: res.total_sim_ms,
    frames_or_moves: res.total_ticks,
    determinism_hash: res.determinism_hash,
    solved: Boolean(res.solved),
    info: {
      status: res.status,
      move_count: res.move_count,
      total_sim_ms: res.total_sim_ms,
      actions_sha256: res.actions_sha256,
      state_sha256: res.state_sha256,
    },
  };
}

async function replayHatetris(repoRoot, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_hatetris");
  const engineMod = await import(pathToFileURL(path.join(base, "engine.mjs")).href);

  assertNonEmptyArray(actions, "ext_js_hatetris");
  const allowed = new Set(["L", "R", "U", "D"]);
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !allowed.has(actions[i])) {
      throw new Error(`Invalid hatetris action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const logic = engineMod.getLogic();
  const res = logic.replayMoves(actions);
  const detHash = sha256Prefixed(
    JSON.stringify({
      score: res.score,
      well: res.well,
      gameOver: res.gameOver,
      piecesPlaced: res.piecesPlaced,
      movesApplied: res.movesApplied,
      pieceSequence: res.pieceSequence,
    })
  );
  return {
    final_score: res.score,
    frames_or_moves: res.movesApplied,
    determinism_hash: detHash,
    solved: res.score > 0,
    info: {
      pieces_placed: res.piecesPlaced,
      moves_applied: res.movesApplied,
      game_over: Boolean(res.gameOver),
    },
  };
}

async function replayCelesteLite(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_celeste_lite");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);

  assertNonEmptyArray(actions, "ext_js_celeste_lite");
  const tokenRe = /^[LRUDJXCG]*$/;
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !tokenRe.test(actions[i])) {
      throw new Error(`Invalid celeste_lite action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const res = adapterMod.runRoom(levelId, actions);
  return {
    final_score: res.ticks,
    frames_or_moves: res.ticks,
    determinism_hash: res.determinism_hash,
    solved: Boolean(res.cleared),
    info: {
      room_id: res.roomId,
      cleared: Boolean(res.cleared),
      deaths: res.deaths,
    },
  };
}

async function replayFlappyRemix(repoRoot, rngSeed, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_flappy_remix");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);

  assertNonEmptyArray(actions, "ext_js_flappy_remix");
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (
      !a ||
      typeof a !== "object" ||
      !Number.isInteger(a.tick) ||
      a.tick < 0 ||
      a.action !== "flap"
    ) {
      throw new Error(`Invalid flappy_remix action at index ${i}: ${JSON.stringify(a)}`);
    }
  }
  const res = adapterMod.replayEpisode(Number(rngSeed), actions);
  return {
    final_score: res.score,
    frames_or_moves: res.ticks,
    determinism_hash: res.determinism_hash,
    solved: Boolean(res.cleared_target),
    info: {
      pipes_cleared: res.pipes_cleared,
      alive: res.alive,
      flaps: res.flaps,
      cadence_valid: res.cadence_valid,
      actions_sha256: res.actions_sha256,
    },
  };
}

async function replayGolf2DDemo(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_golf_2d_demo");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);

  assertNonEmptyArray(actions, "ext_js_golf_2d_demo");
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (
      !a ||
      typeof a !== "object" ||
      typeof a.angle !== "number" ||
      !Number.isFinite(a.angle) ||
      typeof a.power !== "number" ||
      !Number.isFinite(a.power) ||
      a.power < 0 ||
      a.power > 1
    ) {
      throw new Error(`Invalid golf_2d_demo shot at index ${i}: ${JSON.stringify(a)}`);
    }
  }
  const res = adapterMod.replayObject({ level_id: levelId, actions });
  return {
    final_score: res.total_strokes,
    frames_or_moves: res.shots_used,
    determinism_hash: res.determinism_hash,
    solved: Boolean(res.sunk ?? res.all_sunk),
    info: {
      par: res.par ?? res.total_par,
      total_strokes: res.total_strokes,
      penalty_strokes: res.penalty_strokes,
      actions_sha256: res.actions_sha256,
    },
  };
}

async function replayBridges(repoRoot, levelId, rngSeed, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_bridges");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const puzzles = JSON.parse(fs.readFileSync(path.join(base, "puzzles.json"), "utf8"));
  const puzzle = puzzles.find((p) => p.level_id === levelId);
  if (!puzzle) {
    throw new Error(`Unknown ext_js_bridges level_id: ${levelId}`);
  }
  assertNonEmptyArray(actions, "ext_js_bridges");
  const actRe = /^B:\d+-\d+:[012]$/;
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !actRe.test(actions[i])) {
      throw new Error(`Invalid bridges action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const rep = adapterMod.replayPuzzle(puzzle, actions);
  const seed = Number.isFinite(Number(rngSeed)) ? Number(rngSeed) : puzzle.rng_seed;
  const detHash = adapterMod.computeDeterminismHash(puzzle.level_id, seed, actions, rep.stateSha256);
  const moves = actions.length;
  const finalScore = rep.solved ? moves : moves + 10000;
  return {
    final_score: finalScore,
    frames_or_moves: moves,
    determinism_hash: detHash,
    solved: Boolean(rep.solved),
    info: {
      connected: rep.connected,
      errors: rep.errors,
      unsatisfied_islands: rep.unsatisfiedIslands,
      total_bridges: rep.totalBridges,
      actions_sha256: rep.actionsSha256,
      state_sha256: rep.stateSha256,
    },
  };
}

async function replayRuleShift(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_ruleshift");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);

  assertNonEmptyArray(actions, "ext_js_ruleshift");
  const allowed = new Set(["UP", "DOWN", "LEFT", "RIGHT", "RESPAWN"]);
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !allowed.has(actions[i])) {
      throw new Error(`Invalid ruleshift action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const level = adapterMod.getLevelById(levelId);
  const res = adapterMod.runLevel(level, actions);
  return {
    final_score: res.frames_or_moves,
    frames_or_moves: res.frames_or_moves,
    determinism_hash: res.determinism_hash,
    solved: Boolean(res.cleared),
    info: {
      outcome: res.outcome,
      moves: res.moves,
      respawns: res.respawns,
      deaths: res.deaths,
      actions_sha256: res.actions_sha256,
    },
  };
}

async function replaySupaplex(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_supaplex");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);

  const levels = adapterMod.listLevels();
  const entry = levels.find((l) => l.level_id === levelId);
  if (!entry) {
    throw new Error(`Unknown ext_js_supaplex level_id: ${levelId}`);
  }
  assertNonEmptyArray(actions, "ext_js_supaplex");
  const allowed = new Set(["U", "D", "L", "R", "N"]);
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !allowed.has(actions[i])) {
      throw new Error(`Invalid supaplex action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const res = adapterMod.runReplay(entry.index, actions);
  return {
    final_score: res.ticks,
    frames_or_moves: res.ticks,
    determinism_hash: res.determinism_hash,
    solved: Boolean(res.cleared),
    info: {
      level_name: res.level_name,
      infotrons_collected: res.infotrons_collected,
      deaths: res.deaths,
      actions_sha256: res.actions_sha256,
    },
  };
}

async function replayUniversalPicross(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_universal_picross");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const levelsMod = await import(pathToFileURL(path.join(base, "levels.mjs")).href);

  const spec = (levelsMod.LEVELS || []).find((l) => l.level_id === levelId);
  if (!spec) {
    throw new Error(`Unknown ext_js_universal_picross level_id: ${levelId}`);
  }
  assertNonEmptyArray(actions, "ext_js_universal_picross");
  const strokeRe = /^(H \d+ \d+ \d+|V \d+ \d+ \d+|F \d+ \d+)$/;
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !strokeRe.test(actions[i].trim())) {
      throw new Error(`Invalid universal_picross stroke at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const built = adapterMod.buildPuzzle(spec);
  const res = adapterMod.replayActions(built, actions);
  return {
    final_score: res.final_score,
    frames_or_moves: res.strokes,
    determinism_hash: res.determinism_hash,
    solved: Boolean(res.solved),
    info: {
      mistakes: res.mistakes,
      invalid_actions: res.invalid_actions,
      clues_match: res.clues_match,
      actions_sha256: res.actions_sha256,
      state_sha256: res.state_sha256,
    },
  };
}

async function replayReduxTetris(repoRoot, rngSeed, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_redux_tetris");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);

  assertNonEmptyArray(actions, "ext_js_redux_tetris");
  const allowed = new Set(["T", "L", "R", "U", "D"]);
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !allowed.has(actions[i])) {
      throw new Error(`Invalid redux_tetris action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const res = adapterMod.replayActions(Number(rngSeed), actions);
  return {
    final_score: res.score,
    frames_or_moves: res.frames_or_moves,
    determinism_hash: res.determinism_hash,
    solved: !res.gameover,
    info: {
      gameover: Boolean(res.gameover),
      pieces_spawned: res.piecesSpawned,
      lines_cleared: res.linesCleared,
      actions_sha256: res.actions_sha256,
    },
  };
}

async function replaySokobun(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_sokobun");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const levelsMod = await import(pathToFileURL(path.join(base, "levels.mjs")).href);

  const levelDef = (levelsMod.LEVELS || []).find((l) => l.id === levelId);
  if (!levelDef) {
    throw new Error(`Unknown ext_js_sokobun level_id: ${levelId}`);
  }
  assertNonEmptyArray(actions, "ext_js_sokobun");
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (typeof a !== "string" || a.length !== 1 || !"UDLRudlr".includes(a)) {
      throw new Error(`Invalid sokobun action at index ${i}: ${JSON.stringify(a)}`);
    }
  }
  const res = adapterMod.runActions(levelDef, actions);
  return {
    final_score: res.finalScore,
    frames_or_moves: res.totalMoves,
    determinism_hash: res.determinismHash,
    solved: Boolean(res.solved),
    info: {
      legal: res.legal,
      pushes: res.pushes,
      blocked_moves: res.blockedMoves,
      boxes_on_goal: res.boxesOnGoal,
      actions_sha256: res.actionsSha256,
      state_sha256: res.stateSha256,
    },
  };
}

async function replayTriquiEngine(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_triqui_engine");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);

  const roomId = levelId.startsWith("triqui_") ? levelId.slice("triqui_".length) : levelId;
  if (!adapterMod.ROOMS[roomId]) {
    throw new Error(`Unknown ext_js_triqui_engine room/level_id: ${levelId}`);
  }
  assertNonEmptyArray(actions, "ext_js_triqui_engine");
  const tokenRe = /^(_|[LRUDJX]+)$/;
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !tokenRe.test(actions[i])) {
      throw new Error(`Invalid triqui_engine action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const res = adapterMod.replayActions(roomId, actions, true);
  return {
    final_score: res.ticks,
    frames_or_moves: res.ticks,
    determinism_hash: res.determinismHash,
    solved: Boolean(res.cleared),
    info: {
      room_id: roomId,
      cleared: Boolean(res.cleared),
      deaths: res.deaths,
      actions_sha256: res.actionsSha256,
    },
  };
}

async function replayPirateCup(repoRoot, rngSeed, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_pirate_cup");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);

  assertNonEmptyArray(actions, "ext_js_pirate_cup");
  const actRe = /^(SUBMIT:\d+|MOVE:(forward|laneIn|laneOut)|FLOG:[01]|ATTACK:[a-zA-Z0-9_-]+|PASS|CREW_MOVE:[a-zA-Z0-9_-]+|HIJACK:[a-zA-Z0-9_-]+|CREW_WAIT|CREW_RETIRE|END_TURN)$/;
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !actRe.test(actions[i])) {
      throw new Error(`Invalid pirate_cup action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const res = adapterMod.runReplay(Number(rngSeed), actions);
  return {
    final_score: res.turns,
    frames_or_moves: res.player1_actions,
    determinism_hash: res.determinism_hash,
    solved: Boolean(res.player1_won),
    info: {
      winner_id: res.winner_id,
      player1_rank: res.player1_rank,
      turns: res.turns,
      actions_sha256: res.actions_sha256,
    },
  };
}

async function replayStarDefender(repoRoot, rngSeed, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_star_defender");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);

  assertNonEmptyArray(actions, "ext_js_star_defender");
  const allowed = new Set(adapterMod.ACTION_CODES || [".", "L", "R", "F", "LF", "RF"]);
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !allowed.has(actions[i])) {
      throw new Error(`Invalid star_defender action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const res = adapterMod.simulate({ seed: Number(rngSeed), actions });
  return {
    final_score: res.score,
    frames_or_moves: res.ticks,
    determinism_hash: res.determinism_hash,
    solved: Boolean(res.solved),
    info: {
      waves_cleared: res.waves_cleared,
      kills: res.kills,
      deaths: res.deaths,
      end_reason: res.end_reason,
      actions_sha256: res.actions_sha256,
    },
  };
}

async function replaySpeedyBird(repoRoot, rngSeed, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_speedy_bird");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);

  assertNonEmptyArray(actions, "ext_js_speedy_bird");
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (
      !a ||
      typeof a !== "object" ||
      !Number.isInteger(a.tick) ||
      a.tick < 0 ||
      a.action !== "flap"
    ) {
      throw new Error(`Invalid speedy_bird action at index ${i}: ${JSON.stringify(a)}`);
    }
  }
  const res = adapterMod.replayEpisode(Number(rngSeed), actions);
  return {
    final_score: res.score,
    frames_or_moves: res.ticks,
    determinism_hash: res.determinism_hash,
    solved: Boolean(res.cleared_target),
    info: {
      pipes_cleared: res.pipes_cleared,
      alive: res.alive,
      flaps: res.flaps,
      cadence_valid: res.cadence_valid,
      actions_sha256: res.actions_sha256,
    },
  };
}

async function replayWebGameTD(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_web_game_td");
  const engineMod = await import(pathToFileURL(path.join(base, "engine.mjs")).href);
  const scenariosMod = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);

  const scenario = (scenariosMod.SCENARIOS || []).find((s) => s.level_id === levelId);
  if (!scenario) {
    throw new Error(`Unknown ext_js_web_game_td level_id: ${levelId}`);
  }
  assertNonEmptyArray(actions, "ext_js_web_game_td");
  const allowedTypes = new Set(["placeTower", "upgradeTower", "sellTower", "startNextWave"]);
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (
      !a ||
      typeof a !== "object" ||
      !Number.isInteger(a.tick) ||
      a.tick < 0 ||
      !allowedTypes.has(a.type)
    ) {
      throw new Error(`Invalid web_game_td action at index ${i}: ${JSON.stringify(a)}`);
    }
  }
  const summary = engineMod.replayActions(scenario, actions);
  const actionsSha = sha256Prefixed(JSON.stringify(actions));
  const detPayload = {
    game_id: "ext_js_web_game_td",
    commit_sha: "f2eb082a21bd42ed37794ba6eea766610080f2f9",
    level_id: scenario.level_id,
    rng_seed: scenario.rng_seed,
    tick_rate_hz: engineMod.FRAMERATE,
    actions_sha256: actionsSha,
    state_sha256: summary.state_sha256,
  };
  const detHash = sha256Prefixed(JSON.stringify(detPayload));
  return {
    final_score: summary.waves_cleared,
    frames_or_moves: summary.ticks,
    determinism_hash: detHash,
    solved: Boolean(summary.solved),
    info: {
      status: summary.status,
      waves_cleared: summary.waves_cleared,
      lives_remaining: summary.lives_remaining,
      game_score: summary.score,
      actions_sha256: actionsSha,
      state_sha256: summary.state_sha256,
    },
  };
}


async function replayRushengNonogram(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_rusheng_nonogram");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const levelsMod = await import(pathToFileURL(path.join(base, "levels.mjs")).href);

  const spec = (levelsMod.LEVELS || []).find((l) => l.level_id === levelId);
  if (!spec) {
    throw new Error(`Unknown ext_js_rusheng_nonogram level_id: ${levelId}`);
  }
  assertNonEmptyArray(actions, "ext_js_rusheng_nonogram");
  const strokeRe = /^(H \d+ \d+ \d+|V \d+ \d+ \d+|F \d+ \d+)$/;
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !strokeRe.test(actions[i].trim())) {
      throw new Error(`Invalid rusheng_nonogram stroke at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const built = adapterMod.buildPuzzle(spec);
  const res = adapterMod.replayActions(built.puzzle, actions);
  return {
    final_score: res.final_score,
    frames_or_moves: res.strokes,
    determinism_hash: res.determinism_hash,
    solved: Boolean(res.solved),
    info: {
      mistakes: res.mistakes,
      invalid_actions: res.invalid_actions,
      clues_match: res.clues_match,
      actions_sha256: res.actions_sha256,
      state_sha256: res.state_sha256,
    },
  };
}

async function replayFantasyTD(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_fantasy_td");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const levelsMod = await import(pathToFileURL(path.join(base, "levels.mjs")).href);

  const level = (levelsMod.LEVELS || []).find((l) => l.level_id === levelId);
  if (!level) {
    throw new Error(`Unknown ext_js_fantasy_td level_id: ${levelId}`);
  }
  assertNonEmptyArray(actions, "ext_js_fantasy_td");
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (!a || typeof a !== "object" || !Number.isInteger(a.t) || a.t < 0 || !a.cmd || typeof a.cmd !== "object") {
      throw new Error(`Invalid fantasy_td action at index ${i}: ${JSON.stringify(a)}`);
    }
  }
  const res = adapterMod.replayActions(level, actions);
  return {
    final_score: res.score,
    frames_or_moves: res.ticks,
    determinism_hash: res.determinism_hash,
    solved: Boolean(res.cleared),
    info: {
      cleared: Boolean(res.cleared),
      actions_sha256: res.actions_sha256,
    },
  };
}

async function replayRoguefut(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_roguefut");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const levelsMod = await import(pathToFileURL(path.join(base, "levels.mjs")).href);

  const scenario = (levelsMod.SCENARIOS || []).find((s) => s.id === levelId);
  if (!scenario) {
    throw new Error(`Unknown ext_js_roguefut level_id: ${levelId}`);
  }
  assertNonEmptyArray(actions, "ext_js_roguefut");
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (!a || typeof a !== "object" || typeof a.tipo !== "string" || !a.tipo) {
      throw new Error(`Invalid roguefut action at index ${i}: ${JSON.stringify(a)}`);
    }
  }
  const res = adapterMod.replayAndHash(scenario, actions);
  return {
    final_score: res.finalScore,
    frames_or_moves: res.totalActions,
    determinism_hash: res.determinismHash,
    solved: Boolean(res.solved),
    info: {
      matches_won: res.matchesWon,
      divisions_cleared: res.divisionsCleared,
      total_goals: res.totalGoals,
      actions_sha256: res.actionsSha256,
      state_sha256: res.stateSha256,
    },
  };
}

async function replaySokosolve(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_sokosolve");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);

  const level = adapterMod.getLevel(levelId);
  if (!level) {
    throw new Error(`Unknown ext_js_sokosolve level_id: ${levelId}`);
  }
  assertNonEmptyArray(actions, "ext_js_sokosolve");
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (typeof a !== "string" || a.length !== 1 || !"UDLRudlr".includes(a)) {
      throw new Error(`Invalid sokosolve action at index ${i}: ${JSON.stringify(a)}`);
    }
  }
  const res = adapterMod.replayActions(level, actions);
  return {
    final_score: res.final_score,
    frames_or_moves: res.total_moves,
    determinism_hash: res.determinism_hash,
    solved: Boolean(res.solved),
    info: {
      pushes: res.pushes,
      blocked_moves: res.blocked_moves,
      boxes_on_goal: res.boxes_on_goal,
      actions_sha256: res.actions_sha256,
      state_sha256: res.state_sha256,
    },
  };
}

async function replaySoksol(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_soksol");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const levelsMod = await import(pathToFileURL(path.join(base, "levels.mjs")).href);

  const level = (levelsMod.LEVELS || []).find((l) => l.id === levelId);
  if (!level) {
    throw new Error(`Unknown ext_js_soksol level_id: ${levelId}`);
  }
  assertNonEmptyArray(actions, "ext_js_soksol");
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (typeof a !== "string" || a.length !== 1 || !"UDLRudlr".includes(a)) {
      throw new Error(`Invalid soksol action at index ${i}: ${JSON.stringify(a)}`);
    }
  }
  const res = adapterMod.replayActions(level, actions);
  return {
    final_score: res.finalScore,
    frames_or_moves: res.totalMoves,
    determinism_hash: res.determinismHash,
    solved: Boolean(res.solved),
    info: {
      pushes: res.pushes,
      blocked_moves: res.blockedMoves,
      boxes_on_goal: res.boxesOnGoal,
      actions_sha256: res.actionsSha256,
      state_sha256: res.stateSha256,
    },
  };
}

async function replayCh3cocoohSokoban(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_ch3cocooh_sokoban");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const levelsMod = await import(pathToFileURL(path.join(base, "levels.mjs")).href);

  const level = (levelsMod.LEVELS || []).find((l) => l.id === levelId);
  if (!level) {
    throw new Error(`Unknown ext_js_ch3cocooh_sokoban level_id: ${levelId}`);
  }
  assertNonEmptyArray(actions, "ext_js_ch3cocooh_sokoban");
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (typeof a !== "string" || a.length !== 1 || !"UDLRudlr".includes(a)) {
      throw new Error(`Invalid ch3cocooh_sokoban action at index ${i}: ${JSON.stringify(a)}`);
    }
  }
  const res = adapterMod.runActions(level, actions);
  return {
    final_score: res.finalScore,
    frames_or_moves: res.totalMoves,
    determinism_hash: res.determinismHash,
    solved: Boolean(res.solved),
    info: {
      pushes: res.pushes,
      blocked_moves: res.blockedMoves,
      boxes_on_goal: res.boxesOnGoal,
      actions_sha256: res.actionsSha256,
      state_sha256: res.stateSha256,
    },
  };
}

async function replayBridgesSolver(repoRoot, levelId, rngSeed, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_bridges_solver");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const puzzles = JSON.parse(fs.readFileSync(path.join(base, "puzzles.json"), "utf8"));
  const puzzle = puzzles.find((p) => p.level_id === levelId);
  if (!puzzle) {
    throw new Error(`Unknown ext_js_bridges_solver level_id: ${levelId}`);
  }
  assertNonEmptyArray(actions, "ext_js_bridges_solver");
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (
      !a ||
      typeof a !== "object" ||
      !Number.isInteger(a.r1) ||
      !Number.isInteger(a.c1) ||
      !Number.isInteger(a.r2) ||
      !Number.isInteger(a.c2) ||
      !Number.isInteger(a.count) ||
      a.count < 0 ||
      a.count > 2
    ) {
      throw new Error(`Invalid bridges_solver action at index ${i}: ${JSON.stringify(a)}`);
    }
  }
  const rep = adapterMod.replayPuzzle(puzzle, actions);
  const seed = Number.isFinite(Number(rngSeed)) ? Number(rngSeed) : puzzle.rng_seed;
  const detHash = adapterMod.computeDeterminismHash(puzzle.level_id, seed, actions, rep.stateSha256);
  const moves = actions.length;
  const finalScore = rep.solved ? moves : moves + 10000;
  return {
    final_score: finalScore,
    frames_or_moves: moves,
    determinism_hash: detHash,
    solved: Boolean(rep.solved),
    info: {
      connected: rep.connected,
      errors: rep.errors,
      total_bridges: rep.totalBridges,
      actions_sha256: rep.actionsSha256,
      state_sha256: rep.stateSha256,
    },
  };
}

async function replaySimpleTetris(repoRoot, rngSeed, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_simple_tetris");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);

  assertNonEmptyArray(actions, "ext_js_simple_tetris");
  const allowed = new Set(["L", "R", "U", "D", "T", "K", "W", "S", "H"]);
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !allowed.has(actions[i])) {
      throw new Error(`Invalid simple_tetris action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const res = adapterMod.replayActions(Number(rngSeed), actions);
  return {
    final_score: res.score,
    frames_or_moves: res.frames_or_moves,
    determinism_hash: res.determinism_hash,
    solved: !res.gameover,
    info: {
      gameover: Boolean(res.gameover),
      pieces_locked: res.piecesLocked,
      lines_cleared: res.linesCleared,
      actions_sha256: res.actions_sha256,
    },
  };
}

async function replayTsTetris(repoRoot, rngSeed, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_ts_tetris");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);

  assertNonEmptyArray(actions, "ext_js_ts_tetris");
  const allowed = new Set(["L", "R", "W", "C", "H", "K", "D", "S", "T", "N"]);
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !allowed.has(actions[i])) {
      throw new Error(`Invalid ts_tetris action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const res = adapterMod.replayAndHash(Number(rngSeed), actions);
  return {
    final_score: res.state.score,
    frames_or_moves: res.steps,
    determinism_hash: res.determinism_hash,
    solved: res.state.phase !== "gameover",
    info: {
      phase: res.state.phase,
      lines: res.state.lines,
      pieces: res.state.stats.pieces,
      actions_sha256: res.actions_sha256,
      state_sha256: res.state_sha256,
    },
  };
}

async function replayKaijuPinball(repoRoot, rngSeed, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_kaiju_pinball");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);

  assertNonEmptyArray(actions, "ext_js_kaiju_pinball");
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (!Number.isInteger(a) || a < 0 || a > 15) {
      throw new Error(`Invalid kaiju_pinball action bitmask at index ${i}: ${JSON.stringify(a)}`);
    }
  }
  const res = adapterMod.replayActions(Number(rngSeed), actions);
  return {
    final_score: res.summary.score,
    frames_or_moves: actions.length,
    determinism_hash: res.determinism_hash,
    solved: res.summary.score > 0,
    info: {
      summary: res.summary,
      actions_sha256: res.actions_sha256,
    },
  };
}

async function replayJevFlightCombat(repoRoot, levelId, rngSeed, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_jev_flight_combat");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);

  assertNonEmptyArray(actions, "ext_js_jev_flight_combat");
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (!Array.isArray(a) || a.length !== 7 || typeof a[0] !== "number" || !Number.isFinite(a[0])) {
      throw new Error(`Invalid jev_flight_combat action at index ${i}: ${JSON.stringify(a)}`);
    }
  }
  const mission = levelId.includes("_seed") ? levelId.slice(0, levelId.indexOf("_seed")) : levelId;
  const res = adapterMod.replayActions(mission, Number(rngSeed), actions, levelId);
  return {
    final_score: res.stats.finish_ticks,
    frames_or_moves: res.stats.finish_ticks,
    determinism_hash: res.hashes.determinism_hash,
    solved: Boolean(res.stats.won),
    info: {
      status: res.stats.status,
      kills: res.stats.kills,
      score: res.stats.score,
      actions_sha256: res.hashes.actions_sha256,
    },
  };
}

async function replayPinertia(repoRoot, levelId, rngSeed, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_pinertia");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);

  assertNonEmptyArray(actions, "ext_js_pinertia");
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (
      !a ||
      typeof a !== "object" ||
      !Number.isInteger(a.step) ||
      a.step < 0 ||
      typeof a.id !== "string" ||
      typeof a.on !== "boolean"
    ) {
      throw new Error(`Invalid pinertia action at index ${i}: ${JSON.stringify(a)}`);
    }
  }
  const isAim = levelId.startsWith("aim_target");
  const res = isAim
    ? adapterMod.replayAimTarget(Number(rngSeed), actions)
    : adapterMod.replayTinyTable(Number(rngSeed), actions);
  return {
    final_score: res.score,
    frames_or_moves: res.frames_or_moves,
    determinism_hash: res.determinism_hash,
    solved: isAim ? Boolean(res.hit) : res.score > 0,
    info: isAim
      ? { hit: Boolean(res.hit), hit_step: res.hit_step }
      : { bumper_hits: res.bumper_hits, balls_left: res.balls_left },
  };
}

async function replayKarakuri(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_karakuri");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);

  const sc = (adapterMod.SCENARIOS || []).find((s) => s.level_id === levelId);
  if (!sc) {
    throw new Error(`Unknown ext_js_karakuri level_id: ${levelId}`);
  }
  assertNonEmptyArray(actions, "ext_js_karakuri");
  let res;
  if (sc.kind === "rope_cut") {
    const re = /^tick=(\d+)\s+cut\s+rope=(\d+)\s+link=(\d+)$/;
    const plan = actions.map((raw, i) => {
      if (typeof raw !== "string") throw new Error(`Invalid karakuri rope_cut action[${i}]`);
      const m = raw.match(re);
      if (!m) throw new Error(`Malformed karakuri rope_cut action[${i}]: ${JSON.stringify(raw)}`);
      return { at: Number(m[1]), rope: Number(m[2]), link: Number(m[3]) };
    });
    res = adapterMod.simulateRopeCut(sc.index, plan);
  } else {
    const re = /^tick=(\d+)\s+pull\s+pin=(\d+)$/;
    const plan = actions.map((raw, i) => {
      if (typeof raw !== "string") throw new Error(`Invalid karakuri pin_rescue action[${i}]`);
      const m = raw.match(re);
      if (!m) throw new Error(`Malformed karakuri pin_rescue action[${i}]: ${JSON.stringify(raw)}`);
      return { at: Number(m[1]), pin: Number(m[2]) };
    });
    res = adapterMod.simulatePinRescueTimed(sc.index, plan);
  }
  return {
    final_score: res.ticks,
    frames_or_moves: res.ticks,
    determinism_hash: res.determinism_hash,
    solved: Boolean(res.solved),
    info: {
      status: res.status,
      actions_sha256: res.actions_sha256,
      state_sha256: res.state_sha256,
    },
  };
}

async function replayVoxelDungeon(repoRoot, rngSeed, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_voxel_dungeon");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);

  assertNonEmptyArray(actions, "ext_js_voxel_dungeon");
  const tokRe = /^[.UDLRWASDFX]*$/;
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !tokRe.test(actions[i])) {
      throw new Error(`Invalid voxel_dungeon action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const res = adapterMod.runActions(Number(rngSeed), actions);
  return {
    final_score: res.final_score,
    frames_or_moves: res.ticks_elapsed,
    determinism_hash: res.determinism_hash,
    solved: Boolean(res.alive),
    info: {
      floor: res.floor,
      kills: res.kills,
      gold: res.gold,
      alive: Boolean(res.alive),
      actions_sha256: res.actions_sha256,
    },
  };
}

async function replayTetrisAiLeeyiyuan(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_tetrisai_leeyiyuan");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);

  const scenario = (adapterMod.SCENARIOS || []).find((s) => s.level_id === levelId);
  if (!scenario) {
    throw new Error(`Unknown ext_js_tetrisai_leeyiyuan level_id: ${levelId}`);
  }
  assertNonEmptyArray(actions, "ext_js_tetrisai_leeyiyuan");
  const allowed = new Set(["L", "R", "ROT", "DROP"]);
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !allowed.has(actions[i])) {
      throw new Error(`Invalid tetrisai_leeyiyuan action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const engine = adapterMod.loadEngine();
  const res = adapterMod.replayActions(engine, scenario, actions);
  return {
    final_score: res.linesCleared,
    frames_or_moves: actions.length,
    determinism_hash: res.detHash,
    solved: Boolean(res.solved),
    info: {
      pieces_locked: res.piecesLocked,
      end_reason: res.endReason,
      actions_sha256: res.actionsSha,
      state_sha256: res.stateSha,
    },
  };
}

async function replayRogueliteCore(repoRoot, rngSeed, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_roguelite_core");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);

  assertNonEmptyArray(actions, "ext_js_roguelite_core");
  const actRe = /^([UDLR]|[A-Z]:[a-zA-Z0-9_:-]+)$/;
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !actRe.test(actions[i])) {
      throw new Error(`Invalid roguelite_core action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const res = adapterMod.runReplay(Number(rngSeed), actions);
  return {
    final_score: res.finalScore,
    frames_or_moves: res.framesOrMoves,
    determinism_hash: res.determinismHash,
    solved: Boolean(res.solved),
    info: {
      outcome: res.outcome,
      battles_won: res.battlesWon,
      map_reached: res.mapReached,
      actions_sha256: res.actionsSha256,
      state_sha256: res.stateSha256,
    },
  };
}

async function main() {
  try {
    const req = JSON.parse(readStdin());
    const { repo_root: repoRoot, adapter, level_id: levelId, rng_seed: rngSeed, actions } = req;
    let result;
    if (adapter === "ext_js_alvenze_sokoban") {
      result = await replayAlvenzeSokoban(repoRoot, levelId, actions);
    } else if (adapter === "ext_js_ariless_roguelike") {
      result = await replayArilessRoguelike(repoRoot, levelId, rngSeed, actions);
    } else if (adapter === "ext_js_gravity_switch") {
      result = await replayGravitySwitch(repoRoot, levelId, actions);
    } else if (adapter === "ext_js_hatetris") {
      result = await replayHatetris(repoRoot, actions);
    } else if (adapter === "ext_js_celeste_lite") {
      result = await replayCelesteLite(repoRoot, levelId, actions);
    } else if (adapter === "ext_js_flappy_remix") {
      result = await replayFlappyRemix(repoRoot, rngSeed, actions);
    } else if (adapter === "ext_js_golf_2d_demo") {
      result = await replayGolf2DDemo(repoRoot, levelId, actions);
    } else if (adapter === "ext_js_bridges") {
      result = await replayBridges(repoRoot, levelId, rngSeed, actions);
    } else if (adapter === "ext_js_ruleshift") {
      result = await replayRuleShift(repoRoot, levelId, actions);
    } else if (adapter === "ext_js_supaplex") {
      result = await replaySupaplex(repoRoot, levelId, actions);
    } else if (adapter === "ext_js_universal_picross") {
      result = await replayUniversalPicross(repoRoot, levelId, actions);
    } else if (adapter === "ext_js_redux_tetris") {
      result = await replayReduxTetris(repoRoot, rngSeed, actions);
    } else if (adapter === "ext_js_sokobun") {
      result = await replaySokobun(repoRoot, levelId, actions);
    } else if (adapter === "ext_js_triqui_engine") {
      result = await replayTriquiEngine(repoRoot, levelId, actions);
    } else if (adapter === "ext_js_pirate_cup") {
      result = await replayPirateCup(repoRoot, rngSeed, actions);
    } else if (adapter === "ext_js_star_defender") {
      result = await replayStarDefender(repoRoot, rngSeed, actions);
    } else if (adapter === "ext_js_speedy_bird") {
      result = await replaySpeedyBird(repoRoot, rngSeed, actions);
    } else if (adapter === "ext_js_web_game_td") {
      result = await replayWebGameTD(repoRoot, levelId, actions);
    } else if (adapter === "ext_js_rusheng_nonogram") {
      result = await replayRushengNonogram(repoRoot, levelId, actions);
    } else if (adapter === "ext_js_fantasy_td") {
      result = await replayFantasyTD(repoRoot, levelId, actions);
    } else if (adapter === "ext_js_roguefut") {
      result = await replayRoguefut(repoRoot, levelId, actions);
    } else if (adapter === "ext_js_sokosolve") {
      result = await replaySokosolve(repoRoot, levelId, actions);
    } else if (adapter === "ext_js_soksol") {
      result = await replaySoksol(repoRoot, levelId, actions);
    } else if (adapter === "ext_js_ch3cocooh_sokoban") {
      result = await replayCh3cocoohSokoban(repoRoot, levelId, actions);
    } else if (adapter === "ext_js_bridges_solver") {
      result = await replayBridgesSolver(repoRoot, levelId, rngSeed, actions);
    } else if (adapter === "ext_js_simple_tetris") {
      result = await replaySimpleTetris(repoRoot, rngSeed, actions);
    } else if (adapter === "ext_js_ts_tetris") {
      result = await replayTsTetris(repoRoot, rngSeed, actions);
    } else if (adapter === "ext_js_kaiju_pinball") {
      result = await replayKaijuPinball(repoRoot, rngSeed, actions);
    } else if (adapter === "ext_js_jev_flight_combat") {
      result = await replayJevFlightCombat(repoRoot, levelId, rngSeed, actions);
    } else if (adapter === "ext_js_pinertia") {
      result = await replayPinertia(repoRoot, levelId, rngSeed, actions);
    } else if (adapter === "ext_js_karakuri") {
      result = await replayKarakuri(repoRoot, levelId, actions);
    } else if (adapter === "ext_js_voxel_dungeon") {
      result = await replayVoxelDungeon(repoRoot, rngSeed, actions);
    } else if (adapter === "ext_js_tetrisai_leeyiyuan") {
      result = await replayTetrisAiLeeyiyuan(repoRoot, levelId, actions);
    } else if (adapter === "ext_js_roguelite_core") {
      result = await replayRogueliteCore(repoRoot, rngSeed, actions);
    } else {
      throw new Error(`Unsupported JS adapter: ${adapter}`);
    }
    process.stdout.write(JSON.stringify({ ok: true, ...result }) + "\n");
  } catch (err) {
    process.stdout.write(
      JSON.stringify({
        ok: false,
        error: err && err.message ? err.message : String(err),
      }) + "\n"
    );
    process.exit(1);
  }
}

main();
