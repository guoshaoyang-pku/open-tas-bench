#!/usr/bin/env node
/**
 * Shared zero-duplication Node.js ESM/CJS/TS replay bridge for Wave 6 Harbor v1.0 tasks.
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
import module, { createRequire, registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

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

function stableJson(obj) {
  return JSON.stringify(obj, (_, v) => {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const sorted = {};
      for (const k of Object.keys(v).sort()) sorted[k] = v[k];
      return sorted;
    }
    return v;
  });
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Transforms simple TypeScript `enum` declarations into standard JS objects
 * before Node's native strip-types pass, allowing unmodified upstream TS enums
 * to execute identically on both Node 22 LTS and Node 26+.
 */
function transformTsEnums(src) {
  return src.replace(
    /(export\s+)?(?:const\s+)?enum\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\{([^}]*)\}/g,
    (_full, exp, name, body) => {
      const clean = body.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
      const entries = [];
      let autoVal = 0;
      for (const rawItem of clean.split(",")) {
        const item = rawItem.trim();
        if (!item) continue;
        const eq = item.indexOf("=");
        let key;
        let valExpr;
        let isNum = false;
        if (eq === -1) {
          key = item.trim();
          valExpr = String(autoVal);
          isNum = true;
          autoVal += 1;
        } else {
          key = item.slice(0, eq).trim();
          valExpr = item.slice(eq + 1).trim();
          if (/^-?\d+$/.test(valExpr)) {
            autoVal = Number(valExpr) + 1;
            isNum = true;
          } else if (/^0x[0-9a-fA-F]+$/i.test(valExpr)) {
            autoVal = parseInt(valExpr, 16) + 1;
            isNum = true;
          }
        }
        entries.push(`${JSON.stringify(key)}: ${valExpr}`);
        if (isNum) {
          entries.push(`[${valExpr}]: ${JSON.stringify(key)}`);
        }
      }
      return `${exp ? "export " : ""}const ${name} = { ${entries.join(", ")} };`;
    }
  );
}

let _preEnumHookInstalled = false;
function installPreEnumHook() {
  if (_preEnumHookInstalled) return;
  _preEnumHookInstalled = true;
  registerHooks({
    load(url, context, nextLoad) {
      if (url.startsWith("file://") && url.endsWith(".ts")) {
        const fp = fileURLToPath(url);
        if (fs.existsSync(fp)) {
          const raw = fs.readFileSync(fp, "utf8");
          if (/\benum\s+[A-Za-z_$]/.test(raw)) {
            return {
              format: "module-typescript",
              shortCircuit: true,
              source: transformTsEnums(raw),
            };
          }
        }
      }
      return nextLoad(url, context);
    },
  });
}

function installWrapEnumHook() {
  registerHooks({
    load(url, context, nextLoad) {
      const res = nextLoad(url, context);
      if (url.endsWith(".ts") && res.source) {
        const text =
          typeof res.source === "string"
            ? res.source
            : Buffer.from(res.source).toString("utf8");
        if (/\benum\s+[A-Za-z_$]/.test(text)) {
          return { ...res, source: transformTsEnums(text) };
        }
      }
      return res;
    },
  });
}

// ===========================================================================
// JS ADAPTERS (10 pure-replayable in-repo JS adapters)
// ===========================================================================

// 1. ext_js_azul_ludometer
async function replayJsAzulLudometer(repoRoot, levelId, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_azul_ludometer");
  const { SCENARIOS } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const scenario = SCENARIOS.find((s) => s.level_id === levelId);
  if (!scenario) throw new Error(`Unknown ext_js_azul_ludometer level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_azul_ludometer");

  const agentId = replayParams.agent_id || "tas_alphabeta_v1";
  const state = scenario.buildState();
  let p0Moves = 0;

  for (let i = 0; i < actions.length; i++) {
    if (state.isTerminal) {
      throw new Error(`Extra action after terminal state at index ${i}`);
    }
    const tok = actions[i];
    if (typeof tok !== "string") {
      throw new Error(`Invalid azul action at index ${i}: ${JSON.stringify(tok)}`);
    }
    const p = state.currentPlayer;
    const legal = state.legalActions();
    let matchedId = null;
    for (let j = 0; j < legal.length; j++) {
      if (adapterMod.formatAction(p, legal[j]) === tok) {
        matchedId = legal[j];
        break;
      }
    }
    if (matchedId === null) {
      throw new Error(`Illegal azul action at ply ${i}: ${JSON.stringify(tok)}`);
    }
    if (p === 0) p0Moves += 1;
    state.apply(matchedId);
  }

  const margin = state.scores[0] - state.scores[1];
  const rawOutcome = state.outcome();
  const solved = rawOutcome === 1;
  const actionsSha = sha256Prefixed(JSON.stringify(actions));
  const stateSnapshot = JSON.stringify({
    scores: state.scores,
    walls: state.walls,
    pl_color: state.plColor,
    pl_count: state.plCount,
    floor: state.floor,
    round_index: state.roundIndex,
    is_terminal: state.isTerminal,
    exhausted: state.exhausted,
    outcome: rawOutcome,
  });
  const stateSha = sha256Prefixed(stateSnapshot);
  const determinismHash = sha256Prefixed(
    JSON.stringify({
      game_id: adapterMod.GAME_ID,
      commit_sha: adapterMod.COMMIT_SHA,
      level_id: scenario.level_id,
      rng_seed: scenario.rng_seed,
      agent_id: agentId,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
      final_score: margin,
      frames_or_moves: p0Moves,
      solved,
    })
  );
  return {
    final_score: margin,
    frames_or_moves: p0Moves,
    determinism_hash: determinismHash,
    solved,
    info: { p0_score: state.scores[0], p1_score: state.scores[1], outcome: rawOutcome },
  };
}

// 2. ext_js_brickstorm
async function replayJsBrickstorm(repoRoot, levelId, rngSeed, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_brickstorm");
  const { BrickstormEnv } = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  assertNonEmptyArray(actions, "ext_js_brickstorm");

  const m = /^level(\d+)_seed(\d+)_(?:tas|baseline)$/.exec(levelId);
  if (!m) throw new Error(`Unknown ext_js_brickstorm level_id: ${levelId}`);
  const lvlNum = Number(m[1]);
  const seed = Number(rngSeed);

  const validControls = new Set(["left", "right", "launch"]);
  const validOps = new Set(["press", "release"]);
  let lastTick = -1;
  for (let i = 0; i < actions.length; i++) {
    const ev = actions[i];
    if (
      !ev ||
      typeof ev !== "object" ||
      !Number.isInteger(ev.tick) ||
      ev.tick < 0 ||
      ev.tick < lastTick ||
      !validOps.has(ev.action) ||
      !validControls.has(ev.control)
    ) {
      throw new Error(`Invalid brickstorm action at index ${i}: ${JSON.stringify(ev)}`);
    }
    lastTick = ev.tick;
  }

  const env = new BrickstormEnv(lvlNum, seed);
  const maxTicks = 12000;
  const held = { left: false, right: false, launch: false };
  let evIdx = 0;

  for (let i = 0; i < maxTicks && env.phase === "live"; i++) {
    while (evIdx < actions.length && actions[evIdx].tick === env.tick) {
      const ev = actions[evIdx++];
      held[ev.control] = ev.action === "press";
    }
    env.step({ ...held });
  }
  while (evIdx < actions.length && actions[evIdx].tick === env.tick) {
    const ev = actions[evIdx++];
    held[ev.control] = ev.action === "press";
  }
  if (evIdx !== actions.length) {
    throw new Error(`Unconsumed brickstorm events: consumed ${evIdx} of ${actions.length}`);
  }

  const finalState = env.stateSnapshot();
  const actionsSha = sha256Prefixed(JSON.stringify(actions));
  const stateSha = sha256Prefixed(JSON.stringify(finalState));
  const detHash = sha256Prefixed(`${actionsSha}|${stateSha}|${env.score}|${env.tick}`);
  return {
    final_score: env.score,
    frames_or_moves: env.tick,
    determinism_hash: detHash,
    solved: env.phase === "win",
    info: { phase: env.phase, ticks: env.tick, lives: env.lives },
  };
}

// 3. ext_js_chess_engine
async function replayJsChessEngine(repoRoot, levelId, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_chess_engine");
  const { SCENARIOS } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const scenario = SCENARIOS.find((s) => s.id === levelId);
  if (!scenario) throw new Error(`Unknown ext_js_chess_engine level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_chess_engine");

  const vendorRoot = path.resolve(base, "vendor");
  const resolveTsLocal = (parentFile, spec) => {
    const b = path.resolve(path.dirname(parentFile), spec);
    if (fs.existsSync(b + ".ts")) return b + ".ts";
    if (fs.existsSync(path.join(b, "index.ts"))) return path.join(b, "index.ts");
    if (fs.existsSync(b) && fs.statSync(b).isFile()) return b;
    return null;
  };
  const rtCache = new Map();
  const getRtExports = (fp) => {
    if (rtCache.has(fp)) return rtCache.get(fp);
    const raw = fs.readFileSync(fp, "utf8");
    const names = new Set();
    rtCache.set(fp, names);
    for (const m of raw.matchAll(/^\s*export\s+(?:async\s+)?(?:function|class|const|let|var|enum)\s+([A-Za-z0-9_$]+)/gm)) {
      names.add(m[1]);
    }
    for (const m of raw.matchAll(/^\s*export\s+\*\s+from\s+["']([^"']+)["']/gm)) {
      const target = resolveTsLocal(fp, m[1]);
      if (target) for (const n of getRtExports(target)) names.add(n);
    }
    for (const m of raw.matchAll(/^\s*export\s+\{([^}]+)\}\s+from\s+["']([^"']+)["']/gm)) {
      const target = resolveTsLocal(fp, m[2]);
      const targetSet = target ? getRtExports(target) : null;
      for (const part of m[1].split(",")) {
        const clean = part.trim();
        if (!clean || clean.startsWith("type ")) continue;
        const [orig, alias] = clean.split(/\s+as\s+/).map((s) => s.trim());
        if (!targetSet || targetSet.has(orig)) names.add(alias || orig);
      }
    }
    return names;
  };
  const stripTypeSpecs = (fp, code) =>
    code.replace(/^(\s*)(import|export)\s+\{([^}]+)\}\s+from\s+(["'])([^"']+)\4\s*;?/gm, (full, indent, kw, list, q, spec) => {
      if (!spec.startsWith("./") && !spec.startsWith("../")) return full;
      const target = resolveTsLocal(fp, spec);
      if (!target) return full;
      const allowed = getRtExports(target);
      const kept = list
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s && !s.startsWith("type "))
        .filter((s) => allowed.has(s.split(/\s+as\s+/)[0].trim()));
      if (kept.length === 0) return "";
      return `${indent}${kw} { ${kept.join(", ")} } from ${q}${spec}${q};`;
    });
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL && context.parentURL.includes(vendorRoot)) {
        const target = resolveTsLocal(fileURLToPath(context.parentURL), specifier);
        if (target) return { url: pathToFileURL(target).href, shortCircuit: true };
      }
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url.endsWith(".ts") && url.includes(vendorRoot)) {
        const fp = fileURLToPath(url);
        const raw = fs.readFileSync(fp, "utf8");
        const enumFixed = /\benum\s+[A-Za-z_$]/.test(raw) ? transformTsEnums(raw) : raw;
        const stripped = module.stripTypeScriptTypes(enumFixed, { mode: "strip", sourceUrl: url });
        const cleaned = stripTypeSpecs(fp, stripped);
        return { format: "module", source: cleaned, shortCircuit: true };
      }
      return nextLoad(url, context);
    },
  });
  const { Game } = await import(pathToFileURL(path.join(vendorRoot, "index.ts")).href);
  const COMMIT_SHA = "25c8a1f077b81999faa78d504c74ec42639903b1";
  const DEFAULT_SEED = 20261226;
  const OPPONENT_ID = "opp_lv2";
  const agentId = replayParams.agent_id || "tas_lv4";

  const PIECE_VALUES = {
    P: 100, N: 320, B: 330, R: 500, Q: 900, K: 0,
    p: -100, n: -320, b: -330, r: -500, q: -900, k: 0,
  };
  const materialDiff = (fen) => {
    let sum = 0;
    for (const ch of fen.split(" ")[0]) if (ch in PIECE_VALUES) sum += PIECE_VALUES[ch];
    return sum;
  };
  const positionKey = (fen) => fen.split(" ").slice(0, 4).join(" ");
  const halfmoveClock = (fen) => Number(fen.split(" ")[4] || 0);

  const game = new Game(scenario.fen);
  const seen = new Map();
  seen.set(positionKey(game.exportFEN()), 1);

  let outcome = "draw";
  let endReason = "max_plies_draw";
  let plies = 0;

  for (let i = 0; i < actions.length; i++) {
    if (plies >= scenario.maxPlies) {
      throw new Error(`Exceeded maxPlies (${scenario.maxPlies})`);
    }
    const uci = actions[i];
    if (typeof uci !== "string" || !/^[a-h][1-8][a-h][1-8]$/.test(uci)) {
      throw new Error(`Invalid chess UCI move at index ${i}: ${JSON.stringify(uci)}`);
    }
    const fromSq = uci.slice(0, 2).toUpperCase();
    const toSq = uci.slice(2, 4).toUpperCase();
    const allMoves = game.moves();
    const legalMoves = allMoves ? allMoves[fromSq] : null;
    if (!Array.isArray(legalMoves) || !legalMoves.includes(toSq)) {
      throw new Error(`Illegal chess move at ply ${i}: ${uci}`);
    }
    game.move(fromSq, toSq);
    plies += 1;

    const fen = game.exportFEN();
    const afterStatus = game.exportJson();
    if (afterStatus.isFinished) {
      if (afterStatus.checkMate) {
        const sideToMove = fen.split(" ")[1];
        if (sideToMove === "b") {
          outcome = "win";
          endReason = "checkmate_win";
        } else {
          outcome = "loss";
          endReason = "checkmate_loss";
        }
      } else {
        outcome = "draw";
        endReason = afterStatus.staleMate ? "stalemate" : "draw";
      }
      if (i + 1 !== actions.length) {
        throw new Error(`Extra chess actions after game end at ply ${plies}`);
      }
      break;
    }

    const key = positionKey(fen);
    const count = (seen.get(key) || 0) + 1;
    seen.set(key, count);
    if (count >= 3) {
      outcome = "draw";
      endReason = "threefold_repetition";
      if (i + 1 !== actions.length) throw new Error(`Extra actions after threefold repetition`);
      break;
    }
    if (halfmoveClock(fen) >= 100) {
      outcome = "draw";
      endReason = "fifty_move_rule";
      if (i + 1 !== actions.length) throw new Error(`Extra actions after 50-move rule`);
      break;
    }
  }

  const finalFen = game.exportFEN();
  const finalScore = outcome === "win" ? 200 - plies : outcome === "loss" ? -(200 - plies) : 0;
  const actionsSha = sha256Prefixed(actions);
  const stateObj = {
    level_id: scenario.id,
    fen: scenario.fen,
    outcome,
    endReason,
    plies,
    finalFen,
    finalMaterialDiff: materialDiff(finalFen),
  };
  const stateSha = sha256Prefixed(stateObj);
  const detHash = sha256Prefixed({
    game_id: "ext_js_chess_engine",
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
    info: { outcome, end_reason: endReason, final_fen: finalFen },
  };
}

// 4. ext_js_gta7
async function replayJsGta7(repoRoot, levelId, rngSeed, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_gta7");
  const core = await import(pathToFileURL(path.join(base, "core.mjs")).href);
  const COMMIT_SHA = "bd5ee61a";
  const LEVEL_ID = "city_pursuit_1800t_60hz";
  if (levelId !== LEVEL_ID) throw new Error(`Unknown ext_js_gta7 level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_gta7");

  const validTokens = new Set(core.ACTION_TOKENS);
  if (actions.length !== core.HORIZON_TICKS) {
    throw new Error(`ext_js_gta7 requires ${core.HORIZON_TICKS} ticks, got ${actions.length}`);
  }
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !validTokens.has(actions[i])) {
      throw new Error(`Invalid gta7 action token at tick ${i}: ${JSON.stringify(actions[i])}`);
    }
  }

  const seed = Number(rngSeed);
  const { world, state } = core.createInitialState(seed);
  for (let i = 0; i < actions.length; i++) {
    core.stepSim(world, state, actions[i]);
  }
  const summary = core.stateSummary(state);
  const actionsSha = sha256Prefixed(actions.join(","));
  const detHash = sha256Prefixed(
    JSON.stringify({
      game_id: "ext_js_gta7",
      commit_sha: COMMIT_SHA,
      level_id: LEVEL_ID,
      seed,
      tick_rate_hz: core.TICK_RATE_HZ,
      actions_sha256: actionsSha,
      final_state: summary,
    })
  );
  return {
    final_score: summary.score,
    frames_or_moves: actions.length,
    determinism_hash: detHash,
    solved: !summary.busted && summary.objectives_completed > 0,
    info: { objectives_completed: summary.objectives_completed, busted: summary.busted },
  };
}

// 5. ext_js_houseki
async function replayJsHouseki(repoRoot, levelId, rngSeed, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_houseki");
  const engineRoot = path.join(base, "engine");
  const gs = await import(pathToFileURL(path.join(engineRoot, "gem-swap.js")).href);
  const sc = await import(pathToFileURL(path.join(engineRoot, "stone-collapse.js")).href);
  const mb = await import(pathToFileURL(path.join(engineRoot, "magnetic-blocks.js")).href);

  const COMMIT_SHA = "d87297ad920b0a4297a54c9b2ca3cede141d7c43";
  const GAME_ID = "ext_js_houseki";
  const SCENARIOS = [
    { level_id: "gem_swap_med", engine: "gemSwap", upstream_id: "swap-f253d83ec28c", seed: 101 },
    { level_id: "gem_swap_hard", engine: "gemSwap", upstream_id: "swap-64bf761da1d9", seed: 102 },
    { level_id: "stone_collapse_med", engine: "stoneCollapse", upstream_id: "stone-f647ceba5a9e", seed: 201 },
    { level_id: "stone_collapse_hard", engine: "stoneCollapse", upstream_id: "stone-270d1d5a4287", seed: 202 },
    { level_id: "magnetic_blocks_int", engine: "magneticBlocks", upstream_id: "magnetic-df65e3279a0230b3", seed: 301 },
    { level_id: "magnetic_blocks_expert", engine: "magneticBlocks", upstream_id: "magnetic-1bb64dba930b760c", seed: 302 },
  ];
  const scenario = SCENARIOS.find((s) => s.level_id === levelId);
  if (!scenario) throw new Error(`Unknown ext_js_houseki level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_houseki");

  let finalScore = 0;
  let framesOrMoves = 0;
  let solved = false;
  let stateHash = "";

  if (scenario.engine === "gemSwap") {
    const lvl = gs.GEM_SWAP_CAMPAIGN.find((l) => l.id === scenario.upstream_id);
    if (!lvl) throw new Error(`Missing gem-swap level: ${scenario.upstream_id}`);
    let state = gs.createGame(lvl.options);
    for (let i = 0; i < actions.length; i++) {
      const act = actions[i];
      if (!act || typeof act !== "object" || typeof act.kind !== "string") {
        throw new Error(`Invalid houseki gemSwap action at index ${i}`);
      }
      const legal = gs.legalActions(state);
      const ok = legal.some((a) => stableJson(a) === stableJson(act));
      if (!ok) throw new Error(`Illegal houseki gemSwap action at index ${i}: ${JSON.stringify(act)}`);
      state = gs.applyAction(state, act).state;
      let ticks = 0;
      while (state.phase !== "ready" && state.phase !== "won" && state.phase !== "lost" && ticks < 240) {
        state = gs.advanceTicks(state, 1).state;
        ticks++;
      }
    }
    const st = gs.statusOf(state);
    finalScore = st.score;
    framesOrMoves = actions.length;
    solved = st.phase === "won" || st.outcome === "won";
    stateHash = sha256Prefixed(stableJson(gs.encodeGame(state)));
  } else if (scenario.engine === "stoneCollapse") {
    if (actions.length % 2 !== 0) {
      throw new Error(`stoneCollapse actions must come in pairs, got ${actions.length}`);
    }
    let state = sc.createLevel(scenario.upstream_id);
    for (let i = 0; i < actions.length; i += 2) {
      const a0 = actions[i];
      const a1 = actions[i + 1];
      if (!a0 || !a1 || a0.kind !== "select" || a1.kind !== "select" || a0.stoneId !== a1.stoneId) {
        throw new Error(`Invalid stoneCollapse pair at index ${i}`);
      }
      const legal = sc.legalActions(state);
      if (!legal.some((a) => a.kind === "select" && a.stoneId === a0.stoneId)) {
        throw new Error(`Illegal stoneCollapse select at index ${i}: ${JSON.stringify(a0)}`);
      }
      state = sc.applyAction(state, a0).state;
      state = sc.applyAction(state, a1).state;
      let ticks = 0;
      while (state.phase !== "ready" && state.phase !== "won" && state.phase !== "lost" && ticks < 240) {
        state = sc.advanceTicks(state, 1).state;
        ticks++;
      }
    }
    const st = sc.statusOf(state);
    finalScore = st.score;
    framesOrMoves = Math.floor(actions.length / 2);
    solved = st.phase === "won" || st.remaining === 0;
    stateHash = sha256Prefixed(stableJson(sc.encodeGame(state)));
  } else {
    let state = mb.createLevel(scenario.upstream_id);
    for (let i = 0; i < actions.length; i++) {
      const act = actions[i];
      if (!act || typeof act !== "object" || typeof act.kind !== "string") {
        throw new Error(`Invalid houseki magneticBlocks action at index ${i}`);
      }
      const legal = mb.legalActions(state);
      if (!legal.some((a) => stableJson(a) === stableJson(act))) {
        throw new Error(`Illegal houseki magneticBlocks action at index ${i}: ${JSON.stringify(act)}`);
      }
      state = mb.applyAction(state, act).state;
      if (act.kind === "hard-drop") {
        let ticks = 0;
        while (state.phase !== "falling" && state.phase !== "won" && state.phase !== "lost" && ticks < 300) {
          state = mb.advanceTicks(state, 1).state;
          ticks++;
        }
      }
    }
    const st = mb.statusOf(state);
    finalScore = st.score;
    framesOrMoves = st.placements;
    solved = st.phase === "won";
    stateHash = sha256Prefixed(stableJson(mb.encodeGame(state)));
  }

  const actionsSha = sha256Prefixed(stableJson(actions));
  const detHash = sha256Prefixed(
    `${GAME_ID}|${COMMIT_SHA}|${scenario.level_id}|${scenario.seed}|${actionsSha}|${stateHash}`
  );
  return {
    final_score: finalScore,
    frames_or_moves: framesOrMoves,
    determinism_hash: detHash,
    solved,
    info: { engine: scenario.engine },
  };
}

// 6. ext_js_lettermancer
async function replayJsLettermancer(repoRoot, levelId, rngSeed, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_lettermancer");
  const eng = await import(pathToFileURL(path.join(base, "core/engine.mjs")).href);
  if (levelId !== "standard_3acts_apprentice") {
    throw new Error(`Unknown ext_js_lettermancer level_id: ${levelId}`);
  }
  assertNonEmptyArray(actions, "ext_js_lettermancer");
  for (let i = 0; i < actions.length; i++) {
    if (!actions[i] || typeof actions[i] !== "object" || typeof actions[i].t !== "string") {
      throw new Error(`Invalid lettermancer action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }

  const seed = Number(rngSeed);
  const config = eng.newRunConfig("apprentice", seed, {});
  const verdict = eng.verifyRun(config, actions);
  if (!verdict.ok) {
    throw new Error(`Upstream lettermancer verifyRun rejected tape: ${verdict.reason || "invalid"}`);
  }
  const machine = eng.RunMachine.replay(config, actions);
  const r = machine.run;
  const t = r.totals;
  const score = eng.runScore(r);
  const actionsSha = sha256Prefixed(JSON.stringify(actions));
  const snap = {
    rules_version: eng.RULES_VERSION,
    seed: r.seed,
    starter: r.starter,
    result: r.result,
    act: r.act,
    room: r.room,
    hp: r.hp,
    max_hp: r.maxHp,
    coins: r.coins,
    relics: r.relics,
    blessings: r.blessings,
    bosses: r.bosses,
    score,
    correct: t.correct,
    errors: t.errors,
    words: t.words,
    max_combo: t.maxCombo,
    peak_wpm: Math.round(t.peakWpm * 1000) / 1000,
    active_ms: t.activeMs,
    fights: t.fights,
    perfect_fights: t.perfectFights,
    actions_sha256: actionsSha,
  };
  return {
    final_score: score,
    frames_or_moves: actions.length,
    determinism_hash: sha256Prefixed(JSON.stringify(snap)),
    solved: r.result === "won",
    info: { result: r.result, act: r.act, room: r.room },
  };
}

// 7. ext_js_mancala
async function replayJsMancala(repoRoot, levelId, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_mancala");
  await import(pathToFileURL(path.join(base, "shim_alias.mjs")).href);
  const { SCENARIOS } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const rules = await import(pathToFileURL(path.join(base, "upstream/src/lib/mancalaRules.ts")).href);
  const sowing = await import(pathToFileURL(path.join(base, "upstream/src/lib/sowing.ts")).href);

  const UPSTREAM_COMMIT = "52e2aa5070130aa5e973739d95fbcd978d68bdcb";
  const scenario = SCENARIOS.find((s) => s.level_id === levelId);
  if (!scenario) throw new Error(`Unknown ext_js_mancala level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_mancala");

  const agentId = replayParams.agent_id || "tas_alphabeta_id_v1";
  let board = { pits: [...scenario.pits] };
  let player = 1;
  let totalSowFrames = 0;
  let p1Moves = 0;
  const stateTrace = [board.pits.join(",")];

  for (let i = 0; i < actions.length; i++) {
    if (rules.isGameOver(board)) {
      throw new Error(`Extra mancala action after game over at index ${i}`);
    }
    const tok = actions[i];
    if (typeof tok !== "string") {
      throw new Error(`Invalid mancala action at index ${i}: ${JSON.stringify(tok)}`);
    }
    const m = /^P([12]):(\d+)$/.exec(tok);
    if (!m) throw new Error(`Malformed mancala action at index ${i}: ${JSON.stringify(tok)}`);
    const actPlayer = Number(m[1]);
    const pit = Number(m[2]);
    if (actPlayer !== player) {
      throw new Error(`Mancala turn mismatch at index ${i}: got P${actPlayer}, expected P${player}`);
    }
    const valid = rules.getValidMoves(board, player);
    if (!valid.includes(pit)) {
      throw new Error(`Illegal mancala pit ${pit} for P${player} at index ${i}; valid=${JSON.stringify(valid)}`);
    }
    if (player === 1) p1Moves += 1;
    const before = board;
    const { board: after, move } = rules.executeMove(before, pit, player);
    const frames = sowing.buildSowFrames(before, move, after, 50);
    totalSowFrames += frames.length;
    board = after;
    stateTrace.push(`${move.extraTurn ? player : (player === 1 ? 2 : 1)}:${board.pits.join(",")}`);
    if (!move.extraTurn) player = player === 1 ? 2 : 1;
  }

  const finished = rules.finalizeGame(board);
  const p1Score = finished.board.pits[rules.P1_STORE];
  const p2Score = finished.board.pits[rules.P2_STORE];
  const margin = p1Score - p2Score;
  const winner = finished.winner;
  const solved = winner === 1;

  const actionsSha = sha256Prefixed(JSON.stringify(actions));
  const stateSha = sha256Prefixed(
    JSON.stringify({
      initial_pits: scenario.pits,
      trace: stateTrace,
      final_pits: finished.board.pits,
      winner,
      margin,
      total_sow_frames: totalSowFrames,
    })
  );
  const determinismHash = sha256Prefixed(
    JSON.stringify({
      game_id: "ext_js_mancala",
      commit_sha: UPSTREAM_COMMIT,
      level_id: scenario.level_id,
      rng_seed: scenario.seed,
      agent_id: agentId,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
      final_score: margin,
      frames_or_moves: p1Moves,
      solved,
    })
  );
  return {
    final_score: margin,
    frames_or_moves: p1Moves,
    determinism_hash: determinismHash,
    solved,
    info: { p1_score: p1Score, p2_score: p2Score, winner },
  };
}

// 8. ext_js_marble_race
async function replayJsMarbleRace(repoRoot, levelId, actions) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_marble_race");
  const { Simulation, FIXED_DT } = await import(pathToFileURL(path.join(base, "lib/sim.ts")).href);
  const { createCourse, COURSE } = await import(pathToFileURL(path.join(base, "lib/course.ts")).href);
  const { mulberry32: mrMulberry32 } = await import(pathToFileURL(path.join(base, "lib/rng.ts")).href);

  const GAME_ID = "ext_js_marble_race";
  const UPSTREAM_COMMIT = "6597230afdd9bd9dcbf5cc9bdfbe4a62480c82ed";
  const TICK_RATE_HZ = 240;
  const FIXED_NOW_MS = 1700000000000;
  const NAMES_POOL = [
    "Alpha", "Bravo", "Charlie", "Delta", "Echo",
    "Foxtrot", "Golf", "Hotel", "India", "Juliet",
  ];
  const CURATED_COURSES = [
    { id: "seed42_m6_4m", seed: 42, modules: 6, marbles: 4, maxSeconds: 90 },
    { id: "seed101_m9_short_6m", seed: 101, modules: 9, marbles: 6, maxSeconds: 120 },
    { id: "seed777_m9_short_8m", seed: 777, modules: 9, marbles: 8, maxSeconds: 120 },
    { id: "seed2026_m16_std_6m", seed: 2026, modules: 16, marbles: 6, maxSeconds: 180 },
    { id: "seed31415_m16_std_10m", seed: 31415, modules: 16, marbles: 10, maxSeconds: 180 },
    { id: "seed9999_m26_epic_8m", seed: 9999, modules: 26, marbles: 8, maxSeconds: 240 },
  ];
  const round6 = (x) => Math.round(x * 1e6) / 1e6;

  const baseId = levelId.replace(/_(tas|baseline)$/, "");
  const cfg = CURATED_COURSES.find((c) => c.id === baseId);
  if (!cfg) throw new Error(`Unknown ext_js_marble_race level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_marble_race");

  // Validate action array structure strictly
  let chosenSlotOverride = null;
  let releaseTick = 0;
  for (let i = 0; i < actions.length; i++) {
    const act = actions[i];
    if (!act || typeof act !== "object" || typeof act.type !== "string") {
      throw new Error(`Invalid marble_race action at index ${i}: ${JSON.stringify(act)}`);
    }
    if (act.type === "select_release_slot") {
      if (!Number.isInteger(act.to_slot) || act.to_slot < 0 || act.to_slot >= cfg.marbles) {
        throw new Error(`Illegal marble_race to_slot: ${JSON.stringify(act)}`);
      }
      chosenSlotOverride = act.to_slot;
    } else if (act.type === "release_marble") {
      if (!Number.isInteger(act.tick) || act.tick < 0 || act.tick > cfg.maxSeconds * TICK_RATE_HZ) {
        throw new Error(`Illegal marble_race release tick: ${JSON.stringify(act)}`);
      }
      releaseTick = act.tick;
    } else {
      throw new Error(`Unknown marble_race action type: ${JSON.stringify(act.type)}`);
    }
  }

  const origRandom = Math.random;
  const origNow = Date.now;
  let course;
  Math.random = mrMulberry32((cfg.seed ^ 0x9e3779b9) >>> 0);
  Date.now = () => FIXED_NOW_MS;
  try {
    course = createCourse(cfg.seed, cfg.modules);
  } finally {
    Math.random = origRandom;
    Date.now = origNow;
  }

  const names = NAMES_POOL.slice(0, cfg.marbles);
  const sim = new Simulation(course, names, cfg.seed);
  const maxTicks = Math.round(cfg.maxSeconds * TICK_RATE_HZ);
  const slotWidth = (COURSE.right - COURSE.left) / Math.max(cfg.marbles, 1);
  const originalSlots = sim.marbles.map((m) =>
    Math.round((m.x - COURSE.left) / slotWidth - 0.5)
  );
  const targetMarble = sim.marbles[0];
  let chosenSlot = chosenSlotOverride !== null ? chosenSlotOverride : originalSlots[0];

  if (chosenSlot !== originalSlots[0]) {
    const occupant = sim.marbles.find((m, idx) => idx !== 0 && originalSlots[idx] === chosenSlot);
    const oldX = targetMarble.x;
    const newX = COURSE.left + (chosenSlot + 0.5) * slotWidth;
    targetMarble.x = newX;
    if (occupant) occupant.x = oldX;
  }

  const holdX = targetMarble.x;
  const holdY = COURSE.releaseY;
  const holdVx = targetMarble.vx;
  const holdVy = targetMarble.vy;
  const holdSpin = targetMarble.spin;
  if (releaseTick > 0) {
    targetMarble.vx = 0;
    targetMarble.vy = 0;
  }

  let ticks = 0;
  for (let t = 0; t < maxTicks; t++) {
    if (t < releaseTick) {
      targetMarble.x = holdX;
      targetMarble.y = holdY;
      targetMarble.vx = 0;
      targetMarble.vy = 0;
      targetMarble.stall = 0;
      targetMarble.assist = 0;
      targetMarble.best = holdY;
    } else if (t === releaseTick && releaseTick > 0) {
      targetMarble.x = holdX;
      targetMarble.y = holdY;
      targetMarble.vx = holdVx;
      targetMarble.vy = holdVy;
      targetMarble.spin = holdSpin;
      targetMarble.stall = 0;
      targetMarble.assist = 0;
    }
    sim.step();
    ticks = t + 1;
    if (t < releaseTick) {
      targetMarble.x = holdX;
      targetMarble.y = holdY;
      targetMarble.vx = 0;
      targetMarble.vy = 0;
      targetMarble.stall = 0;
      targetMarble.assist = 0;
      targetMarble.best = holdY;
    }
    if (targetMarble.finished) {
      sim.updateStandings();
      break;
    }
  }
  sim.updateStandings();

  const solved = Boolean(targetMarble.finished);
  const finishTime = solved ? round6(targetMarble.finishTime) : cfg.maxSeconds;
  const rank = targetMarble.rank + 1;
  const winner = sim.winner
    ? { name: sim.winner.name, index: sim.winner.index, time_s: round6(sim.winTime) }
    : null;

  const finalState = {
    course_seed: cfg.seed,
    modules: cfg.modules,
    course_height: round6(course.height),
    finish_y: round6(course.finishY),
    marble_count: cfg.marbles,
    ticks,
    solved,
    target_name: targetMarble.name,
    target_slot_original: originalSlots[0],
    target_slot_used: chosenSlot,
    release_tick: releaseTick,
    target_finish_time_s: solved ? round6(targetMarble.finishTime) : null,
    target_drop_to_finish_s: solved ? round6(targetMarble.finishTime - releaseTick * FIXED_DT) : null,
    target_rank: rank,
    target_best_y: round6(targetMarble.best),
    target_x: round6(targetMarble.x),
    target_y: round6(targetMarble.y),
    target_vx: round6(targetMarble.vx),
    target_vy: round6(targetMarble.vy),
    finished_count: sim.finishedCount,
    winner,
    marbles: sim.marbles.map((m) => ({
      index: m.index,
      name: m.name,
      x: round6(m.x),
      y: round6(m.y),
      best: round6(m.best),
      rank: m.rank + 1,
      finished: m.finished,
      finishTime: m.finished ? round6(m.finishTime) : null,
    })),
  };

  const actionsHash = sha256Prefixed(actions);
  const stateHash = sha256Prefixed(finalState);
  const detHash = sha256Prefixed({
    game_id: GAME_ID,
    commit_sha: UPSTREAM_COMMIT,
    seed: cfg.seed,
    modules: cfg.modules,
    marbles: cfg.marbles,
    actions_sha256: actionsHash,
    state_sha256: stateHash,
  });
  return {
    final_score: finishTime,
    frames_or_moves: ticks,
    determinism_hash: detHash,
    solved,
    info: { rank, ticks, chosen_slot: chosenSlot, release_tick: releaseTick },
  };
}

// 9. ext_js_shogi
async function replayJsShogi(repoRoot, levelId, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_shogi");
  const eng = await import(pathToFileURL(path.join(base, "engine.mjs")).href);
  const { SCENARIOS } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const { DEFAULT_SEED, OPPONENT_ID } = await import(pathToFileURL(path.join(base, "solver.mjs")).href);
  const COMMIT_SHA = "22aaeb859d8a4159d2a85d456bfe99bcbe558640";

  const scenario = SCENARIOS.find((s) => s.id === levelId);
  if (!scenario) throw new Error(`Unknown ext_js_shogi level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_shogi");
  const agentId = replayParams.agent_id || "tas_id_ab_d3";

  let idx = 0;
  const replayAgent = {
    chooseMove(_shogi, legal) {
      if (idx >= actions.length) {
        throw new Error(`Shogi action tape ended early at ply ${idx}`);
      }
      const usi = actions[idx++];
      if (typeof usi !== "string") {
        throw new Error(`Invalid Shogi move at index ${idx - 1}: ${JSON.stringify(usi)}`);
      }
      const found = legal.find((m) => m.usi === usi);
      if (!found) {
        throw new Error(`Illegal Shogi move at ply ${idx - 1}: ${JSON.stringify(usi)}`);
      }
      return { move: found, nodes: 0, ttHits: 0 };
    },
  };

  const res = eng.playMatch(scenario.fen, replayAgent, replayAgent, scenario.maxPlies);
  if (idx !== actions.length) {
    throw new Error(`Shogi action count mismatch: consumed ${idx} of ${actions.length}`);
  }
  const finalScore =
    res.outcome === "win" ? 200 - res.plies : res.outcome === "loss" ? -(200 - res.plies) : 0;
  const actionsSha = sha256Prefixed(res.actions);
  const stateObj = {
    level_id: scenario.id,
    fen: scenario.fen,
    outcome: res.outcome,
    endReason: res.endReason,
    plies: res.plies,
    finalFen: res.finalFen,
    finalMaterialDiff: res.finalMaterialDiff,
  };
  const stateSha = sha256Prefixed(stateObj);
  const detHash = sha256Prefixed({
    game_id: "ext_js_shogi",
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
    frames_or_moves: res.plies,
    determinism_hash: detHash,
    solved: res.outcome === "win",
    info: { outcome: res.outcome, end_reason: res.endReason },
  };
}

// 10. ext_js_table_games (4-player Mahjong headless replay)
async function replayJsTableGames(repoRoot, levelId, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_js_table_games");
  const upstreamDir = path.join(base, "upstream");
  const GAME_ID = "ext_js_table_games";
  const COMMIT_SHA = "c6185a5621759fcf7ee2b9b04c076dee4c8bfeac";
  const DEALS = [
    { level_id: "mahjong_deal_01_east_r1", seed: 101, round_num: 1, wind: "east", dealer_seat: 0 },
    { level_id: "mahjong_deal_02_east_r2", seed: 202, round_num: 2, wind: "east", dealer_seat: 1 },
    { level_id: "mahjong_deal_03_east_r3", seed: 303, round_num: 3, wind: "east", dealer_seat: 2 },
    { level_id: "mahjong_deal_04_east_r4", seed: 404, round_num: 4, wind: "east", dealer_seat: 3 },
    { level_id: "mahjong_deal_05_south_r1", seed: 505, round_num: 5, wind: "south", dealer_seat: 0 },
    { level_id: "mahjong_deal_06_south_r2", seed: 606, round_num: 6, wind: "south", dealer_seat: 1 },
    { level_id: "mahjong_deal_07_south_r3", seed: 707, round_num: 7, wind: "south", dealer_seat: 2 },
    { level_id: "mahjong_deal_08_south_r4", seed: 808, round_num: 8, wind: "south", dealer_seat: 3 },
  ];
  const MODS = [
    "constants", "tile", "wall", "hand", "scoring", "player", "dora",
    "shanten-table", "ai-engine", "ai-learning", "ai", "difficulty",
    "exploitative-ai", "furiten", "scoring-preview", "hand-path",
    "hint-engine", "python-bridge", "stats", "claude-player", "headless",
  ];

  const deal = DEALS.find((d) => d.level_id === levelId);
  if (!deal) throw new Error(`Unknown ext_js_table_games level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_js_table_games");
  for (let i = 0; i < actions.length; i++) {
    if (typeof actions[i] !== "string" || !/^t\d+:(?:discard|claim_pong|claim_chow):/.test(actions[i])) {
      throw new Error(`Invalid Mahjong action at index ${i}: ${JSON.stringify(actions[i])}`);
    }
  }
  const agentId = replayParams.agent_id || "tas_shanten_safe_v1";

  const origRandom = Math.random;
  const realDateNow = Date.now.bind(Date);
  const realPerfNow =
    typeof performance !== "undefined" && performance.now
      ? performance.now.bind(performance)
      : () => realDateNow();
  const origLog = console.log;

  let fakeNow = 1700000000000;
  let fakePerf = 0;
  Math.random = mulberry32(deal.seed);
  Date.now = () => (fakeNow += 1);
  if (typeof performance !== "undefined") performance.now = () => (fakePerf += 1);

  let roundResult;
  let idx = 0;
  let seat0Discards = 0;
  let seat0ClaimsOffered = 0;
  let seat0ClaimsAccepted = 0;

  try {
    global.window = global;
    global.MJ = {};
    global.document = {
      readyState: "complete",
      addEventListener: () => {},
      getElementById: () => null,
      body: {},
      createElement: () => ({
        className: "",
        classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
        appendChild() {},
        addEventListener() {},
        dataset: {},
        style: {},
        innerHTML: "",
        textContent: "",
        querySelectorAll() { return []; },
        querySelector() { return null; },
        outerHTML: "",
        title: "",
      }),
      querySelector: () => null,
      querySelectorAll: () => [],
    };
    global.localStorage = {
      _data: {},
      getItem(k) { return this._data[k] || null; },
      setItem(k, v) { this._data[k] = v; },
    };
    global.requestAnimationFrame = (f) => setTimeout(f, 0);

    console.log = () => {};
    for (const m of MODS) {
      const p = path.join(upstreamDir, "js", `${m}.js`);
      delete require.cache[require.resolve(p)];
      require(p);
    }
    const MJ = global.MJ;
    const Tile = MJ.Tile;

    const callback = (action, player, state, extraTile) => {
      const turn = state.turnCount || 0;
      if (action === "discard") {
        if (idx >= actions.length) {
          throw new Error(`Mahjong action tape ended early at discard turn ${turn}`);
        }
        const tok = actions[idx++];
        const prefix = `t${turn}:discard:`;
        if (!tok.startsWith(prefix)) {
          throw new Error(`Mahjong discard mismatch at index ${idx - 1}: got ${tok}, expected prefix ${prefix}`);
        }
        const tileName = tok.slice(prefix.length);
        const chosen = player.hand.concealed.find((t) => Tile.getName(t) === tileName);
        if (!chosen) {
          throw new Error(`Illegal Mahjong discard tile ${JSON.stringify(tileName)} at turn ${turn}`);
        }
        seat0Discards += 1;
        return chosen;
      }
      if (action === "claim_pong" || action === "claim_chow") {
        if (idx >= actions.length) {
          throw new Error(`Mahjong action tape ended early at ${action} turn ${turn}`);
        }
        const tok = actions[idx++];
        const expectedBase = `t${turn}:${action}:${Tile.getName(extraTile)}:`;
        if (!tok.startsWith(expectedBase)) {
          throw new Error(`Mahjong claim mismatch at index ${idx - 1}: got ${tok}, expected ${expectedBase}yes|no`);
        }
        const yn = tok.slice(expectedBase.length);
        if (yn !== "yes" && yn !== "no") {
          throw new Error(`Invalid Mahjong claim decision: ${tok}`);
        }
        seat0ClaimsOffered += 1;
        const accept = yn === "yes";
        if (accept) seat0ClaimsAccepted += 1;
        return accept;
      }
      return false;
    };

    const stats = new MJ.Stats.GameStats();
    const game = new MJ.Headless.HeadlessGame({
      verbose: false,
      playerTypes: ["claude", "ai", "ai", "ai"],
      claudeCallback: callback,
      includeFlowers: true,
      riichiEnabled: true,
      maxRounds: 1,
    });
    game.init(stats, null);
    roundResult = game.runRound(deal.round_num);
  } finally {
    console.log = origLog;
    Math.random = origRandom;
    Date.now = realDateNow;
    if (typeof performance !== "undefined") performance.now = realPerfNow;
  }

  if (idx !== actions.length) {
    throw new Error(`Mahjong trailing actions: consumed ${idx} of ${actions.length}`);
  }

  const solved = !roundResult.draw && roundResult.winner === 0;
  const finalScore = roundResult.draw
    ? 0
    : roundResult.winner === 0
      ? 1000 + roundResult.score
      : -roundResult.score - (roundResult.dealInBy === 0 ? 250 : 0);
  const outcome = roundResult.draw ? "draw" : solved ? "win" : "loss";

  const statePayload = {
    level_id: deal.level_id,
    seed: deal.seed,
    round_num: deal.round_num,
    wind: deal.wind,
    dealer_seat: deal.dealer_seat,
    outcome,
    winner: roundResult.winner,
    score: roundResult.score,
    net_score: finalScore,
    turns: roundResult.turns,
    wall_remaining: roundResult.wallRemaining,
    deal_in_by: roundResult.dealInBy,
    flowers: roundResult.flowers,
    breakdown: roundResult.breakdown.map((b) => ({ name: b.name, points: b.points })),
    seat0_discards: seat0Discards,
    seat0_claims_offered: seat0ClaimsOffered,
    seat0_claims_accepted: seat0ClaimsAccepted,
  };
  const actionsSha = sha256Prefixed(JSON.stringify(actions));
  const stateSha = sha256Prefixed(JSON.stringify(statePayload));
  const detHash = sha256Prefixed(
    `${GAME_ID}|${COMMIT_SHA}|${deal.level_id}|${deal.seed}|${agentId}|${actionsSha}|${stateSha}`
  );
  return {
    final_score: finalScore,
    frames_or_moves: actions.length,
    determinism_hash: detHash,
    solved,
    info: { outcome, winner: roundResult.winner, turns: roundResult.turns },
  };
}

// ===========================================================================
// TS ADAPTERS (5 native strip-mode + 4 enum-transform TS adapters = 9 total)
// ===========================================================================

// 11. ext_ts_jsrl
async function replayTsJsrl(repoRoot, levelId, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_ts_jsrl");
  await import(pathToFileURL(path.join(base, "ts_shim.mjs")).href);
  const { SCENARIOS } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const Level = (await import(pathToFileURL(path.join(base, "upstream/src/ts/model/Level.class.ts")).href)).default;
  const Being = (await import(pathToFileURL(path.join(base, "upstream/src/ts/model/Being.class.ts")).href)).default;
  const Item = (await import(pathToFileURL(path.join(base, "upstream/src/ts/model/Item.class.ts")).href)).default;
  const Player = (await import(pathToFileURL(path.join(base, "upstream/src/ts/model/Player.ts")).href)).default;
  const Tiles = (await import(pathToFileURL(path.join(base, "upstream/src/ts/data/Tiles.data.ts")).href)).default;
  const Races = (await import(pathToFileURL(path.join(base, "upstream/src/ts/data/Races.data.ts")).href)).default;
  const Items = (await import(pathToFileURL(path.join(base, "upstream/src/ts/data/Items.data.ts")).href)).default;
  const LevelLoader = (await import(pathToFileURL(path.join(base, "upstream/src/ts/LevelLoader.ts")).href)).default;
  const TestDisplay = (await import(pathToFileURL(path.join(base, "upstream/src/ts/display/TestDisplay.ts")).href)).default;

  const scenario = SCENARIOS.find((s) => s.id === levelId);
  if (!scenario) throw new Error(`Unknown ext_ts_jsrl level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_ts_jsrl");
  const policyId = replayParams.agent_id || "tas_astar_risk_v1";

  const ITEM_POOL = [
    Items.IRON_SWORD,
    Items.BOOK_OF_MIRDAS,
    Items.BOOK_OF_AURORA,
    Items.SPELL_OF_LOLZORS,
  ];
  const DIRS = [
    { name: "N", dx: 0, dy: -1 },
    { name: "S", dx: 0, dy: 1 },
    { name: "E", dx: 1, dy: 0 },
    { name: "W", dx: -1, dy: 0 },
    { name: "NE", dx: 1, dy: -1 },
    { name: "NW", dx: -1, dy: -1 },
    { name: "SE", dx: 1, dy: 1 },
    { name: "SW", dx: -1, dy: 1 },
  ];
  const DIR_BY_NAME = new Map(DIRS.map((d) => [d.name, d]));
  const cheb = (ax, ay, bx, by) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));
  const isWalkableTerrain = (lv, x, y) => Boolean(lv.map[x] && lv.map[x][y] && !lv.map[x][y].solid);
  const carveRect = (lv, x0, y0, x1, y1, tile = Tiles.GRASS) => {
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        if (lv.map[x] && lv.map[x][y] !== undefined) lv.map[x][y] = tile;
      }
    }
  };

  globalThis.__jsrlSetSeed(scenario.seed);
  const messages = [];
  const display = Object.create(TestDisplay);
  display.refresh = () => {};
  display.message = (s) => messages.push(String(s));
  display.textBox = { setText(s) { messages.push(String(s)); } };
  display.titleScreen = () => {};
  display.activateNewGame = () => {};
  const game = {
    display,
    input: { inputEnabled: true },
    world: { level: null, loadLevel() {} },
    player: Player,
    messages,
  };
  display.game = game;
  Player.game = game;
  Player.x = 0;
  Player.y = 0;
  Player.items = [];
  Player.memory = {};
  Player.visible = [];
  Player.init(game);

  const level = new Level(game, scenario.id);
  game.world.level = level;
  const w = scenario.width;
  const h = scenario.height;
  let exitPos = null;
  const itemPositions = [];

  if (scenario.mode === "upstream_map") {
    LevelLoader.loadLevel(level, scenario.mapId, "entry");
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        if (level.exits[x] && level.exits[x][y] && level.map[x][y] === Tiles.STAIRS_UP) {
          exitPos = { x, y };
        }
        if (level.items[x] && level.items[x][y]) {
          itemPositions.push({ x, y });
        }
      }
    }
  } else {
    level.map = [];
    for (let x = 0; x < w; x++) {
      level.map[x] = [];
      for (let y = 0; y < h; y++) {
        const border = x === 0 || y === 0 || x === w - 1 || y === h - 1;
        level.map[x][y] = border ? Tiles.BUSH : Tiles.GRASS;
      }
    }
    const rng = globalThis.__JSRL_SEED_RNG__;
    let startPos = { x: 2, y: Math.floor(h / 2) };
    if (scenario.mode === "courtyard") {
      const cx = Math.floor(w / 2);
      const cy = Math.floor(h / 2);
      carveRect(level, cx - 1, cy - 3, cx - 1, cy + 3, Tiles.BUSH);
      carveRect(level, cx - 4, cy, cx + 4, cy, Tiles.BUSH);
      level.map[cx - 1][cy] = Tiles.GRASS;
      level.map[cx - 1][cy - 2] = Tiles.GRASS;
      level.map[cx - 1][cy + 2] = Tiles.GRASS;
      startPos = { x: 2, y: cy };
      exitPos = { x: w - 3, y: cy };
    } else if (scenario.mode === "pillars") {
      for (let x = 5; x < w - 5; x += 4) {
        for (let y = 3; y < h - 3; y += 4) {
          carveRect(level, x, y, x + 1, y + 1, Tiles.BUSH);
        }
      }
      carveRect(level, 10, 1, 10, 3, Tiles.WATER);
      carveRect(level, w - 11, h - 4, w - 11, h - 2, Tiles.WATER);
      startPos = { x: 2, y: 2 };
      exitPos = { x: w - 3, y: h - 3 };
    } else if (scenario.mode === "gauntlet") {
      for (let x = 7; x < w - 5; x += 6) {
        for (let y = 1; y < h - 1; y++) level.map[x][y] = Tiles.BUSH;
        const gap1 = ((x * 3) % (h - 4)) + 2;
        const gap2 = Math.max(2, Math.min(h - 3, h - 1 - gap1));
        level.map[x][gap1] = Tiles.GRASS;
        level.map[x][gap2] = Tiles.GRASS;
      }
      startPos = { x: 2, y: Math.floor(h / 2) };
      exitPos = { x: w - 3, y: Math.floor(h / 2) };
    } else if (scenario.mode === "archipelago") {
      carveRect(level, 1, 1, w - 2, h - 2, Tiles.WATER);
      carveRect(level, 1, 2, 8, h - 3, Tiles.GRASS);
      carveRect(level, 11, 2, 18, h - 3, Tiles.GRASS);
      carveRect(level, 21, 2, w - 2, h - 3, Tiles.GRASS);
      carveRect(level, 8, 4, 11, 5, Tiles.GRASS);
      carveRect(level, 8, h - 6, 11, h - 5, Tiles.GRASS);
      carveRect(level, 18, 4, 21, 5, Tiles.GRASS);
      carveRect(level, 18, h - 6, 21, h - 5, Tiles.GRASS);
      startPos = { x: 2, y: Math.floor(h / 2) };
      exitPos = { x: w - 3, y: Math.floor(h / 2) };
    } else if (scenario.mode === "vault") {
      const mx = Math.floor(w / 2);
      const my = Math.floor(h / 2);
      for (let x = 1; x < w - 1; x++) level.map[x][my] = Tiles.BUSH;
      for (let y = 1; y < h - 1; y++) level.map[mx][y] = Tiles.BUSH;
      level.map[mx][4] = Tiles.GRASS;
      level.map[mx][h - 5] = Tiles.GRASS;
      level.map[6][my] = Tiles.GRASS;
      level.map[w - 7][my] = Tiles.GRASS;
      startPos = { x: 2, y: 2 };
      exitPos = { x: w - 3, y: h - 3 };
    } else if (scenario.mode === "swamp") {
      for (let i = 0; i < (scenario.bushCount || 55); i++) {
        level.map[rng.n(1, w - 2)][rng.n(1, h - 2)] = Tiles.BUSH;
      }
      for (let i = 0; i < (scenario.waterCount || 45); i++) {
        level.map[rng.n(1, w - 2)][rng.n(1, h - 2)] = Tiles.WATER;
      }
      startPos = { x: 2, y: Math.floor(h / 2) };
      exitPos = { x: w - 3, y: Math.floor(h / 2) };
      carveRect(level, startPos.x - 1, startPos.y - 1, startPos.x + 1, startPos.y + 1, Tiles.GRASS);
      carveRect(level, exitPos.x - 1, exitPos.y - 1, exitPos.x + 1, exitPos.y + 1, Tiles.GRASS);
    } else if (scenario.mode === "citadel") {
      for (const wallX of [10, 20, 30]) {
        for (let y = 1; y < h - 1; y++) level.map[wallX][y] = Tiles.BUSH;
        level.map[wallX][3] = Tiles.GRASS;
        level.map[wallX][Math.floor(h / 2)] = Tiles.GRASS;
        level.map[wallX][h - 4] = Tiles.GRASS;
      }
      carveRect(level, 14, 7, 16, 12, Tiles.WATER);
      carveRect(level, 24, 7, 26, 12, Tiles.WATER);
      startPos = { x: 2, y: Math.floor(h / 2) };
      exitPos = { x: w - 3, y: Math.floor(h / 2) };
    }

    Player.x = startPos.x;
    Player.y = startPos.y;
    level.addExit(startPos.x, startPos.y, "entry", Tiles.STAIRS_DOWN);
    level.addExit(exitPos.x, exitPos.y, "next", Tiles.STAIRS_UP);

    // BFS reachable
    const seen = new Set([`${startPos.x},${startPos.y}`]);
    const q = [{ x: startPos.x, y: startPos.y }];
    for (let head = 0; head < q.length; head++) {
      const cur = q[head];
      for (const d of DIRS) {
        const nx = cur.x + d.dx;
        const ny = cur.y + d.dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const k = `${nx},${ny}`;
        if (seen.has(k) || !isWalkableTerrain(level, nx, ny)) continue;
        seen.add(k);
        q.push({ x: nx, y: ny });
      }
    }
    const cells = [];
    for (let x = 1; x < w - 1; x++) {
      for (let y = 1; y < h - 1; y++) {
        if (isWalkableTerrain(level, x, y) && seen.has(`${x},${y}`)) cells.push({ x, y });
      }
    }
    const used = new Set([`${startPos.x},${startPos.y}`, `${exitPos.x},${exitPos.y}`]);
    const pickRandomCell = (minDist) => {
      const cands = cells.filter(
        (c) => !used.has(`${c.x},${c.y}`) && cheb(c.x, c.y, startPos.x, startPos.y) >= minDist
      );
      if (cands.length === 0) return null;
      const choice = cands[rng.n(0, cands.length - 1)];
      used.add(`${choice.x},${choice.y}`);
      return choice;
    };
    for (let i = 0; i < (scenario.itemCount || 2); i++) {
      const pos = pickRandomCell(3);
      if (pos) {
        level.addItem(new Item(ITEM_POOL[i % ITEM_POOL.length]), pos.x, pos.y);
        itemPositions.push(pos);
      }
    }
    for (let i = 0; i < (scenario.rats || 0); i++) {
      const pos = pickRandomCell(4);
      if (pos) {
        const rat = new Being(game, level, Races.RAT);
        rat.setIntent("RANDOM");
        level.addBeing(rat, pos.x, pos.y);
      }
    }
    for (let i = 0; i < (scenario.trolls || 0); i++) {
      const pos = pickRandomCell(6);
      if (pos) {
        const troll = new Being(game, level, Races.TROLL);
        troll.setIntent("CHASE");
        level.addBeing(troll, pos.x, pos.y);
      }
    }
  }
  Player.updateFOV();

  const totalItems = itemPositions.length;
  let hp = scenario.playerHp;
  let turns = 0;
  let itemsCollected = 0;
  let damageTaken = 0;
  let outcome = "budget_exceeded";
  let solved = false;

  if (actions.length > scenario.maxTurns) {
    throw new Error(`ext_ts_jsrl actions (${actions.length}) exceed maxTurns (${scenario.maxTurns})`);
  }

  for (let i = 0; i < actions.length; i++) {
    const act = actions[i];
    if (typeof act !== "string") {
      throw new Error(`Invalid jsrl action at index ${i}: ${JSON.stringify(act)}`);
    }
    turns++;
    if (act === "PICKUP") {
      const before = Player.items.length;
      Player.tryPickup();
      if (Player.items.length > before) itemsCollected++;
      level.beingsTurn();
    } else if (act === "WAIT") {
      level.beingsTurn();
    } else {
      const d = DIR_BY_NAME.get(act);
      if (!d) throw new Error(`Unknown jsrl action at index ${i}: ${JSON.stringify(act)}`);
      const nx = Player.x + d.dx;
      const ny = Player.y + d.dy;
      if (level.canWalkTo(nx, ny)) {
        Player.x = nx;
        Player.y = ny;
        Player.updateFOV();
      }
      if (Player.x === exitPos.x && Player.y === exitPos.y && itemsCollected >= totalItems) {
        outcome = "solved";
        solved = true;
        if (i + 1 !== actions.length) throw new Error(`Extra jsrl actions after reaching exit`);
        break;
      }
      level.beingsTurn();
    }
    let hits = 0;
    for (const b of level.beingsList) {
      if (cheb(Player.x, Player.y, b.x, b.y) <= 1) hits++;
    }
    if (hits > 0) {
      hp -= hits;
      damageTaken += hits;
      if (hp <= 0) {
        hp = 0;
        outcome = "death";
        solved = false;
        if (i + 1 !== actions.length) throw new Error(`Extra jsrl actions after player death`);
        break;
      }
    }
  }

  const rem = [];
  for (let x = 0; x < w; x++) {
    if (!level.items[x]) continue;
    for (let y = 0; y < h; y++) {
      if (level.items[x][y]) rem.push(`${x},${y}`);
    }
  }
  const beings = level.beingsList.map((b) => `${b.tileName}@${b.x},${b.y}`).join(";");
  const finalState = [
    `p=${Player.x},${Player.y}`,
    `hp=${hp}`,
    `t=${turns}`,
    `got=${itemsCollected}/${totalItems}`,
    `out=${outcome}`,
    `rem=[${rem.join(";")}]`,
    `b=[${beings}]`,
  ].join("|");
  const actionsSha = sha256Prefixed(JSON.stringify(actions));
  const stateSha = sha256Prefixed(finalState);
  const determinismHash = sha256Prefixed(
    JSON.stringify({
      scenario_id: scenario.id,
      seed: scenario.seed,
      policy_id: policyId,
      solved,
      outcome,
      turns,
      hp,
      items_collected: itemsCollected,
      damage_taken: damageTaken,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
    })
  );
  return {
    final_score: turns,
    frames_or_moves: turns,
    determinism_hash: determinismHash,
    solved,
    info: { outcome, hp, items_collected: itemsCollected, total_items: totalItems },
  };
}

// 12. ext_ts_moku_puzzle
async function replayTsMokuPuzzle(repoRoot, levelId, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_ts_moku_puzzle");
  await import(pathToFileURL(path.join(base, "ts_shim.mjs")).href);
  const { SCENARIOS } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const { defineFlow, defineNode, type } = await import(
    pathToFileURL(path.join(base, "upstream/flow/runner/define.ts")).href
  );
  const { compact, entryHash, pushEntry } = await import(
    pathToFileURL(path.join(base, "upstream/flow/runner/journal.ts")).href
  );
  const { createRngView } = await import(
    pathToFileURL(path.join(base, "upstream/model/rng/api.ts")).href
  );

  const GAME_ID = "ext_ts_moku_puzzle";
  const COMMIT_SHA = "b7f6a047d44f13faafa36f8a391c8a108a8f68bc";
  const scenario = SCENARIOS.find((s) => s.level_id === levelId);
  if (!scenario) throw new Error(`Unknown ext_ts_moku_puzzle level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_ts_moku_puzzle");
  const agentId = replayParams.agent_id || "tas_optimal_bfs_v1";

  const nodeName = (i) => `n${i}`;
  const rngBranch = { seed: scenario.rng_seed, streams: {} };
  const rng = createRngView(rngBranch);
  const s = rng.stream(`puzzle:${scenario.level_id}`);
  const N = scenario.num_nodes;
  const start = 0;
  const goal = N - 1;
  for (let i = 0; i < N; i++) {
    if (i !== start && i !== goal) {
      s.range(0, 3);
      s.range(0, 4);
    }
  }
  const interior = [];
  for (let i = 1; i < N - 1; i++) interior.push(i);
  for (let i = interior.length - 1; i > 0; i--) {
    const j = s.range(0, i);
    const tmp = interior[i];
    interior[i] = interior[j];
    interior[j] = tmp;
  }
  const keyNodes = new Map();
  for (let k = 0; k < scenario.num_keys; k++) keyNodes.set(interior[k], k);
  const switchNodes = new Map();
  for (let w = 0; w < scenario.num_switches; w++) switchNodes.set(interior[scenario.num_keys + w], w);

  const edges = Array.from({ length: N }, () => []);
  const seen = new Set();
  const addEdge = (u, v, reqKeyMask = 0, reqSwitchMask = 0, oneWay = false) => {
    if (u === v) return false;
    const key = `${u}->${v}`;
    if (seen.has(key)) return false;
    seen.add(key);
    edges[u].push({ from: u, to: v, outcome: `to_${v}`, reqKeyMask, reqSwitchMask, oneWay });
    return true;
  };
  for (let i = 0; i < N - 2; i++) {
    addEdge(i, i + 1, 0, 0, false);
    addEdge(i + 1, i, 0, 0, false);
  }
  const goalKeyReq = (1 << scenario.num_keys) - 1;
  const goalSwitchReq = (1 << scenario.num_switches) - 1;
  addEdge(N - 2, goal, goalKeyReq, goalSwitchReq, true);

  let added = 0;
  let guard = 0;
  while (added < scenario.extra_edges && guard < 200) {
    guard++;
    const u = s.range(0, N - 2);
    const v = s.range(0, N - 2);
    if (u === v || Math.abs(u - v) === 1) continue;
    const lockKey = scenario.num_keys > 0 && s.range(0, 2) === 0 ? 1 << s.range(0, scenario.num_keys - 1) : 0;
    const lockSw = scenario.num_switches > 0 && s.range(0, 3) === 0 ? 1 << s.range(0, scenario.num_switches - 1) : 0;
    if (addEdge(u, v, lockKey, lockSw, false)) {
      addEdge(v, u, lockKey, lockSw, false);
      added++;
    }
  }
  let oneWayAdded = 0;
  guard = 0;
  while (oneWayAdded < scenario.one_way_edges && guard < 200) {
    guard++;
    const u = s.range(1, N - 2);
    const v = s.range(0, N - 2);
    if (u === v) continue;
    if (addEdge(u, v, 0, 0, true)) oneWayAdded++;
  }
  for (let u = 0; u < N; u++) edges[u].sort((a, b) => a.to - b.to);

  const flowNodes = {};
  const flowEdges = {};
  for (let u = 0; u < N; u++) {
    const outcomes = {};
    const edgeTable = {};
    for (const e of edges[u]) {
      outcomes[e.outcome] = type();
      edgeTable[e.outcome] = nodeName(e.to);
    }
    if (u === goal) {
      outcomes.solved = type();
      edgeTable.solved = nodeName(goal);
    }
    flowNodes[nodeName(u)] = defineNode({
      rest: u === start || u === goal,
      over: u === goal,
      checkpoint: u === start || u === goal || keyNodes.has(u),
      outcomes,
    });
    flowEdges[nodeName(u)] = edgeTable;
  }
  const flow = defineFlow(scenario.level_id, { nodes: flowNodes, start: nodeName(start), edges: flowEdges });
  const rngStreamsAfterGen = { ...rngBranch.streams };

  const runnerState = { journal: [], journalIndex: 0 };
  compact(runnerState);
  let state = { node: start, keysMask: 0, switchesMask: 0 };
  const journalDigests = [];
  let stepsTaken = 0;

  if (actions.length > scenario.max_steps) {
    throw new Error(`moku_puzzle actions (${actions.length}) exceed max_steps (${scenario.max_steps})`);
  }
  for (let i = 0; i < actions.length; i++) {
    const tok = actions[i];
    if (typeof tok !== "string") throw new Error(`Invalid moku_puzzle action at ${i}`);
    const m = /^n(\d+)--(to_\d+)-->n(\d+)$/.exec(tok);
    if (!m) throw new Error(`Malformed moku_puzzle edge at ${i}: ${JSON.stringify(tok)}`);
    const u = Number(m[1]);
    const out = m[2];
    const v = Number(m[3]);
    if (u !== state.node) {
      throw new Error(`moku_puzzle edge origin mismatch at ${i}: got n${u}, at n${state.node}`);
    }
    const edge = edges[state.node].find(
      (e) =>
        e.from === u &&
        e.to === v &&
        e.outcome === out &&
        (state.keysMask & e.reqKeyMask) === e.reqKeyMask &&
        (state.switchesMask & e.reqSwitchMask) === e.reqSwitchMask
    );
    if (!edge) throw new Error(`Illegal or locked moku_puzzle edge at ${i}: ${tok}`);

    const nextKeys = keyNodes.has(edge.to) ? state.keysMask | (1 << keyNodes.get(edge.to)) : state.keysMask;
    const nextSwitches = switchNodes.has(edge.to)
      ? state.switchesMask ^ (1 << switchNodes.get(edge.to))
      : state.switchesMask;
    const committed = { node: edge.to, keysMask: nextKeys, switchesMask: nextSwitches };

    const entry = pushEntry(
      runnerState,
      {
        path: `${flow.id}/${nodeName(edge.from)}`,
        outcome: edge.outcome,
        payload: { keysMask: committed.keysMask, switchesMask: committed.switchesMask },
        next: `${flow.id}/${nodeName(edge.to)}`,
        now: stepsTaken + 1,
      },
      1000
    );
    journalDigests.push(entry.hash);
    state = committed;
    stepsTaken += 1;
  }

  const solved = state.node === goal;
  const finalScore = solved ? stepsTaken : scenario.max_steps;
  const finalStateObj = {
    level_id: scenario.level_id,
    final_node: nodeName(state.node),
    keys_mask: state.keysMask,
    switches_mask: state.switchesMask,
    goal_key_req: goalKeyReq,
    goal_switch_req: goalSwitchReq,
    steps_taken: stepsTaken,
    solved,
    journal_index: runnerState.journalIndex,
    journal_tail_hash: journalDigests.at(-1) ?? entryHash("start", "none", "start"),
    rng_streams: rngStreamsAfterGen,
  };
  const actionsSha = sha256Prefixed(actions.join("\n"));
  const stateSha = sha256Prefixed(JSON.stringify(finalStateObj));
  const determinismHash = sha256Prefixed(
    `${GAME_ID}|${COMMIT_SHA}|${scenario.level_id}|${scenario.rng_seed}|${agentId}|${finalScore}|${solved}|${actionsSha}|${stateSha}`
  );
  return {
    final_score: finalScore,
    frames_or_moves: stepsTaken,
    determinism_hash: determinismHash,
    solved,
    info: { final_node: nodeName(state.node), steps_taken: stepsTaken },
  };
}

// 13. ext_ts_patchwork
async function replayTsPatchwork(repoRoot, levelId, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_ts_patchwork");
  const { SCENARIOS } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const { boot } = await import(pathToFileURL(path.join(base, "upstream/engine/engine.ts")).href);
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);

  const scenario = SCENARIOS.find((s) => s.level_id === levelId);
  if (!scenario) throw new Error(`Unknown ext_ts_patchwork level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_ts_patchwork");
  const agentId = replayParams.agent_id || "tas_alphabeta_v1";

  const countFilled = (grid, size) => {
    let c = 0;
    for (let r = 0; r < size; r++) {
      let m = grid[r];
      while (m) { m &= m - 1; c++; }
    }
    return c;
  };
  const playerScore = (g, p) => {
    const filled = countFilled(p.grid, g.quiltSize);
    const empty = g.quiltSize * g.quiltSize - filled;
    return p.buttons - 2 * empty + (p.bonus7x7 ? 7 : 0);
  };
  const getCurrentSeat = (g) => {
    if (g.done) return -1;
    if (g.players[0].pos < g.players[1].pos) return 0;
    if (g.players[1].pos < g.players[0].pos) return 1;
    return g.lastMoved;
  };

  const origRand = Math.random;
  Math.random = mulberry32(scenario.rng_seed);
  try {
    const scene = {
      world: { seed: scenario.rng_seed },
      prefabs: { game: { initialized: false } },
      actors: [{ is: "game" }],
      seats: 2,
    };
    const truth = boot(scene, adapterMod.patchworkSim);
    truth.open();
    truth.open();

    let seq = 1;
    const sendAndStep = (seat, action, args) => {
      truth.inbox(seat, { seq: seq++, n: truth.n, id: 1, action, args });
      truth.step(1 / 60);
    };
    sendAndStep(0, "init", [JSON.stringify(scenario)]);

    let agentMoves = 0;
    for (let i = 0; i < actions.length; i++) {
      const g = truth.rows[0].data;
      if (g.done) throw new Error(`Extra patchwork action after game end at index ${i}`);
      const tok = actions[i];
      if (typeof tok !== "string") throw new Error(`Invalid patchwork action at ${i}`);
      const expectedSeat = getCurrentSeat(g);

      const mBuy = /^P([01]):buy:(\d+)#(\d+)@(\d+),(\d+)r(\d+)$/.exec(tok);
      const mPass = /^P([01]):pass->(\d+)$/.exec(tok);
      const prevPlies = g.plies;

      if (mBuy) {
        const seat = Number(mBuy[1]);
        const slot = Number(mBuy[2]);
        const tileId = Number(mBuy[3]);
        const r = Number(mBuy[4]);
        const c = Number(mBuy[5]);
        const orient = Number(mBuy[6]);
        if (seat !== expectedSeat) {
          throw new Error(`Patchwork turn mismatch at ${i}: got P${seat}, expected P${expectedSeat}`);
        }
        if (slot < 0 || slot > 2 || slot >= g.ring.length) {
          throw new Error(`Illegal patchwork slot ${slot} at ${i}`);
        }
        const tile = g.ring[(g.spool + slot) % g.ring.length];
        if (!tile || tile.id !== tileId) {
          throw new Error(`Patchwork tile id mismatch at ${i}: got #${tileId}, expected #${tile?.id}`);
        }
        sendAndStep(seat, "buy", [slot, orient, r, c]);
        if (truth.rows[0].data.plies === prevPlies) {
          throw new Error(`Rejected patchwork buy action at ${i}: ${tok}`);
        }
        if (seat === scenario.agent_seat) agentMoves++;
      } else if (mPass) {
        const seat = Number(mPass[1]);
        const targetPos = Number(mPass[2]);
        if (seat !== expectedSeat) {
          throw new Error(`Patchwork turn mismatch at ${i}: got P${seat}, expected P${expectedSeat}`);
        }
        sendAndStep(seat, "pass", []);
        const gAfter = truth.rows[0].data;
        if (gAfter.plies === prevPlies || gAfter.players[seat].pos !== targetPos) {
          throw new Error(`Rejected or mismatched patchwork pass at ${i}: ${tok}`);
        }
        if (seat === scenario.agent_seat) agentMoves++;
      } else {
        throw new Error(`Malformed patchwork action at ${i}: ${JSON.stringify(tok)}`);
      }
    }

    const gEnd = truth.rows[0].data;
    const agentP = gEnd.players[scenario.agent_seat];
    const oppP = gEnd.players[1 - scenario.agent_seat];
    const margin = playerScore(gEnd, agentP) - playerScore(gEnd, oppP);
    const solved = margin > 0;

    const actionsSha = sha256Prefixed(JSON.stringify(actions));
    const finalSnap = truth.save();
    const stateSha = sha256Prefixed(JSON.stringify(finalSnap.rows[0].data));
    const detHash = sha256Prefixed(
      JSON.stringify({
        game_id: adapterMod.GAME_ID,
        commit_sha: adapterMod.UPSTREAM_COMMIT,
        level_id: scenario.level_id,
        rng_seed: scenario.rng_seed,
        agent_id: agentId,
        actions_sha256: actionsSha,
        state_sha256: stateSha,
        final_score: margin,
        solved,
      })
    );
    return {
      final_score: margin,
      frames_or_moves: agentMoves,
      determinism_hash: detHash,
      solved,
      info: { agent_score: playerScore(gEnd, agentP), opp_score: playerScore(gEnd, oppP) },
    };
  } finally {
    Math.random = origRand;
  }
}

// 14. ext_ts_simple_catan
async function replayTsSimpleCatan(repoRoot, levelId, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_ts_simple_catan");
  await import(pathToFileURL(path.join(base, "ts_loader.mjs")).href);
  const { SCENARIOS } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const { createInitialState } = await import(pathToFileURL(path.join(base, "upstream/src/model/setup.ts")).href);
  const { applyAction } = await import(pathToFileURL(path.join(base, "upstream/src/model/game-logic.ts")).href);
  const { getValidActions } = await import(pathToFileURL(path.join(base, "upstream/src/model/validation.ts")).href);
  const { getNodesForTile } = await import(pathToFileURL(path.join(base, "upstream/src/model/board.ts")).href);
  const { RESOURCE_INDEX, TERRAIN_TO_RESOURCE } = await import(
    pathToFileURL(path.join(base, "upstream/src/model/decks.ts")).href
  );

  const UPSTREAM_COMMIT = "c0ba90a00df2b36f302d329c2c8ea0d5ef9136d6";
  const PIP_WEIGHTS = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 0, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };
  const scenario = SCENARIOS.find((s) => s.level_id === levelId);
  if (!scenario) throw new Error(`Unknown ext_ts_simple_catan level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_ts_simple_catan");
  const agentId = replayParams.agent_id || "tas_ev_lookahead_v1";

  const actionKey = (action) => {
    switch (action.type) {
      case "buildSettlement": return `S:${action.nodeId}`;
      case "buildRoad": return `R:${action.edge}`;
      case "buildCity": return `C:${action.nodeId}`;
      case "maritimeTrade": return `T:${action.give}>${action.receive}@${action.ratio}`;
      case "rollDice": return "ROLL";
      case "endTurn": return "END";
      default: return String(action.type);
    }
  };

  let state = createInitialState(scenario.player_count, scenario.board_seed);
  const nodeInfo = new Map();
  for (const nodeId of state.board.graph.allNodes()) {
    nodeInfo.set(nodeId, {
      pips: 0,
      resPips: [0, 0, 0, 0, 0],
      resMask: 0,
      distinctRes: 0,
      port: state.board.portNodes[String(nodeId)] || null,
    });
  }
  for (const tile of state.board.tiles) {
    const res = TERRAIN_TO_RESOURCE[tile.terrain];
    if (!res || tile.number == null) continue;
    const w = PIP_WEIGHTS[tile.number] || 0;
    const rIdx = RESOURCE_INDEX[res];
    for (const nid of getNodesForTile(tile)) {
      const info = nodeInfo.get(nid);
      if (!info) continue;
      info.pips += w;
      info.resPips[rIdx] += w;
      if ((info.resMask & (1 << rIdx)) === 0) {
        info.resMask |= 1 << rIdx;
        info.distinctRes += 1;
      }
    }
  }
  const computeTotalPips = (st, color) => {
    let totalPips = 0;
    for (const [nidStr, b] of Object.entries(st.board.buildings)) {
      if (b.owner !== color) continue;
      const mult = b.type === "city" ? 2 : 1;
      const info = nodeInfo.get(Number(nidStr));
      if (info) totalPips += info.pips * mult;
    }
    return totalPips;
  };

  const agentColor = state.players[scenario.agent_seat].color;
  let agentMoves = 0;

  for (let i = 0; i < actions.length; i++) {
    if (state.phase.type === "gameOver" || state.turnNumber >= scenario.max_turns) {
      throw new Error(`Extra Catan action after game end at index ${i}`);
    }
    const tok = actions[i];
    if (typeof tok !== "string") throw new Error(`Invalid Catan action at ${i}`);
    const currentSeat = state.currentPlayerIndex;
    const color = state.players[currentSeat].color;
    const valid = getValidActions(state);
    const matched = valid.find((a) => `${color[0].toUpperCase()}:${actionKey(a)}` === tok);
    if (!matched) {
      throw new Error(`Illegal Catan action at index ${i}: ${JSON.stringify(tok)}`);
    }
    if (currentSeat === scenario.agent_seat && matched.type !== "rollDice" && matched.type !== "endTurn") {
      agentMoves += 1;
    }
    state = applyAction(state, matched);
  }

  const summary = {
    turn: state.turnNumber,
    phase: state.phase,
    longestRoadHolder: state.longestRoadHolder,
    players: state.players.map((p) => ({
      color: p.color,
      vp: p.victoryPoints,
      roads: p.roadsBuilt,
      settlements: p.settlementsBuilt,
      cities: p.citiesBuilt,
      longestRoad: p.longestRoadLength,
      resources: p.resources,
      pips: computeTotalPips(state, p.color),
    })),
    buildingsCount: Object.keys(state.board.buildings).length,
    roadsCount: Object.keys(state.board.roads).length,
  };
  const agentPlayer = state.players[scenario.agent_seat];
  const oppPlayers = state.players.filter((_, idx) => idx !== scenario.agent_seat);
  const bestOppVp = Math.max(...oppPlayers.map((p) => p.victoryPoints));
  const agentProd = computeTotalPips(state, agentColor);
  const bestOppProd = Math.max(...oppPlayers.map((p) => computeTotalPips(state, p.color)));

  let outcome = "draw";
  let solved = false;
  if (state.phase.type === "gameOver") {
    if (state.phase.winner === agentColor) {
      outcome = "win";
      solved = true;
    } else {
      outcome = "loss";
    }
  }
  const vpMargin = agentPlayer.victoryPoints - bestOppVp;
  const prodMargin = agentProd - bestOppProd;
  const speedBonus = solved ? Math.max(0, scenario.max_turns - state.turnNumber) : 0;
  const outcomeBonus = outcome === "win" ? 1000 : outcome === "loss" ? -1000 : 0;
  const finalScore = outcomeBonus + vpMargin * 50 + speedBonus + prodMargin;

  const actionsSha = sha256Prefixed(actions.join("\n"));
  const stateSha = sha256Prefixed(JSON.stringify(summary));
  const determinismHash = sha256Prefixed(
    `${UPSTREAM_COMMIT}|${scenario.level_id}|${agentId}|${scenario.rng_seed}|${actionsSha}|${stateSha}|${finalScore}`
  );
  return {
    final_score: finalScore,
    frames_or_moves: agentMoves,
    determinism_hash: determinismHash,
    solved,
    info: { outcome, agent_vp: agentPlayer.victoryPoints, turns: state.turnNumber },
  };
}

// 15. ext_ts_parlour (FreeCell)
async function replayTsParlour(repoRoot, levelId, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_ts_parlour");
  await import(pathToFileURL(path.join(base, "ts_shim.mjs")).href);
  const { SCENARIOS } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const { createSession, sessionApply } = await import("@parlour/engine");
  const { SUITS, freecellConfig, freecellGame, legalMovesFor } = await import(
    pathToFileURL(path.join(base, "upstream/packages/game-freecell/src/index.ts")).href
  );

  const scenario = SCENARIOS.find((s) => s.level_id === levelId);
  if (!scenario) throw new Error(`Unknown ext_ts_parlour level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_ts_parlour");
  const agentId = replayParams.agent_id || "tas_solver_bestfirst_v1";

  let session = createSession(freecellGame, {
    seed: scenario.rng_seed,
    config: freecellConfig.resolve({ freeCells: scenario.free_cells }),
    seats: 1,
  });

  for (let i = 0; i < actions.length; i++) {
    const tok = actions[i];
    if (typeof tok !== "string") throw new Error(`Invalid parlour move at ${i}`);
    const legal = legalMovesFor(session.state);
    const mv = legal.find((m) => adapterMod.formatMove(m) === tok);
    if (!mv) throw new Error(`Illegal FreeCell move at step ${i}: ${JSON.stringify(tok)}`);
    const res = sessionApply(freecellGame, session, 0, mv.id, mv.payload);
    if (res.rejected) {
      throw new Error(`Rejected FreeCell move at step ${i}: ${tok} (${res.rejected.code})`);
    }
    session = res.session;
  }

  let fTotal = 0;
  for (const suit of SUITS) fTotal += session.state.foundations[suit].length;
  const solved = session.state.stage === "won" && fTotal === 52;
  const finalState = adapterMod.serializeState(session.state);
  const actionsSha = sha256Prefixed(JSON.stringify(actions));
  const stateSha = sha256Prefixed(finalState);
  const detPayload = JSON.stringify({
    game_id: adapterMod.GAME_ID,
    level_id: scenario.level_id,
    rng_seed: scenario.rng_seed,
    agent_id: agentId,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
    final_score: fTotal,
    solved,
  });
  return {
    final_score: fTotal,
    frames_or_moves: actions.length,
    determinism_hash: sha256Prefixed(detPayload),
    solved,
    info: { stage: session.state.stage, foundation_cards: fTotal },
  };
}

// 16. ext_ts_hanabi (enum-transform hook)
async function replayTsHanabi(repoRoot, levelId, actions, replayParams) {
  const base = path.join(repoRoot, "harness/adapters/ext_ts_hanabi");
  await import(pathToFileURL(path.join(base, "ts_loader.mjs")).href);
  installWrapEnumHook();

  const { SCENARIOS } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const actionsMod = await import(pathToFileURL(path.join(base, "upstream/src/lib/actions.ts")).href);
  const stateMod = await import(pathToFileURL(path.join(base, "upstream/src/lib/state.ts")).href);

  const GAME_ID = "ext_ts_hanabi";
  const COMMIT_SHA = "9a9ce26ab14680cc48f7a105c32faec0cf002804";
  const scenario = SCENARIOS.find((s) => s.level_id === levelId);
  if (!scenario) throw new Error(`Unknown ext_ts_hanabi level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_ts_hanabi");
  const agentId = replayParams.agent_id || "tas_belief_tracker_v1";

  const origDateNow = Date.now;
  Date.now = () => 1700000000000;
  try {
    const variant =
      scenario.variant === "multicolor" ? stateMod.GameVariant.MULTICOLOR : stateMod.GameVariant.CLASSIC;
    let state = actionsMod.newGame({
      id: scenario.level_id,
      variant,
      playersCount: scenario.players_count,
      allowRollback: false,
      preventLoss: false,
      seed: `hanabi_deal_${scenario.rng_seed}`,
      private: false,
      hintsLevel: stateMod.IGameHintsLevel.DIRECT,
      turnsHistory: true,
      botsWait: 0,
      gameMode: stateMod.GameMode.PASS_AND_PLAY,
      colorBlindMode: false,
    });
    for (let i = 0; i < scenario.players_count; i++) {
      state = actionsMod.joinGame(state, { id: `player_${i}`, name: `P${i}`, bot: true });
    }

    const COLOR_MAP = {
      B: "blue",
      G: "green",
      R: "red",
      W: "white",
      Y: "yellow",
      M: "multicolor",
    };

    for (let i = 0; i < actions.length; i++) {
      if (actionsMod.isGameOver(state)) {
        throw new Error(`Extra Hanabi action after game over at index ${i}`);
      }
      const tok = actions[i];
      if (typeof tok !== "string") throw new Error(`Invalid Hanabi action at ${i}`);
      let actObj = null;
      let m;
      if ((m = /^P(\d+):PLAY:(\d+)$/.exec(tok))) {
        actObj = { action: "play", from: Number(m[1]), cardIndex: Number(m[2]) };
      } else if ((m = /^P(\d+):DISC:(\d+)$/.exec(tok))) {
        actObj = { action: "discard", from: Number(m[1]), cardIndex: Number(m[2]) };
      } else if ((m = /^P(\d+):HINT:P(\d+):C:([A-Z])$/.exec(tok))) {
        const col = COLOR_MAP[m[3]];
        if (!col) throw new Error(`Unknown Hanabi color code: ${m[3]}`);
        actObj = { action: "hint", from: Number(m[1]), to: Number(m[2]), type: "color", value: col };
      } else if ((m = /^P(\d+):HINT:P(\d+):N:([1-5])$/.exec(tok))) {
        actObj = { action: "hint", from: Number(m[1]), to: Number(m[2]), type: "number", value: Number(m[3]) };
      } else {
        throw new Error(`Malformed Hanabi action at ${i}: ${JSON.stringify(tok)}`);
      }
      if (actObj.from !== state.currentPlayer) {
        throw new Error(`Hanabi player mismatch at ${i}: got P${actObj.from}, expected P${state.currentPlayer}`);
      }
      const nextState = actionsMod.commitAction(state, actObj);
      if (nextState === state) {
        throw new Error(`Rejected/no-op Hanabi action at ${i}: ${tok}`);
      }
      state = nextState;
    }

    const cardCode = (c) => `${c.color[0].toUpperCase()}${c.number}`;
    const finalScore = actionsMod.getScore(state);
    const maxScore = actionsMod.getMaximumScore(state);
    const maxPossibleScore = actionsMod.getMaximumPossibleScore(state);
    const solved = finalScore === maxScore && state.tokens.strikes < 3;

    const finalStateSummary = {
      status: state.status,
      players_count: state.options.playersCount,
      variant: state.options.variant,
      score: finalScore,
      max_score: maxScore,
      max_possible_score: maxPossibleScore,
      strikes: state.tokens.strikes,
      hints_remaining: state.tokens.hints,
      draw_pile_left: state.drawPile.length,
      actions_left: state.actionsLeft,
      turns_count: state.turnsHistory.length,
      played_cards: state.playedCards.map(cardCode).sort(),
      discard_count: state.discardPile.length,
      discard_cards: state.discardPile.map(cardCode).sort(),
      fireworks: actionsMod.getPlayedCardsPile(state),
    };
    const actionsSha = sha256Prefixed(actions);
    const stateSha = sha256Prefixed(finalStateSummary);
    const detHash = sha256Prefixed({
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: scenario.level_id,
      rng_seed: scenario.rng_seed,
      agent_id: agentId,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
      final_score: finalScore,
      frames_or_moves: actions.length,
      solved,
    });
    return {
      final_score: finalScore,
      frames_or_moves: actions.length,
      determinism_hash: detHash,
      solved,
      info: { strikes: state.tokens.strikes, status: state.status },
    };
  } finally {
    Date.now = origDateNow;
  }
}

// 17. ext_ts_makruk (enum-transform hook)
async function replayTsMakruk(repoRoot, levelId, actions, replayParams) {
  installPreEnumHook();
  const base = path.join(repoRoot, "harness/adapters/ext_ts_makruk");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const { SCENARIOS } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const makruk = await import(pathToFileURL(path.join(base, "upstream/src/index.ts")).href);

  const scenario = SCENARIOS.find((s) => s.level_id === levelId);
  if (!scenario) throw new Error(`Unknown ext_ts_makruk level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_ts_makruk");
  const agentId = replayParams.agent_id || "tas_alphabeta_id_v1";

  let game = makruk.createGameFromFen(scenario.fen);
  let totalPlies = 0;
  let agentMoves = 0;
  let outcome = "draw";
  let resultDesc = "Ply limit reached";

  if (actions.length > scenario.max_plies) {
    throw new Error(`Makruk actions (${actions.length}) exceed max_plies (${scenario.max_plies})`);
  }

  for (let i = 0; i < actions.length; i++) {
    const tok = actions[i];
    if (typeof tok !== "string") throw new Error(`Invalid Makruk action at ${i}`);
    const legal = makruk.generateLegalMoves(game);
    const mv = legal.find((m) => adapterMod.formatAction(m) === tok);
    if (!mv) throw new Error(`Illegal Makruk move at ply ${i}: ${JSON.stringify(tok)}`);
    if (game.turn === scenario.agent_side) agentMoves++;
    game = makruk.move(game, mv);
    totalPlies++;
  }

  if (makruk.isCheckmate(game)) {
    outcome = game.turn === scenario.agent_side ? "loss" : "win";
    resultDesc = outcome === "win" ? "Checkmate delivered" : "Checkmated";
  } else if (makruk.isStalemate(game)) {
    outcome = "draw";
    resultDesc = "Stalemate";
  } else if (makruk.isInsufficientMaterial(game)) {
    outcome = "draw";
    resultDesc = "Insufficient material";
  } else if (makruk.isThreefoldRepetition(game)) {
    outcome = "draw";
    resultDesc = "Threefold repetition";
  } else if (game.countdown && makruk.isCountdownExpired(game.countdown)) {
    outcome = "draw";
    resultDesc = "Makruk countdown expired";
  } else if (makruk.isGameOver(game) || makruk.isDraw(game)) {
    outcome = "draw";
    resultDesc = "Game over draw";
  } else if (totalPlies < scenario.max_plies) {
    const legal = makruk.generateLegalMoves(game);
    if (legal.length === 0) {
      outcome = makruk.isCheck(game)
        ? game.turn === scenario.agent_side ? "loss" : "win"
        : "draw";
      resultDesc = makruk.isCheck(game)
        ? outcome === "win" ? "Checkmate delivered" : "Checkmated"
        : "Stalemate";
    }
  }

  const finalFen = makruk.exportFen(game);
  const mat = adapterMod.computeMaterial(game.board);
  const matMarginRaw =
    scenario.agent_side === makruk.Color.WHITE ? mat.white - mat.black : mat.black - mat.white;
  const materialMargin = Math.round(matMarginRaw * 10);
  let finalScore = materialMargin;
  if (outcome === "win") {
    finalScore = 1000 + Math.max(0, scenario.max_plies - totalPlies) + materialMargin;
  } else if (outcome === "loss") {
    finalScore = -1000 - Math.max(0, scenario.max_plies - totalPlies) + materialMargin;
  }
  const solved = outcome === "win";
  const actionsSha = sha256Prefixed(JSON.stringify(actions));
  const stateSha = sha256Prefixed(
    JSON.stringify({
      fen: finalFen,
      outcome,
      resultDesc,
      totalPlies,
      finalScore,
      material: mat,
    })
  );
  const detHash = sha256Prefixed(
    JSON.stringify({
      game_id: adapterMod.GAME_ID,
      commit_sha: adapterMod.COMMIT_SHA,
      level_id: scenario.level_id,
      agent_id: agentId,
      rng_seed: scenario.seed,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
      final_score: finalScore,
      solved,
    })
  );
  return {
    final_score: finalScore,
    frames_or_moves: agentMoves,
    determinism_hash: detHash,
    solved,
    info: { outcome, result_desc: resultDesc, total_plies: totalPlies },
  };
}

// 18. ext_ts_tafl (enum-transform hook)
async function replayTsTafl(repoRoot, levelId, actions, replayParams) {
  installPreEnumHook();
  const base = path.join(repoRoot, "harness/adapters/ext_ts_tafl");
  const adapterMod = await import(pathToFileURL(path.join(base, "adapter.mjs")).href);
  const { SCENARIOS } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);

  const scenario = SCENARIOS.find((s) => s.level_id === levelId);
  if (!scenario) throw new Error(`Unknown ext_ts_tafl level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_ts_tafl");
  const agentId = replayParams.agent_id || "tas_alphabeta_id_v1";

  const tafl = new adapterMod.Tafl();
  const initialBoard = adapterMod.resolvePresetBoard(scenario);
  const rules = adapterMod.buildRules(scenario, { saveActions: false });
  let state = tafl.initialState({ board: initialBoard, rules });
  const agentSide = scenario.agent_side;
  let agentMoves = 0;

  if (actions.length > scenario.max_plies) {
    throw new Error(`Tafl actions (${actions.length}) exceed max_plies (${scenario.max_plies})`);
  }

  for (let i = 0; i < actions.length; i++) {
    if (state.result?.finished) {
      throw new Error(`Extra Tafl action after game end at ply ${i}`);
    }
    const tok = actions[i];
    if (typeof tok !== "string") throw new Error(`Invalid Tafl action at ${i}`);
    const side = tafl.turnSide(state);
    const possible = tafl.getPossibleActions(state);
    const mv = possible.find((a) => adapterMod.formatAction(side, a) === tok);
    if (!mv) throw new Error(`Illegal Tafl move at ply ${i}: ${JSON.stringify(tok)}`);
    if (side === agentSide) agentMoves++;
    state = tafl.act(state, mv);
  }

  const totalPlies = actions.length;
  const finalCounts = adapterMod.countPieces(state.board);
  let outcome = "draw";
  let resultDesc = "max_plies_draw";
  if (state.result?.finished) {
    resultDesc = state.result.desc || "finished";
    if (!state.result.winner) outcome = "draw";
    else if (state.result.winner === agentSide) outcome = "win";
    else outcome = "loss";
  }
  const solved = outcome === "win";
  const materialMargin =
    agentSide === adapterMod.TaflSide.DEFENDER
      ? finalCounts.defenders * 2 - finalCounts.attackers
      : finalCounts.attackers - finalCounts.defenders * 2;
  const plyBonus = scenario.max_plies - totalPlies;
  let finalScore = materialMargin;
  if (outcome === "win") finalScore = 1000 + plyBonus + materialMargin;
  else if (outcome === "loss") finalScore = -1000 - plyBonus + materialMargin;

  const finalBoardStr = adapterMod.parseBoardString(state.board);
  const actionsSha = sha256Prefixed(JSON.stringify(actions));
  const stateSha = sha256Prefixed(
    JSON.stringify({
      level_id: scenario.level_id,
      agent_id: agentId,
      outcome,
      result_desc: resultDesc,
      total_plies: totalPlies,
      final_score: finalScore,
      final_board: finalBoardStr,
      attackers_left: finalCounts.attackers,
      defenders_left: finalCounts.defenders,
      king_pos: finalCounts.king,
    })
  );
  const determinismHash = sha256Prefixed(`${actionsSha}|${stateSha}|${finalScore}|${solved}`);
  return {
    final_score: finalScore,
    frames_or_moves: agentMoves,
    determinism_hash: determinismHash,
    solved,
    info: { outcome, result_desc: resultDesc, total_plies: totalPlies },
  };
}

// 19. ext_ts_take6 (enum-transform hook)
async function replayTsTake6(repoRoot, levelId, actions, replayParams) {
  installPreEnumHook();
  const base = path.join(repoRoot, "harness/adapters/ext_ts_take6");
  await import(pathToFileURL(path.join(base, "ts_shim.mjs")).href);
  const { SCENARIOS } = await import(pathToFileURL(path.join(base, "scenarios.mjs")).href);
  const eng = await import(pathToFileURL(path.join(base, "upstream/engine/index.ts")).href);

  const GAME_ID = "ext_ts_take6";
  const UPSTREAM_COMMIT_FULL = "1c51a9cc1602b263bae71308dad9e380d6ee07a5";
  const scenario = SCENARIOS.find((s) => s.level_id === levelId);
  if (!scenario) throw new Error(`Unknown ext_ts_take6 level_id: ${levelId}`);
  assertNonEmptyArray(actions, "ext_ts_take6");
  const agentId = replayParams.agent_id || "tas_expected_penalty_v1";

  // Deterministic opponent policies mirrored identically from ext_ts_take6/adapter.mjs
  const rowPoints = (row) => {
    let s = 0;
    for (const c of row) s += c.points;
    return s;
  };
  const bestTargetRow = (rows, cardNumber) => {
    let bestIdx = -1;
    let bestTail = -1;
    for (let i = 0; i < rows.length; i++) {
      const tail = rows[i][rows[i].length - 1].number;
      if (tail < cardNumber && tail > bestTail) {
        bestTail = tail;
        bestIdx = i;
      }
    }
    return bestIdx;
  };
  const chooseOpponentCard = (policy, view, playerIdx) => {
    const hand = [...view.players[playerIdx].hand].sort((a, b) => a.number - b.number);
    const rows = view.rows;
    if (policy === "low_first") return hand[0];
    if (policy === "high_first") return hand[hand.length - 1];
    if (policy === "median_card") return hand[Math.floor((hand.length - 1) / 2)];
    if (policy === "greedy_gap") {
      let bestCard = hand[0];
      let bestScore = Infinity;
      for (const c of hand) {
        const rIdx = bestTargetRow(rows, c.number);
        let s;
        if (rIdx === -1) {
          s = 100 + Math.min(...rows.map(rowPoints));
        } else {
          const row = rows[rIdx];
          const gap = c.number - row[row.length - 1].number;
          s = row.length >= 5 ? 50 + rowPoints(row) : gap + row.length * 0.5;
        }
        if (s < bestScore) { bestScore = s; bestCard = c; }
      }
      return bestCard;
    }
    let bestCard = hand[0];
    let bestScore = Infinity;
    for (const c of hand) {
      const rIdx = bestTargetRow(rows, c.number);
      let s;
      if (rIdx === -1) {
        const minPts = Math.min(...rows.map(rowPoints));
        s = minPts * 3.0 + (c.number < 20 ? -2.0 : 4.0);
      } else {
        const row = rows[rIdx];
        const gap = c.number - row[row.length - 1].number;
        const pts = rowPoints(row);
        if (row.length >= 5) s = pts * 3.0 + 10;
        else if (row.length === 4) s = pts * 0.8 + gap * 1.4;
        else s = gap * 0.7 + row.length * 1.2 + pts * 0.15;
      }
      if (s < bestScore) { bestScore = s; bestCard = c; }
    }
    return bestCard;
  };
  const chooseOpponentPlaceRow = (policy, view, avail) => {
    if (policy === "low_first") return avail[0];
    const rows = view.rows;
    let best = avail[0];
    let bestPts = rowPoints(rows[best.row]);
    for (const opt of avail.slice(1)) {
      const pts = rowPoints(rows[opt.row]);
      if (pts < bestPts) { bestPts = pts; best = opt; }
    }
    return best;
  };

  const seedStr = `ext_ts_take6:${scenario.level_id}:${scenario.rng_seed}`;
  let G = eng.setup(
    scenario.num_players,
    { pro: false, points: scenario.points_limit, handSize: scenario.hand_size },
    seedStr
  );

  const stateTrace = [];
  let idx = 0;
  let steps = 0;
  const MAX_STEPS = 2000;

  while (!eng.ended(G) && steps < MAX_STEPS) {
    steps++;
    if (G.phase === eng.Phase.ChooseCard) {
      for (let i = 0; i < G.players.length; i++) {
        const pl = G.players[i];
        if (!pl.availableMoves?.chooseCard) continue;
        const view = eng.stripSecret(G, i);
        if (i === 0) {
          if (idx >= actions.length) throw new Error(`Take6 action tape ended early at step ${idx}`);
          const tok = actions[idx++];
          const m = /^choose:c(\d+)$/.exec(String(tok));
          if (!m) throw new Error(`Expected Take6 choose:c<N> at index ${idx - 1}, got ${JSON.stringify(tok)}`);
          const cardNum = Number(m[1]);
          const card = pl.availableMoves.chooseCard.find((c) => c.number === cardNum);
          if (!card) throw new Error(`Illegal Take6 card ${cardNum} at index ${idx - 1}`);
          G = eng.move(G, { name: eng.MoveName.ChooseCard, data: card }, 0);
        } else {
          const oppPolicy = scenario.opponents[i - 1];
          const card = chooseOpponentCard(oppPolicy, view, i);
          G = eng.move(G, { name: eng.MoveName.ChooseCard, data: card }, i);
        }
        if (G.phase === eng.Phase.PlaceCard) break;
      }
    } else if (G.phase === eng.Phase.PlaceCard) {
      const activeIdx = G.players.findIndex((pl) => pl.availableMoves?.placeCard);
      if (activeIdx === -1) break;
      const avail = G.players[activeIdx].availableMoves;
      const view = eng.stripSecret(G, activeIdx);
      if (activeIdx === 0) {
        if (idx >= actions.length) throw new Error(`Take6 action tape ended early at place step ${idx}`);
        const tok = actions[idx++];
        const m = /^place:r(\d+)$/.exec(String(tok));
        if (!m) throw new Error(`Expected Take6 place:r<R> at index ${idx - 1}, got ${JSON.stringify(tok)}`);
        const rowNum = Number(m[1]);
        const opt = avail.placeCard.find((o) => o.row === rowNum);
        if (!opt) throw new Error(`Illegal Take6 place row ${rowNum} at index ${idx - 1}`);
        G = eng.move(G, { name: eng.MoveName.PlaceCard, data: opt }, 0);
      } else {
        const oppPolicy = scenario.opponents[activeIdx - 1];
        const opt = chooseOpponentPlaceRow(oppPolicy, view, avail.placeCard);
        G = eng.move(G, { name: eng.MoveName.PlaceCard, data: opt }, activeIdx);
      }
    }
    stateTrace.push(
      `r${G.round}|p${G.players.map((pl) => pl.points).join(",")}|rows:${G.rows
        .map((r) => r.map((c) => c.number).join("."))
        .join("/")}`
    );
  }

  if (idx !== actions.length) {
    throw new Error(`Take6 action count mismatch: consumed ${idx} of ${actions.length}`);
  }
  const scores = G.players.map((pl) => pl.points);
  const p0Points = scores[0];
  const bestOppPoints = Math.min(...scores.slice(1));
  const isEnded = eng.ended(G);
  const solved = isEnded && p0Points < bestOppPoints;

  const actionsSha = sha256Prefixed(actions.join("\n"));
  const canonicalState =
    stateTrace[stateTrace.length - 1] + `|scores:${scores.join(",")}|rounds:${G.round}|ended:${isEnded}`;
  const stateSha = sha256Prefixed(canonicalState);
  const detHash = sha256Prefixed(
    `${GAME_ID}|${UPSTREAM_COMMIT_FULL}|${scenario.level_id}|${scenario.rng_seed}|${agentId}|${actionsSha}|${stateSha}`
  );
  return {
    final_score: p0Points,
    frames_or_moves: actions.length,
    determinism_hash: detHash,
    solved,
    info: { scores, best_opp_points: bestOppPoints, rounds: G.round },
  };
}

const HANDLERS = {
  // JS (10)
  ext_js_azul_ludometer: ({ repoRoot, levelId, actions, replayParams }) =>
    replayJsAzulLudometer(repoRoot, levelId, actions, replayParams),
  ext_js_brickstorm: ({ repoRoot, levelId, rngSeed, actions }) =>
    replayJsBrickstorm(repoRoot, levelId, rngSeed, actions),
  ext_js_chess_engine: ({ repoRoot, levelId, actions, replayParams }) =>
    replayJsChessEngine(repoRoot, levelId, actions, replayParams),
  ext_js_gta7: ({ repoRoot, levelId, rngSeed, actions }) =>
    replayJsGta7(repoRoot, levelId, rngSeed, actions),
  ext_js_houseki: ({ repoRoot, levelId, rngSeed, actions }) =>
    replayJsHouseki(repoRoot, levelId, rngSeed, actions),
  ext_js_lettermancer: ({ repoRoot, levelId, rngSeed, actions }) =>
    replayJsLettermancer(repoRoot, levelId, rngSeed, actions),
  ext_js_mancala: ({ repoRoot, levelId, actions, replayParams }) =>
    replayJsMancala(repoRoot, levelId, actions, replayParams),
  ext_js_marble_race: ({ repoRoot, levelId, actions }) =>
    replayJsMarbleRace(repoRoot, levelId, actions),
  ext_js_shogi: ({ repoRoot, levelId, actions, replayParams }) =>
    replayJsShogi(repoRoot, levelId, actions, replayParams),
  ext_js_table_games: ({ repoRoot, levelId, actions, replayParams }) =>
    replayJsTableGames(repoRoot, levelId, actions, replayParams),
  // TS (9)
  ext_ts_jsrl: ({ repoRoot, levelId, actions, replayParams }) =>
    replayTsJsrl(repoRoot, levelId, actions, replayParams),
  ext_ts_moku_puzzle: ({ repoRoot, levelId, actions, replayParams }) =>
    replayTsMokuPuzzle(repoRoot, levelId, actions, replayParams),
  ext_ts_patchwork: ({ repoRoot, levelId, actions, replayParams }) =>
    replayTsPatchwork(repoRoot, levelId, actions, replayParams),
  ext_ts_simple_catan: ({ repoRoot, levelId, actions, replayParams }) =>
    replayTsSimpleCatan(repoRoot, levelId, actions, replayParams),
  ext_ts_parlour: ({ repoRoot, levelId, actions, replayParams }) =>
    replayTsParlour(repoRoot, levelId, actions, replayParams),
  ext_ts_hanabi: ({ repoRoot, levelId, actions, replayParams }) =>
    replayTsHanabi(repoRoot, levelId, actions, replayParams),
  ext_ts_makruk: ({ repoRoot, levelId, actions, replayParams }) =>
    replayTsMakruk(repoRoot, levelId, actions, replayParams),
  ext_ts_tafl: ({ repoRoot, levelId, actions, replayParams }) =>
    replayTsTafl(repoRoot, levelId, actions, replayParams),
  ext_ts_take6: ({ repoRoot, levelId, actions, replayParams }) =>
    replayTsTake6(repoRoot, levelId, actions, replayParams),
};

async function main() {
  try {
    const req = JSON.parse(readStdin());
    const handler = HANDLERS[req.adapter];
    if (!handler) {
      throw new Error(`Unsupported Wave 6 JS/TS adapter: ${req.adapter}`);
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
