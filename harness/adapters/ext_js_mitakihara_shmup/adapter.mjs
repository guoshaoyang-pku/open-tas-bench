/**
 * adapter.mjs — Headless Deterministic Q16.16 60 Hz Adapter
 * Upstream: Borealiscodes/Mitakihara-Labyrinth-Arcade @ 7920301a7803f8be594c490fae71363aeb954752 (MIT)
 * Mirrors src/arcade-app.js stepSimulation() & triggerUltimate() with zero DOM/audio dependencies.
 */

import crypto from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const UPSTREAM_REPO = "https://github.com/Borealiscodes/Mitakihara-Labyrinth-Arcade";
export const UPSTREAM_COMMIT_SHA = "7920301a7803f8be594c490fae71363aeb954752";
export const UPSTREAM_LICENSE = "MIT";
export const DEFAULT_REPO_DIR = process.env.MITAKIHARA_REPO_DIR || "/tmp/open-tas-ext-batch22/Mitakihara-Labyrinth-Arcade";

export const ARENA_W = 560;
export const ARENA_H = 480;
export const TICK_RATE_HZ = 60;
export const GRAZE_MARGIN_PX = 18.0;

export const ACTIONS = ["N", "U", "D", "L", "R", "UL", "UR", "DL", "DR"];

export function decodeAction(act) {
  const s = typeof act === "string" ? act : "N";
  const ult = s.endsWith("!");
  const base = ult ? s.slice(0, -1) : s;
  let dirX = 0;
  let dirY = 0;
  if (base.includes("L")) dirX = -1;
  else if (base.includes("R")) dirX = 1;
  if (base.includes("U")) dirY = -1;
  else if (base.includes("D")) dirY = 1;
  return { dirX, dirY, ult };
}

export function encodeAction(dirX, dirY, ult = false) {
  let s = "";
  if (dirY < 0) s += "U";
  else if (dirY > 0) s += "D";
  if (dirX < 0) s += "L";
  else if (dirX > 0) s += "R";
  if (!s) s = "N";
  return ult ? `${s}!` : s;
}

export async function loadUpstreamCore(repoDir = DEFAULT_REPO_DIR) {
  const abs = path.resolve(repoDir);
  const core = await import(pathToFileURL(path.join(abs, "src/core.js")).href);
  const phys = await import(pathToFileURL(path.join(abs, "src/arcade-physics.js")).href);
  const ent = await import(pathToFileURL(path.join(abs, "src/arcade-entities.js")).href);
  return { ...core, ...phys, ...ent };
}

export function createAdapter(core, opts = {}) {
  const {
    seed = 42,
    charId = "madoka",
    diffId = "standard",
    targetBossWave = 5,
    maxTicks = 7200,
    trackTelemetry = true,
  } = opts;

  const {
    toQ16,
    qAdd,
    qSub,
    createSeededRng,
    clampQ16,
    stepPositionQ16,
    velocityFromInputQ16,
    checkCircleCollisionQ16,
    CHARACTER_ROSTER,
    DIFFICULTY_MODES,
    createPlayerState,
    spawnPlayerShots,
    spawnFamiliar,
    spawnGriefSeed,
    spawnBossWitch,
    spawnBossProjectiles,
  } = core;

  const diff = DIFFICULTY_MODES[diffId] || DIFFICULTY_MODES.standard;
  const minXQ16 = toQ16(18);
  const maxXQ16 = toQ16(ARENA_W - 18);
  const minYQ16 = toQ16(24);
  const maxYQ16 = toQ16(ARENA_H - 18);
  const bossMinX = toQ16(56);
  const bossMaxX = toQ16(ARENA_W - 56);
  const famMinX = toQ16(20);
  const famMaxX = toQ16(ARENA_W - 20);
  const famMaxY = toQ16(ARENA_H + 30);
  const shotMinX = toQ16(-20);
  const shotMaxX = toQ16(ARENA_W + 20);
  const shotMinY = toQ16(-20);
  const bulletMinY = toQ16(-20);
  const bulletMaxY = toQ16(ARENA_H + 20);
  const seedMaxY = toQ16(ARENA_H + 20);
  const grazeMarginQ16 = toQ16(GRAZE_MARGIN_PX);

  // Cloneable deterministic RNG (mirrors createSeededRng Mulberry32 state)
  function makeRng(initialState) {
    let s = initialState >>> 0;
    return {
      next() {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return (t ^ (t >>> 14)) >>> 0;
      },
      getState() {
        return s >>> 0;
      },
      setState(v) {
        s = v >>> 0;
      },
    };
  }

  // Verify our cloneable RNG matches upstream createSeededRng identically on init
  const upstreamCheck = createSeededRng(seed >>> 0);
  const rngInitCheck = makeRng(seed >>> 0);
  if (upstreamCheck() !== rngInitCheck.next()) {
    throw new Error("RNG parity mismatch with upstream createSeededRng");
  }

  const rng = makeRng(seed >>> 0);

  let nextBulletId = 1;

  function createInitialState() {
    return {
      tick: 0,
      wave: 1,
      score: 0,
      killsInWave: 0,
      killsTotal: 0,
      gameOver: false,
      cleared: false,
      endReason: null,
      player: createPlayerState(charId, ARENA_W, ARENA_H),
      shots: [],
      familiars: [],
      enemyBullets: [],
      griefSeeds: [],
      boss: null,
      bossesDefeated: [],
      bossReached: false,
      bossHpAtEnd: null,
      deaths: 0,
      hitsTaken: 0,
      firstHitTick: null,
      firstDeathTick: null,
      grazedBullets: 0,
      maxBulletsOnScreen: 0,
      totalBulletsSpawned: 0,
      griefSeedsCollected: 0,
      ultimatesUsed: 0,
      rngState: seed >>> 0,
      nextBulletId: 1,
    };
  }

  let state = createInitialState();

  function cloneState(src = state) {
    return {
      tick: src.tick,
      wave: src.wave,
      score: src.score,
      killsInWave: src.killsInWave,
      killsTotal: src.killsTotal,
      gameOver: src.gameOver,
      cleared: src.cleared,
      endReason: src.endReason,
      player: { ...src.player },
      shots: src.shots.map((x) => ({ ...x })),
      familiars: src.familiars.map((x) => ({ ...x })),
      enemyBullets: src.enemyBullets.map((x) => ({ ...x })),
      griefSeeds: src.griefSeeds.map((x) => ({ ...x })),
      boss: src.boss ? { ...src.boss } : null,
      bossesDefeated: src.bossesDefeated.slice(),
      bossReached: src.bossReached,
      bossHpAtEnd: src.bossHpAtEnd,
      deaths: src.deaths,
      hitsTaken: src.hitsTaken,
      firstHitTick: src.firstHitTick,
      firstDeathTick: src.firstDeathTick,
      grazedBullets: src.grazedBullets,
      maxBulletsOnScreen: src.maxBulletsOnScreen,
      totalBulletsSpawned: src.totalBulletsSpawned,
      griefSeedsCollected: src.griefSeedsCollected,
      ultimatesUsed: src.ultimatesUsed,
      rngState: src.rngState,
      nextBulletId: src.nextBulletId,
    };
  }

  function checkGrazeQ16(p, eb) {
    const dx = BigInt(qSub(p.xQ16, eb.xQ16));
    const dy = BigInt(qSub(p.yQ16, eb.yQ16));
    const distSq = dx * dx + dy * dy;
    const rSum = BigInt(qAdd(qAdd(p.radiusQ16, eb.radiusQ16), grazeMarginQ16));
    return distSq <= rSum * rSum;
  }

  function triggerUltimateOn(st) {
    const p = st.player;
    if (st.gameOver || p.hopeMana < 100) return false;
    p.hopeMana = 0;
    st.ultimatesUsed++;
    st.enemyBullets = [];
    if (p.charId === "madoka") {
      for (const fam of st.familiars) {
        st.score += fam.scoreValue;
        st.killsTotal++;
        st.killsInWave++;
        st.griefSeeds.push(spawnGriefSeed(fam.xQ16, fam.yQ16, fam.isElite));
      }
      st.familiars = [];
      if (st.boss) st.boss.hp -= 350;
      p.despairCorrupt = Math.max(0, p.despairCorrupt - 40);
    } else if (p.charId === "homura") {
      p.timeStopTicks = 240;
    } else if (p.charId === "mami") {
      for (let i = -5; i <= 5; i++) {
        st.shots.push({
          xQ16: p.xQ16 + toQ16(i * 18),
          yQ16: p.yQ16 - toQ16(16),
          vxQ16: toQ16(i * 12),
          vyQ16: -toQ16(640),
          radiusQ16: toQ16(8.0),
          damage: 65,
          color: "#fef08a",
        });
      }
    } else if (p.charId === "sayaka") {
      p.purityHp = Math.min(p.maxPurityHp, p.purityHp + 50);
      p.despairCorrupt = Math.max(0, p.despairCorrupt - 30);
    }
    return true;
  }

  function stepState(st, action, doTelemetry = true) {
    if (st.gameOver || st.cleared) return st;

    const { dirX, dirY, ult } = decodeAction(action);
    const localRng = makeRng(st.rngState);

    if (ult) triggerUltimateOn(st);

    st.tick++;
    const p = st.player;
    const spec = CHARACTER_ROSTER[p.charId] || CHARACTER_ROSTER.madoka;

    if (p.invulnTicks > 0) p.invulnTicks--;
    if (p.timeStopTicks > 0) p.timeStopTicks--;
    if (p.cooldownTicks > 0) p.cooldownTicks--;

    const vel = velocityFromInputQ16(dirX, dirY, spec.speedQ16);
    p.vxQ16 = vel.vxQ16;
    p.vyQ16 = vel.vyQ16;

    const movedPlayer = stepPositionQ16(p);
    p.xQ16 = clampQ16(movedPlayer.xQ16, minXQ16, maxXQ16);
    p.yQ16 = clampQ16(movedPlayer.yQ16, minYQ16, maxYQ16);

    if (p.cooldownTicks === 0) {
      st.shots.push(...spawnPlayerShots(p));
      p.cooldownTicks = spec.fireCooldownTicks;
    }

    if (st.boss) {
      if (p.timeStopTicks === 0) {
        const nextBoss = stepPositionQ16(st.boss);
        if (nextBoss.xQ16 < bossMinX || nextBoss.xQ16 > bossMaxX) {
          nextBoss.vxQ16 = -nextBoss.vxQ16;
        }
        st.boss = nextBoss;

        if (st.tick % st.boss.fireInterval === 0) {
          const spawned = spawnBossProjectiles(st.boss);
          for (const b of spawned) {
            if (doTelemetry) {
              b._id = st.nextBulletId++;
              b._grazed = false;
            }
            st.enemyBullets.push(b);
          }
          if (doTelemetry) st.totalBulletsSpawned += spawned.length;
        }
      }
    } else {
      const rawInterval = 52 - st.wave * 4 + diff.spawnIntervalOffset;
      const spawnInterval = Math.max(12, rawInterval);
      if (st.tick % spawnInterval === 0) {
        st.familiars.push(spawnFamiliar(() => localRng.next(), st.wave, ARENA_W, diff));
      }
    }

    if (st.tick % diff.despairTickInterval === 0) {
      p.despairCorrupt = Math.min(100, p.despairCorrupt + (p.rebellionOverdrive ? 2 : 1));
      if (p.despairCorrupt >= 100) {
        p.purityHp = Math.max(0, p.purityHp - 4);
      }
    }

    const nextShots = [];
    for (let i = 0; i < st.shots.length; i++) {
      const s = stepPositionQ16(st.shots[i]);
      if (s.yQ16 > shotMinY && s.xQ16 > shotMinX && s.xQ16 < shotMaxX) {
        nextShots.push(s);
      }
    }
    st.shots = nextShots;

    if (p.timeStopTicks === 0) {
      const nextFams = [];
      for (let i = 0; i < st.familiars.length; i++) {
        const next = stepPositionQ16(st.familiars[i]);
        if (next.xQ16 < famMinX || next.xQ16 > famMaxX) next.vxQ16 = -next.vxQ16;
        if (next.yQ16 < famMaxY) nextFams.push(next);
      }
      st.familiars = nextFams;

      const nextBullets = [];
      for (let i = 0; i < st.enemyBullets.length; i++) {
        const eb = stepPositionQ16(st.enemyBullets[i]);
        if (eb.yQ16 > bulletMinY && eb.yQ16 < bulletMaxY && eb.xQ16 > shotMinX && eb.xQ16 < shotMaxX) {
          nextBullets.push(eb);
        }
      }
      st.enemyBullets = nextBullets;
    }

    const nextSeeds = [];
    for (let i = 0; i < st.griefSeeds.length; i++) {
      const seedObj = stepPositionQ16(st.griefSeeds[i]);
      if (seedObj.yQ16 < seedMaxY) nextSeeds.push(seedObj);
    }
    st.griefSeeds = nextSeeds;

    const survivingShots = [];
    for (const shot of st.shots) {
      let hit = false;
      if (st.boss && st.boss.hp > 0 && checkCircleCollisionQ16(shot, st.boss)) {
        st.boss.hp -= shot.damage;
        hit = true;
        p.hopeMana = Math.min(p.maxHopeMana, p.hopeMana + 1);
      }
      if (!hit) {
        for (const fam of st.familiars) {
          if (fam.hp > 0 && checkCircleCollisionQ16(shot, fam)) {
            fam.hp -= shot.damage;
            hit = true;
            if (fam.hp <= 0) {
              st.score += fam.scoreValue;
              st.killsInWave++;
              st.killsTotal++;
              p.hopeMana = Math.min(p.maxHopeMana, p.hopeMana + (fam.isElite ? 16 : 6));
              if (fam.isElite || localRng.next() % 3 === 0) {
                st.griefSeeds.push(spawnGriefSeed(fam.xQ16, fam.yQ16, fam.isElite));
              }
            }
            break;
          }
        }
      }
      if (!hit) survivingShots.push(shot);
    }
    st.shots = survivingShots;
    st.familiars = st.familiars.filter((f) => f.hp > 0);

    if (!st.boss && st.killsInWave >= 8 + st.wave * 3) {
      st.wave++;
      st.killsInWave = 0;
      if (st.wave % 5 === 0) {
        st.boss = spawnBossWitch(st.wave, ARENA_W, diff);
        st.bossReached = true;
        st.bossHpAtEnd = st.boss.hp;
        st.familiars = [];
      }
    }

    if (st.boss && st.boss.hp <= 0) {
      const defeated = st.boss;
      st.score += defeated.scoreValue;
      st.bossesDefeated.push(defeated.id);
      st.bossHpAtEnd = 0;
      for (let i = -2; i <= 2; i++) {
        st.griefSeeds.push(spawnGriefSeed(defeated.xQ16 + toQ16(i * 22), defeated.yQ16, true));
      }
      st.boss = null;
      st.enemyBullets = [];
      st.wave++;
      st.killsInWave = 0;
      if (targetBossWave !== null && st.wave > targetBossWave) {
        st.cleared = true;
        st.endReason = st.deaths === 0 ? "boss_cleared_0death" : "boss_cleared";
      }
    } else if (st.boss) {
      st.bossHpAtEnd = st.boss.hp;
    }

    const survivingSeeds = [];
    for (const seedObj of st.griefSeeds) {
      if (checkCircleCollisionQ16(p, seedObj)) {
        p.despairCorrupt = Math.max(0, p.despairCorrupt - seedObj.despairClear);
        p.hopeMana = Math.min(p.maxHopeMana, p.hopeMana + seedObj.hopeGain);
        p.purityHp = Math.min(p.maxPurityHp, p.purityHp + 5);
        st.score += 50 * diff.scoreMult;
        if (doTelemetry) st.griefSeedsCollected++;
      } else {
        survivingSeeds.push(seedObj);
      }
    }
    st.griefSeeds = survivingSeeds;

    if (p.invulnTicks === 0 && p.timeStopTicks === 0) {
      for (const fam of st.familiars) {
        if (checkCircleCollisionQ16(p, fam)) {
          p.purityHp = Math.max(0, p.purityHp - (fam.isElite ? 28 : 16));
          p.despairCorrupt = Math.min(100, p.despairCorrupt + 10);
          p.invulnTicks = 60;
          st.hitsTaken++;
          if (st.firstHitTick === null) st.firstHitTick = st.tick;
          break;
        }
      }
    }

    if (p.invulnTicks === 0 && p.timeStopTicks === 0) {
      const keptBullets = [];
      for (const eb of st.enemyBullets) {
        if (checkCircleCollisionQ16(p, eb)) {
          p.purityHp = Math.max(0, p.purityHp - eb.damage);
          p.despairCorrupt = Math.min(100, p.despairCorrupt + 8);
          p.invulnTicks = 45;
          st.hitsTaken++;
          if (st.firstHitTick === null) st.firstHitTick = st.tick;
        } else {
          if (doTelemetry && !eb._grazed && checkGrazeQ16(p, eb)) {
            eb._grazed = true;
            st.grazedBullets++;
          }
          keptBullets.push(eb);
        }
      }
      st.enemyBullets = keptBullets;
    }

    if (doTelemetry && st.enemyBullets.length > st.maxBulletsOnScreen) {
      st.maxBulletsOnScreen = st.enemyBullets.length;
    }

    if (p.purityHp <= 0) {
      st.gameOver = true;
      st.deaths = 1;
      if (st.firstDeathTick === null) st.firstDeathTick = st.tick;
      st.endReason = "purity_depleted";
    } else if (!st.cleared && st.tick >= maxTicks) {
      st.gameOver = true;
      st.endReason = "timeout";
    }

    st.rngState = localRng.getState();
    return st;
  }

  function snapshotHashData(st) {
    return {
      tick: st.tick,
      wave: st.wave,
      score: st.score,
      killsTotal: st.killsTotal,
      killsInWave: st.killsInWave,
      bossesDefeated: st.bossesDefeated,
      bossReached: st.bossReached,
      bossHpAtEnd: st.bossHpAtEnd,
      cleared: st.cleared,
      gameOver: st.gameOver,
      endReason: st.endReason,
      deaths: st.deaths,
      hitsTaken: st.hitsTaken,
      firstHitTick: st.firstHitTick,
      firstDeathTick: st.firstDeathTick,
      grazedBullets: st.grazedBullets,
      maxBulletsOnScreen: st.maxBulletsOnScreen,
      totalBulletsSpawned: st.totalBulletsSpawned,
      griefSeedsCollected: st.griefSeedsCollected,
      ultimatesUsed: st.ultimatesUsed,
      rngState: st.rngState,
      player: {
        xQ16: st.player.xQ16,
        yQ16: st.player.yQ16,
        purityHp: st.player.purityHp,
        hopeMana: st.player.hopeMana,
        despairCorrupt: st.player.despairCorrupt,
        cooldownTicks: st.player.cooldownTicks,
        invulnTicks: st.player.invulnTicks,
      },
      boss: st.boss ? { id: st.boss.id, xQ16: st.boss.xQ16, yQ16: st.boss.yQ16, hp: st.boss.hp, spiralAngleIdx: st.boss.spiralAngleIdx } : null,
      shotsCount: st.shots.length,
      famsCount: st.familiars.length,
      bulletsCount: st.enemyBullets.length,
      seedsCount: st.griefSeeds.length,
    };
  }

  return {
    reset() {
      state = createInitialState();
      return state;
    },
    getState() {
      return state;
    },
    cloneState,
    step(action) {
      return stepState(state, action, trackTelemetry);
    },
    stepClone(st, action) {
      return stepState(st, action, false);
    },
    replay(actions) {
      const st = createInitialState();
      const hasher = crypto.createHash("sha256");
      for (let i = 0; i < actions.length; i++) {
        stepState(st, actions[i], true);
        if (st.tick % 60 === 0 || st.gameOver || st.cleared) {
          hasher.update(JSON.stringify([st.tick, st.wave, st.score, st.player.xQ16, st.player.yQ16, st.player.purityHp, st.rngState]));
        }
        if (st.gameOver || st.cleared) break;
      }
      const finalSnap = snapshotHashData(st);
      hasher.update(JSON.stringify(finalSnap));
      return {
        state: st,
        finalSnap,
        determinismHash: `sha256:${hasher.digest("hex")}`,
      };
    },
  };
}
