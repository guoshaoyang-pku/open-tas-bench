// src/config.ts
var gameConfig = {};
var levelDesigns = [];
var getInitialDevSettings = (config, difficulty) => {
  const alienConfig = config.aliens;
  return {
    isInvincible: false,
    forceNextLevel: "none",
    isSwarmPaused: false,
    isAlienShootingPaused: false,
    alienFormationSpeed: alienConfig.difficultySettings[difficulty].formationSpeed,
    alienDiveChance: alienConfig.difficultySettings[difficulty].diveChance,
    alienFireRate: alienConfig.difficultySettings[difficulty].fireRate,
    maxSimultaneousDiversNormal: alienConfig.diving.maxSimultaneousNormal,
    maxSimultaneousDiversChallenge: alienConfig.diving.maxSimultaneousChallenge,
    diveSpeedTargetedEasy: alienConfig.diving.speeds.targeted.easy,
    diveSpeedTargetedMedium: alienConfig.diving.speeds.targeted.medium,
    diveSpeedTargetedHard: alienConfig.diving.speeds.targeted.hard,
    diveSpeedArcadeEasy: alienConfig.diving.speeds.arcade.easy,
    diveSpeedArcadeMedium: alienConfig.diving.speeds.arcade.medium,
    diveSpeedArcadeHard: alienConfig.diving.speeds.arcade.hard,
    diveSpeedMaxBonus: alienConfig.diving.speedMaxBonus,
    arcadeDiveAmplitude: alienConfig.diving.arcadeParams.easy.amplitude,
    arcadeDiveFrequency: alienConfig.diving.arcadeParams.easy.frequency
  };
};
function getLevelDesign(level) {
  if (levelDesigns.length === 0) {
    return { level, type: "swarm", pattern: "standardGrid", hasSpecialCrate: false };
  }
  const design = levelDesigns[(level - 1) % levelDesigns.length];
  return { ...design, level };
}
function getMergedLevelSettings(level, difficulty) {
  const defaultSettings = getInitialDevSettings(gameConfig, difficulty);
  const design = getLevelDesign(level);
  return { ...defaultSettings, ...design.overrides || {} };
}

// engine/bossSystem.ts
function setupBossSystem(level) {
  const bossConfig = gameConfig.boss;
  const gameplayConfig = gameConfig.gameplay;
  const engineConfig = gameConfig.engine;
  const encounterCount = Math.floor(level / gameplayConfig.bossLevelInterval);
  const health = bossConfig.baseHealth + (encounterCount - 1) * bossConfig.healthScalingPerEncounter;
  return {
    id: `boss_${level}`,
    position: {
      x: engineConfig.gameWidth / 2 - bossConfig.size.width / 2,
      y: -bossConfig.size.height
    },
    size: { ...bossConfig.size },
    velocity: { x: 0, y: bossConfig.enterSpeed },
    health,
    maxHealth: health,
    phase: "entering",
    actionTimer: bossConfig.initialActionTimer,
    isHit: false,
    hitTimer: 0,
    defeatedPhase: "waiting",
    defeatedTimer: 0,
    isChargingDash: false,
    isDashing: false,
    dashChargeTimer: 0,
    dashDurationTimer: 0,
    dashCooldownTimer: bossConfig.dash.cooldown,
    sweepAngle: 0,
    sweepDirection: 1,
    sweepProjectileCount: 0
  };
}
function fireSweepingBarrage(state, delta) {
  const { boss } = state;
  if (!boss) return;
  const bossConfig = gameConfig.boss;
  const attackConfig = bossConfig.attacks.sweep;
  boss.actionTimer -= delta;
  if (boss.actionTimer <= 0) {
    boss.actionTimer = attackConfig.interval;
    const angle = boss.sweepAngle * (Math.PI / 180);
    const speed = gameConfig.bullets.player.speed * attackConfig.bulletSpeedMod;
    createBossBullet(state, { x: Math.sin(angle) * speed, y: Math.cos(angle) * speed });
    boss.sweepAngle += attackConfig.angleStep * boss.sweepDirection;
    if (boss.sweepAngle > attackConfig.maxAngle || boss.sweepAngle < -attackConfig.maxAngle) {
      boss.sweepDirection *= -1;
    }
  }
}
function firePredictiveVolley(state, delta) {
  const { boss, player } = state;
  if (!boss) return;
  const bossConfig = gameConfig.boss;
  const attackConfig = bossConfig.attacks.predictive;
  boss.actionTimer -= delta;
  if (boss.actionTimer <= 0) {
    boss.actionTimer = attackConfig.interval;
    const timeToImpact = (player.position.y - (boss.position.y + boss.size.height)) / (gameConfig.bullets.player.speed * attackConfig.bulletSpeedMod);
    const predictedPlayerX = player.position.x + player.velocity.x * timeToImpact;
    const targetPos = { x: predictedPlayerX + player.size.width / 2, y: player.position.y };
    boss.predictiveVolley = {
      shotsFired: 0,
      targetPos,
      cooldown: 0
    };
  }
  if (boss.predictiveVolley) {
    boss.predictiveVolley.cooldown -= delta;
    if (boss.predictiveVolley.cooldown <= 0) {
      const startPos = {
        x: boss.position.x + boss.size.width / 2,
        y: boss.position.y + boss.size.height
      };
      const dx = boss.predictiveVolley.targetPos.x - startPos.x;
      const dy = boss.predictiveVolley.targetPos.y - startPos.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const speed = gameConfig.bullets.player.speed * attackConfig.bulletSpeedMod;
      const velocity = dist > 0 ? { x: dx / dist * speed, y: dy / dist * speed } : { x: 0, y: speed };
      createBossBullet(state, velocity);
      boss.predictiveVolley.shotsFired++;
      boss.predictiveVolley.cooldown = attackConfig.shotDelay;
      if (boss.predictiveVolley.shotsFired >= attackConfig.volleySize) {
        boss.predictiveVolley = void 0;
      }
    }
  }
}
function fireTargetedVolley(state, delta) {
  const { boss, player } = state;
  if (!boss) return;
  const bossConfig = gameConfig.boss;
  const attackConfig = bossConfig.attacks.targeted;
  boss.actionTimer -= delta;
  if (boss.actionTimer <= 0) {
    boss.actionTimer = attackConfig.interval;
    const targetPos = { x: player.position.x + player.size.width / 2, y: player.position.y };
    boss.targetedVolley = {
      shotsFired: 0,
      targetPos,
      cooldown: 0
    };
  }
  if (boss.targetedVolley) {
    boss.targetedVolley.cooldown -= delta;
    if (boss.targetedVolley.cooldown <= 0) {
      const startPos = {
        x: boss.position.x + boss.size.width / 2,
        y: boss.position.y + boss.size.height
      };
      const dx = boss.targetedVolley.targetPos.x - startPos.x;
      const dy = boss.targetedVolley.targetPos.y - startPos.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const speed = gameConfig.bullets.player.speed * attackConfig.bulletSpeedMod;
      const velocity = dist > 0 ? { x: dx / dist * speed, y: dy / dist * speed } : { x: 0, y: speed };
      createBossBullet(state, velocity);
      boss.targetedVolley.shotsFired++;
      boss.targetedVolley.cooldown = attackConfig.shotDelay;
      if (boss.targetedVolley.shotsFired >= attackConfig.volleySize) {
        boss.targetedVolley = void 0;
      }
    }
  }
}
function spawnMinions(state, delta) {
  const { boss } = state;
  if (!boss) return;
  const minionConfig = gameConfig.boss.minions;
  boss.actionTimer -= delta;
  if (boss.actionTimer <= 0) {
    for (let i = 0; i < minionConfig.spawnCount; i++) {
      createBossMinion(state);
    }
    boss.actionTimer = minionConfig.spawnInterval;
  }
}
function updateBossSystem(state, delta, deltaMultiplier, particleSpawner) {
  const { boss, player, status } = state;
  if (!boss) return;
  if (status !== "bossBattle") {
    return;
  }
  const bossConfig = gameConfig.boss;
  const engineConfig = gameConfig.engine;
  const _gameplayConfig = gameConfig.gameplay;
  if (boss.defeatedPhase !== "waiting") {
    if (boss.defeatedPhase === "dying") {
      boss.defeatedTimer -= delta;
      if (boss.defeatedTimer > 0) {
        if (Math.random() < bossConfig.dyingParticleChance) {
          particleSpawner.requestBossHit(boss);
        }
      } else {
        particleSpawner.requestBossDefeat(boss);
        boss.finalExplosionTriggered = true;
        boss.defeatedPhase = "finished";
      }
    }
    return;
  }
  if (boss.isHit) {
    boss.hitTimer -= delta;
    if (boss.hitTimer <= 0) boss.isHit = false;
  }
  if (boss.health <= 0) {
    boss.defeatedPhase = "dying";
    boss.defeatedTimer = bossConfig.defeatedDurationDying;
    state.pools.aliens.getActiveObjects().forEach((a) => {
      if (a.type === "minion") state.pools.aliens.release(a);
    });
    state.pools.alienBullets.getActiveObjects().forEach((b) => {
      if (b.owner === "boss") state.pools.alienBullets.release(b);
    });
    return;
  }
  const healthRatio = boss.health / boss.maxHealth;
  let currentPhase;
  if (healthRatio > bossConfig.phase2HealthThreshold) currentPhase = "phase1";
  else if (healthRatio > bossConfig.phase3HealthThreshold) currentPhase = "phase2";
  else currentPhase = "phase3";
  switch (boss.phase) {
    case "entering":
      boss.position.y += bossConfig.enterSpeed * deltaMultiplier;
      if (boss.position.y >= bossConfig.enterY) {
        boss.position.y = bossConfig.enterY;
        boss.phase = currentPhase;
        boss.velocity.x = bossConfig.speed;
      }
      break;
    case "phase1":
    case "phase2":
    case "phase3":
      boss.position.x += boss.velocity.x * deltaMultiplier;
      if (boss.position.x <= 0 || boss.position.x + boss.size.width >= engineConfig.gameWidth) {
        boss.velocity.x *= -1;
      }
      boss.dashCooldownTimer -= delta;
      if (boss.dashCooldownTimer <= 0 && Math.random() < bossConfig.dash.chance) {
        boss.phase = "dashing";
        boss.isChargingDash = true;
        boss.dashChargeTimer = bossConfig.dash.chargeDuration;
        break;
      }
      if (boss.phase !== currentPhase) {
        boss.phase = currentPhase;
        boss.actionTimer = bossConfig.phaseTransitionPause;
      }
      switch (boss.phase) {
        case "phase1":
          fireSweepingBarrage(state, delta);
          break;
        case "phase2":
          firePredictiveVolley(state, delta);
          break;
        case "phase3":
          fireTargetedVolley(state, delta);
          spawnMinions(state, delta);
          break;
      }
      break;
    case "dashing":
      if (boss.isChargingDash) {
        boss.position.x += boss.velocity.x * deltaMultiplier;
        if (boss.position.x <= 0 || boss.position.x + boss.size.width >= engineConfig.gameWidth) {
          boss.velocity.x *= -1;
        }
        boss.dashChargeTimer -= delta;
        if (boss.dashChargeTimer <= 0) {
          boss.isChargingDash = false;
          boss.isDashing = true;
          const targetX = player.position.x + player.size.width / 2;
          const targetY2 = engineConfig.gameHeight;
          const dx = targetX - (boss.position.x + boss.size.width / 2);
          const dy2 = targetY2 - (boss.position.y + boss.size.height / 2);
          const dist = Math.sqrt(dx * dx + dy2 * dy2);
          const dashSpeed = bossConfig.speed * bossConfig.dash.speedMultiplier;
          boss.velocity = dist > 0 ? { x: dx / dist * dashSpeed, y: dy2 / dist * dashSpeed } : { x: 0, y: dashSpeed };
          boss.dashDurationTimer = bossConfig.dash.duration;
        }
      } else if (boss.isDashing) {
        boss.dashDurationTimer -= delta;
        boss.position.x += boss.velocity.x * deltaMultiplier;
        boss.position.y += boss.velocity.y * deltaMultiplier;
        if (boss.position.x < 0 || boss.position.x + boss.size.width > engineConfig.gameWidth || boss.position.y < 0 || boss.position.y + boss.size.height > engineConfig.gameHeight) {
          boss.dashDurationTimer = 0;
        }
        if (boss.dashDurationTimer <= 0) {
          boss.isDashing = false;
          boss.phase = "returning";
          boss.velocity.x = bossConfig.speed * (boss.position.x < engineConfig.gameWidth / 2 ? 1 : -1);
        }
      }
      break;
    case "returning":
      const targetY = bossConfig.enterY;
      boss.position.x += boss.velocity.x * deltaMultiplier;
      if (boss.position.x <= 0 || boss.position.x + boss.size.width >= engineConfig.gameWidth) {
        boss.velocity.x *= -1;
      }
      const dy = targetY - boss.position.y;
      const returnSpeed = bossConfig.speed * bossConfig.dash.speedMultiplier / bossConfig.returning.speedDivisor * deltaMultiplier;
      if (Math.abs(dy) < returnSpeed) {
        boss.position.y = targetY;
        boss.velocity.y = 0;
        boss.phase = currentPhase;
        boss.actionTimer = bossConfig.returning.cooldown;
        boss.dashCooldownTimer = bossConfig.dash.cooldown;
      } else {
        boss.position.y += Math.sign(dy) * returnSpeed;
      }
      break;
  }
}
function createBossMinion(state) {
  const { boss, pools } = state;
  if (!boss) return;
  const alien = pools.aliens.get();
  if (!alien) return;
  const alienConfig = gameConfig.aliens;
  const minionConfig = gameConfig.boss.minions;
  alien.position = {
    x: boss.position.x + Math.random() * boss.size.width,
    y: boss.position.y + boss.size.height
  };
  alien.size = {
    width: alienConfig.size.width * minionConfig.scale,
    height: alienConfig.size.height * minionConfig.scale
  };
  alien.velocity = { x: 0, y: minionConfig.driftSpeed };
  alien.type = "minion";
  alien.health = 1;
  alien.status = "alive";
  alien.initialFormationPosition = { x: 0, y: 0 };
  alien.isReturning = false;
  alien.diveParams = { type: "targeted", delay: minionConfig.diveDelay };
}
function createBossBullet(state, velocity) {
  const { boss, pools } = state;
  if (!boss) return;
  const bullet = pools.alienBullets.get();
  if (!bullet) return;
  const bossBulletConfig = gameConfig.bullets.boss;
  bullet.owner = "boss";
  bullet.position = {
    x: boss.position.x + boss.size.width / 2 - bossBulletConfig.size.width / 2,
    y: boss.position.y + boss.size.height
  };
  bullet.size = { ...bossBulletConfig.size };
  bullet.velocity = velocity;
}

// src/engine/objectPool.ts
var ObjectPool = class {
  /**
   * Creates an instance of ObjectPool.
   * @param factory A function that creates a new object of type T.
   * @param initialSize The number of objects to pre-allocate.
   * @param name A descriptive name for debugging purposes.
   */
  constructor(factory, initialSize, name) {
    this.factory = factory;
    this.pool = [];
    this.activeCount = 0;
    this.name = name;
    for (let i = 0; i < initialSize; i++) {
      const obj = this.factory();
      this.pool.push(obj);
    }
  }
  /**
   * Retrieves an inactive object from the pool, marks it as active, and returns it.
   * This is an O(1) operation.
   * @returns An active object of type T.
   */
  get() {
    if (this.activeCount >= this.pool.length) {
      console.warn(
        `Object pool '${this.name}' is exhausted. Consider increasing its initial size.`
      );
      const newObj = this.factory();
      this.pool.push(newObj);
    }
    const obj = this.pool[this.activeCount];
    obj.isActive = true;
    this.activeCount++;
    return obj;
  }
  /**
   * Marks an object as inactive by swapping it with the last active object.
   * This maintains the contiguous block of active objects for high performance.
   * @param item The object to release.
   */
  release(item) {
    const itemIndex = this.pool.indexOf(item);
    if (itemIndex < 0 || itemIndex >= this.activeCount) {
      return;
    }
    this.activeCount--;
    const lastActiveItem = this.pool[this.activeCount];
    this.pool[this.activeCount] = item;
    this.pool[itemIndex] = lastActiveItem;
    item.isActive = false;
  }
  /**
   * Instantly deactivates all objects in the pool. This is an O(1) operation
   * and is the key to preventing performance stalls between levels.
   */
  releaseAll() {
    this.activeCount = 0;
  }
  /**
   * Returns an array of all active objects in the pool.
   * This is a very fast operation as it slices a known contiguous block of memory.
   * @returns An array of active objects.
   */
  getActiveObjects() {
    return this.pool.slice(0, this.activeCount);
  }
};

// src/engine/Quadtree.ts
var Rectangle = class {
  constructor(x, y, width, height) {
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
  }
  intersects(other) {
    return !(other.x > this.x + this.width || other.x + other.width < this.x || other.y > this.y + this.height || other.y + other.height < this.y);
  }
};
var Quadtree = class _Quadtree {
  /**
   * @param bounds The Rectangle object representing the boundary of this quadtree node.
   * @param maxObjects (optional) The maximum number of objects a node can hold before it splits. Default: 10.
   * @param maxLevels (optional) The deepest level that the quadtree can be. Default: 4.
   * @param level (optional) The current level of the node. Default: 0.
   */
  constructor(bounds, maxObjects = 10, maxLevels = 4, level = 0) {
    this.bounds = bounds;
    this.maxObjects = maxObjects;
    this.maxLevels = maxLevels;
    this.level = level;
    this.objects = [];
    this.nodes = [];
  }
  /**
   * Clears the quadtree by recursively clearing all objects from all nodes.
   */
  clear() {
    this.objects = [];
    this.nodes = [];
  }
  /**
   * Splits the node into 4 subnodes.
   */
  split() {
    const nextLevel = this.level + 1;
    const subWidth = this.bounds.width / 2;
    const subHeight = this.bounds.height / 2;
    const x = this.bounds.x;
    const y = this.bounds.y;
    this.nodes[0] = new _Quadtree(
      new Rectangle(x + subWidth, y, subWidth, subHeight),
      this.maxObjects,
      this.maxLevels,
      nextLevel
    );
    this.nodes[1] = new _Quadtree(
      new Rectangle(x, y, subWidth, subHeight),
      this.maxObjects,
      this.maxLevels,
      nextLevel
    );
    this.nodes[2] = new _Quadtree(
      new Rectangle(x, y + subHeight, subWidth, subHeight),
      this.maxObjects,
      this.maxLevels,
      nextLevel
    );
    this.nodes[3] = new _Quadtree(
      new Rectangle(x + subWidth, y + subHeight, subWidth, subHeight),
      this.maxObjects,
      this.maxLevels,
      nextLevel
    );
  }
  /**
   * Determine which node the object belongs to. -1 means object cannot completely fit within a child node and is part of the parent node.
   */
  getIndex(rect) {
    let index = -1;
    const verticalMidpoint = this.bounds.x + this.bounds.width / 2;
    const horizontalMidpoint = this.bounds.y + this.bounds.height / 2;
    const topQuadrant = rect.y < horizontalMidpoint && rect.y + rect.height < horizontalMidpoint;
    const bottomQuadrant = rect.y > horizontalMidpoint;
    if (rect.x < verticalMidpoint && rect.x + rect.width < verticalMidpoint) {
      if (topQuadrant) {
        index = 1;
      } else if (bottomQuadrant) {
        index = 2;
      }
    } else if (rect.x > verticalMidpoint) {
      if (topQuadrant) {
        index = 0;
      } else if (bottomQuadrant) {
        index = 3;
      }
    }
    return index;
  }
  /**
   * Insert the object into the quadtree. If the node exceeds the capacity, it will split and add all objects to their corresponding nodes.
   */
  insert(obj) {
    if (this.nodes.length) {
      const index = this.getIndex(obj.bounds);
      if (index !== -1) {
        this.nodes[index].insert(obj);
        return;
      }
    }
    this.objects.push(obj);
    if (this.objects.length > this.maxObjects && this.level < this.maxLevels) {
      if (!this.nodes.length) {
        this.split();
      }
      let i = 0;
      while (i < this.objects.length) {
        const index = this.getIndex(this.objects[i].bounds);
        if (index !== -1) {
          this.nodes[index].insert(this.objects.splice(i, 1)[0]);
        } else {
          i++;
        }
      }
    }
  }
  /**
   * Return all objects that could collide with the given object.
   */
  retrieve(rect) {
    const returnObjects = [...this.objects];
    if (this.nodes.length) {
      const index = this.getIndex(rect);
      if (index !== -1) {
        returnObjects.push(...this.nodes[index].retrieve(rect));
      } else {
        for (let i = 0; i < this.nodes.length; i++) {
          if (this.nodes[i].bounds.intersects(rect)) {
            returnObjects.push(...this.nodes[i].retrieve(rect));
          }
        }
      }
    }
    return returnObjects;
  }
};

// engine/gameStateSystem.ts
var createAlien = () => ({
  id: `alien_${Math.random()}`,
  isActive: false,
  position: { x: 0, y: 0 },
  size: { ...gameConfig.aliens.size },
  velocity: { x: 0, y: 0 },
  type: "standard",
  health: 1,
  status: "alive",
  initialFormationPosition: { x: 0, y: 0 },
  isReturning: false
});
var createPlayerBullet = () => ({
  id: `p_bullet_${Math.random()}`,
  isActive: false,
  owner: "player",
  position: { x: -100, y: -100 },
  size: { ...gameConfig.bullets.player.size },
  velocity: { x: 0, y: 0 }
});
var createAlienBullet = () => ({
  id: `a_bullet_${Math.random()}`,
  isActive: false,
  owner: "alien",
  position: { x: -100, y: -100 },
  size: { ...gameConfig.bullets.player.size },
  velocity: { x: 0, y: 0 }
});
var createParticle = () => ({
  id: `particle_${Math.random()}`,
  isActive: false,
  position: { x: 0, y: 0 },
  size: { width: 0, height: 0 },
  velocity: { x: 0, y: 0 },
  life: 0,
  maxLife: 0,
  color: "#fff"
});
var createPowerUp = () => ({
  id: `powerup_${Math.random()}`,
  isActive: false,
  type: "shield",
  position: { x: 0, y: 0 },
  size: { width: gameConfig.powerUps.size, height: gameConfig.powerUps.size }
});
var createUfo = () => ({
  id: "ufo",
  isActive: false,
  position: { x: 0, y: 0 },
  size: { ...gameConfig.ufo.size },
  velocity: { x: 0, y: 0 },
  isExploding: false,
  initialY: 0,
  oscillationAngle: 0
});
var createAlienManifestItem = () => ({
  isActive: false,
  type: "standard",
  initialFormationPosition: { x: 0, y: 0 }
});
var createEnemyBeam = () => ({
  id: `e_beam_${Math.random()}`,
  isActive: false,
  position: { x: -100, y: -100 },
  size: { width: 0, height: 0 },
  life: 0,
  maxLife: 0
});
var createDisruptorOrb = () => ({
  id: `d_orb_${Math.random()}`,
  isActive: false,
  position: { x: -100, y: -100 },
  size: {
    width: gameConfig.aliens.disruptor.orbSize,
    height: gameConfig.aliens.disruptor.orbSize
  },
  velocity: { x: 0, y: 0 }
});
function initializeGameState(difficulty, startLevel) {
  const level = startLevel;
  const levelDesign = getLevelDesign(level);
  const isBoss = levelDesign.type === "boss";
  const isChallenge = levelDesign.type === "challenge";
  const boss = isBoss ? setupBossSystem(level) : null;
  const playerConfig = gameConfig.player;
  const gameplayConfig = gameConfig.gameplay;
  const engineConfig = gameConfig.engine;
  const poolSizes = gameConfig.objectPooling.initialSizes;
  const initialManifestGenerator = isBoss ? {
    pattern: levelDesign.pattern,
    difficulty,
    currentRow: 0,
    isComplete: true
  } : {
    pattern: levelDesign.pattern,
    difficulty,
    currentRow: 0,
    isComplete: false
  };
  return {
    player: {
      id: "player1",
      position: {
        x: engineConfig.gameWidth / 2 - playerConfig.size.width / 2,
        y: engineConfig.gameHeight
      },
      size: { ...playerConfig.size },
      velocity: { x: 0, y: 0 },
      lives: playerConfig.lives,
      isInvincible: false,
      invincibilityTimer: 0,
      hitFlashTimer: 0,
      powerUps: {
        shield: 0,
        rapidFireTimer: 0,
        spreadShotTimer: 0,
        tripleShotTimer: 0,
        laserTimer: 0,
        rapidFireMax: 0,
        spreadShotMax: 0,
        tripleShotMax: 0,
        laserMax: 0
      },
      isEntering: true,
      isExiting: false,
      isDodging: false,
      isControlsReversed: false,
      controlsReversedTimer: 0
    },
    pools: {
      aliens: new ObjectPool(createAlien, poolSizes.aliens, "aliens"),
      bullets: new ObjectPool(createPlayerBullet, poolSizes.playerBullets, "playerBullets"),
      alienBullets: new ObjectPool(createAlienBullet, poolSizes.alienBullets, "alienBullets"),
      particles: new ObjectPool(createParticle, poolSizes.particles, "particles"),
      powerUps: new ObjectPool(createPowerUp, poolSizes.powerUps, "powerUps"),
      ufo: new ObjectPool(createUfo, poolSizes.ufo, "ufo"),
      alienManifestItems: new ObjectPool(
        createAlienManifestItem,
        poolSizes.alienManifestItems,
        "alienManifestItems"
      ),
      enemyBeams: new ObjectPool(createEnemyBeam, poolSizes.enemyBeams, "enemyBeams"),
      disruptorOrbs: new ObjectPool(createDisruptorOrb, poolSizes.disruptorOrbs, "disruptorOrbs")
    },
    quadtree: new Quadtree(
      new Rectangle(0, 0, engineConfig.gameWidth, engineConfig.gameHeight),
      gameConfig.objectPooling.quadtree.maxObjects,
      gameConfig.objectPooling.quadtree.maxLevels
    ),
    alienManifest: [],
    manifestGenerator: initialManifestGenerator,
    boss,
    laserBeam: null,
    score: 0,
    level,
    status: "getReady",
    difficulty,
    isChallengeLevel: isChallenge,
    playerShotCooldown: 0,
    alienShotCooldown: 0,
    formation: {
      x: 0,
      y: 0,
      dx: gameConfig.aliens.difficultySettings[difficulty].formationSpeed
    },
    getReadyTimer: gameplayConfig.getReadyDuration,
    levelCompleteTimer: 0,
    transitionStep: 0,
    rareDropOccurredInLevel: false,
    finalRushTriggeredInLevel: false,
    sessionStats: {
      survivalTime: 0,
      shotsFired: 0,
      hits: 0,
      misses: 0,
      aliensKilled: {
        standard: 0,
        swooper: 0,
        minion: 0,
        beamer: 0,
        tank: 0,
        disruptor: 0
      },
      ufosKilled: 0,
      powerupsCollected: {
        shield: 0,
        rapidFire: 0,
        spreadShot: 0,
        tripleShot: 0,
        laser: 0,
        specialCrate: 0
      },
      hitsTaken: 0,
      finalLevel: startLevel,
      finalScore: 0
    }
  };
}

// engine/playerSystem.ts
function updateTimers(player, delta) {
  if (player.isInvincible) {
    player.invincibilityTimer -= delta;
    if (player.invincibilityTimer <= 0) {
      player.isInvincible = false;
    }
  }
  if (player.hitFlashTimer > 0) {
    player.hitFlashTimer -= delta;
  }
  if (player.controlsReversedTimer > 0) {
    player.controlsReversedTimer -= delta;
    if (player.controlsReversedTimer <= 0) {
      player.isControlsReversed = false;
    }
  }
}
function updatePlayerSystem(state, input, delta, deltaMultiplier) {
  const { player, status } = state;
  const config = gameConfig.player;
  const engineConfig = gameConfig.engine;
  if (player.isExiting) {
    const exitConfig = config.exitLogic;
    const detectionBox = new Rectangle(
      player.position.x - exitConfig.detectionBoxXPadding,
      player.position.y - exitConfig.detectionBoxHeight,
      player.size.width + exitConfig.detectionBoxWidthPadding,
      exitConfig.detectionBoxHeight
    );
    const potentialThreats = state.quadtree.retrieve(detectionBox);
    let closestThreat = null;
    let minDistance = Infinity;
    for (const item of potentialThreats) {
      const entity = item.data.entity;
      if (item.data.type === "alienBullet" || item.data.type === "alien" && (entity.status === "diving" || entity.type === "minion")) {
        const threat = entity;
        const willCollideX = Math.abs(
          threat.position.x + threat.size.width / 2 - (player.position.x + player.size.width / 2)
        ) < player.size.width / 2 + threat.size.width / 2 + exitConfig.collisionBuffer;
        if (willCollideX) {
          const distance = player.position.y - threat.position.y;
          if (distance > 0 && distance < minDistance) {
            minDistance = distance;
            closestThreat = threat;
          }
        }
      }
    }
    let targetX = engineConfig.gameWidth / 2 - player.size.width / 2;
    if (closestThreat) {
      player.isDodging = true;
      targetX = closestThreat.position.x < player.position.x ? player.position.x + exitConfig.dodgeDistance : player.position.x - exitConfig.dodgeDistance;
    } else {
      player.isDodging = false;
    }
    targetX = Math.max(0, Math.min(engineConfig.gameWidth - player.size.width, targetX));
    player.velocity.x = (targetX - player.position.x) * exitConfig.dodgeSpeedFactor;
    player.position.x += player.velocity.x * deltaMultiplier;
    const exitProgress = (engineConfig.gameHeight - player.position.y) / engineConfig.gameHeight;
    const easingFactor = Math.pow(exitProgress, 2);
    const minExitSpeed = config.exitSpeed * 0.2;
    const maxExitSpeed = config.exitSpeed * 1.5;
    const currentExitSpeed = minExitSpeed + (maxExitSpeed - minExitSpeed) * easingFactor;
    player.position.y -= currentExitSpeed * deltaMultiplier;
    updateTimers(player, delta);
    return;
  }
  if (player.isEntering) {
    player.velocity.x = 0;
    const targetY = engineConfig.gameHeight - config.size.height - config.startYPadding;
    const distanceToTarget = player.position.y - targetY;
    const totalDistance = engineConfig.gameHeight - targetY;
    if (distanceToTarget > 0) {
      const progress = Math.max(0, 1 - distanceToTarget / totalDistance);
      const easingFactor = 1 - Math.pow(1 - progress, 3);
      const maxSpeed = config.enterSpeed;
      const minSpeed = config.enterSpeed * 0.1;
      const speed = minSpeed + (maxSpeed - minSpeed) * (1 - easingFactor);
      player.position.y -= speed * deltaMultiplier;
      if (player.position.y <= targetY) {
        player.position.y = targetY;
        player.isEntering = false;
      }
    } else {
      player.position.y = targetY;
      player.isEntering = false;
    }
    updateTimers(player, delta);
    return;
  }
  if (status === "playing" || status === "bossBattle") {
    const keyBindings = gameConfig.controls.keyBindings;
    const movementMultiplier = player.isControlsReversed ? -1 : 1;
    if (input.activeInputMethod === "keyboard") {
      const isMovingLeft = input.keysPressed[keyBindings.moveLeftPrimary] || input.keysPressed[keyBindings.moveLeftSecondary] || input.keysPressed[keyBindings.moveLeftSecondaryUpper];
      const isMovingRight = input.keysPressed[keyBindings.moveRightPrimary] || input.keysPressed[keyBindings.moveRightSecondary] || input.keysPressed[keyBindings.moveRightSecondaryUpper];
      if (isMovingLeft) {
        player.velocity.x = -config.speed * movementMultiplier;
      } else if (isMovingRight) {
        player.velocity.x = config.speed * movementMultiplier;
      } else {
        player.velocity.x = 0;
      }
      player.position.x += player.velocity.x * deltaMultiplier;
    } else {
      const targetX = player.isControlsReversed ? engineConfig.gameWidth - input.mousePosition.x - player.size.width / 2 : input.mousePosition.x - player.size.width / 2;
      if (input.isTouchActive) {
        const currentDeltaX = targetX - player.position.x;
        player.position.x = targetX;
        player.velocity.x = deltaMultiplier > 0 ? currentDeltaX / deltaMultiplier : 0;
      } else {
        const currentDeltaX = targetX - player.position.x;
        const moveStep = currentDeltaX / config.mouseSmoothingFactor;
        player.position.x += moveStep;
        player.velocity.x = deltaMultiplier > 0 ? moveStep / deltaMultiplier : 0;
      }
    }
    if (player.position.x < 0) player.position.x = 0;
    if (player.position.x > engineConfig.gameWidth - player.size.width)
      player.position.x = engineConfig.gameWidth - player.size.width;
  } else {
    player.velocity.x = 0;
  }
  updateTimers(player, delta);
}

// engine/alienSystem.ts
function getAlienTypeForPattern(pattern, row, col, aliensPerRow) {
  switch (pattern) {
    case "standardGrid":
      return row < gameConfig.aliens.formation.swooperRows ? "swooper" : "standard";
    case "vShape":
      return col === Math.floor(aliensPerRow / 2) - row || col === Math.ceil(aliensPerRow / 2) + row - 1 ? "swooper" : "standard";
    case "checkerboard":
      return (row + col) % 2 === 0 ? "swooper" : "standard";
    case "swooperFront":
      return row === 0 ? "swooper" : "standard";
    case "alternatingRows":
      return row % 2 === 0 ? "swooper" : "standard";
    case "beamerIntro":
      if (row === 0 && (col === 0 || col === aliensPerRow - 1)) return "beamer";
      return row === 0 ? "swooper" : "standard";
    case "beamerWall":
      return row === 0 ? "beamer" : "swooper";
    case "beamerAndSwoopers":
      if (row === 0 || row === 1) return "swooper";
      if (row === 2) return "beamer";
      return "standard";
    case "tankIntro":
      return row === 2 ? "tank" : "standard";
    case "disruptorIntro":
      if (row === 0 && (col === 2 || col === aliensPerRow - 3)) return "disruptor";
      return row < 2 ? "swooper" : "standard";
    case "tanksAndSwoopers":
      if (row === 1) return "tank";
      return "swooper";
    case "disruptorsAndStandards":
      if (row === 0) return "disruptor";
      return "standard";
    case "tankWall":
      if (row === 2 || row === 3) return "tank";
      return "swooper";
    case "allStars":
      if (row === 3) return "tank";
      if (row === 1) return "beamer";
      if (row === 2) return "disruptor";
      return col % 2 === 0 ? "swooper" : "standard";
    case "challengeMix":
    case "challengeWithBeamers":
      if (row === 0 && col % 3 === 0) return "beamer";
      if (row === 1 && col % 4 === 1) return "disruptor";
      if (row === 2 && col % 4 === 2) return "tank";
      return row % 2 === 0 ? "swooper" : "standard";
    default:
      return row < gameConfig.aliens.formation.swooperRows ? "swooper" : "standard";
  }
}
function generateManifestChunk(state) {
  const generator = state.manifestGenerator;
  if (!generator || generator.isComplete) return;
  const config = gameConfig.aliens;
  const engineConfig = gameConfig.engine;
  const aliensPerRow = config.formation.cols;
  const numRows = config.formation.rows;
  const horizontalPadding = (engineConfig.gameWidth - aliensPerRow * config.size.width - (aliensPerRow - 1) * config.formation.spacing.x) / 2;
  const verticalPadding = config.formation.paddingTop;
  const manifestItemPool = state.pools.alienManifestItems;
  const row = generator.currentRow;
  for (let col = 0; col < aliensPerRow; col++) {
    const initialPos = {
      x: horizontalPadding + col * (config.size.width + config.formation.spacing.x),
      y: verticalPadding + row * (config.size.height + config.formation.spacing.y)
    };
    const type = getAlienTypeForPattern(generator.pattern, row, col, aliensPerRow);
    const manifestItem = manifestItemPool.get();
    if (manifestItem) {
      manifestItem.initialFormationPosition = initialPos;
      manifestItem.type = type;
      state.alienManifest.push(manifestItem);
    }
  }
  generator.currentRow++;
  if (generator.currentRow >= numRows) {
    generator.isComplete = true;
  }
}
function updateAliensSystem(state, delta, deltaMultiplier, particleSpawner, devSettings) {
  const { formation, difficulty, level, isChallengeLevel, player, status, pools } = state;
  const { aliens: alienPool, disruptorOrbs: disruptorOrbPool, powerUps: powerUpPool } = pools;
  const { gameWidth, gameHeight } = gameConfig.engine;
  const activeAliens = alienPool.getActiveObjects();
  const config = gameConfig.aliens;
  for (const alien of activeAliens) {
    if (alien.type === "minion") {
      if (alien.status === "dying") {
        alien.hitTimer -= delta;
        if (alien.hitTimer <= 0) {
          particleSpawner.requestAlienExplosion(alien);
          alienPool.release(alien);
        }
        continue;
      }
      if (alien.diveParams?.type === "targeted") {
        if (alien.diveParams.delay && alien.diveParams.delay > 0) {
          alien.diveParams.delay -= delta;
          alien.position.y += alien.velocity.y * deltaMultiplier;
        } else {
          if (!alien.diveParams.targetReached) {
            const startPos = alien.position;
            const targetPos = {
              x: player.position.x + player.size.width / 2,
              y: gameHeight + alien.size.height
            };
            const dx = targetPos.x - startPos.x;
            const dy = targetPos.y - startPos.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const speed = config.diving.speeds.minion;
            alien.velocity = dist > 0 ? { x: dx / dist * speed, y: dy / dist * speed } : { x: 0, y: speed };
            alien.diveParams.targetReached = true;
          }
          alien.position.x += alien.velocity.x * deltaMultiplier;
          alien.position.y += alien.velocity.y * deltaMultiplier;
        }
        if (alien.position.y > gameHeight || alien.position.x < -alien.size.width || alien.position.x > gameWidth) {
          alienPool.release(alien);
        }
      }
    }
  }
  if (devSettings.isSwarmPaused || status === "getReady") {
    for (const alien of activeAliens) {
      if (alien.status === "dying") {
        alien.hitTimer -= delta;
        if (alien.hitTimer <= 0) {
          particleSpawner.requestAlienExplosion(alien);
          alienPool.release(alien);
        }
      }
    }
    return;
  }
  const progressToMaxSpeed = 1 - 1 / (level * config.diving.speedCurveFactor + 1);
  const bonusSpeed = devSettings.diveSpeedMaxBonus * progressToMaxSpeed;
  if (status === "bossBattle") {
    return;
  }
  const { alienFormationSpeed, alienDiveChance } = devSettings;
  const finalRushActive = state.finalRushTriggeredInLevel;
  const formationSpeedMultiplier = finalRushActive ? config.diving.finalRushSpeedMultiplier : 1;
  formation.dx = Math.sign(formation.dx) * alienFormationSpeed * formationSpeedMultiplier;
  const formationAliens = activeAliens.filter(
    (a) => a.status === "alive" && !a.isReturning && a.type !== "minion"
  );
  let lowestY = 0;
  if (formationAliens.length > 0) {
    let minX = Infinity, maxX = -Infinity;
    formationAliens.forEach((alien) => {
      const alienX = formation.x + alien.initialFormationPosition.x;
      const alienY = formation.y + alien.initialFormationPosition.y + alien.size.height;
      if (alienY > lowestY) lowestY = alienY;
      minX = Math.min(minX, alienX);
      maxX = Math.max(maxX, alienX + alien.size.width);
    });
    if (formation.dx > 0 && maxX + formation.dx * deltaMultiplier >= gameWidth || formation.dx < 0 && minX + formation.dx * deltaMultiplier <= 0) {
      formation.dx *= -1;
      formation.y += config.formation.spacing.y;
    }
    formation.x += formation.dx * deltaMultiplier;
  }
  const attackingBeamersCount = activeAliens.filter((a) => a.status === "attacking").length;
  for (const alien of activeAliens) {
    if (alien.type === "minion") continue;
    if (alien.status === "dying") {
      alien.hitTimer -= delta;
      if (alien.hitTimer <= 0) {
        particleSpawner.requestAlienExplosion(alien);
        alienPool.release(alien);
      }
      continue;
    }
    if (alien.status === "attacking") {
      const beamerConfig = config.beamer;
      const moveSpeed = beamerConfig.attackMoveSpeed * deltaMultiplier;
      switch (alien.attackState) {
        case "movingDown": {
          const target = alien.attackTargetPosition;
          const dy = target.y - alien.position.y;
          if (dy <= moveSpeed) {
            alien.position.y = target.y;
            alien.attackState = "charging";
            alien.chargeTimer = beamerConfig.chargeDuration;
            alien.isCharging = true;
          } else {
            alien.position.y += moveSpeed;
          }
          break;
        }
        case "charging": {
          alien.chargeTimer -= delta;
          if (alien.chargeTimer <= 0) {
            alien.isCharging = false;
            alien.attackState = "firing";
            alien.fireTimer = beamerConfig.beamDuration;
            const beam = state.pools.enemyBeams.get();
            if (beam) {
              beam.position = {
                x: alien.position.x + alien.size.width / 2 - beamerConfig.beamWidth / 2,
                y: alien.position.y + alien.size.height
              };
              beam.size = { width: beamerConfig.beamWidth, height: gameHeight };
              beam.life = beamerConfig.beamDuration;
              beam.maxLife = beamerConfig.beamDuration;
            }
          }
          break;
        }
        case "firing": {
          alien.fireTimer -= delta;
          if (alien.fireTimer <= 0) {
            alien.attackState = "movingUp";
          }
          break;
        }
        case "movingUp": {
          const targetX = formation.x + alien.initialFormationPosition.x;
          const targetY = formation.y + alien.initialFormationPosition.y;
          const dx = targetX - alien.position.x;
          const dy = targetY - alien.position.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < moveSpeed) {
            alien.status = "alive";
            alien.attackState = void 0;
            alien.attackTargetPosition = void 0;
          } else {
            alien.position.x += dx / dist * moveSpeed;
            alien.position.y += dy / dist * moveSpeed;
          }
          break;
        }
      }
    } else if (alien.isReturning) {
      const returnSpeed = (config.diving.returnSpeedMultiplier + bonusSpeed) * deltaMultiplier;
      const targetX = formation.x + alien.initialFormationPosition.x;
      const targetY = formation.y + alien.initialFormationPosition.y;
      const dx = targetX - alien.position.x;
      const dy = targetY - alien.position.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < returnSpeed) {
        alien.isReturning = false;
        alien.status = "alive";
      } else {
        alien.position.x += dx / dist * returnSpeed;
        alien.position.y += dy / dist * returnSpeed;
      }
    } else if (alien.status === "diving") {
      const diveSpeedMultiplier = finalRushActive ? config.diving.finalRushSpeedMultiplier : 1;
      if (alien.diveParams?.type === "targeted") {
        alien.position.x += alien.velocity.x * deltaMultiplier * diveSpeedMultiplier;
        alien.position.y += alien.velocity.y * deltaMultiplier * diveSpeedMultiplier;
      } else if (alien.diveParams?.type === "arcade") {
        const dp = alien.diveParams;
        const progress = (alien.position.y - dp.startY) / (gameHeight - dp.startY);
        const baseDiveSpeed = difficulty === "easy" ? devSettings.diveSpeedArcadeEasy : difficulty === "medium" ? devSettings.diveSpeedArcadeMedium : devSettings.diveSpeedArcadeHard;
        alien.position.x += Math.sin(progress * Math.PI * dp.frequency) * dp.amplitude * deltaMultiplier;
        alien.position.y += (baseDiveSpeed + bonusSpeed) * deltaMultiplier * diveSpeedMultiplier;
      }
      if (Math.random() < config.diving.diveTrailParticleChance) {
        particleSpawner.requestDiveTrail(alien);
      }
      if (alien.position.y > gameHeight) {
        alien.isReturning = true;
        alien.position.y = -alien.size.height;
      }
    } else {
      alien.position.x = formation.x + alien.initialFormationPosition.x;
      alien.position.y = formation.y + alien.initialFormationPosition.y;
      if (alien.type === "beamer") {
        const beamerConfig = config.beamer;
        if (attackingBeamersCount < beamerConfig.maxConcurrent && Math.random() < beamerConfig.fireChance) {
          const targetY = lowestY + beamerConfig.firingPositionVerticalOffset;
          const safeFiringLine = gameHeight * beamerConfig.safeFiringLineFactor;
          if (targetY > safeFiringLine) {
            alien.status = "attacking";
            alien.attackState = "charging";
            alien.chargeTimer = beamerConfig.chargeDuration;
            alien.isCharging = true;
          } else {
            alien.status = "attacking";
            alien.attackState = "movingDown";
            alien.attackTargetPosition = {
              x: alien.position.x,
              y: targetY
            };
          }
        }
      } else if (alien.type === "disruptor" && !alien.hasFired) {
        const disruptorConfig = config.disruptor;
        if (disruptorOrbPool.getActiveObjects().length < disruptorConfig.maxOnScreen && Math.random() < disruptorConfig.fireChance) {
          const orb = disruptorOrbPool.get();
          if (orb) {
            orb.position = {
              x: alien.position.x + alien.size.width / 2,
              y: alien.position.y + alien.size.height / 2
            };
            const targetX = player.position.x + player.size.width / 2;
            const targetY = player.position.y + player.size.height / 2;
            const dx = targetX - orb.position.x;
            const dy = targetY - orb.position.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            orb.velocity = {
              x: dx / dist * disruptorConfig.projectileSpeed,
              y: dy / dist * disruptorConfig.projectileSpeed
            };
          }
          alien.hasFired = true;
        }
      }
    }
  }
  const currentLevelDesign = getLevelDesign(state.level);
  const canDropCrate = currentLevelDesign.hasSpecialCrate;
  if (canDropCrate && !state.finalRushTriggeredInLevel) {
    const initialAlienCount = config.formation.rows * config.formation.cols;
    const currentAlienCount = activeAliens.filter((a) => a.type !== "minion").length;
    const defeatedRatio = (initialAlienCount - currentAlienCount) / initialAlienCount;
    if (defeatedRatio >= config.diving.finalRushThreshold) {
      state.finalRushTriggeredInLevel = true;
      const powerUp = powerUpPool.get();
      if (powerUp) {
        powerUp.position = {
          x: gameWidth / 2 - gameConfig.powerUps.size / 2,
          y: config.formation.paddingTop
        };
        powerUp.type = "specialCrate";
      }
    }
  }
  const maxDivers = isChallengeLevel ? devSettings.maxSimultaneousDiversChallenge : devSettings.maxSimultaneousDiversNormal;
  const currentDiversCount = activeAliens.filter((a) => a.status === "diving").length;
  if (currentDiversCount < maxDivers) {
    const canDiveAliens = activeAliens.filter((a) => a.status === "alive" && !a.isReturning);
    if (canDiveAliens.length > 0) {
      const initialAlienCount = config.formation.rows * config.formation.cols;
      const remainingAliensRatio = Math.max(
        config.diving.minDivePressureRatio,
        activeAliens.filter((a) => a.type !== "minion").length / initialAlienCount
      );
      const diveChanceMultiplier = 1 + config.diving.pressureMultiplier * (1 - remainingAliensRatio);
      const dynamicDiveChance = alienDiveChance * diveChanceMultiplier;
      if (Math.random() < dynamicDiveChance) {
        const canOnlySwoopersDive = !isChallengeLevel;
        const potentialDivers = (canOnlySwoopersDive ? canDiveAliens.filter((a) => a.type === "swooper") : canDiveAliens).filter((a) => a.type !== "beamer");
        if (potentialDivers.length > 0) {
          const diver = potentialDivers[Math.floor(Math.random() * potentialDivers.length)];
          diver.status = "diving";
          if (isChallengeLevel) {
            diver.diveParams = { type: "targeted" };
            const startPos = diver.position;
            const targetPos = {
              x: player.position.x + player.size.width / 2,
              y: gameHeight + config.size.height
            };
            const dx = targetPos.x - startPos.x;
            const dy = targetPos.y - startPos.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const baseTargetedDiveSpeed = difficulty === "easy" ? devSettings.diveSpeedTargetedEasy : difficulty === "medium" ? devSettings.diveSpeedTargetedMedium : devSettings.diveSpeedTargetedHard;
            const targetedDiveSpeed = baseTargetedDiveSpeed + bonusSpeed;
            diver.velocity = dist > 0 ? { x: dx / dist * targetedDiveSpeed, y: dy / dist * targetedDiveSpeed } : { x: 0, y: targetedDiveSpeed };
          } else {
            const { arcadeDiveAmplitude, arcadeDiveFrequency } = devSettings;
            diver.diveParams = {
              type: "arcade",
              amplitude: arcadeDiveAmplitude,
              frequency: arcadeDiveFrequency,
              startY: diver.position.y
            };
          }
        }
      }
    }
  }
}

// engine/bulletSystem.ts
function updateBulletsSystem(state, delta, deltaMultiplier) {
  const { pools } = state;
  const { gameWidth, gameHeight } = gameConfig.engine;
  const {
    bullets: bulletPool,
    alienBullets: alienBulletPool,
    enemyBeams: enemyBeamPool,
    disruptorOrbs: disruptorOrbPool
  } = pools;
  for (const b of bulletPool.getActiveObjects()) {
    b.position.y += b.velocity.y * deltaMultiplier;
    b.position.x += b.velocity.x * deltaMultiplier;
    if (b.position.y < -b.size.height) {
      if (b.owner === "player") {
        state.sessionStats.misses++;
      }
      bulletPool.release(b);
    }
  }
  for (const b of alienBulletPool.getActiveObjects()) {
    b.position.y += b.velocity.y * deltaMultiplier;
    b.position.x += b.velocity.x * deltaMultiplier;
    if (b.position.y > gameHeight) {
      alienBulletPool.release(b);
    }
  }
  for (const beam of enemyBeamPool.getActiveObjects()) {
    beam.life -= delta;
    if (beam.life <= 0) {
      enemyBeamPool.release(beam);
    }
  }
  for (const orb of disruptorOrbPool.getActiveObjects()) {
    orb.position.y += orb.velocity.y * deltaMultiplier;
    orb.position.x += orb.velocity.x * deltaMultiplier;
    if (orb.position.y > gameHeight || orb.position.y < -orb.size.height || orb.position.x < -orb.size.width || orb.position.x > gameWidth) {
      disruptorOrbPool.release(orb);
    }
  }
}
function createPlayerBullet2(state, idSuffix, pos, vel) {
  const bullet = state.pools.bullets.get();
  if (!bullet) return;
  const playerBulletConfig = gameConfig.bullets.player;
  bullet.owner = "player";
  bullet.position = pos;
  bullet.size = { ...playerBulletConfig.size };
  bullet.velocity = vel;
}
function handleShootingSystem(state, delta, soundsToPlay, isFiring, devSettings) {
  const playerConfig = gameConfig.player;
  const bulletConfig = gameConfig.bullets;
  const playerBulletConfig = bulletConfig.player;
  if (state.playerShotCooldown > 0) state.playerShotCooldown -= delta;
  if (state.alienShotCooldown > 0) state.alienShotCooldown -= delta;
  if (isFiring && state.player.powerUps.laserTimer <= 0 && state.playerShotCooldown <= 0 && (state.status === "playing" || state.status === "bossBattle")) {
    const playerFireRate = state.player.powerUps.rapidFireTimer > 0 ? playerBulletConfig.rapidFireRate : playerBulletConfig.fireRate;
    state.playerShotCooldown = playerFireRate;
    soundsToPlay.add("shoot");
    const bulletY = state.player.position.y;
    const centerX = state.player.position.x + playerConfig.size.width / 2 - playerBulletConfig.size.width / 2;
    const _now = Date.now();
    let bulletsFiredThisTurn = 0;
    if (state.player.powerUps.tripleShotTimer > 0) {
      createPlayerBullet2(
        state,
        `L`,
        { x: centerX - playerBulletConfig.tripleShotOffset, y: bulletY },
        { x: 0, y: -playerBulletConfig.speed }
      );
      createPlayerBullet2(
        state,
        `C`,
        { x: centerX, y: bulletY },
        { x: 0, y: -playerBulletConfig.speed }
      );
      createPlayerBullet2(
        state,
        `R`,
        { x: centerX + playerBulletConfig.tripleShotOffset, y: bulletY },
        { x: 0, y: -playerBulletConfig.speed }
      );
      bulletsFiredThisTurn = 3;
    } else if (state.player.powerUps.spreadShotTimer > 0) {
      createPlayerBullet2(
        state,
        `C`,
        { x: centerX, y: bulletY },
        { x: 0, y: -playerBulletConfig.speed }
      );
      createPlayerBullet2(
        state,
        `L`,
        { x: centerX, y: bulletY },
        { x: -playerBulletConfig.spreadShotVelocityX, y: -playerBulletConfig.speed }
      );
      createPlayerBullet2(
        state,
        `R`,
        { x: centerX, y: bulletY },
        { x: playerBulletConfig.spreadShotVelocityX, y: -playerBulletConfig.speed }
      );
      bulletsFiredThisTurn = 3;
    } else {
      createPlayerBullet2(
        state,
        ``,
        { x: centerX, y: bulletY },
        { x: 0, y: -playerBulletConfig.speed }
      );
      bulletsFiredThisTurn = 1;
    }
    state.sessionStats.shotsFired += bulletsFiredThisTurn;
  }
  if (!devSettings.isAlienShootingPaused && state.status === "playing" && state.alienShotCooldown <= 0) {
    const alienFireRate = devSettings.alienFireRate;
    state.alienShotCooldown = alienFireRate;
    const ableToShoot = state.pools.aliens.getActiveObjects().filter((a) => a.status === "alive");
    if (ableToShoot.length > 0) {
      const shooter = ableToShoot[Math.floor(Math.random() * ableToShoot.length)];
      const alienBullet = state.pools.alienBullets.get();
      if (alienBullet) {
        alienBullet.owner = "alien";
        alienBullet.position = {
          x: shooter.position.x + shooter.size.width / 2 - bulletConfig.player.size.width / 2,
          y: shooter.position.y + shooter.size.height
        };
        alienBullet.size = { ...bulletConfig.player.size };
        alienBullet.velocity = {
          x: 0,
          y: bulletConfig.player.speed * bulletConfig.alien.speedMultiplier
        };
      }
    }
  }
}

// engine/powerUpSystem.ts
function updatePowerUpsSystem(state, delta, deltaMultiplier) {
  const { pools, player, status } = state;
  const powerUpPool = pools.powerUps;
  const powerUpConfig = gameConfig.powerUps;
  const gameHeight = gameConfig.engine.gameHeight;
  for (const p of powerUpPool.getActiveObjects()) {
    p.position.y += powerUpConfig.descentSpeed * deltaMultiplier;
    if (p.position.y > gameHeight) {
      powerUpPool.release(p);
    }
  }
  if (status === "getReady") {
    return;
  }
  const playerPowerUps = player.powerUps;
  if (playerPowerUps.rapidFireTimer > 0) playerPowerUps.rapidFireTimer -= delta;
  if (playerPowerUps.spreadShotTimer > 0) playerPowerUps.spreadShotTimer -= delta;
  if (playerPowerUps.tripleShotTimer > 0) playerPowerUps.tripleShotTimer -= delta;
  if (playerPowerUps.laserTimer > 0) playerPowerUps.laserTimer -= delta;
}
function activatePowerUpSystem(state, type) {
  const playerPowerUps = state.player.powerUps;
  const playerConfig = gameConfig.player;
  const powerUpConfig = gameConfig.powerUps;
  switch (type) {
    case "shield":
      if (playerPowerUps.shield < playerConfig.maxShields) {
        playerPowerUps.shield++;
      }
      break;
    case "rapidFire":
      playerPowerUps.rapidFireTimer = powerUpConfig.duration;
      playerPowerUps.rapidFireMax = powerUpConfig.duration;
      break;
    case "spreadShot":
      playerPowerUps.spreadShotTimer = powerUpConfig.duration;
      playerPowerUps.spreadShotMax = powerUpConfig.duration;
      playerPowerUps.tripleShotTimer = 0;
      playerPowerUps.laserTimer = 0;
      break;
    case "tripleShot":
      playerPowerUps.tripleShotTimer = powerUpConfig.duration;
      playerPowerUps.tripleShotMax = powerUpConfig.duration;
      playerPowerUps.spreadShotTimer = 0;
      playerPowerUps.laserTimer = 0;
      break;
    case "laser":
      playerPowerUps.laserTimer = powerUpConfig.duration;
      playerPowerUps.laserMax = powerUpConfig.duration;
      playerPowerUps.spreadShotTimer = 0;
      playerPowerUps.tripleShotTimer = 0;
      break;
    case "specialCrate": {
      const combos = [
        ["shield", "rapidFire"],
        ["shield", "tripleShot"],
        ["shield", "spreadShot"],
        ["rapidFire", "tripleShot"],
        ["rapidFire", "spreadShot"]
      ];
      const chosenCombo = combos[Math.floor(Math.random() * combos.length)];
      activatePowerUpSystem(state, chosenCombo[0]);
      activatePowerUpSystem(state, chosenCombo[1]);
      break;
    }
  }
}

// engine/collisionSystem.ts
function checkCollision(obj1, obj2) {
  return obj1.position.x < obj2.position.x + obj2.size.width && obj1.position.x + obj1.size.width > obj2.position.x && obj1.position.y < obj2.position.y + obj2.size.height && // FIX: Correct property access from obj2.y to obj2.position.y.
  obj1.position.y + obj1.size.height > obj2.position.y;
}
function handlePlayerDamage(state, soundsToPlay, onPlayerHit) {
  state.sessionStats.hitsTaken++;
  if (state.player.powerUps.shield > 0) {
    state.player.powerUps.shield--;
    soundsToPlay.add("shieldDown");
  } else {
    state.player.lives--;
    onPlayerHit();
    soundsToPlay.add("playerHit");
  }
  state.player.invincibilityTimer = gameConfig.player.invincibilityDuration;
  state.player.isInvincible = true;
  state.player.hitFlashTimer = gameConfig.gameplay.hitAnimationDuration;
}
function updateCollisionSystem(state, soundsToPlay, onPlayerHit, isDevInvincible, particleSpawner) {
  const { player, pools, laserBeam, quadtree } = state;
  const {
    aliens: _alienPool,
    bullets: bulletPool,
    alienBullets: alienBulletPool,
    ufo: _ufoPool,
    powerUps: powerUpPool,
    enemyBeams: _enemyBeamPool,
    disruptorOrbs: disruptorOrbPool
  } = pools;
  const gameplayConfig = gameConfig.gameplay;
  const _powerUpConfig = gameConfig.powerUps;
  const laserConfig = gameConfig.laser;
  const scoring = gameplayConfig.scoring;
  if (!player.isInvincible && !isDevInvincible && !player.isExiting) {
    const playerBounds = new Rectangle(
      player.position.x,
      player.position.y,
      player.size.width,
      player.size.height
    );
    const potentialCollisions = quadtree.retrieve(playerBounds);
    for (const item of potentialCollisions) {
      const { type, entity } = item.data;
      if ("isActive" in entity && !entity.isActive) continue;
      if (entity.id === player.id) continue;
      if (checkCollision(player, entity)) {
        switch (type) {
          case "alienBullet":
            alienBulletPool.release(entity);
            handlePlayerDamage(state, soundsToPlay, onPlayerHit);
            return;
          // Player was hit, exit to avoid multiple hits in one frame
          case "enemyBeam":
            handlePlayerDamage(state, soundsToPlay, onPlayerHit);
            return;
          case "alien":
            const alien = entity;
            if (alien.status === "diving" || alien.status === "alive" || alien.type === "minion") {
              alien.status = "dying";
              alien.hitTimer = gameplayConfig.hitAnimationDuration;
              soundsToPlay.add("alienHit");
              handlePlayerDamage(state, soundsToPlay, onPlayerHit);
              return;
            }
            break;
          case "boss":
            handlePlayerDamage(state, soundsToPlay, onPlayerHit);
            return;
          case "disruptorOrb":
            const orb = entity;
            player.isControlsReversed = true;
            player.controlsReversedTimer = gameConfig.aliens.disruptor.effectDuration;
            soundsToPlay.add("controlsReversed");
            disruptorOrbPool.release(orb);
            break;
        }
      }
    }
  }
  const playerBoundsForPowerups = new Rectangle(
    player.position.x,
    player.position.y,
    player.size.width,
    player.size.height
  );
  const potentialPowerups = quadtree.retrieve(playerBoundsForPowerups);
  for (const item of potentialPowerups) {
    const { type, entity } = item.data;
    if ("isActive" in entity && !entity.isActive) continue;
    if (type === "powerUp" && checkCollision(player, entity)) {
      const powerUp = entity;
      state.sessionStats.powerupsCollected[powerUp.type]++;
      soundsToPlay.add("powerup");
      activatePowerUpSystem(state, powerUp.type);
      powerUpPool.release(powerUp);
    }
  }
  for (const bullet of bulletPool.getActiveObjects()) {
    const bulletBounds = new Rectangle(
      bullet.position.x,
      bullet.position.y,
      bullet.size.width,
      bullet.size.height
    );
    const potentialHits = quadtree.retrieve(bulletBounds);
    let bulletRemoved = false;
    for (const item of potentialHits) {
      const { type, entity } = item.data;
      if (type === "player" || "isActive" in entity && !entity.isActive) continue;
      if (checkCollision(bullet, entity)) {
        switch (type) {
          case "alien": {
            const alien = entity;
            if (alien.status !== "dying") {
              bulletPool.release(bullet);
              state.sessionStats.hits++;
              bulletRemoved = true;
              soundsToPlay.add("alienHit");
              alien.health--;
              alien.hitTimer = gameplayConfig.hitAnimationDuration;
              if (alien.health <= 0) {
                alien.status = "dying";
                state.score += scoring.alien[alien.type] || scoring.alien.standard;
                state.sessionStats.aliensKilled[alien.type]++;
              } else if (alien.type === "tank") {
                particleSpawner.requestTankHitSpark(alien);
              }
            }
            break;
          }
          case "boss": {
            const bossEntity = entity;
            bulletPool.release(bullet);
            state.sessionStats.hits++;
            bulletRemoved = true;
            if (!bossEntity.isHit) {
              bossEntity.health--;
              state.score += scoring.boss.hit;
              soundsToPlay.add("bossHit");
              bossEntity.isHit = true;
              bossEntity.hitTimer = gameplayConfig.hitAnimationDuration;
              particleSpawner.requestBossHit(bossEntity);
            }
            break;
          }
          case "ufo": {
            const ufo = entity;
            if (ufo.isExploding) break;
            bulletPool.release(bullet);
            state.sessionStats.hits++;
            bulletRemoved = true;
            state.sessionStats.ufosKilled++;
            state.score += scoring.ufo;
            soundsToPlay.add("alienHit");
            const powerUpTypes = [
              "shield",
              "rapidFire",
              "spreadShot",
              "tripleShot",
              "laser"
            ];
            const type2 = powerUpTypes[Math.floor(Math.random() * powerUpTypes.length)];
            const powerUp = powerUpPool.get();
            if (powerUp) {
              powerUp.position = { ...ufo.position };
              powerUp.type = type2;
            }
            ufo.isExploding = true;
            break;
          }
        }
      }
      if (bulletRemoved) break;
    }
  }
  if (laserBeam) {
    const laserBounds = new Rectangle(
      laserBeam.position.x,
      laserBeam.position.y,
      laserBeam.size.width,
      laserBeam.size.height
    );
    const potentialHits = quadtree.retrieve(laserBounds);
    for (const item of potentialHits) {
      const { type, entity } = item.data;
      if (type === "player" || "isActive" in entity && !entity.isActive) continue;
      if (checkCollision(laserBeam, entity)) {
        switch (type) {
          case "alien": {
            const alien = entity;
            if (alien.status !== "dying") {
              soundsToPlay.add("alienHit");
              alien.health -= laserConfig.damage.alien;
              if (alien.health <= 0) {
                alien.status = "dying";
                alien.hitTimer = gameplayConfig.hitAnimationDuration;
                state.score += scoring.alien[alien.type] || scoring.alien.standard;
                state.sessionStats.aliensKilled[alien.type]++;
              }
            }
            break;
          }
          case "boss": {
            const bossEntity = entity;
            bossEntity.health -= laserConfig.damage.boss;
            state.score += scoring.boss.laserHit;
            if (!bossEntity.isHit) {
              soundsToPlay.add("bossHit");
              bossEntity.isHit = true;
              bossEntity.hitTimer = gameplayConfig.hitAnimationDuration;
              particleSpawner.requestBossHit(bossEntity);
            }
            break;
          }
          case "ufo": {
            const ufo = entity;
            if (ufo.isExploding) break;
            state.score += scoring.ufo;
            soundsToPlay.add("alienHit");
            state.sessionStats.ufosKilled++;
            const powerUpTypes = [
              "shield",
              "rapidFire",
              "spreadShot",
              "tripleShot",
              "laser"
            ];
            const type2 = powerUpTypes[Math.floor(Math.random() * powerUpTypes.length)];
            const powerUp = powerUpPool.get();
            if (powerUp) {
              powerUp.position = { ...ufo.position };
              powerUp.type = type2;
            }
            ufo.isExploding = true;
            break;
          }
        }
      }
    }
  }
}

// engine/ufoSystem.ts
function updateUfoSystem(state, deltaMultiplier, soundsToPlay, soundsToStop) {
  const ufoConfig = gameConfig.ufo;
  const engineConfig = gameConfig.engine;
  const ufoPool = state.pools.ufo;
  const activeUfo = ufoPool.getActiveObjects()[0];
  if (activeUfo) {
    if (activeUfo.isExploding) {
      soundsToStop.add("ufo");
      ufoPool.release(activeUfo);
      return;
    }
    activeUfo.position.x += activeUfo.velocity.x * deltaMultiplier;
    activeUfo.oscillationAngle += ufoConfig.oscillation.frequency * deltaMultiplier;
    activeUfo.position.y = activeUfo.initialY + Math.sin(activeUfo.oscillationAngle) * ufoConfig.oscillation.amplitude;
    if (activeUfo.position.x < -ufoConfig.size.width || activeUfo.position.x > engineConfig.gameWidth) {
      soundsToStop.add("ufo");
      ufoPool.release(activeUfo);
    }
  } else if (state.status === "playing") {
    const alienConfig = gameConfig.aliens;
    const spawnConfig = ufoConfig.spawnLogic;
    const activeAliens = state.pools.aliens.getActiveObjects().filter((a) => a.type !== "minion");
    if (activeAliens.length < spawnConfig.minAliensForSpawn) {
      return;
    }
    const initialAlienCount = alienConfig.formation.rows * alienConfig.formation.cols;
    const alienDensityMultiplier = Math.min(1, activeAliens.length / initialAlienCount);
    const levelBonus = (state.level - 1) * spawnConfig.levelSpawnBonus;
    const dynamicSpawnChance = (spawnConfig.baseSpawnChance + levelBonus) * alienDensityMultiplier;
    if (Math.random() < dynamicSpawnChance) {
      const fromLeft = Math.random() > ufoConfig.spawnDirectionChance;
      soundsToPlay.add("ufo");
      const newUfo = ufoPool.get();
      if (newUfo) {
        newUfo.isExploding = false;
        const startY = ufoConfig.yPosition;
        newUfo.position = {
          x: fromLeft ? -ufoConfig.size.width : engineConfig.gameWidth,
          y: startY
        };
        newUfo.velocity = { x: fromLeft ? ufoConfig.baseSpeed : -ufoConfig.baseSpeed, y: 0 };
        newUfo.initialY = startY;
        newUfo.oscillationAngle = 0;
      }
    }
  }
}

// engine/laserSystem.ts
function updateLaserSystem(state) {
  const { player, status } = state;
  const laserConfig = gameConfig.laser;
  const isGameActive = status === "playing" || status === "bossBattle";
  if (player.powerUps.laserTimer > 0 && isGameActive) {
    state.laserBeam = {
      id: "player_laser",
      position: {
        x: player.position.x + (player.size.width - laserConfig.width) / 2,
        y: 0
      },
      size: { width: laserConfig.width, height: player.position.y },
      velocity: { x: 0, y: 0 }
    };
  } else {
    state.laserBeam = null;
  }
}

// engine/particleSystem.ts
function updateParticlesSystem(state, delta, deltaMultiplier) {
  const { pools } = state;
  const particlePool = pools.particles;
  for (const p of particlePool.getActiveObjects()) {
    p.life -= delta;
    p.position.x += p.velocity.x * deltaMultiplier;
    p.position.y += p.velocity.y * deltaMultiplier;
    if (p.life <= 0) {
      particlePool.release(p);
    }
  }
}

// engine/spawnerSystem.ts
var ParticleSpawner = class {
  constructor() {
    this.queue = [];
  }
  requestAlienExplosion(entity) {
    this.queue.push({
      type: "alien_explosion",
      entity: { ...entity, position: { ...entity.position } }
    });
  }
  requestDiveTrail(entity) {
    this.queue.push({
      type: "dive_trail",
      entity: { ...entity, position: { ...entity.position } }
    });
  }
  requestBossHit(entity) {
    this.queue.push({ type: "boss_hit", entity: { ...entity, position: { ...entity.position } } });
  }
  requestBossDefeat(entity) {
    this.queue.push({
      type: "boss_defeat",
      entity: { ...entity, position: { ...entity.position } }
    });
  }
  requestTankHitSpark(entity) {
    this.queue.push({
      type: "tank_hit_spark",
      entity: { ...entity, position: { ...entity.position } }
    });
  }
  update(delta, particlePool) {
    const particleConfig = gameConfig.particles;
    const timeBudget = particleConfig.timeBudgetPerFrameMs;
    const startTime = performance.now();
    while (this.queue.length > 0) {
      const request = this.queue.shift();
      if (!request) break;
      switch (request.type) {
        case "alien_explosion": {
          const count = request.entity.type === "minion" ? particleConfig.alienExplosion.minionCount : particleConfig.alienExplosion.count;
          this.createPixelExplosion(request.entity, count, particlePool);
          break;
        }
        case "dive_trail": {
          this.createDiveTrailParticle(request.entity, particlePool);
          break;
        }
        case "boss_hit": {
          this.createBossHitExplosion(request.entity, particlePool);
          break;
        }
        case "boss_defeat": {
          this.createBossDefeatExplosion(request.entity, particlePool);
          break;
        }
        case "tank_hit_spark": {
          this.createTankHitSpark(request.entity, particlePool);
          break;
        }
      }
      if (performance.now() - startTime > timeBudget) {
        break;
      }
    }
  }
  clear() {
    this.queue = [];
  }
  // --- Particle Creation Logic ---
  createPixelExplosion(entity, count, particlePool) {
    const particleConfig = gameConfig.particles;
    const colors = particleConfig.colors;
    const color = colors[entity.type] || colors.standard;
    const props = particleConfig.alienExplosion;
    for (let i = 0; i < count; i++) {
      const particle = particlePool.get();
      if (!particle) continue;
      const size = Math.random() * (props.size.max - props.size.min) + props.size.min;
      const life = Math.random() * (props.life.max - props.life.min) + props.life.min;
      particle.position = {
        x: entity.position.x + Math.random() * entity.size.width,
        y: entity.position.y + Math.random() * entity.size.height
      };
      particle.size = { width: size, height: size };
      particle.velocity = {
        x: Math.random() * (props.velocity.max - props.velocity.min) + props.velocity.min,
        y: Math.random() * (props.velocity.max - props.velocity.min) + props.velocity.min
      };
      particle.life = life;
      particle.maxLife = life;
      particle.color = color;
    }
  }
  createDiveTrailParticle(entity, particlePool) {
    const particle = particlePool.get();
    if (!particle) return;
    const particleConfig = gameConfig.particles;
    const colors = particleConfig.colors;
    const props = particleConfig.diveTrail;
    const size = Math.random() * (props.size.max - props.size.min) + props.size.min;
    const life = Math.random() * (props.life.max - props.life.min) + props.life.min;
    particle.position = {
      x: entity.position.x + entity.size.width / 2,
      y: entity.position.y + entity.size.height / 2
    };
    particle.size = { width: size, height: size };
    particle.velocity = {
      x: Math.random() * (props.velocity.max - props.velocity.min) + props.velocity.min,
      y: Math.random() * (props.velocity.max - props.velocity.min) + props.velocity.min
    };
    particle.life = life;
    particle.maxLife = life;
    particle.color = colors[entity.type] || colors.standard;
  }
  createBossHitExplosion(boss, particlePool) {
    const particleConfig = gameConfig.particles;
    const props = particleConfig.bossHit;
    for (let i = 0; i < props.count; i++) {
      const particle = particlePool.get();
      if (!particle) continue;
      const size = Math.random() * (props.size.max - props.size.min) + props.size.min;
      const life = Math.random() * (props.life.max - props.life.min) + props.life.min;
      particle.position = {
        x: boss.position.x + Math.random() * boss.size.width,
        y: boss.position.y + Math.random() * boss.size.height
      };
      particle.size = { width: size, height: size };
      particle.velocity = {
        x: Math.random() * (props.velocity.max - props.velocity.min) + props.velocity.min,
        y: Math.random() * (props.velocity.max - props.velocity.min) + props.velocity.min
      };
      particle.life = life;
      particle.maxLife = life;
      particle.color = particleConfig.colors.bossHit;
    }
  }
  createTankHitSpark(entity, particlePool) {
    const particleConfig = gameConfig.particles;
    const props = particleConfig.tankHit;
    const color = particleConfig.colors.tankHit;
    for (let i = 0; i < props.count; i++) {
      const particle = particlePool.get();
      if (!particle) continue;
      const size = Math.random() * (props.size.max - props.size.min) + props.size.min;
      const life = Math.random() * (props.life.max - props.life.min) + props.life.min;
      particle.position = {
        x: entity.position.x + Math.random() * entity.size.width,
        y: entity.position.y + Math.random() * entity.size.height
      };
      particle.size = { width: size, height: size };
      particle.velocity = {
        x: Math.random() * (props.velocity.max - props.velocity.min) + props.velocity.min,
        y: Math.random() * (props.velocity.max - props.velocity.min) + props.velocity.min
      };
      particle.life = life;
      particle.maxLife = life;
      particle.color = color;
    }
  }
  createBossDefeatExplosion(boss, particlePool) {
    const particleConfig = gameConfig.particles;
    const props = particleConfig.bossDefeat;
    const colors = particleConfig.colors.bossDefeat;
    for (let i = 0; i < props.count; i++) {
      const particle = particlePool.get();
      if (!particle) continue;
      const angle = Math.random() * Math.PI * 2;
      const speed = Math.random() * (props.velocity.max - props.velocity.min) + props.velocity.min;
      const size = Math.random() * (props.size.max - props.size.min) + props.size.min;
      const life = Math.random() * (props.life.max - props.life.min) + props.life.min;
      particle.position = {
        x: boss.position.x + boss.size.width / 2,
        y: boss.position.y + boss.size.height / 2
      };
      particle.size = { width: size, height: size };
      particle.velocity = { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed };
      particle.life = life;
      particle.maxLife = life;
      particle.color = colors[Math.floor(Math.random() * colors.length)];
    }
  }
};

// engine/aiSystem.ts
function runDemoAISystem(state) {
  const { player, pools } = state;
  const { gameWidth, gameHeight } = gameConfig.engine;
  const aliens = pools.aliens.getActiveObjects();
  const alienBullets = pools.alienBullets.getActiveObjects();
  const playerConfig = gameConfig.player;
  const alienConfig = gameConfig.aliens;
  const aiConfig = gameConfig.ai;
  const keysPressed = { ArrowLeft: false, ArrowRight: false };
  let isFiring = false;
  const threateningBullet = alienBullets.filter(
    (b) => b.position.y > gameHeight * aiConfig.bulletDetectionYFactor && b.position.y < player.position.y + aiConfig.bulletDetectionYOffset
  ).sort((a, b) => player.position.y - a.position.y - (player.position.y - b.position.y))[0];
  if (threateningBullet && Math.abs(threateningBullet.position.x - (player.position.x + player.size.width / 2)) < player.size.width * aiConfig.evasionSensitivity) {
    if (threateningBullet.position.x < player.position.x + player.size.width / 2) {
      keysPressed["ArrowRight"] = true;
    } else {
      keysPressed["ArrowLeft"] = true;
    }
    return {
      keysPressed,
      isFiring: false,
      mousePosition: { x: 0, y: 0 },
      activeInputMethod: "keyboard"
    };
  }
  if (aliens.length > 0) {
    const bottomAliens = aliens.reduce((acc, alien) => {
      const col = Math.round(
        alien.initialFormationPosition.x / (alienConfig.size.width + alienConfig.formation.spacing.x)
      );
      if (!acc[col] || acc[col].position.y < alien.position.y) {
        acc[col] = alien;
      }
      return acc;
    }, {});
    const targetableAliens = Object.values(bottomAliens);
    const target = targetableAliens[Math.floor(Math.random() * targetableAliens.length)];
    if (target) {
      const playerCenterX = player.position.x + playerConfig.size.width / 2;
      const targetCenterX = target.position.x + target.size.width / 2;
      if (playerCenterX < targetCenterX - aiConfig.targetingTolerance) {
        keysPressed["ArrowRight"] = true;
      } else if (playerCenterX > targetCenterX + aiConfig.targetingTolerance) {
        keysPressed["ArrowLeft"] = true;
      }
    }
  } else {
    const playerCenterX = player.position.x + playerConfig.size.width / 2;
    if (playerCenterX < gameWidth / 2 - aiConfig.centeringTolerance) {
      keysPressed["ArrowRight"] = true;
    } else if (playerCenterX > gameWidth / 2 + aiConfig.centeringTolerance) {
      keysPressed["ArrowLeft"] = true;
    }
  }
  isFiring = aliens.length > 0;
  return { keysPressed, isFiring, mousePosition: { x: 0, y: 0 }, activeInputMethod: "keyboard" };
}
export {
  ParticleSpawner,
  Rectangle,
  gameConfig,
  generateManifestChunk,
  getInitialDevSettings,
  getLevelDesign,
  getMergedLevelSettings,
  handleShootingSystem,
  initializeGameState,
  levelDesigns,
  runDemoAISystem,
  setupBossSystem,
  updateAliensSystem,
  updateBossSystem,
  updateBulletsSystem,
  updateCollisionSystem,
  updateLaserSystem,
  updateParticlesSystem,
  updatePlayerSystem,
  updatePowerUpsSystem,
  updateUfoSystem
};
