import crypto from "node:crypto";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const UPSTREAM_ROOT = path.resolve(process.env.SPIRES_UPSTREAM || path.join(here, "../upstream"));
const ENGINE_DIR = path.join(UPSTREAM_ROOT, "spiresofazeroth/js/engine");
const DATA_DIR = path.join(UPSTREAM_ROOT, "spiresofazeroth/data");

const imp = (rel) => import(pathToFileURL(path.join(ENGINE_DIR, rel)).href);

export const Run = await imp("run.js");
export const Combat = await imp("combat.js");
export const DataMod = await imp("data.js");
export const RngMod = await imp("rng.js");
export const DeckMod = await imp("deck.js");
export const IntentsMod = await imp("intents.js");
export const DamageMod = await imp("damage.js");
export const SimMod = await imp("sim.js");
export const RacialsMod = await imp("racials.js");

export const FIXED_EPOCH_MS = 1704067200000; // 2024-01-01T00:00:00.000Z
export const COMMIT_SHA = "422207c9cbad3d9da437fddd757091eb6fba0f8b";
export const UPSTREAM_REPO = "https://github.com/Chrisl252/spiresofazeroth";
export const GAME_ID = "ext_js_spires_of_azeroth";
export const LICENSE = "MIT";

let _activeShimRng = null;
export function installDeterminismShim(seedStr) {
  _activeShimRng = RngMod.makeRng(`shim:${seedStr}`);
  Math.random = () => _activeShimRng.next();
  Date.now = () => FIXED_EPOCH_MS;
  return _activeShimRng;
}
export function getShimState() { return _activeShimRng ? _activeShimRng.state : 0; }
export function setShimState(st) { if (_activeShimRng) _activeShimRng.state = st; }

export async function createDataLoader() {
  const fetchJson = async (rel) => {
    try {
      const raw = await readFile(path.join(DATA_DIR, rel), "utf8");
      return JSON.parse(raw.replace(/^\uFEFF/, ""));
    } catch {
      return null;
    }
  };
  const data = DataMod.createData({ fetchJson });
  await data.load();
  return data;
}

export function sha256(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

// Fast structural clone of combat state C (reattaches non-serializable data/rng/log)
export function cloneCombat(C) {
  const savedData = C.data;
  const savedRngState = C.rng ? C.rng.state : 0;
  const savedOnEvent = C.onEvent;
  const savedRun = C.run;
  // Build shallow-copied shell without non-cloneables
  const plain = {};
  for (const k of Object.keys(C)) {
    if (k === "data" || k === "rng" || k === "onEvent" || k === "log" || k === "run") continue;
    plain[k] = C[k];
  }
  const cloned = structuredClone(plain);
  cloned.data = savedData;
  cloned.rng = RngMod.makeRng(savedRngState);
  cloned.onEvent = null;
  cloned.log = [];
  // Lightweight run copy for hooks that read run fields (relics/gear/carry)
  if (savedRun) {
    cloned.run = {
      ...savedRun,
      stats: { ...savedRun.stats },
      carry: savedRun.carry ? structuredClone(savedRun.carry) : {},
      relics: [...(savedRun.relics || [])],
      potions: [...(savedRun.potions || [])],
      deck: structuredClone(savedRun.deck || []),
      gear: savedRun.gear ? structuredClone(savedRun.gear) : {},
      spire: savedRun.spire ? structuredClone(savedRun.spire) : {},
    };
  }
  void savedOnEvent;
  return cloned;
}

export function computeScore(run) {
  const victory = run.result === "victory";
  const st = run.stats || {};
  const turnBonus = victory ? Math.max(0, 500 - (st.turns || 0)) : 0;
  const score =
    (victory ? 10000 : 0) +
    (run.act || 0) * 1000 +
    (st.floors || 0) * 25 +
    (st.elites || 0) * 80 +
    (st.bosses || 0) * 150 +
    (st.kills || 0) * 15 +
    Math.max(0, Math.round(run.hp || 0)) * 2 +
    turnBonus;
  return score;
}

export function canonicalState(run) {
  const st = run.stats || {};
  return {
    classId: run.classId,
    heroic: run.heroic,
    seed: run.seed,
    result: run.result || "unknown",
    solved: run.result === "victory",
    act: run.act || 0,
    zoneId: run.zoneId || null,
    zonesVisited: [...(run.zonesVisited || [])],
    floor: run.floor,
    col: run.col,
    hp: run.hp,
    maxHp: run.maxHp,
    gold: run.gold,
    deckSize: (run.deck || []).length,
    deckIds: (run.deck || []).map((c) => `${c.id}${c.up ? "+" : ""}`),
    relics: [...(run.relics || [])],
    potions: [...(run.potions || [])],
    wornGearCount: Object.values(run.gear || {}).filter(Boolean).length,
    stats: {
      floors: st.floors || 0,
      fights: st.fights || 0,
      elites: st.elites || 0,
      bosses: st.bosses || 0,
      kills: st.kills || 0,
      damageTaken: st.damageTaken || 0,
      turns: st.turns || 0,
      goldEarned: st.goldEarned || 0,
      gearDrops: st.gearDrops || 0,
      zeroEnergyTurns: st.zeroEnergyTurns || 0,
    },
  };
}

export function computeHashes(actions, stateObj) {
  const actionsJson = JSON.stringify(actions);
  const stateJson = JSON.stringify(stateObj);
  const actions_sha256 = sha256(actionsJson);
  const state_sha256 = sha256(stateJson);
  const determinism_hash = sha256(`${COMMIT_SHA}|${actions_sha256}|${state_sha256}`);
  return { determinism_hash, actions_sha256, state_sha256 };
}

export async function createRun(data, scenario) {
  installDeterminismShim(scenario.seed);
  await data.loadClass(scenario.classId);
  data.setClass(scenario.classId);
  const run = Run.newRun(data, {
    classId: scenario.classId,
    continent: scenario.continent,
    seed: scenario.seed,
    heroic: scenario.heroic || 0,
    talents: scenario.talents || null,
  });
  await Run.prepareZonePick(run, data);
  return run;
}

// Replay a recorded actions array from scratch on a fresh engine instance.
export async function replayRun(data, scenario, actions, maxCombatTurns = 45) {
  const run = await createRun(data, scenario);
  let C = null;
  let i = 0;

  while (i < actions.length && run.screen !== "end") {
    const a = actions[i++];
    switch (a.t) {
      case "zone":
        await Run.chooseZone(run, data, a.id);
        break;
      case "mech":
        Run.chooseMechanic(run, data, a.id);
        break;
      case "boss":
        Run.chooseFinalBoss(run, data, a.id);
        if (run.screen === "combat") C = Run.beginCombat(run, data);
        break;
      case "node":
        Run.enterNode(run, data, a.col);
        if (run.screen === "combat") {
          C = Run.beginCombat(run, data);
        }
        break;
      case "play": {
        if (!C) throw new Error(`play action outside combat at index ${i - 1}`);
        const card = C.pile.hand.find((h) => h.uid === a.uid);
        if (!card) throw new Error(`card uid ${a.uid} not in hand at index ${i - 1}`);
        const r = Combat.playCard(C, a.uid, a.target ?? null);
        if (!r.ok) throw new Error(`playCard failed at index ${i - 1}: ${r.why}`);
        if (C.pending) {
          // handled by subsequent resolve action if present
        }
        if (r.endTurn && !C.result && !(actions[i] && actions[i].t === "resolve")) Combat.endTurn(C);
        if (C.result && !(actions[i] && actions[i].t === "resolve")) { Run.afterCombat(run, data, C); C = null; }
        break;
      }
      case "resolve": {
        if (!C) throw new Error(`resolve action outside combat at index ${i - 1}`);
        Combat.resolvePending(C, a.uids || []);
        if (C.result) { Run.afterCombat(run, data, C); C = null; }
        break;
      }
      case "potion": {
        if (!C) throw new Error(`potion action outside combat at index ${i - 1}`);
        Combat.usePotion(C, a.idx, a.target ?? null);
        if (C.result) { Run.afterCombat(run, data, C); C = null; }
        break;
      }
      case "end_turn": {
        if (!C) throw new Error(`end_turn outside combat at index ${i - 1}`);
        Combat.endTurn(C);
        if (C.turn > maxCombatTurns && !C.result) { C.result = "lose"; C.phase = "over"; }
        if (C.result) { Run.afterCombat(run, data, C); C = null; }
        break;
      }
      case "rw_potion":
        Run.takePotion(run, data, a.id);
        break;
      case "rw_relic":
        Run.takeRelic(run, data, a.id);
        break;
      case "rw_card":
        Run.takeCard(run, a.id);
        break;
      case "rw_leave":
        await Run.leaveNode(run, data);
        break;
      case "buy":
        Run.buy(run, data, a.kind, a.idx);
        break;
      case "buy_remove":
        Run.buyRemoval(run, a.idx);
        break;
      case "vendor_leave":
        await Run.leaveNode(run, data);
        break;
      case "rest_heal":
        Run.restHeal(run, data);
        break;
      case "rest_upgrade":
        Run.upgradeCard(run, a.idx);
        break;
      case "rest_zone":
        Run.restZoneAction(run, data);
        break;
      case "rest_leave":
        await Run.leaveScreen(run, data);
        break;
      case "event":
        Run.chooseEventOption(run, data, a.idx);
        break;
      case "event_leave":
        await Run.leaveNode(run, data);
        break;
      case "treasure_relic":
        Run.takeRelic(run, data, a.id);
        break;
      case "treasure_leave":
        await Run.leaveNode(run, data);
        break;
      case "healer":
        await Run.proceedAfterSpire(run, data);
        break;
      case "raid_enter":
        Run.enterRaidFloor(run, data, a.id);
        if (run.screen === "combat") C = Run.beginCombat(run, data);
        break;
      case "raid_skip":
        await Run.proceedAfterSpire(run, data);
        break;
      default:
        throw new Error(`Unknown action type ${a.t} at index ${i - 1}`);
    }
    if (run.hp <= 0 && run.screen !== "end") {
      run.screen = "end";
      run.result = "defeat";
    }
  }
  const stateObj = canonicalState(run);
  const score = computeScore(run);
  const hashes = computeHashes(actions, stateObj);
  return { run, stateObj, score, ...hashes };
}
