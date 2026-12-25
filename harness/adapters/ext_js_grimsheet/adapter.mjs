// Deterministic Node CLI harness & replay engine for UBayouski/Grimsheet (commit dd81217e).
import crypto from "node:crypto";
import { applyAction, cellName, cellRawText, cellValue, dumpSheet, isCellLocked, levelById, levelIds, startRun } from "./core.mjs";

export const GAME_ID = "ext_js_grimsheet";
export const COMMIT_SHA = "dd81217eade5";
export const FULL_COMMIT_SHA = "dd81217eade50c451d3276232257aa1d0830c8ca";
export const LEVEL_ID = "dungeon_all_6";

export const ALL_LEVELS = levelIds();

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

export function startLevelWithSeed(levelId, rngSeed) {
  const baseDoc = levelById(levelId);
  const doc = { ...baseDoc, seed: rngSeed };
  const started = startRun(doc);
  if (!started.ok) {
    throw new Error(`Failed to start level ${levelId} with seed ${rngSeed}: ${JSON.stringify(started.errors)}`);
  }
  return started.state;
}

export function computeScore({ clears, totalHpRemaining, totalInkRemaining, totalTurns, totalDamage }) {
  return clears * 1000 + totalHpRemaining * 50 + totalInkRemaining * 30 - totalTurns * 5 - totalDamage * 20;
}

export function encodeAction(levelId, action) {
  if (action.kind === "move") return `${levelId}:MOVE:${action.dir}`;
  if (action.kind === "wait") return `${levelId}:WAIT`;
  if (action.kind === "edit") return `${levelId}:EDIT:${action.address}=${action.raw}`;
  if (action.kind === "undo") return `${levelId}:UNDO`;
  throw new Error(`Unknown action kind: ${JSON.stringify(action)}`);
}

export function decodeAction(encoded) {
  const colon1 = encoded.indexOf(":");
  if (colon1 < 0) throw new Error(`Invalid encoded action: ${encoded}`);
  const levelId = encoded.slice(0, colon1);
  const rest = encoded.slice(colon1 + 1);
  if (rest === "WAIT") return { levelId, action: { kind: "wait" } };
  if (rest === "UNDO") return { levelId, action: { kind: "undo" } };
  if (rest.startsWith("MOVE:")) {
    return { levelId, action: { kind: "move", dir: rest.slice(5) } };
  }
  if (rest.startsWith("EDIT:")) {
    const body = rest.slice(5);
    const eq = body.indexOf("=");
    if (eq < 0) throw new Error(`Invalid EDIT action: ${encoded}`);
    return { levelId, action: { kind: "edit", address: body.slice(0, eq), raw: body.slice(eq + 1) } };
  }
  throw new Error(`Invalid encoded action body: ${encoded}`);
}

export function replayCampaign(encodedActions, rngSeed) {
  const byLevel = new Map();
  for (const lvl of ALL_LEVELS) byLevel.set(lvl, []);
  for (const enc of encodedActions) {
    const { levelId, action } = decodeAction(enc);
    if (!byLevel.has(levelId)) throw new Error(`Unknown level in action: ${levelId}`);
    byLevel.get(levelId).push(action);
  }

  let clears = 0;
  let totalTurns = 0;
  let totalDamage = 0;
  let totalHpRemaining = 0;
  let totalInkRemaining = 0;
  let totalEdits = 0;
  let refusedCount = 0;
  const perLevel = [];

  for (const levelId of ALL_LEVELS) {
    let state = startLevelWithSeed(levelId, rngSeed);
    const actions = byLevel.get(levelId);
    let levelDamage = 0;
    let levelEdits = 0;
    let levelRefused = 0;

    for (const action of actions) {
      const res = applyAction(state, action);
      if (res.ok) {
        state = res.state;
        if (action.kind === "edit") levelEdits += 1;
        for (const d of res.damage) levelDamage += d.amount;
      } else {
        levelRefused += 1;
      }
    }

    const cleared = state.status === "won" ? 1 : 0;
    const hpRem = Math.max(0, state.hp);
    const inkRem = state.ink;
    clears += cleared;
    totalTurns += state.turn;
    totalDamage += levelDamage;
    totalHpRemaining += hpRem;
    totalInkRemaining += inkRem;
    totalEdits += levelEdits;
    refusedCount += levelRefused;

    const sheet = dumpSheet(state);
    perLevel.push({
      level_id: levelId,
      status: state.status,
      cleared: cleared === 1,
      turns: state.turn,
      damage_taken: levelDamage,
      hp_remaining: hpRem,
      ink_remaining: inkRem,
      edits_used: levelEdits,
      refused_actions: levelRefused,
      hero: state.hero,
      monsters: state.monsters.map((m) => ({ id: m.id, at: m.at })),
      rng_state: state.rngState,
      sheet_hash: sha256Hex(JSON.stringify(sheet)),
    });
  }

  const finalScore = computeScore({ clears, totalHpRemaining, totalInkRemaining, totalTurns, totalDamage });
  const actionsSha256 = sha256Hex(JSON.stringify(encodedActions));
  const digestPayload = {
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: rngSeed,
    final_score: finalScore,
    clears,
    total_turns: totalTurns,
    total_damage: totalDamage,
    total_hp_remaining: totalHpRemaining,
    total_ink_remaining: totalInkRemaining,
    total_edits: totalEdits,
    refused_count: refusedCount,
    actions_sha256: actionsSha256,
    per_level: perLevel,
  };
  const determinismHash = sha256Hex(JSON.stringify(digestPayload));

  return {
    ...digestPayload,
    determinism_hash: determinismHash,
    solved: clears === ALL_LEVELS.length,
  };
}

export function getGridInfo(state) {
  const cols = "ABCDEFGHIJKL";
  const exits = [];
  const walkable = new Set();
  const traps = new Set();
  for (let r = 1; r <= 12; r++) {
    for (let c = 0; c < 12; c++) {
      const addr = `${cols[c]}${r}`;
      const val = cellValue(state, addr);
      if (val && val.kind === "string") {
        if (val.value === "." || val.value === "X" || val.value === "^") {
          walkable.add(addr);
        }
        if (val.value === "X") exits.push(addr);
        if (val.value === "^") traps.add(addr);
      }
    }
  }
  return { exits, walkable, traps };
}

export function getUnlockedCells(state) {
  const cols = "ABCDEFGHIJKL";
  const cells = [];
  for (let r = 1; r <= 20; r++) {
    for (let c = 0; c < 12; c++) {
      const addr = `${cols[c]}${r}`;
      if (r === 13) continue;
      if (isCellLocked(state, addr) === true) continue;
      const raw = cellRawText(state, addr);
      if (raw === undefined || raw === "") continue;
      cells.push({
        address: addr,
        raw,
        name: cellName(state, addr) ?? null,
        value: cellValue(state, addr),
      });
    }
  }
  return cells;
}

// CLI mode: node adapter.mjs replay <run.json>
if (process.argv[1] && process.argv[1].endsWith("adapter.mjs") && process.argv[2] === "replay") {
  const fs = await import("node:fs");
  const runPath = process.argv[3];
  const data = JSON.parse(fs.readFileSync(runPath, "utf8"));
  const result = replayCampaign(data.actions, data.rng_seed);
  console.log(JSON.stringify(result, null, 2));
}
