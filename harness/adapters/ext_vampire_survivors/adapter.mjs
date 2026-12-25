import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const UPSTREAM_DIR = '/tmp/open-tas-ext-batch9/canvas-vampire-survivors';
export const PINNED_SHA = 'e616704889e57efc9c1f49098786a95c364008d3';
export const TICK_RATE_HZ = 60;
export const DT = 1 / TICK_RATE_HZ;

function u(rel) {
  return pathToFileURL(path.join(UPSTREAM_DIR, rel)).href;
}

const { CONFIG, Difficulty, GameState } = await import(u('src/config.js'));
const { BOSSES, ENEMIES, PASSIVES, WAVES, WEAPONS } = await import(u('src/data.js'));
const { Enemy, ExpOrb, Player, findEnemyDef, registerWeaponClass } = await import(u('src/entities.js'));
const { Weapon } = await import(u('src/weapons.js'));
const { SpatialHash } = await import(u('src/spatial-hash.js'));
const { getBossesFor, getStageModifiers, getWavesFor, pickWeighted } = await import(u('src/stages.js'));

registerWeaponClass(Weapon);

function createLcg(seed) {
  let state = (seed >>> 0) || 1;
  return {
    nextFloat() {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 0x100000000;
    },
    getState() {
      return state >>> 0;
    },
  };
}

function parseAction(action) {
  const raw = typeof action === 'string' ? action.trim().toUpperCase() : 'N';
  let mx = 0;
  let my = 0;
  if (raw.includes('L')) mx -= 1;
  if (raw.includes('R')) mx += 1;
  if (raw.includes('U')) my -= 1;
  if (raw.includes('D')) my += 1;
  if (mx !== 0 && my !== 0) {
    const inv = 1 / Math.SQRT2;
    mx *= inv;
    my *= inv;
  }
  let choiceIdx = 0;
  if (raw.includes('1')) choiceIdx = 1;
  else if (raw.includes('2')) choiceIdx = 2;
  return { raw: raw || 'N', mx, my, choiceIdx };
}

function round(v, d = 3) {
  const m = 10 ** d;
  return Math.round(v * m) / m;
}

function rollUpgradeChoices(player, rng) {
  const pool = [];
  const hasRoom = player.weapons.length < CONFIG.MAX_WEAPONS;
  for (const w of Object.values(WEAPONS)) {
    if (w.id === 'retro_blaster') continue;
    const existing = player.weapons.find((pw) => pw.id === w.id);
    if (existing) {
      if (existing.level < CONFIG.WEAPON_MAX_LEVEL) {
        pool.push({ type: 'weapon', data: w });
      }
    } else if (hasRoom) {
      pool.push({ type: 'weapon', data: w });
    }
  }
  const passiveIds = Object.keys(player.passives);
  for (const p of Object.values(PASSIVES)) {
    const existing = player.passives[p.id];
    if (existing) {
      if (existing.count < CONFIG.PASSIVE_MAX_STACK) {
        pool.push({ type: 'passive', data: p });
      }
    } else if (passiveIds.length < CONFIG.MAX_PASSIVES) {
      pool.push({ type: 'passive', data: p });
    }
  }
  const picked = [];
  while (picked.length < 3 && pool.length > 0) {
    const idx = Math.floor(rng.nextFloat() * pool.length);
    picked.push(pool.splice(idx, 1)[0]);
  }
  return picked;
}

export function createVampireEnv({
  seed = 42,
  stageId = 'crypt',
  difficulty = 'nightmare',
  maxTicks = 7200,
  initialWeapon = 'WHIP',
} = {}) {
  const rng = createLcg(seed);
  const diffKey = String(difficulty).toUpperCase();
  const diffObj = Difficulty[diffKey] || Difficulty.NORMAL;
  const stageMods = getStageModifiers(stageId);
  const stageWaves = getWavesFor(stageId);
  const stageBosses = getBossesFor(stageId);

  const player = new Player(
    (CONFIG.ARENA_WIDTH ?? CONFIG.CANVAS_WIDTH) / 2,
    (CONFIG.ARENA_HEIGHT ?? CONFIG.CANVAS_HEIGHT) / 2
  );
  player.weapons.push(new Weapon(WEAPONS[initialWeapon] || WEAPONS.WHIP));

  let moveVec = { x: 0, y: 0 };
  let frame = 0;
  let deathTick = null;
  let pendingLevelUps = 0;
  let pendingChoices = null;
  let spawnAccumulator = 0;
  let coldTickAccum = 0;
  let currentWave = stageWaves[0] || WAVES[0];
  let bossesSpawned = new Set();
  let bossesDefeated = {};
  let bossesSpawnedList = [];
  let maxEnemiesActive = 0;

  const game = {
    state: GameState.PLAYING,
    gameTime: 0,
    kills: 0,
    enemies: [],
    projectiles: [],
    enemyProjectiles: [],
    expOrbs: [],
    particles: [],
    floatingTexts: [],
    mines: [],
    player,
    spatial: new SpatialHash(CONFIG.SPATIAL_CELL_SIZE),
    stageId,
    stageMods,
    stageWaves,
    stageBosses,
    enemyDmgMult: diffObj.dmgMult,
    save: { settings: { difficulty, reducedMotion: true, criticalFlash: false, screenShake: false } },
    run: {
      tookAnyDamage: false,
      longestUnhit: 0,
      orbsCollected: 0,
      passivesPicked: 0,
      bossesDefeated,
      maxedWeaponCount: 0,
    },
    input: {
      getMoveVector: () => moveVec,
    },
    audio: new Proxy({}, { get: () => () => {} }),
    effects: new Proxy({}, { get: () => () => {} }),
    haptics: new Proxy({}, { get: () => () => {} }),
    createFloatingText() {},
    createParticles() {},
    shake() {},
    onPlayerHurt() {},
    dropExp(x, y, val) {
      game.expOrbs.push(new ExpOrb(x, y, val));
    },
    onLevelUp() {
      pendingLevelUps += 1;
    },
  };

  function withSeededRandom(fn) {
    const orig = Math.random;
    Math.random = () => rng.nextFloat();
    try {
      return fn();
    } finally {
      Math.random = orig;
    }
  }

  function computeMults() {
    const timeDiff = 1 + Math.floor(game.gameTime / 60) * 0.3;
    const stageHpMult = stageMods?.enemyHpMult ?? 1;
    return {
      hpMult: diffObj.hpMult * timeDiff * stageHpMult,
      dmgMult: diffObj.dmgMult * timeDiff,
      spawnMult: diffObj.spawnMult,
    };
  }

  function selectWave() {
    const t = game.gameTime;
    let match = stageWaves[stageWaves.length - 1] || WAVES[WAVES.length - 1];
    for (const w of stageWaves) {
      if (t >= w.from && t < w.to) {
        match = w;
        break;
      }
    }
    return match;
  }

  function applyColdTick(dt) {
    if (!stageMods?.coldTickInterval || player.dead) return;
    coldTickAccum += dt;
    while (coldTickAccum >= stageMods.coldTickInterval) {
      coldTickAccum -= stageMods.coldTickInterval;
      const dmg = stageMods.coldTickDamage || 1;
      player.hp = Math.max(1, player.hp - dmg);
    }
  }

  function applyUpgrade(choice) {
    if (!choice) return;
    if (choice.type === 'weapon') {
      const existing = player.weapons.find((w) => w.id === choice.data.id);
      if (existing) {
        const prevLvl = existing.level;
        existing.levelUp();
        if (existing.level >= CONFIG.WEAPON_MAX_LEVEL && prevLvl < CONFIG.WEAPON_MAX_LEVEL) {
          game.run.maxedWeaponCount += 1;
        }
      } else {
        player.weapons.push(new Weapon(choice.data));
      }
    } else {
      player.passives[choice.data.id] ??= { def: choice.data, count: 0 };
      if (player.passives[choice.data.id].count < CONFIG.PASSIVE_MAX_STACK) {
        player.passives[choice.data.id].count += 1;
        player.recalculateStats();
        game.run.passivesPicked += 1;
      }
    }
  }

  function onEnemyKilled(e, hpMult, dmgMult) {
    game.kills += 1;
    game.dropExp(e.x, e.y, e.expValue);
    if (e.boss) {
      bossesDefeated[e.id] = true;
    }
    if (e.splitter && e.type?.splitInto) {
      const childDef = findEnemyDef(e.type.splitInto);
      if (childDef) {
        const n = e.type.splitCount || 2;
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2;
          game.enemies.push(
            new Enemy(e.x + Math.cos(a) * 14, e.y + Math.sin(a) * 14, childDef, hpMult, dmgMult)
          );
        }
      }
    }
  }

  function spawnOne(pool, hpMult, dmgMult) {
    const frnd = () => rng.nextFloat();
    const pick = pickWeighted(pool, stageId, frnd) || pool[Math.floor(frnd() * pool.length)];
    const type = findEnemyDef(pick) || ENEMIES.BAT;
    const angle = frnd() * Math.PI * 2;
    const dist = CONFIG.SPAWN_RADIUS + frnd() * 120;
    const x = player.x + Math.cos(angle) * dist;
    const y = player.y + Math.sin(angle) * dist;
    game.enemies.push(new Enemy(x, y, type, hpMult, dmgMult));
  }

  function spawnBoss(bossDef, hpMult, dmgMult) {
    const angle = rng.nextFloat() * Math.PI * 2;
    const d = CONFIG.SPAWN_RADIUS * 0.8;
    const x = player.x + Math.cos(angle) * d;
    const y = player.y + Math.sin(angle) * d;
    game.enemies.push(new Enemy(x, y, bossDef, hpMult, dmgMult));
    bossesSpawnedList.push({ id: bossDef.id, tick: frame, time: round(game.gameTime, 2) });
  }

  function step(action) {
    if (player.dead || frame >= maxTicks) return getState();

    const parsed = parseAction(action);
    moveVec = { x: parsed.mx, y: parsed.my };

    withSeededRandom(() => {
      // Handle pending level-up synchronously if one is queued
      if (pendingLevelUps > 0) {
        if (!pendingChoices) pendingChoices = rollUpgradeChoices(player, rng);
        const idx = Math.min(parsed.choiceIdx, Math.max(0, pendingChoices.length - 1));
        if (pendingChoices[idx]) applyUpgrade(pendingChoices[idx]);
        pendingChoices = null;
        pendingLevelUps -= 1;
      }

      frame += 1;
      game.gameTime = frame * DT;
      const { hpMult, dmgMult, spawnMult } = computeMults();
      game.enemyDmgMult = dmgMult;
      currentWave = selectWave();

      player.update(DT, game);
      if (player.dead) {
        if (deathTick === null) deathTick = frame;
        game.state = GameState.GAMEOVER;
        return;
      }

      applyColdTick(DT);
      game.spatial.insertAll(game.enemies);

      // Enemies
      for (let i = game.enemies.length - 1; i >= 0; i--) {
        const e = game.enemies[i];
        e.update(DT, game);
        const d = Math.hypot(e.x - player.x, e.y - player.y);
        if (d < e.size + player.size && !player.invincible) {
          player.takeDamage(e.damage, game);
        }
        if (e.hp <= 0) {
          onEnemyKilled(e, hpMult, dmgMult);
          game.enemies.splice(i, 1);
          continue;
        }
        if (d > CONFIG.DESPAWN_RADIUS && !e.boss) {
          game.enemies.splice(i, 1);
        }
      }

      // Projectiles
      for (let i = game.projectiles.length - 1; i >= 0; i--) {
        const p = game.projectiles[i];
        p.update(DT, game);
        if (p.shouldRemove) {
          game.projectiles.splice(i, 1);
          continue;
        }
        const range = p.size + 32;
        for (const enemy of game.spatial.queryRect(p.x, p.y, range)) {
          if (p.hitEnemies.has(enemy)) continue;
          const d = Math.hypot(p.x - enemy.x, p.y - enemy.y);
          if (d < enemy.size + p.size) {
            let dmg = p.damage;
            const chance = player.getCritChance();
            if (chance > 0 && rng.nextFloat() < chance) dmg *= 2;
            enemy.takeDamage(dmg);
            p.hitEnemies.add(enemy);
            if (!p.piercing) {
              p._onEnd?.(game);
              p.shouldRemove = true;
              break;
            }
          }
        }
      }

      // Enemy projectiles
      for (let i = game.enemyProjectiles.length - 1; i >= 0; i--) {
        const ep = game.enemyProjectiles[i];
        ep.update(DT, game);
        if (ep.shouldRemove) game.enemyProjectiles.splice(i, 1);
      }

      // Mines
      for (let i = game.mines.length - 1; i >= 0; i--) {
        const m = game.mines[i];
        m.update(DT, game);
        if (m.shouldRemove) game.mines.splice(i, 1);
      }

      // Exp orbs
      for (let i = game.expOrbs.length - 1; i >= 0; i--) {
        const o = game.expOrbs[i];
        const lvlBefore = player.level;
        o.update(DT, game);
        if (player.level > lvlBefore) {
          pendingLevelUps += player.level - lvlBefore;
        }
        if (o.shouldRemove) game.expOrbs.splice(i, 1);
      }

      // Spawn director
      const waveMult = currentWave.spawnMult || 1;
      const maxEnemies = Math.min(CONFIG.MAX_ENEMIES, 20 + Math.floor(game.gameTime / 10));
      const interval = Math.max(0.2, 1.2 - game.gameTime / 200) / (spawnMult * waveMult);
      spawnAccumulator += DT;
      while (spawnAccumulator >= interval && game.enemies.length < maxEnemies) {
        spawnAccumulator -= interval;
        spawnOne(currentWave.pool, hpMult, dmgMult);
      }

      for (const boss of stageBosses) {
        if (game.gameTime >= boss.spawnAt && !bossesSpawned.has(boss.id)) {
          bossesSpawned.add(boss.id);
          spawnBoss(boss, hpMult, dmgMult);
        }
      }

      if (game.enemies.length > maxEnemiesActive) {
        maxEnemiesActive = game.enemies.length;
      }

      if (player.dead && deathTick === null) {
        deathTick = frame;
        game.state = GameState.GAMEOVER;
      }
    });

    return getState();
  }

  function getPendingChoices() {
    if (pendingLevelUps > 0 && !pendingChoices) {
      pendingChoices = rollUpgradeChoices(player, rng);
    }
    return pendingChoices || [];
  }

  function getState() {
    return {
      frame,
      timeSurvived: round(game.gameTime, 3),
      waveLabel: currentWave?.label || 'Opening',
      hp: round(player.hp, 2),
      maxHp: round(player.maxHp, 2),
      x: round(player.x, 2),
      y: round(player.y, 2),
      level: player.level,
      exp: round(player.exp, 2),
      kills: game.kills,
      enemies: game.enemies.length,
      enemyProjectiles: game.enemyProjectiles.length,
      orbs: game.expOrbs.length,
      weapons: player.weapons.map((w) => ({ id: w.id, level: w.level })),
      passives: Object.fromEntries(
        Object.entries(player.passives).map(([k, v]) => [k, v.count])
      ),
      dead: Boolean(player.dead),
      deathTick,
      pendingLevelUps,
      bossesSpawned: bossesSpawnedList.slice(),
      bossesDefeated: Object.keys(bossesDefeated),
      maxEnemiesActive,
      solved: !player.dead && frame >= maxTicks,
      score: Math.round(game.kills * 10 + game.gameTime * 5 + player.level * 25),
    };
  }

  function getEntitiesForPolicy() {
    return {
      px: player.x,
      py: player.y,
      arenaW: CONFIG.ARENA_WIDTH ?? CONFIG.CANVAS_WIDTH,
      arenaH: CONFIG.ARENA_HEIGHT ?? CONFIG.CANVAS_HEIGHT,
      enemies: game.enemies.map((e) => ({
        x: e.x,
        y: e.y,
        size: e.size,
        boss: Boolean(e.boss),
        id: e.id,
      })),
      enemyProjectiles: game.enemyProjectiles.map((ep) => ({
        x: ep.x,
        y: ep.y,
      })),
      orbs: game.expOrbs.map((o) => ({ x: o.x, y: o.y, value: o.value || 1 })),
      pendingChoices: getPendingChoices().map((c) => ({
        type: c.type,
        id: c.data?.id,
      })),
    };
  }

  function hashSnapshot() {
    const snap = {
      frame,
      time: round(game.gameTime, 4),
      rngState: rng.getState(),
      player: {
        x: round(player.x, 3),
        y: round(player.y, 3),
        hp: round(player.hp, 3),
        maxHp: round(player.maxHp, 3),
        level: player.level,
        exp: round(player.exp, 3),
        dead: Boolean(player.dead),
      },
      kills: game.kills,
      enemiesCount: game.enemies.length,
      enemyProjCount: game.enemyProjectiles.length,
      orbsCount: game.expOrbs.length,
      weapons: player.weapons.map((w) => [w.id, w.level]),
      passives: Object.entries(player.passives)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, v.count]),
      bossesSpawned: bossesSpawnedList.map((b) => [b.id, b.tick]),
      bossesDefeated: Object.keys(bossesDefeated).sort(),
      deathTick,
      enemiesSample: game.enemies
        .slice(0, 12)
        .map((e) => [e.id, round(e.x, 2), round(e.y, 2), round(e.hp, 2)]),
    };
    return 'sha256:' + crypto.createHash('sha256').update(JSON.stringify(snap)).digest('hex');
  }

  return {
    getState,
    getEntitiesForPolicy,
    step,
    hashSnapshot,
  };
}
