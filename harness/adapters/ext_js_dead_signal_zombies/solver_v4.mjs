// TAS v4 solver for bridge-mind/claude-opus-5.5-zombies-game (ext_js_dead_signal_zombies).
// Key upgrades over v3:
//  1) Smart hitbox aiming: body AABB (0.54x1.35m, 5-8x larger than 0.14m head sphere) on runners,
//     armored/helmeted zombies, and distant targets -> drastically higher hit rate & DPS.
//  2) Sprint-first travel: player sprintSpeed (7.1) > runner (4.3-5.1), so travel phases
//     (upgrade_go, resupply_buy, defense_go, radio_go) only engage point-blank threats instead of
//     stalling for 45-60s fighting the whole map.
//  3) Optional Tier-II post-upgrade thinning / direct-to-transmitter skip when ammo+plates are stocked.
//  4) Disciplined stamina management + hit-and-run NavGrid ring kiting for defense & LZ hold.
import { HeadlessGame, BIT, NavGrid } from "./adapter.mjs";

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

function zombieAimPoint(z, wantHead = false) {
  if (wantHead && z.helmetHp <= 0 && z.headPos && z.headPos.y > z.pos.y + 0.45) {
    return { x: z.headPos.x, y: z.headPos.y, z: z.headPos.z };
  }
  const s = z.scale || 1;
  // Center of mass of the body AABB (0 to ~1.3*s)
  const y = z.pos.y + (z.elite ? 1.15 : 0.78 * s);
  return { x: z.pos.x, y, z: z.pos.z };
}

function findBestTarget(g, opts = {}) {
  const p = g.player;
  const world = g.level.world;
  const maxRange = opts.maxRange ?? 50;
  const preferElite = opts.preferElite ?? false;
  const aimMode = opts.aimMode ?? "body"; // "body" | "hybrid" | "head"
  const headMaxDist = opts.headMaxDist ?? 10.0;
  let best = null;
  let bestScore = -Infinity;
  let nearestThreatDist = Infinity;
  let nearestRunnerDist = Infinity;
  let closeCount = 0;
  let veryCloseCount = 0;
  let aliveCount = 0;

  for (const z of g.enemies.zombies) {
    if (!z.alive) continue;
    aliveCount++;
    const d = Math.hypot(z.pos.x - p.pos.x, z.pos.z - p.pos.z);
    if (d < nearestThreatDist) nearestThreatDist = d;
    if (z.type === "runner" && d < nearestRunnerDist) nearestRunnerDist = d;
    if (d < 9.0) closeCount++;
    if (d < 5.2) veryCloseCount++;
    if (d > maxRange) continue;

    let wantHead = false;
    if (aimMode === "head") wantHead = true;
    else if (aimMode === "hybrid") {
      wantHead = (d <= headMaxDist) && z.type !== "runner" && (z.helmetHp <= 0);
    }

    let pt = zombieAimPoint(z, wantHead);
    if (world.segmentBlocked(p.pos.x, p.eyeY, p.pos.z, pt.x, pt.y, pt.z)) {
      const bpt = zombieAimPoint(z, false);
      if (world.segmentBlocked(p.pos.x, p.eyeY, p.pos.z, bpt.x, bpt.y, bpt.z)) continue;
      pt = bpt;
    }

    let score = -d * 3.0;
    if (d < 5.0) score += 750 - d * 60;
    else if (d < 11.0) score += 260 - d * 12;
    if (z.type === "runner") score += d < 18 ? 360 : 140;
    if (z.type === "armored") score += 25;
    if (z.elite) score += preferElite ? (d > 8 && nearestRunnerDist > 8 ? 280 : 40) : 40;

    if (score > bestScore) {
      bestScore = score;
      best = { z, d, pt };
    }
  }
  return { best, nearestThreatDist, nearestRunnerDist, closeCount, veryCloseCount, aliveCount };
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

function pickCrate(g, preferWestOrMed = false) {
  const p = g.player.pos;
  let best = null, bestScore = Infinity;
  for (const c of g.interact.crates) {
    if (c.opened) continue;
    if (c.spot.y > 0.45) continue;
    const d = Math.hypot(c.spot.x - p.x, c.spot.z - p.z);
    let score = d;
    if (preferWestOrMed) {
      if (c.spot.region === "medium") score -= 18;
      if (c.spot.region === "high") score -= 28;
      if (c.spot.x < 0) score -= 10;
    }
    if (score < bestScore) { bestScore = score; best = c; }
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

function freightBuyStation(g) {
  return g.level.poi.stations.find((s) => s.kind === "buy" && s.z < 50) || nearestStation(g, "buy");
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
  if (phase === "board") return false;
  if (v.plates <= 0 || v.plateT > 0) return false;
  const missingInSlot = 50 - (v.armor % 50);
  const fullGain = (v.armor < 150) && (v.armor % 50 === 0 || missingInSlot >= 18);
  if (v.armor <= 0) return nearestThreatDist > 2.8 || v.health < 65;
  if (v.armor < 150 && fullGain) {
    if (v.armor <= 50 && nearestThreatDist > 3.8) return true;
    if (v.armor <= 100 && nearestThreatDist > 5.5) return true;
    if (v.armor < 150 && nearestThreatDist > 8.0) return true;
  }
  return false;
}

function buildRingWaypoints(nav, cx, cz, radii, count = 12) {
  const pts = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    let found = null;
    for (const r of radii) {
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      if (nav.isWalkable(x, z)) {
        found = { x, z, a };
        break;
      }
    }
    if (found) pts.push(found);
  }
  return pts;
}

export function runTasV4(seed, opts = {}) {
  const maxTicks = opts.maxTicks ?? 54000;
  const cfg = {
    buyTier1: opts.buyTier1 ?? true,
    buyTier2: opts.buyTier2 ?? true,
    aimMode: opts.aimMode ?? "body", // "body" | "hybrid" | "head"
    headMaxDist: opts.headMaxDist ?? 10.0,
    travelFightRunnerDist: opts.travelFightRunnerDist ?? 7.0,
    travelFightDist: opts.travelFightDist ?? 4.2,
    travelFightMode: opts.travelFightMode ?? "sprint_only", // "sprint_only" | "interrupt" | "upgrade_only_sprint"
    skipBuyIfT2Ammo: opts.skipBuyIfT2Ammo ?? 240,
    skipBuyIfT2Plates: opts.skipBuyIfT2Plates ?? 2,
    t2ThinDurationS: opts.t2ThinDurationS ?? 0, // seconds to kite & thin horde right after buying T2
    t2ThinTargetAlive: opts.t2ThinTargetAlive ?? 12,
    burstMod: opts.burstMod ?? 1,
    burstOn: opts.burstOn ?? 1,
    kiteSprintDist: opts.kiteSprintDist ?? 7.2,
    defEscapeDist: opts.defEscapeDist ?? 5.5,
    defEscapeCount: opts.defEscapeCount ?? 4,
    defEscapeTimer: opts.defEscapeTimer ?? 60,
    defMaxFightCount: opts.defMaxFightCount ?? 4,
    defShootWhileKite: opts.defShootWhileKite ?? true,
    defInnerR: opts.defInnerR ?? 7.5,
    defOuterR: opts.defOuterR ?? 18.0,
    lzRingR: opts.lzRingR ?? 13.0,
    lzKiteOnly: opts.lzKiteOnly ?? true,
    lzAvoidShootDist: opts.lzAvoidShootDist ?? 8.5,
    plateCooldownTicks: opts.plateCooldownTicks ?? 80,
    huntMinDist: opts.huntMinDist ?? 15.0,
    huntMaxDist: opts.huntMaxDist ?? 24.0,
    ammoEmergency: opts.ammoEmergency ?? 45,
    ammoTarget: opts.ammoTarget ?? 300,
    plateBuyThresh: opts.plateBuyThresh ?? 5,
    grenadeBuyThresh: opts.grenadeBuyThresh ?? 4,
    fireErrClose: opts.fireErrClose ?? 0.14,
    fireErrMid: opts.fireErrMid ?? 0.06,
    fireErrFar: opts.fireErrFar ?? 0.035,
    adsMinDist: opts.adsMinDist ?? 9.0,
    adsReadyThresh: opts.adsReadyThresh ?? 0.6,
    farmForTier2AfterHunt: opts.farmForTier2AfterHunt ?? true,
    forceDefenseTime: opts.forceDefenseTime ?? 440,
    farmT1TimeLimit: opts.farmT1TimeLimit ?? 220,
    trace: opts.trace ?? false,
    traceInterval: opts.traceInterval ?? 1800,
    skipUpgradeBuyStationAfterT2: opts.skipUpgradeBuyStationAfterT2 ?? false,
  };

  const g = new HeadlessGame(seed);
  const actions = [];

  const nav = new NavGrid(-70, -110, 70, 100);
  nav.build(g.level.world);
  let flowKey = "";
  let flowAge = 999;
  const dirOut = { x: 0, z: 0 };

  const defInnerPts = buildRingWaypoints(nav, g.level.poi.transmitter.x, g.level.poi.transmitter.z, [cfg.defInnerR, 6.2, 5.0], 12);
  const defOuterPts = buildRingWaypoints(nav, g.level.poi.transmitter.x, g.level.poi.transmitter.z, [cfg.defOuterR, 15, 22], 12);
  const lzRingPts = buildRingWaypoints(nav, g.level.poi.lzPad.x, g.level.poi.lzPad.z, [cfg.lzRingR, 10, 16], 12);
  const thinPts = buildRingWaypoints(nav, -40, 22, [14, 18, 10], 12);

  function navDirection(tx, tz, maxAge = 24) {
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
  let wpIdx = 0;
  let wpDir = 1;
  let wpFlipCooldown = 0;
  let escapingTimer = 0;
  let lastPhase = "";
  let lockedResupply = null;
  let lockedResupplyTimer = 0;
  let t2BoughtAt = -1;
  let lastRifleTier = 0;
  const events = [];

  for (let t = 0; t < maxTicks && g.state === "playing"; t++) {
    const p = g.player;
    const v = p.vitals;
    const m = g.mission;
    const poi = g.level.poi;
    const rifle = g.loadout.slots[0];
    const rifleTier = rifle ? rifle.tier : 0;
    const rAmmo = rifleAmmo(g);
    const ammoLeft = totalAmmo(g);
    const upgStation = nearestStation(g, "upgrade");
    const fBuy = freightBuyStation(g);
    const eliteAlive = m.hunt.status !== "complete" && g.enemies.elite && g.enemies.elite.alive;
    const simS = m.time;

    if (rifleTier === 2 && lastRifleTier < 2) {
      t2BoughtAt = simS;
    }
    lastRifleTier = rifleTier;

    if (grenadeCooldown > 0) grenadeCooldown--;
    if (interactCooldown > 0) interactCooldown--;
    if (plateCooldown > 0) plateCooldown--;
    if (wpFlipCooldown > 0) wpFlipCooldown--;
    if (escapingTimer > 0) escapingTimer--;

    if (t % 20 === 0) {
      const moved = Math.hypot(p.pos.x - lastX, p.pos.z - lastZ);
      lastX = p.pos.x;
      lastZ = p.pos.z;
      if (moved < 0.25) stuckCount++;
      else stuckCount = 0;
    }

    if (lockedResupply) {
      lockedResupplyTimer++;
      if (lockedResupplyTimer > 1600) {
        lockedResupply = null;
        lockedResupplyTimer = 0;
      } else if (lockedResupply.kind === "buy") {
        const reserveUpg = (cfg.buyTier1 && rifleTier === 0) ? 2500 : (cfg.buyTier2 && rifleTier === 1 && m.hunt.status === "complete" ? 5000 : 0);
        const spare = g.loadout.cash - reserveUpg;
        const ammoOk = rAmmo >= lockedResupply.targetAmmo || g.loadout.cash < 400 || (rAmmo >= 120 && spare < 400);
        const platesOk = v.plates >= lockedResupply.targetPlates || spare < 250;
        const nadesOk = g.loadout.grenades >= cfg.grenadeBuyThresh || spare < 250;
        if (ammoOk && platesOk && nadesOk) { lockedResupply = null; lockedResupplyTimer = 0; }
      } else if (lockedResupply.kind === "crate") {
        const stillOpen = g.interact.crates.some((c) => !c.opened && Math.abs(c.spot.x - lockedResupply.x) < 1 && Math.abs(c.spot.z - lockedResupply.z) < 1);
        if (!stillOpen) { lockedResupply = null; lockedResupplyTimer = 0; }
      }
    } else {
      lockedResupplyTimer = 0;
    }

    // Target scan early so phase logic can see aliveCount
    const { best, nearestThreatDist, nearestRunnerDist, closeCount, veryCloseCount, aliveCount } = findBestTarget(g, {
      maxRange: 52,
      preferElite: (m.hunt.status !== "complete" && g.enemies.elite && g.enemies.elite.alive),
      aimMode: cfg.aimMode,
      headMaxDist: cfg.headMaxDist,
    });

    let phase = "defense_go";
    let objX = poi.transmitter.x;
    let objZ = poi.transmitter.z;

    const wantTier1 = cfg.buyTier1 && rifleTier === 0 && g.loadout.cash >= 2500 && upgStation;
    const wantTier2 = cfg.buyTier2 && rifleTier === 1 && g.loadout.cash >= 5000 && upgStation && m.extraction.state === "locked";
    const inT2Thin = (
      cfg.t2ThinDurationS > 0 &&
      t2BoughtAt >= 0 &&
      (simS - t2BoughtAt) < cfg.t2ThinDurationS &&
      aliveCount > cfg.t2ThinTargetAlive &&
      m.defense.status === "inactive" &&
      m.extraction.state === "locked" &&
      rAmmo >= 150
    );

    if (m.extraction.state === "landed") {
      phase = "board"; objX = poi.boardPoint.x; objZ = poi.boardPoint.z;
      lockedResupply = null;
    } else if (m.extraction.state === "called") {
      phase = "lz_hold"; objX = poi.lzPad.x; objZ = poi.lzPad.z;
      lockedResupply = null;
    } else if (m.extraction.state === "unlocked") {
      phase = "radio_go"; objX = poi.radio.x; objZ = poi.radio.z;
      lockedResupply = null;
    } else if (m.defense.status === "active") {
      phase = "defense_hold"; objX = poi.transmitter.x; objZ = poi.transmitter.z;
      lockedResupply = null;
    } else if (wantTier1 || wantTier2) {
      phase = "upgrade_go"; objX = upgStation.x; objZ = upgStation.z;
      lockedResupply = null;
    } else if (inT2Thin) {
      phase = "t2_thin";
      lockedResupply = null;
    } else if (lockedResupply) {
      phase = lockedResupply.kind === "buy" ? "resupply_buy" : "resupply_crate";
      objX = lockedResupply.x; objZ = lockedResupply.z;
    } else if (cfg.buyTier1 && rifleTier === 0 && simS < cfg.farmT1TimeLimit) {
      const c = pickCrate(g, true);
      if (c) {
        lockedResupply = { kind: "crate", x: c.spot.x, z: c.spot.z };
        phase = "resupply_crate"; objX = c.spot.x; objZ = c.spot.z;
      } else if (eliteAlive) {
        phase = "hunt"; objX = g.enemies.elite.pos.x; objZ = g.enemies.elite.pos.z;
      } else {
        phase = "defense_go"; objX = poi.transmitter.x; objZ = poi.transmitter.z;
      }
    } else if (eliteAlive) {
      if (rAmmo < cfg.ammoEmergency && g.loadout.cash >= 400 && fBuy) {
        lockedResupply = { kind: "buy", x: fBuy.x, z: fBuy.z, targetAmmo: cfg.ammoTarget, targetPlates: Math.min(cfg.plateBuyThresh, 4) };
        phase = "resupply_buy"; objX = fBuy.x; objZ = fBuy.z;
      } else if (rifleTier >= 1 && rAmmo < 150 && g.loadout.cash >= 400 && fBuy && Math.hypot(fBuy.x - p.pos.x, fBuy.z - p.pos.z) < 90) {
        lockedResupply = { kind: "buy", x: fBuy.x, z: fBuy.z, targetAmmo: cfg.ammoTarget, targetPlates: cfg.plateBuyThresh };
        phase = "resupply_buy"; objX = fBuy.x; objZ = fBuy.z;
      } else if (rifleTier >= 1 && v.plates < 2 && g.loadout.cash >= 250 && fBuy) {
        lockedResupply = { kind: "buy", x: fBuy.x, z: fBuy.z, targetAmmo: Math.max(rAmmo, 160), targetPlates: cfg.plateBuyThresh };
        phase = "resupply_buy"; objX = fBuy.x; objZ = fBuy.z;
      } else {
        phase = "hunt"; objX = g.enemies.elite.pos.x; objZ = g.enemies.elite.pos.z;
      }
    } else if (cfg.buyTier2 && cfg.farmForTier2AfterHunt && rifleTier === 1 && g.loadout.cash < 5000 && simS < cfg.forceDefenseTime) {
      const c = pickCrate(g, false);
      if (c) {
        lockedResupply = { kind: "crate", x: c.spot.x, z: c.spot.z };
        phase = "resupply_crate"; objX = c.spot.x; objZ = c.spot.z;
      } else {
        phase = "defense_go"; objX = poi.transmitter.x; objZ = poi.transmitter.z;
      }
    } else if (m.defense.status === "inactive") {
      const ammoThreshold = (rifleTier === 2) ? cfg.skipBuyIfT2Ammo : 180;
      const plateThreshold = (rifleTier === 2) ? cfg.skipBuyIfT2Plates : 2;
      const needPreDefBuy = !cfg.skipUpgradeBuyStationAfterT2 && ((rAmmo < ammoThreshold && g.loadout.cash >= 400) || (v.plates < plateThreshold && g.loadout.cash >= 250));
      if (needPreDefBuy && fBuy) {
        lockedResupply = { kind: "buy", x: fBuy.x, z: fBuy.z, targetAmmo: cfg.ammoTarget, targetPlates: cfg.plateBuyThresh };
        phase = "resupply_buy"; objX = fBuy.x; objZ = fBuy.z;
      } else {
        phase = "defense_go"; objX = poi.transmitter.x; objZ = poi.transmitter.z;
      }
    }

    const ammoDrop = rAmmo < 200 ? nearestDrop(g, ammoLeft < 100 ? 18 : 6) : null;
    if (ammoDrop && (phase === "hunt" || phase === "defense_go" || phase === "resupply_crate" || phase === "t2_thin")) {
      phase = "resupply_drop";
      objX = ammoDrop.x; objZ = ammoDrop.z;
    }

    if (cfg.trace && (phase !== lastPhase || t % cfg.traceInterval === 0)) {
      events.push(`${(t/60).toFixed(1)}s:${phase}($${g.loadout.cash},T${rifleTier},hp${Math.round(v.health)},ar${Math.round(v.armor)},pl${v.plates},g${g.loadout.grenades},am${rAmmo},al${aliveCount},el${g.enemies.elite&&g.enemies.elite.alive?Math.round(g.enemies.elite.hp):0},def${m.defense.progress.toFixed(2)},ex${m.extraction.state},pos=${p.pos.x.toFixed(0)}/${p.pos.z.toFixed(0)})`);
      lastPhase = phase;
    }

    const aimPt = best ? best.pt : null;

    let dodgeX = 0;
    let dodgeZ = 0;
    for (const z of g.enemies.zombies) {
      if (!z.alive) continue;
      const dxz = p.pos.x - z.pos.x;
      const dzz = p.pos.z - z.pos.z;
      const d = Math.hypot(dxz, dzz);
      const safeR = z.elite ? 13.0 : z.type === "runner" ? 9.5 : 6.0;
      if (d > 0.05 && d < safeR) {
        const w = (safeR - d) / safeR;
        dodgeX += (dxz / d) * w * (z.elite ? 4.4 : z.type === "runner" ? 4.2 : 3.2);
        dodgeZ += (dzz / d) * w * (z.elite ? 4.4 : z.type === "runner" ? 4.2 : 3.2);
      }
    }

    let mvX = 0;
    let mvZ = 0;
    let wantSprint = false;
    const objDist = Math.hypot(objX - p.pos.x, objZ - p.pos.z);

    if (phase === "defense_hold") {
      const triggerEscape = (
        (v.armor <= 0 && (v.health < 80 || nearestThreatDist < 6.5)) ||
        (nearestThreatDist < cfg.defEscapeDist) ||
        (veryCloseCount >= 2) ||
        (closeCount >= cfg.defEscapeCount && v.armor < 100) ||
        (v.plateT > 0)
      );
      if (triggerEscape) escapingTimer = Math.max(escapingTimer, cfg.defEscapeTimer);
      if (escapingTimer > 0 && nearestThreatDist > 8.5 && v.armor >= 50 && v.plateT <= 0 && v.health >= 70) {
        escapingTimer = 0;
      }

      const ring = escapingTimer > 0 ? defOuterPts : defInnerPts;
      const curWp = ring[wpIdx % ring.length];
      if (curWp && Math.hypot(curWp.x - p.pos.x, curWp.z - p.pos.z) < 2.6) {
        wpIdx = (wpIdx + wpDir + ring.length) % ring.length;
      }
      if (wpFlipCooldown <= 0 && nearestThreatDist < 4.2) {
        wpDir = -wpDir;
        wpIdx = (wpIdx + wpDir + ring.length) % ring.length;
        wpFlipCooldown = 50;
      }
      const nextWp = ring[wpIdx % ring.length] || { x: poi.transmitter.x, z: poi.transmitter.z };
      const nd = navDirection(nextWp.x, nextWp.z, 18);
      mvX = nd.x; mvZ = nd.z;
      wantSprint = escapingTimer > 0 ? (v.plateT <= 0) : (nearestRunnerDist < cfg.kiteSprintDist || closeCount >= 3);
    } else if (phase === "t2_thin") {
      const curWp = thinPts[wpIdx % thinPts.length];
      if (curWp && Math.hypot(curWp.x - p.pos.x, curWp.z - p.pos.z) < 3.0) {
        wpIdx = (wpIdx + wpDir + thinPts.length) % thinPts.length;
      }
      if (wpFlipCooldown <= 0 && nearestThreatDist < 4.5) {
        wpDir = -wpDir;
        wpIdx = (wpIdx + wpDir + thinPts.length) % thinPts.length;
        wpFlipCooldown = 50;
      }
      const nextWp = thinPts[wpIdx % thinPts.length] || { x: -40, z: 22 };
      const nd = navDirection(nextWp.x, nextWp.z, 18);
      mvX = nd.x; mvZ = nd.z;
      wantSprint = nearestThreatDist < 7.0 || closeCount >= 3;
    } else if (phase === "lz_hold") {
      const curWp = lzRingPts[wpIdx % lzRingPts.length];
      if (curWp && Math.hypot(curWp.x - p.pos.x, curWp.z - p.pos.z) < 3.0) {
        wpIdx = (wpIdx + wpDir + lzRingPts.length) % lzRingPts.length;
      }
      if (wpFlipCooldown <= 0 && nearestThreatDist < 5.5) {
        wpDir = -wpDir;
        wpIdx = (wpIdx + wpDir + lzRingPts.length) % lzRingPts.length;
        wpFlipCooldown = 50;
      }
      const nextWp = lzRingPts[wpIdx % lzRingPts.length] || { x: poi.lzPad.x, z: poi.lzPad.z };
      const nd = navDirection(nextWp.x, nextWp.z, 20);
      mvX = nd.x; mvZ = nd.z;
      wantSprint = true;
    } else if (phase === "hunt") {
      if (objDist > cfg.huntMaxDist) {
        const nd = navDirection(objX, objZ, 24);
        mvX = nd.x; mvZ = nd.z;
        wantSprint = nearestThreatDist > 9 || nearestRunnerDist < cfg.kiteSprintDist;
      } else if (objDist < cfg.huntMinDist) {
        const bx = p.pos.x - objX;
        const bz = p.pos.z - objZ;
        const bl = Math.hypot(bx, bz) || 1;
        mvX = bx / bl; mvZ = bz / bl;
        wantSprint = nearestThreatDist < 7.5 || objDist < 10.5;
      } else {
        const a = Math.atan2(p.pos.z - objZ, p.pos.x - objX) + wpDir * 0.05;
        const ring = (cfg.huntMinDist + cfg.huntMaxDist) * 0.5;
        const gx = objX + Math.cos(a) * ring;
        const gz = objZ + Math.sin(a) * ring;
        const nd = navDirection(gx, gz, 20);
        mvX = nd.x; mvZ = nd.z;
        wantSprint = nearestRunnerDist < cfg.kiteSprintDist || (v.armor <= 0 && nearestThreatDist < 9);
      }
    } else {
      const nd = navDirection(objX, objZ, 24);
      mvX = nd.x; mvZ = nd.z;
      wantSprint = true;
    }

    if (phase === "board" && objDist < 8.5) {
      dodgeX = 0; dodgeZ = 0;
    }
    const mvLen = Math.hypot(mvX, mvZ) || 1;
    const dodgeScale = (phase === "upgrade_go" || phase === "radio_go" || phase === "defense_go") ? 0.55 : 0.95;
    let finalX = mvX / mvLen + dodgeX * dodgeScale;
    let finalZ = mvZ / mvLen + dodgeZ * dodgeScale;

    const reserveUpgNow = (rifleTier === 0 && cfg.buyTier1) ? 2500 : (rifleTier === 1 && cfg.buyTier2 && m.hunt.status === "complete" ? 5000 : 0);
    const cashLeftNow = g.loadout.cash - reserveUpgNow;
    const needUpgClick = g.station === "upgrade" && ((rifleTier === 0 && cfg.buyTier1 && g.loadout.cash >= 2500) || (cfg.buyTier2 && rifleTier === 1 && g.loadout.cash >= 5000));
    const needBuyClick = g.station === "buy" && (
      (rAmmo < cfg.ammoTarget && g.loadout.cash >= 400 && (rAmmo < 60 || cashLeftNow >= 400)) ||
      (v.plates < cfg.plateBuyThresh && cashLeftNow >= 250) ||
      (g.loadout.grenades < cfg.grenadeBuyThresh && cashLeftNow >= 250)
    );
    if (needUpgClick || needBuyClick) {
      finalX = 0; finalZ = 0; wantSprint = false;
    } else if (stuckCount > 1) {
      const baseA = Math.atan2(finalZ, finalX) + (stuckCount % 2 === 0 ? 1.57 : -1.57);
      finalX = Math.cos(baseA);
      finalZ = Math.sin(baseA);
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

    const isTravelPhase = (
      phase === "upgrade_go" || phase === "radio_go" || phase === "defense_go" ||
      phase === "resupply_buy" || phase === "resupply_crate"
    );
    const runnerDangerTravel = isTravelPhase && nearestRunnerDist < cfg.travelFightRunnerDist;
    const closeDangerTravel = isTravelPhase && nearestThreatDist < cfg.travelFightDist;
    const pureSprintTravel = isTravelPhase && (
      cfg.travelFightMode === "sprint_only" ||
      (cfg.travelFightMode === "upgrade_only_sprint" && phase === "upgrade_go")
    );
    const sprintOnlyPhase = (
      phase === "board" ||
      (pureSprintTravel && !closeDangerTravel && objDist > 2.5) ||
      (isTravelPhase && !pureSprintTravel && !runnerDangerTravel && !closeDangerTravel && objDist > 2.5) ||
      (phase === "lz_hold" && (cfg.lzKiteOnly || (nearestThreatDist < cfg.lzAvoidShootDist && v.armor < 100)))
    );
    const mustSprintEscape = (
      (nearestRunnerDist < cfg.kiteSprintDist - 1.5 && (v.armor < 25 || v.health < 60)) ||
      (nearestThreatDist < 2.6) ||
      (phase === "defense_hold" && escapingTimer > 20 && (nearestThreatDist < 5.5 || closeCount >= cfg.defMaxFightCount))
    );
    const canShoot = best && aimPt && v.plateT <= 0 && !sprintOnlyPhase && !mustSprintEscape;
    const shouldEngage = canShoot && (
      phase === "defense_hold" || phase === "t2_thin" || phase === "hunt" || phase === "lz_hold" || runnerDangerTravel || closeDangerTravel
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
        const fireThresh = best.d < 5.5 ? cfg.fireErrClose : best.d < 15 ? cfg.fireErrMid : cfg.fireErrFar;
        const readyAds = !useAds || g.weapons.adsT >= cfg.adsReadyThresh || best.d < 6.0;
        if (aimErr < fireThresh && readyAds) {
          if (best.d < 7.0 || cfg.burstMod <= 1 || (t % cfg.burstMod) < cfg.burstOn) extraMask |= BIT.FIRE;
        }
        // On defense_hold/t2_thin, allow firing while kiting at walk speed if not forced to sprint
        if (!(phase === "defense_hold" && cfg.defShootWhileKite && nearestThreatDist > 4.2)) {
          wantSprint = false;
        }
      }
      if (
        grenadeCooldown <= 0 &&
        g.loadout.grenades > 0 &&
        best.d > 8.5 && best.d < 20 &&
        nearestThreatDist > 7.5 &&
        aimErr < 0.1 &&
        (best.z.elite || countCluster(g, best.z.pos.x, best.z.pos.z, 6.8) >= 3 || closeCount >= 4)
      ) {
        extraMask |= BIT.GRENADE;
        grenadeCooldown = 240;
      }
    } else {
      const fl = Math.hypot(finalX, finalZ);
      if (fl > 1e-3) {
        const travelYaw = Math.atan2(-finalX, -finalZ);
        [dx, dy] = quantizeLook(p, travelYaw, 0, 320);
      }
      if (w && w.mag < Math.floor(w.magSize * 0.7) && w.reserve > 0 && !w.reloadPhase && v.plateT <= 0) {
        extraMask |= BIT.RELOAD;
      }
    }

    if ((t % 2) === 0) {
      if (g.station === "upgrade") {
        if (rifleTier === 0 && g.loadout.cash >= 2500) extraMask |= BIT.BUY3;
        else if (cfg.buyTier2 && rifleTier === 1 && g.loadout.cash >= 5000) extraMask |= BIT.BUY3;
      } else if (g.station === "buy") {
        const reserveUpg = (rifleTier === 0 && cfg.buyTier1) ? 2500 : (rifleTier === 1 && cfg.buyTier2 && m.hunt.status === "complete" ? 5000 : 0);
        const cashLeft = g.loadout.cash - reserveUpg;
        if (rAmmo < cfg.ammoTarget && (g.loadout.cash >= 400 && (rAmmo < 60 || cashLeft >= 400))) extraMask |= BIT.BUY3;
        else if (v.plates < cfg.plateBuyThresh && cashLeft >= 250) extraMask |= BIT.BUY4;
        else if (g.loadout.grenades < cfg.grenadeBuyThresh && cashLeft >= 250) extraMask |= BIT.BUY5;
      }
    }

    if (interactCooldown <= 0) {
      const it = g.findInteraction();
      if (it && (
        it.kind === "crate" ||
        (it.kind === "transmitter" && phase === "defense_go") ||
        (it.kind === "radio" && phase === "radio_go") ||
        (it.kind === "board" && phase === "board")
      )) {
        extraMask |= BIT.INTERACT;
        interactCooldown = 10;
      } else if (it && it.kind === "station" && it.station === "upgrade" && g.station !== "upgrade" && (
        (rifleTier === 0 && g.loadout.cash >= 2500) || (cfg.buyTier2 && rifleTier === 1 && g.loadout.cash >= 5000)
      )) {
        extraMask |= BIT.INTERACT;
        interactCooldown = 12;
      } else if (it && it.kind === "station" && it.station === "buy" && g.station !== "buy") {
        const reserveUpg = (rifleTier === 0 && cfg.buyTier1) ? 2500 : (rifleTier === 1 && cfg.buyTier2 && m.hunt.status === "complete" ? 5000 : 0);
        const cashLeft = g.loadout.cash - reserveUpg;
        if ((rAmmo < 60 && g.loadout.cash >= 400) || (rAmmo < cfg.ammoTarget && cashLeft >= 400) || (v.plates < cfg.plateBuyThresh && cashLeft >= 250) || (g.loadout.grenades < cfg.grenadeBuyThresh && cashLeft >= 250)) {
          extraMask |= BIT.INTERACT;
          interactCooldown = 16;
        }
      }
    }

    // Disciplined stamina management so we never hit exhausted (0) when a runner closes in
    if (wantSprint && v.stamina < 28 && nearestThreatDist > 4.5 && phase !== "board") {
      wantSprint = false;
    }

    let mask = moveMaskToward(p.yaw, finalX, finalZ, wantSprint, false) | extraMask;
    if (stuckCount > 1 && (t % 25 === 0)) mask |= BIT.JUMP;

    g.step(mask, dx, dy);
    actions.push([mask, dx, dy]);
  }
  return { actions, summary: g.getSummary(), events };
}
