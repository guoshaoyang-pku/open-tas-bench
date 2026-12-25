// TAS v2 solver for bridge-mind/claude-opus-5.5-zombies-game (ext_js_dead_signal_zombies).
// Routes: Defense first (with hit-and-run safety kite) -> Upgrade bench (-58.9, 13) for
//         Tier I rifle (1.65x dmg) -> Hunt WARDEN-9 (ADS headshots + grenades + kiting) ->
//         Radio -> LZ Hold -> Helicopter Extraction.
// Emits pure discrete per-tick actions: [bitmask, mouseDXInt, mouseDYInt] at 60 Hz.
import { HeadlessGame, BIT, MISSION, NavGrid } from './adapter.mjs';

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function quantizeLook(player, targetYaw, targetPitch, maxStep = 800) {
  const k = 0.0022 * (1 - player.adsT * 0.35);
  const dyaw = wrapAngle(targetYaw - player.yaw);
  const dpitch = Math.max(-1.5, Math.min(1.5, targetPitch - player.pitch));
  let dx = Math.round(-dyaw / k);
  let dy = Math.round(-dpitch / k);
  if (dx > maxStep) dx = maxStep;
  if (dx < -maxStep) dx = -maxStep;
  if (dy > maxStep) dy = maxStep;
  if (dy < -maxStep) dy = -maxStep;
  return [dx, dy];
}

function moveMaskToward(playerYaw, wx, wz, sprint = false, crouch = false) {
  const len = Math.hypot(wx, wz);
  if (len < 1e-4) return 0;
  const nx = wx / len;
  const nz = wz / len;
  const sin = Math.sin(playerYaw);
  const cos = Math.cos(playerYaw);
  const fwd = -sin * nx - cos * nz;
  const right = cos * nx - sin * nz;
  let mask = 0;
  if (fwd > 0.25) mask |= BIT.FORWARD;
  else if (fwd < -0.25) mask |= BIT.BACK;
  if (right > 0.25) mask |= BIT.RIGHT;
  else if (right < -0.25) mask |= BIT.LEFT;
  if (sprint && (mask & BIT.FORWARD) && !(mask & BIT.BACK)) mask |= BIT.SPRINT;
  if (crouch) mask |= BIT.CROUCH;
  return mask;
}

function zombieAimPoint(z, headshot = true) {
  if (headshot && z.headPos && z.headPos.y > z.pos.y + 0.45) {
    return { x: z.headPos.x, y: z.headPos.y, z: z.headPos.z };
  }
  const s = z.scale || 1;
  const y = z.pos.y + (headshot ? 1.32 * s : 0.92 * s);
  return { x: z.pos.x, y, z: z.pos.z };
}

function findBestTarget(g, opts = {}) {
  const p = g.player;
  const world = g.level.world;
  const maxRange = opts.maxRange ?? 50;
  const preferElite = opts.preferElite ?? false;
  const headshot = opts.headshot ?? true;
  let best = null;
  let bestScore = -Infinity;
  let nearestThreatDist = Infinity;
  let nearestRunnerDist = Infinity;
  let closeCount = 0;
  let veryCloseCount = 0;

  for (const z of g.enemies.zombies) {
    if (!z.alive) continue;
    const d = Math.hypot(z.pos.x - p.pos.x, z.pos.z - p.pos.z);
    if (d < nearestThreatDist) nearestThreatDist = d;
    if (z.type === 'runner' && d < nearestRunnerDist) nearestRunnerDist = d;
    if (d < 8.5) closeCount++;
    if (d < 5.0) veryCloseCount++;
    if (d > maxRange) continue;

    let pt = zombieAimPoint(z, headshot);
    if (world.segmentBlocked(p.pos.x, p.eyeY, p.pos.z, pt.x, pt.y, pt.z)) {
      const bpt = zombieAimPoint(z, false);
      if (world.segmentBlocked(p.pos.x, p.eyeY, p.pos.z, bpt.x, bpt.y, bpt.z)) continue;
      pt = bpt;
    }

    let score = -d * 3.0;
    if (d < 4.5) score += 600 - d * 50;
    else if (d < 10.0) score += 200 - d * 10;
    if (z.type === 'runner') score += d < 15 ? 260 : 90;
    if (z.type === 'armored') score += 30;
    if (z.elite) score += preferElite ? (d > 8 && nearestRunnerDist > 8 ? 220 : 40) : 40;

    if (score > bestScore) {
      bestScore = score;
      best = { z, d, pt };
    }
  }
  return { best, nearestThreatDist, nearestRunnerDist, closeCount, veryCloseCount };
}

function totalAmmo(g) {
  let n = 0;
  for (const s of g.loadout.slots) if (s) n += s.mag + s.reserve;
  return n;
}

function rifleAmmo(g) {
  const s = g.loadout.slots[0];
  return s ? s.mag + s.reserve : 0;
}

function nearestCrate(g, maxDist = 45) {
  const p = g.player.pos;
  let best = null, bd = maxDist;
  for (const c of g.interact.crates) {
    if (c.opened) continue;
    const d = Math.hypot(c.spot.x - p.x, c.spot.z - p.z);
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}

function nearestStation(g, kind) {
  const p = g.player.pos;
  let best = null, bd = Infinity;
  for (const st of g.level.poi.stations) {
    if (st.kind !== kind) continue;
    const d = Math.hypot(st.x - p.x, st.z - p.z);
    if (d < bd) { bd = d; best = st; }
  }
  return best;
}

function nearestDrop(g, maxDist = 14) {
  const p = g.player.pos;
  let best = null, bd = maxDist;
  for (const dr of g.interact.drops) {
    const d = Math.hypot(dr.x - p.x, dr.z - p.z);
    if (d < bd) { bd = d; best = dr; }
  }
  return best;
}

function countCluster(g, cx, cz, radius = 6.8) {
  let n = 0;
  for (const z of g.enemies.zombies) {
    if (!z.alive) continue;
    if (Math.hypot(z.pos.x - cx, z.pos.z - cz) <= radius) n++;
  }
  return n;
}

function shouldPlate(v, nearestThreatDist, phase) {
  if (phase === 'board') return false;
  if (v.plates <= 0 || v.plateT > 0) return false;
  // Armor max is 150 (3 plates x 50). Plating fills to the next multiple of 50.
  const missingInSlot = 50 - (v.armor % 50);
  const fullGain = (v.armor < 150) && (v.armor % 50 === 0 || missingInSlot >= 25);
  if (v.armor <= 0) return nearestThreatDist > 1.8 || v.health < 65;
  if (v.armor < 150 && fullGain) {
    if (v.armor <= 50 && nearestThreatDist > 2.5) return true;
    if (v.armor <= 100 && nearestThreatDist > 4.0) return true;
    if (v.armor < 150 && nearestThreatDist > 6.0) return true;
  }
  return false;
}

export function runTasV2(seed, opts = {}) {
  const maxTicks = opts.maxTicks ?? 54000;
  const cfg = {
    defenseFirst: opts.defenseFirst ?? true,
    buyTier1: opts.buyTier1 ?? true,
    buyTier2: opts.buyTier2 ?? false,
    farmCratesBeforeDef: opts.farmCratesBeforeDef ?? 0,
    orbitSpeed: opts.orbitSpeed ?? 0.045,
    orbitRadius: opts.orbitRadius ?? 8.2,
    lzOrbitRadius: opts.lzOrbitRadius ?? 11.0,
    headshotAlways: opts.headshotAlways ?? true,
    bodyDistThresh: opts.bodyDistThresh ?? 0,
    engageRangeGo: opts.engageRangeGo ?? 34,
    burstMod: opts.burstMod ?? 12,
    burstOn: opts.burstOn ?? 5,
    kiteSprintDist: opts.kiteSprintDist ?? 6.2,
    defEscapeDist: opts.defEscapeDist ?? 5.0,
    defEscapeCount: opts.defEscapeCount ?? 4,
    defEscapeRadius: opts.defEscapeRadius ?? 18.0,
    defEscapeTimer: opts.defEscapeTimer ?? 55,
    plateCooldownTicks: opts.plateCooldownTicks ?? 85,
    huntMinDist: opts.huntMinDist ?? 14.0,
    huntMaxDist: opts.huntMaxDist ?? 25.0,
    crateDetourDist: opts.crateDetourDist ?? 18.0,
    ammoBuyThresh: opts.ammoBuyThresh ?? 120,
    plateBuyThresh: opts.plateBuyThresh ?? 5,
    grenadeBuyThresh: opts.grenadeBuyThresh ?? 4,
    upgradeCashMin: opts.upgradeCashMin ?? 2500,
    fireErrClose: opts.fireErrClose ?? 0.12,
    fireErrMid: opts.fireErrMid ?? 0.04,
    fireErrFar: opts.fireErrFar ?? 0.025,
    adsMinDist: opts.adsMinDist ?? 3.8,
    adsReadyThresh: opts.adsReadyThresh ?? 0.85,
    trace: opts.trace ?? false,
  };

  const g = new HeadlessGame(seed);
  const actions = [];

  const nav = new NavGrid(-70, -110, 70, 100);
  nav.build(g.level.world);
  let flowKey = '';
  let flowAge = 999;
  const dirOut = { x: 0, z: 0 };

  function navDirection(tx, tz, maxAge = 28) {
    const key = `${Math.round(tx)},${Math.round(tz)}`;
    if (key !== flowKey || flowAge >= maxAge) {
      nav.computeFlow(tx, tz);
      flowKey = key;
      flowAge = 0;
    } else {
      flowAge++;
    }
    if (nav.flowDir(g.player.pos.x, g.player.pos.z, dirOut)) return { x: dirOut.x, z: dirOut.z };
    const dx = tx - g.player.pos.x;
    const dz = tz - g.player.pos.z;
    const l = Math.hypot(dx, dz) || 1;
    return { x: dx / l, z: dz / l };
  }

  let stuckCount = 0;
  let lastX = g.player.pos.x;
  let lastZ = g.player.pos.z;
  let grenadeCooldown = 0;
  let interactCooldown = 0;
  let plateCooldown = 0;
  let orbitAngle = 0;
  let orbitDir = 1;
  let orbitFlipCooldown = 0;
  let escapingTimer = 0;
  let lastPhase = '';
  const events = [];

  for (let t = 0; t < maxTicks && g.state === 'playing'; t++) {
    const p = g.player;
    const v = p.vitals;
    const m = g.mission;
    const poi = g.level.poi;
    const rifle = g.loadout.slots[0];
    const rifleTier = rifle ? rifle.tier : 0;
    const rAmmo = rifleAmmo(g);
    const ammoLeft = totalAmmo(g);
    const upgStation = nearestStation(g, 'upgrade');
    const buyStation = nearestStation(g, 'buy');

    if (grenadeCooldown > 0) grenadeCooldown--;
    if (interactCooldown > 0) interactCooldown--;
    if (plateCooldown > 0) plateCooldown--;
    if (orbitFlipCooldown > 0) orbitFlipCooldown--;
    if (escapingTimer > 0) escapingTimer--;

    if (t % 20 === 0) {
      const moved = Math.hypot(p.pos.x - lastX, p.pos.z - lastZ);
      lastX = p.pos.x;
      lastZ = p.pos.z;
      if (moved < 0.22) stuckCount++;
      else stuckCount = 0;
    }

    let phase = 'defense_go';
    let objX = poi.transmitter.x;
    let objZ = poi.transmitter.z;

    const eliteAlive = m.hunt.status !== 'complete' && g.enemies.elite && g.enemies.elite.alive;
    const wantTier1 = cfg.buyTier1 && rifleTier === 0 && g.loadout.cash >= cfg.upgradeCashMin && upgStation;
    const wantTier2 = cfg.buyTier2 && rifleTier === 1 && g.loadout.cash >= 5000 && upgStation && m.extraction.state === 'locked';

    if (m.extraction.state === 'landed') {
      phase = 'board'; objX = poi.boardPoint.x; objZ = poi.boardPoint.z;
    } else if (m.extraction.state === 'called') {
      phase = 'lz_hold'; objX = poi.lzPad.x; objZ = poi.lzPad.z;
    } else if (m.extraction.state === 'unlocked') {
      phase = 'radio_go'; objX = poi.radio.x; objZ = poi.radio.z;
    } else if ((wantTier1 || wantTier2) && (m.defense.status !== 'active' || g.mission.stats.cratesLooted >= 1)) {
      // Wait: if we have $2500 and rifleTier === 0, go upgrade immediately even mid-defense (decay is only 0.004/s!)
      phase = 'upgrade_go'; objX = upgStation.x; objZ = upgStation.z;
    } else if (m.defense.status === 'active') {
      phase = 'defense_hold'; objX = poi.transmitter.x; objZ = poi.transmitter.z;
    } else if (cfg.farmCratesBeforeDef > 0 && m.stats.cratesLooted < cfg.farmCratesBeforeDef && rifleTier === 0) {
      const c = nearestCrate(g, 160);
      if (c) { phase = 'resupply_crate'; objX = c.spot.x; objZ = c.spot.z; }
    } else if (cfg.defenseFirst && m.defense.status === 'inactive') {
      phase = 'defense_go'; objX = poi.transmitter.x; objZ = poi.transmitter.z;
    } else if (eliteAlive) {
      phase = 'hunt'; objX = g.enemies.elite.pos.x; objZ = g.enemies.elite.pos.z;
    } else if (m.defense.status === 'inactive') {
      phase = 'defense_go'; objX = poi.transmitter.x; objZ = poi.transmitter.z;
    }

    const needAmmoBuy = rAmmo < (phase === 'hunt' || phase === 'defense_go' ? cfg.ammoBuyThresh : 60);
    const needPlateBuy = v.plates < (phase === 'defense_go' ? 4 : 2);
    const reserveForUpgrade = (cfg.buyTier1 && rifleTier === 0) ? 2500 : 0;
    const spareCash = g.loadout.cash - reserveForUpgrade;

    const ammoDrop = nearestDrop(g, ammoLeft < 100 ? 22 : 9);
    const nearCrate = nearestCrate(g, ammoLeft < 85 ? 60 : cfg.crateDetourDist);

    if (phase !== 'board' && phase !== 'defense_hold' && phase !== 'upgrade_go') {
      if (ammoDrop && (phase !== 'lz_hold' || Math.hypot(ammoDrop.x - poi.lzPad.x, ammoDrop.z - poi.lzPad.z) < 16)) {
        phase = 'resupply_drop';
        objX = ammoDrop.x;
        objZ = ammoDrop.z;
      } else if (buyStation && (
        (rAmmo < 35 && g.loadout.cash >= 400) ||
        ((needAmmoBuy || needPlateBuy) && spareCash >= 400 && Math.hypot(buyStation.x - p.pos.x, buyStation.z - p.pos.z) < (phase === 'defense_go' ? 95 : 48))
      ) && (phase !== 'radio_go' || rAmmo < 25)) {
        phase = 'resupply_buy';
        objX = buyStation.x;
        objZ = buyStation.z;
      } else if (nearCrate && phase !== 'lz_hold' && (
        rAmmo < 70 ||
        Math.hypot(nearCrate.spot.x - p.pos.x, nearCrate.spot.z - p.pos.z) < (rifleTier === 0 ? cfg.crateDetourDist : 9)
      )) {
        phase = 'resupply_crate';
        objX = nearCrate.spot.x;
        objZ = nearCrate.spot.z;
      }
    } else if (phase === 'upgrade_go' && buyStation && rAmmo < 25 && g.loadout.cash >= 2900) {
      phase = 'resupply_buy';
      objX = buyStation.x;
      objZ = buyStation.z;
    }

    if (cfg.trace && phase !== lastPhase) {
      events.push({ t, s: Number((t / 60).toFixed(1)), phase, cash: g.loadout.cash, tier: rifleTier, hp: Math.round(v.health), armor: Math.round(v.armor), plates: v.plates, ammo: rAmmo, eliteHp: g.enemies.elite && g.enemies.elite.alive ? Math.round(g.enemies.elite.hp) : 0, def: Number(m.defense.progress.toFixed(2)) });
      lastPhase = phase;
    }

    const { best, nearestThreatDist, nearestRunnerDist, closeCount, veryCloseCount } = findBestTarget(g, {
      maxRange: phase === 'hunt' ? 60 : 48,
      preferElite: phase === 'hunt',
      headshot: cfg.headshotAlways,
    });

    let aimPt = best ? best.pt : null;
    if (best && !cfg.headshotAlways && best.d < cfg.bodyDistThresh && !best.z.elite) {
      aimPt = zombieAimPoint(best.z, false);
    }

    let dodgeX = 0;
    let dodgeZ = 0;
    for (const z of g.enemies.zombies) {
      if (!z.alive) continue;
      const dxz = p.pos.x - z.pos.x;
      const dzz = p.pos.z - z.pos.z;
      const d = Math.hypot(dxz, dzz);
      const safeR = z.elite ? 13.5 : z.type === 'runner' ? 9.5 : 6.2;
      if (d > 0.05 && d < safeR) {
        const w = (safeR - d) / safeR;
        dodgeX += (dxz / d) * w * (z.elite ? 4.2 : 3.5);
        dodgeZ += (dzz / d) * w * (z.elite ? 4.2 : 3.5);
      }
    }

    let mvX = 0;
    let mvZ = 0;
    let wantSprint = false;
    const objDist = Math.hypot(objX - p.pos.x, objZ - p.pos.z);

    if (phase === 'defense_hold') {
      // Hit-and-run defense: decay is only 0.004/s! When swarmed or hurt, kite a controlled circle around (40,6).
      const triggerEscape = (
        (v.armor <= 0 && (v.health < 75 || nearestThreatDist < 5.0)) ||
        (nearestThreatDist < cfg.defEscapeDist) ||
        (veryCloseCount >= 2) ||
        (closeCount >= cfg.defEscapeCount && v.armor < 100) ||
        (v.plateT > 0)
      );
      if (triggerEscape) escapingTimer = Math.max(escapingTimer, cfg.defEscapeTimer);
      if (escapingTimer > 0 && nearestThreatDist > 7.5 && v.armor >= 50 && v.plateT <= 0) {
        escapingTimer = 0;
      }
      if (escapingTimer > 0) {
        orbitAngle += orbitDir * (cfg.orbitSpeed * 1.15);
        const goalX = poi.transmitter.x + Math.cos(orbitAngle) * cfg.defEscapeRadius;
        const goalZ = poi.transmitter.z + Math.sin(orbitAngle) * cfg.defEscapeRadius;
        mvX = goalX - p.pos.x;
        mvZ = goalZ - p.pos.z;
        wantSprint = v.plateT <= 0;
      } else {
        orbitAngle += orbitDir * cfg.orbitSpeed;
        if (orbitFlipCooldown <= 0 && nearestThreatDist < 4.0) {
          orbitDir = -orbitDir;
          orbitFlipCooldown = 45;
        }
        const goalX = poi.transmitter.x + Math.cos(orbitAngle) * cfg.orbitRadius;
        const goalZ = poi.transmitter.z + Math.sin(orbitAngle) * cfg.orbitRadius;
        mvX = goalX - p.pos.x;
        mvZ = goalZ - p.pos.z;
        wantSprint = nearestRunnerDist < cfg.kiteSprintDist - 0.5;
        if (objDist > 8.6) {
          const nd = navDirection(poi.transmitter.x, poi.transmitter.z, 20);
          mvX = nd.x;
          mvZ = nd.z;
          wantSprint = nearestThreatDist > 4.5;
        }
      }
    } else if (phase === 'lz_hold') {
      orbitAngle += orbitDir * cfg.orbitSpeed;
      if (orbitFlipCooldown <= 0 && nearestThreatDist < 5.0) {
        orbitDir = -orbitDir;
        orbitFlipCooldown = 45;
      }
      const goalX = poi.lzPad.x + Math.cos(orbitAngle) * cfg.lzOrbitRadius;
      const goalZ = poi.lzPad.z + Math.sin(orbitAngle) * cfg.lzOrbitRadius;
      mvX = goalX - p.pos.x;
      mvZ = goalZ - p.pos.z;
      wantSprint = nearestRunnerDist < cfg.kiteSprintDist || (v.armor <= 0 && nearestThreatDist < 8);
      if (objDist > 18) {
        const nd = navDirection(poi.lzPad.x, poi.lzPad.z, 20);
        mvX = nd.x;
        mvZ = nd.z;
        wantSprint = true;
      }
    } else if (phase === 'hunt') {
      if (objDist > cfg.huntMaxDist) {
        const nd = navDirection(objX, objZ, 24);
        mvX = nd.x;
        mvZ = nd.z;
        wantSprint = nearestThreatDist > 9 || nearestRunnerDist < cfg.kiteSprintDist;
      } else if (objDist < cfg.huntMinDist) {
        const bx = p.pos.x - objX;
        const bz = p.pos.z - objZ;
        const bl = Math.hypot(bx, bz) || 1;
        mvX = bx / bl;
        mvZ = bz / bl;
        wantSprint = nearestThreatDist < 7.0 || objDist < 9.5;
      } else {
        const a = Math.atan2(p.pos.z - objZ, p.pos.x - objX) + orbitDir * 0.045;
        const ring = (cfg.huntMinDist + cfg.huntMaxDist) * 0.5;
        mvX = (objX + Math.cos(a) * ring) - p.pos.x;
        mvZ = (objZ + Math.sin(a) * ring) - p.pos.z;
        wantSprint = nearestRunnerDist < cfg.kiteSprintDist || (v.armor <= 0 && nearestThreatDist < 8);
      }
    } else {
      const nd = navDirection(objX, objZ, 28);
      mvX = nd.x;
      mvZ = nd.z;
      wantSprint = true;
    }

    if (phase === 'board' && objDist < 7.5) {
      dodgeX = 0;
      dodgeZ = 0;
    }
    const mvLen = Math.hypot(mvX, mvZ) || 1;
    let finalX = mvX / mvLen + dodgeX;
    let finalZ = mvZ / mvLen + dodgeZ;

    if (phase === 'defense_hold' && escapingTimer <= 0 && v.plateT <= 0) {
      const nx = p.pos.x + finalX * 0.8;
      const nz = p.pos.z + finalZ * 0.8;
      if (Math.hypot(nx - poi.transmitter.x, nz - poi.transmitter.z) > MISSION.defenseRadius - 0.5) {
        finalX = poi.transmitter.x - p.pos.x;
        finalZ = poi.transmitter.z - p.pos.z;
      }
    }

    if (stuckCount > 1) {
      const jitterA = t * 0.21;
      finalX += Math.cos(jitterA) * 2.6;
      finalZ += Math.sin(jitterA) * 2.6;
    }

    let dx = 0;
    let dy = 0;
    let extraMask = 0;
    const w = g.weapons.active;

    if (plateCooldown <= 0 && shouldPlate(v, nearestThreatDist, phase)) {
      extraMask |= BIT.PLATE;
      plateCooldown = cfg.plateCooldownTicks;
    }

    if (w && g.loadout.active === 0 && w.mag <= 0 && w.reserve <= 0 && g.loadout.slots[1] && (g.loadout.slots[1].mag + g.loadout.slots[1].reserve > 0)) {
      extraMask |= BIT.WEAPON2;
    } else if (w && g.loadout.active === 1 && g.loadout.slots[0] && (g.loadout.slots[0].mag + g.loadout.slots[0].reserve > 0)) {
      extraMask |= BIT.WEAPON1;
    }

    // Never stop to shoot while fleeing at close range or rushing straight to upgrade bench / helicopter!
    const sprintOnlyPhase = (phase === 'board') || (phase === 'upgrade_go' && nearestThreatDist > 4.5 && objDist > 3.5);
    const mustSprintEscape = (
      (nearestRunnerDist < cfg.kiteSprintDist - 0.6 && (v.armor < 50 || v.health < 75)) ||
      (nearestThreatDist < 3.4 && v.armor <= 0) ||
      (phase === 'defense_hold' && escapingTimer > 20 && nearestThreatDist < 4.8 && v.armor < 50)
    );
    const canShoot = best && aimPt && v.plateT <= 0 && !sprintOnlyPhase && !mustSprintEscape;
    const shouldEngage = canShoot && (
      phase === 'defense_hold' || phase === 'hunt' || phase === 'lz_hold' || best.d < cfg.engageRangeGo
    );

    if (shouldEngage) {
      const tx = aimPt.x - p.pos.x;
      const ty = aimPt.y - p.eyeY;
      const tz = aimPt.z - p.pos.z;
      const horiz = Math.hypot(tx, tz) || 1;
      const targetYaw = Math.atan2(-tx, -tz);
      const targetPitch = Math.atan2(ty, horiz);
      [dx, dy] = quantizeLook(p, targetYaw, targetPitch, 800);
      const aimErr = Math.hypot(wrapAngle(targetYaw - p.yaw), targetPitch - p.pitch);
      const useAds = best.d > cfg.adsMinDist;
      if (useAds) extraMask |= BIT.AIM;
      if (w && w.mag <= 0) {
        extraMask |= BIT.RELOAD;
      } else {
        const fireThresh = best.d < 5.0 ? cfg.fireErrClose : best.d < 15 ? cfg.fireErrMid : cfg.fireErrFar;
        const readyAds = !useAds || g.weapons.adsT >= cfg.adsReadyThresh || best.d < 4.5;
        if (aimErr < fireThresh && readyAds) {
          if (best.d < 6.5 || (t % cfg.burstMod) < cfg.burstOn) extraMask |= BIT.FIRE;
        }
        wantSprint = false;
      }
      if (
        grenadeCooldown <= 0 &&
        g.loadout.grenades > 0 &&
        best.d > 8.5 && best.d < 20 &&
        nearestThreatDist > 7.5 &&
        aimErr < 0.085 &&
        (best.z.elite || countCluster(g, best.z.pos.x, best.z.pos.z, 6.8) >= 3 || closeCount >= 4)
      ) {
        extraMask |= BIT.GRENADE;
        grenadeCooldown = 260;
      }
    } else {
      const fl = Math.hypot(finalX, finalZ);
      if (fl > 1e-3) {
        const travelYaw = Math.atan2(-finalX, -finalZ);
        [dx, dy] = quantizeLook(p, travelYaw, 0, 280);
      }
      if (w && w.mag < Math.floor(w.magSize * 0.7) && w.reserve > 0 && !w.reloadPhase && v.plateT <= 0) {
        extraMask |= BIT.RELOAD;
      }
    }

    if (g.station === 'upgrade') {
      if (rifleTier === 0 && g.loadout.cash >= 2500) extraMask |= BIT.BUY3;
      else if (cfg.buyTier2 && rifleTier === 1 && g.loadout.cash >= 5000) extraMask |= BIT.BUY3;
    } else if (g.station === 'buy') {
      const cashLeft = g.loadout.cash - (rifleTier === 0 && cfg.buyTier1 ? 2500 : 0);
      if (rAmmo < 180 && (g.loadout.cash >= 400 && (rAmmo < 60 || cashLeft >= 400))) extraMask |= BIT.BUY3;
      else if (v.plates < cfg.plateBuyThresh && cashLeft >= 250) extraMask |= BIT.BUY4;
      else if (g.loadout.grenades < cfg.grenadeBuyThresh && cashLeft >= 250) extraMask |= BIT.BUY5;
    }

    if (interactCooldown <= 0) {
      const it = g.findInteraction();
      if (it && (it.kind === 'transmitter' || it.kind === 'radio' || it.kind === 'board' || it.kind === 'crate')) {
        extraMask |= BIT.INTERACT;
        interactCooldown = 10;
      } else if (it && it.kind === 'station' && it.station === 'upgrade' && g.station !== 'upgrade' && rifleTier === 0 && g.loadout.cash >= 2500) {
        extraMask |= BIT.INTERACT;
        interactCooldown = 12;
      } else if (it && it.kind === 'station' && it.station === 'upgrade' && g.station !== 'upgrade' && cfg.buyTier2 && rifleTier === 1 && g.loadout.cash >= 5000) {
        extraMask |= BIT.INTERACT;
        interactCooldown = 12;
      } else if (it && it.kind === 'station' && it.station === 'buy' && g.station !== 'buy' && (
        (rAmmo < 60 && g.loadout.cash >= 400) ||
        ((rAmmo < 160 || v.plates < cfg.plateBuyThresh) && (g.loadout.cash - (rifleTier === 0 && cfg.buyTier1 ? 2500 : 0)) >= 250)
      )) {
        extraMask |= BIT.INTERACT;
        interactCooldown = 16;
      }
    }

    let mask = moveMaskToward(p.yaw, finalX, finalZ, wantSprint, false) | extraMask;
    if (stuckCount > 2 && (t % 35 === 0)) mask |= BIT.JUMP;

    g.step(mask, dx, dy);
    actions.push([mask, dx, dy]);
  }
  return { actions, summary: g.getSummary(), events };
}
