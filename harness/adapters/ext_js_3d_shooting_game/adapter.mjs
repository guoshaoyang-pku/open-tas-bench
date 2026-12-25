import crypto from "node:crypto";
import {
  Vector3,
  EnemyManager,
  Boss,
  BulletPool,
  BossBulletPool,
  checkBulletEnemyCollisions,
  checkPlayerEnemyCollision,
  checkBulletBossCollisions,
  checkBossBulletPlayerCollision,
  PartsManager,
  setRngSeed,
  getRngState
} from "./core_bundle.mjs";

export const GAME_ID = "ext_js_3d_shooting_game";
export const UPSTREAM_REPO = "https://github.com/hayato-kishikawa/3d-shooting-game";
export const COMMIT_SHA = "a9ecec65293ec63a70d2f07827bc2d52c7f7c907";
export const UPSTREAM_COMMIT_SHORT = "a9ecec65293e";
export const TICK_RATE_HZ = 60;
export const DT = 1 / TICK_RATE_HZ;
export const MAX_TICKS = 10800; // 180s max budget

export const PLAY_AREA = { minX: -7, maxX: 7, minZ: -9, maxZ: 5 };
export const PLAYER_RADIUS = 1.0;
export const ENEMY_RADIUS = 1.0;
export const BULLET_RADIUS = 0.15;
export const BOSS_RADIUS = 3.0;
export const STAGE_SEQUENCE = ["dreadnought", "destroyer", "annihilator"];
export const BOSS_CORE_DROPS = { dreadnought: 1, destroyer: 1, annihilator: 3 };
export const STAGE1_BOSS_DELAY_TICKS = 900; // 15s (Game.ts)
export const NEXT_BOSS_DELAY_TICKS = 300;   // 5s (Game.ts)
export const BOSS_SPAWN_POS = { x: 0, y: 0, z: -20 };
export const DEFAULT_AIM_LERP = 0.35;

export const BOSS_CONFIGS = {
  dreadnought: {
    hp: 50,
    fireInterval: 1.8,
    spreadThreshold: 0.5,
    spreadCount: 3,
    rushThreshold: 0.3,
    rushSpeed: 15,
    rushInterval: 4.0,
    movementType: "sway",
    swayAmplitude: 4,
    swayPeriod: 3.0
  },
  destroyer: {
    hp: 120,
    fireInterval: 0.8,
    spreadThreshold: 0.4,
    spreadCount: 5,
    rushThreshold: 0,
    rushSpeed: 0,
    rushInterval: 0,
    movementType: "strafe",
    strafeRadius: 6,
    strafePeriod: 4.0
  },
  annihilator: {
    hp: 250,
    fireInterval: 1.2,
    spreadThreshold: 0.5,
    spreadCount: 7,
    rushThreshold: 0.5,
    rushSpeed: 20,
    rushInterval: 10.0,
    movementType: "tracking",
    swayAmplitude: 2,
    swayPeriod: 2.0
  }
};

function installMemoryLocalStorage() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(String(k), String(v)); },
    removeItem: (k) => { store.delete(String(k)); },
    clear: () => { store.clear(); }
  };
}

export function sha256Prefixed(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

export function encodeAction(move, fire, ax, az, buyPart = null) {
  const m = move || "0";
  const f = fire ? "1" : "0";
  const base = `${m}:${f}:${Number(ax).toFixed(2)}:${Number(az).toFixed(2)}`;
  return buyPart ? `buy:${buyPart}|${base}` : base;
}

export function decodeAction(str) {
  let buyPart = null;
  let rest = str;
  if (str.startsWith("buy:")) {
    const idx = str.indexOf("|");
    buyPart = str.slice(4, idx);
    rest = str.slice(idx + 1);
  }
  const [move, fireStr, axStr, azStr] = rest.split(":");
  return {
    buyPart,
    move: move === "0" ? "" : move,
    fire: fireStr === "1",
    ax: Number(axStr),
    az: Number(azStr)
  };
}

export class GameEnv {
  constructor(seed = 42, maxTicks = MAX_TICKS) {
    this.seed = Number(seed) >>> 0 || 42;
    this.maxTicks = maxTicks;
    this.reset(this.seed);
  }

  reset(seed = this.seed) {
    this.seed = Number(seed) >>> 0 || 42;
    installMemoryLocalStorage();
    setRngSeed(this.seed);

    this.bullets = new BulletPool();
    this.enemies = new EnemyManager();
    this.bossBullets = new BossBulletPool();
    this.boss = new Boss();
    this.partsManager = new PartsManager();

    this.playerPos = new Vector3(0, 0, 0);
    this.aimPoint = new Vector3(0, 0, 0);
    this.playerProxy = { position: this.playerPos };
    this.fireCooldown = 0;

    this.hp = 100;
    this.score = 0;
    this.tick = 0;
    this.currentStage = 1;
    this.bossActive = false;
    this.currentBossType = null;
    this.bossSpawnCountdown = STAGE1_BOSS_DELAY_TICKS;
    this.bossesDefeated = [];
    this.isGameOver = false;
    this.isFinalVictory = false;
    this.endReason = null;

    // Metrics
    this.shotsFired = 0;
    this.shotsHitEnemy = 0;
    this.shotsHitBoss = 0;
    this.enemyCollisions = 0;
    this.bossBulletHits = 0;
    this.bossDamageDealt = 0;
    this.maxBossBulletsOnScreen = 0;
    this.totalBossBulletsSpawned = 0;
    this.maxEnemiesOnScreen = 0;
    this.upgradesPurchased = [];
    this.bossSpawnTicks = {};
    this.bossDefeatTicks = {};
    this.deaths = 0;

    this.actions = [];
    this._tmpDir = new Vector3();
    this._tmpOrigin = new Vector3();
  }

  getMoveSpeed() {
    const boosterStats = this.partsManager.getCurrentStats("booster");
    return boosterStats?.moveSpeed ?? 12;
  }

  getFireInterval() {
    const multiStats = this.partsManager.getCurrentStats("multi_shot");
    return multiStats?.fireInterval ?? 0.18;
  }

  getWeaponParams() {
    const laserStats = this.partsManager.getCurrentStats("laser_cannon");
    const multiStats = this.partsManager.getCurrentStats("multi_shot");
    return {
      bulletSpeed: laserStats?.bulletSpeed ?? 40,
      range: laserStats?.range ?? 50,
      bulletCount: multiStats?.bulletCount ?? 1,
      spreadAngle: multiStats?.spreadAngle ?? 0,
      fireInterval: multiStats?.fireInterval ?? 0.18
    };
  }

  _spawnBoss(type) {
    this.bossActive = true;
    this.currentBossType = type;
    this.bossSpawnTicks[type] = this.tick;
    this.enemies.setSpawningEnabled(false);

    const pos = new Vector3(BOSS_SPAWN_POS.x, BOSS_SPAWN_POS.y, BOSS_SPAWN_POS.z);
    this.boss.spawn(pos, type, (origin, direction) => {
      this.bossBullets.fire(origin, direction);
      this.totalBossBulletsSpawned += 1;
    });
  }

  _handleBossDefeat() {
    const defeatedType = this.currentBossType;
    this.bossActive = false;
    this.bossesDefeated.push(defeatedType);
    this.bossDefeatTicks[defeatedType] = this.tick;

    const coreCount = defeatedType ? BOSS_CORE_DROPS[defeatedType] : 1;
    this.partsManager.addBossCore(coreCount);
    this.score += 100;
    this.partsManager.addScore(100);

    if (this.currentStage === 3) {
      this.isFinalVictory = true;
      this.endReason = "all_bosses_cleared";
    } else {
      // Auto-press Space on StageClear -> proceedToNextStage() (Game.ts)
      this.currentStage += 1;
      this.enemies.setSpawningEnabled(true);
      this.bossSpawnCountdown = NEXT_BOSS_DELAY_TICKS;
    }
    this.currentBossType = null;
  }

  _firePlayer() {
    const wp = this.getWeaponParams();
    const direction = this._tmpDir.copy(this.aimPoint).sub(this.playerPos);
    direction.y = 0;
    if (direction.lengthSq() === 0) {
      direction.set(0, 0, 1);
    }
    direction.normalize();

    const origin = this._tmpOrigin.copy(this.playerPos);
    origin.y += 0.15;
    origin.addScaledVector(direction, 0.9);

    if (wp.bulletCount === 1) {
      this.bullets.fire(origin.clone(), direction.clone(), wp.bulletSpeed, wp.range);
      this.shotsFired += 1;
    } else {
      const spreadRad = (wp.spreadAngle * Math.PI) / 180;
      const angleStep = (spreadRad * 2) / (wp.bulletCount - 1);
      const startAngle = -spreadRad;
      for (let i = 0; i < wp.bulletCount; i++) {
        const angle = startAngle + angleStep * i;
        const spreadDir = direction.clone();
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const x = spreadDir.x * cos - spreadDir.z * sin;
        const z = spreadDir.x * sin + spreadDir.z * cos;
        spreadDir.set(x, spreadDir.y, z).normalize();
        this.bullets.fire(origin.clone(), spreadDir, wp.bulletSpeed, wp.range);
        this.shotsFired += 1;
      }
    }
  }

  step(actionStr) {
    if (this.isGameOver || this.isFinalVictory) {
      return this.getMetrics();
    }

    const act = typeof actionStr === "string" ? decodeAction(actionStr) : actionStr;
    const encoded = typeof actionStr === "string"
      ? actionStr
      : encodeAction(act.move, act.fire, act.ax, act.az, act.buyPart);
    this.actions.push(encoded);

    // Optional legal upgrade via PartsManager
    if (act.buyPart && this.partsManager.canUpgrade(act.buyPart)) {
      const ok = this.partsManager.upgrade(act.buyPart);
      if (ok) {
        this.upgradesPurchased.push({
          tick: this.tick,
          part: act.buyPart,
          level: this.partsManager.getPartLevel(act.buyPart)
        });
      }
    }

    // Spawn boss timer (matches Game.ts setTimeout 15s / 5s)
    if (!this.bossActive && this.bossSpawnCountdown > 0) {
      this.bossSpawnCountdown -= 1;
      if (this.bossSpawnCountdown === 0 && this.currentStage <= 3) {
        this._spawnBoss(STAGE_SEQUENCE[this.currentStage - 1]);
      }
    }

    // Player movement (Player.ts exact formula)
    const moveX = (act.move.includes("D") ? 1 : 0) - (act.move.includes("A") ? 1 : 0);
    const moveZ = (act.move.includes("S") ? 1 : 0) - (act.move.includes("W") ? 1 : 0);
    if (moveX !== 0 || moveZ !== 0) {
      const len = Math.hypot(moveX, moveZ);
      const speed = this.getMoveSpeed();
      this.playerPos.x += (moveX / len) * speed * DT;
      this.playerPos.z += (moveZ / len) * speed * DT;
    }
    this.playerPos.x = Math.max(PLAY_AREA.minX, Math.min(PLAY_AREA.maxX, this.playerPos.x));
    this.playerPos.z = Math.max(PLAY_AREA.minZ, Math.min(PLAY_AREA.maxZ, this.playerPos.z));

    // Player aim lerp (Player.ts exact formula: AIM_LERP = 0.35)
    this.aimPoint.lerp(new Vector3(act.ax, 0, act.az), DEFAULT_AIM_LERP);

    // Player fire (Player.ts exact cooldown)
    this.fireCooldown = Math.max(0, this.fireCooldown - DT);
    if (act.fire && this.fireCooldown <= 0) {
      this._firePlayer();
      this.fireCooldown = this.getFireInterval();
    }

    // Bullets & enemies update
    this.bullets.update(DT);
    this.enemies.update(DT);

    const activeEnemiesCount = this.enemies.getActiveEnemies().length;
    if (activeEnemiesCount > this.maxEnemiesOnScreen) {
      this.maxEnemiesOnScreen = activeEnemiesCount;
    }

    // Bullet vs Enemy collisions (Game.ts)
    const bulletHits = checkBulletEnemyCollisions(
      this.bullets.getActiveBullets(),
      this.enemies.getActiveEnemies()
    );
    bulletHits.forEach((hit) => {
      if (!hit.bullet.isActive() || !hit.enemy.isActive()) return;
      hit.bullet.deactivate();
      hit.enemy.deactivate();
      this.enemies.incrementKillCount();
      this.shotsHitEnemy += 1;
      this.score += 10;
      this.partsManager.addScore(10);
    });

    // Player vs Enemy collisions (Game.ts)
    const playerHit = checkPlayerEnemyCollision(this.playerProxy, this.enemies.getActiveEnemies());
    if (playerHit) {
      playerHit.deactivate();
      this.enemyCollisions += 1;
      this.hp -= 10;
      if (this.hp <= 0) {
        this.hp = 0;
        this.deaths = 1;
        this.isGameOver = true;
        this.endReason = "game_over_enemy_collision";
      }
    }

    // Boss update & collisions (Game.ts)
    if (!this.isGameOver && this.boss.isActive()) {
      this.boss.update(DT, this.playerPos);
      this.bossBullets.update(DT);

      const bbCount = this.bossBullets.getActiveBullets().length;
      if (bbCount > this.maxBossBulletsOnScreen) {
        this.maxBossBulletsOnScreen = bbCount;
      }

      const bossHits = checkBulletBossCollisions(this.bullets.getActiveBullets(), this.boss);
      for (const bullet of bossHits) {
        if (!bullet.isActive()) continue;
        bullet.deactivate();
        this.shotsHitBoss += 1;
        this.bossDamageDealt += 10;
        const defeated = this.boss.takeDamage(10);
        if (defeated) {
          this._handleBossDefeat();
          break;
        }
      }

      if (!this.isFinalVictory && this.boss.isActive()) {
        const bossBulletHit = checkBossBulletPlayerCollision(
          this.bossBullets.getActiveBullets(),
          this.playerProxy
        );
        if (bossBulletHit) {
          bossBulletHit.deactivate();
          this.bossBulletHits += 1;
          this.hp -= bossBulletHit.getDamage();
          if (this.hp <= 0) {
            this.hp = 0;
            this.deaths = 1;
            this.isGameOver = true;
            this.endReason = "game_over_boss_bullet";
          }
        }
      }
    }

    this.tick += 1;
    if (!this.isGameOver && !this.isFinalVictory && this.tick >= this.maxTicks) {
      this.isGameOver = true;
      this.endReason = "timeout";
    }
    return this.getMetrics();
  }

  getDeterminismHash() {
    const actionsStr = this.actions.join("\n");
    const payload = JSON.stringify({
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      seed: this.seed,
      rng_final: getRngState(),
      tick: this.tick,
      score: this.score,
      hp: this.hp,
      stage: this.currentStage,
      bosses_defeated: this.bossesDefeated,
      boss_hp: this.boss.isActive() ? this.boss.currentHP : 0,
      px: Number(this.playerPos.x.toFixed(6)),
      pz: Number(this.playerPos.z.toFixed(6)),
      kills: this.enemies.getKillCount(),
      shots_fired: this.shotsFired,
      shots_hit_enemy: this.shotsHitEnemy,
      shots_hit_boss: this.shotsHitBoss,
      enemy_collisions: this.enemyCollisions,
      boss_bullet_hits: this.bossBulletHits,
      actions_sha256: sha256Prefixed(actionsStr)
    });
    return sha256Prefixed(payload);
  }

  getActionsHash() {
    return sha256Prefixed(this.actions.join("\n"));
  }

  getMetrics() {
    const shotsHitTotal = this.shotsHitEnemy + this.shotsHitBoss;
    const accuracy = this.shotsFired > 0 ? Number(((shotsHitTotal / this.shotsFired) * 100).toFixed(2)) : 0;
    return {
      cleared: this.isFinalVictory,
      is_game_over: this.isGameOver,
      end_reason: this.endReason,
      stage_reached: this.currentStage,
      bosses_defeated: [...this.bossesDefeated],
      bosses_defeated_count: this.bossesDefeated.length,
      current_boss: this.currentBossType,
      boss_hp_at_end: this.boss.isActive() ? this.boss.currentHP : 0,
      final_score: this.score,
      enemies_killed: this.enemies.getKillCount(),
      boss_damage_dealt: this.bossDamageDealt,
      shots_fired: this.shotsFired,
      shots_hit_enemy: this.shotsHitEnemy,
      shots_hit_boss: this.shotsHitBoss,
      shots_hit_total: shotsHitTotal,
      accuracy_pct: accuracy,
      hits_taken: this.enemyCollisions + this.bossBulletHits,
      enemy_collisions: this.enemyCollisions,
      boss_bullet_hits: this.bossBulletHits,
      deaths: this.deaths,
      hp_end: this.hp,
      boss_cores_earned: this.partsManager.getBossCore(),
      upgrades_purchased: [...this.upgradesPurchased],
      max_boss_bullets_on_screen: this.maxBossBulletsOnScreen,
      total_boss_bullets_spawned: this.totalBossBulletsSpawned,
      max_enemies_on_screen: this.maxEnemiesOnScreen,
      boss_spawn_ticks: { ...this.bossSpawnTicks },
      boss_defeat_ticks: { ...this.bossDefeatTicks },
      frames_or_moves: this.tick
    };
  }
}

export function replayActions(seed, actions, maxTicks = MAX_TICKS) {
  const env = new GameEnv(seed, maxTicks);
  for (let i = 0; i < actions.length; i++) {
    env.step(actions[i]);
    if (env.isGameOver || env.isFinalVictory) break;
  }
  return {
    env,
    metrics: env.getMetrics(),
    actions_sha256: env.getActionsHash(),
    determinism_hash: env.getDeterminismHash()
  };
}
