// Baseline and TAS-optimized solvers for bridge-mind/claude-opus-5.5-zombies-game (ext_js_dead_signal_zombies).
// Both emit pure discrete per-tick actions: [bitmask, mouseDXInt, mouseDYInt] at 60 Hz.
import { HeadlessGame, BIT, MISSION, NavGrid } from './adapter.mjs';

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function quantizeLook(player, targetYaw, targetPitch, maxStep = 750) {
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
  if (headshot && z.headPos && z.headPos.y > z.pos.y + 0.5) {
    return { x: z.headPos.x, y: z.headPos.y, z: z.headPos.z };
  }
  const s = z.scale || 1;
  const y = z.pos.y + (headshot ? 1.32 * s : 0.9 * s);
  return { x: z.pos.x, y, z: z.pos.z };
}

function findBestTarget(g, opts = {}) {
  const p = g.player;
  const world = g.level.world;
  const maxRange = opts.maxRange ?? 45;
  const preferElite = opts.preferElite ?? false;
  const headshot = opts.headshot ?? true;
  let best = null;
  let bestScore = -Infinity;
  let nearestThreatDist = Infinity;
  let closeCount = 0;

  for (const z of g.enemies.zombies) {
    if (!z.alive) continue;
    const d = Math.hypot(z.pos.x - p.pos.x, z.pos.z - p.pos.z);
    if (d < nearestThreatDist) nearestThreatDist = d;
    if (d < 8.5) closeCount++;
    if (d > maxRange) continue;
    const pt = zombieAimPoint(z, headshot);
    if (world.segmentBlocked(p.pos.x, p.eyeY, p.pos.z, pt.x, pt.y, pt.z)) continue;
    // Also check body center if headshot line is occluded
    let score = -d * 3.0;
    if (d < 5.0) score += 350 - d * 35;
    else if (d < 10.0) score += 90;
    if (z.type === 'runner') score += 65;
    if (z.type === 'armored') score += 20;
    if (z.elite) score += preferElite ? 180 : 40;
    if (score > bestScore) {
      bestScore = score;
      best = { z, d, pt };
    }
  }
  return { best, nearestThreatDist, closeCount };
}

function totalAmmo(g) {
  let n = 0;
  for (const s of g.loadout.slots) if (s) n += s.mag + s.reserve;
  return n;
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

function nearestBuyStation(g) {
  const p = g.player.pos;
  let best = null, bd = Infinity;
  for (const st of g.level.poi.stations) {
    if (st.kind !== 'buy') continue;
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

function countCluster(g, cx, cz, radius = 6.5) {
  let n = 0;
  for (const z of g.enemies.zombies) {
    if (!z.alive) continue;
    if (Math.hypot(z.pos.x - cx, z.pos.z - cz) <= radius) n++;
  }
  return n;
}

export function runBaseline(seed, maxTicks = 12000) {
  const g = new HeadlessGame(seed);
  const actions = [];
  for (let t = 0; t < maxTicks && g.state === 'playing'; t++) {
    const p = g.player;
    const { best } = findBestTarget(g, { maxRange: 22, headshot: false });
    let mask = BIT.FORWARD;
    let dx = 0;
    let dy = 0;
    if (best) {
      const tx = best.pt.x - p.pos.x;
      const ty = best.pt.y - p.eyeY;
      const tz = best.pt.z - p.pos.z;
      const horiz = Math.hypot(tx, tz) || 1;
      const targetYaw = Math.atan2(-tx, -tz);
      const targetPitch = Math.atan2(ty, horiz);
      [dx, dy] = quantizeLook(p, targetYaw, targetPitch, 220);
      if (best.d < 4) mask = BIT.BACK;
      const w = g.weapons.active;
      if (w && w.mag <= 0) mask |= BIT.RELOAD;
      else mask |= BIT.FIRE;
    } else {
      if ((t % 300) > 260) dx = 25;
    }
    g.step(mask, dx, dy);
    actions.push([mask, dx, dy]);
  }
  return { actions, summary: g.getSummary() };
}

export function runTas(seed, opts = {}) {
  const maxTicks = opts.maxTicks ?? 36000;
  const cfg = {
    orbitSpeed: opts.orbitSpeed ?? 0.036,
    orbitRadius: opts.orbitRadius ?? 7.8,
    plateArmorThresh: opts.plateArmorThresh ?? 95,
    plateSafeDist: opts.plateSafeDist ?? 0,
    engageRangeGo: opts.engageRangeGo ?? 22,
    headshotAlways: opts.headshotAlways ?? false,
    bodyDistThresh: opts.bodyDistThresh ?? 24.0,
    burstMod: opts.burstMod ?? 8,
    burstOn: opts.burstOn ?? 5,
    defenseFirst: opts.defenseFirst ?? false,
  };

  const g = new HeadlessGame(seed);
  const actions = [];

  const nav = new NavGrid(-70, -110, 70, 100);
  nav.build(g.level.world);
  let flowKey = '';
  let flowAge = 999;
  const dirOut = { x: 0, z: 0 };

  function navDirection(tx, tz, maxAge = 30) {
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

  for (let t = 0; t < maxTicks && g.state === 'playing'; t++) {
    const p = g.player;
    const v = p.vitals;
    const m = g.mission;
    const poi = g.level.poi;

    if (grenadeCooldown > 0) grenadeCooldown--;
    if (interactCooldown > 0) interactCooldown--;
    if (plateCooldown > 0) plateCooldown--;
    if (orbitFlipCooldown > 0) orbitFlipCooldown--;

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
    if (cfg.defenseFirst) {
      if (m.defense.status === 'inactive') { phase = 'defense_go'; objX = poi.transmitter.x; objZ = poi.transmitter.z; }
      else if (m.defense.status === 'active') { phase = 'defense_hold'; objX = poi.transmitter.x; objZ = poi.transmitter.z; }
      else if (m.hunt.status !== 'complete' && g.enemies.elite && g.enemies.elite.alive) { phase = 'hunt'; objX = g.enemies.elite.pos.x; objZ = g.enemies.elite.pos.z; }
      else if (m.extraction.state === 'unlocked') { phase = 'radio_go'; objX = poi.radio.x; objZ = poi.radio.z; }
      else if (m.extraction.state === 'called') { phase = 'lz_hold'; objX = poi.lzPad.x; objZ = poi.lzPad.z; }
      else if (m.extraction.state === 'landed') { phase = 'board'; objX = poi.boardPoint.x; objZ = poi.boardPoint.z; }
    } else {
      if (m.hunt.status !== 'complete' && g.enemies.elite && g.enemies.elite.alive) { phase = 'hunt'; objX = g.enemies.elite.pos.x; objZ = g.enemies.elite.pos.z; }
      else if (m.defense.status === 'inactive') { phase = 'defense_go'; objX = poi.transmitter.x; objZ = poi.transmitter.z; }
      else if (m.defense.status === 'active') { phase = 'defense_hold'; objX = poi.transmitter.x; objZ = poi.transmitter.z; }
      else if (m.extraction.state === 'unlocked') { phase = 'radio_go'; objX = poi.radio.x; objZ = poi.radio.z; }
      else if (m.extraction.state === 'called') { phase = 'lz_hold'; objX = poi.lzPad.x; objZ = poi.lzPad.z; }
      else if (m.extraction.state === 'landed') { phase = 'board'; objX = poi.boardPoint.x; objZ = poi.boardPoint.z; }
    }

    const ammoLeft = totalAmmo(g);
    const ammoDrop = nearestDrop(g, ammoLeft < 80 ? 22 : 9);
    const nearCrate = nearestCrate(g, ammoLeft < 70 ? 60 : 12);
    if (ammoDrop && phase !== 'board' && phase !== 'defense_hold') {
      phase = 'resupply_drop';
      objX = ammoDrop.x;
      objZ = ammoDrop.z;
    } else if (ammoLeft < 40 && g.loadout.cash >= 400 && phase !== 'board') {
      const bs = nearestBuyStation(g);
      if (bs) {
        phase = 'resupply_buy';
        objX = bs.x;
        objZ = bs.z;
      }
    } else if (nearCrate && (ammoLeft < 70 || (phase !== 'defense_hold' && phase !== 'board' && Math.hypot(nearCrate.spot.x - p.pos.x, nearCrate.spot.z - p.pos.z) < 11))) {
      phase = 'resupply_crate';
      objX = nearCrate.spot.x;
      objZ = nearCrate.spot.z;
    }

    const { best, nearestThreatDist, closeCount } = findBestTarget(g, {
      maxRange: phase === 'hunt' ? 55 : 45,
      preferElite: phase === 'hunt',
      headshot: cfg.headshotAlways,
    });

    // If a zombie is dangerously close (< bodyDistThresh), aim center-mass for guaranteed hit/stagger
    let aimPt = best ? best.pt : null;
    if (best && !cfg.headshotAlways && best.d < cfg.bodyDistThresh) {
      aimPt = zombieAimPoint(best.z, false);
    }

    // Repulsive dodging force from close zombies
    let dodgeX = 0;
    let dodgeZ = 0;
    for (const z of g.enemies.zombies) {
      if (!z.alive) continue;
      const dxz = p.pos.x - z.pos.x;
      const dzz = p.pos.z - z.pos.z;
      const d = Math.hypot(dxz, dzz);
      const safeR = z.elite ? 11.0 : z.type === 'runner' ? 8.0 : 5.8;
      if (d > 0.05 && d < safeR) {
        const w = (safeR - d) / safeR;
        dodgeX += (dxz / d) * w * 3.0;
        dodgeZ += (dzz / d) * w * 3.0;
      }
    }

    let mvX = 0;
    let mvZ = 0;
    let wantSprint = false;
    const objDist = Math.hypot(objX - p.pos.x, objZ - p.pos.z);

    if (phase === 'defense_hold') {
      // Kite smoothly around the perimeter; if low HP/armor & swarmed, briefly peel out with dodge force
      const needEscape = (v.armor <= 0 && v.health < 55 && nearestThreatDist < 4.5) || v.plateT > 0;
      if (needEscape) {
        mvX = dodgeX;
        mvZ = dodgeZ;
        wantSprint = v.plateT <= 0;
      } else {
        orbitAngle += orbitDir * cfg.orbitSpeed;
        if (orbitFlipCooldown <= 0 && nearestThreatDist < 3.4) {
          orbitDir = -orbitDir;
          orbitFlipCooldown = 50;
        }
        const goalX = poi.transmitter.x + Math.cos(orbitAngle) * cfg.orbitRadius;
        const goalZ = poi.transmitter.z + Math.sin(orbitAngle) * cfg.orbitRadius;
        mvX = goalX - p.pos.x;
        mvZ = goalZ - p.pos.z;
        if (objDist > 8.6) {
          const nd = navDirection(poi.transmitter.x, poi.transmitter.z, 20);
          mvX = nd.x;
          mvZ = nd.z;
          wantSprint = true;
        }
      }
    } else if (phase === 'lz_hold') {
      orbitAngle += orbitDir * cfg.orbitSpeed;
      if (orbitFlipCooldown <= 0 && nearestThreatDist < 4.5) {
        orbitDir = -orbitDir;
        orbitFlipCooldown = 50;
      }
      const goalX = poi.lzPad.x + Math.cos(orbitAngle) * 10.5;
      const goalZ = poi.lzPad.z + Math.sin(orbitAngle) * 10.5;
      mvX = goalX - p.pos.x;
      mvZ = goalZ - p.pos.z;
      if (objDist > 16) {
        const nd = navDirection(poi.lzPad.x, poi.lzPad.z, 20);
        mvX = nd.x;
        mvZ = nd.z;
        wantSprint = true;
      }
    } else if (phase === 'hunt') {
      if (objDist > 22) {
        const nd = navDirection(objX, objZ, 25);
        mvX = nd.x;
        mvZ = nd.z;
        wantSprint = nearestThreatDist > 10;
      } else if (objDist < 12) {
        const bx = p.pos.x - objX;
        const bz = p.pos.z - objZ;
        const bl = Math.hypot(bx, bz) || 1;
        mvX = bx / bl;
        mvZ = bz / bl;
        wantSprint = nearestThreatDist < 5.5;
      } else {
        const a = Math.atan2(p.pos.z - objZ, p.pos.x - objX) + orbitDir * 0.04;
        mvX = (objX + Math.cos(a) * 16) - p.pos.x;
        mvZ = (objZ + Math.sin(a) * 16) - p.pos.z;
      }
    } else {
      const nd = navDirection(objX, objZ, 30);
      mvX = nd.x;
      mvZ = nd.z;
      wantSprint = nearestThreatDist > 6.5 || phase === 'board';
    }

    if (phase === 'board' && objDist < 6.5) {
      dodgeX = 0;
      dodgeZ = 0;
    }
    const mvLen = Math.hypot(mvX, mvZ) || 1;
    let finalX = mvX / mvLen + dodgeX;
    let finalZ = mvZ / mvLen + dodgeZ;

    if (phase === 'defense_hold' && !(v.armor <= 0 && v.health < 55 && nearestThreatDist < 4.5) && v.plateT <= 0) {
      const nx = p.pos.x + finalX * 0.8;
      const nz = p.pos.z + finalZ * 0.8;
      if (Math.hypot(nx - poi.transmitter.x, nz - poi.transmitter.z) > MISSION.defenseRadius - 0.6) {
        finalX = poi.transmitter.x - p.pos.x;
        finalZ = poi.transmitter.z - p.pos.z;
      }
    }

    if (stuckCount > 1) {
      const jitterA = t * 0.19;
      finalX += Math.cos(jitterA) * 2.4;
      finalZ += Math.sin(jitterA) * 2.4;
    }

    let dx = 0;
    let dy = 0;
    let extraMask = 0;
    const w = g.weapons.active;

    // Aggressive plating: always plate when armor drops below threshold and we have plates!
    if (
      v.armor < cfg.plateArmorThresh &&
      v.plates > 0 &&
      v.plateT <= 0 &&
      plateCooldown <= 0 &&
      (nearestThreatDist > cfg.plateSafeDist || v.health < 50) &&
      phase !== 'board'
    ) {
      extraMask |= BIT.PLATE;
      plateCooldown = 85;
    }

    if (w && g.loadout.active === 0 && w.mag <= 0 && w.reserve <= 0 && g.loadout.slots[1] && (g.loadout.slots[1].mag + g.loadout.slots[1].reserve > 0)) {
      extraMask |= BIT.WEAPON2;
    } else if (w && g.loadout.active === 1 && g.loadout.slots[0] && (g.loadout.slots[0].mag + g.loadout.slots[0].reserve > 0)) {
      extraMask |= BIT.WEAPON1;
    }

    const canShoot = best && aimPt && v.plateT <= 0 && phase !== 'board';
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
      [dx, dy] = quantizeLook(p, targetYaw, targetPitch, 750);
      const aimErr = Math.hypot(wrapAngle(targetYaw - p.yaw), targetPitch - p.pitch);
      const useAds = best.d > 4.5;
      if (useAds) extraMask |= BIT.AIM;
      if (w && w.mag <= 0) {
        extraMask |= BIT.RELOAD;
      } else {
        const fireThresh = best.d < 5.0 ? 0.16 : best.d < 12 ? 0.055 : 0.032;
        const readyAds = !useAds || g.weapons.adsT > 0.35 || best.d < 6.0;
        if (aimErr < fireThresh && readyAds) {
          if (best.d < 8 || (t % cfg.burstMod) < cfg.burstOn) extraMask |= BIT.FIRE;
        }
        wantSprint = false;
      }
      if (
        grenadeCooldown <= 0 &&
        g.loadout.grenades > 0 &&
        best.d > 9.5 && best.d < 19 &&
        nearestThreatDist > 8.5 &&
        aimErr < 0.08 &&
        (best.z.elite || countCluster(g, best.z.pos.x, best.z.pos.z, 6.5) >= 3 || closeCount >= 4)
      ) {
        extraMask |= BIT.GRENADE;
        grenadeCooldown = 280;
      }
    } else {
      const fl = Math.hypot(finalX, finalZ);
      if (fl > 1e-3) {
        const travelYaw = Math.atan2(-finalX, -finalZ);
        [dx, dy] = quantizeLook(p, travelYaw, 0, 260);
      }
      if (w && w.mag < Math.floor(w.magSize * 0.65) && w.reserve > 0 && !w.reloadPhase && v.plateT <= 0) {
        extraMask |= BIT.RELOAD;
      }
    }

    if (g.station === 'buy') {
      if (g.loadout.cash >= 400 && ammoLeft < 190) extraMask |= BIT.BUY3;
      else if (g.loadout.cash >= 250 && v.plates < 5) extraMask |= BIT.BUY4;
      else if (g.loadout.cash >= 250 && g.loadout.grenades < 4) extraMask |= BIT.BUY5;
    }
    if (interactCooldown <= 0) {
      const it = g.findInteraction();
      if (it && (it.kind === 'transmitter' || it.kind === 'radio' || it.kind === 'board' || it.kind === 'crate')) {
        extraMask |= BIT.INTERACT;
        interactCooldown = 12;
      } else if (it && it.kind === 'station' && it.station === 'buy' && g.station !== 'buy' && g.loadout.cash >= 400 && (ammoLeft < 160 || v.plates < 3)) {
        extraMask |= BIT.INTERACT;
        interactCooldown = 20;
      }
    }

    let mask = moveMaskToward(p.yaw, finalX, finalZ, wantSprint, false) | extraMask;
    if (stuckCount > 2 && (t % 35 === 0)) mask |= BIT.JUMP;

    g.step(mask, dx, dy);
    actions.push([mask, dx, dy]);
  }
  return { actions, summary: g.getSummary() };
}
