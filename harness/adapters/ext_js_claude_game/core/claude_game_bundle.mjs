// src/game/entities/Tower.ts
var Tower = class {
  constructor(x, y, stats) {
    this.radius = 30;
    this.x = x;
    this.y = y;
    this.stats = { ...stats };
  }
  getRadius() {
    return this.radius;
  }
  updateStats(stats) {
    Object.assign(this.stats, stats);
  }
  /**
   * Find the nearest valid target within range.
   */
  findNearestTarget(targets) {
    let nearestTarget = null;
    let nearestDistance = Infinity;
    for (const target of targets) {
      if (target.isDead || !target.isActive) continue;
      const dx = target.x - this.x;
      const dy = target.y - this.y;
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance <= this.stats.range && distance < nearestDistance) {
        nearestDistance = distance;
        nearestTarget = target;
      }
    }
    return nearestTarget;
  }
};

// src/game/entities/Enemy.ts
var Enemy = class {
  constructor() {
    // Position and movement
    this.x = 0;
    this.y = 0;
    this.speed = 0;
    // Stats
    this.type = "basic" /* Basic */;
    this.health = 0;
    this.maxHealth = 0;
    this.damage = 0;
    this.reward = 0;
    // State
    this.isActive = false;
    this.isDead = false;
    this.lastDamageTime = 0;
    // Size for collision detection
    this.radius = 15;
  }
  init(config) {
    this.x = config.x;
    this.y = config.y;
    this.type = config.type;
    this.health = config.health;
    this.maxHealth = config.maxHealth;
    this.speed = config.speed;
    this.damage = config.damage;
    this.reward = config.reward;
    this.movementStrategy = config.movementStrategy;
    this.deathStrategy = config.deathStrategy;
    switch (this.type) {
      case "swarm" /* Swarm */:
        this.radius = 8;
        break;
      case "tank" /* Tank */:
        this.radius = 20;
        break;
      case "splitter" /* Splitter */:
        this.radius = 12;
        break;
      default:
        this.radius = 15;
    }
    this.isActive = true;
    this.isDead = false;
    this.lastDamageTime = 0;
  }
  reset() {
    this.x = 0;
    this.y = 0;
    this.speed = 0;
    this.health = 0;
    this.maxHealth = 0;
    this.damage = 0;
    this.reward = 0;
    this.isActive = false;
    this.isDead = false;
    this.lastDamageTime = 0;
  }
  update(deltaTime, target) {
    if (!this.isActive || this.isDead) return;
    const movement = this.movementStrategy.update(deltaTime, { x: this.x, y: this.y }, target);
    this.x += movement.dx;
    this.y += movement.dy;
  }
  takeDamage(damage) {
    if (this.isDead || !this.isActive) return;
    this.health -= damage;
    this.lastDamageTime = Date.now();
    if (this.health <= 0) {
      this.health = 0;
      this.isDead = true;
      this.deathStrategy.onDeath(this);
    }
  }
  getRadius() {
    return this.radius;
  }
  checkTowerCollision(tower) {
    const dx = this.x - tower.x;
    const dy = this.y - tower.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    return distance < this.radius + tower.getRadius();
  }
  getHealthPercentage() {
    return this.maxHealth > 0 ? this.health / this.maxHealth : 0;
  }
};

// src/game/core/TypedEventEmitter.ts
var TypedEventEmitter = class {
  constructor() {
    this.events = /* @__PURE__ */ new Map();
  }
  on(event, handler) {
    if (!this.events.has(event)) {
      this.events.set(event, /* @__PURE__ */ new Set());
    }
    this.events.get(event).add(handler);
  }
  off(event, handler) {
    const handlers = this.events.get(event);
    if (handlers) {
      handlers.delete(handler);
    }
  }
  emit(event, data) {
    const handlers = this.events.get(event);
    if (handlers) {
      handlers.forEach((handler) => {
        handler(data);
      });
    }
  }
  removeAllListeners(event) {
    if (event !== void 0) {
      this.events.delete(event);
    } else {
      this.events.clear();
    }
  }
};
var typedGameEvents = new TypedEventEmitter();
var GameEvents = {
  EnemySpawned: "enemy:spawned",
  EnemyDamaged: "enemy:damaged",
  EnemyKilled: "enemy:killed",
  ProjectileSpawned: "projectile:spawned",
  ProjectileHit: "projectile:hit",
  TowerDamaged: "tower:damaged",
  TowerShoot: "tower:shoot",
  WaveStarted: "wave:started",
  WaveCompleted: "wave:completed",
  GameOver: "game:over",
  UpgradePurchased: "upgrade:purchased"
};

// src/game/enemies/strategies/MovementStrategies.ts
var StraightMovement = class {
  constructor(speed) {
    this.speed = speed;
  }
  update(deltaTime, position, target) {
    const dx = target.x - position.x;
    const dy = target.y - position.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance <= 0) return { dx: 0, dy: 0 };
    return {
      dx: dx / distance * this.speed * deltaTime,
      dy: dy / distance * this.speed * deltaTime
    };
  }
};

// src/game/enemies/strategies/DeathStrategy.ts
var NormalDeath = class {
  onDeath(enemy) {
    typedGameEvents.emit(GameEvents.EnemyKilled, { enemy, type: "normal" });
  }
};
var SplitterDeath = class {
  constructor(splitCount = 3, splitType = "swarm") {
    this.splitCount = splitCount;
    this.splitType = splitType;
  }
  onDeath(enemy) {
    typedGameEvents.emit(GameEvents.EnemyKilled, {
      enemy,
      type: "splitter",
      splitData: {
        count: this.splitCount,
        type: this.splitType,
        x: enemy.x,
        y: enemy.y
      }
    });
  }
};

// src/game/enemies/definitions/EnemyDefinitions.ts
var enemyDefinitions = /* @__PURE__ */ new Map([
  ["basic" /* Basic */, {
    type: "basic" /* Basic */,
    displayName: "Basic Enemy",
    baseStats: {
      health: 15,
      speed: 80,
      damage: 10,
      reward: 5
    },
    visual: {
      color: 65416,
      size: 15,
      shape: "circle"
    },
    movement: () => new StraightMovement(80),
    death: () => new NormalDeath()
  }],
  ["swarm" /* Swarm */, {
    type: "swarm" /* Swarm */,
    displayName: "Swarm Enemy",
    baseStats: {
      health: 5,
      speed: 160,
      damage: 5,
      reward: 2
    },
    visual: {
      color: 16755200,
      size: 8,
      shape: "triangle"
    },
    movement: () => new StraightMovement(160),
    death: () => new NormalDeath(),
    spawnGroup: 5
  }],
  ["tank" /* Tank */, {
    type: "tank" /* Tank */,
    displayName: "Tank Enemy",
    baseStats: {
      health: 80,
      speed: 40,
      damage: 20,
      reward: 20
    },
    visual: {
      color: 16729156,
      size: 20,
      shape: "hexagon"
    },
    movement: () => new StraightMovement(40),
    death: () => new NormalDeath()
  }],
  ["splitter" /* Splitter */, {
    type: "splitter" /* Splitter */,
    displayName: "Splitter Enemy",
    baseStats: {
      health: 25,
      speed: 80,
      damage: 10,
      reward: 10
    },
    visual: {
      color: 11158783,
      size: 12,
      shape: "square"
    },
    movement: () => new StraightMovement(80),
    death: () => new SplitterDeath(3, "swarm")
  }]
]);
function getScaledStats(definition, waveNumber) {
  const scaleFactor = Math.pow(1.03, waveNumber - 1);
  const speedScale = Math.pow(1.01, waveNumber - 1);
  return {
    health: definition.baseStats.health * scaleFactor,
    maxHealth: definition.baseStats.health * scaleFactor,
    speed: definition.baseStats.speed * speedScale,
    damage: definition.baseStats.damage,
    reward: definition.baseStats.reward
  };
}

// src/game/systems/WaveDefinitions.ts
var ENEMY_ICONS = {
  ["basic" /* Basic */]: { icon: "\u25CF", name: "Basic", color: "#00ff88" },
  ["swarm" /* Swarm */]: { icon: "\u25AA", name: "Swarm", color: "#ffaa00" },
  ["tank" /* Tank */]: { icon: "\u25A0", name: "Tank", color: "#ff4444" },
  ["splitter" /* Splitter */]: { icon: "\u25C6", name: "Splitter", color: "#aa44ff" }
};
var WAVE_COMPOSITIONS = [
  // Wave 1: Tutorial wave - easier start
  {
    waveNumber: 1,
    enemies: [
      { type: "basic" /* Basic */, count: 3, displayName: "Basic", icon: ENEMY_ICONS["basic" /* Basic */].icon }
    ],
    spawnDelay: 2,
    bonusGold: 10
  },
  // Wave 2: Introduction to choices
  {
    waveNumber: 2,
    enemies: [
      { type: "basic" /* Basic */, count: 6, displayName: "Basic", icon: ENEMY_ICONS["basic" /* Basic */].icon }
    ],
    spawnDelay: 1.5,
    bonusGold: 15
  },
  // Wave 3: First challenge with mixed enemies
  {
    waveNumber: 3,
    enemies: [
      { type: "basic" /* Basic */, count: 4, displayName: "Basic", icon: ENEMY_ICONS["basic" /* Basic */].icon },
      { type: "swarm" /* Swarm */, count: 3, displayName: "Swarm", icon: ENEMY_ICONS["swarm" /* Swarm */].icon }
    ],
    spawnDelay: 1.2,
    bonusGold: 20
  },
  // Wave 4: Mixed basics and swarm
  {
    waveNumber: 4,
    enemies: [
      { type: "basic" /* Basic */, count: 8, displayName: "Basic", icon: ENEMY_ICONS["basic" /* Basic */].icon },
      { type: "swarm" /* Swarm */, count: 8, displayName: "Swarm", icon: ENEMY_ICONS["swarm" /* Swarm */].icon }
    ],
    spawnDelay: 0.8
  },
  // Wave 5: Introduce tank
  {
    waveNumber: 5,
    enemies: [
      { type: "basic" /* Basic */, count: 6, displayName: "Basic", icon: ENEMY_ICONS["basic" /* Basic */].icon },
      { type: "tank" /* Tank */, count: 2, displayName: "Tank", icon: ENEMY_ICONS["tank" /* Tank */].icon }
    ],
    spawnDelay: 1,
    bonusGold: 50
  },
  // Wave 6: Swarm wave
  {
    waveNumber: 6,
    enemies: [
      { type: "swarm" /* Swarm */, count: 20, displayName: "Swarm", icon: ENEMY_ICONS["swarm" /* Swarm */].icon }
    ],
    spawnDelay: 0.5
  },
  // Wave 7: Mixed with splitters
  {
    waveNumber: 7,
    enemies: [
      { type: "basic" /* Basic */, count: 5, displayName: "Basic", icon: ENEMY_ICONS["basic" /* Basic */].icon },
      { type: "splitter" /* Splitter */, count: 3, displayName: "Splitter", icon: ENEMY_ICONS["splitter" /* Splitter */].icon },
      { type: "swarm" /* Swarm */, count: 4, displayName: "Swarm", icon: ENEMY_ICONS["swarm" /* Swarm */].icon }
    ],
    spawnDelay: 0.8
  },
  // Wave 8: Tank rush
  {
    waveNumber: 8,
    enemies: [
      { type: "tank" /* Tank */, count: 4, displayName: "Tank", icon: ENEMY_ICONS["tank" /* Tank */].icon },
      { type: "basic" /* Basic */, count: 8, displayName: "Basic", icon: ENEMY_ICONS["basic" /* Basic */].icon }
    ],
    spawnDelay: 0.7
  },
  // Wave 9: Complex mix
  {
    waveNumber: 9,
    enemies: [
      { type: "basic" /* Basic */, count: 8, displayName: "Basic", icon: ENEMY_ICONS["basic" /* Basic */].icon },
      { type: "swarm" /* Swarm */, count: 10, displayName: "Swarm", icon: ENEMY_ICONS["swarm" /* Swarm */].icon },
      { type: "tank" /* Tank */, count: 2, displayName: "Tank", icon: ENEMY_ICONS["tank" /* Tank */].icon },
      { type: "splitter" /* Splitter */, count: 2, displayName: "Splitter", icon: ENEMY_ICONS["splitter" /* Splitter */].icon }
    ],
    spawnDelay: 0.6
  },
  // Wave 10: Boss wave
  {
    waveNumber: 10,
    enemies: [
      { type: "tank" /* Tank */, count: 6, displayName: "Tank", icon: ENEMY_ICONS["tank" /* Tank */].icon },
      { type: "splitter" /* Splitter */, count: 4, displayName: "Splitter", icon: ENEMY_ICONS["splitter" /* Splitter */].icon }
    ],
    spawnDelay: 0.8,
    bonusGold: 100
  }
];
function generateWaveComposition(waveNumber) {
  if (waveNumber <= WAVE_COMPOSITIONS.length) {
    return WAVE_COMPOSITIONS[waveNumber - 1];
  }
  const difficultyMultiplier = 1 + (waveNumber - 10) * 0.1;
  const enemies = [];
  const basicCount = Math.floor(5 * difficultyMultiplier);
  const swarmCount = Math.floor(4 * difficultyMultiplier);
  const tankCount = Math.floor(1 + (waveNumber - 10) / 5);
  const splitterCount = Math.floor(1 + (waveNumber - 10) / 6);
  if (basicCount > 0) {
    enemies.push({
      type: "basic" /* Basic */,
      count: basicCount,
      displayName: "Basic",
      icon: ENEMY_ICONS["basic" /* Basic */].icon
    });
  }
  if (swarmCount > 0) {
    enemies.push({
      type: "swarm" /* Swarm */,
      count: swarmCount,
      displayName: "Swarm",
      icon: ENEMY_ICONS["swarm" /* Swarm */].icon
    });
  }
  if (tankCount > 0) {
    enemies.push({
      type: "tank" /* Tank */,
      count: tankCount,
      displayName: "Tank",
      icon: ENEMY_ICONS["tank" /* Tank */].icon
    });
  }
  if (splitterCount > 0) {
    enemies.push({
      type: "splitter" /* Splitter */,
      count: splitterCount,
      displayName: "Splitter",
      icon: ENEMY_ICONS["splitter" /* Splitter */].icon
    });
  }
  const bonusGold = waveNumber % 5 === 0 ? 50 * Math.floor(waveNumber / 5) : void 0;
  return {
    waveNumber,
    enemies,
    spawnDelay: Math.max(0.3, 0.8 - (waveNumber - 10) * 0.02),
    bonusGold
  };
}

// src/game/core/constants.ts
var GAME_SIZE = 800;
var GAME_CENTER = GAME_SIZE / 2;
var FPS = 60;
var ENEMY_SPAWN_DISTANCE = 600;
var ESSENCE_CONVERSION_RATE = 0.15;
var STARTING_GOLD = 25;
var UPGRADE_VALUES = {
  DAMAGE: 5,
  FIRE_RATE: 0.5,
  HEALTH: 20,
  RANGE: 25,
  HEALTH_REGEN: 1,
  GOLD_PER_ROUND: 15,
  INTEREST_RATE: 0.02
};
var MINI_UPGRADE_VALUES = {
  SHARP_AMMO: 2,
  QUICK_SHOT: 0.2,
  BANDAGES: 0.5
};
var UPGRADE_SCALING = {
  DEFAULT: 1.5,
  EXPENSIVE: 1.8,
  VERY_EXPENSIVE: 2,
  MINI: 1.3
};
var DEFAULT_HEALTH = 100;
var SPEED_BOOST_DURATION = 3;
var SPEED_BOOST_COOLDOWN = 10;
var SPEED_BOOST_MULTIPLIER = 2;
var PERFECT_WAVE_BONUS_MULTIPLIER = 1.5;
var KILL_STREAK_THRESHOLD = 5;
var KILL_STREAK_TIME_WINDOW = 3;
var KILL_STREAK_DAMAGE_BONUS = 1.5;
var KILL_STREAK_DURATION = 5;

// src/game/systems/WaveSystem.ts
var WaveSystem = class {
  // seconds
  constructor() {
    this.enemies = [];
    this.enemyPool = [];
    this.spawnTimer = 0;
    this.spawnQueue = [];
    this.GAME_CENTER = GAME_SIZE / 2;
    this.NEXT_WAVE_DELAY = 3;
    this.waveState = {
      currentWave: 1,
      isWaveActive: false,
      enemiesRemaining: /* @__PURE__ */ new Map(),
      totalEnemiesRemaining: 0,
      enemiesKilled: 0,
      nextWaveTimer: 0.5,
      // Start first wave quickly
      composition: generateWaveComposition(1)
    };
    for (let i = 0; i < 100; i++) {
      this.enemyPool.push(new Enemy());
    }
    typedGameEvents.on(GameEvents.EnemyKilled, this.handleEnemyDeath.bind(this));
  }
  update(deltaTime) {
    if (!this.waveState.isWaveActive) {
      this.waveState.nextWaveTimer -= deltaTime;
      if (this.waveState.nextWaveTimer <= 0) {
        this.startNextWave();
      }
      this.updateActiveEnemies(deltaTime);
      return;
    }
    this.spawnTimer += deltaTime;
    if (this.spawnTimer >= this.waveState.composition.spawnDelay && this.spawnQueue.length > 0) {
      this.spawnNextEnemy();
      this.spawnTimer = 0;
    }
    this.updateActiveEnemies(deltaTime);
    if (this.waveState.totalEnemiesRemaining === 0 && this.spawnQueue.length === 0 && this.getActiveEnemies().length === 0) {
      this.completeWave();
    }
  }
  updateActiveEnemies(deltaTime) {
    const target = { x: this.GAME_CENTER, y: this.GAME_CENTER };
    const deadEnemies = [];
    this.enemies.forEach((enemy) => {
      if (enemy.isActive && !enemy.isDead) {
        enemy.update(deltaTime, target);
      } else if (!enemy.isActive || enemy.isDead) {
        deadEnemies.push(enemy);
      }
    });
    deadEnemies.forEach((enemy) => this.releaseEnemy(enemy));
  }
  startNextWave() {
    this.waveState.isWaveActive = true;
    this.waveState.composition = generateWaveComposition(this.waveState.currentWave);
    this.waveState.enemiesRemaining = this.createEnemyCountMap(this.waveState.composition);
    this.waveState.totalEnemiesRemaining = this.getTotalEnemyCount(this.waveState.composition);
    this.waveState.enemiesKilled = 0;
    this.spawnTimer = 0;
    this.createSpawnQueue();
  }
  createSpawnQueue() {
    this.spawnQueue = [];
    this.waveState.composition.enemies.forEach((enemyCount) => {
      for (let i = 0; i < enemyCount.count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const x = this.GAME_CENTER + Math.cos(angle) * ENEMY_SPAWN_DISTANCE;
        const y = this.GAME_CENTER + Math.sin(angle) * ENEMY_SPAWN_DISTANCE;
        this.spawnQueue.push({ type: enemyCount.type, x, y });
      }
    });
    for (let i = this.spawnQueue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.spawnQueue[i], this.spawnQueue[j]] = [this.spawnQueue[j], this.spawnQueue[i]];
    }
  }
  spawnNextEnemy() {
    const spawnData = this.spawnQueue.shift();
    if (!spawnData) return;
    this.createEnemyAtPosition(spawnData.x, spawnData.y, spawnData.type, this.waveState.currentWave);
  }
  completeWave() {
    this.waveState.isWaveActive = false;
    this.waveState.nextWaveTimer = this.NEXT_WAVE_DELAY;
    const bonusGold = this.waveState.composition.bonusGold || 0;
    typedGameEvents.emit(GameEvents.WaveCompleted, {
      wave: this.waveState.currentWave,
      bonusGold
    });
    this.waveState.currentWave++;
  }
  createEnemyAtPosition(x, y, type, wave) {
    const definition = enemyDefinitions.get(type);
    if (!definition) {
      return;
    }
    const spawnCount = definition.spawnGroup || 1;
    const angleStep = Math.PI * 2 / spawnCount;
    const groupRadius = spawnCount > 1 ? 20 : 0;
    for (let i = 0; i < spawnCount; i++) {
      const angle = angleStep * i;
      const spawnX = x + Math.cos(angle) * groupRadius;
      const spawnY = y + Math.sin(angle) * groupRadius;
      const enemy = this.getEnemyFromPool();
      const scaledStats = getScaledStats(definition, wave);
      enemy.init({
        x: spawnX,
        y: spawnY,
        type,
        health: scaledStats.health,
        maxHealth: scaledStats.maxHealth,
        speed: scaledStats.speed,
        damage: scaledStats.damage,
        reward: scaledStats.reward,
        movementStrategy: definition.movement(),
        deathStrategy: definition.death()
      });
      this.enemies.push(enemy);
      typedGameEvents.emit(GameEvents.EnemySpawned, enemy);
    }
  }
  getEnemyFromPool() {
    const enemy = this.enemyPool.pop();
    if (enemy) {
      return enemy;
    }
    return new Enemy();
  }
  releaseEnemy(enemy) {
    const index = this.enemies.indexOf(enemy);
    if (index !== -1) {
      this.enemies.splice(index, 1);
      enemy.reset();
      this.enemyPool.push(enemy);
    }
  }
  createEnemyCountMap(composition) {
    const map = /* @__PURE__ */ new Map();
    composition.enemies.forEach((enemyCount) => {
      map.set(enemyCount.type, enemyCount.count);
    });
    return map;
  }
  getTotalEnemyCount(composition) {
    return composition.enemies.reduce((total, enemyCount) => total + enemyCount.count, 0);
  }
  handleEnemyDeath(data) {
    const { enemy, type, splitData } = data;
    if (this.waveState.isWaveActive) {
      this.waveState.enemiesKilled++;
      const enemyType = enemy.type;
      const currentCount = this.waveState.enemiesRemaining.get(enemyType) || 0;
      if (currentCount > 0) {
        this.waveState.enemiesRemaining.set(enemyType, currentCount - 1);
        this.waveState.totalEnemiesRemaining--;
      }
    }
    if (type === "splitter" && splitData) {
      this.handleSplitterDeath(splitData);
    }
  }
  handleSplitterDeath(splitData) {
    const angleStep = Math.PI * 2 / splitData.count;
    for (let i = 0; i < splitData.count; i++) {
      const angle = angleStep * i;
      const distance = 20;
      const x = splitData.x + Math.cos(angle) * distance;
      const y = splitData.y + Math.sin(angle) * distance;
      this.createEnemyAtPosition(x, y, "swarm" /* Swarm */, this.waveState.currentWave);
      if (this.waveState.isWaveActive) {
        const swarmCount = this.waveState.enemiesRemaining.get("swarm" /* Swarm */) || 0;
        this.waveState.enemiesRemaining.set("swarm" /* Swarm */, swarmCount + 1);
        this.waveState.totalEnemiesRemaining++;
      }
    }
  }
  getActiveEnemies() {
    return this.enemies.filter((e) => e.isActive && !e.isDead);
  }
  getCurrentWave() {
    return this.waveState.currentWave;
  }
  getWaveState() {
    return { ...this.waveState };
  }
  reset() {
    this.enemies.forEach((enemy) => {
      enemy.reset();
      this.enemyPool.push(enemy);
    });
    this.enemies = [];
    this.spawnTimer = 0;
    this.spawnQueue = [];
    this.waveState = {
      currentWave: 1,
      isWaveActive: false,
      enemiesRemaining: /* @__PURE__ */ new Map(),
      totalEnemiesRemaining: 0,
      enemiesKilled: 0,
      nextWaveTimer: 2,
      composition: generateWaveComposition(1)
    };
  }
};

// src/game/utils/math.ts
function normalizeVector(dx, dy) {
  const distance = Math.sqrt(dx * dx + dy * dy);
  if (distance === 0) return { x: 0, y: 0 };
  return { x: dx / distance, y: dy / distance };
}

// src/game/core/gameplayConstants.ts
var PROJECTILE_POOL_SIZE = 200;
var MULTI_SHOT_SPREAD_ANGLE = 0.15;
var PROJECTILE_ID_MULTIPLIER = 1e3;
var PROJECTILE_ID_RANGE = 1e3;
var PROJECTILE_BOUNDS_MARGIN = 100;

// src/game/entities/Projectile.ts
var Projectile = class _Projectile {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.damage = 0;
    this.isDestroyed = false;
    this.id = 0;
    this.velocityX = 0;
    this.velocityY = 0;
    this.speed = 0;
    this.maxDistance = 0;
    this.distanceTraveled = 0;
    this.bounceChance = 0;
    // Legacy
    this.bounceCount = 0;
    // Number of remaining bounces
    this.hitTargets = /* @__PURE__ */ new Set();
  }
  init(config) {
    this.id = Date.now() * PROJECTILE_ID_MULTIPLIER + Math.floor(Math.random() * PROJECTILE_ID_RANGE);
    this.x = config.x;
    this.y = config.y;
    this.speed = config.speed;
    this.maxDistance = config.range;
    this.damage = config.damage;
    this.bounceChance = config.bounceChance || 0;
    this.bounceCount = config.bounceCount || 0;
    const dx = config.targetX - config.x;
    const dy = config.targetY - config.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance === 0) {
      this.velocityX = 0;
      this.velocityY = 0;
    } else {
      const direction = normalizeVector(dx, dy);
      this.velocityX = direction.x * this.speed;
      this.velocityY = direction.y * this.speed;
    }
    this.isDestroyed = false;
    this.distanceTraveled = 0;
    this.hitTargets.clear();
  }
  reset() {
    this.x = 0;
    this.y = 0;
    this.velocityX = 0;
    this.velocityY = 0;
    this.damage = 0;
    this.speed = 0;
    this.maxDistance = 0;
    this.distanceTraveled = 0;
    this.bounceChance = 0;
    this.bounceCount = 0;
    this.isDestroyed = false;
    this.hitTargets.clear();
  }
  update(deltaTime, _targets) {
    if (this.isDestroyed) return;
    const moveDistance = this.speed * deltaTime;
    this.x += this.velocityX * deltaTime;
    this.y += this.velocityY * deltaTime;
    this.distanceTraveled += moveDistance;
    if (this.distanceTraveled >= this.maxDistance) {
      this.destroy();
    }
    if (this.x < -PROJECTILE_BOUNDS_MARGIN || this.x > GAME_SIZE + PROJECTILE_BOUNDS_MARGIN || this.y < -PROJECTILE_BOUNDS_MARGIN || this.y > GAME_SIZE + PROJECTILE_BOUNDS_MARGIN) {
      this.destroy();
    }
  }
  checkCollision(target) {
    if (this.isDestroyed) {
      return false;
    }
    if (target.isDead || !target.isActive || this.hitTargets.has(target)) {
      return false;
    }
    const dx = this.x - target.x;
    const dy = this.y - target.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const combinedRadius = target.getRadius() + 5;
    return distance < combinedRadius;
  }
  onHit(target, allTargets) {
    this.hitTargets.add(target);
    if (this.bounceCount > 0) {
      const nearbyTargets = allTargets.filter(
        (t) => t !== target && !t.isDead && t.isActive && !this.hitTargets.has(t)
      );
      if (nearbyTargets.length > 0) {
        let closestTarget = null;
        let closestDistance = 150;
        for (const nearby of nearbyTargets) {
          const dx = nearby.x - this.x;
          const dy = nearby.y - this.y;
          const distance = Math.sqrt(dx * dx + dy * dy);
          if (distance < closestDistance) {
            closestDistance = distance;
            closestTarget = nearby;
          }
        }
        if (closestTarget) {
          const chainProjectile = new _Projectile();
          chainProjectile.init({
            x: this.x,
            y: this.y,
            targetX: closestTarget.x,
            targetY: closestTarget.y,
            speed: this.speed,
            range: 150,
            // Chain range
            damage: Math.floor(this.damage * 0.8),
            // 80% damage on chain
            bounceCount: this.bounceCount - 1
            // One less bounce
          });
          chainProjectile.hitTargets = new Set(this.hitTargets);
          typedGameEvents.emit(GameEvents.ProjectileSpawned, chainProjectile);
        }
      }
    }
    this.destroy();
  }
  destroy() {
    this.isDestroyed = true;
  }
};

// src/game/utils/typeGuards.ts
function isEnemy(obj) {
  return obj instanceof Enemy;
}

// src/game/systems/CombatSystem.ts
var CombatSystem = class {
  constructor(tower) {
    this.fireTimer = 0;
    this.projectilePool = [];
    this.tower = tower;
    for (let i = 0; i < PROJECTILE_POOL_SIZE; i++) {
      this.projectilePool.push(new Projectile());
    }
  }
  update(deltaTime, enemies, projectiles) {
    this.fireTimer += deltaTime;
    const fireInterval = 1 / this.tower.stats.fireRate;
    if (this.fireTimer >= fireInterval) {
      const target = this.tower.findNearestTarget(enemies);
      if (target && isEnemy(target)) {
        this.fireAtTarget(target, projectiles);
        this.fireTimer = 0;
      }
    }
  }
  fireAtTarget(target, projectiles) {
    const dx = target.x - this.tower.x;
    const dy = target.y - this.tower.y;
    const angle = Math.atan2(dy, dx);
    const extraProjectiles = this.tower.stats.multiShotCount || 0;
    const totalProjectiles = 1 + extraProjectiles;
    typedGameEvents.emit(GameEvents.TowerShoot, {
      x: this.tower.x,
      y: this.tower.y,
      angle,
      isMultiShot: extraProjectiles > 0
    });
    for (let i = 0; i < totalProjectiles; i++) {
      const spreadAngle = extraProjectiles > 0 ? (i - extraProjectiles / 2) * MULTI_SHOT_SPREAD_ANGLE : 0;
      const projectileAngle = angle + spreadAngle;
      const distance = Math.sqrt(dx * dx + dy * dy);
      const targetX = this.tower.x + Math.cos(projectileAngle) * distance;
      const targetY = this.tower.y + Math.sin(projectileAngle) * distance;
      const projectile = this.createProjectileWithTarget(targetX, targetY);
      if (projectile) {
        projectiles.push(projectile);
        typedGameEvents.emit(GameEvents.ProjectileSpawned, projectile);
      }
    }
  }
  createProjectile(target) {
    const projectile = this.getProjectileFromPool();
    if (!projectile) return null;
    projectile.init({
      x: this.tower.x,
      y: this.tower.y,
      targetX: target.x,
      targetY: target.y,
      speed: this.tower.stats.projectileSpeed,
      range: this.tower.stats.range,
      damage: this.tower.stats.damage,
      bounceCount: this.tower.stats.bounceCount || 0
    });
    return projectile;
  }
  createProjectileWithTarget(targetX, targetY) {
    const projectile = this.getProjectileFromPool();
    if (!projectile) return null;
    projectile.init({
      x: this.tower.x,
      y: this.tower.y,
      targetX,
      targetY,
      speed: this.tower.stats.projectileSpeed,
      range: this.tower.stats.range,
      damage: this.tower.stats.damage,
      bounceCount: this.tower.stats.bounceCount || 0
    });
    return projectile;
  }
  getProjectileFromPool() {
    const projectile = this.projectilePool.pop();
    if (projectile) {
      return projectile;
    }
    return new Projectile();
  }
  releaseProjectile(projectile) {
    projectile.reset();
    this.projectilePool.push(projectile);
  }
};

// src/game/utils/upgrades.ts
function calculateUpgradeCost(baseCost, level, scaling = 1.5) {
  return Math.floor(baseCost * Math.pow(scaling, level));
}
function applyUpgradeMultiplier(baseValue, upgradeLevel, multiplierPerLevel) {
  return baseValue + upgradeLevel * multiplierPerLevel;
}

// src/game/systems/UpgradeSystem.ts
var UpgradeSystem = class {
  constructor(gameState, baseTowerStats) {
    this.upgradeLevels = {
      damage: 0,
      fireRate: 0,
      maxHealth: 0,
      healthRegen: 0,
      range: 0,
      goldPerRound: 0,
      interest: 0
    };
    this.miniUpgradeLevels = {
      quickShot: 0,
      sharpAmmo: 0,
      bandages: 0
    };
    this.baseCosts = {
      damage: 20,
      fireRate: 40,
      maxHealth: 30,
      healthRegen: 60,
      range: 35,
      goldPerRound: 40,
      // Reduced from 50
      interest: 80
      // Reduced from 100
    };
    this.miniUpgradeCosts = {
      quickShot: 10,
      sharpAmmo: 15,
      bandages: 12
    };
    this.costScaling = {
      damage: UPGRADE_SCALING.DEFAULT,
      fireRate: UPGRADE_SCALING.DEFAULT,
      maxHealth: UPGRADE_SCALING.DEFAULT,
      healthRegen: UPGRADE_SCALING.VERY_EXPENSIVE,
      range: UPGRADE_SCALING.DEFAULT,
      goldPerRound: 1.6,
      // Slightly higher than default
      interest: UPGRADE_SCALING.EXPENSIVE
    };
    this.gameState = gameState;
    this.baseTowerStats = { ...baseTowerStats };
  }
  getUpgradeCost(type) {
    const level = this.upgradeLevels[type];
    const baseCost = this.baseCosts[type];
    const scaling = this.costScaling[type];
    return calculateUpgradeCost(baseCost, level, scaling);
  }
  canAffordUpgrade(type) {
    return this.gameState.gold >= this.getUpgradeCost(type);
  }
  purchaseUpgrade(type) {
    const cost = this.getUpgradeCost(type);
    if (!this.canAffordUpgrade(type)) {
      return false;
    }
    this.gameState.gold -= cost;
    this.upgradeLevels[type]++;
    switch (type) {
      case "damage":
        break;
      case "fireRate":
        break;
      case "maxHealth":
        this.gameState.maxHealth += UPGRADE_VALUES.HEALTH;
        this.gameState.health += UPGRADE_VALUES.HEALTH;
        break;
      case "healthRegen":
        break;
      case "range":
        break;
      case "goldPerRound":
        break;
      case "interest":
        break;
    }
    return true;
  }
  getHealthRegenRate() {
    return this.upgradeLevels.healthRegen * UPGRADE_VALUES.HEALTH_REGEN;
  }
  getUpgradeLevels() {
    return { ...this.upgradeLevels };
  }
  // Mini-upgrade methods
  getMiniUpgradeCost(type) {
    const level = this.miniUpgradeLevels[type];
    const baseCost = this.miniUpgradeCosts[type];
    return calculateUpgradeCost(baseCost, level, UPGRADE_SCALING.MINI);
  }
  canAffordMiniUpgrade(type) {
    return this.gameState.gold >= this.getMiniUpgradeCost(type);
  }
  purchaseMiniUpgrade(type) {
    const cost = this.getMiniUpgradeCost(type);
    if (!this.canAffordMiniUpgrade(type)) {
      return false;
    }
    this.gameState.gold -= cost;
    this.miniUpgradeLevels[type]++;
    switch (type) {
      case "quickShot":
        break;
      case "sharpAmmo":
        break;
      case "bandages":
        this.gameState.maxHealth += 10;
        this.gameState.health += 10;
        break;
    }
    return true;
  }
  getMiniUpgradeLevels() {
    return { ...this.miniUpgradeLevels };
  }
  // Apply all mini-upgrade bonuses to base stats
  applyMiniUpgradeBonuses() {
  }
  getCurrentTowerStats() {
    const stats = { ...this.baseTowerStats };
    stats.damage = applyUpgradeMultiplier(stats.damage, this.upgradeLevels.damage, UPGRADE_VALUES.DAMAGE);
    stats.fireRate = applyUpgradeMultiplier(stats.fireRate, this.upgradeLevels.fireRate, UPGRADE_VALUES.FIRE_RATE);
    stats.range = applyUpgradeMultiplier(stats.range, this.upgradeLevels.range, UPGRADE_VALUES.RANGE);
    stats.damage = applyUpgradeMultiplier(stats.damage, this.miniUpgradeLevels.sharpAmmo, MINI_UPGRADE_VALUES.SHARP_AMMO);
    stats.fireRate = applyUpgradeMultiplier(stats.fireRate, this.miniUpgradeLevels.quickShot, MINI_UPGRADE_VALUES.QUICK_SHOT);
    return stats;
  }
};

// src/game/systems/PermanentUpgradeSystem.ts
var PermanentUpgradeSystem = class {
  constructor() {
    this.upgradeInfo = {
      startingDamage: {
        name: "Starting Damage",
        description: "Increase tower starting damage",
        effect: "+5 damage per level",
        maxLevel: 10,
        baseCost: 10,
        costScaling: 1.8
      },
      startingFireRate: {
        name: "Starting Fire Rate",
        description: "Increase tower starting fire rate",
        effect: "+0.5 shots/s per level",
        maxLevel: 10,
        baseCost: 10,
        costScaling: 1.8
      },
      startingHealth: {
        name: "Starting Health",
        description: "Increase starting health",
        effect: "+25 HP per level",
        maxLevel: 10,
        baseCost: 8,
        costScaling: 1.8
      },
      goldMultiplier: {
        name: "Gold Multiplier",
        description: "Increase gold earned from enemies",
        effect: "+10% gold per level",
        maxLevel: 5,
        baseCost: 20,
        costScaling: 2
      },
      essenceGain: {
        name: "Essence Gain",
        description: "Increase essence earned on game over",
        effect: "+10% essence per level",
        maxLevel: 5,
        baseCost: 30,
        costScaling: 2
      },
      multiShot: {
        name: "Multi-shot",
        description: "Fire additional projectiles with each shot",
        effect: "+1 projectile per level",
        maxLevel: 5,
        baseCost: 20,
        costScaling: 2.2
      },
      bounce: {
        name: "Chain Lightning",
        description: "Projectiles chain to additional enemies",
        effect: "+1 chain per level",
        maxLevel: 5,
        baseCost: 25,
        costScaling: 2.2
      }
    };
    this.upgradesByCategory = {
      offensive: ["startingDamage", "startingFireRate", "multiShot", "bounce"],
      defensive: ["startingHealth"],
      economic: ["goldMultiplier", "essenceGain"]
    };
  }
  /**
   * Get upgrade info for a specific type
   */
  getUpgradeInfo(type) {
    return this.upgradeInfo[type];
  }
  /**
   * Get all upgrade info
   */
  getAllUpgradeInfo() {
    return this.upgradeInfo;
  }
  /**
   * Get upgrades by category
   */
  getUpgradesByCategory(category) {
    return this.upgradesByCategory[category] || [];
  }
  /**
   * Get all categories
   */
  getCategories() {
    return Object.keys(this.upgradesByCategory);
  }
  /**
   * Get the cost for a specific upgrade level
   */
  getUpgradeCost(type, currentLevel) {
    const info = this.upgradeInfo[type];
    const level = type === "goldMultiplier" || type === "essenceGain" ? currentLevel - 1 : currentLevel;
    if (level >= info.maxLevel) return -1;
    return Math.floor(info.baseCost * Math.pow(info.costScaling, level));
  }
  /**
   * Check if an upgrade is at max level
   */
  isMaxLevel(type, permanentUpgrades) {
    const info = this.upgradeInfo[type];
    const currentLevel = type === "goldMultiplier" || type === "essenceGain" ? permanentUpgrades[type] - 1 : permanentUpgrades[type];
    return currentLevel >= info.maxLevel;
  }
  /**
   * Get the display level for an upgrade (handles multipliers)
   */
  getCurrentLevel(type, permanentUpgrades) {
    if (type === "goldMultiplier" || type === "essenceGain") {
      return Math.round((permanentUpgrades[type] - 1) * 10) / 10;
    }
    return permanentUpgrades[type];
  }
  /**
   * Apply permanent upgrades to initial game values
   */
  applyPermanentUpgrades(baseDamage, baseFireRate, baseHealth, permanentUpgrades) {
    return {
      damage: baseDamage + permanentUpgrades.startingDamage * 5,
      fireRate: baseFireRate + permanentUpgrades.startingFireRate * 0.5,
      health: baseHealth + permanentUpgrades.startingHealth * 25,
      multiShotCount: permanentUpgrades.multiShot,
      // Number of extra projectiles
      bounceCount: permanentUpgrades.bounce
      // Number of chain bounces
    };
  }
};
var permanentUpgradeSystem = new PermanentUpgradeSystem();

// src/game/systems/TemporaryEffects.ts
var TemporaryEffects = class {
  constructor() {
    this.effects = /* @__PURE__ */ new Map();
  }
  /**
   * Start a temporary effect
   */
  startEffect(key, originalValue, newValue, duration, onExpire) {
    this.effects.set(key, {
      originalValue,
      currentValue: newValue,
      duration,
      onExpire
    });
  }
  /**
   * Update all effects and handle expiration
   */
  update(deltaTime) {
    const expiredEffects = [];
    for (const [key, effect] of this.effects) {
      effect.duration -= deltaTime;
      if (effect.duration <= 0) {
        expiredEffects.push(key);
        if (effect.onExpire) {
          effect.onExpire();
        }
      }
    }
    expiredEffects.forEach((key) => this.effects.delete(key));
  }
  /**
   * Get the original value before the effect
   */
  getOriginalValue(key) {
    return this.effects.get(key)?.originalValue;
  }
  /**
   * Get the current effect value
   */
  getCurrentValue(key) {
    return this.effects.get(key)?.currentValue;
  }
  /**
   * Check if an effect is active
   */
  hasEffect(key) {
    return this.effects.has(key);
  }
  /**
   * Get remaining duration of an effect
   */
  getRemainingDuration(key) {
    const effect = this.effects.get(key);
    return effect ? Math.max(0, effect.duration) : 0;
  }
  /**
   * End an effect immediately
   */
  endEffect(key) {
    const effect = this.effects.get(key);
    if (effect && effect.onExpire) {
      effect.onExpire();
    }
    this.effects.delete(key);
  }
  /**
   * Clear all effects
   */
  clear() {
    for (const effect of this.effects.values()) {
      if (effect.onExpire) {
        effect.onExpire();
      }
    }
    this.effects.clear();
  }
};

// src/game/core/GameCore.ts
var GameCore = class {
  constructor(permanentUpgrades) {
    this.projectiles = [];
    // Event handlers
    this.eventHandlers = {
      enemyKilled: null,
      towerDamaged: null,
      waveCompleted: null,
      projectileSpawned: null
    };
    this.permanentUpgrades = permanentUpgrades || {
      startingDamage: 0,
      startingFireRate: 0,
      startingHealth: 0,
      goldMultiplier: 1,
      essenceGain: 1,
      multiShot: 0,
      bounce: 0
    };
    this.permanentUpgradeSystem = new PermanentUpgradeSystem();
    const towerStats = this.getInitialTowerStats();
    this.tower = new Tower(GAME_CENTER, GAME_CENTER, towerStats);
    const upgradedStats = this.permanentUpgradeSystem.applyPermanentUpgrades(
      10,
      // base damage (not used here)
      2,
      // base fire rate (not used here)
      DEFAULT_HEALTH,
      this.permanentUpgrades
    );
    const baseHealth = upgradedStats.health;
    this.gameState = {
      // Core state
      health: baseHealth,
      maxHealth: baseHealth,
      gold: STARTING_GOLD,
      score: 0,
      wave: 1,
      survivalTime: 0,
      isPaused: false,
      isGameOver: false,
      speedMultiplier: 1,
      // Tower state
      towerStats: { ...towerStats },
      upgradeLevels: {
        damage: 0,
        fireRate: 0,
        maxHealth: 0,
        healthRegen: 0,
        range: 0,
        goldPerRound: 0,
        interest: 0
      },
      // Ability state
      speedBoostActive: false,
      speedBoostCooldown: 0,
      speedBoostDuration: 0,
      // Kill streak state
      killStreak: 0,
      killStreakTimer: 0,
      killStreakActive: false,
      // Wave tracking state
      waveStartHealth: baseHealth,
      perfectWaveStreak: 0,
      enemyCount: 0,
      waveState: {
        currentWave: 1,
        isWaveActive: false,
        enemiesRemaining: {},
        totalEnemiesRemaining: 0,
        nextWaveTimer: 0,
        composition: {
          enemies: []
        }
      },
      // Economic state
      goldPerRound: 0,
      interestRate: 0,
      healthRegen: 0
    };
    this.waveSystem = new WaveSystem();
    this.combatSystem = new CombatSystem(this.tower);
    this.upgradeSystem = new UpgradeSystem(this.gameState, towerStats);
    this.temporaryEffects = new TemporaryEffects();
    this.setupEventListeners();
  }
  getInitialTowerStats() {
    const baseStats = {
      damage: 10,
      fireRate: 2,
      range: 200,
      projectileSpeed: 300
    };
    const upgradedStats = this.permanentUpgradeSystem.applyPermanentUpgrades(
      baseStats.damage,
      baseStats.fireRate,
      DEFAULT_HEALTH,
      this.permanentUpgrades
    );
    return {
      damage: upgradedStats.damage,
      fireRate: upgradedStats.fireRate,
      range: baseStats.range,
      projectileSpeed: baseStats.projectileSpeed,
      multiShotCount: upgradedStats.multiShotCount,
      bounceCount: upgradedStats.bounceCount
    };
  }
  setupEventListeners() {
    this.eventHandlers.enemyKilled = (data) => {
      const { enemy } = data;
      const goldEarned = Math.floor(enemy.reward * this.permanentUpgrades.goldMultiplier);
      this.gameState.gold += goldEarned;
      this.gameState.score += enemy.reward;
      this.updateKillStreak();
      this.onEnemyKilled(data, goldEarned);
    };
    this.eventHandlers.towerDamaged = (data) => {
      this.gameState.health -= data.damage;
      this.onTowerDamaged(data);
      if (this.gameState.health <= 0) {
        this.gameOver();
      }
    };
    this.eventHandlers.waveCompleted = (data) => {
      let finalBonusGold = data.bonusGold;
      if (this.gameState.health === this.gameState.waveStartHealth) {
        this.gameState.perfectWaveStreak = (this.gameState.perfectWaveStreak || 0) + 1;
        finalBonusGold = Math.floor(data.bonusGold * PERFECT_WAVE_BONUS_MULTIPLIER);
      } else {
        this.gameState.perfectWaveStreak = 0;
      }
      const goldPerRoundBonus = this.gameState.goldPerRound || 0;
      finalBonusGold += goldPerRoundBonus;
      if (this.gameState.interestRate > 0) {
        const interestGain = Math.floor(this.gameState.gold * this.gameState.interestRate);
        if (interestGain > 0) {
          finalBonusGold += interestGain;
        }
      }
      this.gameState.gold += finalBonusGold;
      this.gameState.waveStartHealth = this.gameState.health;
    };
    this.eventHandlers.projectileSpawned = (projectile) => {
      this.projectiles.push(projectile);
    };
    typedGameEvents.on(GameEvents.EnemyKilled, this.eventHandlers.enemyKilled);
    typedGameEvents.on(GameEvents.TowerDamaged, this.eventHandlers.towerDamaged);
    typedGameEvents.on(GameEvents.WaveCompleted, this.eventHandlers.waveCompleted);
    typedGameEvents.on(GameEvents.ProjectileSpawned, this.eventHandlers.projectileSpawned);
  }
  // Hook methods for subclasses to override
  onEnemyKilled(_data, _goldEarned) {
  }
  onTowerDamaged(_data) {
  }
  onDamageDealt(_damage, _enemy) {
  }
  update(deltaTime) {
    if (this.gameState.isGameOver || this.gameState.isPaused) return;
    const adjustedDeltaTime = deltaTime * (this.gameState.speedMultiplier || 1);
    this.gameState.survivalTime += adjustedDeltaTime;
    this.temporaryEffects.update(adjustedDeltaTime);
    this.updateSpeedBoost(adjustedDeltaTime);
    this.updateKillStreakTimer(adjustedDeltaTime);
    const regenRate = this.upgradeSystem.getHealthRegenRate();
    if (regenRate > 0 && this.gameState.health < this.gameState.maxHealth) {
      this.gameState.health = Math.min(
        this.gameState.maxHealth,
        this.gameState.health + regenRate * adjustedDeltaTime
      );
    }
    this.waveSystem.update(adjustedDeltaTime);
    const enemies = this.waveSystem.getActiveEnemies();
    this.combatSystem.update(adjustedDeltaTime, enemies, this.projectiles);
    this.projectiles.forEach((p) => {
      if (!p.isDestroyed) {
        p.update(adjustedDeltaTime, enemies);
      }
    });
    this.checkCollisions(enemies);
    const activeProjectiles = [];
    const seenIds = /* @__PURE__ */ new Set();
    const duplicateIds = /* @__PURE__ */ new Set();
    this.projectiles.forEach((p) => {
      if (seenIds.has(p.id)) {
        duplicateIds.add(p.id);
        return;
      }
      seenIds.add(p.id);
      if (p.isDestroyed) {
        this.combatSystem.releaseProjectile(p);
      } else {
        activeProjectiles.push(p);
      }
    });
    this.projectiles = activeProjectiles;
    this.gameState.wave = this.waveSystem.getCurrentWave();
  }
  checkCollisions(enemies) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const projectile = this.projectiles[i];
      if (projectile.isDestroyed) {
        continue;
      }
      for (const enemy of enemies) {
        if (projectile.checkCollision(enemy)) {
          enemy.takeDamage(projectile.damage);
          this.onDamageDealt(projectile.damage, enemy);
          projectile.onHit(enemy, enemies);
          break;
        }
      }
    }
    for (const enemy of enemies) {
      if (!enemy.isDead && enemy.isActive && enemy.checkTowerCollision(this.tower)) {
        typedGameEvents.emit(GameEvents.TowerDamaged, {
          damage: enemy.damage,
          enemyType: enemy.type
        });
        enemy.takeDamage(enemy.health);
      }
    }
  }
  gameOver() {
    if (this.gameState.isGameOver) return;
    this.gameState.isGameOver = true;
    this.gameState.health = 0;
    const essence = Math.floor(this.gameState.score * ESSENCE_CONVERSION_RATE * this.permanentUpgrades.essenceGain);
    this.waveSystem.reset();
    this.projectiles = [];
    if (this.onGameOver) {
      this.onGameOver(this.gameState.score, essence);
    }
  }
  // Public API
  pause() {
    this.gameState.isPaused = true;
  }
  resume() {
    this.gameState.isPaused = false;
  }
  toggleSpeed() {
    this.gameState.speedMultiplier = this.gameState.speedMultiplier === 1 ? 2 : 1;
  }
  getState() {
    const waveState = this.waveSystem.getWaveState();
    return {
      ...this.gameState,
      enemyCount: this.waveSystem.getActiveEnemies().length,
      towerStats: { ...this.tower.stats },
      healthRegen: this.upgradeSystem.getHealthRegenRate(),
      upgradeLevels: this.upgradeSystem.getUpgradeLevels(),
      waveState: {
        currentWave: waveState.currentWave,
        isWaveActive: waveState.isWaveActive,
        enemiesRemaining: Object.fromEntries(waveState.enemiesRemaining),
        totalEnemiesRemaining: waveState.totalEnemiesRemaining,
        nextWaveTimer: waveState.nextWaveTimer,
        composition: waveState.composition
      }
    };
  }
  getUpgradeCost(type) {
    return this.upgradeSystem.getUpgradeCost(type);
  }
  canAffordUpgrade(type) {
    return this.upgradeSystem.canAffordUpgrade(type);
  }
  purchaseUpgrade(type) {
    const success = this.upgradeSystem.purchaseUpgrade(type);
    if (success) {
      const upgradedStats = this.upgradeSystem.getCurrentTowerStats();
      this.tower.updateStats(upgradedStats);
      if (type === "goldPerRound") {
        const level = this.upgradeSystem.getUpgradeLevels().goldPerRound;
        this.gameState.goldPerRound = level * UPGRADE_VALUES.GOLD_PER_ROUND;
      } else if (type === "interest") {
        const level = this.upgradeSystem.getUpgradeLevels().interest;
        this.gameState.interestRate = level * UPGRADE_VALUES.INTEREST_RATE;
      }
    }
    return success;
  }
  applyPermanentUpgrade(type, newUpgrades) {
    const oldUpgrades = this.permanentUpgrades;
    this.permanentUpgrades = newUpgrades;
    switch (type) {
      case "startingDamage":
        const damageIncrease = (newUpgrades.startingDamage - oldUpgrades.startingDamage) * 5;
        this.tower.stats.damage += damageIncrease;
        this.gameState.towerStats.damage += damageIncrease;
        break;
      case "startingFireRate":
        const fireRateIncrease = (newUpgrades.startingFireRate - oldUpgrades.startingFireRate) * 0.5;
        this.tower.stats.fireRate += fireRateIncrease;
        this.gameState.towerStats.fireRate += fireRateIncrease;
        break;
      case "startingHealth":
        const healthIncrease = (newUpgrades.startingHealth - oldUpgrades.startingHealth) * 25;
        this.gameState.maxHealth += healthIncrease;
        this.gameState.health += healthIncrease;
        break;
      case "goldMultiplier":
        break;
      case "essenceGain":
        break;
      case "multiShot":
        this.tower.stats.multiShotCount = newUpgrades.multiShot;
        this.gameState.towerStats.multiShotCount = newUpgrades.multiShot;
        break;
      case "bounce":
        this.tower.stats.bounceCount = newUpgrades.bounce;
        this.gameState.towerStats.bounceCount = newUpgrades.bounce;
        break;
    }
  }
  isGameOver() {
    return this.gameState.isGameOver;
  }
  getActiveEnemies() {
    return this.waveSystem.getActiveEnemies();
  }
  getTower() {
    return this.tower;
  }
  getProjectiles() {
    return this.projectiles;
  }
  // Ability methods
  updateSpeedBoost(deltaTime) {
    if (this.gameState.speedBoostCooldown > 0) {
      this.gameState.speedBoostCooldown -= deltaTime;
    }
    if (this.gameState.speedBoostActive && this.gameState.speedBoostDuration > 0) {
      this.gameState.speedBoostDuration -= deltaTime;
      if (this.gameState.speedBoostDuration <= 0) {
        this.deactivateSpeedBoost();
      }
    }
  }
  activateSpeedBoost() {
    if (this.gameState.speedBoostCooldown > 0 || this.gameState.speedBoostActive) {
      return false;
    }
    this.gameState.speedBoostActive = true;
    this.gameState.speedBoostDuration = SPEED_BOOST_DURATION;
    this.gameState.speedBoostCooldown = SPEED_BOOST_COOLDOWN;
    const originalFireRate = this.tower.stats.fireRate;
    const boostedFireRate = originalFireRate * SPEED_BOOST_MULTIPLIER;
    this.tower.stats.fireRate = boostedFireRate;
    this.temporaryEffects.startEffect(
      "speedBoost",
      originalFireRate,
      boostedFireRate,
      SPEED_BOOST_DURATION,
      () => {
        this.tower.stats.fireRate = originalFireRate;
        this.gameState.speedBoostActive = false;
        this.gameState.speedBoostDuration = 0;
      }
    );
    return true;
  }
  deactivateSpeedBoost() {
    const originalFireRate = this.temporaryEffects.getOriginalValue("speedBoost");
    if (originalFireRate !== void 0) {
      this.tower.stats.fireRate = originalFireRate;
    }
    this.gameState.speedBoostActive = false;
    this.gameState.speedBoostDuration = 0;
    this.temporaryEffects.endEffect("speedBoost");
  }
  // Kill streak methods
  updateKillStreak() {
    this.gameState.killStreak = (this.gameState.killStreak || 0) + 1;
    this.gameState.killStreakTimer = KILL_STREAK_TIME_WINDOW;
    if (this.gameState.killStreak >= KILL_STREAK_THRESHOLD && !this.gameState.killStreakActive) {
      this.activateKillStreak();
    }
  }
  updateKillStreakTimer(deltaTime) {
    if (this.gameState.killStreakTimer > 0) {
      this.gameState.killStreakTimer -= deltaTime;
      if (this.gameState.killStreakTimer <= 0) {
        this.gameState.killStreak = 0;
      }
    }
  }
  activateKillStreak() {
    this.gameState.killStreakActive = true;
    const originalDamage = this.tower.stats.damage;
    const boostedDamage = originalDamage * KILL_STREAK_DAMAGE_BONUS;
    this.tower.stats.damage = boostedDamage;
    this.temporaryEffects.startEffect(
      "killStreak",
      originalDamage,
      boostedDamage,
      KILL_STREAK_DURATION,
      () => {
        this.tower.stats.damage = originalDamage;
        this.gameState.killStreakActive = false;
        this.gameState.killStreak = 0;
      }
    );
  }
  deactivateKillStreak() {
    const originalDamage = this.temporaryEffects.getOriginalValue("killStreak");
    if (originalDamage !== void 0) {
      this.tower.stats.damage = originalDamage;
    }
    this.gameState.killStreakActive = false;
    this.gameState.killStreak = 0;
    this.temporaryEffects.endEffect("killStreak");
  }
  // Interest is now calculated per round in the wave completed handler
  // This method is no longer needed
  destroy() {
    if (this.eventHandlers.enemyKilled) {
      typedGameEvents.off(GameEvents.EnemyKilled, this.eventHandlers.enemyKilled);
    }
    if (this.eventHandlers.towerDamaged) {
      typedGameEvents.off(GameEvents.TowerDamaged, this.eventHandlers.towerDamaged);
    }
    if (this.eventHandlers.waveCompleted) {
      typedGameEvents.off(GameEvents.WaveCompleted, this.eventHandlers.waveCompleted);
    }
    if (this.eventHandlers.projectileSpawned) {
      typedGameEvents.off(GameEvents.ProjectileSpawned, this.eventHandlers.projectileSpawned);
    }
    if (this.temporaryEffects) {
      this.temporaryEffects.clear();
    }
    if (this.waveSystem) {
      this.waveSystem.reset();
    }
    this.projectiles = [];
  }
};

// src/simulator/HeadlessGame.ts
var HeadlessGame = class extends GameCore {
  constructor(permanentUpgrades) {
    super(permanentUpgrades);
    this.metrics = {
      finalWave: 0,
      survivalTime: 0,
      totalGoldEarned: 0,
      totalGoldSpent: 0,
      goldEfficiency: 0,
      totalEnemiesKilled: 0,
      enemiesKilledByType: {},
      damageDealtTotal: 0,
      damageTakenTotal: 0,
      damageTakenByType: {},
      essenceEarned: 0,
      upgradePurchases: [],
      maxHealth: this.gameState.maxHealth,
      finalStats: {
        damage: this.tower.stats.damage,
        fireRate: this.tower.stats.fireRate,
        range: this.tower.stats.range,
        health: this.gameState.maxHealth,
        healthRegen: 0
      }
    };
  }
  onEnemyKilled(data, goldEarned) {
    const { enemy } = data;
    this.metrics.totalGoldEarned += goldEarned;
    this.metrics.totalEnemiesKilled++;
    this.metrics.enemiesKilledByType[enemy.type] = (this.metrics.enemiesKilledByType[enemy.type] || 0) + 1;
  }
  onTowerDamaged(data) {
    this.metrics.damageTakenTotal += data.damage;
    const dataWithType = data;
    if (dataWithType.enemyType) {
      const enemyType = dataWithType.enemyType;
      this.metrics.damageTakenByType[enemyType] = (this.metrics.damageTakenByType[enemyType] || 0) + data.damage;
    }
  }
  onDamageDealt(damage, _enemy) {
    this.metrics.damageDealtTotal += damage;
  }
  update(deltaTime) {
    super.update(deltaTime);
    this.metrics.survivalTime = this.gameState.survivalTime;
    this.metrics.finalWave = this.gameState.wave;
  }
  gameOver() {
    super.gameOver();
    const essence = Math.floor(this.gameState.score * ESSENCE_CONVERSION_RATE * this.permanentUpgrades.essenceGain);
    this.metrics.essenceEarned = essence;
    this.metrics.goldEfficiency = this.metrics.totalGoldSpent > 0 ? this.metrics.totalGoldEarned / this.metrics.totalGoldSpent : 0;
    this.metrics.finalStats = {
      damage: this.tower.stats.damage,
      fireRate: this.tower.stats.fireRate,
      range: this.tower.stats.range,
      health: this.gameState.maxHealth,
      healthRegen: this.upgradeSystem.getHealthRegenRate()
    };
    this.metrics.deathCause = "Tower destroyed";
    this.metrics.deathTime = this.gameState.survivalTime;
  }
  purchaseUpgrade(type) {
    const cost = this.upgradeSystem.getUpgradeCost(type);
    const success = super.purchaseUpgrade(type);
    if (success) {
      this.metrics.totalGoldSpent += cost;
      this.metrics.upgradePurchases.push({
        time: this.gameState.survivalTime,
        upgrade: type,
        cost,
        level: this.gameState.upgradeLevels?.[type] || 1
      });
    }
    return success;
  }
  getUpgradeCosts() {
    return {
      damage: this.upgradeSystem.getUpgradeCost("damage"),
      fireRate: this.upgradeSystem.getUpgradeCost("fireRate"),
      maxHealth: this.upgradeSystem.getUpgradeCost("maxHealth"),
      healthRegen: this.upgradeSystem.getUpgradeCost("healthRegen"),
      range: this.upgradeSystem.getUpgradeCost("range"),
      goldPerRound: this.upgradeSystem.getUpgradeCost("goldPerRound"),
      interest: this.upgradeSystem.getUpgradeCost("interest")
    };
  }
};

// src/simulator/strategies.ts
var CheapestStrategy = class {
  constructor() {
    this.name = "Cheapest First";
  }
  update(gameState, upgradeCosts, _metrics) {
    const affordableUpgrades = Object.keys(upgradeCosts).filter((type) => gameState.gold >= upgradeCosts[type]).sort((a, b) => upgradeCosts[a] - upgradeCosts[b]);
    return affordableUpgrades[0] || null;
  }
};
var DamageFocusStrategy = class {
  constructor() {
    this.name = "Damage Focus";
  }
  update(gameState, upgradeCosts, _metrics) {
    const priorityOrder = ["damage", "fireRate", "range", "maxHealth", "healthRegen"];
    for (const upgrade of priorityOrder) {
      if (gameState.gold >= upgradeCosts[upgrade]) {
        return upgrade;
      }
    }
    return null;
  }
};
var BalancedStrategy = class {
  constructor() {
    this.name = "Balanced";
  }
  update(gameState, upgradeCosts, _metrics) {
    if (!gameState.upgradeLevels) return null;
    const affordableUpgrades = Object.keys(upgradeCosts).filter((type) => gameState.gold >= upgradeCosts[type]).sort((a, b) => (gameState.upgradeLevels[a] || 0) - (gameState.upgradeLevels[b] || 0));
    return affordableUpgrades[0] || null;
  }
};
var TankStrategy = class {
  constructor() {
    this.name = "Tank";
  }
  update(gameState, upgradeCosts, _metrics) {
    const priorityOrder = ["maxHealth", "healthRegen", "damage", "range", "fireRate"];
    for (const upgrade of priorityOrder) {
      if (gameState.gold >= upgradeCosts[upgrade]) {
        return upgrade;
      }
    }
    return null;
  }
};
var AdaptiveStrategy = class {
  constructor() {
    this.name = "Adaptive";
  }
  update(gameState, upgradeCosts, _metrics) {
    if (!gameState.upgradeLevels) return null;
    const healthPercent = gameState.health / gameState.maxHealth;
    if (healthPercent < 0.3) {
      if (gameState.gold >= upgradeCosts.maxHealth) return "maxHealth";
      if (gameState.gold >= upgradeCosts.healthRegen) return "healthRegen";
    }
    const damageLevel = gameState.upgradeLevels.damage || 0;
    const fireRateLevel = gameState.upgradeLevels.fireRate || 0;
    const effectiveDamageLevel = damageLevel + fireRateLevel * 0.5;
    if (effectiveDamageLevel < gameState.wave * 2) {
      if (gameState.gold >= upgradeCosts.damage) return "damage";
      if (gameState.gold >= upgradeCosts.fireRate) return "fireRate";
    }
    const affordableUpgrades = Object.keys(upgradeCosts).filter((type) => gameState.gold >= upgradeCosts[type]).sort((a, b) => (gameState.upgradeLevels[a] || 0) - (gameState.upgradeLevels[b] || 0));
    return affordableUpgrades[0] || null;
  }
};
var GreedyStrategy = class {
  constructor() {
    this.name = "Greedy";
    this.targetUpgrade = null;
  }
  update(gameState, upgradeCosts, _metrics) {
    if (!this.targetUpgrade || !gameState.upgradeLevels) {
      const upgrades = Object.keys(upgradeCosts).filter((type) => (gameState.upgradeLevels?.[type] || 0) < 10).sort((a, b) => upgradeCosts[b] - upgradeCosts[a]);
      this.targetUpgrade = upgrades[0] || null;
    }
    if (this.targetUpgrade && gameState.gold >= upgradeCosts[this.targetUpgrade]) {
      const purchased = this.targetUpgrade;
      this.targetUpgrade = null;
      return purchased;
    }
    return null;
  }
};
var EconomicStrategy = class {
  constructor() {
    this.name = "Economic Focus";
  }
  update(gameState, upgradeCosts, _metrics) {
    const levels = gameState.upgradeLevels || {
      damage: 0,
      fireRate: 0,
      maxHealth: 0,
      healthRegen: 0,
      range: 0,
      goldPerRound: 0,
      interest: 0
    };
    if (gameState.wave < 10) {
      const earlyPriority = ["interest", "goldPerRound", "damage", "maxHealth", "fireRate"];
      for (const upgrade of earlyPriority) {
        if (gameState.gold >= upgradeCosts[upgrade]) {
          if (upgrade === "interest" && levels.interest < 3 || upgrade === "goldPerRound" && levels.goldPerRound < 4 || upgrade !== "interest" && upgrade !== "goldPerRound") {
            return upgrade;
          }
        }
      }
    } else {
      const latePriority = ["damage", "maxHealth", "fireRate", "range", "goldPerRound", "interest", "healthRegen"];
      for (const upgrade of latePriority) {
        if (gameState.gold >= upgradeCosts[upgrade]) {
          return upgrade;
        }
      }
    }
    return null;
  }
};
var strategies = {
  cheapest: new CheapestStrategy(),
  damage: new DamageFocusStrategy(),
  balanced: new BalancedStrategy(),
  tank: new TankStrategy(),
  adaptive: new AdaptiveStrategy(),
  greedy: new GreedyStrategy(),
  economic: new EconomicStrategy()
};
export {
  DEFAULT_HEALTH,
  FPS,
  GameEvents,
  HeadlessGame,
  STARTING_GOLD,
  WAVE_COMPOSITIONS,
  typedGameEvents as gameEvents,
  strategies
};
