import crypto from "node:crypto";
import { HeadlessGame, FPS, gameEvents } from "./claude_game_bundle.mjs";

export const TICK_RATE_HZ = FPS; // 60
export const DT = 1 / TICK_RATE_HZ;
export const BASE_EPOCH_MS = 1700000000000;

export const UPGRADE_TYPES = [
  "damage",
  "fireRate",
  "maxHealth",
  "healthRegen",
  "range",
  "goldPerRound",
  "interest",
];

export const SCENARIOS = {
  fresh_survival: {
    level_id: "fresh_survival",
    description: "Default fresh tower (no permanent upgrades). Maximize score before tower destruction.",
    maxFrames: 60 * 300,
    targetWave: null, // endless survival
    metric_label: "final_score",
    higher_is_better: true,
    permanentUpgrades: undefined,
  },
  prestige_wave10: {
    level_id: "prestige_wave10",
    description: "Prestige tower preset (dmg+3, fr+2, hp+3, gold*1.5, multiShot+1, bounce+1). Clear all 10 predefined waves.",
    maxFrames: 60 * 300,
    targetWave: 11, // wave >= 11 means waves 1..10 cleared
    metric_label: "frames_to_clear",
    higher_is_better: false,
    permanentUpgrades: {
      startingDamage: 3,
      startingFireRate: 2,
      startingHealth: 3,
      goldMultiplier: 1.5,
      essenceGain: 1.0,
      multiShot: 1,
      bounce: 1,
    },
  },
};

export function mulberry32(seed) {
  let a = seed | 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sha256Hex(obj) {
  const s = typeof obj === "string" ? obj : JSON.stringify(obj);
  return "sha256:" + crypto.createHash("sha256").update(s).digest("hex");
}

function installDeterministicGlobals(seed) {
  const origRandom = Math.random;
  const origDateNow = Date.now;
  let simMs = BASE_EPOCH_MS;
  Math.random = mulberry32(seed);
  Date.now = () => {
    simMs += 1;
    return simMs;
  };
  return {
    setTickMs(frame) {
      simMs = BASE_EPOCH_MS + Math.floor((frame * 1000) / TICK_RATE_HZ);
    },
    restore() {
      Math.random = origRandom;
      Date.now = origDateNow;
    },
  };
}

/**
 * Execute a simulation driven by either a live policy callback or a fixed action tape.
 * policy(game, state, costs, frame) -> array of action objects (op: "upgrade"|"speed_boost")
 */
export function runSimulation({ scenarioKey, seed, actionsTape = null, policy = null, recordTrace = false }) {
  const scenario = SCENARIOS[scenarioKey];
  if (!scenario) throw new Error(`Unknown scenario: ${scenarioKey}`);

  gameEvents.removeAllListeners();
  const hooks = installDeterministicGlobals(seed);
  const game = new HeadlessGame(scenario.permanentUpgrades);

  // Index tape by frame if provided
  let tapeByFrame = null;
  if (actionsTape) {
    tapeByFrame = new Map();
    for (const act of actionsTape) {
      let bucket = tapeByFrame.get(act.frame);
      if (!bucket) {
        bucket = [];
        tapeByFrame.set(act.frame, bucket);
      }
      bucket.push(act);
    }
  }

  const executedActions = [];
  const waveCheckpoints = [];
  let maxWave = 1;
  let lastWaveSeen = 1;
  let frame = 0;
  let endReason = "max_frames";
  let solved = false;
  let speedBoostsUsed = 0;
  let upgradesPurchased = 0;
  let clearedWave10Frame = null;

  try {
    for (; frame < scenario.maxFrames; frame++) {
      hooks.setTickMs(frame);
      game.update(DT);

      const st = game.getState();
      if (st.isGameOver) {
        endReason = "tower_destroyed";
        frame++;
        break;
      }

      if (st.wave > maxWave) maxWave = st.wave;
      if (st.wave !== lastWaveSeen) {
        waveCheckpoints.push({
          frame,
          wave: st.wave,
          score: st.score,
          hp: Math.round(st.health * 100) / 100,
          dmgTaken: game.metrics.damageTakenTotal,
          gold: st.gold,
          kills: game.metrics.totalEnemiesKilled,
        });
        lastWaveSeen = st.wave;
      }

      if (scenario.targetWave !== null && st.wave >= scenario.targetWave) {
        clearedWave10Frame = frame;
        solved = true;
        endReason = "waves_cleared";
        break;
      }

      if (tapeByFrame) {
        const acts = tapeByFrame.get(frame);
        if (acts) {
          for (const act of acts) {
            if (act.op === "speed_boost") {
              if (game.activateSpeedBoost()) {
                executedActions.push({ frame, op: "speed_boost" });
                speedBoostsUsed++;
              }
            } else if (act.op === "upgrade") {
              if (game.canAffordUpgrade(act.type) && game.purchaseUpgrade(act.type)) {
                executedActions.push({ frame, op: "upgrade", type: act.type });
                upgradesPurchased++;
              }
            }
          }
        }
      } else if (policy) {
        const costs = game.getUpgradeCosts();
        const acts = policy(game, st, costs, frame);
        if (acts && acts.length > 0) {
          for (const act of acts) {
            if (act.op === "speed_boost") {
              if (game.activateSpeedBoost()) {
                executedActions.push({ frame, op: "speed_boost" });
                speedBoostsUsed++;
              }
            } else if (act.op === "upgrade") {
              if (game.canAffordUpgrade(act.type) && game.purchaseUpgrade(act.type)) {
                executedActions.push({ frame, op: "upgrade", type: act.type });
                upgradesPurchased++;
              }
            }
          }
        }
      }
    }

    const st = game.getState();
    const m = game.metrics;
    const isGameOver = st.isGameOver;
    const finalFrames = frame;
    const damageTaken = Math.round(m.damageTakenTotal * 1000) / 1000;
    const damageDealt = Math.round(m.damageDealtTotal * 1000) / 1000;
    const wavesCleared = solved ? scenario.targetWave - 1 : Math.max(0, maxWave - 1);

    // Build canonical state digest for determinism_hash
    const canonicalState = {
      scenario: scenario.level_id,
      seed,
      endReason,
      solved,
      frames: finalFrames,
      score: st.score,
      maxWave,
      wavesCleared,
      kills: m.totalEnemiesKilled,
      damageTaken,
      damageDealt,
      goldEarned: m.totalGoldEarned,
      goldSpent: m.totalGoldSpent,
      essenceEarned: m.essenceEarned,
      finalHp: Math.round(st.health * 100) / 100,
      maxHp: st.maxHealth,
      perfectWaveStreak: st.perfectWaveStreak || 0,
      upgradeLevels: st.upgradeLevels,
      speedBoostsUsed,
      upgradesPurchased,
      waveCheckpoints,
    };

    const actionsSha256 = sha256Hex(executedActions);
    const determinismHash = sha256Hex({ state: canonicalState, actions_sha256: actionsSha256 });

    const finalMetricValue = scenario.higher_is_better ? st.score : finalFrames;

    return {
      scenario: scenario.level_id,
      seed,
      solved,
      endReason,
      frames: finalFrames,
      timeS: Math.round((finalFrames / TICK_RATE_HZ) * 1000) / 1000,
      finalMetricValue,
      score: st.score,
      maxWave,
      wavesCleared,
      kills: m.totalEnemiesKilled,
      enemiesKilledByType: m.enemiesKilledByType,
      damageTaken,
      damageDealt,
      leaks: damageTaken, // In single-tower TD, enemy collision damage = leak
      goldEarned: m.totalGoldEarned,
      goldSpent: m.totalGoldSpent,
      essenceEarned: m.essenceEarned,
      finalHp: Math.round(st.health * 100) / 100,
      maxHp: st.maxHealth,
      perfectWaveStreak: st.perfectWaveStreak || 0,
      upgradeLevels: st.upgradeLevels,
      speedBoostsUsed,
      upgradesPurchased,
      clearedWave10Frame,
      gameOver: isGameOver,
      actions: executedActions,
      actions_sha256: actionsSha256,
      determinism_hash: determinismHash,
      waveCheckpoints: recordTrace ? waveCheckpoints : undefined,
    };
  } finally {
    game.destroy();
    gameEvents.removeAllListeners();
    hooks.restore();
  }
}

export function doubleRunVerify({ scenarioKey, seed, actions }) {
  const r1 = runSimulation({ scenarioKey, seed, actionsTape: actions, recordTrace: true });
  const r2 = runSimulation({ scenarioKey, seed, actionsTape: actions, recordTrace: true });
  const match =
    r1.determinism_hash === r2.determinism_hash &&
    r1.actions_sha256 === r2.actions_sha256 &&
    r1.score === r2.score &&
    r1.frames === r2.frames &&
    r1.maxWave === r2.maxWave &&
    r1.damageTaken === r2.damageTaken;
  if (!match) {
    throw new Error(
      `Determinism mismatch on ${scenarioKey} seed=${seed}: ` +
        `r1(${r1.determinism_hash}) vs r2(${r2.determinism_hash})`
    );
  }
  return r1;
}
