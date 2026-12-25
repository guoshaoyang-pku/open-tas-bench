import { generateCity, DEFAULT_CITY, type City, type Lane } from "../gta7/src/world/City";
import { createRng, hashSeed } from "../gta7/src/core/rng";
import { clamp, damp, leadTime, pursuitSpeed } from "../gta7/src/core/math";
import {
  stepVehicle,
  speedOf,
  lateralSpeedOf,
  crashDamage,
  CAR_MAX_HEALTH,
  type VehicleState,
  type VehicleInput,
} from "../gta7/src/vehicles/VehicleModel";
import {
  PROFILES,
  INTERCEPTOR,
  PLAYER_PROFILE,
  type CarProfile,
} from "../gta7/src/vehicles/profiles";
import {
  circleOverlap,
  resolveCarImpulse,
  segmentBlocked,
} from "../gta7/src/systems/Collision";

export const DT = 1 / 60;
export const TICK_RATE_HZ = 60;
export const CAR_RADIUS = 1.9;
export const LANE_CORRECT = 2.2;
export const AI_RECOVER = 2.6;
export const RESTITUTION = 0.4;
export const POLICE_SPEED = 32;
export const POLICE_MAX_SPEED = 82;
export const POLICE_RUBBERBAND = 0.6;
export const POLICE_ACCEL = 5;
export const POLICE_SPAWN_DIST = 72;
export const POLICE_LEASH = 150;
export const POLICE_SIGHT = 70;
export const POLICE_LEAD = 1.2;
export const POLICE_PURSUE_W = 1.0;
export const POLICE_SEP_RADIUS = 14;
export const POLICE_SEP_W = 1.7;
export const POLICE_AVOID_W = 3.0;
export const POLICE_FEELER = CAR_RADIUS + 7;
export const BUST_RADIUS = 8;
export const BUST_SPEED = 4;
export const BUST_FILL_TIME = 2.0;

export const NUM_TRAFFIC = 12;
export const NUM_POLICE = 3;
export const NUM_CHECKPOINTS = 12;
export const CHECKPOINT_RADIUS = 12;
export const MIN_CHECKPOINT_DIST = 110;
export const HORIZON_TICKS = 1800;

export const ACTION_TOKENS = [
  "WN", "WL", "WR", "WLH", "WRH",
  "CN", "CL", "CR",
  "SN", "SL", "SR", "SNH",
] as const;

export type ActionToken = (typeof ACTION_TOKENS)[number];

export const ACTION_MAP: Record<ActionToken, VehicleInput> = {
  WN:  { throttle:  1, steer:  0, handbrake: false },
  WL:  { throttle:  1, steer:  1, handbrake: false },
  WR:  { throttle:  1, steer: -1, handbrake: false },
  WLH: { throttle:  1, steer:  1, handbrake: true  },
  WRH: { throttle:  1, steer: -1, handbrake: true  },
  CN:  { throttle:  0, steer:  0, handbrake: false },
  CL:  { throttle:  0, steer:  1, handbrake: false },
  CR:  { throttle:  0, steer: -1, handbrake: false },
  SN:  { throttle: -1, steer:  0, handbrake: false },
  SL:  { throttle: -1, steer:  1, handbrake: false },
  SR:  { throttle: -1, steer: -1, handbrake: false },
  SNH: { throttle: -1, steer:  0, handbrake: true  },
};

export interface CarEntity {
  x: number;
  z: number;
  heading: number;
  vx: number;
  vz: number;
  role: "player" | "ai" | "police";
  laneIndex: number;
  cruise: number;
  health: number;
  profile: CarProfile;
  mass: number;
}

export interface Point2D {
  x: number;
  z: number;
}

export interface SimWorld {
  seed: number;
  city: City;
  checkpoints: Point2D[];
}

export interface SimState {
  tick: number;
  cars: CarEntity[];
  distance: number;
  objectivesCompleted: number;
  checkpointIdx: number;
  crashes: number;
  buildingCrashes: number;
  carCrashes: number;
  driftScore: number;
  driftTicks: number;
  evasionTicks: number;
  policeSeenTicks: number;
  maxSpeed: number;
  bustFill: number;
  wasted: boolean;
  busted: boolean;
  score: number;
  carImpactCooldown: number;
  buildingImpactCooldown: number;
}

const worldCache = new Map<number, SimWorld>();

export function getSimWorld(seed: number): SimWorld {
  const cached = worldCache.get(seed);
  if (cached) return cached;

  const city = generateCity({ ...DEFAULT_CITY, seed });
  const cpRng = createRng(hashSeed(seed, "checkpoints"));
  const intersections: Point2D[] = [];
  for (const rx of city.roadCenters) {
    for (const rz of city.roadCenters) {
      intersections.push({ x: rx, z: rz });
    }
  }

  const checkpoints: Point2D[] = [];
  let prev = { x: city.center.x, z: city.center.z };
  for (let i = 0; i < NUM_CHECKPOINTS; i++) {
    const candidates = intersections.filter((pt) => {
      const d = Math.hypot(pt.x - prev.x, pt.z - prev.z);
      return d >= MIN_CHECKPOINT_DIST && d <= 260;
    });
    const pool = candidates.length > 0 ? candidates : intersections.filter(
      (pt) => Math.hypot(pt.x - prev.x, pt.z - prev.z) >= 50
    );
    const chosen = cpRng.pick(pool);
    checkpoints.push({ x: chosen.x, z: chosen.z });
    prev = chosen;
  }

  const world: SimWorld = { seed, city, checkpoints };
  worldCache.set(seed, world);
  return world;
}

export function createInitialState(seed: number): { world: SimWorld; state: SimState } {
  const world = getSimWorld(seed);
  const { city } = world;
  const cars: CarEntity[] = [];

  cars.push({
    x: city.center.x,
    z: city.center.z,
    heading: 0,
    vx: 0,
    vz: 0,
    role: "player",
    laneIndex: -1,
    cruise: 0,
    health: CAR_MAX_HEALTH,
    profile: PLAYER_PROFILE,
    mass: PLAYER_PROFILE.mass,
  });

  const trafficRng = createRng(hashSeed(seed, "traffic"));
  const laneCount = city.lanes.length;
  for (let i = 0; i < NUM_TRAFFIC; i++) {
    const laneIndex = trafficRng.int(0, laneCount - 1);
    const lane = city.lanes[laneIndex];
    const profile = PROFILES[trafficRng.int(0, PROFILES.length - 1)];
    const cruise = trafficRng.range(10, 18);
    let x = 0;
    let z = 0;
    let heading = 0;
    for (let attempt = 0; attempt < 20; attempt++) {
      const along = trafficRng.range(-city.half + 20, city.half - 20);
      x = lane.axis === "x" ? along : lane.fixed;
      z = lane.axis === "z" ? along : lane.fixed;
      heading = lane.axis === "x" ? (lane.dir === 1 ? 0 : Math.PI) : (lane.dir === 1 ? -Math.PI / 2 : Math.PI / 2);
      if (Math.hypot(x - city.center.x, z - city.center.z) > 28) break;
    }
    cars.push({
      x,
      z,
      heading,
      vx: Math.cos(heading) * cruise,
      vz: -Math.sin(heading) * cruise,
      role: "ai",
      laneIndex,
      cruise,
      health: CAR_MAX_HEALTH,
      profile,
      mass: profile.mass,
    });
  }

  const policeRng = createRng(hashSeed(seed, "police"));
  for (let i = 0; i < NUM_POLICE; i++) {
    const angle = (i / NUM_POLICE) * Math.PI * 2 + policeRng.range(-0.3, 0.3);
    const tx = city.center.x + Math.cos(angle) * POLICE_SPAWN_DIST;
    const tz = city.center.z + Math.sin(angle) * POLICE_SPAWN_DIST;
    let bestX = city.roadCenters[0];
    let bestZ = city.roadCenters[0];
    let bestD = Infinity;
    for (const rx of city.roadCenters) {
      for (const rz of city.roadCenters) {
        const d = Math.hypot(rx - tx, rz - tz);
        if (d < bestD && d > 35) {
          bestD = d;
          bestX = rx;
          bestZ = rz;
        }
      }
    }
    const h = Math.atan2(-(city.center.z - bestZ), city.center.x - bestX);
    cars.push({
      x: bestX,
      z: bestZ,
      heading: h,
      vx: Math.cos(h) * POLICE_SPEED * 0.4,
      vz: -Math.sin(h) * POLICE_SPEED * 0.4,
      role: "police",
      laneIndex: -1,
      cruise: POLICE_SPEED,
      health: CAR_MAX_HEALTH,
      profile: INTERCEPTOR,
      mass: INTERCEPTOR.mass,
    });
  }

  const state: SimState = {
    tick: 0,
    cars,
    distance: 0,
    objectivesCompleted: 0,
    checkpointIdx: 0,
    crashes: 0,
    buildingCrashes: 0,
    carCrashes: 0,
    driftScore: 0,
    driftTicks: 0,
    evasionTicks: 0,
    policeSeenTicks: 0,
    maxSpeed: 0,
    bustFill: 0,
    wasted: false,
    busted: false,
    score: 0,
    carImpactCooldown: 0,
    buildingImpactCooldown: 0,
  };

  return { world, state };
}

export function cloneState(s: SimState): SimState {
  const cars: CarEntity[] = new Array(s.cars.length);
  for (let i = 0; i < s.cars.length; i++) {
    const c = s.cars[i];
    cars[i] = {
      x: c.x,
      z: c.z,
      heading: c.heading,
      vx: c.vx,
      vz: c.vz,
      role: c.role,
      laneIndex: c.laneIndex,
      cruise: c.cruise,
      health: c.health,
      profile: c.profile,
      mass: c.mass,
    };
  }
  return {
    tick: s.tick,
    cars,
    distance: s.distance,
    objectivesCompleted: s.objectivesCompleted,
    checkpointIdx: s.checkpointIdx,
    crashes: s.crashes,
    buildingCrashes: s.buildingCrashes,
    carCrashes: s.carCrashes,
    driftScore: s.driftScore,
    driftTicks: s.driftTicks,
    evasionTicks: s.evasionTicks,
    policeSeenTicks: s.policeSeenTicks,
    maxSpeed: s.maxSpeed,
    bustFill: s.bustFill,
    wasted: s.wasted,
    busted: s.busted,
    score: s.score,
    carImpactCooldown: s.carImpactCooldown,
    buildingImpactCooldown: s.buildingImpactCooldown,
  };
}

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function angleLerpLocal(a: number, b: number, t: number): number {
  return a + normalizeAngle(b - a) * t;
}

function computeScore(s: SimState): number {
  const terminalPenalty = (s.wasted || s.busted) ? 2500 : 0;
  return (
    s.objectivesCompleted * 1000 +
    s.distance * 0.5 +
    s.driftScore +
    s.evasionTicks * (10 / TICK_RATE_HZ) -
    s.crashes * 200 -
    terminalPenalty
  );
}

export function stepSim(world: SimWorld, s: SimState, actionToken: ActionToken): void {
  const { city, checkpoints } = world;
  const input = ACTION_MAP[actionToken];
  if (!input) {
    throw new Error(`Invalid action token: ${actionToken}`);
  }

  s.tick += 1;
  if (s.carImpactCooldown > 0) s.carImpactCooldown -= 1;
  if (s.buildingImpactCooldown > 0) s.buildingImpactCooldown -= 1;

  const player = s.cars[0];
  const prevX = player.x;
  const prevZ = player.z;

  if (!s.wasted && !s.busted) {
    const next: VehicleState = stepVehicle(player, input, player.profile, DT);
    player.x = next.x;
    player.z = next.z;
    player.heading = next.heading;
    player.vx = next.vx;
    player.vz = next.vz;
  } else {
    const speed = Math.hypot(player.vx, player.vz);
    const factor = Math.max(0, 1 - 6 * DT / Math.max(speed, 1e-5));
    player.vx *= factor;
    player.vz *= factor;
    player.x += player.vx * DT;
    player.z += player.vz * DT;
  }

  const bBound = city.half - CAR_RADIUS - 1;
  for (let i = 1; i < s.cars.length; i++) {
    const c = s.cars[i];
    if (c.role === "ai") {
      const lane: Lane = city.lanes[c.laneIndex];
      const fx = lane.axis === "x" ? lane.dir : 0;
      const fz = lane.axis === "z" ? lane.dir : 0;
      c.vx = damp(c.vx, fx * c.cruise, AI_RECOVER, DT);
      c.vz = damp(c.vz, fz * c.cruise, AI_RECOVER, DT);
      if (lane.axis === "x") {
        c.vz += (lane.fixed - c.z) * LANE_CORRECT * DT;
      } else {
        c.vx += (lane.fixed - c.x) * LANE_CORRECT * DT;
      }
      c.x += c.vx * DT;
      c.z += c.vz * DT;
      if (c.x > city.half + 10) c.x = -city.half - 10;
      if (c.x < -city.half - 10) c.x = city.half + 10;
      if (c.z > city.half + 10) c.z = -city.half - 10;
      if (c.z < -city.half - 10) c.z = city.half + 10;
      if (Math.hypot(c.vx, c.vz) > 0.5) {
        c.heading = angleLerpLocal(c.heading, Math.atan2(-c.vz, c.vx), clamp(6 * DT, 0, 1));
      }
    } else if (c.role === "police") {
      const dx = player.x - c.x;
      const dz = player.z - c.z;
      const dist = Math.hypot(dx, dz);
      if (dist > POLICE_LEASH) {
        const ang = Math.atan2(dz, dx) + Math.PI;
        const tx = clamp(player.x + Math.cos(ang) * POLICE_SPAWN_DIST, -bBound, bBound);
        const tz = clamp(player.z + Math.sin(ang) * POLICE_SPAWN_DIST, -bBound, bBound);
        const res = city.grid.resolve(tx, tz, CAR_RADIUS);
        c.x = res.x;
        c.z = res.z;
        c.vx = 0;
        c.vz = 0;
      }

      const lt = leadTime(dist, POLICE_SPEED, Math.hypot(player.vx, player.vz), POLICE_LEAD);
      const aimX = player.x + player.vx * lt;
      const aimZ = player.z + player.vz * lt;
      let desX = aimX - c.x;
      let desZ = aimZ - c.z;
      const dLen = Math.hypot(desX, desZ) || 1;
      desX = (desX / dLen) * POLICE_PURSUE_W;
      desZ = (desZ / dLen) * POLICE_PURSUE_W;

      for (let j = 1; j < s.cars.length; j++) {
        if (j === i || s.cars[j].role !== "police") continue;
        const ox = c.x - s.cars[j].x;
        const oz = c.z - s.cars[j].z;
        const od = Math.hypot(ox, oz);
        if (od > 1e-4 && od < POLICE_SEP_RADIUS) {
          const w = ((POLICE_SEP_RADIUS - od) / POLICE_SEP_RADIUS) * POLICE_SEP_W;
          desX += (ox / od) * w;
          desZ += (oz / od) * w;
        }
      }

      const fx = Math.cos(c.heading);
      const fz = -Math.sin(c.heading);
      const feelX = c.x + fx * POLICE_FEELER;
      const feelZ = c.z + fz * POLICE_FEELER;
      const resolvedFeel = city.grid.resolve(feelX, feelZ, CAR_RADIUS);
      const pushX = resolvedFeel.x - feelX;
      const pushZ = resolvedFeel.z - feelZ;
      const pushLen = Math.hypot(pushX, pushZ);
      if (pushLen > 0.05) {
        desX += (pushX / pushLen) * POLICE_AVOID_W;
        desZ += (pushZ / pushLen) * POLICE_AVOID_W;
      }

      const desLen = Math.hypot(desX, desZ) || 1;
      const targetHeading = Math.atan2(-(desZ / desLen), desX / desLen);
      const targetSpeed = pursuitSpeed(dist, POLICE_SPEED, POLICE_MAX_SPEED, POLICE_RUBBERBAND);
      c.heading = angleLerpLocal(c.heading, targetHeading, clamp(4.5 * DT, 0, 1));
      c.vx = damp(c.vx, Math.cos(c.heading) * targetSpeed, POLICE_ACCEL * 0.25, DT);
      c.vz = damp(c.vz, -Math.sin(c.heading) * targetSpeed, POLICE_ACCEL * 0.25, DT);
      c.x += c.vx * DT;
      c.z += c.vz * DT;
    }
  }

  for (let i = 0; i < s.cars.length; i++) {
    const c = s.cars[i];
    const origX = c.x;
    const origZ = c.z;
    const fixed = city.grid.resolve(c.x, c.z, CAR_RADIUS);
    const dx = fixed.x - origX;
    const dz = fixed.z - origZ;
    const pen = Math.hypot(dx, dz);
    if (pen > 1e-5) {
      const nx = dx / pen;
      const nz = dz / pen;
      const vn = c.vx * nx + c.vz * nz;
      c.x = fixed.x;
      c.z = fixed.z;
      if (vn < 0) {
        const impactSpeed = -vn;
        c.vx -= 1.2 * vn * nx;
        c.vz -= 1.2 * vn * nz;
        if (i === 0 && !s.wasted && !s.busted) {
          const dmg = crashDamage(impactSpeed);
          if (dmg > 0 && s.buildingImpactCooldown === 0) {
            c.health = Math.max(0, c.health - dmg);
            s.crashes += 1;
            s.buildingCrashes += 1;
            s.buildingImpactCooldown = 12;
          }
        }
      }
    }
    if (c.x < -bBound) { c.x = -bBound; if (c.vx < 0) c.vx = -c.vx * 0.2; }
    if (c.x >  bBound) { c.x =  bBound; if (c.vx > 0) c.vx = -c.vx * 0.2; }
    if (c.z < -bBound) { c.z = -bBound; if (c.vz < 0) c.vz = -c.vz * 0.2; }
    if (c.z >  bBound) { c.z =  bBound; if (c.vz > 0) c.vz = -c.vz * 0.2; }
  }

  for (let i = 0; i < s.cars.length; i++) {
    for (let j = i + 1; j < s.cars.length; j++) {
      const a = s.cars[i];
      const b = s.cars[j];
      const ov = circleOverlap(a.x, a.z, b.x, b.z, CAR_RADIUS * 2);
      if (!ov) continue;
      const invA = 1 / a.mass;
      const invB = 1 / b.mass;
      const invSum = invA + invB;
      a.x += ov.nx * ov.depth * (invA / invSum);
      a.z += ov.nz * ov.depth * (invA / invSum);
      b.x -= ov.nx * ov.depth * (invB / invSum);
      b.z -= ov.nz * ov.depth * (invB / invSum);
      const vn = (a.vx - b.vx) * ov.nx + (a.vz - b.vz) * ov.nz;
      if (vn < 0) {
        const jImp = resolveCarImpulse(vn, a.mass, b.mass, RESTITUTION);
        a.vx += (jImp * ov.nx) * invA;
        a.vz += (jImp * ov.nz) * invA;
        b.vx -= (jImp * ov.nx) * invB;
        b.vz -= (jImp * ov.nz) * invB;
        if (i === 0 && !s.wasted && !s.busted) {
          const dmg = crashDamage(-vn);
          if (dmg > 0 && s.carImpactCooldown === 0) {
            a.health = Math.max(0, a.health - dmg);
            s.crashes += 1;
            s.carCrashes += 1;
            s.carImpactCooldown = 12;
          }
        }
      }
    }
  }

  if (player.health <= 0 && !s.wasted) {
    s.wasted = true;
  }

  const speed = speedOf(player);
  if (!s.wasted && !s.busted) {
    const stepDist = Math.hypot(player.x - prevX, player.z - prevZ);
    s.distance += stepDist;
    if (speed > s.maxSpeed) s.maxSpeed = speed;

    const lat = Math.abs(lateralSpeedOf(player));
    if (speed > 12 && lat > 4) {
      s.driftScore += lat * DT * 2.0;
      s.driftTicks += 1;
    }

    const cp = checkpoints[s.checkpointIdx % checkpoints.length];
    if (Math.hypot(player.x - cp.x, player.z - cp.z) <= CHECKPOINT_RADIUS) {
      s.objectivesCompleted += 1;
      s.checkpointIdx = (s.checkpointIdx + 1) % checkpoints.length;
    }
  }

  let seen = false;
  let nearestPolice = Infinity;
  for (let i = 1; i < s.cars.length; i++) {
    const c = s.cars[i];
    if (c.role !== "police") continue;
    const d = Math.hypot(player.x - c.x, player.z - c.z);
    if (d < nearestPolice) nearestPolice = d;
    if (!seen && d <= POLICE_SIGHT) {
      if (!segmentBlocked(c.x, c.z, player.x, player.z, city.colliders)) {
        seen = true;
      }
    }
  }
  if (seen) {
    s.policeSeenTicks += 1;
  } else if (!s.wasted && !s.busted) {
    s.evasionTicks += 1;
  }

  if (!s.wasted && !s.busted) {
    const pinned = nearestPolice < BUST_RADIUS && speed < BUST_SPEED;
    s.bustFill = pinned ? s.bustFill + DT : Math.max(0, s.bustFill - 2 * DT);
    if (s.bustFill >= BUST_FILL_TIME) {
      s.busted = true;
    }
  }

  s.score = computeScore(s);
}

export function getActiveCheckpoint(world: SimWorld, s: SimState): Point2D {
  return world.checkpoints[s.checkpointIdx % world.checkpoints.length];
}

export function getNearestPoliceDist(s: SimState): number {
  const p = s.cars[0];
  let best = Infinity;
  for (let i = 1; i < s.cars.length; i++) {
    if (s.cars[i].role !== "police") continue;
    const d = Math.hypot(p.x - s.cars[i].x, p.z - s.cars[i].z);
    if (d < best) best = d;
  }
  return best;
}

export function stateSummary(s: SimState) {
  const p = s.cars[0];
  return {
    tick: s.tick,
    score: Number(s.score.toFixed(4)),
    distance: Number(s.distance.toFixed(4)),
    objectives_completed: s.objectivesCompleted,
    crashes: s.crashes,
    building_crashes: s.buildingCrashes,
    car_crashes: s.carCrashes,
    health: Number(p.health.toFixed(4)),
    wasted: s.wasted,
    busted: s.busted,
    max_speed: Number(s.maxSpeed.toFixed(4)),
    drift_score: Number(s.driftScore.toFixed(4)),
    drift_ticks: s.driftTicks,
    evasion_ticks: s.evasionTicks,
    police_seen_ticks: s.policeSeenTicks,
    player_x: Number(p.x.toFixed(6)),
    player_z: Number(p.z.toFixed(6)),
    player_heading: Number(p.heading.toFixed(6)),
    player_vx: Number(p.vx.toFixed(6)),
    player_vz: Number(p.vz.toFixed(6)),
  };
}
