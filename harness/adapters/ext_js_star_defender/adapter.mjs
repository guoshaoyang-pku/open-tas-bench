import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  gameConfig,
  levelDesigns,
  getLevelDesign,
  getMergedLevelSettings,
  initializeGameState,
  updatePlayerSystem,
  updateAliensSystem,
  generateManifestChunk,
  updateBulletsSystem,
  handleShootingSystem,
  updateCollisionSystem,
  updateUfoSystem,
  updatePowerUpsSystem,
  updateLaserSystem,
  updateParticlesSystem,
  updateBossSystem,
  setupBossSystem,
  ParticleSpawner,
  runDemoAISystem,
  Rectangle,
} from "./dist/engine_bundle.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const GAME_ID = "ext_js_star_defender";
export const UPSTREAM_REPO = "https://github.com/Mansour-ElCheikh/StarDefender-Alpha";
export const COMMIT_SHA = "c4745992c071";
export const LICENSE = "MIT";
export const TICK_RATE_HZ = 60;
export const DIFFICULTY = "medium";
export const TARGET_WAVES = 3;
export const MAX_TICKS = 18000;
export const LEVEL_ID = "medium_3waves_0death_fast";
export const ACTION_CODES = [".", "L", "R", "F", "LF", "RF"];

let _configLoaded = false;
export function ensureConfigLoaded() {
  if (_configLoaded) return gameConfig;
  const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, "config/gameConfig.json"), "utf8"));
  const lvls = JSON.parse(fs.readFileSync(path.join(__dirname, "config/levels.json"), "utf8"));
  Object.keys(gameConfig).forEach((k) => delete gameConfig[k]);
  Object.assign(gameConfig, cfg);
  levelDesigns.splice(0, levelDesigns.length, ...lvls);
  _configLoaded = true;
  return gameConfig;
}

export { gameConfig, levelDesigns, runDemoAISystem };

// Mulberry32 deterministic PRNG
export function makeRng(seed) {
  let s = (Number(seed) >>> 0) || 1;
  return function rng() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function decodeAction(code) {
  const keysPressed = {};
  let isFiring = false;
  switch (code) {
    case "L":
      keysPressed.ArrowLeft = true;
      break;
    case "R":
      keysPressed.ArrowRight = true;
      break;
    case "F":
      isFiring = true;
      break;
    case "LF":
      keysPressed.ArrowLeft = true;
      isFiring = true;
      break;
    case "RF":
      keysPressed.ArrowRight = true;
      isFiring = true;
      break;
    case ".":
    default:
      break;
  }
  return {
    keysPressed,
    mousePosition: { x: 0, y: 0 },
    isFiring,
    activeInputMethod: "keyboard",
  };
}

export function encodeAction(input) {
  const l = !!(input?.keysPressed?.ArrowLeft || input?.keysPressed?.a || input?.keysPressed?.A);
  const r = !!(input?.keysPressed?.ArrowRight || input?.keysPressed?.d || input?.keysPressed?.D);
  const f = !!input?.isFiring;
  if (l && !r && f) return "LF";
  if (r && !l && f) return "RF";
  if (l && !r) return "L";
  if (r && !l) return "R";
  if (f) return "F";
  return ".";
}

function createAlienFromManifest(manifestItem, alienPool) {
  const alien = alienPool.get();
  if (!alien) return;
  const config = gameConfig.aliens;
  const alienTypeConfig = config[manifestItem.type] || {};
  alien.position = { ...manifestItem.initialFormationPosition };
  alien.size = { ...config.size };
  alien.velocity = { x: 0, y: 0 };
  alien.type = manifestItem.type;
  alien.health = alienTypeConfig.health || 1;
  alien.status = "alive";
  alien.initialFormationPosition = { ...manifestItem.initialFormationPosition };
  alien.isReturning = false;
  alien.diveParams = undefined;
  alien.hitTimer = 0;
}

function populateQuadtree(state) {
  const { quadtree, player, boss, pools } = state;
  const { aliens, bullets, alienBullets, ufo, powerUps, enemyBeams, disruptorOrbs } = pools;
  quadtree.clear();
  const insert = (entity, type) => {
    if ("isActive" in entity && !entity.isActive && type !== "player" && type !== "boss") return;
    quadtree.insert({
      bounds: new Rectangle(entity.position.x, entity.position.y, entity.size.width, entity.size.height),
      data: { type, entity },
    });
  };
  insert(player, "player");
  if (boss && boss.defeatedPhase === "waiting") insert(boss, "boss");
  aliens.getActiveObjects().forEach((a) => insert(a, "alien"));
  bullets.getActiveObjects().forEach((b) => insert(b, "playerBullet"));
  alienBullets.getActiveObjects().forEach((b) => insert(b, "alienBullet"));
  ufo.getActiveObjects().forEach((u) => insert(u, "ufo"));
  powerUps.getActiveObjects().forEach((p) => insert(p, "powerUp"));
  enemyBeams.getActiveObjects().forEach((b) => insert(b, "enemyBeam"));
  disruptorOrbs.getActiveObjects().forEach((d) => insert(d, "disruptorOrb"));
}

function updateGameState(state, delta, ctx) {
  const devSettings = ctx.devSettings;
  const gameplayConfig = gameConfig.gameplay;
  const engineConfig = gameConfig.engine;

  if (state.player.lives <= 0 && state.status !== "gameOver") {
    state.status = "gameOver";
    state.sessionStats.finalLevel = state.level;
    state.sessionStats.finalScore = state.score;
    return;
  }

  const activeAliens = state.pools.aliens.getActiveObjects();
  if (state.status !== "gameOver") {
    const invasionLine = state.player.position.y;
    for (const alien of activeAliens) {
      if (state.status === "playing" && alien.status === "alive" && alien.position.y + alien.size.height >= invasionLine) {
        state.status = "gameOver";
        state.sessionStats.finalLevel = state.level;
        state.sessionStats.finalScore = state.score;
        return;
      }
    }
  }

  if (state.status === "gameOver") return;

  switch (state.status) {
    case "getReady":
      state.getReadyTimer -= delta;
      if (state.getReadyTimer <= 0 && state.manifestGenerator?.isComplete && state.alienManifest.length === 0) {
        state.status = state.boss ? "bossBattle" : "playing";
      }
      break;

    case "playing":
      if (activeAliens.filter((a) => a.type !== "minion").length === 0) {
        state.status = "levelComplete";
        state.player.isExiting = true;
        state.levelCompleteTimer = gameplayConfig.levelCompleteDuration;
        ctx.wavesCleared += 1;
        ctx.waveClearTicks[String(state.level)] = ctx.tick;
        const nextLevelDesign = getLevelDesign(state.level + 1);
        if (nextLevelDesign.type !== "boss") {
          state.manifestGenerator = {
            pattern: nextLevelDesign.pattern,
            difficulty: state.difficulty,
            currentRow: 0,
            isComplete: false,
          };
        } else {
          state.manifestGenerator = { pattern: "", difficulty: state.difficulty, currentRow: 0, isComplete: true };
          state.alienManifest = [];
        }
      }
      break;

    case "bossBattle":
      if (state.boss && state.boss.defeatedPhase === "finished") {
        state.status = "levelComplete";
        state.player.isExiting = true;
        state.levelCompleteTimer = gameplayConfig.levelCompleteDuration + gameplayConfig.bossVictoryPause;
        state.score += gameplayConfig.scoring.boss.defeatBonus * Math.floor(state.level / gameplayConfig.bossLevelInterval);
        ctx.wavesCleared += 1;
        ctx.waveClearTicks[String(state.level)] = ctx.tick;
        const nextLevelDesign = getLevelDesign(state.level + 1);
        if (nextLevelDesign.type !== "boss") {
          state.manifestGenerator = {
            pattern: nextLevelDesign.pattern,
            difficulty: state.difficulty,
            currentRow: 0,
            isComplete: false,
          };
        } else {
          state.manifestGenerator = { pattern: "", difficulty: state.difficulty, currentRow: 0, isComplete: true };
          state.alienManifest = [];
        }
      }
      break;

    case "levelComplete":
      state.levelCompleteTimer -= delta;
      if (state.levelCompleteTimer <= 0 && state.manifestGenerator?.isComplete) {
        state.status = "transitioning";
        state.transitionStep = 0;
      }
      break;

    case "transitioning":
      switch (state.transitionStep) {
        case 0:
          Object.values(state.pools).forEach((pool) => pool.releaseAll());
          state.laserBeam = null;
          state.transitionStep++;
          break;
        case 1: {
          state.player.isExiting = false;
          state.player.isEntering = true;
          state.player.position.y = engineConfig.gameHeight;
          const powerUps = state.player.powerUps;
          const powerUpConfig = gameConfig.powerUps;
          const standardBonus = powerUpConfig.bonusDuration;
          const laserBonus = powerUpConfig.laserBonusDuration;
          if (powerUps.rapidFireTimer > 0) {
            const newTime = Math.min(powerUps.rapidFireTimer, standardBonus);
            powerUps.rapidFireTimer = newTime;
            powerUps.rapidFireMax = newTime;
          }
          if (powerUps.spreadShotTimer > 0) {
            const newTime = Math.min(powerUps.spreadShotTimer, standardBonus);
            powerUps.spreadShotTimer = newTime;
            powerUps.spreadShotMax = newTime;
          }
          if (powerUps.tripleShotTimer > 0) {
            const newTime = Math.min(powerUps.tripleShotTimer, standardBonus);
            powerUps.tripleShotTimer = newTime;
            powerUps.tripleShotMax = newTime;
          }
          if (powerUps.laserTimer > 0) {
            const newTime = Math.min(powerUps.laserTimer, laserBonus);
            powerUps.laserTimer = newTime;
            powerUps.laserMax = newTime;
          }
          state.transitionStep++;
          break;
        }
        case 2:
          state.level++;
          state.rareDropOccurredInLevel = false;
          state.finalRushTriggeredInLevel = false;
          state.formation.x = 0;
          state.formation.y = 0;
          state.formation.dx = gameConfig.aliens.difficultySettings[state.difficulty].formationSpeed;
          state.transitionStep++;
          break;
        case 3: {
          const nextLevel = state.level;
          const newSettings = getMergedLevelSettings(nextLevel, state.difficulty);
          ctx.devSettings = newSettings;
          const levelDesign = getLevelDesign(nextLevel);
          let levelType = levelDesign.type;
          if (newSettings.forceNextLevel !== "none") {
            levelType = newSettings.forceNextLevel;
          }
          state.isChallengeLevel = levelType === "challenge";
          state.boss = levelType === "boss" ? setupBossSystem(state.level) : null;
          state.transitionStep++;
          break;
        }
        case 4:
          state.status = "getReady";
          state.getReadyTimer = gameplayConfig.getReadyDuration;
          state.transitionStep = 0;
          break;
      }
      break;
  }
}

export function totalAliensKilled(stats) {
  const k = stats.aliensKilled;
  return (k.standard || 0) + (k.swooper || 0) + (k.minion || 0) + (k.beamer || 0) + (k.tank || 0) + (k.disruptor || 0);
}

export function runOneTick(state, input, targetFrameTime, ctx) {
  populateQuadtree(state);
  updateGameState(state, targetFrameTime, ctx);
  generateManifestChunk(state);
  if (state.alienManifest.length > 0 && state.status === "getReady") {
    const batchSize = gameConfig.gameplay.alienSetupBatchSize;
    const itemsToProcess = state.alienManifest.splice(0, batchSize);
    itemsToProcess.forEach((item) => {
      createAlienFromManifest(item, state.pools.aliens);
      state.pools.alienManifestItems.release(item);
    });
  }
  updatePlayerSystem(state, input, targetFrameTime, 1);
  updateAliensSystem(state, targetFrameTime, 1, ctx.particleSpawner, ctx.devSettings);
  updateBulletsSystem(state, targetFrameTime, 1);
  handleShootingSystem(state, targetFrameTime, ctx.soundsToPlay, input.isFiring, ctx.devSettings);
  updateUfoSystem(state, 1, ctx.soundsToPlay, ctx.soundsToStop);
  updatePowerUpsSystem(state, targetFrameTime, 1);
  updateLaserSystem(state);
  if (state.boss) {
    updateBossSystem(state, targetFrameTime, 1, ctx.particleSpawner);
  }
  updateCollisionSystem(state, ctx.soundsToPlay, ctx.onPlayerHit, ctx.devSettings.isInvincible, ctx.particleSpawner);
  updateParticlesSystem(state, targetFrameTime, 1);
  ctx.particleSpawner.update(targetFrameTime, state.pools.particles);
  state.sessionStats.survivalTime += targetFrameTime;
}

export function computeDeterminismHash(state, tick, wavesCleared, waveClearTicks) {
  const aliens = state.pools.aliens.getActiveObjects();
  const alienBullets = state.pools.alienBullets.getActiveObjects();
  const playerBullets = state.pools.bullets.getActiveObjects();
  const powerUps = state.pools.powerUps.getActiveObjects();
  const ufos = state.pools.ufo.getActiveObjects();
  const payload = {
    tick,
    status: state.status,
    level: state.level,
    score: state.score,
    lives: state.player.lives,
    playerX: Math.round(state.player.position.x * 1e4),
    playerY: Math.round(state.player.position.y * 1e4),
    wavesCleared,
    waveClearTicks,
    shotsFired: state.sessionStats.shotsFired,
    hits: state.sessionStats.hits,
    misses: state.sessionStats.misses,
    hitsTaken: state.sessionStats.hitsTaken,
    aliensKilled: state.sessionStats.aliensKilled,
    ufosKilled: state.sessionStats.ufosKilled,
    powerupsCollected: state.sessionStats.powerupsCollected,
    activeCounts: {
      aliens: aliens.length,
      alienBullets: alienBullets.length,
      playerBullets: playerBullets.length,
      powerUps: powerUps.length,
      ufos: ufos.length,
    },
  };
  return "sha256:" + crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

export function computeActionsSha256(actions) {
  return "sha256:" + crypto.createHash("sha256").update(actions.join(",")).digest("hex");
}

export function simulate({
  seed = 42,
  difficulty = DIFFICULTY,
  startLevel = 1,
  targetWaves = TARGET_WAVES,
  maxTicks = MAX_TICKS,
  actions = null,
  policy = null,
}) {
  ensureConfigLoaded();
  const targetFrameTime = 1000 / gameConfig.engine.targetFps;
  const origRandom = Math.random;
  const origDateNow = Date.now;
  const origPerfNow = performance.now.bind(performance);
  const rng = makeRng(seed);
  let simTick = 0;

  Math.random = rng;
  Date.now = () => 1700000000000 + Math.floor(simTick * targetFrameTime);
  performance.now = () => simTick * targetFrameTime;

  try {
    const state = initializeGameState(difficulty, startLevel);
    const ctx = {
      devSettings: getMergedLevelSettings(startLevel, difficulty),
      particleSpawner: new ParticleSpawner(),
      soundsToPlay: new Set(),
      soundsToStop: new Set(),
      onPlayerHit: () => {},
      wavesCleared: 0,
      waveClearTicks: {},
      tick: 0,
    };

    const recorded = [];
    const totalSteps = actions ? Math.min(actions.length, maxTicks) : maxTicks;
    let endReason = "budget_exceeded";

    for (let t = 0; t < totalSteps; t++) {
      simTick = t;
      ctx.tick = t + 1;
      let code;
      if (actions) {
        code = actions[t];
      } else if (policy) {
        code = policy(state, t, ctx);
      } else {
        code = ".";
      }
      const input = decodeAction(code);
      recorded.push(code);
      ctx.soundsToPlay.clear();
      ctx.soundsToStop.clear();

      runOneTick(state, input, targetFrameTime, ctx);

      if (ctx.wavesCleared >= targetWaves) {
        endReason = "target_waves_cleared";
        break;
      }
      if (state.status === "gameOver") {
        endReason = "game_over";
        break;
      }
    }

    if (actions && recorded.length === actions.length && endReason === "budget_exceeded") {
      endReason = ctx.wavesCleared >= targetWaves ? "target_waves_cleared" : state.status === "gameOver" ? "game_over" : "replay_ended";
    }

    const ticks = recorded.length;
    const stats = state.sessionStats;
    const kills = totalAliensKilled(stats);
    const accuracy = stats.shotsFired > 0 ? Number((stats.hits / stats.shotsFired).toFixed(4)) : 0;
    const determinismHash = computeDeterminismHash(state, ticks, ctx.wavesCleared, ctx.waveClearTicks);
    const actionsSha256 = computeActionsSha256(recorded);

    return {
      actions: recorded,
      ticks,
      score: state.score,
      waves_cleared: ctx.wavesCleared,
      wave_reached: state.level,
      wave_clear_ticks: ctx.waveClearTicks,
      kills,
      aliens_killed: { ...stats.aliensKilled },
      ufos_killed: stats.ufosKilled,
      deaths: stats.hitsTaken,
      lives_remaining: state.player.lives,
      shots_fired: stats.shotsFired,
      hits: stats.hits,
      misses: stats.misses,
      accuracy,
      powerups_collected: { ...stats.powerupsCollected },
      end_reason: endReason,
      solved: endReason === "target_waves_cleared",
      determinism_hash: determinismHash,
      actions_sha256: actionsSha256,
    };
  } finally {
    Math.random = origRandom;
    Date.now = origDateNow;
    performance.now = origPerfNow;
  }
}
