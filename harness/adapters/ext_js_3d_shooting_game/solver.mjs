import {
  DT,
  PLAY_AREA,
  DEFAULT_AIM_LERP,
  MAX_TICKS,
  BOSS_CONFIGS,
  GameEnv,
  encodeAction
} from "./adapter.mjs";

const MOVE_DIRS = [
  { code: "", dx: 0, dz: 0 },
  { code: "A", dx: -1, dz: 0 },
  { code: "D", dx: 1, dz: 0 },
  { code: "W", dx: 0, dz: -1 },
  { code: "S", dx: 0, dz: 1 },
  { code: "WA", dx: -Math.SQRT1_2, dz: -Math.SQRT1_2 },
  { code: "WD", dx: Math.SQRT1_2, dz: -Math.SQRT1_2 },
  { code: "SA", dx: -Math.SQRT1_2, dz: Math.SQRT1_2 },
  { code: "SD", dx: Math.SQRT1_2, dz: Math.SQRT1_2 }
];

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function solveIntercept(px, pz, tx, tz, tvx, tvz, bulletSpeed) {
  let t = Math.hypot(tx - px, tz - pz) / bulletSpeed;
  for (let i = 0; i < 4; i++) {
    const nx = tx + tvx * t;
    const nz = tz + tvz * t;
    const dist = Math.hypot(nx - px, nz - pz);
    t = Math.max(0.01, dist / bulletSpeed);
  }
  return {
    x: tx + tvx * t,
    z: tz + tvz * t,
    t
  };
}

function inverseLerpAim(currentAim, target, lerpFactor = DEFAULT_AIM_LERP) {
  const ax = currentAim.x + (target.x - currentAim.x) / lerpFactor;
  const az = currentAim.z + (target.z - currentAim.z) / lerpFactor;
  return {
    ax: clamp(ax, -60, 60),
    az: clamp(az, -60, 60)
  };
}

export function runBaseline(seed, maxTicks = MAX_TICKS) {
  const env = new GameEnv(seed, maxTicks);
  while (!env.isGameOver && !env.isFinalVictory) {
    const t = env.tick * DT;
    const targetX = Math.sin(t * 1.15) * 4.5;
    let move = "";
    if (env.playerPos.x < targetX - 0.15) move = "D";
    else if (env.playerPos.x > targetX + 0.15) move = "A";
    if (env.playerPos.z < 1.8) move += "S";
    else if (env.playerPos.z > 2.2) move += "W";

    const action = encodeAction(move, true, env.playerPos.x, -20);
    env.step(action);
  }
  return {
    env,
    metrics: env.getMetrics(),
    actions: env.actions,
    actions_sha256: env.getActionsHash(),
    determinism_hash: env.getDeterminismHash()
  };
}

function createTracker() {
  const prevEnemies = new WeakMap();
  const prevBossBullets = new WeakMap();
  let prevBossPos = null;
  let prevBossType = null;

  return {
    update(env) {
      const enemyStates = [];
      const activeEnemies = env.enemies.getActiveEnemies();
      for (const e of activeEnemies) {
        const p = e.position;
        const prev = prevEnemies.get(e);
        let vx = 0;
        let vz = 8.5;
        if (prev && prev.tick === env.tick - 1) {
          vx = (p.x - prev.x) / DT;
          vz = (p.z - prev.z) / DT;
        }
        prevEnemies.set(e, { x: p.x, z: p.z, tick: env.tick });
        enemyStates.push({ x: p.x, z: p.z, vx, vz, ref: e });
      }

      const bbStates = [];
      const activeBB = env.bossBullets.getActiveBullets();
      for (const b of activeBB) {
        const p = b.mesh.position;
        const prev = prevBossBullets.get(b);
        let vx = 0;
        let vz = 35;
        if (prev && prev.tick === env.tick - 1) {
          vx = (p.x - prev.x) / DT;
          vz = (p.z - prev.z) / DT;
        } else if (env.boss.isActive()) {
          const dx = env.playerPos.x - env.boss.position.x;
          const dz = env.playerPos.z - env.boss.position.z;
          const len = Math.hypot(dx, dz) || 1;
          vx = (dx / len) * 35;
          vz = (dz / len) * 35;
        }
        prevBossBullets.set(b, { x: p.x, z: p.z, tick: env.tick });
        bbStates.push({ x: p.x, z: p.z, vx, vz });
      }

      let bossState = null;
      if (env.boss.isActive()) {
        const p = env.boss.position;
        let vx = 0;
        let vz = 0;
        if (prevBossPos && prevBossType === env.currentBossType && prevBossPos.tick === env.tick - 1) {
          vx = (p.x - prevBossPos.x) / DT;
          vz = (p.z - prevBossPos.z) / DT;
        }
        prevBossPos = { x: p.x, z: p.z, tick: env.tick };
        prevBossType = env.currentBossType;
        bossState = {
          type: env.currentBossType,
          x: p.x,
          z: p.z,
          vx,
          vz,
          hp: env.boss.currentHP,
          maxHP: env.boss.maxHitPoints
        };
      } else {
        prevBossPos = null;
        prevBossType = null;
      }

      return { enemyStates, bbStates, bossState };
    }
  };
}

function evaluateTrajectory(startX, startZ, moveSpeed, dir1, dir2, enemyStates, bbStates, bossState, desiredX, desiredZ) {
  const H1 = 10;
  const H2 = 12;
  const totalH = H1 + H2;
  let x = startX;
  let z = startZ;
  let minBulletClear = Infinity;
  let minEnemyClear = Infinity;
  let danger = 0;

  for (let s = 1; s <= totalH; s++) {
    const dir = s <= H1 ? dir1 : dir2;
    x = clamp(x + dir.dx * moveSpeed * DT, PLAY_AREA.minX, PLAY_AREA.maxX);
    z = clamp(z + dir.dz * moveSpeed * DT, PLAY_AREA.minZ, PLAY_AREA.maxZ);
    const t = s * DT;

    // Exact sphere-sphere boss bullet collision radius = 0.15 + 1.0 = 1.15
    for (let i = 0; i < bbStates.length; i++) {
      const b = bbStates[i];
      const bx = b.x + b.vx * t;
      const bz = b.z + b.vz * t;
      const d = Math.hypot(x - bx, z - bz);
      if (d < minBulletClear) minBulletClear = d;
      if (d < 1.38) {
        danger += 100000 * (1.42 - d) * (1.15 - s / (totalH + 2));
      } else if (d < 2.2) {
        danger += 180 * (2.2 - d) * (2.2 - d);
      }
    }

    // Exact sphere-sphere enemy collision radius = 1.0 + 1.0 = 2.0
    for (let i = 0; i < enemyStates.length; i++) {
      const e = enemyStates[i];
      const ex = e.x + e.vx * t;
      const ez = e.z + e.vz * t;
      const d = Math.hypot(x - ex, z - ez);
      if (d < minEnemyClear) minEnemyClear = d;
      if (d < 2.25) {
        danger += 80000 * (2.30 - d) * (1.15 - s / (totalH + 2));
      } else if (d < 3.4) {
        danger += 60 * (3.4 - d) * (3.4 - d);
      }
    }

    if (bossState) {
      const bx = bossState.x + bossState.vx * t;
      const bz = bossState.z + bossState.vz * t;
      const d = Math.hypot(x - bx, z - bz);
      const cfg = BOSS_CONFIGS[bossState.type];
      const hpPct = bossState.maxHP > 0 ? bossState.hp / bossState.maxHP : 1;
      const rushActive = cfg && cfg.rushThreshold > 0 && hpPct <= cfg.rushThreshold;
      const safeDist = rushActive ? 9.5 : 5.5;
      if (d < safeDist) {
        danger += 220 * (safeDist - d) * (safeDist - d);
      }
    }
  }

  const distGoal = Math.hypot(x - desiredX, z - desiredZ);
  return -danger - distGoal * 2.2 + Math.min(minBulletClear, 5) * 0.4 + Math.min(minEnemyClear, 5) * 0.3;
}

function chooseUpgrade(env, useUpgrades) {
  if (!useUpgrades) return null;
  // Save exclusively for multi_shot lv1 (80) & lv2 (180) first to maximize DPS against bosses
  const msLvl = env.partsManager.getPartLevel("multi_shot");
  if (msLvl < 2) {
    if (env.partsManager.canUpgrade("multi_shot")) {
      return "multi_shot";
    }
    return null;
  }
  // Once multi_shot is lv2, buy laser_cannon (bullet speed) or booster (dodge speed)
  if (env.partsManager.canUpgrade("laser_cannon")) return "laser_cannon";
  if (env.partsManager.canUpgrade("booster")) return "booster";
  return null;
}

export function runTas(seed, opts = {}) {
  const maxTicks = opts.maxTicks ?? MAX_TICKS;
  const useUpgrades = opts.useUpgrades ?? true;
  const env = new GameEnv(seed, maxTicks);
  const tracker = createTracker();

  while (!env.isGameOver && !env.isFinalVictory) {
    const buyPart = chooseUpgrade(env, useUpgrades);
    const { enemyStates, bbStates, bossState } = tracker.update(env);
    const wp = env.getWeaponParams();
    const moveSpeed = env.getMoveSpeed();

    let targetPoint = { x: 0, z: -20 };
    let desiredX = 0;
    let desiredZ = -8.5;
    let shouldFire = false;

    if (bossState) {
      const hit = solveIntercept(
        env.playerPos.x,
        env.playerPos.z,
        bossState.x,
        bossState.z,
        bossState.vx,
        bossState.vz,
        wp.bulletSpeed
      );
      targetPoint = { x: hit.x, z: hit.z };
      const cfg = BOSS_CONFIGS[bossState.type];
      const hpPct = bossState.maxHP > 0 ? bossState.hp / bossState.maxHP : 1;
      const rushActive = cfg && cfg.rushThreshold > 0 && hpPct <= cfg.rushThreshold;

      // Stay near front line (-8.8) when safe for shortest bullet flight time, retreat if rushing
      desiredX = clamp(bossState.x, PLAY_AREA.minX + 0.5, PLAY_AREA.maxX - 0.5);
      desiredZ = rushActive ? 2.5 : -8.8;

      // Compute exact remaining shots needed to avoid wasting bullets after lethal is already in flight
      const activePlayerBullets = env.bullets.getActiveBullets().length;
      const needShots = Math.ceil(bossState.hp / 10);
      // Only gate lethal overkill when boss is nearly dead & bullets are already guaranteed close
      const closeBulletsInFlight = env.bullets.getActiveBullets().filter(
        (b) => b.mesh.position.z < bossState.z + 5.0
      ).length;
      shouldFire = closeBulletsInFlight < needShots;
      // Avoid firing wildly on the very first un-aimed frame if angle is way off
      if (shouldFire) {
        const dxA = env.aimPoint.x - env.playerPos.x;
        const dzA = env.aimPoint.z - env.playerPos.z;
        const dxT = hit.x - env.playerPos.x;
        const dzT = hit.z - env.playerPos.z;
        const lenA = Math.hypot(dxA, dzA) || 1;
        const lenT = Math.hypot(dxT, dzT) || 1;
        const cosAng = (dxA * dxT + dzA * dzT) / (lenA * lenT);
        if (cosAng < 0.96 && activePlayerBullets >= 0) {
          shouldFire = false;
        }
      }
    } else if (enemyStates.length > 0) {
      let best = enemyStates[0];
      let bestScore = -Infinity;
      for (const e of enemyStates) {
        const hit = solveIntercept(
          env.playerPos.x,
          env.playerPos.z,
          e.x,
          e.z,
          e.vx,
          e.vz,
          wp.bulletSpeed
        );
        if (hit.z > 6) continue;
        const sc = e.z * 1.5 - Math.abs(e.x - env.playerPos.x) * 0.4 - hit.t * 4.0;
        if (sc > bestScore) {
          bestScore = sc;
          best = e;
        }
      }
      const hit = solveIntercept(
        env.playerPos.x,
        env.playerPos.z,
        best.x,
        best.z,
        best.vx,
        best.vz,
        wp.bulletSpeed
      );
      targetPoint = { x: hit.x, z: hit.z };
      desiredX = clamp(hit.x, PLAY_AREA.minX + 0.6, PLAY_AREA.maxX - 0.6);
      desiredZ = -4.0;

      const dxA = env.aimPoint.x - env.playerPos.x;
      const dzA = env.aimPoint.z - env.playerPos.z;
      const dxT = hit.x - env.playerPos.x;
      const dzT = hit.z - env.playerPos.z;
      const lenA = Math.hypot(dxA, dzA) || 1;
      const lenT = Math.hypot(dxT, dzT) || 1;
      const cosAng = (dxA * dxT + dzA * dzT) / (lenA * lenT);
      shouldFire = cosAng > 0.985;
    } else {
      desiredX = 0;
      desiredZ = -8.5;
      targetPoint = { x: 0, z: -20 };
      shouldFire = false;
    }

    let bestDir = MOVE_DIRS[0];
    let bestVal = -Infinity;
    for (let i = 0; i < MOVE_DIRS.length; i++) {
      const d1 = MOVE_DIRS[i];
      for (let j = 0; j < MOVE_DIRS.length; j++) {
        const d2 = MOVE_DIRS[j];
        const v = evaluateTrajectory(
          env.playerPos.x,
          env.playerPos.z,
          moveSpeed,
          d1,
          d2,
          enemyStates,
          bbStates,
          bossState,
          desiredX,
          desiredZ
        );
        if (v > bestVal) {
          bestVal = v;
          bestDir = d1;
        }
      }
    }

    const aimCmd = inverseLerpAim(env.aimPoint, targetPoint, DEFAULT_AIM_LERP);
    const action = encodeAction(bestDir.code, shouldFire, aimCmd.ax, aimCmd.az, buyPart);
    env.step(action);
  }

  return {
    env,
    metrics: env.getMetrics(),
    actions: env.actions,
    actions_sha256: env.getActionsHash(),
    determinism_hash: env.getDeterminismHash()
  };
}
