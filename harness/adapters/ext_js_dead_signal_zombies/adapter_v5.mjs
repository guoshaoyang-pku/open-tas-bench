// Deterministic Node adapter for bridge-mind/claude-opus-5.5-zombies-game (ext_js_dead_signal_zombies).
// Replays quantized [mask, dx, dy] actions at fixed 60 Hz with Mulberry32 PRNG + virtual clock.
import crypto from 'node:crypto';
import { HeadlessGame, BIT, SIM_DT, MISSION, PLAYER, WEAPONS, NavGrid, effectiveStats, validatePurchase, purchaseCost } from './engine_v5.mjs';

export { HeadlessGame, BIT, SIM_DT, MISSION, PLAYER, WEAPONS, NavGrid, effectiveStats, validatePurchase, purchaseCost };

export const GAME_ID = 'ext_js_dead_signal_zombies';
export const UPSTREAM_REPO = 'https://github.com/bridge-mind/claude-opus-5.5-zombies-game';
export const UPSTREAM_COMMIT = '9805c3ef6297e8f518fdfb75f58a7af599334013';
export const UPSTREAM_LICENSE = 'MIT';
export const LEVEL_ID = 'exclusion_zone_extraction';
export const TICK_RATE_HZ = 60;

export function sha256Hex(input) {
  return 'sha256:' + crypto.createHash('sha256').update(input).digest('hex');
}

export function hashActions(actions) {
  return sha256Hex(JSON.stringify(actions));
}

export function hashState(summary) {
  return sha256Hex(JSON.stringify(summary));
}

export function computeScore(s) {
  // Higher is better: extraction victory dominates, followed by contracts, kills, headshots, salvage, HP/time efficiency.
  const victoryBonus = s.outcome === 'victory' ? 10000 : 0;
  const contractBonus = s.contracts_done * 2000;
  const killScore = s.kills * 100 + s.headshots * 50;
  const lootScore = s.crates_looted * 150 + Math.floor(s.salvage_earned * 0.5);
  const timeBonus = s.outcome === 'victory' ? Math.max(0, Math.round((900 - s.sim_time) * 2)) : 0;
  const surviveBonus = Math.round(Math.max(0, s.hp) * 5);
  return victoryBonus + contractBonus + killScore + lootScore + timeBonus + surviveBonus;
}

export function replayActions(seed, actions, gameInstance = null) {
  const g = gameInstance || new HeadlessGame(seed);
  if (gameInstance) g.reset(seed);
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    const mask = a[0] | 0;
    const dx = a[1] | 0;
    const dy = a[2] | 0;
    g.step(mask, dx, dy);
    if (g.state !== 'playing') break;
  }
  const summary = g.getSummary();
  const score = computeScore(summary);
  const determinism_hash = hashState(summary);
  const actions_sha256 = hashActions(actions);
  return { summary, score, determinism_hash, actions_sha256 };
}

export function verifyDoubleRun(seed, actions, expectedHash = null, expectedActionsHash = null) {
  const r1 = replayActions(seed, actions);
  const r2 = replayActions(seed, actions);
  const hashMatch = r1.determinism_hash === r2.determinism_hash;
  const actionsMatch = r1.actions_sha256 === r2.actions_sha256;
  const expMatch = expectedHash ? r1.determinism_hash === expectedHash : true;
  const expActMatch = expectedActionsHash ? r1.actions_sha256 === expectedActionsHash : true;
  return {
    ok: hashMatch && actionsMatch && expMatch && expActMatch,
    hashMatch,
    actionsMatch,
    run1: r1,
    run2: r2,
  };
}
