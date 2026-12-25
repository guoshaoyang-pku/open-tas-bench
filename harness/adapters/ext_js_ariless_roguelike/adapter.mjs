import crypto from "node:crypto";
import { createGame } from "./core/runtime/executor.mjs";

export const GAME_ID = "ext_js_ariless_roguelike";
export const UPSTREAM_REPO = "https://github.com/Ariless/roguelike-engine";
export const UPSTREAM_LICENSE = "MIT (LICENSE)";
export const COMMIT_SHA = "c2591c3b1c7cc7b22d600f5bd1ab1209dd54fa36";
export const TICK_RATE_HZ = 1; // turn-based tactical combat (1 action step per move)
export const MAX_TURNS = 25;
export const MAX_ACTIONS_PER_TURN = 8;

export const CARD_COSTS = {
  righteous_strike: 1, stubborn_recovery: 1, divine_charge: 1,
  open_the_wound: 1, bloodrite: 2, chaos_bolt: 1,
  savage_lunge: 1, primal_fury: 1, primal_dodge: 1,
  lunar_strike: 1, pack_sense: 1, stalk: 1,
  rend: 1, rampage: 2, reality_crack: 1,
};

export const SELF_OR_AOE = new Set([
  "stubborn_recovery",
  "divine_charge",
  "primal_dodge",
  "rampage",
  "reality_crack",
  "chaos_bolt",
]);

export const SCENARIOS = [
  { level_id: "bloodmage_vs_necromancer", heroClass: "bloodmage", enemyType: "necromancer", rng_seed: 42 },
  { level_id: "bloodmage_vs_necromancer", heroClass: "bloodmage", enemyType: "necromancer", rng_seed: 1337 },
  { level_id: "bloodmage_vs_necromancer", heroClass: "bloodmage", enemyType: "necromancer", rng_seed: 2025 },
  { level_id: "bloodmage_vs_vampire", heroClass: "bloodmage", enemyType: "vampire", rng_seed: 7 },
  { level_id: "paladin_vs_necromancer", heroClass: "paladin", enemyType: "necromancer", rng_seed: 99 },
  { level_id: "werewolf_vs_guardian", heroClass: "werewolf", enemyType: "guardian", rng_seed: 2026 },
];

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

export function canonicalizeState(state, log) {
  return JSON.stringify({
    seed: state.seed,
    turn: state.turn,
    isOver: state.isOver,
    winner: state.winner ?? null,
    hero: {
      hp: state.hero.hp,
      maxHp: state.hero.maxHp,
      state: state.hero.state,
      energy: state.hero.energy,
      formState: state.hero.formState,
      chargeStacks: state.hero.chargeStacks ?? 0,
      rageStacks: state.hero.rageStacks ?? 0,
      statuses: state.hero.statuses,
      hand: state.hero.hand,
    },
    enemies: state.enemies.map(e => ({
      id: e.id,
      enemyType: e.enemyType,
      hp: e.hp,
      maxHp: e.maxHp,
      state: e.state,
      row: e.row,
      empowered: e.empowered ?? 0,
      raisedOnce: e.raisedOnce ?? false,
      statuses: e.statuses,
      intent: e.intent,
    })),
    eventCount: log ? log.events.length : 0,
    lastEventHash: log && log.events.length > 0 ? log.events[log.events.length - 1].postStateHash : null,
    outcome: log ? log.outcome : null,
  });
}

export function computeFinalScore(state) {
  // Higher is better: victory bonus + remaining HP efficiency - turn penalty;
  // honest loss/death penalized by remaining enemy HP.
  const totalEnemyHp = state.enemies.reduce((acc, e) => acc + (e.state === "dead" ? 0 : e.hp), 0);
  if (state.isOver && state.winner === "hero") {
    return 10000 + state.hero.hp * 100 - state.turn * 150;
  }
  return -totalEnemyHp * 20 + state.hero.hp * 5;
}

export function replayEpisode(cfg, actions) {
  const g = createGame({
    seed: cfg.rng_seed,
    heroClass: cfg.heroClass,
    enemyType: cfg.enemyType,
  });
  for (const act of actions) {
    if (g.getState().isOver) break;
    if (act === "END") {
      g.endTurn();
    } else {
      const [cardId, targetId] = act.split("@");
      g.playCard(cardId, targetId || "");
    }
  }
  const state = g.getState();
  const log = g.getLog();
  const actionsJson = JSON.stringify(actions);
  const stateJson = canonicalizeState(state, log);
  const actionsSha = sha256Hex(actionsJson);
  const stateSha = sha256Hex(stateJson);
  const detHash = sha256Hex(`${GAME_ID}|${COMMIT_SHA}|${cfg.level_id}|${cfg.rng_seed}|${actionsSha}|${stateSha}`);
  return { state, log, actionsSha, stateSha, detHash, finalScore: computeFinalScore(state) };
}

export function getLegalActions(state) {
  if (state.isOver) return [];
  const stunned = state.hero.statuses.some(s => s.name === "stun" && s.stacks > 0);
  const actions = ["END"];
  if (stunned) return actions;
  const living = state.enemies.filter(e => e.state !== "dead");
  for (const cardId of state.hero.hand) {
    const cost = CARD_COSTS[cardId] ?? 99;
    if (state.hero.energy < cost) continue;
    if (SELF_OR_AOE.has(cardId)) {
      actions.push(cardId);
    } else {
      for (const e of living) actions.push(`${cardId}@${e.id}`);
    }
  }
  return actions;
}
