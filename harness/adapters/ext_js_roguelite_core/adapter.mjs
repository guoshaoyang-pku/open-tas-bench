import crypto from "node:crypto";
import {
  ENGINE_VERSION,
  MAX_TEAM_SIZE,
  acceptRareRecruit,
  buildGameData,
  digivolve,
  dismissEncounter,
  effectiveMaxHp,
  enterNode,
  equip,
  pickItem,
  recruit,
  reorderTeam,
  startRun,
  trade,
} from "./core/index.mjs";
import {
  DEMO_STARTER_IDS,
  makeDemoBosses,
  makeDemoItems,
  makeDemoSpecies,
} from "./core/testing/demoContent.mjs";

export const GAME_ID = "ext_js_roguelite_core";
export const UPSTREAM_REPO = "https://github.com/tiagomaciels/roguelite-core";
export const COMMIT_SHA = "65d68588c6f8576540fed7589fc6baa8ffa54e3f";
export const LEVEL_ID = "demo_4map_normal";
export const TICK_RATE_HZ = 0; // Turn/decision-based roguelike auto-battler
export { ENGINE_VERSION, MAX_TEAM_SIZE, DEMO_STARTER_IDS };

export function createDemoData() {
  return buildGameData(makeDemoSpecies(), makeDemoItems(), makeDemoBosses());
}

export function starterForSeed(seed) {
  return DEMO_STARTER_IDS[((Number(seed) % DEMO_STARTER_IDS.length) + DEMO_STARTER_IDS.length) % DEMO_STARTER_IDS.length];
}

export function sha256Hex(input) {
  return "sha256:" + crypto.createHash("sha256").update(input).digest("hex");
}

export function teamHpStats(state, data) {
  let hp = 0;
  let maxHp = 0;
  let alive = 0;
  let sumLevels = 0;
  for (const u of state.team) {
    const sp = data.species.get(u.speciesId);
    if (!sp) continue;
    const item = u.itemId !== null ? (data.items.get(u.itemId) ?? null) : null;
    const uMax = effectiveMaxHp(sp, u.level, item);
    hp += u.currentHp;
    maxHp += uMax;
    if (u.currentHp > 0) alive++;
    sumLevels += u.level;
  }
  return {
    hp,
    maxHp,
    hpRatio: maxHp === 0 ? 0 : hp / maxHp,
    alive,
    teamSize: state.team.length,
    sumLevels,
    avgLevel: state.team.length === 0 ? 0 : sumLevels / state.team.length,
  };
}

export function scoreState(state, data) {
  const stats = teamHpStats(state, data);
  const victoryBonus = state.phase === "victory" ? 5000 : 0;
  const mapBonus = (state.mapIndex - 1) * 1000;
  const battleBonus = state.battlesWon * 250;
  const levelBonus = stats.sumLevels * 15;
  const hpBonus = Math.round(stats.hpRatio * 500);
  const teamBonus = stats.teamSize * 50;
  return victoryBonus + mapBonus + battleBonus + levelBonus + hpBonus + teamBonus;
}

/**
 * Applies a single canonical action token to RunState using unmodified
 * upstream roguelite-core reducers.
 */
export function applyAction(state, data, action) {
  if (typeof action !== "string") {
    throw new Error(`Action must be string, got ${typeof action}`);
  }
  const colon = action.indexOf(":");
  const cmd = colon === -1 ? action : action.slice(0, colon);
  const arg = colon === -1 ? "" : action.slice(colon + 1);

  switch (cmd) {
    case "N":
      return enterNode(state, data, arg);
    case "D":
      return dismissEncounter(state, data);
    case "R":
      return recruit(state, data, arg === "skip" ? null : Number(arg));
    case "A":
      return acceptRareRecruit(state, data, arg === "1");
    case "T":
      return trade(state, data, arg === "skip" ? null : arg);
    case "I":
      return pickItem(state, data, arg === "skip" ? null : Number(arg));
    case "E":
      return digivolve(state, data, arg === "skip" ? null : Number(arg));
    case "Q": {
      const [uid, itemId] = arg.split(":");
      return equip(state, uid, itemId === "none" ? null : itemId);
    }
    case "O": {
      const [fromStr, toStr] = arg.split(":");
      return reorderTeam(state, Number(fromStr), Number(toStr));
    }
    default:
      throw new Error(`Unknown action token: ${action}`);
  }
}

export function serializeState(state) {
  return JSON.stringify({
    mode: state.mode,
    seed: state.seed,
    mapIndex: state.mapIndex,
    currentNodeId: state.currentNodeId,
    visitedNodeIds: state.visitedNodeIds,
    phase: state.phase,
    battlesWon: state.battlesWon,
    nextUid: state.nextUid,
    inventory: state.inventory,
    recruitedMapIndexes: state.recruitedMapIndexes,
    team: state.team.map((u) => ({
      uid: u.uid,
      speciesId: u.speciesId,
      level: u.level,
      currentHp: u.currentHp,
      itemId: u.itemId,
    })),
    digivolveQueue: state.digivolveQueue,
    encounterKind: state.encounter ? state.encounter.kind : null,
  });
}

export function runReplay(seed, actions, opts = {}) {
  const data = opts.data ?? createDemoData();
  const starterSpeciesId = opts.starterSpeciesId ?? starterForSeed(seed);
  const mode = opts.mode ?? "normal";

  let state = startRun(data, starterSpeciesId, seed, mode);
  let digivolutions = 0;
  let totalBattleRounds = 0;

  for (let i = 0; i < actions.length; i++) {
    const act = actions[i];
    if (act.startsWith("E:") && act !== "E:skip") {
      digivolutions++;
    }
    state = applyAction(state, data, act);
    if (
      state.encounter &&
      (state.encounter.kind === "battle" ||
        state.encounter.kind === "rival" ||
        state.encounter.kind === "boss")
    ) {
      totalBattleRounds += state.encounter.result.rounds;
    }
  }

  const stats = teamHpStats(state, data);
  const finalScore = scoreState(state, data);
  const solved = state.phase === "victory";
  const outcome =
    state.phase === "victory"
      ? "victory"
      : state.phase === "game-over"
        ? "defeat"
        : `incomplete:${state.phase}`;

  const actionsJson = JSON.stringify(actions);
  const stateJson = serializeState(state);
  const actionsSha256 = sha256Hex(actionsJson);
  const stateSha256 = sha256Hex(stateJson);
  const determinismHash = sha256Hex(
    JSON.stringify({
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: LEVEL_ID,
      rng_seed: seed,
      starter_species_id: starterSpeciesId,
      mode,
      actions_sha256: actionsSha256,
      state_sha256: stateSha256,
      final_score: finalScore,
      frames_or_moves: actions.length,
    }),
  );

  return {
    state,
    starterSpeciesId,
    mode,
    solved,
    outcome,
    finalScore,
    framesOrMoves: actions.length,
    mapReached: state.mapIndex,
    battlesWon: state.battlesWon,
    digivolutions,
    totalBattleRounds,
    teamSize: stats.teamSize,
    aliveCount: stats.alive,
    hp: stats.hp,
    maxHp: stats.maxHp,
    hpRatio: Number(stats.hpRatio.toFixed(4)),
    sumLevels: stats.sumLevels,
    finalLevels: state.team.map((u) => u.level),
    finalSpeciesIds: state.team.map((u) => u.speciesId),
    actionsSha256,
    stateSha256,
    determinismHash,
  };
}
