"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");

const REPO_CANDIDATES = [
  path.join(__dirname, "upstream"),
  "/tmp/otb_skybobble/repo",
];

function resolveRepoDir() {
  for (const dir of REPO_CANDIDATES) {
    if (fs.existsSync(path.join(dir, "src", "config", "constants.js"))) {
      return dir;
    }
  }
  throw new Error("Could not locate jplenio/skybobble upstream repo");
}

const MODULE_ORDER = [
  "src/config/constants.js",
  "src/config/difficulties.js",
  "src/config/biomes.js",
  "src/config/gameplay.js",
  "src/entities/bird.js",
  "src/entities/pipe.js",
  "src/entities/bonus_orb.js",
  "src/entities/power_up.js",
  "src/entities/particle.js",
  "src/systems/biome_system.js",
  "src/systems/collision.js",
];

function createNoopCtx() {
  return new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "createLinearGradient" || prop === "createRadialGradient") {
          return () => ({ addColorStop() {} });
        }
        return () => {};
      },
      set() {
        return true;
      },
    }
  );
}

class SkybobbleEnv {
  constructor(opts = {}) {
    this.repoDir = opts.repoDir || resolveRepoDir();
    this.difficulty = opts.difficulty || "medium";
    this.width = 400;
    this.height = 700;
    this.groundHeight = 100;
    this.seed = Number(opts.seed ?? 42) >>> 0;
    this.prngState = this.seed;
    this.tick = 0;
    this.dead = false;
    this._buildContext();
    this.reset(this.seed, this.difficulty);
  }

  _nextRandom() {
    // Mulberry32 deterministic PRNG
    this.prngState = (this.prngState + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.prngState ^ (this.prngState >>> 15), 1 | this.prngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  _buildContext() {
    const self = this;
    const mathObj = Object.create(Math);
    mathObj.random = () => self._nextRandom();

    const sandbox = {
      Math: mathObj,
      console,
      window: null,
      AudioSystem: {
        init() {},
        playSfx() {},
        stopGameMusic() {},
        startMenuJingle() {},
        stopMenuJingle() {},
        playStartSting() {},
      },
      Render: {
        updateBiomeSweep() {},
        updateVisualEffects() {},
      },
      Background: {
        updateShootingStars() {},
      },
      Storage: {
        saveToLeaderboard() {},
        getBestScore() {
          return 0;
        },
        saveBestScore() {},
      },
      CONFIG: {},
      G: {},
    };
    sandbox.window = sandbox;
    this.ctx = vm.createContext(sandbox);

    for (const rel of MODULE_ORDER) {
      const fullPath = path.join(this.repoDir, rel);
      const code = fs.readFileSync(fullPath, "utf8");
      vm.runInContext(code, this.ctx, { filename: rel });
    }
  }

  reset(seed = this.seed, difficulty = this.difficulty) {
    this.seed = Number(seed) >>> 0;
    this.prngState = this.seed;
    this.difficulty = difficulty;
    this.tick = 0;
    this.dead = false;

    const c = this.ctx;
    const d = c.DIFFICULTIES[difficulty];
    if (!d) throw new Error(`Unknown difficulty: ${difficulty}`);

    c.CONFIG = {
      ...d,
      GROUND_HEIGHT: this.groundHeight,
      PARTICLE_COUNT: c.GAME_CONSTANTS.PARTICLE_DEATH_COUNT,
      STAR_COUNT: c.GAME_CONSTANTS.STAR_COUNT,
    };

    c.G = {
      canvas: { width: this.width, height: this.height },
      ctx: createNoopCtx(),
      gameState: c.GAME_CONSTANTS.STATE.PLAYING,
      score: 0,
      lastTime: null,
      dt: 1,
      gameTimeMs: 0,
      deathTimerStart: 0,
      screenShake: 0,
      currentDifficulty: difficulty,
      targetBiome: c.BIOMES.NIGHT,
      sourceBiome: c.BIOMES.NIGHT,
      activeBiomeColors: { ...c.BIOMES.NIGHT, sky: [...c.BIOMES.NIGHT.sky] },
      fadeProgress: 1.0,
      soundEnabled: false,
      comboMultiplier: 1,
      comboTimer: 0,
      hasShield: false,
      shieldTimer: 0,
      isGrown: false,
      growTimer: 0,
      scoreFlashAlpha: 0,
      biomeSweepY: -1,
      isBiomeSweeping: false,
      deathVignetteAlpha: 0,
      scorePulseScale: 1,
      scorePulseTimer: 0,
      trailParticles: [],
      currentPlayer: "",
      lastScore: 0,
      lastDifficultyName: "",
      bird: { x: 0, y: 0, velocity: 0, size: d.BIRD_SIZE, rotation: 0, flapAnimation: 0 },
      pipes: [],
      particles: [],
      bonusOrbs: [],
      activePowerUps: [],
      shootingStars: [],
      stars: [],
      clouds: [],
      mountains: [],
      cityBuildings: [],
      lavaGeysers: [],
      moon: { x: 300, y: 80, radius: 35, glowRadius: 80 },
      groundOffset: 0,
      nextShootingStarTime: 0,
    };

    c.BiomeSystem.resetToNight();
    c.Bird.reset();
    return this.getState();
  }

  step(action) {
    if (this.dead) return this.getState();
    const c = this.ctx;
    const G = c.G;

    G.dt = 1;
    G.gameTimeMs = this.tick * c.GAME_CONSTANTS.DT_BASE;

    if (action === 1 || action === "J" || action === true) {
      c.Bird.jump();
    }

    c.BiomeSystem.update();
    c.Bird.update();
    c.Particle.spawnWeather();
    c.Pipe.update();
    c.BonusOrb.update();
    c.PowerUp.update();

    if (c.Collision.check()) {
      this.dead = true;
      G.gameState = c.GAME_CONSTANTS.STATE.DYING;
    }

    c.Particle.update();
    this.tick += 1;
    return this.getState();
  }

  getState() {
    const G = this.ctx.G;
    return {
      tick: this.tick,
      dead: this.dead,
      score: G.score,
      comboMultiplier: G.comboMultiplier,
      comboTimer: G.comboTimer,
      hasShield: G.hasShield,
      shieldTimer: G.shieldTimer,
      isGrown: G.isGrown,
      growTimer: G.growTimer,
      birdX: G.bird.x,
      birdY: G.bird.y,
      birdVy: G.bird.velocity,
      birdSize: this.ctx.Bird.effectiveSize(),
      scrollSpeed: this.ctx.Gameplay.getScrollSpeed(),
      pipes: G.pipes,
      bonusOrbs: G.bonusOrbs,
      activePowerUps: G.activePowerUps,
    };
  }

  snapshot() {
    const G = this.ctx.G;
    return {
      prngState: this.prngState,
      tick: this.tick,
      dead: this.dead,
      gameState: G.gameState,
      score: G.score,
      gameTimeMs: G.gameTimeMs,
      comboMultiplier: G.comboMultiplier,
      comboTimer: G.comboTimer,
      hasShield: G.hasShield,
      shieldTimer: G.shieldTimer,
      isGrown: G.isGrown,
      growTimer: G.growTimer,
      targetBiome: G.targetBiome,
      sourceBiome: G.sourceBiome,
      activeBiomeColors: { ...G.activeBiomeColors, sky: [...G.activeBiomeColors.sky] },
      fadeProgress: G.fadeProgress,
      isBiomeSweeping: G.isBiomeSweeping,
      biomeSweepY: G.biomeSweepY,
      scoreFlashAlpha: G.scoreFlashAlpha,
      scorePulseTimer: G.scorePulseTimer,
      bird: { ...G.bird },
      pipes: G.pipes.map((p) => ({ ...p })),
      bonusOrbs: G.bonusOrbs.map((o) => ({ ...o })),
      activePowerUps: G.activePowerUps.map((pu) => ({ ...pu })),
      particles: G.particles.map((p) => ({ ...p })),
      trailParticles: G.trailParticles.map((p) => ({ ...p })),
    };
  }

  restore(snap) {
    const G = this.ctx.G;
    this.prngState = snap.prngState;
    this.tick = snap.tick;
    this.dead = snap.dead;
    G.gameState = snap.gameState;
    G.score = snap.score;
    G.gameTimeMs = snap.gameTimeMs;
    G.comboMultiplier = snap.comboMultiplier;
    G.comboTimer = snap.comboTimer;
    G.hasShield = snap.hasShield;
    G.shieldTimer = snap.shieldTimer;
    G.isGrown = snap.isGrown;
    G.growTimer = snap.growTimer;
    G.targetBiome = snap.targetBiome;
    G.sourceBiome = snap.sourceBiome;
    G.activeBiomeColors = { ...snap.activeBiomeColors, sky: [...snap.activeBiomeColors.sky] };
    G.fadeProgress = snap.fadeProgress;
    G.isBiomeSweeping = snap.isBiomeSweeping;
    G.biomeSweepY = snap.biomeSweepY;
    G.scoreFlashAlpha = snap.scoreFlashAlpha;
    G.scorePulseTimer = snap.scorePulseTimer;
    G.bird = { ...snap.bird };
    G.pipes = snap.pipes.map((p) => ({ ...p }));
    G.bonusOrbs = snap.bonusOrbs.map((o) => ({ ...o }));
    G.activePowerUps = snap.activePowerUps.map((pu) => ({ ...pu }));
    G.particles = snap.particles.map((p) => ({ ...p }));
    G.trailParticles = snap.trailParticles.map((p) => ({ ...p }));
  }

  computeHash(actions) {
    const G = this.ctx.G;
    const payload = {
      seed: this.seed,
      difficulty: this.difficulty,
      tick: this.tick,
      dead: this.dead,
      score: G.score,
      comboMultiplier: G.comboMultiplier,
      hasShield: G.hasShield,
      isGrown: G.isGrown,
      prngState: this.prngState,
      bird: {
        x: G.bird.x,
        y: G.bird.y,
        velocity: G.bird.velocity,
        size: G.bird.size,
      },
      pipes: G.pipes.map((p) => ({
        x: p.x,
        topHeight: p.topHeight,
        bottomY: p.bottomY,
        passed: p.passed,
      })),
      bonusOrbs: G.bonusOrbs.map((o) => ({
        x: o.x,
        y: o.y,
        collected: o.collected,
      })),
      actions,
    };
    return (
      "sha256:" +
      crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex")
    );
  }
}

function replay(opts) {
  const { seed, difficulty, actions } = opts;
  const env = new SkybobbleEnv({ seed, difficulty, repoDir: opts.repoDir });
  for (let i = 0; i < actions.length; i++) {
    env.step(actions[i]);
    if (env.dead) break;
  }
  const st = env.getState();
  return {
    tick: st.tick,
    dead: st.dead,
    score: st.score,
    comboMultiplier: st.comboMultiplier,
    hash: env.computeHash(actions.slice(0, st.tick)),
  };
}

module.exports = { SkybobbleEnv, replay, resolveRepoDir };
