// Deterministic headless adapter for atomic14/harmless (Elite 1984 3D space flight/combat).
// Imports real upstream simulation modules directly under Node v22 --experimental-strip-types.
// Zero DOM, zero WebGL, zero upstream modifications.

import crypto from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";

const REPO_ROOT = "/tmp/open-tas-ext-batch34/atomic14__harmless";
const imp = (rel) => import(pathToFileURL(path.join(REPO_ROOT, rel)).href);

const THREE = await imp("node_modules/three/build/three.module.js");
const { PlayerShip, rampFlightRate } = await imp("src/player.ts");
const { PLAYER_FLIGHT } = await imp("src/constants/player-flight.ts");
const { FIXED_DT } = await imp("src/constants/world-clock.ts");
const { LASER_RANGE, LASER_COOL_RATE } = await imp("src/constants/player-gun.ts");
const { IMPACT } = await imp("src/constants/impact.ts");
const { COBRA_MK_3_HULL_ID } = await imp("src/game/ship-identity.ts");
const { NpcShip } = await imp("src/game/npc.ts");
const { Ordnance, fireEcm, autopilotEcm } = await imp("src/game/ordnance.ts");
const { resolveNpcFire } = await imp("src/game/fire-resolution.ts");
const { hitFromAhead } = await imp("src/game/shield-face.ts");
const { playerVsNpcs, npcVsNpcs } = await imp("src/game/collisions.ts");
const { npcImpactDamage, playerImpactDamage } = await imp("src/game/impact-damage.ts");
const {
  hitCone, canFire, chargeShot, playerLaser,
} = await imp("src/game/gunnery.ts");
const {
  freshSystems, applyDamage, regenerate, canAffordLaserShot, spendLaserEnergy,
} = await imp("src/game/systems.ts");
const { poolsLeft, foreShieldLeft, aftShieldLeft, energyLeft } = await imp("src/game/pools-left.ts");
const { MAX_ENERGY, MAX_SHIELD } = await imp("src/constants/pools.ts");
const { SPECS, pirateSpecForTier } = await imp("src/game/ship-specs.ts");
const { shipTargetRadius } = await imp("src/ships/registry.ts");
const { steerQuatToward } = await imp("src/game/flight-maths.ts");
const { seedWorld, random, randomDirection } = await imp("src/game/rng.ts");

export {
  THREE,
  FIXED_DT,
  PLAYER_FLIGHT,
  LASER_RANGE,
  LASER_COOL_RATE,
  hitCone,
  canFire,
  canAffordLaserShot,
  rampFlightRate,
};

export const SCENARIOS = {
  single_pirate_bounty: {
    id: "single_pirate_bounty",
    label: "1v1 Pirate Bounty (Tier 1)",
    description: "Destroy a tier-1 pirate flying the real pursuit dogfighter AI.",
    maxTicks: 3600, // 60s @ 60Hz
    enemies: [{ role: "pirate", tier: 1 }],
    playerLaser: "pulse",
    playerEcm: true,
    playerEnergyUnit: false,
  },
  pirate_pack_2v1: {
    id: "pirate_pack_2v1",
    label: "1v2 Pirate Pack Ambush",
    description: "Survive and destroy two tier-1 pirates simultaneously.",
    maxTicks: 4800, // 80s @ 60Hz
    enemies: [
      { role: "pirate", tier: 1 },
      { role: "pirate", tier: 1 },
    ],
    playerLaser: "beam",
    playerEcm: true,
    playerEnergyUnit: true,
  },
  lone_hunter_duel: {
    id: "lone_hunter_duel",
    label: "1v1 Bounty Hunter Duel (Missiles + ECM)",
    description: "Defeat an armed bounty hunter with missile counterplay via ECM.",
    maxTicks: 4200, // 70s @ 60Hz
    enemies: [{ role: "hunter", tier: 1, missiles: 2 }],
    playerLaser: "beam",
    playerEcm: true,
    playerEnergyUnit: true,
  },
};

// Action encoding: compact keyboard-like ASCII token per 60Hz tick
// "." = neutral
// "L" / "R" = roll left (+1) / roll right (-1)
// "U" / "D" = pitch up (+1) / pitch down (-1)
// "+" / "-" = throttle accel (+1) / decel (-1)
// "F" = fire laser
// "E" = fire E.C.M.
export function encodeAction(roll, pitch, throttle, fire, ecm) {
  let s = "";
  if (roll > 0) s += "L";
  else if (roll < 0) s += "R";
  if (pitch > 0) s += "U";
  else if (pitch < 0) s += "D";
  if (throttle > 0) s += "+";
  else if (throttle < 0) s += "-";
  if (fire) s += "F";
  if (ecm) s += "E";
  return s.length === 0 ? "." : s;
}

export function decodeAction(tok) {
  if (!tok || tok === ".") {
    return { roll: 0, pitch: 0, throttle: 0, fire: false, ecm: false };
  }
  return {
    roll: tok.includes("L") ? 1 : tok.includes("R") ? -1 : 0,
    pitch: tok.includes("U") ? 1 : tok.includes("D") ? -1 : 0,
    throttle: tok.includes("+") ? 1 : tok.includes("-") ? -1 : 0,
    fire: tok.includes("F"),
    ecm: tok.includes("E"),
  };
}

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function round4(n) {
  return Math.round(n * 1e4) / 1e4;
}

export function createEnv(scenarioId, seed) {
  const scenario = SCENARIOS[scenarioId];
  if (!scenario) throw new Error(`Unknown scenario: ${scenarioId}`);
  const rngSeed = seed >>> 0;
  seedWorld(rngSeed);

  const player = new PlayerShip(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1));
  const sys = freshSystems();
  const laserSpec = playerLaser(COBRA_MK_3_HULL_ID, scenario.playerLaser);
  const ecmFit = { ecm: scenario.playerEcm };
  const regenOpts = {
    shipId: COBRA_MK_3_HULL_ID,
    energyUnit: scenario.playerEnergyUnit,
    docked: false,
  };
  const playerRadius = shipTargetRadius(SPECS.trader[0].designId);

  const npcs = [];
  const fleet = [];
  const ordnanceWorld = { attach: () => {}, detach: () => {}, npcs: fleet };
  const ordnance = new Ordnance(ordnanceWorld);

  const tmp = new THREE.Vector3();
  const tmp2 = new THREE.Vector3();
  const faceVec = new THREE.Vector3();
  const faceQuat = new THREE.Quaternion();
  const scratch = { a: new THREE.Vector3(), b: new THREE.Vector3() };

  // Random initial player orientation (matches upstream Episode)
  steerQuatToward(player.quaternion, randomDirection(tmp).multiplyScalar(1000), Math.PI);

  for (let i = 0; i < scenario.enemies.length; i++) {
    const e = scenario.enemies[i];
    const dir = randomDirection(tmp);
    const dist = 1500 + random() * 900;
    let baseSpec;
    if (e.role === "pirate") {
      baseSpec = pirateSpecForTier(e.tier ?? 1, rngSeed + i * 7 + 1);
    } else {
      const opts = SPECS[e.role];
      baseSpec = opts[Math.abs(rngSeed + i * 7 + 1) % opts.length];
    }
    const spec = e.missiles !== undefined ? { ...baseSpec, missiles: e.missiles } : baseSpec;
    const npc = new NpcShip(e.role, tmp2.copy(dir).multiplyScalar(dist), i * 7 + 1, spec);
    npc.faceToward(player.position);
    fleet.push(npc);
    npcs.push({
      npc,
      role: e.role,
      radius: shipTargetRadius(spec.designId),
      designId: spec.designId,
      shotsFired: 0,
      shotsHit: 0,
      damageDealt: 0,
      damageTaken: 0,
      missilesFired: 0,
      initialMissiles: npc.state.missiles,
      deathTick: null,
    });
  }

  let tick = 0;
  let done = false;
  let endReason = "running";
  let playerAlive = true;
  let shotsFired = 0;
  let hits = 0;
  let misses = 0;
  let damageDealt = 0;
  let damageTaken = 0;
  let warheadsTaken = 0;
  let ecmFired = 0;
  let kills = 0;

  const markNpcDead = (rec) => {
    rec.npc.state.energy = 0;
    rec.npc.state.alive = false;
    if (rec.deathTick === null) {
      rec.deathTick = tick;
      kills += 1;
    }
  };

  const takePlayerDamage = (amount, fromPos) => {
    if (!playerAlive) return;
    const front = hitFromAhead(fromPos, player.position, player.quaternion, faceVec, faceQuat);
    const { destroyed: died } = applyDamage(sys, amount, front);
    damageTaken += amount;
    if (died) {
      playerAlive = false;
      done = true;
      endReason = "player_destroyed";
    }
  };

  const fireWorld = {
    target: {
      hullId: COBRA_MK_3_HULL_ID,
      pos: player.position,
      damage: (dmg, from) => takePlayerDamage(dmg, from),
    },
    ordnance,
    wreck: (npc) => {
      const rec = npcs.find((r) => r.npc === npc);
      if (rec) markNpcDead(rec);
    },
  };

  const firePlayerAtBestTarget = () => {
    if (!canFire(sys) || !canAffordLaserShot(sys)) return;
    const nose = tmp.set(0, 0, -1).applyQuaternion(player.quaternion);
    let best = null;
    let bestDist = Infinity;
    for (const r of npcs) {
      if (!r.npc.state.alive) continue;
      const to = tmp2.copy(r.npc.object.position).sub(player.position);
      const dist = to.length();
      if (dist > LASER_RANGE) continue;
      const angle = nose.angleTo(to);
      if (angle <= hitCone(r.radius, dist) && dist < bestDist) {
        best = r;
        bestDist = dist;
      }
    }
    chargeShot(sys, laserSpec);
    spendLaserEnergy(sys);
    shotsFired += 1;
    if (best) {
      hits += 1;
      const dealt = laserSpec.hit;
      damageDealt += dealt;
      best.damageTaken += dealt;
      best.npc.state.energy -= dealt;
      if (best.npc.state.energy <= 0) {
        markNpcDead(best);
      }
    } else {
      misses += 1;
    }
  };

  const playerRef = {
    position: player.position,
    quaternion: player.quaternion,
    speed: player.speed,
  };

  const stateObj = {
    scenario,
    seed: rngSeed,
    player,
    sys,
    laserSpec,
    playerRadius,
    npcs,
    ordnance,
    get tick() { return tick; },
    get done() { return done; },
    get endReason() { return endReason; },
    get playerAlive() { return playerAlive; },
    get kills() { return kills; },
    get shotsFired() { return shotsFired; },
    get hits() { return hits; },
    get misses() { return misses; },
    get damageDealt() { return damageDealt; },
    get damageTaken() { return damageTaken; },
    get warheadsTaken() { return warheadsTaken; },
    get ecmFired() { return ecmFired; },
    get missileInbound() { return ordnance.missileInbound; },
  };

  function step(actionToken) {
    if (done) return stateObj;
    tick += 1;
    const act = typeof actionToken === "string" ? decodeAction(actionToken) : actionToken;
    const missileInbound = ordnance.missileInbound;

    // 1. Player flight demand (exact keyboard-analogue ramp from flightDemand)
    const demand = {
      rollRate: rampFlightRate(player.rollRate, act.roll * PLAYER_FLIGHT.maxRoll, act.roll !== 0, FIXED_DT),
      pitchRate: rampFlightRate(player.pitchRate, act.pitch * PLAYER_FLIGHT.maxPitch, act.pitch !== 0, FIXED_DT),
      throttle: act.throttle,
      fire: act.fire,
    };
    player.update(FIXED_DT, demand);
    playerRef.position = player.position;
    playerRef.quaternion = player.quaternion;
    playerRef.speed = player.speed;

    // 2. NPCs update using real game pursuit / dogfighter AI
    for (const r of npcs) {
      if (!r.npc.state.alive) continue;
      r.npc.tickClocks(FIXED_DT);
      const distToPlayer = r.npc.object.position.distanceTo(player.position);
      const shot = r.npc.pursuitFly(FIXED_DT, playerRef, distToPlayer, fleet);
      if (shot) {
        const fired = resolveNpcFire(r.npc, shot, fireWorld);
        if (fired.weapon === "missile") {
          r.missilesFired += 1;
        } else {
          r.shotsFired += 1;
          if (fired.hit) {
            r.shotsHit += 1;
            r.damageDealt += fired.damage;
          }
        }
      }
    }

    // 3. Player ECM & Laser
    if (act.ecm && scenario.playerEcm && autopilotEcm(true, missileInbound)) {
      const res = fireEcm(ecmFit, sys, ordnance);
      if (res && res.reply === "ecmFired") ecmFired += 1;
    }
    if (act.fire && playerAlive) {
      firePlayerAtBestTarget();
    }

    // 4. Cool gun & regenerate shields/energy (exact game systems.ts)
    sys.laserTemp = Math.max(0, sys.laserTemp - LASER_COOL_RATE * FIXED_DT);
    sys.laserCooldown = Math.max(0, sys.laserCooldown - FIXED_DT);
    regenerate(sys, FIXED_DT, regenOpts);

    // 5. Ship collisions (exact game collisions.ts)
    const hitNpcs = playerVsNpcs(
      player.position,
      (scale) => { player.speed *= scale; },
      fleet,
      scratch,
    );
    for (const npc of hitNpcs) {
      takePlayerDamage(playerImpactDamage(IMPACT.hull), npc.object.position);
      npc.state.energy -= npcImpactDamage(IMPACT.hull);
      if (npc.state.energy <= 0) {
        const rec = npcs.find((x) => x.npc === npc);
        if (rec) markNpcDead(rec);
      }
    }
    npcVsNpcs(fleet, scratch);

    // 6. Ordnance (missiles)
    for (const ev of ordnance.step(FIXED_DT, player.position)) {
      if (ev.kind === "hitPlayer" && playerAlive) {
        warheadsTaken += 1;
        takePlayerDamage(playerImpactDamage(IMPACT.warhead), ev.at);
      }
    }

    // 7. Termination check
    if (!playerAlive) {
      done = true;
      endReason = "player_destroyed";
    } else if (npcs.every((r) => !r.npc.state.alive)) {
      done = true;
      endReason = "all_enemies_destroyed";
    } else if (tick >= scenario.maxTicks) {
      done = true;
      endReason = "timeout";
    }
    return stateObj;
  }

  function score() {
    const solved = playerAlive && npcs.every((r) => !r.npc.state.alive);
    const totalEnemyEnergy = npcs.reduce((a, r) => a + r.npc.maxEnergy, 0);
    const dealtFrac = Math.min(1, damageDealt / Math.max(1, totalEnemyEnergy));
    const pools = Math.max(0, poolsLeft(sys));
    const maxPools = MAX_SHIELD * 2 + MAX_ENERGY;
    const hpFrac = pools / maxPools;
    const acc = shotsFired > 0 ? hits / shotsFired : 0;
    const speedBonus = solved ? Math.round(((scenario.maxTicks - tick) / scenario.maxTicks) * 5000) : 0;
    const clearBonus = solved ? 10000 : 0;
    return Math.round(
      clearBonus +
      kills * 2500 +
      Math.round(dealtFrac * 2000) +
      speedBonus +
      Math.round(hpFrac * 1500) +
      Math.round(acc * 500) -
      warheadsTaken * 500
    );
  }

  function canonicalDigest() {
    const solved = playerAlive && npcs.every((r) => !r.npc.state.alive);
    return {
      scenario: scenarioId,
      seed: rngSeed,
      solved,
      end_reason: endReason,
      tick,
      final_score: score(),
      kills,
      total_enemies: npcs.length,
      player_alive: playerAlive,
      player_pos: [round4(player.position.x), round4(player.position.y), round4(player.position.z)],
      player_speed: round4(player.speed),
      pools_left: {
        fore: round4(foreShieldLeft(sys)),
        aft: round4(aftShieldLeft(sys)),
        energy: round4(energyLeft(sys)),
      },
      shots_fired: shotsFired,
      hits,
      misses,
      accuracy: shotsFired > 0 ? round4(hits / shotsFired) : 0,
      damage_dealt: round4(damageDealt),
      damage_taken: round4(damageTaken),
      warheads_taken: warheadsTaken,
      ecm_fired: ecmFired,
      enemy_states: npcs.map((r) => ({
        role: r.role,
        designId: r.designId,
        alive: r.npc.state.alive,
        energy: round4(r.npc.state.energy),
        maxEnergy: round4(r.npc.maxEnergy),
        deathTick: r.deathTick,
        shotsFired: r.shotsFired,
        shotsHit: r.shotsHit,
        missilesFired: r.missilesFired,
      })),
    };
  }

  return {
    state: stateObj,
    step,
    score,
    canonicalDigest,
  };
}

export function replayActions(scenarioId, seed, actions) {
  const env = createEnv(scenarioId, seed);
  for (let i = 0; i < actions.length && !env.state.done; i++) {
    env.step(actions[i]);
  }
  const digest = env.canonicalDigest();
  const detHash = sha256Hex(JSON.stringify(digest));
  const actHash = sha256Hex(JSON.stringify(actions));
  return { digest, determinism_hash: detHash, actions_sha256: actHash };
}
