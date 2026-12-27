#!/usr/bin/env node
/**
 * Shared zero-duplication Node.js ESM/CJS/TS replay bridge for Wave 5 Harbor v1.0 tasks.
 *
 * Reads a JSON request from stdin:
 *   { "repo_root": "...", "adapter": "...", "level_id": "...", "rng_seed": 0, "actions": [...], "replay_params": {...} }
 *
 * Replays the action tape directly against the shared vendored adapter under
 * <repo_root>/harness/adapters/<adapter>/ and writes a JSON result to stdout:
 *   { "ok": true, "final_score": ..., "frames_or_moves": ..., "determinism_hash": "sha256:...", "solved": true|false, "info": {...} }
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);

function readStdin() {
  return fs.readFileSync(0, "utf8");
}

function sha256Prefixed(val) {
  const s = typeof val === "string" ? val : JSON.stringify(val);
  return "sha256:" + crypto.createHash("sha256").update(s, "utf8").digest("hex");
}

function assertNonEmptyArray(actions, label) {
  if (!Array.isArray(actions) || actions.length === 0) {
    throw new Error(`${label} actions must be a non-empty JSON array`);
  }
}

// ===========================================================================
// TS ADAPTERS (5 pure-replayable TypeScript strip-mode adapters)
// ===========================================================================

async function replayTsMatch3Cascading(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_ts_match3_cascading");
  await import(pathToFileURL(path.join(base, "ts_shim.mjs")).href);
  const { SCENARIOS } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const scenario = SCENARIOS.find((s) => s.level_id === levelId);
  if (!scenario) throw new Error(`Unknown ext_ts_match3_cascading level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_ts_match3_cascading");
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !/^\d+,\d+->\d+,\d+$/.test(actions[i])) {
      throw new Error(`Invalid match3 swap at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const res = adapterMod.replayActions(scenario, actions);
  return {
    final_score: res.final_score,
    frames_or_moves: res.moves_used,
    determinism_hash: res.determinism_hash,
    solved: Boolean(res.solved),
    info: { total_cascades: res.total_cascades, total_matched: res.total_matched },
  };
}

async function replayTsRippleEffect(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_ts_ripple_effect");
  const { SCENARIOS } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const scenario = SCENARIOS.find((s) => s.level_id === levelId);
  if (!scenario) throw new Error(`Unknown ext_ts_ripple_effect level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_ts_ripple_effect");
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !/^fill:\d+,\d+=\d+$/.test(actions[i])) {
      throw new Error(`Invalid ripple_effect action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const res = adapterMod.replayActions(scenario, actions);
  if (res.invalid_step !== null) {
    throw new Error(`Illegal ripple_effect move: ${res.invalid_step}`);
  }
  return {
    final_score: res.final_score,
    frames_or_moves: res.moves_used,
    determinism_hash: res.determinism_hash,
    solved: Boolean(res.solved),
    info: { total_cells: res.total_cells },
  };
}

async function replayTsZoliquaInvaders(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_ts_zoliqua_invaders");
  await import(pathToFileURL(path.join(base, "ts_shim.mjs")).href);
  const { SCENARIOS } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const scenario = SCENARIOS.find((s) => s.level_id === levelId);
  if (!scenario) throw new Error(`Unknown ext_ts_zoliqua_invaders level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_ts_zoliqua_invaders");

  const validTok = new Set([".", "L", "R", "F", "LF", "RF"]);
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !validTok.has(actions[i])) {
      throw new Error(`Invalid zoliqua_invaders action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }

  let idx = 0;
  const replayPolicyFactory = () => () => {
    if (idx >= actions.length) return { left: false, right: false, fire: false };
    const tok = actions[idx++];
    return { left: tok.includes("L"), right: tok.includes("R"), fire: tok.includes("F") };
  };
  const res = adapterMod.runEpisode(scenario, replayPolicyFactory);
  if (idx !== actions.length) {
    throw new Error(`Action length mismatch: consumed ${idx} of ${actions.length}`);
  }
  return {
    final_score: res.score,
    frames_or_moves: res.ticks,
    determinism_hash: res.determinism_hash,
    solved: Boolean(res.solved),
    info: { outcome: res.outcome, aliens_cleared: res.aliens_cleared },
  };
}

async function replayTsQuoridorAi(repoRoot, levelId, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_ts_quoridor_ai");
  const { SCENARIOS } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const coreMod = await import(pathToFileURL(path.join(base, "upstream/src/quoridor_core.ts")).href);
  const scenario = SCENARIOS.find((s) => s.level_id === levelId);
  if (!scenario) throw new Error(`Unknown ext_ts_quoridor_ai level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_ts_quoridor_ai");

  const state = scenario.build();
  const agentSide = scenario.agent_side;
  const seen = new Set([adapterMod.stateKey(state)]);
  let outcome = "draw";
  const tokRe = /^P([01]):([MHV]):(\d+),(\d+)$/;

  for (let i = 0; i < actions.length; i++) {
    const tok = actions[i];
    if (typeof tok !== "string" || !tokRe.test(tok)) {
      throw new Error(`Invalid quoridor action at index ${i}: ${JSON.stringify(tok)}`);
    }
    if (coreMod.isGameOver(state) !== -1) {
      throw new Error(`Extra quoridor action at index ${i} after game over`);
    }
    const mover = state.turn;
    if (!tok.startsWith(`P${mover}:`)) {
      throw new Error(`Quoridor turn mismatch at index ${i}: ${tok}`);
    }
    const act = adapterMod.parseAct(tok);
    if (adapterMod.formatAct(mover, act) !== tok) {
      throw new Error(`Malformed quoridor action at index ${i}: ${tok}`);
    }
    coreMod.applyAct(state, act);
    if (!coreMod.checkReachability(state)) {
      throw new Error(`Quoridor move at index ${i} violates path reachability`);
    }
    const over = coreMod.isGameOver(state);
    if (over !== -1) {
      outcome = over === agentSide ? "win" : "loss";
      break;
    }
    const key = adapterMod.stateKey(state);
    if (seen.has(key)) {
      outcome = "draw";
      break;
    }
    seen.add(key);
  }

  const totalPlies = actions.length;
  const ownDist = adapterMod.bfsDistance(state, agentSide);
  const oppDist = adapterMod.bfsDistance(state, 1 - agentSide);
  const wallMargin = state.walls[agentSide] - state.walls[1 - agentSide];
  const distMargin = oppDist - ownDist;
  const solved = outcome === "win";
  let finalScore;
  if (outcome === "win") finalScore = 1000 + (scenario.max_plies - totalPlies) + wallMargin * 2;
  else if (outcome === "loss") finalScore = -1000 + totalPlies + wallMargin * 2 + distMargin;
  else finalScore = distMargin * 5 + wallMargin * 2;

  const agentId = (replayParams && replayParams.agent_id) || "tas_alphabeta_wall_v1";
  const actionsSha = adapterMod.sha256Hex(actions.join("\n"));
  const stateSha = adapterMod.sha256Hex(adapterMod.renderBoard(state));
  const detHash = adapterMod.sha256Hex(
    JSON.stringify({
      game_id: adapterMod.GAME_ID,
      commit_sha: adapterMod.COMMIT_SHA,
      level_id: scenario.level_id,
      rng_seed: scenario.seed,
      agent_id: agentId,
      outcome,
      final_score: finalScore,
      total_plies: totalPlies,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
    })
  );
  return {
    final_score: finalScore,
    frames_or_moves: totalPlies,
    determinism_hash: detHash,
    solved,
    info: { outcome, wall_margin: wallMargin, dist_margin: distMargin },
  };
}

async function replayTsLadrilho(repoRoot, levelId, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_ts_ladrilho");
  await import(pathToFileURL(path.join(base, "ts_shim.mjs")).href);
  const { SCENARIOS } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const upMod = await import(pathToFileURL(path.join(base, "upstream/src/index.ts")).href);
  const scenario = SCENARIOS.find((s) => s.level_id === levelId);
  if (!scenario) throw new Error(`Unknown ext_ts_ladrilho level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_ts_ladrilho");

  const s = upMod.newGame(scenario.rng_seed);
  for (let i = 0; i < actions.length; i++) {
    const tok = actions[i];
    if (typeof tok !== "string") throw new Error(`Invalid ladrilho action at index ${i}`);
    if (s.isTerminal) throw new Error(`Extra ladrilho action at index ${i} after game over`);
    const legal = upMod.legalActions(s);
    const chosen = legal.find((a) => `P${s.currentPlayer}:${adapterMod.formatAction(a)}` === tok);
    if (chosen === undefined) throw new Error(`Illegal ladrilho action at index ${i}: ${JSON.stringify(tok)}`);
    upMod.apply(s, chosen);
  }
  if (!s.isTerminal) throw new Error("Ladrilho game did not terminate after action tape");

  const res = upMod.outcome(s);
  const solved = res === 1;
  const agentId = (replayParams && replayParams.agent_id) || "tas_lookahead_bonus_v1";
  const state_sha256 = adapterMod.sha256Prefixed(JSON.stringify(upMod.toCanonical(s)));
  const actions_sha256 = adapterMod.sha256Prefixed(JSON.stringify(actions));
  const detHash = adapterMod.sha256Prefixed(`${scenario.rng_seed}|${agentId}|${actions_sha256}|${state_sha256}`);
  return {
    final_score: s.scores[0],
    frames_or_moves: actions.length,
    determinism_hash: detHash,
    solved,
    info: { p0_score: s.scores[0], p1_score: s.scores[1] },
  };
}

// ===========================================================================
// JS ADAPTERS (21 pure-replayable vendored/self-contained JS adapters)
// ===========================================================================

// 6. ext_js_everdeep
async function replayJsEverdeep(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_everdeep");
  const { createFallbackFloorContentProvider } = await import(pathToFileURL(path.join(base, "engine.bundle.mjs")).href);
  const { SCENARIOS } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const { replayActions } = await import(pathToFileURL(path.join(base, "solver.mjs")).href);
  const sc = SCENARIOS.find((s) => s.level_id === levelId);
  if (!sc) throw new Error(`Unknown ext_js_everdeep level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_everdeep");
  for (let i = 0; i < actions.length; i++) {
    if (!actions[i] || typeof actions[i] !== "object" || typeof actions[i].kind !== "string") {
      throw new Error(`Invalid everdeep action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const contentRoot = pathToFileURL(path.resolve(base, "content/fallback") + "/");
  const provider = createFallbackFloorContentProvider({ root: contentRoot });
  const r = replayActions(provider, sc.seed_str, actions);
  const s = r.state;
  const stateDigest = JSON.stringify({
    terminalStatus: s.run.terminalStatus,
    depth: r.depth,
    turns: r.turns,
    kills: r.kills,
    hp: s.player.hp.current,
    maxHp: s.player.hp.max,
    pos: s.player.position,
    rng: s.rng,
  });
  const actionsSha = sha256Prefixed(JSON.stringify(actions));
  const stateSha = sha256Prefixed(stateDigest);
  const detHash = sha256Prefixed(`${actionsSha}:${stateSha}`);
  return {
    final_score: r.score,
    frames_or_moves: r.turns,
    determinism_hash: detHash,
    solved: Boolean(r.solved),
    info: { depth: r.depth, kills: r.kills, terminal: r.terminal },
  };
}

// 7-9. ext_js_gh_arcade (astro, glide, lander)
async function replayJsGhArcade(repoRoot, subgame, rngSeed, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_gh_arcade");
  const mod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  assertNonEmptyArray(actions, `ext_js_gh_arcade_${subgame}`);
  let res;
  if (subgame === "astro") {
    for (let i = 0; i < actions.length; i++) {
      if (typeof actions[i] !== "string" || !/^(\.|[LRTF]+)$/.test(actions[i])) {
        throw new Error(`Invalid gh_arcade_astro action at index ${i}: ${JSON.stringify(actions[i])}`);
      }
    }
    res = mod.replayAstro(Number(rngSeed), actions);
  } else if (subgame === "glide") {
    for (let i = 0; i < actions.length; i++) {
      if (actions[i] !== "." && actions[i] !== "T" && actions[i] !== "U" && actions[i] !== 0 && actions[i] !== 1) {
        throw new Error(`Invalid gh_arcade_glide action at index ${i}: ${JSON.stringify(actions[i])}`);
      }
    }
    res = mod.replayGlide(Number(rngSeed), actions);
  } else if (subgame === "lander") {
    for (let i = 0; i < actions.length; i++) {
      if (typeof actions[i] !== "string" || !/^(\.|[LRT]+)$/.test(actions[i])) {
        throw new Error(`Invalid gh_arcade_lander action at index ${i}: ${JSON.stringify(actions[i])}`);
      }
    }
    res = mod.replayLander(Number(rngSeed), actions);
  } else {
    throw new Error(`Unknown gh_arcade subgame: ${subgame}`);
  }
  return {
    final_score: res.final_score,
    frames_or_moves: res.frames_or_moves,
    determinism_hash: res.determinism_hash,
    solved: Boolean(res.solved),
    info: res.extra || {},
  };
}

// 10-12. ext_js_scenoco_three (breakout, race, td)
async function replayJsScenocoThree(repoRoot, subgame, rngSeed, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_scenoco_three");
  assertNonEmptyArray(actions, `ext_js_scenoco_three_${subgame}`);
  const seed = Number(rngSeed);
  let snap, finalScore, framesOrMoves, solved;

  if (subgame === "breakout") {
    const { BreakoutSim } = await import(pathToFileURL(path.join(base, "core/breakout.mjs")).href);
    const sim = new BreakoutSim(seed);
    for (let i = 0; i < actions.length; i++) {
      const a = actions[i];
      if (!a || typeof a !== "object" || typeof a.m !== "number") {
        throw new Error(`Invalid scenoco breakout action at index ${i}: ${JSON.stringify(a)}`);
      }
      sim.step({ move: a.m, launch: Boolean(a.l), fire: Boolean(a.s) });
      if (sim.phase === "won" || sim.phase === "lost") break;
    }
    snap = sim.snapshot();
    finalScore = snap.score;
    framesOrMoves = snap.frame;
    solved = snap.phase === "won";
  } else if (subgame === "race") {
    const { RaceSim } = await import(pathToFileURL(path.join(base, "core/race.mjs")).href);
    const sim = new RaceSim(seed);
    for (let i = 0; i < actions.length; i++) {
      const a = actions[i];
      if (!a || typeof a !== "object" || typeof a.t !== "number" || typeof a.s !== "number") {
        throw new Error(`Invalid scenoco race action at index ${i}: ${JSON.stringify(a)}`);
      }
      sim.step({ throttle: a.t, steer: a.s });
      if (sim.finished) break;
    }
    snap = sim.snapshot();
    finalScore = snap.finished ? snap.frame : 60000 - Math.round(snap.progress);
    framesOrMoves = snap.frame;
    solved = Boolean(snap.finished);
  } else if (subgame === "td") {
    const { TdSim } = await import(pathToFileURL(path.join(base, "core/td.mjs")).href);
    const sim = new TdSim(seed);
    const byFrame = new Map();
    let lastFrame = 0;
    for (let i = 0; i < actions.length; i++) {
      const a = actions[i];
      if (!a || typeof a !== "object" || !Number.isInteger(a.f) || !Array.isArray(a.cmds)) {
        throw new Error(`Invalid scenoco td action at index ${i}: ${JSON.stringify(a)}`);
      }
      byFrame.set(a.f, a.cmds);
      if (a.f > lastFrame) lastFrame = a.f;
    }
    const maxFrames = Math.max(lastFrame + 3000, 9000);
    for (let f = 0; f < maxFrames && sim.phase !== "won" && sim.phase !== "lost"; f++) {
      sim.step(byFrame.get(f) ?? []);
    }
    snap = sim.snapshot();
    finalScore = snap.score;
    framesOrMoves = snap.frame;
    solved = snap.phase === "won";
  } else {
    throw new Error(`Unknown scenoco_three subgame: ${subgame}`);
  }

  const detHash = sha256Prefixed(JSON.stringify({ game: subgame, snap }));
  return {
    final_score: finalScore,
    frames_or_moves: framesOrMoves,
    determinism_hash: detHash,
    solved,
    info: { phase: snap.phase ?? null, frame: snap.frame },
  };
}

// 13. ext_js_handsomeone_nonogram
async function replayJsHandsomeoneNonogram(repoRoot, levelId, rngSeed, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_handsomeone_nonogram");
  const mod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const puzzles = mod.loadCuratedPuzzles();
  const puzzle = puzzles.find((p) => `${p.rows.length}x${p.cols.length}-${p.id}` === levelId);
  if (!puzzle) throw new Error(`Unknown ext_js_handsomeone_nonogram level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_handsomeone_nonogram");

  const r = mod.replayStrokes(puzzle, actions);
  const agentId = (replayParams && replayParams.agent_id) || "tas_backtrack_konig_v1";
  const detHash = mod.sha256Hex(
    JSON.stringify({
      game_id: mod.GAME_ID,
      commit_sha: mod.COMMIT_SHA,
      level_id: levelId,
      agent_id: agentId,
      rng_seed: Number(rngSeed),
      actions_sha256: r.actionsSha256,
      state_sha256: r.stateSha256,
      final_score: r.strokes,
      frames_or_moves: r.strokes,
    })
  );
  return {
    final_score: r.strokes,
    frames_or_moves: r.strokes,
    determinism_hash: detHash,
    solved: Boolean(r.solved),
    info: { rows_correct: r.rowsCorrect, cols_correct: r.colsCorrect },
  };
}

// 14. ext_js_jeantimex_klotski (CJS)
async function replayJsJeantimexKlotski(repoRoot, levelId, rngSeed, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_jeantimex_klotski");
  const { getCuratedLevels } = require(path.join(base, "levels.js"));
  const { replayAndVerify, sha256Hex, DIR_CHAR } = require(path.join(base, "engine.js"));
  const level = getCuratedLevels().find((l) => l.level_id === levelId);
  if (!level) throw new Error(`Unknown ext_js_jeantimex_klotski level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_jeantimex_klotski");

  const moves = [];
  for (let i = 0; i < actions.length; i++) {
    const tok = actions[i];
    if (typeof tok !== "string") throw new Error(`Invalid klotski action at index ${i}`);
    const m = tok.match(/^b(\d+):([URDL])$/);
    if (!m) throw new Error(`Malformed klotski action at index ${i}: ${JSON.stringify(tok)}`);
    const dirIdx = DIR_CHAR.indexOf(m[2]);
    if (dirIdx < 0) throw new Error(`Unknown klotski dir at index ${i}: ${m[2]}`);
    moves.push({ blockIdx: Number(m[1]), dirIdx });
  }
  const verified = replayAndVerify(level, moves);
  const variant = (replayParams && replayParams.variant) || "tas_opt";
  const GAME_ID = "ext_js_jeantimex_klotski";
  const COMMIT_SHA = "6e54380cd881e72da74e61df1dda07ebc0e695b0";
  const actionsSha = sha256Hex(JSON.stringify(verified.actions));
  const stateSha = sha256Hex(verified.finalState);
  const detHash = sha256Hex(
    `${GAME_ID}|${COMMIT_SHA}|${level.level_id}|${Number(rngSeed)}|${variant}|${verified.solved}|${verified.actions.length}|${actionsSha}|${stateSha}`
  );
  const finalScore = verified.solved ? verified.actions.length : 9999;
  return {
    final_score: finalScore,
    frames_or_moves: verified.actions.length,
    determinism_hash: detHash,
    solved: Boolean(verified.solved),
    info: { moves: verified.actions.length },
  };
}

// 15. ext_js_luna_adventures
async function replayJsLunaAdventures(repoRoot, rngSeed, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_luna_adventures");
  const mod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  assertNonEmptyArray(actions, "ext_js_luna_adventures");
  const validRe = /^(\.|[LRJDSN]+)$/;
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !validRe.test(actions[i])) {
      throw new Error(`Invalid luna_adventures action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const r = mod.replayActions(Number(rngSeed), actions);
  const mode = (replayParams && replayParams.score_mode) || "score";
  const finalScore = mode === "ticks" ? r.summary.ticks : r.summary.score;
  return {
    final_score: finalScore,
    frames_or_moves: r.summary.ticks,
    determinism_hash: r.determinism_hash,
    solved: Boolean(r.summary.won),
    info: { end_reason: r.summary.end_reason, progress: r.summary.progress, score: r.summary.score },
  };
}

// 16. ext_js_mineswift
async function replayJsMineswift(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_mineswift");
  const mod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const board = mod.BOARD_SPECS.find((b) => b.level_id === levelId);
  if (!board) throw new Error(`Unknown ext_js_mineswift level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_mineswift");
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (!a || typeof a !== "object" || (a.type !== "open" && a.type !== "flag") || !Number.isInteger(a.row) || !Number.isInteger(a.col)) {
      throw new Error(`Invalid mineswift action at index ${i}: ${JSON.stringify(a)}`);
    }
  }
  const mineswiftPath = path.join(base, "vendor", "mineswift.js");
  const seeded = mod.createSeededBoard(board, mineswiftPath);
  const r = mod.replayBoard(seeded, actions, mineswiftPath);
  if (r.invalidActions > 0) {
    throw new Error(`Mineswift replay had ${r.invalidActions} invalid action(s)`);
  }
  const finalScore = r.solved ? r.openActions : r.openActions + 10000;
  const detHash = mod.computeDeterminismHash(board.level_id, board.rng_seed, actions, r.stateSha256);
  return {
    final_score: finalScore,
    frames_or_moves: actions.length,
    determinism_hash: detHash,
    solved: Boolean(r.solved),
    info: { open_actions: r.openActions, flag_actions: r.flagActions, lost: r.lost },
  };
}

// 17. ext_js_multiminesweeper
async function replayJsMultiminesweeper(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_multiminesweeper");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const { CURATED_BOARDS } = await import(pathToFileURL(path.join(base, "solver.mjs")).href);
  const baseId = levelId.replace(/_(tas|baseline)$/, "");
  const board = CURATED_BOARDS.find((b) => b.id === baseId);
  if (!board) throw new Error(`Unknown ext_js_multiminesweeper level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_multiminesweeper");
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (!Array.isArray(a) || (a[0] !== "open" && a[0] !== "flag") || !Number.isInteger(a[1]) || !Number.isInteger(a[2])) {
      throw new Error(`Invalid multiminesweeper action at index ${i}: ${JSON.stringify(a)}`);
    }
  }
  const g = adapterMod.replayGame(board.config, actions);
  const s = adapterMod.extractFinalState(g);
  const actionsHash = adapterMod.sha256(actions);
  const stateHash = adapterMod.sha256(s);
  const detHash = adapterMod.sha256({
    game_id: adapterMod.GAME_ID,
    commit_sha: adapterMod.UPSTREAM_COMMIT,
    config: board.config,
    actions_sha256: actionsHash,
    state_sha256: stateHash,
    final_score: s.safe_cells_opened,
    status: s.status,
  });
  return {
    final_score: s.safe_cells_opened,
    frames_or_moves: actions.length,
    determinism_hash: detHash,
    solved: Boolean(s.solved),
    info: { status: s.status, clear_pct: s.clear_pct },
  };
}

// 18. ext_js_pencil_puzzle_bench
async function replayJsPencilPuzzleBench(repoRoot, levelId, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_pencil_puzzle_bench");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const levelsMod = await import(pathToFileURL(path.join(base, "levels.mjs")).href);
  const level = levelsMod.LEVELS.find((l) => l.level_id === levelId);
  if (!level) throw new Error(`Unknown ext_js_pencil_puzzle_bench level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_pencil_puzzle_bench");
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !actions[i].includes(",")) {
      throw new Error(`Invalid pencil_puzzle_bench action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const res = adapterMod.replayAndVerify(level.puzzle_url, actions);
  const finalScore = res.solved ? 10000 - actions.length : 0;
  const agentId = (replayParams && replayParams.agent_id) || "tas_csp_mrv";
  const detHash = adapterMod.sha256Prefixed(
    JSON.stringify({
      game_id: levelsMod.GAME_ID,
      commit_sha: levelsMod.UPSTREAM_COMMIT,
      level_id: level.level_id,
      agent_id: agentId,
      actions_sha256: res.actions_sha256,
      state_sha256: res.state_sha256,
      solved: res.solved,
      final_score: finalScore,
    })
  );
  return {
    final_score: finalScore,
    frames_or_moves: actions.length,
    determinism_hash: detHash,
    solved: Boolean(res.solved),
    info: { complete: res.complete, lastcode: res.lastcode },
  };
}

// 19. ext_js_ricochet_robots
async function replayJsRicochetRobots(repoRoot, levelId, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_ricochet_robots");
  const rt = await import(pathToFileURL(path.join(base, "game_runtime.mjs")).href);
  const levelsMod = await import(pathToFileURL(path.join(base, "levels.mjs")).href);
  const level = levelsMod.LEVELS.find((l) => l.level_id === levelId);
  if (!level) throw new Error(`Unknown ext_js_ricochet_robots level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_ricochet_robots");
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !/^(red|green|blue|yellow|silver):[NSEW]$/.test(actions[i])) {
      throw new Error(`Invalid ricochet_robots action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const game = new rt.Game();
  game.board.obstacles = rt.buildObstaclesFromJSON(level.board);
  game.robots = level.robots.map((r) => ({ point: { x: r.x, y: r.y }, colour: r.colour }));
  game.target = { point: { x: level.target.x, y: level.target.y }, colour: level.target.colour };
  const v = rt.replayActions(game, actions);
  if (!v.valid) throw new Error(`Illegal ricochet_robots replay: ${v.error || "invalid move"}`);
  const agentId = (replayParams && replayParams.agent_id) || "tas_opt_astar";
  const GAME_ID = "ext_js_ricochet_robots";
  const COMMIT_SHA = "438189a9c9b1819ecacc1fe7345ec28b99d656a1";
  const actionsHash = sha256Prefixed(JSON.stringify(actions));
  const stateHash = sha256Prefixed(JSON.stringify(v.trace));
  const detHash = sha256Prefixed(
    JSON.stringify({
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: level.level_id,
      agent_id: agentId,
      solved: Boolean(v.solved),
      actions_sha256: actionsHash,
      state_sha256: stateHash,
    })
  );
  const moves = v.solved ? actions.length : 0;
  return {
    final_score: v.solved ? actions.length : 9999,
    frames_or_moves: moves,
    determinism_hash: detHash,
    solved: Boolean(v.solved),
    info: { moves: actions.length },
  };
}

// 20. ext_js_tower_defense_js
async function replayJsTowerDefenseJs(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_tower_defense_js");
  const engineMod = await import(pathToFileURL(path.join(base, "engine.mjs")).href);
  const { SCENARIOS } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const scenario = SCENARIOS.find((s) => s.level_id === levelId);
  if (!scenario) throw new Error(`Unknown ext_js_tower_defense_js level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_tower_defense_js");
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (!a || typeof a !== "object" || !Number.isInteger(a.tick) || typeof a.op !== "string") {
      throw new Error(`Invalid tower_defense_js action at index ${i}: ${JSON.stringify(a)}`);
    }
  }
  const run = engineMod.replayActions(scenario, actions);
  const GAME_ID = "ext_js_tower_defense_js";
  const COMMIT_SHA = "b70ccbbb618a46b796d2a89ea92c4e1e4c28b0c0";
  const detHash = sha256Prefixed(
    JSON.stringify({
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: scenario.level_id,
      rng_seed: scenario.rng_seed,
      tick_rate_hz: engineMod.FRAMERATE,
      actions_sha256: sha256Prefixed(JSON.stringify(actions)),
      state_sha256: run.state_sha256,
    })
  );
  return {
    final_score: run.waves_cleared,
    frames_or_moves: run.ticks,
    determinism_hash: detHash,
    solved: Boolean(run.solved),
    info: { status: run.status, lives_remaining: run.lives_remaining, score: run.score },
  };
}

// 21. ext_js_wobble_rush_3d
async function replayJsWobbleRush3d(repoRoot, levelId, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_wobble_rush_3d");
  const mod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  assertNonEmptyArray(actions, "ext_js_wobble_rush_3d");
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (!Array.isArray(a) || a.length !== 3 || !a.every((v) => typeof v === "number" && Number.isFinite(v))) {
      throw new Error(`Invalid wobble_rush_3d action at index ${i}: ${JSON.stringify(a)}`);
    }
  }
  const startTimeSec = Number((replayParams && replayParams.start_time_sec) ?? 0);
  const r = mod.replayActions({ levelId, startTimeSec, actions });
  return {
    final_score: r.finished ? r.ticks : 9999,
    frames_or_moves: r.ticks,
    determinism_hash: r.determinism_hash,
    solved: Boolean(r.finished),
    info: { falls: r.falls, max_z: r.max_z },
  };
}

// 22. ext_js_daybook_akari
async function replayJsDaybookAkari(repoRoot, levelId, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_daybook_akari");
  const mod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const puzzles = mod.loadPuzzlesFile();
  const spec = puzzles.find((p) => p.level_id === levelId);
  if (!spec) throw new Error(`Unknown ext_js_daybook_akari level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_daybook_akari");
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !/^B:\d+,\d+$/.test(actions[i])) {
      throw new Error(`Invalid daybook_akari action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const ver = mod.verifyActions(spec, actions);
  const solved = Boolean(ver.solved);
  const finalScore = ver.moves + (solved ? 0 : mod.UPSTREAM_META.unsolved_penalty);
  const agentId = (replayParams && replayParams.agent_id) || "tas_exact_csp_mrv";
  const detHash = "sha256:" + mod.sha256Hex(
    JSON.stringify({
      game_id: mod.UPSTREAM_META.game_id,
      commit_sha: mod.UPSTREAM_META.commit_sha,
      level_id: spec.level_id,
      rng_seed: spec.rng_seed,
      agent_id: agentId,
      final_score: finalScore,
      frames_or_moves: ver.moves,
      actions_sha256: ver.actionsHash,
      state_sha256: ver.stateHash,
    })
  );
  return {
    final_score: finalScore,
    frames_or_moves: ver.moves,
    determinism_hash: detHash,
    solved,
    info: { bulbs_placed: ver.bulbsPlaced, unlit_white: ver.unlitWhite },
  };
}

// 23. ext_js_pachinko
async function replayJsPachinko(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_pachinko");
  const { runEpisode } = await import(pathToFileURL(path.join(base, "pachinko_core.mjs")).href);
  const { SCENARIOS } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const scenario = SCENARIOS.find((s) => s.id === levelId);
  if (!scenario) throw new Error(`Unknown ext_js_pachinko level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_pachinko");
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !/^\d+(\.\d+)?$/.test(actions[i])) {
      throw new Error(`Invalid pachinko power action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
    const v = Number(actions[i]);
    if (!Number.isFinite(v) || v < 0.0 || v > 1.0) {
      throw new Error(`Out-of-range pachinko power at index ${i}: ${actions[i]}`);
    }
  }
  const res = runEpisode(scenario, actions);
  const stateStr = JSON.stringify({
    finalScore: res.finalScore,
    solved: res.solved,
    ticks: res.ticks,
    ballsLaunched: res.ballsLaunched,
    chakkerHits: res.chakkerHits,
    payoutGateHits: res.payoutGateHits,
    tulipTogglesOpen: res.tulipTogglesOpen,
    minorPocketHits: res.minorPocketHits,
    deadPocketHits: res.deadPocketHits,
    drained: res.drained,
    captured: res.captured,
    rescued: res.rescued,
    eventTrace: res.eventTrace,
  });
  const actionsHash = sha256Prefixed(JSON.stringify(actions));
  const stateHash = sha256Prefixed(stateStr);
  const GAME_ID = "ext_js_pachinko";
  const COMMIT_SHA = "6591807ff4d067f4a8bde82ad74629222f8ed08a";
  const detHash = sha256Prefixed(`${GAME_ID}|${COMMIT_SHA}|${scenario.id}|${scenario.seed}|${actionsHash}|${stateHash}`);
  return {
    final_score: res.finalScore,
    frames_or_moves: res.ticks,
    determinism_hash: detHash,
    solved: Boolean(res.solved),
    info: { balls_launched: res.ballsLaunched, payout_gate_hits: res.payoutGateHits },
  };
}

// 24. ext_js_lightsoff_solver
async function replayJsLightsoffSolver(repoRoot, levelId, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_lightsoff_solver");
  const { SCENARIOS, applyPress, buildBoard } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const scenario = SCENARIOS.find((s) => s.id === levelId);
  if (!scenario) throw new Error(`Unknown ext_js_lightsoff_solver level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_lightsoff_solver");

  const n = scenario.size;
  const board = buildBoard(n, scenario.generatorPresses);
  let initialOn = 0;
  for (let i = 0; i < board.length; i++) if (board[i]) initialOn++;

  const actRe = /^P\((\d+),(\d+)\)$/;
  for (let i = 0; i < actions.length; i++) {
    const tok = actions[i];
    if (typeof tok !== "string") throw new Error(`Invalid lightsoff action at index ${i}`);
    const m = tok.match(actRe);
    if (!m) throw new Error(`Malformed lightsoff action at index ${i}: ${JSON.stringify(tok)}`);
    const r = Number(m[1]), c = Number(m[2]);
    if (r < 0 || r >= n || c < 0 || c >= n) throw new Error(`Out-of-bounds press (${r},${c}) at index ${i}`);
    applyPress(board, n, r, c);
  }
  let remainingOn = 0;
  for (let i = 0; i < board.length; i++) if (board[i]) remainingOn++;
  const solved = remainingOn === 0;
  const moves = actions.length;
  const lightsOff = n * n - remainingOn;
  const finalScore = lightsOff;

  const GAME_ID = "ext_js_lightsoff_solver";
  const COMMIT_SHA = "e1a66e2c56225ab11e56f98b83ddd85e2e168f29";
  const DEFAULT_SEED = 20261226;
  const agentId = (replayParams && replayParams.agent_id) || "tas_gf2_minweight";
  const actionsSha = sha256Prefixed(actions);
  const stateSha = sha256Prefixed({
    level_id: scenario.id,
    size: scenario.size,
    solved,
    moves,
    initial_lights_on: initialOn,
    remaining_lights_on: remainingOn,
    lights_off: lightsOff,
    final_board: board,
  });
  const detHash = sha256Prefixed({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: scenario.id,
    agent_id: agentId,
    rng_seed: DEFAULT_SEED,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
  });
  return {
    final_score: finalScore,
    frames_or_moves: moves,
    determinism_hash: detHash,
    solved,
    info: { remaining_on: remainingOn, initial_on: initialOn },
  };
}

// 25. ext_js_dead_end
async function replayJsDeadEnd(repoRoot, levelId, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_dead_end");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const engMod = await import(pathToFileURL(path.join(base, "engine/dead_end_engine.mjs")).href);
  const levelMeta = adapterMod.CURATED_LEVELS.find((l) => l.key === levelId);
  if (!levelMeta) throw new Error(`Unknown ext_js_dead_end level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_dead_end");

  const validDirs = new Set(["up", "down", "left", "right"]);
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !validDirs.has(actions[i])) {
      throw new Error(`Invalid dead_end action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const s = engMod.replayActions(levelMeta.levelId, actions);
  const canonicalBoard = engMod.getCanonicalBoardString
    ? engMod.getCanonicalBoardString(s)
    : s.board.map((row) => row.join("")).join("\n");
  const stateJson = JSON.stringify({
    levelId: levelMeta.levelId,
    ball: [s.ballY, s.ballX],
    exit: [s.exitY, s.exitX],
    stepsCount: s.stepsCount,
    pushesCount: s.pushesCount,
    bumpsCount: s.bumpsCount,
    solved: s.solved,
    board: canonicalBoard,
  });
  const agentId = (replayParams && replayParams.agent_id) || "tas_astar_optimal";
  const aSha = sha256Prefixed(JSON.stringify(actions));
  const stSha = sha256Prefixed(stateJson);
  const detHash = sha256Prefixed(`${adapterMod.GAME_ID}|${adapterMod.COMMIT_SHA}|${levelMeta.key}|${agentId}|${aSha}|${stSha}`);
  const finalScore = s.solved ? actions.length : 9999;
  return {
    final_score: finalScore,
    frames_or_moves: actions.length,
    determinism_hash: detHash,
    solved: Boolean(s.solved),
    info: { pushes: s.pushesCount, bumps: s.bumpsCount },
  };
}

// 26. ext_js_sudoku_core
async function replayJsSudokuCore(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_sudoku_core");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const upMod = await import(pathToFileURL(path.join(base, "upstream/sudoku-core.mjs")).href);
  const baseId = levelId.replace(/_(tas|baseline)$/, "");
  const spec = adapterMod.CASES.find((c) => `${c.level}_s${c.seed}` === baseId);
  if (!spec) throw new Error(`Unknown ext_js_sudoku_core level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_sudoku_core");

  const initialBoard = upMod.generate(spec.difficulty, { seed: spec.seed, maxAttempts: 500 });
  const expectedSolution = upMod.getUniqueSolution(initialBoard);
  const board = initialBoard.slice();
  const seen = new Set();
  const boardToStr = (b) => b.map((v) => (v === null ? "." : String(v))).join("");

  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (!a || typeof a !== "object" || a.i !== i || !Number.isInteger(a.r) || !Number.isInteger(a.c) || !Number.isInteger(a.value)) {
      throw new Error(`Invalid sudoku_core action at index ${i}: ${JSON.stringify(a)}`);
    }
    const cell = a.r * 9 + a.c;
    if (a.cell !== cell || cell < 0 || cell >= 81 || a.value < 1 || a.value > 9 || seen.has(cell) || board[cell] !== null) {
      throw new Error(`Illegal sudoku_core placement at index ${i}: ${JSON.stringify(a)}`);
    }
    // Check row/col/box legality
    for (let k = 0; k < 9; k++) {
      if (board[a.r * 9 + k] === a.value || board[k * 9 + a.c] === a.value) {
        throw new Error(`Row/col conflict at index ${i}`);
      }
    }
    const br = Math.floor(a.r / 3) * 3, bc = Math.floor(a.c / 3) * 3;
    for (let dr = 0; dr < 3; dr++) {
      for (let dc = 0; dc < 3; dc++) {
        if (board[(br + dr) * 9 + (bc + dc)] === a.value) {
          throw new Error(`Box conflict at index ${i}`);
        }
      }
    }
    board[cell] = a.value;
    seen.add(cell);
  }

  const puzzleStr = boardToStr(initialBoard);
  const finalStr = boardToStr(board);
  const solved = finalStr === boardToStr(expectedSolution);
  const finalScore = actions.length + (solved ? 1000 : 0);
  const actionsHash = sha256Prefixed(JSON.stringify(actions));
  const detHash = sha256Prefixed(
    JSON.stringify({
      puzzle: puzzleStr,
      finalBoard: finalStr,
      actionsHash,
      finalScore,
      framesOrMoves: actions.length,
      solved,
      isCleared: solved,
    })
  );
  return {
    final_score: finalScore,
    frames_or_moves: actions.length,
    determinism_hash: detHash,
    solved,
    info: { cells_placed: actions.length },
  };
}


// 27. ext_js_amey_minesweeper
async function replayJsAmeyMinesweeper(repoRoot, levelId, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_amey_minesweeper");
  const scMod = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const engMod = await import(pathToFileURL(path.join(base, "engine.mjs")).href);
  const baseId = levelId.replace(/_(tas_csp_backtrack|baseline_single_cell)$/, "");
  const scenario = scMod.SCENARIOS.find((s) => s.id === baseId);
  if (!scenario) throw new Error(`Unknown ext_js_amey_minesweeper level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_amey_minesweeper");

  const game = new engMod.HeadlessMinesweeper(scenario);
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (!Array.isArray(a) || a.length !== 3 || !Number.isInteger(a[1]) || !Number.isInteger(a[2])) {
      throw new Error(`Invalid amey_minesweeper action at index ${i}: ${JSON.stringify(a)}`);
    }
    let ok;
    if (a[0] === "open") ok = game.open(a[1], a[2]);
    else if (a[0] === "flag") ok = game.flag(a[1], a[2]);
    else throw new Error(`Unknown amey_minesweeper op at index ${i}: ${JSON.stringify(a)}`);
    if (!ok) throw new Error(`Illegal amey_minesweeper move at index ${i}: ${JSON.stringify(a)}`);
  }
  const snap = game.snapshot();
  const agentId = (replayParams && replayParams.agent_id) || "tas_csp_backtrack";
  const actionsSha = engMod.sha256Hex(JSON.stringify(game.actions));
  const stateSha = engMod.sha256Hex(JSON.stringify(snap));
  const detHash = engMod.sha256Hex(
    JSON.stringify({
      game_id: scMod.GAME_ID,
      commit_sha: scMod.COMMIT_SHA,
      board_id: scenario.id,
      rng_seed: scenario.seed,
      agent_id: agentId,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
    })
  );
  return {
    final_score: snap.safe_cells_opened,
    frames_or_moves: game.actions.length,
    determinism_hash: detHash,
    solved: Boolean(snap.solved),
    info: { status: snap.status, clear_pct: snap.clear_pct },
  };
}

// 28. ext_js_bitboards
async function replayJsBitboards(repoRoot, levelId, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_bitboards");
  const eng = await import(pathToFileURL(path.join(base, "engine.mjs")).href);
  const { SCENARIOS } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const { DEFAULT_SEED, OPPONENT_ID } = await import(pathToFileURL(path.join(base, "solver.mjs")).href);
  const scenario = SCENARIOS.find((s) => s.id === levelId);
  if (!scenario) throw new Error(`Unknown ext_js_bitboards level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_bitboards");

  const s = eng.stateFromSequence(scenario.setupMoves);
  const initialBoard = eng.serializeBoard(s);
  let outcome = "draw";
  let endReason = "board_full";

  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (!a || typeof a !== "object" || !Number.isInteger(a.col) || a.col < 0 || a.col >= eng.COLS) {
      throw new Error(`Invalid bitboards action at index ${i}: ${JSON.stringify(a)}`);
    }
    if (s.heights[a.col] >= eng.ROWS) {
      throw new Error(`Illegal bitboards move in full column ${a.col} at index ${i}`);
    }
    const isAgent = s.turn === 1;
    eng.playMove(s, a.col);
    const won = eng.upstreamIsWin(isAgent ? s.p1 : s.p2);
    if (won) {
      outcome = isAgent ? "win" : "loss";
      endReason = isAgent ? "connect4_p1" : "connect4_p2";
      if (i !== actions.length - 1) throw new Error(`Extra bitboards actions after win at index ${i}`);
      break;
    }
    if (s.movesPlayed >= eng.MAX_STONES) {
      outcome = "draw";
      endReason = "board_full";
      break;
    }
  }
  const plies = actions.length;
  const finalScore = outcome === "win" ? 100 - plies : outcome === "loss" ? -(100 - plies) : 0;
  const GAME_ID = "ext_js_bitboards";
  const COMMIT_SHA = "fe88c5c448b2642f42575a77176c4b331ad1db25";
  const agentId = (replayParams && replayParams.agent_id) || "tas_ab_bitboard_d9";
  const actionsSha = sha256Prefixed(actions);
  const stateSha = sha256Prefixed({
    level_id: scenario.id,
    initial_board: initialBoard,
    outcome,
    end_reason: endReason,
    plies,
    stones_total: s.movesPlayed,
    final_board: eng.serializeBoard(s),
    p1_bitboard: eng.bigIntToConnectFourBitBoard(s.p1).toString(),
    p2_bitboard: eng.bigIntToConnectFourBitBoard(s.p2).toString(),
  });
  const detHash = sha256Prefixed({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: scenario.id,
    agent_id: agentId,
    opponent: OPPONENT_ID,
    rng_seed: DEFAULT_SEED,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
  });
  return {
    final_score: finalScore,
    frames_or_moves: plies,
    determinism_hash: detHash,
    solved: outcome === "win",
    info: { outcome, end_reason: endReason },
  };
}

// 29. ext_js_ethexreal_quoridor
async function replayJsEthexrealQuoridor(repoRoot, levelId, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_ethexreal_quoridor");
  const R = require(path.join(base, "rules.js"));
  const { SCENARIOS } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const scenario = SCENARIOS.find((s) => s.id === levelId);
  if (!scenario) throw new Error(`Unknown ext_js_ethexreal_quoridor level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_ethexreal_quoridor");

  const state = R.createGame({
    wallsEach: 10,
    players: [
      { seat: "south", type: "ai", level: 3 },
      { seat: "north", type: "ai", level: 2 },
    ],
  });
  for (const w of scenario.walls) {
    state.walls.push({ r: w.r, c: w.c, o: w.o });
    R.addTempWall(state, w);
  }
  state.players[0].r = scenario.south.r;
  state.players[0].c = scenario.south.c;
  state.players[0].wallsLeft = scenario.south.wallsLeft;
  state.players[1].r = scenario.north.r;
  state.players[1].c = scenario.north.c;
  state.players[1].wallsLeft = scenario.north.wallsLeft;
  state.turn = scenario.turn;

  const moveRe = /^p([01]):M\((\d+),(\d+)\)$/;
  const wallRe = /^p([01]):W\(([hvHV]),(\d+),(\d+)\)$/;
  for (let i = 0; i < actions.length; i++) {
    const tok = actions[i];
    if (typeof tok !== "string") throw new Error(`Invalid ethexreal_quoridor action at index ${i}`);
    if (state.winner !== null) throw new Error(`Extra action after winner at index ${i}`);
    let act;
    const mm = tok.match(moveRe);
    const wm = tok.match(wallRe);
    if (mm) {
      if (Number(mm[1]) !== state.turn) throw new Error(`Turn mismatch at index ${i}: ${tok}`);
      act = { type: "move", to: { r: Number(mm[2]), c: Number(mm[3]) } };
    } else if (wm) {
      if (Number(wm[1]) !== state.turn) throw new Error(`Turn mismatch at index ${i}: ${tok}`);
      act = { type: "wall", wall: { o: wm[2], r: Number(wm[3]), c: Number(wm[4]) } };
    } else if (tok === `p${state.turn}:PASS`) {
      act = { type: "pass" };
    } else {
      throw new Error(`Malformed ethexreal_quoridor action at index ${i}: ${JSON.stringify(tok)}`);
    }
    const res = R.applyAction(state, act);
    if (!res.ok) throw new Error(`Illegal ethexreal_quoridor move at index ${i}: ${res.reason}`);
  }

  let outcome = "draw", endReason = "max_plies";
  if (state.winner === 0) { outcome = "win"; endReason = "goal_reached"; }
  else if (state.winner === 1) { outcome = "loss"; endReason = "opponent_goal_reached"; }

  const plies = state.moveCount;
  const finalScore = outcome === "win" ? 200 - plies : outcome === "loss" ? -(200 - plies) : 0;
  const GAME_ID = "ext_js_ethexreal_quoridor";
  const COMMIT_SHA = (replayParams && replayParams.commit_sha) || "bc6191fb489a3852be98a5f2f42c4966ff8e0b29";
  const DEFAULT_SEED = Number((replayParams && replayParams.rng_seed) ?? 20261226);
  const OPPONENT_ID = (replayParams && replayParams.opponent) || "upstream_ai_l2";
  const agentId = (replayParams && replayParams.agent_id) || "tas_ai_l3";
  const actionsSha = sha256Prefixed(actions);
  const stateSha = sha256Prefixed({
    level_id: scenario.id,
    outcome,
    endReason,
    plies,
    southPos: { r: state.players[0].r, c: state.players[0].c },
    northPos: { r: state.players[1].r, c: state.players[1].c },
    southDist: R.shortestDist(state, 0),
    northDist: R.shortestDist(state, 1),
    southWallsLeft: state.players[0].wallsLeft,
    northWallsLeft: state.players[1].wallsLeft,
    finalWalls: state.walls.map((w) => ({ r: w.r, c: w.c, o: w.o })),
  });
  const detHash = sha256Prefixed({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: scenario.id,
    agent_id: agentId,
    opponent: OPPONENT_ID,
    rng_seed: DEFAULT_SEED,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
  });
  return {
    final_score: finalScore,
    frames_or_moves: plies,
    determinism_hash: detHash,
    solved: outcome === "win",
    info: { outcome, end_reason: endReason },
  };
}

// 30. ext_js_xiangqi
async function replayJsXiangqi(repoRoot, levelId, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_xiangqi");
  const eng = await import(pathToFileURL(path.join(base, "engine.mjs")).href);
  const { SCENARIOS } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const { DEFAULT_SEED, OPPONENT_ID } = await import(pathToFileURL(path.join(base, "solver.mjs")).href);
  const scenario = SCENARIOS.find((s) => s.id === levelId);
  if (!scenario) throw new Error(`Unknown ext_js_xiangqi level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_xiangqi");

  const board = eng.loadFEN(scenario.fen);
  const stateCounts = new Map([[board.canonicalKey(), 1]]);
  let outcome = "draw";
  let endReason = "max_plies";

  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (!a || typeof a !== "object" || typeof a.uci !== "string") {
      throw new Error(`Invalid xiangqi action at index ${i}: ${JSON.stringify(a)}`);
    }
    const legal = eng.Rule.getPossibleMoves(board, true);
    const chosen = legal.find((m) => m.toUCI() === a.uci);
    if (!chosen) throw new Error(`Illegal xiangqi move ${JSON.stringify(a.uci)} at index ${i}`);
    board.doMove(chosen);

    const postQ = board.quickTestStatus();
    if (postQ === eng.STATUS.Win) {
      outcome = board.currentMover === eng.PLAYER.Red ? "win" : "loss";
      endReason = "king_captured";
      break;
    } else if (postQ === eng.STATUS.Lost) {
      outcome = board.currentMover === eng.PLAYER.Red ? "loss" : "win";
      endReason = "king_captured";
      break;
    } else if (postQ === eng.STATUS.FlyCheck) {
      outcome = board.currentMover === eng.PLAYER.Red ? "win" : "loss";
      endReason = "flying_general";
      break;
    }
    const key = board.canonicalKey();
    const seen = (stateCounts.get(key) || 0) + 1;
    stateCounts.set(key, seen);
    if (seen >= 3) {
      outcome = "draw";
      endReason = "threefold_repetition";
      break;
    }
  }
  if (endReason === "max_plies") {
    const q = board.quickTestStatus();
    if (q === eng.STATUS.Draw) endReason = "60_ply_no_capture";
    else if (eng.Rule.getPossibleMoves(board, true).length === 0) {
      outcome = board.currentMover === eng.PLAYER.Red ? "loss" : "win";
      endReason = "stalemate";
    }
  }

  const plies = actions.length;
  const finalScore = outcome === "win" ? 200 - plies : outcome === "loss" ? -(200 - plies) : 0;
  const COMMIT_SHA = "273ebe7505119aedbc4815cb64a53c6b31b5af1a";
  const agentId = (replayParams && replayParams.agent_id) || "tas_ab_qsearch_d4";
  const actionsSha = sha256Prefixed(actions);
  const stateSha = sha256Prefixed({
    level_id: scenario.id,
    fen: scenario.fen,
    outcome,
    endReason,
    plies,
    finalFen: board.canonicalKey(),
    finalMaterialDiff: eng.materialBalance(board, eng.PLAYER.Red),
  });
  const detHash = sha256Prefixed({
    game_id: "ext_js_xiangqi",
    commit_sha: COMMIT_SHA,
    level_id: scenario.id,
    agent_id: agentId,
    opponent: OPPONENT_ID,
    rng_seed: DEFAULT_SEED,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
  });
  return {
    final_score: finalScore,
    frames_or_moves: plies,
    determinism_hash: detHash,
    solved: outcome === "win",
    info: { outcome, end_reason: endReason },
  };
}

const HANDLERS = {
  ext_ts_match3_cascading: ({ repoRoot, levelId, actions }) => replayTsMatch3Cascading(repoRoot, levelId, actions),
  ext_ts_ripple_effect: ({ repoRoot, levelId, actions }) => replayTsRippleEffect(repoRoot, levelId, actions),
  ext_ts_zoliqua_invaders: ({ repoRoot, levelId, actions }) => replayTsZoliquaInvaders(repoRoot, levelId, actions),
  ext_ts_quoridor_ai: ({ repoRoot, levelId, actions, replayParams }) => replayTsQuoridorAi(repoRoot, levelId, actions, replayParams),
  ext_ts_ladrilho: ({ repoRoot, levelId, actions, replayParams }) => replayTsLadrilho(repoRoot, levelId, actions, replayParams),
  ext_js_everdeep: ({ repoRoot, levelId, actions }) => replayJsEverdeep(repoRoot, levelId, actions),
  ext_js_gh_arcade_astro: ({ repoRoot, rngSeed, actions }) => replayJsGhArcade(repoRoot, "astro", rngSeed, actions),
  ext_js_gh_arcade_glide: ({ repoRoot, rngSeed, actions }) => replayJsGhArcade(repoRoot, "glide", rngSeed, actions),
  ext_js_gh_arcade_lander: ({ repoRoot, rngSeed, actions }) => replayJsGhArcade(repoRoot, "lander", rngSeed, actions),
  ext_js_scenoco_three_breakout: ({ repoRoot, rngSeed, actions }) => replayJsScenocoThree(repoRoot, "breakout", rngSeed, actions),
  ext_js_scenoco_three_race: ({ repoRoot, rngSeed, actions }) => replayJsScenocoThree(repoRoot, "race", rngSeed, actions),
  ext_js_scenoco_three_td: ({ repoRoot, rngSeed, actions }) => replayJsScenocoThree(repoRoot, "td", rngSeed, actions),
  ext_js_handsomeone_nonogram: ({ repoRoot, levelId, rngSeed, actions, replayParams }) => replayJsHandsomeoneNonogram(repoRoot, levelId, rngSeed, actions, replayParams),
  ext_js_jeantimex_klotski: ({ repoRoot, levelId, rngSeed, actions, replayParams }) => replayJsJeantimexKlotski(repoRoot, levelId, rngSeed, actions, replayParams),
  ext_js_luna_adventures: ({ repoRoot, rngSeed, actions, replayParams }) => replayJsLunaAdventures(repoRoot, rngSeed, actions, replayParams),
  ext_js_mineswift: ({ repoRoot, levelId, actions }) => replayJsMineswift(repoRoot, levelId, actions),
  ext_js_multiminesweeper: ({ repoRoot, levelId, actions }) => replayJsMultiminesweeper(repoRoot, levelId, actions),
  ext_js_pencil_puzzle_bench: ({ repoRoot, levelId, actions, replayParams }) => replayJsPencilPuzzleBench(repoRoot, levelId, actions, replayParams),
  ext_js_ricochet_robots: ({ repoRoot, levelId, actions, replayParams }) => replayJsRicochetRobots(repoRoot, levelId, actions, replayParams),
  ext_js_tower_defense_js: ({ repoRoot, levelId, actions }) => replayJsTowerDefenseJs(repoRoot, levelId, actions),
  ext_js_wobble_rush_3d: ({ repoRoot, levelId, actions, replayParams }) => replayJsWobbleRush3d(repoRoot, levelId, actions, replayParams),
  ext_js_daybook_akari: ({ repoRoot, levelId, actions, replayParams }) => replayJsDaybookAkari(repoRoot, levelId, actions, replayParams),
  ext_js_pachinko: ({ repoRoot, levelId, actions }) => replayJsPachinko(repoRoot, levelId, actions),
  ext_js_lightsoff_solver: ({ repoRoot, levelId, actions, replayParams }) => replayJsLightsoffSolver(repoRoot, levelId, actions, replayParams),
  ext_js_dead_end: ({ repoRoot, levelId, actions, replayParams }) => replayJsDeadEnd(repoRoot, levelId, actions, replayParams),
  ext_js_sudoku_core: ({ repoRoot, levelId, actions }) => replayJsSudokuCore(repoRoot, levelId, actions),
  ext_js_amey_minesweeper: ({ repoRoot, levelId, actions, replayParams }) => replayJsAmeyMinesweeper(repoRoot, levelId, actions, replayParams),
  ext_js_bitboards: ({ repoRoot, levelId, actions, replayParams }) => replayJsBitboards(repoRoot, levelId, actions, replayParams),
  ext_js_ethexreal_quoridor: ({ repoRoot, levelId, actions, replayParams }) => replayJsEthexrealQuoridor(repoRoot, levelId, actions, replayParams),
  ext_js_xiangqi: ({ repoRoot, levelId, actions, replayParams }) => replayJsXiangqi(repoRoot, levelId, actions, replayParams),
};

async function main() {
  try {
    const req = JSON.parse(readStdin());
    const handler = HANDLERS[req.adapter];
    if (!handler) {
      throw new Error(`Unsupported Wave 5 JS/TS adapter: ${req.adapter}`);
    }
    const result = await handler({
      repoRoot: req.repo_root,
      adapter: req.adapter,
      levelId: req.level_id,
      rngSeed: req.rng_seed,
      actions: req.actions,
      replayParams: req.replay_params || {},
    });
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
